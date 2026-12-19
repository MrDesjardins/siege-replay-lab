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
SEAL_M = 1.6           # half of the widest window; finer sheets need more pixels
MIN_WALL_AREA = 40     # px; smaller white specks are door ticks / furniture glints

# Breakable-wall ink.  Ubisoft draws it two ways: bright yellow with near-black
# dashes on the older sheets, and dark gold/amber dots or dashes on pale floors
# (Kafe 2F is the worst case: the ink is RGB ~(60,40,0)..(146,132,17)).  Both
# are gold hue with a strong red-over-blue bias; pure red (LOS symbols) and
# white wall ink are excluded by the green and blue terms.
GOLD_MIN_R = 60
GOLD_MIN_G = 30
GOLD_MAX_B = 90
GOLD_MIN_RB = 45      # red - blue
GOLD_MIN_GB = 15      # green - blue
GOLD_MIN_RG = 3       # red - green
GOLD_MIN_CHROMA = 35
GOLD_MAX_BRIGHT = 252  # keeps near-white off the gold mask

# Dot -> chain fit.  Dots are the small marks of a dashed breakable wall.
DOT_MAX_AREA = 40
DOT_MAX_WIDTH = 6
CHAIN_LINK_GAP = 12    # px between dot centres; never bridge a door wider than this
CHAIN_PERP = 2.5       # px; absorbs the alternating sides of a dashed line
CHAIN_MERGE_GAP = 14   # px; collinear chains closer than this are one wall
CHAIN_MAX_GAP = 16     # px; hard ceiling on any bridged gap
CHAIN_MIN_DOTS = 3
CHAIN_MIN_M = 0.6      # metres; shorter chains are dash noise / furniture
CHAIN_THICKNESS = (2, 4)

# Checkered floor traps are compact two-dimensional gold blobs, unlike the
# thin dashed lines.  Classify them before dot fitting and emit as hatches.
HATCH_MIN_AREA = 100
HATCH_FILL = (0.40, 0.68)
HATCH_MIN_DIM = 12
HATCH_MAX_DIM = 60

# Nighthaven Labs draws objective markers as a dark-gold diamond around a
# bright yellow '?' glyph.  The glyph strokes are short bright dashes, so the
# breakable-wall detector mistakes them for tiny walls.  These are the verified
# glyph seed centres per sheet; only the compact glyph components around a seed
# (the hooked stroke, its separate dot and their tight gold fringe) are removed.
# The diamond frame and nearby real walls are left untouched.
NIGHTHAVEN_GLYPH_SEEDS = {
    1: ((806, 511), (927, 556)),
    2: ((1069, 352), (1087, 406), (801, 498), (888, 543)),
    3: ((843, 448), (909, 507)),
}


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
    breakable: bytes = b""                          # 0/1 mask of breakable-wall ink
    gold: bytes = b""                               # 0/1 mask of gold/amber ink
    outline: list = field(default_factory=list)     # largest footprint polygon (pixel)
    outlines: list = field(default_factory=list)    # every footprint part
    white_ok: bool = True
    notes: list = field(default_factory=list)


def _thresholds(R, G, B, ras: Raster):
    ti = ras.to_int
    hi = table(lambda v: v >= WHITE_MIN)
    white = ti(R.translate(hi)) & ti(G.translate(hi)) & ti(B.translate(hi))

    # Bright hazard yellow (older sheets) plus dark gold/amber (Kafe and other
    # pale sheets).  The old dark-adjacency requirement is dropped: on a dark
    # blueprint almost every pixel borders near-black, so it only masked the
    # real dashes.  Hue/chroma terms keep white and red ink out.
    bright = ti(bytes(1 if (r >= 150 and g >= 120 and b <= 75) else 0
                      for r, g, b in zip(R, G, B)))
    # The bright hazard pattern alternates yellow with near-black.  Keep that
    # check for the bright mask only: on a dark blue/grey sheet (Kafe) almost
    # everything borders near-black, so the dark-gold path deliberately omits
    # it.
    dk = table(lambda v: v <= 45)
    dark = ti(R.translate(dk)) & ti(G.translate(dk)) & ti(B.translate(dk))
    bright &= ras.dilate(dark, 3)

    def dark_gold(r, g, b):
        mx, mn = max(r, g, b), min(r, g, b)
        return (r >= GOLD_MIN_R and g >= GOLD_MIN_G and b <= GOLD_MAX_B
                and r - b >= GOLD_MIN_RB and g - b >= GOLD_MIN_GB
                and r - g >= GOLD_MIN_RG and mx - mn >= GOLD_MIN_CHROMA
                and mx <= GOLD_MAX_BRIGHT)

    def strong_gold(r, g, b):
        mx, mn = max(r, g, b), min(r, g, b)
        return (r >= 90 and g >= 50 and b <= 90 and r - b >= 50 and g - b >= 20
                and r - g >= 4 and mx - mn >= 50 and mx <= GOLD_MAX_BRIGHT)

    gold = ti(bytes(1 if dark_gold(r, g, b) else 0 for r, g, b in zip(R, G, B)))
    strong = ti(bytes(1 if strong_gold(r, g, b) else 0 for r, g, b in zip(R, G, B)))
    return white, bright, gold, strong


def _clear_nighthaven_objective_glyphs(path: Path, ras: Raster,
                                        bright: int, gold: int):
    """Remove confirmed Nighthaven objective '?' ink from the wall masks.

    Scoped by blueprint filename and verified seed coordinates.  At each seed
    take the bright hooked-stroke component and its small dot directly below,
    plus the compact dark-gold components that overlap those strokes (the
    anti-aliased glyph fringe).  Larger surrounding diamond-frame components
    and anything outside the glyph boxes stay intact.
    """
    stem = path.stem.lower()
    if not stem.startswith("nighthaven-"):
        return bright, gold
    try:
        number = int(stem.rsplit("-", 1)[1])
    except ValueError:
        return bright, gold
    seeds = NIGHTHAVEN_GLYPH_SEEDS.get(number)
    if not seeds:
        return bright, gold

    def box_distance(box, sx, sy):
        x0, y0, x1, y1 = box
        dx = max(x0 - sx, 0, sx - (x1 - 1))
        dy = max(y0 - sy, 0, sy - (y1 - 1))
        return math.hypot(dx, dy)

    bright_comps = ras.components(ras.to_bytes(bright))
    gold_comps = ras.components(ras.to_bytes(gold))
    clear_bright = clear_gold = 0
    for sx, sy in seeds:
        main, main_box, main_dist = None, None, 3.0
        for comp in bright_comps:
            area = comp_area(comp)
            if not 12 <= area <= 45:
                continue
            box = comp_bbox(comp)
            if box[2] - box[0] > 12 or box[3] - box[1] > 14:
                continue
            dist = box_distance(box, sx, sy)
            if dist < main_dist:
                main, main_box, main_dist = comp, box, dist
        if main is None:
            continue
        glyphs = [main]
        mx0, my0, mx1, my1 = main_box
        for comp in bright_comps:
            if comp is main:
                continue
            area = comp_area(comp)
            if not 1 <= area <= 14:
                continue
            x0, y0, x1, y1 = comp_bbox(comp)
            if x1 - x0 > 6 or y1 - y0 > 6:
                continue
            if (x1 > mx0 - 1 and x0 < mx1 + 1
                    and my1 - 1 <= y0 <= my1 + 4 and y1 <= my1 + 8):
                glyphs.append(comp)
        clear_bright |= ras.to_int(ras.paint([r for c in glyphs for r in c]))
        boxes = [comp_bbox(c) for c in glyphs]
        gx0 = min(b[0] for b in boxes) - 1
        gy0 = min(b[1] for b in boxes) - 1
        gx1 = max(b[2] for b in boxes) + 1
        gy1 = max(b[3] for b in boxes) + 1
        for comp in gold_comps:
            if comp_area(comp) > 60:
                continue
            x0, y0, x1, y1 = comp_bbox(comp)
            if x1 > gx0 and x0 < gx1 and y1 > gy0 and y0 < gy1:
                clear_gold |= ras.to_int(ras.paint(comp))
    return bright & ~clear_bright, gold & ~clear_gold


def _hatch_blobs(ras: Raster, bright: int, gold: int):
    """Checkered floor traps: compact 2-D blobs separated from dash lines.

    Only dark-gold components are classified here.  Bright hazard ink covers
    whole wall plans on some sheets, so it goes through the old thick-block
    detector instead of a per-component shape test.
    """
    found = []
    for comp in ras.components(ras.to_bytes(gold)):
        area = comp_area(comp)
        if area < HATCH_MIN_AREA:
            continue
        x0, y0, x1, y1 = comp_bbox(comp)
        w, h = x1 - x0, y1 - y0
        if not (HATCH_MIN_DIM <= w <= HATCH_MAX_DIM and HATCH_MIN_DIM <= h <= HATCH_MAX_DIM):
            continue
        fill = area / float(w * h)
        if HATCH_FILL[0] <= fill <= HATCH_FILL[1]:
            found.append(((x0 + x1) / 2, (y0 + y1) / 2, w, h))
    # Bright-yellow sheets draw the checker as a thick alternating block that
    # survives a square opening; keep that detector as well.
    thick = ras.open_sq(ras.close_sq(bright, 3), 7)
    for comp in ras.components(ras.to_bytes(thick)):
        if comp_area(comp) < 150:
            continue
        x0, y0, x1, y1 = comp_bbox(comp)
        found.append(((x0 + x1) / 2, (y0 + y1) / 2, x1 - x0, y1 - y0))
    if not found:
        return 0, found
    mask = int.from_bytes(ras.paint(
        [(int(cy - hh / 2), int(cx - ww / 2), int(cx + ww / 2))
         for cx, cy, ww, hh in found]), "big")
    return mask, found


def _line_like_gold(ras: Raster, mask: int):
    """Gold components that are dashes, dot marks or thin strokes."""
    runs = []
    for comp in ras.components(ras.to_bytes(mask)):
        area = comp_area(comp)
        if area < 4:
            continue
        x0, y0, x1, y1 = comp_bbox(comp)
        w, h = x1 - x0, y1 - y0
        small = area <= DOT_MAX_AREA and w <= DOT_MAX_WIDTH and h <= DOT_MAX_WIDTH
        thin = min(w, h) <= 6 and max(w, h) >= 8 and max(w, h) >= 2 * min(w, h)
        if small or thin:
            runs += comp
    return ras.to_int(ras.paint(runs))


def _dot_centres(ras: Raster, mask: int, m_per_px: float):
    """Small gold marks that can be linked into a dashed breakable wall."""
    dots = []
    for comp in ras.components(ras.to_bytes(mask)):
        area = comp_area(comp)
        if not (1 <= area <= DOT_MAX_AREA):
            continue
        x0, y0, x1, y1 = comp_bbox(comp)
        if x1 - x0 > DOT_MAX_WIDTH or y1 - y0 > DOT_MAX_WIDTH:
            continue
        cx = sum((r[1] + r[2]) / 2 * (r[2] - r[1]) for r in comp) / area
        cy = sum((r[0] + 0.5) * (r[2] - r[1]) for r in comp) / area
        dots.append((cx, cy, min(x1 - x0, y1 - y0)))
    return dots


def _collect_chain(dots, used, i, ux, uy):
    """Dots along one direction from i, split wherever a gap exceeds a door."""
    cand = []
    for k, (px, py, _) in enumerate(dots):
        if used[k]:
            continue
        dx, dy = px - dots[i][0], py - dots[i][1]
        proj = dx * ux + dy * uy
        perp = abs(-dx * uy + dy * ux)
        if perp <= CHAIN_PERP and -1.0 <= proj <= 600.0:
            cand.append((proj, k))
    cand.sort()
    segs, seg = [], []
    for proj, k in cand:
        if seg and proj - seg[-1][0] > CHAIN_LINK_GAP:
            if len(seg) >= CHAIN_MIN_DOTS:
                segs.append(seg)
            seg = []
        seg.append((proj, k))
    if len(seg) >= CHAIN_MIN_DOTS:
        segs.append(seg)
    segs.sort(key=lambda s: -(s[-1][0] - s[0][0]))
    return segs[0] if segs else None


def _merge_chains(chains):
    """Join collinear chains whose end points are within a door-width gap."""
    changed = True
    while changed:
        changed = False
        for x in range(len(chains)):
            for y in range(x + 1, len(chains)):
                a, b = chains[x], chains[y]
                pairs = ((a["a"], a["b"], b["a"], b["b"]),
                         (a["a"], a["b"], b["b"], b["a"]),
                         (a["b"], a["a"], b["a"], b["b"]),
                         (a["b"], a["a"], b["b"], b["a"]))
                for a0, a1, b0, b1 in pairs:
                    gap = math.dist(a1, b0)
                    if gap > CHAIN_MERGE_GAP:
                        continue
                    d1 = (a1[0] - a0[0], a1[1] - a0[1])
                    d2 = (b1[0] - b0[0], b1[1] - b0[1])
                    l1, l2 = math.hypot(*d1), math.hypot(*d2)
                    if l1 < 1 or l2 < 1:
                        continue
                    cosang = (d1[0] * d2[0] + d1[1] * d2[1]) / (l1 * l2)
                    if cosang < math.cos(math.radians(15)):
                        continue
                    ux, uy = d1[0] / l1, d1[1] / l1
                    perp = abs(-(b0[0] - a0[0]) * uy + (b0[1] - a0[1]) * ux)
                    if perp > CHAIN_PERP:
                        continue
                    chains[x] = {"a": a0, "b": b1, "dots": a["dots"] + b["dots"],
                                 "thickness": min(a["thickness"], b["thickness"]),
                                 "length": math.dist(a0, b1)}
                    del chains[y]
                    changed = True
                    break
                if changed:
                    break
            if changed:
                break
    return chains


def _fit_chains(dots, m_per_px: float):
    """Link gold dots into straight breakable-wall chains."""
    n = len(dots)
    if n < CHAIN_MIN_DOTS:
        return []
    used = [False] * n
    chains = []
    order = sorted(range(n), key=lambda k: (dots[k][1], dots[k][0]))
    for i in order:
        if used[i]:
            continue
        dirs = [(1.0, 0.0), (0.0, 1.0), (-1.0, 0.0), (0.0, -1.0)]
        near = sorted((math.dist(dots[i][:2], dots[j][:2]), j)
                      for j in range(n) if j != i and not used[j])
        for gap, j in near:
            if gap > 40:
                break
            dx, dy = dots[j][0] - dots[i][0], dots[j][1] - dots[i][1]
            length = math.hypot(dx, dy) or 1.0
            dirs.append((dx / length, dy / length))
        best = None
        for ux, uy in dirs:
            seg = _collect_chain(dots, used, i, ux, uy)
            if seg:
                length = seg[-1][0] - seg[0][0]
                if best is None or length > best[0]:
                    best = (length, seg)
        if best is None:
            used[i] = True
            continue
        _, seg = best
        idxs = [k for _, k in seg]
        for k in idxs:
            used[k] = True
        a, b = dots[seg[0][1]], dots[seg[-1][1]]
        thickness = sorted(dots[k][2] for k in idxs)[len(idxs) // 2]
        chains.append({"a": (a[0], a[1]), "b": (b[0], b[1]), "dots": len(idxs),
                       "thickness": max(CHAIN_THICKNESS[0],
                                        min(int(thickness), CHAIN_THICKNESS[1])),
                       "length": seg[-1][0] - seg[0][0]})
    chains = _merge_chains(chains)
    min_px = max(CHAIN_MIN_M / max(m_per_px, 1e-6), 6.0)
    return [c for c in chains if c["length"] >= min_px]


def _thin_segments(ras: Raster, mask: int, min_area: int = 8):
    """PCA segments for thin residual strokes the axis bar pass cannot split."""
    segs = []
    for comp in ras.components(ras.to_bytes(mask)):
        if comp_area(comp) < min_area:
            continue
        ax, ay, bx, by, thick, length = _pca_segment(comp)
        if length < 8 or thick > 6 or length < 2 * thick:
            continue
        segs.append((ax, ay, bx, by, max(2.0, min(thick, 4.0)), "breakable"))
    return segs


def _dedupe_breakable(ras: Raster, walls, segments, overlap: float = 0.6):
    """Drop breakable pieces already covered by an earlier same-kind piece."""
    accepted_walls, accepted_segs = [], []
    covered = 0

    def one(wall=None, segment=None):
        sh = Sheet(w=ras.w, h=ras.h)
        if wall is not None:
            sh.walls = [wall]
        if segment is not None:
            sh.segments = [segment]
        return ras.to_int(rasterize_walls(ras.w, ras.h, sh, ("breakable",)))

    for wall in walls:
        mask = one(wall=wall)
        total = bin(mask).count("1")
        if total and bin(mask & ras.dilate(covered, 2)).count("1") >= overlap * total:
            continue
        accepted_walls.append(wall)
        covered |= mask
    for segment in segments:
        mask = one(segment=segment)
        total = bin(mask).count("1")
        if total and bin(mask & ras.dilate(covered, 2)).count("1") >= overlap * total:
            continue
        accepted_segs.append(segment)
        covered |= mask
    return accepted_walls, accepted_segs


def _chain_geometry(chains):
    """Chain fits as pixel rects (axis-aligned) or segments (diagonal)."""
    rects, segs = [], []
    for c in chains:
        (ax, ay), (bx, by) = c["a"], c["b"]
        th = c["thickness"]
        dx, dy = bx - ax, by - ay
        if abs(dy) <= max(th, 3):
            y = (ay + by) / 2
            x0, x1 = int(round(min(ax, bx))), int(round(max(ax, bx)))
            y0 = int(round(y - th / 2))
            rects.append((x0, y0, x1, y0 + th, "breakable"))
        elif abs(dx) <= max(th, 3):
            x = (ax + bx) / 2
            y0, y1 = int(round(min(ay, by))), int(round(max(ay, by)))
            x0 = int(round(x - th / 2))
            rects.append((x0, y0, x0 + th, y1, "breakable"))
        else:
            segs.append((ax, ay, bx, by, th, "breakable"))
    return rects, segs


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
    # Bridge 1-2 px JPEG dropouts along the run before the length test; a
    # 1-px interior line otherwise breaks into pieces that fail it. Doors are
    # wider than this on every sheet (>= 5 px at Kafe's 0.18 m/px).
    # Solid only: gold furniture bits would otherwise join into breakables.
    solid = kind == "solid"
    hpart = ras.open_h((ras.close_h(mask_int, 1) | mask_int) if solid else mask_int, LINE_R)
    vpart = ras.open_v((ras.close_v(mask_int, 1) | mask_int) if solid else mask_int, LINE_R)
    rects = []
    # A run that survives the opening is already >= 2*LINE_R+1 px long; the
    # area floor only matters for 1-px lines, so keep it at that length.
    min_area = 2 * LINE_R + 1 if solid else 20
    for comp in ras.components(ras.to_bytes(hpart)):
        if comp_area(comp) >= min_area:
            rects += [(*r, kind) for r in _columns_to_rects(ras, comp, True)]
    for comp in ras.components(ras.to_bytes(vpart)):
        if comp_area(comp) >= min_area:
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


# Thin interior walls are 1-2 px anti-aliased lines over dark floor art: their
# darkest channel often stays at 160-230, below the 205 white gate. They are
# found by local contrast instead (see docs/research/MAP3D.md, wall recall).
THIN_FLOOR, THIN_CHROMA, THIN_CONTRAST, THIN_BLOB = 150, 70, 40, 5


def _thin_line_ink(path: Path, ras: Raster) -> int:
    """Light, low-chroma pixels clearly brighter than their 7x7 median.

    Broad pale areas (a THIN_BLOB square opening survives) are removed, so only
    line-like ink remains. Returns 0 when Pillow is missing or the size differs.
    """
    try:
        from PIL import Image, ImageChops, ImageFilter
    except ImportError:  # pragma: no cover - Pillow is a declared dependency
        return 0
    image = Image.open(path).convert("RGB")
    if image.size != (ras.w, ras.h):
        return 0
    r, g, b = image.split()
    lo = ImageChops.darker(ImageChops.darker(r, g), b)
    hi = ImageChops.lighter(ImageChops.lighter(r, g), b)
    chroma = ImageChops.subtract(hi, lo)
    contrast = ImageChops.subtract(lo, lo.filter(ImageFilter.MedianFilter(7)))
    mask = ImageChops.multiply(
        ImageChops.multiply(lo.point(lambda v: 255 if v >= THIN_FLOOR else 0),
                            chroma.point(lambda v: 255 if v <= THIN_CHROMA else 0)),
        contrast.point(lambda v: 255 if v >= THIN_CONTRAST else 0))
    broad = mask.filter(ImageFilter.MinFilter(THIN_BLOB)).filter(ImageFilter.MaxFilter(THIN_BLOB + 4))
    mask = ImageChops.subtract(mask, broad)
    return ras.to_int(mask.point(lambda v: 1 if v >= 128 else 0).tobytes())


def _line_shaped(comp) -> bool:
    """A 1-2 px line at least as long as a bar run: kept although under MIN_WALL_AREA."""
    ys = [y for y, _, _ in comp]
    x0 = min(x for _, x, _ in comp)
    x1 = max(x for _, _, x in comp)
    long_side = max(x1 - x0, max(ys) - min(ys) + 1)
    short_side = min(x1 - x0, max(ys) - min(ys) + 1)
    return long_side >= 2 * LINE_R + 1 and short_side <= 3

def extract_sheet(path: Path, *, white_ok: bool = True, trace_bounds=None,
                  m_per_px: float = 0.08) -> Sheet:
    w, h, R, G, B = decode_rgb(path)
    ras = Raster(w, h)
    white, bright, gold, strong = _thresholds(R, G, B, ras)
    legend = ras.rect_mask(*LEGEND)
    frame = ras.ones ^ ras.rect_mask(4, 4, w - 4, h - 4)
    keep = ras.ones ^ (legend | frame)
    if trace_bounds is not None:
        keep &= ras.rect_mask(*trace_bounds)
    white &= keep
    bright &= keep
    gold &= keep
    strong &= keep
    cleared_from = bright | gold
    bright, gold = _clear_nighthaven_objective_glyphs(path, ras, bright, gold)
    glyphs = cleared_from & ~(bright | gold)
    yellow = bright | gold

    # Floor traps (checkered gold blobs) are carried as hatches, not walls.
    hatch_mask, hatch_items = _hatch_blobs(ras, bright, strong)
    color = yellow & ~ras.dilate(hatch_mask, 3)

    # Breakable walls: link the small gold dots/dashes into straight chains.
    dots = _dot_centres(ras, color, m_per_px)
    chains = _fit_chains(dots, m_per_px)
    chain_rects, chain_segs = _chain_geometry(chains)
    chain_sheet = Sheet(w=w, h=h, white_ok=white_ok)
    chain_sheet.walls = chain_rects
    chain_sheet.segments = chain_segs
    chain_mask = ras.to_int(rasterize_walls(w, h, chain_sheet))

    # Elongated bright dashes on older sheets; skip anything already covered
    # by a fitted chain so one wall is never emitted twice.  Dark-gold floor
    # art is deliberately not passed through this morphological path: on pale
    # sheets it fuses into metre-thick blobs.
    dash = ras.close_h(bright, 6) | ras.close_v(bright, 6)
    dash = ras.close_sq(dash, 1) & ~ras.dilate(chain_mask, 2)
    dash_comps = [c for c in ras.components(ras.to_bytes(dash)) if comp_area(c) >= 20]
    dash = ras.to_int(ras.paint([r for c in dash_comps for r in c]))

    # White line ink, minus large white blobs (snow, vehicles, signs).
    blobs = ras.open_sq(white, BLOB_R)
    lines = white & ~ras.dilate(blobs, 2)
    lines = ras.close_sq(lines, 1)

    # Continuous dashes that are too large to be dots must still join the ink
    # used for the footprint and the bar decomposer, or standalone breakable
    # walls (not touching any white line) would be dropped.
    gold_line = _line_like_gold(ras, color)
    sheet = Sheet(w=w, h=h, white_ok=white_ok)
    ink = lines | gold_line | chain_mask | dash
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
    # Add thin interior wall lines inside the building only. The footprint
    # above still comes from the bright ink alone, so registration is unchanged.
    # New thin lines: local-contrast ink at least 2 px away from the bright
    # ink, so anti-aliased fringes never widen an existing wall. Then bridge
    # 1-2 px JPEG dropouts along each axis of both kinds of line ink, so a
    # broken 1-px line becomes one component (doors are wider than this).
    fresh = _thin_line_ink(path, ras) & ~ras.dilate(ink, 2)
    line_ink = fresh | (lines & near)
    bridged = ras.close_h(line_ink, 1) | ras.close_v(line_ink, 1)
    thin_ink = (fresh | bridged) & keep & near & ~ras.dilate(yellow | dash, 1) & ~ras.dilate(glyphs, 3) & ~ink
    if path.stem == "nighthaven-2":
        # The pale appliance edge continues below the printed partition.
        thin_ink &= ~ras.rect_mask(1073, 417, 1081, 429)
    if thin_ink:
        ink |= thin_ink
        comps = ras.components(ras.to_bytes(ink))

    keep_runs = []
    for comp in comps:
        if comp_area(comp) < MIN_WALL_AREA and not _line_shaped(comp):
            continue
        cm = ras.to_int(ras.paint(comp))
        inside = bin(cm & near).count("1")
        if inside >= 0.8 * comp_area(comp):
            keep_runs += comp
    wall_ink = ras.to_int(ras.paint(keep_runs))

    # Drop chain fits that sit outside the building (legend decor, floor art).
    kept = Sheet(w=w, h=h, white_ok=white_ok)
    kept_chains = []
    for c in chains:
        one = Sheet(w=w, h=h, white_ok=white_ok)
        one.walls, one.segments = _chain_geometry([c])
        mask = ras.to_int(rasterize_walls(w, h, one))
        if bin(mask & near).count("1") >= 0.6 * max(1, bin(mask).count("1")):
            kept_chains.append(c)
            kept.walls += one.walls
            kept.segments += one.segments
    chain_rects, chain_segs = kept.walls, kept.segments
    chain_mask = ras.to_int(rasterize_walls(w, h, kept))

    # Continuous dark-gold line ink (dashes that touch) is bar-shaped; pass it
    # through the bar decomposer, then keep only thin strokes so blobs and
    # floor art cannot become metre-thick "walls".  Chains and bars may
    # describe the same stroke; overlapping same-kind pieces are harmless and
    # keep the two passes independent.
    bar_ink = wall_ink & (color | dash)
    brects, bsegs = _bars(ras, bar_ink, "breakable")
    thin = []
    for x0, y0, x1, y1, kind in brects:
        if min(x1 - x0, y1 - y0) > 6:
            continue
        if min(x1 - x0, y1 - y0) < 3:
            if x1 - x0 < y1 - y0:
                cx = (x0 + x1) / 2
                x0, x1 = int(round(cx - 1.5)), int(round(cx + 1.5))
            else:
                cy = (y0 + y1) / 2
                y0, y1 = int(round(cy - 1.5)), int(round(cy + 1.5))
        thin.append((x0, y0, x1, y1, kind))
    brects = thin
    bsegs = [s for s in bsegs if s[4] <= 6]
    emitted = Sheet(w=w, h=h, white_ok=white_ok)
    emitted.walls, emitted.segments = brects, bsegs
    emitted_mask = ras.to_int(rasterize_walls(w, h, emitted, ("breakable",)))
    bsegs += _thin_segments(ras, bar_ink & ~ras.dilate(emitted_mask, 1))
    breakable_ink = (wall_ink & (color | dash)) | chain_mask
    solid_ink = wall_ink & ~ras.dilate(breakable_ink, 1)

    rects, segs = _bars(ras, solid_ink, "solid")
    soft_walls, soft_segs = _dedupe_breakable(
        ras, chain_rects + brects, chain_segs + bsegs)
    sheet.walls = rects + soft_walls
    sheet.segments = segs + soft_segs
    sheet.windows = detect_windows((w, h, R, G, B), rects)
    for cx, cy, hw, hh in hatch_items:
        if near & ras.rect_mask(int(cx - hw / 2), int(cy - hh / 2),
                                int(cx + hw / 2) + 1, int(cy + hh / 2) + 1):
            sheet.hatches.append((cx, cy, hw, hh))
    # Rooms behind wide windows leak out of the first footprint. Seal wider gaps
    # and add only space that is then enclosed; the wall choice above is unchanged.
    seal = min(40, round(SEAL_M / m_per_px))
    if parts and seal > CLOSE_R:
        sealed = ras.close_sq(ras.to_int(ras.paint(big)), seal)
        rooms = ras.to_int(ras.fill_holes(ras.to_bytes(sealed))) & ~sealed
        joined = ras.fill_holes(ras.to_bytes(ras.close_sq(foot_i | rooms, 4)))
        blobs_f = ras.components(joined)
        top = comp_area(blobs_f[0])
        parts = [c for c in blobs_f if comp_area(c) >= max(400, 0.12 * top)]
        foot = ras.paint([r for c in parts for r in c])
    sheet.footprint = foot
    sheet.outlines = [o for o in (trace_outline(ras, ras.paint(c)) for c in parts) if len(o) >= 3]
    sheet.outline = sheet.outlines[0] if sheet.outlines else []
    sheet.solid = ras.to_bytes(solid_ink)
    sheet.breakable = ras.to_bytes(breakable_ink)
    sheet.gold = ras.to_bytes(color)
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
