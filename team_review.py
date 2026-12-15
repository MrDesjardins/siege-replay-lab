"""Team/opponent review facts from decoded rosters, score deltas and eliminations."""

from review import round_review
from round_outcome import previous_score_round


def build_team_review(raw_rounds, player):
    rounds = []
    for index, raw in enumerate(raw_rounds):
        roster = {p['username']: p for p in raw['players']}
        if player not in roster:
            continue
        review = round_review(raw, player, previous=previous_score_round(raw, raw_rounds))
        own = roster[player]['teamIndex']
        teams = raw['teams']
        members = [[{'name': name, 'operator': p['operator']['name']} for name, p in roster.items()
                    if p['teamIndex'] == team] for team in (own, 1 - own)]
        opening = review['opening']
        opening_side = None
        follow_up = None
        if opening:
            own_pick = roster[opening['killer']]['teamIndex'] == own
            opening_side = 'own' if own_pick else 'enemy'
            opening = {**opening, 'personal': player in (opening['killer'], opening['victim'])}
            eliminated = {opening['victim']}
            feedback = raw.get('matchFeedback') or []
            for event_index, event in enumerate(feedback[opening['event_index'] + 1:], opening['event_index'] + 1):
                kind = event['type']['name']
                killer = event.get('username')
                victim = event.get('target') if kind == 'Kill' else killer if kind == 'Death' else None
                if victim not in roster or victim in eliminated:
                    continue
                eliminated.add(victim)
                if kind == 'Kill' and killer in roster and roster[killer]['teamIndex'] != roster[victim]['teamIndex']:
                    follow_up = {'event_index': event_index, 'clock': event.get('time'), 'killer': killer,
                                 'victim': victim, 'side': 'own' if roster[killer]['teamIndex'] == own else 'enemy'}
                    break
        rounds.append({'roundIndex': index, 'number': review['round'], 'site': review['site'],
                       'side': review['side'], 'enemySide': teams[1 - own].get('role'),
                       'won': review['won'], 'opening': opening, 'openingSide': opening_side,
                       'followUp': follow_up, 'ownRoster': members[0], 'enemyRoster': members[1]})
    return {'schema': 'siege-team-review/1', 'rounds': rounds}
