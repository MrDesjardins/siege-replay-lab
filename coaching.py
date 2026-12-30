"""Deterministic, explainable coaching metrics over native replay tracks.

Every number here comes from the decoded native track contract
(:mod:`native_tracks`): positions sampled at 5 Hz, a kill/plant event feed, and
clustered floor bands.  This module is a pure standard-library analysis core.
It never reads a replay file, starts a process, touches the network or uses the
UI, so it is unit-testable with small synthetic tracks.

The output schema is ``siege-coaching/1``.  Each finding carries:

* the round, round-local ``t``, HUD ``clock`` and phase,
* the involved players,
* the numeric ``evidence`` behind it,
* a severity, a plain-language title and a "why it matters" line,
* a ``jump`` object the UI can use to seek the replay and highlight players.

Metrics implemented (sources in ``docs/COACHING.md``):

* KOST, opening kill/death, traded/untraded deaths, trade differential,
  multikills, 1vX clutch situations and outcomes, man-advantage conversion.
* Individual position: floor timeline, distance travelled, time stationary,
  average speed per phase, a 2 m heatmap per floor.
* Team position: centroid and spread over time, nearest-teammate distance at
  each death (isolated death = untradeable by geometry), same-floor counts.
* Tempo: attacker entry into the observed defender footprint, first attacker
  within 10 m of the objective, plant time, and slow/rushed flags against the
  action clock; defender roam distance, roam deaths and late rotations.
* Operator pick gaps against the same signature-gadget role list as the UI.

Limits are explicit and repeated in the payload: there is no line of sight, no
utility/destruction state, and proximity is not proof that a trade was
possible.  See ``LIMITS``.
"""

from __future__ import annotations

import bisect
import math
import re
from typing import Any, Iterable, Mapping, Sequence

from native_tracks import (
    CELL_SIZE,
    DEFUSE_SECONDS,
    HELD,
    MAX_GAP_SECONDS,
    PREP_SECONDS,
    ROUND_SECONDS,
    cell_of,
    clock_label,
    floor_for_z,
    fmt_seconds,
)

SCHEMA = "siege-coaching/1"
ACTION_SECONDS = ROUND_SECONDS - PREP_SECONDS
DEFUSE_SECONDS = 45
TRADE_WINDOW = 5.0
MULTIKILL_WINDOW = 10.0
ISOLATED_DISTANCE = 12.0
ROAM_DISTANCE = 15.0
OBJECTIVE_RADIUS = 10.0
SLOW_ENTRY_ELAPSED = PREP_SECONDS + (ACTION_SECONDS - 60.0)  # action 1:00
RUSHED_ENTRY_ELAPSED = PREP_SECONDS + (ACTION_SECONDS - 150.0)  # action 2:30
STATIONARY_SPEED = 0.5
# At a death packet the last pose can trail the shot by a few seconds when the
# snapshot stream drops that entity. Holding the last known pose inside this
# tolerance is a clamp, not an interpolated bridge; longer gaps stay unknown.
DEATH_POSITION_TOLERANCE = 3.0
# Caught-together is a spacing heuristic, not decoded utility state. A teammate
# death tick that lands on the same health update (or within 0.25 s) as a >= 25
# HP loss for another teammate within 5 m on the same floor is a review cue.
CAUGHT_TOGETHER_HP_LOSS = 25.0
CAUGHT_TOGETHER_DISTANCE_M = 5.0
CAUGHT_TOGETHER_WINDOW_S = 0.25
MAX_SPACING_SAMPLES = 400
# Named response windows. Coaching counts a traded death only from the kill
# feed inside 5 s; Aim's duel reconciliation uses 3 s. They are deliberately
# different rules and must be labelled with their source, never mixed.
RESPONSE_RULES = {
    "coaching": {"windowS": TRADE_WINDOW, "source": "kill feed", "method": "teammate kills the killer"},
    "aim": {"windowS": 3.0, "source": "Aim duel reconciliation", "method": "mutual duel reply"},
}
SPACING_CHANGE_MIN_M = 4.0
ROUTE_STEP_SECONDS = 15.0
STORY_LIMIT = 3
HEATMAP_PHASES = ("prep", "action", "postplant")

# The same signature-gadget role checks the UI has used.  It is not a complete
# gadget catalog and it never claims that a listed operator used the gadget.
ROLE_CHECKS: dict[str, list[dict[str, Any]]] = {
    "Attack": [
        {"name": "Reinforced breach", "operators": ["Thermite", "Hibana", "Ace", "Maverick"],
         "question": "Who opens the reinforced wall or hatch, and what is the alternate entry if they die?"},
        {"name": "Denial clear options", "operators": ["Thatcher", "Twitch", "Kali", "Brava", "Zero"],
         "question": "Which picked gadget can reach the denial, and who covers the breach?"},
        {"name": "Electronic intel", "operators": ["IQ"],
         "question": "Who locates the denial? Spotting electronics and clearing them are separate jobs."},
        {"name": "Soft destruction", "operators": ["Ash", "Buck", "Sledge", "Ram", "Zofia"],
         "question": "Does the site need vertical pressure or a utility clear before the execute?"},
        {"name": "Flank control", "operators": ["Nomad", "Gridlock", "Zero", "Airlock"],
         "question": "Who watches the rotate while the entry pair clears?"},
    ],
    "Defense": [
        {"name": "Breach denial", "operators": ["Bandit", "Kaid", "Mute", "Tubarao"],
         "question": "Which wall or hatch matters, and what is the fallback if the denial is cleared?"},
        {"name": "Information", "operators": ["Valkyrie", "Echo", "Maestro", "Pulse", "Solis", "Mozzie"],
         "question": "Who is watching cams and calling the approach after first contact?"},
        {"name": "Area denial", "operators": ["Smoke", "Goyo", "Tachanka", "Fenrir", "Clash"],
         "question": "Which doorway or plant spot is being delayed, and who holds it late?"},
        {"name": "Projectile interception", "operators": ["Jager", "Wamai", "Aruni"],
         "question": "Which position needs protection from throwables, and what happens after it is cleared?"},
    ],
}

LIMITS = [
    "No line of sight: the replay carries positions, not a visibility test. "
    "A teammate 6 m away may still have had no angle.",
    "No utility, destruction, smoke or drone-intel state. Entry timing does not prove a lack of droning.",
    "Proximity is not proof of tradeability. A trade is counted only from the kill feed (a teammate kills "
    "the killer within 5 s), never inferred from distance.",
    "Two players can be close on different floors; a different floor never creates a trade angle.",
    "A gap over 1.5 s between observed samples is left as a gap. Nothing is interpolated across it.",
    "Plant/defuse attribution is unreliable on this build; KOST objective credit is shown as found but "
    "marked unverified.",
    "Attacker pawns are not replicated during preparation, so attacker pre-action routes are absent.",
    "Heading exists only where the verified yaw quaternion exists; it is null elsewhere.",
    "Floor bands are clustered from sampled z values; a floor label is an observed band, not a navmesh.",
    "Tracks are 5 Hz; event times are interpolated from clock anchors and can trail the shot by about a second.",
    "Tempo checkpoints are review targets, not pro benchmarks. Contact can start before the first kill.",
]

WHY: dict[str, str] = {
    "opening_death": "The first elimination sets the man count for the whole round. Dying first turns a "
                     "neutral opening into a 4v5 that the rest of the team has to rescue.",
    "opening_pick": "Opening kills are the highest-leverage kills in Siege: they force the other side to "
                    "attack or defend a player down.",
    "untraded_death": "An untraded death is a net man loss. Even a good fight becomes a losing trade if no "
                      "teammate can punish the killer.",
    "isolated_death": "The nearest living same-floor teammate was far away. A player on another floor can "
                      "look close in metres and still have no trade angle. The kill feed separately records "
                      "whether the death was traded within 5 s; geometry alone never proves that no trade "
                      "was possible.",
    "roam_death": "Roamers die away from the inferred setup centroid, so the team loses both the player "
                  "and the map pressure without contesting the site.",
    "trade": "A traded death keeps the man count even. Trading is the cheapest way to absorb pressure.",
    "multikill": "Multiple kills in one window swing the man count and often decide the round.",
    "clutch_win": "Winning a 1vX is the highest-impact individual outcome in the round.",
    "clutch_loss": "Losing a 1vX is expected, but the position and timing of the attempt are worth reviewing.",
    "man_advantage_lost": "A team that gets a man advantage and still loses the round usually gave it back "
                          "through an untraded death or a lost post-plant position.",
    "slow_entry": "No attacker was inside the observed building footprint by 1:00 on the action clock. That "
                  "is late pressure; the defenders get to keep their setup.",
    "rushed_entry": "Attackers entered before 2:30 on the action clock. Intel use is not observable, so this "
                    "is a timing observation, not a claim that nobody droned.",
    "late_rotation": "A living defender was still far from the inferred setup centroid when a teammate died "
                     "near the setup on its floor. The sample shows where the defender was at that checkpoint.",
    "clutch_unknown": "The round ended with the clutch still unresolved, so the outcome is not a win or a "
                      "loss. Treat the position and timing as a review question, not a verdict.",
    "objective_unverified": "A plant event names a planter, but attribution is unreliable on this build. The "
                            "credit is surfaced as found and marked unverified, never corrected silently.",
    "no_coverage": "No attacker track samples exist after preparation, so tempo cannot be measured. This is "
                   "missing coverage, not a slow entry.",
    "checkpoint_not_reached": "The round ended before the 1:00 action checkpoint, so no entry can be judged "
                              "against it. The card reports the limit instead of a slow verdict.",
    "man_advantage_converted": "The team turned a man advantage into a round win. Protecting an advantage is "
                                "the other half of trading well.",
    "operator_gap": "No picked operator covers this signature job. It may be covered by a secondary gadget or "
                    "a plan the replay cannot see; it is a lineup question, not a verdict.",
    "kost": "KOST counts rounds with a kill, objective action, survival or a traded death: a compact view of "
            "round-to-round contribution.",
    "killer_already_eliminated": "The credited killer was already out of the fight when the victim died. The replay "
                                 "does not decode the damage source, so treat this as a possible posthumous or "
                                 "device kill, not a decoded gunfight.",
    "caught_together": "A teammate took heavy damage within about half a second of another teammate dying, within a few "
                       "metres on the same floor. Even without line-of-sight evidence, that is a spacing question: "
                       "utility that catches one player often catches the pair.",
    "low_ammo_death": "Dying with only a few rounds left, or while a reload was completing just after the death, "
                      "turns a winnable fight into a forced pause. Reloading behind cover before the fight is the "
                      "habit this review targets.",
}

_POSITIVE = {"opening_pick", "multikill", "clutch_win", "trade", "man_advantage_converted"}

# Every finding names how it was computed and where the method stops. The UI
# shows both so a card is never a bare verdict.
METHODS: dict[str, str] = {
    "opening_death": "First enemy kill in the decoded kill feed; positions are not used.",
    "opening_pick": "First enemy kill in the decoded kill feed; positions are not used.",
    "untraded_death": "Kill-feed scan: no teammate killed the killer within 5.0 s.",
    "trade": "Kill-feed scan: a teammate killed the killer within 5.0 s.",
    "multikill": "Kill-feed clusters: each enemy kill within 10.0 s of the previous one.",
    "clutch_win": "Alive-count simulation from the kill feed; win iff the survivor's team won.",
    "clutch_loss": "Alive-count simulation; loss when the last player is eliminated.",
    "clutch_unknown": "Alive-count simulation; outcome unverified when the round ends unresolved.",
    "man_advantage_lost": "Alive-count simulation after every enemy kill.",
    "man_advantage_converted": "Alive-count simulation after every enemy kill.",
    "isolated_death": "Horizontal distance to the nearest living same-floor teammate at the death tick.",
    "roam_death": "Horizontal distance from the death position to the inferred defender setup centroid.",
    "late_rotation": "Living defenders outside 15 m of the setup centroid at a site checkpoint.",
    "slow_entry": "First attacker sample inside the match-wide observed defender footprint.",
    "rushed_entry": "First attacker sample inside the match-wide observed defender footprint.",
    "no_coverage": "No attacker samples exist after preparation, so entry cannot be computed.",
    "checkpoint_not_reached": "Round duration is shorter than the slow-entry checkpoint; no verdict is issued.",
    "operator_gap": "Picked operator names checked against the signature-role lists.",
    "objective_unverified": "Plant events report a planter, but attribution is not verified on this build.",
    "killer_already_eliminated": "Kill feed plus the killer's elimination evidence: a packet-timed death event, or a "
                                 "terminal 0 HP run with no later above-0 reading.",
    "caught_together": "Health updates within 0.25 s of the victim's death: another teammate losing at least 25 HP, "
                       "5 m or less away on the same floor.",
    "low_ammo_death": "Recorded weapon ammunition at a packet-timed death: a fresh (?3 s) magazine-style "
                      "counter with no intervening untimed sample, plus any upward jump (reload or pickup) "
                      "within 2.5 s after it. Absence of a jump stays unknown.",
}

LIMIT_BY_CATEGORY: dict[str, str] = {
    "isolated_death": "No line of sight. Distance and floor are geometry; the 5 s trade fact comes only from the feed.",
    "roam_death": "The centroid is inferred from defender preparation samples, not an official site centre.",
    "late_rotation": "Dead defenders are excluded; a living defender's route and intent are not observable.",
    "slow_entry": "The footprint is observed preparation cells, not a building mesh. Intel use is not observable.",
    "checkpoint_not_reached": "The round ended before the checkpoint; absence of a later entry is not a slow verdict.",
    "rushed_entry": "A timing observation only; it never claims that nobody droned.",
    "no_coverage": "Absence of attacker samples is a coverage limit, not evidence of a late entry.",
    "clutch_unknown": "An unresolved clutch is neutral; do not read it as a loss.",
    "trade": "Only kill-feed order counts. Proximity does not create a trade.",
    "untraded_death": "No feed trade within 5 s; line of sight and comms are not decoded.",
    "objective_unverified": "Planter attribution is unreliable on this build.",
    "killer_already_eliminated": "The damage source, device kind, ownership and trigger actor are not decoded. A "
                                 "terminal 0 HP run is not a decoded death.",
    "caught_together": "A heuristic, not decoded utility state: HP loss is measured from the previous health "
                       "reading, not from the exact damage packet.",
    "low_ammo_death": "Weapon ownership is inferred from prefix refs, the exact field (magazine vs. chamber) is "
                      "not decoded, and packets can aggregate rounds. The finding needs a packet-timed "
                      "elimination and a fresh counter; read it as recorded evidence, not a HUD value.",
}
_IMPACT = {
    "clutch_win": 96,
    "opening_death": 92,
    "man_advantage_lost": 88,
    "man_advantage_converted": 76,
    "clutch_loss": 85,
    "opening_pick": 80,
    "isolated_death": 78,
    "multikill": 75,
    "roam_death": 74,
    "untraded_death": 70,
    "late_rotation": 65,
    "trade": 55,
    "slow_entry": 60,
    "rushed_entry": 45,
    "operator_gap": 30,
    "clutch_unknown": 30,
    "checkpoint_not_reached": 20,
    "no_coverage": 20,
    "killer_already_eliminated": 86,
    "caught_together": 88,
    "low_ammo_death": 42,
}


# ---------------------------------------------------------------------------
# Numeric helpers


def _num(value: Any) -> float | None:
    if isinstance(value, bool):
        return None
    if isinstance(value, (int, float)):
        number = float(value)
        return number if math.isfinite(number) else None
    return None


def _sample(sample: Any) -> dict[str, Any] | None:
    if isinstance(sample, Mapping):
        values = [_num(sample.get(key)) for key in ("t", "x", "y", "z")]
        if any(value is None for value in values):
            return None
        heading = _num(sample.get("heading"))
        copy = {"t": values[0], "x": values[1], "y": values[2], "z": values[3],
                "heading": heading}
        if sample.get("newShell"):
            copy["newShell"] = True
        return copy
    if not isinstance(sample, Sequence) or isinstance(sample, (str, bytes)) or len(sample) < 4:
        return None
    values = [_num(sample[index]) for index in range(4)]
    if any(value is None for value in values):
        return None
    heading = _num(sample[4]) if len(sample) > 4 else None
    return {"t": values[0], "x": values[1], "y": values[2], "z": values[3], "heading": heading}


def clean_track(track: Iterable[Any] | None, switches: Sequence[float] = ()) -> list[dict[str, Any]]:
    """Valid, finite, time-ordered samples.  Non-increasing time is dropped.

    A merely held position is for drawing: counting it would turn missing data
    into standing still, so those rows stay a gap here. ``switches`` are the
    times a player takes over another body (``shellSwitches``): the first sample
    from each is marked ``newShell``, and no step into it is movement.
    """
    pending = sorted(switches or ())
    switched = 0
    out: list[dict[str, Any]] = []
    last_t = -math.inf
    for raw in track or []:
        if isinstance(raw, (list, tuple)) and len(raw) > 5 and raw[5] == HELD:
            continue
        sample = _sample(raw)
        if sample is None or sample["t"] <= last_t:
            continue
        if switched < len(pending) and sample["t"] >= pending[switched] - 1e-9:
            sample["newShell"] = True
            switched = bisect.bisect_right(pending, sample["t"] + 1e-9)
        out.append(sample)
        last_t = sample["t"]
    return out


def player_track(round_record: Mapping[str, Any], name: str) -> list[dict[str, Any]]:
    """``clean_track`` of one player in a decoded round, shell switches marked."""
    return clean_track((round_record.get("tracks") or {}).get(name),
                       (round_record.get("shellSwitches") or {}).get(name) or ())


def between_shells(left: Mapping[str, Any], right: Mapping[str, Any], t: float) -> bool:
    """Whether ``t`` is strictly inside the step from one body to the next."""
    return bool(right.get("newShell")) and left["t"] + 1e-9 < t < right["t"] - 1e-9


def _heading_near(track: Sequence[Mapping[str, Any]], index: int) -> float | None:
    for offset in (0, -1, 1, -2, 2):
        position = index + offset
        if 0 <= position < len(track):
            heading = track[position].get("heading")
            if heading is not None:
                return float(heading)
    return None


def interp(track: Sequence[Mapping[str, Any]], t: float | None,
           floors: Sequence[Mapping[str, Any]]) -> dict[str, Any] | None:
    """Linear position at ``t``; never bridges beyond the track or across a gap."""
    if t is None or not track:
        return None
    times = [sample["t"] for sample in track]
    if t < times[0] or t > times[-1]:
        return None
    return _interp_inside(track, t, floors)


def interp_clamped(track: Sequence[Mapping[str, Any]], t: float | None,
                   floors: Sequence[Mapping[str, Any]], tolerance: float = 1.5
                   ) -> dict[str, Any] | None:
    """Position at ``t``, with a backward hold limited by ``tolerance``.

    Death packets can trail the last victim sample by a fraction of a second on
    this build.  A clamp inside that tolerance is honest for "where the body
    was"; it never bridges a real gap.
    """
    if t is None or not track:
        return None
    if track[0]["t"] <= t <= track[-1]["t"]:
        point = _interp_inside(track, t, floors)
        if point is not None:
            return point
        # A gap can hold a prior playback pose; a future pose is not evidence
        # for where the player was yet.
        times = [sample["t"] for sample in track]
        index = bisect.bisect_right(times, t)
        left = track[max(0, index - 1)]
        if index < len(track) and between_shells(left, track[index], t):
            return None
        if t - left["t"] <= tolerance:
            point = _interp_inside(track, left["t"], floors)
            if point is not None:
                point.update({"source": "held", "ageS": round(t - left["t"], 2)})
            return point
        return None
    if t > track[-1]["t"] and t - track[-1]["t"] <= tolerance:
        point = _interp_inside(track, track[-1]["t"], floors)
        if point is not None:
            point.update({"source": "held", "ageS": round(t - track[-1]["t"], 2)})
        return point
    return None


def _interp_inside(track: Sequence[Mapping[str, Any]], t: float,
                   floors: Sequence[Mapping[str, Any]]) -> dict[str, Any] | None:
    """Interpolate strictly inside one observed segment; a real gap stays null."""
    times = [sample["t"] for sample in track]
    index = bisect.bisect_right(times, t)
    if index <= 0:
        index = 1
    left, right = track[index - 1], track[index] if index < len(track) else track[-1]
    span = right["t"] - left["t"]
    if between_shells(left, right, t) or (span > MAX_GAP_SECONDS and left["t"] + 1e-9 < t < right["t"] - 1e-9):
        return None
    fraction = 0.0 if span <= 1e-9 else (t - left["t"]) / span
    x = left["x"] + (right["x"] - left["x"]) * fraction
    y = left["y"] + (right["y"] - left["y"]) * fraction
    z = left["z"] + (right["z"] - left["z"]) * fraction
    heading = left.get("heading")
    if heading is None:
        heading = right.get("heading")
    observed = abs(t - left["t"]) <= 1e-9 or abs(t - right["t"]) <= 1e-9
    return {
        "t": t, "x": x, "y": y, "z": z, "heading": heading,
        "floor": floor_for_z(z, floors),
        "interpolated": span > 1e-9 and not observed,
        "source": "observed" if observed else "interpolated",
        "ageS": 0.0,
    }


def horizontal_distance(a: Mapping[str, Any], b: Mapping[str, Any]) -> float:
    return math.hypot(float(a["x"]) - float(b["x"]), float(a["y"]) - float(b["y"]))


def distance_3d(a: Mapping[str, Any], b: Mapping[str, Any]) -> float:
    return math.sqrt(
        (float(a["x"]) - float(b["x"])) ** 2
        + (float(a["y"]) - float(b["y"])) ** 2
        + (float(a["z"]) - float(b["z"])) ** 2
    )


def phase_at(t: float | None, plant_t: float | None) -> str:
    if t is None:
        return "unknown"
    if t < PREP_SECONDS:
        return "prep"
    if plant_t is not None and t >= plant_t:
        return "postplant"
    return "action"


def phase_bounds(plant_t: float | None, duration: float) -> list[tuple[str, float, float]]:
    end = max(duration, PREP_SECONDS)
    action_end = plant_t if plant_t is not None and plant_t > PREP_SECONDS else end
    bounds = [("prep", 0.0, min(PREP_SECONDS, end)), ("action", PREP_SECONDS, action_end)]
    if plant_t is not None and plant_t < end:
        bounds.append(("postplant", plant_t, end))
    return [(name, start, stop) for name, start, stop in bounds if stop > start]


# ---------------------------------------------------------------------------
# Individual position


def floor_timeline(track: Sequence[Mapping[str, Any]],
                   floors: Sequence[Mapping[str, Any]]) -> list[dict[str, Any]]:
    """Observed floor intervals; a >1.5 s gap closes the interval."""
    runs: list[dict[str, Any]] = []
    current: dict[str, Any] | None = None

    def close() -> None:
        nonlocal current
        if current is not None and current["end"] > current["start"]:
            current["seconds"] = round(current["end"] - current["start"], 2)
            runs.append(current)
        current = None

    last_t: float | None = None
    for sample in track:
        floor = floor_for_z(sample["z"], floors)
        if last_t is not None and (sample["t"] - last_t > 1.5 or sample.get("newShell")):
            close()
        if floor is None:
            close()
            last_t = sample["t"]
            continue
        if current is None or current["floor"] != floor:
            close()
            current = {"floor": floor, "start": sample["t"], "end": sample["t"]}
        current["end"] = sample["t"]
        last_t = sample["t"]
    close()
    return runs


def floor_transitions(track: Sequence[Mapping[str, Any]],
                     floors: Sequence[Mapping[str, Any]]) -> list[dict[str, Any]]:
    """Observed floor changes with the time the new floor first appears.

    A run split by a gap is not a transition. Only a change from one observed
    floor to another observed floor is returned.
    """
    out: list[dict[str, Any]] = []
    for previous, current in zip(track, track[1:]):
        a, b = (floor_for_z(p["z"], floors) for p in (previous, current))
        if (current.get("newShell") or a is None or b is None or a == b
                or not 0 < current["t"] - previous["t"] <= 1.0):
            continue
        out.append({
            "from": a,
            "to": b,
            "t": round(current["t"], 2),
        })
    return out


def heatmap(track: Sequence[Mapping[str, Any]], floors: Sequence[Mapping[str, Any]],
            size: float = CELL_SIZE, *, plant_t: float | None = None,
            phase: str | None = None) -> list[dict[str, Any]]:
    """2 m occupancy cells per floor, with dwell estimated from sample spacing.

    ``phase`` restricts the cells to the part of each supported interval in
    one decoded phase. No dwell is assigned across a missing interval.
    """
    cells: dict[tuple[str, int, int], dict[str, Any]] = {}
    bounds = next(((start, stop) for name, start, stop in phase_bounds(plant_t, track[-1]["t"]) if name == phase), None) if track and phase else None
    for index, sample in enumerate(track):
        dt = (covered_interval(track[index - 1]["t"], sample["t"], bounds)
              if index and not sample.get("newShell") else 0.0)
        if phase is not None and (bounds is None or (not dt and phase_at(sample["t"], plant_t) != phase)):
            continue
        floor = floor_for_z(sample["z"], floors) or "Outside bands"
        cx, cy = cell_of(sample["x"], sample["y"], size)
        key = (floor, cx, cy)
        cell = cells.get(key)
        if cell is None:
            cell = {"floor": floor, "cx": cx, "cy": cy,
                    "x": round(cx * size + size / 2, 2), "y": round(cy * size + size / 2, 2),
                    "count": 0, "dwellS": 0.0}
            cells[key] = cell
        cell["count"] += 1
        cell["dwellS"] = round(cell["dwellS"] + dt, 2)
    return sorted(cells.values(), key=lambda item: (-item["count"], item["floor"], item["cx"], item["cy"]))


def covered_interval(a: float, b: float, bounds: tuple[float, float] | None = None) -> float:
    if not 0 < b - a <= 1.0:
        return 0.0
    return max(0.0, min(b, bounds[1]) - max(a, bounds[0])) if bounds else b - a


def track_metrics(track: Sequence[Mapping[str, Any]], floors: Sequence[Mapping[str, Any]],
                  plant_t: float | None, duration: float,
                  switches: Sequence[float] = ()) -> dict[str, Any]:
    samples = clean_track(track, switches)
    if not samples:
        return {
            "samples": 0, "firstT": None, "lastT": None,
            "distanceM": None, "distance2D": None, "stationaryS": None,
            "avgSpeed": None, "speedByPhase": {}, "floorTimeline": [],
            "floorTransitions": [], "heatmap": [],
            "heatmapsByPhase": {phase: [] for phase in HEATMAP_PHASES},
        }
    distance = 0.0
    distance_2d = 0.0
    stationary = 0.0
    covered_seconds = 0.0
    phase_distance = {name: 0.0 for name, _s, _e in phase_bounds(plant_t, duration)}
    phase_time = {name: 0.0 for name, _s, _e in phase_bounds(plant_t, duration)}
    for left, right in zip(samples, samples[1:]):
        dt = right["t"] - left["t"]
        if dt <= 0 or dt > 1.0 or right.get("newShell"):
            continue
        covered_seconds += dt
        step = distance_3d(left, right)
        distance += step
        distance_2d += horizontal_distance(left, right)
        speed = horizontal_distance(left, right) / dt
        if speed < STATIONARY_SPEED:
            stationary += dt
        mid = (left["t"] + right["t"]) / 2.0
        name = phase_at(mid, plant_t)
        if name in phase_distance:
            phase_distance[name] += step
            phase_time[name] += dt
    speed_by_phase = {}
    for name in phase_distance:
        seconds = phase_time[name]
        speed_by_phase[name] = {
            "distanceM": round(phase_distance[name], 2) if seconds > 0 else None,
            "seconds": round(seconds, 2),
            "avgSpeed": round(phase_distance[name] / seconds, 2) if seconds > 0 else None,
        }
    total_seconds = samples[-1]["t"] - samples[0]["t"]
    return {
        "samples": len(samples),
        "firstT": round(samples[0]["t"], 2),
        "lastT": round(samples[-1]["t"], 2),
        "distanceM": round(distance, 2) if covered_seconds > 0 else None,
        "distance2D": round(distance_2d, 2) if covered_seconds > 0 else None,
        "stationaryS": round(stationary, 2) if covered_seconds > 0 else None,
        "coveredSeconds": round(covered_seconds, 2),
        "avgSpeed": round(distance / covered_seconds, 2) if covered_seconds > 0 else None,
        "speedByPhase": speed_by_phase,
        "floorTimeline": floor_timeline(samples, floors),
        "floorTransitions": floor_transitions(samples, floors),
        "heatmap": heatmap(samples, floors),
        "heatmapsByPhase": {
            phase: heatmap(samples, floors, plant_t=plant_t, phase=phase)
            for phase in HEATMAP_PHASES
        },
    }
def speed_at(track: Sequence[Mapping[str, Any]], t: float | None, window: float = 0.4) -> float | None:
    if t is None or not math.isfinite(t) or len(track) < 2 or not track[0]["t"] <= t <= track[-1]["t"]:
        return None
    times = [sample["t"] for sample in track]
    right = bisect.bisect_right(times, t)
    right = min(right, len(track) - 1)
    left = right - 1
    left_sample = track[left]
    right_sample = track[right]
    dt = right_sample["t"] - left_sample["t"]
    if dt <= 0 or dt > window * 3 or right_sample.get("newShell"):
        return None
    return round(horizontal_distance(left_sample, right_sample) / dt, 2)


# ---------------------------------------------------------------------------
# Round roster and kill feed


def roster_of(round_record: Mapping[str, Any]) -> dict[str, dict[str, Any]]:
    roster: dict[str, dict[str, Any]] = {}
    for player in round_record.get("players") or []:
        name = player.get("name")
        if isinstance(name, str) and name not in roster:
            roster[name] = {
                "name": name,
                "team": player.get("team"),
                "side": player.get("side"),
                "operator": player.get("operator"),
            }
    return roster


def team_side(round_record: Mapping[str, Any], team: int) -> str | None:
    sides = round_record.get("sides") or {}
    side = sides.get(f"team{team}")
    if isinstance(side, str):
        return side
    for player in round_record.get("players") or []:
        if player.get("team") == team and isinstance(player.get("side"), str):
            return player.get("side")
    return None


def kill_list(round_record: Mapping[str, Any],
              roster: Mapping[str, Mapping[str, Any]]) -> list[dict[str, Any]]:
    kills = []
    for event in round_record.get("events") or []:
        if event.get("type") != "kill":
            continue
        killer, victim = event.get("killer"), event.get("victim")
        if killer not in roster or victim not in roster or killer == victim:
            continue
        t = _num(event.get("t"))
        if t is None:
            continue
        kills.append({
            "t": t,
            "clock": event.get("clock"),
            "phase": event.get("phase") or phase_at(t, None),
            "killer": killer,
            "victim": victim,
            "headshot": event.get("headshot"),
            "killerTeam": roster[killer]["team"],
            "victimTeam": roster[victim]["team"],
            "killerPos": event.get("killerPos"),
            **({"victimPos": event["victimPos"]} if "victimPos" in event else {}),
            "victimPosT": event.get("victimPosT"),
            "feedIndex": event.get("feedIndex"),
            "timestampSource": event.get("timestampSource"),
            "packetBracketed": event.get("packetBracketed"),
            "eventId": f"kill:{round(t, 3)}:{killer}:{victim}",
        })
    # Stable sort on time only: same-tick packets keep their feed order. Sorting
    # by name as a tiebreaker reversed the recorded order.
    kills.sort(key=lambda item: item["t"])
    return kills


def roster_deaths(round_record: Mapping[str, Any], roster: Mapping[str, Mapping[str, Any]]) -> dict[str, float | None]:
    """One death per roster member; untimed evidence applies only at round end."""
    deaths: dict[str, float | None] = {}
    for event in round_record.get("events") or []:
        kind = event.get("type")
        if kind not in ("kill", "death"):
            continue
        victim = event.get("victim") or (event.get("killer") if kind == "death" else None)
        if victim not in roster:
            continue
        t = _num(event.get("t"))
        prior = deaths.get(victim)
        if victim not in deaths or (t is not None and (prior is None or t < prior)):
            deaths[victim] = t
    return deaths


def opening_event(kills: Sequence[Mapping[str, Any]]) -> Mapping[str, Any] | None:
    enemy = [kill for kill in kills if kill["killerTeam"] != kill["victimTeam"]]
    return enemy[0] if enemy else None


# ---------------------------------------------------------------------------
# Health-derived evidence
#
# The replay decodes health snapshots but not down or revive events. These
# helpers only read recorded HP samples; they never invent a death, a reviver or
# a device. They are separate from the feed's kill/death counts.


def _health_samples(round_record: Mapping[str, Any], name: str) -> list[tuple[float, float]]:
    """Time-ordered (t, hp) readings for one player; onlyAt is not used here."""
    block = (round_record.get("health") or {}).get(name) or {}
    out: list[tuple[float, float]] = []
    for raw in block.get("samples") or []:
        if not isinstance(raw, Sequence) or isinstance(raw, (str, bytes)) or len(raw) < 2:
            continue
        t, hp = _num(raw[0]), _num(raw[1])
        if t is None or hp is None:
            continue
        out.append((t, hp))
    out.sort(key=lambda item: item[0])
    return out


def _health_sample_at(samples: Sequence[tuple[float, float]], t: float,
                      window: float) -> tuple[float, float] | None:
    """The recorded reading at the tick, within ``window``; never a held one."""
    best: tuple[float, tuple[float, float]] | None = None
    for sample in samples:
        age = abs(sample[0] - t)
        if age > window:
            continue
        if best is None or age < best[0]:
            best = (age, sample)
    return best[1] if best else None


def _health_previous(samples: Sequence[tuple[float, float]],
                     t: float) -> tuple[float, float] | None:
    previous = None
    for sample in samples:
        if sample[0] < t - 1e-9:
            previous = sample
        else:
            break
    return previous


def health_elimination_time(samples: Sequence[tuple[float, float]]) -> float | None:
    """First 0 HP reading of a trailing run with no later above-0 reading.

    A 0 HP reading followed by a revive is DBNO, never a death.
    """
    candidate = None
    later_positive = False
    for t, hp in reversed(samples):
        if hp > 0:
            later_positive = True
        elif not later_positive:
            candidate = t
    return candidate


def _trusted_event_time(event: Mapping[str, Any]) -> bool:
    return event.get("timestampSource") == "packet" and event.get("packetBracketed") is not False


def trusted_elimination_times(round_record: Mapping[str, Any],
                              roster: Mapping[str, Mapping[str, Any]]) -> dict[str, dict[str, Any]]:
    """Earliest trusted elimination per player, with the evidence behind it.

    A packet-time death/kill is an elimination. A terminal 0 HP run (no later
    above-0 reading) is only *out of the fight*; the replay decodes no death
    there, so the two bases are kept distinct. Packet evidence is preferred
    whenever it exists: an earlier zero-HP run cannot mask a later packet death.
    """
    event_times: dict[str, list[float]] = {}
    for event in round_record.get("events") or []:
        kind = event.get("type")
        if kind not in ("kill", "death") or not _trusted_event_time(event):
            continue
        victim = event.get("victim") or (event.get("killer") if kind == "death" else None)
        t = _num(event.get("t"))
        if victim in roster and t is not None:
            event_times.setdefault(victim, []).append(t)
    out: dict[str, dict[str, Any]] = {}
    for name in roster:
        event_t = min(event_times[name]) if event_times.get(name) else None
        health_t = health_elimination_time(_health_samples(round_record, name))
        if event_t is not None:
            out[name] = {"t": event_t, "basis": "death event"}
        elif health_t is not None:
            out[name] = {"t": health_t, "basis": "health 0 (no death event)"}
    return out


def posthumous_kills(kills: Sequence[Mapping[str, Any]], roster: Mapping[str, Mapping[str, Any]],
                     floors: Sequence[Mapping[str, Any]], eliminations: Mapping[str, Mapping[str, Any]],
                     plant_t: float | None = None) -> list[dict[str, Any]]:
    """Kills landed after the killer's own trusted elimination.

    The credited kill's own timestamp provenance travels with the record: a
    firm posthumous claim needs a packet-timed kill as well as a packet-timed
    elimination. An HP-only elimination never names a damage source.
    """
    out = []
    for kill in kills:
        killer = kill["killer"]
        record = eliminations.get(killer)
        if record is None:
            continue
        eliminated_t = record["t"]
        if kill["t"] <= eliminated_t + 1e-9:
            continue
        out.append({
            "t": round(kill["t"], 2),
            "clock": kill["clock"],
            "phase": kill["phase"],
            "killer": killer,
            "killerOperator": (roster.get(killer) or {}).get("operator"),
            "victim": kill["victim"],
            "eventId": kill.get("eventId"),
            "killerEliminatedT": round(eliminated_t, 2),
            "killerEliminatedClock": clock_label(eliminated_t, plant_t),
            "eliminationBasis": record["basis"],
            "killTimestampSource": kill.get("timestampSource"),
            "killPacketBracketed": kill.get("packetBracketed"),
            "killTimeTrusted": _trusted_event_time(kill),
            "delayS": round(kill["t"] - eliminated_t, 2),
            "source": ("device or other (weapon not decoded)"
                       if record["basis"] == "death event" else "damage source not decoded"),
            "distance": kill.get("distance"),
            "victimFloor": floor_for_z((kill.get("victimPos") or [None, None, None])[2], floors)
            if isinstance(kill.get("victimPos"), Sequence) and len(kill["victimPos"]) >= 3 else None,
        })
    return out


def spacing_gap_phrase(earlier: float, later: float) -> str:
    """Wording for two timestamps joined through two ±0.25 s windows.

    The join is not a same-tick match: each side is a separate health sample
    inside its own window, so the readings can be up to ~0.5 s apart. Only
    equal recorded timestamps justify "the same tick".
    """
    return "at the same recorded tick" if abs(earlier - later) <= 1e-9 else "within ~0.5 s"


def caught_together(round_record: Mapping[str, Any], floors: Sequence[Mapping[str, Any]],
                    roster: Mapping[str, Mapping[str, Any]], kills: Sequence[Mapping[str, Any]],
                    eliminations: Mapping[str, Mapping[str, Any]]) -> list[dict[str, Any]]:
    """Same-tick HP loss for a teammate near another teammate's death.

    Both thresholds are named heuristics. The HP loss is measured from the
    previous recorded reading, because the health track only samples changes.
    """
    tracks = {name: player_track(round_record, name) for name in roster}
    death_times: dict[str, float] = {name: t for name, t in roster_deaths(round_record, roster).items()
                                     if t is not None}
    for kill in kills:
        death_times.setdefault(kill["victim"], kill["t"])
    for name, record in eliminations.items():
        death_times.setdefault(name, record["t"])

    def alive_at(name: str, t: float) -> bool:
        death = death_times.get(name)
        return death is None or t < death - 1e-9

    out = []
    for kill in kills:
        victim = kill["victim"]
        victim_team = kill["victimTeam"]
        samples = _health_samples(round_record, victim)
        tick_sample = _health_sample_at(samples, kill["t"], CAUGHT_TOGETHER_WINDOW_S)
        tick = tick_sample[0] if tick_sample else kill["t"]
        # Compare geometry on the victim-pose axis; HP stays on its own axis.
        point, pose_time = _death_pose(kill, tracks.get(victim, []), floors)
        victim_floor = point.get("floor") if point is not None else None
        if point is None or victim_floor is None or pose_time is None:
            continue
        for name, player in roster.items():
            if player["team"] != victim_team or name == victim:
                continue
            if not alive_at(name, kill["t"]):
                continue
            other_samples = _health_samples(round_record, name)
            sample = _health_sample_at(other_samples, tick, CAUGHT_TOGETHER_WINDOW_S)
            if sample is None:
                continue
            previous = _health_previous(other_samples, sample[0])
            if previous is None:
                continue
            loss = previous[1] - sample[1]
            if loss < CAUGHT_TOGETHER_HP_LOSS:
                continue
            other = interp_clamped(tracks.get(name, []), pose_time, floors,
                                   tolerance=DEATH_POSITION_TOLERANCE)
            if other is None or other.get("floor") != victim_floor:
                continue
            distance = horizontal_distance(point, other)
            if distance is None or distance > CAUGHT_TOGETHER_DISTANCE_M:
                continue
            out.append({
                "t": round(kill["t"], 2),
                "tRaw": kill["t"],
                "clock": kill["clock"],
                "phase": kill["phase"],
                "tick": round(tick, 2),
                "spacingSampleT": pose_time,
                "teammateT": round(sample[0], 2),
                "teammateTRaw": sample[0],
                "victim": victim,
                "teammate": name,
                "killer": kill["killer"],
                "killerOperator": (roster.get(kill["killer"]) or {}).get("operator"),
                "eventId": kill.get("eventId"),
                "hpLoss": round(loss, 1),
                "previousHp": round(previous[1], 1),
                "teammateHp": round(sample[1], 1),
                "distance": round(distance, 2),
                "floor": victim_floor,
                "victimPoseSource": point.get("source"),
                "teammatePoseSource": other.get("source"),
            })
    return out


def feed_summary(round_record: Mapping[str, Any],
                 roster: Mapping[str, Mapping[str, Any]]) -> dict[str, Any]:
    """Feed-order kill/death counts, including untimed standalone deaths.

    Untimed events keep their feed index and clock label only. They are never
    given a round-local time, so they cannot move onto the elapsed-time axis or
    into a trade window that needs elapsed seconds.
    """
    kills = deaths = timed = 0
    untimed: list[dict[str, Any]] = []
    for position, event in enumerate(round_record.get("events") or []):
        kind = event.get("type")
        if kind not in ("kill", "death"):
            continue
        if kind == "kill":
            kills += 1
        else:
            deaths += 1
        t = _num(event.get("t"))
        if t is not None:
            timed += 1
            continue
        killer = event.get("killer") if kind == "kill" else None
        victim = event.get("victim") if kind == "kill" else event.get("victim") or event.get("killer")
        if victim is not None and victim not in roster:
            # A feed event for a player outside the decoded roster is still a
            # feed fact; keep the name as reported but do not link it.
            victim = victim
        untimed.append({
            "feedIndex": event.get("feedIndex"),
            "eventPosition": position,
            "kind": kind,
            "clock": event.get("clock"),
            "killer": killer,
            "victim": victim,
            "reason": "no verified round time",
        })
    return {
        "kills": kills,
        "deaths": deaths,
        "timed": timed,
        "untimed": len(untimed),
        "untimedRecords": untimed,
        "order": "decoded feed order",
    }


def analyze_trades(kills: Sequence[Mapping[str, Any]], roster: Mapping[str, Mapping[str, Any]], plant_t: float | None = None) -> dict:
    """A death is traded when a teammate kills the killer within 5 s."""
    per_player = {
        name: {"tradeKills": 0, "deathTrades": [], "untradedDeaths": [],
               "tradeDifferential": 0}
        for name in roster
    }
    used_avengers: set[int] = set()
    if all(type(kill.get("feedIndex")) is int for kill in kills):
        kills = sorted(kills, key=lambda kill: kill["feedIndex"])
    for index, kill in enumerate(kills):
        if kill["killerTeam"] == kill["victimTeam"]:
            continue
        victim_team = kill["victimTeam"]
        teammates = [
            name for name, player in roster.items()
            if player["team"] == victim_team and name != kill["victim"]
        ]
        avenger = None
        avenger_index = None
        for later_index in range(index + 1, len(kills)):
            later = kills[later_index]
            age = later["t"] - kill["t"]
            if age > TRADE_WINDOW:
                continue
            if age <= 0 or (type(later.get("feedIndex")) is int and type(kill.get("feedIndex")) is int and later["feedIndex"] <= kill["feedIndex"]):
                continue
            if later_index in used_avengers:
                continue
            if later["killer"] in teammates and later["victim"] == kill["killer"]:
                avenger = later
                avenger_index = later_index
                break
        record = {
            "t": round(kill["t"], 2),
            "clock": kill["clock"],
            "killer": kill["killer"],
            "victim": kill["victim"],
            "eventId": kill.get("eventId"),
            "replyWindowS": TRADE_WINDOW,
            "responseRule": "coaching",
            "avenger": avenger["killer"] if avenger else None,
            "tradedAt": round(avenger["t"], 2) if avenger else None,
            "tradedAtClock": clock_label(avenger["t"], plant_t) if avenger else None,
            "avengerEventId": avenger.get("eventId") if avenger else None,
            "replyAgeS": round(avenger["t"] - kill["t"], 2) if avenger else None,
        }
        if avenger is None:
            per_player[kill["victim"]]["untradedDeaths"].append(record)
        else:
            # One avenging kill can only trade one death. Without this guard,
            # D->A, D->B, C->D credited C with two trade kills.
            used_avengers.add(avenger_index)  # type: ignore[arg-type]
            per_player[kill["victim"]]["deathTrades"].append(record)
            per_player[avenger["killer"]]["tradeKills"] += 1
    for name, record in per_player.items():
        record["tradeDifferential"] = record["tradeKills"] - len(record["untradedDeaths"])
        record["tradedDeaths"] = len(record["deathTrades"])
        record["untraded"] = len(record["untradedDeaths"])
    return per_player


def analyze_multikills(kills: Sequence[Mapping[str, Any]], roster: Mapping[str, Mapping[str, Any]],
                       window: float = MULTIKILL_WINDOW) -> list[dict[str, Any]]:
    """Cluster one player's kills when each is within ``window`` of the previous."""
    by_player: dict[str, list[Mapping[str, Any]]] = {}
    for kill in kills:
        if kill["killerTeam"] == kill["victimTeam"]:
            continue
        by_player.setdefault(kill["killer"], []).append(kill)
    out = []
    for name, events in by_player.items():
        events = sorted(events, key=lambda item: item["t"])
        cluster: list[Mapping[str, Any]] = []
        for event in events:
            if cluster and event["t"] - cluster[-1]["t"] > window:
                if len(cluster) >= 2:
                    out.append(_multikill_record(name, cluster))
                cluster = []
            cluster.append(event)
        if len(cluster) >= 2:
            out.append(_multikill_record(name, cluster))
    out.sort(key=lambda item: (item["t"], item["player"]))
    return out


def _multikill_record(name: str, cluster: Sequence[Mapping[str, Any]]) -> dict[str, Any]:
    return {
        "player": name,
        "t": round(cluster[0]["t"], 2),
        "endT": round(cluster[-1]["t"], 2),
        "clock": cluster[0]["clock"],
        "count": len(cluster),
        "victims": [event["victim"] for event in cluster],
    }


def analyze_opening(kills: Sequence[Mapping[str, Any]]) -> dict[str, Any] | None:
    opening = opening_event(kills)
    if opening is None:
        return None
    return {
        "t": round(opening["t"], 2),
        "clock": opening["clock"],
        "killer": opening["killer"],
        "victim": opening["victim"],
        "killerTeam": opening["killerTeam"],
        "victimTeam": opening["victimTeam"],
        "headshot": opening["headshot"],
        "eventId": opening.get("eventId"),
    }


# ---------------------------------------------------------------------------
# Alive-count simulation: clutches and man advantage


def simulate_round(round_record: Mapping[str, Any], kills: Sequence[Mapping[str, Any]],
                   roster: Mapping[str, Mapping[str, Any]]) -> dict[str, Any]:
    duration = _num(round_record.get("durationSeconds")) or ROUND_SECONDS
    winner = round_record.get("winner") if round_record.get("winner") in (0, 1) else None
    plant_t = next((_num(event.get("t")) for event in round_record.get("events") or []
                    if event.get("type") == "plant"), None)
    alive = {0: set(), 1: set()}
    for name, player in roster.items():
        team = player["team"]
        if team in (0, 1):
            alive[team].add(name)
    open_clutches: dict[int, dict[str, Any]] = {}
    clutches: list[dict[str, Any]] = []
    man_advantage: dict[int, dict[str, Any]] = {}

    def close_clutch(team: int, end_t: float, won: bool | None, reason: str) -> None:
        clutch = open_clutches.pop(team, None)
        if clutch is None:
            return
        clutch["endT"] = round(end_t, 2)
        clutch["won"] = won
        clutch["outcome"] = ("won" if won is True else "lost" if won is False else "unknown")
        clutch["endReason"] = reason
        clutch["killsDuring"] = sum(
            1 for item in clutch.pop("killTimes", []) if clutch["t"] <= item <= end_t
        )
        clutches.append(clutch)

    for kill in kills:
        killer_team, victim_team = kill["killerTeam"], kill["victimTeam"]
        if kill["victim"] not in alive[victim_team]:
            continue
        # A teamkill still removes the victim from their own team. It is an
        # elimination like any other for both alive counts.
        alive[victim_team].discard(kill["victim"])

        for team in (0, 1):
            own, enemy = len(alive[team]), len(alive[1 - team])
            if own == 1 and enemy >= 1 and team not in open_clutches:
                sole = next(iter(alive[team]))
                open_clutches[team] = {
                    "player": sole,
                    "team": team,
                    "side": team_side(round_record, team),
                    "t": round(kill["t"], 2),
                    "clock": kill["clock"],
                    "startT": kill["t"],
                    "enemies": enemy,
                    "trigger": f"{kill['victim']} died",
                    "killTimes": [],
                }
            elif own == 0 and team in open_clutches:
                close_clutch(team, kill["t"], False, "clutch player eliminated")
        for team in (0, 1):
            clutch = open_clutches.get(team)
            if clutch and kill["killer"] == clutch["player"]:
                clutch["killTimes"].append(kill["t"])

        # Update BOTH teams after every elimination. The team holding the lead
        # is not always the killer's team (R5: the last kill made it 2v1 for
        # the defenders but the attacker was the killer).
        for team in (0, 1):
            own, enemy = len(alive[team]), len(alive[1 - team])
            if own <= enemy:
                continue
            state = {
                "t": round(kill["t"], 2),
                "clock": clock_label(kill["t"], plant_t),
                "score": f"{own}v{enemy}",
                "advantage": own - enemy,
                "playable": not (plant_t is not None and kill["t"] >= plant_t and enemy == 0),
            }
            # A post-plant 1v0 is a defuse race, not a playable man advantage.
            if not state["playable"]:
                continue
            record = man_advantage.get(team)
            if record is None:
                man_advantage[team] = {
                    "team": team,
                    "side": team_side(round_record, team),
                    "player": kill["killer"],
                    "first": dict(state),
                    "peak": dict(state),
                    "final": dict(state),
                }
            else:
                record["player"] = kill["killer"]
                if state["advantage"] > record["peak"]["advantage"]:
                    record["peak"] = dict(state)
                record["final"] = dict(state)

    recorded_deaths = roster_deaths(round_record, roster)
    for team, clutch in list(open_clutches.items()):
        if clutch["player"] in recorded_deaths and clutch["player"] in alive[team]:
            close_clutch(team, duration, None, "death recorded outside timed kill simulation")
            continue
        won = None if winner is None else winner == team
        close_clutch(team, duration, won, "round ended")

    for name in recorded_deaths:
        alive.get(roster[name]["team"], set()).discard(name)

    teams = []
    for team in (0, 1):
        advantage = man_advantage.get(team)
        converted = None if advantage is None or winner is None else winner == team
        teams.append({
            "team": team,
            "side": team_side(round_record, team),
            "aliveAtEnd": len(alive[team]),
            "manAdvantage": advantage,
            "converted": converted,
            "lostAdvantage": (advantage is not None and winner is not None and winner != team),
        })
    return {
        "winner": winner,
        "clutches": clutches,
        "teams": teams,
        "aliveAtEnd": {str(team): len(alive[team]) for team in (0, 1)},
    }


def _kost(round_record: Mapping[str, Any], roster: Mapping[str, Mapping[str, Any]],
          kills: Sequence[Mapping[str, Any]], trades: Mapping[str, Mapping[str, Any]],
          plant_events: Sequence[Mapping[str, Any]]) -> dict[str, dict[str, Any]]:
    out: dict[str, dict[str, Any]] = {}
    recorded_deaths = roster_deaths(round_record, roster)
    for name in roster:
        kill_credit = any(kill["killer"] == name and kill["killerTeam"] != kill["victimTeam"]
                          for kill in kills)
        objective = any(event.get("killer") == name for event in plant_events)
        survived = name not in recorded_deaths and not any(kill["victim"] == name for kill in kills)
        traded = trades[name]["tradedDeaths"] > 0
        # Plant attribution is unverified on this build: keep the reported
        # actor as provenance, but it never earns confirmed KOST by itself.
        confirmed = kill_credit or survived or traded
        out[name] = {
            "kill": kill_credit,
            "objective": objective,
            "objectiveVerified": False,
            "objectiveConfirmed": False,
            "objectiveNote": "Plant attribution is unverified on this build." if objective else None,
            "survived": survived,
            "traded": traded,
            "kost": confirmed,
            "kostConfirmed": confirmed,
            "kostWithUnverifiedObjective": confirmed or objective,
        }
    return out


# ---------------------------------------------------------------------------
# Team position and spacing


def alive_at(kills: Sequence[Mapping[str, Any]], roster: Mapping[str, Mapping[str, Any]],
             t: float) -> dict[str, bool]:
    dead = {kill["victim"] for kill in kills if kill["t"] <= t}
    return {name: name not in dead for name in roster}


def spacing_series(round_record: Mapping[str, Any], floors: Sequence[Mapping[str, Any]],
                   roster: Mapping[str, Mapping[str, Any]],
                   kills: Sequence[Mapping[str, Any]], step: float = 1.0) -> list[dict[str, Any]]:
    tracks = {
        name: player_track(round_record, name)
        for name in roster
    }
    starts = [track[0]["t"] for track in tracks.values() if track]
    ends = [track[-1]["t"] for track in tracks.values() if track]
    if not starts:
        return []
    start, end = max(0.0, min(starts)), max(starts)
    if ends:
        end = max(end, max(ends))
    count = int(math.floor((end - start) / step)) + 1
    if count > MAX_SPACING_SAMPLES:
        step = max(step, (end - start) / (MAX_SPACING_SAMPLES - 1))
        count = MAX_SPACING_SAMPLES
    series = []
    timed_deaths = roster_deaths(round_record, roster)
    for index in range(count):
        t = start + index * step
        alive = alive_at(kills, roster, t)
        for name, death in timed_deaths.items():
            if death is not None and death <= t:
                alive[name] = False
        teams = []
        for team in (0, 1):
            members = [name for name, player in roster.items()
                       if player["team"] == team and alive.get(name)]
            positions = []
            for name in members:
                point = interp(tracks[name], t, floors)
                if point is not None:
                    positions.append((name, point))
            entry: dict[str, Any] = {
                "team": team,
                "side": team_side(round_record, team),
                "count": len(positions),
                "rosterCount": len(members),
                "livingPlayers": sorted(members),
                "trackedCount": len(positions),
                "untracked": [name for name in members
                              if not any(name == item[0] for item in positions)],
                "centroid": None,
                "spread": None,
                "sameFloor": 0,
                "floor": None,
                "floorGroups": [],
                "minPair": None,
                "sameFloorMinPair": None,
                "crossFloorMinPair": None,
                "crossFloorPairs": 0,
            }
            if positions:
                cx = sum(point["x"] for _name, point in positions) / len(positions)
                cy = sum(point["y"] for _name, point in positions) / len(positions)
                spread = sum(horizontal_distance({"x": cx, "y": cy}, point)
                             for _name, point in positions) / len(positions)
                floors_here = [point["floor"] for _name, point in positions if point["floor"]]
                floor_counts: dict[str, int] = {}
                for floor in floors_here:
                    floor_counts[floor] = floor_counts.get(floor, 0) + 1
                dominant = max(floor_counts.items(), key=lambda item: (item[1], item[0]))[0] \
                    if floor_counts else None
                groups: dict[str, list[str]] = {}
                for name, point in positions:
                    if point["floor"]:
                        groups.setdefault(point["floor"], []).append(name)
                same_floor_distances: list[float] = []
                cross_floor_distances: list[float] = []
                all_distances: list[float] = []
                for i, a in enumerate(positions):
                    for b in positions[i + 1:]:
                        distance = horizontal_distance(a[1], b[1])
                        all_distances.append(distance)
                        if a[1]["floor"] is None or b[1]["floor"] is None:
                            continue
                        if a[1]["floor"] == b[1]["floor"]:
                            same_floor_distances.append(distance)
                        else:
                            cross_floor_distances.append(distance)
                entry.update({
                    "centroid": [round(cx, 2), round(cy, 2)],
                    "spread": round(spread, 2),
                    "sameFloor": floor_counts.get(dominant, 0) if dominant else 0,
                    "floor": dominant,
                    "floorGroups": [
                        {"floor": floor, "count": len(names), "names": sorted(names)}
                        for floor, names in sorted(groups.items())
                    ],
                    "minPair": round(min(all_distances), 2) if all_distances else None,
                    "sameFloorMinPair": (
                        round(min(same_floor_distances), 2) if same_floor_distances else None
                    ),
                    "crossFloorMinPair": (
                        round(min(cross_floor_distances), 2) if cross_floor_distances else None
                    ),
                    "crossFloorPairs": len(cross_floor_distances),
                })
            entry["coverage"] = (
                round(len(positions) / len(members), 3) if members else None
            )
            teams.append(entry)
        series.append({"t": round(t, 2), "teams": teams})
    return series


def spacing_changes(round_record: Mapping[str, Any], floors: Sequence[Mapping[str, Any]],
                    roster: Mapping[str, Mapping[str, Any]],
                    spacing: Sequence[Mapping[str, Any]],
                    plant_t: float | None = None,
                    limit: int = STORY_LIMIT) -> list[dict[str, Any]]:
    """Supported spread changes between consecutive one-second samples.

    A change is only reported between two measured team spreads no more than
    two samples apart. Missing intervals stay missing, so a break is never
    turned into a large change.
    """
    out: list[dict[str, Any]] = []
    for team in (0, 1):
        previous: dict[str, Any] | None = None
        for dot in spacing:
            entry = next((item for item in dot["teams"] if item["team"] == team), None)
            if entry is None or entry.get("spread") is None or entry.get("count", 0) < 2 or entry.get("count") != entry.get("rosterCount"):
                previous = None
                continue
            current = {"t": dot["t"], "spread": entry["spread"], "count": entry.get("count"),
                       "rosterCount": entry.get("rosterCount"), "livingPlayers": entry.get("livingPlayers")}
            if previous is not None and current["livingPlayers"] is not None and current["livingPlayers"] == previous["livingPlayers"]:
                gap = current["t"] - previous["t"]
                if 0 < gap <= 2.5 and current["t"] >= PREP_SECONDS:
                    delta = current["spread"] - previous["spread"]
                    if abs(delta) >= SPACING_CHANGE_MIN_M:
                        out.append({
                            "team": team,
                            "side": team_side(round_record, team),
                            "t": round(current["t"], 2),
                            "clock": clock_label(current["t"], plant_t),
                            "from": round(previous["spread"], 2),
                            "to": round(current["spread"], 2),
                            "delta": round(delta, 2),
                            "windowS": round(gap, 2),
                             "players": current["livingPlayers"],
                            "tracked": current.get("count"),
                            "rosterCount": current.get("rosterCount"),
                        })
            previous = current
    out.sort(key=lambda item: -abs(item["delta"]))
    return out[:limit]


def occupancy_breakdown(round_record: Mapping[str, Any], floors: Sequence[Mapping[str, Any]],
                        roster: Mapping[str, Mapping[str, Any]],
                        plant_t: float | None, duration: float) -> dict[str, Any]:
    """Team and player floor occupancy per phase, with explicit denominators.

    Dwell is the sum of covered sample intervals (``dt <= 1 s``) whose right
    sample carries the floor, clipped at each phase boundary. The denominator is the phase duration times the
    number of roster members, i.e. the maximum possible if every member were
    tracked for the whole phase. It is not an expected-position model.
    """
    deaths = roster_deaths(round_record, roster)
    tracks = {name: [row for row in player_track(round_record, name)
                     if deaths.get(name) is None or row["t"] <= deaths[name]] for name in roster}
    bounds = phase_bounds(plant_t, duration)
    team_denominator = {
        team: {
            phase: round(stop - start, 2) * max(
                1, sum(1 for player in roster.values() if player["team"] == team)
            )
            for phase, start, stop in bounds
        }
        for team in (0, 1)
    }
    def bucket() -> dict[str, Any]:
        return {"trackedSeconds": 0.0, "floors": {}}

    players: dict[str, dict[str, Any]] = {}
    teams: dict[int, dict[str, Any]] = {0: {}, 1: {}}
    for name, player in roster.items():
        player_phases: dict[str, Any] = {}
        for phase, start, stop in bounds:
            phase_seconds = stop - start
            buckets = bucket()
            previous: Mapping[str, Any] | None = None
            for sample in tracks[name]:
                if previous is not None:
                    dt = (0.0 if sample.get("newShell")
                          else covered_interval(previous["t"], sample["t"], (start, stop)))
                    if dt > 0:
                        floor = floor_for_z(sample["z"], floors)
                        buckets["trackedSeconds"] += dt
                        if floor is not None:
                            floor_entry = buckets["floors"].setdefault(
                                floor, {"seconds": 0.0, "samples": 0}
                            )
                            floor_entry["seconds"] += dt
                            floor_entry["samples"] += 1
                previous = sample
            tracked = round(buckets["trackedSeconds"], 2)
            floors_out = [
                {"floor": floor, "seconds": round(value["seconds"], 2),
                 "samples": value["samples"],
                 "share": round(value["seconds"] / tracked, 3) if tracked > 0 else None}
                for floor, value in sorted(buckets["floors"].items())
            ]
            player_phases[phase] = {
                "phaseSeconds": round(phase_seconds, 2),
                "trackedSeconds": tracked,
                "coverage": round(tracked / phase_seconds, 3) if phase_seconds > 0 else None,
                "floors": floors_out,
            }
            team = player["team"]
            if team in teams:
                team_bucket = teams[team].setdefault(phase, {
                    "phaseSeconds": round(phase_seconds, 2),
                    "trackedSeconds": 0.0,
                    "floors": {},
                    "trackedMembers": set(),
                })
                team_bucket["trackedSeconds"] += buckets["trackedSeconds"]
                for floor, value in buckets["floors"].items():
                    floor_entry = team_bucket["floors"].setdefault(
                        floor, {"seconds": 0.0, "samples": 0, "members": set()}
                    )
                    floor_entry["seconds"] += value["seconds"]
                    floor_entry["samples"] += value["samples"]
                    if value["seconds"] > 0:
                        floor_entry["members"].add(name)
                if buckets["trackedSeconds"] > 0:
                    team_bucket["trackedMembers"].add(name)
        players[name] = {
            "name": name,
            "team": player["team"],
            "side": player["side"],
            "phases": player_phases,
        }

    team_out = []
    for team in (0, 1):
        phases = {}
        for phase, _start, _stop in bounds:
            entry = teams[team].get(phase)
            if entry is None:
                continue
            tracked = round(entry["trackedSeconds"], 2)
            denominator = team_denominator[team][phase]
            floors_out = [
                {"floor": floor, "seconds": round(value["seconds"], 2),
                 "samples": value["samples"],
                 "share": round(value["seconds"] / tracked, 3) if tracked > 0 else None,
                 "members": sorted(value["members"])}
                for floor, value in sorted(entry["floors"].items())
            ]
            phases[phase] = {
                "phaseSeconds": entry["phaseSeconds"],
                "denominatorS": round(denominator, 2),
                "trackedSeconds": tracked,
                "coverage": round(tracked / denominator, 3) if denominator > 0 else None,
                "trackedMembers": sorted(entry["trackedMembers"]),
                "floors": floors_out,
            }
        team_out.append({
            "team": team,
            "side": team_side(round_record, team),
            "rosterCount": sum(1 for player in roster.values() if player["team"] == team),
            "phases": phases,
        })
    return {
        "source": "5 Hz native tracks, supported intervals clipped to phase boundaries",
        "denominator": "phase seconds x roster size (maximum if every member were tracked)",
        "phases": [{"name": phase, "start": round(start, 2), "end": round(stop, 2)}
                   for phase, start, stop in bounds],
        "teams": team_out,
        "players": players,
    }


def route_series(round_record: Mapping[str, Any], floors: Sequence[Mapping[str, Any]],
                 roster: Mapping[str, Mapping[str, Any]],
                 plant_t: float | None, duration: float,
                 step: float = ROUTE_STEP_SECONDS) -> dict[str, Any]:
    """Comparable route bins per player, sampled from the native tracks.

    A bin is emitted only when interpolation is strictly inside one observed
    segment. Missing bins are absent rather than filled, and an attacker's
    preparation window stays empty because those pawns are not replicated.
    """
    routes: dict[str, Any] = {}
    deaths = roster_deaths(round_record, roster)
    for name, player in roster.items():
        death = deaths.get(name)
        track = [row for row in player_track(round_record, name) if death is None or row["t"] <= death]
        if not track:
            continue
        bins = []
        t = 0.0
        while t <= max(duration, track[-1]["t"]) + 1e-9 and (death is None or t < death):
            point = interp(track, t, floors)
            if point is not None:
                bins.append({
                    "t": round(t, 2),
                    "phase": phase_at(t, plant_t),
                    "x": round(point["x"], 2),
                    "y": round(point["y"], 2),
                    "z": round(point["z"], 2),
                    "floor": point["floor"],
                    "source": point["source"],
                })
            t += step
        routes[name] = {
            "name": name,
            "team": player["team"],
            "side": player["side"],
            "stepSeconds": step,
            "bins": bins,
        }
    return routes


def round_story(findings: Sequence[Mapping[str, Any]],
                changes: Sequence[Mapping[str, Any]],
                limit: int = STORY_LIMIT) -> list[dict[str, Any]]:
    """Rank a short round story from supported spatial findings and spread changes.

    Only categories whose method uses decoded positions or the kill feed are
    eligible. A spread change is included as its own kind, never disguised as
    an event. The full feed is not replaced by this list.
    """
    spatial_categories = {
        "untraded_death", "trade", "isolated_death", "roam_death", "late_rotation",
        "killer_already_eliminated", "caught_together",
    }
    items: list[dict[str, Any]] = []
    for item in findings:
        if item.get("category") not in spatial_categories:
            continue
        items.append({
            "kind": "finding",
            "category": item.get("category"),
            "severity": item.get("severity"),
            "impact": item.get("impact", 0),
            "title": item.get("title"),
            "t": item.get("t"),
            "clock": item.get("clock"),
            "players": item.get("players", []),
            "evidence": item.get("evidence", {}),
            "jump": item.get("jump", {}),
        })
    for change in changes:
        items.append({
            "kind": "spacing",
            "category": "spacing_change",
            "severity": "info",
            "impact": int(abs(change.get("delta", 0)) * 8),
            "title": (
                f"Team {change['team']} ({change.get('side') or 'side unknown'}) spread "
                f"{'grew' if change['delta'] > 0 else 'shrank'} from "
                f"{change['from']} m to {change['to']} m in {change['windowS']} s"
            ),
            "t": change.get("t"),
            "clock": change.get("clock"),
            "players": change.get("players", []),
            "evidence": change,
            "jump": {
                "round": None,
                "t": change.get("t"),
                "clock": change.get("clock"),
                "players": change.get("players", []),
                "eventId": None,
                "floor": None,
            },
        })
    items.sort(key=lambda item: (-int(item.get("impact", 0)),
                                 item.get("t") if item.get("t") is not None else 0))
    return items[:limit]


def _event_point(value: Any, floors: Sequence[Mapping[str, Any]]) -> dict[str, Any] | None:
    """A replay pose associated with the event by the extractor."""
    if not isinstance(value, Sequence) or isinstance(value, (str, bytes)) or len(value) < 3:
        return None
    values = [_num(value[index]) for index in range(3)]
    if any(item is None for item in values):
        return None
    x, y, z = values
    return {
        "x": x, "y": y, "z": z, "floor": floor_for_z(z, floors),
        "source": "event", "ageS": None,
    }


def _death_pose(kill, track, floors, *, playback=None):
    """Return the victim position and its comparison time, if supported."""
    if "victimPos" not in kill:
        # Older payloads can omit the field. Only the legacy path can use a
        # held playback pose, compared at that pose's time.
        if playback is None:
            playback = interp_clamped(track, kill["t"], floors, tolerance=DEATH_POSITION_TOLERANCE)
        return playback, playback["t"] if playback is not None else None
    point = _event_point(kill["victimPos"], floors)
    at = _num(kill.get("victimPosT"))
    if point is None or at is None or not 0 <= at <= kill["t"]:
        return point, None
    point["ageS"] = round(kill["t"] - at, 3)
    return point, at


def _pose_unchanged_seconds(track: Sequence[Mapping[str, Any]], t: float,
                            threshold: float = 0.05) -> float | None:
    """How long the pose has been materially unchanged before ``t``.

    The decoder holds a stale pose between snapshot packets.  Reporting the
    length of that flat run is honest evidence that a death position is old,
    without pretending to know the exact packet that was dropped.
    """
    times = [sample["t"] for sample in track]
    index = bisect.bisect_right(times, t) - 1
    if index < 0:
        return None
    anchor = track[index]
    start = anchor
    cursor = index
    while cursor > 0:
        previous = track[cursor - 1]
        moved = math.hypot(previous["x"] - start["x"], previous["y"] - start["y"])
        if moved > threshold or abs(previous["z"] - start["z"]) > 0.25:
            break
        start = previous
        cursor -= 1
    return round(anchor["t"] - start["t"], 2)


def deaths_with_spacing(round_record: Mapping[str, Any], floors: Sequence[Mapping[str, Any]],
                        roster: Mapping[str, Mapping[str, Any]],
                        kills: Sequence[Mapping[str, Any]]) -> list[dict[str, Any]]:
    """Nearest *living* teammate at each death, split by floor.

    Dead teammates are excluded: a corpse can sit a few metres from the body
    without being able to trade.  The nearest living teammate overall and the
    nearest living teammate on the victim's floor are reported separately.  A
    missing victim position is ``unknown``, never ``isolated``.  Event-anchored
    poses are preferred; a held pose exposes its age.
    """
    tracks = {name: player_track(round_record, name) for name in roster}
    death_times: dict[str, float] = {name: t for name, t in roster_deaths(round_record, roster).items() if t is not None}
    for kill in kills:
        death_times.setdefault(kill["victim"], kill["t"])

    def alive_at(name: str, t: float) -> bool:
        death = death_times.get(name)
        return death is None or t < death - 1e-9

    out = []
    for kill in kills:
        victim = kill["victim"]
        victim_team = kill["victimTeam"]
        track_pose = interp_clamped(tracks.get(victim, []), kill["t"], floors,
                                    tolerance=DEATH_POSITION_TOLERANCE)
        point, pose_time = _death_pose(kill, tracks.get(victim, []), floors, playback=track_pose)
        victim_floor = point.get("floor") if point is not None else None
        nearest_name = None
        nearest_distance = None
        nearest_floor = None
        nearest_pose: Mapping[str, Any] | None = None
        same_name = None
        same_distance = None
        same_pose: Mapping[str, Any] | None = None
        for name, player in roster.items():
            if pose_time is None:
                break
            if player["team"] != victim_team or name == victim:
                continue
            if not alive_at(name, pose_time):
                continue
            other = interp_clamped(tracks.get(name, []), pose_time, floors,
                                   tolerance=DEATH_POSITION_TOLERANCE)
            if other is None:
                continue
            distance = horizontal_distance(point, other) if point is not None else None
            if distance is not None and (nearest_distance is None or distance < nearest_distance):
                nearest_name = name
                nearest_distance = distance
                nearest_floor = other["floor"]
                nearest_pose = other
            if victim_floor is not None and other["floor"] == victim_floor:
                if same_distance is None or distance is not None and distance < same_distance:
                    same_name = name
                    same_distance = distance
                    same_pose = other
        if point is None or victim_floor is None or same_distance is None:
            isolated: bool | None = None
            unknown_reason = (
                "victim position unavailable" if point is None or victim_floor is None
                else "victim position time unavailable" if pose_time is None
                else "no living same-floor teammate sample"
            )
        else:
            isolated = same_distance > ISOLATED_DISTANCE
            unknown_reason = None
        out.append({
            "t": round(kill["t"], 2),
            "clock": kill["clock"],
            "phase": kill["phase"],
            "killer": kill["killer"],
            "victim": victim,
            "victimTeam": victim_team,
            "eventId": kill.get("eventId"),
            "victimFloor": victim_floor,
            "position": _point(point),
            "victimPoseSource": (point or {}).get("source"),
            # Age at the feed event of the victim pose actually used for spacing.
            "victimPoseAgeS": (point or {}).get("ageS"),
            "spacingSampleT": pose_time,
            # Separately, the last playback sample age. It can be older than an
            # event anchor and must not be presented as the anchor's age.
            "victimTrackPoseAgeS": (track_pose or {}).get("ageS") if track_pose else None,
            "victimPoseUnchangedS": _pose_unchanged_seconds(tracks.get(victim, []), kill["t"]),
            "nearestTeammate": nearest_name,
            "nearestDistance": round(nearest_distance, 2) if nearest_distance is not None else None,
            "nearestFloor": nearest_floor,
            "nearestPoseSource": (nearest_pose or {}).get("source"),
            "nearestPoseAgeS": (nearest_pose or {}).get("ageS"),
            "nearestPoseUnchangedS": (
                _pose_unchanged_seconds(tracks.get(nearest_name, []), pose_time)
                if nearest_name else None
            ),
            "nearestSameFloorTeammate": same_name,
            "nearestSameFloorDistance": round(same_distance, 2) if same_distance is not None else None,
            "nearestSameFloorPoseAgeS": (same_pose or {}).get("ageS"),
            "sameFloor": same_distance is not None,
            "isolated": isolated,
            "unknownReason": unknown_reason,
        })
    return out


def _point(point: Mapping[str, Any] | None) -> dict[str, Any] | None:
    if point is None:
        return None
    out = {
        "x": round(float(point["x"]), 2),
        "y": round(float(point["y"]), 2),
        "z": round(float(point["z"]), 2),
        "floor": point.get("floor"),
    }
    if point.get("source") is not None:
        out["source"] = point["source"]
    if point.get("ageS") is not None:
        out["ageS"] = round(float(point["ageS"]), 2)
    return out


# ---------------------------------------------------------------------------
# Tempo and roam


def defender_prep(round_record: Mapping[str, Any], floors: Sequence[Mapping[str, Any]],
                  roster: Mapping[str, Mapping[str, Any]]) -> dict[str, Any]:
    cells: set[tuple[str, int, int]] = set()
    positions: list[dict[str, Any]] = []
    for player in roster.values():
        if player["side"] != "Defense":
            continue
        for sample in player_track(round_record, player["name"]):
            if sample["t"] > PREP_SECONDS:
                continue
            floor = floor_for_z(sample["z"], floors)
            if floor is None or floor == "Outside":
                continue
            cx, cy = cell_of(sample["x"], sample["y"])
            cells.add((floor, cx, cy))
            positions.append({"floor": floor, "x": sample["x"], "y": sample["y"], "z": sample["z"]})
    if not positions:
        return {"cells": cells, "positions": [], "siteFloor": None, "objective": None}
    floor_counts: dict[str, int] = {}
    for item in positions:
        floor_counts[item["floor"]] = floor_counts.get(item["floor"], 0) + 1
    site_floor = max(floor_counts.items(), key=lambda item: (item[1], item[0]))[0]
    site_positions = [item for item in positions if item["floor"] == site_floor]
    objective = {
        "x": sum(item["x"] for item in site_positions) / len(site_positions),
        "y": sum(item["y"] for item in site_positions) / len(site_positions),
        "z": sum(item["z"] for item in site_positions) / len(site_positions),
        "floor": site_floor,
    }
    return {"cells": cells, "positions": positions, "siteFloor": site_floor, "objective": objective}


def site_floor_names(round_record: Mapping[str, Any],
                     floors: Sequence[Mapping[str, Any]]) -> list[str]:
    """Floor names written in the round's site label (for example ``1F Kitchen``)."""
    site = str(round_record.get("site") or "")
    if not site:
        return []
    names = []
    for band in floors:
        name = band.get("name")
        if not isinstance(name, str) or name == "Outside":
            continue
        if re.search(rf"(?<![A-Za-z0-9]){re.escape(name)}(?![A-Za-z0-9])", site, re.I):
            names.append(name)
    return names


def setup_geometry(round_record: Mapping[str, Any], floors: Sequence[Mapping[str, Any]],
                   roster: Mapping[str, Mapping[str, Any]]) -> dict[str, Any]:
    """Defender preparation on the round's own site floor.

    The match-wide footprint is the building-entry base.  Pressure and roam need
    a per-site origin instead: the centroid of the defenders' own preparation
    samples on the floor named by this round's site.  The 2F match centroid
    cannot describe a 1F Kitchen setup.
    """
    prep = defender_prep(round_record, floors, roster)
    positions = prep["positions"]
    result = {
        "cells": prep["cells"], "positions": positions,
        "siteFloor": prep["siteFloor"], "objective": prep["objective"],
        "source": "round site" if prep["objective"] is not None else "unavailable",
    }
    if not positions:
        return result
    candidates = site_floor_names(round_record, floors)
    floor = None
    if candidates:
        counts: dict[str, int] = {}
        for item in positions:
            if item["floor"] in candidates:
                counts[item["floor"]] = counts.get(item["floor"], 0) + 1
        if counts:
            floor = max(counts.items(), key=lambda item: (item[1], item[0]))[0]
    if floor is None:
        site = str(round_record.get("site") or "")
        if candidates or re.search(r"(?<![A-Za-z0-9])(?:B|B[0-9]+|Basement|[0-9]+F)(?![A-Za-z0-9])", site, re.I):
            return {**result, "siteFloor": None, "objective": None, "source": "unavailable"}
        # No floor name in the label: the dominant prep floor is the only
        # observed proxy, and the payload says so through ``source``.
        floor = prep["siteFloor"] or "1F"
        result["source"] = "preparation floor (site label has no floor)"
    site_positions = [item for item in positions if item["floor"] == floor]
    if not site_positions:
        return result
    objective = {
        "x": sum(item["x"] for item in site_positions) / len(site_positions),
        "y": sum(item["y"] for item in site_positions) / len(site_positions),
        "z": sum(item["z"] for item in site_positions) / len(site_positions),
        "floor": floor,
    }
    result.update({"siteFloor": floor, "objective": objective})
    return result


def tempo_metrics(round_record: Mapping[str, Any], floors: Sequence[Mapping[str, Any]],
                  roster: Mapping[str, Mapping[str, Any]],
                  plant_t: float | None,
                  footprint_cells: set[tuple[str, int, int]] | None = None,
                  objective: Mapping[str, Any] | None = None,
                  footprint_source: str = "round") -> dict[str, Any]:
    """Attacker entry against one match-wide defender footprint.

    ``footprint_cells``/``objective`` are the match-level preparation footprint
    the native payload publishes.  Passing them keeps every round on the same
    documented base; the per-round preparation cells are only a fallback for
    direct unit calls.
    """
    prep = defender_prep(round_record, floors, roster)
    duration = _num(round_record.get("durationSeconds")) or ROUND_SECONDS
    if footprint_cells is None:
        footprint_cells = prep["cells"]
        footprint_source = "round"
    if objective is None and footprint_source == "round":
        objective = prep["objective"]
    attackers = [player for player in roster.values() if player["side"] == "Attack"]
    attacker_samples = 0
    for player in attackers:
        for sample in player_track(round_record, player["name"]):
            if sample["t"] >= PREP_SECONDS:
                attacker_samples += 1
    out: dict[str, Any] = {
        "siteFloor": (objective or {}).get("floor") or prep["siteFloor"],
        "objective": _point(objective),
        "footprintCells": len(footprint_cells),
        "footprintSource": footprint_source,
        "attackerSamples": attacker_samples,
        "entryT": None,
        "entryClock": None,
        "entryActionClock": None,
        "nearObjectiveT": None,
        "nearObjectiveClock": None,
        "plantT": round(plant_t, 2) if plant_t is not None else None,
        "plantClock": clock_label(plant_t, plant_t) if plant_t is not None else None,
        "verdict": "unavailable",
        "slow": None,
        "rushed": None,
        "firstEntryPlayer": None,
        "firstNearPlayer": None,
        "checkpointT": None,
        "coverageThroughCheckpoint": False,
        "attackerCoverageS": 0.0,
    }
    # A negative tempo verdict needs evidence through the checkpoint, not just
    # one stray sample.  Measure the longest continuously observed attacker
    # window in [prep, checkpoint]; a gap or a track that stops early is missing
    # coverage, not proof that nobody entered.
    effective_end = min(duration, plant_t if plant_t is not None else duration)
    checkpoint = min(effective_end, SLOW_ENTRY_ELAPSED)
    out["checkpointT"] = round(checkpoint, 2)
    if not attackers:
        return out
    window = max(0.0, checkpoint - PREP_SECONDS)
    best_coverage = 0.0
    covered_players = 0
    unclassified_through_checkpoint = False
    for player in attackers:
        samples = [
            sample for sample in player_track(round_record, player["name"])
            if PREP_SECONDS <= sample["t"] <= checkpoint
        ]
        if any(floor_for_z(sample["z"], floors) is None for sample in samples):
            unclassified_through_checkpoint = True
        run_start = samples[0]["t"] if samples else None
        for left, right in zip(samples, samples[1:]):
            dt = right["t"] - left["t"]
            if 0 < dt <= MAX_GAP_SECONDS:
                best_coverage = max(best_coverage, right["t"] - run_start)
            else:
                run_start = right["t"]
        if (window > 0 and len(samples) >= 2
                and samples[-1]["t"] >= checkpoint - MAX_GAP_SECONDS
                and samples[-1]["t"] - run_start >= window * 0.75):
            covered_players += 1
    out["attackerCoverageS"] = round(best_coverage, 2)
    # A team-wide statement needs coverage of the team, not just its best track.
    out["coverageThroughCheckpoint"] = (
        covered_players == len(attackers) and not unclassified_through_checkpoint
    )
    if not footprint_cells:
        # No observed defender-prep footprint means there is no "inside the
        # building" base to test entry against. A round that already ended
        # before the checkpoint is still reported as such.
        out["verdict"] = (
            "checkpoint not reached" if effective_end < SLOW_ENTRY_ELAPSED else "no footprint"
        )
        return out

    for player in attackers:
        for sample in player_track(round_record, player["name"]):
            if sample["t"] < PREP_SECONDS or (plant_t is not None and sample["t"] >= plant_t):
                continue
            floor = floor_for_z(sample["z"], floors)
            if floor is None or floor == "Outside":
                continue
            cx, cy = cell_of(sample["x"], sample["y"])
            if (floor, cx, cy) in footprint_cells:
                if out["entryT"] is None or sample["t"] < out["entryT"]:
                    out["entryT"] = round(sample["t"], 2)
                    out["firstEntryPlayer"] = player["name"]
                    break

    if objective is not None:
        for player in attackers:
            for sample in player_track(round_record, player["name"]):
                if sample["t"] < PREP_SECONDS or (plant_t is not None and sample["t"] >= plant_t):
                    continue
                if distance_3d(sample, objective) <= OBJECTIVE_RADIUS:
                    if out["nearObjectiveT"] is None or sample["t"] < out["nearObjectiveT"]:
                        out["nearObjectiveT"] = round(sample["t"], 2)
                        out["firstNearPlayer"] = player["name"]
                        break

    entry = out["entryT"]
    if entry is not None:
        out["entryClock"] = clock_label(entry, plant_t)
        out["entryActionClock"] = (
            round(max(0.0, ROUND_SECONDS - entry), 1) if entry >= PREP_SECONDS else None
        )
    if objective is not None and out["nearObjectiveT"] is not None:
        out["nearObjectiveClock"] = clock_label(out["nearObjectiveT"], plant_t)

    if attacker_samples == 0:
        out["slow"] = None
        out["rushed"] = None
        out["verdict"] = "no coverage"
    elif entry is None and effective_end < SLOW_ENTRY_ELAPSED:
        # The action phase ended before the 1:00 action checkpoint. There was no
        # checkpoint to miss, so this is not a slow-entry verdict.
        out["slow"] = None
        out["rushed"] = None
        out["verdict"] = "checkpoint not reached"
    elif (entry is None or entry > SLOW_ENTRY_ELAPSED) and not out["coverageThroughCheckpoint"]:
        # Attacker samples exist, but the track stops or gaps before the
        # checkpoint. Absence of an observed entry is missing evidence.
        out["slow"] = None
        out["rushed"] = None
        out["verdict"] = "coverage unavailable"
    elif entry is None:
        # Full observed coverage through the checkpoint with no footprint entry.
        out["slow"] = True
        out["rushed"] = False
        out["verdict"] = "slow"
    elif entry > SLOW_ENTRY_ELAPSED:
        out["slow"] = True
        out["rushed"] = False
        out["verdict"] = "slow"
    elif entry < RUSHED_ENTRY_ELAPSED:
        out["slow"] = False
        out["rushed"] = True
        out["verdict"] = "rushed"
    else:
        out["slow"] = False
        out["rushed"] = False
        out["verdict"] = "on pace"
    return out


def roam_metrics(round_record: Mapping[str, Any], floors: Sequence[Mapping[str, Any]],
                 roster: Mapping[str, Mapping[str, Any]],
                 kills: Sequence[Mapping[str, Any]], plant_t: float | None,
                 objective: Mapping[str, Any] | None) -> dict[str, Any]:
    defenders = [player for player in roster.values() if player["side"] == "Defense"]
    out: dict[str, Any] = {
        "objective": _point(objective),
        "defenders": [],
        "deaths": [],
        "lateRotations": [],
    }
    if objective is None:
        return out
    tracks = {player["name"]: player_track(round_record, player["name"])
              for player in defenders}
    death_times: dict[str, float] = {name: t for name, t in roster_deaths(round_record, roster).items() if t is not None}
    for kill in kills:
        death_times.setdefault(kill["victim"], kill["t"])
    for player in defenders:
        name = player["name"]
        maximum, maximum_t = 0.0, None
        for sample in tracks[name]:
            distance = horizontal_distance(sample, objective)
            if distance > maximum:
                maximum, maximum_t = distance, sample["t"]
        out["defenders"].append({
            "name": name,
            "maxDistance": round(maximum, 2),
            "maxDistanceT": round(maximum_t, 2) if maximum_t is not None else None,
            "maxDistanceClock": clock_label(maximum_t, plant_t) if maximum_t is not None else None,
            "floorTransitions": [
                {**transition, "clock": clock_label(transition["t"], plant_t)}
                for transition in floor_transitions(tracks[name], floors)
            ],
        })

    for kill in kills:
        if kill["victimTeam"] != _team_for_side(round_record, "Defense"):
            continue
        point = interp_clamped(tracks.get(kill["victim"], []), kill["t"], floors,
                               tolerance=DEATH_POSITION_TOLERANCE)
        if point is None:
            continue
        distance = horizontal_distance(point, objective)
        out["deaths"].append({
            "t": round(kill["t"], 2),
            "clock": kill["clock"],
            "player": kill["victim"],
            "killer": kill["killer"],
            "distance": round(distance, 2),
            "roamDeath": distance > ROAM_DISTANCE,
            "eventId": kill.get("eventId"),
            "position": _point(point),
            "floor": point.get("floor"),
            "objectiveFloor": objective.get("floor"),
        })

    on_site_deaths = [event for event in out["deaths"] if not event["roamDeath"]
                      and event["position"]["floor"] == objective.get("floor")]
    checkpoints: list[dict[str, Any]] = []
    if on_site_deaths:
        first = on_site_deaths[0]
        checkpoints.append({"t": first["t"], "clock": clock_label(first["t"], plant_t),
                            "reason": f"{first['player']} died near setup on its floor"})
    if plant_t is not None:
        checkpoints.append({"t": plant_t, "clock": clock_label(plant_t, plant_t),
                            "reason": "plant completed"})

    seen: set[tuple[str, float]] = set()
    for checkpoint in checkpoints:
        t = checkpoint["t"]
        for player in defenders:
            # A dead defender cannot rotate late.  Only a living player at the
            # checkpoint is a late rotation.
            death = death_times.get(player["name"])
            if death is not None and t >= death - 1e-9:
                continue
            point = interp(tracks[player["name"]], t, floors)
            if point is None:
                continue
            distance = horizontal_distance(point, objective)
            if distance <= ROAM_DISTANCE:
                continue
            key = (player["name"], round(t, 2))
            if key in seen:
                continue
            seen.add(key)
            support_name = None
            support_distance = None
            support_floor = None
            for other in defenders:
                if other["name"] == player["name"]:
                    continue
                other_death = death_times.get(other["name"])
                if other_death is not None and t >= other_death - 1e-9:
                    continue
                other_point = interp(tracks[other["name"]], t, floors)
                if other_point is None:
                    continue
                distance_to_other = horizontal_distance(point, other_point)
                if support_distance is None or distance_to_other < support_distance:
                    support_name = other["name"]
                    support_distance = distance_to_other
                    support_floor = other_point.get("floor")
            out["lateRotations"].append({
                "player": player["name"],
                "t": round(t, 2),
                "clock": checkpoint["clock"],
                "distance": round(distance, 2),
                "reason": checkpoint["reason"],
                "position": _point(point),
                "floor": point.get("floor"),
                "objectiveFloor": objective.get("floor"),
                "nearestSupport": support_name,
                "nearestSupportDistance": (
                    round(support_distance, 2) if support_distance is not None else None
                ),
                "nearestSupportFloor": support_floor,
                "supportSameFloor": (
                    support_floor == point.get("floor")
                    if support_floor is not None and point.get("floor") is not None else None
                ),
            })
    return out


def _team_for_side(round_record: Mapping[str, Any], side: str) -> int | None:
    for team in (0, 1):
        if team_side(round_record, team) == side:
            return team
    return None


# ---------------------------------------------------------------------------
# Operator picks


def _operator_key(name: str) -> str:
    import unicodedata
    return "".join(
        character for character in unicodedata.normalize("NFKD", name)
        if not unicodedata.combining(character)
    ).lower()


def operator_gaps(round_record: Mapping[str, Any],
                  roster: Mapping[str, Mapping[str, Any]]) -> list[dict[str, Any]]:
    out = []
    for team in (0, 1):
        side = team_side(round_record, team)
        checks = ROLE_CHECKS.get(side or "")
        if not checks:
            continue
        lineup = [player for player in roster.values() if player["team"] == team]
        gaps = []
        for role in checks:
            wanted = {_operator_key(operator) for operator in role["operators"]}
            picks = [player for player in lineup
                     if isinstance(player["operator"], str)
                     and _operator_key(player["operator"]) in wanted]
            if not picks:
                gaps.append({"role": role["name"], "question": role["question"],
                             "covered": False})
            else:
                gaps.append({
                    "role": role["name"],
                    "question": role["question"],
                    "covered": True,
                    "picks": [{"operator": player["operator"], "name": player["name"]}
                              for player in picks],
                })
        out.append({
            "team": team,
            "side": side,
            "lineup": [{"name": player["name"], "operator": player["operator"]}
                       for player in lineup],
            "roles": gaps,
            "uncovered": [gap["role"] for gap in gaps if not gap["covered"]],
        })
    return out


# ---------------------------------------------------------------------------
# Findings


def finding(category: str, round_number: int | None, t: float | None,
            clock: str | None, phase: str | None, players: Sequence[str],
            title: str, evidence: Mapping[str, Any],
            severity: str | None = None, why: str | None = None,
            subject: str | None = None, plant_t: float | None = None,
            thresholds: Mapping[str, Any] | None = None,
            event_id: str | None = None, floor: str | None = None) -> dict[str, Any]:
    impact = _IMPACT.get(category, 20)
    if severity is None:
        if category in _POSITIVE:
            severity = "positive"
        elif category in ("clutch_unknown", "no_coverage", "objective_unverified",
                          "checkpoint_not_reached"):
            severity = "info"
        elif impact >= 85:
            severity = "high"
        elif impact >= 65:
            severity = "medium"
        elif category == "operator_gap":
            severity = "info"
        else:
            severity = "low"
    # One clock for the HUD, cards, markers and jumps: the same phase-aware
    # label computed from the round-local time. The feed clock is provenance,
    # not a second display source (it rounded R1's post-plant death to 0:38).
    shown_clock = clock_label(t, plant_t) if t is not None else (clock or None)
    shown_phase = phase or phase_at(t, plant_t)
    return {
        "id": f"{category}:{round_number}:{t if t is not None else 'na'}:{'-'.join(players)}",
        "category": category,
        "severity": severity,
        "impact": impact,
        "title": title,
        "whyItMatters": why or WHY.get(category, "Review the evidence and decide whether it mattered."),
        "limit": (LIMIT_BY_CATEGORY.get(category)
                  or "Positions and kill-feed order only; line of sight and utility are not decoded."),
        "method": METHODS.get(category, "Deterministic pass over native tracks and the kill feed."),
        "round": round_number,
        "t": round(t, 2) if t is not None else None,
        "clock": shown_clock,
        "phase": shown_phase,
        "players": list(players),
        "subject": subject if subject is not None else (players[0] if players else None),
        "evidence": dict(evidence),
        "thresholds": dict(thresholds or {}),
        "jump": {
            "round": round_number,
            "t": round(t, 2) if t is not None else None,
            "clock": shown_clock,
            "players": list(players),
            "eventId": event_id,
            "floor": floor,
        },
    }


def _round_findings(round_number: int | None, roster: Mapping[str, Mapping[str, Any]],
                    kills: Sequence[Mapping[str, Any]], trades: Mapping[str, Mapping[str, Any]],
                    multikills: Sequence[Mapping[str, Any]], opening: Mapping[str, Any] | None,
                    clutches: Sequence[Mapping[str, Any]], simulation: Mapping[str, Any],
                    deaths_spacing: Sequence[Mapping[str, Any]], tempo: Mapping[str, Any],
                    roam: Mapping[str, Any],
                    operator_gaps_list: Sequence[Mapping[str, Any]],
                    posthumous: Sequence[Mapping[str, Any]] = (),
                    caught: Sequence[Mapping[str, Any]] = (),
                    ammo_by_feed: Mapping[int, Mapping[str, Any]] | None = None,
                    plant_t: float | None = None) -> list[dict[str, Any]]:
    findings: list[dict[str, Any]] = []
    opening_victim = opening["victim"] if opening else None
    opening_killer = opening["killer"] if opening else None

    trade_by_death: dict[tuple[str, float], Mapping[str, Any]] = {}
    for record in trades.values():
        for death in record["deathTrades"]:
            trade_by_death[(death["victim"], round(death["t"], 2))] = {
                "traded": True, "avenger": death["avenger"], "tradedAt": death["tradedAt"],
            }
        for death in record["untradedDeaths"]:
            trade_by_death[(death["victim"], round(death["t"], 2))] = {
                "traded": False, "avenger": None, "tradedAt": None,
            }
    # A firm posthumous claim needs both times packet-timed: the killer's
    # elimination and the credited kill. An HP-only terminal run or a feed-clock
    # kill is hedged wording, not proof, so it does not suppress a possible
    # gunfight or attach a firm posthumous context.
    posthumous_by_death = {(item["victim"], round(item["t"], 2)): item for item in posthumous
                           if item["eliminationBasis"] == "death event" and item.get("killTimeTrusted")}

    if opening is not None:
        findings.append(finding(
            "opening_death", round_number, opening["t"], opening["clock"], None,
            [opening["victim"], opening["killer"]],
            f"{opening['victim']} opened the round by dying to {opening['killer']}",
            {"killer": opening["killer"], "victim": opening["victim"],
             "headshot": opening["headshot"], "killerTeam": opening["killerTeam"]},
            subject=opening["victim"], plant_t=plant_t,
            event_id=opening.get("eventId"),
        ))
        findings.append(finding(
            "opening_pick", round_number, opening["t"], opening["clock"], None,
            [opening["killer"], opening["victim"]],
            f"{opening['killer']} secured the opening kill on {opening['victim']}",
            {"killer": opening["killer"], "victim": opening["victim"],
             "headshot": opening["headshot"]},
            subject=opening["killer"], plant_t=plant_t,
            event_id=opening.get("eventId"),
        ))

    for record in trades.values():
        for death in record["untradedDeaths"]:
            if death["victim"] == opening_victim and death["t"] == (opening["t"] if opening else None):
                continue
            if (death["victim"], round(death["t"], 2)) in posthumous_by_death:
                # Reported by killer_already_eliminated instead. Counting it as
                # an untraded duel would imply a gunfight that never happened.
                continue
            findings.append(finding(
                "untraded_death", round_number, death["t"], death["clock"], None,
                [death["victim"], death["killer"]],
                f"{death['victim']} died untraded to {death['killer']}",
                {"killer": death["killer"], "victim": death["victim"],
                 "tradeWindowS": TRADE_WINDOW},
                subject=death["victim"], plant_t=plant_t,
                thresholds={"tradeWindowS": TRADE_WINDOW},
                event_id=death.get("eventId"),
            ))
        for death in record["deathTrades"]:
            findings.append(finding(
                "trade", round_number, death["t"], death["clock"], None,
                [death["victim"], death["avenger"], death["killer"]],
                f"{death['avenger']} traded {death['victim']}'s death within "
                f"{round((death['tradedAt'] or death['t']) - death['t'], 2)} s",
                {"killer": death["killer"], "victim": death["victim"],
                 "avenger": death["avenger"], "tradedAt": death["tradedAt"],
                 "tradeWindowS": TRADE_WINDOW},
                severity="positive", subject=death["avenger"], plant_t=plant_t,
                thresholds={"tradeWindowS": TRADE_WINDOW},
                event_id=death.get("eventId"),
            ))

    for item in posthumous:
        operator = item.get("killerOperator") or "operator unknown"
        basis_note = ("eliminated" if item["eliminationBasis"] == "death event"
                      else "out of the fight at 0 HP")
        if item["eliminationBasis"] == "death event" and item.get("killTimeTrusted"):
            title_tail = "a posthumous kill, not a gunfight"
            why = (
                f"The credited killer, {item['killer']}, has a packet-timed elimination at "
                f"{item['killerEliminatedClock']}, {item['delayS']} s before {item['victim']} died. "
                "No gunfight was possible. The replay decodes no damage source (possibly a trap or "
                "device)."
            )
        elif item["eliminationBasis"] == "death event":
            title_tail = "a possible posthumous kill, not a decoded gunfight"
            why = (
                f"The credited killer, {item['killer']}, has a packet-timed elimination at "
                f"{item['killerEliminatedClock']}, {item['delayS']} s before {item['victim']} died. "
                "The credited kill's own time is not packet-timed, so this is not proof of a "
                "posthumous kill. The replay decodes no damage source (possibly a trap or device)."
            )
        else:
            title_tail = "a possible posthumous or device kill, not a decoded gunfight"
            why = (
                f"The credited killer, {item['killer']}, has a terminal 0 HP reading at "
                f"{item['killerEliminatedClock']} with no later above-0 reading, {item['delayS']} s before "
                f"{item['victim']} died. That is not a decoded death, so this is not proof of a posthumous "
                "kill. The replay decodes no damage source (possibly a trap or device)."
            )
        findings.append(finding(
            "killer_already_eliminated", round_number, item["t"], item["clock"], None,
            [item["victim"], item["killer"]],
            f"{item['victim']} died to {item['killer']} ({operator}), who was "
            f"{basis_note} at {item['killerEliminatedClock']} - {title_tail}",
            {"killer": item["killer"], "killerOperator": item.get("killerOperator"),
             "victim": item["victim"], "killerEliminatedT": item["killerEliminatedT"],
             "killerEliminatedClock": item["killerEliminatedClock"],
             "eliminationBasis": item["eliminationBasis"], "killTimeTrusted": item.get("killTimeTrusted", False),
             "killTimestampSource": item.get("killTimestampSource"), "delayS": item["delayS"],
             "source": item["source"], "distance": item.get("distance"),
             "deviceKind": None, "triggerActor": None},
            why=why,
            subject=item["victim"], plant_t=plant_t,
            event_id=item.get("eventId"), floor=item.get("victimFloor"),
            thresholds={"posthumousAfterS": 0.0},
        ))

    for item in caught:
        timing = spacing_gap_phrase(item.get("tRaw", item["t"]), item.get("teammateTRaw", item["teammateT"]))
        context = posthumous_by_death.get((item["victim"], round(item["t"], 2)))
        if context is not None:
            basis = ("packet-timed elimination" if context.get("eliminationBasis") == "death event"
                     else "terminal 0 HP reading with no later recovery")
            claim = ("so no gunfight was possible" if context.get("eliminationBasis") == "death event"
                     else "so the replay decodes no gunfight for that death")
            detail = (
                f"{context['killer']} ({context.get('killerOperator') or 'operator unknown'}) had a {basis} at "
                f"{context['killerEliminatedClock']}, {context['delayS']} s before the kill, {claim}. "
                "The damage source is not decoded (possibly a trap or device). "
                f"{item['teammate']} lost {item['hpLoss']} HP {timing}, {item['distance']} m away on "
                f"{item['floor']}: the pair was stacked close enough to be caught together. Keep more spacing when "
                "clearing defender-held areas."
            )
        else:
            detail = (
                f"{item['victim']} died while {item['teammate']} lost {item['hpLoss']} HP {timing}, "
                f"{item['distance']} m away on {item['floor']}: the pair was stacked close enough to be caught "
                "together. Keep more spacing when clearing defender-held areas."
            )
        findings.append(finding(
            "caught_together", round_number, item["t"], item["clock"], None,
            [item["victim"], item["teammate"], item["killer"]],
            f"{item['victim']} and {item['teammate']} were caught together: {item['teammate']} lost "
            f"{item['hpLoss']} HP {timing}, {item['distance']} m away on {item['floor']}",
            {"victim": item["victim"], "teammate": item["teammate"], "killer": item["killer"],
             "killerOperator": item.get("killerOperator"), "tick": item["tick"],
             "teammateT": item["teammateT"],
             "hpLoss": item["hpLoss"], "previousHp": item["previousHp"], "teammateHp": item["teammateHp"],
             "distanceM": item["distance"], "floor": item["floor"],
             "spacingSampleT": item.get("spacingSampleT"),
             "victimPoseSource": item.get("victimPoseSource"),
             "teammatePoseSource": item.get("teammatePoseSource"),
             "posthumous": context is not None,
             "posthumousContext": ({key: context.get(key) for key in
                                    ("killer", "killerEliminatedT", "killerEliminatedClock", "eliminationBasis",
                                     "delayS", "source")}
                                   if context is not None else None)},
            why=detail, subject="", plant_t=plant_t,
            event_id=item.get("eventId"), floor=item.get("floor"),
            thresholds={"hpLoss": CAUGHT_TOGETHER_HP_LOSS, "distanceM": CAUGHT_TOGETHER_DISTANCE_M,
                        "tickWindowS": CAUGHT_TOGETHER_WINDOW_S},
        ))

    for item in multikills:
        findings.append(finding(
            "multikill", round_number, item["t"], item["clock"], None,
            [item["player"], *item["victims"]],
            f"{item['player']} got a {item['count']}k in {round(item['endT'] - item['t'], 2)} s",
            {"count": item["count"], "victims": item["victims"],
             "windowS": MULTIKILL_WINDOW},
            severity="positive", subject=item["player"], plant_t=plant_t,
            thresholds={"windowS": MULTIKILL_WINDOW},
        ))

    for clutch in clutches:
        if clutch["won"] is True:
            category = "clutch_win"
        elif clutch["won"] is False:
            category = "clutch_loss"
        else:
            category = "clutch_unknown"
        findings.append(finding(
            category, round_number, clutch["t"], clutch["clock"], None,
            [clutch["player"]],
            f"{clutch['player']} played a 1v{clutch['enemies']} and "
            f"{'won' if clutch['won'] is True else 'lost' if clutch['won'] is False else 'finished with an unverified outcome'}",
            {"enemies": clutch["enemies"], "endT": clutch["endT"],
             "killsDuring": clutch.get("killsDuring", 0), "endReason": clutch["endReason"]},
            subject=clutch["player"], plant_t=plant_t,
        ))

    for team in simulation.get("teams", []):
        advantage = team.get("manAdvantage")
        members = [name for name, player in roster.items() if player["team"] == team["team"]]
        if not advantage:
            continue
        first = advantage["first"]
        first_clock = clock_label(first["t"], plant_t)
        peak = advantage["peak"]
        final = advantage["final"]
        evidence = {
            "first": {**first, "clock": first_clock},
            "peak": {**peak, "clock": clock_label(peak["t"], plant_t)},
            "final": {**final, "clock": clock_label(final["t"], plant_t)},
            "team": team["team"],
        }
        if team.get("lostAdvantage"):
            findings.append(finding(
                "man_advantage_lost", round_number, first["t"], first["clock"], None,
                members or [advantage["player"]],
                f"Team {team['team']} ({team['side']}) lost after reaching "
                f"{first['score']} at {first_clock} (peak {peak['score']})",
                evidence, subject="", plant_t=plant_t,
                thresholds={"peakAdvantage": peak["advantage"]},
            ))
        elif team.get("converted"):
            findings.append(finding(
                "man_advantage_converted", round_number, first["t"], first["clock"], None,
                members or [advantage["player"]],
                f"Team {team['team']} ({team['side']}) converted {first['score']} at "
                f"{first_clock} on the round clock (peak {peak['score']})",
                evidence, severity="positive", subject="", plant_t=plant_t,
                thresholds={"peakAdvantage": peak["advantage"]},
            ))

    for death in deaths_spacing:
        if death["isolated"] is not True:
            continue
        trade_fact = trade_by_death.get((death["victim"], round(death["t"], 2)))
        traded = bool(trade_fact and trade_fact.get("traded"))
        same_name = death.get("nearestSameFloorTeammate")
        same_distance = death.get("nearestSameFloorDistance")
        same_floor = death.get("victimFloor") or "unknown floor"
        overall = (f"{death['nearestTeammate']} on {death.get('nearestFloor') or 'an unknown floor'} "
                   f"{death['nearestDistance']} m away"
                   if death.get("nearestTeammate") and death.get("nearestDistance") is not None
                   else "no living teammate sample")
        same_text = (f"{same_distance} m from the nearest living {same_floor} teammate"
                     f" ({same_name})" if same_distance is not None and same_name
                     else f"no living {same_floor} teammate sample")
        involved = [death["victim"], death["killer"]]
        for name in (same_name, death.get("nearestTeammate")):
            if name and name not in involved:
                involved.append(name)
        findings.append(finding(
            "isolated_death", round_number, death["t"], death["clock"], None,
            involved,
            f"{death['victim']} died on {same_floor}: {same_text}; "
            f"nearest living teammate overall was {overall}"
            + ("; traded within 5 s" if traded else "; no trade within 5 s"),
            {"killer": death["killer"],
             "victimFloor": death.get("victimFloor"),
             "victimPoseSource": death.get("victimPoseSource"),
             "victimPoseAgeS": death.get("victimPoseAgeS"),
             "spacingSampleT": death.get("spacingSampleT"),
             "victimTrackPoseAgeS": death.get("victimTrackPoseAgeS"),
             "victimPoseUnchangedS": death.get("victimPoseUnchangedS"),
             "nearestSameFloorTeammate": same_name,
             "nearestSameFloorDistance": same_distance,
             "nearestSameFloorFloor": death.get("victimFloor"),
             "nearestSameFloorPoseAgeS": death.get("nearestSameFloorPoseAgeS"),
             "nearestTeammate": death["nearestTeammate"],
             "nearestDistance": death["nearestDistance"],
             "nearestFloor": death.get("nearestFloor"),
             "nearestPoseSource": death.get("nearestPoseSource"),
             "nearestPoseAgeS": death.get("nearestPoseAgeS"),
             "nearestPoseUnchangedS": death.get("nearestPoseUnchangedS"),
             "tradeWindowS": TRADE_WINDOW,
             "traded": traded,
             "avengedBy": (trade_fact or {}).get("avenger"),
             "tradedAt": (trade_fact or {}).get("tradedAt")},
            subject=death["victim"], plant_t=plant_t,
            thresholds={"isolatedDistanceM": ISOLATED_DISTANCE, "tradeWindowS": TRADE_WINDOW},
            event_id=death.get("eventId"), floor=death.get("victimFloor"),
        ))

    for death in roam.get("deaths", []):
        if not death["roamDeath"]:
            continue
        setup_floor = death.get("objectiveFloor")
        victim_floor = death.get("floor")
        floor_note = (
            f" (victim on {victim_floor}; setup centroid on {setup_floor})"
            if setup_floor and victim_floor and victim_floor != setup_floor else ""
        )
        findings.append(finding(
            "roam_death", round_number, death["t"], death["clock"], None,
            [death["player"], death["killer"]],
            f"{death['player']} died {death['distance']} m horizontally from the inferred "
            f"{setup_floor or 'site'} setup centroid{floor_note}",
            {"distance": death["distance"], "killer": death["killer"],
             "victimFloor": victim_floor, "objectiveFloor": setup_floor,
             "roamDistanceM": ROAM_DISTANCE},
            subject=death["player"], plant_t=plant_t,
            thresholds={"roamDistanceM": ROAM_DISTANCE},
            event_id=death.get("eventId"), floor=victim_floor,
        ))

    for rotation in roam.get("lateRotations", []):
        setup_floor = rotation.get("objectiveFloor")
        player_floor = rotation.get("floor")
        floor_note = (
            f" on {player_floor}" if player_floor and setup_floor and player_floor != setup_floor else ""
        )
        findings.append(finding(
            "late_rotation", round_number, rotation["t"], rotation["clock"], None,
            [rotation["player"]],
            f"At the {rotation['clock'] or 'checkpoint'} checkpoint ({rotation['reason']}), "
            f"{rotation['player']} was {rotation['distance']} m horizontally from the "
            f"{setup_floor or 'site'} setup centroid{floor_note} "
            "(position at the checkpoint, not an arrival claim)",
            {"distance": rotation["distance"], "reason": rotation["reason"],
             "playerFloor": player_floor, "objectiveFloor": setup_floor,
             "roamDistanceM": ROAM_DISTANCE},
            subject=rotation["player"], plant_t=plant_t,
            thresholds={"roamDistanceM": ROAM_DISTANCE},
            floor=player_floor,
        ))

    attackers = [name for name, player in roster.items() if player["side"] == "Attack"]
    tempo_players = attackers or ([tempo["firstEntryPlayer"]] if tempo.get("firstEntryPlayer") else [])
    if tempo.get("verdict") == "slow":
        entry_t = tempo.get("entryT")
        shown_t = entry_t if entry_t is not None else tempo.get("checkpointT")
        title = (f"First sampled attacker entry at {tempo.get('entryClock')} "
                 f"(after the 1:00 action checkpoint)" if entry_t is not None
                 else "No attacker entered the observed footprint before the 1:00 action checkpoint")
        findings.append(finding(
            "slow_entry", round_number, shown_t, tempo.get("entryClock"), "action",
            tempo_players,
            title,
            {"entryT": entry_t, "entryClock": tempo.get("entryClock"),
             "objective": tempo.get("objective"),
             "footprintSource": tempo.get("footprintSource"),
             "attackerCoverageS": tempo.get("attackerCoverageS"),
             "coverageThroughCheckpoint": tempo.get("coverageThroughCheckpoint"),
             "slowAfterElapsedS": SLOW_ENTRY_ELAPSED},
            subject="", plant_t=plant_t,
            thresholds={"slowAfterElapsedS": SLOW_ENTRY_ELAPSED,
                        "rushedBeforeElapsedS": RUSHED_ENTRY_ELAPSED},
        ))
    elif tempo.get("verdict") == "rushed":
        findings.append(finding(
            "rushed_entry", round_number, tempo.get("entryT"), tempo.get("entryClock"), "action",
            tempo_players,
            f"First attacker entry at {tempo.get('entryClock')} (before the 2:30 checkpoint)",
            {"entryT": tempo.get("entryT"), "entryClock": tempo.get("entryClock"),
             "footprintSource": tempo.get("footprintSource")},
            subject="", plant_t=plant_t,
            thresholds={"rushedBeforeElapsedS": RUSHED_ENTRY_ELAPSED},
        ))
    elif tempo.get("verdict") == "checkpoint not reached":
        findings.append(finding(
            "checkpoint_not_reached", round_number, None, None, "action",
            tempo_players,
            "The action phase ended before the 1:00 entry checkpoint",
            {"entryT": tempo.get("entryT"),
             "slowAfterElapsedS": SLOW_ENTRY_ELAPSED,
             "footprintSource": tempo.get("footprintSource")},
            subject="", plant_t=plant_t,
            thresholds={"slowAfterElapsedS": SLOW_ENTRY_ELAPSED},
        ))
    elif tempo.get("verdict") in ("no coverage", "coverage unavailable"):
        missing = tempo.get("verdict") == "no coverage"
        findings.append(finding(
            "no_coverage", round_number, None, None, None,
            tempo_players,
            ("Attacker coverage is missing after preparation"
             if missing else
             "Attacker coverage ends or gaps before the 1:00 checkpoint, so tempo is not assessed"),
            {"attackerSamples": tempo.get("attackerSamples", 0),
             "attackerCoverageS": tempo.get("attackerCoverageS"),
             "coverageThroughCheckpoint": tempo.get("coverageThroughCheckpoint"),
             "checkpointT": tempo.get("checkpointT"),
             "footprintSource": tempo.get("footprintSource")},
            subject="", plant_t=plant_t,
        ))

    for team_gap in operator_gaps_list:
        if not team_gap["uncovered"]:
            continue
        findings.append(finding(
            "operator_gap", round_number, None, None, "prep",
            [player["name"] for player in team_gap["lineup"]],
            f"Team {team_gap['team']} ({team_gap['side']}) has no listed pick for "
            f"{', '.join(team_gap['uncovered'])}",
            {"uncovered": team_gap["uncovered"], "side": team_gap["side"]},
            subject="", plant_t=plant_t,
        ))

    # Ammunition is only reported when the recorded counter and its inferred
    # owner are both available for the victim. A low magazine or a reload
    # completing just after the death is the conservative review cue.
    for kill in kills:
        summary = (ammo_by_feed or {}).get(kill.get("feedIndex"))
        if not summary or not summary.get("victimKnown"):
            continue
        if (summary.get("timeBasis") != "packet_bracketed"
                or not summary.get("victimOwnerBasis")
                or summary.get("victimMagAgeS") is None
                or summary["victimMagAgeS"] > 3.0 + 1e-9):
            continue
        mag = summary.get("victimMagAtDeath")
        if type(mag) is not int or mag > 3:
            continue
        mid = summary.get("victimMidReload")
        findings.append(finding(
            "low_ammo_death", round_number, kill["t"], kill["clock"], None,
            [kill["victim"], kill["killer"]],
            # State the recorded counter, not a claim that the player was
            # reloading: a transfer or a missing reload jump is unknown.
            (f"{kill['victim']}'s weapon counter read {mag} at death (inferred owner)"
             + (" and a possible reload or pickup followed" if mid else "")),
            {"magazine": mag, "midReload": mid, "weapon": summary.get("victimWeapon"),
             "ownerBasis": summary.get("victimOwnerBasis"),
             "magAgeS": summary.get("victimMagAgeS")},
            subject=kill["victim"], plant_t=plant_t,
            thresholds={"lowMagazine": 3, "reloadWindowS": 2.5},
        ))

    findings.sort(key=lambda item: (-item["impact"], item["t"] if item["t"] is not None else 0))
    return findings


# ---------------------------------------------------------------------------
# Round and match assembly


def build_round(round_record: Mapping[str, Any], floors: Sequence[Mapping[str, Any]],
                clock: dict[int, dict] | None = None,
                footprint_cells: set[tuple[str, int, int]] | None = None,
                objective: Mapping[str, Any] | None = None,
                footprint_source: str = "round") -> dict[str, Any]:
    roster = roster_of(round_record)
    number = round_record.get("number")
    duration = _num(round_record.get("durationSeconds")) or ROUND_SECONDS
    tracks = {name: player_track(round_record, name) for name in roster}
    kills = kill_list(round_record, roster)
    plant_events = [event for event in round_record.get("events") or []
                    if event.get("type") in ("plant", "other")
                    and _is_objective_event(event)]
    plant_t = next((_num(event.get("t")) for event in round_record.get("events") or []
                    if event.get("type") == "plant"), None)
    trades = analyze_trades(kills, roster, plant_t)
    multikills = analyze_multikills(kills, roster)
    opening = analyze_opening(kills)
    simulation = simulate_round(round_record, kills, roster)
    kost = _kost(round_record, roster, kills, trades, plant_events)
    spacing = spacing_series(round_record, floors, roster, kills)
    deaths_spacing = deaths_with_spacing(round_record, floors, roster, kills)
    eliminations = trusted_elimination_times(round_record, roster)
    posthumous = posthumous_kills(kills, roster, floors, eliminations, plant_t)
    caught = caught_together(round_record, floors, roster, kills, eliminations)
    feed = feed_summary(round_record, roster)
    occupancy = occupancy_breakdown(round_record, floors, roster, plant_t, duration)
    routes = route_series(round_record, floors, roster, plant_t, duration)
    setup = setup_geometry(round_record, floors, roster)
    # Site pressure and roam are only meaningful on the round's own site floor.
    # When that floor cannot be resolved, keep the match-wide footprint for
    # entry tempo but suppress the site-specific objective instead of coaching
    # against another floor's centroid.
    if setup["source"] == "unavailable":
        site_objective = None
    else:
        site_objective = setup["objective"] if setup["objective"] is not None else objective
    tempo = tempo_metrics(
        round_record, floors, roster, plant_t,
        footprint_cells=footprint_cells, objective=site_objective,
        footprint_source=footprint_source,
    )
    roam = roam_metrics(round_record, floors, roster, kills, plant_t, site_objective)
    gaps = operator_gaps(round_record, roster)

    player_positions = {}
    heatmaps = {}
    for name in roster:
        metrics = track_metrics(tracks[name], floors, plant_t, duration)
        heatmaps[name] = metrics.pop("heatmap")
        player_positions[name] = metrics

    deaths_by_victim = {death["victim"]: death for death in deaths_spacing}
    kill_counts = {name: 0 for name in roster}
    recorded_deaths = roster_deaths(round_record, roster)
    death_counts = {name: int(name in recorded_deaths) for name in roster}
    for kill in kills:
        kill_counts[kill["killer"]] += 1
        death_counts[kill["victim"]] = 1

    player_stats = {}
    for name, player in roster.items():
        trade = trades[name]
        player_stats[name] = {
            "name": name,
            "team": player["team"],
            "side": player["side"],
            "operator": player["operator"],
            "kills": kill_counts[name],
            "deaths": death_counts[name],
            "openingKill": bool(opening and opening["killer"] == name),
            "openingDeath": bool(opening and opening["victim"] == name),
            "tradeKills": trade["tradeKills"],
            "tradedDeaths": trade["tradedDeaths"],
            "untradedDeaths": trade["untraded"],
            "tradeDifferential": trade["tradeDifferential"],
            "multikills": sum(1 for item in multikills if item["player"] == name),
            "multikillKills": sum(item["count"] for item in multikills if item["player"] == name),
            "clutchesWon": sum(1 for item in simulation["clutches"]
                               if item["player"] == name and item["won"] is True),
            "clutchesLost": sum(1 for item in simulation["clutches"]
                                if item["player"] == name and item["won"] is False),
            "kost": kost[name],
            "isolatedDeaths": sum(1 for death in deaths_spacing
                                  if death["victim"] == name and death["isolated"]),
            "roamDeaths": sum(1 for death in roam["deaths"]
                              if death["player"] == name and death["roamDeath"]),
            "survived": kost[name]["survived"],
            "position": player_positions[name],
        }

    team_stats = []
    for team in (0, 1):
        members = [name for name, player in roster.items() if player["team"] == team]
        team_kills = sum(1 for kill in kills if kill["killerTeam"] == team)
        team_deaths = sum(death_counts[name] for name in members)
        team_eligible_deaths = sum(
            1 for kill in kills if kill["victimTeam"] == team and kill["killerTeam"] != team
        )
        team_trade_kills = sum(player_stats[name]["tradeKills"] for name in members)
        team_traded_deaths = sum(player_stats[name]["tradedDeaths"] for name in members)
        team_untraded = sum(player_stats[name]["untradedDeaths"] for name in members)
        team_opening_picks = [name for name in members if player_stats[name]["openingKill"]]
        simulation_team = next((item for item in simulation["teams"] if item["team"] == team), {})
        team_stats.append({
            "team": team,
            "side": team_side(round_record, team),
            "players": members,
            "kills": team_kills,
            "deaths": team_deaths,
            "eligibleDeaths": team_eligible_deaths,
            "openingKills": len(team_opening_picks),
            "openingPickPlayers": team_opening_picks,
            "openingDeaths": sum(1 for name in members if player_stats[name]["openingDeath"]),
            "tradeKills": team_trade_kills,
            "tradedDeaths": team_traded_deaths,
            "untradedDeaths": team_untraded,
            "tradeDifferential": team_trade_kills - team_untraded,
            "manAdvantage": simulation_team.get("manAdvantage"),
            "convertedAdvantage": simulation_team.get("converted"),
            "lostAdvantage": simulation_team.get("lostAdvantage"),
            "won": (round_record.get("winner") == team
                    if round_record.get("winner") in (0, 1) else None),
        })

    ammo_by_feed = {row["feedIndex"]: row
                    for row in ((round_record.get("ammo") or {}).get("kills") or [])
                    if row.get("feedIndex") is not None}
    findings = _round_findings(
        number, roster, kills, trades, multikills, opening,
        simulation["clutches"], simulation, deaths_spacing, tempo, roam, gaps,
        posthumous, caught, ammo_by_feed,
        plant_t=plant_t,
    )
    changes = spacing_changes(round_record, floors, roster, spacing, plant_t)
    story = round_story(findings, changes)
    for item in story:
        if item.get("jump", {}).get("round") is None:
            item["jump"]["round"] = number

    return {
        "number": number,
        "site": round_record.get("site"),
        "sides": round_record.get("sides"),
        "winner": round_record.get("winner"),
        "durationSeconds": round(duration, 2),
        "prepSeconds": PREP_SECONDS,
        "plantT": round(plant_t, 2) if plant_t is not None else None,
        "opening": opening,
        "kills": kills,
        "deaths": deaths_spacing,
        "trades": trades,
        "multikills": multikills,
        "clutches": simulation["clutches"],
        "manAdvantage": simulation["teams"],
        "kost": kost,
        "playerStats": player_stats,
        "teamStats": team_stats,
        "positions": player_positions,
        "heatmaps": heatmaps,
        "spacing": spacing,
        "spacingChanges": changes,
        "feed": feed,
        "occupancy": occupancy,
        "routes": routes,
        "story": story,
        "tempo": tempo,
        "roam": roam,
        "setup": {key: setup.get(key) for key in ("siteFloor", "objective", "source")},
        "operatorGaps": gaps,
        "findings": findings,
        "validation": round_record.get("validation"),
    }


def _is_objective_event(event: Mapping[str, Any]) -> bool:
    label = str(event.get("label") or event.get("type") or "").lower()
    if event.get("type") == "plant":
        return True
    return any(word in label for word in ("plant", "defuse", "disable"))


def _empty_player_aggregate(name: str) -> dict[str, Any]:
    return {
        "name": name, "rounds": 0, "kills": 0, "deaths": 0,
        "openingKills": 0, "openingDeaths": 0,
        "tradeKills": 0, "tradedDeaths": 0, "untradedDeaths": 0, "tradeDifferential": 0,
        "multikills": 0, "multikillKills": 0,
        "clutchesWon": 0, "clutchesLost": 0,
        "kostRounds": 0, "kostRate": None,
        "kostRoundsWithUnverifiedObjective": 0, "kostRateWithUnverifiedObjective": None,
        "isolatedDeaths": 0, "roamDeaths": 0, "survivedRounds": 0,
        "distanceM": 0.0, "distanceRounds": 0, "stationaryS": 0.0, "avgSpeed": None,
        "sides": {}, "operators": {}, "sites": {},
    }


def aggregate(built_rounds: Sequence[Mapping[str, Any]]) -> dict[str, Any]:
    players: dict[str, dict[str, Any]] = {}
    teams: dict[str, dict[str, Any]] = {}
    speed_samples: dict[str, list[float]] = {}

    for round_record in built_rounds:
        for name, stats in round_record["playerStats"].items():
            entry = players.get(name)
            if entry is None:
                entry = players[name] = _empty_player_aggregate(name)
            entry["rounds"] += 1
            for key in ("kills", "deaths", "tradeKills",
                        "tradedDeaths", "untradedDeaths", "multikills", "multikillKills",
                        "clutchesWon", "clutchesLost", "isolatedDeaths", "roamDeaths"):
                entry[key] += int(stats[key])
            entry["openingKills"] += 1 if stats["openingKill"] else 0
            entry["openingDeaths"] += 1 if stats["openingDeath"] else 0
            entry["tradeDifferential"] += int(stats["tradeDifferential"])
            entry["kostRounds"] += 1 if stats["kost"]["kost"] else 0
            entry["kostRoundsWithUnverifiedObjective"] += (
                1 if stats["kost"].get("kostWithUnverifiedObjective") else 0
            )
            entry["survivedRounds"] += 1 if stats["survived"] else 0
            position = stats["position"]
            if position.get("distanceM") is not None:
                entry["distanceM"] = round(entry["distanceM"] + position["distanceM"], 2)
                entry["distanceRounds"] += 1
            if position.get("stationaryS") is not None:
                entry["stationaryS"] = round(entry["stationaryS"] + position["stationaryS"], 2)
            if position["avgSpeed"] is not None:
                speed_samples.setdefault(name, []).append(position["avgSpeed"])
            for bucket, value in (("sides", stats["side"]), ("operators", stats["operator"]),
                                  ("sites", round_record.get("site"))):
                if value:
                    entry[bucket][value] = entry[bucket].get(value, 0) + 1

        for team in round_record["teamStats"]:
            key = str(team["team"])
            entry = teams.get(key)
            if entry is None:
                entry = teams[key] = {
                    "team": team["team"], "side": team["side"], "rounds": 0, "wins": 0,
                    "kills": 0, "deaths": 0, "tradeKills": 0, "untradedDeaths": 0,
                    "tradeDifferential": 0, "manAdvantageRounds": 0,
                    "manAdvantageConverted": 0, "manAdvantageLost": 0,
                    "openingKills": 0, "openingDeaths": 0,
                }
            entry["rounds"] += 1
            entry["wins"] += 1 if team["won"] else 0
            for key_name in ("kills", "deaths", "tradeKills", "untradedDeaths",
                             "openingKills", "openingDeaths"):
                entry[key_name] += int(team[key_name])
            entry["tradeDifferential"] += int(team["tradeDifferential"])
            if team["manAdvantage"]:
                entry["manAdvantageRounds"] += 1
                if team["convertedAdvantage"]:
                    entry["manAdvantageConverted"] += 1
                if team["lostAdvantage"]:
                    entry["manAdvantageLost"] += 1

    for name, entry in players.items():
        entry["kostRate"] = round(entry["kostRounds"] / entry["rounds"], 3) if entry["rounds"] else None
        entry["kostRateWithUnverifiedObjective"] = round(
            entry["kostRoundsWithUnverifiedObjective"] / entry["rounds"], 3
        ) if entry["rounds"] else None
        if entry["distanceRounds"] == 0:
            entry["distanceM"] = None
            entry["stationaryS"] = None
        values = speed_samples.get(name) or []
        entry["avgSpeed"] = round(sum(values) / len(values), 2) if values else None

    for entry in teams.values():
        entry["conversionRate"] = round(
            entry["manAdvantageConverted"] / entry["manAdvantageRounds"], 3
        ) if entry["manAdvantageRounds"] else None

    return {"players": players, "teams": teams}


def _focus(items: Iterable[Mapping[str, Any]], recorder: str | None) -> list[dict[str, Any]]:
    if not recorder:
        return []
    picked = []
    for item in items:
        subject = item.get("subject")
        if subject:
            if subject != recorder:
                continue
        elif recorder not in item.get("players", []):
            continue
        picked.append(item)
    picked.sort(key=lambda item: (-int(item.get("impact", 0)),
                                  item.get("round") if item.get("round") is not None else 0,
                                  item.get("t") if item.get("t") is not None else 0))
    return picked


def match_footprint(native: Mapping[str, Any]) -> set[tuple[str, int, int]]:
    """The match-wide defender-preparation cells published by the native payload.

    Falls back to every decoded round when a caller passes a payload without the
    match footprint (unit tests), so tempo still uses one base per call.
    """
    cells: set[tuple[str, int, int]] = set()
    for cell in native.get("footprint") or []:
        floor = cell.get("floor")
        cx, cy = cell.get("cx"), cell.get("cy")
        if isinstance(floor, str) and isinstance(cx, int) and isinstance(cy, int):
            cells.add((floor, cx, cy))
    if cells:
        return cells
    floors = (native.get("bounds") or {}).get("floors") or []
    for round_record in native.get("rounds") or []:
        roster = roster_of(round_record)
        cells.update(defender_prep(round_record, floors, roster)["cells"])
    return cells


def match_objective(native: Mapping[str, Any]) -> dict[str, Any] | None:
    """Centroid of all defender preparation samples on the dominant floor."""
    floors = (native.get("bounds") or {}).get("floors") or []
    positions: list[dict[str, Any]] = []
    for round_record in native.get("rounds") or []:
        roster = roster_of(round_record)
        positions.extend(defender_prep(round_record, floors, roster)["positions"])
    if not positions:
        return None
    counts: dict[str, int] = {}
    for item in positions:
        counts[item["floor"]] = counts.get(item["floor"], 0) + 1
    site_floor = max(counts.items(), key=lambda item: (item[1], item[0]))[0]
    site = [item for item in positions if item["floor"] == site_floor]
    return {
        "x": sum(item["x"] for item in site) / len(site),
        "y": sum(item["y"] for item in site) / len(site),
        "z": sum(item["z"] for item in site) / len(site),
        "floor": site_floor,
    }


def build_coaching_rounds(native: Mapping[str, Any]) -> tuple[list[dict[str, Any]], dict[str, Any]]:
    """Build every round and the match aggregate; nothing here depends on the player.

    This is the expensive part of ``build_coaching``. Callers that serve
    several players of one match can build it once and pass it back in.
    """
    floors = (native.get("bounds") or {}).get("floors") or []
    native_rounds = native.get("rounds") or []
    if not native_rounds:
        raise ValueError("native payload has no rounds")
    footprint = match_footprint(native)
    built = [
        build_round(
            round_record, floors,
            footprint_cells=footprint,
            footprint_source="match",
        )
        for round_record in native_rounds
    ]
    return built, aggregate(built)


def build_coaching(
    native: Mapping[str, Any],
    player: str | None = None,
    *,
    rounds: tuple[list[dict[str, Any]], dict[str, Any]] | None = None,
) -> dict[str, Any]:
    """Build the coaching payload for every decoded round of a native match.

    ``rounds`` is an earlier ``build_coaching_rounds(native)`` result for the
    same payload; it skips the round build. The result shares those objects,
    so callers must not mutate them.
    """
    native_rounds = native.get("rounds") or []
    if not native_rounds:
        raise ValueError("native payload has no rounds")
    roster_names = set()
    for round_record in native_rounds:
        roster_names.update(player.get("name") for player in round_record.get("players") or [])
    recorder = player or (native.get("match") or {}).get("recordingPlayer")
    if recorder not in roster_names:
        recorder = (native.get("match") or {}).get("recordingPlayer")
    if recorder not in roster_names:
        # Fall back to the first roster name so the payload is still usable.
        recorder = next(iter(sorted(roster_names)), None)

    built, aggregates = rounds if rounds is not None else build_coaching_rounds(native)
    findings = [item for round_record in built for item in round_record["findings"]]
    do_well = _focus([item for item in findings if item["category"] in _POSITIVE], recorder)
    fixes = _focus([item for item in findings if item["severity"] in ("high", "medium", "low")
                    and item["category"] not in _POSITIVE], recorder)
    return {
        "schema": SCHEMA,
        "matchId": (native.get("match") or {}).get("id"),
        "matchKey": (native.get("match") or {}).get("key"),
        "player": recorder,
        "nativeSchema": native.get("schema"),
        "nativeValidation": (native.get("validation") or {}).get("status"),
        "rounds": built,
        "aggregate": aggregates,
        "recorderFocus": {
            "doWell": do_well,
            "fix": fixes,
            "criteria": "Findings involving the recorder, ranked by impact score, then round and time.",
        },
        "limits": list(LIMITS),
        "roleChecks": ROLE_CHECKS,
        "responseRules": RESPONSE_RULES,
        "storyCriteria": (
            "Top " + str(STORY_LIMIT)
            + " supported spatial findings and spread changes (>= "
            + str(SPACING_CHANGE_MIN_M) + " m between consecutive measured samples); "
            "the full feed stays available separately."
        ),
    }


__all__ = [
    "LIMITS",
    "ROLE_CHECKS",
    "SCHEMA",
    "aggregate",
    "alive_at",
    "analyze_multikills",
    "analyze_opening",
    "analyze_trades",
    "build_coaching",
    "build_coaching_rounds",
    "build_round",
    "caught_together",
    "clean_track",
    "defender_prep",
    "deaths_with_spacing",
    "feed_summary",
    "finding",
    "floor_timeline",
    "floor_transitions",
    "health_elimination_time",
    "heatmap",
    "interp",
    "kill_list",
    "match_footprint",
    "match_objective",
    "occupancy_breakdown",
    "operator_gaps",
    "phase_at",
    "posthumous_kills",
    "roam_metrics",
    "roster_of",
    "round_story",
    "route_series",
    "simulate_round",
    "spacing_changes",
    "spacing_series",
    "speed_at",
    "team_side",
    "tempo_metrics",
    "track_metrics",
    "trusted_elimination_times",
]
