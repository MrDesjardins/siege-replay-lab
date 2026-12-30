import type { LiveReviewRound, LiveReviewSource, MatchSummary } from '../types';
import { reviewHref } from './reviewLink.ts';
import { reviewFileState, roundFromFile } from '../lib/roundReadiness.ts';
import { FLOOR_SCHEMA, resolveFloorLabel } from '../lib/floorSchema.ts';
import { knownMapSlug } from '../lib/mapLabels.ts';

export const RESUME_KEY = 'siege-replay-lab.last-review.v1';
export interface ResumePoint {
  matchId: string; round: number; file: string; revision: string;
  t: number; player: string | null; floor: string | null; eventIndex: number | null;
  /** Floor-label schema; legacy saved points lack it (old Kanal names). */
  floorSchema?: number;
}

export function resumeTarget(matches: MatchSummary[], saved: ResumePoint | null) {
  const match = matches.find(m => m.id === saved?.matchId);
  if (saved && match && match.files.includes(saved.file) && !match.changedFiles?.includes(saved.file) &&
    /^[0-9a-f]{64}$/i.test(saved.revision) && match.fileRevisions?.[saved.file] === saved.revision &&
    Number.isInteger(saved.round) && saved.round > 0 && Number.isFinite(saved.t) && saved.t >= 0 && saved.t <= 86400 &&
    (saved.floor === null || typeof saved.floor === 'string') &&
    (saved.floorSchema === undefined || (Number.isSafeInteger(saved.floorSchema) && saved.floorSchema > 0)) &&
    (saved.player === null || typeof saved.player === 'string') &&
    (saved.eventIndex === null || (Number.isSafeInteger(saved.eventIndex) && saved.eventIndex >= 0))) {
    const schema = saved.floorSchema ?? 1;
    const floor = resolveFloorLabel(match.mapName, saved.floor, schema);
    // Until the library knows the map, keep a legacy label legacy so opening
    // the link can translate it after the decode resolves the map.
    const floorSchema = knownMapSlug(match.mapName) === null ? schema : FLOOR_SCHEMA;
    return { label: 'Continue ' + (match.mapName || 'review') + ' · R' + saved.round + ' · ' + saved.t.toFixed(1) + ' s',
      href: reviewHref({ matchId: match.id, round: saved.round, player: saved.player, file: saved.file,
        revision: saved.revision, t: saved.t, floor, floorSchema,
        eventIndex: saved.eventIndex, noEvent: saved.eventIndex === null }) };
  }
  for (const m of [...matches].sort((a,b) => (b.playedAt ?? '').localeCompare(a.playedAt ?? ''))) {
    const file = m.files.filter(f => reviewFileState(m,f) === 'current' && /^[0-9a-f]{64}$/i.test(m.fileRevisions?.[f] ?? ''))
      .sort((a,b) => (roundFromFile(b) ?? 0) - (roundFromFile(a) ?? 0))[0];
    if (!file) continue;
    const round = roundFromFile(file);
    return { label: 'Open latest decoded round · ' + (m.mapName || 'Map unknown') + (round ? ' · R' + round : ''),
      href: reviewHref({ matchId:m.id, file, round, revision:m.fileRevisions?.[file] }) };
  }
  return null;
}

/** Preserve an open report until the reader explicitly switches saves. */
export function sameLiveSave(a: LiveReviewRound, b: LiveReviewRound) {
  return a.key === b.key && a.matchId === b.matchId && a.file === b.file && a.fileRevision === b.fileRevision;
}

/** A displayed round's links are disabled when its own source changed or was
 * removed, or when the same file has since been republished at a new revision. */
export function liveDisplayedLinksDisabled(
  source: LiveReviewSource | null | undefined,
  round: LiveReviewRound | null | undefined,
  published: LiveReviewRound | null | undefined = round,
) {
  if (!round) return false;
  if (source && source.state !== 'current' &&
      source.matchId === round.matchId && source.file === round.file) return true;
  return Boolean(published && published.matchId === round.matchId && published.file === round.file &&
    published.fileRevision !== round.fileRevision);
}

/** A focused or pressed save link stays bound to the save the viewer saw. */
export function liveSaveLinkTarget(seen: LiveReviewRound | null, bound: LiveReviewRound | null) {
  return bound ?? seen;
}

/** One target drives both the save link's label and href. */
export function liveSaveLinkView(input: {
  seen: LiveReviewRound;
  bound: LiveReviewRound | null;
  published?: LiveReviewRound | null;
  source: LiveReviewSource | null | undefined;
  player: string | null;
}) {
  const target = liveSaveLinkTarget(input.seen, input.bound) ?? input.seen;
  const disabled = liveDisplayedLinksDisabled(input.source, target, input.published ?? input.seen);
  return {
    target,
    href: disabled ? null : liveRoundHref(target, input.player ?? target.recordingPlayer),
    disabled,
  };
}

export function liveRoundHref(round: LiveReviewRound, player: string | null, recap = false) {
  return reviewHref({ matchId: round.matchId, round: round.number, player,
    file: round.file, revision: round.fileRevision, recap });
}

export function loadResumePoint(lastReview: ResumePoint | null,
  storage?: Pick<Storage, 'getItem'> | null) {
  if (lastReview) return lastReview;
  try {
    const source = storage === undefined
      ? (typeof localStorage === 'undefined' ? null : localStorage)
      : storage;
    return JSON.parse(source?.getItem(RESUME_KEY) ?? 'null') as ResumePoint | null;
  } catch { return null; }
}
