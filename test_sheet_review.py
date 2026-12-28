"""The pure readings behind research/map3d/sheet_review.py, on synthetic input."""
import gzip
import json
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent / "research" / "map3d"))
import sheet_review as review  # noqa: E402
import wall_additions as walls  # noqa: E402
import wall_crossings  # noqa: E402

WALL = (0, 0, 40, 0)


class ProfileTest(unittest.TestCase):
    def test_pixels(self):
        self.assertEqual(review.colour(230, 200, 20), "Y")
        self.assertEqual(review.colour(250, 250, 250), "W")
        self.assertEqual(review.colour(40, 40, 40), "D")

    def test_cuts_across_a_wall_line(self):
        for row, kind in (("....WWWWWWW....", "W"), (".....WWDWW.....", "1"), ("...WWDWDWW.....", "2"),
                          (".....DDYDD.....", "B"), ("...............", "0")):
            self.assertEqual(review.classify_profile(row), kind, row)

    def test_yellow_beside_a_broad_white_wall_is_not_hazard_paint(self):
        self.assertEqual(review.classify_profile("....WWWWWYY....", 4), "W")

    def test_thin_white_wall_is_distinct_from_a_grey_slot(self):
        self.assertEqual(review.classify_profile("......WW.......", 4, ".....gPPg......"), "t")
        self.assertEqual(review.classify_profile("...............", 4, ".....gggg......"), "0")
        self.assertEqual(review.openings_in("WWWW" + "t" * 10 + "WWWW", 5, 20), [])

    def test_a_stretch_needs_wall_at_both_ends_and_a_plausible_length(self):
        self.assertEqual(review.openings_in("WWWW" + "1" * 10 + "WWWW", 5, 20), [(4, 14, "1")])
        self.assertEqual(review.openings_in("WWWW" + "1" * 10, 5, 20), [])
        self.assertEqual(review.openings_in("WWWW" + "0" * 40 + "WWWW", 5, 20), [])

    def test_hazard_paint_alternates(self):
        self.assertTrue(review.is_hazard(["YYYDDDYYYDDDYYYDDD"]))
        self.assertFalse(review.is_hazard(["Y" * 9 + "D" * 9]))  # one change is furniture


class GeometryTest(unittest.TestCase):
    def test_a_clean_gap_needs_wall_carrying_on_past_both_ends(self):
        self.assertTrue(review.flanked((20, 0, 30, 0), [(0, 0, 20, 0), (30, 0, 50, 0)]))
        # A cut across a corridor has only the two side walls.
        self.assertFalse(review.flanked((20, 0, 30, 0), [(20, -20, 20, 20), (30, -20, 30, 20)]))

    def test_collinear_pieces_merge_into_one_line(self):
        lines = list(review.merge_lines([(0, 0, 10, 0), (14, 1, 30, 1), (0, 20, 10, 20)], 4, 8))
        self.assertEqual(len(lines), 2)

    def test_a_stroke_beside_drawn_wall_doubles_it(self):
        self.assertTrue(review.doubles((0, 6, 40, 6), [WALL], 8))
        self.assertFalse(review.doubles((0, 20, 40, 20), [WALL], 8))
        self.assertFalse(review.doubles((0, 6, 40, 6), [], 8))

    def test_one_printed_opening_is_listed_once(self):
        first, twin, other = (0, 0, 16, 0, "door"), (0, 5, 16, 5, "opening"), (60, 0, 76, 0, "door")
        self.assertEqual(review.distinct([first, twin, other]), [first, other])

    def test_an_opening_alone_on_the_plan_is_dropped(self):
        door = (50, 0, 66, 0, "door")
        self.assertEqual(review.anchored([door], [WALL]), [door])
        self.assertEqual(review.anchored([door], [(200, 0, 240, 0)]), [])
        # The stroke a doorway cuts away cannot hold it.
        self.assertEqual(review.anchored([door], [(50, 0, 66, 0)]), [])


class AdditionRunTest(unittest.TestCase):
    def test_print_noise_is_bridged_but_a_slot_or_a_doorway_is_not(self):
        self.assertEqual(walls.runs("kkkk..kkkk", 2, 7), [(0, 10)])
        self.assertEqual(walls.runs("kkkk" + "." * 9 + "kkkk", 5, 7), [(0, 4), (13, 17)])
        self.assertEqual(walls.runs("kkkksssskkkk", 9, 7), [(0, 4), (8, 12)])

    def test_a_broad_white_junction_joins_and_a_vehicle_does_not(self):
        self.assertEqual(walls.runs("kkkkffffffkkkk", 2, 7), [(0, 14)])
        self.assertEqual(walls.runs("kkkk" + "f" * 30 + "kkkk", 2, 7), [(0, 4), (34, 38)])

    def test_dim_hazard_is_olive_not_floor_brown_or_white(self):
        self.assertTrue(review.dim_hazard(130, 120, 40))
        self.assertFalse(review.dim_hazard(140, 100, 60))
        self.assertFalse(review.dim_hazard(230, 230, 230))


class AdditionGeometryTest(unittest.TestCase):
    def test_only_the_stretch_no_stroke_covers_is_proposed(self):
        self.assertEqual(walls.uncovered((0, 0, 40, 0), [(0, 2, 20, 2)], 5, 6), [(25.0, 0.0, 40.0, 0.0)])

    def test_a_trace_lying_on_a_drawn_wall_is_trimmed_and_junctions_stay_whole(self):
        self.assertEqual(walls.undrawn((0, 0, 40, 0), [(0, 1, 20, 1)]), [(20.0, 0.0, 40.0, 0.0)])
        self.assertEqual(walls.undrawn((0, 0, 40, 0), [(20, -20, 20, 20)]), [(0.0, 0.0, 40.0, 0.0)])
        self.assertEqual(walls.undrawn((0, 0, 40, 0), [(-5, 0, 45, 0)]), [])

    def test_an_end_reaches_the_wall_it_runs_into_only_over_ink(self):
        side = (40, -20, 40, 20)
        self.assertEqual(walls.join_end((0, 0, 34, 0), [side], 8, lambda x, y: True), (0.0, 0.0, 40.0, 0.0))
        self.assertEqual(walls.join_end((0, 0, 34, 0), [side], 8, lambda x, y: False), (0, 0, 34, 0))
        self.assertEqual(walls.join_end((0, 0, 20, 0), [side], 8, lambda x, y: True), (0, 0, 20, 0))

    def test_parallel_lines_do_not_meet(self):
        self.assertIsNone(walls.meet((0, 0, 10, 0), (0, 5, 10, 6)))
        self.assertEqual(walls.meet((0, 0, 10, 0), (4, -5, 4, 5)), (4.0, 0.0))

    def test_slant_is_ironed_out_of_a_square_wall_only(self):
        self.assertIn((0, 100, 80, 100), walls.squared((0, 100, 80, 100), (0, 98, 80, 103)))
        self.assertEqual(walls.squared((0, 100, 80, 140), (0, 98, 80, 143)), [])

    def test_saved_paths_refuse_a_solid_wall_and_trim_a_clipped_end(self):
        def evidence(*crossed):
            return walls.Evidence([(f"m{m}", f"m{m}#1", f"p{m}", (x, -4), (x, 4)) for m, x in crossed])
        span = (0, 0, 40, 0)
        self.assertEqual(walls.veto(span, "solid", evidence()), (span, None))
        self.assertIsNone(walls.veto(span, "solid", evidence((0, 20)))[0])
        kept, note = walls.veto(span, "solid", evidence((0, 3)))
        self.assertEqual((kept, note["result"]), ((4.5, 0.0, 40.0, 0.0), "end trimmed"))

    def test_opened_hazard_panels_stay_even_when_crossing_them_is_routine(self):
        def evidence(matches, rounds):
            return walls.Evidence([(f"m{m}", f"m{m}#{r}", "p", (20, -4), (20, 4))
                                   for m in range(matches) for r in range(rounds)])
        span = (0, 0, 40, 0)
        self.assertEqual(walls.veto(span, "breakable", evidence(2, 9))[0], span)
        self.assertEqual(walls.veto(span, "breakable", evidence(3, 1))[0], span)
        # Site walls are opened every round: routine crossings do not unprint a panel.
        kept, note = walls.veto(span, "breakable", evidence(3, 2))
        self.assertEqual((kept, note["result"]), (span, walls.ROUTINELY_OPENED))
        self.assertIsNone(walls.veto(span, "solid", evidence(3, 2))[0])
        # Steps that already cross the stroke being redrawn say nothing new.
        known = evidence(3, 2)
        inherited = frozenset(hit[4] for hit in known.crossings(span))
        self.assertEqual(walls.veto(span, "solid", known, inherited), (span, None))

    def test_a_printed_doorway_under_the_crossing_splits_the_wall(self):
        self.assertEqual(walls.split_at_openings((0, 0, 60, 0), [30], [(25, 35)]),
                         [(0.0, 0.0, 25.0, 0.0), (35.0, 0.0, 60.0, 0.0)])
        self.assertIsNone(walls.split_at_openings((0, 0, 60, 0), [10], [(25, 35)]))

    def test_a_gap_in_a_traced_shell_is_taken_where_an_exterior_opening_is_listed(self):
        shell = [(0, 0, 40, 0), (52, 0, 90, 0)]
        listed = [(41, 6, 51, 6)]
        self.assertEqual(review.shell_gaps(listed, shell, shell, .09), [(40.0, 0.0, 52.0, 0.0)])
        # Nothing where the wall runs through, or where neither side was traced now.
        self.assertEqual(review.shell_gaps(listed, shell + [(30, 0, 60, 0)], shell, .09), [])
        self.assertEqual(review.shell_gaps(listed, shell, [], .09), [])

    def test_world_points_return_from_sheet_pixels(self):
        corners = [(-10, -5), (22, -5), (22, 13), (-10, 13)]
        x, y = wall_crossings.world_point(corners, 400, 675)
        u, v = review.pixel_frame(corners)(x, y)
        self.assertAlmostEqual(u, 400)
        self.assertAlmostEqual(v, 675)


class DecisionTest(unittest.TestCase):
    def test_indoors_a_slot_or_gap_with_a_second_cue_is_a_door(self):
        for cue in ("gap", "barricade"):
            self.assertEqual(review.decide("1", cue, False), "door")
        self.assertIsNone(review.decide("1", "window", False))
        self.assertEqual(review.decide("2", "window", False), "window")

    def test_an_exterior_opening_is_never_typed_as_a_door(self):
        for kind in "012":
            for cue in ("gap", "barricade", "window"):
                self.assertNotEqual(review.decide(kind, cue, True), "door", (kind, cue))
        self.assertEqual(review.decide("2", "barricade", True), "window")
        self.assertEqual(review.decide("1", "barricade", True), "opening")


class SavedMatchesTest(unittest.TestCase):
    def test_write_refuses_missing_contacts_unresolved_archives_and_thin_coverage(self):
        with tempfile.TemporaryDirectory() as temp:
            contacts = Path(temp)
            need = {"bank": [2, 8], "kafe": [1, 6]}
            have = {"bank": [2, 7], "kafe": [1, 6]}
            blockers = review.write_blockers(contacts, ["unknown.json.gz"], have, need)
            self.assertEqual(len(blockers), 3)
            self.assertIn("no collected tracks", blockers[0])
            self.assertIn("unknown.json.gz", blockers[1])
            self.assertIn("bank: 2 matches / 7 rounds", blockers[2])
            (contacts / "bank.json").touch()
            self.assertEqual(review.write_blockers(contacts, [], need, need), [])

    def test_archived_matches_the_cache_lacks_are_added_once(self):
        with tempfile.TemporaryDirectory() as temp:
            contacts, archive = Path(temp) / "contacts", Path(temp) / "tracks"
            contacts.mkdir()
            archive.mkdir()
            rnd = {"round": 1, "tracks": {"p0": [[0, 0, 0, 0]]}}
            (contacts / "one.json").write_text(json.dumps({"rounds": [{**rnd, "map": "bank"}]}), encoding="utf8")
            for name, slug in (("one", "bank"), ("two", "calypso")):
                with gzip.open(archive / f"{name}.json.gz", "wt", encoding="utf8") as handle:
                    json.dump({"slug": slug, "rounds": [rnd]}, handle)
            with gzip.open(archive / "native.json.gz", "wt", encoding="utf8") as handle:
                json.dump({"map": "ClubHouseY10", "rounds": [rnd]}, handle)  # no slug: named by its native label
            with gzip.open(archive / "unknown.json.gz", "wt", encoding="utf8") as handle:
                json.dump({"slug": "unknown", "rounds": [rnd]}, handle)
            unresolved = []
            saved = walls.saved_matches(contacts, archive, unresolved)
        self.assertEqual(unresolved, ["unknown.json.gz"])
        self.assertEqual({slug: [m["match"] for m in found] for slug, found in saved.items()},
                         {"bank": ["one"], "calypso": ["two"], "clubhouse": ["native"]})


def floor(**more):
    """One synthetic floor row: dark sheet pixels, no printed wall anywhere."""
    return {"map": "zz", "sheet": 1, "floor": "1F", "solid": [[10, 50, 110, 50]], "breakable": [], "windows": [],
            "doors": [], "openings": [], "passages": [], "footprint": None, "metresPerPixel": .1, **more}


def run_review(row, decisions=None, traces=None, lanes=None, steps=None, white=()):
    """``white`` are (y0, y1) bands of printed white wall across the sheet."""
    planes = [[20] * 8400 for _ in range(3)]
    for y0, y1 in white:
        for y in range(y0, y1 + 1):
            for x in range(15, 106):
                for plane in planes:
                    plane[y * 120 + x] = 255
    sheet = review.Sheet(Path("none.jpg"), pixels=(120, 70, *planes))
    return review.review([row], decisions or {}, traces or {}, lanes or {}, steps or {}, {}, {},
                         sheet_for=lambda slug, number: sheet, reference_for=lambda slug: {})


def routine(span_x, y):
    """Three matches, two rounds each, stepping across the line at (span_x, y)."""
    return walls.Evidence([(f"m{m}", f"m{m}#{r}", "p", (span_x, y - 4), (span_x, y + 4))
                           for m in range(3) for r in range(2)])


class ReviewTest(unittest.TestCase):
    def test_amber_near_a_saved_crossing_stays_and_other_false_amber_goes(self):
        row = floor(breakable=[[20, 10, 60, 10]])
        amber = run_review(row)[1]
        self.assertEqual(amber, {"zz:1": [[20, 10, 60, 10]]})
        kept = run_review(row, lanes={("zz", "1F"): [(40, 11)]})
        self.assertEqual(kept[1], {})
        self.assertIn("amber-kept-replay", [entry[1] for entry in kept[5]])

    def test_a_stroke_on_printed_white_wall_is_solid_unless_drawn_solid_runs_beside_it(self):
        alone = run_review(floor(breakable=[[20, 20, 100, 20]]), white=[(18, 22)])
        self.assertEqual((alone[2], alone[1]), ({"zz:1": [[20, 20, 100, 20]]}, {}))
        # The same stroke 4 px off the drawn wall at y=50 only doubles it: it goes, it is not made solid.
        beside = run_review(floor(breakable=[[20, 46, 100, 46]]), white=[(44, 48)])
        self.assertEqual((beside[2], beside[1]), ({}, {"zz:1": [[20, 46, 100, 46]]}))

    def test_a_routinely_crossed_solid_trace_is_refused_but_a_breakable_one_is_kept(self):
        traces = {"zz:1": {"asTraced": [[20, 40, 100, 40]], "breakableAsTraced": [[20, 20, 100, 20]]}}
        evidence = walls.Evidence(list(routine(60, 40).grid.values())[0] + list(routine(60, 20).grid.values())[0])
        added = run_review(floor(), traces=traces, steps={("zz", "1F"): evidence})[3]
        self.assertEqual(added, {"zz:1": [(20, 20, 100, 20, "breakable")]})
        # The same traces on a floor with no saved steps are both drawn.
        both = run_review(floor(), traces=traces)[3]["zz:1"]
        self.assertEqual(sorted(w[4] for w in both), ["breakable", "solid"])

    def test_a_hand_opening_reaches_the_plan_and_dead_entries_are_reported(self):
        decisions = {"zz:1": {"add": [[40, 50, 55, 50, "door"]], "reject": [[80, 50, 90, 50]]}, "zz:2": {"reject": [[1, 1, 9, 1]]}}
        result = run_review(floor(), decisions)
        self.assertEqual([o[4] for o in result[0]["zz:1"]], ["door"])
        self.assertEqual(len(result[6]), 2)
        self.assertIn("matches no reading", result[6][0])
        self.assertIn("no plan", result[6][1])

    def test_a_reject_blocks_a_proposal_only_where_it_lies(self):
        used: set = set()
        blocked = walls.blocker({}, [], [(10, 0, 30, 0), (60, 0, 80, 0)], used)
        self.assertTrue(blocked(20, 3))
        self.assertFalse(blocked(45, 0))
        self.assertEqual(used, {0})

    def test_a_breakable_from_the_second_drawing_needs_hazard_dashes_but_a_hand_trace_does_not(self):
        size, pixels = (120, 70), [[20] * 8400 for _ in range(3)]
        for x in range(20, 101):
            for y in (19, 20, 21):
                for plane, value in zip(pixels, (230, 200, 20)):
                    plane[y * 120 + x] = value
        sheet = review.Sheet(Path("none.jpg"), pixels=(*size, *pixels))
        ref = {"walls": [], "soft": [(20, 20, 100, 20)], "scale": 10, "doors": [], "outline": []}
        row, drawn = floor(solid=[]), [(10, 50, 110, 50)]
        for hazard, expected in ((True, [(20, 20, 100, 20, "breakable", "drawing")]), (False, [])):
            ink = walls.Ink(sheet, .1, review.classify_profile, hazard=lambda span, on=hazard: on)
            added, notes, _ = walls.additions(ink, row, drawn, ref, {}, None)
            self.assertEqual(added, expected)
            self.assertEqual([n["result"] for n in notes], [] if hazard else ["refused: no hazard dashes"])
        ink = walls.Ink(sheet, .1, review.classify_profile, hazard=lambda span: False)
        traced = walls.additions(ink, row, drawn, None, {"breakableAsTraced": [[20, 20, 100, 20]]}, None)[0]
        self.assertEqual(traced, [(20, 20, 100, 20, "breakable", "hand")])


class HandInputTest(unittest.TestCase):
    SHEETS = {"zz": {1}}

    def check(self, decisions=None, traces=None):
        return review.hand_problems(decisions or {}, traces or {}, self.SHEETS)

    def test_the_committed_inputs_name_real_sheets_and_stay_on_them(self):
        self.assertEqual(review.hand_problems(review.load(review.REVIEW), review.load(review.TRACES), review.map_sheets()), [])

    def test_unknown_keys_fields_kinds_and_off_sheet_spans_are_listed(self):
        problems = self.check(
            {"zz:9": {"reject": [[1, 1, 9, 1]]}, "zz:1": {"adds": []}},
            {"zz": {}, "zz:1": {"drop": [[1, 1, 1700, 1]], "solid": [[1, 1, 2]], "reject": [[5, 5, 5, 5]]}})
        self.assertEqual(len(problems), 6, problems)
        problems = self.check({"zz:1": {"add": [[1, 1, 9, 1, "gate"]]}})
        self.assertIn("malformed add", problems[0])

    def test_an_opening_both_added_and_rejected_is_listed(self):
        both = self.check({"zz:1": {"add": [[10, 10, 20, 10, "door"]], "reject": [[11, 10, 21, 10]]}})
        self.assertEqual(both, ["openings.json zz:1: [10, 10, 20, 10] is in both add and reject"])

    def test_a_missing_hand_file_stops_the_run(self):
        with self.assertRaises(SystemExit):
            review.load(Path("no-such-openings.json"))

    def test_a_missing_official_sheet_stops_the_run(self):
        with self.assertRaisesRegex(SystemExit, "missing official sheet"):
            review.Sheet(Path("no-such-sheet.jpg"))


class StaleDataTest(unittest.TestCase):
    def test_the_committed_data_was_generated_from_the_committed_inputs(self):
        self.assertEqual(review.stamp_problems(review.OUT, review.DATA_INPUTS), [])
        self.assertEqual(review.stamp_problems(review.STAIRS_OUT, (review.STAIRS,)), [])

    def test_changed_inputs_and_hand_edits_are_both_noticed(self):
        with tempfile.TemporaryDirectory() as temp:
            source, out = Path(temp) / "in.json", Path(temp) / "out.ts"
            source.write_text("{}", encoding="utf8")
            out.write_text(review.stamp((source,), "export const A = 1;\n"), encoding="utf8", newline="\n")
            self.assertEqual(review.stamp_problems(out, (source,)), [])
            crlf = out.read_bytes().replace(b"\n", b"\r\n")
            out.write_bytes(crlf)
            self.assertEqual(review.stamp_problems(out, (source,)), [])
            source.write_text('{"a": 1}', encoding="utf8")
            self.assertEqual(len(review.stamp_problems(out, (source,))), 1)
            out.write_text(out.read_text(encoding="utf8").replace("A = 1", "A = 2"), encoding="utf8")
            self.assertEqual(len(review.stamp_problems(out, (source,))), 2)


class PrintedStairTest(unittest.TestCase):
    SHEETS = {"house": {1, 2}}
    RUN = {"path": [[10, 20], [40, 20]], "width": 8}

    def read(self, data):
        return review.printed_stairs(data, self.SHEETS)

    def test_readings_keep_their_runs_and_skip_notes(self):
        data = {"_about": "x", "_checked": ["house:1"], "house:2": {"runs": [self.RUN], "rejected": [[1, 2, "ladder"]]}}
        self.assertEqual(self.read(data), {"house:2": [self.RUN]})
        self.assertEqual(self.read({"house:1": {"rejected": [[1, 2, "ladder"]]}}), {})

    def test_an_unknown_map_or_sheet_is_rejected(self):
        for data in ({"hose:2": {"runs": [self.RUN]}}, {"house:9": {"runs": [self.RUN]}},
                     {"house": {"runs": [self.RUN]}}, {"_checked": ["house:9"]}):
            with self.assertRaisesRegex(ValueError, "no such map and sheet"):
                self.read(data)

    def test_malformed_runs_and_any_direction_are_rejected(self):
        path = self.RUN["path"]
        for run in ({"path": path}, {**self.RUN, "up": "east"}, {**self.RUN, "width": 0}, {**self.RUN, "width": True},
                    {**self.RUN, "path": path[:1]}, {**self.RUN, "path": [path[0], path[0]]},
                    {**self.RUN, "path": [[10, 20], [1700, 20]]}, {**self.RUN, "path": [[10, 20], [float("nan"), 20]]},
                    {**self.RUN, "path": [[10, 20], [40, "20"]]}, [10, 20]):
            with self.assertRaisesRegex(ValueError, "malformed run", msg=str(run)):
                self.read({"house:2": {"runs": [run]}})
        for entry in ({}, {"run": [self.RUN]}, [self.RUN]):
            with self.assertRaisesRegex(ValueError, "expected runs"):
                self.read({"house:2": entry})
        with self.assertRaisesRegex(ValueError, "malformed rejection"):
            self.read({"house:2": {"rejected": [[1, 2]]}})

    def test_the_committed_readings_match_the_generated_file(self):
        stairs = review.printed_stairs(json.loads(review.STAIRS.read_text(encoding="utf8")), review.map_sheets())
        self.assertEqual(review.STAIRS_OUT.read_text(encoding="utf8"), review.render_stairs(stairs))


if __name__ == "__main__":
    unittest.main()
