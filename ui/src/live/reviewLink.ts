import { FLOOR_SCHEMA, floorSchemaVersion, resolveFloorLabel } from '../lib/floorSchema.ts';

export type ReviewWorkspace = 'replay' | 'deterministic' | 'recap' | 'custom' | 'coaching' | 'team' | 'notes' | 'aim';
/** Parsed legacy map slugs collapse to the two real surfaces: Native 2D and 3D & Aim. */
export type ReviewMapView = 'native' | 'aim';
export type ReviewMapSlug = 'native' | 'blueprint' | 'tracks' | 'aim';
export type ReviewCoachTab = 'findings' | 'rounds' | 'spacing' | 'heatmap' | 'picks' | 'patterns';

// `coaching` and `deterministic` are legacy slugs. The Coaching workspace was
// folded into Replay (its tabs live in Replay's side rail and the heatmap is a
// map layer), so both stay accepted, so older saved and Live links keep working,
// and parsing and building normalize them to `replay`. A `coach=` value on such a
// link still picks the panel tab (`coach=heatmap` also turns the layer on).
export const REVIEW_WORKSPACE_SLUGS: readonly ReviewWorkspace[] = [
  'replay', 'deterministic', 'recap', 'custom', 'coaching', 'team', 'notes', 'aim',
];
export const REVIEW_MAP_SLUGS: readonly ReviewMapSlug[] = ['native', 'blueprint', 'tracks', 'aim'];
export const REVIEW_COACH_TABS: readonly ReviewCoachTab[] = ['findings', 'rounds', 'spacing', 'heatmap', 'picks', 'patterns'];

/** Blueprint and Tracks were removed as 2D views; old links open Native. */
export function canonicalMapView(map: ReviewMapSlug | null | undefined): ReviewMapView | null {
  if (map === 'aim') return 'aim';
  if (map === 'native' || map === 'blueprint' || map === 'tracks') return 'native';
  return null;
}

export interface ReviewLink {
  matchId: string;
  round: number | null;
  player: string | null;
  /** One exact replay file, used with a revision and Live Review. */
  file: string | null;
  /** A multi-file selected scope, kept so Back/Forward and reloads reuse it. */
  files: string[] | null;
  workspace: ReviewWorkspace | null;
  mapView: ReviewMapView | null;
  /** Coaching panel tab to open on arrival in Replay (`coach=heatmap` also turns the heatmap layer on). */
  coach: ReviewCoachTab | null;
  /** Selected floor band; null means Follow. `all` is the explicit all-floors view. */
  floor: string | null;
  /** Floor-label schema; omitted links are legacy schema 1 (old Kanal names). */
  floorSchema: number | null;
  /** Stable `event_index` from the decoded feed, not an array position. */
  eventIndex: number | null;
  noEvent?: true;
  /** Round-elapsed seconds for supported (non-Custom) playback. */
  t: number | null;
  /** Raw Custom inspection tick, kept separate from elapsed round seconds. */
  tick: number | null;
  /** Explicit embedded Aim choice, bound to a player and exact replay revision. */
  encounter: number | null;
  invalidEncounter?: true;
  /** Opaque server revision for the exact replay file a Live link was built from. */
  revision: string | null;
  /** Names the file bound to a revision without narrowing a multi-file scope. */
  revisionFile?: string;
  invalidScope?: true;
  recap: boolean;
}

const MAX_PLAYHEAD = 86_400;

/** Map a legacy workspace alias to its canonical slug. */
export function canonicalWorkspace(workspace: ReviewWorkspace): ReviewWorkspace {
  return workspace === 'deterministic' || workspace === 'coaching' ? 'replay' : workspace;
}

function safeFile(value: string | null): string | null {
  return value && !/[\\/\0]/.test(value) && /\.rec$/i.test(value) ? value : null;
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

/** A floor band label from the decoded/registered plan, or `all`. */
function safeFloor(value: string | null): string | null {
  const text = value?.trim();
  return text && /^[A-Za-z0-9 _'’.-]{1,24}$/.test(text) ? text : null;
}

/** New links repeat `files`; accept the earlier comma-delimited spelling too. */
function safeFileList(values: string[]): string[] | null {
  const parts = values.length === 1 ? values[0].split(',') : values;
  const names = parts.map(safeFile);
  if (names.some(name => name === null)) return null;
  const distinct = [...new Set(names as string[])];
  return distinct.length > 1 ? distinct : null;
}

export function reviewHref({
  matchId, round, player, file, files, workspace, mapView, eventIndex, noEvent, t, tick, encounter, invalidEncounter, revision, revisionFile, recap, coach, floor, floorSchema,
}: {
  matchId: string;
  round?: number | null;
  player?: string | null;
  file?: string | null;
  files?: readonly string[] | null;
  workspace?: ReviewWorkspace | null;
  mapView?: ReviewMapSlug | null;
  eventIndex?: number | null;
  noEvent?: boolean;
  t?: number | null;
  tick?: number | null;
  encounter?: number | null;
  invalidEncounter?: boolean;
  revision?: string | null;
  revisionFile?: string | null;
  recap?: boolean;
  coach?: ReviewCoachTab | null;
  floor?: string | null;
  floorSchema?: number | null;
}): string {
  const params = new URLSearchParams({ match: matchId });
  if (round !== null && round !== undefined) params.set('round', String(round));
  if (player) params.set('player', player);
  const scope = [...new Set(files ?? [])];
  if (file) params.set('file', file);
  else if (scope.length > 1) scope.forEach(name => params.append('files', name));
  const canonical = workspace ? canonicalWorkspace(workspace) : null;
  if (canonical && canonical !== 'replay') params.set('workspace', canonical);
  const canonicalMap = canonicalMapView(mapView);
  if (canonicalMap && canonicalMap !== 'native') params.set('map', canonicalMap);
  // `findings` is the default tab; naming it explicitly is how a link asks to open the Coaching section.
  if (coach) params.set('coach', coach);
  const floorValue = safeFloor(floor ?? null);
  if (floorValue && floorValue.toLowerCase() !== 'follow') {
    params.set('floor', floorValue);
    params.set('floorSchema', String(floorSchemaVersion(floorSchema ?? FLOOR_SCHEMA)));
  }
  if (eventIndex !== null && eventIndex !== undefined) params.set('event', String(eventIndex));
  else if (noEvent) params.set('event', 'none');
  if (t !== null && t !== undefined) params.set('t', String(t));
  if (tick !== null && tick !== undefined) params.set('tick', String(tick));
  if (file && revision && safeRevision(revision)) params.set('revision', revision.toLowerCase());
  else if (!file && revisionFile && scope.includes(revisionFile) && revision && safeRevision(revision)) {
    params.set('revisionFile', revisionFile);
    params.set('revision', revision.toLowerCase());
  }
  if (invalidEncounter) params.set('encounter', 'invalid');
  else if (round && player && params.has('revision') && typeof encounter === 'number' && Number.isSafeInteger(encounter) && encounter > 0) {
    params.set('encounter', String(encounter));
  }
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
  const mapView = REVIEW_MAP_SLUGS.includes(mapValue as ReviewMapSlug)
    ? canonicalMapView(mapValue as ReviewMapSlug) : null;
  const coachValue = params.get('coach');
  const coach = REVIEW_COACH_TABS.includes(coachValue as ReviewCoachTab)
    ? coachValue as ReviewCoachTab : null;
  const floor = safeFloor(params.get('floor'));
  const floorSchema = floor === null ? null : floorSchemaVersion(params.get('floorSchema'));
  const file = safeFile(params.get('file'));
  const files = file ? null : safeFileList(params.getAll('files'));
  const namedRevision = safeFile(params.get('revisionFile'));
  // Decode canonicalizes filenames, including the revision target, against
  // its own case-insensitive inventory and rejects a target outside the scope.
  const revisionFile = namedRevision && files ? namedRevision : undefined;
  const revision = file || revisionFile ? safeRevision(params.get('revision')) : null;
  const invalidScope = (params.has('file') && !file) || (params.has('files') && !files)
    || (params.has('revision') && !revision) || (params.has('revisionFile') && !(revisionFile && revision));
  const player = safeText(params.get('player'));
  const encounter = safeIndex(params.get('encounter'));
  const validEncounter = encounter !== null && encounter > 0 && round && player && revision && !invalidScope;
  return {
    matchId,
    round,
    player,
    file,
    files,
    workspace,
    mapView,
    coach,
    floor,
    floorSchema,
    eventIndex: safeIndex(params.get('event')),
    ...(params.get('event') === 'none' ? { noEvent: true } : {}),
    t: safePlayhead(params.get('t')),
    tick: safeTick(params.get('tick')),
    encounter: validEncounter ? encounter : null,
    ...(params.has('encounter') && !validEncounter ? { invalidEncounter: true } : {}),
    revision,
    ...(revisionFile ? { revisionFile } : {}),
    ...(invalidScope ? { invalidScope: true } : {}),
    recap: params.get('view') === 'recap' || workspace === 'recap',
  };
}

/** Canonical floor label for a parsed link after the match's map is resolved. */
export function resolveLinkFloor(
  link: Pick<ReviewLink, 'floor' | 'floorSchema'>,
  map: string | null | undefined,
): string | null {
  return resolveFloorLabel(map, link.floor, link.floorSchema ?? 1);
}

/** Only a context link can reuse the current view without applying a target. */
export function isReviewContextLink(link: ReviewLink): boolean {
  return !link.invalidScope && link.round === null && !link.file && !link.files
    && !link.revision && link.eventIndex === null && !link.noEvent && link.t === null && link.tick === null
    && link.encounter === null && !link.invalidEncounter;
}

/** File selection sent to Decode. Pass named scopes intact so missing files fail closed. */
export function reviewLinkFiles(link: Pick<ReviewLink, 'file' | 'files'>, fallback: readonly string[]): string[] {
  return link.file ? [link.file] : [...(link.files ?? fallback)];
}

/** Keep the requested scope and bind elapsed/event/tick to its target file. */
export function reviewFileScope(files: readonly string[] | undefined, index: number, revision?: string | null) {
  const target = files?.[index];
  return files && files.length > 1
    ? { files, revisionFile: target, revision }
    : { file: target, revision };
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
    files: link.files,
    recap: link.recap,
    workspace: link.workspace,
    mapView: link.mapView,
    eventIndex: link.eventIndex,
    t: link.t,
    tick: link.tick,
    revision: link.revision,
  };
}
