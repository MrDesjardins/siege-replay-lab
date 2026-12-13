"""Stdlib-only raster helpers for the map3d build tool.

Masks are ``bytes`` of length ``W*H`` holding 0/1 per pixel (row-major).  Bulk
operations go through Python big integers (one byte per pixel) so that
threshold, boolean and morphology passes run in C rather than per-pixel loops:

* ``bytes.translate`` with a 256-entry table thresholds a channel plane.
* ``int.from_bytes`` + ``&``/``|``/shifts give AND/OR/dilate/erode.
* ``re.finditer`` over mask bytes yields pixel runs for labelling.

Decoding JPEG needs ffmpeg (build time only).
"""
from __future__ import annotations

import re
import subprocess
from pathlib import Path

# Build-time helpers spawn ffmpeg/ffprobe; keep the console hidden on Windows
# so a first-run map build never flashes a shell window.
CREATE_NO_WINDOW = getattr(subprocess, "CREATE_NO_WINDOW", 0)

_RUN = re.compile(rb"\x01+")


class Raster:
    def __init__(self, w: int, h: int):
        self.w, self.h, self.n = w, h, w * h
        self.ones = int.from_bytes(b"\x01" * self.n, "big")
        # Column masks guard horizontal shifts against wrapping across rows.
        row_first = b"\x01" + b"\x00" * (w - 1)
        row_last = b"\x00" * (w - 1) + b"\x01"
        self.not_first_col = self.ones ^ int.from_bytes(row_first * h, "big")
        self.not_last_col = self.ones ^ int.from_bytes(row_last * h, "big")

    # -- conversions -------------------------------------------------------
    def to_int(self, mask: bytes) -> int:
        return int.from_bytes(mask, "big")

    def to_bytes(self, value: int) -> bytes:
        return (value & self.ones).to_bytes(self.n, "big")

    # -- shifts (big-endian: index i is byte n-1-i from the low end) ---------
    def _left(self, v: int) -> int:   # pixel x -> x-1 (value moves to lower x)
        return (v << 8) & self.ones & self.not_last_col

    def _right(self, v: int) -> int:  # pixel x -> x+1
        return (v >> 8) & self.not_first_col

    def _up(self, v: int, k: int = 1) -> int:   # row y -> y-k
        return (v << (8 * self.w * k)) & self.ones

    def _down(self, v: int, k: int = 1) -> int:  # row y -> y+k
        return v >> (8 * self.w * k)

    def shift_x(self, v: int, k: int) -> int:
        for _ in range(abs(k)):
            v = self._right(v) if k > 0 else self._left(v)
        return v

    # -- morphology --------------------------------------------------------
    def dilate_h(self, v: int, r: int) -> int:
        out, a, b = v, v, v
        for _ in range(r):
            a, b = self._left(a), self._right(b)
            out |= a | b
        return out

    def erode_h(self, v: int, r: int) -> int:
        out, a, b = v, v, v
        for _ in range(r):
            a, b = self._left(a), self._right(b)
            out &= a & b
        return out

    def dilate_v(self, v: int, r: int) -> int:
        out = v
        for k in range(1, r + 1):
            out |= self._up(v, k) | self._down(v, k)
        return out

    def erode_v(self, v: int, r: int) -> int:
        out = v
        for k in range(1, r + 1):
            out &= self._up(v, k) & self._down(v, k)
        return out

    def dilate(self, v: int, r: int) -> int:
        return self.dilate_v(self.dilate_h(v, r), r)

    def erode(self, v: int, r: int) -> int:
        return self.erode_v(self.erode_h(v, r), r)

    def open_sq(self, v: int, r: int) -> int:
        return self.dilate(self.erode(v, r), r)

    def close_sq(self, v: int, r: int) -> int:
        return self.erode(self.dilate(v, r), r)

    def close_h(self, v: int, r: int) -> int:
        return self.erode_h(self.dilate_h(v, r), r)

    def close_v(self, v: int, r: int) -> int:
        return self.erode_v(self.dilate_v(v, r), r)

    def open_h(self, v: int, r: int) -> int:
        return self.dilate_h(self.erode_h(v, r), r)

    def open_v(self, v: int, r: int) -> int:
        return self.dilate_v(self.erode_v(v, r), r)

    def rect_mask(self, x0: int, y0: int, x1: int, y1: int) -> int:
        """Mask of the pixel rectangle [x0, x1) x [y0, y1)."""
        x0, x1 = max(0, x0), min(self.w, x1)
        y0, y1 = max(0, y0), min(self.h, y1)
        if x0 >= x1 or y0 >= y1:
            return 0
        row = b"\x00" * x0 + b"\x01" * (x1 - x0) + b"\x00" * (self.w - x1)
        data = b"\x00" * (self.w * y0) + row * (y1 - y0) + b"\x00" * (self.w * (self.h - y1))
        return int.from_bytes(data, "big")

    # -- runs and components -----------------------------------------------
    def row_runs(self, mask: bytes):
        """Yield (y, x0, x1) runs of ones, x1 exclusive."""
        w = self.w
        for y in range(self.h):
            row = mask[y * w:(y + 1) * w]
            if b"\x01" not in row:
                continue
            for m in _RUN.finditer(row):
                yield y, m.start(), m.end()

    def components(self, mask: bytes) -> list[list[tuple[int, int, int]]]:
        """8-connected components as lists of runs, largest first."""
        runs = list(self.row_runs(mask))
        parent = list(range(len(runs)))

        def find(i):
            while parent[i] != i:
                parent[i] = parent[parent[i]]
                i = parent[i]
            return i

        prev: list[int] = []
        cur: list[int] = []
        cur_y = -2
        for idx, (y, x0, x1) in enumerate(runs):
            if y != cur_y:
                prev = cur if y == cur_y + 1 else []
                cur, cur_y = [], y
            for j in prev:
                _, p0, p1 = runs[j]
                if p0 <= x1 and x0 <= p1:  # 8-connectivity (touching diagonally)
                    ra, rb = find(idx), find(j)
                    if ra != rb:
                        parent[ra] = rb
            cur.append(idx)
        groups: dict[int, list] = {}
        for idx, run in enumerate(runs):
            groups.setdefault(find(idx), []).append(run)
        comps = list(groups.values())
        comps.sort(key=lambda c: -sum(r[2] - r[1] for r in c))
        return comps

    def paint(self, runs) -> bytes:
        buf = bytearray(self.n)
        w = self.w
        for y, x0, x1 in runs:
            buf[y * w + x0:y * w + x1] = b"\x01" * (x1 - x0)
        return bytes(buf)

    def fill_holes(self, mask: bytes) -> bytes:
        """Mask plus every background region not connected to the border."""
        inv = self.to_bytes(self.ones ^ self.to_int(mask))
        outside = []
        for comp in self.components(inv):
            if any(y == 0 or y == self.h - 1 or x0 == 0 or x1 == self.w for y, x0, x1 in comp):
                outside.extend(comp)
        out = self.paint(outside)
        return self.to_bytes(self.ones ^ self.to_int(out))


def comp_area(comp) -> int:
    return sum(x1 - x0 for _, x0, x1 in comp)


def comp_bbox(comp) -> tuple[int, int, int, int]:
    """(x0, y0, x1, y1) exclusive."""
    return (min(r[1] for r in comp), min(r[0] for r in comp),
            max(r[2] for r in comp), max(r[0] for r in comp) + 1)


def decode_rgb(path: Path | str) -> tuple[int, int, bytes, bytes, bytes]:
    """Decode an image with ffmpeg into (w, h, R, G, B) planes."""
    probe = subprocess.run(
        ["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries",
         "stream=width,height", "-of", "csv=p=0", str(path)],
        check=True, stdout=subprocess.PIPE, text=True, creationflags=CREATE_NO_WINDOW).stdout.strip()
    w, h = (int(v) for v in probe.split(",")[:2])
    raw = subprocess.run(
        ["ffmpeg", "-v", "error", "-i", str(path), "-f", "rawvideo", "-pix_fmt", "rgb24", "-"],
        check=True, stdout=subprocess.PIPE, creationflags=CREATE_NO_WINDOW).stdout
    if len(raw) != w * h * 3:
        raise ValueError(f"unexpected raw size for {path}")
    return w, h, raw[0::3], raw[1::3], raw[2::3]


def table(pred) -> bytes:
    return bytes(1 if pred(v) else 0 for v in range(256))


def encode_png(path: Path | str, w: int, h: int, rgb: bytes | bytearray) -> None:
    subprocess.run(
        ["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24",
         "-s", f"{w}x{h}", "-i", "-", str(path)],
        input=bytes(rgb), check=True, creationflags=CREATE_NO_WINDOW)
