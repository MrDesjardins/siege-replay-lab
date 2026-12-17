"""Synthetic checks for the gadget type, ownership and lifecycle probe summaries."""
import unittest

from research.native import drone_destroy_probe as dd, gadget_kinds as gk, ownership_probe as op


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


class OwnershipSummaryTests(unittest.TestCase):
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
