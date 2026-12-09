"""Tests for the native track payload, cache and real-match smoke check."""

import json
import struct
import subprocess
import tempfile
import unittest
from pathlib import Path
from unittest import mock

import native_tracks
import coaching
from research.native import player_health
from research.native.extract import (
    REC_MAGIC, cluster_floors, feedback_elapsed, find_frames, frame_end,
    plant_elapsed_from_feedback, scan_records,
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
        # The event anchor is the pose used for distance; its age is 0 s. The
        # older playback sample is reported separately as 2.77 s.
        self.assertEqual(r4_death["victimPoseSource"], "event")
        self.assertEqual(r4_death["victimPoseAgeS"], 0.0)
        self.assertAlmostEqual(r4_death["victimTrackPoseAgeS"], 2.77, places=2)
        self.assertAlmostEqual(r4_death["nearestPoseAgeS"], 1.51, places=2)
        self.assertEqual(r4_death["nearestTeammate"], "PnutdaSqrl")
        self.assertEqual(r4_death["nearestFloor"], "Roof")


if __name__ == "__main__":
    unittest.main()
