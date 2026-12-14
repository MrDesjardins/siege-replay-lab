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


def _attack_spawn(player, team):
    """The recorded spawn name of a known attacker, or None. Never a position.

    The parser writes the site name into a recognized defender's spawn field, so
    the text is a spawn choice only when the team's role is Attack.
    """
    label = player.get('spawn')
    if team.get('role') != 'Attack' or not isinstance(label, str):
        return None
    return label.strip() or None


def build_round_lab(raw):
    roster = {p['username']: p for p in raw['players']}
    alive = set(roster)
    death_rows = {}
    teams = raw['teams']
    opening_seen = False
    plant_elapsed = None
    planted = False
    moments = []
    deaths = []
    reports = {name: review_round(raw, name) for name in roster}

    def operator(name):
        player = roster.get(name)
        value = player.get('operator') if player else None
        return value.get('name') if isinstance(value, dict) else None

    def team_of(name):
        player = roster.get(name)
        return player.get('teamIndex') if player else None

    def death_insight(name, event_index):
        report = reports.get(name)
        if report is None:
            return None
        return next((item['code'] for item in report['insights']
                     if item['event_index'] == event_index), None)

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
        created_row = None
        if victim and kind in ('Kill', 'Death'):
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
            # One row per elimination. A named Kill beats a standalone Death of
            # the same victim whatever their feed order, so a Death(B) followed
            # by Kill(X, B, headshot) still names X and carries the headshot.
            existing = death_rows.get(victim)
            if existing is None:
                row = {
                    'index': index, 'clock': event.get('time'), 't': elapsed,
                    'victim': victim, 'victimOperator': operator(victim), 'victimTeam': team_of(victim),
                    'killer': actor if kind == 'Kill' else None,
                    'killerOperator': operator(actor) if kind == 'Kill' else None,
                    'killerTeam': team_of(actor) if kind == 'Kill' else None,
                    'headshot': event.get('headshot') if isinstance(event.get('headshot'), bool) else None,
                    'before': before, 'after': None, 'tags': tags,
                    'insight': death_insight(victim, index),
                }
                deaths.append(row)
                death_rows[victim] = row
                created_row = row
            elif existing['killer'] is None and kind == 'Kill':
                existing.update({
                    'index': index, 'clock': event.get('time'), 't': elapsed,
                    'killer': actor, 'killerOperator': operator(actor), 'killerTeam': team_of(actor),
                    'headshot': event.get('headshot') if isinstance(event.get('headshot'), bool) else None,
                    'insight': death_insight(victim, index),
                })
        elif kind in ('DefuserPlantComplete', 'DefuserDisableComplete'):
            tags.append('Plant recorded' if kind == 'DefuserPlantComplete' else 'Disable recorded')
            # Player attribution for objective events is unreliable on the sample build.
            actor = None
            if kind == 'DefuserPlantComplete':
                plant_elapsed = elapsed
                planted = True
        after = [sum(roster[name]['teamIndex'] == t for name in alive) for t in (0, 1)]
        # Only the event that created the row may set its after-counts. A later
        # duplicate Kill/Death may upgrade killer/headshot/feed identity but
        # must not rewrite counts computed after other deaths.
        if created_row is not None:
            created_row['after'] = after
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
            'deaths': deaths,
            'players': [{'name': name, **{key: reports[name][key] for key in ('operator', 'kills', 'deaths', 'insights')},
                         'attackSpawn': _attack_spawn(player, teams[player['teamIndex']])}
                        for name, player in roster.items()]}
