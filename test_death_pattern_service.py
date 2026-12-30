import json
import tempfile
import threading
import unittest
from dataclasses import dataclass
from pathlib import Path
from unittest import mock

import death_pattern_service as service_module
import death_patterns as dp
import death_pattern_service
import native_tracks
from death_pattern_service import DeathPatternService, duplicate_skips
from test_death_patterns import native_round


class FakeError(Exception):
    def __init__(self, status, message):
        super().__init__(message)
        self.status, self.message = status, message


@dataclass(frozen=True)
class File:
    name: str
    path: Path
    size: int = 1
    mtime_ns: int = 1

    def fingerprint(self):
        return self.name, self.path, self.size, self.mtime_ns


@dataclass(frozen=True)
class Match:
    id: str
    name: str
    directory: Path
    files: tuple


class FakeLibrary:
    def __init__(self, directory, matches, parse, metadata=None, entries=None):
        self.root = Path(directory)
        self.cache_dir = Path(directory)
        self.matches, self._parse_fn = matches, parse
        self.entries = entries
        self._lock = threading.RLock()
        self.closing = False
        self.reusable = {}
        self.parsed = []
        self.file_meta = {}
        for match in matches:
            for index, item in enumerate(match.files, 1):
                # A readable header by default; pass {} for an unidentified file.
                self.file_meta[str(item.path)] = (metadata or {}).get(
                    (match.id, item.name), {"status": "ok", "matchKey": "match-" + match.id, "round": index})

    def _require_root(self):
        pass

    def _require_parser(self):
        pass

    def _scan(self):
        return list(self.matches)

    def _seal(self, match, files):
        return list(files)

    def _snapshot_raws_locked(self, match_id):
        return dict(self.reusable)

    def _parse_in_slot(self, item):
        self.parsed.append(item.name)
        return self._parse_fn(item)

    def _file_metadata(self, item):
        return self.file_meta.get(str(item.path), {})

    def list_matches(self):
        if self.entries is not None:
            return list(self.entries)
        return [{"id": m.id, "playedAt": "2026-12-1%sT10:00:00" % i, "duplicates": {"suspected": False, "groups": []}}
                for i, m in enumerate(self.matches)]

    @staticmethod
    def _coaching_map_slug(payload):
        return payload["match"]["slug"]

    @staticmethod
    def _registered_floor_bands(payload):
        return [{"name": "1F", "zMin": 0, "zMax": 3}] if payload["match"]["slug"] else []


def make_match(directory, match_id, names):
    folder = Path(directory) / match_id
    files = tuple(File(name, folder / name) for name in names)
    return Match(match_id, "Match-" + match_id, folder, files)


def payload_for(round_records, slug="villa"):
    return {"match": {"slug": slug, "map_guess": {"name": "Villa"}}, "rounds": round_records,
            "bounds": {"floors": [{"name": "Z", "zMin": 0, "zMax": 3}]}}


class ServiceTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.dir = Path(self.tmp.name)

    def service(self, matches, parse=None, build=None, metadata=None, entries=None):
        library = FakeLibrary(self.dir, matches, parse or (lambda item: {"file": item.name}),
                              metadata=metadata, entries=entries)
        patcher = mock.patch.object(native_tracks, "build_payload", side_effect=build or self.default_build)
        self.build = patcher.start()
        self.addCleanup(patcher.stop)
        service = DeathPatternService(library, lambda item: "rev-" + item.name, FakeError)
        service.ApiError = FakeError
        return service, library

    @staticmethod
    def default_build(directory, raws, **kwargs):
        rounds = [native_round(n, "Me", "Defense", setups=(1.0,)) for n, _ in enumerate(raws, 1)]
        return payload_for(rounds)

    def run_job(self, service):
        service.start()
        service.wait(10)
        self.assertEqual(service.status()["state"], "done")

    def test_walk_stores_one_record_per_match_and_reuses_it(self):
        matches = [make_match(self.dir, "a", ["R01.rec", "R02.rec"]), make_match(self.dir, "b", ["R01.rec"])]
        service, library = self.service(matches)
        before = service.results("Me")
        self.assertEqual((before["matches"]["pending"], before["matches"]["analysed"]), (2, 0))
        self.run_job(service)
        after = service.results("Me")
        self.assertEqual((after["matches"]["pending"], after["matches"]["analysed"], after["matches"]["considered"]), (0, 2, 2))
        self.assertEqual(after["deaths"]["eligible"], 3)
        self.assertEqual(len(list((self.dir / "death-patterns").glob("*.json"))), 2)
        self.assertEqual(service.start()["state"], "done", "nothing pending, so no new walk")
        self.assertEqual(self.build.call_count, 2)
        self.assertEqual(sorted(library.parsed), ["R01.rec", "R01.rec", "R02.rec"])
        (pattern,) = [p for p in after["patterns"] if p["kind"] == "area"]
        self.assertEqual((pattern["deaths"], pattern["matches"]), (3, 2))
        self.assertEqual(pattern["rows"][0]["revision"], "rev-" + pattern["rows"][0]["file"])
        self.assertNotIn("profileId", json.dumps(after))

    def test_a_changed_file_or_extractor_rebuilds_only_that_match(self):
        match = make_match(self.dir, "a", ["R01.rec"])
        service, _ = self.service([match])
        self.run_job(service)
        changed = Match("a", match.name, match.directory, (File("R01.rec", match.files[0].path, mtime_ns=2),))
        service2, _ = self.service([changed])
        service2.revision_of = lambda item: "new-" + item.name
        self.assertEqual(service2.results("Me")["matches"]["pending"], 1)
        with mock.patch.object(native_tracks, "EXTRACTOR", "native_tracks/999"):
            self.assertEqual(service.results("Me")["matches"]["pending"], 1)

    def test_a_map_refit_invalidates_the_stored_record(self):
        service, _ = self.service([make_match(self.dir, "a", ["R01.rec"])])
        self.run_job(service)
        with mock.patch.object(dp, "geometry_stamp", return_value="refit"):
            self.assertEqual(service.results("Me")["matches"]["pending"], 1)

    def test_an_unreadable_file_is_listed_and_the_rest_of_the_match_still_counts(self):
        def parse(item):
            if item.name == "R02.rec":
                raise FakeError(502, "parser failed on R02.rec (exit 2): C:/secret/path")
            return {"file": item.name}
        service, _ = self.service([make_match(self.dir, "a", ["R01.rec", "R02.rec", "R03.rec"])], parse)
        self.run_job(service)
        result = service.results("Me")
        self.assertEqual(result["matches"]["considered"], 1)
        self.assertEqual(result["deaths"]["eligible"], 2)
        self.assertEqual(result["excludedFiles"], [{
            "matchId": "a", "name": "Match-a", "file": "R02.rec",
            "reason": "The replay parser could not read this file. It will be retried on the next analysis."}])
        self.assertEqual(result["matches"]["pending"], 1, "round 2 was not read in any copy")
        self.assertNotIn("secret", json.dumps(result))

    def test_a_parser_failure_is_retried_on_the_next_run_not_recorded_for_good(self):
        locked = [True]

        def parse(item):
            if locked[0]:
                raise FakeError(502, "parser failed")
            return {"file": item.name}
        service, library = self.service([make_match(self.dir, "a", ["R01.rec"])], parse)
        self.run_job(service)
        result = service.results("Me")
        self.assertEqual((result["matches"]["pending"], result["matches"]["excluded"]), (1, []))
        self.assertEqual(library.parsed, ["R01.rec"], "one run tries the file once")
        self.assertEqual(service.status()["errorCount"], 1)
        locked[0] = False
        self.run_job(service)
        after = service.results("Me")
        self.assertEqual((after["matches"]["pending"], after["deaths"]["eligible"], after["excludedFiles"]),
                         (0, 1, []))

    def test_an_unsupported_match_is_excluded_until_the_parser_changes(self):
        def build(directory, raws, **kwargs):
            raise native_tracks.UnsupportedRoundClock("bad clock")
        service, library = self.service([make_match(self.dir, "a", ["R01.rec"])], build=build)
        library.parser = self.dir / "r6d.exe"
        library.parser.write_bytes(b"one")
        self.run_job(service)
        result = service.results("Me")
        self.assertEqual(result["matches"]["excluded"], [{"matchId": "a", "name": "Match-a",
                                                          "reason": "No round in this match could be analysed."}])
        self.assertEqual(result["matches"]["pending"], 0)
        self.run_job(service)
        self.assertEqual(library.parsed, ["R01.rec"])
        library.parser.write_bytes(b"a newer parser")
        self.assertEqual(service.results("Me")["matches"]["pending"], 1)
        self.run_job(service)
        self.assertEqual(library.parsed, ["R01.rec", "R01.rec"])

    def test_a_transient_failure_is_reported_and_left_pending(self):
        def parse(item):
            raise FakeError(504, "parser timed out on R01.rec")
        service, _ = self.service([make_match(self.dir, "a", ["R01.rec"])], parse)
        self.run_job(service)
        self.assertEqual(service.status()["errors"], [{
            "matchId": "a", "name": "Match-a", "reason": "R01.rec: The replay parser timed out on this file."}])
        self.assertEqual(service.results("Me")["matches"]["pending"], 1)

    def test_one_unsupported_round_clock_does_not_hide_the_other_files(self):
        def build(directory, raws, **kwargs):
            if len(raws) > 1 or raws[0]["file"] == "R02.rec":
                raise native_tracks.UnsupportedRoundClock("bad clock")
            return payload_for([native_round(1, "Me", "Defense")])
        service, _ = self.service([make_match(self.dir, "a", ["R01.rec", "R02.rec"])], build=build)
        self.run_job(service)
        result = service.results("Me")
        self.assertEqual(result["deaths"]["eligible"], 1)
        self.assertEqual([item["file"] for item in result["excludedFiles"]], ["R02.rec"])
        stored = next((self.dir / "death-patterns").glob("*.json"))
        self.assertEqual(json.loads(stored.read_text(encoding="utf-8"))["files"]["used"], ["R01.rec"])

    def test_a_round_is_pending_until_that_same_round_is_read(self):
        matches = [make_match(self.dir, "a", ["R01.rec"]), make_match(self.dir, "b", ["R02.rec", "R03.rec"])]
        metadata = {("a", "R01.rec"): {"status": "ok", "matchKey": "K1", "round": 1},
                    ("b", "R02.rec"): {"status": "ok", "matchKey": "K1", "round": 2},
                    ("b", "R03.rec"): {"status": "ok", "matchKey": "K1", "round": 3}}

        def parse(item):
            if item.path.parent.name == "b":
                raise FakeError(504, "parser timed out")
            return {"file": item.name}
        service, _ = self.service(matches, parse=parse, metadata=metadata)
        self.run_job(service)
        result = service.results("Me")["matches"]
        self.assertEqual((result["total"], result["analysed"], result["pending"]), (1, 0, 1))

    def test_a_readable_folder_does_not_cover_another_folders_unanalysed_rounds(self):
        first = make_match(self.dir, "a", ["R01.rec"])
        second = make_match(self.dir, "b", ["R02.rec"])
        metadata = {("a", "R01.rec"): {"status": "ok", "matchKey": "K1", "round": 1},
                    ("b", "R02.rec"): {"status": "ok", "matchKey": "K1", "round": 2}}
        service, library = self.service([first], metadata=metadata)
        self.run_job(service)
        library.matches = [first, second]
        library.file_meta[str(second.files[0].path)] = metadata[("b", "R02.rec")]
        result = service.results("Me")["matches"]
        self.assertEqual((result["total"], result["analysed"], result["pending"]), (1, 0, 1))

    def test_a_folder_holding_two_matches_is_left_out(self):
        match = make_match(self.dir, "a", ["R01.rec", "R02.rec"])
        metadata = {("a", "R01.rec"): {"status": "ok", "matchKey": "K1", "round": 1},
                    ("a", "R02.rec"): {"status": "ok", "matchKey": "K2", "round": 1}}
        service, _ = self.service([match], metadata=metadata)
        self.run_job(service)
        result = service.results("Me")
        self.build.assert_not_called()
        self.assertEqual({item["reason"] for item in result["excludedFiles"]},
                         {death_pattern_service.REASON_MIXED})
        self.assertEqual(result["matches"]["pending"], 0)

    def test_unidentified_copies_never_count_as_different_matches(self):
        for case, identified in (("neither", ()), ("one", ("a",)), ("both", ("a", "b"))):
            with self.subTest(case):
                root = self.dir / case
                names = ["R01.rec", "R02.rec", "R03.rec"]
                matches = [make_match(root, "a", names), make_match(root, "b", names)]
                metadata = {(match.id, name): ({"status": "ok", "matchKey": "K-" + match.id, "round": number}
                                               if match.id in identified else {})
                            for match in matches for number, name in enumerate(names, 1)}
                service, library = self.service(matches, metadata=metadata)
                library.cache_dir = root
                self.run_job(service)
                result = service.results("Me")
                lost = 6 - 3 * len(identified)
                if len(identified) == 2:
                    self.assertEqual([(p["deaths"], p["matches"]) for p in result["patterns"] if p["kind"] == "area"],
                                     [(6, 2)])
                else:
                    self.assertEqual(result["patterns"], [], "three deaths of one match are not a pattern")
                self.assertEqual(len(result["unidentified"]["files"]), lost)
                self.assertEqual(result["unidentified"]["pending"], 0)
                self.assertEqual(result["deaths"]["unidentified"], lost)
                self.assertEqual(result["matches"]["total"], len(identified))
                self.assertEqual(result["matches"]["considered"], len(identified))
                self.assertNotIn("K-a", json.dumps(result))

    def test_a_match_without_a_round_number_is_unidentified(self):
        service, _ = self.service([make_match(self.dir, "a", ["R01.rec"])],
                                  metadata={("a", "R01.rec"): {"status": "ok", "matchKey": "K1", "round": None}})
        before = service.results("Me")
        self.assertEqual(before["matches"]["total"], 0)
        self.assertEqual(before["unidentified"]["pending"], 1)
        self.run_job(service)
        after = service.results("Me")
        self.assertEqual((after["unidentified"]["pending"], after["deaths"]["unidentified"],
                          after["deaths"]["eligible"]), (0, 1, 0))

    def test_a_rejected_header_is_unidentified_even_with_a_match_and_round(self):
        # The header reader fills these before it rejects, say, a truncated time table.
        service, _ = self.service([make_match(self.dir, "a", ["R01.rec"])], metadata={
            ("a", "R01.rec"): {"status": "unknown", "reason": "truncated_table", "matchKey": "K1", "round": 1}})
        result = service.results("Me")
        self.assertEqual(result["matches"]["total"], 0)
        self.assertEqual(len(result["unidentified"]["files"]), 1)

    def test_one_native_decode_error_does_not_hide_the_other_files(self):
        for error in (ValueError("bad chunk"), KeyError("missing"), native_tracks.NativeDependencyError("gone")):
            with self.subTest(type(error).__name__):
                root = self.dir / type(error).__name__

                def build(directory, raws, **kwargs):
                    if any(raw["file"] == "R02.rec" for raw in raws):
                        raise error
                    return self.default_build(directory, raws)
                service, library = self.service([make_match(root, "a", ["R01.rec", "R02.rec", "R03.rec"])],
                                                build=build)
                library.cache_dir = root
                with mock.patch.object(service_module.traceback, "print_exc"):
                    self.run_job(service)
                result = service.results("Me")
                if isinstance(error, native_tracks.NativeDependencyError):
                    # A missing dependency is not about one recording: nothing is stored.
                    self.assertEqual(result["excludedFiles"], [])
                    self.assertEqual(list((root / "death-patterns").glob("*.json")), [])
                    continue
                self.assertEqual(result["deaths"]["eligible"], 2)
                self.assertEqual([(item["file"], item["reason"]) for item in result["excludedFiles"]], [(
                    "R02.rec", "This recording could not be decoded. It will be retried on the next analysis.")])
                self.assertEqual(result["matches"]["pending"], 1)

    def test_closing_during_a_decode_writes_nothing(self):
        def build(directory, raws, **kwargs):
            library.closing = True
            return self.default_build(directory, raws)
        service, library = self.service([make_match(self.dir, "a", ["R01.rec"])], build=build)
        service.start()
        service.wait(10)
        self.assertEqual(list((self.dir / "death-patterns").glob("*.json")), [])

    def test_app_close_stops_the_walk_without_recording_anything(self):
        def parse(item):
            library.closing = True  # close_parsers kills the running parser
            raise FakeError(503, "Siege Replay Lab is closing")
        matches = [make_match(self.dir, "a", ["R01.rec"]), make_match(self.dir, "b", ["R01.rec"])]
        service, library = self.service(matches, parse)
        service.start()
        service.wait(10)
        self.assertEqual(library.parsed, ["R01.rec"], "the next match is not started")
        self.assertEqual((service.status()["errors"], service.status()["errorCount"]), ([], 0))
        self.assertEqual(list((self.dir / "death-patterns").glob("*.json")), [])
        with self.assertRaises(FakeError) as caught:
            service.start()
        self.assertEqual(caught.exception.status, 503)

    def test_the_walk_extracts_in_process_and_reuses_snapshot_rounds(self):
        workers = []

        def build(directory, raws, **kwargs):
            workers.append(native_tracks.decode_workers())
            return self.default_build(directory, raws, **kwargs)
        match = make_match(self.dir, "a", ["R01.rec"])
        service, library = self.service([match], build=build)
        library.reusable = {match.files[0].fingerprint(): {"file": "R01.rec"}}
        self.run_job(service)
        self.assertEqual(workers, [1], "background work must not start decode workers")
        self.assertEqual(library.parsed, [])

    def test_reset_drops_the_cached_inventory_when_the_root_changes(self):
        service, _ = self.service([make_match(self.dir, "a", ["R01.rec"])])
        self.assertEqual(service.results("Me")["matches"]["total"], 1)
        self.assertTrue(service._inventory)
        service.reset()
        self.assertEqual(service._inventory, {})
        self.assertEqual(service.results("Me")["matches"]["total"], 1)
        self.assertTrue(service._inventory)

    def test_decoded_floors_are_kept_apart_from_registered_ones(self):
        def build(directory, raws, **kwargs):
            return payload_for([native_round(1, "Me", "Defense")], slug=None)
        service, _ = self.service([make_match(self.dir, "a", ["R01.rec"])], build=build)
        self.run_job(service)
        result = service.results("Me")
        self.assertEqual(result["deaths"]["onUnregisteredMaps"], 1)
        self.assertEqual(result["patterns"], [])

    def test_the_walk_never_decodes_through_the_library_lock(self):
        service, library = self.service([make_match(self.dir, "a", ["R01.rec"])])
        library.decode = mock.Mock(side_effect=AssertionError("decode would replace the open match's file scope"))
        self.run_job(service)
        library.decode.assert_not_called()

    def test_same_real_match_across_perspectives_counts_once_without_exposing_the_key(self):
        matches = [make_match(self.dir, "a", ["R01.rec"]), make_match(self.dir, "b", ["R01.rec"])]
        metadata = {("a", "R01.rec"): {"status": "ok", "matchKey": "K1", "round": 1, "perspectiveKey": "P1"},
                    ("b", "R01.rec"): {"status": "ok", "matchKey": "K1", "round": 1, "perspectiveKey": "P2"}}
        service, library = self.service(matches, metadata=metadata)
        self.run_job(service)
        result = service.results("Me")
        self.assertEqual((result["matches"]["total"], result["matches"]["analysed"],
                          result["matches"]["pending"], result["matches"]["considered"]), (1, 1, 0, 1))
        self.assertEqual(result["deaths"]["eligible"], 1)
        self.assertEqual(result["patterns"], [])
        self.assertIn({"matchId": "b", "name": "Match-b", "file": "R01.rec",
                       "reason": "Possible duplicate recording; counted once."}, result["excludedFiles"])
        self.assertNotIn("K1", json.dumps(result))
        self.assertNotIn("matchKey", json.dumps(result))
        self.assertEqual(self.build.call_count, 2, "both copies were analysed so a readable one is available")

    def test_same_folder_perspectives_are_deduplicated_and_unreadable_preferred_copy_falls_back(self):
        match = make_match(self.dir, "a", ["R01.rec", "R02.rec"])
        metadata = {("a", "R01.rec"): {"status": "ok", "matchKey": "K1", "round": 1, "perspectiveKey": "P1"},
                    ("a", "R02.rec"): {"status": "ok", "matchKey": "K1", "round": 1, "perspectiveKey": "P2"}}

        def parse(item):
            if item.name == "R01.rec":
                raise FakeError(502, "parser failed")
            return {"file": item.name}

        service, _ = self.service([match], parse=parse, metadata=metadata)
        self.run_job(service)
        result = service.results("Me")
        self.assertEqual((result["matches"]["total"], result["matches"]["considered"]), (1, 1))
        self.assertEqual(result["deaths"]["eligible"], 1)
        self.assertEqual([item["file"] for item in result["excludedFiles"]], ["R01.rec"])
        self.assertEqual(result["excludedFiles"][0]["reason"], "The replay parser could not read this file.")
        stored = next((self.dir / "death-patterns").glob("*.json"))
        self.assertEqual(json.loads(stored.read_text(encoding="utf-8"))["files"]["used"], ["R02.rec"])

    def test_a_decoded_copy_with_nothing_in_it_is_still_the_counted_one(self):
        """Only Typical setups passes over a decoded copy; patterns count the first one decoded."""
        match = make_match(self.dir, "a", ["R01.rec", "R01-copy.rec"])
        service, library = self.service([match], build=lambda *a, **k: payload_for([{}]),
                                        metadata={("a", "R01-copy.rec"): {"status": "ok", "matchKey": "match-a",
                                                                          "round": 1}})
        with mock.patch.object(service, "_extract", return_value={"map": {"slug": None}, "_sources": []}):
            stored = service.analyse_match(match, set())
        self.assertEqual((stored["files"]["used"], library.parsed, self.build.call_count),
                         (["R01.rec"], ["R01.rec"], 1))

    def test_a_failed_preferred_perspective_does_not_suppress_a_readable_match_copy(self):
        matches = [make_match(self.dir, "a", ["R01.rec"]), make_match(self.dir, "b", ["R01.rec"])]
        metadata = {("a", "R01.rec"): {"status": "ok", "matchKey": "K1", "round": 1, "perspectiveKey": "P1"},
                    ("b", "R01.rec"): {"status": "ok", "matchKey": "K1", "round": 1, "perspectiveKey": "P2"}}

        def parse(item):
            if item.path.parent.name == "a":
                raise FakeError(502, "parser failed")
            return {"file": item.name}

        service, _ = self.service(matches, parse=parse, metadata=metadata)
        self.run_job(service)
        result = service.results("Me")
        self.assertEqual((result["matches"]["total"], result["matches"]["considered"]), (1, 1))
        self.assertEqual(result["deaths"]["eligible"], 1)
        self.assertEqual(result["matches"]["excluded"], [])
        self.assertEqual([item["matchId"] for item in result["excludedFiles"]], ["a"])

    def test_readable_match_counts_as_analysed_with_pending_second_perspective(self):
        first = make_match(self.dir, "a", ["R01.rec"])
        second = make_match(self.dir, "b", ["R01.rec"])
        metadata = {("a", "R01.rec"): {"status": "ok", "matchKey": "K1", "round": 1, "perspectiveKey": "P1"},
                    ("b", "R01.rec"): {"status": "ok", "matchKey": "K1", "round": 1, "perspectiveKey": "P2"}}
        service, library = self.service([first], metadata=metadata)
        self.run_job(service)
        library.matches = [first, second]
        library.file_meta[str(second.files[0].path)] = metadata[("b", "R01.rec")]
        result = service.results("Me")["matches"]
        self.assertEqual((result["total"], result["analysed"], result["pending"]), (1, 1, 0))

    def test_inventory_refreshes_when_the_preferred_duplicate_copy_is_removed(self):
        matches = [make_match(self.dir, "a", ["R01.rec"]), make_match(self.dir, "b", ["R01.rec"])]
        metadata = {("a", "R01.rec"): {"status": "ok", "matchKey": "K1", "round": 1, "perspectiveKey": "P1"},
                    ("b", "R01.rec"): {"status": "ok", "matchKey": "K1", "round": 1, "perspectiveKey": "P1"}}
        group = {"perspectives": [{"duplicate": True,
                                   "files": [{"match": "a", "file": "R01.rec"}, {"match": "b", "file": "R01.rec"}]}]}
        entries = [{"id": "a", "playedAt": "2026-12-10", "duplicates": {"groups": [group]}},
                   {"id": "b", "playedAt": "2026-12-11", "duplicates": {"groups": [group]}}]
        service, library = self.service(matches, metadata=metadata, entries=entries)
        self.run_job(service)
        self.assertEqual(service._skips, {"b": {"R01.rec"}})
        self.assertEqual(service.results("Me")["deaths"]["eligible"], 1)
        library.matches = [matches[1]]
        library.entries = [{"id": "b", "playedAt": "2026-12-11", "duplicates": {"groups": []}}]
        self.assertEqual(service.results("Me")["matches"]["pending"], 1)
        self.assertEqual(service._skips, {})
        self.run_job(service)
        after = service.results("Me")
        self.assertEqual((after["matches"]["pending"], after["matches"]["analysed"]), (0, 1))
        self.assertEqual(after["deaths"]["eligible"], 1)

    def test_reset_advances_generation_and_discards_the_running_job(self):
        entered, release = threading.Event(), threading.Event()

        def build(directory, raws, **kwargs):
            entered.set()
            release.wait(5)
            return payload_for([native_round(1, "Me", "Defense")])

        service, _ = self.service([make_match(self.dir, "a", ["R01.rec"])], build=build)
        before = service._generation
        service.start()
        thread = service._thread
        self.assertTrue(entered.wait(2))
        service.reset()
        self.assertEqual(service._generation, before + 1)
        self.assertEqual(service.status()["state"], "idle")
        self.assertEqual(service._inventory, {})
        self.assertIsNone(service._skips)
        release.set()
        thread.join(5)
        self.assertEqual(service.status()["state"], "idle")
        self.assertEqual(list((self.dir / "death-patterns").glob("*.json")), [])

    def test_slow_inventory_and_analysis_run_outside_the_service_lock(self):
        service, library = self.service([make_match(self.dir, "a", ["R01.rec"])])
        original = library.list_matches
        checks = []

        def list_matches():
            acquired = service._lock.acquire(blocking=False)
            if acquired:
                service._lock.release()
            checks.append(acquired)
            return original()

        library.list_matches = list_matches
        service.results("Me")
        self.assertEqual(checks, [True])

    def test_profile_query_narrows_without_echoing_the_profile_id(self):
        matches = [make_match(self.dir, "a", ["R01.rec"]), make_match(self.dir, "b", ["R01.rec"])]
        metadata = {("a", "R01.rec"): {"status": "ok", "matchKey": "K1", "round": 1},
                    ("b", "R01.rec"): {"status": "ok", "matchKey": "K2", "round": 1}}
        service, _ = self.service(matches, metadata=metadata)
        self.run_job(service)
        result = service.results("Me", profile="p-Me")
        self.assertEqual(result["identity"]["status"], "profile")
        self.assertNotIn("p-Me", json.dumps(result))


class DuplicateSkipTest(unittest.TestCase):
    def test_only_the_first_copy_of_a_duplicated_perspective_counts(self):
        group = {"perspectives": [
            {"duplicate": True, "files": [{"match": "b", "file": "R01.rec"}, {"match": "a", "file": "R01.rec"}]},
            {"duplicate": False, "files": [{"match": "c", "file": "R01.rec"}]}]}
        entries = [{"id": "a", "playedAt": "2026-12-01", "duplicates": {"groups": [group]}},
                   {"id": "b", "playedAt": "2026-12-02", "duplicates": {"groups": [group]}},
                   {"id": "c", "playedAt": "2026-12-03", "duplicates": {"groups": []}}]
        self.assertEqual(duplicate_skips(entries), {"b": {"R01.rec"}})


if __name__ == "__main__":
    unittest.main()
