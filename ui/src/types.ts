import type { HealthTracks } from './lib/health';
import type { Stance } from './lib/stance';
/**
 * API and domain types for the local Replay Lab service.
 *
 * The shapes build on docs/archive/PLAN.md's phase-one contract and review.py. Everything
 * coming from the service is treated as untrusted: fields that are optional in
 * the contract are optional here, and the UI never invents missing data.
 */

export interface AimValidationSummary {
  status: string | null;
  rounds: number | null;
  excludedRounds: number | null;
  unverified: boolean;
}

export interface MatchContextFile {
  name?: string;
  status: string;
  reason?: string | null;
  build?: string | null;
  matchType?: number | null;
  mode?: 'custom' | 'standard' | null;
  round?: number | null;
  overtimeRound?: number | null;
  roundsPerMatch?: number | null;
  overtimeRounds?: number | null;
  roundLabel?: string | null;
  formatLabel?: string | null;
  startedAt?: string | null;
  headerDateTime?: string | null;
  utcOffsetMinutes?: number | null;
  /** Label such as P1, meaningful within one response only. */
  perspective?: string | null;
  gmSettings?: string[] | null;
  additionalTags?: string[];
  metadataConflicts?: string[];
  metadataInvalid?: string[];
}

export interface MatchContext {
  status: string;
  reasons: string[];
  build?: string | null;
  matchType?: number | null;
  mode?: 'custom' | 'standard' | null;
  rounds: number;
  overtimeRoundsSeen: number;
  roundsPerMatch?: number | null;
  overtimeRounds?: number | null;
  label?: string | null;
  overtime: boolean;
  perspectives: number;
  playedAt?: string | null;
  utcOffsets: number[];
  timeConflict: boolean;
  files: MatchContextFile[];
}

export interface DuplicateFile {
  match: string;
  file: string;
  revision?: string | null;
}

export interface DuplicatePerspective {
  perspective?: string | null;
  duplicate: boolean;
  identical: boolean;
  changed: boolean;
  files: DuplicateFile[];
}

export interface DuplicateGroup {
  /** Label such as D1, meaningful within one response only. */
  group: string;
  round: number;
  identical: boolean;
  changed: boolean;
  duplicatePerspectives: number;
  perspectives: DuplicatePerspective[];
  matches: string[];
}

export interface MatchDuplicates {
  suspected: boolean;
  files?: string[];
  groups: DuplicateGroup[];
}

export interface MatchSummary {
  id: string;
  name: string;
  files: string[];
  playedAt?: string | null;
  /** From the current decode or the persistent Aim index; null means unknown. */
  mapName?: string | null;
  /** Custom vs. standard from the decoded header. Unknown before a decode. */
  mode?: 'custom' | 'standard' | null;
  /** Roster seen by the current decode or the Aim index, when one exists. */
  players?: string[] | null;
  decodedFiles?: string[];
  fileRevisions?: Record<string, string>;
  changedFiles?: string[];
  /** Review rounds decoded from the current files, not the Aim index. */
  reviewRounds?: number;
  aimIndexed?: boolean;
  aimValidation?: AimValidationSummary | null;
  /** Header-only evidence read for the library list; never a live estimate. */
  context?: MatchContext | null;
  /** Possible duplicate copies or changed revisions for this folder. */
  duplicates?: MatchDuplicates | null;
}

export interface MatchesResponse {
  matches: MatchSummary[];
}

export type DecodeQueueState = 'queued' | 'running' | 'failed';

export interface DecodeQueueEntry {
  matchId: string;
  name: string;
  state: DecodeQueueState;
  filesDone: number;
  filesTotal: number;
  file: string | null;
  error: string | null;
}

export interface DecodeQueueStatus {
  batchId?: number;
  running: boolean;
  active: string | null;
  progress: { done: number; total: number };
  current: { matchId: string; name: string; filesDone: number; filesTotal: number; file: string | null } | null;
  entries: DecodeQueueEntry[];
  queued: number;
  failed: number;
}

export type AssetState = 'missing' | 'partial' | 'downloading' | 'ready' | 'error';

export interface AssetStatus {
  state: AssetState;
  blueprints: { have: number; expected: number };
  operators: { have: number; expected: number };
  progress: { done: number; total: number; current: string | null };
  error: string | null;
  lastRun: string | null;
}

export type UpdateState =
  | 'idle'
  | 'checking'
  | 'up_to_date'
  | 'available'
  | 'error'
  | 'disabled_dev'
  | 'downloading'
  | 'verifying'
  | 'launching';

export interface UpdateRelease {
  version: string;
  tag: string;
  name: string;
  publishedAt: string | null;
  notes: string;
  htmlUrl: string | null;
}

export interface UpdateStatus {
  currentVersion: string;
  state: UpdateState;
  updateCheck?: UpdateState;
  /** Server-side: whether POST /api/app/update/install would be accepted now. */
  installable?: boolean;
  latest: UpdateRelease | null;
  progress: { done: number; total: number } | null;
  error: string | null;
  checkedAt: string | null;
}

export interface UpdateSummary {
  state: UpdateState;
  updateCheck?: UpdateState;
  latestVersion: string | null;
  error: string | null;
}

export interface AppStatus {
  bootId?: string;
  version: string;
  frozen: boolean;
  replayRoot: string | null;
  replayRootSource: 'cli' | 'env' | 'config' | 'auto' | null;
  replayRootOk: boolean;
  parserOk: boolean;
  candidates: string[];
  dataDir: string;
  logFile: string | null;
  assets?: AssetStatus;
  update?: UpdateSummary;
  /** False when the service was started with diagnostics turned off. */
  diagnosticsEnabled?: boolean;
}

export interface ApiErrorBody {
  error: string;
}

export interface RoundPlayer {
  name: string;
  teamIndex?: number | null;
  side?: string | null;
  operator?: string | null;
}

/** One decoded event, in source order. `event_index` is present on feeds that
 * publish their zero-based matchFeedback index; it is optional because the
 * phase-one decode contract does not guarantee it. */
export interface DecodeEvent {
  kind: string;
  clock?: string | null;
  seconds?: number | null;
  actor?: string | null;
  target?: string | null;
  event_index?: number;
}

export interface RoundScore {
  own?: number | null;
  enemy?: number | null;
}

export interface DecodeRound {
  roundLab?: RoundLabData;
  number: number;
  customInspection?: boolean;
  fileRevision?: string;
  inspectionRevision?: string;
  site?: string | null;
  players?: RoundPlayer[] | string[];
  events?: DecodeEvent[];
  score?: RoundScore | [number, number] | null;
  map?: string | null;
  /** Gate 2/3 payload. Present only on services that publish validated tracks. */
  spatial?: SpatialRoundData | null;
}

export interface RoundDeath {
  /** Feed index, the same stable value used by moments and review links. */
  index: number;
  /** In-game countdown label from the feed. */
  clock: string | null;
  /** Round-elapsed seconds, or null when the feed time cannot be converted. */
  t: number | null;
  victim: string;
  victimOperator: string | null;
  /** Roster team index, or null when the feed name is not in the roster. */
  victimTeam: number | null;
  /** Killer from a Kill event; null for a standalone Death event. */
  killer: string | null;
  killerOperator: string | null;
  killerTeam: number | null;
  /** Kill-feed flag when the feed carries it, otherwise null. */
  headshot: boolean | null;
  before: number[];
  after: number[];
  tags: string[];
  /** The victim's personal insight code for this death, when one applies. */
  insight: string | null;
  /** Recorded ammunition joined at this elimination; owner is inferred, not HUD. */
  ammo?: AmmoDeathSummary | null;
}

/**
 * One elimination's recorded ammunition. Fields are null when the killer or
 * victim weapon owner did not resolve. `killerRoundsBefore` sums recorded round
 * drops in the 3 s before the kill and may aggregate a burst.
 */
export interface AmmoDeathSummary {
  feedIndex: number | null;
  killer: string | null;
  victim: string | null;
  t: number | null;
  /** `packet_bracketed` when a packet-timed elimination supported the summary. */
  timeBasis: string | null;
  tick: number | null;
  killerWeapon: string | null;
  killerOwnerBasis: string | null;
  killerShotsBefore: number | null;
  /** Sum of recorded counter drops strictly before the kill, within 3 s. */
  killerRoundsBefore: number | null;
  killerMagAtKill: number | null;
  killerMagAgeS: number | null;
  killerReloadedAfter: boolean | null;
  killerKnown: boolean;
  victimWeapon: string | null;
  victimOwnerBasis: string | null;
  victimMagAtDeath: number | null;
  victimMagAgeS: number | null;
  victimMidReload: boolean | null;
  victimKnown: boolean;
  killerReason: string | null;
  victimReason: string | null;
  known: boolean;
  reason: string | null;
}

export interface NativeAmmoShot {
  /** Null when the projected time was non-monotonic; the drop still counts. */
  t: number | null;
  rounds: number;
  timeBasis?: string | null;
  timeUnknown?: boolean;
  /** Time of the previous reading; a window count needs it inside the window. */
  fromT?: number | null;
}

export interface NativeAmmoReload {
  t: number | null;
  from: number;
  to: number;
  timeBasis?: string | null;
  timeUnknown?: boolean;
}

export interface NativeAmmoSample {
  t: number;
  tick: number | null;
  value: number;
  timeBasis: string | null;
  offset?: number;
  /** This reading is a magazine/reserve transfer, not a magazine value. */
  transferState?: boolean;
}

export interface NativeWeaponAmmo {
  entity: string;
  owner: string | null;
  ownerBasis: string | null;
  ownerRefDistance: number | null;
  samples: NativeAmmoSample[];
  /** Byte offsets of untimed or rejected observations; they break freshness. */
  unsupported?: number[];
  shots: NativeAmmoShot[];
  shotCount: number;
  reloads: NativeAmmoReload[];
  reloadCount: number;
  transfers?: { t: number | null; from: number; to: number }[];
}

export interface NativeAmmo {
  weapons: NativeWeaponAmmo[];
  kills: AmmoDeathSummary[];
  coverage: { entities: number; owned: number; samples: number; shots: number; reloads: number; transfers?: number };
}

export interface RoundLabData {
  teams: { side: string | null; won: boolean | null; players: string[] }[];
  moments: { index: number; clock: string | null; t?: number | null; tags: string[]; actor: string | null; victim: string | null;
    before: number[]; after: number[];
    /** Per-event candidate stance (0/1/2 or null) joined at a bracketed packet time. */
    stance?: Record<string, number | null> | null;
    /** Elapsed time of each stored stance transition used by the event reading. */
    stanceObservedT?: Record<string, number>;
    /** Direct bracketed stance timestamp used for the join, when one exists. */
    stanceT?: number | null }[];
  /** Every elimination in the feed, including untagged and off-roster deaths. */
  deaths: RoundDeath[];
  players: { name: string; operator: string; kills: number; deaths: number; insights: Insight[];
    /** Recorded spawn name of a known attacker; never a position. Absent on older payloads. */
    attackSpawn?: string | null }[];
}

export interface LiveReviewRound {
  story?: CoachingStoryItem[];
  health?: HealthTracks;
  /** True when a matching native decode has candidate stance rows. */
  stanceSupported?: boolean;
  /** Candidate timed stance tracks from a matching native decode, when loaded. */
  stance?: Record<string, NativeStanceTrack>;
  key: string;
  matchId: string;
  matchName: string;
  file: string;
  number: number;
  map: string;
  site: string | null;
  savedAt: string;
  recordingPlayer: string | null;
  /** Server fingerprint for the exact replay file this round was read from. */
  fileRevision: string;
  winningTeam: number;
  teams: (RoundLabData['teams'][number] & { score: number })[];
  moments: RoundLabData['moments'];
  deaths: RoundLabData['deaths'];
  players: RoundLabData['players'];
  /**
   * Round-level ammunition enrichment state. `pending` means the verified feed
   * is published and ammo is decoded on a later poll; `unavailable` means a
   * definitive empty decode. Absent when the build does not support ammo.
   */
  ammoState?: 'pending' | 'ready' | 'unavailable';
  /** Why ammo is pending or unavailable, when the server supplies one. */
  ammoReason?: string;
}

export interface LiveReviewSource {
  state: 'current' | 'changed' | 'removed';
  matchId: string | null;
  file: string | null;
  detail: string | null;
}

export interface LiveAimState {
  state: 'indexed' | 'importing' | 'queued' | 'failed' | 'unavailable';
  /** Present for failed and unavailable states. */
  reason?: string;
  /** Fingerprint of the files the state describes; changes on a reindex. */
  fingerprint?: string;
}

export interface LiveReviewResponse {
  state: 'checking' | 'ready' | 'waiting' | 'settling' | 'retrying';
  round: LiveReviewRound | null;
  /** Present only when the displayed round's source is changed or removed. */
  source?: LiveReviewSource;
  /** Aim index state for the displayed round; absent without an Aim service. */
  aim?: LiveAimState;
}

export interface Coverage {
  positions: boolean;
  visibility: boolean;
}

export interface DecodeResponse {
  files?: string[];
  /** Files current in the best verified snapshot, including a full snapshot. */
  readyFiles?: string[];
  changedFiles?: string[];
  /** Canonical filename the service verified against a requested revision. */
  revisionFile?: string;
  id: string;
  name: string;
  players: string[];
  recordingPlayer: string | null;
  rounds: DecodeRound[];
  coverage: Coverage;
  map?: string | null;
  build?: string | null;
}

/** Optional per-round evidence from `POST /matches/{id}/diagnostics`. All candidates. */
export interface DecodeDiagnostics {
  version: number;
  evidence: string;
  round: number | null;
  fileRevision: string;
  cached: boolean;
  build: string | null;
  matchType: number | null;
  parser: {
    partialReported: boolean;
    partial: { winner?: string; winCondition?: string; stats?: string; oneVx?: string; offRosterNames?: number };
    winnerFlags: number;
    winConditions: string[];
  };
  stream: { status: string; reason: string | null; skippedChunks: number };
  scoreboard: {
    status: 'ok' | 'partial' | 'rejected';
    reason: string | null;
    players: DiagnosticPlayer[];
    /** Counters not read on this game build. */
    gatedFields: string[];
    rosterPlayers: number | null;
    joinedPlayers: number | null;
    unjoinedWrites: Record<string, number>;
    uncapturedTagHits: number | null;
  };
  feedComparison: {
    status: 'compared' | 'suppressed' | 'unavailable';
    reason: string | null;
    comparedPlayers: number;
    uncomparedPlayers: number;
    unrosteredFeedKills: number;
    differences: (DiagnosticRow & { field: string; scoreboard: number; feed: number; teamKills: number })[];
  };
  clock: { status: string; reason: string | null; segments: DiagnosticSegment[] };
  objective: {
    counter: {
      status: 'ok' | 'unavailable';
      reason: string | null;
      changes: (DiagnosticRow & DiagnosticPlacement & { from: number; to: number; chained: boolean })[];
      changesTotal: number;
      rejectedPlayers: number;
      unjoined: (DiagnosticPlacement & { value: number; chained: boolean })[];
      unjoinedTotal: number;
    };
    timerResets: DiagnosticWindow[];
    unclassifiedWindows: DiagnosticWindow[];
    feedEvents: { kind: string; clock: string | null; actorReported: boolean;
      actorSide: string | null; actorSideConflicts: boolean }[];
  };
}

export interface DiagnosticRow {
  playerIndex: number;
  name: string | null;
  side: string | null;
}

export interface DiagnosticPlayer extends DiagnosticRow {
  status: string;
  reason: string | null;
  fields: Partial<Record<'kills' | 'deaths' | 'assists' | 'fourth' | 'score', {
    baseline: number; last: number; delta: number;
    writeCount: number; decreases: number; chainedWrites: number;
  }>> | null;
}

export interface DiagnosticPoint {
  tick: number;
  tableS: number | null;
  countdownMs: number | null;
  segment: number | null;
  phase: string | null;
  status: string;
  reason: string | null;
}

export interface DiagnosticPlacement {
  write: { status: string; reason: string | null; tableS: number | null; phase: string | null; segment: number | null };
  previousGroup: DiagnosticPoint | null;
  nextGroup: DiagnosticPoint | null;
  nextResetSegment: number | null;
  nextResetReason: string | null;
}

export interface DiagnosticWindow {
  segment: number;
  firstTick: number;
  firstTableS: number;
  countdownStartMs: number;
  status: string;
  reason: string | null;
}

export interface DiagnosticSegment {
  index: number;
  phase: string | null;
  status: string;
  reason: string | null;
  firstTableS: number;
  lastTableS: number;
  countdownStartMs: number;
  countdownEndMs: number;
  groups: number;
}

export interface PersonalEvent {
  event_index: number;
  clock?: string | null;
  killer?: string | null;
  victim?: string | null;
  alive_before: [number, number];
  seconds_since_team_kill?: number;
  answered_by?: { player: string; clock?: string | null; event_index?: number; rule?: string };
}

export interface Insight {
  code: string;
  label: string;
  fact: string;
  review_question: string;
  event_index: number;
  clock?: string | null;
  source: string;
}

export interface ReviewRound {
  round: number;
  site?: string | null;
  side?: string | null;
  operator?: string | null;
  attack_spawn?: string | null;
  score?: [number, number] | null;
  won?: boolean | null;
  kills?: number;
  deaths?: number;
  opening?: PersonalEvent | null;
  personal?: PersonalEvent[];
  insights?: Insight[];
}

export interface ReviewResponse {
  fileRevisions?: Record<string, string>;
  player: string;
  rounds: ReviewRound[];
  stats?: MatchBriefingStats;
  teamReview?: TeamReview;
  /** Round numbers where the player is absent from the decoded roster. */
  absentRounds?: number[];
}

export interface TeamReviewRound {
  roundIndex: number;
  number: number;
  site: string | null;
  side: string;
  enemySide: string | null;
  won: boolean | null;
  opening: (PersonalEvent & { personal: boolean }) | null;
  openingSide: 'own' | 'enemy' | null;
  followUp: { event_index: number; clock: string | null; killer: string; victim: string; side: 'own' | 'enemy' } | null;
  ownRoster: { name: string; operator: string }[];
  enemyRoster: { name: string; operator: string }[];
}

export interface TeamReview {
  schema: string;
  rounds: TeamReviewRound[];
}

export interface BriefingRate {
  count: number;
  denominator: number;
  excludedUnknown: number;
}

export interface BriefingAggregate {
  winRate: BriefingRate;
  enemyKills: number;
  enemyDeaths: number;
  opening: { kills: number; deaths: number; pickConversion: BriefingRate };
  headshots: BriefingRate;
}

export interface BriefingMoment {
  code: string;
  roundIndex: number;
  eventIndex: number;
  clock: string | null;
  label: string;
  fact: string;
  reviewQuestion: string | null;
}

export interface MatchBriefingStats {
  schema: string;
  summary: BriefingAggregate;
  cohort: { roundsTotal: number; roundsWithPlayer: number };
  splits: Record<'side' | 'operator' | 'site', Record<string, BriefingAggregate>>;
  pivotal: { selected: BriefingMoment[]; criteria: string };
}

/* ------------------------------------------------------------------------- *
 * Spatial contract (gate 2/3) — versioned, round-local, provenance-aware.
 *
 * Nothing in this block is fabricated by the UI. A service may include a
 * `spatial` object on a decoded round once the position pipeline is validated.
 * Until then every consumer must render the explicit unavailable state.
 *
 * Rules encoded here:
 * - Time is round-local (`t`, seconds from round start), not the countdown.
 * - `valid === false` means a gap; a track must never be bridged across it.
 * - Camera orientation and visibility are separate, independently verified
 *   channels and may be absent while positions exist.
 * ------------------------------------------------------------------------- */

export type SpatialSampleSource = 'replay' | 'remembered_pose' | 'manual' | 'synthetic' | 'unknown';

export interface SpatialSample {
  /** Round-local seconds from round start. Required for ordering. */
  t: number;
  x: number;
  y: number;
  floor: number;
  source: SpatialSampleSource;
  /** false = a known gap. Renderers must split the line here. */
  valid: boolean;
  /** An annotation's own stance value, if it carries one; absent stays unknown. */
  stance?: Stance | null;
}

export interface CameraSample {
  t: number;
  /** Degrees, 0 = map-defined north, clockwise. */
  yaw: number;
  pitch?: number;
  valid: boolean;
}

export interface VisibilitySample {
  t: number;
  subject: string;
  visible: boolean;
  method: 'geometry' | 'replay' | 'unknown';
}

export interface SpatialActorTrack {
  actor: string;
  side?: string | null;
  operator?: string | null;
  samples: SpatialSample[];
  camera?: CameraSample[];
  visibility?: VisibilitySample[];
  coverage?: {
    samples?: number;
    firstT?: number;
    lastT?: number;
    dropped?: number;
  };
}

export interface SpatialRoundData {
  /** Contract version, e.g. "spatial/1". Unknown versions are not rendered. */
  version: string;
  source: string;
  map?: string | null;
  floorBounds?: { min: number; max: number };
  actors: SpatialActorTrack[];
  notes?: string[];
}


/* ------------------------------------------------------------------------- *
 * Versioned local encounter import (`siege-encounter/1`).
 *
 * The service validates a manifest against the latest decode and returns
 * calibrated annotations only. Positions are never presented as native replay
 * data and visibility is never claimed. Clock mappings keep source readings
 * and canonical seconds separate, and an unavailable mapping stays explicit.
 * ------------------------------------------------------------------------- */

export interface EncounterCanonical {
  status: 'ok' | 'unknown';
  value: number | null;
  uncertainty: number | null;
  provenance: string[];
  estimate: boolean;
  segment: string | null;
  reason: string | null;
}

export interface EncounterSourceRef {
  sourceId: string;
  actor: string;
  sampleIndex: number;
  t: number;
  source: string;
}

export type EncounterValue = string | number | boolean | null;

export interface EncounterObservation {
  code: string;
  label: string;
  fact: string;
  sources: EncounterSourceRef[];
  qualifications: string[];
  questions: string[];
  values: Record<string, EncounterValue>;
}

export interface EncounterCitation {
  kind: 'event' | 'observation';
  code?: string;
  label: string;
  fact: string;
  sources: EncounterSourceRef[];
  qualifications: string[];
  questions: string[];
  values: Record<string, EncounterValue>;
  sourceEventIndex?: number;
  canonical?: EncounterCanonical;
}

export interface EncounterOmission {
  metric: string;
  reason: string;
  detail: string;
}

export interface EncounterSample extends SpatialSample {
  tUncertainty?: number;
}

export interface EncounterTrack {
  actor: string;
  side?: string | null;
  operator?: string | null;
  samples: EncounterSample[];
}

export interface EncounterGap {
  reason: string;
  beforeT: number;
  afterT: number;
  durationS: number;
  before: EncounterSourceRef;
  after: EncounterSourceRef;
}

export interface EncounterSpatial {
  status: 'ok' | 'partial' | 'empty';
  sourceId: string;
  calibration: {
    units: string;
    coordinateSystem: string;
    mapName: string;
    build: string;
  };
  window: { start: number; end: number; uncertainty: number };
  coverage: {
    windowStartT: number;
    windowEndT: number;
    windowDurationS: number;
    sampleCount: number;
    validSampleCount: number;
    firstT: number | null;
    lastT: number | null;
    observedDurationS: number;
    coverageRatio: number;
    coversStart: boolean;
    coversEnd: boolean;
    gaps: EncounterGap[];
    qualifications: string[];
  };
  observations: EncounterObservation[];
  omissions: EncounterOmission[];
  questions: string[];
  tracks: EncounterTrack[];
}

export interface EncounterClockAnchor {
  source: number;
  canonical: number;
  provenance: string;
  uncertainty: number;
  estimate: boolean;
}

export interface EncounterClockSegment {
  name: string;
  kind: 'phase_clock' | 'clip';
  source: string;
  phase: string | null;
  active: boolean;
  consistent: boolean;
  anchorCount: number;
  firstCanonical: number | null;
  lastCanonical: number | null;
  rate: number | null;
  maxResidual: number | null;
  residualLimit: number | null;
  anchorResiduals: number[];
  notes: string[];
  anchors: EncounterClockAnchor[];
}

export interface EncounterVideo {
  segment: string;
  label: string | null;
  mimeType: string | null;
  status: 'available' | 'unavailable';
  clipTime: number | null;
  uncertainty: number | null;
  reason: string | null;
}

export interface EncounterEvent {
  sourceIndex: number;
  ordinal: number | null;
  kind: string | null;
  clock: string | null;
  seconds: number | null;
  actor: string | null;
  target: string | null;
  canonical: EncounterCanonical;
}

export interface EncounterResponse {
  format: string;
  id: string;
  matchId: string;
  matchName: string;
  round: number;
  sourceEventIndex: number;
  description: string | null;
  event: EncounterEvent;
  clock: { eventPhase: string; segments: EncounterClockSegment[] };
  spatial: EncounterSpatial;
  video: EncounterVideo | null;
  citations: EncounterCitation[];
  omissions: EncounterOmission[];
  status: 'ok' | 'partial' | 'unavailable';
  coverage: {
    nativePositions: boolean;
    povVisibility: boolean;
    annotatedPositions: boolean;
    sourceKind: string;
    notes: string[];
  };
  decodedMap: string | null;
  decodedBuild: string | null;
}

/* ------------------------------------------------------------------------- *
 * Native replay contract (`native/1`).
 *
 * Positions are metres, time is seconds since preparation started, and tracks
 * are resampled at 5 Hz by the decoder. A resampled sample is an estimate, not
 * a captured packet. `heading` is null where the replay has no verified yaw.
 * Validation is attached to every round and to the match.
 * ------------------------------------------------------------------------- */

/** The sixth value marks an added row: standing still, or the last known pose held. */
export type NativeSample = [number, number, number, number, number | null, ('still' | 'held')?];

/**
 * Candidate stance transitions for one player. `raw` is always present and in
 * raw snapshot ticks; `timed` is elapsed seconds only when the round clock
 * passed the extractor's conservative phase-aware check.
 */
export interface NativeStanceTrack {
  raw: [number, number | null][];
  timed: [number, number | null][] | null;
  clockValidated: boolean;
  source?: string;
  valueScale?: string;
  uncertainty?: string;
}

export interface NativeFloor {
  name: string;
  zMin: number;
  zMax: number;
}

export interface NativePlayer {
  name: string;
  team: number | null;
  side: string | null;
  operator: string | null;
  profileId?: string | null;
}

export interface NativeEvent {
  t: number;
  timestampSource?: string | null;
  packetBracketed?: boolean | null;
  feedIndex?: number | null;
  clock?: string | null;
  phase?: string | null;
  type: string;
  label?: string | null;
  killer?: string | null;
  victim?: string | null;
  headshot?: boolean | null;
  killerPos?: [number, number, number] | null;
  victimPos?: [number, number, number] | null;
  victimPosT?: number;
  distance?: number | null;
  killerHeadingErrorDeg?: number | null;
}

export interface NativeGadget {
  owner: string;
  kind: string;
  track: NativeSample[];
  observedTrack?: NativeSample[];
}

/**
 * One observed object point the decoder could link to a roster slot. `operator`
 * is the linked player's parser name and `label` names a hypothesis, so it
 * always keeps its question mark.
 */
export interface NativeGadgetCandidate {
  time: number;
  x: number;
  y: number;
  z: number;
  operator: string;
  label: string;
  /** `header role` when the operator comes from the header role because the parser's operator label differs. Absent otherwise (and on older payloads). */
  basis?: string;
}

/**
 * `heading` is the recorded facing at the shot in degrees, or null. `pitch` is the recorded view pitch in degrees,
 * positive looking up, or null/absent when the build is unchecked or no reading was near the shot. Neither is a bullet path.
 */
export interface NativeShotPosition { owner: string; time: number; x: number; y: number; z: number; heading?: number | null; pitch?: number | null }

/**
 * One breach-related object lifecycle (`breach-objects/1`). `kind` is a layout
 * hypothesis: `charge` and `reinforcement?` are unnamed layouts identified by
 * association only; `thermite` (owner Thermite in every linked handle) and
 * `wall-charge` (owner shared by several operators, so no gadget is named) are
 * placed on breakable lanes (`native_tracks/34`). `x/y/z` is the resting position first observed at `restAt`;
 * `from*` is the first observed position. `endAt` is when the record ends,
 * never a cause. `owner` is null when the object has no unique roster link.
 */
export interface NativeBreachObject {
  kind: 'selma' | 'charge' | 'battery' | 'claw' | 'reinforcement?' | 'thermite' | 'wall-charge';
  layout: string;
  owner: string | null;
  operator: string | null;
  observedAt: number;
  restAt: number;
  x: number; y: number; z: number;
  fromX: number; fromY: number; fromZ: number;
  endAt: number | null;
}

export interface NativeRoundValidation {
  pawnsMapped?: number | null;
  deathsWithin2s?: number | null;
  killsUnder45m?: number | null;
  headingWithin30Pct?: number | null;
}

export interface NativeRound {
  trackRate?: 'full' | '5hz';
  prepPoses?: Record<string, NativeSample[]>;
  number: number;
  site?: string | null;
  winner?: number | null;
  sides?: Record<string, string | null>;
  possibleProne?: Record<string, [number, number][]>;
  players: NativePlayer[];
  tracks: Record<string, NativeSample[]>;
  /** Times a player takes over another body; no step into one is movement. */
  shellSwitches?: Record<string, number[]>;
  stance?: Record<string, NativeStanceTrack>;
  health?: HealthTracks;
  ammo?: NativeAmmo;
  gadgets?: NativeGadget[];
  /** Roster-linked object observations, separate from the moving `gadgets`. */
  gadgetCandidates?: NativeGadgetCandidate[];
  /** Breach-related object lifecycles; absent on older caches and unsupported builds. */
  breachObjects?: { schema: 'breach-objects/1'; objects: NativeBreachObject[] };
  /** Candidate floor position from an objective snapshot, not a decoded carrier or plant start. */
  plantedDefuser?: { x: number; y: number; z: number; observedAt: number; source: 'plant_snapshot' };
  shotPositions?: NativeShotPosition[];
  /** Game build of the recording, and the fields nobody has checked on it. */
  build?: string | null;
  unsupportedFields?: string[];
  events: NativeEvent[];
  validation: NativeRoundValidation;
  ticksPerSecond?: number;
  prepSeconds?: number;
  durationSeconds?: number;
  map?: string | null;
}

export interface NativeFootprintCell {
  floor: string;
  cx: number;
  cy: number;
  x: number;
  y: number;
  count: number;
}

export interface NativeValidationCheck {
  name: string;
  value: number | null;
  threshold: number;
  pass: boolean;
  detail: string;
}

export interface NativeValidation {
  status: 'validated' | 'partial' | 'unvalidated' | string;
  thresholds?: Record<string, number>;
  summary?: Record<string, { min: number; max: number }>;
  rounds?: { round: number | null; pass: boolean; checks: NativeValidationCheck[] }[];
}

export interface NativeMatchMeta {
  id?: string;
  name?: string;
  key?: string;
  map?: string | null;
  map_guess?: { name: string; slug?: string | null; source?: string | null } | null;
  version?: string | null;
  recordingPlayer?: string | null;
  finalScore?: { us: number; them: number };
  teamNames?: string[];
}

export interface NativePayload {
  fileRevisions?: Record<string, string>;
  schema: string;
  extractor?: string;
  source?: string;
  match: NativeMatchMeta;
  players: { name: string; team?: number | null; isRecorder?: boolean }[];
  rounds: NativeRound[];
  bounds: { x: [number, number]; y: [number, number]; floors: NativeFloor[] };
  footprint: NativeFootprintCell[];
  validation: NativeValidation;
  coverage?: Record<string, boolean>;
  provenance?: Record<string, unknown>;
  caveats?: string[];
  cacheKey?: string;
  cached?: boolean;
  activeRound?: number;
  active?: NativeRound | null;
}

export interface BlueprintCalibration {
  schema: string;
  map: string;
  build: string | null;
  sheet: number;
  world: [[number, number], [number, number]];
  pixels: [[number, number], [number, number]];
  savedAt?: string;
  method?: string;
}

/* ------------------------------------------------------------------------- *
 * Coaching contract (`siege-coaching/1`).
 * ------------------------------------------------------------------------- */

export interface CoachingJump {
  round: number | null;
  t: number | null;
  clock: string | null;
  players: string[];
  eventId?: string | null;
  floor?: string | null;
}

export interface CoachingFinding {
  id: string;
  category: string;
  severity: 'positive' | 'high' | 'medium' | 'low' | 'info' | string;
  impact: number;
  title: string;
  whyItMatters: string;
  round: number | null;
  t: number | null;
  clock: string | null;
  phase?: string | null;
  players: string[];
  subject?: string | null;
  evidence: Record<string, unknown>;
  thresholds?: Record<string, unknown>;
  method?: string;
  limit?: string;
  jump: CoachingJump;
}

export interface CoachingHeatCell {
  floor: string;
  cx: number;
  cy: number;
  x: number;
  y: number;
  count: number;
  dwellS: number;
}

export interface CoachingFloorRun {
  floor: string;
  start: number;
  end: number;
  seconds: number;
}

export interface CoachingSpeedPhase {
  distanceM: number;
  seconds: number;
  avgSpeed: number | null;
}

export interface CoachingFloorTransition {
  from: string;
  to: string;
  t: number;
  clock?: string | null;
}

export interface CoachingPosition {
  samples: number;
  firstT: number | null;
  lastT: number | null;
  distanceM: number | null;
  distance2D: number | null;
  stationaryS: number | null;
  coveredSeconds?: number | null;
  avgSpeed: number | null;
  speedByPhase: Record<string, CoachingSpeedPhase>;
  floorTimeline: CoachingFloorRun[];
  floorTransitions?: CoachingFloorTransition[];
  heatmapsByPhase?: Record<string, CoachingHeatCell[]>;
}

export interface CoachingSpacingFloorGroup {
  floor: string;
  count: number;
  names: string[];
}

export interface CoachingSpacingTeam {
  team: number;
  side: string | null;
  count: number;
  rosterCount?: number;
  trackedCount?: number;
  untracked?: string[];
  coverage?: number | null;
  centroid: [number, number] | null;
  spread: number | null;
  sameFloor: number;
  floor: string | null;
  floorGroups?: CoachingSpacingFloorGroup[];
  minPair: number | null;
  sameFloorMinPair?: number | null;
  crossFloorMinPair?: number | null;
  crossFloorPairs?: number;
}

export interface CoachingSpacingSample {
  t: number;
  teams: CoachingSpacingTeam[];
}

export interface CoachingTempo {
  siteFloor: string | null;
  objective: { x: number; y: number; z: number; floor: string | null } | null;
  footprintCells: number;
  footprintSource?: string;
  attackerSamples?: number;
  entryT: number | null;
  entryClock: string | null;
  entryActionClock: number | null;
  nearObjectiveT: number | null;
  nearObjectiveClock: string | null;
  plantT: number | null;
  plantClock: string | null;
  verdict: string;
  slow: boolean | null;
  rushed: boolean | null;
  firstEntryPlayer: string | null;
  firstNearPlayer: string | null;
}

export interface CoachingRoamDefender {
  name: string;
  maxDistance: number;
  maxDistanceT: number | null;
  maxDistanceClock: string | null;
  floorTransitions?: CoachingFloorTransition[];
}

export interface CoachingRoamDeath {
  t: number;
  clock: string | null;
  player: string;
  killer: string;
  distance: number;
  roamDeath: boolean;
  position: { x: number; y: number; z: number; floor: string | null } | null;
}

export interface CoachingLateRotation {
  player: string;
  t: number;
  clock: string | null;
  distance: number;
  reason: string;
  position: { x: number; y: number; z: number; floor: string | null } | null;
  floor?: string | null;
  objectiveFloor?: string | null;
  nearestSupport?: string | null;
  nearestSupportDistance?: number | null;
  nearestSupportFloor?: string | null;
  supportSameFloor?: boolean | null;
}

export interface CoachingRoam {
  objective: { x: number; y: number; z: number; floor: string | null } | null;
  defenders: CoachingRoamDefender[];
  deaths: CoachingRoamDeath[];
  lateRotations: CoachingLateRotation[];
}

export interface CoachingOperatorRole {
  role: string;
  question: string;
  covered: boolean;
  picks?: { operator: string; name: string }[];
}

export interface CoachingOperatorGap {
  team: number;
  side: string | null;
  lineup: { name: string; operator: string | null }[];
  roles: CoachingOperatorRole[];
  uncovered: string[];
}

export interface CoachingPlayerKost {
  kill: boolean;
  objective: boolean;
  objectiveVerified?: boolean;
  objectiveConfirmed?: boolean;
  objectiveNote?: string | null;
  survived: boolean;
  traded: boolean;
  kost: boolean;
  kostConfirmed?: boolean;
  kostWithUnverifiedObjective?: boolean;
}

export interface CoachingPlayerStats {
  name: string;
  team: number | null;
  side: string | null;
  operator: string | null;
  kills: number;
  deaths: number;
  openingKill: boolean;
  openingDeath: boolean;
  tradeKills: number;
  tradedDeaths: number;
  untradedDeaths: number;
  tradeDifferential: number;
  multikills: number;
  multikillKills: number;
  clutchesWon: number;
  clutchesLost: number;
  kost: CoachingPlayerKost;
  isolatedDeaths: number;
  roamDeaths: number;
  survived: boolean;
  position: CoachingPosition;
}

export interface CoachingAdvantageSnapshot {
  t: number;
  clock: string | null;
  score: string;
  advantage: number;
  playable?: boolean;
}

export interface CoachingManAdvantage {
  team: number;
  side: string | null;
  player: string;
  first: CoachingAdvantageSnapshot;
  peak: CoachingAdvantageSnapshot;
  final: CoachingAdvantageSnapshot;
}

export interface CoachingTeamStats {
  team: number;
  side: string | null;
  players: string[];
  kills: number;
  deaths: number;
  eligibleDeaths?: number;
  openingKills: number;
  openingPickPlayers?: string[];
  openingDeaths: number;
  tradeKills: number;
  tradedDeaths?: number;
  untradedDeaths: number;
  tradeDifferential: number;
  manAdvantage: CoachingManAdvantage | null;
  convertedAdvantage: boolean | null;
  lostAdvantage: boolean | null;
  won: boolean | null;
}

export interface CoachingDeath {
  t: number;
  clock: string | null;
  phase: string | null;
  killer: string;
  victim: string;
  victimTeam: number;
  victimFloor?: string | null;
  position: { x: number; y: number; z: number; floor: string | null; source?: string; ageS?: number } | null;
  eventId?: string | null;
  victimPoseSource?: string | null;
  victimPoseAgeS?: number | null;
  victimTrackPoseAgeS?: number | null;
  victimPoseUnchangedS?: number | null;
  nearestTeammate: string | null;
  nearestDistance: number | null;
  nearestFloor?: string | null;
  nearestPoseSource?: string | null;
  nearestPoseAgeS?: number | null;
  nearestPoseUnchangedS?: number | null;
  nearestSameFloorTeammate?: string | null;
  nearestSameFloorDistance?: number | null;
  nearestSameFloorPoseAgeS?: number | null;
  sameFloor: boolean;
  isolated: boolean | null;
  unknownReason?: string | null;
}

export interface CoachingTradeRecord {
  t: number;
  clock: string | null;
  killer: string;
  victim: string;
  eventId?: string | null;
  replyWindowS?: number;
  responseRule?: string;
  avenger: string | null;
  tradedAt: number | null;
  tradedAtClock?: string | null;
  avengerEventId?: string | null;
  replyAgeS?: number | null;
}

export interface CoachingPlayerTrades {
  tradeKills: number;
  deathTrades: CoachingTradeRecord[];
  untradedDeaths: CoachingTradeRecord[];
  untraded: number;
  tradedDeaths: number;
  tradeDifferential: number;
}

export interface CoachingMultikill {
  player: string;
  t: number;
  endT: number;
  clock: string | null;
  count: number;
  victims: string[];
}

export interface CoachingClutch {
  player: string;
  team: number;
  side: string | null;
  t: number;
  clock: string | null;
  startT: number;
  endT: number;
  enemies: number;
  won: boolean | null;
  outcome: 'won' | 'lost' | 'unknown';
  endReason: string;
  trigger: string;
  killsDuring: number;
}

export interface CoachingOpening {
  t: number;
  clock: string | null;
  killer: string;
  victim: string;
  killerTeam: number;
  victimTeam: number;
  headshot: boolean | null;
}

export interface CoachingFeedUntimedRecord {
  feedIndex?: number | null;
  eventPosition: number;
  kind: string;
  clock: string | null;
  killer: string | null;
  victim: string | null;
  reason: string;
}

export interface CoachingFeedSummary {
  kills: number;
  deaths: number;
  timed: number;
  untimed: number;
  untimedRecords: CoachingFeedUntimedRecord[];
  order: string;
}

export interface CoachingOccupancyFloor {
  floor: string;
  seconds: number;
  samples: number;
  share: number | null;
  members?: string[];
}

export interface CoachingOccupancyPhase {
  phaseSeconds: number;
  denominatorS: number;
  trackedSeconds: number;
  coverage: number | null;
  trackedMembers: string[];
  floors: CoachingOccupancyFloor[];
}

export interface CoachingPlayerOccupancyPhase {
  phaseSeconds: number;
  trackedSeconds: number;
  coverage: number | null;
  floors: CoachingOccupancyFloor[];
}

export interface CoachingOccupancy {
  source: string;
  denominator: string;
  phases: { name: string; start: number; end: number }[];
  teams: {
    team: number;
    side: string | null;
    rosterCount: number;
    phases: Record<string, CoachingOccupancyPhase>;
  }[];
  players: Record<string, {
    name: string;
    team: number | null;
    side: string | null;
    phases: Record<string, CoachingPlayerOccupancyPhase>;
  }>;
}

export interface CoachingRouteBin {
  t: number;
  phase: string;
  x: number;
  y: number;
  z: number;
  floor: string | null;
  source: string;
}

export interface CoachingRoute {
  name: string;
  team: number | null;
  side: string | null;
  stepSeconds: number;
  bins: CoachingRouteBin[];
}

export interface CoachingStoryItem {
  kind: 'finding' | 'spacing';
  category: string;
  severity: string;
  impact: number;
  title: string;
  t: number | null;
  clock: string | null;
  players: string[];
  evidence: Record<string, unknown>;
  jump: CoachingJump;
}

export interface CoachingSpacingChange {
  team: number;
  side: string | null;
  t: number;
  clock: string | null;
  from: number;
  to: number;
  delta: number;
  windowS: number;
  players: string[];
  tracked?: number | null;
  rosterCount?: number | null;
}

export interface CoachingResponseRule {
  windowS: number;
  source: string;
  method: string;
}

export interface CoachingRound {
  number: number;
  site: string | null;
  sides: Record<string, string | null> | null;
  winner: number | null;
  durationSeconds: number;
  prepSeconds: number;
  plantT: number | null;
  opening: CoachingOpening | null;
  kills: unknown[];
  deaths: CoachingDeath[];
  trades: Record<string, CoachingPlayerTrades>;
  multikills: CoachingMultikill[];
  clutches: CoachingClutch[];
  manAdvantage: {
    team: number;
    side: string | null;
    aliveAtEnd: number;
    manAdvantage: CoachingTeamStats['manAdvantage'];
    converted: boolean | null;
    lostAdvantage: boolean | null;
  }[];
  kost: Record<string, CoachingPlayerKost>;
  playerStats: Record<string, CoachingPlayerStats>;
  teamStats: CoachingTeamStats[];
  positions: Record<string, CoachingPosition>;
  heatmaps: Record<string, CoachingHeatCell[]>;
  spacing: CoachingSpacingSample[];
  spacingChanges?: CoachingSpacingChange[];
  feed?: CoachingFeedSummary;
  occupancy?: CoachingOccupancy;
  routes?: Record<string, CoachingRoute>;
  story?: CoachingStoryItem[];
  tempo: CoachingTempo;
  roam: CoachingRoam;
  setup?: {
    siteFloor: string | null;
    objective: { x: number; y: number; z: number; floor: string | null } | null;
    source: string;
  };
  operatorGaps: CoachingOperatorGap[];
  findings: CoachingFinding[];
  validation: NativeRoundValidation | null;
}

export interface CoachingPlayerAggregate {
  name: string;
  rounds: number;
  kills: number;
  deaths: number;
  openingKills: number;
  openingDeaths: number;
  tradeKills: number;
  tradedDeaths: number;
  untradedDeaths: number;
  tradeDifferential: number;
  multikills: number;
  multikillKills: number;
  clutchesWon: number;
  clutchesLost: number;
  kostRounds: number;
  kostRate: number | null;
  kostRoundsWithUnverifiedObjective?: number;
  kostRateWithUnverifiedObjective?: number | null;
  isolatedDeaths: number;
  roamDeaths: number;
  survivedRounds: number;
  distanceM: number | null;
  distanceRounds?: number;
  stationaryS: number | null;
  avgSpeed: number | null;
  sides: Record<string, number>;
  operators: Record<string, number>;
  sites: Record<string, number>;
}

export interface CoachingTeamAggregate {
  team: number;
  side: string | null;
  rounds: number;
  wins: number;
  kills: number;
  deaths: number;
  tradeKills: number;
  untradedDeaths: number;
  tradeDifferential: number;
  manAdvantageRounds: number;
  manAdvantageConverted: number;
  manAdvantageLost: number;
  openingKills: number;
  openingDeaths: number;
  conversionRate: number | null;
}

export interface CoachingResponse {
  fileRevisions?: Record<string, string>;
  schema: string;
  matchId?: string | null;
  matchKey?: string | null;
  player: string;
  nativeSchema?: string;
  nativeValidation?: string;
  heatmapRegistration?: string | null;
  rounds: CoachingRound[];
  aggregate: {
    players: Record<string, CoachingPlayerAggregate>;
    teams: Record<string, CoachingTeamAggregate>;
  };
  recorderFocus: {
    doWell: CoachingFinding[];
    fix: CoachingFinding[];
    criteria: string;
  };
  limits: string[];
  roleChecks: Record<string, { name: string; operators: string[]; question: string }[]>;
  responseRules?: Record<string, CoachingResponseRule>;
  storyCriteria?: string;
  activeRound?: number;
}

/** One placement within 5 m of a death, observation only (docs/DEATH_PATTERNS.md). */
export interface DeathPatternSetup {
  label: string;
  operator: string;
  distance: number;
  age: number;
  time: number;
  point: [number, number, number];
  /** `header role` when the operator comes from the header role, as on the candidate. */
  basis?: string;
}

export interface DeathPatternRow {
  matchId: string;
  matchName: string | null;
  playedAt: string | null;
  round: number;
  file: string;
  revision: string;
  eventIndex: number;
  /** The decoded feed's event index, used by review links; null when the event has none. */
  feedIndex: number | null;
  t: number;
  clock: string | null;
  phase: string | null;
  /** The verified display name this player had in that match, for renamed accounts. */
  player: string;
  side: string | null;
  operator: string | null;
  floor: string;
  point: [number, number, number];
  room: string | null;
  roomDistance: number | null;
  setupCount: number;
  setups: DeathPatternSetup[];
}

export type DeathPatternKind = 'setup' | 'room' | 'area';

export interface DeathPattern {
  id: string;
  kind: DeathPatternKind;
  map: string;
  mapName: string | null;
  floor: string;
  side: string | null;
  area: string | null;
  deaths: number;
  matches: number;
  nearSetup: number;
  rows: DeathPatternRow[];
}

export interface DeathPatternJob {
  state: 'idle' | 'running' | 'done';
  done: number;
  total: number;
  errorCount?: number;
  errors: { matchId: string; name: string; reason: string }[];
}

export interface DeathPatternsIdentity {
  status: 'profile' | 'name' | 'ambiguous';
  message?: string | null;
}

export interface DeathPatternsResponse {
  schema: string;
  player: string;
  identity: DeathPatternsIdentity;
  job: DeathPatternJob;
  thresholds: { minDeaths: number; minMatches: number; setupRadiusM: number; roomRadiusM: number };
  matches: {
    total: number;
    analysed: number;
    pending: number;
    considered: number;
    excluded: { matchId: string; name: string | null; reason: string }[];
  };
  excludedFiles: { matchId: string; name: string | null; file: string; reason: string }[];
  /** Files whose header does not give the match and round; never counted toward a pattern. */
  unidentified: { files: { matchId: string; name: string | null; file: string }[]; pending: number };
  deaths: {
    eligible: number;
    noTimedPosition: number;
    noSupportedFloor: number;
    onUnregisteredMaps: number;
    /** Deaths in unidentified recordings; copies cannot be told apart, so this may count one twice. */
    unidentified: number;
    total: number;
  };
  patterns: DeathPattern[];
}
