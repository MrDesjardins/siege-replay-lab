/**
 * API and domain types for the local Replay Lab service.
 *
 * The shapes mirror PLAN.md's phase-one contract and review.py. Everything
 * coming from the service is treated as untrusted: fields that are optional in
 * the contract are optional here, and the UI never invents missing data.
 */

export interface MatchSummary {
  id: string;
  name: string;
  files: string[];
}

export interface MatchesResponse {
  matches: MatchSummary[];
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
  number: number;
  site?: string | null;
  players?: RoundPlayer[] | string[];
  events?: DecodeEvent[];
  score?: RoundScore | [number, number] | null;
  map?: string | null;
  /** Gate 2/3 payload. Present only on services that publish validated tracks. */
  spatial?: SpatialRoundData | null;
}

export interface Coverage {
  positions: boolean;
  visibility: boolean;
}

export interface DecodeResponse {
  id: string;
  name: string;
  players: string[];
  recordingPlayer: string | null;
  rounds: DecodeRound[];
  coverage: Coverage;
  map?: string | null;
  build?: string | null;
}

export interface PersonalEvent {
  event_index: number;
  clock?: string | null;
  killer?: string | null;
  victim?: string | null;
  alive_before: [number, number];
  seconds_since_team_kill?: number;
  answered_by?: { player: string; clock?: string | null };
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
