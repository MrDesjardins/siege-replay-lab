import json
import tempfile
import threading
import unittest
from dataclasses import dataclass
from pathlib import Path
from unittest import mock

import death_pattern_service as service_module
import death_patterns as dp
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
    def __init__(self, directory, matches, parse):
        self.cache_dir = Path(directory)
        self.matches, self._parse_fn = matches, parse
        self._last = {}
        self.parsed = []

    def _require_root(self):
        pass

    def _require_parser(self):
        pass

    def _scan(self):
        return list(self.matches)

    def _seal(self, match, files):
        return list(files)

    def _parse(self, item):
        self.parsed.append(item.name)
        return self._parse_fn(item)

    def list_matches(self):
        return [{"id": m.id, "playedAt": "2026-12-1%sT10:00:00" % i, "duplicates": {"suspected": False, "groups": []}}
                for i, m in enumerate(self.matches)]

    @staticmethod
    def _coaching_map_slug(payload):
        return payload["match"]["slug"]

    @staticmethod
    def _registered_floor_bands(payload):
        return [{"name": "1F", "zMin": 0, "zMax": 3}] if payload["match"]["slug"] else []


def make_match(directory, match_id, names):
    files = tuple(File(name, Path(directory) / name) for name in names)
    return Match(match_id, "Match-" + match_id, Path(directory), files)


def payload_for(round_records, slug="villa"):
    return {"match": {"slug": slug, "map_guess": {"name": "Villa"}}, "rounds": round_records,
            "bounds": {"floors": [{"name": "Z", "zMin": 0, "zMax": 3}]}}


class ServiceTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.dir = Path(self.tmp.name)

    def service(self, matches, parse=None, build=None):
        library = FakeLibrary(self.dir, matches, parse or (lambda item: {"file": item.name}))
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
        self.assertEqual(result["excludedFiles"], [{"matchId": "a", "name": "Match-a", "file": "R02.rec",
                                                    "reason": "The replay parser could not read this file."}])
        self.assertNotIn("secret", json.dumps(result))

    def test_a_match_with_no_readable_file_is_excluded_not_retried(self):
        def parse(item):
            raise FakeError(502, "parser failed")
        service, library = self.service([make_match(self.dir, "a", ["R01.rec"])], parse)
        self.run_job(service)
        result = service.results("Me")
        self.assertEqual(result["matches"]["excluded"], [{"matchId": "a", "name": "Match-a",
                                                          "reason": "No round in this match could be analysed."}])
        self.assertEqual(result["matches"]["pending"], 0)
        self.run_job(service)
        self.assertEqual(library.parsed, ["R01.rec"])

    def test_a_transient_failure_is_reported_and_left_pending(self):
        def parse(item):
            raise FakeError(504, "parser timed out on R01.rec")
        service, _ = self.service([make_match(self.dir, "a", ["R01.rec"])], parse)
        self.run_job(service)
        self.assertEqual(service.status()["errors"], [{"matchId": "a", "name": "Match-a", "reason": "parser timed out on R01.rec"}])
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
