/**
 * Pure text model for the optional decode diagnostics panel.
 * Everything here is candidate evidence; missing values stay visibly missing.
 */
import type { DecodeDiagnostics, DecodeResponse, DiagnosticPlacement, DiagnosticPoint, DiagnosticWindow } from '../types';

export const DIAGNOSTICS_VERSION = 2;
export const SCOREBOARD_COLUMNS = ['kills', 'deaths', 'assists', 'fourth', 'score'] as const;

const REASONS: Record<string, string> = {
  unsupported_build: 'This game build is not supported.',
  unverified_on_build: 'This counter is not read on this game build.',
  unverified_match_type: 'Not checked on this match type for this game build.',
  build_mismatch: 'The replay header and the parser disagree about the game build.',
  unreadable: 'The replay file could not be read.',
  zstandard_missing: 'The decompression library is not installed.',
  file_too_large: 'The replay file is larger than the diagnostics limit.',
  too_many_chunks: 'The replay has more compressed pieces than the diagnostics limit.',
  stream_too_large: 'The replay decompresses to more than the diagnostics limit.',
  too_many_records: 'The replay has more tagged records than the diagnostics limit.',
  time_budget_exceeded: 'Diagnostics ran out of time.',
  out_of_memory: 'Diagnostics ran out of memory.',
  analysis_failed: 'The replay data could not be analysed.',
  chunks_skipped: 'Some compressed pieces could not be read and were skipped.',
  empty_roster: 'The parser listed no players.',
  no_snapshot_frames: 'No snapshot frames were found.',
  no_joined_players: 'No listed player could be joined to a scoreboard row.',
  no_profile: 'The player has no profile to join on.',
  ambiguous_profile: 'Two listed players share one profile.',
  ambiguous_name: 'Two listed players share one name.',
  no_identity_block: 'No single identity record matches this player.',
  missing_baseline: 'No starting scoreboard block was found.',
  incomplete_baseline: 'The starting scoreboard block is cut off.',
  multiple_baselines: 'More than one starting scoreboard block was found.',
  duplicate_reference: 'Two players share one scoreboard reference.',
  match_type_13: 'Not compared: scoreboard counters and the kill feed differ widely on match type 13, for reasons not known.',
  match_type_unknown: 'Not compared: the match type is unknown.',
  match_type_conflict: 'Not compared: the replay header and the parser disagree about the match type.',
  no_calibrated_segment: 'No countdown segment could be calibrated.',
  no_timer_groups: 'No millisecond timer groups were found.',
  unmatched_packet: 'Not inside a timer group, so it has no time of its own.',
  no_subsequent_group: 'No timer group follows this write.',
  no_later_reset: 'No calibrated timer reset follows this write.',
  clock_unavailable: 'The candidate clock is unavailable.',
  scoreboard_unavailable: 'The scoreboard could not be read.',
  too_few_groups: 'Too few timer groups to calibrate.',
  countdown_drift: 'The countdown drifted from its segment.',
  no_unique_score_gain: 'No team gained exactly one point alone, so no winner is named.',
  unresolved: 'The parser could not resolve a winner.',
  objective_actor_unknown: 'The objective actor is unknown, so no win condition is written.',
  objective_actor_conflict: 'The objective actor conflicts with the winner.',
  winner_unresolved: 'Unresolved because there is no winner.',
  scoreboard_roster_mismatch: 'Parser stats are withheld: scoreboard slots do not match the roster.',
  feed_name_off_roster: 'A feed name is not in the roster.',
};

export function reasonText(code: string | null | undefined): string {
  if (!code) return '';
  return REASONS[code] ?? `Reason: ${code}`;
}

type ScoreboardFields = NonNullable<DecodeDiagnostics['scoreboard']['players'][number]['fields']>;

/** One counter cell. A counter that was left out reads "not read", never zero. */
export function scoreboardCell(fields: ScoreboardFields, name: typeof SCOREBOARD_COLUMNS[number]): string {
  const field = fields[name];
  if (!field) return 'not read';
  return field.writeCount ? `${field.baseline} → ${field.last}` : `${field.baseline} (no write)`;
}

export interface DiagnosticsTarget {
  file: string;
  revision: string;
}

/** The exact file and revision a round came from, or null when the payload cannot say. */
export function diagnosticsTarget(decode: DecodeResponse, index: number): DiagnosticsTarget | null {
  const file = decode.files?.[index];
  const revision = decode.rounds[index]?.fileRevision;
  return file && revision && decode.files?.length === decode.rounds.length ? { file, revision } : null;
}

export function diagnosticsKey(matchId: string, target: DiagnosticsTarget): string {
  return JSON.stringify([matchId, target.file, target.revision]);
}

/** A response this UI can read, for the revision that was asked. */
export function readableDiagnostics(data: unknown, revision: string): data is DecodeDiagnostics {
  const value = data as Partial<DecodeDiagnostics> | null | undefined;
  return value?.version === DIAGNOSTICS_VERSION && value.fileRevision === revision
    && Boolean(value.parser && value.scoreboard && value.feedComparison && value.clock && value.objective?.counter);
}

export function parserNotes(parser: DecodeDiagnostics['parser']): string[] {
  const notes: string[] = [];
  if (!parser.partialReported) {
    notes.push('The parser reported no partial codes. Older parser output looks the same, so this is not a verification.');
  }
  const { partial } = parser;
  if (partial.winner) notes.push(`Winner: ${reasonText(partial.winner)}`);
  if (partial.winCondition) notes.push(`Win condition: ${reasonText(partial.winCondition)}`);
  if (partial.stats) notes.push(`Stats: ${reasonText(partial.stats)}`);
  if (partial.oneVx) notes.push(`1vX: ${reasonText(partial.oneVx)}`);
  if (partial.offRosterNames) notes.push(`Feed names missing from the roster: ${partial.offRosterNames}.`);
  if (parser.winnerFlags > 1) notes.push('Conflict: the parser marks both teams as winners.');
  if (parser.winConditions.length) {
    notes.push(`Parser win condition (not verified): ${parser.winConditions.join(', ')}.`);
  }
  return notes;
}

const seconds = (value: number | null) => value === null ? 'unknown' : `${value.toFixed(2)} s`;
const countdown = (ms: number | null) => ms === null ? 'unknown' : `${(ms / 1000).toFixed(3)} s`;

export function groupText(point: DiagnosticPoint | null): string {
  if (!point) return 'none';
  return `${point.phase ?? 'unknown phase'}, countdown ${countdown(point.countdownMs)} at table ${seconds(point.tableS)}`;
}

export function writeText(row: DiagnosticPlacement): string {
  return row.write.status === 'ok'
    ? `Table ${seconds(row.write.tableS)} (${row.write.phase ?? 'unknown phase'})`
    : reasonText(row.write.reason) || 'Time unknown.';
}

/** The next reset is its own observation. It does not say what caused the change. */
export function nextResetText(row: DiagnosticPlacement, resets: DiagnosticWindow[]): string {
  const reset = resets.find(entry => entry.segment === row.nextResetSegment);
  return reset ? resetText(reset) : reasonText(row.nextResetReason) || 'Unknown.';
}

export function resetText(window: DiagnosticWindow): string {
  return `Countdown ${countdown(window.countdownStartMs)} begins at table ${seconds(window.firstTableS)}`;
}

export function playerText(row: { playerIndex: number; name: string | null; side: string | null }): string {
  return `${row.name ?? `Player ${row.playerIndex + 1}`}${row.side ? ` (${row.side})` : ''}`;
}
