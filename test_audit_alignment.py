"""Unit tests for the Map3D alignment audit's pure helpers.

The audit itself reads the local replay cache, but the gates it applies are
plain geometry and bookkeeping.  These tests use tiny synthetic floor plans and
sample lists, so they need no replays, blueprints or ffmpeg.
"""
import contextlib
import io
import json
import math
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

ROOT = Path(__file__).resolve().parent
sys.path.insert(0, str(ROOT / "research" / "map3d"))

import audit_alignment as audit  # noqa: E402


FLOORS = [
    {"name": "1F", "zBand": [0.0, 3.0]},
    {"name": "2F", "zBand": [3.0, 6.0]},
    {"name": "Roof", "zBand": None},
]


class SegmentTests(unittest.TestCase):
    def test_proper_cross(self):
        self.assertTrue(audit.segments_properly_cross((0, 0), (10, 0), (5, -1), (5, 1)))

    def test_touch_is_not_a_crossing(self):
        self.assertFalse(audit.segments_properly_cross((0, 0), (5, 0), (5, 0), (5, 5)))
        self.assertFalse(audit.segments_properly_cross((0, 0), (10, 0), (10, 0), (10, 5)))

    def test_parallel_and_collinear_do_not_cross(self):
        self.assertFalse(audit.segments_properly_cross((0, 0), (10, 0), (0, 1), (10, 1)))
        self.assertFalse(audit.segments_properly_cross((0, 0), (10, 0), (5, 0), (15, 0)))

    def test_disjoint(self):
        self.assertFalse(audit.segments_properly_cross((0, 0), (1, 0), (5, -1), (5, 1)))


class StepFilterTests(unittest.TestCase):
    def test_valid_same_floor_step(self):
        self.assertTrue(audit.step_ok(10.0, 0, 0, 1.0, 10.2, 0.5, 0, 1.2, FLOORS))

    def test_gap_too_long(self):
        self.assertFalse(audit.step_ok(10.0, 0, 0, 1.0, 10.6, 0.5, 0, 1.2, FLOORS))

    def test_too_short(self):
        self.assertFalse(audit.step_ok(10.0, 0, 0, 1.0, 10.2, 0.01, 0, 1.0, FLOORS))

    def test_different_floors(self):
        self.assertFalse(audit.step_ok(10.0, 0, 0, 1.0, 10.2, 0.5, 0, 4.0, FLOORS))

    def test_unbanded_floor(self):
        self.assertFalse(audit.step_ok(10.0, 0, 0, 1.0, 10.2, 0.5, 0, 20.0, FLOORS))

    def test_reversed_time_is_not_a_step(self):
        self.assertFalse(audit.step_ok(10.2, 0, 0, 1.0, 10.0, 0.5, 0, 1.0, FLOORS))


class BandTests(unittest.TestCase):
    def test_half_open_bands(self):
        self.assertEqual(audit.band_index(0.0, FLOORS), 0)
        self.assertEqual(audit.band_index(2.999, FLOORS), 0)
        self.assertEqual(audit.band_index(3.0, FLOORS), 1)
        self.assertEqual(audit.band_index(6.0, FLOORS), None)
        self.assertEqual(audit.band_index(-1.0, FLOORS), None)

    def test_null_band_is_ignored(self):
        self.assertIsNone(audit.band_index(1.0, [{"name": "Roof", "zBand": None}]))


class PolygonTests(unittest.TestCase):
    SQUARE = [(0, 0), (10, 0), (10, 10), (0, 10)]

    def test_inside_and_outside(self):
        self.assertTrue(audit.point_in_polygon(5, 5, self.SQUARE))
        self.assertFalse(audit.point_in_polygon(15, 5, self.SQUARE))
        self.assertFalse(audit.point_in_polygon(5, 5, []))

    def test_boundary_is_inside(self):
        self.assertTrue(audit.point_in_polygon(0, 5, self.SQUARE))
        self.assertTrue(audit.point_in_polygon(10, 10, self.SQUARE))

    def test_union(self):
        other = [(20, 0), (30, 0), (30, 10), (20, 10)]
        self.assertTrue(audit.point_inside_any(25, 5, [self.SQUARE, other]))
        self.assertFalse(audit.point_inside_any(15, 5, [self.SQUARE, other]))

    def test_fallback_uses_disconnected_parts(self):
        other = [(20, 0), (30, 0), (30, 10), (20, 10)]
        doc = {"floors": [{"footprint": self.SQUARE, "footprintParts": [self.SQUARE, other]}]}
        footprint = audit.FootprintSet("x", doc, use_sheets=False)
        self.assertTrue(footprint.inside(0, 25, 5))
        self.assertFalse(footprint.outside_union(25, 5))
        self.assertTrue(footprint.outside_union(15, 5))


class WallIndexTests(unittest.TestCase):
    def test_one_step_counts_once(self):
        floor = {"walls": [
            {"a": [5, 0], "b": [5, 10], "kind": "solid"},
            {"a": [5, 10], "b": [5, 20], "kind": "solid"},
            {"a": [0, 5], "b": [10, 5], "kind": "breakable"},
        ]}
        index = audit.WallIndex([floor])
        # Long step crosses both solid centerlines, but the step counts once.
        self.assertTrue(index.crosses(0, 4, 6, 6, 6))
        self.assertFalse(index.crosses(0, 0, 6, 4, 6))


class VerdictTests(unittest.TestCase):
    def row(self, match, crossings, inside, coverage, steps=1000):
        return {"match": match, "crossingsPer1000": crossings,
                "insideRatio": inside, "bandCoverage": coverage, "steps": steps}

    def test_clean_map(self):
        rows = [self.row("a", 10.0, 0.99, 1.0)]
        verdict = audit.map_verdict("fitted", rows, {"a"})
        self.assertFalse(verdict["flagged"])
        self.assertEqual(verdict["label"], "OK")
        self.assertEqual(audit.map_verdict("fitted", rows, {"a"}, "polygon")["label"], "PROVISIONAL")

    def test_high_crossings_flag(self):
        rows = [self.row("a", audit.CROSSINGS_FLAG + 0.01, 0.99, 1.0)]
        verdict = audit.map_verdict("fitted", rows, {"a"})
        self.assertTrue(verdict["flagged"])
        self.assertEqual(verdict["flags"][0]["code"], "crossings")

    def test_unseen_rate_uses_fitted_mean(self):
        rows = [self.row("fit1", 10.0, 0.99, 1.0),
                self.row("fit2", 20.0, 0.99, 1.0),
                self.row("new", 24.0, 0.99, 1.0)]  # 1.6 x mean 15, but > 15
        verdict = audit.map_verdict("fitted", rows, {"fit1", "fit2"})
        self.assertIn("unseen-rate", [f["code"] for f in verdict["flags"]])

    def test_unseen_rate_needs_absolute_floor(self):
        rows = [self.row("fit1", 2.0, 0.99, 1.0),
                self.row("new", 10.0, 0.99, 1.0)]  # 5 x mean but <= 15
        verdict = audit.map_verdict("fitted", rows, {"fit1"})
        self.assertNotIn("unseen-rate", [f["code"] for f in verdict["flags"]])

    def test_inside_and_coverage_flags(self):
        rows = [self.row("a", 5.0, audit.INSIDE_FLAG - 0.01, 0.9)]
        verdict = audit.map_verdict("fitted", rows, {"a"})
        codes = {f["code"] for f in verdict["flags"]}
        self.assertEqual(codes, {"inside", "band-coverage"})

    def test_approximate_always_reported(self):
        rows = [self.row("a", 1.0, 0.99, 1.0)]
        verdict = audit.map_verdict("approximate", rows, {"a"})
        self.assertTrue(verdict["flagged"])
        self.assertIn("status", [f["code"] for f in verdict["flags"]])

    def test_no_steps_is_not_a_rate_flag(self):
        rows = [self.row("a", None, None, 1.0, steps=0)]
        verdict = audit.map_verdict("fitted", rows, {"a"})
        self.assertFalse(verdict["flagged"])
        self.assertEqual(verdict["label"], "INSUFFICIENT")
        self.assertEqual(verdict["incompleteMatches"], ["a"])


class AuditCliTests(unittest.TestCase):
    def test_refresh_detects_same_size_replay_and_parser_changes(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            match = root / "replays" / "fixture"
            match.mkdir(parents=True)
            rec, parser, cache = match / "round.rec", root / "parser.exe", root / "cache"
            rec.write_bytes(b"a")
            parser.write_bytes(b"x")
            with patch.object(audit.collect_tracks, "read_round", side_effect=ValueError("bad")) as decode:
                self.assertEqual(audit.collect_missing(match.parent, parser, cache), (["fixture"], []))
                self.assertEqual(audit.collect_missing(match.parent, parser, cache), ([], []))
                rec.write_bytes(b"b")
                self.assertEqual(audit.collect_missing(match.parent, parser, cache), (["fixture"], []))
                parser.write_bytes(b"y")
                self.assertEqual(audit.collect_missing(match.parent, parser, cache), (["fixture"], []))
                self.assertEqual(decode.call_count, 3)

    def test_decode_writes_to_alternate_cache_and_reports_it(self):
        with tempfile.TemporaryDirectory() as tmp, contextlib.redirect_stdout(io.StringIO()):
            root = Path(tmp)
            match = root / "replays" / "fixture"
            match.mkdir(parents=True)
            (match / "round.rec").touch()
            (match / "bad.rec").touch()
            parser = root / "parser.exe"
            parser.touch()
            cache, default, out = root / "alternate", root / "default", root / "out"
            default.mkdir()
            (default / "fixture.json").write_text("{}", encoding="utf-8")
            payload = {"match": {"map": "Chalet"}, "rounds": [{"tracks": {"p": [[0, 2, 3, 4]]}}]}
            with patch.object(audit.collect_tracks, "CACHE", default), \
                    patch.object(audit.collect_tracks, "read_round", side_effect=[ValueError("bad"), {}]), \
                    patch("native_tracks.build_payload", return_value=payload):
                self.assertEqual(audit.main(["--decode", "--replays", str(match.parent),
                                             "--parser", str(parser), "--cache", str(cache),
                                             "--no-sheets", "--out", str(out)]), 0)
            report = json.loads((out / "alignment-audit.json").read_text(encoding="utf-8"))
            self.assertTrue((cache / "fixture.json").is_file())
            self.assertEqual(report["cache"]["decodeFailures"], [])
            self.assertEqual([r["file"] for r in report["cache"]["roundGaps"]], ["bad.rec"])
            doc = json.loads((cache / "fixture.json").read_text(encoding="utf-8"))
            self.assertEqual([r["file"] for r in doc["rounds"]], ["round.rec"])
            self.assertEqual(report["replays"]["missingCaches"], [])
            self.assertEqual(report["maps"]["chalet"]["verdict"]["incompleteMatches"], ["fixture"])

    def test_empty_or_unreadable_cache_does_not_report_clean_audit(self):
        with tempfile.TemporaryDirectory() as tmp, contextlib.redirect_stdout(io.StringIO()):
            cache = Path(tmp) / "tracks"
            for exists in (False, True):
                with self.subTest(exists=exists):
                    if exists:
                        cache.mkdir()
                        (cache / "broken.json").write_text("[", encoding="utf-8")
                    report = audit.build_audit(cache, slug_filter={"chalet"}, use_sheets=False)
                    self.assertEqual(report["cache"]["exists"], exists)
                    self.assertEqual(len(report["cache"]["skipped"]), int(exists))
                    self.assertEqual(report["maps"]["chalet"]["verdict"]["label"], "INSUFFICIENT")
                    self.assertIn("Insufficient evidence", audit.render_markdown(report))


def replay_source(name, **changes):
    return {"extractor": "native_tracks/1", "rate": "5hz", "parser": "r6d.exe", "parserSha256": "p",
            "records": [{"name": f"{name}-R01.rec", "size": 1, "sha256": name}], **changes}


class CandidateComparisonTests(unittest.TestCase):
    def artifact(self, rate):
        sources = {name: replay_source(name) for name in ("a", "b")}
        return {
            "status": "fitted", "footprintMode": "sheets", "bandedFloors": ["1F"],
            "publishedMatches": list(sources), "fitSources": sources,
            "publishedMetrics": {"heldOutInsideRatio": 0.99},
            "registrationDetails": {"heldOutMatch": "b", "heldOutMethod": audit.builder.HOLDOUT_METHOD},
            "matches": [{"match": name, "source": source, "sourceAvailable": True,
                         "steps": 1000, "crossingsPer1000": rate,
                         "insideRatio": 1.0, "bandCoverage": 1.0} for name, source in sources.items()],
        }

    def test_relative_improvement_can_still_exceed_absolute_threshold(self):
        baseline, candidate = self.artifact(30), self.artifact(27)
        candidate["verdict"] = audit.map_verdict("fitted", candidate["matches"], {"a", "b"})
        result = audit.compare_candidate(baseline, candidate)
        self.assertTrue(result["accepted"])
        self.assertTrue(result["absoluteVerdict"]["flagged"])

    def test_comparison_rejects_unverified_or_incomparable_evidence(self):
        for change, reason in (
            (lambda d: d.update(footprintMode="polygon"), "sheet-backed"),
            (lambda d: d["matches"][0].update(roundGaps=["bad.rec"]), "incomplete evidence"),
            (lambda d: d["matches"][0].update(sourceAvailable=False, source=None), "incomplete evidence"),
            (lambda d: d["matches"][0].update(bandCoverage=0.95), "band coverage fell"),
            (lambda d: d["matches"].pop(), "different match cohort"),
            (lambda d: d["fitSources"].update(b=replay_source("old")), "audited replay revisions"),
            (lambda d: d["fitSources"].update(b=replay_source("b", parserSha256="old")), "audited replay revisions"),
            (lambda d: d["registrationDetails"].update(heldOutMatch="a"), "same measured training-only holdout"),
        ):
            with self.subTest(reason=reason):
                baseline, candidate = self.artifact(30), self.artifact(27)
                change(candidate)
                result = audit.compare_candidate(baseline, candidate)
                self.assertFalse(result["accepted"])
                self.assertTrue(any(reason in failure for failure in result["failures"]))

    def test_deleted_replays_count_when_their_hashes_were_recorded(self):
        baseline, candidate = self.artifact(30), self.artifact(27)
        for entry in (baseline, candidate):
            entry["matches"][0]["sourceAvailable"] = False
        # An import and a direct decode label the same replay files differently.
        candidate["fitSources"]["a"] = replay_source("a", rate="full thinned to 5hz", parser="C:/r6d.exe")
        self.assertEqual(audit.compare_candidate(baseline, candidate)["failures"], [])

    def unseen_pair(self, before=30, after=27, extra=("c", "d")):
        """A baseline fitted on ``a`` alone against a candidate fitted on ``a`` and ``b``."""
        baseline, candidate = self.artifact(before), self.artifact(after)
        for entry in (baseline, candidate):
            rate = entry["matches"][0]["crossingsPer1000"]
            entry["matches"] += [{**entry["matches"][0], "match": name, "source": replay_source(name),
                                  "crossingsPer1000": rate} for name in extra]
        baseline.update(publishedMatches=["a"], fitSources={}, registrationDetails={},
                        publishedMetrics={"heldOutInsideRatio": None})
        return baseline, candidate

    def test_different_fits_are_scored_only_on_matches_neither_used(self):
        result = audit.compare_candidate(*self.unseen_pair())
        self.assertEqual(result["failures"], [])
        self.assertEqual((result["basis"], result["scoredMatches"]), ("unseen", ["c", "d"]))

        # Gains on the candidate's own fit matches do not count.
        baseline, candidate = self.unseen_pair()
        for row in candidate["matches"][2:]:
            row["crossingsPer1000"] = 30
        result = audit.compare_candidate(baseline, candidate)
        self.assertIn("mean crossings did not fall on the comparable cohort", result["failures"])

    def test_different_fits_still_need_enough_unseen_matches_and_no_regression(self):
        result = audit.compare_candidate(*self.unseen_pair(extra=("c",)))
        self.assertTrue(any("neither fit used; found 1" in failure for failure in result["failures"]))

        for change, reason in (
            (lambda d: d["matches"][0].update(crossingsPer1000=31), "a: crossings rose"),
            (lambda d: d["matches"][2].update(insideRatio=0.9), "c: prep containment fell"),
            (lambda d: d["fitSources"].update(b=None), "candidate fit inputs"),
            (lambda d: d.update(status="approximate"), "downgraded registration status"),
        ):
            with self.subTest(reason=reason):
                baseline, candidate = self.unseen_pair()
                change(candidate)
                result = audit.compare_candidate(baseline, candidate)
                self.assertFalse(result["accepted"])
                self.assertTrue(any(reason in failure for failure in result["failures"]), result["failures"])


class AuditMatchTests(unittest.TestCase):
    def geometry(self):
        return {
            "registration": {"status": "fitted", "matches": []},
            "floors": [{
                "name": "1F",
                "zBand": [0.0, 3.0],
                "walls": [{"a": [5, 0], "b": [5, 10], "kind": "solid", "thickness": 0.1}],
                "footprint": [[0, 0], [10, 0], [10, 10], [0, 10]],
            }],
        }

    def match(self, track):
        return {"match": "m", "rounds": [{"round": 1, "players": {"p": "Defense"},
                                          "tracks": {"p": track}}]}

    def test_counts_crossing_inside_and_coverage(self):
        doc = self.geometry()
        row = audit.audit_match(
            doc, audit.WallIndex(doc["floors"]),
            audit.FootprintSet("x", doc, use_sheets=False),
            self.match([[0.0, 4, 5, 1.0], [0.2, 6, 5, 1.0]]))
        self.assertEqual(row["steps"], 1)
        self.assertEqual(row["crossings"], 1)
        self.assertEqual(row["crossingsPer1000"], 1000.0)
        self.assertEqual(row["insideRatio"], 1.0)
        self.assertEqual(row["bandCoverage"], 1.0)

    def test_unbanded_sample_breaks_the_step_and_counts_against_coverage(self):
        doc = self.geometry()
        row = audit.audit_match(
            doc, audit.WallIndex(doc["floors"]),
            audit.FootprintSet("x", doc, use_sheets=False),
            self.match([[0.0, 4, 5, 1.0], [0.2, 6, 5, 20.0]]))
        self.assertEqual(row["steps"], 0)
        self.assertIsNone(row["crossingsPer1000"])
        self.assertEqual(row["unbandedSamples"], 1)
        self.assertEqual(row["bandCoverage"], 0.5)

    def test_defender_outside_footprint_lowers_inside_ratio(self):
        doc = self.geometry()
        row = audit.audit_match(
            doc, audit.WallIndex(doc["floors"]),
            audit.FootprintSet("x", doc, use_sheets=False),
            self.match([[0.0, 4, 5, 1.0], [0.2, 40, 5, 1.0]]))
        self.assertEqual(row["insideRatio"], 0.5)

    def test_roof_prep_samples_are_excluded(self):
        doc = self.geometry()
        doc["floors"].append({"name": "Roof", "zBand": [3.0, 6.0],
                              "walls": [], "footprint": [[0, 0], [1, 0], [1, 1], [0, 1]]})
        row = audit.audit_match(
            doc, audit.WallIndex(doc["floors"]),
            audit.FootprintSet("x", doc, use_sheets=False),
            self.match([[0.0, 0.5, 0.5, 4.0]]))
        self.assertEqual(row["prepSamples"], 0)
        self.assertIsNone(row["insideRatio"])


class SimilarityTests(unittest.TestCase):
    def test_round_trip_from_published_matrix(self):
        import build_map3d

        seed = build_map3d.Similarity(0.06, math.radians(2.0), -1, 12.0, -7.0)
        doc = {"registration": {"pixelToWorld": seed.pixel_to_world_matrix()}}
        rebuilt = audit.similarity_from_registration(doc)
        for key in ("s", "theta", "f", "tu", "tv"):
            self.assertAlmostEqual(getattr(rebuilt, key), getattr(seed, key), places=6)


if __name__ == "__main__":
    unittest.main()
