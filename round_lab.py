"""Evidence-linked full-round summaries independent of the selected POV."""

import math

from review import round_review

# The feed's `timeInSeconds` is the HUD countdown. Convert it to round-elapsed
# seconds so a Live Review link can seek native playback; a plant resets the
# countdown to the 45 s defuse clock and needs the plant's elapsed time.
ROUND_SECONDS = 225
DEFUSE_SECONDS = 45


def _elapsed(seconds, plant_elapsed, planted=False):
    if not isinstance(seconds, (int, float)) or isinstance(seconds, bool) or not math.isfinite(seconds):
        return None
    if planted:
        if plant_elapsed is None or not 0 <= seconds <= DEFUSE_SECONDS:
            return None
        value = plant_elapsed + (DEFUSE_SECONDS - seconds)
    else:
        value = ROUND_SECONDS - seconds
    return value if math.isfinite(value) and 0 <= value <= ROUND_SECONDS else None


def review_round(raw, name):
    """Adapt headers without starting scores for the legacy review parser."""
    if all(team.get('startingScore') is not None for team in raw['teams']):
        return round_review(raw, name)
    # Equal scores give the legacy parser an explicitly unknown winner. Keep
    # the actual score and leave the unavailable starting score out of the API.
    teams = [dict(team, startingScore=team['score']) for team in raw['teams']]
    return round_review(dict(raw, teams=teams), name)


def build_round_lab(raw):
    roster = {p['username']: p for p in raw['players']}
    alive = set(roster)
    teams = raw['teams']
    opening_seen = False
    plant_elapsed = None
    planted = False
    moments = []
    for index, event in enumerate(raw.get('matchFeedback') or []):
        kind = event['type']['name']
        seconds = event.get('timeInSeconds')
        elapsed = _elapsed(seconds, plant_elapsed, planted)
        if kind == 'DefuserPlantComplete' and not (isinstance(seconds, (int, float)) and DEFUSE_SECONDS < seconds <= 180):
            elapsed = None
        actor = event.get('username')
        victim = event.get('target') if kind == 'Kill' else actor if kind == 'Death' else None
        before = [sum(roster[name]['teamIndex'] == t for name in alive) for t in (0, 1)]
        tags = []
        if victim in alive:
            alive.remove(victim)
            if kind == 'Kill' and actor in roster and roster[actor]['teamIndex'] != roster[victim]['teamIndex']:
                own = roster[actor]['teamIndex']
                if not opening_seen:
                    tags.append('First pick')
                    opening_seen = True
                if before[own] < before[1 - own] and before[1 - own] - 1 == before[own]:
                    tags.append('Numbers evened')
                if before[1 - own] == 1:
                    tags.append('Last opponent eliminated')
        elif kind in ('DefuserPlantComplete', 'DefuserDisableComplete'):
            tags.append('Plant recorded' if kind == 'DefuserPlantComplete' else 'Disable recorded')
            # Player attribution for objective events is unreliable on the sample build.
            actor = None
            if kind == 'DefuserPlantComplete':
                plant_elapsed = elapsed
                planted = True
        after = [sum(roster[name]['teamIndex'] == t for name in alive) for t in (0, 1)]
        if tags or before != after:
            moments.append({'index': index, 'clock': event.get('time'), 't': elapsed, 'tags': tags,
                            'actor': actor if kind != 'Death' else None, 'victim': victim,
                            'before': before, 'after': after})
    gains = ([t['score'] - t['startingScore'] for t in teams]
             if all(t.get('startingScore') is not None for t in teams) else [])
    return {'teams': [{'side': t.get('role'), 'won': gains[i] == 1 if sorted(gains) == [0, 1] else None,
                       'players': [name for name, p in roster.items() if p['teamIndex'] == i]}
                      for i, t in enumerate(teams)],
            'moments': moments,
            'players': [{'name': name, **{key: report[key] for key in ('operator', 'kills', 'deaths', 'insights')}}
                        for name in roster for report in [review_round(raw, name)]]}
