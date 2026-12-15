"""Deterministic match statistics and pivotal-event selection.

This module is a pure standard-library analysis core.  It reads only
already-decoded round dictionaries (the shape emitted by ``r6-dissect`` and
returned by ``review.round_review``) and returns JSON-serializable dicts.  It
never reads a replay file, starts a process, touches the network, or uses the
UI.

The contract for callers is :func:`build_match_stats`::

    build_match_stats(raw_rounds, "PlayerName") -> dict

``raw_rounds`` is a sequence of decoded round objects.  Each round is expected
to contain ``players``, ``teams``, ``matchFeedback``, ``roundNumber``,
``overtimeRoundNumber``, ``site`` and an optional ``map``.  Missing optional
fields are tolerated; structurally unusable rounds are reported in the
``cohort.invalidRounds`` list instead of being silently counted.

Every rate in the result carries its own numerator (``count``), denominator
(``denominator``), rounded ``value`` and an ``available`` flag.  A rate with no
eligible opportunity is ``available: false`` and ``value: null``; it is never
reported as a zero rate.  Unknown or unverifiable inputs are kept in companion
counts (for example ``excludedUnknown``) so they can be differentiated from a
true zero.

Encoded evidence rules:

* Kills and deaths are counted only from the decoded kill feed for the selected
  player.  Team kills, unverified killers and unverified victims are kept
  separate and never counted as enemy combat.
* Round outcomes come from the score delta used by ``review.round_review``.
  Unknown outcomes are excluded from win-rate and opening-pick-conversion
  denominators, not coerced to losses.
* An opening pick is the player being the killer in the first enemy elimination
  of a round.  Its conversion is computed only over opening picks whose round
  outcome is known.
* A headshot is counted only for an enemy kill whose source event carries an
  explicit boolean ``headshot`` flag.  Enemy kills without that flag are
  excluded and counted in ``headshots.excludedUnknown``.
* Deaths are split by the decoded team player counts immediately before the
  death (ahead, tied, behind).  Deaths without decodable counts are excluded
  from the denominator and counted separately.
* Equal displayed seconds are coarse timing.  Later revenge kills are never
  treated as verified trades.  No trade, clutch, KOST, assist, utility, cause,
  intent or position claim is produced.

The schema name is ``siege-match-stats/1``.  Additive fields may be introduced
without changing the schema name; consumers should ignore fields they do not
understand.
"""

from __future__ import annotations

from typing import Any, Mapping, Sequence, TypedDict

from review import round_review
from round_outcome import previous_score_round

__all__ = [
    'AggregateStats',
    'CohortStats',
    'LATE_ROUND_SECONDS',
    'MATCH_STATS_SCHEMA',
    'MatchStats',
    'MatchStatsError',
    'PivotalEvent',
    'PivotalReport',
    'RateStats',
    'build_match_stats',
]


class RateStats(TypedDict):
    """A count and its explicit opportunity denominator."""

    count: int
    denominator: int
    value: float | None
    available: bool
    excludedUnknown: int
    unit: str


class RoundCounts(TypedDict):
    recorded: int
    knownOutcome: int
    unknownOutcome: int


class RoundRecord(TypedDict):
    wins: int
    losses: int
    unknown: int


class OpeningStats(TypedDict):
    kills: int
    deaths: int
    pickConversion: RateStats


class DeathsByTeamAlive(TypedDict):
    ahead: RateStats
    tied: RateStats
    behind: RateStats
    contextUnknown: int
    unverifiedDeaths: int
    nonEnemyDeaths: int


class AggregateStats(TypedDict):
    rounds: RoundCounts
    record: RoundRecord
    winRate: RateStats
    enemyKills: int
    enemyDeaths: int
    opening: OpeningStats
    headshots: RateStats
    deathsByTeamAlive: DeathsByTeamAlive
    lastOpponentFinishes: int
    lateRoundWonKills: int


class PivotalEvent(TypedDict):
    code: str
    category: str
    label: str
    fact: str
    priority: int
    round: int
    roundIndex: int
    roundNumber: int | None
    eventIndex: int
    clock: str | None
    seconds: int | None
    source: str
    outcome: str
    outcomeKnown: bool
    side: str
    operator: str | None
    site: str | None
    aliveBefore: list[int] | None
    insightCode: str | None
    reviewQuestion: str | None


class PivotalReport(TypedDict):
    selected: list[PivotalEvent]
    all: list[PivotalEvent]
    criteria: str


class CohortStats(TypedDict):
    roundsTotal: int
    roundsWithPlayer: int
    absentRounds: list[int]
    invalidRounds: list[dict[str, Any]]
    knownOutcomeRounds: int
    unknownOutcomeRounds: int


class SplitStats(TypedDict):
    side: dict[str, AggregateStats]
    operator: dict[str, AggregateStats]
    site: dict[str, AggregateStats]


class MatchStats(TypedDict):
    schema: str
    schemaVersion: int
    player: str
    cohort: CohortStats
    summary: AggregateStats
    splits: SplitStats
    pivotal: PivotalReport
    qualifications: list[str]

MATCH_STATS_SCHEMA = 'siege-match-stats/1'
MATCH_STATS_SCHEMA_VERSION = 1
LATE_ROUND_SECONDS = 30

_QUALIFICATIONS = [
    'Equal displayed seconds are coarse timing; later revenge kills are not treated as verified trades.',
    'Opening-pick conversion excludes rounds whose outcome is unknown.',
    'Headshots are counted only for enemy kills with an explicit decoded headshot flag.',
    'No trade, clutch, KOST, assist, utility, cause, intent or position claim is made.',
]

_PRIORITY = {
    'opening_death': 60,
    'death_while_ahead': 50,
    'late_round_win_finish': 40,
    'opening_pick': 35,
    'last_opponent_finish': 30,
    'death_while_behind': 20,
    'death_while_tied': 10,
}

_LABELS = {
    'opening_death': 'Opening death',
    'death_while_ahead': 'Death while ahead',
    'late_round_win_finish': 'Late elimination in a won round',
    'opening_pick': 'Opening pick',
    'last_opponent_finish': 'Last opponent eliminated',
    'death_while_behind': 'Death while behind',
    'death_while_tied': 'Death while tied',
}


class MatchStatsError(ValueError):
    """Raised when a stats request cannot be interpreted safely."""


def _integer(value: object) -> int | None:
    if isinstance(value, int) and not isinstance(value, bool):
        return value
    return None


def _seconds(value: object) -> int | None:
    if isinstance(value, int) and not isinstance(value, bool) and value >= 0:
        return value
    if isinstance(value, str):
        parts = value.strip().split(':')
        try:
            numbers = [int(part) for part in parts]
        except ValueError:
            return None
        if not numbers or any(number < 0 for number in numbers):
            return None
        total = 0
        for number in numbers:
            total = total * 60 + number
        return total
    return None


def _clock(value: object) -> str | None:
    if isinstance(value, str) and value.strip():
        return value
    return None


def _alive_pair(value: object) -> list[int] | None:
    if isinstance(value, (list, tuple)) and len(value) == 2:
        own = _integer(value[0])
        enemy = _integer(value[1])
        if own is not None and enemy is not None and own >= 0 and enemy >= 0:
            return [own, enemy]
    return None


def _round_number(raw: Mapping[str, Any], fallback: int) -> int:
    number = _integer(raw.get('roundNumber'))
    if number is None:
        return fallback
    return number + 1


def _rate(
    count: int,
    denominator: int,
    *,
    excluded_unknown: int = 0,
    unit: str,
) -> RateStats:
    value = count / denominator if denominator else None
    return {
        'count': count,
        'denominator': denominator,
        'value': round(value, 4) if value is not None else None,
        'available': denominator > 0,
        'excludedUnknown': excluded_unknown,
        'unit': unit,
    }


def _roster(raw: Mapping[str, Any]) -> dict[str, int | None]:
    roster: dict[str, int | None] = {}
    players = raw.get('players')
    if not isinstance(players, list):
        return roster
    for player in players:
        if not isinstance(player, Mapping):
            continue
        name = player.get('username')
        if isinstance(name, str) and name not in roster:
            roster[name] = _integer(player.get('teamIndex'))
    return roster


def _feedback(raw: Mapping[str, Any]) -> list[Mapping[str, Any]]:
    events = raw.get('matchFeedback')
    if not isinstance(events, list):
        return []
    return [event for event in events if isinstance(event, Mapping)]


def _round_facts(
    raw: Mapping[str, Any],
    player: str,
    round_index: int,
    fallback_round: int,
    *,
    previous: Mapping[str, Any] | None = None,
) -> dict[str, Any] | None:
    roster = _roster(raw)
    if player not in roster:
        return None

    review = round_review(raw, player, previous=previous)
    feedback = _feedback(raw)
    own_team = roster.get(player)
    round_number = _round_number(raw, fallback_round)

    outcome = 'won' if review.get('won') is True else 'lost' if review.get('won') is False else 'unknown'
    outcome_known = outcome != 'unknown'

    opening = review.get('opening')
    opening = opening if isinstance(opening, Mapping) else {}
    opening_index = _integer(opening.get('event_index'))
    opening_killer = opening.get('killer') if isinstance(opening.get('killer'), str) else None
    opening_victim = opening.get('victim') if isinstance(opening.get('victim'), str) else None
    opening_kind = None
    if opening:
        if opening_killer == player:
            opening_kind = 'kill'
        elif opening_victim == player:
            opening_kind = 'death'

    insights = review.get('insights')
    insight_by_index: dict[int, Mapping[str, Any]] = {}
    if isinstance(insights, list):
        for insight in insights:
            if not isinstance(insight, Mapping):
                continue
            index = _integer(insight.get('event_index'))
            if index is not None:
                insight_by_index[index] = insight

    personal = review.get('personal')
    personal = personal if isinstance(personal, list) else []

    events: list[dict[str, Any]] = []
    enemy_kills = 0
    enemy_deaths = 0
    non_enemy_deaths = 0
    unverified_deaths = 0
    headshot_kills = 0
    headshot_eligible = 0
    headshot_unknown = 0
    deaths_ahead = 0
    deaths_tied = 0
    deaths_behind = 0
    deaths_context_unknown = 0
    last_opponent_finishes = 0
    late_round_won_kills = 0

    for item in personal:
        if not isinstance(item, Mapping):
            continue
        index = _integer(item.get('event_index'))
        if index is None or index < 0 or index >= len(feedback):
            continue
        source = feedback[index]
        victim = item.get('victim')
        killer = item.get('killer')
        victim = victim if isinstance(victim, str) else None
        killer = killer if isinstance(killer, str) else None
        if victim != player and killer != player:
            continue

        kind = 'death' if victim == player else 'kill'
        alive = _alive_pair(item.get('alive_before'))
        seconds = _seconds(source.get('timeInSeconds'))
        if seconds is None:
            seconds = _seconds(item.get('clock'))
        headshot = source.get('headshot')
        headshot = headshot if isinstance(headshot, bool) else None

        insight = insight_by_index.get(index)
        events.append(
            {
                'eventIndex': index,
                'clock': _clock(item.get('clock')) or _clock(source.get('time')),
                'seconds': seconds,
                'kind': kind,
                'killer': killer,
                'victim': victim,
                'aliveBefore': alive,
                'headshot': headshot,
                'insightCode': insight.get('code') if insight else None,
                'reviewQuestion': insight.get('review_question') if insight else None,
            }
        )

        if kind == 'kill':
            enemy_kills += 1
            if headshot is None:
                headshot_unknown += 1
            else:
                headshot_eligible += 1
                if headshot:
                    headshot_kills += 1
            if alive is not None and alive[1] == 1:
                last_opponent_finishes += 1
            if outcome == 'won' and seconds is not None and seconds <= LATE_ROUND_SECONDS:
                late_round_won_kills += 1
            continue

        killer_team = roster.get(killer) if killer is not None else None
        if own_team is None or killer is None or killer not in roster or killer_team is None:
            unverified_deaths += 1
            continue
        if killer_team == own_team:
            non_enemy_deaths += 1
            continue

        enemy_deaths += 1
        if alive is None:
            deaths_context_unknown += 1
        elif alive[0] > alive[1]:
            deaths_ahead += 1
        elif alive[0] == alive[1]:
            deaths_tied += 1
        else:
            deaths_behind += 1

    return {
        'roundIndex': round_index,
        'round': round_number,
        'roundNumber': _integer(raw.get('roundNumber')),
        'overtimeRoundNumber': _integer(raw.get('overtimeRoundNumber')),
        'side': review.get('side') if isinstance(review.get('side'), str) else 'Unknown',
        'operator': review.get('operator') if isinstance(review.get('operator'), str) else None,
        'site': review.get('site') if isinstance(review.get('site'), str) else None,
        'outcome': outcome,
        'outcomeKnown': outcome_known,
        'enemyKills': enemy_kills,
        'enemyDeaths': enemy_deaths,
        'nonEnemyDeaths': non_enemy_deaths,
        'unverifiedDeaths': unverified_deaths,
        'openingKind': opening_kind,
        'openingEventIndex': opening_index,
        'openingKiller': opening_killer,
        'openingVictim': opening_victim,
        'openingClock': _clock(opening.get('clock')),
        'headshotKills': headshot_kills,
        'headshotEligibleKills': headshot_eligible,
        'headshotUnknownKills': headshot_unknown,
        'deathsAhead': deaths_ahead,
        'deathsTied': deaths_tied,
        'deathsBehind': deaths_behind,
        'deathsContextUnknown': deaths_context_unknown,
        'lastOpponentFinishes': last_opponent_finishes,
        'lateRoundWonKills': late_round_won_kills,
        'events': events,
    }


def _aggregate(records: Sequence[Mapping[str, Any]]) -> AggregateStats:
    wins = sum(1 for record in records if record['outcome'] == 'won')
    losses = sum(1 for record in records if record['outcome'] == 'lost')
    unknown_outcomes = sum(1 for record in records if record['outcome'] == 'unknown')

    enemy_kills = sum(int(record['enemyKills']) for record in records)
    enemy_deaths = sum(int(record['enemyDeaths']) for record in records)

    opening_kills = sum(1 for record in records if record['openingKind'] == 'kill')
    opening_deaths = sum(1 for record in records if record['openingKind'] == 'death')
    opening_pick_wins = 0
    opening_pick_known = 0
    opening_pick_unknown = 0
    for record in records:
        if record['openingKind'] != 'kill':
            continue
        if record['outcomeKnown']:
            opening_pick_known += 1
            if record['outcome'] == 'won':
                opening_pick_wins += 1
        else:
            opening_pick_unknown += 1

    headshot_kills = sum(int(record['headshotKills']) for record in records)
    headshot_eligible = sum(int(record['headshotEligibleKills']) for record in records)
    headshot_unknown = sum(int(record['headshotUnknownKills']) for record in records)

    deaths_ahead = sum(int(record['deathsAhead']) for record in records)
    deaths_tied = sum(int(record['deathsTied']) for record in records)
    deaths_behind = sum(int(record['deathsBehind']) for record in records)
    deaths_context_unknown = sum(int(record['deathsContextUnknown']) for record in records)
    unverified_deaths = sum(int(record['unverifiedDeaths']) for record in records)
    non_enemy_deaths = sum(int(record['nonEnemyDeaths']) for record in records)
    deaths_context_total = deaths_ahead + deaths_tied + deaths_behind

    return {
        'rounds': {
            'recorded': len(records),
            'knownOutcome': wins + losses,
            'unknownOutcome': unknown_outcomes,
        },
        'record': {
            'wins': wins,
            'losses': losses,
            'unknown': unknown_outcomes,
        },
        'winRate': _rate(wins, wins + losses, excluded_unknown=unknown_outcomes, unit='rounds with known outcome'),
        'enemyKills': enemy_kills,
        'enemyDeaths': enemy_deaths,
        'opening': {
            'kills': opening_kills,
            'deaths': opening_deaths,
            'pickConversion': _rate(
                opening_pick_wins,
                opening_pick_known,
                excluded_unknown=opening_pick_unknown,
                unit='opening picks with known outcome',
            ),
        },
        'headshots': _rate(
            headshot_kills,
            headshot_eligible,
            excluded_unknown=headshot_unknown,
            unit='enemy kills with decoded headshot flag',
        ),
        'deathsByTeamAlive': {
            'ahead': _rate(
                deaths_ahead,
                deaths_context_total,
                excluded_unknown=deaths_context_unknown + unverified_deaths,
                unit='enemy deaths with decoded alive counts',
            ),
            'tied': _rate(
                deaths_tied,
                deaths_context_total,
                excluded_unknown=deaths_context_unknown + unverified_deaths,
                unit='enemy deaths with decoded alive counts',
            ),
            'behind': _rate(
                deaths_behind,
                deaths_context_total,
                excluded_unknown=deaths_context_unknown + unverified_deaths,
                unit='enemy deaths with decoded alive counts',
            ),
            'contextUnknown': deaths_context_unknown,
            'unverifiedDeaths': unverified_deaths,
            'nonEnemyDeaths': non_enemy_deaths,
        },
        'lastOpponentFinishes': sum(int(record['lastOpponentFinishes']) for record in records),
        'lateRoundWonKills': sum(int(record['lateRoundWonKills']) for record in records),
    }


def _event_candidate(record: Mapping[str, Any], event: Mapping[str, Any]) -> PivotalEvent | None:
    index = event['eventIndex']
    kind = event['kind']
    alive = event['aliveBefore']
    seconds = event['seconds']
    outcome = record['outcome']

    if index == record['openingEventIndex']:
        code = 'opening_death' if kind == 'death' else 'opening_pick'
    elif kind == 'death':
        if alive is None:
            return None
        if alive[0] > alive[1]:
            code = 'death_while_ahead'
        elif alive[0] == alive[1]:
            code = 'death_while_tied'
        else:
            code = 'death_while_behind'
    else:
        if outcome == 'won' and seconds is not None and seconds <= LATE_ROUND_SECONDS:
            code = 'late_round_win_finish'
        elif alive is not None and alive[1] == 1:
            code = 'last_opponent_finish'
        else:
            return None

    clock = event['clock'] or 'an unrecorded clock'
    killer = event['killer']
    victim = event['victim']
    alive_text = f'{alive[0]}v{alive[1]}' if alive is not None else 'unknown player counts'

    if code == 'opening_death':
        fact = f'First enemy elimination: {killer or "an opponent"} eliminated you at {clock} ({alive_text} before).'
    elif code == 'opening_pick':
        fact = f'You secured the first enemy elimination at {clock} ({alive_text} before).'
    elif code == 'death_while_ahead':
        fact = f'You died to {killer or "an opponent"} at {clock} with a {alive_text} team advantage.'
    elif code == 'death_while_behind':
        fact = f'You died to {killer or "an opponent"} at {clock} while your team was behind at {alive_text}.'
    elif code == 'death_while_tied':
        fact = f'You died to {killer or "an opponent"} at {clock} while the decoded teams were tied at {alive_text}.'
    elif code == 'late_round_win_finish':
        fact = f'You eliminated {victim or "an opponent"} at {clock} with {seconds}s left; your team won the round.'
    else:
        fact = f'You eliminated the last opponent counted in the feed at {clock} ({alive_text} before).'

    return {
        'code': code,
        'category': code,
        'label': _LABELS[code],
        'fact': fact,
        'priority': _PRIORITY[code],
        'round': record['round'],
        'roundIndex': record['roundIndex'],
        'roundNumber': record['roundNumber'],
        'eventIndex': index,
        'clock': event['clock'],
        'seconds': seconds,
        'source': 'decoded_kill_feed',
        'outcome': outcome,
        'outcomeKnown': record['outcomeKnown'],
        'side': record['side'],
        'operator': record['operator'],
        'site': record['site'],
        'aliveBefore': alive,
        'insightCode': event['insightCode'],
        'reviewQuestion': event['reviewQuestion'],
    }


def _pivotal(records: Sequence[Mapping[str, Any]]) -> PivotalReport:
    candidates: list[dict[str, Any]] = []
    for record in records:
        for event in record['events']:
            candidate = _event_candidate(record, event)
            if candidate is not None:
                candidates.append(candidate)

    candidates.sort(key=lambda item: (-item['priority'], item['roundIndex'], item['eventIndex'], item['code']))

    selected: list[dict[str, Any]] = []
    categories: set[str] = set()
    for candidate in candidates:
        if len(selected) >= 3:
            break
        if candidate['category'] in categories:
            continue
        categories.add(candidate['category'])
        selected.append(candidate)

    return {
        'selected': selected,
        'all': candidates,
        'criteria': (
            'At most three moments, one per category, ranked by priority '
            '(opening death, death while ahead, late elimination in a won round, '
            'opening pick, last opponent, death while behind, death while tied); '
            'ties break by source round index, then source event index.'
        ),
    }


def _group(records: Sequence[Mapping[str, Any]], key: str) -> dict[str, AggregateStats]:
    grouped: dict[str, list[Mapping[str, Any]]] = {}
    for record in records:
        value = record.get(key)
        name = value if isinstance(value, str) and value else 'Unknown'
        grouped.setdefault(name, []).append(record)
    return {
        name: _aggregate(grouped[name])
        for name in sorted(grouped, key=lambda item: (item.casefold(), item))
    }


def build_match_stats(
    raw_rounds: Sequence[Mapping[str, Any]],
    player: str,
) -> MatchStats:
    """Build deterministic, evidence-linked stats for any roster player.

    ``raw_rounds`` must be decoded round dictionaries.  ``player`` must match a
    roster username exactly.  The result is a plain JSON-serializable dict with
    schema ``siege-match-stats/1``.

    Rounds where the player is absent are excluded from every denominator and
    listed in ``cohort.absentRounds``.  Rounds that cannot be decoded are
    excluded and listed in ``cohort.invalidRounds``; they do not silently count
    as losses, kills or deaths.  A player absent from every supplied round
    raises :class:`MatchStatsError`.
    """

    if not isinstance(player, str) or not player.strip():
        raise MatchStatsError('player must be a non-empty username string')
    if not isinstance(raw_rounds, Sequence) or isinstance(raw_rounds, (str, bytes)):
        raise MatchStatsError('raw_rounds must be a sequence of decoded round objects')

    rounds = list(raw_rounds)
    if not rounds:
        raise MatchStatsError('no decoded round objects were supplied')

    records: list[dict[str, Any]] = []
    absent: list[int] = []
    invalid: list[dict[str, Any]] = []
    seen_player = False

    for index, raw in enumerate(rounds):
        if not isinstance(raw, Mapping):
            invalid.append(
                {
                    'round': index + 1,
                    'roundIndex': index,
                    'reason': f'TypeError: round is {type(raw).__name__}, not a mapping',
                }
            )
            continue
        roster = _roster(raw)
        if player not in roster:
            absent.append(_round_number(raw, index + 1))
            continue
        seen_player = True
        try:
            record = _round_facts(raw, player, index, index + 1,
                                  previous=previous_score_round(raw, rounds))
        except (KeyError, TypeError, ValueError, IndexError) as exc:
            invalid.append(
                {
                    'round': _round_number(raw, index + 1),
                    'roundIndex': index,
                    'reason': f'{type(exc).__name__}: {exc}',
                }
            )
            continue
        if record is not None:
            records.append(record)

    if not seen_player:
        raise MatchStatsError(f'player {player!r} is not present in any supplied round')
    if not records:
        raise MatchStatsError(f'player {player!r} has no decodable rounds')

    summary = _aggregate(records)
    return {
        'schema': MATCH_STATS_SCHEMA,
        'schemaVersion': MATCH_STATS_SCHEMA_VERSION,
        'player': player,
        'cohort': {
            'roundsTotal': len(rounds),
            'roundsWithPlayer': len(records),
            'absentRounds': absent,
            'invalidRounds': invalid,
            'knownOutcomeRounds': summary['rounds']['knownOutcome'],
            'unknownOutcomeRounds': summary['rounds']['unknownOutcome'],
        },
        'summary': summary,
        'splits': {
            'side': _group(records, 'side'),
            'operator': _group(records, 'operator'),
            'site': _group(records, 'site'),
        },
        'pivotal': _pivotal(records),
        'qualifications': list(_QUALIFICATIONS),
    }
