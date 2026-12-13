"""Synthetic and optional local-replay tests for the weapon ammunition decoder."""

import json
import os
import struct
import subprocess
from pathlib import Path
import unittest
from unittest import mock

from research.native import extract, player_health, weapon_ammo

UUID_A = "11111111-1111-1111-1111-111111111111"
UUID_B = "22222222-2222-2222-2222-222222222222"
WEAPON_REF = 0xF0AAA001
WEAPON_REF_B = 0xF0AAA002
WEAPON_EID = 0xF029AB4D
LOCAL_REC = Path(os.environ["SRL_AMMO_REC"]) if os.environ.get("SRL_AMMO_REC") else None
LOCAL_PARSER = Path(os.environ["SRL_AMMO_PARSER"]) if os.environ.get("SRL_AMMO_PARSER") else None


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
    return body + bytes(7) + struct.pack("<I", entity)


def profile_block(state_ref, uuid, refs=(), filler=0):
    block = hp_record(state_ref, 100) + player_health.BASELINE_COMPANION
    block += player_health.PROFILE_TAG + uuid.encode("ascii") + b"\x00"
    for ref in refs:
        block += struct.pack("<I", ref) + b"\x00"
    return block + bytes(filler)


def owner_stream(*, blocks, refs_at=None, kind=0x1A, entity=WEAPON_EID):
    """Owned stream with literal init bytes and near refs at exact -20/-27."""
    prefix = b"".join(profile_block(*block) for block in blocks)
    prefix += hp_record(0x20000000, 100) + bytes(80)
    stream = bytearray(prefix)
    init_at = len(stream)
    stream += init_block(entity, kind)
    for back, ref in (refs_at or {}).items():
        struct.pack_into("<I", stream, init_at - back, ref)
    stream += ammo_record(entity, 12)
    frames = [(len(stream), 100, 0)]
    players = [{"profileID": UUID_A, "username": "A"},
               {"profileID": UUID_B, "username": "B"}]
    return bytes(stream), frames, players


class AmmoRecordTests(unittest.TestCase):
    def test_parses_only_owned_ammo_property_records(self):
        stream = b"xx" + ammo_record(WEAPON_EID, 17) + b"yy"
        self.assertEqual(list(weapon_ammo.ammo_records(stream)),
                         [(2, WEAPON_EID, 17)])
        unowned = property_record(0x12345678, weapon_ammo.AMMO_TAG, 9)
        self.assertEqual(list(weapon_ammo.ammo_records(unowned)), [])

    def test_implausible_counter_is_unknown_not_a_value(self):
        stream = b"xx" + ammo_record(WEAPON_EID, 0xFFFFFFFF) + b"yy"
        self.assertEqual(list(weapon_ammo.ammo_records(stream)),
                         [(2, WEAPON_EID, None)])
        stream = b"xx" + ammo_record(WEAPON_EID, 251) + b"yy"
        self.assertEqual(list(weapon_ammo.ammo_records(stream)),
                         [(2, WEAPON_EID, None)])

    def test_truncated_trailing_field_is_ignored(self):
        stream = ammo_record(WEAPON_EID, 12) + b"\x22\x00\x00"
        self.assertEqual(weapon_ammo.update_fields(stream, 0), [])
        complete = (b"\x22" + struct.pack("<I", 0x29C80A40) + b"\x04"
                    + struct.pack("<I", 40))
        stream = ammo_record(WEAPON_EID, 12) + complete + b"\x22\x00"
        self.assertEqual(weapon_ammo.update_fields(stream, 0),
                         [(0x29C80A40, 40)])


class InitAndOwnerJoinTests(unittest.TestCase):
    def test_literal_init_layouts_read_the_entity_at_9_and_16(self):
        for kind in (0x1A, 0x22):
            block = init_block(WEAPON_EID, kind)
            expected = 9 if kind == 0x1A else 16
            self.assertEqual(struct.unpack_from("<I", block, expected)[0], WEAPON_EID)
            self.assertEqual(weapon_ammo.weapon_inits(block, {WEAPON_EID}),
                             {WEAPON_EID: 0})

    def test_unique_ref_at_minus_20_names_the_weapon(self):
        stream, frames, players = owner_stream(
            blocks=[(0x10000001, UUID_A, [WEAPON_REF])],
            refs_at={20: WEAPON_REF})
        owners = weapon_ammo.owner_map(stream, frames, players, {WEAPON_EID})
        self.assertEqual(owners[WEAPON_EID]["player"], "A")
        self.assertEqual(owners[WEAPON_EID]["distance"], 20)
        self.assertEqual(owners[WEAPON_EID]["basis"], "prefix-ref inferred")

    def test_unique_ref_at_minus_27_works_with_the_0x22_layout(self):
        stream, frames, players = owner_stream(
            blocks=[(0x10000001, UUID_A, [WEAPON_REF])],
            refs_at={27: WEAPON_REF}, kind=0x22)
        owners = weapon_ammo.owner_map(stream, frames, players, {WEAPON_EID})
        self.assertEqual(owners[WEAPON_EID]["player"], "A")
        self.assertEqual(owners[WEAPON_EID]["distance"], 27)

    def test_other_distances_are_not_an_owner_join(self):
        stream, frames, players = owner_stream(
            blocks=[(0x10000001, UUID_A, [WEAPON_REF])],
            refs_at={5: WEAPON_REF})
        owners = weapon_ammo.owner_map(stream, frames, players, {WEAPON_EID})
        self.assertNotIn(WEAPON_EID, owners)

    def test_conflicting_layouts_name_different_players_and_stay_unowned(self):
        stream, frames, players = owner_stream(
            blocks=[(0x10000001, UUID_A, [WEAPON_REF]),
                    (0x10000002, UUID_B, [WEAPON_REF_B])],
            refs_at={20: WEAPON_REF, 27: WEAPON_REF_B})
        owners = weapon_ammo.owner_map(stream, frames, players, {WEAPON_EID})
        self.assertNotIn(WEAPON_EID, owners)

    def test_ambiguous_ref_stays_unknown(self):
        stream, frames, players = owner_stream(
            blocks=[(0x10000001, UUID_A, [WEAPON_REF]),
                    (0x10000002, UUID_B, [WEAPON_REF])],
            refs_at={20: WEAPON_REF})
        owners = weapon_ammo.owner_map(stream, frames, players, {WEAPON_EID})
        self.assertNotIn(WEAPON_EID, owners)

    def test_ambiguous_offset_poisons_an_otherwise_unique_offset(self):
        # -20 is ambiguous (A and B) and -27 alone names A. The union across
        # supported offsets is {A, B}, so the weapon is unowned; a single
        # offset must not overrule another supported offset.
        stream, frames, players = owner_stream(
            blocks=[(0x10000001, UUID_A, [WEAPON_REF, WEAPON_REF_B]),
                    (0x10000002, UUID_B, [WEAPON_REF])],
            refs_at={20: WEAPON_REF, 27: WEAPON_REF_B})
        owners = weapon_ammo.owner_map(stream, frames, players, {WEAPON_EID})
        self.assertNotIn(WEAPON_EID, owners)


class TimingTests(unittest.TestCase):
    def test_clock_anchor_requires_an_in_span_offset(self):
        stream = b"\x00" * 500 + ammo_record(WEAPON_EID, 5)
        frames = [(0, 100, 0)]
        anchors = [(0, 100, 225), (100, 200, 200)]
        rows = list(weapon_ammo.timed_rows(
            stream, frames, time_for_tick=lambda tick: tick / 10, anchors=anchors))
        self.assertEqual(len(rows), 1)
        self.assertIsNone(rows[0]["t"])
        self.assertIsNone(rows[0]["timeBasis"])

    def test_group_tick_uses_real_timer_group_bounds(self):
        timer_ref = 0xF0BB0001
        clock = property_record(timer_ref, extract.CLOCK_MAGIC, 120)
        clock += b"\x22" + player_health.MILLISECONDS_TAG + struct.pack("<I", 120000)
        size = 64
        group = bytearray(size)
        group[0] = 0x04
        group[5] = 0x18
        group[14:18] = bytes.fromhex("17 84 e4 09")
        timer = property_record(timer_ref, player_health.MILLISECONDS_TAG, 120000)
        group[22:40] = timer
        ammo_at = 40
        group[ammo_at:ammo_at + 18] = ammo_record(WEAPON_EID, 5)
        stream = bytearray(50)
        stream += clock
        stream += b"\x00" * (100 - len(stream))
        stream += struct.pack("<III", 42, size, 0)
        stream += group
        frames = [(0, 42, 0)]
        rows = list(weapon_ammo.timed_rows(
            bytes(stream), frames, time_for_tick=lambda tick: tick / 10))
        self.assertEqual(len(rows), 1)
        self.assertEqual(rows[0]["timeBasis"], "group_tick")
        self.assertEqual(rows[0]["tick"], 42)
        self.assertEqual(rows[0]["t"], 4.2)

    def _group_stream(self, ammo_at):
        timer_ref = 0xF0BB0001
        clock = property_record(timer_ref, extract.CLOCK_MAGIC, 120)
        clock += b"\x22" + player_health.MILLISECONDS_TAG + struct.pack("<I", 120000)
        size = 64
        group = bytearray(size)
        group[0] = 0x04
        group[5] = 0x18
        group[14:18] = bytes.fromhex("17 84 e4 09")
        timer = property_record(timer_ref, player_health.MILLISECONDS_TAG, 120000)
        group[22:40] = timer
        stream = bytearray(50)
        stream += clock
        stream += b"\x00" * (100 - len(stream))
        stream += struct.pack("<III", 42, size, 0)
        stream += group
        record = ammo_record(WEAPON_EID, 5)
        if len(stream) < ammo_at + len(record):
            stream += bytes(ammo_at + len(record) - len(stream))
        stream[ammo_at:ammo_at + len(record)] = record
        return bytes(stream)

    def test_record_at_the_exclusive_group_end_is_not_group_timed(self):
        rows = list(weapon_ammo.timed_rows(
            self._group_stream(176), [(0, 42, 0)], time_for_tick=lambda tick: tick / 10))
        self.assertEqual(len(rows), 1)
        self.assertIsNone(rows[0]["tick"])
        self.assertIsNone(rows[0]["timeBasis"])

    def test_record_straddling_the_group_end_is_not_group_timed(self):
        rows = list(weapon_ammo.timed_rows(
            self._group_stream(170), [(0, 42, 0)], time_for_tick=lambda tick: tick / 10))
        self.assertEqual(len(rows), 1)
        self.assertIsNone(rows[0]["tick"])
        self.assertIsNone(rows[0]["timeBasis"])

    def test_post_plant_elapsed_stays_timed(self):
        stream = b"\x00" * 500 + ammo_record(WEAPON_EID, 5)
        rows = list(weapon_ammo.timed_rows(
            stream, [(0, 100, 0)], time_for_tick=lambda tick: 240.0,
            anchors=[(0, 100, 225), (600, 200, 200)]))
        self.assertEqual(rows[0]["t"], 240.0)

    def test_elapsed_outside_the_round_is_untimed(self):
        for value in (-398.759, 400.0):
            stream = b"\x00" * 500 + ammo_record(WEAPON_EID, 5)
            frames = [(0, 100, 0)]
            anchors = [(0, 100, 225), (600, 200, 200)]
            rows = list(weapon_ammo.timed_rows(
                stream, frames, time_for_tick=lambda tick: value, anchors=anchors))
            self.assertEqual(len(rows), 1)
            self.assertIsNone(rows[0]["t"])
            self.assertIsNone(rows[0]["timeBasis"])


class SeriesTests(unittest.TestCase):
    def test_byte_order_prevents_a_fake_reload(self):
        rows = [
            {"offset": 0, "entity": WEAPON_EID, "value": 22, "t": 21.0, "tick": 1, "timeBasis": "group_tick"},
            {"offset": 1, "entity": WEAPON_EID, "value": 21, "t": 20.0, "tick": 2, "timeBasis": "group_tick"},
            {"offset": 2, "entity": WEAPON_EID, "value": 20, "t": 22.0, "tick": 3, "timeBasis": "group_tick"},
            {"offset": 3, "entity": WEAPON_EID, "value": 19, "t": 19.0, "tick": 4, "timeBasis": "group_tick"},
        ]
        weapon = weapon_ammo.series_from_rows(rows)[0]
        self.assertEqual(weapon["reloads"], [])
        self.assertEqual(weapon["shotCount"], 3)
        self.assertEqual([shot["rounds"] for shot in weapon["shots"]], [1, 1, 1])
        self.assertTrue(any(shot["t"] is None for shot in weapon["shots"]))
        self.assertEqual([sample["t"] for sample in weapon["samples"]], [21.0, 22.0])

    def test_multi_field_drop_with_unchanged_total_is_a_transfer(self):
        rows = [
            {"offset": 0, "entity": WEAPON_EID, "value": 22, "t": 1.0, "tick": 1,
             "timeBasis": "group_tick", "fields": [(0x29C80A40, 89)]},
            {"offset": 1, "entity": WEAPON_EID, "value": 1, "t": 2.0, "tick": 2,
             "timeBasis": "group_tick",
             "fields": [(0x3E6D5B6D, 88), (0x29C80A40, 89)]},
            {"offset": 2, "entity": WEAPON_EID, "value": 41, "t": 3.0, "tick": 3,
             "timeBasis": "group_tick",
             "fields": [(0x3E6D5B6D, 48), (0x29C80A40, 89)]},
        ]
        weapon = weapon_ammo.series_from_rows(rows)[0]
        self.assertEqual(weapon["shots"], [])
        self.assertEqual(weapon["transferCount"], 1)
        self.assertEqual(weapon["transfers"][0]["from"], 22)
        self.assertEqual(weapon["transfers"][0]["to"], 1)
        self.assertEqual([reload["to"] for reload in weapon["reloads"]], [41])
        self.assertTrue(weapon["samples"][1]["transferState"])

    def test_invalid_reading_breaks_the_drop_chain(self):
        rows = [
            {"offset": 0, "entity": WEAPON_EID, "value": 20, "t": 1.0, "tick": 1, "timeBasis": "group_tick"},
            {"offset": 1, "entity": WEAPON_EID, "value": None, "t": 1.5, "tick": 2, "timeBasis": "group_tick"},
            {"offset": 2, "entity": WEAPON_EID, "value": 2, "t": 2.0, "tick": 3, "timeBasis": "group_tick"},
        ]
        weapon = weapon_ammo.series_from_rows(rows)[0]
        self.assertEqual(weapon["shotCount"], 0)
        self.assertIn(1, weapon["unsupported"])

    def test_untimed_reading_breaks_the_drop_chain(self):
        rows = [
            {"offset": 0, "entity": WEAPON_EID, "value": 30, "t": 1.0, "tick": 1, "timeBasis": "group_tick"},
            {"offset": 1, "entity": WEAPON_EID, "value": 20, "t": None, "tick": None, "timeBasis": None},
            {"offset": 2, "entity": WEAPON_EID, "value": 2, "t": 2.0, "tick": 3, "timeBasis": "group_tick"},
        ]
        weapon = weapon_ammo.series_from_rows(rows)[0]
        self.assertEqual(weapon["shotCount"], 0)

    def test_decrements_are_shots_and_upward_jumps_are_reloads(self):
        rows = [
            {"offset": 0, "entity": WEAPON_EID, "value": 20, "t": 1.0, "tick": 10, "timeBasis": "group_tick"},
            {"offset": 1, "entity": WEAPON_EID, "value": 19, "t": 2.0, "tick": 20, "timeBasis": "group_tick"},
            {"offset": 2, "entity": WEAPON_EID, "value": 18, "t": 3.0, "tick": 30, "timeBasis": "group_tick"},
            {"offset": 3, "entity": WEAPON_EID, "value": 30, "t": 4.0, "tick": 40, "timeBasis": "group_tick"},
        ]
        weapon = weapon_ammo.series_from_rows(rows)[0]
        self.assertEqual([shot["rounds"] for shot in weapon["shots"]], [1, 1])
        self.assertEqual(weapon["reloads"][0]["from"], 18)
        self.assertEqual(weapon["reloads"][0]["to"], 30)
        self.assertEqual(weapon["samples"][0]["timeBasis"], "group_tick")


class KillSummaryTests(unittest.TestCase):
    def weapon(self, entity, owner, samples, shots, reloads, unsupported=()):
        return {"entity": entity, "owner": owner,
                "ownerBasis": "prefix-ref inferred" if owner else None,
                "samples": samples, "shots": shots, "reloads": reloads,
                "unsupported": list(unsupported)}

    def sample(self, t, value, offset):
        return {"t": t, "value": value, "offset": offset, "tick": None,
                "timeBasis": "group_tick"}

    def test_killer_and_victim_summary_with_a_possible_reload(self):
        killer = self.weapon(
            "f0000001", "Killer",
            [self.sample(17.0, 20, 1), self.sample(19.5, 12, 2)],
            [{"t": 18.5, "fromT": 18.0, "rounds": 3},
             {"t": 19.0, "fromT": 18.5, "rounds": 2},
             {"t": 19.5, "fromT": 19.0, "rounds": 3}],
            [{"t": 22.0, "from": 12, "to": 30}])
        victim = self.weapon(
            "f0000002", "Victim", [self.sample(19.9, 2, 3)], [],
            [{"t": 21.0, "from": 2, "to": 20}])
        row = weapon_ammo.kill_summaries(
            [{"feedIndex": 7, "killer": "Killer", "victim": "Victim", "t": 20.0,
              "timeBasis": "packet_bracketed"}],
            [killer, victim])[0]
        self.assertEqual(row["killerShotsBefore"], 3)
        self.assertEqual(row["killerRoundsBefore"], 8)
        self.assertEqual(row["killerMagAtKill"], 12)
        self.assertTrue(row["killerReloadedAfter"])
        self.assertEqual(row["victimMagAtDeath"], 2)
        self.assertIs(row["victimMidReload"], True)
        self.assertEqual(row["timeBasis"], "packet_bracketed")

    def test_drops_after_the_kill_are_not_fired_rounds(self):
        killer = self.weapon(
            "f0000001", "Killer", [self.sample(20.0, 5, 1)],
            [{"t": 20.2, "fromT": 20.0, "rounds": 4}], [])
        row = weapon_ammo.kill_summaries(
            [{"feedIndex": 1, "killer": "Killer", "victim": "Victim", "t": 20.0,
              "timeBasis": "packet_bracketed"}], [killer])[0]
        self.assertTrue(row["killerKnown"])
        self.assertEqual(row["killerRoundsBefore"], 0)
        self.assertEqual(row["killerMagAtKill"], 5)

    def test_correlation_statistic_keeps_the_asymmetric_window(self):
        killer = self.weapon(
            "f0000001", "Killer", [self.sample(19.9, 10, 1)],
            [{"t": 17.1, "rounds": 1}, {"t": 20.5, "rounds": 1}], [])
        self.assertEqual(len(weapon_ammo.correlation_drops(killer, 20.0)), 2)

    def test_count_window_is_strictly_before_the_kill(self):
        killer = self.weapon(
            "f0000001", "Killer", [self.sample(19.9, 10, 1)],
            [{"t": 17.0, "fromT": 17.0, "rounds": 1},
             {"t": 19.5, "fromT": 19.0, "rounds": 1},
             {"t": 20.5, "fromT": 20.0, "rounds": 1}], [])
        row = weapon_ammo.kill_summaries(
            [{"feedIndex": 1, "killer": "Killer", "victim": "Victim", "t": 20.0,
              "timeBasis": "packet_bracketed"}], [killer])[0]
        self.assertEqual(row["killerShotsBefore"], 2)
        self.assertEqual(row["killerRoundsBefore"], 2)

    def test_transfer_reading_is_not_a_magazine_at_death(self):
        victim = self.weapon(
            "f0000002", "Victim",
            [{"t": 2.0, "value": 1, "offset": 3, "tick": 2,
              "timeBasis": "group_tick", "transferState": True}], [], [])
        row = weapon_ammo.kill_summaries(
            [{"feedIndex": 1, "killer": "Killer", "victim": "Victim", "t": 2.4,
              "timeBasis": "packet_bracketed"}], [victim])[0]
        self.assertIsNone(row["victimMagAtDeath"])
        self.assertFalse(row["victimKnown"])
        self.assertEqual(row["victimReason"], weapon_ammo.TRANSFER_REASON)

    def test_reload_absence_is_unknown_without_full_coverage(self):
        only_before = self.weapon(
            "f0000001", "Killer", [self.sample(209.740, 6, 1)], [], [])
        stale_then_far = self.weapon(
            "f0000001", "Killer",
            [self.sample(209.740, 6, 1), self.sample(222.934, 6, 2)], [], [])
        for weapon in (only_before, stale_then_far):
            row = weapon_ammo.kill_summaries(
                [{"feedIndex": 1, "killer": "Killer", "victim": "Victim",
                  "t": 209.740, "timeBasis": "packet_bracketed"}], [weapon])[0]
            self.assertIsNone(row["killerReloadedAfter"])

    def test_reload_absence_is_false_when_the_window_is_covered(self):
        covered = self.weapon(
            "f0000001", "Killer",
            [self.sample(209.740, 6, 1), self.sample(211.5, 6, 2),
             self.sample(213.4, 6, 3), self.sample(214.5, 6, 4)], [], [])
        row = weapon_ammo.kill_summaries(
            [{"feedIndex": 1, "killer": "Killer", "victim": "Victim",
              "t": 209.740, "timeBasis": "packet_bracketed"}], [covered])[0]
        self.assertIs(row["killerReloadedAfter"], False)

    def test_drop_straddling_the_count_window_is_not_counted(self):
        killer = self.weapon(
            "f0000001", "Killer", [self.sample(19.9, 5, 2)],
            [{"t": 19.0, "fromT": 16.0, "rounds": 18}], [])
        row = weapon_ammo.kill_summaries(
            [{"feedIndex": 1, "killer": "Killer", "victim": "Victim", "t": 20.0,
              "timeBasis": "packet_bracketed"}], [killer])[0]
        self.assertEqual(row["killerShotsBefore"], 0)
        self.assertEqual(row["killerRoundsBefore"], 0)
        self.assertEqual(row["killerMagAtKill"], 5)

    def test_drop_exactly_at_the_kill_is_not_before(self):
        killer = self.weapon(
            "f0000001", "Killer", [self.sample(19.9, 5, 1)],
            [{"t": 20.0, "fromT": 19.9, "rounds": 5}], [])
        row = weapon_ammo.kill_summaries(
            [{"feedIndex": 1, "killer": "Killer", "victim": "Victim", "t": 20.0,
              "timeBasis": "packet_bracketed"}], [killer])[0]
        self.assertEqual(row["killerShotsBefore"], 0)
        self.assertEqual(row["killerRoundsBefore"], 0)

    def test_only_the_selected_killer_weapon_contributes(self):
        first = self.weapon(
            "f0000001", "Killer",
            [self.sample(18.0, 10, 1), self.sample(19.9, 8, 2)],
            [{"t": 19.0, "fromT": 18.5, "rounds": 1}], [])
        second = self.weapon(
            "f0000002", "Killer",
            [self.sample(18.0, 30, 3), self.sample(19.9, 12, 4)],
            [{"t": 19.8, "fromT": 19.7, "rounds": 2},
             {"t": 19.9, "fromT": 19.8, "rounds": 1}], [])
        row = weapon_ammo.kill_summaries(
            [{"feedIndex": 1, "killer": "Killer", "victim": "Victim", "t": 20.0,
              "timeBasis": "packet_bracketed"}], [first, second])[0]
        self.assertEqual(row["killerWeapon"], "f0000002")
        self.assertEqual(row["killerRoundsBefore"], 3)

    def test_stale_counter_is_not_ammo_at_death(self):
        killer = self.weapon(
            "f0000001", "Killer", [self.sample(190.0, 12, 1)], [], [])
        row = weapon_ammo.kill_summaries(
            [{"feedIndex": 1, "killer": "Killer", "victim": "Victim", "t": 194.0,
              "timeBasis": "packet_bracketed"}], [killer])[0]
        self.assertIsNone(row["killerMagAtKill"])
        self.assertEqual(row["killerReason"], "counter older than 3 s")

    def test_an_intervening_untimed_counter_breaks_freshness(self):
        killer = self.weapon(
            "f0000001", "Killer",
            [self.sample(19.0, 12, 10), self.sample(21.0, 9, 20)], [],
            [], unsupported=[15])
        row = weapon_ammo.kill_summaries(
            [{"feedIndex": 1, "killer": "Killer", "victim": "Victim", "t": 20.0,
              "timeBasis": "packet_bracketed"}], [killer])[0]
        self.assertIsNone(row["killerMagAtKill"])
        self.assertEqual(row["killerReason"], "intervening untimed counter")

    def test_absence_of_a_reload_jump_is_unknown_not_false(self):
        victim = self.weapon(
            "f0000002", "Victim", [self.sample(20.0, 2, 1)], [], [])
        row = weapon_ammo.kill_summaries(
            [{"feedIndex": 1, "killer": "K", "victim": "Victim", "t": 20.0,
              "timeBasis": "packet_bracketed"}], [victim])[0]
        self.assertIsNone(row["victimMidReload"])

    def test_unknown_owner_keeps_null_fields_and_a_reason(self):
        rows = weapon_ammo.kill_summaries(
            [{"feedIndex": 1, "killer": "Killer", "victim": "Victim", "t": 20.0,
              "timeBasis": "packet_bracketed"}],
            [self.weapon("f0000001", None, [self.sample(19.0, 5, 1)], [], [])])
        self.assertFalse(rows[0]["killerKnown"])
        self.assertIsNone(rows[0]["killerMagAtKill"])
        self.assertEqual(rows[0]["reason"], "killer weapon owner not resolved")

    def test_feed_clock_time_is_not_a_packet_timed_elimination(self):
        row = weapon_ammo.kill_summaries(
            [{"feedIndex": 2, "killer": "K", "victim": "V", "t": 20.0}], [])[0]
        self.assertFalse(row["known"])
        self.assertIsNone(row["t"])
        self.assertEqual(row["reason"], "no packet-timed elimination")


class EliminationTimeTests(unittest.TestCase):
    def test_negative_and_over_duration_elapsed_is_not_a_packet_time(self):
        raw = {"codeVersion": weapon_ammo.BUILD,
               "players": [{"username": "A"}], "matchFeedback": []}
        anchors = [(0, 1, 0), (1, 2, 0), (2, 3, 0), (3, 4, 0)]
        frames = [(0, 1, 0)]
        fit = {"a": 1.0, "b": 0.0, "tps": 1.0}

        def deaths(feedback, feed):
            return [(0, None, "kill", "A", "B", 5, False),
                    (1, None, "kill", "A", "B", 6, False)]

        with mock.patch.object(weapon_ammo.extract, "has_extended_custom_clock",
                               return_value=False), \
             mock.patch.object(weapon_ammo.extract, "parse_feed", return_value=[]), \
             mock.patch.object(weapon_ammo.extract, "death_feed", side_effect=deaths), \
             mock.patch.object(weapon_ammo.extract, "packet_bracketed", return_value=True), \
             mock.patch.object(weapon_ammo.extract, "tick_at_offset",
                               side_effect=[-398.759, 400.0]):
            times = weapon_ammo.packet_elimination_times(
                b"", raw, {0, 1}, anchors=anchors, frames=frames, fit=fit)
        self.assertEqual(times, {})


@unittest.skipUnless(LOCAL_REC and LOCAL_REC.is_file(), "set SRL_AMMO_REC to a local .rec to decode")
class LocalReplayTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.stream = extract.load_stream(LOCAL_REC)
        cls.frames = extract.find_frames(cls.stream)
        cls.anchors = extract.parse_anchors(cls.stream)
        cls.fit = extract.clock_fit(cls.anchors)
        cls.raw = None
        if LOCAL_PARSER and LOCAL_PARSER.is_file():
            cls.raw = json.loads(subprocess.run(
                [str(LOCAL_PARSER), str(LOCAL_REC)],
                capture_output=True, check=True).stdout)

    def test_decodes_our_own_weapon_with_a_bracketed_clock(self):
        if not self.raw:
            self.skipTest("set SRL_AMMO_PARSER to check saved kill summaries")
        self.assertTrue(self.frames)
        self.assertGreaterEqual(len(self.anchors), 4)
        raw = {"codeVersion": weapon_ammo.BUILD,
               "players": self.raw.get("players") or []}
        self.assertTrue(raw["players"])
        ammo = weapon_ammo.tracks(self.stream, self.frames, raw,
                                  time_for_tick=lambda tick: self.fit["a"] * tick + self.fit["b"],
                                  anchors=self.anchors)
        self.assertTrue(ammo["weapons"])
        self.assertTrue(any(weapon["shots"] for weapon in ammo["weapons"]))

    def test_byte_order_does_not_invent_a_reload_for_f029ab4d(self):
        if not self.raw:
            self.skipTest("set SRL_AMMO_PARSER to check saved kill summaries")
        ammo = weapon_ammo.tracks(
            self.stream, self.frames, self.raw,
            time_for_tick=lambda tick: self.fit["a"] * tick + self.fit["b"],
            anchors=self.anchors)
        weapon = next((item for item in ammo["weapons"]
                       if item["entity"] == "f029ab4d"), None)
        if weapon is None:
            self.skipTest("this replay has no f029ab4d weapon")
        fake = [reload for reload in weapon["reloads"]
                if reload["from"] == 20 and reload["to"] == 22]
        self.assertTrue(all(reload["t"] is None for reload in fake))

    def test_live_and_native_share_the_same_feed_index_summary(self):
        if not self.raw:
            self.skipTest("set SRL_AMMO_PARSER to check saved kill summaries")
        from round_lab import build_round_lab

        lab = build_round_lab(self.raw)
        live = weapon_ammo.summaries_for_deaths(self.stream, self.raw, lab["deaths"])
        if not live:
            self.skipTest("this replay has no packet-bracketed ammo elimination")
        try:
            processed = extract.process_round(
                LOCAL_REC, self.raw, self.raw.get("roundNumber", 0), [])
        except (RuntimeError, ValueError, extract.UnsupportedRoundClock):
            self.skipTest("the native extractor cannot read this replay")
        native = (processed or {}).get("ammo") or {}
        native_rows = {row["feedIndex"]: row for row in native.get("kills") or []}
        common = set(live) & set(native_rows)
        if not common:
            self.skipTest("Live and native resolved no shared feed index")
        for index in common:
            self.assertEqual(live[index], native_rows[index])


if __name__ == "__main__":
    unittest.main()
