"""Room names, bomb markers and a wall comparison from rainbowreplays.com map pages.

Each map page carries one inline SVG per floor, drawn in metres: walls, windows,
room labels and bomb markers. Every floor is a shifted crop of one frame, and a
faint "ghost" of the other floors gives the shift. This tool stacks the floors,
fits one similarity transform from that frame to our official-sheet pixels by
matching walls, and writes label positions in sheet pixels. Nothing here changes
the published map JSON; the wall comparison is a report only.

The drawings and room labels are RainbowReplays' work. Their terms
(https://rainbowreplays.com/terms/#map-images) allow reuse with a credit and
link, which the generated files and the UI carry. Pages and images stay in the
ignored ``out/rainbowreplays/`` folder.

    python research/map3d/room_labels.py --fetch            # pages and callout images
    powershell -File research/map3d/ocr_labels.ps1 ...      # small labels, see --prepare-ocr
    python research/map3d/room_labels.py                    # fit and print the report
    python research/map3d/room_labels.py --write            # also write labels and wall report

The fit needs numpy and scipy (research only; the app does not use them). Put
them on PYTHONPATH, for example from ``out/fitlibs``.
"""
from __future__ import annotations

import argparse
import difflib
import hashlib
import html
import inspect
import json
import math
import re
import statistics
import time
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
MAPS = ROOT / "research" / "map3d"
CACHE = ROOT / "out" / "rainbowreplays"
REPORT = MAPS / "rooms" / "room_labels.json"
UI_DATA = ROOT / "ui" / "src" / "lib" / "roomLabelData.ts"
SITE = "https://rainbowreplays.com"
FETCHED = "2026-12-14"  # change when --fetch is run again on an empty cache
W, H = 1600, 900
# Our slug -> site slug. The site has no Close Quarter or Hereford page.
PAGES = {
    "bank": "bank", "border": "border", "calypso": "calypso-casino", "chalet": "chalet",
    "clubhouse": "clubhouse", "coastline": "coastline", "consulate": "consulate",
    "emeraldplains": "emerald-plains", "favela": "favela", "fortress": "fortress", "house": "house",
    "kafe": "kafe-dostoyevsky", "kanal": "kanal", "lair": "lair", "nighthaven": "nighthaven-labs",
    "oregon": "oregon", "outback": "outback", "plane": "presidential-plane", "skyscraper": "skyscraper",
    "stadiumalpha": "stadium", "stadiumbravo": "stadium-bravo", "themepark": "theme-park",
    "tower": "tower", "villa": "villa", "yacht": "yacht",
}

# Pairings read off the sheets by eye where the traced walls are too cluttered or
# missing: (our floor index per site floor, quarter turns). None has no plan here.
PINNED = {"plane": ((0, 1, 2), 1), "tower": ((None, 0, 1, None), 0)}


def fetch() -> None:
    (CACHE / "html").mkdir(parents=True, exist_ok=True)
    (CACHE / "img").mkdir(parents=True, exist_ok=True)

    def get(url: str, path: Path) -> None:
        if path.exists():
            return
        request = urllib.request.Request(url, headers={"User-Agent": "map-label-research/1"})
        with urllib.request.urlopen(request, timeout=60) as response:
            path.write_bytes(response.read())
        time.sleep(1)

    for page in PAGES.values():
        target = CACHE / "html" / f"{page}.html"
        get(f"{SITE}/maps/{page}/", target)
        text = target.read_text(encoding="utf8")
        for image in sorted(set(re.findall(r'src="/maps/img/([\w-]+\.png)"', text))):
            get(f"{SITE}/maps/img/{image}", CACHE / "img" / image)


def prepare_ocr() -> None:
    """Enlarge each callout image and keep only its light text, for ocr_labels.ps1."""
    from PIL import Image

    (CACHE / "ocr_in").mkdir(exist_ok=True)
    (CACHE / "ocr").mkdir(exist_ok=True)
    for path in (CACHE / "img").glob("*.png"):
        image = Image.open(path).convert("L")
        image = image.resize((3200, image.height * 3200 // image.width), Image.LANCZOS)
        image.point(lambda v: 255 - max(0, min(255, (v - 125) * 3))).save(CACHE / "ocr_in" / path.name)


# --- Reading the page ---------------------------------------------------------

def path_points(d: str) -> list[list[tuple[float, float]]]:
    """Absolute M/L/Z subpaths as point lists; closed ones repeat their start."""
    out: list[list[tuple[float, float]]] = []
    for op, args in re.findall(r"([MLZ])([^MLZ]*)", d):
        if op == "Z":
            if out and out[-1]:
                out[-1].append(out[-1][0])
            continue
        n = [float(v) for v in re.findall(r"-?\d*\.?\d+", args)]
        points = list(zip(n[::2], n[1::2]))
        if op == "M":
            out.append(points)
        else:
            out[-1].extend(points)
    return out


def segments(d: str) -> list[tuple[float, float, float, float]]:
    return [(*a, *b) for sub in path_points(d) for a, b in zip(sub, sub[1:])]


def parse_page(text: str) -> list[dict]:
    """One record per floor, all in the first floor's frame."""
    floors = []
    for match in re.finditer(r'<svg class="plan"[^>]*aria-label="([^"]+)"', text):
        body = text[match.start():text.index("</svg>", match.start())]
        paths: dict[str, list[str]] = {}
        for cls, d in re.findall(r'<path class="([\w -]+)" d="([^"]+)"', body):
            paths.setdefault(cls, []).append(d)
        tags = re.findall(r'<text class="room-t"([^>]*)>([^<]*)</text>', body)
        rooms = []
        for attrs, name in tags:
            at = {k: float(v) for k, v in re.findall(r'\b(x|y|font-size)="([-\d.]+)"', attrs)}
            rooms.append({"name": " ".join(html.unescape(name).split()), "x": at["x"], "y": at["y"], "size": at["font-size"]})
        sites = [{"x": float(x), "y": float(y), "name": " ".join(html.unescape(name).split())}
                 for x, y, name in re.findall(
                     r'<g transform="translate\(([-\d.]+) ([-\d.]+)\)"[^>]*>\s*<circle class="site".*?<text class="site-t"[^>]*>([^<]*)<', body, re.S)]
        bombs = [(float(x), float(y) + float(r)) for x, y, r in
                 re.findall(r'<path class="bomb" d="M([-\d.]+) ([-\d.]+)l([\d.]+)', body)]
        every = re.findall(r'class="room-t"', body)
        assert len(every) == len(rooms), f"{match.group(1)}: unread room label"
        floors.append({"label": re.sub(r"^.* (\S+) floor plan$", r"\1", html.unescape(match.group(1))),
                       "paths": paths, "rooms": rooms, "sites": sites, "bombs": bombs})
    _stack(floors)
    return floors


def _stack(floors: list[dict]) -> None:
    """Find each floor's shift to floor 0: a ghost is another floor's outline, moved."""
    shapes = [[path_points(d) for d in f["paths"].get("wall", [])] for f in floors]

    def shift(i: int, j: int):
        """Add to floor j coordinates to reach floor i, or None."""
        for ghost in floors[i]["paths"].get("ghost", []):
            g = path_points(ghost)
            for w in shapes[j]:
                if [len(s) for s in g] != [len(s) for s in w]:
                    continue
                deltas = [(a[0] - b[0], a[1] - b[1]) for s, t in zip(g, w) for a, b in zip(s, t)]
                dx = sorted(d[0] for d in deltas)[len(deltas) // 2]
                dy = sorted(d[1] for d in deltas)[len(deltas) // 2]
                if all(abs(a - dx) < .16 and abs(b - dy) < .16 for a, b in deltas):
                    return dx, dy
        return None

    floors[0]["shift"] = (0.0, 0.0)
    for _ in floors:
        for i, a in enumerate(floors):
            for j, b in enumerate(floors):
                if "shift" in a and "shift" not in b:
                    found = shift(i, j)
                    if found:
                        b["shift"] = (found[0] + a["shift"][0], found[1] + a["shift"][1])
    for f in floors:
        dx, dy = f["shift"]  # KeyError here means a ghost did not match its floor
        move = lambda s: (s[0] + dx, s[1] + dy, s[2] + dx, s[3] + dy)
        f["walls"] = [move(s) for c in ("wall", "iwall") for d in f["paths"].get(c, []) for s in segments(d)]
        f["soft"] = [move(s) for d in f["paths"].get("soft", []) for s in segments(d)]
        f["windows"] = [move(s) for d in f["paths"].get("window", []) for s in segments(d)]
        for item in f["rooms"] + f["sites"]:
            item["x"] += dx
            item["y"] += dy
        f["bombs"] = [(x + dx, y + dy) for x, y in f["bombs"]]


# --- Our geometry in sheet pixels ---------------------------------------------

def our_floors(slug: str) -> tuple[dict, list[dict]]:
    data = json.loads((MAPS / f"{slug}.json").read_text(encoding="utf8"))
    floors = []
    for floor in data["floors"]:
        (a, b, e), (c, d, f) = floor.get("pixelToWorld") or data["registration"]["pixelToWorld"]
        det = a * d - b * c

        def px(p):
            x, y = p[0] - e, p[1] - f
            return ((d * x - b * y) / det, (a * y - c * x) / det)

        walls = [(*px(w["a"]), *px(w["b"])) for w in floor["walls"]]
        soft = [(*px(w["a"]), *px(w["b"])) for w in floor["walls"] if w["kind"] == "breakable"]
        windows = [(*px(w["a"]), *px(w["b"])) for w in floor.get("windows") or []]
        floors.append({"name": floor["name"], "sheet": floor["sheet"], "walls": walls + windows, "soft": soft})
    return data, floors


# --- Fitting ------------------------------------------------------------------

def _sample(segs, step):
    import numpy as np
    out = []
    for x0, y0, x1, y1 in segs:
        n = max(1, math.ceil(math.hypot(x1 - x0, y1 - y0) / step))
        t = (np.arange(n) + .5) / n
        out.append(np.stack([x0 + (x1 - x0) * t, y0 + (y1 - y0) * t], 1))
    return np.concatenate(out) if out else np.zeros((0, 2))


def _field(points, shape, scale=1.0, origin=(0.0, 0.0)):
    """Distance, in input units, from each cell to the nearest point."""
    import numpy as np
    from scipy.ndimage import distance_transform_edt
    grid = np.ones(shape, bool)
    ij = np.floor((points - origin) * scale).astype(int)
    ok = (ij[:, 0] >= 0) & (ij[:, 1] >= 0) & (ij[:, 0] < shape[1]) & (ij[:, 1] < shape[0])
    grid[ij[ok, 1], ij[ok, 0]] = False
    return distance_transform_edt(grid) / scale if not grid.all() else np.full(shape, 1e6)


def _look(field, points, scale=1.0, origin=(0.0, 0.0), outside=1e3):
    import numpy as np
    ij = np.floor((points - origin) * scale).astype(int)
    ok = (ij[:, 0] >= 0) & (ij[:, 1] >= 0) & (ij[:, 0] < field.shape[1]) & (ij[:, 1] < field.shape[0])
    out = np.full(len(points), outside)
    out[ok] = field[ij[ok, 1], ij[ok, 0]]
    return out


def search(site: list[dict], ours: list[dict], pinned=None) -> list:
    """Floor pairings, turns, scales and shifts worth refining, over the whole sheet."""
    import itertools

    import numpy as np
    from scipy.fft import irfft2, next_fast_len, rfft2

    q = 4  # coarse cells are 4 sheet pixels
    cw, ch = W // q, H // q
    size = (next_fast_len(ch * 3, True), next_fast_len(cw * 2, True))
    soft = lambda d, sigma: np.exp(-(d / sigma) ** 2 / 2)
    s_pts = [_sample(f["walls"], .1) for f in site]
    o_pts = [_sample(f["walls"], 1.0) for f in ours]
    o_glow, o_ink = [], []
    for p in o_pts:
        glow, ink = np.zeros(size, "f4"), np.zeros(size, "f4")
        glow[:ch, :cw] = soft(_field(p, (ch, cw), 1 / q), 6.0)
        ij = (p / q).astype(int)
        ink[np.clip(ij[:, 1], 0, ch - 1), np.clip(ij[:, 0], 0, cw - 1)] = 1
        o_glow.append(rfft2(glow))
        o_ink.append((rfft2(ink), ink.sum()))
    slots = list(range(len(ours))) + [None] * max(0, len(site) - len(ours))
    pairings = [pinned[0]] if pinned else sorted(set(itertools.permutations(slots, len(site))), key=str)
    allp = np.concatenate(s_pts)
    tops = []
    for turn in [pinned[1]] if pinned else range(4):
        c, s = [(1, 0), (0, 1), (-1, 0), (0, -1)][turn]
        rot = np.array([[c, -s], [s, c]], float)
        low = (allp @ rot.T).min(0)
        span = np.ptp(allp @ rot.T, axis=0)
        for scale in np.geomspace(4.2, 24, 45):
            if (span * scale / q > (cw * 1.1, ch * 1.1)).any():
                continue
            cell = {}
            for i, p in enumerate(s_pts):
                ij = ((p @ rot.T - low) * scale / q).astype(int)
                ink = np.zeros(size, "f4")
                ink[ij[:, 1], ij[:, 0]] = 1
                pad = 6  # glow around the shape, wrapped indices undone by the roll
                shape = (int(span[1] * scale / q) + 2 * pad + 2, int(span[0] * scale / q) + 2 * pad + 2)
                glow = np.zeros(size, "f4")
                glow[:shape[0], :shape[1]] = soft(_field(ij * q + pad * q + .5, shape, 1 / q), 6.0)
                glow = rfft2(np.roll(glow, (-pad, -pad), (0, 1)))
                count, ink = ink.sum(), rfft2(ink)
                for j in range(len(ours)):
                    f = np.maximum(irfft2(o_glow[j] * np.conj(ink), size), 0) / count
                    r = np.maximum(irfft2(o_ink[j][0] * np.conj(glow), size), 0) / max(o_ink[j][1], 1)
                    both = 2 * f * r / (f + r + 1e-6)
                    y, x = np.unravel_index(both.argmax(), size)
                    ty = (y if y < size[0] * .7 else y - size[0]) * q
                    tx = (x if x < size[1] * .7 else x - size[1]) * q
                    cell[i, j] = (both[y, x], tx - low[0] * scale, ty - low[1] * scale)
            total = lambda pair: sum(len(s_pts[i]) * cell[i, j][0] for i, j in enumerate(pair) if j is not None) / len(allp)
            pair = max(pairings, key=total)
            tops.append((total(pair), turn, scale, pair, {i: cell[i, j][1:] for i, j in enumerate(pair) if j is not None}))
    tops.sort(key=lambda t: -t[0])
    distinct = []
    for t in tops:
        if all(t[1] != u[1] or abs(math.log(t[2] / u[2])) > .1 for u in distinct):
            distinct.append(t)
        if len(distinct) == 4:
            break

    return [[turn, scale, list(pair), {str(i): s for i, s in shifts.items()}] for _, turn, scale, pair, shifts in distinct]


def fit(site: list[dict], ours: list[dict], starts: list) -> dict:
    """Fit scale, rotation and a shift per floor by two-way wall agreement.


    Floors are paired and placed independently, so agreement between their
    shifts (``frameShift``, metres at the shared scale) is a check on the
    pairing, not an input to it. ``v`` uses the floor's own scale: the sheets
    are perspective renders, so upper floors are drawn slightly larger.
    """
    import numpy as np
    from scipy.optimize import minimize

    soft = lambda d, sigma: np.exp(-(d / sigma) ** 2 / 2)
    s_pts = [_sample(f["walls"], .1) for f in site]
    o_pts = [_sample(f["walls"], 1.0) for f in ours]
    allp = np.concatenate(s_pts)
    res = 8.0  # cells per metre for the site's distance fields
    origin = allp.min(0) - 6
    shape = tuple(int(v) for v in ((np.ptp(allp, axis=0) + 12) * res)[::-1])
    s_field = [_field(p, shape, res, origin) for p in s_pts]
    o_field = [_field(p, (H, W)) for p in o_pts]

    def apply(v, p):
        a, b = v[0] * math.cos(v[1]), v[0] * math.sin(v[1])
        return p @ np.array([[a, b], [-b, a]]) + (v[2], v[3])

    def undo(v, p):
        a, b = v[0] * math.cos(v[1]), v[0] * math.sin(v[1])
        return (p - (v[2], v[3])) @ np.array([[a, -b], [b, a]]) / v[0] ** 2

    def agreement(v, i, j, sigma):
        f = soft(_look(o_field[j], apply(v, s_pts[i])) / v[0], sigma).mean()
        r = soft(_look(s_field[i], undo(v, o_pts[j]), res, origin), sigma).mean()
        return 2 * f * r / (f + r + 1e-9)

    def refine(v, i, j, free, sigmas=(1.0, .5, .3)):
        v = np.array(v, float)
        step = np.array([v[0] * .03, .02, 8, 8])
        for sigma in sigmas:
            def loss(u, base=v):
                w = base.copy()
                w[free] = u
                return -agreement(w, i, j, sigma)
            start = v[free]
            simplex = np.array([start] + [start + d for d in np.diag(step[free])])
            v = v.copy()
            v[free] = minimize(loss, start, method="Nelder-Mead",
                               options={"initial_simplex": simplex, "xatol": 1e-4, "fatol": 1e-6, "maxiter": 400}).x
        return v

    candidates = []
    # All floors share one frame, so also try every floor at each other floor's shift.
    starts = [[turn, scale, pair, {i: shifts[j] for i in shifts}] for turn, scale, pair, shifts in starts for j in shifts] + starts
    for turn, scale, pair, shifts in starts:
        shifts = {int(i): s for i, s in shifts.items()}
        own = {i: refine([scale, turn * math.pi / 2, *shifts[i]], i, pair[i], [0, 1, 2, 3]) for i in shifts}
        marks = {i: agreement(v, i, pair[i], .3) for i, v in own.items()}
        # One scale and rotation per map, led by the floors that agree best.
        weight = {i: marks[i] ** 3 * len(s_pts[i]) for i in own}
        whole = sum(weight.values())
        shared_scale = math.exp(sum(weight[i] * math.log(own[i][0]) for i in own) / whole)
        shared_angle = sum(weight[i] * own[i][1] for i in own) / whole
        final = {i: refine([shared_scale, shared_angle, *own[i][2:]], i, pair[i], [2, 3], (.6, .3)) for i in own}
        score = sum(agreement(v, i, pair[i], .3) * len(s_pts[i]) for i, v in final.items()) / len(allp)
        candidates.append((score, pair, final, own, marks))
    candidates.sort(key=lambda c: -c[0])
    score, pair, final, own, marks = candidates[0]
    lead = max(final, key=lambda i: agreement(final[i], i, pair[i], .3) * len(s_pts[i]))

    floors = []
    for i, p in enumerate(s_pts):
        row = {"site": site[i]["label"], "ours": None}
        floors.append(row)
        # A floor with too little to match takes the lead floor's shift.
        v = final.get(i)
        mark = agreement(v, i, pair[i], .3) if v is not None else 0
        row["agreement"] = round(float(mark), 3)
        shared = v if v is not None else final[lead]
        centre = np.array([(p[:, 0].min() + p[:, 0].max()) / 2, (p[:, 1].min() + p[:, 1].max()) / 2])
        if v is not None and abs(math.log(own[i][0] / v[0])) < .08 and abs(own[i][1] - v[1]) < .05 and marks[i] >= mark:
            v, mark = own[i], marks[i]
            row["agreement"] = round(float(mark), 3)
        row["v"] = [float(x) for x in (v if v is not None else shared)]
        moved = apply(shared, centre[None])[0] - apply(final[lead], centre[None])[0]
        row["frameShift"] = [round(float(x), 2) for x in moved / final[lead][0]]
        row["matchByFloor"] = {o["name"]: round(float((_look(o_field[j], apply(row["v"], p)) / row["v"][0] < .5).mean()), 3) for j, o in enumerate(ours)}
        if v is None:
            continue
        j = pair[i]
        row["ours"], row["sheet"], row["metresPerPixel"] = ours[j]["name"], ours[j]["sheet"], round(1 / float(v[0]), 5)
        d = _look(o_field[j], apply(v, p)) / v[0]
        back = _look(s_field[i], undo(v, o_pts[j]), res, origin)
        row["medianMetres"] = round(float(np.median(d[d < 1])), 2) if (d < 1).any() else None
        row["siteWallsMatched"] = round(float((d < .5).mean()), 3)
        row["ourWallsMatched"] = round(float((back < .5).mean()), 3)
    return {"v": [float(x) for x in final[lead]], "score": round(float(score), 3), "floors": floors}


def cached_fit(slug: str) -> dict:
    """The fit for one map, kept until the page, our walls or the fitter change."""
    stored = CACHE / "fits" / f"{slug}.json"
    inputs = (CACHE / "html" / f"{PAGES[slug]}.html", MAPS / f"{slug}.json")
    key = hashlib.sha256(b"".join(p.read_bytes() for p in inputs)
                         + (inspect.getsource(fit) + repr(PINNED.get(slug))).encode()).hexdigest()
    if stored.exists():
        result = json.loads(stored.read_text(encoding="utf8"))
        if result.get("key") == key:
            return result
    coarse = CACHE / "coarse" / f"{slug}.json"
    for folder in (stored.parent, coarse.parent):
        folder.mkdir(exist_ok=True)
    site, ours = parse_page(inputs[0].read_text(encoding="utf8")), our_floors(slug)[1]
    if not coarse.exists():  # delete this file to search again after a sheet or page change
        coarse.write_text(json.dumps(search(site, ours, PINNED.get(slug)), default=float), encoding="utf8")
    result = {"key": key, **fit(site, ours, json.loads(coarse.read_text(encoding="utf8")))}
    stored.write_text(json.dumps(result, indent=1), encoding="utf8")
    return result


# --- Small labels that only the callout images carry --------------------------

def squash(name: str) -> str:
    return re.sub(r"[^a-z0-9]", "", name.lower())


def listed_rooms(text: str) -> list[list[str]]:
    """The page's written callout list, one list per floor."""
    part = text[text.index('class="callout-cols"'):]
    part = part[:part.index("</section>")]
    return [[" ".join(html.unescape(n).split()) for n in re.findall(r"<li[^>]*>([^<]+)", block)]
            for block in re.findall(r"<h3[^>]*>.*?</ul>", part, re.S)]


def image_labels(page: str, floor: dict, names: list[str]) -> tuple[list[dict], list[str], float]:
    """Rooms in ``names`` the SVG leaves out, placed by OCR of the callout image.

    The labels both have fix the image's scale and origin. Returns the rooms,
    the names that could not be read, and the worst disagreement in metres.
    """
    label = {"Basement": "basement"}.get(floor["label"], floor["label"].lower())
    lines = json.loads((CACHE / "ocr" / f"{page}-{label}-callouts.json").read_text(encoding="utf-8-sig"))
    runs = []
    for line in lines:
        words = line["words"]
        for i in range(len(words)):
            for j in range(i + 1, len(words) + 1):
                w = words[i:j]
                x0, x1 = w[0]["x"], w[-1]["x"] + w[-1]["w"]
                y0, y1 = min(v["y"] for v in w), max(v["y"] + v["h"] for v in w)
                runs.append((squash("".join(v["t"] for v in w)), (x0 + x1) / 2, (y0 + y1) / 2, x1 - x0, len(w) == len(words)))

    clear = lambda r: True

    def find(name):
        want = squash(name)
        # Prefer a whole printed line, so "Hallway" does not match "Executive Hallway".
        scored = [(difflib.SequenceMatcher(None, want, r[0]).ratio() - (0 if r[4] else .08), r) for r in runs if clear(r)]
        best = max(scored, key=lambda s: s[0], default=(0, None))
        return best[1] if best[0] >= .8 else None

    known = [(r, hit) for r in floor["rooms"] if (hit := find(r["name"]))]
    if len(known) < 2:
        return [], names, 0.0
    dx, dy = floor["shift"]
    mean = statistics.fmean
    while True:
        # Image = k * metres + origin, one k for both axes; drop misread labels one by one.
        sx = [r["x"] - dx for r, _ in known]; sy = [r["y"] - dy for r, _ in known]
        ix = [h[1] for _, h in known]; iy = [h[2] for _, h in known]
        cov = sum((a - mean(sx)) * (b - mean(ix)) for a, b in zip(sx, ix)) + sum((a - mean(sy)) * (b - mean(iy)) for a, b in zip(sy, iy))
        var = sum((a - mean(sx)) ** 2 for a in sx) + sum((a - mean(sy)) ** 2 for a in sy)
        k = cov / var
        ox, oy = mean(ix) - k * mean(sx), mean(iy) - k * mean(sy)
        off = [math.hypot(k * a + ox - b, k * c + oy - d) / k for a, b, c, d in zip(sx, ix, sy, iy)]
        worst = max(off)
        if worst < .3 or len(known) <= 3:
            break
        known.pop(off.index(worst))
    taken = [((r["x"] - dx) * k + ox, (r["y"] - dy) * k + oy) for r in floor["rooms"]]
    clear = lambda r: all(math.hypot(r[1] - u, r[2] - v) > .5 * k for u, v in taken)
    # Glyph width per character gives the print size relative to the SVG's font size.
    per = statistics.median(h[3] / k / max(1, len(r["name"])) / r["size"] for r, h in known)
    rooms, lost = [], []
    for name in names:
        hit = find(name)
        if not hit:
            lost.append(name)
            continue
        taken.append((hit[1], hit[2]))
        size = hit[3] / k / len(name) / per
        rooms.append({"name": name, "x": (hit[1] - ox) / k + dx, "y": (hit[2] - oy) / k + dy,
                      "size": round(min(1.14, max(.3, size)), 2), "image": True})
    return rooms, lost, worst


def run(slug: str) -> dict:
    page = PAGES[slug]
    text = (CACHE / "html" / f"{page}.html").read_text(encoding="utf8")
    site = parse_page(text)
    data, _ = our_floors(slug)
    result = cached_fit(slug)
    lists = listed_rooms(text)
    assert len(lists) == len(site), slug
    for row, f, names in zip(result["floors"], site, lists):
        have = {squash(r["name"]) for r in f["rooms"]}
        more, row["unplaced"], row["imageFit"] = image_labels(page, f, [n for n in names if squash(n) not in have])
        row["imageFit"] = round(row["imageFit"], 2)
        scale, angle, tx, ty = row["v"]
        a, b = scale * math.cos(angle), scale * math.sin(angle)
        place = lambda x, y: [round(a * x - b * y + tx, 1), round(b * x + a * y + ty, 1)]
        row["rooms"] = [{"name": r["name"], "at": place(r["x"], r["y"]), "size": round(r["size"] * scale, 1),
                         **({"image": True} if r.get("image") else {})} for r in f["rooms"] + more]
        row["walls"] = [place(*s[:2]) + place(*s[2:]) for s in f["walls"]]
        bombs = f["bombs"]
        row["bombs"] = [place(*p) for p in bombs]
        row["sites"] = []
        for s in f["sites"]:
            # The page puts a site's name midway between its two bombs.
            pairs = [(math.hypot((p[0] + q[0]) / 2 - s["x"], (p[1] + q[1]) / 2 - s["y"]), i, j)
                     for i, p in enumerate(bombs) for j, q in enumerate(bombs) if i < j]
            near = min(pairs, default=(9, 0, 0))
            row["sites"].append({"name": s["name"], "bombs": [row["bombs"][n] for n in near[1:]] if near[0] < .2 else []})
    # Consulate's Servers/Tellers site has one bomb on each of two floors. Its name sits
    # on one of them, so the bomb no same-floor site uses belongs to it on both.
    for s in [s for row in result["floors"] for s in row["sites"] if not s["bombs"]]:
        for row in result["floors"]:
            used = [b for o in row["sites"] if o is not s for b in o["bombs"]]
            spare = [b for b in row["bombs"] if b not in used]
            if not spare:
                continue
            if s in row["sites"]:
                s["bombs"] = spare
            else:
                row["sites"].append({"name": s["name"], "bombs": spare})
    (mx, my, _), _ = data["registration"]["pixelToWorld"]
    result.update(map=slug, page=f"{SITE}/maps/{page}/", registration=data["registration"]["status"],
                  siteMetresPerPixel=round(1 / result["v"][0], 5), ourMetresPerPixel=round(math.hypot(mx, my), 5),
                  rotationDegrees=round(math.degrees(result["v"][1]), 2))
    return result


# Printed names that differ from the source's (docs/research/ROOM_LABELS.md#corrected-names). The record
# keeps the source name. Order of trust: the player's own callouts; the game's site name for a room holding
# a bomb; plain spelling; then a name both r6calls.com and r6maps give that spot. None prints nothing.
RENAMED = {
    "bank:1": {"Teller Office": "Tellers' Office", "Printer Room Open Area": "Open Area", "Hallway ADD": "Office Hallway",
               "Mechanical Room": "Electrical Room"},
    "bank:2": {"Secretary": "Front Desk", "Skylight Stairwell": "Main Stairs"},
    "border:1": {"Stock": "Supply Room", "Customs": "Customs Inspections", "Bathroom B": "Bathroom", "Prison": "Detention",
                 "Prison Corridor": "Supply Corridor", "Reception": "Waiting Room", "Main Hallway": "Main Lobby",
                 "Mainstairs": "Main Stairs", "Ventilation": "Ventilation Room"},
    "border:2": {"Lockers": "Armory Lockers", "Lockers Office": "Armory Desk", "Breakroom": "Break Room",
                 "Mainhallway03": "Main Hallway", "Mainstairs": "Main Stairs", "Sidestairs": "Side Stairs",
                 "Sidestairs B": "Side Stairs"},
    "calypso:1": {"Vault Access": "Vault Checkpoint"},
    "chalet:1": {"Ski Garage": "Snowmobile Garage", "Ski Stairs": "Garage Stairs", "Cellar Big": "Wine Cellar",
                 "Cellar Small": "Wine Stock", "Bluecellar": "Blue Cellar", "Librarystairs": "Library Stairs",
                 "Hallway Cellar 1": "Basement Hallway", "Hallway Cellar 2": "Basement Hallway",
                 "Hallway Cellar 3": "Basement Hallway", "West Main Cellar Stairs Bottom": "Main Stairs"},
    "chalet:2": {"Game Room": "Gaming Room", "Dining": "Dining Room", "Barstock": "Bar Stock", "Fire Place": "Fireplace",
                 "Trophy2": "Trophy", "Trophystairs Bottom": "Trophy Stairs", "Library Stairs 3": "Library Stairs"},
    "chalet:3": {"Bedroom": "Master Bedroom", "Trophystairs Top": "Trophy Stairs"},
    "clubhouse:1": {"Arsenal": "Arsenal Room"},
    "clubhouse:2": {"Bar / Stage": "Stage", "Merchandise Room": "Stock Room"},
    "clubhouse:3": {"Surveillance Room": "CCTV Room"},
    "coastline:1": {"Main Bar": "Sunrise Bar", "Private Bar": "Blue Bar", "Cliff Balcony": "Sun Room", "Restrooms": "Toilets"},
    # The player's own callouts, 2026-12-14.
    "coastline:2": {"Corridor 2": "Luggage", "Takeaway Bar": "Aqua", "Private Lounge": "Theater", "Deck Entrance": "Guitar",
                    "Backstage Lounge": "VIP", "Private Bedroom": "Penthouse"},
    "consulate:1": {"Archive": "Servers", "Spiralcorridor": "Spiral Corridor"},
    "emeraldplains:1": {"INT - Fireplace": "Fireplace", "Stairs - East": "East Stairs", "Stairs - West": "West Stairs"},
    "emeraldplains:2": {"Vault": "Private Gallery"},
    "favela:2": {"Football Hall": "Blue Bedroom", "Pink Apartment": "Solarium"},
    "favela:3": {"Storage & Shelves": "Storage"},
    "fortress:2": {"Office": "Commander's Office", "Game Room": "Games Room"},
    "house:1": {"Storage Room": "Depot", "Basement Stairs": "Kitchen Stairs", "Understairs": "Under Stairs"},
    "house:2": {"Family Room": "TV Room", "Faimly Room Stairs": "TV Room Stairs"},
    "house:3": {"Girls Room": "Pink Room", "Girls Walk In": "Pink Room Walk In", "Kids Bedroom": "Car Room",
                "2nd Floor Cdoor": "2nd Floor Corridor", "Upper Hallway (lobby)": "Upper Hallway"},
    "kafe:1": {"Dining Room": "VIP"},
    "kafe:3": {"Bar and Mezzanines": "Bar"},
    "kanal:2": {"Kayak": "Kayaks", "Boat Supplies": "Supply Room"},
    "kanal:4": {"Servers": "Server Room"},
    "lair:3": {"Operationnal": "Operational"},
    "nighthaven:1": {"Amimus": "Animus", "Tankwindow": "Tank Window"},
    "nighthaven:2": {"Controlroom": "Control Room"},
    "nighthaven:3": {"It": "IT"},
    "oregon:1": {"Storage": "Supply Room", "Laundry": "Laundry Room", "Hall": "Basement Corridor", "Back Stair": "Tower Stairs"},
    "oregon:2": {"Freezer": "White Stairs"},
    "oregon:3": {"Dorms": "Dorms Main Hall", "Security Corridor": "White Stairs"},
    "outback:1": {"Cowboy Room": "Red Bedroom", "Native Room": "Green Bedroom"},
    "plane:1": {"Side Hall": "Technical"},
    "plane:2": {"Staff Bathroom": "Laundry"},
    "plane:3": {"Cockpit": "Cabin"},
    "skyscraper:1": {"Bbq": "BBQ"},
    "skyscraper:2": {"Exhibition": "Exhibition Room", "Office/Supplies": "Office"},
    "stadiumalpha:2": {"New Room 1": "Target Hallway", "Masterbed": "Master Bedroom"},
    "stadiumalpha:3": {"Tv Room": "TV Room"},
    "stadiumbravo:2": {"Not Sure": None},
    "stadiumbravo:3": {"Bathroom (Border)": "Bathroom"},
    "themepark:1": {"Drugslab": "Lab", "Drug Packaging": "Storage", "Conector": "Connector", "Barrelroom": "Barrel Room", "Pinkstairs": "Arcade Stairs",
                    "Hallwaymidstairs": "Mid Stairs Hallway", "Behind Double Stairs1": "Behind Double Stairs",
                    "Behind Doublestairs2": "Behind Double Stairs"},
    "themepark:2": {"Midhallway": "Mid Hallway", "Midstairs": "Mid Stairs", "Dragon Topp": "Dragon Top", "Cashroom": "Cash Room",
                    "Controlroom": "Control Room", "Initiation": "Initiation Room"},
    "tower:2": {"Stairs - East Stairs": "East Stairs", "Stairs - North Stairs": "North Stairs",
                "Stairs - West Stairs": "West Stairs"},
    "tower:3": {"Stairs - East Stairs": "East Stairs"},
    "villa:1": {"Office": "Old Office", "Art Depot": "Art Storage"},
    "villa:3": {"Dining": "Dining Room", "Hallway - Piano": "Piano Hallway"},
    "villa:4": {"Plane": "Aviator Room", "Poker": "Games Room", "Trophies": "Trophy Room", "Statue": "Statuary Room"},
    "yacht:1": {"Engine Entrance": "Back Entrance", "Lower Deck Hallway": "Engine Hallway"},
    "yacht:2": {"Medic": "Infirmary", "Submarine": "Boreal", "Employees Hallway": "Cafeteria Hallway"},
    "yacht:3": {"Helipad Entrance": "Top Deck Stairs"},
    "yacht:4": {"Top Deck Hallway": "Cockpit Hallway"},
}
# Community callouts, at the player's request (2026-12-14): r6calls.com's word for the same room, checked by
# position. They win over RENAMED, but never replace the player's own names or a bomb room's site name.
CALLOUTS = {
    "bank:3": {
        "Bank Garage": "Garage", "Gold Stash": "Gold", "Main Vault": "Vault", "Server Farm": "Server Room",
        "Secure Hallway": "Red Hallway", "Server Room Staircase": "Blue Stairs",
    },
    "bank:1": {
        "ATM Area": "ATMs", "Loan Office": "Loan", "Mechanical Room": "Electrical",
        "Administrator's Office": "Admin", "Hallway ADD": "Open Space Hallway", "Skylight Stairwell": "Square",
        "Server Room Staircase": "Square Stairs",
    },
    "bank:2": {
        "ATM Area": "ATMs", "Janitor's Closet": "Janitor", "Loan Office": "Loan", "Stock Trading Floor": "Stock",
        "Conference Room": "Meeting", "Executive Hallway": "Exec Hallway", "Hallway": "Meeting Hallway",
    },
    "border:1": {
        "Bathrooms": "Bathroom", "Customs Office": "Customs Desk", "Main Hallway": "Lobby", "Reception": "Waiting",
        "Exit Hallway": "Ventilation Hallway", "Visa": "Passport", "Side Stairs": "East Stairs",
    },
    "border:2": {
        "Security": "CCTV", "Breakroom": "Cafeteria", "Lockers B": "West Balcony", "Main Hallway": "Red Hallway",
        "Mainhallway03": "Red Hallway", "Visa": "Waiting Balcony", "Sidestairs": "East Stairs",
        "Sidestairs B": "East Stairs",
    },
    "calypso:1": {
        "Break Room": "Break", "Cash Counting": "Cash", "Locker Stairs": "Lockers Stairs", "Servers": "Server",
        "Weapon Cache": "Weapons", "Bar Stairs": "Green Stairs", "Security Stairs": "Yellow Stairs",
        "Elevator Shaft": "Dropper",
    },
    "calypso:2": {
        "Bar Connector": "ATM", "Open Lobby": "Main Lobby", "Betting Hallway": "Plants", "Cashier": "Main Door",
        "Lounge": "Reception", "Stock Room": "Wine", "Tequila Stairs": "Green Stairs",
        "Aquarium Stairs": "Aqua Stairs", "Lobby Stairs": "Main Stairs", "Lounge Hallway": "Elbow",
    },
    "calypso:3": {
        "Coat Check": "Coat", "Aquarium": "90", "Humidor": "Smoking", "Mezzanine Entrance": "Rope",
        "North Mezzanine": "Heaven", "Pool Hallway": "Credit", "South Mezzanine": "Mezza",
    },
    "chalet:1": {
        "Double Garage": "Car Garage", "Garage Lobby": "Car Garage Entrance", "Bluecellar": "Blue",
        "Librarystairs": "Blue Stairs",
    },
    "chalet:2": {
        "Main Entrance": "Main", "Game Lounge Hallway": "Bar Hallway", "Side Entrance": "Mudroom",
    },
    "chalet:3": {
        "Hallway Library": "Library Hallway", "Library Lobby": "Library Entrance", "Mezzanines": "Mezzanine",
        "Bedroom Closet": "Closet", "Office Hallway": "Piano",
    },
    "clubhouse:1": {
        "Escape Tunnel": "Tunnel", "Basement Hallway": "Church Hallway", "Memorial Room": "Bike",
        "Oil Pit": "Ladder", "Garage Storage": "Blue Stairs", "Utility Room": "Blue",
    },
    "clubhouse:2": {
        "Changing Room": "Changing", "Merchandise Room": "Stock", "Toilet": "Toilets", "Garage Storage": "Storage",
        "Central Hallway": "Kitchen Hallway", "Stripper Room": "Strip Club", "Central Stairwell": "Main Stairs",
        "Eastern Stairs": "Red Stairs", "Western Hallway": "Strip Hallway",
    },
    "clubhouse:3": {
        "Connector": "Construction", "Toilet": "Graffiti", "Eastern Stairs": "Red Stairs",
    },
    "coastline:1": {
        "Cliff Balcony": "Sun", "Security Room": "Security", "Corridor": "Kitchen Hallway", "Offices": "Library",
        "Pool Entrance": "Sunrise Entrance",
    },
    "coastline:2": {
        "Corridor": "TV Hallway",
    },
    "consulate:1": {
        "Coffee Room": "Coffee", "Security": "CCTV", "Construction Corridor": "Construction",
        "Emergency Stairs": "Yellow Stairs", "Locker Hallway": "Lockers", "Main Stairs": "Banana",
        "New Archive Entry": "Grey Stairs", "Secondary Stairs Hall": "Server Stairs", "Spiralcorridor": "Lockers",
    },
    "consulate:2": {
        "Main Lobby Entry": "Main Entrance", "Piano Closet": "Closet", "Visa Office": "Visa",
        "Spiral Stair Case": "Spiral Stairs", "East Corridor": "Tellers Hallway",
        "Main Staircase": "Spiral Stairs", "Main Stairs": "Statue", "New Archive Entry": "Emergency",
        "Service Stairs Hall": "Visa Hallway", "West Corridor": "Piano Hallway",
        "Secondary Stairs Hall": "Server Stairs", "Service Stairs": "Server Stairs",
    },
    "consulate:3": {
        "Hallway": "Break Hallway",
        "Break Room": "Break", "Consul Secretary": "Secretary", "Copy Room": "Copy",
        "Private Bathroom": "Bathroom", "Yellow": "Top Yellow", "Administration Office": "Front Office",
        "Spiral Stair Case": "Spiral Stairs", "Main Staircase": "Top Spiral", "Reception": "Long Desk",
    },
    "emeraldplains:1": {
        "Bar Stock": "Stock", "Bathroom": "Toilets", "Fountain": "West Fountain", "Mud Room": "Big Mud",
        "Pool Room": "Pool", "Memorial and Dining Hall": "Cross", "Stairs - East": "Orange Stairs",
        "Stairs - West": "Green Stairs",
    },
    "emeraldplains:2": {
        "Archive": "Archives", "Closet": "Waiting", "Gallery": "Ceramic", "Music Hall": "Piano",
        "Reading": "Trophy", "Trophy": "Clock Hallway",
    },
    "favela:2": {
        "Football Stairs": "Yellow Stairs", "Laundry Hall": "Laundry", "Stair Well Hall": "Trash Stairs",
    },
    "favela:3": {
        "Football Stairs": "Yellow Stairs", "Red Corridor": "Red", "Stair Well": "Trash Stairs",
    },
    "fortress:1": {
        "Courtyard INT": "Fountain Hallway", "Main Hall": "Cafeteria Hallway", "Music Room": "Music",
        "Old Stair": "Old Stairs", "Private Dining": "Dining", "Reception Office": "Office", "Shower": "Showers",
        "Tower Renovation": "Office", "Central Stair": "Main Stairs", "Museum Stair": "Lobby Stairs",
        "Central Stair Hall": "Main Stairs", "Old Tower": "Old Stairs",
    },
    "fortress:2": {
        "Briefing Room": "Briefing", "Courtyard": "Briefing Hallway", "Tower Renovation": "Renovation",
        "Central Stair": "Lobby Stairs", "Central Stair Hall": "Main Stairs", "Museum A": "Portrait",
        "Old Tower": "Old Stairs", "Tower Hall": "Lobby Stairs",
    },
    "house:1": {
        "Back Entrance": "Garage Entrance",
    },
    "house:2": {
        "Dining Room": "Dining", "Back Entrance": "TV Entrance", "Living Room": "Gaming", "West Side": "Porch",
        "Faimly Room Stairs": "Red Stairs",
    },
    "house:3": {
        "Kids Play Room": "Play", "Reading Room": "Reading", "Girls Walk In": "Pink Dressing",
        "Master Bedroom Walk In": "Master Dressing", "2nd Floor Cdoor": "Bathroom Hallway",
        "Upper Hallway (lobby)": "Top Hallway",
    },
    "kafe:1": {
        "Coat Check": "Coat", "Prep Room": "Prep", "Dining Stairs": "Restaurant",
        "Main Corridor": "Bakery Corridor", "Back Stairs": "White Stairs", "Freezer Corridor": "VIP Corridor",
        "Front Stairs": "Red Stairs",
    },
    "kafe:2": {
        "Laundry Room": "Laundry", "Pillar Dining Room": "Pillar", "Train Museum": "Train",
        "Main Corridor": "Reading Corridor", "Museum Entrance": "Red Corridor", "Front Stairs": "Red Stairs",
    },
    "kafe:3": {
        "Bar Backstore": "Storage", "Cigar Lounge": "Piano", "Cigar Shop": "Cigar", "Washroom": "Bathroom",
        "Front Stairs": "Red Stairs", "Washroom Corridor": "Cocktail Entrance",
    },
    "kanal:2": {
        "Diving Room": "Diving", "Lockers": "Locker", "Showers": "Shower", "Diving Stairs": "Yellow Stairs",
        "Boat Supplies Corridor": "Basement Corridor",
    },
    "kanal:3": {
        "Archives Room": "Archives", "Lower Bridge": "Bridge", "Model Room": "Model", "Radio Room": "Radio",
        "Radio Corridor": "Radio Hallway", "Printer Stairs": "Blue Stairs", "Vending": "Blue Stairs",
        "Boat Supplies Corridor": "White Stairs", "Coast Guard Corridor": "Meeting Hallway",
    },
    "kanal:4": {
        "Control Room": "Control", "Low Bridge": "Bridge Roof", "Renovation": "Renovations",
        "Control Corridor": "Radar Corridor",
    },
    "lair:1": {
        "Filtration Stairs": "Blue Stairs", "West Stairs": "Yellow Stairs",
    },
    "lair:2": {
        "North Stairs": "Green Stairs", "Range Booth": "Booth", "Range Exit": "Exit", "Security": "CCTV",
        "Security Stairs": "Yellow Stairs", "Armory Hallway": "Blue Hallway", "Armory Stairs": "Blue Stairs",
        "Basement Stairs": "Blue Stairs", "Bunk Corridor": "Green Hallway", "Security Hallway": "Yellow Hallway",
    },
    "lair:3": {
        "Mask Room": "Mask", "Servers": "Server", "Sky Bridge": "Bridge", "Storage Hall": "Storage Hallway",
        "Armory Stairs": "Blue Stairs", "Display": "Gallery", "R6 Hall": "Six Hallway",
        "Stair Hallway": "Server Hallway",
    },
    "nighthaven:1": {
        "Nano Tech": "Nano", "Tank 1": "Tank", "Tank 2": "Tank", "Tankwindow": "Tank", "Exosuit": "Exo",
        "Nanotech Hallway": "Nano Hallway", "Vending Stairs": "Exo Hallway",
    },
    "nighthaven:2": {
        "Cargo": "Cargo Top", "Control Room Hallway": "Control Hallway", "Storage Entrance": "Storage Hallway",
        "CC Stairs": "Blue Stairs", "Lounge": "Gaming", "Lounge Hallway": "Gaming Hallway",
    },
    "nighthaven:3": {
        "Meeting Room": "Meeting", "CC Hallway": "Command Hallway", "CC Stairs": "Blue Stairs",
        "Lobby Stairs": "Top Lobby",
    },
    "oregon:1": {
        "Blue Bunker": "Blue", "Boiler": "Pillar",
    },
    "oregon:2": {
        "Security Room": "Security", "Shower": "Showers", "Big Tower": "Tower",
        "Small Tower Office": "Small Tower", "Laundry": "Armory Stairs", "Armory Corridor": "Armory Stairs",
    },
    "oregon:3": {
        "Master Bed": "Master", "Small Tower Office": "Office", "Small Tower Upper": "Small Tower",
        "Big Tower": "Tower Stairs", "Meeting Hall": "Attic",
    },
    "outback:1": {
        "Bike Garage": "Bike", "Waiting Room": "Waiting", "Restaurant Lobby": "Lobby", "Back Entrance": "Yellow",
        "Motel Hallway": "Reptile", "Garage Restaurant Stairs": "Shark Stairs",
    },
    "outback:2": {
        "Covered Terrace": "Terrace", "Games Room": "Gaming", "Garage Lounge": "Lounge",
        "Party Hall": "Party Hallway", "Garage Restaurant Stairs": "Garage Stairs", "Mechanical Bull": "Bull",
        "Office Supplies": "Supplies", "Dormitory": "Dorms", "Back Entrance": "Yellow Stairs",
        "Restaurant Mezzanine": "Shark Stairs",
    },
    "plane:1": {
        "Cargo Room A": "Storage", "Cargo Room B": "Storage Corridor", "Stairs Down Back": "Back Stairs",
        "Stairs Down Front": "Front Stairs", "First Aid": "Infirmary",
    },
    "plane:2": {
        "Changing Room": "Changing", "Kitchen Prep": "Pantry", "Ladder Room": "Ladder",
        "Bathroom Journalist": "Bathroom", "Kitchen Storage": "Kitchen", "Security Room": "Security",
        "Stairs Cockpit": "Cockpit Stairs", "Seating Journalist A": "Press B", "Seating Journalist B": "Press A",
        "Hallway Long B": "Bedroom Hallway", "Hallway Staff": "Meeting Hallway",
    },
    "plane:3": {
        "Server Room A": "Server A", "Server Room B": "Server B", "Server Room C": "Server C",
    },
    "skyscraper:1": {
        "House Lobby": "Lobby", "Restaurant Bathroom": "Toilet", "Restaurant Area": "Sushi",
        "Stairs Back": "Karaoke Stairs", "Stairs House": "Lobby Stairs", "Walk in": "Dressing",
        "Stairs Main": "Geisha Stairs",
    },
    "skyscraper:2": {
        "Clearance": "VIP", "Drop": "Mezzanine", "Hallway": "Karaoke Hallway", "Stairs Main": "Geisha Stairs",
    },
    "stadiumalpha:3": {
        "Garage Connector": "Garage Hallway", "Entrance": "Lobby", "Pantry": "Piano Hallway",
        "Back Stairs": "Blue Stairs", "Dorm Hall": "Armory Stairs",
    },
    "stadiumalpha:2": {
        "Master Closet": "Walk In", "Masterbed": "Master", "Office Closet": "Closet",
        "Dorm Hall": "Master Hallway", "Back Stairs": "Blue Stairs",
    },
    "stadiumbravo:3": {
        "Main Lobby": "Lobby", "Sunrise Bar": "Sunrise", "Exit Hallway": "Ventilation Hallway",
        "Hallway": "Kitchen Hallway", "Yellow Stairs": "Main Stairs", "New Entrance": "Tellers",
    },
    "stadiumbravo:2": {
        "Hookah Lounge": "Hookah", "Hall of Fame": "Guitar", "Hallway": "Main Stairs",
        "Lobby Stairs": "Main Stairs",
    },
    "themepark:1": {
        "Arcade Lobby": "Arcade", "Barrelroom": "Barrel", "Bathroom Drugs": "Toilet", "Gong Room": "Gong",
        "Dragon Lobby": "Dragon", "Behind Doublestairs2": "Maintenance", "Behind Double Stairs1": "Maintenance",
        "Conector": "Blue", "Drug Barrel Hallway": "Lab Corridor", "Hallwaymidstairs": "Locker Corridor",
        "Dragon Hallway": "Red Corridor", "Split Hallway": "Toilet Corridor",
    },
    "themepark:2": {
        "Arcade Top": "Top Arcade", "Bunk Locker": "Kitchen", "Cafe Hallway": "Cafe Corridor",
        "Cash Hallway": "Cash Corridor", "Cashroom": "Cash", "Controlroom": "Control",
        "Dragon Topp": "Dragon Stairs", "Office Vault": "Vault", "Waiting Room": "Waiting",
        "Balcony Bunk": "Arcade Balcony", "Dragon Stairs Balcony": "Dragon Stairs", "Bathroom": "Showers",
        "Midhallway": "Yellow", "Midstairs": "Yellow Stairs",
    },
    "tower:2": {
        "Atrium": "Center Atrium", "Bonsai Room": "Bonsai", "Game Room": "Gaming",
        "Traditional Hall": "Traditional", "Center Hallway": "Yellow",
    },
    "tower:3": {
        "CEO Office": "CEO", "Company Reception": "CEO Reception", "Gallery Main": "Blue",
        "Meeting Room": "Meeting", "Server Room": "Server", "Supply Room": "Supply", "Gallery Annex": "Gallery",
    },
    "villa:1": {
        "Tasting Room C": "Tasting", "Tasting Room B": "Arch", "Red Stairs": "Garage", "Cellar B": "Wine",
        "Tasting Room A": "Arch", "Food Closet Stairs A": "Back Stairs", "Food Closet Stairs B": "Back Stairs",
    },
    "villa:3": {
        "Art Studio": "Studio", "Living Room": "Living", "Piano Room": "Piano", "Hallway Red Stairs": "Red Stairs",
        "Bike Storage": "Bicycle", "Entrance": "Main", "Food Closet": "Pantry", "Ghost": "Memorial",
        "Golden": "Gallery", "Main Stairs": "Brown Stairs", "Mud Room": "Mudroom", "Skylight": "Living Hallway",
        "Astronomy Stairs A": "Back Hallway", "Astronomy Stairs B": "Astro Stairs",
        "Food Closet Stairs A": "Back Stairs",
    },
    "villa:4": {
        "Astronomy": "Astro", "Bedroom": "Master", "Hallway Corner": "Ninety Corner", "Hallway Study": "Bar",
        "Hallway Trophy": "Ninety Trophy", "Mud Room": "Trophy Balcony", "Walk In": "Closet",
        "Hallway Poker": "Ninety Bar",
    },
    "yacht:1": {
        "Engines": "Engine", "Lower Deck Emergency": "Ladder",
    },
    "yacht:2": {
        "Kitchen Stock": "Pantry",
    },
    "yacht:3": {
        "Compass Lounge": "Lounge", "Master Bedroom": "Master", "Poker Room": "Poker",
        "Helipad Entrance": "Top Stairs",
    },
    "yacht:4": {
        "Captains Office": "Office",
    },
}
# Bomb rooms the source marks but leaves unnamed: printed midway between that site's own bombs.
NAMED_AT_SITE = {"favela:2": {"1F Pink Apartment": "Pink Apartment"}}
# Sites the game calls something else, so the decoded site finds its bombs.
SITE_NAMES = {"1F Printer Room Open Area · 1F Staff Room": "1F Open Area · 1F Staff Room"}


def write(results: list[dict]) -> None:
    """The committed record (positions and fit quality, no drawings) and the UI table."""
    record = {"source": f"{SITE}/maps/", "credit": "Room labels and bomb spots: RainbowReplays (rainbowreplays.com)",
              "terms": f"{SITE}/terms/#map-images", "fetched": FETCHED, "units": "pixels of our 1600x900 official sheets",
              "missing": ["closequarter", "hereford"], "maps": {}}
    labels, spots = [], []
    for r in results:
        floors = []
        for f in r["floors"]:
            keep = {k: f.get(k) for k in ("site", "ours", "sheet", "metresPerPixel", "agreement", "medianMetres",
                                          "siteWallsMatched", "ourWallsMatched", "matchByFloor", "unplaced")}
            floors.append({**keep, "rooms": [{**x, "at": x["at"]} for x in f["rooms"]] if f["ours"] else
                           [x["name"] for x in f["rooms"]], "sites": f["sites"] if f["ours"] else []})
            if not f["ours"]:
                continue
            key = f'{r["map"]}:{f["sheet"]}'
            # Clubhouse's escape tunnel runs off our sheet: kept in the record, nowhere to print it.
            renamed = {**RENAMED.get(key, {}), **CALLOUTS.get(key, {})}
            if missing := renamed.keys() - {x["name"] for x in f["rooms"]}:
                raise SystemExit(f"{key}: renamed rooms not found: {sorted(missing)}")
            row = [[renamed.get(x["name"], x["name"]), *x["at"], x["size"]] for x in f["rooms"]
                   if 0 < x["at"][0] < 1600 and 0 < x["at"][1] < 900 and renamed.get(x["name"], x["name"])]
            for site, name in NAMED_AT_SITE.get(key, {}).items():
                bombs = next(s["bombs"] for s in f["sites"] if s["name"] == site)
                row.append([name, *(round(sum(b[i] for b in bombs) / len(bombs), 1) for i in (0, 1)),
                            statistics.median(x["size"] for x in f["rooms"])])
            # Neighbouring source labels can share one callout (both ends of a staircase): print the largest.
            kept = []
            for label in sorted(row, key=lambda x: -x[3]):
                if all(label[0] != k[0] or math.dist(label[1:3], k[1:3]) > 90 for k in kept):
                    kept.append(label)
            row = [x for x in row if x in kept]
            labels.append(f"  {json.dumps(key)}: {json.dumps(row, ensure_ascii=False, separators=(',', ':'))},")
            sites = [[SITE_NAMES.get(s["name"], s["name"]), *s["bombs"]] for s in f["sites"] if s["bombs"]]
            if sites:
                spots.append(f"  {json.dumps(key)}: {json.dumps(sites, ensure_ascii=False, separators=(',', ':'))},")
        record["maps"][r["map"]] = {"page": r["page"], "rotationDegrees": r["rotationDegrees"],
                                    "ourMetresPerPixel": r["ourMetresPerPixel"], "registration": r["registration"], "floors": floors}
    REPORT.write_text(json.dumps(record, indent=1, ensure_ascii=False) + "\n", encoding="utf8")
    UI_DATA.write_text("""// Generated by research/map3d/room_labels.py --write. Do not edit.
// Room labels and bomb spots are RainbowReplays' work, reused with credit under
// https://rainbowreplays.com/terms/#map-images. Keep the credit where they show.

/** `[name, u, v, text height]` in official-sheet pixels, keyed `map:sheet`. */
export const ROOM_LABELS: Record<string, [string, number, number, number][]> = {
""" + "\n".join(labels) + """
};

/** `[site, bomb, bomb]` with bombs in official-sheet pixels; a site split over two floors lists one per sheet. */
export const BOMB_SPOTS: Record<string, [string, ...[number, number][]][]> = {
""" + "\n".join(spots) + "\n};\n", encoding="utf8")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument("maps", nargs="*")
    parser.add_argument("--fetch", action="store_true")
    parser.add_argument("--prepare-ocr", action="store_true", help="write enlarged label ink to out/rainbowreplays/ocr_in")
    parser.add_argument("--write", action="store_true")
    args = parser.parse_args()
    if args.fetch:
        fetch()
        return
    if args.prepare_ocr:
        prepare_ocr()
        return
    results = [run(slug) for slug in args.maps or PAGES]
    for r in results:
        print(f"{r['map']:14}{r['registration']:13} score {r['score']:.3f} rot {r['rotationDegrees']:7.2f} "
              f"m/px site {r['siteMetresPerPixel']:.4f} ours {r['ourMetresPerPixel']:.4f}")
        for f in r["floors"]:
            print(f"    {f['site']:>9} -> {f['ours'] or '-':5}agree {f['agreement']:.2f}  median {f.get('medianMetres')} m  site walls {f.get('siteWallsMatched')}  "
                  f"ours {f.get('ourWallsMatched')}  m/px {f.get('metresPerPixel')}  labels {len(f['rooms'])} "
                  f"({sum('image' in r for r in f['rooms'])} from image, fit {f['imageFit']} m)  unplaced {f['unplaced']}  bombs {[len(s['bombs']) for s in f['sites']]}")
    if args.write:
        if args.maps:
            parser.error("--write needs every map")
        write(results)
    (CACHE / "fits.json").write_text(json.dumps(results, ensure_ascii=False), encoding="utf8")


if __name__ == "__main__":
    main()
