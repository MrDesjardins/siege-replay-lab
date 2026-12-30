"""Tests for the native track payload, cache and real-match smoke check."""

import contextlib
import io
import json
import multiprocessing
import os
import struct
import subprocess
import tempfile
import threading
import time
import unittest
from pathlib import Path
from unittest import mock

import native_tracks
import coaching
from research.native import extract as native_extract
from research.native import player_health
from research.native.extract import (
    REC_MAGIC, cluster_floors, feedback_elapsed, find_frames, frame_end,
    plant_elapsed_from_feedback, scan_records,
)
from research.native.extract import (
    clock_validated, pawn_stance, process_round, stance_tracks,
)


MATCH = Path(
    r"C:\Program Files (x86)\Ubisoft\Ubisoft Game Launcher\games"
    r"\Tom Clancy's Rainbow Six Siege X\MatchReplay"
    r"\Match-2026-12-01_19-28-07-25504"
)
MATCH_JSON = Path(__file__).resolve().parent / "out" / MATCH.name / "match.json"
R6D = Path(__file__).resolve().parent / "r6d.exe"


class HealthTrackTests(unittest.TestCase):
    def test_projects_owned_updates_and_marks_an_untimed_change(self):
        rows = [
            {"player": "A", "region": "prefix", "value": 110, "capacity": 110},
            {"player": "A", "region": "tail", "value": 106, "snapshotTick": 50, "groupCountdownMs": 40000},
            {"player": "A", "region": "tail", "value": 93},
            {"player": "A", "region": "tail", "value": 84, "snapshotTick": 90, "groupCountdownMs": 38000},
            {"player": None, "region": "tail", "value": 0, "snapshotTick": 95, "groupCountdownMs": 37000},
        ]
        with mock.patch.object(player_health, "inspect", return_value=rows):
            project = lambda raw: player_health.tracks(b"", [(0, 50, 0)], raw, time_for_tick=lambda tick: tick / 20)
            self.assertEqual(project({"codeVersion": 0}), {})
            self.assertEqual(project({"codeVersion": 10050079}), {
                "A": {"scale": 110, "samples": [[2.5, 106, 40000, True], [4.5, 84, 38000, False]]},
            })


class SnapshotFrameTests(unittest.TestCase):
    @staticmethod
    def frame(tick, field=0, tag=REC_MAGIC):
        payload = tag + b"\xb0\x01" + struct.pack("<3f", tick, 2, 3)
        return SnapshotFrameTests.frame_with_payload(tick, payload, field)

    @staticmethod
    def frame_with_payload(tick, payload, field=0):
        record = struct.pack("<III", 42, field, len(payload)) + payload
        return struct.pack("<IIIH", tick, len(record) + 2, 0, 1) + record

    def test_skips_false_start_and_keeps_structural_frames_without_pose_records(self):
        # Legacy offsets line up at 19/20-byte sizes with nonsensical counts.
        decoy = b"".join(struct.pack("<IIIH", tick, size, 0, 22529) + b"\0" * (size - 2)
                         for tick, size in [(18, 19), (235, 20)])
        # A marker decoy can also be inside a plausible-looking envelope, but
        # it cannot corroborate the snapshot chain on its own.
        prefix = decoy + self.frame(1) + b"garbage"
        unparsed = self.frame_with_payload(3, b"\x61" + REC_MAGIC[1:])
        snapshots = self.frame(2, field=99) + unparsed + self.frame(5) + self.frame(9) + self.frame(14)
        stream = prefix + snapshots + b"event bytes follow"
        frames = find_frames(stream)
        self.assertEqual(frames[0][0], len(prefix))
        self.assertEqual([tick for _, tick, _ in frames], [2, 3, 5, 9, 14])
        self.assertEqual(frame_end(stream, frames), len(prefix) + len(snapshots))
        pawns, *_ = scan_records(stream, frames)
        self.assertEqual([row[0] for row in pawns[42]], [5, 9, 14])

    def test_stops_before_another_chain_on_duplicate_or_reset_tick(self):
        snapshots = self.frame(1) + self.frame(8) + self.frame(12)
        for next_tick in (1, 12):
            with self.subTest(next_tick=next_tick):
                stream = snapshots + self.frame(next_tick) + self.frame(next_tick + 5)
                frames = find_frames(stream)
                self.assertEqual([tick for _, tick, _ in frames], [1, 8, 12])
                self.assertEqual(frame_end(stream, frames), len(snapshots))

    def test_prefers_longer_supported_chain_and_keeps_alternate_first_tag(self):
        decoy = self.frame(1) + self.frame(8) + b"padding"
        real = self.frame(1, tag=b"\x61" + REC_MAGIC[1:]) + b"".join(self.frame(t) for t in (55, 62, 73))
        frames = find_frames(decoy + real)
        self.assertEqual(frames[0][0], len(decoy))
        self.assertEqual([tick for _, tick, _ in frames], [1, 55, 62, 73])

    def test_stops_at_invalid_record_with_plausible_header(self):
        snapshots = self.frame(1) + self.frame(8)
        bad_length = bytearray(self.frame(12))
        struct.pack_into("<I", bad_length, 22, 19)  # only 18 payload bytes fit
        bad_count = bytearray(self.frame(12))
        struct.pack_into("<H", bad_count, 12, 2)  # no room for another envelope
        for invalid in (bad_length, bad_count, self.frame(12, tag=b"\x70" + REC_MAGIC[1:])):
            with self.subTest(invalid=invalid):
                stream = snapshots + invalid + self.frame(20)
                self.assertEqual(frame_end(stream, find_frames(stream)), len(snapshots))
                self.assertEqual(find_frames(bytes(invalid) + self.frame(20)), [])

    def test_trailing_frame_does_not_swallow_tail_with_a_fake_second_record(self):
        snapshots = self.frame(1) + self.frame(8)
        fake = bytearray(self.frame(12) + b"x" * 30)
        struct.pack_into("<I", fake, 4, len(fake) - 12)
        struct.pack_into("<H", fake, 12, 2)
        stream = snapshots + fake
        self.assertEqual(frame_end(stream, find_frames(stream)), len(snapshots))


class StanceRecordTests(unittest.TestCase):
    LAYOUTS = (bytes.fromhex("00400000"), bytes.fromhex("0040080030fe44a600000000"))

    def test_both_observed_layouts_parse_and_unsupported_inputs_stay_unknown(self):
        bases = {"3806": 1084, "3808": 1260}
        for typ in ("3806", "3808"):
            for marker in self.LAYOUTS:
                for value in (0, 1, 2):
                    with self.subTest(typ=typ, marker=marker.hex(), value=value):
                        payload = b"x" * bases[typ] + marker + struct.pack("<H", value)
                        self.assertEqual(pawn_stance(payload, typ), value)
        marker = self.LAYOUTS[0]
        self.assertIsNone(pawn_stance(b"x" * 1084 + marker + struct.pack("<H", 0), "3006"))
        self.assertIsNone(pawn_stance(b"x" * 1084 + marker + struct.pack("<H", 3), "3806"))
        self.assertIsNone(pawn_stance(b"x" * 1084 + marker, "3806"))
        self.assertIsNone(pawn_stance(b"x" * 1084 + marker + struct.pack("<H", 0) + b"x", "3806"))
        self.assertIsNone(pawn_stance(b"x" * 1084, "3808"))
        self.assertIsNone(pawn_stance(b"x" * 1200 + marker + struct.pack("<H", 0), "3808"))

    @staticmethod
    def snapshot(tick, typ, body, handle=7):
        payload = REC_MAGIC + bytes.fromhex(typ) + body
        record = struct.pack("<III", handle, 0, 6 + len(body)) + payload
        return struct.pack("<IIIH", tick, len(record) + 2, 0, 1) + record, len(record) + 2

    def test_scan_records_collects_stance_without_any_xyz_sample(self):
        marker = self.LAYOUTS[1]
        parts, frames, offset = [], [], 0
        for tick, value in ((10, 1), (11, 1), (20, 2)):
            frame, size = self.snapshot(tick, "3806", b"\x00" * 1084 + marker + struct.pack("<H", value))
            parts.append(frame)
            frames.append((offset, tick, size))
            offset += len(frame)
        stream = b"".join(parts)
        # The field is build-gated: without the stance scan it stays empty.
        _, _, _, _, _, _, _, off = scan_records(stream, frames)
        self.assertEqual(off, {})
        pawns, _, _, _, _, _, _, stances = scan_records(stream, frames, stance=True)
        self.assertEqual(pawns[7], [])
        self.assertEqual(stances[7], {10: 1, 11: 1, 20: 2})

    def test_conflicting_and_unsupported_samples_become_unknown_boundaries(self):
        marker = self.LAYOUTS[0]
        # Value 9 at the observed layout length is a known-unsupported sample.
        bad_value = b"\x00" * 1084 + marker + struct.pack("<H", 9)
        self.assertEqual(pawn_stance(bad_value, "3806"), None)
        self.assertTrue(native_extract.stance_candidate(bad_value, "3806"))
        # A different extension length is not a stance sample at all.
        self.assertFalse(native_extract.stance_candidate(b"\x00" * 1100, "3806"))
        good = b"\x00" * 1084 + marker + struct.pack("<H", 1)
        self.assertTrue(native_extract.stance_candidate(good, "3806"))

    def test_track_collapses_repeats_and_only_times_a_validated_clock(self):
        raw = {7: {10: 1, 11: 1, 20: 2}}
        raw_only = stance_tracks(raw, {7: "A"}, to_sec=lambda tick: tick / 10, clock_validated=False)
        self.assertEqual(raw_only["A"]["raw"], [[10, 1], [20, 2]])
        self.assertIsNone(raw_only["A"]["timed"])
        self.assertFalse(raw_only["A"]["clockValidated"])
        timed = stance_tracks(raw, {7: "A"}, to_sec=lambda tick: tick / 10, clock_validated=True)
        self.assertEqual(timed["A"]["timed"], [[1.0, 1], [2.0, 2]])
        self.assertTrue(timed["A"]["clockValidated"])

    def test_track_preserves_unknown_boundaries_and_collapses_repeats(self):
        raw = {7: {10: 1, 11: None, 12: None, 20: 1}}
        out = stance_tracks(raw, {7: "A"}, to_sec=lambda tick: tick / 10, clock_validated=False)
        self.assertEqual(out["A"]["raw"], [[10, 1], [11, None], [20, 1]])

    def test_coverage_gap_inserts_an_unknown_boundary(self):
        raw = {7: {10: 1, 80: 1}}
        out = stance_tracks(raw, {7: "A"}, to_sec=lambda tick: tick / 10, clock_validated=False,
                            frame_ticks=list(range(0, 20)) + list(range(80, 120)))
        self.assertEqual(out["A"]["raw"], [[10, 1], [20, None], [80, 1]])

    def test_unique_owner_map_avoids_ties_duplicates_and_fallback(self):
        votes = {
            1: {10: 5},
            2: {10: 3, 20: 3},   # tie -> dropped
            3: {30: 2},
            4: {30: 2},          # duplicate name -> both dropped
            5: {},               # no vote -> dropped
        }
        mapping = native_extract.unique_owner_map([1, 2, 3, 4, 5], votes, {10: "A", 20: "B", 30: "C"})
        self.assertEqual(mapping, {1: "A"})

    def test_clock_validation_needs_enough_consistent_phase_anchors(self):
        def fit(anchors, phase, a=0.004):
            return {"a": a, "b": 0.0, "tps": 1.0 / a, "anchors": anchors, "phase": phase, "reset": None}

        prep = [(0, 0, 45), (0, 2500, 35), (0, 5000, 25), (0, 11250, 0)]
        action = [(0, 11500, 179), (0, 30000, 105), (0, 32500, 95), (0, 35000, 85)]
        good = fit(prep + action, ["prep"] * len(prep) + ["action"] * len(action))
        self.assertTrue(clock_validated(good))
        # A transition must be bracketed by anchors of its own phase.
        self.assertTrue(clock_validated(good, [5000, 30000]))
        self.assertFalse(clock_validated(good, [99999]))
        # Too few anchors, action-only or prep-only rounds cannot publish.
        self.assertFalse(clock_validated(fit(prep + action, ["prep"] * 2 + ["action"] * 6)))
        self.assertFalse(clock_validated(fit(action, ["action"] * len(action))))
        self.assertFalse(clock_validated(fit(prep, ["prep"] * len(prep))))
        # Duplicated anchors cannot publish.
        duplicated = fit(prep + action, ["prep"] * len(prep) + ["action"] * len(action))
        duplicated["anchors"] = [(0, 0, 45), (0, 0, 45)] + prep[2:] + action
        self.assertFalse(clock_validated(duplicated))
        self.assertFalse(clock_validated(native_extract.clock_fit([
            (0, 0, 45), (1, 2200, 35), (2, 4400, 25), (3, 9900, 0),
            (4, 9900, 180), (5, 12100, 170), (6, 14300, 160),
        ])))
        planted = fit(prep + action + [(0, 36000, 45)], ["prep"] * 4 + ["action"] * 4 + ["postplant"])
        self.assertFalse(clock_validated(planted, [35500]))
        # Post-plant transitions use post-plant anchors bracketed locally.
        post = {
            "a": 0.004, "b": 0.0, "tps": 250.0,
            "anchors": prep + action + [(0, 36000, 44), (0, 38000, 36)],
            "phase": ["prep"] * 4 + ["action"] * 4 + ["postplant"] * 2,
            "reset": 4,
        }
        self.assertTrue(clock_validated(post, [37000]))
        self.assertFalse(clock_validated(post, [35500]))
        self.assertFalse(clock_validated(post, [39000]))
        # A local post-plant bracket still publishes when prep/action fit fails.
        bad_action = [(0, 11500, 179), (0, 30000, 90), (0, 32500, 80), (0, 35000, 70)]
        local = {
            "a": 0.004, "b": 0.0, "tps": 250.0,
            "anchors": prep + bad_action + [(0, 36000, 44), (0, 38000, 36)],
            "phase": ["prep"] * 4 + ["action"] * 4 + ["postplant"] * 2,
            "reset": 4,
        }
        self.assertFalse(clock_validated(local, [20000]))
        self.assertTrue(clock_validated(local, [37000]))
        # A plausible rate that does not fit the anchors cannot publish.
        self.assertFalse(clock_validated(fit(prep + action, ["prep"] * len(prep) + ["action"] * len(action), a=0.008)))
        # A sparse or prep-only clock with a missing action group cannot publish.
        self.assertFalse(clock_validated(fit(prep, ["prep"] * len(prep))))


class StanceRoundWiringTests(unittest.TestCase):
    @staticmethod
    def frame(tick, payload, handle=7):
        record = struct.pack("<III", handle, 0, len(payload)) + payload
        return struct.pack("<IIIH", tick, len(record) + 2, 0, 1) + record, len(record) + 2

    def build(self, timed):
        marker = StanceRecordTests.LAYOUTS[0]
        parts, frames, offset = [], [], 0
        for tick in range(51):
            # A >=200-byte pawn record votes directly for player id 42.
            body = b"\x00" * 192 + struct.pack("<Q", 42)
            frame, size = self.frame(tick, REC_MAGIC + bytes.fromhex("b803") + body)
            parts.append(frame)
            frames.append((offset, tick, size))
            offset += len(frame)
        frame, size = self.frame(30, REC_MAGIC + bytes.fromhex("3806") + b"\x00" * 1084
                                  + marker + struct.pack("<H", 1))
        parts.append(frame)
        frames.append((offset, 30, size))
        stream = b"".join(parts)
        prep = [(0, 0, 45), (0, 2500, 35), (0, 5000, 25), (0, 11250, 0)]
        action = [(0, 11500, 179), (0, 30000, 105), (0, 32500, 95), (0, 35000, 85)]
        anchors = prep + action if timed else [(0, 0, 45), (0, 2500, 35), (0, 30000, 105)]
        phase = (["prep"] * len(prep) + ["action"] * len(action)) if timed else ["prep", "prep", "action"]
        clock = {"a": 0.004, "b": 0.0, "tps": 250.0, "anchors": anchors,
                 "phase": phase, "reset": None}
        raw = {"players": [{"id": 42, "username": "A", "teamIndex": 0}], "teams": [{}, {}],
               "codeVersion": 10050079, "matchFeedback": []}
        with (mock.patch.object(native_extract, "load_stream", return_value=stream),
              mock.patch.object(native_extract, "find_frames", return_value=frames),
              mock.patch.object(native_extract, "clock_fit", return_value=clock)):
            return process_round(None, raw, 1, [], full=True)

    def test_validated_clock_exposes_raw_and_timed_stance(self):
        out = self.build(timed=True)
        self.assertEqual(out["stance"]["A"]["raw"], [[30, 1]])
        self.assertEqual(out["stance"]["A"]["timed"], [[0.12, 1]])

    def test_sparse_clock_keeps_raw_and_leaves_timed_unknown(self):
        out = self.build(timed=False)
        self.assertEqual(out["stance"]["A"]["raw"], [[30, 1]])
        self.assertIsNone(out["stance"]["A"]["timed"])

    def test_recorder_descriptor_id_maps_stance_owner(self):
        marker = StanceRecordTests.LAYOUTS[0]
        parts, frames, offset = [], [], 0
        for tick in range(51):
            body = b"\x00" * 192 + struct.pack("<Q", 42)
            frame, size = self.frame(tick, REC_MAGIC + bytes.fromhex("b803") + body)
            parts.append(frame)
            frames.append((offset, tick, size))
            offset += len(frame)
        frame, size = self.frame(30, REC_MAGIC + bytes.fromhex("3806") + b"\x00" * 1084
                                  + marker + struct.pack("<H", 1))
        parts.append(frame)
        frames.append((offset, 30, size))
        stream = b"".join(parts)
        prep = [(0, 0, 45), (0, 2500, 35), (0, 5000, 25), (0, 11250, 0)]
        action = [(0, 11500, 179), (0, 30000, 105), (0, 32500, 95), (0, 35000, 85)]
        clock = {"a": 0.004, "b": 0.0, "tps": 250.0, "anchors": prep + action,
                 "phase": ["prep"] * len(prep) + ["action"] * len(action), "reset": None}
        raw = {"players": [{"id": 99, "username": "A", "teamIndex": 0, "profileID": "p1"}],
               "teams": [{}, {}], "codeVersion": 10050079, "matchFeedback": [],
               "recordingPlayerID": 42, "recordingProfileID": "p1"}
        with (mock.patch.object(native_extract, "load_stream", return_value=stream),
              mock.patch.object(native_extract, "find_frames", return_value=frames),
              mock.patch.object(native_extract, "clock_fit", return_value=clock)):
            out = process_round(None, raw, 1, [], full=True)
        self.assertEqual(out["stance"]["A"]["raw"], [[30, 1]])

    def test_custom_keeps_an_unnamed_handle_with_only_stance(self):
        from research.native import pose_probe

        marker = StanceRecordTests.LAYOUTS[0]
        body = REC_MAGIC + bytes.fromhex("3806") + bytes(1084) + marker + struct.pack("<H", 1)
        stream, size = self.frame(30, body)
        with mock.patch.object(native_extract, "find_frames", return_value=[(0, 30, size)]):
            actor = pose_probe.inspect(stream, build=10050079)["actors"][0]
            self.assertEqual(actor["stance"], [[30, 1]])
            self.assertEqual(actor["positions"], [])
            self.assertNotIn("name", actor)
            self.assertFalse(pose_probe.inspect(stream, build=None)["actors"])
            self.assertEqual(pose_probe.summarize(stream, build=10050079)["pawnCandidates"][0]["stanceByTick"], [[30, 1]])


class GadgetCandidateWiringTests(unittest.TestCase):
    def build(self, candidates):
        frame, size = StanceRoundWiringTests.frame(
            30, REC_MAGIC + bytes.fromhex("b803") + b"\x00" * 192 + struct.pack("<Q", 42))
        clock = {"a": 0.004, "b": 0.0, "tps": 250.0,
                 "anchors": [(0, 0, 45), (0, 2500, 35), (0, 30000, 105), (0, 32500, 95)],
                 "phase": ["prep", "prep", "action", "action"], "reset": None}
        raw = {"players": [{"id": 42, "username": "A", "teamIndex": 0,
                            "operator": {"name": "Ace"}}],
               "teams": [{}, {}], "codeVersion": 10050079, "matchFeedback": []}
        frames = [(0, 30, size)]
        with (mock.patch.object(native_extract, "load_stream", return_value=frame),
              mock.patch.object(native_extract, "find_frames", return_value=frames),
              mock.patch.object(native_extract, "clock_fit", return_value=clock),
              mock.patch("research.native.gadget_evidence.timed_candidates",
                         return_value=candidates) as timed):
            return process_round(None, raw, 1, []), timed, frames

    def test_candidates_are_optional_and_stay_apart_from_drones(self):
        sample = [{"time": 12.5, "operator": "Ace", "label": "SELMA?",
                   "x": 1.0, "y": 2.0, "z": 3.0}]
        out, timed, frames = self.build(sample)
        self.assertEqual(out["gadgetCandidates"], sample)
        self.assertEqual(out["gadgets"], [])
        stream, passed_frames, round_json, fit = timed.call_args.args
        self.assertTrue(stream)
        self.assertEqual(passed_frames, frames)
        self.assertEqual(round_json["codeVersion"], 10050079)
        self.assertEqual(fit["a"], 0.004)
        empty, _, _ = self.build([])
        self.assertNotIn("gadgetCandidates", empty)


class FeedbackClockTests(unittest.TestCase):
    def test_objective_locates_use_the_prep_action_and_defuse_countdowns(self):
        kind = "locateobjective"
        self.assertEqual(feedback_elapsed(34, kind, False, None, False), 11)
        self.assertEqual(feedback_elapsed(34, kind, False, None, True), 191)
        self.assertEqual(feedback_elapsed(30, kind, True, 150, True), 165)
        self.assertIsNone(feedback_elapsed(None, kind, False, None, False))
        self.assertIsNone(feedback_elapsed(30, kind, True, None, True))

    def test_plant_fallback_requires_a_completion_with_an_action_clock(self):
        start = {"type": {"name": "DefuserPlantStart"}, "timeInSeconds": 80}
        complete = {"type": {"name": "DefuserPlantComplete"}}
        self.assertIsNone(plant_elapsed_from_feedback([start, complete]))
        self.assertIsNone(plant_elapsed_from_feedback([start, dict(complete, timeInSeconds=45)]))
        self.assertEqual(plant_elapsed_from_feedback([start, dict(complete, timeInSeconds=75)]), 150)


def load_rounds():
    """Decoded round metadata from the cached full parse, else r6d per file."""
    if MATCH_JSON.is_file():
        with open(MATCH_JSON, encoding="utf-8") as handle:
            return json.load(handle)["rounds"]
    if not R6D.is_file():
        return None
    rounds = []
    for rec in native_tracks.find_rec_files(MATCH):
        result = subprocess.run(
            [str(R6D), str(rec)], capture_output=True, text=True, timeout=180,
        )
        if result.returncode != 0:
            return None
        rounds.append(json.loads(result.stdout))
    return rounds


def raw_round(number, score, recording_id=1):
    return {
        "roundNumber": number,
        "matchID": "fake-match",
        "gameVersion": "test",
        "codeVersion": 1,
        "map": {"name": "Bank", "id": 1},
        "site": "Site",
        "recordingPlayerID": recording_id,
        "teams": [
            {"name": "Attackers", "role": "Attack", "score": score[0]},
            {"name": "Defenders", "role": "Defense", "score": score[1]},
        ],
        "players": [
            {"username": "Alice", "id": 1, "profileID": "p1", "teamIndex": 0,
             "operator": {"name": "Ash"}},
            {"username": "Bob", "id": 2, "profileID": "p2", "teamIndex": 0,
             "operator": {"name": "Thermite"}},
            {"username": "Cara", "id": 3, "profileID": "p3", "teamIndex": 1,
             "operator": {"name": "Bandit"}},
            {"username": "Dan", "id": 4, "profileID": "p4", "teamIndex": 1,
             "operator": {"name": "Mute"}},
        ],
        "matchFeedback": [],
    }


def fake_round(rec_path, round_json, number, caveats):
    tracks = {
        "Alice": [[46, 10, 10, 0, 0], [47, 12, 10, 0, 0]],
        "Bob": [[46, 12, 12, 0, 0], [47, 14, 12, 0, 0]],
        "Cara": [[0, 2, 2, 3, 0], [20, 3, 2, 3, 0]],
        "Dan": [[0, 4, 2, 3, 0], [20, 5, 2, 3, 0]],
    }
    return {
        "number": number,
        "site": round_json.get("site"),
        "winner": None,
        "sides": {"team0": "Attack", "team1": "Defense"},
        "players": [
            {"name": "Alice", "team": 0, "side": "Attack", "operator": "Ash"},
            {"name": "Bob", "team": 0, "side": "Attack", "operator": "Thermite"},
            {"name": "Cara", "team": 1, "side": "Defense", "operator": "Bandit"},
            {"name": "Dan", "team": 1, "side": "Defense", "operator": "Mute"},
        ],
        "tracks": tracks,
        "gadgets": [],
        "events": [],
        "validation": {
            "pawnsMapped": 10, "deathsWithin2s": 1.0,
            "killsUnder45m": 1.0, "headingWithin30Pct": 0.9,
        },
        "durationSeconds": 225.0,
    }


class HelpersTest(unittest.TestCase):
    def test_activity_uses_unrounded_group_times_and_never_interpolates_a_raw_gap(self):
        track = [(9.565, 1, 2, 3), (10.962, 4, 5, 6),
                 (139.1569088484, 7, 8, 9), (139.772625, 10, 11, 12)]
        drop = {"tick": 2, "fromT": 139.0, "t": 139.157, "rounds": 1,
                "timeBasis": "group_tick", "fromTimeBasis": "group_tick"}
        ammo = {"weapons": [{"owner": "p", "ownerBasis": "inferred", "shots": [
            {**drop, "tick": 1, "fromT": 9.7, "t": 9.769},
            # The age and clock of the previous reading do not date this drop.
            {**drop, "fromT": 20.0, "fromTimeBasis": "clock_anchor"},
            {**drop, "timeBasis": "clock_anchor"},
        ]}]}
        self.assertEqual(native_extract.shot_positions({"p": track}, ammo, {1: 9.769, 2: track[2][0]}.get, {"p": [(139.1, 0.5), (139.5, 2.0)]}),
                         [{"owner": "p", "time": 139.156909, "x": 7, "y": 8, "z": 9, "heading": 28.6, "pitch": None}])
        # A facing older than 0.25 s is not the facing at the shot.
        stale = native_extract.shot_positions({"p": track}, ammo, {1: 9.769, 2: track[2][0]}.get, {"p": [(138.8, 0.5)]})
        self.assertIsNone(stale[0]["heading"])

    def test_shot_pitch_is_the_observed_view_pitch_near_the_shot_and_never_filled_in(self):
        track = [(139.0, 1, 2, 3), (139.2, 1, 2, 3), (139.4, 1, 2, 3)]
        drop = {"tick": 1, "fromT": 138.0, "t": 139.2, "rounds": 1,
                "timeBasis": "group_tick", "fromTimeBasis": "group_tick"}
        ammo = {"weapons": [{"owner": "p", "ownerBasis": "inferred", "shots": [drop]}]}
        shoot = lambda pitches: native_extract.shot_positions(
            {"p": track}, ammo, {1: 139.2}.get, {"p": [(139.1, 0.5)]}, pitches)
        # Positive is looking up; the value passes through to the nearest tenth.
        self.assertEqual(shoot({"p": [(139.1, 25.94)]})[0]["pitch"], 25.9)
        self.assertEqual(shoot({"p": [(139.1, -12.34)]})[0]["pitch"], -12.3)
        # A reading slightly after the shot may stand in; an old or distant one may not.
        self.assertEqual(shoot({"p": [(139.28, 4.0)]})[0]["pitch"], 4.0)
        self.assertIsNone(shoot({"p": [(138.5, 4.0)]})[0]["pitch"])
        self.assertIsNone(shoot({"p": [(139.9, 4.0)]})[0]["pitch"])
        # No pitch series (unchecked build, 5 Hz without a scan, other owner) stays unknown.
        self.assertIsNone(shoot({})[0]["pitch"])
        self.assertIsNone(shoot({"q": [(139.1, 4.0)]})[0]["pitch"])
        self.assertIsNone(native_extract.shot_positions({"p": track}, ammo, {1: 139.2}.get, {"p": [(139.1, 0.5)]})[0]["pitch"])

    def test_fill_still_closes_only_silences_at_one_spot(self):
        fill = native_extract.fill_still
        track = [(0, 1, 2, 3), (10, 1, 2, 3), (610, 1.1, 2, 3), (620, 1.1, 2, 3)]
        filled = fill(track, 100)
        added = [row for row in filled if len(row) > 4]
        self.assertEqual([row[0] for row in added], list(range(22, 610, 12)))
        self.assertEqual({row[4] for row in added}, {"still"})
        self.assertEqual([row for row in filled if len(row) == 4], track)
        self.assertTrue(all(1 <= row[1] <= 1.1 for row in filled))
        for name, args in {
            "moved": ([(0, 1, 2, 3), (600, 1.6, 2, 3)], 100),
            "changed level": ([(0, 1, 2, 3), (600, 1, 2, 3.6)], 100),
            "recording hole": ([(0, 1, 2, 3), (600, 1, 2, 3)], 100, [300]),
        }.items():
            with self.subTest(name):
                self.assertEqual(fill(*args), args[0])
                # For display the last known position is kept, and says so.
                held = fill(*args, **({} if len(args) > 2 else {"gap_ticks": ()}), hold_after=1.5)[1:-1]
                self.assertEqual({row[1:] for row in held}, {(1, 2, 3, "held")})
        for track in ([(0, 1, 2, 3)], []):
            self.assertEqual(fill(track, 100, hold_after=1.5), track)

    def test_hold_until_keeps_the_last_position_to_the_end(self):
        hold = native_extract.hold_until
        self.assertEqual([round(row[0], 2) for row in hold([(1, 4, 5, 6)], 1.3)], [1, 1.12, 1.24, 1.3])
        self.assertEqual(hold([(1, 4, 5, 6)], 1.3)[-1][1:], (4, 5, 6, "held"))
        for end in (None, .5, 1):
            self.assertEqual(hold([(1, 4, 5, 6)], end), [(1, 4, 5, 6)])

    def test_fill_facing_holds_only_a_steady_direction(self):
        deg = native_extract.math.radians
        fill = native_extract.fill_facing
        steady = [(0.0, deg(179.5), "b803", "body"), (.5, deg(-179.5), "b803", "body")]
        filled = fill(steady)
        self.assertEqual([round(row[0], 2) for row in filled], [0, .12, .24, .36, .48, .5])
        self.assertEqual({row[1:3] for row in filled[1:-1]}, {(steady[0][1], "steady")})
        self.assertEqual(fill(steady, [.3]), steady)
        turned = [(0.0, deg(0), "b803", "body"), (.5, deg(2.5), "b803", "body")]
        self.assertEqual(fill(turned), turned)
        self.assertEqual({row[1:3] for row in fill(turned, hold=True)[1:-1]}, {(0.0, "held")})
        self.assertEqual(fill([]), [])

    def test_full_rate_labels_still_rows_and_facing_inside_them(self):
        filled = native_extract.fill_still([(0, 1, 2, 3), (30, 1, 2, 3), (40, 2, 2, 3)], 100)
        track = [(row[0] / 100, *row[1:]) for row in filled]
        yaw = native_extract.fill_facing([(.05, 0.0, "b803", "body"), (.35, 0.0, "b803", "body")])
        rows = native_extract.full_rate(track, yaw, {.2: 4.0})
        kinds = {row[0]: (row[4], row[5], row[6]) for row in rows}
        self.assertEqual(kinds[0], (None, None, True))
        self.assertEqual(kinds[.05], (0, "b803", "still"))
        self.assertEqual(kinds[.17], (0, "steady", "still"))
        self.assertEqual(kinds[.2], (0, "steady", "still"))  # pitch row shares the steady facing
        self.assertEqual(kinds[.3], (None, None, True))
        self.assertEqual(kinds[.35], (0, "b803", False))

    def test_added_rows_stay_out_of_floor_bands_and_footprint(self):
        recorded = [(0, 1, 2, 3), (1, 1, 2, 3), (21, 1, 2, 3), (22, 2, 2, 3), (30, 9, 2, 3)]
        filled = native_extract.fill_still([(t * 100, x, y, z) for t, x, y, z in recorded], 100, hold_after=1.5)
        before = native_extract.downsample(recorded, [], 0.2, False)
        track = native_extract.hold_until([(row[0] / 100, *row[1:]) for row in filled], 33)
        rows = native_extract.downsample(track, [], 0.2, False)
        self.assertEqual(native_tracks.recorded_rows({"tracks": {"p": rows}}, "p"), before)
        self.assertEqual({row[5] for row in rows if 1 < row[0] < 21}, {"still"})
        self.assertEqual({tuple(row[1:4]) + (row[5],) for row in rows if 22 < row[0] < 29.8}, {(2, 2, 3, "held")})
        self.assertEqual({row[5] for row in rows if row[0] > 30}, {"held"})

    def test_prep_poses_keep_only_observed_pairs_near_usable_updates(self):
        positions = {"a": [(t, 2, 3, 4) for t in (1, 2, 3, 4, 5, 45)]}
        yaws = {"a": [(t, 0.0, "b803", "body") for t in (1, 2.02, 3, 4, 5, 45)]}
        shots = [{"t": t, "timeBasis": "group_tick"} for t in (1.05, 2.04, 3.2, 4.02, 5.03, 45)]
        shots[3]["timeUnknown"] = True
        shots[4]["timeBasis"] = "clock_anchor"
        entity = {"owner": "a", "ownerBasis": "prefix-ref inferred", "shots": shots}
        self.assertEqual(native_extract.prep_poses(positions, yaws, {"weapons": [entity]}),
                         {"a": [[1, 2, 3, 4, 0]]})
        entity["ownerBasis"] = None
        self.assertEqual(native_extract.prep_poses(positions, yaws, {"weapons": [entity]}), {})

    def test_cache_key_changes_with_bytes_or_metadata(self):
        files = [{"name": "R01.rec", "sha256": "a" * 64}]
        first = native_tracks.cache_key(files, "meta")
        self.assertEqual(first, native_tracks.cache_key(files, "meta"))
        self.assertNotEqual(first, native_tracks.cache_key(files, "other-meta"))
        changed = [{"name": "R01.rec", "sha256": "b" * 64}]
        self.assertNotEqual(first, native_tracks.cache_key(changed, "meta"))

    def test_floor_and_cell_helpers(self):
        floors = [{"name": "1F", "zMin": 1.0, "zMax": 5.0}]
        self.assertEqual(native_tracks.floor_for_z(2.0, floors), "1F")
        self.assertIsNone(native_tracks.floor_for_z(6.0, floors))
        self.assertEqual(native_tracks.cell_of(-0.1, 3.9), (-1, 1))
        self.assertEqual(native_tracks.fmt_seconds(75.2), "1:15")

    def test_high_z_floors_do_not_collapse(self):
        # Lair observes players around 27-41 m. The old 20 m ceiling made the
        # histogram empty and labelled the whole round "Roof".
        zs = ([27.1] * 20 + [27.9] * 5 + [31.0] * 20 + [31.8] * 3
              + [35.0] * 20 + [39.0] * 8 + [40.5] * 3)
        bands = cluster_floors(zs)
        self.assertGreaterEqual(len(bands), 3)
        self.assertLess(min(band["zMin"] for band in bands), 28)
        self.assertGreater(max(band["zMax"] for band in bands), 40)
        for z in zs:
            self.assertTrue(any(band["zMin"] <= z <= band["zMax"] for band in bands))
        # An elevated map has no ground-level "Outside" cluster.
        self.assertEqual(bands[0]["name"], "B")
        self.assertNotIn("Roof", [bands[0]["name"]])
        with_stray = cluster_floors([2.9, *zs])
        self.assertEqual([band["name"] for band in with_stray], [band["name"] for band in bands])
        self.assertEqual(with_stray[0]["zMin"], 2.9)

    def test_narrow_elevated_range_keeps_both_observed_endpoints(self):
        bands = cluster_floors([27.105, 27.106])
        self.assertEqual(bands, [{"name": "B", "zMin": 27.105, "zMax": 27.106}])

    def test_ground_level_floors_keep_the_outside_band(self):
        zs = [-0.4] * 10 + [0.2] * 4 + [3.0] * 10 + [3.4] * 2 + [7.0] * 10 + [10.0] * 5
        bands = cluster_floors(zs)
        self.assertEqual(bands[0]["name"], "Outside")
        self.assertEqual(len(bands), 4)

    def test_validation_thresholds(self):
        ok = {"validation": {"pawnsMapped": 10, "deathsWithin2s": 1.0,
                             "killsUnder45m": 1.0, "headingWithin30Pct": 0.9}}
        self.assertTrue(native_tracks.validate_round(ok)["pass"])
        weak = {"validation": {"pawnsMapped": 10, "deathsWithin2s": 1.0,
                               "killsUnder45m": 1.0, "headingWithin30Pct": 0.5}}
        self.assertFalse(native_tracks.validate_round(weak)["pass"])
        summary = native_tracks.validation_summary([ok, weak])
        self.assertEqual(summary["status"], "partial")
        self.assertEqual(len(summary["rounds"]), 2)

    def test_no_kill_round_is_vacuously_valid(self):
        empty = {
            "events": [],
            "validation": {
                "pawnsMapped": 10, "deathsWithin2s": None,
                "killsUnder45m": None, "headingWithin30Pct": None,
            },
        }
        self.assertTrue(native_tracks.validate_round(empty)["pass"])
        self.assertEqual(native_tracks.validation_summary([empty])["status"], "validated")


class BuildPayloadTest(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.root = Path(self.temp.name) / "Match-Fake"
        self.root.mkdir()
        for index in (1, 2):
            (self.root / f"Match-Fake-R0{index}.rec").write_bytes(f"rec-{index}".encode())
        self.rounds_json = [raw_round(0, (1, 0)), raw_round(1, (1, 1))]
        self.cache = Path(self.temp.name) / "cache"

    def tearDown(self):
        self.temp.cleanup()

    def payload(self):
        return native_tracks.build_payload(
            self.root, self.rounds_json,
            cache_dir=self.cache, match_id="fake", match_name="Match-Fake",
            decode_rounds=fake_round,
        )

    def test_payload_shape_provenance_winners_and_footprint(self):
        payload = self.payload()
        self.assertEqual(payload["schema"], native_tracks.SCHEMA)
        self.assertEqual(len(payload["rounds"]), 2)
        self.assertEqual([round_record["winner"] for round_record in payload["rounds"]], [0, 1])
        self.assertEqual(payload["match"]["recordingPlayer"], "Alice")
        self.assertEqual(payload["match"]["finalScore"], {"us": 1, "them": 1})
        self.assertEqual([item["name"] for item in payload["players"]],
                         ["Alice", "Bob", "Cara", "Dan"])
        self.assertEqual(len(payload["provenance"]["fileHashes"]), 2)
        self.assertTrue(payload["footprint"])
        self.assertTrue(all(cell["floor"] != "Outside" for cell in payload["footprint"]))
        self.assertEqual(payload["validation"]["status"], "validated")
        self.assertFalse(payload["cached"])

    def test_shot_pitch_coverage_follows_the_shot_rows_not_the_sample_columns(self):
        # `coverage.pitch` is about the full-rate per-sample column; `shotPitch`
        # says a shot row carries a pitch reading, which also holds at 5 Hz.
        self.assertFalse(self.payload()["coverage"]["shotPitch"])

        def with_shots(pitch):
            def decode(rec_path, round_json, number, caveats):
                record = fake_round(rec_path, round_json, number, caveats)
                record["shotPositions"] = [{"owner": "Alice", "time": 46.5, "x": 1, "y": 2, "z": 0,
                                            "heading": 10.0, "pitch": pitch}]
                return record
            return decode
        for pitch, expected in ((12.5, True), (None, False)):
            with tempfile.TemporaryDirectory() as cache:
                payload = native_tracks.build_payload(
                    self.root, self.rounds_json, cache_dir=cache, match_id="fake",
                    match_name="Match-Fake", decode_rounds=with_shots(pitch))
            self.assertEqual(payload["coverage"]["shotPitch"], expected)
            self.assertFalse(payload["coverage"]["pitch"], "5 Hz tracks carry no pitch column")

    def test_second_call_uses_the_hash_keyed_cache(self):
        first = self.payload()
        second = self.payload()
        self.assertTrue(second["cached"])
        self.assertEqual(first["cacheKey"], second["cacheKey"])
        cache_files = list(self.cache.glob("*.json"))
        self.assertEqual(len(cache_files), 1)

    def test_cache_key_follows_file_bytes(self):
        first = self.payload()
        (self.root / "Match-Fake-R01.rec").write_bytes(b"changed")
        second = self.payload()
        self.assertNotEqual(first["cacheKey"], second["cacheKey"])
        self.assertFalse(second["cached"])

    def test_split_payload_selects_active_round(self):
        payload = native_tracks.split_payload(self.payload(), 2)
        self.assertEqual(payload["activeRound"], 2)
        self.assertEqual(payload["active"]["number"], 2)
        self.assertEqual(len(payload["rounds"]), 2)

    def test_sealed_pairs_preserve_subset_round_numbers_and_include_r10(self):
        for i in range(3, 11):
            (self.root / f"Match-Fake-R{i:02}.rec").write_bytes(f"rec-{i}".encode())
        recs = native_tracks.find_rec_files(self.root)
        self.assertEqual(len(recs), 10)
        metadata = [dict(raw_round(i - 1, (i, 0)), site=f"Site {i}") for i in range(1, 11)]
        pairs = list(zip(recs, metadata, strict=True))
        for subset, numbers in [(pairs, list(range(1, 11))), ([pairs[1]], [2]), ([pairs[1], pairs[-1]], [2, 10])]:
            def decoder(path, raw, number, caveats):
                self.assertEqual(path.read_bytes(), f"rec-{number}".encode())
                self.assertEqual(raw["site"], f"Site {number}")
                return fake_round(path, raw, number, caveats)

            payload = native_tracks.build_payload(self.root, [], round_pairs=subset, cache_dir=self.cache,
                                                  decode_rounds=decoder)
            self.assertEqual([r["number"] for r in payload["rounds"]], numbers)

    def test_full_cache_replaced_atomically_and_obsolete_variant_pruned(self):
        def full_decoder(*args, full=False):
            self.assertTrue(full)
            return fake_round(*args)

        def build():
            return native_tracks.build_payload(self.root, self.rounds_json, cache_dir=self.cache,
                                               decode_rounds=full_decoder, match_id="fake", rate="full")

        first = build()
        self.payload()
        self.rounds_json[0]["site"] = "New site"
        with mock.patch.object(native_tracks.os, "replace", wraps=native_tracks.os.replace) as replace:
            second = build()
            src, dst = replace.call_args.args
            self.assertNotEqual(src, dst)
            self.assertEqual(src.parent, dst.parent)
        self.assertNotEqual(first["cacheKey"], second["cacheKey"])
        self.assertEqual(list(self.cache.glob("fake-full-*.json")), [dst])
        self.assertEqual(len(list(self.cache.iterdir())), 2)
        self.assertEqual(json.loads(dst.read_text(encoding="utf-8"))["cacheKey"], second["cacheKey"])


def _mark_and_sleep(marker_dir, seconds):
    """A round that is still decoding; runs in a spawned worker."""
    Path(marker_dir, f"{os.getpid()}-{time.monotonic_ns()}").touch()
    time.sleep(seconds)


class ParallelDecodeTest(unittest.TestCase):
    """Round decoding may fan out to worker processes without changing what is built."""

    setUp = BuildPayloadTest.setUp
    payload = BuildPayloadTest.payload

    def tearDown(self):
        native_tracks.reopen()
        native_tracks._shutdown_pool(wait=True)
        BuildPayloadTest.tearDown(self)

    def _wait_for(self, condition, what):
        deadline = time.monotonic() + 60
        while not condition():
            self.assertLess(time.monotonic(), deadline, f"timed out waiting for {what}")
            time.sleep(0.02)

    def test_a_worker_collected_by_another_thread_is_not_counted_as_running(self):
        worker = mock.Mock()
        worker.is_alive.side_effect = [True, True, False]
        self.assertEqual(native_tracks._still_alive([worker]), 0)

    def test_closing_kills_running_workers_and_refuses_a_second_build(self):
        marks = Path(self.temp.name) / "marks"
        marks.mkdir()

        def build(workers, outcome):
            try:
                outcome.append(native_tracks._decode_in_pool([(str(marks), 60)] * workers, workers))
            except native_tracks.AppClosing as exc:
                outcome.append(exc)

        first, second, left = [], [], []
        with mock.patch.object(native_tracks, "_decode_round_worker", _mark_and_sleep):
            running = threading.Thread(target=build, args=(2, first), daemon=True)
            running.start()
            self._wait_for(lambda: len(list(marks.iterdir())) == 2, "two rounds in workers")
            workers = multiprocessing.active_children()
            self.assertGreaterEqual(len(workers), 2)
            closing = threading.Thread(
                target=lambda: left.append(native_tracks.shutdown_pool(timeout=2.0)), daemon=True)
            closing.start()
            self._wait_for(native_tracks.is_closing, "the pool to close")
            build(4, second)  # while the running rounds are still being waited for
            self.assertIsInstance(second[0], native_tracks.AppClosing)
            self.assertLessEqual(set(multiprocessing.active_children()), set(workers))
            closing.join(timeout=30)
            self.assertEqual(left, [0])
            self.assertEqual(multiprocessing.active_children(), [])
            running.join(timeout=10)
        self.assertEqual(len(first), 1)
        self.assertIsInstance(first[0], native_tracks.AppClosing)  # no in-process fallback
        self.assertEqual(len(list(marks.iterdir())), 2)
        self.assertIsNone(native_tracks._POOL)

    def test_a_caller_already_holding_a_pool_cannot_submit_after_closing(self):
        pool = mock.Mock()

        def taken_just_before_close(workers, info=None):
            native_tracks.begin_close()
            return pool

        with mock.patch.object(native_tracks, "_get_pool", side_effect=taken_just_before_close):
            with self.assertRaises(native_tracks.AppClosing):
                native_tracks._decode_in_pool([("a",)], 2, {})
        pool.submit.assert_not_called()
        with self.assertRaises(native_tracks.AppClosing):
            native_tracks._get_pool(2)

    def test_a_pool_fallback_is_logged_once_with_its_reason(self):
        log = io.StringIO()
        with mock.patch.object(native_tracks, "decode_workers", return_value=4), \
                mock.patch.object(native_tracks, "PARALLEL_MIN_BYTES", 1), \
                mock.patch.object(native_tracks, "_get_pool", side_effect=OSError("no\nprocesses")), \
                mock.patch.object(native_tracks._extract, "process_round", side_effect=fake_round), \
                contextlib.redirect_stderr(log):
            payload = native_tracks.build_payload(
                self.root, self.rounds_json, cache_dir=self.cache, match_id="fallback")
        self.assertEqual(len(payload["rounds"]), 2)
        self.assertEqual(log.getvalue().splitlines(), [
            "native decode: process pool unavailable (OSError: no processes); "
            "decoding rounds in this process"])

    def test_worker_count_follows_the_environment_and_stays_bounded(self):
        for value, expected in (("1", 1), ("0", 1), ("3", 3), ("99", 16), ("junk", 1)):
            with mock.patch.dict(native_tracks.os.environ, {native_tracks.DECODE_WORKERS_ENV: value}):
                self.assertEqual(native_tracks.decode_workers(), expected, value)
        with mock.patch.dict(native_tracks.os.environ, clear=False) as env:
            env.pop(native_tracks.DECODE_WORKERS_ENV, None)
            with mock.patch.object(native_tracks.os, "cpu_count", return_value=24):
                self.assertEqual(native_tracks.decode_workers(), native_tracks.MAX_DECODE_WORKERS)
            with mock.patch.object(native_tracks.os, "cpu_count", return_value=2):
                self.assertEqual(native_tracks.decode_workers(), 1)

    def test_background_work_can_keep_its_own_thread_sequential(self):
        with mock.patch.dict(native_tracks.os.environ, {native_tracks.DECODE_WORKERS_ENV: "4"}):
            seen = []
            with native_tracks.sequential_decode():
                seen.append(native_tracks.decode_workers())
                other = threading.Thread(target=lambda: seen.append(native_tracks.decode_workers()))
                other.start()
                other.join(timeout=5)
            seen.append(native_tracks.decode_workers())
        self.assertEqual(seen, [1, 4, 4])

    def _threads(self, call, info=None):
        pool = native_tracks.concurrent.futures.ThreadPoolExecutor(2)
        self.addCleanup(pool.shutdown)
        with mock.patch.object(native_tracks, "_get_pool", return_value=pool), \
                mock.patch.object(native_tracks, "_decode_round_worker", side_effect=call):
            return native_tracks._decode_in_pool([("a",), ("b",), ("c",)], 2, info)

    def test_results_keep_round_order(self):
        import time as _time

        def slow_first(name):
            _time.sleep(0.05 if name == "a" else 0)
            return name.upper()

        info = {}
        self.assertEqual(self._threads(slow_first, info), ["A", "B", "C"])
        self.assertTrue(info["pool_entered"])
        self.assertEqual(info["jobs_submitted"], 3)
        self.assertEqual(info["jobs_completed"], 3)
        self.assertFalse(info["pool_fallback"])

    def test_the_first_failing_round_in_file_order_is_raised_unchanged(self):
        def fails(name):
            if name == "a":
                return "A"
            raise native_tracks.UnsupportedRoundClock(f"round {name}")

        with self.assertRaises(native_tracks.UnsupportedRoundClock) as caught:
            self._threads(fails)
        self.assertEqual(str(caught.exception), "round b")

    def test_a_pool_that_cannot_start_or_breaks_falls_back_to_none(self):
        info = {}
        with mock.patch.object(native_tracks, "_get_pool", side_effect=OSError("no processes")):
            self.assertIsNone(native_tracks._decode_in_pool([("a",)], 2, info))
        self.assertTrue(info["pool_fallback"])
        self.assertEqual(info["fallback_reason"], "OSError")
        self.assertFalse(info["pool_entered"])

        def broken(name):
            raise native_tracks.concurrent.futures.BrokenExecutor("worker died")

        info = {}
        self.assertIsNone(self._threads(broken, info))
        self.assertTrue(info["pool_fallback"])
        self.assertEqual(info["fallback_reason"], "BrokenExecutor")

    def test_cancellation_falls_back_and_a_late_failure_keeps_the_new_pool(self):
        futures = native_tracks.concurrent.futures

        class FakeFuture:
            def __init__(self, exc=None):
                self.exc = exc

            def result(self):
                if self.exc is not None:
                    raise self.exc
                return "ok"

            def cancel(self):
                return True

        class FakePool:
            def __init__(self, pending):
                self.pending = list(pending)
                self.shutdowns = []

            def submit(self, fn, *args):
                return self.pending.pop(0)

            def shutdown(self, **kwargs):
                self.shutdowns.append(kwargs)

        cancelled = FakePool([FakeFuture(futures.CancelledError())])
        info = {}
        with mock.patch.object(native_tracks, "_get_pool", return_value=cancelled):
            self.assertIsNone(native_tracks._decode_in_pool([("a",)], 2, info))
        self.assertTrue(info["pool_fallback"])
        self.assertEqual(info["fallback_reason"], "CancelledError")

        new_pool = FakePool([])
        old_pool = FakePool([FakeFuture(futures.BrokenExecutor("old pool died"))])
        with mock.patch.object(native_tracks, "_POOL", new_pool), \
                mock.patch.object(native_tracks, "_POOL_WORKERS", 4), \
                mock.patch.object(native_tracks, "_get_pool", return_value=old_pool):
            self.assertIsNone(native_tracks._decode_in_pool([("a",)], 4, {}))
            self.assertIs(native_tracks._POOL, new_pool)
        self.assertEqual(new_pool.shutdowns, [])
        self.assertFalse(old_pool.shutdowns[0]["cancel_futures"])

    def test_build_payload_uses_the_pool_only_for_the_default_decoder_on_real_sized_input(self):
        records = [fake_round(self.root / f"Match-Fake-R0{i}.rec", self.rounds_json[i - 1], i, []) for i in (1, 2)]
        with mock.patch.object(native_tracks, "decode_workers", return_value=4), \
                mock.patch.object(native_tracks, "_decode_in_pool", return_value=records) as pooled:
            # an injected decoder is never sent to another process
            custom_stats = {}
            native_tracks.build_payload(self.root, self.rounds_json, cache_dir=self.cache, match_id="custom",
                                         decode_rounds=fake_round, stats=custom_stats)
            pooled.assert_not_called()
            self.assertEqual((custom_stats["mode"], custom_stats["guard"]), ("sequential", "custom_decoder"))
            # tiny files stay in process
            small_stats = {}
            with mock.patch.object(native_tracks._extract, "process_round", side_effect=fake_round):
                native_tracks.build_payload(self.root, self.rounds_json, cache_dir=self.cache / "x", match_id="small",
                                            stats=small_stats)
            pooled.assert_not_called()
            self.assertEqual((small_stats["mode"], small_stats["guard"]), ("sequential", "below_min_bytes"))
            # large input fans out, with one job per round in file order and fixed configured workers
            big_stats = {}
            with mock.patch.object(native_tracks, "PARALLEL_MIN_BYTES", 1):
                payload = native_tracks.build_payload(self.root, self.rounds_json, cache_dir=self.cache / "y",
                                                      match_id="big", stats=big_stats)
            jobs, workers, info = pooled.call_args.args
            self.assertEqual([job[2] for job in jobs], [1, 2])
            self.assertEqual(workers, 4)
            self.assertIs(info, big_stats)
            self.assertEqual(len(payload["rounds"]), 2)
            # a cached payload reports a cache hit rather than a pool run
            cache_stats = {}
            with mock.patch.object(native_tracks, "PARALLEL_MIN_BYTES", 1):
                native_tracks.build_payload(self.root, self.rounds_json, cache_dir=self.cache / "y",
                                            match_id="big", stats=cache_stats)
            self.assertEqual((cache_stats["mode"], cache_stats["guard"]), ("cache", "cache_hit"))
            self.assertFalse(cache_stats["pool_entered"])

    def test_single_round_guard_stays_sequential(self):
        stats = {}
        pairs = [(self.root / "Match-Fake-R01.rec", self.rounds_json[0])]
        with mock.patch.object(native_tracks, "decode_workers", return_value=4), \
                mock.patch.object(native_tracks, "PARALLEL_MIN_BYTES", 1), \
                mock.patch.object(native_tracks._extract, "process_round", side_effect=fake_round):
            payload = native_tracks.build_payload(self.root, [self.rounds_json[0]], cache_dir=self.cache / "one",
                                                  match_id="one", round_pairs=pairs, stats=stats)
        self.assertEqual(len(payload["rounds"]), 1)
        self.assertEqual((stats["mode"], stats["guard"], stats["pool_entered"]),
                         ("sequential", "single_round", False))

    def test_an_unusable_pool_decodes_in_process(self):
        stats = {}
        with mock.patch.object(native_tracks, "decode_workers", return_value=4), \
                mock.patch.object(native_tracks, "PARALLEL_MIN_BYTES", 1), \
                mock.patch.object(native_tracks, "_decode_in_pool", return_value=None), \
                mock.patch.object(native_tracks._extract, "process_round", side_effect=fake_round):
            payload = native_tracks.build_payload(self.root, self.rounds_json, cache_dir=self.cache, match_id="m",
                                                  stats=stats)
        self.assertEqual(len(payload["rounds"]), 2)
        self.assertEqual((stats["mode"], stats["guard"]), ("pool_fallback", "eligible"))

    def test_real_spawn_pool_enters_reuses_and_survives_overlapping_builds(self):
        zstandard = native_extract.zstandard
        if zstandard is None:
            self.skipTest("zstandard is not installed")

        def write_rec(path, tick):
            payload = native_extract.REC_MAGIC + bytes.fromhex("8003") + struct.pack("<3f", 1.0, 2.0, 3.0)
            if len(payload) < 18:
                payload += b"\x00" * (18 - len(payload))
            record = struct.pack("<III", 1, 0, len(payload)) + payload
            frame = lambda t: struct.pack("<IIIH", t, len(record) + 2, 0, 1) + record
            path.write_bytes(zstandard.ZstdCompressor().compress(frame(tick) + frame(tick + 1)))

        folder = Path(self.temp.name) / "Match-Spawn"
        folder.mkdir()
        recs = []
        for index in (1, 2, 3):
            rec = folder / f"Match-Spawn-R0{index}.rec"
            write_rec(rec, index * 10)
            recs.append(rec)
        raws = [raw_round(index - 1, (1, 0)) for index in (1, 2, 3)]
        pairs_two = list(zip(recs[:2], raws[:2]))
        pairs_three = list(zip(recs, raws))
        results = {}
        barrier = threading.Barrier(2)

        def run(name, pairs, cache):
            barrier.wait(timeout=5)
            stats = {}
            payload = native_tracks.build_payload(folder, [], cache_dir=Path(self.temp.name) / cache,
                                                  match_id=name, round_pairs=pairs, stats=stats)
            results[name] = (payload, stats)

        with mock.patch.object(native_tracks, "PARALLEL_MIN_BYTES", 1), \
                mock.patch.dict(native_tracks.os.environ, {native_tracks.DECODE_WORKERS_ENV: "4"}):
            threads = [threading.Thread(target=run, args=("two", pairs_two, "c2")),
                       threading.Thread(target=run, args=("three", pairs_three, "c3"))]
            for thread in threads:
                thread.start()
            for thread in threads:
                thread.join(timeout=60)
                self.assertFalse(thread.is_alive())
        payload_two, stats_two = results["two"]
        payload_three, stats_three = results["three"]
        self.assertEqual((len(payload_two["rounds"]), len(payload_three["rounds"])), (2, 3))
        for stats, jobs in ((stats_two, 2), (stats_three, 3)):
            self.assertEqual(stats["mode"], "pool")
            self.assertEqual(stats["guard"], "eligible")
            self.assertTrue(stats["pool_entered"])
            self.assertFalse(stats["pool_fallback"])
            self.assertEqual(stats["workers_configured"], 4)
            self.assertEqual(stats["jobs_submitted"], jobs)
            self.assertEqual(stats["jobs_completed"], jobs)
        # Fixed configured workers let both overlapping matches share one pool.
        self.assertEqual(sum(bool(stats.get("pool_launch")) for stats in (stats_two, stats_three)), 1)


class ScanRecordTruncationTests(unittest.TestCase):
    def test_declared_frame_end_is_clamped_to_stream_length(self):
        payload = native_extract.REC_MAGIC + bytes.fromhex("b803") + struct.pack("<3f", 1.0, 2.0, 3.0)
        record = struct.pack("<III", 1, 0, len(payload) + 12) + payload
        frame_header = struct.pack("<IIIH", 1, 200, 0, 1)
        stream = frame_header + record
        # The frame declares 88 bytes (end 100) but the stream is only 44 bytes;
        # the record's declared length runs past the real end and must be rejected.
        pawns, gadgets, *_ = scan_records(stream, [(0, 1, 88)])
        self.assertEqual(dict(pawns), {})
        self.assertEqual(dict(gadgets), {})
        # A record that fits the clamped stream still parses.
        payload = native_extract.REC_MAGIC + bytes.fromhex("b803") + struct.pack("<3f", 1.0, 2.0, 3.0)
        record = struct.pack("<III", 1, 0, len(payload)) + payload
        stream = struct.pack("<IIIH", 1, len(record) + 2, 0, 1) + record
        pawns, *_ = scan_records(stream, [(0, 1, len(stream) - 12)])
        self.assertEqual(list(pawns[1]), [(1, 1.0, 2.0, 3.0, "b803")])


@unittest.skipUnless(MATCH.is_dir(), "the real replay match folder is not available")
class RealMatchSmokeTest(unittest.TestCase):
    def test_real_match_is_validated(self):
        rounds = load_rounds()
        if rounds is None:
            self.skipTest("no cached match.json and r6d.exe is not available")
        with tempfile.TemporaryDirectory() as cache:
            payload = native_tracks.build_payload(
                MATCH, rounds, cache_dir=cache, match_id="smoke",
            )
        self.assertEqual(len(payload["rounds"]), 6)
        self.assertEqual(payload["validation"]["status"], "validated")
        for round_record in payload["rounds"]:
            self.assertEqual(len(round_record["tracks"]), 10)
            self.assertEqual(len({player["name"] for player in round_record["players"]}), 10)
            self.assertEqual(round_record["validation"]["pawnsMapped"], 10)
            self.assertEqual(round_record["validation"]["deathsWithin2s"], 1.0)
            self.assertEqual(round_record["validation"]["killsUnder45m"], 1.0)
            self.assertGreaterEqual(round_record["validation"]["headingWithin30Pct"], 0.8)
            self.assertTrue(round_record["events"])
        self.assertEqual(payload["match"]["recordingPlayer"], "noSleep_rb6")
        self.assertEqual(len(payload["bounds"]["floors"]), 4)

        # Coaching correctness against the same decoded match (review 2).
        review = coaching.build_coaching(payload)
        by_number = {item["number"]: item for item in review["rounds"]}
        self.assertEqual(review["aggregate"]["players"]["PnutdaSqrl"]["kostRounds"], 4)
        self.assertEqual(review["aggregate"]["players"]["seqzro"]["kostRounds"], 4)
        self.assertFalse(by_number[1]["kost"]["PnutdaSqrl"]["kost"])
        self.assertFalse(by_number[6]["kost"]["seqzro"]["kost"])
        no_sleep = next(item for item in by_number[3]["roam"]["deaths"]
                        if item["player"] == "noSleep_rb6")
        self.assertAlmostEqual(no_sleep["distance"], 14.15, places=2)
        self.assertFalse(no_sleep["roamDeath"])
        self.assertEqual(by_number[3]["tempo"]["firstNearPlayer"], "WamaiAssSweat")
        self.assertEqual(by_number[3]["tempo"]["nearObjectiveClock"], "2:33")
        defense_r2 = next(item for item in by_number[2]["manAdvantage"] if item["team"] == 1)
        self.assertEqual(defense_r2["manAdvantage"]["first"]["score"], "4v3")
        self.assertEqual(defense_r2["manAdvantage"]["first"]["t"], 136.85)
        defense_r5 = next(item for item in by_number[5]["manAdvantage"] if item["team"] == 0)
        self.assertEqual(defense_r5["manAdvantage"]["final"]["score"], "2v1")
        self.assertEqual(defense_r5["manAdvantage"]["final"]["clock"], "0:00")
        r4_death = next(item for item in by_number[4]["deaths"] if item["victim"] == "noSleep_rb6")
        kill = next(e for e in payload["rounds"][3]["events"]
                    if e.get("type") == "kill" and e.get("victim") == "noSleep_rb6")
        # The event anchor and playback track pose have independent ages.
        self.assertEqual(r4_death["victimPoseSource"], "event")
        self.assertAlmostEqual(r4_death["victimPoseAgeS"], kill["t"] - kill["victimPosT"], places=3)
        self.assertEqual(r4_death["spacingSampleT"], kill["victimPosT"])
        self.assertAlmostEqual(r4_death["victimTrackPoseAgeS"], 2.77, places=2)
        self.assertEqual(r4_death["nearestTeammate"], "PnutdaSqrl")
        self.assertEqual(r4_death["nearestFloor"], "Roof")


if __name__ == "__main__":
    unittest.main()
