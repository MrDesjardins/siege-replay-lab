"""Stylized 3D map geometry registered to native replay coordinates.

Runtime side of the Map3D workstream (stdlib only).  The geometry itself is
generated at build time by ``research/map3d/build_map3d.py`` from Ubisoft's
official blueprint sheets and fitted to native replay positions; this module
only loads the generated ``research/map3d/<slug>.json`` artifacts (schema
``map3d/1``, see ``docs/AIM_API.md`` section 1) and offers the pixel/world
transform helpers.
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any, Mapping, Sequence

import app_paths

SCHEMA = "map3d/1"
# Read-only geometry shipped with the app.  DATA_DIR stays the bundled path for
# callers and tests that check the generated artifacts.
BUNDLED_DATA_DIR = app_paths.bundled_map3d_dir()
WRITABLE_DATA_DIR = app_paths.writable_map3d_dir()
DATA_DIR = BUNDLED_DATA_DIR
DEFAULT_M_PER_PX = 0.08  # standalone drawing scale for unregistered maps

# ``sheets`` lists (sheet number, floor label) bottom-up; sheet n is
# ui/public/blueprints/<slug>-<n>.jpg (``research/fetch_blueprints.py``).  Most
# maps number sheets bottom-up, but not all (Bank, the Stadiums), and a few
# archives carry a blank sheet (Villa 2, Tower 1) that is left out.  The order
# was checked against the images and, for played maps, the fit.
# ``native`` lists the map labels r6-dissect reports for this map: its name
# table (found in r6d.exe) has e.g. ``ClubHouse``/``ClubHouseY10``,
# ``KafeDostoyevskyY10``, ``ConsulateY7``, ``HerefordBase``, ``Stadium2020``.
# Maps it does not name show up as ``Map(<id>)``; those ids were identified
# from bomb-site names and a registration fit (docs/research/MAP3D.md).
# Slugs are the map's common short name in lowercase letters only.
MAPS: dict[str, dict[str, Any]] = {
    "coastline": {
        "title": "Coastline",
        "native": ["CoastlineY10", "Coastline", "Map(436375283234)"],
        "sheets": [(1, "1F"), (2, "2F"), (3, "Roof")],
    },
    "bank": {
        "title": "Bank",
        "native": ["BankY10", "Bank", "BankY7"],
        # Bank's sheets are not numbered bottom-up: sheet 3 is the basement
        # (underground, garage ramp and tunnel), sheet 1 the lobby.
        "sheets": [(3, "B"), (1, "1F"), (2, "2F"), (4, "Roof")],
    },
    "clubhouse": {
        "title": "Clubhouse",
        "native": ["ClubHouseY10", "Clubhouse", "ClubHouse"],
        "sheets": [(1, "B"), (2, "1F"), (3, "2F"), (4, "Roof")],
    },
    "chalet": {
        "title": "Chalet",
        "native": ["ChaletY10", "Chalet"],
        "sheets": [(1, "B"), (2, "1F"), (3, "2F"), (4, "Roof")],
    },
    "kanal": {
        "title": "Kanal",
        "native": ["KanalY10", "Kanal", "Map(441408792952)"],
        # The game names the three building floors B1, 1F and 2F, and they are
        # sheets 2, 3 and 4: defenders at "B1 Kayaks" stand at z 0.6 m, at
        # "2F Server Room" at 7.4 m (one match, five rounds; see
        # docs/research/MAP3D.md#kanal-floor-names-2026-12-17).  Sheet 1 is a
        # near-empty overview below the lowest floor; its name "B" is provisional.
        "sheets": [(1, "B"), (2, "B1"), (3, "1F"), (4, "2F"), (5, "Roof")],
    },
    "oregon": {
        "title": "Oregon",
        "native": ["OregonY10", "Oregon", "Map(434715462383)"],
        "sheets": [(1, "B"), (2, "1F"), (3, "2F"), (4, "3F"), (5, "Roof")],
    },
    "lair": {
        "title": "Lair",
        "native": ["LairY10", "Lair"],
        "sheets": [(1, "B"), (2, "1F"), (3, "2F"), (4, "Roof")],
    },
    "consulate": {
        "title": "Consulate",
        "native": ["ConsulateY10", "ConsulateY7", "Consulate"],
        "sheets": [(1, "B"), (2, "1F"), (3, "2F"), (4, "Roof")],
    },
    "nighthaven": {
        "title": "Nighthaven Labs",
        "native": ["NighthavenLabsY10", "NighthavenLabs"],
        "sheets": [(1, "B"), (2, "1F"), (3, "2F"), (4, "Roof")],
    },
    "calypso": {
        "title": "Calypso Casino",
        # Not in r6-dissect's name table; the id was identified from the
        # "2F Cigar Room / 2F Pool" site and a registration fit.
        "native": ["CalypsoCasino", "CalypsoCasinoY10", "Map(419965653950)"],
        # Ubisoft names these sheets Basement/1F/2F/Roof (4K PNGs, resized).
        "sheets": [(1, "B"), (2, "1F"), (3, "2F"), (4, "Roof")],
    },
    "border": {
        "title": "Border",
        "native": ["BorderY10", "Border"],
        "sheets": [(1, "1F"), (2, "2F"), (3, "Roof")],
    },
    "closequarter": {
        "title": "Close Quarter",
        "native": ["CloseQuarter", "CloseQuarterY10"],
        "sheets": [(1, "1F"), (2, "2F")],
    },
    "emeraldplains": {
        "title": "Emerald Plains",
        "native": ["EmeraldPlains", "EmeraldPlainsY10"],
        "sheets": [(1, "1F"), (2, "2F"), (3, "Roof")],
    },
    "favela": {
        "title": "Favela",
        "native": ["Favela", "FavelaY10"],
        "sheets": [(1, "B"), (2, "1F"), (3, "2F"), (4, "3F"), (5, "Roof")],
    },
    "fortress": {
        "title": "Fortress",
        # Ubisoft league matches 8590 and 8599, corroborated by the bomb sites.
        "native": ["Fortress", "FortressY10", "Map(398899676157)"],
        "sheets": [(1, "1F"), (2, "2F"), (3, "Roof")],
    },
    "hereford": {
        "title": "Hereford Base",
        "native": ["HerefordBase", "HerefordBaseY10", "Hereford"],
        "sheets": [(1, "B"), (2, "1F"), (3, "2F"), (4, "3F"), (5, "Roof")],
    },
    "house": {
        "title": "House",
        "native": ["House", "HouseY10"],
        "sheets": [(1, "B"), (2, "1F"), (3, "2F"), (4, "Roof")],
    },
    "kafe": {
        "title": "Kafe Dostoyevsky",
        "native": ["KafeDostoyevskyY10", "KafeDostoyevsky", "Kafe"],
        "sheets": [(1, "1F"), (2, "2F"), (3, "3F"), (4, "Roof")],
    },
    "outback": {
        "title": "Outback",
        # Build Y11S4_Alpha05 reports ``Map(441825219764)``; the recording player
        # named it Outback and its bomb-site names agree.
        "native": ["Outback", "OutbackY10", "Map(441825219764)"],
        "sheets": [(1, "1F"), (2, "2F"), (3, "Roof")],
    },
    "plane": {
        "title": "Presidential Plane",
        "native": ["PresidentialPlane", "PresidentialPlaneY10", "Plane"],
        # Sheet 1 is the cargo hold, below the main deck.
        "sheets": [(1, "B"), (2, "1F"), (3, "2F"), (4, "Roof")],
    },
    "skyscraper": {
        "title": "Skyscraper",
        "native": ["Skyscraper", "SkyscraperY10"],
        "sheets": [(1, "1F"), (2, "2F"), (3, "Roof")],
    },
    "stadiumalpha": {
        "title": "Stadium Alpha",
        # Build Y11S4_Alpha05 reports ``Map(447445273533)``; the recording
        # player identified the 2026-12-12 Quick Match as Stadium Alpha (it
        # names no bomb site, so there is no site check).
        "native": ["Stadium2020", "StadiumAlpha", "Stadium", "Map(447445273533)"],
        # Sheet 1 is an annotated overview of the roof; sheet 5 is the roof
        # sheet proper and sheet 4 the tunnels below the field.
        "sheets": [(4, "B"), (2, "1F"), (3, "2F"), (5, "Roof")],
    },
    "stadiumbravo": {
        "title": "Stadium Bravo",
        "native": ["StadiumBravo", "StadiumBravoY10"],
        # Sheet 1 is the roof (arena ring); sheet 4 the tunnels.
        "sheets": [(4, "B"), (2, "1F"), (3, "2F"), (1, "Roof")],
    },
    "themepark": {
        "title": "Theme Park",
        "native": ["ThemePark", "ThemeParkY10"],
        "sheets": [(1, "1F"), (2, "2F"), (3, "Roof")],
    },
    "tower": {
        "title": "Tower",
        "native": ["Tower", "TowerY10"],
        # Sheet 1 of the archive is blank (no plan drawn).
        "sheets": [(2, "1F"), (3, "2F"), (4, "Roof")],
    },
    "villa": {
        "title": "Villa",
        # Build Y11S4_Alpha05 reports ``Map(409325881472)``; its bomb sites
        # (2F Aviator Room) identify Villa.
        "native": ["Villa", "VillaY10", "Map(409325881472)"],
        # Sheet 2 of the archive is blank (the building is masked out).
        "sheets": [(1, "B"), (3, "1F"), (4, "2F"), (5, "Roof")],
    },
    "yacht": {
        "title": "Yacht",
        "native": ["Yacht", "YachtY10"],
        "sheets": [(1, "B"), (2, "1F"), (3, "2F"), (4, "3F"), (5, "Roof")],
    },
}


def slug_for_native(label: str | None) -> str | None:
    """Map an r6-dissect map label (e.g. ``ClubHouseY10``) to a map3d slug."""
    if not label:
        return None
    text = str(label).strip()
    for slug, spec in MAPS.items():
        if text in spec["native"] or text.lower() == slug:
            return slug
    return None


def map_path(slug: str) -> Path | None:
    if not isinstance(slug, str) or slug not in MAPS:
        return None
    # A writable copy (dev: research/map3d; frozen: user data) wins when both
    # exist, so a local re-fit can override the bundled geometry.
    name = f"{slug}.json"
    writable = WRITABLE_DATA_DIR / name
    if writable.is_file():
        return writable
    return BUNDLED_DATA_DIR / name


# A local copy written before the Kanal rename still uses these names.
LEGACY_FLOOR_NAMES = {"kanal": (["B", "1F", "2F", "3F", "Roof"], ["B", "B1", "1F", "2F", "Roof"])}


def _current_floor_names(slug: str, floors: Any) -> dict[str, str]:
    """Rename legacy floor names in place, by sheet; return old -> new (empty if current)."""
    old, new = LEGACY_FLOOR_NAMES.get(slug, ([], []))
    if not (isinstance(floors, list) and old and all(isinstance(f, dict) for f in floors)
            and [f.get("name") for f in floors] == old):
        return {}
    for floor, name in zip(floors, new):
        floor["name"] = name
    return dict(zip(old, new))


def load_map(slug: str) -> dict | None:
    """Return the generated ``map3d/1`` geometry for ``slug`` or ``None``.

    Only slugs listed in ``MAPS`` are accepted, so the name can never escape
    ``research/map3d``.
    """
    path = map_path(slug)
    if path is None or not path.is_file():
        return None
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None
    if not isinstance(data, dict) or data.get("schema") != SCHEMA:
        return None
    renamed = _current_floor_names(slug, data.get("floors"))
    stairs = load_stairs(slug, data.get("floors"), renamed)
    if stairs is not None:
        data["stairs"] = stairs
    return data


STAIRS_SCHEMA = "map3d-stairs/1"


def _number(value: Any) -> bool:
    return isinstance(value, (int, float)) and not isinstance(value, bool) and value == value


def stairs_path(slug: str) -> Path | None:
    """Sidecar beside whichever geometry ``map_path`` resolves (bundled or local)."""
    path = map_path(slug)
    if path is None:
        return None
    return path.parent / "stairs" / f"{slug}.json"


def validated_stairs(data: Any, floors: Sequence[Mapping[str, Any]] | None = None) -> dict | None:
    """Apply the runtime sidecar contract without resolving a filesystem path."""
    if not isinstance(data, dict) or data.get("schema") != STAIRS_SCHEMA or not _number(data.get("cell")):
        return None
    raw = data.get("flights")
    if not isinstance(raw, list):
        return None
    flights = []
    for flight in raw:
        if not isinstance(flight, dict):
            continue
        cells = flight.get("cells")
        if (not isinstance(flight.get("from"), int) or isinstance(flight.get("from"), bool)
                or not isinstance(flight.get("to"), int) or isinstance(flight.get("to"), bool)
                or not isinstance(cells, list) or not cells
                or not all(isinstance(c, list) and len(c) == 3 and all(_number(v) for v in c) for c in cells)):
            continue
        if floors is not None:
            names = flight.get("floors")
            if not (isinstance(names, list) and len(names) == 2 and 0 <= flight["from"] < flight["to"] < len(floors)
                    and [floors[flight["from"]].get("name"), floors[flight["to"]].get("name")] == names):
                continue
        flights.append({key: flight[key] for key in ("from", "to", "floors", "zRange", "cells", "evidence", "confidence")
                        if key in flight})
    if not flights:
        return None
    return {"schema": STAIRS_SCHEMA, "cell": float(data["cell"]), "method": data.get("method"),
            "sources": data.get("sources") or [], "caveats": data.get("caveats") or [], "flights": flights}


def load_stairs(slug: str, floors: Sequence[Mapping[str, Any]] | None = None,
                renamed: Mapping[str, str] | None = None) -> dict | None:
    """Load display-only stair flights beside the selected geometry.

    Malformed flights are skipped, never repaired. With ``floors``, a flight
    whose recorded floor names no longer match those indices is dropped.
    """
    path = stairs_path(slug)
    if path is None:
        return None
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None
    if renamed and isinstance(data, dict) and isinstance(data.get("flights"), list):
        for flight in data["flights"]:
            names = flight.get("floors") if isinstance(flight, dict) else None
            if isinstance(names, list):
                flight["floors"] = [renamed.get(n, n) if isinstance(n, str) else n for n in names]
    return validated_stairs(data, floors)


Matrix = Sequence[Sequence[float]]


def pixel_to_world(matrix: Matrix, u: float, v: float) -> tuple[float, float]:
    """Apply ``pixelToWorld`` (2x3): world = A · [u, v, 1]."""
    (a, b, c), (d, e, f) = matrix
    return (a * u + b * v + c, d * u + e * v + f)


def invert(matrix: Matrix) -> list[list[float]]:
    (a, b, c), (d, e, f) = matrix
    det = a * e - b * d
    if det == 0:
        raise ValueError("singular pixelToWorld matrix")
    ia, ib, id_, ie = e / det, -b / det, -d / det, a / det
    return [[ia, ib, -(ia * c + ib * f)], [id_, ie, -(id_ * c + ie * f)]]


def world_to_pixel(matrix: Matrix, x: float, y: float) -> tuple[float, float]:
    """Inverse of :func:`pixel_to_world` (sheet pixel coordinates)."""
    return pixel_to_world(invert(matrix), x, y)


def floor_matrix(geometry: Mapping[str, Any], floor: Mapping[str, Any] | None = None) -> Matrix:
    """``pixelToWorld`` of one sheet.

    Camera-fitted maps place every floor with its own scale; older fits share
    the registration's matrix.
    """
    return (floor or {}).get("pixelToWorld") or geometry["registration"]["pixelToWorld"]


def floor_for_z(geometry: Mapping[str, Any], z: float) -> dict | None:
    """The floor whose ``zBand`` contains ``z`` (or ``None``)."""
    for floor in geometry.get("floors", []):
        band = floor.get("zBand")
        if band and band[0] is not None and band[1] is not None and band[0] <= z < band[1]:
            return floor
    return None
