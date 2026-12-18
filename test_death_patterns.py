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
        self.assertEqual(result["deaths"]["onUnregisteredMaps"], 4)

    def test_death_counts_report_what_was_left_out(self):
        skipped = [{"player": "Me", "profileId": "p-Me", "reason": "noTimedPosition"},
                   {"player": "Other", "profileId": "p-Other", "reason": "noSupportedFloor"}]
        result = dp.aggregate([match_entry("m1", [death("m1")], roster=("Me", "Other"), skipped=skipped)], "Me")
        self.assertEqual(result["deaths"], {"eligible": 1, "noTimedPosition": 1, "noSupportedFloor": 0,
                                            "onUnregisteredMaps": 0, "total": 2})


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
