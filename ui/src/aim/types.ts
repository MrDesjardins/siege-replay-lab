/**
 * Aim hub contract types — docs/AIM_API.md (v1). Keep in step with the contract;
 * anything the engine may not know is `null` with a sibling `reasons` entry.
 */

export type Vec2 = [number, number];

/** Raw `aim_stats.rate_interval` dict used by breakdown rows and match summaries. */
export interface RateInterval {
  /** Posterior point estimate (same as `mean`). */
  value?: number | null;
  mean: number | null;
  lo: number | null;
  hi: number | null;
  n: number;
  successes?: number;
  known?: number;
  total?: number;
  raw?: number | null;
}

export interface AimProgressError {
  match: string;
  error: string;
}

export interface AimStatus {
  matchesInRoot: number;
  matchesStored: number;
  importing: boolean;
  progress?: {
    done: number;
    total: number;
    current?: string | null;
    errors?: AimProgressError[];
  } | null;
  players: { name: string; matches: number; isRecorder?: boolean; profileId?: string | null; aliases?: string[] }[];
  defaultPlayer?: string | null;
  pending?: { matchId: string; name: string; reason: 'new' | 'changed' }[];
  /** In-memory failed jobs, including the verified file scope to retry. */
  failed?: { matchId: string; name?: string | null; reason: string; fingerprint?: string | null; files?: string[] }[];
  lastErrors?: { matchId: string; name: string; error: string }[];
}

export type KpiKey =
  | 'duel_win'
  | 'headshot_rate'
  | 'facing_at_death'
  | 'abs_horizontal_error_deg'
  | 'time_to_align_ms'
  | 'opening_duel_win'
  | (string & {});

export interface TrendPoint {
  matchId: string;
  playedAt: string;
  mapName?: string | null;
  value: number | null;
  n: number;
  known?: number;
  total?: number;
}

export interface RollingPoint {
  index: number;
  playedAt: string;
  matchId?: string;
  engagementId?: number;
  value: number | null;
  n: number;
}

export interface Kpi {
  eligible?: number;
  key: KpiKey;
  label: string;
  unit: string; // '%' (value is 0..1), 'deg', 'ms'
  value: number | null;
  lo: number | null;
  hi: number | null;
  n: number;
  trend: TrendPoint[];
  rolling?: RollingPoint[];
  minN?: number;
  known?: number;
  total?: number;
  reason?: string | null;
}

export interface BiasAxis {
  verdict: 'left' | 'right' | 'high' | 'low' | 'none' | 'insufficient' | (string & {});
  median: number | null;
  lo: number | null;
  hi: number | null;
  n: number;
  eligible?: number;
  reason?: string | null;
}

export interface BreakdownRow {
  value: string | null;
  n: number;
  enough?: boolean;
  duelWin: RateInterval | null;
  headshot: RateInterval | null;
  medianAbsErrorDeg: number | null;
}

export interface Breakdown {
  key: string;
  label: string;
  rows: BreakdownRow[];
}

export interface FocusItem {
  title: string;
  detail: string;
  group: Record<string, unknown>;
  n: number;
  engagementIds: number[];
}

export interface Score {
  us: number;
  them: number;
}

export interface MatchValidation {
  status: 'validated' | 'partial' | 'unvalidated';
  excludedRounds: number[];
  reasons: Record<string, string[]>;
}

export interface RecentMatch {
  matchId: string;
  name: string;
  playedAt: string;
  map: string | null;
  mapName?: string | null;
  score: Score | null;
  won: boolean | null;
  rounds: number;
  engagements: number;
  kills: number;
  deaths: number;
  rawKills?: number;
  rawDeaths?: number;
  duelWins?: number;
  duelTotal?: number;
  duelWin: number | null;
  headshots: number;
  headshot?: RateInterval;
  headline?: string | null;
  validation?: MatchValidation;
}

export interface LockedTier {
  tier: string;
  label: string;
  reason: string;
}

export interface AimPlotCoverage {
  total: number;
  plotted: number;
  missingHorizontal: number;
  missingPaired: number;
  /** Fights with a paired elimination-anchor heading (tierA/7+). */
  killPlotted?: number;
  /** Fights without a stored elimination-pairing check. */
  killNotComputed?: number;
}

/**
 * Recorded heading and observed pitch at one yaw tick at the elimination
 * anchor (outcome time). It is not a shot, impact or crosshair: no fire or hit
 * data exists, and feed times can trail the shot by about a second.
 */
export interface AimPlotKill {
  t: number | null;
  /** Signed head-widths; positive = recorded heading right of the target. */
  horizontalErrorHead: number;
  /** Signed head-widths at the same yaw tick; positive = above (equal eye height). */
  verticalErrorHead: number;
  horizontalErrorDeg: number | null;
  verticalErrorDeg: number | null;
  /** Pawn record that supplied the heading (body-layout b803 etc. may hold a view-rotation fallback; b801/38xx are view-layout). */
  yawSource?: string | null;
}

export interface AimPlotPoint {
  engagementId: number;
  matchId: string;
  round: number;
  clock: string | null;
  t: number | null;
  outcome: Outcome | (string & {});
  playerOp: string | null;
  enemyOp: string | null;
  side: string | null;
  distanceM: number | null;
  distanceBand: string | null;
  motion: string | null;
  role: string | null;
  contactSource: 'detected' | 'fallback' | null;
  /** Signed head-widths at contact; positive = recorded heading right of the target. */
  horizontalErrorHead: number | null;
  /** Signed head-widths at the same observed yaw tick; positive = above. */
  verticalErrorHead: number | null;
  horizontalErrorDeg: number | null;
  verticalErrorDeg: number | null;
  yawSource?: string | null;
  /** Kill-feed headshot flag for the elimination (true/false), null when unknown. Not a hit location. */
  headshot?: boolean | null;
  /** Heading and pitch at the elimination anchor, or null/absent when not paired. */
  kill?: AimPlotKill | null;
}

export interface AimPlot {
  points: AimPlotPoint[];
  coverage: AimPlotCoverage;
}

export interface AimOverview {
  playableExample?: { matchId: string; engagementId: number } | null;
  player: string;
  totals: { matches: number; rounds: number; engagements: number; kills: number; deaths: number; rawKills?: number; rawDeaths?: number };
  kpis: Kpi[];
  bias?: { horizontal?: BiasAxis; vertical?: BiasAxis } | null;
  plot?: AimPlot | null;
  breakdowns: Breakdown[];
  focus: FocusItem[];
  recent: RecentMatch[];
  locked: LockedTier[];
  thresholds?: { kpiMinN: number; groupMinN: number; focusMinN: number; biasMinN: number };
}

export type Outcome = 'won' | 'lost' | 'traded' | 'none';
export type EventClass = 'duel' | 'team_kill' | 'suicide' | 'posthumous' | 'unknown_killer' | 'contact';

export interface EngagementSummary {
  healthAtAnchor?: Partial<Record<'player' | 'enemy', import('../lib/health').HealthReading>>;
  id: number;
  matchId: string;
  round: number;
  clock: string | null;
  t: number;
  enemy: string;
  enemyOp: string | null;
  playerOp: string | null;
  /** Candidate stance labels at the contact anchor, from validated timed rows. */
  playerStance?: string | null;
  enemyStance?: string | null;
  outcome: Outcome | (string & {});
  confidence: 'kill_anchored' | 'proximity_only' | (string & {});
  /** How the contact anchor was found. `fallback` = no contact detected; aim is read 2 s before the kill. Missing/null = detected. */
  contactSource?: 'detected' | 'fallback' | null;
  /** Server-side Replay3D gate: a playback window plus usable position tracks. */
  playable?: boolean | null;
  player?: string;
  playerProfileId?: string | null;
  eventClass?: EventClass;
  playerDeathT?: number | null;
  enemyDeathT?: number | null;
  playerKilled?: boolean;
  playerDied?: boolean;
  excluded?: boolean;
  excludedReason?: string | null;
  nonDuelReason?: string | null;
  distanceM: number | null;
  distanceSource?: string | null;
  distanceSampleOffsetMs?: number | null;
  distanceKind?: '3d' | 'planar' | null;
  elevationRel: 'same floor' | 'above' | 'below' | (string & {}) | null;
  role: 'peeker' | 'holder' | 'both_moving' | 'both_static' | (string & {}) | null;
  headshot: boolean | null;
  motion: 'moving' | 'slow' | 'planted' | (string & {}) | null;
  horizontalErrorDeg: number | null;
  horizontalErrorHead: number | null;
  verticalErrorDeg?: number | null;
  verticalErrorHead?: number | null;
  plotVerticalErrorHead?: number | null;
  /** Same-tick pitch estimate (deg) paired with `plotVerticalErrorHead`. */
  plotVerticalErrorDeg?: number | null;
  plotT?: number | null;
  plotYawSource?: string | null;
  /** Pawn record of the contact yaw tick, known even when no vertical paired (tierA/7+). */
  yawSource?: string | null;
  /** Pawn record of the elimination yaw tick (tierA/7+). */
  killYawSource?: string | null;
  /** Raw horizontal offset (head-widths) at the elimination instant. Not a plot point: use `plotKillHorizontalErrorHead`. */
  horizontalErrorKillHead?: number | null;
  /** True when the row carries tierA/7 elimination-point rules (gap-checked, same tick); false/absent for older rows. */
  killPlotComputed?: boolean;
  /** Elimination plot point: horizontal and vertical at one yaw tick, null unless paired and gap-checked. */
  plotKillHorizontalErrorHead?: number | null;
  plotKillHorizontalErrorDeg?: number | null;
  plotKillT?: number | null;
  plotKillVerticalErrorHead?: number | null;
  plotKillVerticalErrorDeg?: number | null;
  plotKillYawSource?: string | null;
  verticalErrorKillDeg?: number | null;
  pitchDeg?: number | null;
  pitchKillDeg?: number | null;
  minAbsError2sDeg: number | null;
  timeToAlignMs: number | null;
  facingKiller: boolean | null;
  maxYawGapMs: number | null;
  /** Additive summary fields from the engine (absent on older indexes). */
  contactT?: number | null;
  endT?: number | null;
  horizontalErrorKillDeg?: number | null;
  peakYawSpeedDegS?: number | null;
  preAimMeanAbsDeg?: number | null;
  /** Nullable heading overshoot verdict; magnitude is derived from the stored series. */
  overshoot?: boolean | null;
  yawCoverage?: number | null;
  facingKillerErrorDeg?: number | null;
  opening?: boolean;
  reasons?: Record<string, string>;
}

export interface MatchInfo {
  matchId: string;
  name: string;
  playedAt: string;
  map: string | null;
  mapName?: string | null;
  score: Score | null;
  won: boolean | null;
  version?: string | null;
  validation?: MatchValidation;
}

export interface MatchRound {
  round: number;
  side: string | null;
  site: string | null;
  won: boolean | null;
  operator: string | null;
  engagements: EngagementSummary[];
  validated?: boolean;
  validationReasons?: string[];
}

export interface FeedbackItem {
  tone: 'good' | 'warn' | 'info' | (string & {});
  text: string;
  engagementIds: number[];
}

export interface AimMatch {
  match: MatchInfo;
  /** Stored index fingerprint these rows belong to; absent on older servers. */
  fingerprint?: string | null;
  player: string;
  roster?: { name: string; profileId?: string | null }[];
  rounds: MatchRound[];
  summary: {
    kills: number;
    deaths: number;
    rawKills?: number;
    rawDeaths?: number;
    duelWin: RateInterval | null;
    headshot: RateInterval | null;
    medianAbsErrorDeg: number | null;
  };
  feedback: FeedbackItem[];
}

/** XYZ provenance: true = observed, "still" = between two records at the same spot, "held" = last known, false = resampled, null/absent = unknown. */
export type PositionSample = [t: number, x: number, y: number, z: number, yaw: number | null, pitch?: number | null, observedPosition?: boolean | 'still' | 'held' | null];
/** Null position rows delimit gaps. */
export type TrackSample = PositionSample | [number, null, null, null, null, null?];

export interface EngagementActor {
  name: string;
  profileId?: string | null;
  deathT?: number | null;
  team: number;
  side: string | null;
  operator: string | null;
  role: 'player' | 'enemy' | 'teammate' | 'opponent' | (string & {});
  track: TrackSample[];
  health?: import('../lib/health').HealthTrack;
  yawSources?: (string | null)[];
  /** Additive: first stored row after the playback window, when available. */
  nextSampleT?: number | null;
  /** Additive: first observed position after the playback window, when available. */
  nextObservedT?: number | null;
  /** Candidate timed transitions (`[elapsedSeconds, 0|1|2|null]`) clipped to the encounter. */
  stance?: [number, number | null][];
  stanceTimebase?: 'elapsed' | (string & {});
  stanceUncertainty?: string;
  /** Recorded magazine markers clipped to the encounter; owner is inferred, not HUD. */
  ammo?: EngagementAmmo | null;
}

export interface EngagementAmmo {
  entity: string;
  ownerBasis?: string | null;
  /** `[elapsedSeconds, value]` at each recorded change. */
  samples: [number, number][];
  /** Times of recorded decrements (shots). */
  shots: number[];
  /** Times of upward jumps (reload or pickup). */
  reloads: number[];
}

export interface EngagementEvent {
  t: number | null;
  packetT?: number | null;
  packetBracketed?: boolean | null;
  timestampSource?: string | null;
  anchorMethod?: 'victim_last_sample' | 'kill_packet' | null;
  type: string;
  killer?: string | null;
  victim?: string | null;
  headshot?: boolean | null;
}

export type SeriesPoint = [number, number | null];

export interface EngagementDetail {
  engagement: EngagementSummary;
  map: string | null;
  mapName?: string | null;
  player?: string;
  playerProfileId?: string | null;
  window: EngagementWindow | null;
  actors: EngagementActor[];
  events: EngagementEvent[];
  defensiveSetup?: { x: number; y: number; z: number; floor: string; source: string; roamDistanceM: number } | null;
  series: { yawError: SeriesPoint[]; verticalError?: SeriesPoint[]; distance: SeriesPoint[]; speed: SeriesPoint[] };
}

export interface EngagementWindow {
  t0: number;
  t1: number;
  contactT: number | null;
  killT: number | null;
}

export type PlayableEngagement = EngagementDetail & { window: EngagementWindow };

export interface Map3DWall {
  a: Vec2;
  b: Vec2;
  thickness: number;
  kind: 'solid' | 'breakable' | (string & {});
}

export interface MapReferenceObject {
  outline: Vec2[];
  heightM: number;
  label: string;
  source: string;
  /** Confidence in the footprint interpretation. All heights are estimates. */
  confidence?: 'inferred' | 'ambiguous';
  color?: string;
}

export interface Map3DFloor {
  name: string;
  sheet: number;
  image?: string | null;
  zBase: number;
  height: number;
  zBand: Vec2 | null;
  imageCorners?: [Vec2, Vec2, Vec2, Vec2] | null;
  walls: Map3DWall[];
  windows?: Omit<Map3DWall, 'kind'>[];
  hatches: { center: Vec2; size: Vec2 }[];
  footprint: Vec2[];
  /** Optional static blueprint references in registered replay metres. */
  referenceObjects?: MapReferenceObject[];
}

/** One stair flight mined from saved climbs: `[x, y, treadZ]` cells in replay metres. */
export interface Map3DStairFlight {
  from: number;
  to: number;
  /** Floor names at mining time; the loader drops flights whose indices no longer match. */
  floors?: [string, string];
  zRange?: Vec2;
  cells: [number, number, number][];
  evidence?: { climbs: number; players: number; rounds: number; matches: number };
  confidence?: 'observed' | 'single-climb' | (string & {});
}

export interface Map3DStairs {
  schema: 'map3d-stairs/1' | (string & {});
  cell: number;
  method?: string | null;
  sources?: string[];
  caveats?: string[];
  flights: Map3DStairFlight[];
}

export interface Map3D {
  schema: 'map3d/1' | (string & {});
  map: string;
  registration: {
    status: 'fitted' | 'approximate' | 'unregistered' | (string & {});
    method?: string;
    matches?: string[];
    metrics?: Record<string, number>;
    pixelToWorld?: [[number, number, number], [number, number, number]] | null;
    passages?: { spans?: {
      floor: string; a: Vec2; b: Vec2; open: Vec2;
      /** Show the ends of this reviewed static passage as doorway trim. */
      reviewedDoor?: boolean;
    }[] };
  };
  floors: Map3DFloor[];
  outside?: { zBase: number } | null;
  caveats?: string[];
  /** Display-only stair flights mined from saved climbs; absent where none were observed. */
  stairs?: Map3DStairs | null;
}

export interface OverviewFilters {
  player?: string | null;
  map?: string | null;
  since?: string | null;
}
