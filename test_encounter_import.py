"""Tests for the versioned local encounter import.

Run with ``python -m unittest -v test_encounter_import``.

The fixture is synthetic and media-free: it exercises the same validation and
analysis path as a real annotated encounter without a replay capture or a
video file.
"""

import copy
import json
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from encounter_import import (
    ENCOUNTER_FORMAT,
    EncounterImportError,
    load_encounter,
)
from test_server import ServerTestBase

FIXTURE = Path(__file__).with_name("fixtures") / "encounter.synthetic.json"


def base_round():
    return {
        "number": 1,
        "site": "Test Site",
        "players": [
            {"name": "Alice", "side": "Attack", "operator": "Ash"},
            {"name": "Bob", "side": "Attack", "operator": "Thermite"},
            {"name": "Cara", "side": "Defense", "operator": "Valkyrie"},
            {"name": "Dan", "side": "Defense", "operator": "Mute"},
        ],
        "events": [
            {
                "event_index": 0,
                "kind": "Kill",
                "clock": "2:00",
                "seconds": 120,
                "actor": "Alice",
                "target": "Cara",
            },
            {
                "event_index": 1,
                "kind": "Kill",
                "clock": "1:00",
                "seconds": 60,
                "actor": "Dan",
                "target": "Alice",
            },
        ],
    }


def fixture():
    return json.loads(FIXTURE.read_text(encoding="utf-8"))


def import_fixture(document=None, *, rounds=None, decoded_map="Test Map", decoded_build="test-build"):
    return load_encounter(
        document if document is not None else fixture(),
        match_id="match-1",
        match_name="Match One",
        rounds=rounds or [base_round()],
        decoded_map=decoded_map,
        decoded_build=decoded_build,
    )


class SyntheticImportTest(unittest.TestCase):
    def test_fixture_maps_event_and_evaluates_calibrated_path(self):
        result = import_fixture()
        self.assertEqual(result["format"], ENCOUNTER_FORMAT)
        self.assertEqual(result["id"], "match-1:r1:e0")
        self.assertEqual(result["sourceEventIndex"], 0)
        self.assertEqual(result["status"], "ok")
        self.assertEqual(result["event"]["ordinal"], 0)

        canonical = result["event"]["canonical"]
        self.assertEqual(canonical["status"], "ok")
        self.assertAlmostEqual(canonical["value"], 45.0)
        self.assertAlmostEqual(canonical["uncertainty"], 0.1)
        self.assertIn("synthetic action countdown", canonical["provenance"])

        self.assertEqual(result["video"]["status"], "available")
        self.assertAlmostEqual(result["video"]["clipTime"], 0.0)

        spatial = result["spatial"]
        self.assertEqual(spatial["status"], "ok")
        self.assertEqual(spatial["calibration"]["mapName"], "Test Map")
        self.assertEqual(spatial["calibration"]["build"], "test-build")
        self.assertEqual(len(spatial["tracks"]), 2)
        self.assertEqual(len(spatial["tracks"][0]["samples"]), 6)
        path = next(
            observation
            for observation in spatial["observations"]
            if observation["code"] == "measured_path_length"
        )
        self.assertAlmostEqual(path["values"]["path_length_m"], 10.0)

        self.assertEqual(result["citations"][0]["kind"], "event")
        self.assertEqual(result["citations"][0]["sourceEventIndex"], 0)
        self.assertTrue(
            any(citation.get("code") == "measured_path_length" for citation in result["citations"])
        )

        self.assertFalse(result["coverage"]["nativePositions"])
        self.assertFalse(result["coverage"]["povVisibility"])
        self.assertTrue(result["coverage"]["annotatedPositions"])
        self.assertEqual(result["decodedMap"], "Test Map")
        self.assertEqual(result["decodedBuild"], "test-build")

    def test_optional_annotation_stance_round_trips_and_rejects_bad_values(self):
        document = fixture()
        document["spatial"]["subject"]["samples"][0]["stance"] = "Crouched"
        result = import_fixture(document)
        samples = result["spatial"]["tracks"][0]["samples"]
        self.assertEqual(samples[0]["stance"], "crouched")
        self.assertIsNone(samples[1]["stance"])
        for bad in (True, 1, "later", ["standing"], 0):
            document = fixture()
            document["spatial"]["subject"]["samples"][0]["stance"] = bad
            with self.assertRaises(EncounterImportError):
                import_fixture(document)
        document = fixture()
        document["spatial"]["subject"]["samples"][0]["stance"] = None
        self.assertIsNone(import_fixture(document)["spatial"]["tracks"][0]["samples"][0]["stance"])

    def test_raw_map_alias_and_blueprint_title_agree_during_registration(self):
        document = fixture()
        document["match"]["map"] = "Coastline"
        document["spatial"]["calibration"]["mapName"] = "Coastline"
        result = import_fixture(document, decoded_map="CoastlineY10")
        self.assertFalse(any("differs from the annotated map" in note
                             for note in result["coverage"]["notes"]))
        self.assertEqual(result["decodedMap"], "CoastlineY10")

    def test_ordinal_link_survives_unknown_canonical_time(self):
        document = fixture()
        document["event"]["sourceIndex"] = 1
        result = import_fixture(document)
        self.assertEqual(result["event"]["sourceIndex"], 1)
        self.assertEqual(result["event"]["ordinal"], 1)
        self.assertEqual(result["event"]["canonical"]["status"], "ok")

        document["event"]["sourceIndex"] = 99
        with self.assertRaises(EncounterImportError):
            import_fixture(document)

    def test_inconsistent_anchors_are_explicitly_unknown_not_rejected(self):
        document = fixture()
        anchors = document["clock"]["segments"][0]["anchors"]
        document["clock"]["segments"][0]["anchors"] = [
            anchors[0],
            {
                "source": 90,
                "canonical": 60,
                "provenance": "bad midpoint",
                "uncertainty": 0,
            },
            anchors[1],
        ]
        result = import_fixture(document)
        self.assertEqual(result["event"]["canonical"]["status"], "unknown")
        self.assertEqual(result["event"]["canonical"]["reason"], "inconsistent_anchors")
        self.assertEqual(result["video"]["status"], "unavailable")
        self.assertEqual(result["video"]["reason"], "canonical_time_unavailable")
        self.assertTrue(
            any(omission["metric"] == "canonical_time" for omission in result["omissions"])
        )
        self.assertTrue(
            any(omission["metric"] == "video_playback" for omission in result["omissions"])
        )

    def test_out_of_range_clock_is_unknown(self):
        rounds = [base_round()]
        rounds[0]["events"][0]["seconds"] = 180
        result = import_fixture(rounds=rounds)
        self.assertEqual(result["event"]["canonical"]["reason"], "out_of_range")
        self.assertEqual(result["event"]["sourceIndex"], 0)

    def test_duplicate_phase_segments_report_ambiguous(self):
        document = fixture()
        action = copy.deepcopy(document["clock"]["segments"][0])
        action["name"] = "action-clock-copy"
        document["clock"]["segments"].append(action)
        result = import_fixture(document)
        self.assertEqual(result["event"]["canonical"]["status"], "unknown")
        self.assertEqual(result["event"]["canonical"]["reason"], "ambiguous")

    def test_spatial_gap_is_preserved_and_not_bridged(self):
        document = fixture()
        samples = document["spatial"]["subject"]["samples"]
        document["spatial"]["subject"]["samples"] = [
            samples[0],
            samples[1],
            samples[4],
            samples[5],
        ]
        result = import_fixture(document)
        gaps = result["spatial"]["coverage"]["gaps"]
        self.assertEqual([gap["reason"] for gap in gaps], ["time_gap"])
        path = next(
            observation
            for observation in result["spatial"]["observations"]
            if observation["code"] == "measured_path_length"
        )
        self.assertAlmostEqual(path["values"]["path_length_m"], 4.0)

    def test_clip_anchor_gap_makes_playback_unavailable(self):
        document = fixture()
        clip = next(
            segment
            for segment in document["clock"]["segments"]
            if segment["kind"] == "clip"
        )
        clip["anchors"] = [
            {
                "source": 5,
                "canonical": 60,
                "provenance": "later clip frame",
                "uncertainty": 0.05,
            },
            {
                "source": 25,
                "canonical": 80,
                "provenance": "end clip frame",
                "uncertainty": 0.05,
            },
        ]
        result = import_fixture(document)
        self.assertEqual(result["event"]["canonical"]["status"], "ok")
        self.assertEqual(result["video"]["status"], "unavailable")
        self.assertEqual(result["video"]["reason"], "out_of_range")
        self.assertTrue(
            any(omission["metric"] == "video_playback" for omission in result["omissions"])
        )

    def test_event_outside_spatial_window_is_kept_but_qualified(self):
        document = fixture()
        document["spatial"]["window"] = {"start": 60, "end": 65, "uncertainty": 0}
        result = import_fixture(document)
        self.assertEqual(result["event"]["canonical"]["status"], "ok")
        self.assertEqual(result["spatial"]["status"], "empty")
        self.assertEqual(result["status"], "partial")


class RejectionTest(unittest.TestCase):
    def assertRejected(self, document, message_part):
        with self.assertRaises(EncounterImportError) as caught:
            import_fixture(document)
        self.assertIn(message_part, caught.exception.message)

    def test_rejects_wrong_format(self):
        document = fixture()
        document["format"] = "siege-encounter/2"
        self.assertRejected(document, "format must be")

    def test_rejects_unknown_keys_and_paths(self):
        document = fixture()
        document["path"] = "C:\\secret.txt"
        self.assertRejected(document, "unsupported key")

        document = fixture()
        document["video"]["url"] = "file:///C:/secret.mp4"
        self.assertRejected(document, "unsupported key")

    def test_rejects_match_build_and_id_mismatches(self):
        document = fixture()
        document["match"]["id"] = "other-match"
        self.assertRejected(document, "match.id")

        document = fixture()
        document["match"]["build"] = "other-build"
        self.assertRejected(document, "decoded build")

    def test_rejects_unknown_round_event_phase_and_roster(self):
        document = fixture()
        document["round"] = 2
        self.assertRejected(document, "round 2")

        document = fixture()
        document["event"]["sourceIndex"] = 7
        self.assertRejected(document, "event.sourceIndex 7")

        document = fixture()
        document["event"]["phase"] = "post_plant"
        self.assertRejected(document, "not declared by any phase_clock")

        document = fixture()
        document["spatial"]["subject"]["actor"] = "Nobody"
        self.assertRejected(document, "not in the decoded round roster")

    def test_rejects_native_samples_and_bad_calibration(self):
        document = fixture()
        document["spatial"]["subject"]["samples"][0]["source"] = "replay"
        self.assertRejected(document, "native replay positions are not verified")

        document = fixture()
        document["spatial"]["calibration"]["units"] = "px"
        self.assertRejected(document, "metric units")

        document = fixture()
        document["spatial"]["calibration"]["coordinateSystem"] = "screen"
        self.assertRejected(document, "coordinate system")

    def test_rejects_teammate_side_mismatch(self):
        document = fixture()
        document["spatial"]["teammates"][0]["side"] = "Defense"
        self.assertRejected(document, "disagrees with the decoded side")

    def test_rejects_missing_anchors_and_unbounded_input(self):
        document = fixture()
        document["clock"]["segments"][0]["anchors"] = []
        self.assertRejected(document, "active segment needs at least one anchor")

        document = fixture()
        segment = copy.deepcopy(document["clock"]["segments"][0])
        document["clock"]["segments"] = [
            {**copy.deepcopy(segment), "name": f"action-{index}"} for index in range(33)
        ]
        self.assertRejected(document, "at most 32 entries")

    def test_rejects_video_segment_that_is_not_a_clip(self):
        document = fixture()
        document["video"]["segment"] = "action-clock"
        self.assertRejected(document, "clip segment")

        document = fixture()
        document["video"]["segment"] = "missing"
        self.assertRejected(document, "not a declared clock segment")


class EncounterApiTest(ServerTestBase):
    def _valid_manifest(self):
        document = fixture()
        match = self._matches()["Match-A"]
        document["match"]["id"] = match["id"]
        return match["id"], document

    def test_decode_publishes_build_and_map_provenance(self):
        match_id = self._matches()["Match-A"]["id"]
        status, _, payload = self._json(
            "POST", f"/api/matches/{match_id}/decode", {"files": ["R01.rec"]}
        )
        self.assertEqual(status, 200)
        self.assertEqual(payload["map"], "Test Map")
        self.assertEqual(payload["build"], "test-build")

    def test_import_requires_decode_and_validates_body(self):
        match_id, document = self._valid_manifest()
        route = f"/api/matches/{match_id}/encounters"

        status, _, payload = self._json("POST", route, document)
        self.assertEqual(status, 409)
        self.assertIn("decode", payload["error"])

        self._json("POST", f"/api/matches/{match_id}/decode", {"files": ["R01.rec"]})
        status, _, result = self._json("POST", route, document)
        self.assertEqual(status, 200)
        self.assertEqual(result["id"], f"{match_id}:r1:e0")
        self.assertEqual(result["event"]["canonical"]["value"], 45.0)
        self.assertEqual(result["video"]["status"], "available")
        self.assertEqual(result["coverage"]["nativePositions"], False)

        status, _, payload = self._json("POST", route, {"format": "wrong"})
        self.assertEqual(status, 400)
        self.assertIn("error", payload)

    def test_import_rejects_oversized_body(self):
        match_id, _ = self._valid_manifest()
        self._json("POST", f"/api/matches/{match_id}/decode", {"files": ["R01.rec"]})
        oversized = {
            "format": ENCOUNTER_FORMAT,
            "description": "x" * (512 * 1024),
        }
        status, _, payload = self._json(
            "POST", f"/api/matches/{match_id}/encounters", oversized
        )
        self.assertEqual(status, 413)
        self.assertIn("error", payload)

    def test_import_rejects_stale_decode(self):
        match_id, document = self._valid_manifest()
        self._json("POST", f"/api/matches/{match_id}/decode", {"files": ["R01.rec"]})
        changed = self.match_a / "R01.rec"
        changed.write_bytes(changed.read_bytes() + b"x")
        status, _, payload = self._json(
            "POST", f"/api/matches/{match_id}/encounters", document
        )
        self.assertEqual(status, 409)
        self.assertIn("changed", payload["error"])


if __name__ == "__main__":
    unittest.main()
