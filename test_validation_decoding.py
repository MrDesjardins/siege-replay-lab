"""Decoder cases behind build 10079330 validation failures, on synthetic data."""

import collections
import os
from pathlib import Path
import struct
import tempfile
import time
import unittest

import decode_diagnostics
import native_tracks
from research.native import extract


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


class Bodies(unittest.TestCase):
    def test_shells_alternate_in_one_track(self):
        extras = extract.new_extras([7])
        extras["shell_owners"] = {1: 7, 2: 7}
        extras["poses"][1] = samples(0, 100) + samples(2000, 100)
        extras["poses"][2] = samples(1000, 50, x=20.0)
        extras["yaws"][2] = {1000: (1.0, "b803", "body")}
        extras["deaths"][2, extract.SHELL_DEATH_TYPE] = 2100
        poses, yaws = {}, collections.defaultdict(dict)
        owned = extract.merge_shells(extras, {7: "s"}, poses, yaws, collections.defaultdict(dict))
        self.assertEqual(owned, {1: "s"})
        ticks = [row[0] for row in poses[1]]
        self.assertEqual(ticks, sorted(ticks))
        self.assertEqual(len(ticks), 250)
        self.assertIn(1000, yaws[1])
        self.assertEqual(extras["deaths"][1, extract.SHELL_DEATH_TYPE], 2100)
        # A switch of shell is a gap: nothing is filled or interpolated across it.
        track = extract.fill_still(extract.merge_poses(poses[1], extract.PAWN_PREF), 200.0)
        seconds = [(t / 200.0, x, y, z) for t, x, y, z, *_ in track]
        self.assertIsNone(extract.interp_pos(seconds, 2.5, max_gap=extract.MAX_GAP_SECONDS))

    def test_quick_shell_switch_keeps_a_gap(self):
        extras = extract.new_extras([7])
        extras["shell_owners"] = {1: 7, 2: 7}
        extras["poses"][1] = samples(0, 100)
        extras["poses"][2] = samples(150, 300, x=12.0)  # 51 ticks later, 12 m away
        poses = {}
        owned = extract.merge_shells(extras, {7: "s"}, poses, collections.defaultdict(dict),
                                     collections.defaultdict(dict), gap_ticks=300)
        ticks = [row[0] for row in poses[next(iter(owned))]]
        self.assertEqual(ticks[99:101], [99, 400])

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
    def test_pawn_that_stops_at_the_death_passes(self):
        self.assertTrue(extract.death_stop_ok(100.5, 100.0))

    def test_still_victim_needs_its_own_death_record(self):
        self.assertFalse(extract.death_stop_ok(75.0, 100.0))
        self.assertTrue(extract.death_stop_ok(75.0, 100.0, 100.3))

    def test_wrong_pawn_still_fails(self):
        # A live player's track moves on, whatever death record is offered.
        self.assertFalse(extract.death_stop_ok(130.0, 100.0))
        self.assertFalse(extract.death_stop_ok(130.0, 100.0, 100.0))
        # A player who died at another time.
        self.assertFalse(extract.death_stop_ok(60.0, 100.0, 60.2))
        self.assertFalse(extract.death_stop_ok(None, 100.0, 100.0))

    def test_failed_victim_still_fails_the_round_check(self):
        record = {"events": [{"type": "kill"}],
                  "validation": {"deathsWithin2s": 0.9, "pawnsMapped": 10}}
        checks = {c["name"]: c["pass"] for c in native_tracks.validate_round(record)["checks"]}
        self.assertFalse(checks["victims_stop_within_2s"])


class ShellScan(unittest.TestCase):
    def record(self, handle, typ, payload):
        body = extract.REC_MAGIC + bytes.fromhex(typ) + payload
        return struct.pack("<III", handle, 0, len(body)) + body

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
        self.assertIn((3, extract.SHELL_DEATH_TYPE), extras["deaths"])
        self.assertFalse(poses)  # corpse and shell records stay out of pawn poses


if __name__ == "__main__":
    unittest.main()
