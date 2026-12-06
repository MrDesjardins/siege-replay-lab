"""Blueprint sheet -> wall rectangles, hatches and building footprint (pixel space).

Build-time only.  See README.md for the method.
"""
from __future__ import annotations

import math
from dataclasses import dataclass, field
from pathlib import Path

from imaging import Raster, comp_area, comp_bbox, decode_rgb, table
from windows import detect_windows

# Legend box (bottom right) is identical on every official sheet.
LEGEND = (1270, 700, 1600, 900)

WHITE_MIN = 205        # all channels >= this -> candidate wall ink
BLOB_R = 6             # white regions containing a (2r+1)^2 square are not lines
LINE_R = 6             # axis-aligned wall runs must be >= 2r+1 px long
CLOSE_R = 16           # seals door/window gaps when deriving the footprint
MIN_WALL_AREA = 40     # px; smaller white specks are door ticks / furniture glints


@dataclass
class Sheet:
    w: int
    h: int
    walls: list = field(default_factory=list)      # (x0, y0, x1, y1, kind) pixel rects, x1/y1 exclusive
    segments: list = field(default_factory=list)   # (ax, ay, bx, by, thickness, kind) diagonal pieces
    hatches: list = field(default_factory=list)    # (cx, cy, w, h)
    windows: list = field(default_factory=list)   # (ax, ay, bx, by, thickness)
    footprint: bytes = b""                          # 0/1 mask
    solid: bytes = b""                              # 0/1 mask of emitted solid walls
    outline: list = field(default_factory=list)     # largest footprint polygon (pixel)
    outlines: list = field(default_factory=list)    # every footprint part
    white_ok: bool = True
    notes: list = field(default_factory=list)


def _thresholds(R, G, B, ras: Raster):
    ti = ras.to_int
    hi = table(lambda v: v >= WHITE_MIN)
    white = ti(R.translate(hi)) & ti(G.translate(hi)) & ti(B.translate(hi))
    # Hazard yellow: strong red+green, weak blue.
    yr = table(lambda v: v >= 150)
    yg = table(lambda v: v >= 120)
    yb = table(lambda v: v <= 75)
    yellow = ti(R.translate(yr)) & ti(G.translate(yg)) & ti(B.translate(yb))
    # The hazard pattern alternates yellow with near-black: require both.
    dk = table(lambda v: v <= 45)
    dark = ti(R.translate(dk)) & ti(G.translate(dk)) & ti(B.translate(dk))
    yellow &= ras.dilate(dark, 3)
    return white, yellow


def _columns_to_rects(ras: Raster, comp, horizontal: bool):
    """Split a horizontal (vertical) bar component into straight rectangles.

    Per column (row) take the extent across the bar, then group consecutive
    columns whose extent stays consistent.
    """
    spans: dict[int, list[int]] = {}
    if horizontal:
        for y, x0, x1 in comp:
            for x in range(x0, x1):
                s = spans.get(x)
                if s is None:
                    spans[x] = [y, y + 1]
                else:
                    s[0] = min(s[0], y)
                    s[1] = max(s[1], y + 1)
    else:
        for y, x0, x1 in comp:
            s = spans.get(y)
            if s is None:
                spans[y] = [x0, x1]
            else:
                s[0] = min(s[0], x0)
                s[1] = max(s[1], x1)
    rects = []
    group: list = []

    def flush():
        if not group:
            return
        a = group[0][0]
        b = group[-1][0] + 1
        lows = sorted(g[1] for g in group)
        highs = sorted(g[2] for g in group)
        lo = lows[len(lows) // 2]
        hi = highs[len(highs) // 2]
        if b - a >= 3 and hi > lo:
            rects.append((a, lo, b, hi) if horizontal else (lo, a, hi, b))

    for k in sorted(spans):
        lo, hi = spans[k]
        if group:
            pk, plo, phi = group[-1]
            c0, c1 = (plo + phi) / 2, (lo + hi) / 2
            if k != pk + 1 or abs(c1 - c0) > 1.5 or abs((hi - lo) - (phi - plo)) > 3:
                flush()
                group = []
        group.append((k, lo, hi))
    flush()
    return rects


def _pca_segment(comp):
    pts = []
    for y, x0, x1 in comp:
        for x in range(x0, x1):
            pts.append((x + 0.5, y + 0.5))
    n = len(pts)
    mx = sum(p[0] for p in pts) / n
    my = sum(p[1] for p in pts) / n
    sxx = sum((p[0] - mx) ** 2 for p in pts) / n
    syy = sum((p[1] - my) ** 2 for p in pts) / n
    sxy = sum((p[0] - mx) * (p[1] - my) for p in pts) / n
    ang = 0.5 * math.atan2(2 * sxy, sxx - syy)
    ux, uy = math.cos(ang), math.sin(ang)
    proj = [(p[0] - mx) * ux + (p[1] - my) * uy for p in pts]
    lo, hi = min(proj), max(proj)
    length = hi - lo
    thick = n / max(length, 1.0)
    return (mx + ux * lo, my + uy * lo, mx + ux * hi, my + uy * hi, thick, length)


def _bars(ras: Raster, mask_int: int, kind: str):
    """Decompose a line mask into axis-aligned rects + diagonal segments."""
    hpart = ras.open_h(mask_int, LINE_R)
    vpart = ras.open_v(mask_int, LINE_R)
    rects = []
    for comp in ras.components(ras.to_bytes(hpart)):
        if comp_area(comp) >= 20:
            rects += [(*r, kind) for r in _columns_to_rects(ras, comp, True)]
    for comp in ras.components(ras.to_bytes(vpart)):
        if comp_area(comp) >= 20:
            rects += [(*r, kind) for r in _columns_to_rects(ras, comp, False)]
    covered = ras.dilate(hpart | vpart, 2)
    residual = mask_int & ~covered
    segs = []
    for comp in ras.components(ras.to_bytes(residual)):
        if comp_area(comp) < 30:
            continue
        ax, ay, bx, by, thick, length = _pca_segment(comp)
        if length < 10 or thick > 12:
            continue
        segs.append((ax, ay, bx, by, max(3.0, min(thick, 8.0)), kind))
    return rects, segs


def trace_outline(ras: Raster, mask: bytes, step: int = 4) -> list[tuple[float, float]]:
    """Outer boundary of the largest blob, simplified (pixel coords)."""
    w, h = ras.w, ras.h
    gw, gh = w // step, h // step
    grid = bytearray(gw * gh)
    for gy in range(gh):
        row = mask[(gy * step + step // 2) * w:(gy * step + step // 2 + 1) * w]
        for gx in range(gw):
            grid[gy * gw + gx] = row[gx * step + step // 2]
    # pick the largest 4-connected blob
    seen = bytearray(gw * gh)
    best: list[int] = []
    for start in range(gw * gh):
        if not grid[start] or seen[start]:
            continue
        stack, blob = [start], []
        seen[start] = 1
        while stack:
            i = stack.pop()
            blob.append(i)
            x, y = i % gw, i // gw
            for j in ((i - 1) if x > 0 else -1, (i + 1) if x < gw - 1 else -1,
                      (i - gw) if y > 0 else -1, (i + gw) if y < gh - 1 else -1):
                if j >= 0 and grid[j] and not seen[j]:
                    seen[j] = 1
                    stack.append(j)
        if len(blob) > len(best):
            best = blob
    if not best:
        return []
    inside = set(best)

    def cell(x, y):
        return 0 <= x < gw and 0 <= y < gh and (y * gw + x) in inside

    # Boundary edges between inside and outside cells, as directed unit edges
    # on the cell-corner lattice (inside on the left when walking).
    nxt: dict[tuple[int, int], list[tuple[int, int]]] = {}
    for i in best:
        x, y = i % gw, i // gw
        if not cell(x, y - 1):
            nxt.setdefault((x + 1, y), []).append((x, y))
        if not cell(x, y + 1):
            nxt.setdefault((x, y + 1), []).append((x + 1, y + 1))
        if not cell(x - 1, y):
            nxt.setdefault((x, y), []).append((x, y + 1))
        if not cell(x + 1, y):
            nxt.setdefault((x + 1, y + 1), []).append((x + 1, y))
    # Walk the loop that contains the left-most top corner (outer boundary).
    start = min(nxt, key=lambda p: (p[1], p[0]))
    path = [start]
    cur = start
    for _ in range(4 * len(nxt) + 10):
        outs = nxt.get(cur)
        if not outs:
            break
        cur = outs.pop()
        if cur == start:
            break
        path.append(cur)
    # drop collinear points
    simp = []
    n = len(path)
    for k in range(n):
        p0, p1, p2 = path[k - 1], path[k], path[(k + 1) % n]
        if (p1[0] - p0[0]) * (p2[1] - p1[1]) - (p1[1] - p0[1]) * (p2[0] - p1[0]) != 0:
            simp.append(p1)
    if len(simp) > 3:
        far = max(range(len(simp)), key=lambda k: math.hypot(simp[k][0] - simp[0][0], simp[k][1] - simp[0][1]))
        simp = _douglas(simp[:far + 1], 1.0)[:-1] + _douglas(simp[far:] + simp[:1], 1.0)[:-1]
    return [(x * step, y * step) for x, y in simp]


def _douglas(pts, eps):
    if len(pts) < 3:
        return pts
    (x0, y0), (x1, y1) = pts[0], pts[-1]
    dx, dy = x1 - x0, y1 - y0
    norm = math.hypot(dx, dy) or 1.0
    idx, dmax = 0, -1.0
    for i in range(1, len(pts) - 1):
        px, py = pts[i]
        d = abs(dy * (px - x0) - dx * (py - y0)) / norm if norm else math.hypot(px - x0, py - y0)
        if d > dmax:
            idx, dmax = i, d
    if dmax <= eps:
        return [pts[0], pts[-1]]
    return _douglas(pts[:idx + 1], eps)[:-1] + _douglas(pts[idx:], eps)


def extract_sheet(path: Path, *, white_ok: bool = True, trace_bounds=None) -> Sheet:
    w, h, R, G, B = decode_rgb(path)
    ras = Raster(w, h)
    white, yellow = _thresholds(R, G, B, ras)
    legend = ras.rect_mask(*LEGEND)
    frame = ras.ones ^ ras.rect_mask(4, 4, w - 4, h - 4)
    keep = ras.ones ^ (legend | frame)
    if trace_bounds is not None:
        keep &= ras.rect_mask(*trace_bounds)
    white &= keep
    yellow &= keep

    # Breakable walls (dashed yellow/black) and hatches (checkered squares).
    # Dashes alternate sides of the line, so close along each axis separately.
    ycl = ras.close_h(yellow, 6) | ras.close_v(yellow, 6)
    ycl = ras.close_sq(ycl, 1)
    hatch = ras.open_sq(ras.close_sq(yellow, 3), 7)
    hatch_comps = [c for c in ras.components(ras.to_bytes(hatch)) if comp_area(c) >= 150]
    hatch = ras.to_int(ras.paint([r for c in hatch_comps for r in c]))
    breakable = ycl & ~ras.dilate(hatch, 3)
    # keep only line-like yellow (drop small specks)
    bcomps = [c for c in ras.components(ras.to_bytes(breakable)) if comp_area(c) >= 60]
    breakable = ras.to_int(ras.paint([r for c in bcomps for r in c]))

    # White line ink, minus large white blobs (snow, vehicles, signs).
    blobs = ras.open_sq(white, BLOB_R)
    lines = white & ~ras.dilate(blobs, 2)
    lines = ras.close_sq(lines, 1)

    sheet = Sheet(w=w, h=h, white_ok=white_ok)
    ink = lines | breakable
    comps = ras.components(ras.to_bytes(ink))
    if not comps:
        sheet.footprint = bytes(ras.n)
        sheet.notes.append("no wall ink found")
        return sheet
    # Footprint: seal door/window gaps in all substantial ink, fill holes and
    # keep the largest filled blob (the building).
    big = [r for c in comps if comp_area(c) >= MIN_WALL_AREA for r in c]
    closed = ras.close_sq(ras.to_int(ras.paint(big)), CLOSE_R)
    filled = ras.fill_holes(ras.to_bytes(closed))
    blobs_f = ras.components(filled)
    if blobs_f:
        top = comp_area(blobs_f[0])
        parts = [c for c in blobs_f if comp_area(c) >= max(400, 0.12 * top)]
    else:
        parts = []
    foot = ras.paint([r for c in parts for r in c]) if parts else bytes(ras.n)
    foot_i = ras.to_int(foot)
    near = ras.dilate(foot_i, 4)

    keep_runs = []
    for comp in comps:
        if comp_area(comp) < MIN_WALL_AREA:
            continue
        cm = ras.to_int(ras.paint(comp))
        inside = bin(cm & near).count("1")
        if inside >= 0.8 * comp_area(comp):
            keep_runs += comp
    wall_ink = ras.to_int(ras.paint(keep_runs))
    solid_ink = wall_ink & ~ras.dilate(breakable, 1)
    brk_ink = wall_ink & breakable

    rects, segs = _bars(ras, solid_ink, "solid")
    brects, bsegs = _bars(ras, brk_ink, "breakable")
    sheet.walls = rects + brects
    sheet.segments = segs + bsegs
    sheet.windows = detect_windows((w, h, R, G, B), rects)
    for comp in hatch_comps:
        x0, y0, x1, y1 = comp_bbox(comp)
        if near and ras.to_int(ras.paint(comp)) & near:
            sheet.hatches.append(((x0 + x1) / 2, (y0 + y1) / 2, x1 - x0, y1 - y0))
    sheet.footprint = foot
    sheet.outlines = [o for o in (trace_outline(ras, ras.paint(c)) for c in parts) if len(o) >= 3]
    sheet.outline = sheet.outlines[0] if sheet.outlines else []
    sheet.solid = ras.to_bytes(solid_ink)
    return sheet


def rasterize_walls(w: int, h: int, sheet: Sheet, kinds=("solid",)) -> bytes:
    """Rasterize the emitted walls back into a 0/1 mask (for wall-hit metrics)."""
    buf = bytearray(w * h)
    for x0, y0, x1, y1, kind in sheet.walls:
        if kind not in kinds:
            continue
        for y in range(max(0, y0), min(h, y1)):
            a, b = max(0, x0), min(w, x1)
            buf[y * w + a:y * w + b] = b"\x01" * (b - a)
    for ax, ay, bx, by, th, kind in sheet.segments:
        if kind not in kinds:
            continue
        length = math.hypot(bx - ax, by - ay)
        steps = int(length) + 1
        r = th / 2
        for s in range(steps + 1):
            t = s / steps
            cx, cy = ax + (bx - ax) * t, ay + (by - ay) * t
            for y in range(int(cy - r), int(cy + r) + 1):
                if 0 <= y < h:
                    a, b = max(0, int(cx - r)), min(w, int(cx + r) + 1)
                    if b > a:
                        buf[y * w + a:y * w + b] = b"\x01" * (b - a)
    return bytes(buf)


def stylize_walls(sheet: Sheet, max_width: int, min_length: int) -> None:
    """Normalize drawn wall widths and simplify without bridging ink gaps.

    Thick blueprint strokes include framing and trim. Keep the centre trace
    at the map's nominal rendering width and preserve any thinner strokes.
    Merge exactly collinear adjacent/overlapping spans before dropping short
    fragments; even a one-pixel gap is left open.
    """
    spans: dict[tuple, list[tuple[int, int]]] = {}
    for x0, y0, x1, y1, kind in sheet.walls:
        horizontal = x1 - x0 >= y1 - y0
        a, b, near, far = (x0, x1, y0, y1) if horizontal else (y0, y1, x0, x1)
        if far - near > max_width:
            near = (near + far - max_width + 1) // 2
            far = near + max_width
        spans.setdefault((horizontal, near, far, kind), []).append((a, b))

    def rect(horizontal, near, far, kind, a, b):
        return (a, near, b, far, kind) if horizontal else (near, a, far, b, kind)

    walls = []
    for key, runs in spans.items():
        runs.sort()
        start, end = runs[0]
        for a, b in runs[1:]:
            if a <= end:
                end = max(end, b)
            else:
                if end - start >= min_length:
                    walls.append(rect(*key, start, end))
                start, end = a, b
        if end - start >= min_length:
            walls.append(rect(*key, start, end))
    sheet.walls = walls
    sheet.windows = [(ax, ay, bx, by, min(th, max_width)) for ax, ay, bx, by, th in sheet.windows]
    sheet.segments = [(ax, ay, bx, by, min(th, max_width), kind)
                      for ax, ay, bx, by, th, kind in sheet.segments
                      if math.hypot(bx - ax, by - ay) >= min_length]
