"""Full-rate ``rotationOnly`` rows: yaw/pitch without position support."""

from __future__ import annotations

import copy
import math
import random
import struct
import tempfile
import unittest
from pathlib import Path
from unittest import mock

import aim_engine
import native_tracks
from research.native import extract
from test_aim_engine import synthetic_payload

COL = {name: index for index, name in enumerate(extract.ROTATION_ONLY_COLUMNS)}
SECONDS_PER_TICK = 0.1


def seconds(tick):
    return tick * SECONDS_PER_TICK


def poses(*ticks):
    return [(tick, 1.0, 2.0, 3.0) for tick in ticks]


def yaws(*ticks):
    return {tick: (math.pi / 2, "b803", "body") for tick in ticks}


def column(entry, name):
    return [row[COL[name]] for row in entry["rows"]]


class RotationOnlyTests(unittest.TestCase):
    def test_empty_position_track_keeps_rotation_without_a_position(self):
        entry = extract.rotation_only([], yaws(5), {5: 12.345, 6: -3.0, -1: 9.0}, seconds)
        self.assertEqual(entry["rows"], [
            [5, 0.5, 90.0, "b803", "body", 12.35, "no_pose_track"],
            [6, 0.6, None, None, None, -3.0, "no_pose_track"],
        ])
        self.assertIsNone(entry["poseTicks"])
        self.assertEqual(extract.full_rate([], [(0.5, 1.0, "b803", "body")]), [])

    def test_only_gaps_longer_than_the_position_bound_are_reported(self):
        # 0.5 s apart is still interpolated by full_rate; 3 s is not.
        entry = extract.rotation_only(poses(10, 15, 45, 50), yaws(12, 20, 30, 47), {}, seconds)
        self.assertEqual(column(entry, "tick"), [20, 30])
        self.assertEqual(column(entry, "reason"), ["pose_gap", "pose_gap"])
        self.assertEqual(entry["poseGapTicks"], [[15, 45]])
        self.assertEqual(entry["poseTicks"], [10, 50])

    def test_turns_past_both_position_endpoints(self):
        entry = extract.rotation_only(poses(10, 11), yaws(8, 9, 10, 12, 30), {}, seconds)
        self.assertEqual(column(entry, "tick"), [8, 9, 12, 30])
        self.assertEqual(column(entry, "reason"),
                         ["before_first_pose"] * 2 + ["after_last_pose"] * 2)

    def test_nothing_left_out_is_absent(self):
        self.assertIsNone(extract.rotation_only(poses(10, 11), yaws(10, 11), {}, seconds))
        self.assertIsNone(extract.rotation_only([], {}, {}, seconds))

    def test_victim_rows_stop_at_the_death_cutoff(self):
        track = poses(10, 40, 70)
        rotation = yaws(5, 20, 50, 80)
        entry = extract.rotation_only(track, rotation, {}, seconds, died=True, cutoff=4.0)
        self.assertEqual(column(entry, "tick"), [5, 20])
        self.assertEqual(entry["omittedAfterDeath"], 2)
        self.assertEqual(entry["deathCutoffT"], 4.0)
        # A survivor keeps all of them.
        self.assertEqual(column(extract.rotation_only(track, rotation, {}, seconds), "tick"),
                         [5, 20, 50, 80])

    def test_untimed_death_keeps_nothing_without_a_later_pose(self):
        entry = extract.rotation_only(poses(10, 40), yaws(5, 20, 50), {}, seconds, died=True)
        self.assertEqual(column(entry, "tick"), [5, 20])
        self.assertEqual(entry["omittedAfterDeath"], 1)
        only = extract.rotation_only([], yaws(5), {}, seconds, died=True)
        self.assertEqual((only["rows"], only["omittedAfterDeath"]), ([], 1))

    def test_every_tick_lands_in_exactly_one_place(self):
        rng = random.Random(7)
        for _ in range(200):
            pose_list = poses(*sorted(rng.sample(range(-20, 120), rng.randint(0, 25))))
            rotation = yaws(*rng.sample(range(-20, 120), rng.randint(0, 40)))
            tilts = {tick: 1.5 for tick in rng.sample(range(-20, 120), rng.randint(0, 40))}
            died = rng.random() < 0.5
            cutoff = rng.choice([None, seconds(rng.randint(0, 100))]) if died else None
            track = [(seconds(tick), *xyz) for tick, *xyz in pose_list]
            full = extract.full_rate(track, [(seconds(t), *v) for t, v in sorted(rotation.items())],
                                     {seconds(t): v for t, v in tilts.items()})
            entry = extract.rotation_only(pose_list, rotation, tilts, seconds,
                                          died=died, cutoff=cutoff) or {"rows": [], "omittedAfterDeath": 0}
            expected = {round(seconds(t), 3) for t in rotation.keys() | tilts.keys() if t >= 0}
            in_full = {row[0] for row in full if row[4] is not None or row[7] is not None}
            side = {row[COL["t"]] for row in entry["rows"]}
            self.assertFalse(in_full & side)
            self.assertLessEqual(in_full | side, expected)
            self.assertEqual(len(expected - in_full - side), entry["omittedAfterDeath"])


class DeathCutoffTests(unittest.TestCase):
    rows = [[t, 0.0, 0.0, 0.0, None, None, observed, None]
            for t, observed in ((1.0, True), (4.0, True), (4.5, False), (9.0, True))]

    def cutoff(self, *events):
        return extract.death_cutoffs({"A": self.rows}, list(events))

    @staticmethod
    def death(t, kind="kill", killer="B", index=0):
        return {"type": kind, "killer": killer if kind == "kill" else None, "victim": "A",
                "t": t, "feedIndex": index}

    def test_same_anchor_as_aim(self):
        track = aim_engine.Track(self.rows)
        for at in (0.5, 1.0, 4.6, 6.0, 6.5, 20.0):
            self.assertEqual(self.cutoff(self.death(at))["A"], aim_engine._kill_anchor(track, at)[0], at)

    def test_same_event_choice_as_aim(self):
        standalone = self.death(2.0, kind="death")
        named = self.death(8.0, index=1)
        self.assertEqual(self.cutoff(standalone, named), {"A": 8.0})
        self.assertEqual(self.cutoff(self.death(None), self.death(5.0, kind="death", index=1)), {"A": 4.0})
        self.assertEqual(self.cutoff(self.death(None)), {"A": None})
        self.assertEqual(self.cutoff({"type": "locate", "victim": "A", "t": 1.0}), {})


class ProcessRoundTests(unittest.TestCase):
    """The real record scanner; only the stream, frame index and clock are faked."""

    TICKS = range(101)

    @staticmethod
    def payload(x):
        theta = math.radians(15)
        quaternion = struct.pack("<4f", 0.995 * math.sin(theta), 0, 0, 0.995 * math.cos(theta))
        return (struct.pack("<3f", x, 2, 3) + bytes(4) + struct.pack("<4f", 0, 0, 0, 1)
                + extract.VIEW_TAG + bytes(4) + b"\x02\0\0\0" + quaternion)

    def decode(self, *, posed, build=10050079, feedback=(), full=True):
        parts, frames, offset = [], [], 0
        for tick in self.TICKS:
            # A non-finite-range x gives a rotation record with no usable XYZ.
            body = self.payload(1.0 if tick in posed else 5000.0)
            record = (struct.pack("<III", 7, 0, 6 + len(body)) + extract.REC_MAGIC
                      + bytes.fromhex("b803") + body)
            parts.append(bytes(14) + record)
            frames.append((offset, tick, len(record) + 2))
            offset += 14 + len(record)
        clock = {"a": SECONDS_PER_TICK, "b": 0, "tps": 10, "anchors": [], "phase": [], "reset": None}
        raw = {"players": [{"id": 42, "username": "A", "teamIndex": 0}], "teams": [{}, {}],
               "codeVersion": build, "matchFeedback": list(feedback)}
        with (mock.patch.object(extract, "load_stream", return_value=b"".join(parts)),
              mock.patch.object(extract, "find_frames", return_value=frames),
              mock.patch.object(extract, "clock_fit", return_value=clock)):
            return extract.process_round(None, raw, 1, [], full=full)

    def test_rows_sit_outside_tracks(self):
        out = self.decode(posed=range(20, 41))
        self.assertEqual([row[0] for row in out["tracks"]["A"]], [round(seconds(t), 3) for t in range(20, 41)])
        block = out["rotationOnly"]
        self.assertEqual(block["schema"], "rotation-only/1")
        entry = block["players"]["A"]
        self.assertEqual(column(entry, "tick"), [*range(20), *range(41, 101)])
        first = entry["rows"][0]
        self.assertEqual(first[:6], [0, 0.0, 90.0, "b803", "body", 30.0])

    def test_empty_xyz_round(self):
        out = self.decode(posed=())
        self.assertEqual(out["tracks"]["A"], [])
        self.assertEqual(len(out["rotationOnly"]["players"]["A"]["rows"]), 101)

    def test_feed_death_limits_rows_after_the_last_pose(self):
        death = {"type": {"name": "Death"}, "username": "A", "timeInSeconds": 220}
        entry = self.decode(posed=range(20, 41), feedback=[death])["rotationOnly"]["players"]["A"]
        # The clock puts the death at 5.0 s; the last pose within 2 s is at 4.0 s.
        self.assertEqual(entry["deathCutoffT"], 4.0)
        self.assertEqual(column(entry, "tick"), list(range(20)))
        self.assertEqual(entry["omittedAfterDeath"], 60)

    def test_unsupported_build_has_no_pitch(self):
        out = self.decode(posed=range(20, 41), build=10050080)
        self.assertEqual(set(column(out["rotationOnly"]["players"]["A"], "pitch")), {None})

    def test_five_hz_has_no_rotation_block(self):
        self.assertNotIn("rotationOnly", self.decode(posed=range(20, 41), full=False))


class CompatibilityTests(unittest.TestCase):
    def test_aim_output_ignores_the_new_block(self):
        legacy = synthetic_payload()
        legacy["trackRate"] = "full"
        current = copy.deepcopy(legacy)
        current["rounds"][0]["rotationOnly"] = {
            "schema": extract.ROTATION_ONLY_SCHEMA,
            "columns": list(extract.ROTATION_ONLY_COLUMNS),
            "players": {name: extract.rotation_only([], yaws(1, 90, 150), {}, seconds)
                        for name in legacy["rounds"][0]["tracks"]},
        }
        built = aim_engine.build_match(legacy, None, ["A"])
        self.assertTrue(built["engagements"])
        self.assertEqual(aim_engine.build_match(current, None, ["A"]), built)

    def test_only_the_full_rate_cache_follows_the_rotation_schema(self):
        def decoder(path, raw, number, caveats, full=False):
            return {"number": number, "site": None, "players": [], "events": [], "gadgets": [],
                    "tracks": {}, "validation": {}}

        with tempfile.TemporaryDirectory() as tmp:
            match = Path(tmp)
            (match / "Match-X-R01.rec").write_bytes(b"rec")
            rounds = [{"teams": [{"score": 1}, {"score": 0}], "players": []}]

            def key(rate):
                return native_tracks.build_payload(match, rounds, cache_dir=match / "cache",
                                                   decode_rounds=decoder, rate=rate)["cacheKey"]

            before = key("5hz"), key("full")
            with mock.patch.object(extract, "ROTATION_ONLY_SCHEMA", "rotation-only/next"):
                after = key("5hz"), key("full")
        self.assertEqual(before[0], after[0])
        self.assertNotEqual(before[1], after[1])


if __name__ == "__main__":
    unittest.main()
