import json
import math
import re
import unittest
from pathlib import Path

import death_patterns as dp

ROOT = Path(__file__).resolve().parent
FIXTURE = json.loads((ROOT / "fixtures" / "setup_review_cases.json").read_text(encoding="utf-8"))


def revive(value):
    if isinstance(value, dict):
        return {key: revive(item) for key, item in value.items()}
    if isinstance(value, list):
        return [revive(item) for item in value]
    return dp.parse_json_number(value)


FLOORS = revive(FIXTURE["floors"])


def build(case):
    event = {**revive(FIXTURE["event"]), **revive(case.get("event") or {})}
    for key in case.get("dropEventKeys") or []:
        event.pop(key, None)
    round_record = {**revive(FIXTURE["round"]), **revive(case.get("round") or {}), "events": [event]}
    return round_record, event


class SetupEligibilityParityTest(unittest.TestCase):
    """The same cases run against setupReview.ts in ui/scripts/test-setup-review.mjs."""

    def test_every_shared_case(self):
        self.assertGreaterEqual(len(FIXTURE["cases"]), 30)
        for case in FIXTURE["cases"]:
            with self.subTest(case["name"]):
                round_record, event = build(case)
                result = dp.find_setups(round_record, event, FLOORS)
                expect = case["expect"]
                self.assertEqual(result["count"], expect["count"])
                if "reason" in expect:
                    self.assertEqual(result["reason"], expect["reason"])
                if "times" in expect:
                    self.assertEqual([item["candidate"]["time"] for item in result["choices"]], expect["times"])
                if "distances" in expect:
                    self.assertEqual([round(item["distance"], 6) for item in result["choices"]], expect["distances"])

    def test_placement_labels_match_the_ui_icon_table(self):
        source = (ROOT / "ui" / "src" / "lib" / "gadgetIcons.ts").read_text(encoding="utf-8")
        placement = set(re.findall(r"\['([^']+)',\s*\{\s*placement:\s*true", source))
        self.assertEqual(placement, set(dp.PLACEMENT_LABELS))

    def test_constants_match_the_ui(self):
        radius = re.search(r"SETUP_RADIUS = (\d+)", (ROOT / "ui" / "src" / "lib" / "setupReview.ts").read_text(encoding="utf-8"))
        gap = re.search(r"MAX_GAP_SECONDS = ([\d.]+)", (ROOT / "ui" / "src" / "lib" / "nativeTracks.ts").read_text(encoding="utf-8"))
        self.assertEqual(float(radius.group(1)), dp.SETUP_RADIUS)
        self.assertEqual(float(gap.group(1)), dp.MAX_GAP_SECONDS)

    def test_floor_bounds_are_inclusive_and_first_band_wins(self):
        floors = [{"name": "2F", "zMin": 3, "zMax": 6}, {"name": "1F", "zMin": 0, "zMax": 3}]
        self.assertEqual(dp.floor_for_z(3, floors), "2F")
        self.assertEqual(dp.floor_for_z(0, floors), "1F")
        self.assertIsNone(dp.floor_for_z(6.001, floors))
        self.assertIsNone(dp.floor_for_z(float("nan"), floors))
        self.assertEqual(dp.floor_for_z(99, FLOORS), "Outside bands")

    def test_round_duration_falls_back_to_the_longest_track(self):
        self.assertEqual(dp.round_duration({"durationSeconds": 180}), 180)
        self.assertEqual(dp.round_duration({"tracks": {"A": [[10, 0, 0, 0]], "B": [[260.5, 0, 0, 0]]}}), 260.5)
        self.assertEqual(dp.round_duration({"durationSeconds": 0, "tracks": {}}), 225)


def native_round(number, victim_name, side, *, floor_z=1.0, setups=(), position=(0, 0), operator="Hibana"):
    event = {"type": "kill", "timestampSource": "packet", "packetBracketed": True, "t": 120.0, "clock": "1:45",
             "phase": "action", "victim": victim_name, "killer": "K", "victimPos": [position[0], position[1], floor_z],
             "victimPosT": 119.9}
    return {
        "number": number, "durationSeconds": 200,
        "players": [{"name": victim_name, "profileId": "p-" + victim_name, "side": side, "operator": operator},
                    {"name": "K", "profileId": "p-K", "side": "Attack" if side == "Defense" else "Defense",
                     "operator": "Ash"}],
        "tracks": {victim_name: [[119.9, position[0], position[1], floor_z, 0]]},
        "events": [event],
        "gadgetCandidates": [{"time": 30.0, "operator": operator, "label": "Jammer?",
                              "x": position[0] + dx, "y": position[1], "z": floor_z} for dx in setups],
    }


class ExtractMatchTest(unittest.TestCase):
    floors = [{"name": "1F", "zMin": 0, "zMax": 3}, {"name": "Outside bands", "zMin": -math.inf, "zMax": math.inf}]

    def test_keeps_eligible_deaths_and_counts_the_rest_by_reason(self):
        good = native_round(1, "Me", "Defense", setups=(1.5, 9.0))
        no_position = native_round(2, "Me", "Defense")
        no_position["events"][0]["victimPos"] = None
        outside = native_round(3, "Me", "Defense", floor_z=20)
        record = dp.extract_match({}, [good, no_position, outside], [("a", "ra"), ("b", "rb"), ("c", "rc")],
                                  self.floors, slug="villa", registered=True)
        self.assertEqual(record["counts"], {"deaths": 3, "eligible": 1, "noTimedPosition": 1, "noSupportedFloor": 1})
        self.assertEqual([item["reason"] for item in record["skipped"]], ["noTimedPosition", "noSupportedFloor"])
        (death,) = record["deaths"]
        self.assertEqual((death["file"], death["revision"], death["eventIndex"], death["round"]), ("a", "ra", 0, 1))
        self.assertEqual(death["setupCount"], 1)
        self.assertEqual(death["setups"][0]["label"], "Jammer?")
        self.assertEqual(death["setups"][0]["distance"], 1.5)
        self.assertEqual(death["side"], "Defense")
        self.assertEqual(sorted(record["roundsPlayed"].items()), [("K", 3), ("Me", 3)])

    def test_unregistered_floors_never_name_a_room(self):
        record = dp.extract_match({}, [native_round(1, "Me", "Defense")], [("a", "ra")], self.floors,
                                  slug="villa", registered=False)
        self.assertFalse(record["map"]["registered"])
        self.assertIsNone(record["deaths"][0]["room"])

    def test_a_death_for_a_player_outside_the_roster_is_not_attributed(self):
        round_record = native_round(1, "Me", "Defense")
        round_record["events"][0]["victim"] = "Ghost"
        record = dp.extract_match({}, [round_record], [("a", "ra")], self.floors, slug=None, registered=False)
        self.assertEqual(record["counts"]["victimNotInRoster"], 1)
        self.assertEqual(record["deaths"], [])

    def test_a_death_without_a_victim_does_not_use_the_killer(self):
        round_record = native_round(1, "Me", "Defense")
        round_record["events"][0].update(type="death", victim=None, killer="Me")
        record = dp.extract_match({}, [round_record], [("a", "ra")], self.floors, slug="villa", registered=True)
        self.assertEqual(record["deaths"], [])

    def test_an_ambiguous_same_name_victim_is_omitted_and_roster_pairs_survive(self):
        round_record = native_round(1, "Me", "Defense")
        round_record["players"].append({"name": "Me", "profileId": "p-Other", "side": "Attack", "operator": "Ash"})
        record = dp.extract_match({}, [round_record], [("a", "ra")], self.floors, slug=None, registered=False)
        self.assertEqual(record["deaths"], [])
        self.assertEqual(record["counts"]["ambiguousVictim"], 1)
        self.assertIn({"name": "Me", "profileId": "p-Me"}, record["roster"])
        self.assertIn({"name": "Me", "profileId": "p-Other"}, record["roster"])

    def test_kill_and_death_events_for_one_victim_count_once_and_prefer_the_kill(self):
        round_record = native_round(1, "Me", "Defense")
        kill = {**round_record["events"][0], "feedIndex": 7}
        death_event = {**kill, "type": "death", "feedIndex": 8, "victim": "Me"}
        round_record["events"] = [death_event, kill]
        record = dp.extract_match({}, [round_record], [("a", "ra")], self.floors, slug="villa", registered=True)
        self.assertEqual(record["counts"], {"deaths": 1, "eligible": 1})
        (only,) = record["deaths"]
        self.assertEqual((only["eventIndex"], only["feedIndex"], only["player"]), (1, 7, "Me"))

    def test_an_unpositioned_kill_falls_back_to_a_supported_death(self):
        round_record = native_round(1, "Me", "Defense")
        kill = {**round_record["events"][0], "victimPos": None, "feedIndex": 7}
        death_event = {**kill, "type": "death", "victim": "Me", "victimPos": [0, 0, 1.0], "feedIndex": 8}
        round_record["events"] = [kill, death_event]
        record = dp.extract_match({}, [round_record], [("a", "ra")], self.floors, slug="villa", registered=True)
        self.assertEqual(record["counts"], {"deaths": 1, "eligible": 1})
        self.assertEqual(record["deaths"][0]["feedIndex"], 8)


def match_entry(match_id, deaths, *, slug="villa", registered=True, roster=("Me",), skipped=()):
    return {"matchId": match_id, "name": "name-" + match_id, "playedAt": "2026-12-1%sT10:00:00" % match_id[-1],
            "mapName": "Villa",
            "record": {"map": {"slug": slug, "registered": registered},
                       "roster": [{"name": name, "profileId": "p-" + name} for name in roster],
                       "skipped": list(skipped), "deaths": deaths}}


def death(match_id, floor="1F", side="Defense", setups=0, room=None, player="Me", round_number=1, t=100.0):
    return {"round": round_number, "file": match_id + ".rec", "revision": "rev", "eventIndex": 0, "t": t, "clock": "1:00",
            "phase": "action", "player": player, "profileId": "p-" + player, "side": side, "operator": "Mute",
            "floor": floor, "point": [1, 2, 3], "room": room, "roomDistance": 1.0 if room else None,
            "setupCount": setups, "setups": [{"label": "Jammer?", "operator": "Mute", "distance": 2.0, "age": 30.0,
                                              "time": 70.0, "point": [0, 0, 3]}] * min(setups, 3)}


class AggregateTest(unittest.TestCase):
    def test_a_pattern_needs_three_deaths_across_two_matches(self):
        one_match = [match_entry("m1", [death("m1", round_number=n) for n in (1, 2, 3)])]
        self.assertEqual(dp.aggregate(one_match, "Me")["patterns"], [])
        two_deaths = [match_entry("m1", [death("m1")]), match_entry("m2", [death("m2")])]
        self.assertEqual(dp.aggregate(two_deaths, "Me")["patterns"], [])
        enough = [match_entry("m1", [death("m1"), death("m1", round_number=2)]), match_entry("m2", [death("m2")])]
        result = dp.aggregate(enough, "Me")
        (pattern,) = result["patterns"]
        self.assertEqual((pattern["kind"], pattern["map"], pattern["floor"], pattern["side"]),
                         ("area", "villa", "1F", "Defense"))
        self.assertEqual((pattern["deaths"], pattern["matches"], pattern["nearSetup"]), (3, 2, 0))
        self.assertEqual(len(pattern["rows"]), 3)
        self.assertNotIn("profileId", pattern["rows"][0])
        self.assertEqual(pattern["rows"][0]["matchId"], "m1")

    def test_setup_patterns_count_only_deaths_near_an_earlier_placement(self):
        entries = [match_entry("m1", [death("m1", setups=1), death("m1", round_number=2, setups=1), death("m1", round_number=3)]),
                   match_entry("m2", [death("m2", setups=2)])]
        patterns = {p["kind"]: p for p in dp.aggregate(entries, "Me")["patterns"]}
        self.assertEqual(patterns["setup"]["deaths"], 3)
        self.assertEqual(patterns["setup"]["matches"], 2)
        self.assertEqual(patterns["area"]["deaths"], 4)
        self.assertEqual(patterns["area"]["nearSetup"], 3)

    def test_sides_floors_and_rooms_do_not_mix(self):
        entries = [match_entry("m1", [death("m1", side="Defense", room="Aqua"), death("m1", round_number=2, side="Attack"),
                                      death("m1", round_number=3, floor="2F")]),
                   match_entry("m2", [death("m2", side="Defense", room="Aqua"), death("m2", round_number=2, side="Defense", room="Aqua")])]
        patterns = dp.aggregate(entries, "Me")["patterns"]
        self.assertEqual({(p["kind"], p["floor"], p["side"], p["area"]) for p in patterns},
                         {("area", "1F", "Defense", None), ("room", "1F", "Defense", "Aqua")})
        room = next(p for p in patterns if p["kind"] == "room")
        self.assertEqual((room["deaths"], room["matches"]), (3, 2))

    def test_other_players_and_matches_without_the_player_are_excluded(self):
        entries = [match_entry("m1", [death("m1"), death("m1", player="Other", round_number=2)], roster=("Me", "Other")),
                   match_entry("m2", [death("m2", player="Other")], roster=("Other",)),
                   match_entry("m3", [death("m3")])]
        result = dp.aggregate(entries, "me")
        self.assertEqual(result["matchesConsidered"], 2)
        self.assertEqual(result["excludedMatches"], [{"matchId": "m2", "name": "name-m2",
                                                      "reason": "The player is not in this match's roster."}])
        self.assertEqual(result["deaths"]["eligible"], 2)

    def test_the_same_account_is_followed_across_a_name_change(self):
        renamed = match_entry("m2", [{**death("m2"), "player": "Me2", "profileId": "p-Me"}], roster=())
        renamed["record"]["roster"] = [{"name": "Me2", "profileId": "p-Me"}]
        old = match_entry("m1", [death("m1")])
        result = dp.aggregate([old, renamed], "Me")
        self.assertEqual(result["matchesConsidered"], 2)
        self.assertEqual(result["deaths"]["eligible"], 2)

    def test_unregistered_maps_are_counted_but_never_grouped(self):
        entries = [match_entry("m%d" % n, [death("m%d" % n, round_number=r) for r in (1, 2)], registered=False)
                   for n in (1, 2)]
        result = dp.aggregate(entries, "Me")
        self.assertEqual(result["patterns"], [])
        self.assertEqual(result["deaths"], {"eligible": 0, "noTimedPosition": 0, "noSupportedFloor": 0,
                                            "onUnregisteredMaps": 4, "unidentified": 0, "total": 4})

    def test_death_counts_report_what_was_left_out(self):
        skipped = [{"player": "Me", "profileId": "p-Me", "reason": "noTimedPosition"},
                   {"player": "Other", "profileId": "p-Other", "reason": "noSupportedFloor"}]
        result = dp.aggregate([match_entry("m1", [death("m1")], roster=("Me", "Other"), skipped=skipped)], "Me")
        self.assertEqual(result["deaths"], {"eligible": 1, "noTimedPosition": 1, "noSupportedFloor": 0,
                                            "onUnregisteredMaps": 0, "unidentified": 0, "total": 2})

    def test_ambiguous_same_name_profiles_fail_closed_and_a_verified_profile_narrows(self):
        first = match_entry("m1", [death("m1")])
        second = match_entry("m2", [{**death("m2"), "profileId": "p-Other"}], roster=())
        second["record"]["roster"] = [{"name": "Me", "profileId": "p-Other"}]
        self.assertEqual(dp.resolve_profiles([first["record"], second["record"]], "Me"), (set(), None))
        blocked = dp.aggregate([first, second], "Me")
        self.assertEqual(blocked["identity"]["status"], "ambiguous")
        self.assertEqual((blocked["patterns"], blocked["deaths"]["eligible"], blocked["matchesConsidered"]), ([], 0, 0))
        self.assertNotIn("p-Me", json.dumps(blocked))
        self.assertNotIn("p-Other", json.dumps(blocked))
        narrowed = dp.aggregate([first, second], "Me", profile="p-Me")
        self.assertEqual(narrowed["identity"]["status"], "profile")
        self.assertEqual((narrowed["deaths"]["eligible"], narrowed["matchesConsidered"]), (1, 1))
        self.assertNotIn("p-Me", json.dumps(narrowed))
        other = dp.aggregate([first, second], "Me", profile="p-Other")
        self.assertEqual((other["deaths"]["eligible"], other["matchesConsidered"]), (1, 1))
        self.assertEqual(dp.aggregate([first, second], "Me", profile="p-Missing")["identity"]["status"], "ambiguous")

    def test_a_resolved_profile_does_not_mix_name_only_rows(self):
        profiled = match_entry("m1", [death("m1")])
        name_only = match_entry("m2", [{**death("m2"), "profileId": None}], roster=())
        name_only["record"]["roster"] = [{"name": "Me", "profileId": None}]
        result = dp.aggregate([profiled, name_only], "Me")
        self.assertEqual(result["identity"]["status"], "profile")
        self.assertEqual((result["matchesConsidered"], result["deaths"]["eligible"]), (1, 1))
        self.assertEqual([item["matchId"] for item in result["excludedMatches"]], ["m2"])

    def test_renamed_account_rows_keep_their_verified_display_name_and_hide_private_keys(self):
        old = match_entry("m1", [death("m1", round_number=1), death("m1", round_number=2)])
        renamed = match_entry("m2", [{**death("m2"), "player": "Me2", "profileId": "p-Me"}], roster=())
        renamed["record"]["roster"] = [{"name": "Me2", "profileId": "p-Me"}]
        result = dp.aggregate([old, renamed], "Me")
        (pattern,) = result["patterns"]
        self.assertEqual({row["player"] for row in pattern["rows"]}, {"Me", "Me2"})
        for row in pattern["rows"]:
            self.assertNotIn("profileId", row)
            self.assertFalse(any(str(key).startswith("_") for key in row))
        self.assertNotIn("p-Me", json.dumps(result))

    def test_real_round_dedup_counts_distinct_real_matches_and_keeps_public_rows_clean(self):
        def sourced(match_id, real_match, real_round, deaths, played_at):
            entry = match_entry(match_id, deaths)
            entry["playedAt"] = played_at
            entry["record"]["_sources"] = [{"file": match_id + ".rec", "revision": "rev", "round": 1,
                                            "realMatch": real_match, "realRound": real_round}]
            for item in entry["record"]["deaths"]:
                item["_realMatch"] = real_match
                item["_realRound"] = real_round
            return entry

        duplicate_a = sourced("m1", "K1", "K1#r1", [death("m1")], "2026-12-11T10:00:00")
        duplicate_b = sourced("m2", "K1", "K1#r1", [death("m2")], "2026-12-12T10:00:00")
        other = sourced("m3", "K2", "K2#r1", [death("m3", round_number=1), death("m3", round_number=2)],
                        "2026-12-13T10:00:00")
        result = dp.aggregate([duplicate_a, duplicate_b, other], "Me")
        self.assertEqual(result["matchesConsidered"], 2)
        self.assertEqual(result["deaths"]["eligible"], 3)
        (pattern,) = result["patterns"]
        self.assertEqual((pattern["deaths"], pattern["matches"]), (3, 2))
        self.assertEqual({row["matchId"] for row in pattern["rows"]}, {"m1", "m3"})
        for row in pattern["rows"]:
            self.assertFalse(any(str(key).startswith("_") for key in row))
        self.assertNotIn("K1", json.dumps(result))
        self.assertNotIn("K2", json.dumps(result))


class IdentityReasonTest(unittest.TestCase):
    """What a match without the resolved account says, and when a profile alerts."""

    @staticmethod
    def entry(match_id, roster):
        return {"matchId": match_id, "name": match_id, "playedAt": "",
                "record": {"map": {"slug": "villa", "registered": True}, "roster": roster,
                           "deaths": [], "skipped": []}}

    def test_a_name_without_the_account_is_not_reported_as_absent(self):
        entries = [self.entry("a", [{"name": "Me", "profileId": "p-1"}]),
                   self.entry("b", [{"name": "Me", "profileId": None}]),
                   self.entry("c", [{"name": "Other", "profileId": "p-2"}])]
        result = dp.aggregate(entries, "Me")
        self.assertEqual({item["matchId"]: item["reason"] for item in result["excludedMatches"]},
                         {"b": dp.REASON_UNTIED_NAME, "c": dp.REASON_NOT_IN_ROSTER})

    def test_an_unseen_profile_alerts_only_when_another_account_contradicts_it(self):
        self.assertEqual(dp.resolve_identity([], "Me", "p-9")["status"], "name")
        nameless = [{"roster": [{"name": "Me", "profileId": None}]}]
        self.assertEqual(dp.resolve_identity(nameless, "Me", "p-9")["status"], "name")
        taken = [{"roster": [{"name": "Me", "profileId": "p-1"}]}]
        self.assertEqual(dp.resolve_identity(taken, "Me", "p-9")["status"], "ambiguous")


class BasisTest(unittest.TestCase):
    def test_a_stored_placement_keeps_its_header_role_marker(self):
        round_record = native_round(1, "Me", "Defense", setups=(1.0,))
        round_record["gadgetCandidates"][0]["basis"] = "header role"
        record = dp.extract_match({}, [round_record], [("R01.rec", "rev")], [{"name": "Z", "zMin": 0, "zMax": 3}],
                                  slug=None, registered=False)
        self.assertEqual(record["deaths"][0]["setups"][0]["basis"], "header role")


class RoomResolverTest(unittest.TestCase):
    def test_a_fitted_map_names_the_nearest_printed_room_within_the_radius(self):
        resolver = dp.RoomResolver("coastline")
        self.assertTrue(resolver.points, "coastline has a fitted registration and printed labels")
        floor, labels = next(iter(resolver.points.items()))
        name, x, y = labels[0]
        self.assertEqual(resolver.near(floor, x + 0.5, y)[0], name)
        self.assertIsNone(resolver.near(floor, x + 500, y))
        self.assertIsNone(resolver.near("No such floor", x, y))

    def test_label_positions_agree_with_the_ui_sheet_projection(self):
        """roomLabels.ts places a label with sheetProjector(imageCorners, 1600x900)."""
        import map3d
        data = json.loads(dp.ROOM_LABELS_PATH.read_text(encoding="utf-8"))["maps"]
        checked = 0
        for slug, entry in data.items():
            geometry = map3d.load_map(slug)
            if not geometry or (geometry.get("registration") or {}).get("status") != "fitted":
                continue
            sheets = {floor.get("sheet"): floor for floor in geometry["floors"]}
            for source in entry["floors"]:
                floor = sheets.get(source["sheet"])
                corners = (floor or {}).get("imageCorners")
                if not corners or len(corners) != 4:
                    continue
                tl, tr, br, bl = corners
                matrix = map3d.floor_matrix(geometry, floor)
                for room in source["rooms"]:
                    u, v = room["at"][0] / 1600, room["at"][1] / 900
                    w0, w2 = max(0, 1 - u - v), max(0, u + v - 1)
                    w1, w3 = u - w2, v - w2
                    ui = [w0 * tl[i] + w1 * tr[i] + w2 * br[i] + w3 * bl[i] for i in (0, 1)]
                    ours = map3d.pixel_to_world(matrix, *room["at"])
                    self.assertLess(math.hypot(ui[0] - ours[0], ui[1] - ours[1]), 0.1, (slug, room["name"]))
                    checked += 1
        self.assertGreater(checked, 100)

    def test_an_unregistered_or_unknown_map_has_no_rooms(self):
        self.assertEqual(dp.RoomResolver(None).points, {})
        self.assertEqual(dp.RoomResolver("not-a-map").points, {})


if __name__ == "__main__":
    unittest.main()
