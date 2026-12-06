"""Behavioral tests for the explicit round-clock synchronization core.

Run with ``python -m unittest -v test_clock_sync``.
"""

import math
import unittest

from clock_sync import (
    Anchor,
    CLIP,
    ClockSync,
    ClockSyncError,
    PHASE_CLOCK,
    Segment,
)


def anchor(source, canonical, provenance="manual", uncertainty=0.0, estimate=False):
    return Anchor(source, canonical, provenance, uncertainty, estimate)


def segment(name, kind, source, anchors, *, phase=None, direction="down", active=True):
    return Segment(
        name,
        kind,
        source,
        anchors,
        phase=phase,
        direction=direction,
        active=active,
    )


def phase_segment(name, phase, anchors, *, source=None, direction="down", active=True):
    return segment(
        name,
        PHASE_CLOCK,
        source or f"phase:{phase}",
        anchors,
        phase=phase,
        direction=direction,
        active=active,
    )


def clip_segment(name, anchors, *, source="clip:observer.mp4", active=True):
    return segment(name, CLIP, source, anchors, active=active)


def standard_sync():
    prep = phase_segment("prep", "prep", [anchor(45, 0, "prep:start"), anchor(0, 45, "prep:action")])
    action = phase_segment("action", "action", [anchor(120, 45, "action:start"), anchor(0, 165, "action:end")])
    post = phase_segment(
        "post_plant",
        "post_plant",
        [anchor(40, 165, "plant:start"), anchor(0, 205, "plant:end")],
    )
    return ClockSync([prep, action, post])


class AnchorValidationTest(unittest.TestCase):
    def test_rejects_nonfinite_and_negative_values(self):
        for bad in (math.nan, math.inf, -math.inf, -1):
            with self.subTest(source=bad):
                with self.assertRaises(ClockSyncError):
                    anchor(bad, 0)
        for bad in (math.nan, math.inf, -math.inf, -1):
            with self.subTest(canonical=bad):
                with self.assertRaises(ClockSyncError):
                    anchor(0, bad)
        for bad in (math.nan, math.inf, -math.inf, -0.1):
            with self.subTest(uncertainty=bad):
                with self.assertRaises(ClockSyncError):
                    anchor(0, 0, uncertainty=bad)

    def test_rejects_bad_types_and_provenance(self):
        with self.assertRaises(ClockSyncError):
            anchor(True, 0)
        with self.assertRaises(ClockSyncError):
            anchor(0, False)
        with self.assertRaises(ClockSyncError):
            anchor(0, 0, provenance="")
        with self.assertRaises(ClockSyncError):
            anchor(0, 0, provenance=7)
        with self.assertRaises(ClockSyncError):
            anchor(0, 0, estimate="yes")

    def test_has_no_ordinal_event_index(self):
        anchor_ = anchor(0, 0)
        self.assertFalse(hasattr(anchor_, "event_index"))
        with self.assertRaises(TypeError):
            Anchor(0, 0, "manual", event_index=4)


class SegmentValidationTest(unittest.TestCase):
    def test_rejects_bad_identity_and_kind(self):
        with self.assertRaises(ClockSyncError):
            segment("", CLIP, "clip:a", [anchor(0, 0)])
        with self.assertRaises(ClockSyncError):
            segment("clip", "other", "clip:a", [anchor(0, 0)])
        with self.assertRaises(ClockSyncError):
            segment("clip", CLIP, "", [anchor(0, 0)])

    def test_phase_clock_requires_phase_and_direction(self):
        with self.assertRaises(ClockSyncError):
            segment("no-phase", PHASE_CLOCK, "phase:x", [anchor(10, 0)])
        with self.assertRaises(ClockSyncError):
            segment("bad-dir", PHASE_CLOCK, "phase:x", [anchor(10, 0)], phase="prep", direction="sideways")

    def test_clip_rejects_phase_and_direction(self):
        with self.assertRaises(ClockSyncError):
            segment("clip", CLIP, "clip:a", [anchor(0, 0)], phase="prep")
        with self.assertRaises(ClockSyncError):
            segment("clip", CLIP, "clip:a", [anchor(0, 0)], direction="up")

    def test_active_segment_needs_an_anchor_but_gap_may_be_empty(self):
        with self.assertRaises(ClockSyncError):
            segment("active-empty", CLIP, "clip:a", [])
        gap = segment("gap", CLIP, "clip:gap", [], active=False)
        self.assertEqual(gap.anchors, ())
        sync = ClockSync([gap])
        self.assertFalse(sync.to_canonical("gap", 0).ok)

    def test_accepts_iterables_for_segments_and_anchors(self):
        anchors = (anchor(value, value) for value in (0, 10))
        clip = segment("clip", CLIP, "clip:a", anchors)
        sync = ClockSync(iter([clip]))
        self.assertEqual(sync.to_canonical("clip", 5).value, 5)

    def test_rejects_non_anchor_entries(self):
        with self.assertRaises(ClockSyncError):
            segment("clip", CLIP, "clip:a", [1])
        with self.assertRaises(ClockSyncError):
            segment("clip", CLIP, "clip:a", 5)

    def test_requires_strict_source_and_canonical_order(self):
        with self.assertRaises(ClockSyncError):
            clip_segment("dup-source", [anchor(0, 0), anchor(0, 10)])
        with self.assertRaises(ClockSyncError):
            clip_segment("dup-canonical", [anchor(0, 0), anchor(10, 0)])
        with self.assertRaises(ClockSyncError):
            clip_segment("backwards", [anchor(0, 10), anchor(10, 0)])

    def test_countdown_requires_canonical_to_rise_as_clock_falls(self):
        with self.assertRaises(ClockSyncError):
            phase_segment("looks-elapsed", "action", [anchor(30, 10), anchor(20, 5)])
        with self.assertRaises(ClockSyncError):
            phase_segment("reset-inside", "action", [anchor(10, 155), anchor(40, 160)])

    def test_same_clock_allowed_in_independent_segments(self):
        sync = ClockSync(
            [
                phase_segment("before", "action", [anchor(120, 45), anchor(0, 165)]),
                phase_segment("after", "action", [anchor(40, 165), anchor(0, 205)]),
            ]
        )
        self.assertEqual(sync.to_canonical("before", 20).value, 145)
        self.assertEqual(sync.to_canonical("after", 20).value, 185)


class PhaseClockMappingTest(unittest.TestCase):
    def setUp(self):
        self.sync = standard_sync()

    def test_maps_each_phase_piecewise(self):
        cases = {
            ("prep", 45): 0,
            ("prep", 22.5): 22.5,
            ("prep", 0): 45,
            ("action", 120): 45,
            ("action", 60): 105,
            ("action", 0): 165,
            ("post_plant", 40): 165,
            ("post_plant", 20): 185,
            ("post_plant", 0): 205,
        }
        for (name, clock), expected in cases.items():
            with self.subTest(segment=name, clock=clock):
                result = self.sync.to_canonical(name, clock)
                self.assertTrue(result.ok)
                self.assertAlmostEqual(result.value, expected, places=9)
                self.assertEqual(result.segment, name)

    def test_phase_lookup_disambiguates_by_phase_label(self):
        self.assertEqual(self.sync.from_phase_clock("action", 20).value, 145)
        self.assertEqual(self.sync.from_phase_clock("post_plant", 20).value, 185)
        self.assertEqual(self.sync.from_phase_clock("prep", 0).value, 45)
        self.assertEqual(self.sync.from_phase_clock("action", 120).value, 45)
        self.assertEqual(self.sync.from_phase_clock("post_plant", 40).value, 165)

    def test_phase_boundaries_are_shared_not_stretched(self):
        self.assertEqual(self.sync.to_canonical("prep", 0).value, 45)
        self.assertEqual(self.sync.to_canonical("action", 120).value, 45)
        self.assertEqual(self.sync.to_canonical("action", 0).value, 165)
        self.assertEqual(self.sync.to_canonical("post_plant", 40).value, 165)

    def test_no_extrapolation_beyond_a_phase(self):
        for name, clock in (("prep", 46), ("action", 121), ("post_plant", 41), ("action", -1)):
            with self.subTest(segment=name, clock=clock):
                result = self.sync.to_canonical(name, clock)
                self.assertFalse(result.ok)
                self.assertEqual(result.reason, "out_of_range")

    def test_elapsed_direction_increases_with_clock(self):
        sync = ClockSync(
            [phase_segment("elapsed", "action", [anchor(0, 50), anchor(30, 80)], direction="up")]
        )
        self.assertEqual(sync.to_canonical("elapsed", 15).value, 65)
        self.assertEqual(sync.to_canonical("elapsed", 30).value, 80)
        self.assertFalse(sync.to_canonical("elapsed", 31).ok)


class ClipMappingTest(unittest.TestCase):
    def test_maps_clip_time_and_back(self):
        sync = ClockSync([clip_segment("clip", [anchor(0, 100), anchor(30, 130)])])
        forward = sync.to_canonical("clip", 15)
        self.assertTrue(forward.ok)
        self.assertAlmostEqual(forward.value, 115)
        back = sync.to_source("clip", 115)
        self.assertTrue(back.ok)
        self.assertAlmostEqual(back.value, 15)

    def test_no_extrapolation_and_range_bounds(self):
        sync = ClockSync([clip_segment("clip", [anchor(0, 100), anchor(30, 130)])])
        for value in (-0.000001, 30.000001):
            with self.subTest(clip=value):
                self.assertFalse(sync.to_canonical("clip", value).ok)
        for value in (99.999999, 130.000001):
            with self.subTest(canonical=value):
                self.assertFalse(sync.to_source("clip", value).ok)

    def test_single_anchor_is_a_point_not_a_range(self):
        sync = ClockSync([clip_segment("point", [anchor(5, 50, "manual:sync")])])
        self.assertEqual(sync.to_canonical("point", 5).value, 50)
        self.assertEqual(sync.to_canonical("point", 5 + 1e-12).value, 50)
        self.assertFalse(sync.to_canonical("point", 6).ok)
        self.assertEqual(sync.to_source("point", 50).value, 5)
        self.assertFalse(sync.to_source("point", 50.000001).ok)

    def test_non_unit_rate_scales_inverse_uncertainty(self):
        sync = ClockSync(
            [
                clip_segment(
                    "slow",
                    [anchor(0, 100, uncertainty=1.0), anchor(20, 110, uncertainty=1.0)],
                )
            ]
        )
        forward = sync.to_canonical("slow", 10)
        self.assertAlmostEqual(forward.value, 105)
        self.assertEqual(forward.uncertainty, 1.0)
        back = sync.to_source("slow", 105)
        self.assertAlmostEqual(back.value, 10)
        self.assertAlmostEqual(back.uncertainty, 2.0)

    def test_exact_anchor_source_uncertainty_uses_local_rate(self):
        sync = ClockSync(
            [
                clip_segment(
                    "mixed",
                    [
                        anchor(0, 100, uncertainty=1.0),
                        anchor(10, 105, uncertainty=1.0),
                        anchor(20, 115, uncertainty=1.0),
                    ],
                )
            ],
            residual_tolerance=3.0,
        )
        self.assertAlmostEqual(sync.to_source("mixed", 100).uncertainty, 2.0)
        self.assertAlmostEqual(sync.to_source("mixed", 105).uncertainty, 1.0)

    def test_clip_lookup_by_source_or_name(self):
        sync = ClockSync(
            [clip_segment("observer", [anchor(0, 100), anchor(30, 130)], source="clip:hash123")]
        )
        self.assertEqual(sync.from_clip_time("clip:hash123", 15).value, 115)
        self.assertEqual(sync.from_clip_time("observer", 15).value, 115)
        self.assertFalse(sync.from_clip_time("missing", 15).ok)


class GapAndAmbiguityTest(unittest.TestCase):
    def test_gap_between_segments_is_unknown_and_not_filled(self):
        sync = ClockSync(
            [
                phase_segment("prep", "prep", [anchor(45, 0), anchor(0, 45)]),
                phase_segment("action", "action", [anchor(120, 100), anchor(0, 160)]),
            ]
        )
        self.assertEqual(sync.to_canonical("prep", 30).value, 15)
        self.assertEqual(sync.to_canonical("action", 100).value, 110)
        self.assertFalse(sync.to_source("prep", 60).ok)
        self.assertFalse(sync.to_source("action", 60).ok)
        self.assertEqual(sync.to_source("prep", 60).reason, "out_of_range")
        self.assertEqual(sync.to_source("action", 60).reason, "out_of_range")

    def test_large_gap_does_not_rescale_anchors(self):
        sync = ClockSync(
            [phase_segment("action", "action", [anchor(120, 1000), anchor(0, 1060)])]
        )
        self.assertEqual(sync.to_canonical("action", 120).value, 1000)
        self.assertEqual(sync.to_canonical("action", 60).value, 1030)
        self.assertFalse(sync.to_source("action", 500).ok)

    def test_repeated_phase_label_can_be_ambiguous(self):
        sync = ClockSync(
            [
                phase_segment("first", "action", [anchor(120, 45), anchor(0, 165)]),
                phase_segment("second", "action", [anchor(40, 165), anchor(0, 205)]),
            ]
        )
        result = sync.from_phase_clock("action", 20)
        self.assertFalse(result.ok)
        self.assertEqual(result.reason, "ambiguous")
        self.assertEqual(sync.from_phase_clock("action", 100).value, 65)
        self.assertEqual(sync.to_canonical("second", 20).value, 185)

    def test_repeated_clip_source_can_be_ambiguous(self):
        sync = ClockSync(
            [
                clip_segment("part-a", [anchor(0, 100), anchor(30, 130)], source="clip:same"),
                clip_segment("part-b", [anchor(0, 200), anchor(30, 230)], source="clip:same"),
            ]
        )
        result = sync.from_clip_time("clip:same", 10)
        self.assertFalse(result.ok)
        self.assertEqual(result.reason, "ambiguous")

    def test_inactive_and_unknown_segments_are_explicit(self):
        sync = ClockSync(
            [
                phase_segment("prep", "prep", [anchor(45, 0), anchor(0, 45)]),
                phase_segment("gap", "gap", [], active=False),
            ]
        )
        self.assertEqual(sync.to_canonical("prep", 45).value, 0)
        inactive = sync.to_canonical("gap", 1)
        self.assertFalse(inactive.ok)
        self.assertEqual(inactive.reason, "inactive")
        self.assertFalse(sync.from_phase_clock("gap", 1).ok)
        self.assertEqual(sync.from_phase_clock("gap", 1).reason, "inactive")
        self.assertFalse(sync.from_phase_clock("missing", 1).ok)
        self.assertEqual(sync.from_phase_clock("missing", 1).reason, "unknown_phase")
        self.assertFalse(sync.to_canonical("missing", 1).ok)
        self.assertEqual(sync.to_canonical("missing", 1).reason, "unknown_segment")


class InconsistentAnchorTest(unittest.TestCase):
    def test_interior_anchor_off_the_chord_makes_segment_unknown(self):
        sync = ClockSync(
            [clip_segment("clip", [anchor(0, 100), anchor(10, 112), anchor(20, 120)])]
        )
        report = sync.report()[0]
        self.assertFalse(report.consistent)
        self.assertAlmostEqual(report.max_residual, 2.0)
        self.assertAlmostEqual(report.residual_limit, 0.25)
        self.assertEqual(len(report.anchor_residuals), 3)
        self.assertEqual(report.anchor_residuals[0], 0.0)
        self.assertAlmostEqual(report.anchor_residuals[1], 2.0)
        self.assertEqual(report.anchor_residuals[2], 0.0)
        self.assertTrue(report.notes)
        result = sync.to_canonical("clip", 5)
        self.assertFalse(result.ok)
        self.assertEqual(result.reason, "inconsistent_anchors")
        self.assertFalse(sync.to_source("clip", 105).ok)

    def test_tolerance_can_accept_small_disagreement(self):
        sync = ClockSync(
            [clip_segment("clip", [anchor(0, 100), anchor(10, 112), anchor(20, 120)])],
            residual_tolerance=3.0,
        )
        self.assertTrue(sync.report()[0].consistent)
        self.assertAlmostEqual(sync.to_canonical("clip", 5).value, 106)
        self.assertEqual(sync.to_canonical("clip", 10).value, 112)

    def test_stated_uncertainty_can_explain_residual(self):
        sync = ClockSync(
            [
                clip_segment(
                    "clip",
                    [
                        anchor(0, 100, uncertainty=2.0),
                        anchor(10, 112, uncertainty=2.0),
                        anchor(20, 120, uncertainty=2.0),
                    ],
                )
            ],
            residual_tolerance=0.0,
        )
        self.assertTrue(sync.report()[0].consistent)
        self.assertTrue(sync.to_canonical("clip", 5).ok)

    def test_report_exposes_rate_range_and_counts(self):
        sync = standard_sync()
        reports = {report.name: report for report in sync.report()}
        self.assertEqual(set(reports), {"prep", "action", "post_plant"})
        action = reports["action"]
        self.assertEqual(action.kind, PHASE_CLOCK)
        self.assertEqual(action.phase, "action")
        self.assertTrue(action.active)
        self.assertTrue(action.consistent)
        self.assertEqual(action.anchors, 2)
        self.assertEqual(action.first_canonical, 45)
        self.assertEqual(action.last_canonical, 165)
        self.assertAlmostEqual(action.rate, 1.0)
        self.assertEqual(action.max_residual, 0.0)


class QueryValidationTest(unittest.TestCase):
    def setUp(self):
        self.sync = standard_sync()

    def test_nonfinite_and_wrong_type_queries_are_unknown(self):
        for value in (None, "5", True, math.nan, math.inf, -math.inf, object()):
            with self.subTest(value=value):
                result = self.sync.to_canonical("action", value)
                self.assertFalse(result.ok)
                self.assertEqual(result.reason, "invalid_query")
                result = self.sync.to_source("action", value)
                self.assertFalse(result.ok)
                self.assertEqual(result.reason, "invalid_query")

    def test_phase_and_clip_queries_validate_arguments(self):
        self.assertEqual(self.sync.from_phase_clock(None, 5).reason, "invalid_query")
        self.assertEqual(self.sync.from_phase_clock("action", math.nan).reason, "invalid_query")
        self.assertEqual(self.sync.from_phase_clock("", 5).reason, "invalid_query")
        clip_sync = ClockSync([clip_segment("clip", [anchor(0, 0), anchor(10, 10)])])
        self.assertEqual(clip_sync.from_clip_time(7, 5).reason, "invalid_query")
        self.assertEqual(clip_sync.from_clip_time("clip", math.inf).reason, "invalid_query")

    def test_constructor_rejects_invalid_container_and_tolerance(self):
        with self.assertRaises(ClockSyncError):
            ClockSync("not segments")
        with self.assertRaises(ClockSyncError):
            ClockSync([{"event_index": 0, "clock": 5}])
        with self.assertRaises(ClockSyncError):
            ClockSync([], residual_tolerance=-1)
        with self.assertRaises(ClockSyncError):
            ClockSync([], residual_tolerance=math.nan)
        with self.assertRaises(ClockSyncError):
            ClockSync([], residual_tolerance=True)
        with self.assertRaises(ClockSyncError):
            ClockSync(
                [
                    clip_segment("same", [anchor(0, 0)]),
                    clip_segment("same", [anchor(0, 10)]),
                ]
            )

    def test_empty_sync_reports_everything_unknown(self):
        sync = ClockSync([])
        self.assertEqual(len(sync), 0)
        self.assertEqual(sync.names, ())
        self.assertEqual(sync.to_canonical("anything", 0).reason, "unknown_segment")


class RoundTripTest(unittest.TestCase):
    def test_deterministic_round_trips_in_both_directions(self):
        sync = standard_sync()
        for clock in range(0, 121, 10):
            with self.subTest(clock=clock):
                first = sync.round_trip("action", clock)
                second = sync.round_trip("action", clock)
                self.assertTrue(first.ok)
                self.assertTrue(second.ok)
                self.assertEqual(first, second)
                self.assertLessEqual(first.error, 1e-9)

        for canonical in range(45, 166, 10):
            with self.subTest(canonical=canonical):
                trip = sync.round_trip_canonical("action", canonical)
                self.assertTrue(trip.ok)
                self.assertLessEqual(trip.error, 1e-9)

    def test_clip_round_trip_and_exact_endpoints(self):
        sync = ClockSync([clip_segment("clip", [anchor(0, 100), anchor(30, 130)])])
        for clip_time in (0, 3.5, 15, 29.25, 30):
            with self.subTest(clip_time=clip_time):
                trip = sync.round_trip("clip", clip_time)
                self.assertTrue(trip.ok)
                self.assertLessEqual(trip.error, 1e-9)
        self.assertEqual(sync.round_trip("clip", 0).error, 0)
        self.assertEqual(sync.round_trip("clip", 30).error, 0)

    def test_round_trip_outside_range_is_not_ok(self):
        sync = ClockSync([clip_segment("clip", [anchor(0, 100), anchor(30, 130)])])
        trip = sync.round_trip("clip", 31)
        self.assertFalse(trip.ok)
        self.assertIsNone(trip.error)
        trip = sync.round_trip_canonical("clip", 131)
        self.assertFalse(trip.ok)
        self.assertIsNone(trip.error)

    def test_invalid_round_trip_query_is_not_ok(self):
        sync = ClockSync([clip_segment("clip", [anchor(0, 100)])])
        trip = sync.round_trip("clip", math.nan)
        self.assertFalse(trip.ok)
        self.assertEqual(trip.first.reason, "invalid_query")
        self.assertIsNone(trip.error)


class ProvenanceAndUncertaintyTest(unittest.TestCase):
    def test_interpolation_carries_both_anchors_and_max_uncertainty(self):
        sync = ClockSync(
            [
                clip_segment(
                    "clip",
                    [
                        anchor(0, 100, "manual:a", uncertainty=0.4),
                        anchor(30, 130, "gps:b", uncertainty=0.2, estimate=True),
                    ],
                )
            ]
        )
        result = sync.to_canonical("clip", 15)
        self.assertTrue(result.ok)
        self.assertEqual(result.provenance, ("clip:observer.mp4", "manual:a", "gps:b"))
        self.assertEqual(result.uncertainty, 0.4)
        self.assertTrue(result.estimate)

    def test_exact_anchor_reports_only_its_provenance(self):
        sync = ClockSync(
            [
                clip_segment(
                    "clip",
                    [anchor(0, 100, "manual:a", uncertainty=0.4), anchor(30, 130, "gps:b")],
                )
            ]
        )
        result = sync.to_canonical("clip", 0)
        self.assertEqual(result.provenance, ("clip:observer.mp4", "manual:a"))
        self.assertEqual(result.uncertainty, 0.4)
        self.assertFalse(result.estimate)

    def test_unknown_results_do_not_invent_values(self):
        sync = standard_sync()
        result = sync.to_canonical("action", 500)
        self.assertFalse(result.ok)
        self.assertIsNone(result.value)
        self.assertIsNone(result.uncertainty)
        self.assertEqual(result.provenance, ())


if __name__ == "__main__":
    unittest.main()
