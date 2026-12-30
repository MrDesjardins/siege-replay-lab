"""Synthetic controls for the read-only entity and world-state probe."""
from collections import Counter
import json
from pathlib import Path
import struct
import tempfile
import unittest

from research.native import entity_probe as ep, extract, tick_clock


PLAYERS = [{"id": 0x1111111111111111, "username": "SecretAttacker", "teamIndex": 0},
           {"id": 0x2222222222222222, "username": "SecretDefender", "teamIndex": 1}]
PAWN, OTHER_PAWN = 0xAAAA0001, 0xAAAA0002


def record(handle, kind, payload, flags=0, magic=extract.REC_MAGIC):
    body = magic + bytes.fromhex(kind) + payload
    return extract.RECORD_HEADER.pack(handle, flags, len(body)) + body


def at(handle, kind, x, y=0.0, z=0.0, tail=b""):
    return record(handle, kind, struct.pack("<3f", x, y, z) + bytes(4) + tail)


def snapshots(rows):
    """rows: {tick: [record, ...]} to (stream, frames)."""
    stream, frames = b"", []
    for tick in sorted(rows):
        body = b"".join(rows[tick])
        frames.append((len(stream), tick, len(body) + 2))
        stream += extract.FRAME_HEADER.pack(tick, len(body) + 2, 0, len(rows[tick])) + body
    return stream, frames


def pawn_rows(rows, handle, player, x, ticks=60):
    suffix = bytes(200) + struct.pack("<Q", player["id"])
    for tick in range(ticks):
        rows.setdefault(tick, []).append(at(handle, "b803", x, tail=suffix))


class CollectTests(unittest.TestCase):
    def build(self):
        rows = {}
        pawn_rows(rows, PAWN, PLAYERS[0], 10.0)
        for tick in range(12):
            rows[tick] += [at(1, "e003", 10.0 + tick * 0.3), at(6, "c001", 0.0001)]
        for tick in range(3):
            rows[tick] += [at(2, "c003", 20.0), record(4, "1001", bytes([tick]) * 12),
                           record(5, "1001", bytes(12))]
        rows[3] += [at(3, "c003", 21.0)]
        rows[4] += [at(7, "8003", 1.0)]
        rows[5] += [at(7, "8003", 1.6)]
        rows[6] += [record(8, "1001", bytes(12), flags=1),
                    record(9, "1001", bytes(12), magic=bytes.fromhex("617385fe"))]
        return snapshots(rows)

    def test_classes_and_pawn_exclusion(self):
        stream, frames = self.build()
        handles, counts = ep.collect(stream, frames)
        kinds = {h: ep.classify(e) for h, e in handles.items()}
        self.assertEqual(kinds[1], "moving")
        self.assertEqual(kinds[2], "stationary")
        self.assertEqual(kinds[3], "single_observation")
        self.assertEqual(kinds[4], "unpositioned_changing")
        self.assertEqual(kinds[5], "unpositioned_constant")
        self.assertEqual(kinds[6], "unpositioned_constant")  # near-zero is not a place
        self.assertEqual(kinds[7], "other_positioned")
        self.assertNotIn(8, handles)
        self.assertNotIn(9, handles)
        self.assertEqual(counts["otherEnvelopes"], 2)
        pawns = ep.Pawns(handles, [t / 100 for t in range(60)], PLAYERS)
        self.assertEqual(pawns.handles, {PAWN})
        self.assertEqual(pawns.near((10.5, 0.0, 0.0), 10), {"SecretAttacker"})
        self.assertFalse(pawns.near((14.0, 0.0, 0.0), 10))
        self.assertFalse(pawns.near((10.0, 0.0, 3.0), 10))
        self.assertTrue(pawns.inside((12.0, 0.0, 0.0)))
        self.assertFalse(pawns.inside((40.0, 0.0, 0.0)))

    def test_followed_and_motion_interval(self):
        rows = {}
        pawn_rows(rows, PAWN, PLAYERS[0], 10.0)
        handles, _ = ep.collect(*snapshots(rows))
        pawns = ep.Pawns(handles, [t / 100 for t in range(60)], PLAYERS)
        beside = {t: (10.2, 0.0, 0.0, "c001") for t in range(10)}
        apart = {t: (10.2 + t, 0.0, 0.0, "c001") for t in range(10)}
        self.assertEqual(ep.followed(beside, pawns), "SecretAttacker")
        self.assertIsNone(ep.followed(apart, pawns))
        settle = {0: (0.0, 0.0, 0.13), 1: (0.0, 0.0, 0.0)}
        settle.update({100 + i: (float(i), 0.0, 0.0) for i in range(11)})
        self.assertEqual(ep.motion_interval(settle), (101, 110))
        self.assertEqual(ep.motion_interval({5: (1.0, 1.0, 1.0)}), (5, 5))

    def test_owner_ambiguity(self):
        self.assertEqual(ep.vote_status(Counter()), ("none", None))
        self.assertEqual(ep.vote_status(Counter(a=2)), ("unique", "a"))
        self.assertEqual(ep.vote_status(Counter(a=2, b=1)), ("majority", "a"))
        self.assertEqual(ep.vote_status(Counter(a=1, b=1)), ("tied", None))
        both = b"".join(struct.pack("<Q", p["id"]) for p in PLAYERS)
        entry = {"descriptors": [both], "tailIds": Counter({PLAYERS[1]["id"]: 2, 99: 5})}
        self.assertEqual(ep.owners(entry, PLAYERS), (("tied", None), ("unique", "SecretDefender")))


def row(time_s, near=(), kind="single_observation", signature="c003", families=("c003", "e001")):
    return {"firstS": time_s, "posS": time_s, "signature": signature, "kind": kind,
            "families": families, "near": frozenset(near)}


def round_(rows, events=(), has_reset=False, span=(45.0, 200.0)):
    return {"rows": rows, "events": list(events), "actionSpan": span, "hasReset": has_reset,
            "standard": True, "sides": {"a": "Attack", "d": "Defense"}, "recurrence": []}


class EventTests(unittest.TestCase):
    def test_hits_against_shifted_and_no_plant_rounds(self):
        planted = round_([row(93.0, {"a"}), row(100.0, {"d"})], [("plant", 100.0, None)], True)
        quiet = round_([row(93.0, {"d"})])
        short = round_([row(93.0, {"a"})], span=(45.0, 80.0))
        report = ep.evaluate([planted, quiet, short])["plantStart"]
        self.assertEqual(report["trials"], {"event": 1, "shifted": 1, "noPlantRound": 1})
        self.assertEqual(report["hits"]["nearActor.any"], {"event": 1, "shifted": 0, "noPlantRound": 0})
        self.assertEqual(report["hits"]["nearOtherPlayer.any"],
                         {"event": 0, "shifted": 0, "noPlantRound": 1})
        self.assertEqual(report["nearActorOffsetS"]["median"], -7.0)
        complete = ep.evaluate([planted])["plantComplete"]
        self.assertNotIn("nearActor.any", complete["hits"])  # only the defender is beside it
        self.assertIn("nearOtherPlayer.any", complete["hits"])

    def test_placebo_can_hit_and_kill_needs_the_victim(self):
        kills = round_([row(70.1, {"d"}), row(55.1, {"d"}), row(80.0, {"a"})],
                       [("kill", 70.0, "d"), ("kill", 80.0, "d")])
        report = ep.evaluate([kills])["kill"]
        self.assertEqual(report["trials"], {"event": 2, "shifted": 2})
        self.assertEqual(report["hits"]["nearActor.any"], {"event": 1, "shifted": 1})

    def test_marker_counts_every_round(self):
        planted = round_([row(93.04, {"a"}), row(150.0, {"a"}, families=("c003",))],
                         [("plant", 100.0, None)], True)
        unseen = round_([row(93.0, {"d"}), row(93.0, {"a"}, kind="stationary")],
                        [("resetOnly", 100.0, None)], True)
        quiet = round_([row(20.0, {"a"})])
        report = ep.marker_report([planted, unseen, quiet])
        counts = report["counts"]
        self.assertEqual(counts["feedPlant.markersInWindow"], 1)
        self.assertEqual(counts["resetOnly.roundsWithMarkerInWindow"], 0)
        self.assertEqual(counts["noPlant.markers.beforeAction"], 1)
        self.assertEqual(counts["inWindow.withe001"], 1)
        self.assertEqual(counts["outsideWindow.withoute001"], 1)
        self.assertEqual(report["feedPlantOffsetS"]["median"], -6.96)
        self.assertTrue(report["chosenAfterFirstRun"])
        self.assertIsNone(ep.marker_report([quiet])["feedPlantOffsetS"])


class OutputTests(unittest.TestCase):
    def test_report_holds_no_names_ids_handles_or_paths(self):
        rows = {}
        pawn_rows(rows, PAWN, PLAYERS[0], 10.0)
        pawn_rows(rows, OTHER_PAWN, PLAYERS[1], 30.0)
        owner = bytes(160) + struct.pack("<Q", PLAYERS[0]["id"])
        rows[2].append(record(0xBEEF0001, "f81f", owner))
        for tick in range(12):
            rows[tick].append(at(0xBEEF0001, "e003", 15.0 + tick * 0.3))
        stream, frames = snapshots(rows)
        table = [t / 10 for t in range(60)]
        raw = {"players": PLAYERS, "teams": [{"role": "Attack"}, {"role": "Defense"}],
               "matchFeedback": [{"type": {"name": "Kill"}, "username": "SecretAttacker",
                                  "target": "SecretDefender"}]}
        info = {"build": "10050079", "metadata": {"matchType": 2, "worldId": 7}}
        result, handles, pawns = ep.summarize(raw, stream, frames, table,
                                              tick_clock.RoundClock(), info)
        self.assertEqual(result["counts"]["owner.descriptor.moving.unique"], 1)
        self.assertEqual(result["counts"]["feedKillsUntimed"], 1)  # no clock, so no time
        result["control"] = "lair_drone", *ep.control_report("lair_drone", handles, pawns, frames, table)
        text = json.dumps(ep.combine([result, {"failed": "error.OSError"}]))
        for private in ("SecretAttacker", "SecretDefender", str(PLAYERS[0]["id"]),
                        f"{PLAYERS[0]['id']:x}", "beef0001", str(0xBEEF0001)):
            self.assertNotIn(private, text)
        self.assertIn('"failed.error.OSError": 1', text)

    def test_unreadable_file_and_unknown_control_label(self):
        with tempfile.TemporaryDirectory() as folder:
            missing = Path(folder) / "SecretCapture.rec"
            self.assertEqual(ep.scan((missing, Path("r6d"), None)), {"failed": "header.unreadable"})
            listed = Path(folder) / "controls.json"
            listed.write_text(json.dumps({"SecretLabel": str(missing)}), encoding="utf-8")
            with self.assertRaises(ValueError) as raised:
                ep.load_controls(listed)
            self.assertNotIn("SecretLabel", str(raised.exception))
            listed.write_text(json.dumps({"lair_pitch": str(missing)}), encoding="utf-8")
            self.assertEqual(ep.load_controls(listed), {missing.resolve(): "lair_pitch"})


if __name__ == "__main__":
    unittest.main()
