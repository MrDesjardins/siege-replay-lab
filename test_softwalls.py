"""Tests for breakable ("soft") wall extraction from blueprint sheets."""

import json
import math
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent
sys.path.insert(0, str(ROOT / "research" / "map3d"))

from extract import (  # noqa: E402
    CHAIN_LINK_GAP, _chain_geometry, _dot_centres, _fit_chains, _hatch_blobs,
    _line_like_gold, _thresholds, rasterize_walls, Sheet,
)
from imaging import Raster  # noqa: E402


def _raster_with(points, size=200):
    ras = Raster(size, size)
    buf = bytearray(size * size)
    for x, y, w, h in points:
        for yy in range(y, y + h):
            buf[yy * size + x:yy * size + x + w] = b"\x01" * w
    return ras, ras.to_int(bytes(buf))


def _dot_line(xs, y=50, w=3, h=3):
    return [(x, y, w, h) for x in xs]


class GoldThresholdTests(unittest.TestCase):
    def test_dark_gold_and_bright_yellow_both_pass(self):
        colors = [(200, 180, 20), (0, 0, 0), (100, 60, 20), (240, 240, 240), (120, 20, 20)]
        ras = Raster(len(colors), 1)
        R = bytes(c[0] for c in colors)
        G = bytes(c[1] for c in colors)
        B = bytes(c[2] for c in colors)
        white, bright, gold, _strong = _thresholds(R, G, B, ras)
        bit = lambda mask, i: (mask >> (8 * (len(colors) - 1 - i))) & 1
        self.assertEqual(bit(bright, 0), 1)   # bright yellow next to near-black
        self.assertEqual(bit(gold, 2), 1)     # dark gold dot
        self.assertEqual(bit(white, 3), 1)
        self.assertEqual(bit(gold, 4), 0)     # red LOS ink is not gold
        self.assertEqual(bit(gold, 1), 0)


class ChainFitTests(unittest.TestCase):
    def test_dotted_line_becomes_one_wall(self):
        ras, mask = _raster_with(_dot_line(range(10, 90, 7)))
        dots = _dot_centres(ras, mask, 0.08)
        chains = _fit_chains(dots, 0.08)
        self.assertEqual(len(chains), 1)
        chain = chains[0]
        self.assertGreater(chain["length"], 70)
        self.assertTrue(2 <= chain["thickness"] <= 4)
        rects, segs = _chain_geometry(chains)
        self.assertEqual(len(rects), 1)
        self.assertEqual(segs, [])
        x0, y0, x1, y1, kind = rects[0]
        self.assertEqual(kind, "breakable")
        self.assertGreater(x1 - x0, 70)
        self.assertTrue(2 <= y1 - y0 <= 4)

    def test_door_gap_is_not_bridged(self):
        xs = list(range(10, 55, 7)) + list(range(10 + 55 + CHAIN_LINK_GAP + 12, 130, 7))
        ras, mask = _raster_with(_dot_line(xs))
        chains = _fit_chains(_dot_centres(ras, mask, 0.08), 0.08)
        self.assertEqual(len(chains), 2)
        gaps = [abs(a[0] - b[0]) for c in chains for a in (c["a"], c["b"])
                for d in chains if d is not c for b in (d["a"], d["b"])]
        self.assertGreater(min(gaps), CHAIN_LINK_GAP)

    def test_decor_blob_is_not_a_wall(self):
        ras, mask = _raster_with([(40, 40, 30, 30)])
        self.assertEqual(_line_like_gold(ras, mask), 0)
        self.assertEqual(_dot_centres(ras, mask, 0.08), [])
        self.assertEqual(_fit_chains([], 0.08), [])


class HatchTests(unittest.TestCase):
    def test_checkered_block_is_a_hatch_not_a_wall(self):
        squares = []
        for j in range(4):
            for i in range(4):
                if (i + j) % 2 == 0:  # diagonal corners touch -> one 8-connected blob
                    squares.append((20 + 5 * i, 20 + 5 * j, 5, 5))
        ras, mask = _raster_with(squares, size=80)
        hatch_mask, items = _hatch_blobs(ras, bright=0, gold=mask)
        self.assertNotEqual(hatch_mask, 0)
        self.assertTrue(items)
        cx, cy, w, h = items[0]
        self.assertTrue(15 <= cx <= 50 and 15 <= cy <= 50, (cx, cy))
        self.assertGreaterEqual(w, 12)
        self.assertGreaterEqual(h, 12)


class KeepRegistrationTests(unittest.TestCase):
    def test_camera_placed_maps_are_not_retraced(self):
        import build_map3d

        with self.assertRaises(SystemExit):
            build_map3d.rebuild_keep_registration("chalet", log=lambda *_: None)

    def test_calypso_registration_is_byte_identical(self):
        blueprints = ROOT / "ui" / "public" / "blueprints"
        if not (blueprints / "calypso-2.jpg").is_file():
            self.skipTest("optional blueprint pack is not installed")
        import build_map3d

        source = ROOT / "research" / "map3d" / "calypso.json"
        before = json.loads(source.read_text(encoding="utf-8"))
        with tempfile.TemporaryDirectory() as tmp:
            old_out, old_debug = build_map3d.OUT_DIR, build_map3d.DEBUG_DIR
            build_map3d.OUT_DIR = build_map3d.DEBUG_DIR = Path(tmp)
            try:
                build_map3d.rebuild_keep_registration("calypso", log=lambda *_: None)
                after = json.loads((Path(tmp) / "calypso.json").read_text(encoding="utf-8"))
            finally:
                build_map3d.OUT_DIR, build_map3d.DEBUG_DIR = old_out, old_debug
        self.assertEqual(json.dumps(before["registration"], sort_keys=True),
                         json.dumps(after["registration"], sort_keys=True))
        self.assertEqual(before["outside"], after["outside"])
        for old, new in zip(before["floors"], after["floors"]):
            for key in ("zBase", "height", "zBand", "imageCorners", "footprint",
                        "footprintParts", "reasons"):
                self.assertEqual(old.get(key), new.get(key))
            for wall in new["walls"]:
                self.assertIn(wall["kind"], ("solid", "breakable"))
                self.assertTrue(math.isfinite(wall["thickness"]) and wall["thickness"] > 0)


class SoftWallTransformTests(unittest.TestCase):
    def test_overlay_wanted_includes_b1_floors(self):
        from validate_softwalls import overlay_wanted
        rows = [{"map": "kanal", "inkPixels": 1000, "afterCoverage": 0.1,
                 "floors": [{"floor": "B1"}, {"floor": "Roof"}]},
                {"map": "a", "inkPixels": 1000, "afterCoverage": 0.2, "floors": [{"floor": "1F"}]},
                {"map": "b", "inkPixels": 1000, "afterCoverage": 0.3, "floors": [{"floor": "2F"}]}]
        wanted = overlay_wanted(rows)
        self.assertIn(("kanal", "B1"), wanted)
        self.assertNotIn(("kanal", "Roof"), wanted)

    def test_each_artifact_projects_with_its_own_registration(self):
        # A new fit's metres-per-pixel must not project the old, unregistered
        # drawing's walls: the baseline keeps its own 0.08 m/px transform.
        from validate_softwalls import _pixel_walls, artifact_transform

        floor = {"walls": [{"kind": "breakable", "a": [2.0, 4.0], "b": [6.0, 4.0],
                            "thickness": 0.5}]}
        new = {"registration": {"pixelToWorld": [[0.2, 0.0, 0.0], [0.0, -0.2, 0.0]],
                                "metersPerPixel": 0.2}}
        old = {"registration": {"status": "unregistered",
                                "pixelToWorld": [[0.08, 0.0, 0.0], [0.0, -0.08, 0.0]],
                                "metersPerPixel": 0.08}}
        new_map, new_mpp = artifact_transform(new)
        old_map, old_mpp = artifact_transform(old)
        self.assertEqual((old_map, old_mpp), ([[0.08, 0.0, 0.0], [0.0, -0.08, 0.0]], 0.08))
        self.assertNotEqual(new_map, old_map)
        new_walls = _pixel_walls(floor, new_map, new_mpp, "breakable").walls
        old_walls = _pixel_walls(floor, old_map, old_mpp, "breakable").walls
        self.assertEqual(len(new_walls), 1)
        self.assertEqual(len(old_walls), 1)
        self.assertNotEqual(new_walls, old_walls)


if __name__ == "__main__":
    unittest.main()
