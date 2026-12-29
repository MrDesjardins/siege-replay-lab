"""Tier A aim engine: full-rate native tracks -> engagements -> metrics -> API views.

Implements docs/AIM_ANALYSIS_PLAN.md WP2.1 (engagement builder), WP3.1 (Tier A
metrics) and the aggregation behind docs/AIM_API.md section 2.  Pure Python
standard library; every function here is deterministic.

Conventions
-----------
* Positions are native replay metres (x, y horizontal, z up, ground-snapped foot
  height); times are seconds since prep start, as in ``native_tracks``.
* The first five track columns are ``[t, x, y, z, yawDeg|None]``. Full-rate
  samples add yaw record type, an observed-position flag, and observed view pitch.
  Missing rotations are never filled for aim metrics.
* Horizontal error is ``bearing_to_enemy - yaw`` wrapped to (-180, 180]:
  **positive = recorded heading right of the target**, assuming the native x/y frame is
  right-handed with z up (yaw counter-clockwise).  Handedness has not been
  independently verified, so left/right *bias* is reported with that caveat and
  match feedback never names a side.

Interpretation choices (documented deviations from the plan wording)
--------------------------------------------------------------------
* A contact requires both actors within 30 m and in the same floor band (or
  under 1.5 m apart vertically), with at least one facing the other for 0.3 s.
  Merge same-pair contacts within 6 s and drop episodes shorter than 0.4 s.
  ``elevationRel`` remains based on the height difference (same: |dz| < 1.8 m).
* Kill anchor: the victim's last tracked sample at or before the kill-feed
  packet (+0.1 s), if within 2 s; else the packet time.  Each player is "alive"
  only up to their own death anchor, so corpses never create contacts and no
  engagement crosses a death.
* Team kills, suicides and posthumous kills are anchored events without aim
  metrics; they do not enter duel aggregates.
* Kill-anchored contact start: the latest contact (re)start in
  ``[anchor - 3 s, anchor]`` for that pair, else ``anchor - 2 s``.
* ``traded``: both the player and the enemy died within 3 s of each other.
  Kills/deaths are tracked separately (``playerKilled``/``playerDied``) so a
  traded duel still counts as a kill for the player who got it.
"""

from __future__ import annotations

import bisect
import json
import math
import re
from datetime import datetime
from typing import Any, Iterable, Mapping, Sequence

import aim_stats
import coaching
import map3d as _map3d
from native_tracks import HELD, MAX_AIM_POSITION_GAP_SECONDS, STEADY, floor_for_z, validation_summary

ENGINE_VERSION = "aim_engine/9"
METRIC_VERSION = "tierA/9"

# WP2.1 engagement builder
CONTACT_DIST_M = 30.0
FACING_DEG = 20.0
FACING_YAW_MAX_GAP_S = 0.15  # interpolation for contact detection only
CONTACT_DZ_M = 1.5
SAME_FLOOR_DZ_M = 1.8
HYSTERESIS_S = 0.3
CONTACT_MIN_S = 0.4
CONTACT_MERGE_S = 6.0
GRID_S = 0.05
KILL_LOOKBACK_S = 3.0
KILL_FALLBACK_S = 2.0
ANCHOR_MAX_S = 2.0
DISTANCE_SHARED_MAX_S = 0.25
DISTANCE_KILLER_POSE_MAX_S = 0.15
DISTANCE_FEED_MAX_S = 1.0
TRADE_S = 3.0
ROLE_WINDOW_S = 0.5
MOVING_MPS = 1.5
SLOW_MPS = 0.4

# WP3.1 Tier A metrics
HEAD_WIDTH_M = 0.25
YAW_GAP_GATE_MS = 150.0
INSTANT_YAW_MAX_S = 0.10
INSTANT_PITCH_MAX_S = 0.10
PITCH_SERIES_MAX_GAP_S = 0.15
ALIGN_MIN_DEG = 2.0
ALIGN_HOLD_S = 0.10
FACING_KILLER_DEG = 30.0
FACING_KILLER_LEAD_S = 0.5
MOTION_WINDOW_S = 0.3
PRE_AIM_WINDOW_S = 1.0
SLOT_S = 0.036
WINDOW_BEFORE_S = 1.5
WINDOW_AFTER_S = 0.5
OTHERS_STEP_S = 0.2
VERTICAL_MODEL = "equal_eye_height"

# Aggregation
KPI_MIN_N = 5
GROUP_MIN_N = 10
FOCUS_MIN_N = 10
BIAS_MIN_N = 15
ROLLING_WINDOW = 20
BIAS_MAX_ABS_DEG = 25.0

# Every map with an official blueprint (``map3d.MAPS`` is the single source).
MAP_SLUGS = tuple(_map3d.MAPS)

# Bomb-site names (r6-dissect ``site`` strings such as "2F Cigar Room, 2F Pool")
# that identify a map when r6-dissect only reports ``Map(<id>)``. Only distinctive
# room names: nothing generic ("kitchen", "garage", "office") and no string that
# appears inside another map's hint. Two hits are needed to name a map.
_SITE_HINTS: dict[str, tuple[str, ...]] = {
    "coastline": ("hookah lounge", "billiards room", "service entrance", "penthouse", "theater"),
    "kanal": ("kayaks", "radar room", "server room", "map room", "security room"),
    "oregon": ("kids' dorms", "dorms main hall", "dining hall", "laundry room"),
    "bank": ("executive lounge", "ceo office", "lockers", "cctv room, b"),
    "clubhouse": ("cash room", "church", "arsenal room", "gym"),
    "chalet": ("master bedroom", "wine cellar", "snowmobile garage"),
    "lair": ("r6 room", "lab support", "master office", "weapon maintenance"),
    "consulate": ("consul office", "press room", "b garage", "visa office"),
    "nighthaven": ("command center", "servers", "assembly", "tank"),
    "calypso": ("cigar room", "2f pool"),
    "border": ("armory", "ventilation room", "customs inspection", "supply room"),
    "emeraldplains": ("administration", "private gallery", "gold lounge"),
    "favela": ("packaging room", "footballer", "biker", "aunt", "meth lab", "coin farm"),
    "fortress": ("commander", "dormitory", "briefing room", "hammam", "sitting room"),
    "hereford": ("fermentation", "brewery", "tractor storage", "ammo storage", "shooting range"),
    "house": ("training room", "kids bedroom", "music room", "rear stage"),
    "kafe": ("cocktail lounge", "fireplace hall", "mining room", "train museum", "reading room", "bakery"),
    "outback": ("compressor room", "gear store", "party room", "nature room"),
    "plane": ("executive office", "staff section", "cargo hold", "luggage hold", "executive bedroom"),
    "skyscraper": ("karaoke", "tea room", "exhibition", "geisha", "bbq"),
    "themepark": ("initiation room", "throne room", "daycare", "bunk", "drug lab"),
    "tower": ("gift shop", "lantern room", "media center", "restaurant"),
    "villa": ("aviator room", "trophy room", "statuary room", "library"),
    "yacht": ("cockpit", "maps room", "engine control"),
}

_DISPLAY = {slug: spec["title"] for slug, spec in _map3d.MAPS.items()}

LOCKED_TIERS = [
    {"tier": "C", "label": "Stance matchup breakdowns",
     "reason": "Candidate stance transitions exist on some build-10050079 rounds, but grouping by initial stance and coverage still needs labeled footage"},
    {"tier": "D", "label": "Per-weapon difficulty",
     "reason": "Equipped weapon not decoded yet; operator is the only proxy"},
    {"tier": "E", "label": "Shots, hits and recoil",
     "reason": "Fire, hit and damage events not decoded yet"},
]


# ---------------------------------------------------------------------------
# Small helpers


def wrap_deg(deg: float) -> float:
    """Wrap to (-180, 180]."""
    if -180.0 < deg <= 180.0:
        return deg
    value = (deg + 180.0) % 360.0 - 180.0
    return 180.0 if value == -180.0 else value


def horizontal_error(px: float, py: float, yaw_deg: float, ex: float, ey: float) -> float:
    """Signed horizontal error (deg): positive = recorded heading right of the target."""
    bearing = math.degrees(math.atan2(ey - py, ex - px))
    return wrap_deg(bearing - yaw_deg)


def head_widths(err_deg: float | None, distance: float | None) -> float | None:
    if err_deg is None or distance is None or abs(err_deg) >= 80.0:
        return None
    return math.tan(math.radians(err_deg)) * distance / HEAD_WIDTH_M


def vertical_error(p, e, pitch_deg: float) -> tuple[float, float] | None:
    """Pitch minus target elevation, plus 3D range to an equal-eye-height target.

    The unknown eye offsets cancel only under the equal-eye-height assumption.
    The range scales angular error into 0.25 m units perpendicular to the
    target sightline in the vertical plane, not world-Z at the opponent's x/y.
    """
    dx, dy, dz = (v - u for u, v in zip(p, e))
    planar = math.hypot(dx, dy)
    distance = math.hypot(planar, dz)
    if distance <= 1e-9:
        return None
    return pitch_deg - math.degrees(math.atan2(dz, planar)), distance


def align_threshold_deg(distance: float | None) -> float:
    if not distance or distance <= 0:
        return ALIGN_MIN_DEG
    return max(ALIGN_MIN_DEG, math.degrees(math.atan((HEAD_WIDTH_M / 2.0) / distance)))


DISTANCE_BANDS = ("0-5 m", "5-10 m", "10-20 m", "20-40 m", "40+ m")


def distance_band(distance: float | None) -> str | None:
    if distance is None:
        return None
    for hi, label in ((5, "0-5 m"), (10, "5-10 m"), (20, "10-20 m"), (40, "20-40 m")):
        if distance < hi:
            return label
    return "40+ m"


def distance_band_order(value: Any) -> int:
    """Near-to-far order; unknown bands sort last without dropping the row."""
    try:
        return DISTANCE_BANDS.index(str(value))
    except ValueError:
        return len(DISTANCE_BANDS)


def elevation_rel(dz: float | None) -> str | None:
    """``dz`` = player z - enemy z (ground-snapped)."""
    if dz is None:
        return None
    if abs(dz) < SAME_FLOOR_DZ_M:
        return "same floor"
    return "above" if dz > 0 else "below"


def motion_label(speed: float | None) -> str | None:
    if speed is None:
        return None
    if speed > MOVING_MPS:
        return "moving"
    return "slow" if speed > SLOW_MPS else "planted"


def _r(value: float | None, nd: int = 2) -> float | None:
    return None if value is None else round(float(value), nd)


def _signed(value: float | None, nd: int = 2) -> float | None:
    return None if value is None else wrap_deg(round(value, nd))


def _yaw_gated(gap_ms: float | None) -> bool:
    return gap_ms is not None and gap_ms > YAW_GAP_GATE_MS + 1e-6


def played_at_from_name(name: str | None) -> str | None:
    """``Match-2026-12-01_19-28-07-25504`` -> ``2026-12-01T19:28:07``."""
    if not name:
        return None
    m = re.search(r"(\d{4})-(\d{2})-(\d{2})_(\d{2})-(\d{2})-(\d{2})", name)
    if not m:
        return None
    try:
        return datetime(*(int(g) for g in m.groups())).isoformat()
    except ValueError:
        return None


def map_slug(map_name: str | None, sites: Iterable[str | None] = ()) -> str | None:
    """Contract slug for an r6-dissect map name, or from bomb-site names."""
    if map_name:
        if slug := _map3d.slug_for_native(map_name):
            return slug
        key = re.sub(r"y\d+$", "", re.sub(r"[^a-z0-9]", "", map_name.lower()))
        for slug in MAP_SLUGS:
            if key == slug or key.startswith(slug):
                return slug
    text = " | ".join(s.lower() for s in sites if s)
    if not text:
        return None
    best, best_hits = None, 0
    for slug, hints in _SITE_HINTS.items():
        hits = sum(1 for hint in hints if hint in text)
        if hits > best_hits:
            best, best_hits = slug, hits
    return best if best_hits >= 2 else None


def map_display(map_name: str | None, slug: str | None) -> str:
    """Human map label, independent of blueprint availability."""
    if isinstance(map_name, str) and map_name.strip() and not map_name.strip().startswith("Map("):
        if slug in _DISPLAY and map_slug(map_name) == slug:
            return _DISPLAY[slug]
        base = re.sub(r"Y\d+$", "", map_name.strip())
        return re.sub(r"(?<=[a-z])(?=[A-Z])", " ", base)
    return _DISPLAY.get(slug, "Unlisted map")


# ---------------------------------------------------------------------------
# Track access


class Track:
    """Column view over ``[t, x, y, z, yaw|None]`` samples, clipped at ``t_end``."""

    def __init__(self, samples: Sequence[Sequence[Any]] | None, t_end: float | None = None):
        source = [s for s in (samples or []) if len(s) >= 4]
        if any(float(a[0]) > float(b[0]) for a, b in zip(source, source[1:])):
            source.sort(key=lambda s: float(s[0]))
        rows = []
        observed = []
        gaps = []
        previous = None
        broken = False
        for s in source:
            t = float(s[0])
            if s[1] is None:
                broken = True
                continue
            if len(s) < 7 or s[6]:
                if previous is not None and (broken or t - previous > MAX_AIM_POSITION_GAP_SECONDS + 1e-9):
                    gaps.append((previous, t))
                previous, broken = t, False
                if t_end is None or t <= t_end + 1e-9:
                    observed.append(t)
            if t_end is None or t <= t_end + 1e-9:
                rows.append(s)
        if broken and previous is not None:
            gaps.append((previous, float(source[-1][0])))
        self.samples = rows
        self.t = [float(s[0]) for s in rows]
        self.x = [float(s[1]) for s in rows]
        self.y = [float(s[2]) for s in rows]
        self.z = [float(s[3]) for s in rows]
        self.observed_t = observed
        if t_end is not None:
            gaps = [(a, b) for a, b in gaps if a < t_end]
        self.gap_starts = [a for a, _ in gaps]
        self.gap_ends = [b for _, b in gaps]
        self.death_t = t_end
        self.yt: list[float] = []
        self.yv: list[float] = []
        self.recorded_yt: list[float] = []  # without facings filled into a steady silence
        for s in rows:
            if len(s) >= 5 and s[4] is not None and self.pos(float(s[0])) is not None:
                self.yt.append(float(s[0]))
                self.yv.append(wrap_deg(float(s[4])))
                if len(s) < 6 or s[5] != STEADY:
                    self.recorded_yt.append(float(s[0]))
        self.pt: list[float] = []
        self.pv: list[float] = []
        for s in rows:
            if len(s) > 7 and s[7] is not None and self.pos_observed(float(s[0])) is not None:
                self.pt.append(float(s[0]))
                self.pv.append(float(s[7]))

    def __bool__(self) -> bool:
        return bool(self.t)

    @property
    def t0(self) -> float | None:
        return self.t[0] if self.t else None

    @property
    def t1(self) -> float | None:
        return self.t[-1] if self.t else None

    def pos(self, t: float, tolerance: float = 0.15) -> tuple[float, float, float] | None:
        if (not self.t or t < self.t[0] - tolerance or t > self.t[-1] + tolerance
                or (self.death_t is not None and t > self.death_t + 1e-9)):
            return None
        idx = bisect.bisect_left(self.gap_starts, t - 1e-9) - 1
        if idx >= 0 and t < self.gap_ends[idx] - 1e-9:
            return None
        k = bisect.bisect_right(self.t, t)
        if k <= 0:
            return self.x[0], self.y[0], self.z[0]
        if k >= len(self.t):
            return self.x[-1], self.y[-1], self.z[-1]
        a, b = k - 1, k
        dt = self.t[b] - self.t[a]
        if dt <= 1e-9:
            return self.x[a], self.y[a], self.z[a]
        f = (t - self.t[a]) / dt
        return (self.x[a] + (self.x[b] - self.x[a]) * f,
                self.y[a] + (self.y[b] - self.y[a]) * f,
                self.z[a] + (self.z[b] - self.z[a]) * f)

    def pos_observed(self, t: float) -> tuple[float, float, float] | None:
        """Position only inside the observed span ``[first, last]`` observed pose.

        No tolerance and no extrapolation: rows the extractor interpolated
        beyond the first or last observed pose (yaw-only ticks) do not extend
        the span.  Aim metrics measure against these positions only.
        """
        obs = self.observed_t
        if not obs or t < obs[0] - 1e-9 or t > obs[-1] + 1e-9:
            return None
        return self.pos(t, 0.0)

    def yaw_near(self, t: float, max_dt: float) -> tuple[float, float] | None:
        """Nearest yaw sample ``(t, yaw)`` within ``max_dt`` seconds, recorded ones first."""
        j = _nearest_index(self.recorded_yt, t, max_dt)
        j = (_nearest_index(self.yt, t, max_dt) if j is None
             else bisect.bisect_right(self.yt, self.recorded_yt[j]) - 1)
        return None if j is None else (self.yt[j], self.yv[j])

    def yaw_at_or_before(self, t: float, max_dt: float) -> tuple[float, float] | None:
        """Latest yaw sample ``(t, yaw)`` at or before ``t``, at most ``max_dt`` earlier, recorded ones first."""
        k = bisect.bisect_right(self.recorded_yt, t) - 1
        k = bisect.bisect_right(self.yt, self.recorded_yt[k] if k >= 0 and t - self.recorded_yt[k] <= max_dt + 1e-9
                                else t) - 1
        if k < 0 or t - self.yt[k] > max_dt + 1e-9:
            return None
        return self.yt[k], self.yv[k]

    def pitch_near(self, t: float, *, cutoff: float) -> tuple[float, float] | None:
        """Nearest observed pitch within 100 ms, with no pose gap in between."""
        end = bisect.bisect_right(self.pt, cutoff + 1e-9)
        k = bisect.bisect_left(self.pt, t, hi=end)
        candidates = (j for j in (k - 1, k) if 0 <= j < end)
        j = min(candidates, key=lambda j: abs(self.pt[j] - t), default=None)
        if j is None or abs(self.pt[j] - t) > INSTANT_PITCH_MAX_S + 1e-9 or self.pos_observed(t) is None:
            return None
        u = self.pt[j]
        return None if self.crosses_gap(min(u, t), max(u, t)) else (u, self.pv[j])

    def yaw_bracketed(self, t: float, max_gap: float) -> float | None:
        """Exact or shortest-arc interpolation only between nearby yaw samples."""
        k = bisect.bisect_left(self.yt, t)
        if k < len(self.yt) and self.yt[k] == t:
            return self.yv[k]
        if 0 < k < len(self.yt):
            span = self.yt[k] - self.yt[k - 1]
            if span <= max_gap + 1e-9:
                f = (t - self.yt[k - 1]) / span
                return wrap_deg(self.yv[k - 1] + f * wrap_deg(self.yv[k] - self.yv[k - 1]))
        return None

    def yaw_between(self, t0: float, t1: float) -> list[tuple[float, float]]:
        lo = bisect.bisect_left(self.yt, t0 - 1e-9)
        hi = bisect.bisect_right(self.yt, t1 + 1e-9)
        return list(zip(self.yt[lo:hi], self.yv[lo:hi]))

    def max_yaw_gap_ms(self, t0: float, t1: float) -> float | None:
        """Largest interval without a yaw sample covering ``[t0, t1]``.

        Boundary gaps count: the span from the last yaw sample before ``t0``
        (or ``t0`` itself) to the first one inside, and likewise at ``t1``.
        """
        if t1 < t0:
            return None
        if not self.yt:
            return (t1 - t0) * 1000.0 if t1 > t0 else None
        lo = bisect.bisect_left(self.yt, t0)
        hi = bisect.bisect_right(self.yt, t1)
        points = self.yt[lo:hi]
        prev = self.yt[lo - 1] if lo > 0 and (not points or points[0] > t0 + 1e-9) else t0
        nxt = self.yt[hi] if hi < len(self.yt) and (not points or points[-1] < t1 - 1e-9) else t1
        chain = [prev] + points + [nxt]
        return max((b - a) * 1000.0 for a, b in zip(chain, chain[1:])) if len(chain) > 1 else 0.0

    def coverage(self, t0: float, t1: float) -> float | None:
        if t1 <= t0:
            return None
        slots = max(1, int(math.ceil((t1 - t0) / SLOT_S)))
        hit = {int((t - t0) / SLOT_S) for t, _ in self.yaw_between(t0, t1)}
        return min(1.0, len([s for s in hit if 0 <= s < slots]) / slots)

    def speed(self, t: float, window: float) -> float | None:
        if window <= 0 or self.crosses_gap(t - window, t):
            return None
        a, b = self.pos(t - window, 0.0), self.pos(t, 0.0)
        if a is None or b is None:
            return None
        return math.hypot(b[0] - a[0], b[1] - a[1]) / window

    def crosses_gap(self, t0, t1) -> bool:
        idx = bisect.bisect_left(self.gap_starts, t1 - 1e-9) - 1
        return idx >= 0 and self.gap_ends[idx] > t0 + 1e-9

    def break_times(self, t0, t1):
        if self.death_t is not None:
            t1 = min(t1, self.death_t)
        if t1 <= t0:
            return []
        lo = bisect.bisect_right(self.gap_ends, t0)
        hi = bisect.bisect_left(self.gap_starts, t1)
        return [round((max(t0, a) + min(t1, b)) / 2, 3)
                for a, b in zip(self.gap_starts[lo:hi], self.gap_ends[lo:hi])]

    def _held_start(self, t0):
        """The last known row before ``t0`` when nothing supports a position there.

        For drawing only: it is tagged ``held`` and no metric reads it.
        """
        k = bisect.bisect_left(self.t, t0 - 1e-9) - 1
        if k < 0 or self.pos(t0, 0.0) is not None or (self.death_t is not None and t0 >= self.death_t):
            return None
        j = bisect.bisect_right(self.yt, t0) - 1
        return [round(t0, 3), self.x[k], self.y[k], self.z[k], self.yv[j] if j >= 0 else None, None, HELD]

    def _window(self, t0, t1):
        lo = bisect.bisect_left(self.t, t0 - 1e-9)
        hi = bisect.bisect_right(self.t, t1 + 1e-9)
        rows = [(list(s[:4]) + [wrap_deg(s[4]) if len(s) >= 5 and s[4] is not None else None,
                                s[7] if len(s) > 7 else None, self._observed_position(s)],
                  s[5] if len(s) >= 6 else None) for s in self.samples[lo:hi] if self.pos(s[0]) is not None]
        if held := self._held_start(t0):
            rows.insert(0, (held, None))
        breaks = self.break_times(t0, t1)
        if breaks:
            rows.extend(([t, None, None, None, None, None], None) for t in breaks)
            rows.sort(key=lambda item: item[0][0])
        return rows

    def window(self, t0: float, t1: float) -> list[list[Any]]:
        return [row for row, _ in self._window(t0, t1)]

    def yaw_sources(self, t0: float, t1: float) -> list[str | None]:
        return [source for _, source in self._window(t0, t1)]

    @staticmethod
    def _observed_position(sample):
        return sample[6] if len(sample) > 6 else None

    def thinned(self, t0: float, t1: float, step: float = OTHERS_STEP_S) -> list[list[Any]]:
        """~5 Hz view with position provenance and the observed death endpoint, if any."""
        if not self.t:
            return []
        start, end = max(t0, self.t[0]), min(t1, self.t[-1])
        out = []
        k = 0
        while start + k * step <= end + 1e-9:
            t = start + k * step
            i = _nearest_index(self.t, t, 1e-9)
            if i is not None:
                t = self.t[i]
                i = bisect.bisect_right(self.t, t) - 1  # same row as pos() at a duplicate timestamp
            p = self.pos(t, 0.0)
            yaw = None
            j = bisect.bisect_right(self.yt, t) - 1
            if j >= 0 and t - self.yt[j] <= 2.0 and not self.crosses_gap(self.yt[j], t):
                yaw = wrap_deg(round(self.yv[j], 1))
            if p is not None:
                observed = self._observed_position(self.samples[i]) if i is not None else False
                out.append([round(t, 3), round(p[0], 2), round(p[1], 2), round(p[2], 2), yaw, None, observed])
            k += 1
        if self.death_t is not None and t0 <= self.death_t <= t1 + 1e-9:
            lo = bisect.bisect_left(self.t, self.death_t - 1e-9)
            hi = bisect.bisect_right(self.t, self.death_t + 1e-9)
            # Use the actual XYZ row. The thinned grid can miss it or hit the same rounded tick.
            candidates = [s for s in self.samples[lo:hi] if len(s) < 7 or s[6] is True]
            if candidates and self.pos_observed(self.death_t) is not None:
                s = next((s for s in reversed(candidates) if self._observed_position(s) is True), candidates[-1])
                t = round(self.death_t, 3)
                out = [row for row in out if row[0] < t]
                yaw = wrap_deg(s[4]) if len(s) >= 5 and s[4] is not None else None
                out.append([t, *s[1:4], yaw, None, self._observed_position(s)])
        if held := self._held_start(t0):
            out.append(held)
        out.extend([t, None, None, None, None, None] for t in self.break_times(t0, t1))
        return sorted(out, key=lambda row: row[0])


def _nearest_index(times: Sequence[float], t: float, max_dt: float) -> int | None:
    k = bisect.bisect_left(times, t)
    best = min((j for j in (k - 1, k) if 0 <= j < len(times)),
               key=lambda j: abs(times[j] - t), default=None)
    return best if best is not None and abs(times[best] - t) <= max_dt + 1e-9 else None


def _err_at(player: Track, enemy: Track, t: float) -> float | None:
    """Horizontal error at a yaw sample time ``t`` (player yaw exactly at ``t``)."""
    hit = player.yaw_near(t, 1e-6)
    p, e = player.pos_observed(t), enemy.pos_observed(t)
    if hit is None or p is None or e is None:
        return None
    return horizontal_error(p[0], p[1], hit[1], e[0], e[1])


def _facing(track: Track, t: float, pa, pb) -> bool:
    yaw = track.yaw_bracketed(t, FACING_YAW_MAX_GAP_S)
    return yaw is not None and abs(horizontal_error(pa[0], pa[1], yaw, pb[0], pb[1])) <= FACING_DEG


# ---------------------------------------------------------------------------
# Contacts (WP2.1)


def detect_contacts(a: Track, b: Track, lo: float, hi: float,
                    floors: Sequence[Mapping[str, Any]] = ()) -> list[dict[str, Any]]:
    """Proximity/facing contact episodes between two alive tracks in ``[lo, hi]``.

    Returns ``[{"start", "end", "starts": [qualifying run starts]}]``. Each run
    needs one continuous facing actor; alternating glances cannot start one.
    """
    if not a or not b or hi - lo < GRID_S:
        return []
    n = int((hi - lo + 1e-9) / GRID_S) + 1
    runs: list[tuple[float, float]] = []
    started: list[float | None] = [None, None]
    for i in range(n + 1):  # final false sample closes either open run
        t = lo + i * GRID_S
        facing = (False, False)
        if i < n:
            pa, pb = a.pos(t, 0.0), b.pos(t, 0.0)
            if pa is not None and pb is not None and math.dist(pa, pb) <= CONTACT_DIST_M:
                same_floor = abs(pa[2] - pb[2]) < CONTACT_DZ_M
                if not same_floor and floors:
                    a_floor = floor_for_z(pa[2], floors)
                    same_floor = a_floor is not None and a_floor == floor_for_z(pb[2], floors)
                if same_floor:
                    facing = _facing(a, t, pa, pb), _facing(b, t, pb, pa)
        for idx, ok in enumerate(facing):
            start = started[idx]
            if ok and start is None:
                started[idx] = t
            elif not ok and start is not None:
                end = lo + (i - 1) * GRID_S
                if end - start >= HYSTERESIS_S - 1e-9:
                    runs.append((start, end))
                started[idx] = None

    episodes: list[dict[str, Any]] = []
    for start, end in sorted(runs):
        last = episodes[-1] if episodes else None
        if (last is not None and start - last["end"] <= CONTACT_MERGE_S + 1e-9
                and not a.crosses_gap(last["end"], start) and not b.crosses_gap(last["end"], start)):
            if start > last["end"]:
                last["starts"].append(start)
            last["end"] = max(end, last["end"])
        else:
            episodes.append({"start": start, "end": end, "starts": [start]})
    return [ep for ep in episodes if ep["end"] - ep["start"] >= CONTACT_MIN_S - 1e-9]


# ---------------------------------------------------------------------------
# Round context


def _kill_anchor(victim: Track, packet_t: float) -> tuple[float, str]:
    times = victim.observed_t
    if times:
        k = bisect.bisect_right(times, packet_t) - 1
        if k >= 0 and packet_t - times[k] <= ANCHOR_MAX_S + 1e-9:
            return times[k], "victim_last_sample"
    return packet_t, "kill_packet"


STANCE_LABELS = {0: "standing", 1: "crouched", 2: "prone"}
STANCE_MS = 3  # published transition and lookup bounds share millisecond precision


def _stance_time(value: Any) -> float | None:
    """A finite millisecond-normalised second, or None for a malformed bound.

    Booleans, strings and non-finite numbers are rejected rather than coerced.
    """
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        return None
    number = float(value)
    if not math.isfinite(number):
        return None
    return round(number, STANCE_MS)


def _stance_value(value: Any) -> tuple[bool, int | None]:
    """Return ``(ok, value)`` where value None means an explicit unknown boundary."""
    if value is None:
        return True, None
    if isinstance(value, bool) or not isinstance(value, int):
        return False, None
    return (True, value) if value in STANCE_LABELS else (False, None)


def _stance_tracks(raw: Mapping[str, Any]) -> dict[str, list[list[float | int | None]]]:
    """Timed candidate transitions per player, from a native round's ``stance`` block.

    Only elapsed transitions that the extractor exposed after its conservative
    clock check are accepted; an explicit ``clockValidated: false`` is rejected.
    Rows are millisecond-normalised. Malformed encodings (bool, string, null
    time, non-finite or fractional value) are dropped; a null *value* is an
    explicit unknown boundary. Conflicting values at one time become a boundary.
    """
    out: dict[str, list[list[float | int | None]]] = {}
    for name, entry in raw.items():
        if not isinstance(entry, Mapping):
            continue
        if entry.get("clockValidated") is False:
            continue
        timed = entry.get("timed")
        if not isinstance(timed, list):
            continue
        by_time: dict[float, int | None] = {}
        for row in timed:
            if not isinstance(row, (list, tuple)) or len(row) < 2:
                continue
            at = _stance_time(row[0])
            ok, value = _stance_value(row[1])
            if at is None or not ok:
                continue
            if at in by_time and by_time[at] != value:
                by_time[at] = None
            elif at not in by_time:
                by_time[at] = value
        previous = object()
        rows: list[list[float | int | None]] = []
        for at in sorted(by_time):
            value = by_time[at]
            if value == previous and type(value) is type(previous):
                continue
            previous = value
            rows.append([at, value])
        if rows:
            out[name] = rows
    return out


def stance_at(rows: Sequence[Sequence[Any]] | None, t: float | None) -> int | None:
    """Value of the last transition at or before ``t``; unknown before it or at a boundary."""
    reading = stance_observation_at(rows, t)
    return reading[1] if reading else None


def stance_observation_at(rows: Sequence[Sequence[Any]] | None, t: float | None) -> tuple[float, int] | None:
    """Return the observation time and supported value at the requested time."""
    at = _stance_time(t)
    if not rows or at is None:
        return None
    times = [float(row[0]) for row in rows]
    k = bisect.bisect_right(times, at) - 1
    if k < 0:
        return None
    ok, value = _stance_value(rows[k][1])
    return (times[k], value) if ok and value is not None else None


def stance_label(rows: Sequence[Sequence[Any]] | None, t: float | None) -> str | None:
    value = stance_at(rows, t)
    return None if value is None else f"{STANCE_LABELS[value]} (candidate)"


def contact_stance_label(rows, contact_t, *, contact_source, feed_only, timed_mutual=False, trusted_fallback=False):
    """A stance label only at a published contact or an explicit fallback.

    Feed-only reports and bare anchors never receive a fabricated label.
    """
    if (feed_only and not timed_mutual) or contact_source not in ("detected", "fallback"):
        return None
    if contact_source == "fallback" and not trusted_fallback:
        return None
    return stance_label(rows, _stance_time(contact_t))


def _round_context(rnd: Mapping[str, Any]) -> dict[str, Any]:
    players = {p["name"]: p for p in rnd.get("players", []) if p.get("name")}
    raw_tracks = rnd.get("tracks", {}) or {}
    stances = _stance_tracks(rnd.get("stance") or {})
    kills = []
    excluded = []
    deaths: dict[str, float] = {}
    death_records = {}
    raw = {name: Track(raw_tracks.get(name)) for name in players}
    events = rnd.get("events", [])
    results = _feed_results(events, players)
    for victim, res in results.items():
        timing = res["timing"]
        if timing is None:
            continue  # a result without a time still counts in raw K/D, but anchors nothing
        packet_t = float(timing.get("t"))
        anchor, method = _kill_anchor(raw[victim], packet_t)
        deaths[victim] = anchor
        record = {"event": res["event"], "killer": res["killer"], "victim": victim, "anchor": anchor,
                  "anchorMethod": method, "packetT": packet_t, "feedIndex": res["feedIndex"],
                  "timingEvent": timing}
        death_records[victim] = record
    tracks = {name: Track(raw_tracks.get(name), deaths[name]) if name in deaths else raw[name]
              for name in players}
    for record in death_records.values():
        killer, victim, anchor = record["killer"], record["victim"], record["anchor"]
        k_death = deaths.get(killer)
        reply = death_records.get(killer)
        mutual = (reply is not None and reply["killer"] == victim and killer != victim
                  and killer in players and players[killer].get("team") != players[victim].get("team")
                  and abs(reply["packetT"] - record["packetT"]) <= TRADE_S + 1e-9)
        record["mutual"] = mutual
        earlier_killer_death = k_death is not None and (
            k_death < anchor - 1e-9 or (abs(k_death - anchor) <= 1e-9 and reply["feedIndex"] < record["feedIndex"]))
        if killer == victim:
            event_class, reason = "suicide", "suicide"
        elif not killer:
            event_class, reason = "unknown_killer", "no decoded killer"
        elif earlier_killer_death:
            event_class, reason = "posthumous", f"posthumous kill (killer died {anchor - k_death:.3f} s earlier)"
        elif killer in players and players[killer].get("team") is not None and players[killer]["team"] == players[victim].get("team"):
            event_class, reason = "team_kill", "team kill"
        else:
            event_class, reason = "duel", None
        record["eventClass"] = event_class
        if reason:
            record["excluded"] = reason
            excluded.append(record)
        else:
            kills.append(record)
    return {"players": players, "tracks": tracks, "health": rnd.get("health") or {},
            "ammo": rnd.get("ammo") or {}, "stances": stances,
            "kills": kills, "excluded": excluded, "deaths": deaths, "events": events,
            "death_records": death_records, "results": results}


def _feed_results(events: Sequence[Mapping[str, Any]], players: Mapping[str, Any]) -> dict[str, dict[str, Any]]:
    """Reconcile kill-feed results, one per victim, independently of timing.

    A named kill beats a standalone ``death`` of the same victim whatever their
    feed order; otherwise the first entry in feed order wins.  ``timing`` is the
    event whose packet time anchors the death: the chosen event when it is
    timed, else a timed duplicate of the same death, else ``None`` (the result
    still counts in raw K/D but has no playback anchor).
    """
    results: dict[str, dict[str, Any]] = {}
    for index, ev in sorted(enumerate(events), key=lambda pair: pair[1].get("feedIndex", pair[0])):
        if ev.get("type") not in ("kill", "death"):
            continue
        killer, victim = ev.get("killer"), ev.get("victim")
        if ev.get("type") == "death":
            victim, killer = victim or killer, None
        if victim not in players:
            continue
        timed = ev if ev.get("t") is not None else None
        entry = {"event": ev, "killer": killer, "victim": victim,
                 "feedIndex": ev.get("feedIndex", index), "timing": timed}
        current = results.get(victim)
        if current is None:
            results[victim] = entry
        elif current["killer"] is None and killer is not None:
            entry["timing"] = timed or current["timing"]
            results[victim] = entry
        elif current["timing"] is None and timed is not None:
            current["timing"] = timed
    return results


def round_results(rnd: Mapping[str, Any]) -> list[dict[str, Any]]:
    """Reconciled feed results of one round (for raw K/D), timed or not."""
    players = {p["name"]: p for p in rnd.get("players", []) if p.get("name")}
    out = []
    for victim, res in _feed_results(rnd.get("events", []), players).items():
        killer = res["killer"]
        out.append({"round": rnd.get("number"), "killer": killer, "victim": victim,
                    "killerProfileId": (players.get(killer) or {}).get("profileId") if killer else None,
                    "victimProfileId": players[victim].get("profileId"),
                    "feedIndex": res["feedIndex"], "timed": res["timing"] is not None})
    out.sort(key=lambda r: r["feedIndex"])
    return out


def _phase(t: float, events: Sequence[Mapping[str, Any]], prep: float = 45.0) -> str:
    if t < prep:
        return "prep"
    plant = next((e.get("t") for e in events if e.get("type") == "plant"), None)
    return "postplant" if plant is not None and t >= plant else "action"


# ---------------------------------------------------------------------------
# Metrics (WP3.1)


def _distance_context(player: Track, enemy: Track, ref_t: float,
                      packet_t: float | None, victim: Track | None = None):
    """Distance-only geometry: no extrapolation or reuse by placement metrics.

    A packet permits a short pre-anchor shared observation, or a nearby live
    killer pose paired with the victim's *observed death pose*. The latter is
    explicitly non-simultaneous. Never substitute the victim's later pose.
    """
    p, e = player.pos_observed(ref_t), enemy.pos_observed(ref_t)
    if p is not None and e is not None:
        return (p, e), "anchor", 0, None
    if not player.observed_t or not enemy.observed_t:
        return None, None, None, "missing observed positions for one or both players"
    reason = "no shared observed position at the decisive moment"
    if packet_t is None or not ref_t - 1e-9 <= packet_t <= ref_t + DISTANCE_FEED_MAX_S + 1e-9:
        return None, None, None, reason

    shared = None
    lo = max(ref_t - DISTANCE_SHARED_MAX_S, packet_t - DISTANCE_FEED_MAX_S)
    for u in sorted({t for track in (player, enemy) for t in track.observed_t[
            bisect.bisect_left(track.observed_t, lo - 1e-9):bisect.bisect_left(track.observed_t, ref_t)]},
            reverse=True):
        pp, ee = player.pos_observed(u), enemy.pos_observed(u)
        if pp is not None and ee is not None:
            shared = (u, pp, ee)
            break

    if victim is not None:
        killer = enemy if victim is player else player
        target_pos, killer_pos = (p, e) if victim is player else (e, p)
        j = _nearest_index(victim.observed_t, ref_t, 1e-9)
        if j is not None and target_pos is not None and killer_pos is None:
            times = killer.observed_t
            lower = max(ref_t - DISTANCE_KILLER_POSE_MAX_S, packet_t - DISTANCE_FEED_MAX_S)
            upper = min(ref_t + DISTANCE_KILLER_POSE_MAX_S, packet_t + DISTANCE_KILLER_POSE_MAX_S)
            valid = times[bisect.bisect_left(times, lower - 1e-9):bisect.bisect_right(times, upper + 1e-9)]
            if valid:
                u = min(valid, key=lambda t: abs(t - ref_t))
                # Prefer simultaneous geometry if equally close. Otherwise a
                # nearby observation is defensible without bridging the gap.
                if shared is None or abs(u - ref_t) < ref_t - shared[0] - 1e-9:
                    k = killer.pos_observed(u)
                    if k is not None:
                        pair = (p, k) if victim is player else (k, e)
                        return pair, "nearby_killer_pose", round((u - ref_t) * 1000), (
                            "estimated from the victim's observed death pose and a nearby live killer pose at a different time")

    if shared is not None:
        u, pp, ee = shared
        return (pp, ee), "nearby_shared", round((u - ref_t) * 1000), (
            "estimated from both players' positions shortly before the decisive moment")
    return None, None, None, reason + " or within the nearby kill packet window"


def compute_metrics(player: Track, enemy: Track, contact_t: float, end_t: float, *,
                    player_died: bool = False, died_to_enemy: bool = False,
                    ref_t: float | None = None, death_t: float | None = None,
                    packet_t: float | None = None, kill_victim: Track | None = None,
                    pitch_supported: bool | None = None,
                    elimination_t: float | None = None) -> dict[str, Any]:
    """Tier A metrics for one engagement.  Pure: tracks + times in, values out.

    ``ref_t`` is the decisive instant (kill anchor, or contact start for a
    proximity-only contact). ``end_t`` caps the live measurement window.
    ``elimination_t`` is the outcome anchor if it differs from that window's end.
    """
    ref_t = end_t if ref_t is None else ref_t
    elimination_t = end_t if elimination_t is None else elimination_t
    m: dict[str, Any] = {}
    reasons: dict[str, str] = {}

    def pos_pair(t):
        # Observed span only: a target position is never extended before its
        # first or after its last observed sample (no 150 ms tolerance here).
        return player.pos_observed(t), enemy.pos_observed(t)

    # context at the decisive instant
    p, e = pos_pair(ref_t)
    pair, source, offset, distance_reason = _distance_context(player, enemy, ref_t, packet_t, kill_victim)
    dist = math.dist(*pair) if pair is not None else None
    m["distance_m"] = _r(dist)
    m["distance_source"] = source
    m["distance_sample_offset_ms"] = offset
    m["distance_kind"] = "3d" if dist is not None else None
    m["distance_band"] = distance_band(dist)
    m["elevation_rel"] = elevation_rel(p[2] - e[2]) if p and e else None
    if distance_reason:
        reasons["distanceM"] = distance_reason
    if p is None or e is None:
        reasons["elevationRel"] = "no position for one player at the decisive moment"

    speed = player.speed(ref_t, MOTION_WINDOW_S)
    m["speed_mps"] = _r(speed)
    m["motion"] = motion_label(speed)
    if speed is None:
        reasons["motion"] = "no player position over the 0.3 s before"

    # role from the 0.5 s before contact
    sp, se = player.speed(contact_t, ROLE_WINDOW_S), enemy.speed(contact_t, ROLE_WINDOW_S)
    if sp is None or se is None:
        m["role"] = None
        reasons["role"] = "no position for one player in the 0.5 s before contact"
    elif sp > MOVING_MPS and se <= MOVING_MPS:
        m["role"] = "peeker"
    elif se > MOVING_MPS and sp <= MOVING_MPS:
        m["role"] = "holder"
    else:
        m["role"] = "both_moving" if sp > MOVING_MPS else "both_static"

    # placement at an instant. Contact: nearest yaw within 100 ms. Elimination
    # (``causal``): the latest yaw sample at or before the end within 100 ms. The
    # victim track is clipped at the death anchor, so a later tick can never pair.
    def instant_error(t: float, anchor: str = "contact", *, causal: bool = False
                      ) -> tuple[float | None, float | None, str | None, float | None]:
        if any(p is None for p in pos_pair(t)):
            return None, None, f"no position for one player at {anchor}", None
        hit = (player.yaw_at_or_before(min(t, end_t), INSTANT_YAW_MAX_S) if causal
               else player.yaw_near(t, INSTANT_YAW_MAX_S))
        if hit is None or (causal and t - hit[0] > INSTANT_YAW_MAX_S + 1e-9):
            when = f"at or before {anchor}" if causal else f"of {anchor}"
            return None, None, f"no yaw sample within 100 ms {when}", None
        pp, ee = pos_pair(hit[0])
        if pp is None or ee is None:
            return None, None, f"no position for one player at the yaw tick selected for {anchor}", None
        d = math.hypot(ee[0] - pp[0], ee[1] - pp[1])
        return horizontal_error(pp[0], pp[1], hit[1], ee[0], ee[1]), d, None, hit[0]

    def yaw_record(hit_t: float | None) -> str | None:
        """Pawn record that supplied the yaw sample at ``hit_t`` (None when untagged)."""
        if hit_t is None:
            return None
        k = bisect.bisect_left(player.t, hit_t)
        if k < len(player.t) and player.t[k] == hit_t and len(player.samples[k]) > 5:
            return player.samples[k][5]
        return None

    err_c, d_c, why, yaw_t = instant_error(contact_t)
    m["yaw_source"] = yaw_record(yaw_t) if err_c is not None else None
    m["horizontal_error_deg"] = _signed(err_c)
    m["abs_horizontal_error_deg"] = _r(abs(err_c)) if err_c is not None else None
    m["horizontal_error_head"] = _r(head_widths(err_c, d_c))
    if why:
        reasons["horizontalErrorDeg"] = why
        reasons["horizontalErrorHead"] = reasons["horizontalErrorDeg"]
    elif m["horizontal_error_head"] is None:
        reasons["horizontalErrorHead"] = "error of 80° or more: head-width scale undefined"

    err_k, d_k, why_k, kill_yaw_t = instant_error(elimination_t, "elimination", causal=True)
    m["kill_yaw_source"] = yaw_record(kill_yaw_t) if err_k is not None else None
    m["horizontal_error_kill_deg"] = _signed(err_k)
    m["horizontal_error_kill_head"] = _r(head_widths(err_k, d_k))
    if why_k:
        reasons["horizontalErrorKillDeg"] = why_k

    def instant_pitch(t):
        sample = player.pitch_near(t, cutoff=end_t)
        if sample is None:
            return None, None, None, ("view pitch unavailable for this replay build" if pitch_supported is False
                                      else "no observed tagged view pitch within 100 ms and valid position coverage")
        u, pitch = sample
        pp, ee = pos_pair(u)
        if pp is None or ee is None:
            return pitch, None, None, "no paired positions at the pitch sample"
        estimate = vertical_error(pp, ee, pitch)
        if estimate is None:
            return pitch, None, None, "target direction undefined at the same position"
        return pitch, *estimate, None

    pitch, err, radius, why_v = instant_pitch(contact_t)
    m["pitch_deg"] = _r(pitch)
    m["vertical_error_deg"] = _r(err)
    m["vertical_error_head"] = _r(head_widths(err, radius))
    if why_v:
        reasons["verticalErrorDeg"] = why_v + " (contact)"
        reasons["verticalErrorHead"] = reasons["verticalErrorDeg"]
        if pitch is None:
            reasons["pitchDeg"] = reasons["verticalErrorDeg"]
    elif m["vertical_error_head"] is None:
        reasons["verticalErrorHead"] = "error of 80° or more: 0.25 m scale undefined"

    # The scatter pairs this with horizontalErrorHead. A separately sampled
    # vertical estimate does not establish a 2D placement point at the yaw tick.
    def paired_plot(anchor_t: float, hit_t: float | None, head_h: float | None):
        """Both axes at one observed yaw tick (``hit_t``) at or before the
        measurement end, with no position gap between ``anchor_t`` and the tick
        and an exact pitch row at the tick. Returns ``(vertical head widths,
        details)`` or ``(None, None)``."""
        if (hit_t is None or hit_t > end_t + 1e-9 or head_h is None
                or any(track.crosses_gap(min(anchor_t, hit_t), max(anchor_t, hit_t))
                       for track in (player, enemy))):
            return None, None
        j = bisect.bisect_left(player.pt, hit_t)
        if j >= len(player.pt) or player.pt[j] != hit_t:
            return None, None
        pp, ee = pos_pair(hit_t)
        estimate = vertical_error(pp, ee, player.pv[j])
        if estimate is None:
            return None, None
        vertical = head_widths(*estimate)
        if vertical is None:
            return None, None
        row = player.samples[bisect.bisect_left(player.t, hit_t)]
        distance = math.dist(pp, ee)
        return vertical, {"t": hit_t, "vertical_error_deg": _r(estimate[0]),
                          "distance_m": _r(distance), "distance_band": distance_band(distance),
                          "motion": motion_label(player.speed(hit_t, MOTION_WINDOW_S)),
                          "yaw_source": row[5] if len(row) > 5 else None}

    plot, detail = paired_plot(contact_t, yaw_t, m["horizontal_error_head"])
    if detail is not None:
        m.update(plot_t=detail["t"], plot_vertical_error_deg=detail["vertical_error_deg"],
                 plot_distance_m=detail["distance_m"], plot_distance_band=detail["distance_band"],
                 plot_motion=detail["motion"], plot_yaw_source=detail["yaw_source"])
    m["plot_vertical_error_head"] = _r(plot)
    m["paired_contact_gap_checked"] = True
    if plot is None:
        reasons["plotVerticalErrorHead"] = "no paired horizontal and vertical placement at the same yaw sample"

    # Same rules at the elimination anchor (tierA/7): the player's recorded
    # heading and pitch at one yaw tick at or before the end of the fight.
    # This is outcome time, not a shot: no fire, hit or impact data exists, and
    # feed times can trail the shot by about a second.
    plot_k, detail_k = paired_plot(elimination_t, kill_yaw_t, m["horizontal_error_kill_head"])
    if detail_k is not None:
        m.update(plot_kill_t=_r(detail_k["t"], 3), plot_kill_vertical_error_deg=detail_k["vertical_error_deg"],
                 plot_kill_horizontal_error_head=m["horizontal_error_kill_head"],
                 plot_kill_horizontal_error_deg=m["horizontal_error_kill_deg"],
                 plot_kill_yaw_source=detail_k["yaw_source"])
    m["plot_kill_vertical_error_head"] = _r(plot_k)
    m["paired_kill_gap_checked"] = True
    if plot_k is None:
        reasons["plotKillVerticalErrorHead"] = (
            why_k if why_k else
            "no paired horizontal and vertical placement at the same yaw sample at elimination")

    pitch_k, err_vk, _, why_vk = instant_pitch(elimination_t)
    m["pitch_kill_deg"] = _r(pitch_k)
    m["vertical_error_kill_deg"] = _r(err_vk)
    m["vertical_model"] = VERTICAL_MODEL
    if why_vk:
        reasons["verticalErrorKillDeg"] = why_vk + " (elimination)"
        if pitch_k is None:
            reasons["pitchKillDeg"] = reasons["verticalErrorKillDeg"]

    errs = [(t, _err_at(player, enemy, t)) for t, _ in player.yaw_between(end_t - 2.0, end_t)]
    abs_errs = [abs(v) for _, v in errs if v is not None]
    m["min_abs_error_2s_deg"] = _r(min(abs_errs)) if abs_errs else None
    if not abs_errs:
        reasons["minAbsError2sDeg"] = "no yaw sample in the 2 s before the end"

    # pre-aim: mean |error| over the 1 s before contact (gated)
    gap_pre = player.max_yaw_gap_ms(contact_t - PRE_AIM_WINDOW_S, contact_t)
    pre = [abs(v) for v in (_err_at(player, enemy, t) for t, _ in
                            player.yaw_between(contact_t - PRE_AIM_WINDOW_S, contact_t))
           if v is not None]
    if _yaw_gated(gap_pre):
        m["pre_aim_mean_abs_deg"] = None
        reasons["preAimMeanAbsDeg"] = f"yaw gap {gap_pre:.0f} ms > {YAW_GAP_GATE_MS:.0f} ms"
    elif player.crosses_gap(contact_t - PRE_AIM_WINDOW_S, contact_t) or enemy.crosses_gap(contact_t - PRE_AIM_WINDOW_S, contact_t):
        m["pre_aim_mean_abs_deg"] = None
        reasons["preAimMeanAbsDeg"] = "position gap before contact"
    elif not pre:
        m["pre_aim_mean_abs_deg"] = None
        reasons["preAimMeanAbsDeg"] = "no yaw sample in the 1 s before contact"
    else:
        m["pre_aim_mean_abs_deg"] = _r(sum(pre) / len(pre))

    # time to align: first sample from contact with |err| < thr held >= 100 ms
    series = [(t, _err_at(player, enemy, t)) for t, _ in player.yaw_between(contact_t, end_t)]

    def threshold(t):
        pp, ee = pos_pair(t)
        return align_threshold_deg(math.hypot(ee[0] - pp[0], ee[1] - pp[1]) if pp and ee else None)

    align_t = hold_end = run_start = previous = None
    for t, v in series:
        if v is None or abs(v) >= threshold(t):
            run_start = previous = None
            continue
        if (previous is None or _yaw_gated((t - previous) * 1000)
                or player.crosses_gap(previous, t) or enemy.crosses_gap(previous, t)):
            run_start = t
        if t - run_start >= ALIGN_HOLD_S - 1e-9:
            align_t, hold_end = run_start, t
            break
        previous = t
    gate_end = end_t if hold_end is None else hold_end
    gap_align = player.max_yaw_gap_ms(contact_t, gate_end)
    gated = _yaw_gated(gap_align)
    positional_gap = player.crosses_gap(contact_t, gate_end) or enemy.crosses_gap(contact_t, gate_end)
    if gated:
        m["time_to_align_ms"] = None
        reasons["timeToAlignMs"] = f"yaw gap {gap_align:.0f} ms > {YAW_GAP_GATE_MS:.0f} ms"
    elif positional_gap or align_t is None:
        m["time_to_align_ms"] = None
        reasons["timeToAlignMs"] = ("not confirmed: position gap" if positional_gap
                                    else "not confirmed: no full 100 ms hold after contact")
    else:
        m["time_to_align_ms"] = round(max(0.0, align_t - contact_t) * 1000.0)
    m["aligned"] = True if m["time_to_align_ms"] is not None else None

    # flick: peak yaw speed and overshoot over contact -> settle
    flick_end = gate_end
    ys = player.yaw_between(contact_t, flick_end)
    gap_flick = player.max_yaw_gap_ms(contact_t, flick_end)
    if _yaw_gated(gap_flick):
        m["peak_yaw_speed_deg_s"] = None
        m["overshoot"] = None
        m["overshoot_deg"] = None
        reasons["peakYawSpeedDegS"] = f"yaw gap {gap_flick:.0f} ms > {YAW_GAP_GATE_MS:.0f} ms"
        reasons["overshoot"] = reasons["peakYawSpeedDegS"]
    elif len(ys) < 2:
        m["peak_yaw_speed_deg_s"] = None
        m["overshoot"] = None
        m["overshoot_deg"] = None
        reasons["peakYawSpeedDegS"] = "fewer than two yaw samples after contact"
        reasons["overshoot"] = reasons["peakYawSpeedDegS"]
    else:
        peak = max((abs(wrap_deg(b[1] - a[1])) / (b[0] - a[0])
                    for a, b in zip(ys, ys[1:]) if b[0] - a[0] > 1e-6), default=None)
        m["peak_yaw_speed_deg_s"] = round(peak) if peak is not None else None
        flick = [(t, v) for t, v in series if t <= flick_end + 1e-9]
        if positional_gap or any(v is None for _, v in flick):
            m["overshoot"] = None
            m["overshoot_deg"] = None
            reasons["overshoot"] = "position unavailable during the flick"
        elif not flick or abs(flick[0][1]) < threshold(flick[0][0]):
            m["overshoot"] = None
            m["overshoot_deg"] = None
            reasons["overshoot"] = "already aligned at contact (no flick)"
        else:
            previous = continuous = flick[0][1]
            sign0 = 1 if continuous > 0 else -1
            ov = 0.0
            for _, wrapped in flick[1:]:
                continuous += wrap_deg(wrapped - previous)
                previous = wrapped
                ov = max(ov, -continuous * sign0)
            m["overshoot_deg"] = _r(ov)
            m["overshoot"] = ov > threshold(flick[-1][0])

    # facing the killer at death - 0.5 s
    if player_died and died_to_enemy:
        err_f, _, why_f, _ = instant_error(
            (end_t if death_t is None else death_t) - FACING_KILLER_LEAD_S, "death − 0.5 s")
        m["facing_killer_error_deg"] = _signed(err_f)
        m["facing_killer"] = None if err_f is None else abs(err_f) <= FACING_KILLER_DEG
        if why_f:
            reasons["facingKiller"] = why_f
        m["aligned_before_death"] = m["aligned"]
    else:
        m["facing_killer_error_deg"] = None
        m["facing_killer"] = None
        m["aligned_before_death"] = None

    m["max_yaw_gap_ms"] = _r(player.max_yaw_gap_ms(contact_t, end_t), 0)
    m["yaw_coverage"] = _r(player.coverage(contact_t, end_t), 3)
    m["reasons"] = reasons
    return m


# ---------------------------------------------------------------------------
# Engagement builder


def _error_series(player: Track, enemy: Track, t0: float, t1: float) -> dict[str, list]:
    yaw_error, vertical, distance, speed = [], [], [], []
    lo = bisect.bisect_left(player.t, t0 - 1e-9)
    hi = bisect.bisect_right(player.t, t1 + 1e-9)
    for i in range(lo, hi):
        t = player.t[i]
        e = enemy.pos_observed(t)
        p = player.pos_observed(t)
        sample = player.samples[i]
        if p is not None and e is not None:
            distance.append([round(t, 3), round(math.dist(p, e), 2)])
            if len(sample) >= 5 and sample[4] is not None:
                yaw_error.append([round(t, 3), _signed(horizontal_error(p[0], p[1], float(sample[4]), e[0], e[1]))])
            else:
                yaw_error.append([round(t, 3), None])
            tilt = vertical_error(p, e, float(sample[7])) if len(sample) > 7 and sample[7] is not None else None
            vertical.append([round(t, 3), _r(tilt[0]) if tilt is not None else None])
        else:
            yaw_error.append([round(t, 3), None])
            vertical.append([round(t, 3), None])
            distance.append([round(t, 3), None])
        sp = player.speed(t, MOTION_WINDOW_S)
        speed.append([round(t, 3), None if sp is None else round(sp, 2)])
    for values, gap_tracks in ((speed, (player,)), (distance, (player, enemy)),
                                (yaw_error, (player, enemy)), (vertical, (player, enemy))):
        breaks = {t for track in gap_tracks for t in track.break_times(t0, t1)}
        if breaks:
            values.extend([t, None] for t in breaks)
            values.sort(key=lambda point: point[0])
    vertical_breaks = [[round((t + u) / 2, 3), None]
                       for (t, v), (u, w) in zip(vertical, vertical[1:])
                       if v is not None and w is not None and u - t > PITCH_SERIES_MAX_GAP_S + 1e-9]
    if vertical_breaks:
        vertical = sorted(vertical + vertical_breaks, key=lambda point: point[0])
    return {"yawError": yaw_error, "verticalError": vertical, "distance": distance, "speed": speed}


def _ammo_markers(ctx, name: str, t0: float, t1: float) -> dict[str, Any] | None:
    """Recorded magazine markers for one owner inside the playback window.

    The owner join is inferred from prefix refs, so the blob records the basis
    and never presents the counter as a HUD reading. Missing owner or no
    samples in the window yields ``None`` rather than an empty claim.
    """
    weapons = [weapon for weapon in (ctx.get("ammo") or {}).get("weapons") or []
               if weapon.get("owner") == name and weapon.get("samples")]
    if not weapons:
        return None
    def in_window(weapon):
        return [sample for sample in weapon["samples"]
                if t0 - 1e-9 <= sample["t"] <= t1 + 1e-9]
    weapon = max(weapons, key=lambda item: (len(in_window(item)),
                                            -abs(in_window(item)[0]["t"] - t0) if in_window(item) else -math.inf))
    samples = in_window(weapon)
    if not samples:
        return None
    return {
        "entity": weapon["entity"],
        "ownerBasis": weapon.get("ownerBasis"),
        "samples": [[sample["t"], sample["value"]] for sample in samples],
        "shots": [shot["t"] for shot in weapon.get("shots") or []
                  if shot.get("t") is not None and t0 - 1e-9 <= shot["t"] <= t1 + 1e-9],
        "reloads": [reload["t"] for reload in weapon.get("reloads") or []
                    if reload.get("t") is not None and t0 - 1e-9 <= reload["t"] <= t1 + 1e-9],
    }


def _samples_blob(ctx, player_name, enemy_name, t0, t1, contact_t, kill_t, *, aim_series=True) -> dict[str, Any]:
    actors = []
    for name, info in ctx["players"].items():
        track = ctx["tracks"][name]
        if name == player_name:
            role, samples = "player", track.window(t0, t1)
        elif name == enemy_name:
            role, samples = "enemy", track.window(t0, t1)
        else:
            mate = info.get("team") == ctx["players"][player_name].get("team")
            role, samples = ("teammate" if mate else "opponent"), track.thinned(t0, t1)
        actors.append({"name": name, "team": info.get("team"), "side": info.get("side"),
                       "profileId": info.get("profileId"), "deathT": _r(ctx["deaths"].get(name), 3),
                       "operator": info.get("operator"), "role": role, "track": samples,
                       # Additive: first stored row after the playback window, so the
                       # UI can explain a gap without drawing or extrapolating it.
                       "nextSampleT": _r(next((x for x in track.t if x > t1 + 1e-9), None), 3),
                       "nextObservedT": _r(next((x for x in track.observed_t if x > t1 + 1e-9), None), 3)})
        if role in ("player", "enemy"):
            actors[-1]["yawSources"] = track.yaw_sources(t0, t1)
        if stance_rows := ctx.get("stances", {}).get(name):
            first = max(0, bisect.bisect_right(stance_rows, round(t0, 3), key=lambda row: row[0]) - 1)
            last = bisect.bisect_right(stance_rows, round(t1, 3), key=lambda row: row[0])
            if first < last:
                # Include the last transition at or before the window so the
                # resolver starts from the recorded state, not a guess.
                actors[-1]["stance"] = stance_rows[first:last]
                actors[-1]["stanceTimebase"] = "elapsed"
                actors[-1]["stanceUncertainty"] = (
                    "Candidate transitions from a build-10050079 pawn-record extension; "
                    "initial stance and gaps stay unknown.")
        if health := ctx.get("health", {}).get(name):
            history = health["samples"]
            first = max(0, bisect.bisect_right(history, t0, key=lambda row: row[0]) - 1)
            last = bisect.bisect_right(history, t1, key=lambda row: row[0])
            if first < last:
                actors[-1]["health"] = {**health, "samples": history[first:last]}
        if role in ("player", "enemy"):
            if ammo := _ammo_markers(ctx, name, t0, t1):
                actors[-1]["ammo"] = ammo
    order = {"player": 0, "enemy": 1, "teammate": 2, "opponent": 3}
    actors.sort(key=lambda a: (order[a["role"]], a["name"]))
    events = []
    for death in ctx["death_records"].values():
        anchor = death["anchor"]
        if t0 <= anchor <= t1 + 1e-9 or t0 <= death["packetT"] <= t1 + 1e-9:
            ev, timing = death["event"], death["timingEvent"]
            events.append({"t": round(anchor, 3), "type": ev.get("type"), "killer": death["killer"],
                           "victim": death["victim"], "headshot": ev.get("headshot"),
                           "timestampSource": timing.get("timestampSource"), "packetT": death["packetT"],
                           "packetBracketed": timing.get("packetBracketed"), "anchorMethod": death["anchorMethod"]})
    for ev in ctx["events"]:
        t = ev.get("t")
        if ev.get("type") not in ("kill", "death") and t is not None and t0 <= t <= t1 + 1e-9:
            events.append({"t": round(t, 3), "type": ev.get("type"), "killer": ev.get("killer"),
                           "victim": ev.get("victim"), "headshot": ev.get("headshot"),
                           "timestampSource": ev.get("timestampSource"), "packetT": t,
                           "packetBracketed": ev.get("packetBracketed")})
    events.sort(key=lambda ev: ev["t"])
    enemy_track = ctx["tracks"].get(enemy_name)
    series = (_error_series(ctx["tracks"][player_name], enemy_track, t0, t1)
              if aim_series and enemy_track
              else {"yawError": [], "verticalError": [], "distance": [], "speed": []})
    return {"window": {"t0": round(t0, 3), "t1": round(t1, 3),
                       "contactT": None if contact_t is None else round(contact_t, 3),
                       "killT": None if kill_t is None else round(kill_t, 3)},
             "actors": actors, "events": events, "series": series,
             **({"defensiveSetup": ctx["defensiveSetup"]} if "defensiveSetup" in ctx else {})}


def _window_playable(samples: Mapping[str, Any]) -> bool:
    """The Replay3D playability gate, computed from the stored sample blob.

    Mirrors ``movingActors`` in ``ui/src/lib/replay3d.ts``: a finite playback
    window plus at least one player or enemy track with two consecutive
    observed positions inside it at most 0.5 s apart.
    """
    window = samples.get("window") or {}
    t0, t1 = window.get("t0"), window.get("t1")
    if (not isinstance(t0, (int, float)) or not isinstance(t1, (int, float))
            or isinstance(t0, bool) or isinstance(t1, bool)
            or not (math.isfinite(t0) and math.isfinite(t1)) or t0 >= t1):
        return False
    for actor in samples.get("actors") or []:
        if actor.get("role") not in ("player", "enemy"):
            continue
        death = actor.get("deathT")
        death = math.inf if death is None else float(death)
        track = actor.get("track") or []
        for row, nxt in zip(track, track[1:]):
            if len(row) < 4 or len(nxt) < 4 or (len(row) > 6 and row[6] == HELD):
                continue
            if not all(isinstance(v, (int, float)) and not isinstance(v, bool) for v in (*row[:4], *nxt[:4])):
                continue
            if (nxt[0] - row[0] <= 0.5 + 1e-9
                    and min(nxt[0], t1, death) > max(row[0], t0)):
                return True
    return False


def _make_engagement(ctx, rnd, payload, player_name, enemy_name, contact_t, end_t, *,
                     confidence, outcome, ref_t, kill=None, contact_source=None,
                     opening=False, non_duel_reason=None) -> dict[str, Any]:
    pinfo = ctx["players"][player_name]
    einfo = ctx["players"].get(enemy_name, {})
    player_killed = bool(kill and kill["killer"] == player_name and kill["victim"] != player_name)
    player_died = bool(kill and kill["victim"] == player_name)
    timed_mutual = bool(kill and kill["mutual"] and kill["eventClass"] == "posthumous")
    if non_duel_reason and not timed_mutual:
        reason = f"Aim metrics unavailable: {non_duel_reason}"
        m = {"reasons": {key: reason for key in (
            "horizontalErrorDeg", "horizontalErrorHead", "horizontalErrorKillDeg",
            "pitchDeg", "pitchKillDeg", "verticalErrorDeg", "verticalErrorHead", "verticalErrorKillDeg",
            "plotVerticalErrorHead", "plotKillVerticalErrorHead",
            "minAbsError2sDeg", "timeToAlignMs", "facingKiller", "peakYawSpeedDegS",
            "preAimMeanAbsDeg", "overshoot", "role", "motion", "distanceM", "elevationRel",
        )}, "non_duel_reason": non_duel_reason}
    else:
        ptrack, etrack = ctx["tracks"][player_name], ctx["tracks"].get(enemy_name) or Track(None)
        measurement_end = min(end_t, ctx["deaths"].get(enemy_name, end_t), ctx["deaths"].get(player_name, end_t))
        distance_packet = (kill["packetT"] if kill and kill["eventClass"] == "duel"
                           and kill["timingEvent"].get("timestampSource") == "packet"
                           and kill["timingEvent"].get("packetBracketed") is True else None)
        m = compute_metrics(ptrack, etrack, contact_t, measurement_end, player_died=player_died,
                            died_to_enemy=player_died, ref_t=ref_t, death_t=ref_t if player_died else None,
                            packet_t=distance_packet, kill_victim=ctx["tracks"].get(kill["victim"]) if kill else None,
                            pitch_supported=rnd.get("pitchSupported"),
                            elimination_t=kill["anchor"] if kill else None)
        if non_duel_reason:
            m["non_duel_reason"] = non_duel_reason
        if kill is None:
            # A proximity-only contact has no elimination to anchor on.
            for key in ("plot_kill_t", "plot_kill_vertical_error_deg", "plot_kill_horizontal_error_head",
                        "plot_kill_horizontal_error_deg", "plot_kill_yaw_source", "horizontal_error_kill_head",
                        "horizontal_error_kill_deg", "kill_yaw_source", "pitch_kill_deg", "vertical_error_kill_deg"):
                m.pop(key, None)
            m["plot_kill_vertical_error_head"] = None
            for key in ("plotKillVerticalErrorHead", "horizontalErrorKillDeg", "pitchKillDeg", "verticalErrorKillDeg"):
                m["reasons"][key] = "proximity-only contact: no elimination to anchor on"
    ev = kill["event"] if kill else None
    headshot = bool(ev.get("headshot")) if (ev and player_killed and ev.get("headshot") is not None) else None
    # A contact label needs a real contact time (a detected contact or the
    # explicitly supported kill fallback). Feed-only reports and bare anchors do
    # not get a fabricated stance. The lookup uses the same millisecond bound as
    # the published ``contactT``.
    timing = kill["timingEvent"] if kill else {}
    trusted_fallback = timing.get("timestampSource") == "packet" and timing.get("packetBracketed") is True
    player_stance = contact_stance_label(
        ctx.get("stances", {}).get(player_name), contact_t,
        contact_source=contact_source, feed_only=bool(non_duel_reason), timed_mutual=timed_mutual,
        trusted_fallback=trusted_fallback)
    enemy_stance = contact_stance_label(
        ctx.get("stances", {}).get(enemy_name), contact_t,
        contact_source=contact_source, feed_only=bool(non_duel_reason), timed_mutual=timed_mutual,
        trusted_fallback=trusted_fallback)
    m.update({
        "t": round(ref_t, 3),
        "clock": (ev.get("clock") if ev else None) or _clock(ref_t),
        "player_side": pinfo.get("side"),
        "enemy_side": einfo.get("side"),
        "player_team": pinfo.get("team"),
        "player_profile_id": pinfo.get("profileId"),
        "player_death_t": _r(ctx["deaths"].get(player_name), 3),
        "enemy_death_t": _r(ctx["deaths"].get(enemy_name), 3),
        "event_class": kill["eventClass"] if kill else "contact",
        "timestamp_source": (kill.get("timingEvent") or ev).get("timestampSource") if ev else None,
        "packet_bracketed": (kill.get("timingEvent") or ev).get("packetBracketed") if ev else None,
        "player_killed": player_killed,
        "player_died": player_died,
        "killed_by_headshot": (bool(ev.get("headshot")) if (ev and player_died
                                                            and ev.get("headshot") is not None) else None),
        "opening": bool(opening),
        "contact_source": contact_source,
        "kill_t": None if kill is None else round(kill["anchor"], 3),
        "packet_t": None if kill is None else round(kill["packetT"], 3),
        "anchor_method": None if kill is None else kill["anchorMethod"],
    })
    if non_duel_reason and not timed_mutual:
        # Show the feed event at its real time, with dead actors' tracks clipped.
        t0, t1, sample_contact = ref_t - WINDOW_BEFORE_S, ref_t + WINDOW_AFTER_S, None
    else:
        t0, t1, sample_contact = contact_t - WINDOW_BEFORE_S, end_t + WINDOW_AFTER_S, contact_t
    health_at_anchor = {}
    if kill is None or (kill["timingEvent"].get("timestampSource") == "packet" and kill["timingEvent"].get("packetBracketed") is True):
        at = round(kill["anchor"] if kill else contact_t, 3)
        for role, name in (("player", player_name), ("enemy", enemy_name)):
            track = ctx.get("health", {}).get(name)
            if not track:
                continue
            rows = track["samples"]
            index = bisect.bisect_right(rows, at, key=lambda row: row[0]) - 1
            if index >= 0:
                seen_at, hp, countdown, only_at = rows[index]
                if (not only_at or at == seen_at) and (hp == 0 or at < ctx["deaths"].get(name, math.inf)):
                    health_at_anchor[role] = {"hp": hp, "scale": track["scale"], "countdownMs": countdown}
    if health_at_anchor:
        m["health_at_anchor"] = health_at_anchor
    samples = _samples_blob(ctx, player_name, enemy_name, t0, t1, sample_contact,
                            kill["anchor"] if kill else None,
                            aim_series=timed_mutual or not non_duel_reason)
    # Same gate the embedded Replay3D view applies before it will play a fight.
    m["playable"] = _window_playable(samples)
    return {
        "round_no": rnd.get("number"),
        "player": player_name,
        "player_profile_id": pinfo.get("profileId"),
        "enemy": enemy_name,
        "t_start": round(contact_t, 3),
        "t_end": round(end_t, 3),
        "outcome": outcome,
        "confidence": confidence,
        "role": m.get("role"),
        "distance_m": m.get("distance_m"),
        "elevation_rel": m.get("elevation_rel"),
        "player_op": pinfo.get("operator"),
        "enemy_op": einfo.get("operator"),
        "player_weapon": None,
        "enemy_weapon": None,
        "player_stance": player_stance,
        "enemy_stance": enemy_stance,
        "phase": (ev.get("phase") if ev else None) or _phase(ref_t, ctx["events"]),
        "headshot": headshot,
        "extractor_version": payload.get("extractor"),
        "metric_version": METRIC_VERSION,
        "metrics": m,
        "stable_key": json.dumps([
            rnd.get("number"), pinfo.get("profileId") or player_name,
            ["feed", kill["feedIndex"],
             ctx["players"].get(kill["killer"], {}).get("profileId") or kill["killer"],
             ctx["players"].get(kill["victim"], {}).get("profileId") or kill["victim"]]
            if kill else ["contact", einfo.get("profileId") or enemy_name, round(contact_t, 3)],
        ], separators=(",", ":")),
        "samples": samples,
    }


def _clock(t: float) -> str:
    if t < 45:
        rem = 45 - t
    else:
        rem = max(0.0, 225 - t)
    s = int(round(rem))
    return f"{s // 60}:{s % 60:02d}"


def build_round_engagements(rnd: Mapping[str, Any], payload: Mapping[str, Any] | None = None,
                            player: str | None = None,
                            contacts_for: Iterable[str] | None = None) -> tuple[list[dict], dict]:
    """Engagements of one round (for ``player`` or every player) plus a report.

    ``contacts_for`` limits proximity-only contacts to those players (default:
    the same players as kill-anchored engagements).
    """
    payload = payload or {}
    ctx = _round_context(rnd)
    players = ctx["players"]
    setup = coaching.setup_geometry(rnd, (payload.get("bounds") or {}).get("floors") or [], players)
    if setup["objective"] is not None:
        ctx["defensiveSetup"] = {**setup["objective"], "source": setup["source"], "roamDistanceM": coaching.ROAM_DISTANCE}
    wanted = set(players) if player is None else {player} & set(players)
    contact_wanted = wanted if contacts_for is None else wanted & set(contacts_for)
    out: list[dict] = []
    # The native footprint's broad bands can contain a basement and the floor
    # above, or collapse an elevated map into one band. Such bands do not
    # establish co-floor proximity; fall back to the 1.5 m height test in them.
    floors = [band for band in ((payload.get("bounds") or {}).get("floors") or [])
              if float(band["zMax"]) - float(band["zMin"]) <= 4.0]

    # contacts for every cross-team pair, once per unordered pair
    names = sorted(players)
    pair_eps: dict[tuple[str, str], list[dict]] = {}
    for i, a in enumerate(names):
        for b in names[i + 1:]:
            if players[a].get("team") == players[b].get("team"):
                continue
            if a not in contact_wanted and b not in contact_wanted:
                # kill-anchored starts still need this pair's contacts
                if not any({k["killer"], k["victim"]} == {a, b} for k in ctx["kills"]):
                    continue
            ta, tb = ctx["tracks"][a], ctx["tracks"][b]
            if not ta or not tb:
                pair_eps[(a, b)] = []
                continue
            lo, hi = max(ta.t0, tb.t0), min(ta.t1, tb.t1)
            pair_eps[(a, b)] = detect_contacts(ta, tb, lo, hi, floors)

    def episodes(a, b):
        if a not in players or b not in players:
            return []
        return pair_eps.get((a, b) if a < b else (b, a), [])

    first_kill = min((k["feedIndex"] for k in ctx["death_records"].values()
                      if k["killer"] in players
                      and players[k["killer"]].get("team") != players[k["victim"]].get("team")), default=None)
    deaths = ctx["deaths"]
    absorbed: set[int] = set()
    non_duels = list(ctx["excluded"])
    def contact_for(k, v, anchor):
        eps = episodes(k, v)
        starts = [s for ep in eps for s in ep["starts"] if anchor - KILL_LOOKBACK_S <= s <= anchor]
        contact_t, source = (max(starts), "detected") if starts else (anchor - KILL_FALLBACK_S, "fallback")
        for ep in eps:
            if ep["start"] <= anchor + 1e-6 and ep["end"] >= contact_t:
                absorbed.add(id(ep))
        return contact_t, source

    for kill in ctx["kills"]:
        k, v, anchor = kill["killer"], kill["victim"], kill["anchor"]
        contact_t, source = contact_for(k, v, anchor)
        reply = ctx["death_records"].get(k)
        answering = reply.get("killer") if reply else None
        traded = kill["mutual"] or (reply is not None and reply["eventClass"] == "duel" and answering in players
                  and players[answering].get("team") == players[v].get("team")
                  and 0 <= reply["anchor"] - anchor <= TRADE_S + 1e-9
                  and reply["feedIndex"] > kill["feedIndex"])
        opening = kill["feedIndex"] == first_kill
        for me, other, outcome in ((k, v, "won"), (v, k, "lost")):
            if me not in wanted:
                continue
            out.append(_make_engagement(ctx, rnd, payload, me, other, contact_t, anchor,
                                        confidence="kill_anchored",
                                        outcome="traded" if traded else outcome,
                                        ref_t=anchor, kill=kill, contact_source=source,
                                        opening=opening))

    for kill in non_duels:
        k, v, anchor = kill["killer"], kill["victim"], kill["anchor"]
        mutual = kill["mutual"] and kill["eventClass"] == "posthumous"
        contact_t, source = contact_for(k, v, min(anchor, deaths.get(k, anchor))) if mutual else (anchor, None)
        pairs = ((v, None),) if k == v else ((k, v), (v, k if k in players else None))
        for me, other in pairs:
            if me in wanted:
                out.append(_make_engagement(ctx, rnd, payload, me, other, contact_t, anchor,
                                            confidence="kill_anchored", outcome="traded" if mutual else "none",
                                            ref_t=anchor, kill=kill, contact_source=source,
                                            non_duel_reason=kill["excluded"]))

    for (a, b), eps in pair_eps.items():
        for ep in eps:
            if id(ep) in absorbed:
                continue
            for me, other in ((a, b), (b, a)):
                if me not in contact_wanted:
                    continue
                out.append(_make_engagement(ctx, rnd, payload, me, other, ep["start"], ep["end"],
                                            confidence="proximity_only", outcome="none",
                                            ref_t=ep["start"], contact_source="detected"))

    out.sort(key=lambda e: (e["player"], e["t_start"], e["enemy"] or ""))
    report = {
        "round": rnd.get("number"),
        "kills": [{"killer": k["killer"], "victim": k["victim"], "anchor": round(k["anchor"], 3),
                   "packetT": k["packetT"], "anchorMethod": k["anchorMethod"]} for k in ctx["kills"]],
        "excluded": [{"killer": k["killer"], "victim": k["victim"], "reason": k["excluded"],
                      "t": k["packetT"]} for k in non_duels],
        "deaths": {n: round(t, 3) for n, t in deaths.items()},
    }
    return out, report


def build_engagements(full_payload: Mapping[str, Any], player: str | None = None,
                      contacts_for: Iterable[str] | None = None) -> list[dict]:
    """WP2.1 + WP3.1 for a whole match payload (``native_tracks`` full rate).

    ``player=None`` builds engagements for every player.  Each engagement is an
    ``aim_store`` row dict with ``metrics`` and a ``samples`` blob (the detail
    payload for ``GET /api/aim/engagements/<id>``).
    """
    return build_match(full_payload, player, contacts_for)["engagements"]


def build_match(full_payload: Mapping[str, Any], player: str | None = None,
                contacts_for: Iterable[str] | None = None) -> dict[str, Any]:
    """Engagements plus the store's match, round and round-player rows."""
    contacts_for = None if contacts_for is None else list(contacts_for)
    engagements: list[dict] = []
    reports = []
    results: list[dict] = []
    rounds, round_players = [], []
    recorder = (full_payload.get("match") or {}).get("recordingPlayer")
    validation = _validation(full_payload)
    for rnd in full_payload.get("rounds", []):
        items, report = build_round_engagements(rnd, full_payload, player, contacts_for)
        engagements.extend(items)
        reports.append(report)
        results.extend(round_results(rnd))
        winner = rnd.get("winner")
        rec = next((p for p in rnd.get("players", []) if p.get("name") == recorder), None)
        number = rnd.get("number")
        rounds.append({"round_no": number, "site": rnd.get("site"),
                       "validated": number not in validation["excludedRounds"],
                       "validation_reasons": validation["reasons"].get(str(number), []),
                       "side_of_player": rec.get("side") if rec else None,
                       "won": None if (rec is None or winner is None) else rec.get("team") == winner})
        for p in rnd.get("players", []):
            round_players.append({"round_no": rnd.get("number"), "player": p.get("name"),
                                  "profile_id": p.get("profileId"),
                                  "team": p.get("team"), "side": p.get("side"),
                                  "operator": p.get("operator"),
                                  "won": None if winner is None else p.get("team") == winner})
    excluded = [dict(item, round=r["round"]) for r in reports for item in r["excluded"]]
    return {"engagements": engagements, "rounds": rounds, "round_players": round_players,
            "reports": reports, "excluded": excluded, "results": results}


def _validation(payload):
    report = payload.get("validation") or {}
    if "excludedRounds" not in report:
        report = validation_summary(payload.get("rounds", []))
    return {k: report[k] for k in ("status", "excludedRounds", "reasons")}


def _team_score(value: Any) -> int | None:
    return value if isinstance(value, int) and not isinstance(value, bool) and value >= 0 else None


def _recorded_scores(scores: Any) -> list[int] | None:
    """Both teams' recorded scores, or None when the replays carry no result.

    Siege awards every finished round to one team, so 0-0 is not a result:
    single custom or practice rounds report zero for both sides.
    """
    if not isinstance(scores, (list, tuple)) or len(scores) != 2:
        return None
    values = [_team_score(value) for value in scores]
    return None if None in values or values == [0, 0] else values


def match_record(full_payload: Mapping[str, Any], rounds_json: Sequence[Mapping[str, Any]] | None,
                 *, match_id: str, name: str, fingerprint: str | None = None) -> dict[str, Any]:
    """The ``matches`` row (with ``meta``) for the store."""
    match = full_payload.get("match") or {}
    rounds_json = list(rounds_json or [])
    reported = [raw.get("map") for raw in rounds_json] + [match.get("map")]
    names = [v.get("name") if isinstance(v, Mapping) else v for v in reported]
    names = [v.strip() for v in names if isinstance(v, str) and v.strip()]
    raw_map = next((v for v in names if not v.startswith("Map(")), names[0] if names else None)
    sites = [r.get("site") for r in full_payload.get("rounds", [])]
    slug = map_slug(raw_map, sites)
    teams = (rounds_json[-1].get("teams") if rounds_json else None) or []
    # A score the parser did not report stays null, never a made-up zero.
    team_scores = [_team_score((t or {}).get("score")) for t in teams][:2]
    while len(team_scores) < 2:
        team_scores.append(None)
    recorder = match.get("recordingPlayer")
    recorder_team = None
    for rnd in full_payload.get("rounds", []):
        for p in rnd.get("players", []):
            if p.get("name") == recorder:
                recorder_team = p.get("team")
    validation = _validation(full_payload)
    return {
        "match_id": match_id,
        "name": name,
        "played_at": played_at_from_name(name),
        "map": slug,
        "map_name": map_display(raw_map, slug),
        "game_version": match.get("version"),
        "recording_player": recorder,
        "extractor_unverified": validation["status"] == "unvalidated",
        "fingerprint": fingerprint,
        "meta": {
            "teamScores": team_scores,
            "recorderTeam": recorder_team,
            "rounds": len(full_payload.get("rounds", [])),
            "rawMap": raw_map,
            "validation": validation,
            "recordingProfileId": match.get("recordingProfileId"),
            "engine": ENGINE_VERSION,
            "extractor": full_payload.get("extractor"),
        },
    }


# ---------------------------------------------------------------------------
# API views


def _player_team(store, match_id: str, player: str, profile_id=None) -> int | None:
    rows = store.round_players(match_id, player, profile_id=profile_id)
    return rows[0]["team"] if rows else None


def _match_map_name(match: Mapping[str, Any]) -> str:
    return (match.get("map_name") or
            map_display((match.get("meta") or {}).get("rawMap"), match.get("map")))


def match_summary(store, match: Mapping[str, Any], player: str, profile_id=None) -> dict[str, Any]:
    meta = match.get("meta") or {}
    scores = _recorded_scores(meta.get("teamScores"))
    team = _player_team(store, match["match_id"], player, profile_id)
    score = {"us": scores[team], "them": scores[1 - team]} if scores and team in (0, 1) else None
    validation = meta.get("validation")
    if not isinstance(validation, dict):
        validation = {"status": "unvalidated", "excludedRounds": [], "reasons": {}}
    return {"matchId": match["match_id"], "name": match.get("name"), "playedAt": match.get("played_at"),
            "map": match.get("map"), "mapName": _match_map_name(match),
            "score": score,
            # Equal scores are not a loss: the result stays unknown.
            "won": None if score is None or score["us"] == score["them"] else score["us"] > score["them"],
            "version": match.get("game_version"), "validation": validation}


def _kill_plot_at_anchor(m: Mapping[str, Any]) -> bool:
    tick, anchor = m.get("plot_kill_t"), m.get("kill_t")
    return (m.get("paired_kill_gap_checked") is True
            and tick is not None and math.isfinite(tick)
            and anchor is not None and math.isfinite(anchor)
            and 0 <= anchor - tick <= INSTANT_YAW_MAX_S + 1e-9)


def engagement_summary(row: Mapping[str, Any]) -> dict[str, Any]:
    m = row.get("metrics") or {}
    excluded = _excluded(row)
    reasons = row.get("validation_reasons") or "[]"
    metric_reasons = dict(m.get("reasons") or {})
    kill_checked = m.get("paired_kill_gap_checked") is True
    kill_paired = _kill_plot_at_anchor(m)
    distance_source = m.get("distance_source")
    distance_kind = m.get("distance_kind")
    if row.get("distance_m") is not None and not distance_source:
        distance_source, distance_kind = "legacy_planar", "planar"
        metric_reasons.setdefault("distanceM", "legacy planar distance; re-import for 3D distance")
    elif row.get("distance_m") is None:
        metric_reasons.setdefault("distanceM", "no stored distance evidence")
    if "pitch_deg" not in m:
        for key in ("pitchDeg", "pitchKillDeg", "verticalErrorDeg", "verticalErrorHead", "verticalErrorKillDeg",
                    "plotVerticalErrorHead"):
            metric_reasons.setdefault(key, "no stored pitch evidence; re-import to check for tagged view pitch")
    if row.get("metric_version") == "tierA/6" or (not kill_checked and "plotKillVerticalErrorHead" not in metric_reasons):
        metric_reasons["plotKillVerticalErrorHead"] = "not computed in this index version (re-import saved matches)"
    elif kill_checked and m.get("plot_kill_t") is not None and not kill_paired:
        metric_reasons["plotKillVerticalErrorHead"] = "no paired yaw and pitch tick within 100 ms at or before elimination"
    return {
        "id": row.get("id"),
        "matchId": row.get("match_id"),
        "round": row.get("round_no"),
        "player": row.get("player"),
        "playerProfileId": row.get("player_profile_id") or m.get("player_profile_id"),
        "playerDeathT": m.get("player_death_t"), "enemyDeathT": m.get("enemy_death_t"),
        "eventClass": _event_class(row), "excluded": excluded,
        "excludedReason": ("; ".join(json.loads(reasons) if isinstance(reasons, str) else reasons)
                           or "round validation failed") if excluded else None,
        "timestampSource": m.get("timestamp_source"),
        "packetBracketed": m.get("packet_bracketed"),
        "clock": m.get("clock"),
        "t": m.get("t", row.get("t_end")),
        "enemy": row.get("enemy"),
        "enemyOp": row.get("enemy_op"),
        "playerOp": row.get("player_op"),
        "playerStance": row.get("player_stance"),
        "enemyStance": row.get("enemy_stance"),
        **({"healthAtAnchor": m["health_at_anchor"]} if "health_at_anchor" in m else {}),
        "outcome": row.get("outcome"),
        "confidence": row.get("confidence"),
        "distanceM": row.get("distance_m"),
        "distanceSource": distance_source,
        "distanceSampleOffsetMs": m.get("distance_sample_offset_ms"),
        "distanceKind": distance_kind,
        "elevationRel": row.get("elevation_rel"),
        "role": row.get("role"),
        "headshot": None if row.get("headshot") is None else bool(row.get("headshot")),
        "motion": m.get("motion"),
        "horizontalErrorDeg": m.get("horizontal_error_deg"),
        "horizontalErrorHead": m.get("horizontal_error_head"),
        "pitchDeg": m.get("pitch_deg"),
        "pitchKillDeg": m.get("pitch_kill_deg"),
        "verticalErrorDeg": m.get("vertical_error_deg"),
        "verticalErrorHead": m.get("vertical_error_head"),
        "plotVerticalErrorHead": m.get("plot_vertical_error_head"),
        "plotVerticalErrorDeg": m.get("plot_vertical_error_deg"),
        "plotT": m.get("plot_t"),
        "plotYawSource": m.get("plot_yaw_source"),
        # record of the horizontal yaw tick even when no vertical pair exists (tierA/7+)
        "yawSource": m.get("yaw_source"),
        "killYawSource": m.get("kill_yaw_source"),
        "horizontalErrorKillHead": m.get("horizontal_error_kill_head"),
        # Elimination plot point: present only when computed under tierA/7 rules
        # (same yaw tick, gap-checked). Older rows never carry it.
        "killPlotComputed": kill_checked,
        "plotKillHorizontalErrorHead": m.get("plot_kill_horizontal_error_head") if kill_paired else None,
        "plotKillHorizontalErrorDeg": m.get("plot_kill_horizontal_error_deg") if kill_paired else None,
        "plotKillT": m.get("plot_kill_t") if kill_paired else None,
        "plotKillVerticalErrorHead": m.get("plot_kill_vertical_error_head") if kill_paired else None,
        "plotKillVerticalErrorDeg": m.get("plot_kill_vertical_error_deg") if kill_paired else None,
        "plotKillYawSource": m.get("plot_kill_yaw_source") if kill_paired else None,
        "verticalErrorKillDeg": m.get("vertical_error_kill_deg"),
        "verticalModel": m.get("vertical_model"),
        "minAbsError2sDeg": m.get("min_abs_error_2s_deg"),
        "timeToAlignMs": m.get("time_to_align_ms"),
        "facingKiller": m.get("facing_killer"),
        "maxYawGapMs": m.get("max_yaw_gap_ms"),
        # additive fields beyond the v1 contract
        "playerKilled": bool(m.get("player_killed")),
        "playerDied": bool(m.get("player_died")),
        "opening": bool(m.get("opening")),
        "contactT": row.get("t_start") if m.get("contact_source") else None,
        "contactSource": _contact_source(row),
        "endT": row.get("t_end"),
        # Additive: the same playback window + position-track gate Replay3D
        # applies, computed at import time. Absent on older indexes.
        "playable": m.get("playable"),
        "horizontalErrorKillDeg": m.get("horizontal_error_kill_deg"),
        "peakYawSpeedDegS": m.get("peak_yaw_speed_deg_s"),
        "overshoot": m.get("overshoot"),
        "preAimMeanAbsDeg": m.get("pre_aim_mean_abs_deg"),
        "facingKillerErrorDeg": m.get("facing_killer_error_deg"),
        "yawCoverage": m.get("yaw_coverage"),
        "nonDuelReason": m.get("non_duel_reason"),
        "reasons": metric_reasons,
    }


def _contact_source(row: Mapping[str, Any]) -> str | None:
    """``"detected"`` (a proximity/facing contact start), ``"fallback"`` (no
    contact found: the window starts ``KILL_FALLBACK_S`` before the kill
    anchor) or ``None`` (non-duel shown at its feed time, no contact window).
    Rows stored before v1.2 used ``"contact"`` for detected."""
    source = (row.get("metrics") or {}).get("contact_source")
    return "detected" if source == "contact" else source


def _rounds_text(rows: Sequence[Mapping[str, Any]]) -> str:
    nums = sorted({r.get("round_no") for r in rows if r.get("round_no") is not None})
    if not nums:
        return ""
    label = "round" if len(nums) == 1 else "rounds"
    return f" ({label} {', '.join(str(n) for n in nums)})"


def _median(values: Sequence[float]) -> float | None:
    vals = sorted(v for v in values if v is not None)
    if not vals:
        return None
    n = len(vals)
    return vals[n // 2] if n % 2 else (vals[n // 2 - 1] + vals[n // 2]) / 2.0


def match_feedback(rows: Sequence[Mapping[str, Any]]) -> list[dict[str, Any]]:
    """Short, evidence-linked sentences for one player's match engagements.

    Only horizontal placement, timing (when not gated) and motion are used; no
    vertical-aim or line-of-sight claims, and no left/right claims (frame
    handedness unverified).
    """
    out: list[dict[str, Any]] = []
    kills = [r for r in rows if _is_duel(r) and r["metrics"].get("player_killed")]
    deaths = [r for r in rows if _is_duel(r) and r["metrics"].get("player_died")]

    def ids(items):
        return [r["id"] for r in items]

    known = [r for r in deaths if r["metrics"].get("facing_killer") is not None]
    away = [r for r in known if r["metrics"].get("facing_killer") is False]
    if known:
        if away:
            out.append({"tone": "warn",
                        "text": f"Heading more than {FACING_KILLER_DEG:.0f}° off the killer half a second before "
                                f"{len(away)} of {len(known)} measured deaths{_rounds_text(away)}",
                        "engagementIds": ids(away)})
        else:
            out.append({"tone": "good",
                        "text": f"Facing your killer (within {FACING_KILLER_DEG:.0f}°) half a second before "
                                f"all {len(known)} measured deaths",
                        "engagementIds": ids(known)})

    timed = [r for r in kills if r["metrics"].get("time_to_align_ms") is not None]
    if kills and timed:
        med = _median([r["metrics"]["time_to_align_ms"] for r in timed])
        slow = [r for r in timed if r["metrics"]["time_to_align_ms"] > 500]
        if len(timed) == len(kills) and not slow:
            out.append({"tone": "good",
                        "text": f"Every kill came after you were already aligned (median {med:.0f} ms from contact)",
                        "engagementIds": ids(timed)})
        elif slow:
            worst = max(slow, key=lambda r: r["metrics"]["time_to_align_ms"])
            out.append({"tone": "info",
                        "text": f"{len(slow)} of {len(timed)} timed kills needed over 500 ms to align "
                                f"(slowest {worst['metrics']['time_to_align_ms']:.0f} ms, round {worst['round_no']})",
                        "engagementIds": ids(slow)})
        else:
            out.append({"tone": "info",
                        "text": f"Median time to align on your kills: {med:.0f} ms ({len(timed)} of {len(kills)} kills timed)",
                        "engagementIds": ids(timed)})

    far = [r for r in rows if _is_duel(r)
           and _contact_source(r) == "detected"
           and r["metrics"].get("abs_horizontal_error_deg") is not None
           and r["metrics"]["abs_horizontal_error_deg"] > 45]
    if far:
        out.append({"tone": "warn",
                    "text": f"Heading more than 45° off the opponent at contact in {len(far)} "
                            f"duel{'s' if len(far) != 1 else ''}{_rounds_text(far)}",
                    "engagementIds": ids(far)})

    moving_deaths = [r for r in deaths if r["metrics"].get("motion") == "moving"]
    if len(moving_deaths) >= 2:
        out.append({"tone": "warn",
                    "text": f"Moving (over {MOVING_MPS} m/s) in the 0.3 s before {len(moving_deaths)} of "
                            f"{len(deaths)} deaths{_rounds_text(moving_deaths)}",
                    "engagementIds": ids(moving_deaths)})

    known_flags = [r for r in kills if r.get("headshot") is not None]
    hs = [r for r in known_flags if r.get("headshot")]
    if known_flags:
        out.append({"tone": "good" if len(hs) * 2 >= len(known_flags) else "info",
                    "text": f"{len(hs)} of {len(known_flags)} kills with known flags were headshots"
                            + (f" ({len(kills) - len(known_flags)} unknown)" if len(kills) != len(known_flags) else ""),
                    "engagementIds": ids(hs) or ids(known_flags)})

    opening = [r for r in rows if _is_duel(r) and r["metrics"].get("opening")]
    if opening:
        won = [r for r in opening if r["metrics"].get("player_killed")]
        out.append({"tone": "good" if len(won) * 2 > len(opening) else "info",
                    "text": f"Took {len(opening)} opening duel{'s' if len(opening) != 1 else ''}, won {len(won)}",
                    "engagementIds": ids(opening)})

    gated = [r for r in rows if _is_duel(r)
             and str((r["metrics"].get("reasons") or {}).get("timeToAlignMs", "")).startswith("yaw gap")]
    if gated:
        out.append({"tone": "info",
                    "text": f"Time to align not measured for {len(gated)} duel{'s' if len(gated) != 1 else ''}: "
                            f"yaw samples had gaps over {YAW_GAP_GATE_MS:.0f} ms",
                    "engagementIds": ids(gated)})

    contacts = [r for r in rows if _event_class(r) == "contact" and not _excluded(r)]
    if contacts:
        out.append({"tone": "info",
                    "text": f"{len(contacts)} close contact{'s' if len(contacts) != 1 else ''} with no kill "
                            f"(within {CONTACT_DIST_M:.0f} m and facing; not proof of line of sight)",
                    "engagementIds": ids(contacts)})
    order = {"warn": 0, "good": 1, "info": 2}
    out.sort(key=lambda f: order[f["tone"]])
    return out


def _rate(rows, pred, among=None):
    pool = [r for r in rows if among is None or among(r)]
    s = sum(1 for r in pool if pred(r))
    ri = aim_stats.rate_interval(s, len(pool))
    return {"value": _r(ri["mean"], 3) if pool else None, "mean": _r(ri["mean"], 3) if pool else None,
            "lo": _r(ri["lo"], 3) if pool else None,
            "hi": _r(ri["hi"], 3) if pool else None, "n": len(pool), "successes": s,
            "raw": _r(s / len(pool), 3) if pool else None}


def _excluded(r) -> bool:
    return bool(r.get("extractor_unverified")) or r.get("validated") == 0 or (r.get("validated") is None
                                      and str(r.get("metric_version", "")).startswith("tierA/")
                                      and r.get("metric_version") != METRIC_VERSION)


def _event_class(r) -> str:
    m = r.get("metrics") or {}
    return m.get("event_class") or ("contact" if r.get("confidence") == "proximity_only" else
                                    "unknown_killer" if m.get("non_duel_reason") else "duel")


def _is_duel(r) -> bool:
    return _event_class(r) == "duel" and not _excluded(r)


def _contact_count(rows) -> int:
    return sum(_event_class(r) == "contact" and not _excluded(r) for r in rows)


def _headshot_rate(kills):
    stat = _rate(kills, lambda r: bool(r.get("headshot")), lambda r: r.get("headshot") is not None)
    return dict(stat, known=stat["n"], total=len(kills))


def _won(r) -> bool:
    return bool(r["metrics"].get("player_killed"))


def _raw_kd(match: Mapping[str, Any], names_by_round: Mapping[int, str],
            rows: Sequence[Mapping[str, Any]]) -> tuple[int, int]:
    """Raw kills and deaths from the match's reconciled feed results.

    ``names_by_round`` maps each represented round to the player's name in it.
    A team kill counts as a raw kill and a suicide as a death only.  Stores
    imported before feed results were kept fall back to engagement rows.
    """
    results = (match.get("meta") or {}).get("feedResults")
    if not isinstance(results, list):
        return sum(_won(r) for r in rows), sum(bool(r["metrics"].get("player_died")) for r in rows)
    kills = deaths = 0
    for res in results:
        name = names_by_round.get(res.get("round"))
        if name is None:
            continue
        if res.get("victim") == name:
            deaths += 1
        elif res.get("killer") == name:
            kills += 1
    return kills, deaths


def match_detail(store, match_id: str, player: str, *, profile_id=None) -> dict[str, Any]:
    match = store.get_match(match_id)
    if match is None:
        raise KeyError(match_id)
    rows = store.query_engagements(player, match_id=match_id, include_unverified=True, profile_id=profile_id)
    by_round: dict[int, list] = {}
    for row in rows:
        by_round.setdefault(row["round_no"], []).append(row)
    round_meta = {r["round_no"]: r for r in store.rounds(match_id)}
    rounds = []
    roster = store.round_players(match_id, player, profile_id=profile_id)
    for rp in roster:
        items = sorted(by_round.get(rp["round_no"], []), key=lambda r: (r["t_start"], r["id"]))
        meta = round_meta.get(rp["round_no"], {})
        rounds.append({"round": rp["round_no"], "side": rp.get("side"), "site": meta.get("site"),
                       "validated": bool(meta.get("validated")), "validationReasons": meta.get("validation_reasons") or [],
                       "won": None if rp.get("won") is None else bool(rp["won"]),
                       "operator": rp.get("operator"),
                       "engagements": [engagement_summary(r) for r in items]})
    duels = [r for r in rows if _is_duel(r)]
    kills = [r for r in duels if _won(r)]
    deaths = [r for r in duels if r["metrics"].get("player_died")]
    errs = [r["metrics"].get("abs_horizontal_error_deg") for r in duels]
    raw_kills, raw_deaths = _raw_kd(match, {rp["round_no"]: rp["player"] for rp in roster}, rows)
    participants = store.round_players(match_id)
    identified_names = {rp["player"] for rp in participants if rp.get("profile_id")}
    unique = {}
    for rp in participants:  # ordered by round; a later name wins on a profile rename
        name, profile = rp["player"], rp.get("profile_id")
        if profile or name not in identified_names:
            unique[("profile", profile) if profile else ("name", name)] = {"name": name, "profileId": profile}
    return {
        "match": match_summary(store, match, player, profile_id),
        # The index generation these rows belong to; Live Review sends it back
        # to reject a response from a different reindex.
        "fingerprint": match.get("fingerprint"),
        "player": player,
        "roster": sorted(unique.values(), key=lambda rp: (rp["name"].casefold(), rp["profileId"] or "")),
        "rounds": rounds,
        "summary": {
            "kills": len(kills),
            "deaths": len(deaths),
            "rawKills": raw_kills,
            "rawDeaths": raw_deaths,
            "engagements": len(rows),
            "duels": len(duels),
            "contacts": _contact_count(rows),
            "duelWin": _rate(duels, _won),
            "headshot": _headshot_rate(kills),
            "medianAbsErrorDeg": _r(_median([e for e in errs if e is not None])),
        },
        "feedback": match_feedback(rows),
        # additive: kills involving this player that are not aim duels (team, trap/gadget)
        "excludedKills": [k for k in (match.get("meta") or {}).get("excludedKills", [])
                          if any(rp["round_no"] == k.get("round") and rp["player"] in (k.get("killer"), k.get("victim"))
                                 for rp in roster)],
    }


def engagement_detail(store, engagement_id: int) -> dict[str, Any] | None:
    snapshot = store.engagement_snapshot(engagement_id)
    if snapshot is None:
        return None
    row, blob, match = snapshot
    actors = blob.get("actors", [])
    # Older imports still play, but never acquire pitch without a re-decode.
    actors = [{**actor, "track": [s if len(s) >= 6 else [*s, None] for s in actor.get("track", [])]}
              for actor in actors]
    return {
        "engagement": engagement_summary(row),
        "map": match.get("map"),
        "mapName": _match_map_name(match),
        "window": blob.get("window"),
        "actors": actors,
        "events": blob.get("events", []),
        "defensiveSetup": blob.get("defensiveSetup"),
        "series": {"yawError": [], "verticalError": [], "distance": [], "speed": [], **(blob.get("series") or {})},
    }


_GROUPS = (
    ("distance_band", "Distance"),
    ("elevation_rel", "Elevation"),
    ("motion", "Your motion"),
    ("role", "Role"),
    ("map", "Map"),
    ("side", "Side"),
    ("enemy_op", "Enemy operator"),
)


def _group_value(row, key, maps) -> Any:
    m = row["metrics"]
    if key == "side":
        return m.get("player_side")
    if key == "map":
        return _match_map_name(maps.get(row["match_id"], {}))
    value = row.get(key)
    return m.get(key) if value is None else value


def _legacy_distance(row):
    metrics = row.get("metrics") or {}
    return metrics.get("distance_kind") != "3d" and (
        row.get("distance_m") is not None or metrics.get("distance_band") is not None
    )


def _focus_title(key: str, value: Any) -> str:
    v = str(value)
    if key == "elevation_rel":
        return {"below": "Fights from below", "above": "Fights from above",
                "same floor": "Same-floor fights"}.get(v, f"Elevation: {v}")
    if key == "distance_band":
        return f"Fights at {v}"
    if key == "motion":
        return {"moving": "Fighting while moving", "slow": "Fighting while walking slowly",
                "planted": "Fighting while planted"}.get(v, f"Motion: {v}")
    if key == "role":
        return {"peeker": "When you peek", "holder": "When you hold an angle",
                "both_moving": "When both of you are moving",
                "both_static": "When both of you are still"}.get(v, f"Role: {v}")
    if key == "map":
        return f"On {v}"
    if key == "side":
        return {"Attack": "On attack", "Defense": "On defense"}.get(v, f"Side: {v}")
    if key == "enemy_op":
        return f"Against {v}"
    return f"{key}: {v}"


def overview(store, player: str, since: str | None = None, map_filter: str | None = None, *,
             profile_id=None) -> dict[str, Any]:
    matches = {m["match_id"]: m for m in store.list_matches()}
    if since:
        matches = {k: m for k, m in matches.items() if (m.get("played_at") or "") >= since}
    if map_filter:
        matches = {k: m for k, m in matches.items() if m.get("map") == map_filter.casefold()
                   or _match_map_name(m).casefold() == map_filter.casefold()}
    memberships = {}
    round_names: dict[str, dict[int, str]] = {}
    for rp in store.round_players(None, player, profile_id=profile_id):
        if rp["match_id"] in matches:
            memberships.setdefault(rp["match_id"], set()).add(rp["round_no"])
            round_names.setdefault(rp["match_id"], {})[rp["round_no"]] = rp["player"]
    played = set(memberships)
    raw = [r for r in store.query_engagements(player, since=since, include_unverified=True, profile_id=profile_id)
           if r["round_no"] in memberships.get(r["match_id"], ())]
    rows = sorted((r for r in raw if not _excluded(r)), key=lambda r: (
        matches[r["match_id"]].get("played_at") or "", r["match_id"], r["round_no"], r["t_start"], r["id"]))
    player_matches = [m for m in matches.values() if m["match_id"] in played]
    player_matches.sort(key=lambda m: (m.get("played_at") or "", m["match_id"]))
    duels = [r for r in rows if _is_duel(r)]
    kills = [r for r in duels if _won(r)]
    deaths = [r for r in duels if r["metrics"].get("player_died")]
    rounds_n = sum(map(len, memberships.values()))

    def per_match(rows_in, fn):
        points = []
        for m in player_matches:
            subset = [r for r in rows_in if r["match_id"] == m["match_id"]]
            points.append({"matchId": m["match_id"], "playedAt": m.get("played_at"), "mapName": _match_map_name(m),
                           **fn(subset)})
        return points

    def rolling(pool, fn):
        return [{"index": i, "playedAt": matches[row["match_id"]].get("played_at"),
                 "matchId": row["match_id"], "engagementId": row["id"],
                 **fn(pool[max(0, i - ROLLING_WINDOW + 1): i + 1])}
                for i, row in enumerate(pool)]

    def rate_kpi(key, label, pool, pred, headshots=False):
        measured = [r for r in pool if r.get("headshot") is not None] if headshots else pool
        def sample(sub):
            known = [r for r in sub if r.get("headshot") is not None] if headshots else sub
            n = len(known)
            success = sum(bool(pred(r)) for r in known)
            return {"n": n, "successes": success, "value": _r(success / n, 3) if n else None,
                    **({"known": n, "total": len(sub)} if headshots else {})}

        ri = _headshot_rate(pool) if headshots else _rate(pool, pred)
        kpi = {"key": key, "label": label, "unit": "%", "value": ri["value"], "lo": ri["lo"],
               "hi": ri["hi"], "n": ri["n"], "successes": ri["successes"], "minN": KPI_MIN_N,
               "eligible": len(deaths) if key == "facing_at_death" else len(pool),
               "trend": per_match(pool, sample), "rolling": rolling(measured, sample)}
        if headshots:
            kpi.update(known=ri["known"], total=ri["total"])
        if ri["n"] < KPI_MIN_N:
            why = f"not enough evidence (n = {ri['n']}, need {KPI_MIN_N})"
            kpi.update(value=None, lo=None, hi=None, reason=why, reasons={"value": why})
        return kpi

    def median_kpi(key, label, unit, pool, getter):
        vals = [getter(r) for r in pool]
        mc = aim_stats.median_ci([v for v in vals if v is not None])
        def sample(sub):
            values = [v for r in sub if (v := getter(r)) is not None]
            return {"value": _r(_median(values)), "n": len(values)}

        kpi = {"key": key, "label": label, "unit": unit, "value": _r(mc["median"]), "lo": _r(mc["lo"]),
               "hi": _r(mc["hi"]), "n": mc["n"], "minN": KPI_MIN_N, "eligible": len(pool),
               "trend": per_match(pool, sample),
               "rolling": rolling([r for r in pool if getter(r) is not None], sample)}
        if mc["n"] < KPI_MIN_N:
            why = f"not enough evidence (n = {mc['n']}, need {KPI_MIN_N})"
            kpi.update(value=None, lo=None, hi=None, reason=why, reasons={"value": why})
        elif len(pool) > mc["n"]:
            kpi["reasons"] = {"value": f"measured in {mc['n']} of {len(pool)} duels; the rest are null "
                                       "(yaw gaps or missing samples)"}
        return kpi

    facing_pool = [r for r in deaths if r["metrics"].get("facing_killer") is not None]
    opening = [r for r in duels if r["metrics"].get("opening")]
    kpis = [
        rate_kpi("duel_win", "Duel win rate", duels, _won),
        rate_kpi("headshot_rate", "Headshot rate (kills)", kills, lambda r: bool(r.get("headshot")), headshots=True),
        rate_kpi("facing_at_death", "Facing killer at death", facing_pool,
                 lambda r: bool(r["metrics"].get("facing_killer"))),
        median_kpi("abs_horizontal_error_deg", "Heading offset at contact", "deg", duels,
                   lambda r: r["metrics"].get("abs_horizontal_error_deg")),
        median_kpi("time_to_align_ms", "Time to align", "ms", duels,
                   lambda r: r["metrics"].get("time_to_align_ms")),
        rate_kpi("opening_duel_win", "Opening duel win rate", opening, _won),
    ]

    bias_vals = [r["metrics"].get("horizontal_error_head") for r in duels
                 if r["metrics"].get("horizontal_error_deg") is not None
                 and abs(r["metrics"]["horizontal_error_deg"]) <= BIAS_MAX_ABS_DEG]
    bv = aim_stats.bias_verdict(bias_vals, axis="horizontal", min_n=BIAS_MIN_N)
    bias = {"horizontal": {
        "verdict": bv["verdict"], "median": _r(bv["median"]), "lo": _r(bv["lo"]), "hi": _r(bv["hi"]),
        "n": bv["n"],
        "reason": (bv.get("reason") or "") + f"; head-width units at contact, duels within "
                  f"{BIAS_MAX_ABS_DEG:.0f}° of the target; left/right assumes a right-handed native frame "
                   "(unverified)"}}

    # Compare both axes at one tick, on detected contacts where the player
    # was looking toward the target. Fallback anchors and pitch-only samples
    # still appear in engagement review but do not estimate a placement bias.
    vertical_pool = [m for r in duels
                     if (m := r["metrics"]).get("contact_source") in ("detected", "contact")
                     and m.get("horizontal_error_deg") is not None
                     and abs(m["horizontal_error_deg"]) <= BIAS_MAX_ABS_DEG]
    vertical_vals = [m["plot_vertical_error_head"] for m in vertical_pool
                     if m.get("paired_contact_gap_checked") is True and m.get("plot_vertical_error_head") is not None]
    vb = aim_stats.bias_verdict(vertical_vals, axis="vertical", min_n=BIAS_MIN_N)
    bias["vertical"] = {
        "verdict": vb["verdict"], "median": _r(vb["median"]), "lo": _r(vb["lo"]), "hi": _r(vb["hi"]),
        "n": vb["n"], "eligible": len(vertical_pool),
        "reason": vb["reason"] + f"; paired samples at detected contacts within {BIAS_MAX_ABS_DEG:.0f}° horizontally; "
                  "equal eye heights assumed",
    }

    # Additive target-paper data. Each marker requires both axes at one yaw
    # tick. A fight can supply either marker independently.
    # Detected contacts and fallback anchors are kept as separate source labels
    # so the UI can avoid silently mixing two source instants.
    plot_points = []
    plot_missing_horizontal = 0
    plot_missing_paired = 0
    plot_kill_not_computed = 0
    for r in duels:
        m = r["metrics"]
        horizontal = m.get("horizontal_error_head")
        vertical = m.get("plot_vertical_error_head")
        has_horizontal = horizontal is not None and math.isfinite(horizontal)
        has_contact = (has_horizontal and vertical is not None and math.isfinite(vertical)
                       and m.get("paired_contact_gap_checked") is True)
        if not has_horizontal:
            plot_missing_horizontal += 1
        elif not has_contact:
            plot_missing_paired += 1
        kill_checked = m.get("paired_kill_gap_checked") is True
        if not kill_checked:
            plot_kill_not_computed += 1
        kill_h = m.get("plot_kill_horizontal_error_head")
        kill_v = m.get("plot_kill_vertical_error_head")
        kill_t = m.get("plot_kill_t")
        kill_point = None
        if (_kill_plot_at_anchor(m)
                and kill_h is not None and math.isfinite(kill_h)
                and kill_v is not None and math.isfinite(kill_v)):
            # Heading and pitch at the elimination anchor (outcome time), never a shot.
            kill_point = {
                "t": kill_t,
                "horizontalErrorHead": _r(kill_h),
                "verticalErrorHead": _r(kill_v),
                "horizontalErrorDeg": m.get("plot_kill_horizontal_error_deg"),
                "verticalErrorDeg": m.get("plot_kill_vertical_error_deg"),
                "yawSource": m.get("plot_kill_yaw_source"),
            }
        if not has_contact and kill_point is None:
            continue
        plot_points.append({
            "engagementId": r["id"],
            "matchId": r["match_id"],
            "round": r["round_no"],
            "clock": m.get("clock"),
            "t": m.get("plot_t"),
            "outcome": r.get("outcome"),
            "playerOp": r.get("player_op") or m.get("player_op"),
            "enemyOp": r.get("enemy_op") or m.get("enemy_op"),
            "side": m.get("player_side"),
            "distanceM": m.get("plot_distance_m"),
            "distanceBand": m.get("plot_distance_band"),
            "motion": m.get("plot_motion"),
            "role": m.get("role"),
            "contactSource": _contact_source(r),
            "horizontalErrorHead": _r(horizontal) if has_contact else None,
            "verticalErrorHead": _r(vertical) if has_contact else None,
            "horizontalErrorDeg": _r(m.get("horizontal_error_deg")) if has_contact else None,
            "verticalErrorDeg": m.get("plot_vertical_error_deg") if has_contact else None,
            "yawSource": m.get("plot_yaw_source") if has_contact else None,
            "headshot": None if r.get("headshot") is None else bool(r.get("headshot")),
            "kill": kill_point,
        })

    breakdowns = []
    for key, label in _GROUPS:
        groups: dict[Any, list] = {}
        for r in duels:
            if key == "distance_band" and _legacy_distance(r):
                continue
            groups.setdefault(_group_value(r, key, matches), []).append(r)
        rows_out = []
        ordered_groups = sorted(
            groups.items(),
            key=(lambda kv: (distance_band_order(kv[0]), str(kv[0]))) if key == "distance_band"
            else (lambda kv: (-len(kv[1]), str(kv[0]))),
        )
        for value, items in ordered_groups:
            gk = [r for r in items if r["metrics"].get("player_killed")]
            timed = [r["metrics"]["time_to_align_ms"] for r in items
                     if r["metrics"].get("time_to_align_ms") is not None]
            rows_out.append({
                "value": value, "n": len(items), "enough": len(items) >= GROUP_MIN_N,
                "duelWin": _rate(items, _won),
                "headshot": _headshot_rate(gk),
                "medianAbsErrorDeg": _r(_median([r["metrics"].get("abs_horizontal_error_deg") for r in items
                                                 if r["metrics"].get("abs_horizontal_error_deg") is not None])),
                "medianTimeToAlignMs": (_r(_median(timed), 0) if len(timed) >= KPI_MIN_N else None),
                "nTimeToAlign": len(timed),
            })
        breakdowns.append({"key": key, "label": label, "rows": rows_out})

    # focus: weakest single-dimension groups (n >= 10), partial pooling via aim_stats
    focus = []
    if duels:
        mapped = []
        distance_mapped = []
        for r in duels:
            flat = {"id": r["id"], "outcome": "A_killed_B" if _won(r) else "lost",
                    "time_to_align_ms": r["metrics"].get("time_to_align_ms")}
            for key, _ in _GROUPS:
                flat[key] = _group_value(r, key, matches)
            mapped.append(flat)
            if not _legacy_distance(r):
                distance_mapped.append(flat)
        overall = sum(1 for r in duels if _won(r)) / len(duels)
        ranked = []
        for key, _ in _GROUPS:
            group_rows = distance_mapped if key == "distance_band" else mapped
            for item in aim_stats.weakness_ranking(group_rows, group_keys=(key,), min_n=FOCUS_MIN_N, top=99):
                value = item["group"][key]
                if value is None:
                    continue
                ranked.append((item["pooled_win_rate"], key, value, item))
        ranked.sort(key=lambda x: x[0])
        for pooled, key, value, item in ranked:
            if pooled >= overall or len(focus) >= 3:
                continue
            focus.append({
                "title": _focus_title(key, value),
                "detail": (f"Won {item['wins']} of {item['n']} duels ({item['win_rate']:.0%}; "
                           f"pooled estimate {pooled:.0%}) vs {overall:.0%} overall"
                           + (f"; median time to align {item['median_time_to_align_ms']:.0f} ms "
                              f"({item['n_time_to_align']} of {item['n']} timed)"
                              if item.get("median_time_to_align_ms") is not None
                              and item.get("n_time_to_align", 0) >= KPI_MIN_N else "")),
                "group": {key: value}, "n": item["n"],
                "engagementIds": item["engagement_ids"],
            })

    raw_kd = {m["match_id"]: _raw_kd(m, round_names.get(m["match_id"], {}),
                                     [r for r in raw if r["match_id"] == m["match_id"]])
              for m in player_matches}
    recent = []
    for m in sorted(player_matches, key=lambda m: (m.get("played_at") or "", m["match_id"]), reverse=True):
        sub = [r for r in rows if r["match_id"] == m["match_id"]]
        sd = [r for r in sub if _is_duel(r)]
        sk = [r for r in sd if _won(r)]
        hs = _headshot_rate(sk)
        fb = match_feedback(sub)
        summary = match_summary(store, m, player, profile_id)
        recent.append({
            "matchId": m["match_id"], "name": m.get("name"), "playedAt": m.get("played_at"),
            "map": summary["map"], "mapName": summary["mapName"], "score": summary["score"],
            "won": summary["won"], "rounds": len(memberships[m["match_id"]]), "validation": summary["validation"],
            "engagements": len(sd), "contacts": _contact_count(sub),
            "kills": len(sk), "deaths": sum(1 for r in sd if r["metrics"].get("player_died")),
            "rawKills": raw_kd[m["match_id"]][0], "rawDeaths": raw_kd[m["match_id"]][1],
            "duelWin": _r(sum(1 for r in sd if _won(r)) / len(sd), 3) if sd else None,
            "duelWins": len(sk), "duelTotal": len(sd),
            "headshots": hs["successes"], "headshotKnown": hs["known"], "headshot": hs,
            "headline": next((f["text"] for f in fb if f["tone"] in ("warn", "good")),
                             fb[0]["text"] if fb else None),
        })

    # Legacy indexes predate the stored flag; evaluate their saved window
    # with the same gate. An explicit False stays unavailable.
    def stored_playable(row) -> bool:
        metrics = row.get("metrics") or {}
        if "playable" in metrics:
            return metrics["playable"] is True
        samples = store.get_samples(row["id"])
        return isinstance(samples, Mapping) and _window_playable(samples)

    return {
        "player": player,
        # Share the same exclusions, date, map and player scope as the KPIs.
        "playableExample": next(({"matchId": row["match_id"], "engagementId": row["id"]}
                                 for row in reversed(duels) if stored_playable(row)), None),
        "totals": {"matches": len(player_matches), "rounds": rounds_n, "engagements": len(duels),
                    "contacts": _contact_count(rows), "kills": len(kills), "deaths": len(deaths),
                    "rawKills": sum(k for k, _ in raw_kd.values()),
                    "rawDeaths": sum(d for _, d in raw_kd.values())},
        "thresholds": {"kpiMinN": KPI_MIN_N, "groupMinN": GROUP_MIN_N,
                       "focusMinN": FOCUS_MIN_N, "biasMinN": BIAS_MIN_N},
        "kpis": kpis,
        "bias": bias,
        "plot": {
            "points": plot_points,
            "coverage": {
                "total": len(duels),
                "plotted": len(duels) - plot_missing_horizontal - plot_missing_paired,
                "missingHorizontal": plot_missing_horizontal,
                "missingPaired": plot_missing_paired,
                "killPlotted": sum(1 for pt in plot_points if pt["kill"] is not None),
                "killNotComputed": plot_kill_not_computed,
            },
        },
        "breakdowns": breakdowns,
        "focus": focus,
        "recent": recent,
        "locked": list(LOCKED_TIERS),
        "filters": {"since": since, "map": map_filter},
    }


__all__ = [
    "ENGINE_VERSION", "METRIC_VERSION", "Track", "build_engagements", "build_match", "round_results",
    "build_round_engagements", "compute_metrics", "detect_contacts", "engagement_detail",
    "engagement_summary", "horizontal_error", "map_slug", "map_display", "match_detail",
    "match_feedback", "match_record", "overview", "played_at_from_name",
]
