"""Identify window symbols along axis-aligned blueprint walls."""

from bisect import bisect_left
from itertools import groupby
from statistics import median, pstdev


def _has_window_ink(rgb, horizontal, center, thickness, start, end):
    width, height, red, green, blue = rgb
    inner = thickness // 2 + 1
    radius = inner + 3
    cross_size = height if horizontal else width
    center = round(center)
    if center - radius < 0 or center + radius >= cross_size:
        return False

    # Ignore the JPEG transition next to each jamb. Across the wall, a
    # window is drawn as a neutral dark stripe with lighter ink on both sides.
    profiles = []
    matches = 0
    for along in range(start + 2, end - 2):
        profile = []
        for across in range(center - radius, center + radius + 1):
            x, y = (along, across) if horizontal else (across, along)
            i = y * width + x
            r, g, b = red[i], green[i], blue[i]
            profile.append(((r + g + b) / 3, max(r, g, b) - min(r, g, b)))
        profiles.append(profile)
        for j in range(radius - inner, radius + inner + 1):
            value, chroma = profile[j]
            if chroma > 28:
                continue
            left = max((v for v, c in profile[j - 3:j] if c <= 28), default=0)
            right = max((v for v, c in profile[j + 1:j + 4] if c <= 28), default=0)
            if min(left, right) >= max(120, value + 35):
                matches += 1
                break
    if matches < 0.75 * len(profiles):
        return False
    # The stripe should remain fairly uniform along the span. Floor artwork
    # visible in ordinary doorways is usually less consistent.
    core = (profile[radius - inner:radius + inner + 1] for profile in profiles)
    return median(pstdev(value for value, _ in row) for row in zip(*core)) <= 22


def detect_windows(rgb, walls):
    """Return (ax, ay, bx, by, thickness) spans in blueprint pixels."""
    windows = []
    for horizontal in (True, False):
        bars = []
        for x0, y0, x1, y1, kind in walls:
            if kind != "solid" or ((x1 - x0 >= y1 - y0) != horizontal):
                continue
            start, end, low, high = (x0, x1, y0, y1) if horizontal else (y0, y1, x0, x1)
            bars.append((start, end, low, high))
        bars.sort()
        for start, end, low, high in bars:
            if high - low >= 3 and end - start >= 16:
                for a, b in _embedded_runs(rgb, horizontal, start, end, low, high):
                    center = (low + high) / 2
                    points = (a, center, b, center) if horizontal else (center, a, center, b)
                    windows.append((*points, high - low))
        starts = [bar[0] for bar in bars]
        for _, end, low, high in bars:
            center = (low + high) / 2
            # Match the next wall on this line, ignoring other parallel walls.
            for i in range(bisect_left(starts, end), len(bars)):
                start, _, other_low, other_high = bars[i]
                gap = start - end
                if gap > 48:
                    break
                other_center = (other_low + other_high) / 2
                if abs(center - other_center) > 2 or max(low, other_low) >= min(high, other_high):
                    continue
                if gap >= 8 and not any(a < start and b > end and lo <= center < hi
                                        for a, b, lo, hi in bars):
                    axis = (center + other_center) / 2
                    thickness = min(high - low, other_high - other_low)
                    if _has_window_ink(rgb, horizontal, axis, thickness, end, start):
                        a, b = ((end, axis), (start, axis)) if horizontal else ((axis, end), (axis, start))
                        windows.append((*a, *b, thickness))
                break
    return windows


def _embedded_runs(rgb, horizontal, start, end, low, high):
    """A dark, narrow stripe enclosed by bright ink within a solid wall box."""
    width, _, red, green, blue = rgb

    def is_stripe(along):
        indices = (range(low * width + along, high * width + along, width)
                   if horizontal else range(along * width + low, along * width + high))
        bright, dark = [], []
        for across, i in enumerate(indices):
            r, g, b = red[i], green[i], blue[i]
            if max(r, g, b) - min(r, g, b) > 30:
                continue
            if min(r, g, b) >= 190:
                bright.append(across)
            elif max(r, g, b) <= 130:
                dark.append(across)
        return bool(bright and any(bright[0] < p < bright[-1] and
                                   p - bright[0] <= 4 and bright[-1] - p <= 4 for p in dark))

    for stripe, run in groupby(range(start, end), key=is_stripe):
        if stripe:
            a, *tail = run
            b = tail[-1] + 1 if tail else a + 1
            if 8 <= b - a <= 48 and a - start >= 2 and end - b >= 2:
                yield a, b


def wall_spans(start, end, center, horizontal, windows):
    """Subtract the window intervals on this wall's center line."""
    cuts = []
    for ax, ay, bx, by, _ in windows:
        a, c, b, d = (ax, ay, bx, by) if horizontal else (ay, ax, by, bx)
        if c == d and abs(center - c) <= 1 and a < end and b > start:
            cuts.append((max(start, a), min(end, b)))
    for a, b in sorted(cuts):
        if start < a:
            yield start, a
        start = max(start, b)
    if start < end:
        yield start, end
