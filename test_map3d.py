"""Tests for the generated map3d geometry (schema map3d/1) and its runtime loader.

The geometry checks use committed JSON and need neither ffmpeg nor the replay
folder. The asset check also runs locally when the optional blueprint pack is
installed. Regenerate with ``python research/map3d/build_map3d.py``.
"""

import json
import math
import tempfile
import unittest
from pathlib import Path

import map3d
from research.map3d import build_map3d

ROOT = Path(__file__).resolve().parent
PUBLIC = ROOT / "ui" / "public"
MAX_BYTES = 1_500_000

# Recorded metrics from the local replay cache. Change deliberately on rebuild.
RECORDED = {
    # insideRatio, wallHitRatio, heldOutInsideRatio
    "bank": (0.9796, 0.0109, 0.9796),
    "border": (0.9963, 0.0064, 0.9964),
    "calypso": (1.0, 0.0014, None),
    "chalet": (1.0, 0.0032, 1.0),
    "clubhouse": (0.9746, 0.0059, 0.9748),
    "coastline": (0.9977, 0.0251, 0.9962),
    "consulate": (1.0, 0.0032, 1.0),
    "fortress": (0.9972, 0.0052, 0.9961),
    "kafe": (1.0, 0.0063, 1.0),
    "kanal": (0.9921, 0.0014, 0.9882),
    "lair": (1.0, 0.0087, 1.0),
    "nighthaven": (0.9997, 0.0031, 0.9997),
    "oregon": (1.0, 0.0085, 1.0),
    "villa": (1.0, 0.0093, 1.0),
}
METRIC_TOLERANCE = 0.01


def _finite(v):
    return isinstance(v, (int, float)) and not isinstance(v, bool) and math.isfinite(v)


def _point(p):
    return isinstance(p, list) and len(p) == 2 and all(_finite(c) for c in p)


class SchemaTests(unittest.TestCase):
    def setUp(self):
        self.docs = {}
        for slug in map3d.MAPS:
            path = map3d.DATA_DIR / f"{slug}.json"
            self.assertTrue(path.is_file(), f"missing generated geometry {path}")
            self.assertLess(path.stat().st_size, MAX_BYTES, f"{slug}.json is too large")
            self.docs[slug] = json.loads(path.read_text(encoding="utf-8"))

    def test_every_map_matches_contract(self):
        for slug, doc in self.docs.items():
            with self.subTest(map=slug):
                self.assertEqual(doc["schema"], "map3d/1")
                self.assertEqual(doc["map"], slug)
                reg = doc["registration"]
                self.assertIn(reg["status"], ("fitted", "approximate", "unregistered"))
                self.assertIsInstance(reg["method"], str)
                self.assertIsInstance(reg["matches"], list)
                for key in ("insideRatio", "wallHitRatio", "heldOutInsideRatio"):
                    self.assertIn(key, reg["metrics"])
                    value = reg["metrics"][key]
                    self.assertTrue(value is None or (_finite(value) and 0 <= value <= 1), (key, value))
                matrix = reg["pixelToWorld"]
                self.assertEqual(len(matrix), 2)
                self.assertTrue(all(len(row) == 3 and all(_finite(v) for v in row) for row in matrix))
                a, b, _ = matrix[0]
                d, e, _ = matrix[1]
                self.assertGreater(abs(a * e - b * d), 0)

                self.assertEqual(len(doc["floors"]), len(map3d.MAPS[slug]["sheets"]))
                previous = None
                for floor, (sheet, name) in zip(doc["floors"], map3d.MAPS[slug]["sheets"]):
                    self.assertEqual(floor["sheet"], sheet)
                    self.assertEqual(floor["name"], name)
                    self.assertEqual(floor["image"], f"/blueprints/{slug}-{sheet}.jpg")
                    self.assertTrue(_finite(floor["zBase"]))
                    self.assertTrue(_finite(floor["height"]) and floor["height"] > 0)
                    if previous is not None:
                        self.assertGreater(floor["zBase"], previous, "floors must be ordered bottom-up")
                    previous = floor["zBase"]
                    band = floor["zBand"]
                    if band is not None:
                        self.assertTrue(len(band) == 2 and band[0] < band[1])
                        self.assertTrue(band[0] <= floor["zBase"] <= band[1])
                    else:
                        self.assertIn("zBand", floor.get("reasons", {}))
                    self.assertEqual(len(floor["imageCorners"]), 4)
                    self.assertTrue(all(_point(p) for p in floor["imageCorners"]))
                    for wall in floor["walls"]:
                        self.assertTrue(_point(wall["a"]) and _point(wall["b"]))
                        self.assertTrue(_finite(wall["thickness"]) and wall["thickness"] > 0)
                        self.assertIn(wall["kind"], ("solid", "breakable"))
                    for hatch in floor["hatches"]:
                        self.assertTrue(_point(hatch["center"]) and _point(hatch["size"]))
                    for window in floor.get("windows", []):
                        self.assertTrue(_point(window["a"]) and _point(window["b"]))
                        self.assertNotEqual(window["a"], window["b"])
                        self.assertTrue(_finite(window["thickness"]) and window["thickness"] > 0)
                    self.assertTrue(all(_point(p) for p in floor["footprint"]))
                for entry in reg.get("details", {}).get("heldOut") or []:
                    if isinstance(entry, dict) and isinstance(entry.get("floors"), dict):
                        self.assertTrue(set(entry["floors"]) <= {f["name"] for f in doc["floors"]},
                                        f"stale held-out floor keys for {slug}")
                self.assertIn("zBase", doc["outside"])
                self.assertTrue(all(isinstance(c, str) for c in doc["caveats"]))

    def test_installed_blueprint_pack_contains_referenced_sheets(self):
        if not (PUBLIC / "blueprints").is_dir():
            self.skipTest("optional blueprint pack is not installed; run research/fetch_blueprints.py")
        for slug, doc in self.docs.items():
            for floor in doc["floors"]:
                with self.subTest(map=slug, floor=floor["name"]):
                    self.assertTrue((PUBLIC / floor["image"].lstrip("/")).is_file(), floor["image"])

    def test_image_corners_follow_transform(self):
        for slug, doc in self.docs.items():
            for floor in doc["floors"]:
                matrix = map3d.floor_matrix(doc, floor)
                tl = map3d.pixel_to_world(matrix, 0, 0)
                with self.subTest(map=slug, floor=floor["name"]):
                    self.assertAlmostEqual(floor["imageCorners"][0][0], tl[0], delta=0.02)
                    self.assertAlmostEqual(floor["imageCorners"][0][1], tl[1], delta=0.02)

    def test_status_matches_metrics(self):
        for slug, doc in self.docs.items():
            reg = doc["registration"]
            m = reg["metrics"]
            with self.subTest(map=slug):
                if reg["status"] == "fitted":
                    self.assertGreaterEqual(m["insideRatio"], 0.9)
                    self.assertLessEqual(m["wallHitRatio"], 0.05)
                    if m["heldOutInsideRatio"] is not None:
                        self.assertGreaterEqual(m["heldOutInsideRatio"], 0.85)
                    self.assertTrue(reg["matches"])
                elif reg["status"] == "approximate":
                    self.assertTrue(any("approximate" in c.lower() for c in doc["caveats"]))
                else:
                    self.assertIsNone(m["insideRatio"])
                    self.assertEqual(reg["matches"], [])
                if m["heldOutInsideRatio"] is None and reg["status"] != "unregistered":
                    self.assertIn("heldOutInsideRatio", reg.get("reasons", {}))

    def test_floors_have_geometry(self):
        for slug, doc in self.docs.items():
            non_roof = [f for f in doc["floors"] if f["name"] != "Roof"]
            with self.subTest(map=slug):
                self.assertTrue(any(len(f["walls"]) >= 20 for f in non_roof))


class WindowRegressionTests(unittest.TestCase):
    def test_clubhouse_first_floor_window(self):
        doc = map3d.load_map("clubhouse")
        floor = next(f for f in doc["floors"] if f["sheet"] == 2)
        matrix = map3d.floor_matrix(doc, floor)
        spans = [(map3d.world_to_pixel(matrix, *window["a"]),
                  map3d.world_to_pixel(matrix, *window["b"])) for window in floor["windows"]]
        self.assertTrue(any(math.dist(a, (590, 291.5)) < 0.2 and math.dist(b, (609, 291.5)) < 0.2
                            for a, b in spans))

    def test_clubhouse_second_floor_windows_replace_solid_wall(self):
        doc = map3d.load_map("clubhouse")
        floor = next(f for f in doc["floors"] if f["name"] == "2F")
        matrix = map3d.floor_matrix(doc, floor)

        def spans(items):
            return [(map3d.world_to_pixel(matrix, *item["a"]),
                     map3d.world_to_pixel(matrix, *item["b"])) for item in items]

        for start, end, y in [(679, 698, 481), (771, 791, 481), (956, 976, 460)]:
            with self.subTest(window=(start, end, y)):
                self.assertTrue(any(math.dist(a, (start, y)) < 0.2 and math.dist(b, (end, y)) < 0.2
                                    for a, b in spans(floor["windows"])))
                center = (start + end) / 2
                self.assertFalse(any(a[0] < center < b[0] and abs(a[1] - y) < 0.2 and abs(b[1] - y) < 0.2
                                     for a, b in spans(floor["walls"])))


class RegistrationRegressionTests(unittest.TestCase):
    def test_kafe_west_facade_track_is_outside_both_upper_floors(self):
        doc = map3d.load_map("kafe")
        for x, y, z, expected in ((-25.1, -5.15, 6.45, "2F"), (-25.1, -4.48, 8.64, "3F")):
            with self.subTest(floor=expected):
                floor = map3d.floor_for_z(doc, z)
                self.assertEqual(floor["name"], expected)
                for part in floor["footprintParts"]:
                    crossings = sum(
                        (ay > y) != (by > y) and x < ax + (y - ay) * (bx - ax) / (by - ay)
                        for (ax, ay), (bx, by) in zip(part, part[1:] + part[:1])
                    )
                    self.assertEqual(crossings % 2, 0)

    def test_local_replay_metrics(self):
        for slug, expected in RECORDED.items():
            with self.subTest(map=slug):
                reg = map3d.load_map(slug)["registration"]
                self.assertEqual(reg["status"], "fitted")
                for key, value in zip(("insideRatio", "wallHitRatio", "heldOutInsideRatio"), expected):
                    if value is None:
                        self.assertIsNone(reg["metrics"][key], key)
                    else:
                        self.assertAlmostEqual(reg["metrics"][key], value, delta=METRIC_TOLERANCE, msg=key)

    def test_coastline_native_levels(self):
        doc = map3d.load_map("coastline")
        reg = doc["registration"]
        self.assertGreaterEqual(len(reg["matches"]), 2)
        # The 1F/2F/Roof sheets sit at the observed native floor levels.
        levels = {f["name"]: f["zBase"] for f in doc["floors"]}
        self.assertAlmostEqual(levels["1F"], 3.0, delta=0.5)
        self.assertAlmostEqual(levels["2F"], 6.4, delta=0.5)
        scale = math.hypot(reg["pixelToWorld"][0][0], reg["pixelToWorld"][1][0])
        self.assertTrue(0.06 <= scale <= 0.10, scale)

    def test_audited_elevations_assign_the_expected_sheets(self):
        for slug, z, expected in (
            ("calypso", 35.6, "2F"),
            ("nighthaven", 27.9, "B"),
            ("nighthaven", 36.7, "2F"),
            ("bank", 1.6, "1F"),    # lobby mezzanine
            ("kanal", -3.2, "B"),   # sparse basement
            ("kanal", 5.6, "1F"),   # bridge landings (the game's 1F is sheet 3)
            ("kanal", 10.5, "Roof"),
            ("oregon", 4.6, "2F"),  # attic split level
            ("oregon", 8.4, None),  # no confirmed 3F walking band
            ("oregon", 10.4, "Roof"),
        ):
            with self.subTest(map=slug, z=z):
                floor = map3d.floor_for_z(map3d.load_map(slug), z)
                self.assertEqual(floor["name"] if floor else None, expected)


class KanalFloorNameTests(unittest.TestCase):
    """Kanal's floors carry the game's names (2026-12-17).

    Observed on one saved match (five rounds, build 10050079): the header site
    of each round names its floor, and the defenders stand at one height during
    preparation.  "B1 Kayaks" rounds: median z 0.6 m (rounds 3 and 5).
    "2F Server Room" rounds: median z 7.4 m (rounds 1, 2 and 4).  The
    RainbowReplays wall match agrees (its Basement, 1F, 2F are sheets 2, 3, 4).
    """

    PREP_HEIGHT = {"B1 Kayaks, B1 Supply Room": 0.6, "2F Server Room, 2F Radar Room": 7.4}

    def test_a_decoded_site_floor_holds_the_defenders_height(self):
        doc = map3d.load_map("kanal")
        for site, z in self.PREP_HEIGHT.items():
            prefix = site.split(" ", 1)[0]
            with self.subTest(site=site):
                floor = map3d.floor_for_z(doc, z)
                self.assertIsNotNone(floor)
                self.assertEqual(floor["name"], prefix)

    def test_names_follow_the_sheets_and_the_published_files_agree(self):
        expected = [(1, "B"), (2, "B1"), (3, "1F"), (4, "2F"), (5, "Roof")]
        self.assertEqual(map3d.MAPS["kanal"]["sheets"], expected)
        doc = map3d.load_map("kanal")
        self.assertEqual([(f["sheet"], f["name"]) for f in doc["floors"]], expected)
        stairs = map3d.load_stairs("kanal", doc["floors"])
        self.assertTrue(stairs)
        pairs = {tuple(flight["floors"]) for flight in stairs["flights"]}
        self.assertEqual(pairs, {("B1", "1F"), ("1F", "2F"), ("2F", "Roof")})

    def test_reference_sheet_and_held_out_keys_follow_the_rename(self):
        doc = map3d.load_map("kanal")
        registration = doc["registration"]
        self.assertEqual(registration.get("referenceSheet"), 2)
        reference = next(f for f in doc["floors"] if f["sheet"] == 2)
        self.assertEqual(registration["pixelToWorld"], reference["pixelToWorld"])
        self.assertEqual(registration["metersPerPixel"], reference["metersPerPixel"])
        for entry in registration["details"]["heldOut"]:
            self.assertEqual(list(entry["floors"]), ["B", "B1", "1F", "2F", "Roof"])


class ClimbRegressionTests(unittest.TestCase):
    def _sample(self, t, x, y, z, side="Attack"):
        return (1, "attacker", side, t, x, y, z, t)

    def test_vertical_facade_motion_is_a_climb(self):
        samples = [self._sample(45.0 + i * 0.25, -25.1, -10.0 + i * 0.1, 6.0 + i * 0.4)
                   for i in range(12)]
        runs = build_map3d.climb_runs(samples)
        self.assertEqual(len(runs), 1)
        self.assertGreaterEqual(len(runs[0]), 10)

    def test_short_drop_flat_walk_and_slope_are_rejected(self):
        short_drop = [self._sample(45.0 + i * 0.25, -25.1, -10.0, 6.0 + i * 0.3)
                      for i in range(5)]
        flat_walk = [self._sample(45.0 + i * 0.25, -25.1, -10.0 + i * 0.5, 6.0 + i * 0.05)
                     for i in range(12)]
        open_slope = [self._sample(45.0 + i * 0.25, -25.1 + i * 0.3, -10.0 + i * 0.1, 6.0 + i * 0.3)
                      for i in range(12)]
        self.assertEqual(build_map3d.climb_runs(short_drop), [])
        self.assertEqual(build_map3d.climb_runs(flat_walk), [])
        self.assertEqual(build_map3d.climb_runs(open_slope), [])

    def test_only_attacker_action_phase_counts(self):
        for start, side in ((35., "Attack"), (60., "Defense")):
            with self.subTest(start=start, side=side):
                samples = [self._sample(start + i * 0.25, -25.1, -10.0, 6.0 + i * 0.4, side=side)
                           for i in range(12)]
                self.assertEqual(build_map3d.climb_runs(samples), [])


class LoaderTests(unittest.TestCase):
    def test_unknown_slug_returns_none(self):
        self.assertIsNone(map3d.load_map("nosuchmap"))
        self.assertIsNone(map3d.load_map("../map3d"))
        self.assertIsNone(map3d.load_map(""))
        self.assertIsNone(map3d.load_map(None))  # type: ignore[arg-type]

    def test_load_known_map(self):
        doc = map3d.load_map("clubhouse")
        self.assertIsNotNone(doc)
        self.assertEqual(doc["map"], "clubhouse")

    def test_native_label_lookup(self):
        self.assertEqual(map3d.slug_for_native("ClubHouseY10"), "clubhouse")
        self.assertEqual(map3d.slug_for_native("Map(436375283234)"), "coastline")
        self.assertEqual(map3d.slug_for_native("Map(447445273533)"), "stadiumalpha")
        self.assertEqual(map3d.slug_for_native("Map(441825219764)"), "outback")
        self.assertEqual(map3d.slug_for_native("Map(409325881472)"), "villa")
        self.assertEqual(map3d.slug_for_native("Map(398899676157)"), "fortress")
        self.assertEqual(map3d.slug_for_native("ConsulateY10"), "consulate")
        self.assertEqual(map3d.slug_for_native("NighthavenLabsY10"), "nighthaven")
        self.assertEqual(map3d.slug_for_native("Map(419965653950)"), "calypso")
        self.assertIsNone(map3d.slug_for_native(None))


class TransformTests(unittest.TestCase):
    def test_round_trip(self):
        matrices = [
            [[0.08, 0.0, -40.0], [0.0, -0.08, 60.0]],
            [[0.05, -0.012, 3.5], [0.011, 0.052, -7.25]],
        ]
        doc = map3d.load_map("coastline")
        if doc:
            matrices.append(doc["registration"]["pixelToWorld"])
        for matrix in matrices:
            for u, v in ((0, 0), (1600, 900), (812.5, 333.25)):
                x, y = map3d.pixel_to_world(matrix, u, v)
                u2, v2 = map3d.world_to_pixel(matrix, x, y)
                self.assertAlmostEqual(u, u2, places=6)
                self.assertAlmostEqual(v, v2, places=6)

    def test_singular_matrix_rejected(self):
        with self.assertRaises(ValueError):
            map3d.invert([[1, 2, 0], [2, 4, 0]])

    def test_floor_for_z(self):
        geometry = {"floors": [{"name": "1F", "zBand": [0, 4]}, {"name": "2F", "zBand": [4, 8]}, {"name": "Roof", "zBand": None}]}
        self.assertEqual(map3d.floor_for_z(geometry, 5)["name"], "2F")
        self.assertIsNone(map3d.floor_for_z(geometry, 20))


class MinedStairTests(unittest.TestCase):
    """research/map3d/stairs.py: stair flights from saved climbs (display only)."""

    @classmethod
    def setUpClass(cls):
        import sys
        sys.path.insert(0, str(ROOT / "research" / "map3d"))
        import stairs  # noqa: E402
        cls.stairs = stairs
        # Two floors 4 m apart inside a 20 m square, with a wall along the stair.
        square = [[0, 0], [20, 0], [20, 20], [0, 20]]
        cls.geometry = {"floors": [
            {"name": "1F", "zBase": 0.0, "zBand": [-1, 2], "footprint": square,
             "walls": [{"a": [0, 4], "b": [20, 4]}]},
            {"name": "2F", "zBase": 4.0, "zBand": [2, 6], "footprint": square, "walls": []},
        ]}

    def climb(self, t0=0.0, x0=2.0, y0=5.0, dz=4.0, run=6.0, *, rate=5):
        n = int(run / 1.2 * rate)  # 1.2 m/s along the flight
        return [[round(t0 + i / rate, 2), round(x0 + run * i / n, 3), y0, round(dz * i / n, 3)] for i in range(n + 1)]

    def doc(self, *tracks):
        return [{"match": "m", "rounds": [{"round": 1, "tracks": {f"p{i}": track for i, track in enumerate(tracks)}}]}]

    def test_stair_slope_becomes_a_flight_with_rising_treads(self):
        flights = self.stairs.mine(self.geometry, self.doc(self.climb(), self.climb(t0=50)))
        self.assertEqual(len(flights), 1)
        flight = flights[0]
        self.assertEqual((flight["from"], flight["to"]), (0, 1))
        self.assertEqual(flight["evidence"]["climbs"], 2)
        self.assertEqual(flight["confidence"], "observed")
        on_line = sorted((x, z) for x, y, z in flight["cells"] if abs(y - 5.0) < 0.01)
        self.assertLess(on_line[0][1], 1.0)
        self.assertGreater(on_line[-1][1], 3.0)
        self.assertTrue(all(b[1] >= a[1] - 0.05 for a, b in zip(on_line, on_line[1:])))

    def test_vertical_moves_and_flat_walks_are_not_stairs(self):
        rappel = [[i / 5, 10.0, 10.0, min(4.0, i * 0.3)] for i in range(20)]     # straight up a wall
        drop = [[i / 5, 10.0 + i * 0.05, 10.0, 4.0 if i < 5 else 0.0] for i in range(10)]  # hatch drop
        flat = [[i / 5, 2.0 + i * 0.25, 12.0, 0.0] for i in range(40)]
        self.assertEqual(self.stairs.mine(self.geometry, self.doc(rappel, drop, flat)), [])

    def test_open_outdoor_slope_is_terrain(self):
        far = {"floors": [dict(f, footprint=[[100, 100], [120, 100], [120, 120], [100, 120]], walls=[])
                          for f in self.geometry["floors"]]}
        self.assertEqual(self.stairs.mine(far, self.doc(self.climb(), self.climb(t0=50))), [])

    def test_loader_merges_a_valid_sidecar_and_skips_malformed_flights(self):
        doc = map3d.load_map("chalet")
        stairs = doc.get("stairs")
        self.assertIsNotNone(stairs, "run research/map3d/stairs.py")
        self.assertEqual(stairs["schema"], map3d.STAIRS_SCHEMA)
        names = [f["name"] for f in doc["floors"]]
        self.assertTrue(any(names[f["from"]] == "B" and names[f["to"]] == "1F" for f in stairs["flights"]))
        for flight in stairs["flights"]:
            self.assertLess(flight["from"], flight["to"])
            self.assertTrue(all(len(cell) == 3 for cell in flight["cells"]))
        renumbered = [{"name": "1F"}, {"name": "B"}, {"name": "Roof"}, {"name": "2F"}]
        self.assertIsNone(map3d.load_stairs("chalet", renumbered))
        self.assertIsNone(map3d.load_stairs("../chalet"))
        self.assertIsNone(map3d.load_stairs("nosuchmap"))

    def test_every_shipped_sidecar_loads_with_its_geometry(self):
        sidecars = sorted((ROOT / "research" / "map3d" / "stairs").glob("*.json"))
        self.assertGreaterEqual(len(sidecars), 1)
        for path in sidecars:
            with self.subTest(map=path.stem):
                doc = map3d.load_map(path.stem)
                self.assertIsNotNone(doc)
                self.assertIsNotNone(doc.get("stairs"))
                names = [floor["name"] for floor in doc["floors"]]
                for flight in doc["stairs"]["flights"]:
                    self.assertEqual([names[flight["from"]], names[flight["to"]]], flight["floors"])

    def test_kafe_villa_and_oregon_sidecars_load(self):
        # Mined on the 2026-12-16 camera plans. Villa's roof now has its own band, so
        # its 2F->Roof climbs count; Oregon's unbanded 3F still blocks 2F->Roof.
        for slug, flights, climbs in (("kafe", 24, 83), ("villa", 24, 91), ("oregon", 16, 137)):
            with self.subTest(map=slug):
                stairs = map3d.load_stairs(slug)
                self.assertIsNotNone(stairs)
                self.assertEqual(len(stairs["flights"]), flights)
                self.assertEqual(sum(f["evidence"]["climbs"] for f in stairs["flights"]), climbs)
                # No flight may be labelled across an unbanded intermediate floor.
                floors = map3d.load_map(slug)["floors"]
                for flight in stairs["flights"]:
                    self.assertEqual(flight["to"], flight["from"] + 1)

    def test_stairs_path_is_beside_the_resolved_geometry(self):
        geometry = map3d.map_path("chalet")
        self.assertIsNotNone(geometry)
        self.assertEqual(map3d.stairs_path("chalet"), geometry.parent / "stairs" / "chalet.json")

    @staticmethod
    def _geometry():
        square = [[100, 100], [120, 100], [120, 120], [100, 120]]
        return {"schema": "map3d/1", "map": "villa",
                "registration": {"status": "fitted", "method": "test"},
                "floors": [
                    {"name": "1F", "zBase": 0.0, "zBand": [-1, 2], "footprint": square,
                     "walls": [{"a": [100, 104], "b": [120, 104]}]},
                    {"name": "2F", "zBase": 4.0, "zBand": [2, 6], "footprint": square, "walls": []},
                ]}

    @staticmethod
    def _cache(root: Path):
        climb = [[round(i / 5, 2), round(102 + i * 0.24, 3), 105, round(4 * i / 25, 3)]
                 for i in range(26)]
        root.mkdir(parents=True, exist_ok=True)
        (root / "Match-test.json").write_text(json.dumps({
            "match": "Match-test", "map": "Villa", "slug": "villa",
            "rounds": [{"round": None, "tracks": {"p1": climb}}],
        }), encoding="utf-8")
        return root

    def test_audit_classifies_maps_without_writing(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            geometry_path = root / "villa.json"
            geometry_path.write_text(json.dumps(self._geometry()), encoding="utf-8")
            cache = self._cache(root / "tracks")
            sidecars = root / "sidecars"
            sidecars.mkdir()
            blocked = self.stairs._audit_map("tower", cache, sidecars)
            self.assertEqual(blocked["status"], "blocked")
            self.assertIn("unregistered", blocked["reason"])
            missing = self.stairs._audit_map("villa", cache, sidecars, geometry_path)
            self.assertEqual(missing["status"], "missing")
            self.assertEqual(missing["runtimeFlights"], 0)
            self.stairs.build("villa", cache=cache, out_dir=sidecars, geometry_path=geometry_path)
            current = self.stairs._audit_map("villa", cache, sidecars, geometry_path)
            self.assertEqual(current["status"], "current")
            self.assertEqual((current["mine"]["flights"], current["mine"]["climbs"]), (1, 1))
            self.assertEqual(current["runtimeFlights"], 1)
            changed = json.loads((sidecars / "villa.json").read_text(encoding="utf-8"))
            changed["cell"] = 1.0
            (sidecars / "villa.json").write_text(json.dumps(changed), encoding="utf-8")
            scaled = self.stairs._audit_map("villa", cache, sidecars, geometry_path)
            self.assertEqual(scaled["status"], "stale")
            self.assertIn("cell scale", scaled["reason"])
            changed["cell"] = 0.25
            changed["flights"].append({**changed["flights"][0], "floors": ["1F", "Roof"]})
            (sidecars / "villa.json").write_text(json.dumps(changed), encoding="utf-8")
            mixed = self.stairs._audit_map("villa", root / "empty-cache", sidecars, geometry_path)
            self.assertEqual(mixed["runtimeFlights"], 1)
            self.assertEqual(mixed["status"], "stale")
            before = {path.name: path.read_bytes() for path in sidecars.glob("*.json")}
            self.stairs._audit_map("villa", cache, sidecars, geometry_path)
            self.assertEqual(before, {path.name: path.read_bytes() for path in sidecars.glob("*.json")})

    def test_audit_validates_the_runtime_contract_without_crashing(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            geometry_path = root / "villa.json"
            geometry_path.write_text(json.dumps(self._geometry()), encoding="utf-8")
            cache = self._cache(root / "tracks")
            sidecars = root / "sidecars"
            sidecars.mkdir()
            base = {"schema": "map3d-stairs/1", "cell": 0.25,
                    "flights": [{"from": 0, "to": 1, "floors": ["1F", "2F"],
                                 "cells": [[0, 0, 0.5]],
                                 "evidence": {"climbs": 1, "players": 1, "rounds": 1, "matches": 1}}]}
            cases = {
                "schema": {**base, "schema": "other/1"},
                "cell": {**base, "cell": "wide"},
                "floors": {**base, "flights": [{**base["flights"][0], "floors": ["1F", "Roof"]}]},
                "cell-values": {**base, "flights": [{**base["flights"][0], "cells": [[0, 0, "x"]]}]},
                "evidence": {**base, "flights": [{**base["flights"][0],
                                                   "evidence": {"climbs": "many", "players": 1, "rounds": 1, "matches": 1}}]},
            }
            for name, doc in cases.items():
                with self.subTest(case=name):
                    (sidecars / "villa.json").write_text(json.dumps(doc), encoding="utf-8")
                    row = self.stairs._audit_map("villa", cache, sidecars, geometry_path)
                    self.assertEqual(row["status"], "stale")
                    self.assertIn("invalid sidecar", row["reason"])
                    self.assertTrue(row["problems"])
                    self.assertEqual(row["runtimeFlights"], 1 if name == "evidence" else 0)
            (sidecars / "villa.json").write_text("{not json", encoding="utf-8")
            row = self.stairs._audit_map("villa", cache, sidecars, geometry_path)
            self.assertEqual(row["status"], "stale")
            self.assertIn("unreadable", row["reason"])

    def test_check_mode_writes_only_the_requested_report(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            empty_cache = root / "empty-tracks"
            empty_cache.mkdir()
            sidecars = root / "sidecars"
            sidecars.mkdir()
            sentinel = sidecars / "keep.json"
            sentinel.write_text('{"schema": "map3d-stairs/1"}', encoding="utf-8")
            before = sentinel.read_bytes()
            report_path = root / "audit.json"
            self.assertEqual(self.stairs.main(["--check", "--cache", str(empty_cache),
                                               "--out", str(sidecars), "--json", str(report_path)]), 0)
            report = json.loads(report_path.read_text(encoding="utf-8"))
            self.assertEqual(report["schema"], self.stairs.AUDIT_SCHEMA)
            self.assertEqual(report["summary"]["maps"], len(map3d.MAPS))
            self.assertEqual(report["summary"]["supported"], 0)
            self.assertEqual(report["summary"]["current"], 0)
            self.assertEqual(sentinel.read_bytes(), before)


class NighthavenObjectiveGlyphTests(unittest.TestCase):
    """The Nighthaven '?' objective glyphs must not become breakable walls."""

    FALSE_SPANS = {
        1: (((810.5, 505), (810.5, 518)), ((932, 550), (932, 563))),
        2: (((1092, 400), (1092, 413)), ((805.7, 493.5), (805.7, 504.5)),
            ((893.2, 549.5), (893.3, 538.5)), ((1070, 353.8), (1085.7, 343.4))),
        3: (((847.6, 443.5), (847.7, 454.5)), ((914, 501), (914, 514))),
    }
    NEARBY_REAL_WALLS = (
        (1076, 398, 1078, 417, "solid"),
        (784, 453, 786, 528, "solid"),
        (813, 526, 875, 528, "solid"),
        (873, 527, 875, 598, "solid"),
    )

    @staticmethod
    def _span_near(span, expected, tolerance=3.0):
        a, b = span
        c, d = expected
        direct = max(math.dist(a, c), math.dist(b, d))
        reverse = max(math.dist(a, d), math.dist(b, c))
        return min(direct, reverse) <= tolerance

    @classmethod
    def _emitted_spans(cls, sheet):
        spans = []
        for x0, y0, x1, y1, _kind in sheet.walls:
            if y1 - y0 >= x1 - x0:
                cx = (x0 + x1) / 2
                spans.append(((cx, y0), (cx, y1)))
            else:
                cy = (y0 + y1) / 2
                spans.append(((x0, cy), (x1, cy)))
        for ax, ay, bx, by, _thickness, _kind in sheet.segments:
            spans.append(((ax, ay), (bx, by)))
        return spans

    def test_objective_glyph_spans_are_not_walls(self):
        import shutil
        import sys
        sheets = {n: PUBLIC / "blueprints" / f"nighthaven-{n}.jpg" for n in self.FALSE_SPANS}
        missing = [str(path) for path in sheets.values() if not path.is_file()]
        if missing:
            self.skipTest("optional blueprint pack is not installed; run research/fetch_blueprints.py")
        if not (shutil.which("ffmpeg") and shutil.which("ffprobe")):
            self.skipTest("ffmpeg/ffprobe are required to decode blueprint images")
        sys.path.insert(0, str(ROOT / "research" / "map3d"))
        import extract  # noqa: E402
        m_per_px = map3d.load_map("nighthaven")["registration"]["metersPerPixel"]
        for number, path in sheets.items():
            sheet = extract.extract_sheet(path, m_per_px=m_per_px)
            with self.subTest(sheet=number):
                emitted = self._emitted_spans(sheet)
                for false_span in self.FALSE_SPANS[number]:
                    self.assertFalse(
                        any(self._span_near(span, false_span) for span in emitted),
                        f"objective glyph emitted as wall near {false_span}")
                if number == 2:
                    for wall in self.NEARBY_REAL_WALLS:
                        self.assertIn(wall, sheet.walls)
                    self.assertIn((1081.0, 360.0, 40, 40), sheet.hatches)


class WindowSafetyTests(unittest.TestCase):
    def test_build_helpers_hide_spawned_console_windows(self):
        # ffmpeg/ffprobe/r6d are spawned by the map3d build; on Windows each
        # create must carry CREATE_NO_WINDOW so a first-run build does not flash
        # a shell window.
        root = ROOT / "research" / "map3d"
        imaging = (root / "imaging.py").read_text(encoding="utf-8")
        collect = (root / "collect_tracks.py").read_text(encoding="utf-8")
        self.assertIn("CREATE_NO_WINDOW = getattr(subprocess", imaging)
        for call in ("probe = subprocess.run(", "raw = subprocess.run(", "subprocess.run(\n"):
            self.assertIn(call, imaging)
        self.assertGreaterEqual(imaging.count("creationflags=CREATE_NO_WINDOW"), 3)
        self.assertIn('creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0)', collect)


class LegacyKanalNamesTests(unittest.TestCase):
    def test_local_copy_with_old_names_is_renamed_by_sheet(self):
        floors = [{"name": n} for n in ("B", "1F", "2F", "3F", "Roof")]
        renamed = map3d._current_floor_names("kanal", floors)
        self.assertEqual([f["name"] for f in floors], ["B", "B1", "1F", "2F", "Roof"])
        self.assertEqual(renamed["3F"], "2F")
        self.assertEqual(map3d._current_floor_names("kanal", floors), {})
        self.assertEqual(map3d._current_floor_names("bank", [{"name": "1F"}]), {})


if __name__ == "__main__":
    unittest.main()
