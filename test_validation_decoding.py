"""Decoder cases behind build 10079330 validation failures, on synthetic data."""

import collections
import math
import os
from pathlib import Path
import struct
import tempfile
import time
import unittest
from unittest import mock

import coaching
import decode_diagnostics
import native_tracks
from research.native import extract, pose_probe


class SplitFrame(unittest.TestCase):
    def read(self, data):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "round.rec"
            path.write_bytes(data)
            return extract.load_stream(path), decode_diagnostics.load_bounded(path, time.monotonic() + 60)

    @unittest.skipIf(extract.zstandard is None, "zstandard missing")
    def test_frame_cut_by_a_chance_magic_is_joined(self):
        compress = extract.zstandard.ZstdCompressor().compress
        # Random bytes are stored raw, so the magic appears inside the frame.
        payload = os.urandom(3000) + extract.ZSTD_MAGIC + os.urandom(3000)
        data = compress(b"before") + compress(payload) + compress(b"after")
        self.assertGreater(data.count(extract.ZSTD_MAGIC), 3)
        stream, (bounded, _) = self.read(data)
        self.assertEqual(stream, b"before" + payload + b"after")
        self.assertEqual(bounded, stream)

    @unittest.skipIf(extract.zstandard is None, "zstandard missing")
    def test_truncated_frame_does_not_swallow_the_next(self):
        compress = extract.zstandard.ZstdCompressor().compress
        cut = compress(os.urandom(4000))[:2000]
        stream, (bounded, _) = self.read(cut + compress(b"after"))
        self.assertTrue(stream.endswith(b"after"))
        self.assertEqual(bounded, stream)

    @unittest.skipIf(extract.zstandard is None, "zstandard missing")
    def test_tagged_frame_is_never_joined_onto_a_truncated_one(self):
        # Without the chunk header rule the truncated block takes the start of
        # the next frame as its own bytes and the join reaches end of frame.
        compress = extract.zstandard.ZstdCompressor().compress
        header = extract.CHUNK_TAG + bytes(8)
        cut, payload = compress(os.urandom(50000))[:-1000], os.urandom(50000)
        stream, (bounded, _) = self.read(header + cut + header + compress(payload))
        self.assertTrue(stream.endswith(payload))
        self.assertEqual(bounded, stream)


def block(profile, pid):
    return profile.encode() + b"\x00" * 120 + extract.PLAYER_ID_TAG + struct.pack("<Q", pid) + b"\x00" * 20


class HeaderPlayerIds(unittest.TestCase):
    PLAYERS = [{"username": "a", "profileID": "aaaa-1", "id": 11},
               {"username": "b", "profileID": "bbbb-2", "id": 999},
               {"username": "c", "profileID": "cccc-3", "id": 999}]

    def ids(self, prefix, players=PLAYERS):
        stream = prefix + b"frames"
        return extract.header_player_ids(stream, [(len(prefix), 1, 0)], players)

    def test_each_block_gives_its_own_id(self):
        prefix = block("aaaa-1", 11) + block("bbbb-2", 22) + block("cccc-3", 33)
        self.assertEqual(self.ids(prefix), {"a": 11, "b": 22, "c": 33})

    def test_id_is_not_borrowed_from_the_next_block(self):
        prefix = b"aaaa-1" + b"\x00" * 40 + block("bbbb-2", 22)
        self.assertEqual(self.ids(prefix), {"b": 22})

    def test_unchecked_build_keeps_parser_ids(self):
        prefix = block("aaaa-1", 11) + block("bbbb-2", 22) + block("cccc-3", 33)
        stream, frames = prefix + b"frames", [(len(prefix), 1, 0)]
        raw = {"codeVersion": 10079330, "players": self.PLAYERS}
        self.assertEqual([p["id"] for p in extract.with_header_ids(stream, frames, raw)["players"]],
                         [11, 22, 33])
        older = {**raw, "codeVersion": 10050079}
        self.assertIs(extract.with_header_ids(stream, frames, older), older)

    def test_misread_blocks_give_nothing(self):
        # Player b's block holds player a's header id.
        self.assertEqual(self.ids(block("aaaa-1", 11) + block("bbbb-2", 11)), {})


def samples(start, count, x=0.0):
    return [(start + i, x, 0.0, 0.0, "b803") for i in range(count)]


def merge(extras):
    poses, yaws = {}, collections.defaultdict(dict)
    owned, cuts, unmerged = extract.merge_shells(extras, {7: "s"}, poses, yaws, collections.defaultdict(dict))
    return owned, cuts, unmerged, poses, yaws


def two_shells(first, second):
    extras = extract.new_extras([7])
    extras["shell_owners"] = {1: 7, 2: 7}
    extras["poses"][1], extras["poses"][2] = first, second
    extras["bodies"] = {1, 2}
    return extras


class Shells(unittest.TestCase):
    TPS = 100.0

    def switch_after_one_second(self):
        # Shell 1 stands for a second facing 0; 1.01 s later shell 2, 12 m away,
        # moves for half a second facing 90 degrees and then stands.
        extras = two_shells(samples(0, 100), [(200 + i, 12 + i / 50, 0.0, 0.0, "b803") for i in range(51)])
        extras["yaws"][1] = {t: (0.0, "b803", "body") for t in (*range(100), 230)}
        extras["yaws"][2] = {t: (math.pi / 2, "b803", "body") for t in (50, *range(200, 251))}
        owned, cuts, _, poses, yaws = merge(extras)
        handle = next(iter(owned))
        cut_times = [tick / self.TPS for tick in cuts[handle]]
        track = extract.merge_poses(poses[handle], extract.PAWN_PREF)
        recorded = [(p[0] / self.TPS, *p[1:4]) for p in track]
        facing = [(t / self.TPS, *value) for t, value in sorted(yaws[handle].items())]
        return track, cuts[handle], cut_times, facing, extract.switch_breaks(recorded, cut_times), yaws[handle]

    def seconds(self, rows):
        return [(row[0] / self.TPS, *row[1:]) for row in rows]

    def check(self, rows, cut):
        self.assertTrue(all(row[1] == 0 for row in rows if row[0] < cut), "another shell before the switch")
        self.assertTrue(all(row[1] >= 12 for row in rows if row[0] >= cut), "a position between the two shells")
        self.assertTrue(all(row[4] in (0, None) for row in rows if row[0] < cut))
        self.assertTrue(all(row[4] in (90, None) for row in rows if row[0] >= cut))

    def test_yaw_comes_from_the_shell_being_played(self):
        yaws = self.switch_after_one_second()[5]
        self.assertNotIn(50, {t for t, value in yaws.items() if value[0]})  # idle shell 2
        self.assertNotIn(230, {t for t, value in yaws.items() if not value[0]})  # idle shell 1

    def test_full_rate_keeps_both_shells_and_adds_nothing_between(self):
        track, cuts, cut_times, facing, breaks, _ = self.switch_after_one_second()
        filled = extract.fill_runs(track, cuts, self.TPS)
        rows = extract.full_rate_runs(self.seconds(filled), facing, cut_times, {})
        self.check(rows, cut_times[0])
        self.assertEqual(sum(row[1] >= 12 for row in rows), 51)
        self.assertEqual([row for row in rows if 0.99 < row[0] < 2.0], [])
        self.assertEqual(breaks, [(0.99, 2.0)])
        self.assertTrue(extract.in_break(breaks, 1.5))
        self.assertFalse(extract.in_break(breaks, 2.0))

    def test_five_hz_holds_the_old_shell_up_to_the_switch(self):
        track, cuts, cut_times, facing, _, _ = self.switch_after_one_second()
        filled = extract.fill_runs(track, cuts, self.TPS, hold_after=extract.MAX_GAP_SECONDS)
        held = [row for row in filled if 99 < row[0] < 200]
        self.assertTrue(held)
        self.assertTrue(all(row[4] == extract.HELD and row[1] == 0 for row in held))
        flat = extract.hold_until(self.seconds(filled), 8.0)
        rows = extract.downsample_runs(flat, facing, cut_times, 0.2, True)
        self.check(rows, cut_times[0])
        self.assertEqual([row[0] for row in rows], sorted({row[0] for row in rows}))
        self.assertTrue(any(2.0 <= row[0] <= 2.5 and row[1] > 12 for row in rows))
        self.assertGreaterEqual(rows[-1][0], 7.8)

    def test_a_shot_after_a_switch_takes_nothing_from_the_old_shell(self):
        # The new shell's first pose is at 2 s; only the old one has a fresh heading and pitch.
        track = [(t, 0.0, 0.0, 0.0) for t in (1.9, 1.99)] + [(t, 9.0, 0.0, 0.0) for t in (2.0, 2.1)]
        ammo = {"weapons": [{"owner": "s", "ownerBasis": "id",
                             "shots": [{"tick": 205, "fromT": 1.0, "timeBasis": "group_tick", "rounds": 1}]}]}
        args = {"s": track}, ammo, lambda tick: tick / self.TPS
        looking = {"s": [(1.99, 1.0, "b803", "body")]}, {"s": [(1.99, 30.0)]}
        mixed = extract.shot_positions(*args, *looking)[0]
        self.assertIsNotNone(mixed["heading"])
        cut = extract.shot_positions(*args, *looking, {"s": [2.0]})[0]
        self.assertEqual((cut["x"], cut["heading"], cut["pitch"]), (9.0, None, None))

    def test_yaw_inside_a_short_switch_is_not_given_a_position(self):
        poses = [(t, 0.0, 0.0, 0.0) for t in (0, 10, 40, 50)]
        args = poses, {25: (0.0, "b803", "body")}, {}, lambda tick: tick / self.TPS
        self.assertIsNone(extract.rotation_only(*args))
        entry = extract.rotation_only(*args, breaks=[(0.1, 0.4)])
        self.assertEqual([row[-1] for row in entry["rows"]], ["pose_gap"])

    def test_a_shared_tick_stays_with_the_shell_being_played(self):
        rows = [(1, (0, 0.0)), (1, (1, 0.0)), (2, (1, 9.0)), (1, (2, 0.0)), (2, (3, 9.0))]
        kept, runs = extract.shell_switches(rows)
        self.assertEqual(kept, [(0, 0.0), (1, 0.0), (2, 0.0), (3, 9.0)])
        self.assertEqual(runs, [(0, 1), (3, 2)])

    def test_only_the_last_played_shell_offers_a_death_record(self):
        extras = two_shells(samples(0, 300), samples(1000, 50, x=20.0))
        extras["deaths"][1, extract.SHELL_DEATH_TYPE] = 500, (0.0, 0.0, 0.0)
        owned = merge(extras)[0]
        self.assertEqual(owned, {1: "s"})
        self.assertNotIn((1, extract.SHELL_DEATH_TYPE), extras["deaths"])
        extras["deaths"][2, extract.SHELL_DEATH_TYPE] = 1100, (20.0, 0.0, 0.0)
        merge(extras)
        self.assertEqual(extras["deaths"][1, extract.SHELL_DEATH_TYPE], (1100, (20.0, 0.0, 0.0)))

    def test_records_that_are_not_two_shells_are_left_unmapped(self):
        no_body = two_shells(samples(0, 100), samples(200, 50))
        no_body["bodies"] = set()
        three = two_shells(samples(0, 100), samples(200, 50))
        three["shell_owners"][3], three["poses"][3] = 7, samples(400, 20)
        for extras in (no_body, three):
            owned, _, unmerged, poses, _ = merge(extras)
            self.assertEqual((owned, unmerged, poses), ({}, {"s"}, {}))
        # A shell player with no shell records at all (her id unread, say).
        self.assertEqual(extract.merge_shells(extract.new_extras(), {}, {}, {}, {}, ["s"]), ({}, {}, {"s"}))
        players = [{"username": "a"}, {"username": "s"}]
        votes = {10: collections.Counter({5: 1}), 11: collections.Counter({7: 1})}
        names = {5: "a", 7: "s"}
        self.assertEqual(extract.map_bodies([10, 11], votes, names, players, {}, {"s"}), {10: "a"})


    def test_an_unmerged_players_own_pawn_is_not_handed_to_another(self):
        players = [{"username": name} for name in ("a", "b", "s")]
        names = {5: "a", 7: "s"}  # b's id was never read
        votes = {10: collections.Counter({5: 2}), 11: collections.Counter({7: 2, 5: 1})}
        self.assertEqual(extract.map_bodies([10, 11], votes, names, players, {}, {"s"}), {10: "a"})
        # A pawn that names nobody can still be placed by elimination.
        votes[11] = collections.Counter()
        self.assertEqual(extract.map_bodies([10, 11], votes, names, players, {}, {"s"}), {10: "a", 11: "b"})

    def test_no_position_is_given_between_two_shells(self):
        track, breaks = [(1.0, 0.0, 0.0, 0.0), (2.0, 10.0, 0.0, 0.0)], [(1.0, 2.0)]
        self.assertEqual(extract.position_at(track, [], 1.5), (5.0, 0.0, 0.0))
        self.assertIsNone(extract.position_at(track, breaks, 1.5))
        self.assertEqual(extract.position_at(track, breaks, 2.0), (10.0, 0.0, 0.0))


class SwitchInRoundPayload(unittest.TestCase):
    """A decoded round with two shells, read by coaching."""

    TPS = 250.0

    def record(self, handle, typ, payload):
        body = extract.REC_MAGIC + bytes.fromhex(typ) + payload
        return struct.pack("<III", handle, 0, len(body)) + body

    def decode(self, full):
        parts, frames, offset = [], [], 0
        owner = bytes(150) + struct.pack("<Q", 7)
        # Shell 1 stands at x=0 for 2 s; 0.08 s later shell 2 stands 16 m away.
        for index, tick in enumerate(range(0, 1001, 20)):
            handle, x = (1, 0.0) if tick <= 500 else (2, 16.0)
            body = self.record(handle, "dc03", struct.pack("<3f", x, 1.0, 2.0) + bytes(40))
            if index == 0:
                body = self.record(1, "1e01", owner) + self.record(2, "1e01", owner) + body
            segment = bytes(14) + body
            frames.append((offset, tick, len(segment) - 12))
            parts.append(segment)
            offset += len(segment)
        anchors = [(0, 0, 45), (0, 11250, 0), (0, 11500, 179), (0, 30000, 105)]
        clock = {"a": 1 / self.TPS, "b": 0.0, "tps": self.TPS, "anchors": anchors,
                 "phase": ["prep", "prep", "action", "action"], "reset": None}
        raw = {"players": [{"id": 7, "username": "s", "teamIndex": 0, "operator": {"name": "Skopos"}}],
               "teams": [{}, {}], "codeVersion": 10079330, "matchFeedback": []}
        with (mock.patch.object(extract, "load_stream", return_value=b"".join(parts)),
              mock.patch.object(extract, "find_frames", return_value=frames),
              mock.patch.object(extract, "clock_fit", return_value=clock)):
            return extract.process_round(None, raw, 1, [], full=full)

    def test_payload_names_the_switch_and_coaching_measures_no_step_across_it(self):
        for full, at in ((False, 2.08), (True, 2.08)):
            with self.subTest(full=full):
                out = self.decode(full)
                self.assertEqual(out["shellSwitches"], {"s": [at]})
                rows = out["tracks"]["s"]
                self.assertIn(16.0, [row[1] for row in rows if row[0] == at])
                track = coaching.player_track(out, "s")
                self.assertEqual([p["t"] for p in track if p.get("newShell")], [at])
                metrics = coaching.track_metrics(track, [], None, 4.0)
                self.assertEqual(metrics["distanceM"], 0.0)
                self.assertGreater(coaching.track_metrics(rows, [], None, 4.0)["distanceM"], 15.9)


class CoachingAcrossASwitch(unittest.TestCase):
    FLOORS = [{"name": "1F", "zMin": 0, "zMax": 4}, {"name": "2F", "zMin": 4, "zMax": 8}]
    # One body walks on 1F until 1.0 s; the other is on 2F, 16 m away, from 1.07 s.
    RECORD = {"tracks": {"s": [[0.8, 0.0, 0.0, 2.0, 0.0], [1.0, 1.0, 0.0, 2.0, 0.0],
                               [1.07, 17.0, 0.0, 6.0, 0.0], [1.27, 18.0, 0.0, 6.0, 0.0]]},
              "shellSwitches": {"s": [1.07]}}

    def test_distance_speed_and_floor_changes_skip_the_switch(self):
        track = coaching.player_track(self.RECORD, "s")
        metrics = coaching.track_metrics(track, self.FLOORS, None, 2.0)
        self.assertEqual((metrics["distanceM"], metrics["coveredSeconds"]), (2.0, 0.4))
        self.assertEqual(metrics["floorTransitions"], [])
        self.assertEqual([run["floor"] for run in metrics["floorTimeline"]], ["1F", "2F"])
        self.assertIsNone(coaching.speed_at(track, 1.03))
        self.assertIsNotNone(coaching.speed_at(track, 0.9))
        unmarked = coaching.clean_track(self.RECORD["tracks"]["s"])
        self.assertEqual(len(coaching.floor_transitions(unmarked, self.FLOORS)), 1)
        self.assertEqual(coaching.track_metrics(unmarked, self.FLOORS, None, 2.0)["distanceM"], 18.49)

    def test_no_position_inside_the_switch(self):
        track = coaching.player_track(self.RECORD, "s")
        for read in (coaching.interp, coaching.interp_clamped):
            self.assertIsNone(read(track, 1.03, self.FLOORS))
            self.assertEqual(read(track, 1.07, self.FLOORS)["x"], 17.0)


class Bodies(unittest.TestCase):
    def test_gadgets_ignore_ids_that_several_players_share(self):
        players = [{"username": "a", "id": 5}, {"username": "b", "id": 9}, {"username": "c", "id": 9}]
        self.assertEqual(extract.gadget_player_ids(players, {9}), [(struct.pack("<Q", 5), "a")])

    def test_hologram_is_dropped_only_when_the_body_is_clear(self):
        votes = {1: collections.Counter({5: 1}), 2: collections.Counter({5: 1})}
        poses = {1: samples(0, 300), 2: samples(100, 50)}
        self.assertEqual(extract.holograms([1, 2], votes, {5: "iana"}, poses, ["iana"]), {2})
        self.assertEqual(extract.holograms([1, 2], votes, {5: "iana"}, poses, []), set())
        unclear = {1: samples(0, 50), 2: samples(100, 300)}
        self.assertEqual(extract.holograms([1, 2], votes, {5: "iana"}, unclear, ["iana"]), set())

    def test_elimination_counts_players_whose_ids_collide(self):
        votes = {1: collections.Counter({5: 1}), 2: collections.Counter()}
        # "b" and "c" share a parser id, so neither is a key: one pawn, two players.
        self.assertEqual(extract.map_handles([1, 2], votes, {5: "a"}, names=["a", "b", "c"]), {1: "a"})
        self.assertEqual(extract.map_handles([1, 2], votes, {5: "a"}, names=["a", "b"]), {1: "a", 2: "b"})
        # A recording alias lists one name twice; it is still one missing player.
        self.assertEqual(extract.map_handles([1, 2], votes, {5: "a", 8: "b", 9: "b"}), {1: "a", 2: "b"})


class DeathStop(unittest.TestCase):
    RECORD = 100.3, (5.0, 0.0, 0.0)

    def test_pawn_that_stops_at_the_death_passes(self):
        self.assertTrue(extract.death_stop_ok(100.5, 100.0))

    def test_still_victim_needs_its_own_death_record(self):
        self.assertFalse(extract.death_stop_ok(75.0, 100.0))
        self.assertTrue(extract.death_stop_ok(75.0, 100.0, self.RECORD, (5.0, 0.3, 0.0)))

    def test_track_with_its_ending_missing_fails(self):
        # The pawn walks 1 m/s and dies at 30 s; the last 20 s of poses are lost.
        path = [(float(t), float(t), 0.0, 0.0) for t in range(31)]
        record, death = (30.2, (30.0, 0.0, 0.0)), 30.0
        self.assertTrue(extract.death_stop_ok(path[-1][0], death, record, path[-1][1:4]))
        cut = path[:11]
        self.assertFalse(extract.death_stop_ok(cut[-1][0], death, record, cut[-1][1:4]))
        # Just past the distance limit, and without a position to compare.
        near = 30.0 - extract.DEATH_RECORD_MAX_MOVE_M - 0.01, 0.0, 0.0
        self.assertFalse(extract.death_stop_ok(10.0, death, record, near))
        self.assertFalse(extract.death_stop_ok(10.0, death, (30.2, None), (30.0, 0.0, 0.0)))
        self.assertFalse(extract.death_stop_ok(10.0, death, record, None))

    def test_wrong_pawn_still_fails(self):
        here = (5.0, 0.0, 0.0)
        # A live player's track moves on, whatever death record is offered.
        self.assertFalse(extract.death_stop_ok(130.0, 100.0))
        self.assertFalse(extract.death_stop_ok(130.0, 100.0, self.RECORD, here))
        # A player who died at another time.
        self.assertFalse(extract.death_stop_ok(60.0, 100.0, (60.2, here), here))
        self.assertFalse(extract.death_stop_ok(None, 100.0, self.RECORD, here))

    def test_failed_victim_still_fails_the_round_check(self):
        record = {"events": [{"type": "kill"}],
                  "validation": {"deathsWithin2s": 0.9, "pawnsMapped": 10}}
        checks = {c["name"]: c["pass"] for c in native_tracks.validate_round(record)["checks"]}
        self.assertFalse(checks["victims_stop_within_2s"])


class ShellScan(unittest.TestCase):
    def record(self, handle, typ, payload):
        body = extract.REC_MAGIC + bytes.fromhex(typ) + payload
        return struct.pack("<III", handle, 0, len(body)) + body

    def test_pose_inspector_names_nobody_from_a_shared_id(self):
        players = [{"id": 5, "username": "a"}, {"id": 9, "username": "b"}, {"id": 9, "username": "c"}]
        votes = {1: collections.Counter({9: 1}), 2: collections.Counter({5: 1})}
        rows = {1: samples(0, 3), 2: samples(0, 3)}
        scanned = [(0, 0, 0)], rows, {}, {}, {}, votes, {}, {}
        with (mock.patch.object(pose_probe, "_scan_poses", return_value=scanned),
              mock.patch.object(extract, "pawn_handles", return_value={1, 2})):
            actors = pose_probe.inspect(b"", build=None, players=players)["actors"]
        self.assertEqual([actor.get("name") for actor in actors], [None, "a"])

    def test_shell_poses_and_short_id_records_are_collected(self):
        pose = self.record(3, "dc03", struct.pack("<3f", 1.0, 2.0, 3.0) + bytes(40))
        owner = self.record(3, "1e01", bytes(150) + struct.pack("<Q", 7))
        death = self.record(3, extract.SHELL_DEATH_TYPE, struct.pack("<3f", 1.0, 2.0, 3.0))
        segment = bytes(14) + pose + owner + death
        stream, frames = segment, [(0, 40, len(segment) - 12)]
        extras = extract.new_extras([7])
        poses = extract.scan_records(stream, frames, extras=extras)[0]
        self.assertEqual(extras["shell_owners"], {3: 7})
        self.assertEqual(extras["poses"][3], [(40, 1.0, 2.0, 3.0, "b803")])
        self.assertEqual(extras["deaths"][3, extract.SHELL_DEATH_TYPE], (40, (1.0, 2.0, 3.0)))
        self.assertEqual(extras["bodies"], {3})
        self.assertFalse(poses)  # corpse and shell records stay out of pawn poses


if __name__ == "__main__":
    unittest.main()
