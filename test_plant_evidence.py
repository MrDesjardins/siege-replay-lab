import json
import struct
import subprocess
import unittest
from pathlib import Path
from unittest import mock

import native_tracks
from research.native import extract, plant_evidence as pe

HANDLE = 0xF0125267
PLAYER = {"id": 42, "username": "A", "teamIndex": 0, "operator": {"name": "Ash"}}
FIT = {
    "a": 0.006380186368735753,
    "b": 18.49612305966453,
    "tps": 156.7352334565349,
    "anchors": [(0, 0, 45), (0, 1000, 40), (0, 9000, 180),
                (0, 20000, 70), (0, 22156, 43), (0, 22351, 42)],
    "phase": ["prep", "prep", "action", "action", "postplant", "postplant"],
    "reset": 2,
}
PLANT_T = FIT["a"] * extract.plant_tick_from_reset(FIT) + FIT["b"]


class LatePlantClockTest(unittest.TestCase):
    def test_crawl_requires_continuous_slow_motion(self):
        samples = [(i, i*.06, 0, 0, 'b803') for i in range(101)]
        check = lambda rows: extract._crawl_between(rows, 0, 100, .1)
        self.assertTrue(check(samples))
        self.assertFalse(check(samples[:20] + samples[25:]))
        self.assertFalse(check(samples[:50] + [(50, 4, 0, 0, 'b803')] + samples[51:]))
        self.assertFalse(check([(i, 0, 0, 0, 'b803') for i in range(101)]))

    def test_kafe_upward_reset_and_repeated_first_postplant_second(self):
        anchors = [(i, t * 220, s) for i, (t, s) in enumerate([
            (0, 45), (20, 25), (45, 180), (150, 75), (200, 25),
            (201, 44), (201, 44), (202, 43), (227, 18)])]
        fit = extract.clock_fit(anchors)
        self.assertEqual(fit['phase'][4:], ['action'] + ['postplant'] * 4)
        self.assertAlmostEqual(extract.plant_tick_from_reset(fit) / 220, 200)
        self.assertAlmostEqual(fit['tps'], 220)
        self.assertIsNone(extract.clock_fit(anchors[:7])['reset'], 'a repeated reading alone is not a countdown')
E01F_TICK = 2
E001_TICK = 3208
POSITION_TICK = 20774
STATE_TICK = 21988
STATE_PREFIX = bytes.fromhex("01020200000002000000")

ROOT = Path(
    r"C:\Program Files (x86)\Ubisoft\Ubisoft Game Launcher\games"
    r"\Tom Clancy's Rainbow Six Siege X\MatchReplay"
)
R6D = Path(__file__).resolve().parent / "r6d.exe"


def record(kind, length, xyz=(0, 0, 0)):
    return bytearray(extract.REC_MAGIC + bytes.fromhex(kind) + struct.pack("<3f", *xyz)
                     + bytes(length - 18))


def state_record(kind):
    if kind == "8014":
        return bytearray(extract.REC_MAGIC + bytes.fromhex(kind) + STATE_PREFIX)
    if kind == "a014":
        return bytearray(extract.REC_MAGIC + bytes.fromhex(kind) + STATE_PREFIX + b"\x08\x03\x00")
    if kind == "e014":
        return bytearray(extract.REC_MAGIC + bytes.fromhex(kind) + STATE_PREFIX + b"\x04"
                         + bytes(8) + b"\x08\x03\x00")
    raise ValueError(kind)


def lifecycle(position_kind="c003", state_kind="8014", xyz=(-17.162, 5.956, 7.8),
              e01f=True, e001=True, state=True):
    rows = []
    if e01f:
        rows.append((E01F_TICK, HANDLE, 0, bytes(record("e01f", 48, (0, 0, -100)))))
    if e001:
        rows.append((E001_TICK, HANDLE, 0, bytes(record("e001", 34))))
    length = 47 if position_kind == "c003" else 38
    rows.append((POSITION_TICK, HANDLE, 0, bytes(record(position_kind, length, xyz))))
    if state:
        rows.append((STATE_TICK, HANDLE, 0, bytes(state_record(state_kind))))
    return rows


def tick_for(seconds):
    return round((seconds - FIT["b"]) / FIT["a"])


def run(rows, fit=FIT, plant_t=PLANT_T, build=10079330, pawns=()):
    with mock.patch.object(pe.scene_probe, "snapshot_records", return_value=rows):
        return pe.planted_defuser(b"", [], {"codeVersion": build}, fit, plant_t, pawns)


class PlantedDefuserTests(unittest.TestCase):
    def test_r2_lifecycle_returns_only_the_contract_fields(self):
        self.assertEqual(run(lifecycle()), {
            "x": -17.162, "y": 5.956, "z": 7.8, "observedAt": 151.038,
            "source": "plant_snapshot",
        })

    def test_supported_layouts_and_builds(self):
        for build in (10050079, 10079330):
            for position_kind, length in (("c003", 47), ("8003", 38)):
                for state_kind in ("8014", "a014", "e014"):
                    rows = lifecycle(position_kind, state_kind)
                    self.assertEqual(run(rows, build=build)["source"], "plant_snapshot")
                    self.assertEqual(len(rows[2][3]), length)
        self.assertEqual(run(lifecycle(e01f=False))["observedAt"], 151.038)
        self.assertIsNone(run(lifecycle(), build=123))
        self.assertIsNone(run(lifecycle(), build=None))

    def test_latest_position_inside_the_reset_relative_window_is_used(self):
        early_tick = tick_for(PLANT_T - 12.1)
        late_tick = tick_for(PLANT_T - 6.0)
        rows = lifecycle(xyz=(89.278, -66.299, 4.2))
        rows[2] = (early_tick, HANDLE, 0, bytes(record("c003", 47, (89.278, -66.299, 4.2))))
        rows.insert(3, (late_tick, HANDLE, 0, bytes(record("8003", 38, (80.817, -65.127, 4.2)))))
        out = run(rows)
        self.assertEqual((out["x"], out["y"], out["z"]), (80.817, -65.127, 4.2))
        self.assertEqual(out["observedAt"], round(FIT["a"] * late_tick + FIT["b"], 3))
        only_early = [row for row in rows if row[0] != late_tick]
        self.assertIsNone(run(only_early))

    def test_requires_one_unique_non_pawn_e001_handle(self):
        rows = lifecycle()
        self.assertIsNone(run(rows, pawns=[HANDLE]))
        self.assertIsNone(run(rows + [(POSITION_TICK + 1, HANDLE + 1, 0, bytes(record("e001", 34)))]))
        self.assertIsNone(run([row for row in rows if row[1] != HANDLE or len(row[3]) != 34 or row[3][4:6] != b"\xe0\x01"]
                              + [(E001_TICK, HANDLE, 0, bytes(record("e001", 35)))]))
        wrong_e001 = lifecycle()
        wrong_e001[1] = (E001_TICK, HANDLE, 0, bytes(record("e001", 35)))
        self.assertIsNone(run(wrong_e001))

    def test_later_position_outside_the_window_withholds_the_older_point(self):
        rows = lifecycle()
        rows.insert(3, (tick_for(PLANT_T - 1), HANDLE, 0, bytes(record("8003", 38, (1, 2, 3)))))
        self.assertIsNone(run(rows))

    def test_unreadable_latest_position_blocks_the_older_point(self):
        for offset in (-5, -1):
            rows = lifecycle()
            rows.insert(3, (tick_for(PLANT_T + offset), HANDLE, 0,
                            bytes(record("8003", 38, (float("nan"), 2, 3)))))
            self.assertIsNone(run(rows))

    def test_lifecycle_must_not_cross_terminal_or_new_creation(self):
        create, terminal = extract.FRAME_RECORD_TAGS[1], extract.FRAME_RECORD_TAGS[3]
        for tag in (create, terminal):
            rows = lifecycle()
            rows.insert(3, (POSITION_TICK + 5, HANDLE, 0, tag))
            self.assertIsNone(run(rows))
        self.assertIsNotNone(run([(1, HANDLE, 0, create), *lifecycle()]))
        rows = lifecycle(e01f=False)
        same_frame = (E001_TICK, HANDLE, 0, create)
        self.assertIsNotNone(run([same_frame, *rows]))
        self.assertIsNone(run([rows[0], same_frame, *rows[1:]]))

    def test_extractor_version_bumped(self):
        self.assertGreaterEqual(int(native_tracks.EXTRACTOR.split('/')[-1]), 26)

    def test_earlier_signature_and_layout_are_exact(self):
        rows = lifecycle()
        bad_e01f = rows.copy()
        bad_e01f[0] = (E01F_TICK, HANDLE, 0, bytes(record("e01f", 47, (0, 0, -100))))
        self.assertIsNone(run(bad_e01f))
        late_e01f = rows.copy()
        late_e01f[0] = (E001_TICK + 1, HANDLE, 0, bytes(record("e01f", 48, (0, 0, -100))))
        self.assertIsNone(run(late_e01f))
        late_e001 = rows.copy()
        late_e001[1] = (POSITION_TICK + 1, HANDLE, 0, bytes(record("e001", 34)))
        self.assertIsNone(run(late_e001))
        no_e001 = [row for row in rows if row[3][4:6] != b"\xe0\x01"]
        self.assertIsNone(run(no_e001))
        nonzero = rows.copy()
        pos = bytearray(rows[2][3])
        pos[20] = 1
        nonzero[2] = (POSITION_TICK, HANDLE, 0, bytes(pos))
        self.assertIsNone(run(nonzero))

    def test_position_and_state_windows_are_bounded(self):
        for target in (PLANT_T - 9.0, PLANT_T - 3.0, PLANT_T + 0.5):
            rows = lifecycle()
            rows[2] = (tick_for(target), HANDLE, 0, rows[2][3])
            self.assertIsNone(run(rows), target)
        rows = lifecycle()
        rows[3] = (tick_for(PLANT_T + 0.3), HANDLE, 0, rows[3][3])
        self.assertIsNone(run(rows))
        rows = lifecycle()
        rows[3] = (tick_for(PLANT_T + 1.6), HANDLE, 0, rows[3][3])
        self.assertIsNone(run(rows))
        self.assertIsNone(run(lifecycle(state=False)))
        border_e014 = bytearray(extract.REC_MAGIC + b"\xe0\x14"
                                + bytes.fromhex("01010200000004204fedfd5e000000080300"))
        rows = lifecycle(state=False)
        rows.append((STATE_TICK, HANDLE, 0, bytes(border_e014)))
        self.assertIsNone(run(rows))

    def test_invalid_coordinates_and_flags_are_rejected(self):
        for xyz in ((0, 0, 0), (float("nan"), 1, 2), (float("inf"), 1, 2),
                    (0, 0, -90), (1000, 0, 0)):
            self.assertIsNone(run(lifecycle(xyz=xyz)), xyz)
        rows = lifecycle()
        rows[2] = (POSITION_TICK, HANDLE, 1, rows[2][3])
        self.assertIsNone(run(rows))
        alt_tag = lifecycle()
        rec = bytearray(rows[2][3])
        rec[0] = 0x61
        alt_tag[2] = (POSITION_TICK, HANDLE, 0, bytes(rec))
        self.assertIsNone(run(alt_tag))

    def test_verified_reset_and_supported_clock_bounds(self):
        for changes in (
            dict(reset=None),
            dict(phase=["prep", "prep", "action", "action", "action", "action"]),
            dict(anchors=FIT["anchors"][:4] + [(0, 22156, 0), (0, 22351, 0)]),
            dict(anchors=FIT["anchors"][:4] + [(0, 22156, 46), (0, 22351, 42)]),
            dict(anchors=FIT["anchors"][:4] + [(0, 20000, 43), (0, 22351, 42)]),
        ):
            self.assertIsNone(run(lifecycle(), fit=dict(FIT, **changes)), changes)
        self.assertIsNone(run(lifecycle(), plant_t=None))
        self.assertIsNone(run(lifecycle(), plant_t=30))
        self.assertIsNone(run(lifecycle(), plant_t=230))

    def test_declared_envelope_error_returns_no_candidate(self):
        with mock.patch.object(pe.scene_probe, "snapshot_records", side_effect=ValueError("bad envelope")):
            self.assertIsNone(pe.planted_defuser(b"", [], {"codeVersion": 10079330}, FIT, PLANT_T))
        with mock.patch.object(pe.scene_probe, "snapshot_records", side_effect=struct.error("short")):
            self.assertIsNone(pe.planted_defuser(b"", [], {"codeVersion": 10079330}, FIT, PLANT_T))


class PlantedDefuserWiringTests(unittest.TestCase):
    def build(self, feedback, fit=FIT, defuser=None):
        payload = extract.REC_MAGIC + bytes.fromhex("b803") + b"\x00" * 192 + struct.pack("<Q", 42)
        envelope = struct.pack("<III", 42, 0, len(payload)) + payload
        stream = struct.pack("<IIIH", 30, len(envelope) + 2, 0, 1) + envelope
        frames = [(0, 30, len(stream))]
        raw = {
            "players": [PLAYER], "teams": [{}, {}], "codeVersion": 10079330,
            "matchFeedback": feedback,
        }
        with (
            mock.patch.object(extract, "load_stream", return_value=stream),
            mock.patch.object(extract, "find_frames", return_value=frames),
            mock.patch.object(extract, "clock_fit", return_value=fit),
            mock.patch.object(extract, "pawn_handles", return_value=[42]),
            mock.patch("research.native.gadget_evidence.timed_candidates", return_value=[]),
            mock.patch("research.native.player_health.tracks", return_value={}),
            mock.patch("research.native.weapon_ammo.tracks", return_value={"weapons": []}),
            mock.patch.object(pe, "planted_defuser", return_value=defuser) as planted,
        ):
            return extract.process_round(None, raw, 1, []), planted, stream, frames

    def test_wires_only_a_feed_plant_with_a_clock_reset(self):
        complete = [{"type": {"name": "DefuserPlantComplete"}, "username": "B",
                     "time": "0:45", "timeInSeconds": 45}]
        sample = {"x": 1.0, "y": 2.0, "z": 3.0, "observedAt": 151.038, "source": "plant_snapshot"}
        out, planted, stream, frames = self.build(complete, defuser=sample)
        self.assertEqual(out["plantedDefuser"], sample)
        planted.assert_called_once()
        args = planted.call_args.args
        self.assertEqual((args[0], args[1], args[2]), (stream, frames, {
            "players": [PLAYER], "teams": [{}, {}], "codeVersion": 10079330,
            "matchFeedback": complete,
        }))
        self.assertEqual(args[3], FIT)
        self.assertAlmostEqual(args[4], PLANT_T, places=6)
        self.assertEqual(list(args[5]), [42])

        missing, planted, *_ = self.build([])
        self.assertNotIn("plantedDefuser", missing)
        planted.assert_not_called()

        no_reset = dict(FIT, reset=None,
                        phase=["prep", "prep", "action", "action", "action", "action"])
        fallback = [{"type": {"name": "DefuserPlantComplete"}, "username": "B",
                     "time": "1:40", "timeInSeconds": 100}]
        no_reset_out, planted, *_ = self.build(fallback, fit=no_reset)
        self.assertNotIn("plantedDefuser", no_reset_out)
        planted.assert_not_called()

        empty, planted, *_ = self.build(complete, defuser=None)
        self.assertNotIn("plantedDefuser", empty)

    def test_envelope_failure_does_not_break_round_decode(self):
        complete = [{"type": {"name": "DefuserPlantComplete"}, "username": "B",
                     "time": "0:45", "timeInSeconds": 45}]
        payload = extract.REC_MAGIC + bytes.fromhex("b803") + b"\x00" * 192 + struct.pack("<Q", 42)
        envelope = struct.pack("<III", 42, 0, len(payload)) + payload
        stream = struct.pack("<IIIH", 30, len(envelope) + 2, 0, 1) + envelope
        frames = [(0, 30, len(stream))]
        raw = {"players": [PLAYER], "teams": [{}, {}], "codeVersion": 10079330,
               "matchFeedback": complete}
        with (
            mock.patch.object(extract, "load_stream", return_value=stream),
            mock.patch.object(extract, "find_frames", return_value=frames),
            mock.patch.object(extract, "clock_fit", return_value=FIT),
            mock.patch("research.native.gadget_evidence.timed_candidates", return_value=[]),
            mock.patch("research.native.player_health.tracks", return_value={}),
            mock.patch("research.native.weapon_ammo.tracks", return_value={"weapons": []}),
            mock.patch.object(pe.scene_probe, "snapshot_records", side_effect=ValueError("bad")),
        ):
            out = extract.process_round(None, raw, 1, [])
        self.assertEqual(out["number"], 1)
        self.assertNotIn("plantedDefuser", out)


PREP_ANCHORS = [(0, 0, 45), (0, 2500, 35), (0, 5000, 25), (0, 11250, 0)]
ACTION_ANCHORS = [(0, 11500, 179), (0, 30000, 105), (0, 32500, 95), (0, 35000, 85)]


def clock(reset=None, post=()):
    anchors = PREP_ANCHORS + ACTION_ANCHORS + list(post)
    phases = ["prep"] * 4 + ["action"] * 4 + ["postplant"] * len(post)
    return {"a": 0.004, "b": 0.0, "tps": 250.0, "anchors": anchors,
            "phase": phases, "reset": reset}


NONPLANT_FIT = clock()
POSTPLANT_FIT = clock(reset=4, post=[(0, 36000, 44), (0, 38000, 36)])


def prone_rows(handle, ticks, length=1030, flags=0):
    record = extract.REC_MAGIC + bytes.fromhex("3005") + bytes(length - 6)
    return [(tick, handle, flags, record) for tick in ticks]


class PossibleProneTests(unittest.TestCase):
    def test_audit_counts_simultaneous_players_and_untimed_plants(self):
        from research.native import prone_coverage as audit
        spans = [dict(player=p, start=a, end=b) for p,a,b in [('A',0,10),('B',1,2),('C',2,4)]]
        self.assertEqual(audit._overlap({'spans': spans}), (True, 2))
        with mock.patch.object(audit, '_raw_json', return_value=({}, None)), \
                mock.patch.object(extract, 'process_round', return_value={'events':[{'type':'plant','t':None}]}):
            report = audit.scan_round(('x.rec', None, None))
        self.assertTrue(report['plant'])
        self.assertIsNone(report['plant_t'])

    def run_runs(self, rows, fit=NONPLANT_FIT, *, owners=None, **kwargs):
        kwargs.setdefault('build', 10079330)
        with mock.patch("research.native.scene_probe.snapshot_records", return_value=rows):
            return extract.possible_prone_runs(
                b"", [], {7: "A"} if owners is None else owners, fit, **kwargs)

    def test_all_phases_and_nonplant_emit_separate_spans(self):
        prep = prone_rows(7, [6000, 6010, 6020, 6030])
        action = prone_rows(7, [30000, 30010, 30020, 30030])
        self.assertEqual(self.run_runs(prep + action), {"A": [[24.0, 24.12], [120.0, 120.12]]})
        post = prone_rows(7, [36500, 36510, 36520, 36530])
        self.assertEqual(self.run_runs(action + post, fit=POSTPLANT_FIT, plant_t=143.0),
                         {"A": [[120.0, 120.12], [146.0, 146.12]]})

    def test_layout_ownership_flags_and_build_gates(self):
        ticks = [30000, 30010, 30020, 30030]
        self.assertEqual(self.run_runs(prone_rows(7, ticks, length=1043)), {"A": [[120.0, 120.12]]})
        for bad in (prone_rows(7, ticks, length=1034), prone_rows(7, ticks, length=1070),
                    prone_rows(7, ticks, flags=1), prone_rows(8, ticks)):
            self.assertEqual(self.run_runs(bad), {})
        self.assertEqual(self.run_runs(prone_rows(7, ticks), build="10050079"), {"A": [[120.0, 120.12]]})
        self.assertEqual(self.run_runs(prone_rows(7, ticks), build="10079330"), {"A": [[120.0, 120.12]]})
        self.assertEqual(self.run_runs(prone_rows(7, ticks), build="9883691"), {})
        self.assertEqual(self.run_runs(prone_rows(7, ticks), build=None), {})

    def test_clock_brackets_and_coverage_gaps_stop_guesses(self):
        self.assertEqual(self.run_runs(prone_rows(7, [90000, 90010, 90020, 90030])), {})
        self.assertEqual(self.run_runs(prone_rows(7, [30000, 30010, 30020])), {})
        ticks = list(range(0, 6012)) + list(range(6100, 7000))
        self.assertEqual(self.run_runs(prone_rows(7, [6000, 6010, 6020, 6030]),
                                       frame_ticks=ticks), {})

    def test_death_clips_or_withholds_and_untimed_death_withholds(self):
        rows = prone_rows(7, [30000, 30010, 30020, 30030])
        self.assertEqual(self.run_runs(rows, death_limits={"A": 120.06}), {})
        self.assertEqual(self.run_runs(prone_rows(7, [30000, 30010, 30020, 30030]),
                                       death_limits={"A": 120.02}), {})
        self.assertEqual(self.run_runs(rows, death_limits={"A": 119.0}), {})
        self.assertEqual(self.run_runs(rows, death_limits={"A": None}), {})
        self.assertEqual(self.run_runs(rows, death_limits={"B": 119.0}), {"A": [[120.0, 120.12]]})

    def test_verified_stance_conflicts_win_over_possible_prone(self):
        rows = prone_rows(7, [30000, 30010, 30020, 30030])
        stance = lambda raw: {"A": {"raw": raw}}
        self.assertEqual(self.run_runs(rows, stance=stance([[0, 0]])), {})
        self.assertEqual(self.run_runs(rows, stance=stance([[0, 1]])), {})
        self.assertEqual(self.run_runs(rows, stance=stance([[0, 2]])), {"A": [[120.0, 120.12]]})
        self.assertEqual(self.run_runs(rows, stance=stance([[0, 2], [30010, 1]])), {})
        self.assertEqual(self.run_runs(rows, stance=stance([[0, 2], [30010, None]])), {})
        self.assertEqual(self.run_runs(rows, stance=stance([[0, 1], [30010, 2]])), {})

    def test_crawl_extension_respects_stance_and_coverage_gaps(self):
        rows = prone_rows(7, [30000, 30010, 30020, 30030] + [30300, 30310, 30320, 30330])
        samples = [(tick, (tick - 30030) * .002, 0.0, 0.0, "b803")
                   for tick in range(30030, 30301, 10)]
        self.assertEqual(self.run_runs(rows, pawn_samples={7: samples}),
                         {"A": [[120.0, 121.32]]})
        self.assertEqual(self.run_runs(rows, pawn_samples={7: samples}, death_limits={'A': 121.0}),
                         {'A': [[120.0, 120.12]]})
        stance = {"A": {"raw": [[0, 2], [30150, 0]]}}
        self.assertEqual(self.run_runs(rows, pawn_samples={7: samples}, stance=stance),
                         {"A": [[120.0, 120.12]]})
        frames = list(range(0, 30100, 10)) + list(range(30300, 40000, 10))
        self.assertEqual(self.run_runs(rows, pawn_samples={7: samples}, frame_ticks=frames),
                         {"A": [[120.0, 120.12], [121.2, 121.32]]})

    def test_possible_prone_deaths_uses_feed_order_and_observed_anchor(self):
        events = [
            {"type": "death", "victim": "A", "feedIndex": 0, "t": None},
            {"type": "kill", "victim": "A", "killer": "B", "feedIndex": 1, "t": 120.1},
            {"type": "kill", "victim": "C", "killer": "B", "feedIndex": 2, "t": None},
        ]
        recorded = {"A": [(119.5, 0, 0, 0)], "C": [(100.0, 0, 0, 0)]}
        self.assertEqual(extract.possible_prone_deaths(recorded, events),
                         {"A": 119.5, "C": None})


class PossibleProneWiringTests(unittest.TestCase):
    def build(self, build, rows, feedback=None):
        payload = extract.REC_MAGIC + bytes.fromhex("b803") + b"\x00" * 192 + struct.pack("<Q", 42)
        envelope = struct.pack("<III", 42, 0, len(payload)) + payload
        stream = struct.pack("<IIIH", 30, len(envelope) + 2, 0, 1) + envelope
        frames = [(0, 30, len(stream))]
        raw = {"players": [PLAYER], "teams": [{}, {}], "codeVersion": build, "matchFeedback": feedback or []}
        with (
            mock.patch.object(extract, "load_stream", return_value=stream),
            mock.patch.object(extract, "find_frames", return_value=frames),
            mock.patch.object(extract, "clock_fit", return_value=NONPLANT_FIT),
            mock.patch.object(extract, "pawn_handles", return_value=[42]),
            mock.patch("research.native.gadget_evidence.timed_candidates", return_value=[]),
            mock.patch("research.native.player_health.tracks", return_value={}),
            mock.patch("research.native.weapon_ammo.tracks", return_value={"weapons": []}),
            mock.patch("research.native.scene_probe.snapshot_records", return_value=rows),
        ):
            return extract.process_round(None, raw, 1, [])

    def test_unresolved_plant_countdown_cannot_time_death(self):
        out = self.build(10079330, prone_rows(42, [30000, 30010, 30020, 30030]), [
            {'type': {'name': 'DefuserPlantComplete'}, 'timeInSeconds': 44},
            {'type': {'name': 'Kill'}, 'username':'B', 'target':'A', 'timeInSeconds':40}])
        self.assertIsNone(next(e for e in out['events'] if e['type'] == 'kill')['t'])
        self.assertNotIn('possibleProne', out)

    def test_nonplant_round_wires_possible_prone_on_supported_builds(self):
        rows = prone_rows(42, [30000, 30010, 30020, 30030])
        out = self.build(10079330, rows)
        self.assertEqual(out["possibleProne"], {"A": [[120.0, 120.12]]})
        self.assertEqual(out["stance"], {})
        self.assertEqual(self.build(10050079, rows)["possibleProne"], {"A": [[120.0, 120.12]]})
        self.assertNotIn("possibleProne", self.build(9883691, rows))
        self.assertGreaterEqual(int(native_tracks.EXTRACTOR.split("/")[-1]), 29)


@unittest.skipUnless(ROOT.is_dir() and R6D.is_file(), "local replay fixtures are not available")
class RealReplayPlantedDefuserTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls._cache = {}

    def decode(self, match, label):
        key = (match, label)
        if key not in self._cache:
            path = ROOT / match / f"{match}-{label}.rec"
            if not path.is_file():
                self.skipTest(f"missing replay fixture {path}")
            result = subprocess.run([str(R6D), str(path)], capture_output=True, text=True, timeout=60)
            if result.returncode != 0:
                self.skipTest(f"r6d failed on {path.name}")
            raw = json.loads(result.stdout)
            self._cache[key] = extract.process_round(path, raw, int(label[1:]), [])
        return self._cache[key]

    def test_reported_consulate_r2_uses_snapshot_not_feed_actor(self):
        out = self.decode("Match-2026-12-16_20-11-02-50236", "R02")
        self.assertEqual(out["plantedDefuser"], {
            "x": -17.162, "y": 5.956, "z": 7.8, "observedAt": 151.038,
            "source": "plant_snapshot",
        })
        plant = next(event for event in out["events"] if event["type"] == "plant")
        self.assertEqual(plant["timestampSource"], "clock_reset")
        self.assertNotEqual(plant["killerPos"], [-17.162, 5.956, 7.8])
        self.assertEqual(set(out["plantedDefuser"]), {"x", "y", "z", "observedAt", "source"})

    def test_known_positive_controls(self):
        cases = [
            ("Match-2026-12-15_19-10-57-15556", "R04",
             {"x": 26.995, "y": 56.935, "z": 6.4, "observedAt": 137.435, "source": "plant_snapshot"}),
            ("Match-2026-12-15_20-33-20-15556", "R04",
             {"x": 80.817, "y": -65.127, "z": 4.2, "observedAt": 151.68, "source": "plant_snapshot"}),
            ("Match-2026-12-14_20-21-38-45748", "R02",
             {"x": -24.078, "y": -2.745, "z": 4.4, "observedAt": 94.125, "source": "plant_snapshot"}),
        ]
        for match, label, expected in cases:
            self.assertEqual(self.decode(match, label)["plantedDefuser"], expected, (match, label))

    def test_late_plants_recover_objective_on_upward_clock_reset(self):
        for match, label, expected, point in [
            ('Match-2026-12-17_20-45-12-56024', 'R06', 200.30, (-14.667, -2.007)),
            ('Match-2026-12-15_19-10-57-15556', 'R02', 215.04, (31.485, 40.784)),
        ]:
            with self.subTest(match=match):
                out = self.decode(match, label)
                event = next(e for e in out['events'] if e['type'] == 'plant')
                self.assertEqual((event['timestampSource'], event['t']), ('clock_reset', expected))
                self.assertEqual(tuple(out['plantedDefuser'][k] for k in ('x', 'y')), point)
                if label == 'R06':
                    spans = out['possibleProne']['noSleep_rb6']
                    self.assertEqual([[round(t, 2) for t in pair] for pair in spans],
                                     [[207.50, 207.85], [217.77, 228.06]])

    def test_known_negative_controls(self):
        cases = [
            ("Match-2026-12-15_20-33-20-15556", "R06"),
            ("Match-2026-12-14_20-43-34-45748", "R03"),
            ("Match-2026-12-15_21-03-17-15556", "R04"),
        ]
        for match, label in cases:
            self.assertNotIn("plantedDefuser", self.decode(match, label), (match, label))


if __name__ == "__main__":
    unittest.main()
