"""Typical setups aggregate: pure functions, the cache file and the API contract."""
import json
import tempfile
import unittest
from pathlib import Path

import map3d
import typical_setups as ts
from test_server import ServerTestBase

META = dict(
    codeVersion=10079330, site="2F Aviator Room, 2F Games Room", map=dict(name="Map(409325881472)", id=1),
    teams=[dict(role="Attack"), dict(role="Defense")],
    players=[dict(operator=dict(name="Hibana"), teamIndex=0), dict(operator=dict(name="Wamai"), teamIndex=1),
             dict(operator=dict(name="Mystery"), teamIndex=None)])


def point(t, label="Claymore?", operator="Hibana", x=40.5, y=-18.0, z=10.6):
    return dict(time=t, label=label, operator=operator, x=x, y=y, z=z)


class RoundRowTests(unittest.TestCase):
    def test_side_comes_from_the_team_role_and_missing_stays_unknown(self):
        row = ts.round_row(META, [point(59.7), point(8.5, "Mag-NET?", "Wamai"), point(9, "Gas?", "Nobody")], True)
        self.assertEqual([p["side"] for p in row["points"]], ["attack", "defense", None])
        self.assertEqual((row["map"], row["timed"], row["site"]), ("villa", True, META["site"]))

    def test_operator_on_both_teams_has_unknown_side(self):
        meta = dict(META, players=[dict(operator=dict(name="Ash"), teamIndex=0),
                                   dict(operator=dict(name="Ash"), teamIndex=1)])
        self.assertEqual(ts.round_row(meta, [point(1, operator="Ash")], True)["points"][0]["side"], None)

    def test_header_role_operator_and_conflicting_labels_join_the_side(self):
        # The parser operator can differ from the header role; the marker then carries the
        # canonical header role name, which must still find the player's team.
        meta = dict(META, players=[dict(operator=dict(name="Nomad"), roleName="CAPITAO", teamIndex=0),
                                   dict(operator=dict(name="Wamai"), roleName="WAMAI", teamIndex=1)])
        row = ts.round_row(meta, [point(1, operator="Capitao"), point(2, operator="Nomad")], True)
        self.assertEqual([p["side"] for p in row["points"]], ["attack", "attack"])
        # Names that map to opposite sides stay unknown rather than guessing one.
        clash = dict(META, players=[dict(operator=dict(name="Ash"), roleName="THERMITE", teamIndex=0),
                                    dict(operator=dict(name="Thermite"), roleName="ASH", teamIndex=1)])
        self.assertIsNone(ts.round_row(clash, [point(1, operator="Ash")], True)["points"][0]["side"])

    def test_unknown_map_is_kept_apart(self):
        meta = dict(META, map=dict(name="Map(1)", id=1), site=None)
        self.assertEqual(ts.round_row(meta, [], False)["map"], ts.UNKNOWN_MAP)


class AggregateTests(unittest.TestCase):
    def rows(self):
        base = ts.round_row(META, [point(10), point(59.7, x=40.51, y=-17.97)], True)
        return [dict(base, sha="a"), dict(base, sha="a"), dict(base, sha="b", points=[]),
                dict(base, sha="c", timed=False, points=[]), dict(error="OSError"), dict(sha="d", error="no frames")]

    def test_duplicates_count_once_and_failures_stay_visible(self):
        data = ts.aggregate(self.rows(), now="2026-12-17T00:00:00Z")
        villa = data["maps"]["villa"]
        self.assertEqual((villa["rounds"], villa["timedRounds"], villa["roundsWithPoints"]), (3, 2, 1))
        self.assertEqual(data["totals"], dict(duplicate=1, rounds=3, points=2))
        self.assertEqual(data["failures"], {"OSError": 1, "no frames": 1})
        self.assertEqual([p["phase"] for p in villa["points"]], ["prep", "action"])
        self.assertEqual({p["round"] for p in villa["points"]}, {0})
        self.assertEqual(villa["sides"], {"attack": 2})
        self.assertEqual(villa["builds"]["10079330"],
                         dict(rounds=3, timedRounds=2, roundsWithPoints=1, points=2))
        self.assertEqual({p["side"] for p in villa["points"]}, {"attack"})

    def test_no_paths_hashes_or_names_in_the_file(self):
        text = json.dumps(ts.aggregate(self.rows()))
        for forbidden in ('"sha"', ".rec", "Match-", "username", "profile"):
            self.assertNotIn(forbidden, text)

    def test_cache_round_trip_states(self):
        with tempfile.TemporaryDirectory() as root:
            empty = ts.load(root)
            self.assertEqual((empty["status"], empty["code"]), ("unavailable", "not_built"))
            self.assertIn("typical_setups.py build", empty["reason"])
            ts.write(root, ts.aggregate(self.rows()))
            self.assertEqual(ts.load(root)["status"], "ready")
            data = json.loads(ts.cache_file(root).read_text())
            data["rules"] = "old"
            ts.cache_file(root).write_text(json.dumps(data))
            self.assertEqual(ts.load(root)["status"], "stale")
            ts.cache_file(root).write_text("{")
            self.assertEqual(ts.load(root)["code"], "unreadable")
            ts.cache_file(root).write_text(json.dumps(dict(schema="other/9", maps={})))
            self.assertEqual(ts.load(root)["code"], "wrong_schema")

    def test_rules_digest_covers_marker_resolution(self):
        from research.native import gadget_evidence as ge
        before = ts.rules_digest()
        original = ge.MARKER_VERSION
        try:
            ge.MARKER_VERSION = original + 1
            self.assertNotEqual(ts.rules_digest(), before)
        finally:
            ge.MARKER_VERSION = original
        self.assertEqual(ts.rules_digest(), before)

    def test_view_projects_each_point_on_its_floor_from_current_geometry(self):
        if not map3d.load_map("villa"):
            self.skipTest("Villa geometry is not bundled")
        data = ts.aggregate(self.rows())
        view = ts.map_view(data, "villa")
        self.assertIsNone(ts.map_view(data, "lair"))
        # The Villa window case's claymore (1F) lands inside the 1600 x 900 sheet.
        placed = next(p for p in view["points"] if abs(p["x"] - 40.51) < .01)
        self.assertEqual(placed["floor"], "1F")
        self.assertTrue(0 <= placed["u"] <= 1600 and 0 <= placed["v"] <= 900)
        self.assertIn("1F", view["floors"])
        self.assertEqual(view["sheet"], [1600, 900])
        index = ts.index(data)
        self.assertIsInstance(index["maps"][0]["points"], int)  # a count: the list stays out of the index
        self.assertEqual(index["maps"][0]["points"], 2)

    def test_point_outside_every_floor_band_has_no_pixel(self):
        floors, points = ts.project("villa", [dict(x=0, y=0, z=500)])
        self.assertEqual((points[0]["floor"], points[0]["u"], points[0]["v"]), (None, None, None))
        self.assertEqual(ts.project(ts.UNKNOWN_MAP, [dict(x=0, y=0, z=0)])[0], [])


class SetupsApiTests(ServerTestBase):
    def test_empty_state_without_a_cache_file(self):
        status, _, index = self._json("GET", "/api/setups")
        self.assertEqual((status, index["status"], index["maps"]), (200, "unavailable", []))
        self.assertTrue(index["reason"])
        status, _, one = self._json("GET", "/api/setups/villa")
        self.assertEqual((status, one["status"], one["slug"]), (200, "unavailable", "villa"))
        self.assertEqual(self._json("GET", "/api/setups/not-a-map")[0], 404)
        self.assertEqual(self._json("POST", "/api/setups", {})[0], 405)

    def test_reads_only_the_cache_and_never_scans(self):
        rows = [ts.round_row(META, [point(59.7)], True) | dict(sha="a")]
        ts.write(self.temp / "cache", ts.aggregate(rows))
        status, _, index = self._json("GET", "/api/setups")
        self.assertEqual((status, index["status"], index["totals"]["points"]), (200, "ready", 1))
        self.assertEqual(index["maps"][0]["slug"], "villa")
        status, _, one = self._json("GET", "/api/setups/villa")
        self.assertEqual((status, len(one["points"]), one["rounds"]), (200, 1, 1))
        self.assertEqual(self._call_count(), 0)  # the fake parser was never run
        self.assertEqual(self._json("GET", "/api/setups/lair")[0], 404)


if __name__ == "__main__":
    unittest.main()
