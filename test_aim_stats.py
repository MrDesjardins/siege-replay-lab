"""Acceptance tests for the pure aim statistics (WP4.2)."""

from __future__ import annotations

import random

import unittest

from aim_stats import (
    bias_verdict,
    compare_groups,
    halves_comparison,
    median_ci,
    per_match_summary,
    rate_interval,
    rolling,
    weakness_ranking,
)


# ---------------------------------------------------------------------------
# Beta / rate intervals
# ---------------------------------------------------------------------------


def test_beta_interval_matches_known_symmetric_posterior():
    result = rate_interval(5, 10)
    assert result["n"] == 10
    assert result["successes"] == 5
    unittest.TestCase().assertAlmostEqual(result["mean"], 0.5)
    # Beta(6, 6) is symmetric, so the interval is symmetric about 0.5.
    unittest.TestCase().assertAlmostEqual(result["lo"], 1.0 - result["hi"], delta=1e-9)
    assert result["lo"] < 0.5 < result["hi"]


def test_rate_interval_empty_and_clamping_never_raise():
    empty = rate_interval(0, 0)
    unittest.TestCase().assertAlmostEqual(empty["mean"], 0.5)
    assert 0.0 < empty["lo"] < empty["hi"] < 1.0

    clamped = rate_interval(20, 10)
    assert clamped["successes"] == 10
    assert clamped["n"] == 10
    assert clamped["mean"] > 0.9


# ---------------------------------------------------------------------------
# Medians and bias verdicts
# ---------------------------------------------------------------------------


def test_median_ci_constant_and_empty():
    constant = median_ci([2, 2, 2, 2], resamples=200)
    assert constant == {"median": 2.0, "lo": 2.0, "hi": 2.0, "n": 4}

    empty = median_ci([])
    assert empty == {"median": None, "lo": None, "hi": None, "n": 0}


def test_median_ci_skips_none_values():
    result = median_ci([None, 1.0, 3.0, None], resamples=100)
    assert result["n"] == 2
    unittest.TestCase().assertAlmostEqual(result["median"], 2.0)


def test_bias_verdict_detects_true_low_at_n30():
    rng = random.Random(1)
    values = [rng.gauss(-0.5, 0.6) for _ in range(30)]
    result = bias_verdict(values, seed=0)
    assert result["verdict"] == "low"
    assert result["median"] < 0
    assert result["hi"] < 0
    assert result["n"] == 30


def test_bias_verdict_is_insufficient_at_n8():
    rng = random.Random(1)
    values = [rng.gauss(-0.5, 0.6) for _ in range(8)]
    result = bias_verdict(values, seed=0)
    assert result["verdict"] == "insufficient"
    assert "n = 8" in result["reason"]


def test_zero_bias_data_rarely_produces_a_false_verdict():
    false_verdicts = 0
    for trial in range(200):
        rng = random.Random(1000 + trial)
        values = [rng.gauss(0.0, 0.6) for _ in range(30)]
        result = bias_verdict(values, seed=trial, resamples=500)
        assert result["verdict"] in (
            "none",
            "high",
            "low",
            "right",
            "left",
            "insufficient",
        )
        if result["verdict"] in ("high", "low", "right", "left"):
            false_verdicts += 1
    assert false_verdicts <= 10  # at least 95% must be "none"


def test_bias_verdict_axis_labels_and_min_effect():
    right = bias_verdict([0.6] * 20, axis="horizontal", seed=0)
    left = bias_verdict([-0.6] * 20, axis="horizontal", seed=0)
    high = bias_verdict([0.6] * 20, axis="vertical", seed=0)
    tiny = bias_verdict([0.1] * 20, axis="vertical", seed=0)

    assert (right["verdict"], left["verdict"], high["verdict"]) == (
        "right",
        "left",
        "high",
    )
    assert tiny["verdict"] == "none"
    assert "threshold" in tiny["reason"]


def test_bias_verdict_empty_and_none_only():
    assert bias_verdict([])["verdict"] == "insufficient"
    assert bias_verdict([None, None])["n"] == 0


# ---------------------------------------------------------------------------
# Group comparisons
# ---------------------------------------------------------------------------


def test_compare_groups_needs_min_n():
    result = compare_groups([1] * 5, [2] * 5)
    assert result["verdict"] == "insufficient"
    assert result["n_a"] == 5
    assert result["n_b"] == 5


def test_compare_groups_detects_difference():
    result = compare_groups([1.0] * 12, [3.0] * 12, seed=0, resamples=500)
    assert result["verdict"] == "different"
    unittest.TestCase().assertAlmostEqual(result["diff"], -2.0)
    assert result["hi"] < 0


def test_compare_groups_empty_does_not_raise():
    assert compare_groups([], [])["verdict"] == "insufficient"


# ---------------------------------------------------------------------------
# Trends
# ---------------------------------------------------------------------------


def test_rolling_uses_trailing_window():
    points = [(f"2026-12-{index + 1:02d}", value) for index, value in enumerate([1, 2, 3, 4, 5, 10])]
    result = rolling(points, window=3)
    assert len(result) == 6
    assert result[0]["n"] == 1
    assert result[-1]["n"] == 3
    unittest.TestCase().assertAlmostEqual(result[-1]["median"], 5.0)  # window [4, 5, 10]


def test_rolling_skips_none_and_empty():
    assert rolling([]) == []
    result = rolling([("a", 1), ("b", None), ("c", 3)], window=2)
    assert [point["value"] for point in result] == [1.0, 3.0]


def test_halves_comparison_insufficient_and_change():
    assert halves_comparison([("d0", 1.0)])["verdict"] == "insufficient"
    assert halves_comparison([])["verdict"] == "insufficient"

    points = [(f"d{index:02d}", float(index)) for index in range(20)]
    result = halves_comparison(points, seed=0, resamples=500)
    assert result["verdict"] == "changed"
    assert result["diff"] > 0
    assert result["lo"] > 0


# ---------------------------------------------------------------------------
# Weakness ranking
# ---------------------------------------------------------------------------


def _engagement(
    engagement_id: int,
    outcome: str,
    band: str,
    align_ms,
) -> dict:
    return {
        "id": engagement_id,
        "outcome": outcome,
        "metrics": {
            "distance_band": band,
            "time_to_align_ms": align_ms,
        },
    }


def test_weakness_ranking_pools_and_orders():
    engagements = [
        _engagement(index, "B_killed_A", "0-5", 500 + index * 10)
        for index in range(12)
    ]
    engagements += [
        _engagement(index, "A_killed_B", "20-40", 200)
        for index in range(12, 24)
    ]
    engagements.append(_engagement(99, "A_killed_B", "0-5", None))

    result = weakness_ranking(
        engagements, group_keys=("distance_band",), min_n=10, top=3
    )
    assert [item["group"]["distance_band"] for item in result] == ["0-5", "20-40"]

    worst = result[0]
    assert worst["n"] == 13
    assert worst["wins"] == 1
    unittest.TestCase().assertAlmostEqual(worst["win_rate"], 1 / 13)
    # Partial pooling pulls the raw rate toward the player's overall rate.
    assert worst["win_rate"] < worst["pooled_win_rate"] < 0.52
    unittest.TestCase().assertAlmostEqual(worst["median_time_to_align_ms"], 555.0)
    assert worst["n_time_to_align"] == 12
    assert set(worst["engagement_ids"]) == set(range(12)) | {99}
    assert result[1]["pooled_win_rate"] > worst["pooled_win_rate"]


def test_weakness_ranking_respects_min_n_and_empty():
    engagements = [_engagement(index, "A_killed_B", "0-5", 200) for index in range(5)]
    assert weakness_ranking(engagements, min_n=10) == []
    assert weakness_ranking([]) == []


# ---------------------------------------------------------------------------
# Per-match summary
# ---------------------------------------------------------------------------


def test_per_match_summary_orders_and_flags_extreme_time():
    engagements = [
        {"id": 1, "t_start": 0.0, "metrics": {"time_to_align_ms": 300}},
        {"id": 2, "t_start": 5.0, "metrics": {"time_to_align_ms": 300}},
        {"id": 3, "t_start": 9.0, "metrics": {"time_to_align_ms": 300}},
        {"id": 4, "t_start": 12.0, "metrics": {"time_to_align_ms": 1200}},
    ]
    result = per_match_summary(engagements)
    assert [item["id"] for item in result["engagements"]] == [1, 2, 3, 4]
    assert result["strongest_engagement_id"] == 4
    assert result["strongest_signal"] is not None
    assert "time-to-align" in result["strongest_signal"]


def test_per_match_summary_flags_extreme_horizontal_error():
    engagements = [
        {"id": index, "t_start": float(index), "metrics": {"horizontal_error_head": 0.1}}
        for index in range(4)
    ]
    engagements.append(
        {"id": 9, "t_start": 99.0, "metrics": {"horizontal_error_head": -0.8}}
    )
    result = per_match_summary(engagements)
    assert result["strongest_engagement_id"] == 9
    assert "horizontal error" in result["strongest_signal"]


def test_per_match_summary_no_signal_and_empty():
    calm = [
        {"id": index, "t_start": float(index), "metrics": {"time_to_align_ms": 300}}
        for index in range(4)
    ]
    assert per_match_summary(calm)["strongest_signal"] is None

    empty = per_match_summary([])
    assert empty["engagements"] == []
    assert empty["n"] == 0
    assert empty["strongest_signal"] is None


def load_tests(loader, tests, pattern):
    return unittest.TestSuite(unittest.FunctionTestCase(case)
                              for name, case in globals().items() if name.startswith("test_"))
