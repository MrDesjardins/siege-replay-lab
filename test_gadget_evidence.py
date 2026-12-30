from collections import Counter
import json
import struct
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import native_tracks
from research.native import extract, gadget_evidence as ge, gadget_probe as probe

PID = 0x1234567890ABCDEF
PLAYER = dict(id=PID, operator={"name": "Hibana"}, roleName="HIBANA")
FIT = dict(a=.005, b=0, anchors=[(0, 10, 45), (0, 210, 44), (0, 9010, 180), (0, 9210, 179)],
           phase=["prep", "prep", "action", "action"])


def record(kind, length, xyz):
    return bytearray(extract.REC_MAGIC + bytes.fromhex(kind) + struct.pack("<3f", *xyz)
                     + bytes(length - 18))


def placement(code="cc00", pid=PID, xyz=(4, 6, 7)):
    start = record("c01f", 46, (0, 0, -100))
    start[42:45] = b"\x01" + bytes.fromhex(code)
    action = record("c003", 47, xyz)
    struct.pack_into("<BQ", action, 38, 2, pid)
    return [(20, 1, 0, bytes(start)), (60, 1, 0, bytes(action))]


def thrown(old=False):
    start = record("e01f", 66, (0, 0, -100))
    start[-3:] = bytes.fromhex("018400")
    action = record("e007", 66 if old else 71, (5, 4, 3))
    action[38] = 1
    struct.pack_into("<BQ", action, 57, 2 if old else 14, PID)
    if not old:
        action[-1] = 1
    return [(20, 1, 0, bytes(start)), (60, 1, 0, bytes(action))]


def ace(old=False):
    start = record("e01f", 84, (0, 0, -100))
    start[42:45] = bytes.fromhex("011702")
    action = record("e007", 84 if old else 89, (5, 4, 3))
    action[38] = 1
    struct.pack_into("<BQ", action, (84 if old else 89) - 14, 2 if old else 14, PID)
    if not old:
        action[-1] = 1
    return [(20, 1, 0, bytes(start)), (60, 1, 0, bytes(action))]


def display(records, player=PLAYER, build=10079330, fit=FIT):
    with patch.object(ge.scene_probe, "snapshot_records", return_value=records):
        return ge.timed_candidates(b"", [], dict(players=[player], codeVersion=build), fit)


class GadgetEvidenceTests(unittest.TestCase):
    def test_goyo_icon_key_on_extraction_and_legacy_cache_hits(self):
        player = dict(id=PID, operator=dict(name="Goyo"))
        point = display(placement("e600"), player)[0]
        self.assertEqual(point["label"], "Volcán?")
        with tempfile.TemporaryDirectory() as root:
            Path(root, "R01.rec").write_bytes(b"fixture")
            data = native_tracks.build_payload(root, [{}], cache_dir=root,
                                               decode_rounds=lambda *_: {"gadgetCandidates": [point]})
            path = next(Path(root).glob("*.json"))
            data["rounds"][0]["gadgetCandidates"][0]["label"] = "Volcán?".encode().decode("latin1")
            path.write_text(json.dumps(data), encoding="utf-8")
            restored = native_tracks.build_payload(root, [{}], cache_dir=root)
            self.assertTrue(restored["cached"])
            self.assertEqual(restored["rounds"][0]["gadgetCandidates"][0]["label"], "Volcán?")

    def test_snapshot_to_both_caches(self):
        stream = bytearray()
        for tick, handle, flags, body in placement():
            if tick == 60:
                tick = 59  # 0.245 s, beyond the centisecond-rounded duration
            envelope = extract.RECORD_HEADER.pack(handle, flags, len(body)) + body
            stream += extract.FRAME_HEADER.pack(tick, len(envelope) + 2, 0, 1) + envelope
        for _, tick, seconds in FIT["anchors"]:
            stream += extract.ANCHOR_MAGIC.ljust(21, b"\0") + struct.pack("<I", tick) + bytes(39)
            stream += extract.CLOCK_MAGIC + struct.pack("<I", seconds)
        meta = dict(players=[dict(PLAYER, username="A", teamIndex=0)], teams=[{}, {}],
                    codeVersion=10079330, matchFeedback=[])
        with tempfile.TemporaryDirectory() as root, patch.object(extract, "load_stream", return_value=bytes(stream)):
            path = Path(root) / "R01.rec"
            path.write_bytes(stream)
            for rate in ("5hz", "full"):
                for cached in (False, True):
                    data = native_tracks.build_payload(root, [meta], cache_dir=root, rate=rate)
                    self.assertEqual(data["cached"], cached)
                    points = data["rounds"][0]["gadgetCandidates"]
                    self.assertEqual(data["rounds"][0]["durationSeconds"], .245)
                    self.assertEqual(points, [dict(operator="Hibana", label="Claymore?",
                                                   time=.245, x=4, y=6, z=7)])

    def test_stationary_and_end_are_distinct(self):
        records = placement() + [(90, 1, 0, extract.FRAME_RECORD_TAGS[3])]
        hits, controls = ge.observations(records, [PLAYER])
        self.assertEqual((hits[0]["end"], controls["fields"]), (90, 1))
        self.assertEqual(display(records), [dict(operator="Hibana", label="Claymore?",
                                                 time=.3, x=4, y=6, z=7)])

    def test_only_matching_operator_and_layout(self):
        player = dict(id=PID, operator=dict(name="Kapkan"))
        self.assertFalse(display(placement("d300")))
        self.assertFalse(display(placement(), player))
        self.assertEqual(display(placement("d300"), player)[0]["label"], "EDD?")
        self.assertFalse(display(placement("ffff")))
        # A differing header role is used, and an unknown or misfitting one is not.
        self.assertFalse(display(placement(), dict(PLAYER, roleName="SLEDGE")))
        self.assertFalse(display(placement(), dict(PLAYER, roleName="Not An Operator")))
        self.assertFalse(display(placement(), dict(PLAYER, operator={"name": "Operator(12)"}, roleName=None)))
        self.assertFalse(display(placement()[1:]))
        self.assertFalse(display(placement(), build=123))

    def test_header_role_replaces_a_differing_parser_operator_only_when_calibrated(self):
        # Parser operator Nomad cannot carry a claymore; the header role Capitao can.
        # Build 10079330 / c01f.46.cc00 has 6 differing links, 4 role-only, 0 parser-only.
        player = dict(PLAYER, operator={"name": "Nomad"}, roleName="CAPITAO")
        self.assertEqual(display(placement(), player), [dict(
            operator="Capitao", label="Claymore?", time=.3, x=4, y=6, z=7, basis="header role")])
        # Spelling differences between the two labels are canonicalised, not a conflict.
        self.assertNotIn("basis", display(placement(), dict(PLAYER, roleName="hibana"))[0])
        self.assertEqual(ge.resolved_operator(dict(operator={"name": "capitao"}, roleName="CAPITAO")),
                         ("Capitao", None))
        # An exclusive layout substitutes only where its build/layout calibration covers it.
        # Ace on 9901603 has 16 differing links (16 role-only, 0 parser-only).
        ace_player = dict(PLAYER, operator={"name": "Nomad"}, roleName="ACE")
        self.assertEqual(display(ace(), ace_player, 9901603), [dict(
            operator="Ace", label="SELMA?", time=.3, x=5, y=4, z=3, basis="header role")])
        # Ace on 10079330 has one differing link, below the 5-link coverage floor.
        self.assertFalse(display(ace(), ace_player, 10079330))
        self.assertFalse(display(ace(), dict(PLAYER, operator={"name": "Ace"}, roleName="NOMAD"), 10079330))
        self.assertEqual(display(ace(), dict(PLAYER, operator={"name": "Ace"}, roleName=None), 10079330)[0]["label"], "SELMA?")
        # Kapkan d300 has no calibration entry: the conservative parser rule keeps the conflict.
        exclusive = placement("d300")
        kapkan = dict(PLAYER, operator={"name": "Mute"}, roleName="KAPKAN")
        self.assertFalse(display(exclusive, kapkan))
        self.assertFalse(display(exclusive, dict(kapkan, roleName="Mute")))
        self.assertFalse(display(exclusive, dict(kapkan, operator={"name": "Kapkan"}, roleName="MUTE")))
        # A low-coverage shared layout also keeps the conservative parser conflict rule.
        self.assertFalse(display(placement(), dict(PLAYER, roleName="ACE"), 9625601))
        self.assertEqual(display(placement(), PLAYER, 9625601)[0]["label"], "Claymore?")
        # The calibration requires two available labels.
        missing = dict(PLAYER, operator=None, roleName="CAPITAO")
        self.assertFalse(display(placement(), missing))
        self.assertFalse(display(placement(), dict(missing, roleName=None)))
        self.assertFalse(display(exclusive, dict(missing, roleName="KAPKAN")))
        self.assertEqual(ge.resolved_operator(dict(operator=None, roleName="CAPITAO"), build=10079330,
                                              layout="c01f.46.cc00"), (None, None))
        self.assertEqual(ge.resolved_operator(dict(operator=None, roleName="CAPITAO"), build=10079330,
                                              layout="c01f.46.d300"), (None, None))
        # Ordinary matches are unchanged: no extra key.
        self.assertEqual(display(placement()), [dict(operator="Hibana", label="Claymore?",
                                                     time=.3, x=4, y=6, z=7)])
        self.assertEqual(ge.resolved_operator(dict(operator={"name": "Operator(1)"}, roleName=None)),
                         ("Operator(1)", None))
        # A differing role that no rule knows yields no operator on a calibrated layout,
        # and keeps the parser conflict rule (no marker) where coverage fails.
        self.assertEqual(ge.resolved_operator(dict(operator={"name": "Nomad"}, roleName="Solid Snake"),
                                              build=10079330, layout="c01f.46.cc00"), (None, "header role"))
        self.assertEqual(ge.resolved_operator(dict(operator={"name": "Nomad"}, roleName="Solid Snake"),
                                              build=10079330, layout="c01f.46.d300"), (None, None))
        self.assertEqual(ge.resolved_operator(dict(operator={"name": "Nomad"}, roleName="Solid Snake")), (None, None))
        self.assertTrue(ge.header_role_allowed(10079330, "c01f.46.cc00"))
        self.assertFalse(ge.header_role_allowed(10079330, "e01f.84.1702"))
        self.assertFalse(ge.header_role_allowed(10079330, "c01f.46.d300"))
        self.assertFalse(ge.header_role_allowed(999, "c01f.46.cc00"))

    def test_placeholder_roster_id_never_links_calibrated_candidates(self):
        player = dict(PLAYER, id=ge.PLACEHOLDER_ROSTER_ID,
                      operator={"name": "Nomad"}, roleName="CAPITAO")
        records = placement(pid=ge.PLACEHOLDER_ROSTER_ID)
        hits, controls = ge.observations(records, [player], build=10079330)
        self.assertFalse(hits)
        self.assertEqual(controls["unmatched"], 1)
        self.assertFalse(display(records, player))

    def test_two_suffix_generations(self):
        player = dict(id=PID, operator=dict(name="Wamai"))
        for old, build in [(True, 9598646), (False, 10050079)]:
            self.assertEqual(display(thrown(old), player, build)[0]["label"], "Mag-NET?")
            self.assertFalse(display(thrown(not old), player, build))
            rows = thrown(old)
            action = bytearray(rows[1][3])
            action[50:] = bytes(len(action) - 50)
            struct.pack_into("<BQ", action, -14 if old else -9, 14 if old else 2, PID)
            if old:
                action[-1] = 1
            self.assertFalse(display(rows[:1] + [(60, 1, 0, bytes(action))], player, build))

    def test_shared_throwables_take_their_label_from_the_record(self):
        player = dict(id=PID, operator=dict(name="Thermite"))
        for code, label in (("6500", "Flash?"), ("6600", "Smoke?")):
            initial = record("c01f", 45, (0, 0, -100))
            initial[42:45] = bytes.fromhex("01" + code)
            r = record("c007", 53, (8, 5, 2))
            struct.pack_into("<BBQIB", r, 38, 1, 14, PID, 3, 1)
            rows = [(20, 1, 0, bytes(initial)), (60, 1, 0, bytes(r))]
            self.assertEqual(display(rows, player)[0]["label"], label)
            self.assertFalse(display(rows[:1], player))
            self.assertFalse(display(rows[:1] + [(60, 1, 0, bytes(r[:-1]))], player))

    def test_all_templates_reject_unknown_layouts_and_keep_uncertainty(self):
        for code, (operator, label, layouts) in ge.RULES.items():
            self.assertTrue(label.endswith("?"))
            for layout in layouts:
                hit = dict(placeholder=True, signature=code + "/" + layout,
                           tail=(8, 13)[layouts.index(layout)])
                op = operator or sorted(ge.COHORTS[code])[0]
                self.assertTrue(any(ge.candidate_label(hit, op, b) == label for b in ge.BUILDS))
                self.assertIsNone(ge.candidate_label(dict(hit, placeholder=False), op, 10079330))
                self.assertIsNone(ge.candidate_label(dict(hit, signature=code + "/c003.99"), op, 10079330))
                if operator:
                    self.assertIsNone(ge.candidate_label(hit, "Striker", 10079330))

    def test_no_invented_coordinates_or_clocks(self):
        for xyz in ((0, 0, -100), (0, 0, 0), (0, float("nan"), 1), (9000, 0, 0)):
            self.assertFalse(display(placement(xyz=xyz)))
        for changes in (dict(phase=[]), dict(b=float("inf")), dict(a=0),
                        dict(anchors=[(0, t, 0) for t in range(4)])):
            self.assertFalse(display(placement(), fit=dict(FIT, **changes)))
        self.assertFalse(display(placement()[::-1]))
        with patch.object(ge.scene_probe, "snapshot_records", side_effect=ValueError):
            self.assertFalse(ge.timed_candidates(b"", [], dict(players=[PLAYER], codeVersion=10079330), FIT))

    def test_distinct_ordered_clock_support(self):
        repeated = extract.clock_fit([(0, 10, 45), (1, 10, 45), (2, 9010, 180), (3, 9010, 180)])
        self.assertFalse(display(placement(), fit=repeated))
        for i, tick, seconds in [(1, 10, 44), (1, 9, 44), (1, 20, 45), (3, 9010, 180),
                                 (3, 8999, 179), (3, 9100, 181)]:
            anchors = FIT["anchors"].copy()
            anchors[i] = (i, tick, seconds)
            self.assertFalse(display(placement(), fit=dict(FIT, anchors=anchors)))
        self.assertFalse(display(placement(), fit=dict(FIT, phase=["prep", "action"] * 2)))

    def test_postplant_needs_consistent_same_phase_bracket(self):
        start, action = placement()
        def check(tick, end, seconds=44):
            fit = dict(FIT, anchors=FIT["anchors"] + [(0, 30000, 45), (0, end, seconds)],
                       phase=FIT["phase"] + ["postplant", "postplant"])
            return display([start, (tick, *action[1:])], fit=fit)
        self.assertFalse(check(40600, 48000))
        self.assertFalse(check(29999, 30200))
        self.assertFalse(check(30100, 30200, seconds=45))
        self.assertEqual(check(30100, 30200)[0]["time"], 150.5)
        self.assertTrue(check(60, 48000))

        # A rising action countdown may still carry the action tag.
        late = [(0, 43010, 10), (0, 43210, 45), (0, 43410, 44)]
        fit = dict(FIT, anchors=FIT["anchors"] + late, phase=FIT["phase"] + ["action"] * 3)
        self.assertFalse(display([start, (43110, *action[1:])], fit=fit))
        self.assertTrue(display([start, (43310, *action[1:])], fit=fit))

    def test_low_rate_league_clock_requires_phase_support(self):
        fit = dict(FIT, a=1/29.4, anchors=[(0, 10, 45), (0, 59, 43),
                                         (0, 1323, 180), (0, 1617, 170)])
        self.assertEqual(len(display(placement(), build=9625601, fit=fit)), 1)
        self.assertFalse(display(placement(), fit=dict(fit, b=15)))

    def test_conflicts_and_reuse(self):
        rows = placement()
        self.assertFalse(ge.observations(rows, [PLAYER, PLAYER])[0])
        self.assertFalse(ge.observations(placement(pid=0), [dict(PLAYER, id=0)])[0])
        self.assertFalse(ge.observations(rows + placement(pid=2)[1:], [PLAYER, dict(PLAYER, id=2)])[0])
        self.assertFalse(display(rows + [(70, 1, 0, extract.FRAME_RECORD_TAGS[3])] + rows[1:]))
        self.assertFalse(display(rows + rows))
        self.assertEqual(len(display(rows + rows[1:])), 1)

    def test_unknown_lifecycle_breaks_joins_only_for_that_handle(self):
        start, point = placement()
        for flags, tag in [(1, extract.FRAME_RECORD_TAGS[3]), (1, extract.FRAME_RECORD_TAGS[1]),
                           (0, extract.FRAME_RECORD_TAGS[3] + b"\x00")]:
            rows = [start, (30, 1, flags, tag), point]
            counts = Counter()
            hits, _ = ge.observations(rows, [PLAYER], build=10079330, layout_counts=counts)
            self.assertFalse(hits)
            self.assertFalse(counts)
            self.assertFalse(display(rows))
            self.assertTrue(display([start, (30, 2, flags, tag), point]))

    def test_interruption_preserves_the_previous_scan(self):
        row = {"error": "no frames"}

        def interrupted():
            yield row
            raise KeyboardInterrupt

        with tempfile.TemporaryDirectory() as d:
            path = Path(d) / "rounds.jsonl"
            probe.write_scan(path, [row], 1)
            with self.assertRaises(KeyboardInterrupt):
                probe.write_scan(path, interrupted(), 2)
            with self.assertRaisesRegex(ValueError, "Incomplete scan"):
                probe.write_scan(path, [row], 2)
            self.assertEqual(probe.read_scan(path), [row])
            self.assertEqual(list(Path(d).iterdir()), [path])

    def test_incomplete_and_legacy_scans_require_rescan(self):
        header = json.dumps(dict(schema=probe.SCAN_SCHEMA, expected=2)) + "\n"
        with tempfile.TemporaryDirectory() as d:
            path = Path(d) / "rounds.jsonl"
            for text in ("", '{"hits": []}', header, header + '{"layouts": {}}\n',
                         header + '{}\n{}\n', header + '{"layouts": {}}\n{'):
                path.write_text(text, encoding="utf8")
                with self.assertRaisesRegex(ValueError, "Rescan without --summarize"):
                    probe.read_scan(path)

    def test_inventory_excludes_crash_and_duplicate(self):
        with tempfile.TemporaryDirectory() as d:
            root = Path(d)
            for folder in [probe.BAD_FOLDER, "Match-A", "Match-B", "Match-C"]:
                (root / folder).mkdir()
                suffix = b"other" if folder == "Match-C" else b"fixture"
                (root / folder / "R01.rec").write_bytes(bytes(1024 * 1024) + suffix)
            jobs, skipped = probe.inventory([("league", root)], "parser")
            self.assertEqual(len(jobs), 2)
            self.assertEqual(skipped, {"duplicate": 1, "rejected8539": 1})

    def test_absence_control_precedes_roster_checks_and_requires_placeholder(self):
        counts = Counter()
        rows = placement("d300", pid=7)
        hits, _ = ge.observations(rows + rows[1:], [PLAYER], build=10079330, layout_counts=counts)
        self.assertFalse(hits)
        for tags in ((3,), (1,), (3, 1)):
            reused = rows[:1] + [(30+i, 1, 0, extract.FRAME_RECORD_TAGS[tag])
                                 for i, tag in enumerate(tags)] + rows[1:]
            ge.observations(reused, [PLAYER], build=10079330, layout_counts=counts)
        start = bytearray(rows[0][3])
        struct.pack_into("<3f", start, 6, 1, 2, 3)
        ge.observations([(20, 1, 0, bytes(start))] + rows[1:], [PLAYER],
                        build=10079330, layout_counts=counts)
        self.assertEqual(counts, {"c01f.46.d300": 1})
        row = dict(source="local", build=10079330, map=1, operators=["Hibana"],
                   controls={}, layouts=counts, roleDifferences=[], hits=[])
        data = probe.summarize([row])["strata"]["all"]
        layout = data["layouts"]["c01f.46.d300"]
        self.assertEqual(layout["rounds"] - layout["present"]["Kapkan"], 1)
        self.assertFalse(data["hypotheses"])

    def test_opportunities_keep_zeroes_and_count_rounds_once(self):
        hit = dict(ge.observations(placement(), [PLAYER])[0][0], operator="Hibana",
                   linkedDistance=.7, otherDistance=2.1)
        row = dict(source="local", build=10079330, map=1, operators=["Hibana", "Ace"],
                   controls={}, layouts={}, roleDifferences=[], hits=[hit, hit])
        report = probe.summarize([row, dict(row, hits=[]), dict(row, roleDifferences=[0]),
                                  dict(error="no frames")])
        data = report["strata"]["all"]
        sig = data["signatures"][hit["signature"]]
        self.assertEqual(report["failures"], {"no frames": 1})
        self.assertEqual(data["picked"]["Ace"], 3)
        self.assertEqual(data["hypotheses"]["Claymore?"], 1)
        self.assertEqual((sig["objects"], sig["rounds"], sig["conflicts"]), (4, 2, 2))
        self.assertEqual((sig["present"]["Ace"], sig["linked"]["Ace"], sig["linked"]["Hibana"]), (2, 0, 1))
        self.assertEqual(sig["closerThanOthers"], 2)


def layout(code_hex, length=50, kind="e01f"):
    start = record(kind, length, (0, 0, -100))
    start[42:45] = b"\x01" + bytes.fromhex(code_hex)
    return bytes(start)


def at(kind, length, xyz, pid=None):
    body = record(kind, length, xyz)
    if pid is not None:
        struct.pack_into("<BQ", body, 38, 2, pid)
    return bytes(body)


END = extract.FRAME_RECORD_TAGS[3]
CREATE = extract.FRAME_RECORD_TAGS[1] + bytes(12)
ACE = dict(id=PID, operator={"name": "Ace"}, roleName="ACE", username="A")


def breach(records, player=ACE, build=10079330, fit=FIT):
    with patch.object(ge.scene_probe, "snapshot_records", return_value=records):
        return ge.breach_objects(b"", [], dict(players=[player], codeVersion=build), fit)


class BreachLifecycleTests(unittest.TestCase):
    def test_selma_rest_point_and_record_end_on_a_world_position_kind(self):
        rows = breach([(20, 1, 0, layout("1702", 84)),
                       (9020, 1, 0, at("c003", 47, (1, 2, 3), PID)),
                       (9040, 1, 0, at("c001", 57, (4, 2, 3))),
                       (9060, 1, 0, at("c001", 57, (5, 2, 3.01))),
                       (9080, 1, 0, at("c001", 57, (5.01, 2, 3.02))),
                       (9100, 1, 0, at("2001", 159, (0, .8, .6))),   # local values, not a position
                       (9150, 1, 0, END)])
        self.assertEqual(len(rows), 1)
        row = rows[0]
        self.assertEqual((row["kind"], row["owner"], row["operator"]), ("selma", "A", "Ace"))
        self.assertEqual((row["x"], row["y"]), (5.0, 2.0))
        self.assertEqual((row["fromX"], row["observedAt"], row["restAt"], row["endAt"]), (1.0, 45.1, 45.3, 45.75))

    def test_charge_stage_has_no_owner_and_layouts_outside_the_list_are_ignored(self):
        rows = breach([(20, 2, 0, layout("1802", 93)), (9020, 2, 0, at("e007", 100, (1, 1, 1))),
                       (20, 3, 0, layout("cf01", 50)), (9020, 3, 0, at("c003", 47, (2, 2, 2)))])
        self.assertEqual([(r["kind"], r["owner"]) for r in rows], [("charge", None)])

    def test_a_reused_handle_starts_a_new_lifetime_and_never_joins_across_it(self):
        rows = breach([(20, 4, 0, layout("cf00", 50)), (30, 4, 0, at("c003", 47, (3, 3, 0), PID)),
                       (40, 4, 0, CREATE), (9020, 4, 0, at("c003", 47, (9, 9, 0), PID))])
        self.assertEqual([(r["kind"], r["x"]) for r in rows], [("reinforcement?", 3.0)])

    def test_records_after_the_end_void_the_lifetime_and_role_conflicts_drop_the_owner(self):
        self.assertEqual(breach([(20, 5, 0, layout("d100", 46, "c01f")), (9020, 5, 0, at("c003", 47, (1, 1, 1), PID)),
                                 (9030, 5, 0, END), (9040, 5, 0, at("c003", 47, (1, 1, 1), PID))]), [])
        rows = breach([(20, 5, 0, layout("d100", 46, "c01f")), (9020, 5, 0, at("c003", 47, (1, 1, 1), PID))],
                      player=dict(ACE, roleName="BANDIT"))
        self.assertEqual((rows[0]["kind"], rows[0]["owner"]), ("battery", None))

    def test_conflicting_layout_voids_only_that_handle_generation(self):
        records = [(20, 5, 0, layout("e500", 46, "c01f")),
                   (9020, 5, 0, at("c003", 47, (1, 1, 1), PID)),
                   (9021, 5, 0, layout("cd00", 46, "c01f")),
                   (9030, 5, 0, CREATE),
                   (9040, 5, 0, layout("cd00", 46, "c01f")),
                   (9050, 5, 0, at("c003", 47, (2, 2, 2), PID))]
        self.assertEqual(breach(records[:3]), [])
        self.assertEqual([(row["kind"], row["x"]) for row in breach(records)], [("thermite", 2.0)])

    def test_unsupported_builds_and_unfit_clocks_add_nothing(self):
        records = [(20, 1, 0, layout("1702", 84)), (9020, 1, 0, at("c003", 47, (1, 2, 3), PID))]
        self.assertIsNone(breach(records, build=1))
        self.assertIsNone(breach(records, fit=dict(FIT, anchors=FIT["anchors"][:2], phase=FIT["phase"][:2])))
        # A supported round with no breach objects is decoded and empty, not absent.
        self.assertEqual(breach([(20, 3, 0, layout("cf01", 50)), (9020, 3, 0, at("c003", 47, (2, 2, 2)))]), [])

    def test_wall_charge_and_thermite_layouts_read_the_type_6_owner_at_offset_39(self):
        def device(code, pid=PID, kind="c003", length=55, type_byte=6):
            body = bytearray(at(kind, length, (-62.89, 73.69, 1.26)))
            struct.pack_into("<BQ", body, 38, type_byte, pid)
            return [(20, 6, 0, layout(code, 46, "c01f")), (9020, 6, 0, bytes(body)), (9120, 6, 0, END)]
        for code, name in (("e500", "wall-charge"), ("cd00", "thermite")):
            [row] = breach(device(code))
            self.assertEqual((row["kind"], row["layout"], row["owner"], row["operator"]), (name, f"c01f.46.{code}", "A", "Ace"))
            self.assertEqual((row["x"], row["y"], row["z"], row["observedAt"], row["endAt"]), (-62.89, 73.69, 1.26, 45.1, 45.6))
        # Type 2 stays an owner on the existing form; the type-6 form needs c003 length 55.
        # Other type bytes, lengths and kinds leave the object unowned.
        self.assertEqual([r["owner"] for r in breach(device("e500", type_byte=2))], ["A"])
        for records in (device("e500", type_byte=10), device("e500", length=56), device("e500", kind="c001")):
            rows = breach(records)
            self.assertEqual([r["owner"] for r in rows], [None] if rows else [])
        # The shifted control: an id one byte earlier is not read.
        shifted = bytearray(at("c003", 55, (1, 1, 1)))
        struct.pack_into("<BQ", shifted, 37, 6, PID)
        self.assertEqual([r["owner"] for r in breach([(20, 6, 0, layout("e500", 46, "c01f")), (9020, 6, 0, bytes(shifted))])], [None])

    def test_the_placeholder_roster_id_never_links_and_role_conflicts_still_drop_the_owner(self):
        placeholder = dict(ACE, id=ge.PLACEHOLDER_ROSTER_ID)
        body = bytearray(at("c003", 55, (1, 1, 1)))
        struct.pack_into("<BQ", body, 38, 6, ge.PLACEHOLDER_ROSTER_ID)
        records = [(20, 6, 0, layout("e500", 46, "c01f")), (9020, 6, 0, bytes(body))]
        [row] = breach(records, player=placeholder)
        self.assertEqual((row["kind"], row["owner"], row["operator"]), ("wall-charge", None, None))
        linked = bytearray(at("c003", 55, (1, 1, 1)))
        struct.pack_into("<BQ", linked, 38, 6, PID)
        [life] = ge.breach_lifecycles([*records, (9030, 6, 0, bytes(linked))], [placeholder, ACE])
        self.assertEqual(life["slot"], 1)
        # The same id on the existing form is also never an owner (SELMA keeps its object).
        [row] = breach([(20, 1, 0, layout("1702", 84)), (9020, 1, 0, at("c003", 47, (1, 2, 3), ge.PLACEHOLDER_ROSTER_ID))],
                       player=placeholder)
        self.assertEqual((row["kind"], row["owner"]), ("selma", None))
        # A real roster id on the type-6 form with a repick (role conflict) drops the owner, keeps the object.
        body = bytearray(at("c003", 55, (1, 1, 1)))
        struct.pack_into("<BQ", body, 38, 6, PID)
        [row] = breach([(20, 6, 0, layout("cd00", 46, "c01f")), (9020, 6, 0, bytes(body))], player=dict(ACE, roleName="BANDIT"))
        self.assertEqual((row["kind"], row["owner"]), ("thermite", None))

    def test_reference_offset_and_gadget_candidates_are_unchanged_by_the_type_6_form(self):
        body = bytearray(at("c003", 55, (1, 1, 1)))
        struct.pack_into("<BQ", body, 38, 6, PID)
        self.assertIsNone(ge.reference_offset(bytes(body)))
        self.assertEqual(ge.breach_owner_offset(bytes(body)), 39)
        self.assertEqual(ge.breach_owner_offset(at("c003", 47, (1, 1, 1), PID)), ge.reference_offset(at("c003", 47, (1, 1, 1), PID)))
        # The type-6 record yields no gadget candidate, with or without a creation layout.
        self.assertEqual(display([(20, 1, 0, layout("e500", 46, "c01f")), (9020, 1, 0, bytes(body))]), [])
