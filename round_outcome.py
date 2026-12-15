"""Resolve round outcomes from saved scores, without parser winner heuristics."""

from collections.abc import Mapping

# r6-dissect first reads the startingteamscore fields at Y9S4 (version.go).
STARTING_SCORE_BUILD = 8673114


def _scores(raw, field):
    teams = raw.get('teams')
    if not isinstance(teams, list) or len(teams) != 2 or not all(isinstance(t, Mapping) for t in teams):
        return None
    scores = tuple(team.get(field) for team in teams)
    return scores if all(type(score) is int and score >= 0 for score in scores) else None


def _legacy_round_number(raw):
    build, number = raw.get('codeVersion'), raw.get('roundNumber')
    if type(build) is int and 0 < build < STARTING_SCORE_BUILD and type(number) is int and number >= 0:
        return number
    return None


def previous_score_round(raw, candidates):
    """Find a unique adjacent legacy header in the same verified match scope."""
    number, match_id = _legacy_round_number(raw), raw.get('matchID')
    if not number or not isinstance(match_id, str) or not match_id:
        return None
    previous = [candidate for candidate in candidates
                if isinstance(candidate, Mapping) and candidate.get('matchID') == match_id
                and candidate.get('codeVersion') == raw['codeVersion']
                and _legacy_round_number(candidate) == number - 1]
    return previous[0] if len(previous) == 1 else None


def round_winner(raw, previous=None):
    """Return the team index with the only one-point gain, or None."""
    current = _scores(raw, 'score')
    start = _scores(raw, 'startingScore')
    number = _legacy_round_number(raw)
    if number == 0:
        start = (0, 0)
    elif number is not None:
        if previous is None or previous_score_round(raw, (previous,)) is None:
            return None
        names = tuple(team.get('name') for team in raw['teams']) if current is not None else ()
        start = _scores(previous, 'score')
        if (not start or start == (0, 0) or len(names) != 2
                or not all(isinstance(name, str) and name.strip() for name in names)
                or names[0] == names[1] or names != tuple(team.get('name') for team in previous['teams'])):
            return None
    if current is None or start is None:
        return None
    gains = tuple(after - before for after, before in zip(current, start))
    return gains.index(1) if gains in ((1, 0), (0, 1)) else None
