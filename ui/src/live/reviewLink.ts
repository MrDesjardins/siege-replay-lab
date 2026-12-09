export type ReviewWorkspace = 'replay' | 'deterministic' | 'recap' | 'custom' | 'coaching' | 'team' | 'notes';
export type ReviewMapView = 'native' | 'blueprint' | 'tracks' | 'aim';

// `deterministic` is a legacy alias: it now opens the same full-width Coaching
// workspace as `coaching`, and both stay accepted so older saved and Live links
// keep working. Parsing and building both normalize it, so the app only ever
// sees and emits `coaching`.
export const REVIEW_WORKSPACE_SLUGS: readonly ReviewWorkspace[] = [
  'replay', 'deterministic', 'recap', 'custom', 'coaching', 'team', 'notes',
];
export const REVIEW_MAP_SLUGS: readonly ReviewMapView[] = ['native', 'blueprint', 'tracks', 'aim'];

export interface ReviewLink {
  matchId: string;
  round: number | null;
  player: string | null;
  file: string | null;
  workspace: ReviewWorkspace | null;
  mapView: ReviewMapView | null;
  /** Stable `event_index` from the decoded feed, not an array position. */
  eventIndex: number | null;
  /** Round-elapsed seconds for supported (non-Custom) playback. */
  t: number | null;
  /** Raw Custom inspection tick, kept separate from elapsed round seconds. */
  tick: number | null;
  /** Opaque server revision for the exact replay file a Live link was built from. */
  revision: string | null;
  recap: boolean;
}

const MAX_PLAYHEAD = 86_400;

/** Map a legacy workspace alias to its canonical slug. */
export function canonicalWorkspace(workspace: ReviewWorkspace): ReviewWorkspace {
  return workspace === 'deterministic' ? 'coaching' : workspace;
}

function safeFile(value: string | null): string | null {
  if (!value) return null;
  const name = value.trim();
  return name && !/[\\/\0]/.test(name) && /\.rec$/i.test(name) ? name : null;
}

function safeText(value: string | null, maximum = 128): string | null {
  const text = value?.trim();
  return text ? text.slice(0, maximum) : null;
}

function safePlayhead(value: string | null): number | null {
  if (!value) return null;
  const number = Number(value);
  return Number.isFinite(number) && number >= 0 && number <= MAX_PLAYHEAD ? number : null;
}

function safeIndex(value: string | null): number | null {
  if (!value || !/^(0|[1-9]\d*)$/.test(value)) return null;
  const number = Number(value);
  return Number.isSafeInteger(number) ? number : null;
}

function safeTick(value: string | null): number | null {
  if (!value || !/^(0|[1-9]\d*)$/.test(value)) return null;
  const number = Number(value);
  return Number.isSafeInteger(number) ? number : null;
}

function safeRevision(value: string | null): string | null {
  return value && /^[0-9a-f]{64}$/i.test(value) ? value.toLowerCase() : null;
}

export function reviewHref({
  matchId, round, player, file, workspace, mapView, eventIndex, t, tick, revision, recap,
}: {
  matchId: string;
  round?: number | null;
  player?: string | null;
  file?: string | null;
  workspace?: ReviewWorkspace | null;
  mapView?: ReviewMapView | null;
  eventIndex?: number | null;
  t?: number | null;
  tick?: number | null;
  revision?: string | null;
  recap?: boolean;
}): string {
  const params = new URLSearchParams({ match: matchId });
  if (round !== null && round !== undefined) params.set('round', String(round));
  if (player) params.set('player', player);
  if (file) params.set('file', file);
  if (workspace && workspace !== 'replay') params.set('workspace', canonicalWorkspace(workspace));
  if (mapView && mapView !== 'native') params.set('map', mapView);
  if (eventIndex !== null && eventIndex !== undefined) params.set('event', String(eventIndex));
  if (t !== null && t !== undefined) params.set('t', String(t));
  if (tick !== null && tick !== undefined) params.set('tick', String(tick));
  if (file && revision && safeRevision(revision)) params.set('revision', revision.toLowerCase());
  if (recap) params.set('view', 'recap');
  return `#review?${params}`;
}

/** Link to the round currently displayed, even if a newer save is still pending. */
export function reviewRoundHref(
  matchId: string, round: number, player?: string | null, file?: string, recap = false,
  eventIndex?: number, t?: number | null, revision?: string | null,
): string {
  return reviewHref({ matchId, round, player, file, recap, eventIndex, t, revision });
}

export function parseReviewLink(hash: string): ReviewLink | null {
  if (!hash.startsWith('#review?')) return null;
  const params = new URLSearchParams(hash.slice(8));
  const matchId = safeText(params.get('match'));
  if (!matchId) return null;
  const value = params.get('round') ?? '';
  const roundNumber = /^[1-9]\d*$/.test(value) ? Number(value) : null;
  const round = roundNumber !== null && Number.isSafeInteger(roundNumber) ? roundNumber : null;
  const workspaceValue = params.get('workspace');
  const workspace = REVIEW_WORKSPACE_SLUGS.includes(workspaceValue as ReviewWorkspace)
    ? canonicalWorkspace(workspaceValue as ReviewWorkspace) : null;
  const mapValue = params.get('map');
  const mapView = REVIEW_MAP_SLUGS.includes(mapValue as ReviewMapView)
    ? mapValue as ReviewMapView : null;
  const file = safeFile(params.get('file'));
  return {
    matchId,
    round,
    player: safeText(params.get('player')),
    file,
    workspace,
    mapView,
    eventIndex: safeIndex(params.get('event')),
    t: safePlayhead(params.get('t')),
    tick: safeTick(params.get('tick')),
    // A revision is meaningful only for the one exact file it was read from.
    revision: file ? safeRevision(params.get('revision')) : null,
    recap: params.get('view') === 'recap' || workspace === 'recap',
  };
}

/** Backwards-compatible shape for callers that only need the round target. */
export function parseReviewRound(hash: string) {
  const link = parseReviewLink(hash);
  if (!link) return null;
  return {
    matchId: link.matchId,
    round: link.round ?? undefined,
    player: link.player,
    file: link.file,
    recap: link.recap,
    workspace: link.workspace,
    mapView: link.mapView,
    eventIndex: link.eventIndex,
    t: link.t,
    tick: link.tick,
    revision: link.revision,
  };
}
