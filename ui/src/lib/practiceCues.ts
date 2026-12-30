import { useCallback, useEffect, useRef, useState } from 'react';
import { knownMapSlug } from './mapLabels.ts';
import { roundFromFile } from './roundReadiness.ts';
import type { CoachingFinding, CoachingRound, MatchSummary } from '../types';
import type { SetupCueCandidate } from './setupReview.ts';

/**
 * Local practice cues saved from a coaching finding.
 *
 * A cue keeps the exact source context the finding was opened from: match,
 * round, source event identity or verified round-local time, player, map, site
 * and side. Cues never invent a position or a time for an untimed event; a
 * finding without either an event id or a finite `t` cannot be saved.
 *
 * Revisiting compares the cue only with compatible rounds that the current
 * decode actually has: same map/site, same side for the player, and a finding
 * of the same category. Missing rounds are reported as unavailable, not
 * guessed.
 */

export const PRACTICE_CUE_FORMAT = 'siege-practice-cues/1';
export const PRACTICE_CUE_STORAGE_KEY = 'siege-replay-lab.practice-cues.v1';
export const PRACTICE_CUE_MAX_CUES = 500;
export const PRACTICE_CUE_MAX_NOTE = 600;

export interface PracticeCueContext {
  matchId: string;
  matchName: string;
  file?: string | null;
  map: string | null;
  player: string;
  side: string | null;
  site: string | null;
  revision?: string;
}

export interface PracticeCue {
  id: string;
  matchId: string;
  matchName: string;
  file: string | null;
  map: string | null;
  round: number;
  player: string;
  eventId: string | null;
  t: number | null;
  clock: string | null;
  category: string;
  findingId?: string;
  revision?: string;
  title: string;
  side: string | null;
  site: string | null;
  players: string[];
  note: string;
  createdAt: string;
  updatedAt: string;
}

export type PracticeCueBuildResult =
  | { ok: true; cue: PracticeCue }
  | { ok: false; reason: string };

export function practiceCueId(
  cue: Pick<PracticeCue, 'matchId' | 'round' | 'player' | 'category' | 'eventId' | 't' | 'findingId' | 'revision'>,
): string {
  return JSON.stringify([
    cue.matchId,
    cue.round,
    cue.player,
    cue.category,
    cue.eventId ?? (cue.t === null ? null : `t:${cue.t}`),
    ...(cue.findingId && !cue.eventId ? [cue.findingId] : []),
    ...(cue.revision ? [cue.revision] : []),
  ]);
}

export function buildPracticeCue(
  finding: CoachingFinding,
  context: PracticeCueContext,
  now = new Date(),
): PracticeCueBuildResult {
  const matchId = context.matchId.trim();
  if (!matchId) return { ok: false, reason: 'No match identity is available for this decode.' };
  const player = (finding.subject || context.player).trim();
  if (!player) return { ok: false, reason: 'Select a player before saving a practice cue.' };
  if (!Number.isInteger(finding.round) || (finding.round ?? 0) < 1) {
    return { ok: false, reason: 'The finding has no round, so it cannot be revisited.' };
  }
  const eventId = finding.jump?.eventId ?? null;
  const t = typeof finding.t === 'number' && Number.isFinite(finding.t) ? finding.t : null;
  if (!eventId && t === null) {
    return {
      ok: false,
      reason: 'This finding has no event identity or verified round time. It is not saved as an exact cue.',
    };
  }
  const base = {
    matchId,
    matchName: context.matchName.trim() || matchId,
    file: context.file?.trim() || null,
    map: context.map?.trim() || null,
    round: finding.round as number,
    player,
    eventId,
    t,
    clock: finding.clock ?? finding.jump?.clock ?? null,
    category: finding.category,
    findingId: finding.id,
    revision: context.revision,
    title: finding.title,
    side: player === context.player ? context.side : null,
    site: context.site,
    players: [...new Set(finding.jump?.players ?? finding.players ?? [])].slice(0, 16),
  };
  const stamp = now.toISOString();
  return {
    ok: true,
    cue: {
      ...base,
      id: practiceCueId(base),
      note: '',
      createdAt: stamp,
      updatedAt: stamp,
    },
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function readString(value: unknown, max: number, allowEmpty: boolean): string | null {
  if (typeof value !== 'string' || value.length > max) return null;
  if (!allowEmpty && value.trim().length === 0) return null;
  return value;
}

function readNullableString(value: unknown, max: number): string | null | undefined {
  if (value === null || value === undefined) return null;
  if (typeof value !== 'string' || value.length > max) return undefined;
  return value;
}

function validateCue(value: unknown): PracticeCue | null {
  if (!isRecord(value)) return null;
  const matchId = readString(value.matchId, 200, false);
  const matchName = readString(value.matchName, 200, true);
  const player = readString(value.player, 120, false);
  const category = readString(value.category, 80, false);
  const title = readString(value.title, 300, false);
  const note = readString(value.note, PRACTICE_CUE_MAX_NOTE, true);
  const createdAt = readString(value.createdAt, 40, false);
  const updatedAt = readString(value.updatedAt, 40, false);
  const map = readNullableString(value.map, 120);
  const file = readNullableString(value.file, 260);
  const side = readNullableString(value.side, 40);
  const site = readNullableString(value.site, 120);
  const eventId = readNullableString(value.eventId, 300);
  const findingId = readString(value.findingId, 300, false) ?? undefined;
  const revision = readString(value.revision, 300, false) ?? undefined;
  const clock = readNullableString(value.clock, 40);
  const players = Array.isArray(value.players)
    ? value.players.filter((item): item is string => typeof item === 'string' && item.length <= 120).slice(0, 16)
    : null;
  if (
    matchId === null || matchName === null || player === null || category === null ||
    title === null || note === null || createdAt === null || updatedAt === null ||
    map === undefined || file === undefined || side === undefined || site === undefined || eventId === undefined ||
    clock === undefined || players === null ||
    typeof value.round !== 'number' || !Number.isInteger(value.round) || value.round < 1 ||
    !(value.t === null || (typeof value.t === 'number' && Number.isFinite(value.t))) ||
    (eventId === null && value.t === null) ||
    !Number.isFinite(Date.parse(createdAt)) || !Number.isFinite(Date.parse(updatedAt))
  ) {
    return null;
  }
  return {
    id: practiceCueId({
      matchId, round: value.round, player, category, eventId, findingId, revision, t: value.t as number | null,
    }),
    matchId,
    matchName,
    file,
    map,
    round: value.round,
    player,
    eventId,
    t: value.t as number | null,
    clock,
    category,
    findingId,
    revision,
    title,
    side,
    site,
    players,
    note,
    createdAt,
    updatedAt,
  };
}

export interface PracticeCuesParseResult {
  cues: PracticeCue[];
  error: string | null;
  rejected: number;
}

export function parsePracticeCuesPayload(raw: string | null): PracticeCuesParseResult {
  if (raw === null || raw.trim() === '') return { cues: [], error: null, rejected: 0 };
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { cues: [], error: 'Saved practice cues were not valid JSON and were ignored.', rejected: 0 };
  }
  if (!isRecord(parsed) || parsed.format !== PRACTICE_CUE_FORMAT) {
    return {
      cues: [],
      error: `Saved practice cues did not use the ${PRACTICE_CUE_FORMAT} format and were ignored.`,
      rejected: 0,
    };
  }
  if (!Array.isArray(parsed.cues)) {
    return { cues: [], error: 'Saved practice cues were missing their cue list and were ignored.', rejected: 0 };
  }
  const byId = new Map<string, PracticeCue>();
  let rejected = 0;
  for (const item of parsed.cues) {
    const cue = validateCue(item);
    if (!cue) {
      rejected += 1;
      continue;
    }
    const existing = byId.get(cue.id);
    if (!existing || cue.updatedAt >= existing.updatedAt) byId.set(cue.id, cue);
  }
  return {
    cues: [...byId.values()],
    error: rejected > 0
      ? `${rejected} saved practice cue${rejected === 1 ? '' : 's'} could not be validated and ${
          rejected === 1 ? 'was' : 'were'
        } ignored.`
      : null,
    rejected,
  };
}

function resolveStorage(): Storage | null {
  try {
    if (typeof window === 'undefined') return null;
    const storage = window.localStorage;
    const probe = '__siege_practice_cue_probe__';
    storage.setItem(probe, '1');
    storage.removeItem(probe);
    return storage;
  } catch {
    return null;
  }
}

export function readPracticeCues(storage: Storage | null): {
  cues: PracticeCue[];
  persistent: boolean;
  error: string | null;
} {
  if (!storage) {
    return {
      cues: [],
      persistent: false,
      error: 'Local storage is unavailable. Practice cues will be kept only for this session.',
    };
  }
  let raw: string | null = null;
  try {
    raw = storage.getItem(PRACTICE_CUE_STORAGE_KEY);
  } catch {
    return {
      cues: [],
      persistent: false,
      error: 'Local storage could not be read. Practice cues will be kept only for this session.',
    };
  }
  const parsed = parsePracticeCuesPayload(raw);
  return { cues: parsed.cues, persistent: true, error: parsed.error };
}

export function writePracticeCues(
  storage: Storage,
  cues: PracticeCue[],
): { ok: boolean; error: string | null } {
  try {
    storage.setItem(
      PRACTICE_CUE_STORAGE_KEY,
      JSON.stringify({ format: PRACTICE_CUE_FORMAT, cues }),
    );
    return { ok: true, error: null };
  } catch {
    return {
      ok: false,
      error: 'Local storage is full or blocked. Practice cues are kept in memory only until this page closes.',
    };
  }
}

export interface CompatibleFinding {
  round: CoachingRound;
  finding: CoachingFinding;
  relation: 'same player' | 'same category';
}

function playerSide(round: CoachingRound, player: string): string | null {
  return round.playerStats[player]?.side
    ?? round.teamStats.find((team) => team.players.includes(player))?.side
    ?? null;
}

/** Other decoded rounds that can honestly be compared with this cue. */
export function compatibleFindings(
  cue: PracticeCue,
  rounds: CoachingRound[],
  limit = 3,
): CompatibleFinding[] {
  const out: CompatibleFinding[] = [];
  for (const round of rounds) {
    if (round.number <= cue.round) continue;
    if (!cue.site || round.site !== cue.site) continue;
    const side = playerSide(round, cue.player);
    if (!cue.side || side !== cue.side) continue;
    const samePlayer = round.findings.filter((finding) =>
      finding.category === cue.category &&
      (finding.subject === cue.player || (!finding.subject && finding.players[0] === cue.player)),
    );
    const finding = samePlayer[0];
    if (!finding) continue;
    out.push({
      round,
      finding,
      relation: 'same player',
    });
    if (out.length >= limit) break;
  }
  return out;
}

/** Cues from other saved matches that share the map/site/category context. */
export function compatibleCues(cue: PracticeCue, cues: PracticeCue[], limit = 3): PracticeCue[] {
  const replayStart = (name: string) => /^Match-(\d{4}-\d{2}-\d{2})_(\d{2})-(\d{2})-(\d{2})/.exec(name)?.slice(1).join('') ?? '';
  const start = replayStart(cue.matchName);
  if (!start || !cue.map || !cue.site || !cue.side) return [];
  // Cues saved earlier hold the parser's label; compare the map, not the spelling.
  const mapOf = (label: string | null) => knownMapSlug(label) ?? label;
  return cues
    .filter((other) =>
      other.id !== cue.id &&
      other.category === cue.category &&
      other.player === cue.player && mapOf(other.map) === mapOf(cue.map) && other.site === cue.site && other.side === cue.side &&
      other.matchId !== cue.matchId && replayStart(other.matchName) > start,
    )
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, limit);
}

export interface SetupCueReference {
  eventIndex: number;
  eventT: number;
  candidate: SetupCueCandidate;
}

/** Identity for one exact observation, including its inferred label and linked
 * operator so co-located candidates cannot share a saved cue. */
export function setupCueFindingId(
  eventIndex: number | null | undefined,
  eventT: number,
  candidate: { time: number; x: number; y: number; z: number; label: string; operator: string },
): string {
  return JSON.stringify([eventIndex, eventT, candidate.time, candidate.x, candidate.y,
    candidate.z, candidate.label, candidate.operator]);
}

export function setupCueReference(cue: PracticeCue): SetupCueReference | null {
  if (cue.category !== 'setup_review' || !cue.findingId) return null;
  let parsed: unknown;
  try { parsed = JSON.parse(cue.findingId); } catch { return null; }
  if (!Array.isArray(parsed) || (parsed.length !== 6 && parsed.length !== 8)) return null;
  const [eventIndex, eventT, time, x, y, z, label, operator] = parsed;
  if (!Number.isSafeInteger(eventIndex) || (eventIndex as number) < 0 ||
      ![eventT, time, x, y, z].every((value) => typeof value === 'number' && Number.isFinite(value))) return null;
  if (cue.t === null || Math.abs(cue.t - (time as number)) > 1e-9) return null;
  if (parsed.length === 8 && (typeof label !== 'string' || !label.trim() ||
      typeof operator !== 'string' || !operator.trim())) return null;
  return { eventIndex: eventIndex as number, eventT: eventT as number,
    candidate: { time: time as number, x: x as number, y: y as number, z: z as number,
      ...(parsed.length === 8 ? { label: label as string, operator: operator as string } : {}) } };
}

export interface SetupCueSourceInput {
  matches?: readonly MatchSummary[] | null;
  decode?: {
    id: string;
    files?: readonly string[] | null;
    rounds: readonly { number?: number | null; fileRevision?: string | null }[];
  } | null;
}

export type SetupCueResolution =
  | { ok: true; target: { matchId: string; round: number; file: string; revision: string } & SetupCueReference }
  | { ok: false; reason: string };

/** Resolve a setup cue to its exact source match, file and revision. A round
 * number alone never selects another match's deep link. */
export function resolveSetupCue(cue: PracticeCue, input: SetupCueSourceInput): SetupCueResolution {
  if (cue.category !== 'setup_review') return { ok: false, reason: 'This cue is not a setup example.' };
  const reference = setupCueReference(cue);
  if (!reference) return { ok: false, reason: 'The saved example reference is incomplete.' };
  if (!cue.matchId || !Number.isInteger(cue.round) || cue.round < 1 || !cue.revision)
    return { ok: false, reason: 'The saved example has no verifiable source round.' };
  let file: string | null = null;
  let revision: string | null = null;
  if (input.decode?.id === cue.matchId && input.decode.files?.length) {
    const indices = input.decode.rounds.flatMap((round, index) =>
      (typeof round.number === 'number' ? round.number : index + 1) === cue.round ? [index] : []);
    if (indices.length === 1) {
      const index = indices[0];
      file = input.decode.files[index] ?? null;
      revision = input.decode.rounds[index]?.fileRevision ?? null;
      if (!file || !revision) return { ok: false, reason: 'The saved round has no verified file revision.' };
      if (revision !== cue.revision)
        return { ok: false, reason: 'The saved replay revision changed; the example is unavailable.' };
    }
  }
  const match = (input.matches ?? []).find((entry) => entry.id === cue.matchId);
  if (!file || !revision) {
    if (!match) return { ok: false, reason: 'The saved match is no longer in the replay library.' };
    if (cue.file) {
      if (!match.files.includes(cue.file))
        return { ok: false, reason: 'The saved round file is missing or ambiguous.' };
      file = cue.file;
    } else {
      const files = match.files.filter((name) => roundFromFile(name) === cue.round);
      if (files.length !== 1) return { ok: false, reason: 'The saved round file is missing or ambiguous.' };
      file = files[0];
    }
    if (match.changedFiles?.includes(file))
      return { ok: false, reason: 'The saved replay file changed; the example is unavailable.' };
    revision = match.fileRevisions?.[file] ?? null;
    if (!revision || revision !== cue.revision)
      return { ok: false, reason: 'The saved replay revision could not be verified; the example is unavailable.' };
  } else if (match) {
    // The inventory is authoritative even when the in-memory decode still
    // matches: a changed file or a different published revision wins.
    if (!match.files.includes(file) || match.changedFiles?.includes(file))
      return { ok: false, reason: 'The saved replay file changed; the example is unavailable.' };
    const current = match.fileRevisions?.[file];
    if (current !== undefined && current !== cue.revision)
      return { ok: false, reason: 'The saved replay revision changed; the example is unavailable.' };
  }
  return { ok: true, target: { matchId: cue.matchId, round: cue.round, file, revision, ...reference } };
}

/** One dismissible cue for the next same-map, same-side review, including a
 * different match. A cue is not repeated on its own round in the same match. */
export function setupCueReminder(
  cues: readonly PracticeCue[],
  context: { map: string | null; side: string | null; player: string | null; matchId: string | null; round: number },
): PracticeCue | null {
  if (!context.map || !context.side || context.side.toLowerCase() === 'unknown' || !context.player) return null;
  const mapOf = (label: string | null) => label ? knownMapSlug(label) ?? label : null;
  const map = mapOf(context.map);
  return cues
    .filter((cue) =>
      cue.category === 'setup_review' && cue.player === context.player && cue.side === context.side &&
      mapOf(cue.map) === map &&
      (cue.matchId !== context.matchId || cue.round < context.round))
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0] ?? null;
}

export interface PracticeCuesStore {
  cues: PracticeCue[];
  persistent: boolean;
  storageError: string | null;
  cueFor: (
    finding: CoachingFinding | null | undefined,
    context?: PracticeCueContext | null,
  ) => PracticeCue | null;
  saveCue: (
    finding: CoachingFinding,
    context: PracticeCueContext,
  ) => PracticeCueBuildResult;
  updateNote: (cue: PracticeCue, note: string) => void;
  removeCue: (cue: PracticeCue) => void;
}

export function usePracticeCues(): PracticeCuesStore {
  const [initial] = useState(() => {
    const storage = resolveStorage();
    return { storage, loaded: readPracticeCues(storage) };
  });
  const { storage } = initial;
  const [cues, setCues] = useState<PracticeCue[]>(initial.loaded.cues);
  const [persistent, setPersistent] = useState(initial.loaded.persistent);
  const [storageError, setStorageError] = useState<string | null>(initial.loaded.error);
  const dirty = useRef(false);

  useEffect(() => {
    if (!dirty.current) return;
    dirty.current = false;
    if (!storage) return;
    const result = writePracticeCues(storage, cues);
    setPersistent(result.ok);
    setStorageError(result.error);
  }, [cues, storage]);

  const cueFor = useCallback(
    (finding: CoachingFinding | null | undefined, context?: PracticeCueContext | null) => {
      if (!finding) return null;
      return cues.find((cue) =>
        cue.category === finding.category &&
        (!cue.findingId || cue.findingId === finding.id) &&
        (!context?.revision || cue.revision === context.revision) &&
        (cue.eventId ?? (cue.t === null ? null : `t:${cue.t}`)) ===
          (finding.jump?.eventId ?? (finding.t === null ? null : `t:${finding.t}`)) &&
        (!context || (
          cue.matchId === context.matchId &&
          cue.round === finding.round &&
          cue.player === (finding.subject || context.player)
        )),
      ) ?? null;
    },
    [cues],
  );

  const saveCue = useCallback((finding: CoachingFinding, context: PracticeCueContext) => {
    const result = buildPracticeCue(finding, context);
    if (!result.ok) return result;
    if (cues.length >= PRACTICE_CUE_MAX_CUES && !cues.some(cue => cue.id === result.cue.id)) {
      return { ok: false as const, reason: `The notebook is full (${PRACTICE_CUE_MAX_CUES} cues). Remove a cue before saving another.` };
    }
    dirty.current = true;
    setCues((previous) => {
      const existing = previous.find((cue) => cue.id === result.cue.id);
      if (!existing) return [...previous, result.cue];
      return previous.map((cue) => cue.id === result.cue.id
         ? { ...result.cue, note: cue.note, createdAt: cue.createdAt }
        : cue);
    });
    return result;
  }, [cues]);

  const updateNote = useCallback((cue: PracticeCue, note: string) => {
    dirty.current = true;
    setCues((previous) => previous.map((entry) => entry.id === cue.id
      ? { ...entry, note: note.slice(0, PRACTICE_CUE_MAX_NOTE), updatedAt: new Date().toISOString() }
      : entry));
  }, []);

  const removeCue = useCallback((cue: PracticeCue) => {
    dirty.current = true;
    setCues((previous) => previous.filter((entry) => entry.id !== cue.id));
  }, []);

  return { cues, persistent, storageError, cueFor, saveCue, updateNote, removeCue };
}
