import itertools
import json
import re
import tempfile
import threading
import unittest
import urllib.error
import urllib.request
from pathlib import Path
from unittest import mock

import map3d
import native_tracks
import server
import typical_setups as ts
from research.native import extract, gadget_evidence as ge
from test_death_pattern_service import FakeError, FakeLibrary, make_match
from typical_setups import TypicalSetupsService

BUILD = 10079330
OTHER_SUPPORTED_BUILD = 9879602


def raw(round_number=1, *, build=BUILD, map_name="VillaY10", site="1F Aviator Room, 1F Games Room",
        attacker="Ash", defender="Mute", role=None):
    players = [{"username": "A", "teamIndex": 0, "operator": {"name": attacker}},
               {"username": "D", "teamIndex": 1, "operator": {"name": defender}}]
    if role:
        players[0]["roleName"] = role
    return {"codeVersion": build, "roundNumber": round_number, "site": site, "map": {"name": map_name},
            "teams": [{"role": "Attack"}, {"role": "Defense"}], "players": players}


def candidate(label="Claymore?", operator="Ash", t=10.0, x=1.0, y=2.0, z=0.5, **extra):
    return {"label": label, "operator": operator, "time": t, "x": x, "y": y, "z": z, **extra}


def decoded(number, candidates=(), read=True):
    out = {"number": number, "site": None}
    if read:
        out["breachObjects"] = {"objects": []}
    if candidates:
        out["gadgetCandidates"] = list(candidates)
    return out


class Library(FakeLibrary):
    """The death-pattern fake with the server's real map naming."""

    _coaching_map_slug = staticmethod(server.ReplayLibrary._coaching_map_slug)


def build_from_raws(directory, raws, **kwargs):
    """A native payload with one claymore per round."""
    return {"match": {"map_guess": {"name": "Villa"}},
            "rounds": [decoded(item["roundNumber"] + 1, [candidate()]) for item in raws]}


def build_reading(unreadable=(), unsupported_clock=()):
    """One claymore per readable copy; copies are named ``folder/file``."""
    def build(directory, raws, **kwargs):
        rounds = []
        for path, item in kwargs["round_pairs"]:
            name = f"{path.parent.name}/{path.name}"
            if name in unsupported_clock:
                raise native_tracks.UnsupportedRoundClock("unsupported")
            read = name not in unreadable
            rounds.append(decoded(item["roundNumber"] + 1, [candidate()] if read else [], read=read))
        return {"rounds": rounds}
    return build


def listed(overview):
    return sorted((item["matchId"], item["file"]) for item in overview["excludedFiles"])


class Case(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.dir = Path(self.tmp.name)
        self.raws = {}

    def match(self, match_id, names):
        return make_match(self.dir, match_id, names)

    def service(self, matches, *, metadata=None, build=None, parse=None):
        def read(item):
            return self.raws.get((item.path.parent.name, item.name),
                                 raw(int(item.name[1:3]) - 1))
        library = Library(self.dir, matches, parse or read, metadata=metadata)
        patcher = mock.patch.object(native_tracks, "build_payload", side_effect=build or build_from_raws)
        patcher.start()
        self.addCleanup(patcher.stop)
        return TypicalSetupsService(library, lambda item: "rev-" + item.name, FakeError), library

    def run_job(self, service):
        service.start()
        service.wait(10)

    def stored(self):
        return list((self.dir / "typical-setups").glob("*.json"))


def header(key, number, status="ok"):
    return {"status": status, "matchKey": key, "round": number}


class CountingTest(Case):
    def test_a_copied_round_in_a_second_folder_counts_once(self):
        matches = [self.match("a", ["R01.rec", "R02.rec"]), self.match("b", ["R01.rec"])]
        meta = {("b", "R01.rec"): header("match-a", 1)}
        service, _ = self.service(matches, metadata=meta)
        self.run_job(service)
        overview = service.overview()
        self.assertEqual((overview["rounds"]["rounds"], overview["rounds"]["matches"]), (2, 1))
        self.assertEqual(overview["maps"][0]["placements"], 2)
        self.assertEqual(overview["matches"]["total"], 1)
        self.assertIn("counted once", overview["excludedFiles"][0]["reason"])
        view = service.map_view("villa")
        self.assertEqual(sorted({point["round"] for point in view["points"]}), [0, 1])
        self.assertNotIn("match-a", json.dumps([overview, view]), "the private match key stays on the server")

    def test_a_split_match_is_one_match_and_every_round_once(self):
        matches = [self.match("a", ["R01.rec"]), self.match("b", ["R02.rec"])]
        meta = {("b", "R02.rec"): header("match-a", 2)}
        service, _ = self.service(matches, metadata=meta)
        self.run_job(service)
        counts = service.overview()["rounds"]
        self.assertEqual((counts["rounds"], counts["matches"]), (2, 1))

    def test_a_folder_holding_two_matches_has_no_map_and_counts_nothing(self):
        meta = {("a", "R02.rec"): header("another-match", 1)}
        service, _ = self.service([self.match("a", ["R01.rec", "R02.rec"])], metadata=meta)
        self.run_job(service)
        overview = service.overview()
        self.assertEqual((overview["maps"], overview["rounds"]["rounds"]), ([], 0))
        self.assertIn("more than one match", overview["excludedFiles"][0]["reason"])
        self.assertIsNone(service.map_view("villa"))

    def test_an_unidentified_file_never_places_an_identified_round_on_its_map(self):
        self.raws[("a", "R01.rec")] = raw(0, map_name="BankY10", site="B Lockers, B CCTV Room")
        service, _ = self.service([self.match("a", ["R01.rec", "R02.rec"])], metadata={("a", "R01.rec"): {}})
        self.run_job(service)
        overview = service.overview()
        self.assertEqual([(item["slug"], item["rounds"]) for item in overview["maps"]], [("villa", 1)])

    def test_unidentified_recordings_are_listed_and_counted_nowhere(self):
        service, _ = self.service([self.match("a", ["R01.rec"]), self.match("b", ["R01.rec"])],
                                  metadata={("b", "R01.rec"): {"status": "unsupported"}})
        self.run_job(service)
        overview = service.overview()
        self.assertEqual((overview["rounds"]["rounds"], overview["matches"]["total"]), (1, 1))
        self.assertEqual([item["name"] for item in overview["unidentified"]["files"]], ["Match-b"])
        self.assertEqual(len(service.map_view("villa")["points"]), 1)

    def test_a_round_that_could_not_be_read_is_not_a_round_with_nothing_seen(self):
        self.raws[("a", "R02.rec")] = raw(1, build=1)
        rounds = [decoded(1), decoded(2, read=False), decoded(3, read=False)]
        service, _ = self.service([self.match("a", ["R01.rec", "R02.rec", "R03.rec"])],
                                  build=lambda *a, **k: {"rounds": rounds})
        self.run_job(service)
        counts = service.overview()["rounds"]
        self.assertEqual((counts["rounds"], counts["readRounds"], counts["unsupportedBuild"], counts["unreadable"]),
                         (3, 1, 1, 1))
        view = service.map_view("villa")
        self.assertEqual(view["sites"], {"1F Aviator Room, 1F Games Room": 1}, "site counts are read rounds")
        self.assertEqual(view["builds"][str(BUILD)], {"rounds": 2, "readRounds": 1, "points": 0})

    def test_a_readable_copy_replaces_an_unreadable_one(self):
        def build(directory, raws, **kwargs):
            read = Path(directory).name == "b"
            return {"rounds": [decoded(1, [candidate()] if read else [], read=read)]}
        service, _ = self.service([self.match("a", ["R01.rec"]), self.match("b", ["R01.rec"])],
                                  metadata={("b", "R01.rec"): header("match-a", 1)}, build=build)
        self.run_job(service)
        counts = service.overview()["rounds"]
        self.assertEqual((counts["rounds"], counts["readRounds"]), (1, 1))


class CopyTest(Case):
    """Which copy of one round is counted, and which ones are listed as left out."""

    COPY = {("a", "R01-copy.rec"): header("match-a", 1)}

    def one_folder(self, **kwargs):
        service, library = self.service([self.match("a", ["R01.rec", "R01-copy.rec"])], metadata=self.COPY,
                                        **kwargs)
        self.run_job(service)
        return service, library

    def two_folders(self, **kwargs):
        service, _ = self.service([self.match("a", ["R01.rec"]), self.match("b", ["R01.rec"])],
                                  metadata={("b", "R01.rec"): header("match-a", 1)}, **kwargs)
        self.run_job(service)
        return service

    def assert_counts(self, service, rounds, read, unreadable):
        counts = service.overview()["rounds"]
        self.assertEqual((counts["rounds"], counts["readRounds"], counts["unreadable"]), (rounds, read, unreadable))

    def test_a_readable_copy_in_the_same_folder_is_decoded_when_the_first_fails_the_gate(self):
        service, _ = self.one_folder(build=build_reading(unreadable={"a/R01.rec"}))
        self.assert_counts(service, 1, 1, 0)
        self.assertEqual(len(service.map_view("villa")["points"]), 1)
        self.assertEqual(listed(service.overview()), [("a", "R01.rec")])

    def test_a_copy_that_may_yet_be_readable_is_retried_while_the_other_fails_the_gate(self):
        failing = [True]

        def parse(item):
            if failing[0] and item.name == "R01-copy.rec":
                raise FakeError(504, "parser timed out")
            return raw(0)
        service, _ = self.one_folder(parse=parse, build=build_reading(unreadable={"a/R01.rec"}))
        self.assert_counts(service, 1, 0, 1)
        overview = service.overview()
        self.assertEqual((overview["matches"]["pending"], listed(overview)), (1, [("a", "R01-copy.rec")]))
        self.assertIn("retried", overview["excludedFiles"][0]["reason"])
        failing[0] = False
        self.run_job(service)
        self.assert_counts(service, 1, 1, 0)
        self.assertEqual(service.overview()["matches"]["pending"], 0)

    def test_two_copies_that_fail_the_gate_are_one_unread_round(self):
        service, _ = self.one_folder(build=build_reading(unreadable={"a/R01.rec", "a/R01-copy.rec"}))
        self.assert_counts(service, 1, 0, 1)
        self.assertEqual(listed(service.overview()), [("a", "R01-copy.rec")])

    def test_the_counted_copy_of_another_folder_is_not_listed_as_the_duplicate(self):
        service = self.two_folders(build=build_reading(unreadable={"a/R01.rec"}))
        self.assert_counts(service, 1, 1, 0)
        self.assertEqual(listed(service.overview()), [("a", "R01.rec")])

    def test_an_unsupported_round_clock_is_a_round_not_read(self):
        service, _ = self.service([self.match("a", ["R01.rec", "R02.rec"])],
                                  build=build_reading(unsupported_clock={"a/R02.rec"}))
        self.run_job(service)
        self.assert_counts(service, 2, 1, 1)
        self.assertEqual(listed(service.overview()), [("a", "R02.rec")])
        self.assertIn("round clock", service.overview()["excludedFiles"][0]["reason"])
        view = service.map_view("villa")
        self.assertEqual((view["rounds"], view["readRounds"]), (2, 1))

    def test_a_match_with_only_unsupported_clocks_shows_its_rounds_as_not_read(self):
        service, _ = self.service([self.match("a", ["R01.rec"])],
                                  build=build_reading(unsupported_clock={"a/R01.rec"}))
        self.run_job(service)
        self.assert_counts(service, 1, 0, 1)
        overview = service.overview()
        self.assertEqual((overview["matches"]["pending"], overview["matches"]["excluded"]), (0, []))

    def test_an_unsupported_clock_copy_is_not_unread_when_another_copy_was_read(self):
        service = self.two_folders(build=build_reading(unsupported_clock={"a/R01.rec"}))
        self.assert_counts(service, 1, 1, 0)
        self.assertEqual(listed(service.overview()), [("a", "R01.rec")], "named once")


class WalkTest(Case):
    def test_a_timeout_is_retried_and_not_cached(self):
        failing = [True]

        def parse(item):
            if failing[0]:
                raise FakeError(504, "parser timed out")
            return raw(0)
        service, library = self.service([self.match("a", ["R01.rec"])], parse=parse)
        self.run_job(service)
        overview = service.overview()
        self.assertEqual((overview["matches"]["pending"], overview["rounds"]["rounds"]), (1, 0))
        self.assertIn("retried", overview["excludedFiles"][0]["reason"])
        failing[0] = False
        self.run_job(service)
        overview = service.overview()
        self.assertEqual((overview["matches"]["pending"], overview["rounds"]["rounds"]), (0, 1))
        self.assertEqual(overview["excludedFiles"], [])
        self.assertEqual(library.parsed, ["R01.rec", "R01.rec"])

    def test_closing_mid_walk_writes_nothing_and_starts_no_further_match(self):
        def build(directory, raws, **kwargs):
            library.closing = True
            return build_from_raws(directory, raws)
        service, library = self.service([self.match("a", ["R01.rec"]), self.match("b", ["R01.rec"])], build=build)
        self.run_job(service)
        self.assertEqual(self.stored(), [])
        self.assertEqual(library.parsed, ["R01.rec"])

    def test_a_replay_folder_switch_mid_walk_publishes_nothing(self):
        entered, release = threading.Event(), threading.Event()

        def build(directory, raws, **kwargs):
            entered.set()
            release.wait(5)
            return build_from_raws(directory, raws)
        service, _ = self.service([self.match("a", ["R01.rec"])], build=build)
        service.start()
        thread = service._thread
        self.assertTrue(entered.wait(2))
        service.reset()
        release.set()
        thread.join(5)
        self.assertEqual(self.stored(), [])
        self.assertEqual(service.status()["state"], "idle")

    def test_records_are_kept_apart_from_the_death_patterns_and_survive_a_map_refit(self):
        service, library = self.service([self.match("a", ["R01.rec"])])
        self.run_job(service)
        self.assertEqual(len(self.stored()), 1)
        self.assertFalse((self.dir / "death-patterns").exists())
        with mock.patch.object(map3d, "load_map", return_value=None):
            self.assertIsNone(service.map_view("villa")["registration"])
        self.run_job(service)
        self.assertEqual(library.parsed, ["R01.rec"], "a complete record is not analysed again")


class RowTest(unittest.TestCase):
    def test_side_follows_the_label_the_operator_came_from(self):
        row = ts.round_row(raw(attacker="Nomad", role="ACE"),
                           decoded(1, [candidate(operator="Ace", basis=ge.HEADER_ROLE),
                                       candidate(operator="Nomad"), candidate(operator="Ace")]))
        self.assertEqual([point["side"] for point in row["points"]], ["attack", "attack", None])
        self.assertEqual(row["points"][0]["basis"], ge.HEADER_ROLE)

    def test_an_operator_on_both_sides_has_no_side(self):
        row = ts.round_row(raw(attacker="Sentry", defender="Sentry"), decoded(1, [candidate(operator="Sentry")]))
        self.assertIsNone(row["points"][0]["side"])

    def test_states(self):
        self.assertEqual(ts.round_row(raw(), decoded(1))["state"], ts.READ)
        self.assertEqual(ts.round_row(raw(build=1), decoded(1, read=False))["state"], ts.UNSUPPORTED_BUILD)
        self.assertEqual(ts.round_row(raw(), decoded(1, read=False))["state"], ts.UNREADABLE)

    def test_the_breach_block_shares_the_candidate_gate(self):
        """``round_row`` relies on this: both need a supported build and a usable clock."""
        with mock.patch.object(ge.scene_probe, "snapshot_records", return_value=[]):
            usable = dict(a=.005, b=0, anchors=[(0, 1000, 40), (0, 2000, 35), (0, 9000, 180), (0, 10000, 175)],
                          phase=["prep", "prep", "action", "action"])
            unusable = dict(usable, anchors=usable["anchors"][:2], phase=["prep", "prep"])
            for build, fit, read in ((BUILD, usable, True), (1, usable, False), (BUILD, unusable, False)):
                with self.subTest(build=build, read=read):
                    round_json = {"codeVersion": build, "players": []}
                    self.assertEqual(ge.breach_objects(b"", [], round_json, fit) is not None, read)
                    self.assertEqual(ge.usable_fit(fit) and build in ge.BUILDS, read)

    def test_projection_places_the_villa_claymore_and_keeps_the_rest_off_plan(self):
        if not (map3d.load_map("villa") or {}).get("floors"):
            self.skipTest("Villa geometry is not available")
        floors, registration, points = ts.project("villa", [
            {"x": 0.0, "y": 0.0, "z": 500.0}, {"x": 9000.0, "y": 9000.0, "z": 0.5}])
        self.assertIn("1F", floors)
        self.assertIn(registration, ts.PLACEABLE)
        self.assertEqual([(p["floor"], p["u"], p["v"]) for p in points], [(None, None, None)] * 2)
        geometry = map3d.load_map("villa")
        band = next(f for f in geometry["floors"] if f["name"] == "1F")["zBand"]
        u, v = 800.0, 450.0
        x, y = map3d.pixel_to_world(map3d.floor_matrix(geometry, next(
            f for f in geometry["floors"] if f["name"] == "1F")), u, v)
        _, _, placed = ts.project("villa", [{"x": x, "y": y, "z": (band[0] + band[1]) / 2}])
        self.assertEqual((placed[0]["floor"], placed[0]["u"], placed[0]["v"]), ("1F", u, v))

    def test_phase_uses_the_preparation_length(self):
        self.assertEqual(extract.PREP_SECONDS, 45)


class PageTest(Case):
    def test_the_phase_is_decided_before_the_time_is_rounded(self):
        rounds = [decoded(1, [candidate(t=44.96), candidate(t=45.0, x=9.0)])]
        service, _ = self.service([self.match("a", ["R01.rec"])], build=lambda *a, **k: {"rounds": rounds})
        self.run_job(service)
        points = service.map_view("villa")["points"]
        self.assertEqual([(point["t"], point["phase"]) for point in points], [(45.0, "prep"), (45.0, "action")])

    def test_a_folder_switch_while_loading_names_this_page(self):
        service, _ = self.service([])
        with mock.patch.object(service, "_current_generation", side_effect=itertools.count().__next__):
            with self.assertRaises(FakeError) as caught:
                service.overview()
        self.assertEqual(caught.exception.status, 409)
        self.assertIn("typical setups", caught.exception.message)

    def test_the_page_document_named_in_the_source_exists(self):
        here = Path(__file__).resolve().parent
        for name in ("server.py", "typical_setups.py", "ui/src/api.ts", "ui/src/lib/typicalSetups.ts"):
            text = (here / name).read_text(encoding="utf-8")
            for found in re.findall(r"docs/[\w/]*TYPICAL_SETUPS\.md", text):
                with self.subTest(source=name, document=found):
                    self.assertTrue((here / found).is_file())


class RouteTest(unittest.TestCase):
    def setUp(self):
        self._tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self._tmp.cleanup)
        self.temp = Path(self._tmp.name)
        root = self.temp / "root"
        root.mkdir()
        parser = self.temp / "fake_parser.py"
        parser.write_text("", encoding="utf-8")
        self.library = server.ReplayLibrary(root, parser=parser, cache_dir=self.temp / "cache")
        self.srv = server.create_server("127.0.0.1", 0, self.library, None)
        self.srv.quiet = True
        thread = threading.Thread(target=self.srv.serve_forever, daemon=True)
        thread.start()
        self.addCleanup(self._close, thread)
        self.opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))

    def _close(self, thread):
        self.srv.shutdown()
        self.srv.server_close()
        thread.join(timeout=5)

    def request(self, method, path, token=None):
        headers = {"X-SRL-Token": token} if token is not None else {}
        req = urllib.request.Request(f"http://127.0.0.1:{self.srv.server_address[1]}{path}",
                                     method=method, headers=headers)
        try:
            with self.opener.open(req, timeout=20) as response:
                return response.status, json.loads(response.read() or b"null")
        except urllib.error.HTTPError as exc:
            return exc.code, json.loads(exc.read() or b"null")

    def test_an_empty_library_answers_with_nothing_counted(self):
        status, body = self.request("GET", "/api/setups")
        self.assertEqual(status, 200, body)
        self.assertEqual((body["schema"], body["maps"], body["rounds"]["rounds"], body["job"]["state"]),
                         (ts.SCHEMA, [], 0, "idle"))
        for path in ("/api/setups/villa", "/api/setups/nowhere", "/api/setups/analyse"):
            self.assertEqual(self.request("GET", path)[0], 404, path)

    def test_analyse_needs_the_session_token(self):
        status, body = self.request("POST", "/api/setups/analyse")
        self.assertEqual((status, body.get("code")), (403, "token_required"))
        status, body = self.request("POST", "/api/setups/analyse", token=self.srv.app_token)
        self.assertEqual((status, body["state"]), (202, "done"))
        self.assertEqual(self.request("POST", "/api/setups", token=self.srv.app_token)[0], 405)

    def test_changing_the_replay_folder_resets_the_walk(self):
        service = self.library.typical_setups
        before = service._generation
        other = self.temp / "other"
        other.mkdir()
        self.library.set_root(other)
        self.assertEqual(service._generation, before + 1)


if __name__ == "__main__":
    unittest.main()
