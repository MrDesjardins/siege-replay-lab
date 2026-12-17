"""Synthetic checks for the gadget type, ownership and lifecycle probe summaries."""
import json
from pathlib import Path
import tempfile
import unittest

from research.native import drone_destroy_probe as dd, gadget_kinds as gk, ownership_probe as op, setup_scan as scan


class GadgetKindsSummaryTests(unittest.TestCase):
    def test_summary_counts_links_and_keeps_placement_terminal_tags_separate(self):
        rows = [
            dict(source="league", build=10079330, roundEnd=200, players=[dict(op="Kapkan", role="kapkan", side="D")],
                 hits=[dict(sig="c01f.46.d300/c003.47", ph=True, slot=0, tail=8, elapsed=10, end=20)],
                 handles=[dict(sig="c01f.46.d300", placeholder=True, elapsed=10, end=20)],
                 tracks=[dict(range=0.2, owner=0, nearestPawn=1.0)]),
            dict(source="local", build=10079330, roundEnd=200, players=[dict(op="Kapkan", role="kapkan", side="D")],
                 hits=[dict(sig="c01f.46.d300/c003.47", ph=True, slot=0, tail=8, elapsed=12, end=None)],
                 handles=[dict(sig="c01f.46.d300", placeholder=True, elapsed=12, end=None)],
                 tracks=[]),
            dict(error="OSError"),
        ]
        data = gk.summarize(rows)
        self.assertEqual(data["files"], dict(all=2, league=1, local=1, errors=1))
        self.assertEqual(data["exclusiveCalibration"]["same/links"], 2)
        self.assertEqual(data["placementLifecycle"]["EDD?/placement"],
                         dict(observations=2, **{"with terminal tag": 1, "end after first observation": 1,
                                                 "end at round end": 0, "end before round end": 1}))
        self.assertEqual(data["handleEnds"], {"handles": 2, "placeholder handles": 2,
                                              "placeholder with terminal tag": 1,
                                              "placeholder tag after first": 1})
        self.assertEqual(data["stationary"]["stationary tracks"], 1)


class ScanFileTests(unittest.TestCase):
    def test_complete_header_is_required_and_error_rows_are_retained(self):
        with tempfile.TemporaryDirectory() as root:
            path = Path(root) / "scan.jsonl"
            ok = dict(source="league", build=10079330, roundEnd=200, players=[], hits=[], handles=[], tracks=[])
            scan.write_scan(path, [ok, dict(source="local", error="no frames")], 2)
            header, rows = scan.read_scan(path)
            self.assertEqual((header["schema"], header["expected"], len(rows)), (scan.SCHEMA, 2, 2))
            self.assertEqual(rows[1]["error"], "no frames")
            with self.assertRaisesRegex(ValueError, "Incomplete scan"):
                scan.write_scan(path, [ok], 2)
            self.assertEqual(len(scan.read_scan(path)[1]), 2)  # previous complete scan stayed
            path.write_text(json.dumps(dict(schema=scan.SCHEMA, expected=2)) + "\n" + json.dumps(ok) + "\n")
            with self.assertRaisesRegex(ValueError, "incomplete scan"):
                scan.read_scan(path)
            path.write_text(json.dumps(ok) + "\n")
            with self.assertRaisesRegex(ValueError, "unsupported scan format"):
                scan.read_scan(path)
            # gadget_kinds keeps the error row so summarize reports it.
            scan.write_scan(path, [ok, dict(source="local", error="no frames")], 2)
            header, rows = gk.load(path)
            self.assertEqual(len(rows), 2)
            self.assertEqual(gk.summarize(rows)["files"]["errors"], 1)

    def test_ownership_and_drone_scans_validate_headers_and_keep_errors(self):
        with tempfile.TemporaryDirectory() as root:
            path = Path(root) / "ownership.jsonl"
            scan.write_scan(path, [dict(source="league", objects=[]), dict(source="local", error="no clock")],
                            2, schema=op.SCHEMA)
            self.assertEqual(len(op.load_scan(path)), 2)
            self.assertEqual(op.summarize(op.load_scan(path))["files"]["errors"], {"no clock": 1})
            path.write_text(json.dumps(dict(schema=op.SCHEMA, expected=3)) + "\n" + json.dumps(dict(source="league", objects=[])) + "\n")
            with self.assertRaisesRegex(ValueError, "incomplete scan"):
                op.load_scan(path)
            scan.write_scan(path, [dict(source="league", drones=[]), dict(source="local", error="no clock")],
                            2, schema=dd.SCHEMA)
            self.assertEqual(len(dd.load_scan(path)), 2)
            self.assertEqual(dd.summarize(dd.load_scan(path))["files"]["errors"], {"no clock": 1})
            path.write_text(json.dumps(dict(schema="wrong/1", expected=1)) + "\n")
            with self.assertRaisesRegex(ValueError, "unsupported scan format"):
                dd.load_scan(path)


class OwnershipSummaryTests(unittest.TestCase):
    def test_unmatched_references_are_not_tallied_as_many_links(self):
        self.assertEqual(op.link_status({-1}), (None, True))
        self.assertEqual(op.link_status({-1, -1}), (None, True))
        self.assertEqual(op.link_status(set()), (None, False))
        self.assertEqual(op.link_status({0}), (0, False))
        self.assertEqual(op.link_status({0, -1}), (0, False))
        self.assertEqual(op.link_status({0, 1}), ("many", False))

    def test_agreement_is_counted_only_where_both_signals_exist(self):
        rows = [
            dict(source="league", objects=[
                dict(sig="s", link=0, rawRef=False, near=0, nearUnique=True, vote=0, orderSlot=1),
                dict(sig="s", link="many", rawRef=True, near=None, nearUnique=False, vote=None, orderSlot=0),
                dict(sig="s", link=None, rawRef=False, near=1, nearUnique=False, vote=None, orderSlot=1),
            ]),
            dict(error="no frames"),
        ]
        data = op.summarize(rows)
        self.assertEqual(data["files"], dict(all=2, parsed=1, errors={"no frames": 1}))
        overall = data["overall"]
        self.assertEqual((overall["objects"], overall["unique link"], overall["many link"]), (3, 1, 1))
        self.assertEqual((overall["link+near"], overall["link=near"]), (1, 1))
        self.assertEqual((overall["link+vote"], overall["link=vote"]), (1, 1))
        self.assertEqual((overall["link+order"], overall["link=order"]), (1, 0))
        self.assertEqual(data["bySource"]["league"]["files"], 1)


class DroneLifecycleSummaryTests(unittest.TestCase):
    def test_tags_and_enemy_proximity_do_not_become_destruction_counts(self):
        rows = [
            dict(source="league", end=200, me="D", shots=[10.0, 20.0], drones=[
                dict(side="A", last=20, tag=21, enemy=[4.0, 1.0], after=[], afterCount=0),
                dict(side="A", last=100, tag=None, enemy=None, after=[], afterCount=0),
            ]),
            dict(source="local", end=200, me="A", shots=[], drones=[
                dict(side="A", last=50, tag=51, enemy=[12.0, 1.0], after=[], afterCount=0),
            ]),
            dict(error="no clock"),
        ]
        data = dd.summarize(rows)
        self.assertEqual(data["files"], dict(all=3, parsed=2, errors={"no clock": 1}))
        overall = data["overall"]
        self.assertEqual((overall["drones"], overall["tagged"], overall["untagged"]), (3, 2, 1))
        self.assertEqual(overall["with terminal tag"], 2)
        self.assertEqual(overall["enemy within 5 m"], 1)
        self.assertEqual(overall["enemy beyond 10 m"], 1)
        # Only the tagged drone owned by the recording player's enemy has a matching shot.
        self.assertEqual((overall["recording player is enemy"],
                          overall["enemy-player shot within 2.5 s before tag"]), (1, 1))
        self.assertEqual(data["taggedLagMedianSeconds"], 1)
        self.assertEqual(data["bySource"]["league"]["tagged"], 1)


if __name__ == "__main__":
    unittest.main()
