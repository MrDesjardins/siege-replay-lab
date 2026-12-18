"""Typical setups aggregate: pure functions, the cache file and the API contract."""
import hashlib
import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import map3d
import typical_setups as ts
from test_server import ServerTestBase

META = dict(
    codeVersion=10079330, site="2F Aviator Room, 2F Games Room", map=dict(name="Map(409325881472)", id=1),
    teams=[dict(role="Attack"), dict(role="Defense")],
    players=[dict(operator=dict(name="Hibana"), roleName="HIBANA", teamIndex=0),
             dict(operator=dict(name="Wamai"), roleName="WAMAI", teamIndex=1),
             dict(operator=dict(name="Mystery"), teamIndex=None)])


def point(t, label="Claymore?", operator="Hibana", x=40.5, y=-18.0, z=10.6, **extra):
    return dict(time=t, label=label, operator=operator, x=x, y=y, z=z, **extra)


class RoundRowTests(unittest.TestCase):
    def test_side_comes_from_the_team_role_and_missing_stays_unknown(self):
        row = ts.round_row(META, [point(59.7), point(8.5, "Mag-NET?", "Wamai"), point(9, "Gas?", "Nobody")], True)
        self.assertEqual([p["side"] for p in row["points"]], ["attack", "defense", None])
        self.assertEqual((row["map"], row["timed"], row["site"]), ("villa", True, META["site"]))

    def test_operator_on_both_teams_has_unknown_side(self):
        meta = dict(META, players=[dict(operator=dict(name="Ash"), teamIndex=0),
                                   dict(operator=dict(name="Ash"), teamIndex=1)])
        self.assertEqual(ts.round_row(meta, [point(1, operator="Ash")], True)["points"][0]["side"], None)

    def test_header_role_basis_and_parser_labels_use_their_own_side_join(self):
        # The parser operator can differ from the header role; the marker carries
        # the canonical header role and basis, which must still find the player's team.
        meta = dict(META, players=[dict(operator=dict(name="Nomad"), roleName="CAPITAO", teamIndex=0),
                                   dict(operator=dict(name="Wamai"), roleName="WAMAI", teamIndex=1)])
        row = ts.round_row(meta, [point(1, operator="Capitao", basis="header role"), point(2, operator="Nomad")], True)
        self.assertEqual([p["side"] for p in row["points"]], ["attack", "attack"])
        self.assertEqual(row["points"][0]["basis"], "header role")
        self.assertNotIn("basis", row["points"][1])
        # The two namespaces stay separate: a parser label on one team and a role
        # label on the other do not cancel a marker that names its own basis.
        clash = dict(META, players=[dict(operator=dict(name="Ash"), roleName="THERMITE", teamIndex=0),
                                    dict(operator=dict(name="Thermite"), roleName="ASH", teamIndex=1)])
        self.assertEqual(ts.round_row(clash, [point(1, operator="Ash")], True)["points"][0]["side"], "attack")
        self.assertEqual(ts.round_row(clash, [point(1, operator="Ash", basis="header role")], True)["points"][0]["side"],
                         "defense")
        same = dict(META, players=[dict(operator=dict(name="Ash"), teamIndex=0),
                                   dict(operator=dict(name="Ash"), teamIndex=1)])
        self.assertIsNone(ts.round_row(same, [point(1, operator="Ash")], True)["points"][0]["side"])

    def test_unknown_map_is_kept_apart(self):
        meta = dict(META, map=dict(name="Map(1)", id=1), site=None)
        self.assertEqual(ts.round_row(meta, [], False)["map"], ts.UNKNOWN_MAP)


class AggregateTests(unittest.TestCase):
    def rows(self):
        base = ts.round_row(META, [point(10), point(59.7, x=40.51, y=-17.97, basis="header role")], True)
        return [dict(base, sha="a"), dict(base, sha="a"), dict(base, sha="b", points=[]),
                dict(base, sha="c", timed=False, points=[]), dict(error="OSError"),
                dict(sha="d", error="no frames")]

    def test_duplicates_count_once_and_failures_stay_visible_without_a_map(self):
        data = ts.aggregate(self.rows(), now="2026-12-17T00:00:00Z")
        villa = data["maps"]["villa"]
        self.assertEqual((villa["rounds"], villa["timedRounds"], villa["roundsWithPoints"]), (3, 2, 1))
        self.assertEqual(data["totals"], dict(duplicate=1, attempted=5, rounds=3, failed=2, points=2))
        self.assertEqual(data["failures"], {"OSError": 1, "no frames": 1})
        self.assertNotIn(ts.UNKNOWN_MAP, data["maps"])
        self.assertEqual([p["phase"] for p in villa["points"]], ["prep", "action"])
        self.assertEqual({p["round"] for p in villa["points"]}, {0})
        self.assertEqual(villa["sides"], {"attack": 2})
        self.assertEqual(villa["points"][1]["basis"], "header role")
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
            data["rules"] = ts.rules_digest()
            data["manifest"] = "0" * 64
            ts.cache_file(root).write_text(json.dumps(data))
            self.assertEqual(ts.load(root)["status"], "stale")
            ts.cache_file(root).write_text(json.dumps(dict(data, schema="typical-setups/1")))
            self.assertEqual(ts.load(root)["code"], "wrong_schema")
            ts.cache_file(root).write_text(json.dumps(dict(data, schema=ts.SCHEMA, maps={"villa": {"rounds": "bad"}})))
            self.assertEqual(ts.load(root)["code"], "malformed")
            data.pop("manifest")
            ts.cache_file(root).write_text(json.dumps(data))
            self.assertEqual(ts.load(root)["code"], "unverified")
            ts.cache_file(root).write_text("{")
            self.assertEqual(ts.load(root)["code"], "unreadable")
            with patch.object(ts, "load_manifest", side_effect=ValueError("missing manifest")):
                self.assertEqual(ts.load(root)["code"], "manifest_unavailable")

    def test_rules_digest_covers_marker_resolution_and_aggregate_rules(self):
        from research.native import gadget_evidence as ge
        before = ts.rules_digest()
        original = ge.MARKER_VERSION
        try:
            ge.MARKER_VERSION = original + 1
            self.assertNotEqual(ts.rules_digest(), before)
        finally:
            ge.MARKER_VERSION = original
        self.assertEqual(ts.rules_digest(), before)
        for name, value in (("AGGREGATE_VERSION", ts.AGGREGATE_VERSION + 1),
                            ("SIDE_JOIN_VERSION", ts.SIDE_JOIN_VERSION + 1),
                            ("PHASE_RULE_VERSION", ts.PHASE_RULE_VERSION + 1)):
            with patch.object(ts, name, value):
                self.assertNotEqual(ts.rules_digest(), before)
        with patch.object(ts, "FILTER_FIELDS", (*ts.FILTER_FIELDS, "extra")):
            self.assertNotEqual(ts.rules_digest(), before)

    def test_manifest_and_corpus_membership_fail_closed_and_allow_relocation(self):
        with tempfile.TemporaryDirectory() as root:
            root = Path(root)
            rec = root / "Match-2026-12-17_00-00-00-1" / "Match-2026-12-17_00-00-00-1-R01.rec"
            rec.parent.mkdir()
            rec.write_bytes(b"public fixture bytes")
            digest = hashlib.sha256(rec.read_bytes()).hexdigest()
            catalog = hashlib.sha256(ts.CATALOG_PATH.read_bytes()).hexdigest()
            manifest = root / "manifest.json"
            manifest.write_text(json.dumps(dict(schema=ts.MANIFEST_SCHEMA, catalog="research/public_replays.json",
                                                catalogSha256=catalog, count=1, rejectedCount=0,
                                                rounds=[digest], rejected=[])))
            info = ts.load_manifest(manifest)
            self.assertEqual(ts.verify_corpus(root, info), [rec])
            (root / "relocated" / "nested").mkdir(parents=True)
            copy = root / "relocated" / "nested" / "renamed.rec"
            copy.write_bytes(rec.read_bytes())
            self.assertEqual(ts.verify_corpus(root / "relocated", info), [copy])
            rejected = copy.with_name("renamed-rejected.rec")
            rejected.write_bytes(b"verified but unparseable public fixture")
            info_with_rejection = dict(info, rejected={hashlib.sha256(rejected.read_bytes()).hexdigest()})
            self.assertEqual(ts.verify_corpus(root / "relocated", info_with_rejection), [copy])
            rejected.unlink()
            bad = root / "local" / "Match-private" / "private.rec"
            bad.parent.mkdir(parents=True)
            bad.write_bytes(b"private local recording")
            with self.assertRaisesRegex(ValueError, "trusted public round manifest"):
                ts.verify_corpus(root, info)
            with self.assertRaisesRegex(ValueError, "trusted public round manifest"):
                ts.build(root, "unused-parser", root / "cache", manifest=manifest)
            self.assertFalse(ts.cache_file(root / "cache").exists())
            # A manifest that no longer matches the catalogue is refused.
            data = json.loads(manifest.read_text())
            data["catalogSha256"] = "0" * 64
            manifest.write_text(json.dumps(data))
            with self.assertRaisesRegex(ValueError, "does not match the current public replay catalogue"):
                ts.load_manifest(manifest)
            with self.assertRaisesRegex(ValueError, "missing or unreadable"):
                ts.load_manifest(root / "absent.json")

    def test_scan_round_uses_usable_fit_and_extended_custom_exclusion(self):
        fit = dict(a=.005, b=0, anchors=[(0, 10, 45), (0, 210, 44), (0, 9010, 180), (0, 9210, 179)],
                   phase=["prep", "prep", "action", "action"])
        meta = dict(codeVersion=10079330, players=[], teams=[], map=dict(name="Map(409325881472)"), site=None)
        with tempfile.TemporaryDirectory() as root:
            rec = Path(root) / "R01.rec"
            rec.write_bytes(b"recording")
            with patch.object(ts.subprocess, "run", return_value=type("Done", (), {"stdout": json.dumps(meta).encode()})()), \
                 patch.object(ts.extract, "load_stream", return_value=b""), \
                 patch.object(ts.extract, "find_frames", return_value=[(0, 1, 0)]), \
                 patch.object(ts.extract, "parse_anchors", return_value=[]), \
                 patch.object(ts.extract, "clock_fit", return_value=fit), \
                 patch.object(ts.extract, "has_extended_custom_clock", return_value=False), \
                 patch.object(ts.scene_probe, "snapshot_records", return_value=[]):
                self.assertTrue(ts.scan_round(("parser", str(rec)))["timed"])
                bad_fit = dict(fit, anchors=fit["anchors"][:1], phase=["prep"])
                with patch.object(ts.extract, "clock_fit", return_value=bad_fit):
                    self.assertFalse(ts.scan_round(("parser", str(rec)))["timed"])
                with patch.object(ts.extract, "has_extended_custom_clock", return_value=True):
                    self.assertFalse(ts.scan_round(("parser", str(rec)))["timed"])
            with patch.object(ts.subprocess, "run", side_effect=OSError("missing")):
                row = ts.scan_round(("parser", str(rec)))
                self.assertEqual(row["error"], "OSError")
                self.assertEqual(row["sha"], hashlib.sha256(b"recording").hexdigest())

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
        self.assertEqual(view["totals"]["attempted"], 5)
        index = ts.index(data)
        self.assertIsInstance(index["maps"][0]["points"], int)  # a count: the list stays out of the index
        self.assertEqual(index["maps"][0]["points"], 2)

    def test_point_outside_every_floor_band_or_sheet_has_no_pixel_or_floor(self):
        if not map3d.load_map("villa"):
            self.skipTest("Villa geometry is not bundled")
        floors, points = ts.project("villa", [dict(x=0, y=0, z=500)])
        self.assertEqual((points[0]["floor"], points[0]["u"], points[0]["v"]), (None, None, None))
        floors, points = ts.project("villa", [dict(x=1000000, y=0, z=10.6)])
        self.assertEqual((points[0]["floor"], points[0]["u"], points[0]["v"]), (None, None, None))
        self.assertEqual(ts.project(ts.UNKNOWN_MAP, [dict(x=0, y=0, z=0)])[0], [])
        self.assertEqual(ts.project(ts.UNKNOWN_MAP, [dict(x=0, y=0, z=0)])[1][0]["floor"], None)

    def test_all_off_plan_map_stays_in_off_plan_view(self):
        meta = dict(META, map=dict(name="Map(1)", id=1), site=None)
        row = ts.round_row(meta, [point(10)], True) | dict(sha="z")
        data = ts.aggregate([row])
        view = ts.map_view(data, ts.UNKNOWN_MAP)
        self.assertEqual(view["floors"], [])
        self.assertEqual((view["points"][0]["floor"], view["points"][0]["u"]), (None, None))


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

    def test_stale_and_malformed_cache_states(self):
        rows = [ts.round_row(META, [point(59.7)], True) | dict(sha="a")]
        data = ts.aggregate(rows)
        ts.write(self.temp / "cache", data)
        path = ts.cache_file(self.temp / "cache")
        stale = dict(data, rules="old")
        path.write_text(json.dumps(stale))
        status, _, index = self._json("GET", "/api/setups")
        self.assertEqual((status, index["status"]), (200, "stale"))
        self.assertTrue(index["reason"])
        status, _, one = self._json("GET", "/api/setups/villa")
        self.assertEqual((status, one["status"], one["reason"]), (200, "stale", index["reason"]))
        self.assertEqual(len(one["points"]), 1)
        malformed = dict(data, maps={"villa": {"title": "Villa", "rounds": 1, "timedRounds": 1,
                                               "roundsWithPoints": 1, "sites": {}, "sides": {}, "builds": {},
                                               "points": [{"round": 0}]}})
        path.write_text(json.dumps(malformed))
        status, _, index = self._json("GET", "/api/setups")
        self.assertEqual((status, index["status"], index["code"]), (200, "unavailable", "malformed"))
        status, _, one = self._json("GET", "/api/setups/villa")
        self.assertEqual((status, one["status"], one["code"]), (200, "unavailable", "malformed"))
        self.assertEqual(self._json("GET", "/api/setups/not-a-map")[0], 404)
        for field, value in (("builtAt", 123), ("source", {})):
            path.write_text(json.dumps(dict(data, **{field: value})))
            for endpoint in ("/api/setups", "/api/setups/villa"):
                self.assertEqual(self._json("GET", endpoint)[2]["code"], "malformed")
        path.write_text(json.dumps(dict(data, schema="typical-setups/1")))
        self.assertEqual(self._json("GET", "/api/setups")[2]["code"], "wrong_schema")
        unverified = dict(data)
        unverified.pop("manifest")
        path.write_text(json.dumps(unverified))
        self.assertEqual(self._json("GET", "/api/setups")[2]["code"], "unverified")


if __name__ == "__main__":
    unittest.main()
