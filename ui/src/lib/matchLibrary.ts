import type { MatchSummary } from '../types';

const dateLabel = new Intl.DateTimeFormat(undefined, { dateStyle: 'full' });
const timeLabel = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' });

export function groupMatches(matches: MatchSummary[]) {
  const groups = new Map<string, MatchSummary[]>();
  const stamp = (match: MatchSummary) => match.playedAt ? Date.parse(match.playedAt) : NaN;
  for (const match of [...matches].sort((a, b) => (Number.isFinite(stamp(b)) ? stamp(b) : -Infinity) -
    (Number.isFinite(stamp(a)) ? stamp(a) : -Infinity) || b.name.localeCompare(a.name))) {
    const day = Number.isFinite(stamp(match)) ? dateLabel.format(stamp(match)) : 'Date unknown';
    const group = groups.get(day) ?? [];
    group.push(match);
    groups.set(day, group);
  }
  return [...groups];
}

export function matchDisplay(match: MatchSummary) {
  const stamp = match.playedAt ? Date.parse(match.playedAt) : NaN;
  return `${match.mapName || 'Map unknown'}${Number.isFinite(stamp) ? ` · ${timeLabel.format(stamp)}` : ''}`;
}
