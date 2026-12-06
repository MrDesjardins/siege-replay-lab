"""Pure statistics for 3D aim analysis.

Everything here is a pure function of its arguments: no database access, no
global random state, no filesystem.  Randomness is always seeded through an
explicit ``random.Random(seed)`` so results are reproducible.

The module follows the small-sample honesty rules in ``docs/AIM_ANALYSIS_PLAN.md``:

* intervals are reported, never bare point estimates;
* a verdict needs a minimum *n*, a CI that excludes zero and a minimum effect;
* missing metric values are skipped, and the reported *n* counts only values
  that were actually measured;
* empty input never raises.

Only the Python standard library is used.
"""

from __future__ import annotations

import math
import random
from typing import Any, Iterable, Sequence

__all__ = [
    "rate_interval",
    "median_ci",
    "bias_verdict",
    "compare_groups",
    "rolling",
    "halves_comparison",
    "weakness_ranking",
    "per_match_summary",
]

# ---------------------------------------------------------------------------
# Small numeric helpers
# ---------------------------------------------------------------------------


def _clean(values: Iterable[Any]) -> list[float]:
    """Drop ``None`` (and non-finite) values and coerce the rest to float."""

    out: list[float] = []
    if values is None:
        return out
    for value in values:
        if value is None:
            continue
        try:
            number = float(value)
        except (TypeError, ValueError):
            continue
        if math.isnan(number) or math.isinf(number):
            continue
        out.append(number)
    return out


def _number(value: Any) -> float | None:
    cleaned = _clean([value])
    return cleaned[0] if cleaned else None


def _median(values: Sequence[float]) -> float | None:
    n = len(values)
    if n == 0:
        return None
    ordered = sorted(values)
    mid = n // 2
    if n % 2:
        return float(ordered[mid])
    return (ordered[mid - 1] + ordered[mid]) / 2.0


def _percentile(ordered: Sequence[float], q: float) -> float:
    """Linear-interpolation percentile of an already sorted sequence."""

    if not ordered:
        return float("nan")
    if len(ordered) == 1:
        return float(ordered[0])
    if q <= 0:
        return float(ordered[0])
    if q >= 1:
        return float(ordered[-1])
    position = q * (len(ordered) - 1)
    lower = int(math.floor(position))
    upper = min(lower + 1, len(ordered) - 1)
    fraction = position - lower
    return ordered[lower] + (ordered[upper] - ordered[lower]) * fraction


# ---------------------------------------------------------------------------
# Beta distribution (regularized incomplete beta + inverse)
# ---------------------------------------------------------------------------


def _beta_continued_fraction(a: float, b: float, x: float) -> float:
    """Evaluate the continued fraction for the incomplete beta (Lentz)."""

    max_iterations = 300
    epsilon = 3e-14
    tiny = 1e-300

    qab = a + b
    qap = a + 1.0
    qam = a - 1.0

    c = 1.0
    d = 1.0 - qab * x / qap
    if abs(d) < tiny:
        d = tiny
    d = 1.0 / d
    h = d

    for m in range(1, max_iterations + 1):
        m2 = 2 * m

        # Even step.
        aa = m * (b - m) * x / ((qam + m2) * (a + m2))
        d = 1.0 + aa * d
        if abs(d) < tiny:
            d = tiny
        c = 1.0 + aa / c
        if abs(c) < tiny:
            c = tiny
        d = 1.0 / d
        h *= d * c

        # Odd step.
        aa = -(a + m) * (qab + m) * x / ((a + m2) * (qap + m2))
        d = 1.0 + aa * d
        if abs(d) < tiny:
            d = tiny
        c = 1.0 + aa / c
        if abs(c) < tiny:
            c = tiny
        d = 1.0 / d
        delta = d * c
        h *= delta

        if abs(delta - 1.0) < epsilon:
            break

    return h


def _beta_regularized(a: float, b: float, x: float) -> float:
    """Regularized incomplete beta function I_x(a, b)."""

    if x <= 0.0:
        return 0.0
    if x >= 1.0:
        return 1.0
    log_beta = math.lgamma(a + b) - math.lgamma(a) - math.lgamma(b)
    front = math.exp(log_beta + a * math.log(x) + b * math.log1p(-x))
    if x < (a + 1.0) / (a + b + 2.0):
        return front * _beta_continued_fraction(a, b, x) / a
    return 1.0 - front * _beta_continued_fraction(b, a, 1.0 - x) / b


def _beta_quantile(a: float, b: float, p: float) -> float:
    """Inverse regularized incomplete beta by bisection."""

    if p <= 0.0:
        return 0.0
    if p >= 1.0:
        return 1.0
    low, high = 0.0, 1.0
    for _ in range(120):
        mid = (low + high) / 2.0
        if _beta_regularized(a, b, mid) < p:
            low = mid
        else:
            high = mid
        if high - low < 1e-12:
            break
    return (low + high) / 2.0


def rate_interval(successes: int, n: int, level: float = 0.90) -> dict[str, Any]:
    """Beta(1+s, 1+n-s) posterior for a binomial rate.

    Returns the posterior mean and a credible interval.  With no data the
    prior is uniform, so the mean is 0.5.
    """

    n = int(n)
    s = int(successes)
    if n < 0:
        n = 0
    s = max(0, min(s, n))

    a = 1.0 + s
    b = 1.0 + n - s
    alpha = (1.0 - level) / 2.0
    mean = a / (a + b)
    lo = _beta_quantile(a, b, alpha)
    hi = _beta_quantile(a, b, 1.0 - alpha)
    return {"mean": mean, "lo": lo, "hi": hi, "n": n, "successes": s}


# ---------------------------------------------------------------------------
# Bootstrap summaries
# ---------------------------------------------------------------------------


def _bootstrap_median_interval(
    values: Sequence[float],
    level: float,
    resamples: int,
    seed: int,
) -> tuple[float | None, float | None, float | None, int]:
    observed = _median(values)
    if observed is None:
        return None, None, None, 0
    n = len(values)
    if n == 1:
        return observed, observed, observed, 1

    rng = random.Random(seed)
    alpha = (1.0 - level) / 2.0
    medians: list[float] = []
    for _ in range(max(1, int(resamples))):
        sample = rng.choices(values, k=n)
        medians.append(_median(sample))  # type: ignore[arg-type]
    medians.sort()
    return (
        observed,
        _percentile(medians, alpha),
        _percentile(medians, 1.0 - alpha),
        n,
    )


def median_ci(
    values: Iterable[Any],
    level: float = 0.90,
    resamples: int = 2000,
    seed: int = 0,
) -> dict[str, Any]:
    """Median with a seeded bootstrap credible interval."""

    cleaned = _clean(values)
    median, lo, hi, n = _bootstrap_median_interval(cleaned, level, resamples, seed)
    return {"median": median, "lo": lo, "hi": hi, "n": n}


def bias_verdict(
    values_in_head_units: Iterable[Any],
    min_n: int = 15,
    min_effect: float = 0.25,
    level: float = 0.90,
    seed: int = 0,
    axis: str = "vertical",
    resamples: int = 2000,
) -> dict[str, Any]:
    """Turn signed head-unit errors into an explicit high/low/right/left verdict.

    A verdict requires ``n >= min_n``, a CI that excludes zero *and* an absolute
    median of at least ``min_effect``.  Otherwise the answer is ``none`` or
    ``insufficient`` with a human-readable reason.  Positive values mean high
    (vertical axis) or right (horizontal axis).
    """

    positive_label = "right" if axis == "horizontal" else "high"
    negative_label = "left" if axis == "horizontal" else "low"

    cleaned = _clean(values_in_head_units)
    n = len(cleaned)
    median, lo, hi, _ = _bootstrap_median_interval(cleaned, level, resamples, seed)

    result: dict[str, Any] = {
        "verdict": "insufficient",
        "median": median,
        "lo": lo,
        "hi": hi,
        "n": n,
        "axis": axis,
        "reason": "",
    }

    if n < min_n:
        result["reason"] = f"not enough evidence (n = {n}, need {min_n})"
        return result
    if median is None or lo is None or hi is None:
        result["reason"] = f"not enough evidence (n = {n})"
        return result

    excludes_zero = lo > 0.0 or hi < 0.0
    if not excludes_zero:
        result["verdict"] = "none"
        result["reason"] = (
            f"{level:.0%} interval spans zero "
            f"(median {median:+.2f}, {lo:+.2f}..{hi:+.2f}, n = {n})"
        )
        return result

    if abs(median) < min_effect:
        result["verdict"] = "none"
        result["reason"] = (
            f"effect {median:+.2f} below the {min_effect:.2f} threshold (n = {n})"
        )
        return result

    label = positive_label if median > 0 else negative_label
    result["verdict"] = label
    result["reason"] = (
        f"{level:.0%} interval excludes zero "
        f"(median {median:+.2f}, {lo:+.2f}..{hi:+.2f}, n = {n})"
    )
    return result


def _bootstrap_median_difference(
    a: Sequence[float],
    b: Sequence[float],
    level: float,
    resamples: int,
    seed: int,
) -> tuple[float | None, float | None, float | None]:
    if not a or not b:
        return None, None, None
    rng = random.Random(seed)
    alpha = (1.0 - level) / 2.0
    diffs: list[float] = []
    for _ in range(max(1, int(resamples))):
        sample_a = rng.choices(a, k=len(a))
        sample_b = rng.choices(b, k=len(b))
        diffs.append(_median(sample_a) - _median(sample_b))  # type: ignore[operator]
    diffs.sort()
    return _median(diffs), _percentile(diffs, alpha), _percentile(diffs, 1.0 - alpha)


def compare_groups(
    a: Iterable[Any],
    b: Iterable[Any],
    min_n: int = 10,
    seed: int = 0,
    level: float = 0.90,
    resamples: int = 2000,
) -> dict[str, Any]:
    """Difference of medians (a - b) with a seeded bootstrap CI.

    Both groups need at least ``min_n`` measured values, otherwise the caller
    gets an explicit ``{"verdict": "insufficient"}``.
    """

    cleaned_a = _clean(a)
    cleaned_b = _clean(b)
    if len(cleaned_a) < min_n or len(cleaned_b) < min_n:
        return {
            "verdict": "insufficient",
            "n_a": len(cleaned_a),
            "n_b": len(cleaned_b),
            "min_n": min_n,
        }

    median_a = _median(cleaned_a)
    median_b = _median(cleaned_b)
    diff = median_a - median_b  # type: ignore[operator]
    _, lo, hi = _bootstrap_median_difference(
        cleaned_a, cleaned_b, level, resamples, seed
    )
    verdict = "different" if (lo is not None and hi is not None and (lo > 0 or hi < 0)) else "similar"
    return {
        "verdict": verdict,
        "diff": diff,
        "lo": lo,
        "hi": hi,
        "median_a": median_a,
        "median_b": median_b,
        "n_a": len(cleaned_a),
        "n_b": len(cleaned_b),
    }


# ---------------------------------------------------------------------------
# Trends
# ---------------------------------------------------------------------------


def _as_point(item: Any) -> tuple[Any, Any]:
    """Accept a ``(date, value)`` pair or a mapping with date/value keys."""

    if isinstance(item, dict):
        date = item.get("date", item.get("played_at", item.get("t")))
        value = item.get("value", item.get("metric"))
        return date, value
    if isinstance(item, (tuple, list)) and len(item) >= 2:
        return item[0], item[1]
    return None, None


def _ordered_points(values_with_dates: Iterable[Any]) -> list[tuple[Any, float]]:
    points: list[tuple[Any, float]] = []
    for item in values_with_dates or []:
        date, value = _as_point(item)
        cleaned = _clean([value])
        if not cleaned:
            continue
        points.append((date, cleaned[0]))
    points.sort(key=lambda pair: (pair[0] is None, pair[0]))
    return points


def rolling(values_with_dates: Iterable[Any], window: int = 20) -> list[dict[str, Any]]:
    """Rolling median (and mean) over the trailing ``window`` values."""

    points = _ordered_points(values_with_dates)
    window = max(1, int(window))
    result: list[dict[str, Any]] = []
    for index, (date, value) in enumerate(points):
        start = max(0, index - window + 1)
        chunk = [point[1] for point in points[start : index + 1]]
        result.append(
            {
                "date": date,
                "value": value,
                "median": _median(chunk),
                "mean": sum(chunk) / len(chunk),
                "n": len(chunk),
            }
        )
    return result


def halves_comparison(
    values_with_dates: Iterable[Any],
    seed: int = 0,
    level: float = 0.90,
    resamples: int = 2000,
) -> dict[str, Any]:
    """Compare the median of the first half against the last half."""

    points = _ordered_points(values_with_dates)
    values = [point[1] for point in points]
    n = len(values)
    if n < 2:
        return {"verdict": "insufficient", "n": n}

    split = n // 2
    first = values[:split]
    last = values[split:]
    if not first or not last:
        return {"verdict": "insufficient", "n": n}

    first_median = _median(first)
    last_median = _median(last)
    diff = last_median - first_median  # type: ignore[operator]
    _, lo, hi = _bootstrap_median_difference(last, first, level, resamples, seed)
    verdict = "changed" if (lo is not None and hi is not None and (lo > 0 or hi < 0)) else "stable"
    return {
        "verdict": verdict,
        "diff": diff,
        "lo": lo,
        "hi": hi,
        "first_median": first_median,
        "last_median": last_median,
        "n_first": len(first),
        "n_last": len(last),
    }


# ---------------------------------------------------------------------------
# Engagement-level summaries
# ---------------------------------------------------------------------------

_WIN_OUTCOME = "A_killed_B"
_DEFAULT_GROUP_KEYS = (
    "distance_band",
    "elevation_rel",
    "role",
    "enemy_stance",
    "player_weapon",
)


def _metric(engagement: dict[str, Any], key: str) -> Any:
    """Look a value up on the row first, then inside ``metrics``."""

    if key in engagement and engagement[key] is not None:
        return engagement[key]
    metrics = engagement.get("metrics")
    if isinstance(metrics, dict):
        return metrics.get(key)
    return None


def _group_value(engagement: dict[str, Any], key: str) -> Any:
    return _metric(engagement, key)


def _group_label(group: dict[str, Any]) -> str:
    parts = [f"{key}={value}" for key, value in group.items()]
    return ", ".join(parts)


def weakness_ranking(
    engagements: Iterable[dict[str, Any]],
    group_keys: Sequence[str] = _DEFAULT_GROUP_KEYS,
    min_n: int = 10,
    top: int = 3,
) -> list[dict[str, Any]]:
    """Rank context groups by partially pooled engagement-win rate.

    Wins are ``outcome == "A_killed_B"``.  Each group's raw rate is shrunk
    toward the player's overall rate with a Beta prior of strength 10, so a
    small hot or cold streak cannot dominate.  Median time-to-align is reported
    alongside.  Groups below ``min_n`` are omitted.
    """

    rows = list(engagements or [])
    if not rows:
        return []

    total = len(rows)
    total_wins = sum(1 for row in rows if row.get("outcome") == _WIN_OUTCOME)
    overall_rate = total_wins / total
    prior_strength = 10.0
    prior_alpha = overall_rate * prior_strength

    buckets: dict[tuple[Any, ...], list[dict[str, Any]]] = {}
    for row in rows:
        key = tuple(_group_value(row, name) for name in group_keys)
        buckets.setdefault(key, []).append(row)

    ranked: list[dict[str, Any]] = []
    for key, bucket in buckets.items():
        n = len(bucket)
        if n < min_n:
            continue
        wins = sum(1 for row in bucket if row.get("outcome") == _WIN_OUTCOME)
        pooled = (wins + prior_alpha) / (n + prior_strength)
        aligns = _clean(_metric(row, "time_to_align_ms") for row in bucket)
        ranked.append(
            {
                "group": dict(zip(group_keys, key)),
                "label": _group_label(dict(zip(group_keys, key))),
                "n": n,
                "wins": wins,
                "win_rate": wins / n,
                "pooled_win_rate": pooled,
                "median_time_to_align_ms": _median(aligns),
                "n_time_to_align": len(aligns),
                "engagement_ids": [row.get("id") for row in bucket],
            }
        )

    ranked.sort(
        key=lambda item: (
            item["pooled_win_rate"],
            -(item["median_time_to_align_ms"] or 0.0),
        )
    )
    return ranked[: max(0, int(top))]


def per_match_summary(engagements: Iterable[dict[str, Any]]) -> dict[str, Any]:
    """Ordered engagement list plus at most one cross-engagement signal.

    The signal is only emitted when a single engagement's ``time_to_align_ms``
    or ``|horizontal_error_head|`` is more than 2.5x that match's median.  The
    list is ordered by start time so it can drive the match view directly.
    """

    rows = list(engagements or [])
    rows.sort(
        key=lambda row: (
            row.get("t_start") if row.get("t_start") is not None else float("-inf"),
            row.get("id") if row.get("id") is not None else 0,
        )
    )

    align_values = _clean(_metric(row, "time_to_align_ms") for row in rows)
    horizontal_values = [
        abs(value)
        for value in _clean(_metric(row, "horizontal_error_head") for row in rows)
    ]
    median_align = _median(align_values)
    median_horizontal = _median(horizontal_values)

    best: tuple[float, dict[str, Any], str] | None = None
    for row in rows:
        align = _number(_metric(row, "time_to_align_ms"))
        if align is not None and median_align and median_align > 0:
            ratio = align / median_align
            if ratio > 2.5:
                text = (
                    f"time-to-align {align:.0f} ms vs. "
                    f"your {median_align:.0f} ms median"
                )
                if best is None or ratio > best[0]:
                    best = (ratio, row, text)

        horizontal = _number(_metric(row, "horizontal_error_head"))
        if horizontal is not None:
            magnitude = abs(horizontal)
            if median_horizontal and median_horizontal > 0:
                ratio = magnitude / median_horizontal
                if ratio > 2.5:
                    text = (
                        f"horizontal error {magnitude:.2f} head-widths vs. "
                        f"your {median_horizontal:.2f} median"
                    )
                    if best is None or ratio > best[0]:
                        best = (ratio, row, text)

    return {
        "engagements": rows,
        "n": len(rows),
        "median_time_to_align_ms": median_align,
        "n_time_to_align": len(align_values),
        "median_horizontal_error_head": median_horizontal,
        "n_horizontal": len(horizontal_values),
        "strongest_signal": best[2] if best else None,
        "strongest_engagement_id": best[1].get("id") if best else None,
    }
