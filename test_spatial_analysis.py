"""Tests for the pure spatial encounter evaluator.

Run with ``python -m unittest -v test_spatial_analysis``.
"""

import math
import unittest

from spatial_analysis import (
    ActorTrack,
    AnalysisThresholds,
    CalibrationError,
    EncounterRequest,
    MetricCalibration,
    SpatialAnalysisError,
    SpatialSample,
    TimeWindow,
    evaluate_encounter,
)


def sample(t, x, y, floor=1, source='replay', valid=True, uncertainty=0.0):
    return SpatialSample(
        t=t,
        x=x,
        y=y,
        floor=floor,
        source=source,
        valid=valid,
        t_uncertainty=uncertainty,
    )


def track(actor, samples, side='own'):
    return ActorTrack(actor=actor, side=side, samples=tuple(samples))


def request(
    subject,
    *,
    teammates=(),
    start=0.0,
    end=10.0,
    units='m',
    coordinate_system='map_xy',
    thresholds=None,
    window_uncertainty=0.0,
):
    return EncounterRequest(
        source_id='fixture',
        calibration=MetricCalibration(
            units=units,
            coordinate_system=coordinate_system,
            map_name='fixture-map',
            build='fixture-build',
        ),
        window=TimeWindow(start, end, window_uncertainty),
        subject=subject,
        teammates=teammates,
        thresholds=thresholds or AnalysisThresholds(),
    )


def observation(report, code):
    return next(item for item in report.observations if item.code == code)


def omission(report, metric):
    return next(item for item in report.omissions if item.metric == metric)


class CalibrationTest(unittest.TestCase):
    def test_rejects_non_metric_units(self):
        subject = track('A', [sample(0, 0, 0)])
        for units in ('px', 'pixels', 'normalized', 'screen'):
            with self.subTest(units=units):
                with self.assertRaises(CalibrationError):
                    evaluate_encounter(request(subject, units=units))

    def test_rejects_unsupported_coordinate_system(self):
        subject = track('A', [sample(0, 0, 0)])
        for system in ('screen', 'pixel', 'normalized', 'unknown'):
            with self.subTest(system=system):
                with self.assertRaises(CalibrationError):
                    evaluate_encounter(
                        request(subject, coordinate_system=system)
                    )

    def test_requires_declared_map_and_build(self):
        subject = track('A', [sample(0, 0, 0)])
        for calibration in (
            MetricCalibration(units='m', map_name='fixture-map'),
            MetricCalibration(units='m', build='fixture-build'),
        ):
            with self.subTest(calibration=calibration):
                with self.assertRaises(CalibrationError):
                    evaluate_encounter(
                        EncounterRequest(
                            source_id='fixture',
                            calibration=calibration,
                            window=TimeWindow(0, 1),
                            subject=subject,
                        )
                    )

    def test_centimetres_are_scaled_to_metres(self):
        subject = track('A', [sample(0, 0, 0), sample(1, 100, 0)])
        report = evaluate_encounter(request(subject, units='cm'))
        path = observation(report, 'measured_path_length')
        self.assertAlmostEqual(path.value('path_length_m'), 1.0)
        self.assertAlmostEqual(
            observation(report, 'net_displacement').value('displacement_m'), 1.0
        )

    def test_same_coordinates_in_metres_are_a_hundred_times_larger(self):
        subject = track('A', [sample(0, 0, 0), sample(1, 100, 0)])
        report = evaluate_encounter(request(subject, units='m'))
        self.assertAlmostEqual(
            observation(report, 'measured_path_length').value('path_length_m'),
            100.0,
        )


class PathMetricsTest(unittest.TestCase):
    def test_continuous_same_floor_path_and_displacement(self):
        subject = track(
            'A',
            [sample(0, 0, 0), sample(1, 3, 0), sample(2, 3, 4), sample(3, 0, 4)],
        )
        report = evaluate_encounter(request(subject, start=0, end=3))
        self.assertEqual(report.status, 'ok')
        self.assertAlmostEqual(
            observation(report, 'measured_path_length').value('path_length_m'),
            10.0,
        )
        self.assertAlmostEqual(
            observation(report, 'net_displacement').value('displacement_m'), 4.0
        )
        self.assertEqual(report.coverage.valid_sample_count, 4)
        self.assertEqual(report.coverage.gaps, ())

    def test_time_gap_is_not_bridged(self):
        subject = track(
            'A',
            [
                sample(0, 0, 0),
                sample(1, 1, 0),
                sample(10, 100, 0),
                sample(11, 101, 0),
            ],
        )
        report = evaluate_encounter(request(subject, start=0, end=12))
        self.assertAlmostEqual(
            observation(report, 'measured_path_length').value('path_length_m'),
            2.0,
        )
        self.assertEqual([gap.reason for gap in report.coverage.gaps], ['time_gap'])
        self.assertAlmostEqual(report.coverage.gaps[0].duration_s, 9.0)
        self.assertEqual(
            omission(report, 'displacement').reason, 'interrupted_observation'
        )
        self.assertIn(
            'Path excludes unobserved intervals between runs.',
            observation(report, 'measured_path_length').qualifications,
        )

    def test_invalid_marker_breaks_the_run(self):
        nan = float('nan')
        subject = track(
            'A',
            [
                sample(0, 0, 0),
                sample(1, 1, 0),
                sample(2, nan, nan, valid=False),
                sample(3, 10, 0),
                sample(4, 11, 0),
            ],
        )
        report = evaluate_encounter(request(subject, start=0, end=5))
        self.assertAlmostEqual(
            observation(report, 'measured_path_length').value('path_length_m'),
            2.0,
        )
        self.assertEqual(
            [gap.reason for gap in report.coverage.gaps], ['invalid_sample']
        )
        self.assertEqual(report.coverage.sample_count, 5)
        self.assertEqual(report.coverage.valid_sample_count, 4)

    def test_unverified_source_breaks_the_run(self):
        subject = track(
            'A',
            [
                sample(0, 0, 0),
                sample(1, 1, 0),
                sample(2, 100, 0, source='remembered_pose'),
                sample(3, 101, 0),
                sample(4, 102, 0),
            ],
        )
        report = evaluate_encounter(request(subject, start=0, end=5))
        self.assertAlmostEqual(
            observation(report, 'measured_path_length').value('path_length_m'),
            2.0,
        )
        self.assertEqual(
            [gap.reason for gap in report.coverage.gaps], ['untrusted_source']
        )

    def test_floor_change_is_counted_but_not_bridged(self):
        subject = track(
            'A',
            [
                sample(0, 0, 0, floor=1),
                sample(1, 1, 0, floor=1),
                sample(2, 1, 1, floor=2),
                sample(3, 2, 1, floor=2),
            ],
        )
        report = evaluate_encounter(request(subject, start=0, end=4))
        self.assertAlmostEqual(
            observation(report, 'measured_path_length').value('path_length_m'),
            2.0,
        )
        self.assertEqual(len(report.floor_transitions), 1)
        transition = report.floor_transitions[0]
        self.assertTrue(transition.observed)
        self.assertEqual(transition.direction, 'up')
        self.assertEqual(transition.from_floor, 1)
        self.assertEqual(transition.to_floor, 2)
        self.assertEqual(
            omission(report, 'displacement').reason, 'interrupted_observation'
        )
        self.assertIn(
            'Path excludes steps across observed floor changes.',
            observation(report, 'measured_path_length').qualifications,
        )

    def test_floor_change_across_a_gap_is_not_counted_as_observed(self):
        subject = track(
            'A',
            [
                sample(0, 0, 0, floor=1),
                sample(1, 1, 0, floor=1),
                sample(10, 1, 1, floor=2),
                sample(11, 2, 1, floor=2),
            ],
        )
        report = evaluate_encounter(request(subject, start=0, end=12))
        self.assertEqual(len(report.floor_transitions), 1)
        self.assertFalse(report.floor_transitions[0].observed)
        floor_observation = observation(report, 'floor_transitions_observed')
        self.assertEqual(floor_observation.value('observed_count'), 0)
        self.assertEqual(floor_observation.value('unobserved_count'), 1)

    def test_duplicate_timestamp_does_not_bridge(self):
        subject = track(
            'A',
            [
                sample(0, 0, 0),
                sample(1, 1, 0),
                sample(1, 50, 50),
                sample(2, 51, 50),
            ],
        )
        report = evaluate_encounter(request(subject, start=0, end=3))
        self.assertAlmostEqual(
            observation(report, 'measured_path_length').value('path_length_m'),
            2.0,
        )
        self.assertEqual(
            [gap.reason for gap in report.coverage.gaps],
            ['non_increasing_time'],
        )

    def test_stop_is_detected_with_enough_samples(self):
        subject = track(
            'A',
            [
                sample(0, 0, 0),
                sample(1, 0, 0),
                sample(2, 0, 0),
                sample(3, 0, 0),
                sample(4, 5, 0),
                sample(5, 5, 0),
            ],
        )
        report = evaluate_encounter(request(subject, start=0, end=6))
        self.assertEqual(len(report.stops), 1)
        stop = report.stops[0]
        self.assertAlmostEqual(stop.start_t, 0.0)
        self.assertAlmostEqual(stop.end_t, 3.0)
        self.assertAlmostEqual(stop.duration_s, 3.0)
        self.assertEqual(stop.floor, 1)
        self.assertEqual(observation(report, 'observed_stops').value('count'), 1)

    def test_short_pause_with_too_few_samples_is_omitted(self):
        subject = track('A', [sample(0, 0, 0), sample(1, 0, 0)])
        thresholds = AnalysisThresholds(min_stop_samples=3)
        report = evaluate_encounter(
            request(subject, start=0, end=2, thresholds=thresholds)
        )
        self.assertEqual(
            omission(report, 'stops').reason, 'insufficient_continuous_samples'
        )
        self.assertEqual(report.stops, ())

    def test_single_sample_omits_derived_metrics(self):
        subject = track('A', [sample(5, 1, 1)])
        report = evaluate_encounter(request(subject, start=0, end=10))
        self.assertEqual(report.status, 'partial')
        self.assertEqual(
            omission(report, 'path_length').reason,
            'insufficient_continuous_samples',
        )
        self.assertEqual(
            omission(report, 'displacement').reason, 'insufficient_samples'
        )
        self.assertAlmostEqual(report.coverage.coverage_ratio, 0.0)
        self.assertFalse(report.coverage.covers_start)
        self.assertFalse(report.coverage.covers_end)

    def test_empty_window_is_explicit(self):
        subject = track('A', [sample(50, 1, 1)])
        report = evaluate_encounter(request(subject, start=0, end=10))
        self.assertEqual(report.status, 'empty')
        self.assertEqual(report.coverage.sample_count, 0)
        self.assertEqual(report.coverage.valid_sample_count, 0)
        self.assertEqual(
            omission(report, 'spatial_metrics').reason, 'no_valid_samples'
        )
        self.assertEqual(
            omission(report, 'floor_transitions').reason, 'no_valid_samples'
        )

    def test_samples_outside_the_window_are_excluded(self):
        subject = track(
            'A',
            [
                sample(-1, 50, 50),
                sample(0, 0, 0),
                sample(1, 1, 0),
                sample(11, 90, 90),
            ],
        )
        report = evaluate_encounter(request(subject, start=0, end=10))
        self.assertEqual(report.coverage.sample_count, 2)
        self.assertAlmostEqual(report.coverage.first_t, 0.0)
        self.assertAlmostEqual(report.coverage.last_t, 1.0)
        self.assertAlmostEqual(
            observation(report, 'measured_path_length').value('path_length_m'),
            1.0,
        )

    def test_window_start_and_end_coverage_flags(self):
        covered = track('A', [sample(0, 0, 0), sample(1, 1, 0), sample(2, 2, 0)])
        report = evaluate_encounter(request(covered, start=0, end=2))
        self.assertTrue(report.coverage.covers_start)
        self.assertTrue(report.coverage.covers_end)

        interior = track('A', [sample(0.5, 0, 0), sample(1.5, 1, 0)])
        report = evaluate_encounter(request(interior, start=0, end=2))
        self.assertFalse(report.coverage.covers_start)
        self.assertFalse(report.coverage.covers_end)

    def test_mixed_verified_sources_are_qualified_not_bridged(self):
        subject = track(
            'A',
            [
                sample(0, 0, 0, source='replay'),
                sample(1, 2, 0, source='manual'),
                sample(2, 3, 0, source='manual'),
            ],
        )
        report = evaluate_encounter(request(subject, start=0, end=3))
        self.assertAlmostEqual(
            observation(report, 'measured_path_length').value('path_length_m'),
            3.0,
        )
        self.assertTrue(
            any(
                'mix evidence sources' in item
                for item in report.coverage.qualifications
            )
        )

    def test_window_uncertainty_is_surfaced(self):
        subject = track('A', [sample(0, 0, 0), sample(1, 1, 0)])
        report = evaluate_encounter(
            request(subject, start=0, end=2, window_uncertainty=0.2)
        )
        self.assertAlmostEqual(report.window.uncertainty_s, 0.2)
        self.assertTrue(
            any('Window placement' in item for item in report.coverage.qualifications)
        )

    def test_evaluation_is_deterministic(self):
        subject = track(
            'A',
            [sample(0, 0, 0), sample(1, 1, 0), sample(2, 3, 0)],
        )
        first = evaluate_encounter(request(subject, start=0, end=3))
        second = evaluate_encounter(request(subject, start=0, end=3))
        self.assertEqual(first, second)


class SeparationTest(unittest.TestCase):
    def test_same_floor_close_observation_reports_distance(self):
        subject = track('A', [sample(10, 0, 0)])
        teammate = track('B', [sample(10.1, 3, 4)])
        report = evaluate_encounter(
            request(subject, teammates=[teammate], start=10, end=11)
        )
        separation = report.separations[0]
        self.assertAlmostEqual(separation.closest_m, 5.0)
        self.assertEqual(separation.pairs, 1)
        self.assertEqual(separation.floor, 1)
        separation_observation = observation(
            report, 'same_floor_teammate_separation'
        )
        self.assertAlmostEqual(
            separation_observation.value('closest_m'), 5.0
        )

    def test_stated_uncertainty_can_make_a_pair_time_aligned(self):
        subject = track('A', [sample(10, 0, 0, uncertainty=0.1)])
        teammate = track('B', [sample(10.5, 3, 4, uncertainty=0.1)])
        report = evaluate_encounter(
            request(subject, teammates=[teammate], start=10, end=11)
        )
        self.assertAlmostEqual(report.separations[0].closest_m, 5.0)
        self.assertAlmostEqual(report.separations[0].time_allowance_s, 0.55)

    def test_pair_outside_the_time_allowance_is_omitted(self):
        subject = track('A', [sample(10, 0, 0)])
        teammate = track('B', [sample(10.5, 3, 4)])
        report = evaluate_encounter(
            request(subject, teammates=[teammate], start=10, end=11)
        )
        separation = report.separations[0]
        self.assertIsNone(separation.closest_m)
        self.assertEqual(separation.omitted, 'no_time_aligned_observation')
        self.assertAlmostEqual(separation.time_delta_s, 0.5)
        self.assertEqual(
            omission(report, 'separation:B').reason,
            'no_time_aligned_observation',
        )

    def test_different_floors_only_is_omitted(self):
        subject = track('A', [sample(10, 0, 0, floor=1)])
        teammate = track('B', [sample(10.1, 0, 0, floor=2)])
        report = evaluate_encounter(
            request(subject, teammates=[teammate], start=10, end=11)
        )
        self.assertEqual(
            report.separations[0].omitted, 'different_floors_only'
        )
        self.assertIsNone(report.separations[0].closest_m)

    def test_unobserved_teammate_is_omitted(self):
        subject = track('A', [sample(10, 0, 0)])
        teammate = track('B', [])
        report = evaluate_encounter(
            request(subject, teammates=[teammate], start=10, end=11)
        )
        self.assertEqual(report.separations[0].omitted, 'teammate_not_observed')

    def test_side_mismatch_is_omitted(self):
        subject = track('A', [sample(10, 0, 0)], side='own')
        teammate = track('B', [sample(10.1, 0, 0)], side='enemy')
        report = evaluate_encounter(
            request(subject, teammates=[teammate], start=10, end=11)
        )
        self.assertEqual(
            report.separations[0].omitted, 'not_a_teammate_side_mismatch'
        )
        self.assertIsNone(report.separations[0].closest_m)

    def test_closest_qualifying_pair_wins(self):
        subject = track('A', [sample(10, 0, 0)])
        teammate = track(
            'B',
            [sample(10.0, 2, 0), sample(10.1, 5, 0)],
        )
        report = evaluate_encounter(
            request(subject, teammates=[teammate], start=10, end=11)
        )
        separation = report.separations[0]
        self.assertAlmostEqual(separation.closest_m, 2.0)
        self.assertEqual(separation.pairs, 2)

    def test_separation_does_not_claim_visibility_or_a_trade(self):
        subject = track('A', [sample(10, 0, 0)])
        teammate = track('B', [sample(10.1, 1, 0)])
        report = evaluate_encounter(
            request(subject, teammates=[teammate], start=10, end=11)
        )
        separation_observation = observation(
            report, 'same_floor_teammate_separation'
        )
        self.assertIn(
            'does not establish line of sight',
            ' '.join(separation_observation.qualifications),
        )
        self.assertTrue(
            all(question.endswith('?') for question in separation_observation.questions)
        )


class ValidationTest(unittest.TestCase):
    def test_duplicate_actor_names_are_rejected(self):
        subject = track('A', [sample(0, 0, 0)])
        with self.assertRaises(SpatialAnalysisError):
            request(subject, teammates=[track('A', [sample(1, 0, 0)])])

    def test_valid_sample_requires_finite_coordinates(self):
        with self.assertRaises(SpatialAnalysisError):
            sample(0, math.nan, 0)
        with self.assertRaises(SpatialAnalysisError):
            sample(0, 0, math.inf)

    def test_invalid_sample_may_omit_coordinates(self):
        marker = sample(1, math.nan, math.nan, valid=False)
        self.assertFalse(marker.valid)
        subject = track('A', [sample(0, 0, 0), marker, sample(2, 1, 0)])
        report = evaluate_encounter(request(subject, start=0, end=3))
        self.assertEqual(report.coverage.sample_count, 3)
        self.assertEqual(report.coverage.valid_sample_count, 2)

    def test_window_requires_increasing_bounds(self):
        with self.assertRaises(SpatialAnalysisError):
            TimeWindow(2, 2)
        with self.assertRaises(SpatialAnalysisError):
            TimeWindow(3, 2)

    def test_negative_thresholds_are_rejected(self):
        with self.assertRaises(SpatialAnalysisError):
            AnalysisThresholds(max_gap_s=-1)
        with self.assertRaises(SpatialAnalysisError):
            AnalysisThresholds(min_stop_samples=1)


if __name__ == '__main__':
    unittest.main()
