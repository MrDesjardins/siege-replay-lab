"""Synthetic and optional local-replay tests for the weapon ammunition decoder."""

import os
import struct
from pathlib import Path
import tempfile
import unittest
from unittest import mock

from research.native import extract, player_health, weapon_ammo

UUID_A = "11111111-1111-1111-1111-111111111111"
UUID_B = "22222222-2222-2222-2222-222222222222"
WEAPON_REF = 0xF0AAA001
WEAPON_EID = 0xF029AB4D
LOCAL_REC = Path(os.environ.get("SRL_AMMO_REC", "")) if os.environ.get("SRL_AMMO_REC") else None


def property_record(ref, tag, value):
    return (b"\x23" + struct.pack("<I", ref) + bytes(4) + tag
            + struct.pack("<I", value))


def ammo_record(entity, value):
    return property_record(entity, weapon_ammo.AMMO_TAG, value)


def hp_record(ref, value):
    return property_record(ref, player_health.CURRENT_TAG, value)


def init_block(entity, kind=0x1A):
    body = bytes.fromhex("5f85cc85") + bytes([kind]) + bytes(4)
    if kind == 0x1A:
        return body + struct.pack("<I", entity)
    return body + bytes(3) + struct.pack("<I", entity)


class AmmoRecordTests(unittest.TestCase):
    def test_parses_only_owned_ammo_property_records(self):
        stream = b"xx" + ammo_record(WEAPON_EID, 17) + b"yy"
        self.assertEqual(list(weapon_ammo.ammo_records(stream)),
                         [(2, WEAPON_EID, 17)])
        unowned = property_record(0x12345678, weapon_ammo.AMMO_TAG, 9)
        self.assertEqual(list(weapon_ammo.ammo_records(unowned)), [])


class OwnerJoinTests(unittest.TestCase):
    def build(self, blocks):
        prefix = b""
        for offset, (state_ref, uuid, refs) in enumerate(blocks):
            block = hp_record(state_ref, 100) + player_health.BASELINE_COMPANION
            block += player_health.PROFILE_TAG + uuid.encode("ascii") + b"\x00"
            for ref in refs:
                block += struct.pack("<I", ref) + b"\x00"
            prefix += block
        init = init_block(WEAPON_EID)
        init_at = len(prefix)
        stream = prefix + init + ammo_record(WEAPON_EID, 12)
        snapshot_start = len(prefix) + len(init)
        frames = [(snapshot_start, 100, 0)]
        players = [{"profileID": UUID_A, "username": "A"},
                   {"profileID": UUID_B, "username": "B"}]
        return stream, frames, players

    def test_unique_prefix_ref_names_the_weapon(self):
        # Persistent ref 20 bytes before the init block, inside A's prefix block.
        stream, frames, players = self.build(
            [(0x10000001, UUID_A, [WEAPON_REF])])
        owners = weapon_ammo.owner_map(stream, frames, players, {WEAPON_EID})
        self.assertEqual(owners[WEAPON_EID]["player"], "A")
        self.assertEqual(owners[WEAPON_EID]["basis"], "prefix-ref inferred")

    def test_ambiguous_ref_stays_unknown(self):
        stream, frames, players = self.build(
            [(0x10000001, UUID_A, [WEAPON_REF]), (0x10000002, UUID_B, [WEAPON_REF])])
        owners = weapon_ammo.owner_map(stream, frames, players, {WEAPON_EID})
        self.assertNotIn(WEAPON_EID, owners)


class TimingTests(unittest.TestCase):
    def test_clock_anchor_basis_when_no_timer_group(self):
        stream = b"\x00" * 8 + ammo_record(WEAPON_EID, 5)
        frames = [(0, 100, 0)]
        with (mock.patch.object(player_health, "countdown_pairs", return_value=[]),
              mock.patch.object(player_health, "timer_groups", return_value=[]),
              mock.patch.object(extract, "tick_at_offset", return_value=500)):
            rows = list(weapon_ammo.timed_rows(stream, frames,
                                               time_for_tick=lambda tick: tick / 10,
                                               anchors=[(0, 0, 0)]))
        self.assertEqual(len(rows), 1)
        self.assertEqual(rows[0]["timeBasis"], "clock_anchor")
        self.assertEqual(rows[0]["t"], 50.0)

    def test_group_tick_basis_for_an_observation_in_a_group(self):
        record = ammo_record(WEAPON_EID, 5)
        prefix = b"\x00" * 20
        offset = len(prefix)
        stream = prefix + record + b"\x00" * 40
        frames = [(0, 42, 0)]
        group = (offset - 60, offset + 40, offset - 30, 42, 42, 1000)
        with (mock.patch.object(player_health, "countdown_pairs", return_value=[(0, 5, 10)]),
              mock.patch.object(player_health, "timer_groups", return_value=[group])):
            rows = list(weapon_ammo.timed_rows(stream, frames,
                                               time_for_tick=lambda tick: tick / 10,
                                               anchors=[(0, 0, 0)]))
        self.assertEqual(rows[0]["timeBasis"], "group_tick")
        self.assertEqual(rows[0]["tick"], 42)


class SeriesTests(unittest.TestCase):
    def test_decrements_are_shots_and_upward_jumps_are_reloads(self):
        rows = [
            {"offset": 0, "entity": WEAPON_EID, "value": 20, "t": 1.0, "tick": 10, "timeBasis": "group_tick"},
            {"offset": 1, "entity": WEAPON_EID, "value": 19, "t": 2.0, "tick": 20, "timeBasis": "group_tick"},
            {"offset": 2, "entity": WEAPON_EID, "value": 18, "t": 3.0, "tick": 30, "timeBasis": "group_tick"},
            {"offset": 3, "entity": WEAPON_EID, "value": 30, "t": 4.0, "tick": 40, "timeBasis": "group_tick"},
        ]
        weapon = weapon_ammo.series_from_rows(rows)[0]
        self.assertEqual([shot["rounds"] for shot in weapon["shots"]], [1, 1])
        self.assertEqual(weapon["reloads"], [{"t": 4.0, "from": 18, "to": 30}])
        self.assertEqual(weapon["samples"][0]["timeBasis"], "group_tick")


class KillSummaryTests(unittest.TestCase):
    def weapon(self, entity, owner, samples, shots, reloads):
        return {"entity": entity, "owner": owner,
                "ownerBasis": "prefix-ref inferred" if owner else None,
                "samples": samples, "shots": shots, "reloads": reloads}

    def test_killer_and_victim_summary_with_reload(self):
        killer = self.weapon(
            "f0000001", "Killer",
            [{"t": 17.0, "value": 20}, {"t": 19.5, "value": 12}],
            [{"t": 18.5, "rounds": 3}, {"t": 19.0, "rounds": 2}, {"t": 19.5, "rounds": 3}],
            [{"t": 22.0, "from": 12, "to": 30}])
        victim = self.weapon(
            "f0000002", "Victim",
            [{"t": 19.9, "value": 2}], [],
            [{"t": 21.0, "from": 2, "to": 20}])
        rows = weapon_ammo.kill_summaries(
            [{"feedIndex": 7, "killer": "Killer", "victim": "Victim", "t": 20.0}],
            [killer, victim])
        row = rows[0]
        self.assertEqual(row["killerShotsBefore"], 3)
        self.assertEqual(row["killerRoundsBefore"], 8)
        self.assertEqual(row["killerMagAtKill"], 12)
        self.assertTrue(row["killerReloadedAfter"])
        self.assertEqual(row["victimMagAtDeath"], 2)
        self.assertIs(row["victimMidReload"], True)
        self.assertEqual(row["feedIndex"], 7)

    def test_unknown_owner_keeps_null_fields_and_a_reason(self):
        rows = weapon_ammo.kill_summaries(
            [{"feedIndex": 1, "killer": "Killer", "victim": "Victim", "t": 20.0}],
            [self.weapon("f0000001", None, [{"t": 19.0, "value": 5}], [], [])])
        self.assertFalse(rows[0]["killerKnown"])
        self.assertIsNone(rows[0]["killerMagAtKill"])
        self.assertEqual(rows[0]["reason"], "killer weapon owner not resolved")

    def test_untimed_kill_stays_unknown(self):
        row = weapon_ammo.kill_summaries(
            [{"feedIndex": 2, "killer": "K", "victim": "V", "t": None}], [])[0]
        self.assertFalse(row["known"])
        self.assertIsNone(row["t"])
        self.assertEqual(row["reason"], "no verified round time")


@unittest.skipUnless(LOCAL_REC and LOCAL_REC.is_file(), "set SRL_AMMO_REC to a local .rec to decode")
class LocalReplayTest(unittest.TestCase):
    def test_decodes_our_own_weapon_with_a_bracketed_clock(self):
        stream = extract.load_stream(LOCAL_REC)
        frames = extract.find_frames(stream)
        anchors = extract.parse_anchors(stream)
        self.assertTrue(frames)
        self.assertGreaterEqual(len(anchors), 4)
        fit = extract.clock_fit(anchors)
        raw = {"codeVersion": weapon_ammo.BUILD, "players": []}
        ammo = weapon_ammo.tracks(stream, frames, raw,
                                  time_for_tick=lambda tick: fit["a"] * tick + fit["b"],
                                  anchors=anchors)
        self.assertTrue(ammo["weapons"])
        self.assertTrue(any(weapon["shots"] for weapon in ammo["weapons"]))


if __name__ == "__main__":
    unittest.main()
