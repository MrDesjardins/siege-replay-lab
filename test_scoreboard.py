"""Synthetic byte controls for the saved-round scoreboard reader."""
import json
import struct
import unittest
from unittest.mock import patch

from research.native import player_health as hp
from research.native import scoreboard as sb


NAMES = ("kills", "deaths", "assists", "fourth", "score")
# Hex letters, so case-insensitive matching is really exercised.
PROFILES = ["abcdef00-0000-4000-8000-%012d" % n for n in range(1, 5)]
SNAPSHOT = bytes(40)


def reference(ref):
    return b"\x23" + struct.pack("<I", ref) + bytes(4)


def value(name, number):
    return bytes.fromhex(sb.TAGS[name] + "04") + struct.pack("<I", number)


def record(ref, *fields):
    """One record head with any further fields chained behind 22."""
    return reference(ref) + b"\x22".join(value(name, number) for name, number in fields)


def baseline(ref, numbers=(0, 0, 0, 0, 0)):
    return record(ref, *zip(NAMES, numbers))


def identity(ref, profile):
    return (reference(ref) + hp.CURRENT_TAG + struct.pack("<I", 100) + hp.BASELINE_COMPANION
            + struct.pack("<I", 100) + hp.PROFILE_TAG + profile.encode("ascii"))


def roster(count=2):
    return [{"profileID": PROFILES[i], "username": f"fixture-{i}", "teamIndex": i % 2}
            for i in range(count)]


def block(index, numbers=(0, 0, 0, 0, 0), *, hp_ref=None, ref=None):
    return identity(hp_ref or 0x100 + index, PROFILES[index]) + baseline(ref or 0x200 + index, numbers)


def decode(prefix, tail=b"", players=None, build="10050079", match_type=2):
    stream = prefix + SNAPSHOT + tail
    # One stand-in frame whose end is the start of the tail.
    frames = [(len(prefix), 0, len(SNAPSHOT) - 12)]
    return sb.read_scoreboard(stream, roster() if players is None else players,
                              build=build, match_type=match_type, frames=frames)


class ScoreboardReaderTests(unittest.TestCase):
    def test_baseline_writes_repeats_decreases_and_chains(self):
        prefix = block(0, (1, 2, 3, 4, 500)) + block(1)
        tail = (record(0x200, ("score", 600)) + record(0x200, ("score", 600))
                + record(0x200, ("score", 450))
                + record(0x200, ("kills", 2), ("score", 700)))
        result = decode(prefix, tail)

        self.assertEqual(result["status"], "ok")
        self.assertEqual(result["evidence"], "candidate")
        first, second = result["players"]
        self.assertEqual({k: v["baseline"] for k, v in first["fields"].items()},
                         dict(zip(NAMES, (1, 2, 3, 4, 500))))
        score = first["fields"]["score"]
        self.assertEqual([(w["value"], w["chained"]) for w in score["writes"]],
                         [(600, False), (600, False), (450, False), (700, True)])
        self.assertEqual((score["last"], score["delta"], score["decreases"]), (700, 200, 1))
        self.assertEqual((score["writeCount"], score["chainedWrites"]), (4, 1))
        self.assertEqual(sorted(w["offset"] for w in score["writes"]),
                         [w["offset"] for w in score["writes"]])
        self.assertEqual(first["fields"]["kills"]["delta"], 1)
        # No write is not the same as an observed zero change.
        self.assertEqual(second["fields"]["score"]["writeCount"], 0)
        self.assertEqual(result["coverage"]["uncapturedTagHits"], 0)

    def test_output_is_json_and_carries_no_identity(self):
        result = decode(block(0) + block(1), record(0x999, ("score", 1)))
        text = json.dumps(result)

        self.assertEqual(json.loads(text), result)
        for private in PROFILES + ["fixture-", "profile", "username", "ref\""]:
            self.assertNotIn(private, text)

    def test_unknown_writes_are_kept_and_neighbouring_references_do_not_join(self):
        tail = (record(0x201, ("kills", 1)) + record(0x1FF, ("kills", 9))
                + record(0x999, ("score", 3)) + record(0x999, ("score", 4)))
        # Player 1 has reference 0x201. Nothing is assumed about 0x1FF.
        result = decode(block(0, hp_ref=0x200, ref=0x300) + block(1, ref=0x201), tail)

        first, second = result["players"]
        self.assertEqual(first["fields"]["kills"]["writeCount"], 0)
        self.assertEqual(second["fields"]["kills"]["last"], 1)
        self.assertEqual(result["coverage"]["unjoinedWrites"], {"kills": 1, "score": 2})
        self.assertEqual([(w["group"], w["field"], w["value"]) for w in result["unjoinedWrites"]],
                         [(0, "kills", 9), (1, "score", 3), (1, "score", 4)])

    def test_tag_bytes_outside_a_record_are_reported_not_joined(self):
        whole = record(0x200, ("score", 5))
        foreign = reference(0x200) + bytes(5) + b"\x22" + value("score", 9)
        for tail in (whole[:-1], foreign):
            result = decode(block(0) + block(1), tail)
            self.assertEqual(result["players"][0]["fields"]["score"]["writeCount"], 0)
            self.assertEqual(result["coverage"]["uncapturedTagHits"], 1)

    def test_round_rejections(self):
        prefix = block(0) + block(1)
        self.assertEqual(decode(prefix, build="10050080")["reason"], "unsupported_build")
        self.assertEqual(decode(prefix, build=None)["reason"], "unsupported_build")
        self.assertEqual(decode(prefix, players=[])["reason"], "empty_roster")
        with patch.object(sb, "MAX_STREAM_BYTES", 10):
            self.assertEqual(decode(prefix)["reason"], "stream_too_large")
        unframed = sb.read_scoreboard(prefix, roster(), build=10050079)
        self.assertEqual((unframed["status"], unframed["reason"]),
                         ("rejected", "no_snapshot_frames"))
        nobody = decode(SNAPSHOT)
        self.assertEqual((nobody["status"], nobody["reason"]), ("rejected", "no_joined_players"))
        self.assertEqual([r["reason"] for r in nobody["players"]], ["no_identity_block"] * 2)

    def test_new_build_leaves_unchecked_counters_out(self):
        tail = (record(0x200, ("score", 600)) + record(0x200, ("kills", 2), ("assists", 4))
                + record(0x999, ("score", 3)) + record(0x999, ("kills", 1)))
        result = decode(block(0, (1, 2, 3, 4, 500)) + block(1), tail, build="10079330")

        self.assertEqual((result["status"], result["gatedFields"]), ("ok", ["assists", "score"]))
        for row in result["players"]:
            self.assertEqual(list(row["fields"]), ["kills", "deaths", "fourth"])
        self.assertEqual(result["players"][0]["fields"]["kills"]["last"], 2)
        self.assertEqual([w["field"] for w in result["unjoinedWrites"]], ["kills"])
        self.assertFalse(result["coverage"]["unjoinedWritesTruncated"])
        self.assertEqual(result["coverage"]["uncapturedTagHits"], 0)
        raw = {"players": roster(), "matchFeedback": []}
        self.assertEqual({d["field"] for d in sb.feed_differences(result, raw)["differences"]}, {"kills"})
        older = decode(block(0) + block(1))
        self.assertEqual((older["gatedFields"], list(older["players"][0]["fields"])), ([], list(NAMES)))
        first = {"matchID": "m", "roundNumber": 1, "players": roster()}
        gaps = sb.adjacent_gaps(result, first, older, {**first, "roundNumber": 2})
        self.assertEqual({g["field"] for g in gaps["gaps"]}, {"kills", "deaths", "fourth"})

    def test_new_build_reads_counters_only_on_checked_match_types(self):
        tail = record(0x200, ("kills", 2)) + record(0x999, ("score", 3)) + record(0x999, ("kills", 1))
        for match_type in (1, 2, 7, 22):
            result = decode(block(0) + block(1), tail, build="10079330", match_type=match_type)
            self.assertEqual((result["gatedFields"], result["gatedReason"]), (["assists", "score"], None))
            # Gated counters leave no write count either.
            self.assertEqual(result["coverage"]["unjoinedWrites"], {"kills": 1})
        for match_type in (None, 3, 4, 13):
            result = decode(block(0) + block(1), tail, build="10079330", match_type=match_type)
            self.assertEqual((result["status"], result["gatedReason"]), ("ok", "unverified_match_type"))
            self.assertEqual(result["gatedFields"], list(NAMES))
            self.assertEqual([row["fields"] for row in result["players"]], [{}, {}])
            self.assertEqual((result["unjoinedWrites"], result["coverage"]["unjoinedWrites"]), ([], {}))
            self.assertFalse(result["coverage"]["unjoinedWritesTruncated"])
            raw = {"players": roster(), "matchFeedback": [
                {"type": {"name": "Kill"}, "username": "fixture-0", "target": "fixture-1"}]}
            self.assertEqual(sb.feed_differences(result, raw)["differences"], [])
        # The older build reads every counter on any match type.
        older = decode(block(0) + block(1), tail, match_type=13)
        self.assertEqual((older["gatedFields"], older["gatedReason"]), ([], None))
        self.assertEqual(older["coverage"]["unjoinedWrites"], {"kills": 1, "score": 1})

    def test_new_build_rejects_damaged_input(self):
        cut = baseline(0x200)[:-1]
        damaged = decode(identity(0x100, PROFILES[0]) + cut + block(1), build="10079330")
        self.assertEqual([r["reason"] for r in damaged["players"]], ["incomplete_baseline", None])
        torn = decode(block(0) + block(1), record(0x200, ("kills", 5))[:-1], build="10079330")
        self.assertEqual(torn["players"][0]["fields"]["kills"]["writeCount"], 0)
        self.assertEqual(torn["coverage"]["uncapturedTagHits"], 1)
        self.assertEqual(decode(SNAPSHOT, build="10079330")["reason"], "no_joined_players")

    def test_partial_roster_rejects_only_affected_players(self):
        players = roster(2) + [{"profileID": "", "username": "fixture-x"},
                               {"profileID": PROFILES[2], "username": "fixture-2"}]
        players[1]["username"] = ""  # A name missing from the roster does not block a join.
        result = decode(block(0) + block(1), players=players)

        self.assertEqual(result["status"], "partial")
        self.assertEqual([r["reason"] for r in result["players"]],
                         [None, None, "no_profile", "no_identity_block"])
        self.assertEqual([r["playerIndex"] for r in result["players"]], [0, 1, 2, 3])
        self.assertEqual(result["coverage"]["joinedPlayers"], 2)

    def test_ambiguous_names_and_profiles(self):
        for key, reason in (("username", "ambiguous_name"), ("profileID", "ambiguous_profile")):
            players = roster(3)
            players[1][key] = players[0][key].upper() if key == "profileID" else players[0][key]
            result = decode(block(0) + block(1) + block(2), players=players)
            self.assertEqual([r["reason"] for r in result["players"]], [reason, reason, None])

    def test_non_string_profile_is_no_profile(self):
        players = roster(2) + [{"profileID": 12345, "username": "fixture-x"},
                               {"profileID": ["a"], "username": "fixture-y"}]
        first = decode(block(0) + block(1), players=players)

        self.assertEqual(first["status"], "partial")
        self.assertEqual([r["reason"] for r in first["players"]],
                         [None, None, "no_profile", "no_profile"])
        raw = {"matchID": "m", "roundNumber": 1, "players": players}
        out = sb.adjacent_gaps(first, raw, first, {**raw, "roundNumber": 2})
        self.assertEqual(out["linkedPlayers"], 2)

    def test_profile_case_does_not_block_a_join(self):
        players = roster(2)
        players[0]["profileID"] = players[0]["profileID"].upper()
        self.assertNotEqual(players[0]["profileID"], PROFILES[0])
        self.assertEqual(decode(block(0) + block(1), players=players)["status"], "ok")

    def test_profile_case_in_the_stream_does_not_block_a_join(self):
        upper = identity(0x100, PROFILES[0].upper()) + baseline(0x200)
        self.assertEqual(decode(upper + block(1))["status"], "ok")

    def test_baseline_rejections(self):
        intact = block(1)
        cases = {
            "missing_baseline": identity(0x100, PROFILES[0]),
            # Cut inside the last value of the five-field block.
            "incomplete_baseline": block(0)[:-1],
            "multiple_baselines": block(0) + baseline(0x300),
            "duplicate_reference": block(0, ref=0x201),
        }
        for reason, prefix in cases.items():
            with self.subTest(reason):
                result = decode(prefix + intact, record(0x201, ("kills", 1)))
                self.assertEqual(result["players"][0]["reason"], reason)
                self.assertIsNone(result["players"][0]["fields"])
        # A reused reference cannot say whose write it is, so neither player keeps it.
        self.assertEqual(result["players"][1]["reason"], "duplicate_reference")
        self.assertEqual(result["coverage"]["unjoinedWrites"], {"kills": 1})

    def test_one_profile_under_two_identity_references_is_not_joined(self):
        result = decode(block(0) + block(0, hp_ref=0x150, ref=0x250) + block(1))
        self.assertEqual([r["reason"] for r in result["players"]], ["no_identity_block", None])

    def test_stored_writes_are_capped_but_last_value_and_counts_are_exact(self):
        tail = b"".join(record(0x200, ("score", n)) for n in (1, 2, 3))
        tail += b"".join(record(0x999, ("score", n)) for n in (1, 2, 3))
        with patch.object(sb, "MAX_WRITES", 2), patch.object(sb, "MAX_UNJOINED", 2):
            result = decode(block(0) + block(1), tail)

        score = result["players"][0]["fields"]["score"]
        self.assertEqual((len(score["writes"]), score["writeCount"], score["last"]), (2, 3, 3))
        self.assertTrue(score["writesTruncated"])
        self.assertEqual(len(result["unjoinedWrites"]), 2)
        self.assertEqual(result["coverage"]["unjoinedWrites"], {"score": 3})
        self.assertTrue(result["coverage"]["unjoinedWritesTruncated"])


class ScoreboardComparisonTests(unittest.TestCase):
    def test_feed_differences_report_both_sources(self):
        players = roster(3)
        players[2]["username"] = ""
        result = decode(block(0) + block(1) + block(2),
                        record(0x200, ("kills", 1)) + record(0x201, ("deaths", 1)), players)
        kill = {"type": {"name": "Kill"}}
        raw = {"players": players, "matchFeedback": [
            {**kill, "username": "fixture-0", "target": "fixture-1"},
            {**kill, "username": "fixture-0", "target": "not-listed"},
            {**kill, "username": "not-listed", "target": "also-not-listed"},
            {"type": {"name": "Death"}, "username": "fixture-0"},
        ]}
        out = sb.feed_differences(result, raw)

        self.assertEqual((out["comparedPlayers"], out["uncomparedPlayers"]), (2, 1))
        self.assertEqual(out["unrosteredFeedKills"], 1)
        self.assertEqual(out["differences"], [
            {"playerIndex": 0, "field": "kills", "scoreboard": 1, "feed": 2, "teamKills": 0},
            {"playerIndex": 0, "field": "deaths", "scoreboard": 0, "feed": 1, "teamKills": 0},
        ])
        players[1]["teamIndex"] = 0
        self.assertEqual(sb.feed_differences(result, raw)["differences"][0]["teamKills"], 1)
        rejected = decode(block(0), build="1")
        self.assertEqual(sb.feed_differences(rejected, raw)["reason"], "unsupported_build")

    def rounds(self, next_numbers, *, order=(1, 0)):
        first = decode(block(0, (0, 0, 0, 0, 100)) + block(1, (0, 0, 0, 0, 100)),
                       record(0x200, ("score", 200)))
        players = roster()
        following = [players[i] for i in order]
        second = decode(block(0, next_numbers) + block(1, (0, 0, 0, 0, 100)), players=following)
        return (first, {"matchID": "m", "roundNumber": 1, "players": players},
                second, {"matchID": "m", "roundNumber": 2, "players": following})

    def test_adjacent_rounds_join_by_profile_and_expose_lost_updates(self):
        out = sb.adjacent_gaps(*self.rounds((0, 0, 0, 0, 200)))
        self.assertEqual((out["linkedPlayers"], out["gaps"]), (2, []))

        first, first_raw, second, second_raw = self.rounds((0, 0, 0, 1, 500))
        out = sb.adjacent_gaps(first, first_raw, second, second_raw)
        self.assertEqual([(g["playerIndex"], g["nextPlayerIndex"], g["field"], g["gap"])
                          for g in out["gaps"]], [(0, 1, "fourth", 1), (0, 1, "score", 300)])
        self.assertNotIn(PROFILES[0], json.dumps(out))

    def test_equal_values_never_join_a_different_profile(self):
        first, first_raw, second, second_raw = self.rounds((0, 0, 0, 0, 200))
        second_raw["players"][1] = dict(second_raw["players"][1], profileID=PROFILES[3])
        out = sb.adjacent_gaps(first, first_raw, second, second_raw)
        self.assertEqual(out["linkedPlayers"], 1)

    def test_adjacent_rounds_require_the_next_round_of_one_match(self):
        first, first_raw, second, second_raw = self.rounds((0, 0, 0, 0, 200))
        for change in ({"roundNumber": 3}, {"roundNumber": 1}, {"matchID": "other"},
                       {"matchID": None}):
            out = sb.adjacent_gaps(first, first_raw, second, {**second_raw, **change})
            self.assertEqual((out["reason"], out["gaps"]), ("not_adjacent", []))
        rejected = decode(block(0), build="1")
        self.assertEqual(sb.adjacent_gaps(first, first_raw, rejected, second_raw)["reason"],
                         "rejected_round")


if __name__ == "__main__":
    unittest.main()
