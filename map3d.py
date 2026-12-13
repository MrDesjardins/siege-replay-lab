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
        "sheets": [(1, "B"), (2, "1F"), (3, "2F"), (4, "3F"), (5, "Roof")],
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
        "native": ["Fortress", "FortressY10"],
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
    return data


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


def floor_for_z(geometry: Mapping[str, Any], z: float) -> dict | None:
    """The floor whose ``zBand`` contains ``z`` (or ``None``)."""
    for floor in geometry.get("floors", []):
        band = floor.get("zBand")
        if band and band[0] is not None and band[1] is not None and band[0] <= z < band[1]:
            return floor
    return None
