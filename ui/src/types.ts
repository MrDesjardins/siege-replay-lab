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
  /** Round numbers where the player is absent from the decoded roster. */
  absentRounds?: number[];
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

export type SpatialSampleSource = 'replay' | 'remembered_pose' | 'manual' | 'unknown';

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
  side?: 'own' | 'enemy' | null;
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
