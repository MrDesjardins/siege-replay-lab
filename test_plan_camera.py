"""Camera registration, wall contacts and passages on synthetic plans."""
import math
import random
import sys
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parent / "research" / "map3d"))
import map3d  # noqa: E402
import map_autobuild  # noqa: E402
import passages  # noqa: E402
import plan_camera as camera  # noqa: E402
import rewall  # noqa: E402
import wall_contacts  # noqa: E402


def wall(ax, ay, bx, by, kind="solid"):
    return {"a": [ax, ay], "b": [bx, by], "thickness": 0.3, "kind": kind}


def walk(x0, y0, x1, y1, t0=0.0, z=0.0, step=0.5):
    n = max(1, round(math.hypot(x1 - x0, y1 - y0) / step))
    return [[t0 + 0.2 * i, x0 + (x1 - x0) * i / n, y0 + (y1 - y0) * i / n, z] for i in range(n + 1)]


def match(name, *tracks):
    return {"match": name, "rounds": [{"round": 1, "players": {f"p{i}": "Defense" for i in range(len(tracks))},
                                       "tracks": {f"p{i}": t for i, t in enumerate(tracks)}}]}


class WallContactTests(unittest.TestCase):
    def test_slide_along_a_wall_is_one_run(self):
        rows = [(i * 0.05, 3.2, i * 0.2, 1.0) for i in range(12)]
        self.assertEqual(wall_contacts.runs(rows), [[0, 3.2, 0.0, 2.2, 1.0]])

    def test_diagonal_pauses_and_climbs_are_not_contacts(self):
        diagonal = [(i * 0.05, i * 0.1, i * 0.2, 1.0) for i in range(12)]
        pauses = [(i * 0.5, 3.2, i * 0.2, 1.0) for i in range(12)]
        stairs = [(i * 0.05, 3.2, i * 0.2, 1.0 + i * 0.15) for i in range(12)]
        for rows in (diagonal, pauses, stairs):
            self.assertEqual(wall_contacts.runs(rows), [])


class StraightenTests(unittest.TestCase):
    def test_near_axis_walls_become_exact_and_share_a_line(self):
        a, b, far = camera.straighten([wall(0, 1.00, 4, 1.05), wall(4, 1.08, 6, 1.08), wall(0, 1.5, 4, 1.5)])
        self.assertEqual(a["a"][1], a["b"][1])
        self.assertEqual(a["a"][1], b["a"][1])
        self.assertEqual(far["a"][1], 1.5)

    def test_diagonals_and_separate_walls_stay(self):
        walls = [wall(0, 0, 3, 3), wall(0, 1.0, 2, 1.0), wall(9, 1.1, 12, 1.1)]
        self.assertEqual(camera.straighten(walls), walls)

    def test_outline_edges(self):
        out = camera.square_outline([[0, 0.02], [10, 0], [10.03, 5], [7, 8], [0.01, 8.02]])
        self.assertEqual(out[0][1], out[1][1])
        self.assertEqual(out[1][0], out[2][0])
        self.assertEqual(out[0][0], out[4][0])
        self.assertEqual(out[2][1], 5)


class CameraTests(unittest.TestCase):
    def test_higher_floors_have_fewer_metres_per_pixel_around_one_centre(self):
        c = {"m0": 0.1, "slope": 0.01, "x": 5.0, "y": -3.0, "z0": 0.0}
        low, high = camera.floor_matrix(c, -4), camera.floor_matrix(c, 8)
        self.assertAlmostEqual(low[0][0], 0.104)
        self.assertAlmostEqual(high[0][0], 0.092)
        for matrix in (low, high):
            for value, expected in zip(map3d.pixel_to_world(matrix, 800, 450), (5, -3)):
                self.assertAlmostEqual(value, expected)

    def test_search_variables_round_trip(self):
        sheets = SimpleNamespace(mid=[30.0, -12.0], z0=2.0)
        for extra in ({}, {"centre": [400.0, 300.0]}):
            c = {"m0": 0.1, "slope": 0.006, "x": 5.0, "y": -3.0, "z0": 2.0, **extra}
            back = camera._pack(sheets, camera._unpack(sheets, c))
            for key in ("m0", "slope", "x", "y"):
                self.assertAlmostEqual(back[key], c[key])
            self.assertEqual(back.get("centre"), c.get("centre"))

    def test_fit_recovers_the_camera_from_contacts_and_steps(self):
        truth = {"m0": 0.1, "slope": 0.008, "x": 0.0, "y": 0.0, "z0": 2.0}
        rng = random.Random(3)
        floors, rounds, contacts = [], {}, []
        for k, z in enumerate((0.0, 4.0)):
            matrix = camera.floor_matrix(truth, z)
            walls = []
            for i in range(14):
                u, v = rng.randrange(650, 950), rng.randrange(330, 570)
                ends = ((u, v, u + 40, v), (u, v, u, v + 40))[i % 2]
                (ax, ay), (bx, by) = (map3d.pixel_to_world(matrix, *ends[n:n + 2]) for n in (0, 2))
                walls.append(wall(ax, ay, bx, by))
                axis = 1 - i % 2
                along = sorted(((ax, bx), (ay, by))[1 - axis])
                for side in (-1, 1):
                    contacts.append([axis, (ax, ay)[axis] + side * camera.WALL_OFFSET_M, *along, z, 0])
            floors.append({"name": f"{k + 1}F", "zBase": z, "zBand": [z - 2, z + 2], "walls": walls})
        shifted = {**truth, "m0": 0.102, "slope": 0.0, "x": 0.25, "y": -0.2}
        doc = {"floors": [{**f, "walls": [dict(w, a=list(map3d.pixel_to_world(camera.floor_matrix(shifted, f["zBase"]), *p)),
                                               b=list(map3d.pixel_to_world(camera.floor_matrix(shifted, f["zBase"]), *q)))
                                          for w in f["walls"]
                                          for inverse in [map3d.invert(camera.floor_matrix(truth, f["zBase"]))]
                                          for p, q in [(map3d.pixel_to_world(inverse, *w["a"]),
                                                        map3d.pixel_to_world(inverse, *w["b"]))]]} for f in floors],
               "registration": {"pixelToWorld": camera.floor_matrix(shifted, 0), "metersPerPixel": 0.102}}
        grid = bytes([1]) * (800 * 450)
        foot = SimpleNamespace(foot=[grid, grid], gw=800, gh=450, inside=lambda *_: 1)
        real = camera.audit.FootprintSet
        camera.audit.FootprintSet = lambda *_: SimpleNamespace(scorer=foot)
        try:
            sheets = camera.Sheets("chalet", doc)
        finally:
            camera.audit.FootprintSet = real
        evidence = camera.Evidence(sheets, [{"match": "m", "rounds": [{"players": rounds, "tracks": {}, "contacts": contacts}]}])
        start = {**shifted, "z0": sheets.z0}
        found = camera.search(evidence, evidence, log=lambda *_, **__: None)[0][1]
        self.assertLess(evidence.agreement(start), 0.5)
        self.assertGreater(evidence.agreement(found), 0.9)
        self.assertAlmostEqual(found["m0"], 0.1, delta=0.0006)
        self.assertAlmostEqual(found["slope"], 0.008, delta=0.003)

    def test_camera_maps_are_not_rebuilt_by_imports(self):
        geometry = {"registration": {"status": "fitted", "camera": {"m0": 0.1}, "matches": ["one"]}}
        self.assertIsNone(map_autobuild.build_reason("chalet", "two", geometry))

    def test_reference_sheet_prefers_explicit_then_matrix_then_1f(self):
        floors = [{"sheet": 1, "name": "B", "pixelToWorld": [[1, 0, 0], [0, -1, 0]]},
                  {"sheet": 2, "name": "B1", "pixelToWorld": [[2, 0, 0], [0, -2, 0]]},
                  {"sheet": 3, "name": "1F", "pixelToWorld": [[3, 0, 0], [0, -3, 0]]}]
        doc = {"floors": floors, "registration": {"pixelToWorld": [[2, 0, 0], [0, -2, 0]]}}
        self.assertEqual(camera.reference_sheet(doc), 2)
        doc["registration"]["referenceSheet"] = 3
        self.assertEqual(camera.reference_sheet(doc), 3)
        self.assertEqual(camera.reference_sheet(
            {"floors": [{"sheet": 2, "name": "B1"}, {"sheet": 3, "name": "1F"}], "registration": {}}), 3)

    def test_apply_camera_keeps_an_explicit_reference_sheet(self):
        def floor(sheet, name, z):
            return {"sheet": sheet, "name": name, "zBase": z, "zBand": [z - 1, z + 3], "height": 4.0,
                    "walls": [], "windows": [], "hatches": [],
                    "footprint": [[0, 0], [1, 0], [1, 1]],
                    "pixelToWorld": [[0.2, 0, 0], [0, -0.2, 0]], "metersPerPixel": 0.2}
        doc = {"floors": [floor(1, "B", 0.0), floor(2, "B1", 4.0), floor(3, "1F", 8.0)],
               "registration": {"status": "fitted", "pixelToWorld": [[0.2, 0, 0], [0, -0.2, 0]],
                                "metersPerPixel": 0.2, "referenceSheet": 2,
                                "camera": {"m0": 0.2, "slope": 0.01, "x": 0.0, "y": 0.0, "z0": 4.0}}}
        result = {"slug": "kanal", "camera": {"m0": 0.2, "slope": 0.01, "x": 0.0, "y": 0.0, "z0": 4.0},
                  "matches": ["m"], "builds": ["10050079"], "heldOut": [],
                  "all": {"insideRatio": 1.0, "crossingsPer1000": 0.0, "contactAgreement": 0.0}}
        with mock.patch.object(camera, "load_matches", return_value=[]), \
                mock.patch.object(camera, "traced_outlines", return_value=None):
            out = camera.apply_camera(doc, result)
        self.assertEqual(out["registration"]["referenceSheet"], 2)
        sheet2 = next(f for f in out["floors"] if f["sheet"] == 2)
        self.assertEqual(out["registration"]["pixelToWorld"], sheet2["pixelToWorld"])
        self.assertEqual(out["registration"]["metersPerPixel"], sheet2["metersPerPixel"])


class RoofLevelTests(unittest.TestCase):
    def plan(self, high):
        return {"floors": [{"name": "2F", "sheet": 3, "zBase": 4.0, "zBand": [2.0, high], "height": 4.4},
                           {"name": "Roof", "sheet": 4, "zBase": 8.4, "zBand": None, "reasons": {"zBand": "none"}}],
                "registration": {"zLevels": [{"z": 4.0, "zBand": [2.0, high], "samples": 1000, "sheet": 3}]}}

    def test_players_on_the_roof_leave_the_top_storey(self):
        doc = camera.split_roof(self.plan(10.0), [match("m", walk(0, 0, 200, 0, z=8.8), walk(0, 0, 200, 0, z=4.0))])
        top, roof = doc["floors"]
        self.assertEqual((top["zBand"], roof["zBand"], roof["zBase"]), ([2.0, 7.2], [7.2, 10.0], 8.8))
        self.assertNotIn("reasons", roof)
        self.assertEqual([r["sheet"] for r in doc["registration"]["zLevels"]], [3, 4])

    def test_a_few_jumps_or_a_known_roof_change_nothing(self):
        few = [match("m", walk(0, 0, 10, 0, z=8.8))]
        self.assertEqual(camera.split_roof(self.plan(10.0), few), self.plan(10.0))
        known = self.plan(7.0)
        known["floors"][1]["zBand"] = [7.0, 10.0]
        self.assertEqual(camera.split_roof(known, [match("m", walk(0, 0, 200, 0, z=8.8))])["floors"][0]["zBand"], [2.0, 7.0])


class PassageTests(unittest.TestCase):
    doc = {"floors": [{"name": "1F", "zBand": [-1, 2], "zBase": 0, "pixelToWorld": [[0.1, 0, 0], [0, -0.1, 0]],
                       "walls": [wall(0, 0, 10, 0), wall(0, 3, 1.5, 3)]}],
           "registration": {"pixelToWorld": [[0.1, 0, 0], [0, -0.1, 0]]}}

    def through(self, x, count=3, players=2, **kw):
        return [match(f"m{i}", *(walk(x + 0.1 * p, -1.6, x + 0.1 * p, 1.5, **kw) for p in range(players)))
                for i in range(count)]

    def test_a_used_doorway_is_opened_and_the_rest_of_the_wall_stays(self):
        out, report = passages.open_walls(self.doc, passages.passes(self.doc, self.through(4)))
        self.assertEqual(len(report), 1)
        self.assertEqual((report[0]["matches"], report[0]["passes"]), (3, 6))
        first, second = out["floors"][0]["walls"][:2]
        self.assertEqual(first["a"], [0, 0])
        self.assertTrue(3.4 < first["b"][0] < 4 < 4.2 < second["a"][0] < 4.8)
        self.assertEqual(second["b"], [10, 0])

    def test_too_few_matches_slides_and_vaults_do_not_open_a_wall(self):
        slide = [match(f"m{i}", *([[0.2 * k, 1 + 0.4 * k, 0.1 * (-1) ** k, 0] for k in range(20)] for _ in range(2)))
                 for i in range(3)]
        vault = self.through(4)
        for m in vault:
            for track in m["rounds"][0]["tracks"].values():
                for row in track:
                    row[3] = 0.5 if row[2] > 0 else 0
        for found in (self.through(4, count=2), slide, vault):
            out, report = passages.open_walls(self.doc, passages.passes(self.doc, found))
            self.assertEqual((out["floors"], report), (self.doc["floors"], []))

    def test_mostly_crossed_wall_is_dropped(self):
        found = []
        for i in range(3):
            found.append(match(f"m{i}", *(walk(x, 1.9, x, 4) for x in (0.3, 0.6, 0.9, 1.2))))
        out, report = passages.open_walls(self.doc, passages.passes(self.doc, found))
        self.assertTrue(report[0]["whole"])
        self.assertEqual(out["floors"][0]["walls"], self.doc["floors"][0]["walls"][:1])

    def test_a_printed_door_opens_with_one_pass(self):
        found = passages.passes(self.doc, self.through(4, count=1, players=1))
        out, report = passages.open_walls(self.doc, found, {(0, 0): [(3.0, 5.0), (7.0, 8.5)]})
        self.assertEqual([(r["open"], r["printedDoor"]) for r in report], [([3.0, 5.0], True)])
        self.assertEqual([(w["a"][0], w["b"][0]) for w in out["floors"][0]["walls"][:2]], [(0.0, 3.0), (5.0, 10)])

    def test_carry_keeps_a_published_short_stub(self):
        doc = {"floors": [{"name": "1F", "walls": [wall(0, 0, 9.15, 0)]}], "registration": {}}
        published = {"registration": {"passages": {"spans": [
            {"floor": "1F", "a": [0, 0], "b": [9.15, 0], "open": [0.3357, 1.6072]}]}}}
        out, cut = rewall.carry_openings(doc, published)
        walls = out["floors"][0]["walls"]
        self.assertEqual(cut, 1)
        self.assertEqual([(w["a"][0], w["b"][0]) for w in walls], [(0, 0.34), (1.61, 9.15)])

    def test_door_slots_need_white_wall_on_both_sides(self):
        w, h = 120, 40
        ink = bytearray([60]) * (w * h)
        for v in range(17, 24):                    # a 7 px wall with one slot
            for u in range(10, 110):
                ink[v * w + u] = 60 if v == 20 and 40 <= u < 60 else 250
        for u in range(80, 100):                   # a gap cut right through it
            for v in range(17, 24):
                ink[v * w + u] = 60
        slots = passages.door_slots((w, h, ink, ink, ink), (10, 20), (109, 20), 9.9)
        self.assertEqual(len(slots), 1)
        self.assertAlmostEqual(slots[0][0], 3.0, delta=0.15)
        self.assertAlmostEqual(slots[0][1], 4.9, delta=0.15)

    def test_tidy_keeps_columns_and_anchored_breakables(self):
        floor = {**self.doc["floors"][0], "walls": [
            wall(0, 0, 10, 0), wall(5, 5, 5.6, 5), wall(2, 0.1, 2, 3, "breakable"), wall(7, 4, 8, 4, "breakable"),
            wall(20, -20, 21, -20), wall(120, -80, 121, -80)]}
        false = [{"floor": "1F", "a": [20.5, -20.5], "b": [20.5, -19.5], "whole": True}]
        out, counts = passages.tidy({**self.doc, "floors": [floor]}, false)
        self.assertEqual(out["floors"][0]["walls"], floor["walls"][:3])
        self.assertEqual(counts, {"nearFalse": 1, "floatingBreakable": 1, "key": 1, "terrain": 0})

    def test_tidy_drops_roof_terrain_but_not_the_roof(self):
        roof = {**self.doc["floors"][0], "name": "Roof", "walls": [wall(1, 1, 9, 1), wall(60, -40, 80, -40)],
                "hatches": [{"center": [5, 5], "size": [2, 2]}, {"center": [70, 5], "size": [11, 5]}],
                "footprintParts": [[[60, 0], [70, 0], [70, 9]], [[0, 0], [10, 0], [10, 9]]]}
        out, counts = passages.tidy({**self.doc, "floors": [self.doc["floors"][0], roof]}, [])
        self.assertEqual(counts["terrain"], 3)
        self.assertEqual((len(out["floors"][1]["walls"]), len(out["floors"][1]["hatches"])), (1, 1))
        self.assertEqual(out["floors"][1]["footprint"], roof["footprintParts"][1])


if __name__ == "__main__":
    unittest.main()
