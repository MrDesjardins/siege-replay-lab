import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { DecodeEvent } from '../types';

/**
 * Local, event-linked practice notes.
 *
 * A note is identified only by the stable parts of a decoded position:
 * match id, round number, published source event index and the POV player.
 * An event without a published `event_index` never receives a note, because
 * array position is not a stable replay identity.
 */

export const PRACTICE_NOTE_FORMAT = 'siege-practice-notes/1';
export const PRACTICE_NOTE_STORAGE_KEY = 'siege-replay-lab.practice-notes.v1';
export const PRACTICE_NOTE_MAX_TEXT = 600;
export const PRACTICE_NOTE_MAX_NOTES = 500;
export const PRACTICE_NOTE_TAGS = ['intel', 'cover', 'route', 'timing', 'support'] as const;

export type PracticeNoteTag = (typeof PRACTICE_NOTE_TAGS)[number];

export interface PracticeNoteTarget {
  matchId: string;
  matchName: string;
  round: number;
  sourceIndex: number;
  player: string;
  clock: string | null;
  kind: string | null;
  actor: string | null;
  victim: string | null;
}

export interface PracticeNote extends PracticeNoteTarget {
  id: string;
  text: string;
  tags: PracticeNoteTag[];
  bookmarked: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface PracticeNotePatch {
  text?: string;
  tags?: PracticeNoteTag[];
  bookmarked?: boolean;
}

export interface PracticeNoteContext {
  matchId: string;
  matchName: string;
  round: number;
  player: string | null;
}

export type PracticeNoteTargetResult =
  | { ok: true; target: PracticeNoteTarget }
  | { ok: false; reason: string };

export interface PracticeNotesLoadResult {
  notes: PracticeNote[];
  persistent: boolean;
  error: string | null;
}

export interface PracticeNotesStore {
  notes: PracticeNote[];
  persistent: boolean;
  storageError: string | null;
  noteFor: (target: PracticeNoteTarget | null | undefined) => PracticeNote | null;
  updateNote: (target: PracticeNoteTarget, patch: PracticeNotePatch) => void;
  deleteNote: (target: PracticeNoteTarget) => void;
}

export function isPracticeNoteTag(value: string): value is PracticeNoteTag {
  return (PRACTICE_NOTE_TAGS as readonly string[]).includes(value);
}

/**
 * Stable identity for a note. JSON encoding keeps the parts unambiguous even
 * if a match id or player name contains separators.
 */
export function practiceNoteId(
  target: Pick<PracticeNoteTarget, 'matchId' | 'round' | 'sourceIndex' | 'player'>,
): string {
  return JSON.stringify([target.matchId, target.round, target.sourceIndex, target.player]);
}

/**
 * Build a note target only from a published source index. A decoded event
 * without one stays unlinked rather than borrowing its array position.
 */
export function buildPracticeNoteTarget(
  context: PracticeNoteContext,
  event: DecodeEvent,
): PracticeNoteTargetResult {
  const matchId = context.matchId.trim();
  if (!matchId) {
    return { ok: false, reason: 'No match identity is available for this decode.' };
  }
  const player = context.player?.trim() ?? '';
  if (!player) {
    return { ok: false, reason: 'Select a POV player before saving an event-linked note.' };
  }
  if (!Number.isInteger(context.round) || context.round < 1) {
    return { ok: false, reason: 'The round number is unavailable, so this event cannot be linked.' };
  }
  if (
    typeof event.event_index !== 'number' ||
    !Number.isInteger(event.event_index) ||
    event.event_index < 0
  ) {
    return {
      ok: false,
      reason:
        'The decoder did not publish a source event index for this event. Notes stay disabled so they cannot move to a different event after a reload.',
    };
  }
  return {
    ok: true,
    target: {
      matchId,
      matchName: context.matchName.trim() || matchId,
      round: context.round,
      sourceIndex: event.event_index,
      player,
      clock: event.clock?.trim() || null,
      kind: event.kind?.trim() || null,
      actor: event.actor?.trim() || null,
      victim: event.target?.trim() || null,
    },
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function readBoundedString(value: unknown, max: number, allowEmpty: boolean): string | null {
  if (typeof value !== 'string' || value.length > max) return null;
  if (!allowEmpty && value.trim().length === 0) return null;
  return value;
}

function readOptionalLabel(value: unknown): string | null | undefined {
  if (value === null || value === undefined) return null;
  if (typeof value !== 'string' || value.length > 120) return undefined;
  return value;
}

function readTimestamp(value: unknown): string | null {
  if (typeof value !== 'string' || value.length > 40) return null;
  return Number.isFinite(Date.parse(value)) ? value : null;
}

function readTags(value: unknown): PracticeNoteTag[] | null {
  if (!Array.isArray(value)) return null;
  const tags: PracticeNoteTag[] = [];
  for (const item of value) {
    if (typeof item !== 'string' || !isPracticeNoteTag(item)) return null;
    if (!tags.includes(item)) tags.push(item);
  }
  return tags;
}

function validatePracticeNote(value: unknown): PracticeNote | null {
  if (!isRecord(value)) return null;

  const matchId = readBoundedString(value.matchId, 200, false);
  const matchName = readBoundedString(value.matchName, 200, true);
  const player = readBoundedString(value.player, 120, false);
  const text = readBoundedString(value.text, PRACTICE_NOTE_MAX_TEXT, true);
  const tags = readTags(value.tags);
  const createdAt = readTimestamp(value.createdAt);
  const updatedAt = readTimestamp(value.updatedAt);
  const clock = readOptionalLabel(value.clock);
  const kind = readOptionalLabel(value.kind);
  const actor = readOptionalLabel(value.actor);
  const victim = readOptionalLabel(value.victim);

  if (
    matchId === null ||
    matchName === null ||
    player === null ||
    text === null ||
    tags === null ||
    createdAt === null ||
    updatedAt === null ||
    clock === undefined ||
    kind === undefined ||
    actor === undefined ||
    victim === undefined ||
    typeof value.round !== 'number' ||
    !Number.isInteger(value.round) ||
    value.round < 1 ||
    typeof value.sourceIndex !== 'number' ||
    !Number.isInteger(value.sourceIndex) ||
    value.sourceIndex < 0 ||
    typeof value.bookmarked !== 'boolean'
  ) {
    return null;
  }

  if (!value.bookmarked && text.trim().length === 0 && tags.length === 0) return null;

  const target: PracticeNoteTarget = {
    matchId,
    matchName,
    round: value.round,
    sourceIndex: value.sourceIndex,
    player,
    clock,
    kind,
    actor,
    victim,
  };
  return {
    ...target,
    id: practiceNoteId(target),
    text,
    tags,
    bookmarked: value.bookmarked,
    createdAt,
    updatedAt,
  };
}

export interface PracticeNotesParseResult {
  notes: PracticeNote[];
  error: string | null;
  rejected: number;
}

/** Validate a stored or exported payload without trusting its ids or shapes. */
export function parsePracticeNotesPayload(raw: string | null): PracticeNotesParseResult {
  if (raw === null || raw.trim() === '') {
    return { notes: [], error: null, rejected: 0 };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return {
      notes: [],
      error: 'Saved practice notes were not valid JSON and were ignored.',
      rejected: 0,
    };
  }

  if (!isRecord(parsed) || parsed.format !== PRACTICE_NOTE_FORMAT) {
    return {
      notes: [],
      error: `Saved practice notes did not use the ${PRACTICE_NOTE_FORMAT} format and were ignored.`,
      rejected: 0,
    };
  }
  if (!Array.isArray(parsed.notes)) {
    return {
      notes: [],
      error: 'Saved practice notes were missing their note list and were ignored.',
      rejected: 0,
    };
  }
  if (parsed.notes.length > PRACTICE_NOTE_MAX_NOTES) {
    return {
      notes: [],
      error: `Saved practice notes exceed the ${PRACTICE_NOTE_MAX_NOTES}-note limit and were ignored.`,
      rejected: parsed.notes.length,
    };
  }

  const byId = new Map<string, PracticeNote>();
  let rejected = 0;
  for (const item of parsed.notes) {
    const note = validatePracticeNote(item);
    if (!note) {
      rejected += 1;
      continue;
    }
    const existing = byId.get(note.id);
    if (!existing || note.updatedAt >= existing.updatedAt) byId.set(note.id, note);
  }

  return {
    notes: [...byId.values()],
    error:
      rejected > 0
        ? `${rejected} saved practice note${rejected === 1 ? '' : 's'} could not be validated and ${
            rejected === 1 ? 'was' : 'were'
          } ignored.`
        : null,
    rejected,
  };
}

export function readPracticeNotes(storage: Storage | null): PracticeNotesLoadResult {
  if (!storage) {
    return {
      notes: [],
      persistent: false,
      error:
        'Local storage is unavailable. Practice notes will be kept only for this browser session.',
    };
  }
  let raw: string | null = null;
  try {
    raw = storage.getItem(PRACTICE_NOTE_STORAGE_KEY);
  } catch {
    return {
      notes: [],
      persistent: false,
      error:
        'Local storage could not be read. Practice notes will be kept only for this browser session.',
    };
  }
  const parsed = parsePracticeNotesPayload(raw);
  return { notes: parsed.notes, persistent: true, error: parsed.error };
}

export function writePracticeNotes(
  storage: Storage,
  notes: PracticeNote[],
): { ok: boolean; error: string | null } {
  try {
    storage.setItem(
      PRACTICE_NOTE_STORAGE_KEY,
      JSON.stringify({ format: PRACTICE_NOTE_FORMAT, notes }),
    );
    return { ok: true, error: null };
  } catch {
    return {
      ok: false,
      error:
        'Local storage is full or blocked. Practice notes are kept in memory only until this page closes.',
    };
  }
}

function resolveLocalStorage(): Storage | null {
  try {
    if (typeof window === 'undefined') return null;
    const storage = window.localStorage;
    const probeKey = '__siege_practice_notes_probe__';
    storage.setItem(probeKey, '1');
    storage.removeItem(probeKey);
    return storage;
  } catch {
    return null;
  }
}

export function serializePracticeNotes(notes: PracticeNote[], exportedAt = new Date()): string {
  return JSON.stringify(
    {
      format: PRACTICE_NOTE_FORMAT,
      exportedAt: exportedAt.toISOString(),
      notes,
    },
    null,
    2,
  );
}

export function practiceNotesFileName(now = new Date()): string {
  const stamp = now
    .toISOString()
    .replace(/[-:]/g, '')
    .replace(/\.\d{3}Z$/, 'Z')
    .replace('T', '-');
  return `siege-practice-notes-${stamp}.json`;
}

function normalizeTags(tags: readonly PracticeNoteTag[]): PracticeNoteTag[] {
  const result: PracticeNoteTag[] = [];
  for (const tag of tags) {
    if (isPracticeNoteTag(tag) && !result.includes(tag)) result.push(tag);
  }
  return result;
}

export function usePracticeNotes(): PracticeNotesStore {
  const [initial] = useState(() => {
    const storage = resolveLocalStorage();
    const loaded = readPracticeNotes(storage);
    return { storage, loaded };
  });
  const { storage } = initial;
  const [notes, setNotes] = useState<PracticeNote[]>(initial.loaded.notes);
  const [persistent, setPersistent] = useState(initial.loaded.persistent);
  const [storageError, setStorageError] = useState<string | null>(initial.loaded.error);
  const dirtyRef = useRef(false);

  useEffect(() => {
    if (!dirtyRef.current) return;
    dirtyRef.current = false;
    if (!storage) return;
    const result = writePracticeNotes(storage, notes);
    if (result.ok) {
      setPersistent(true);
      setStorageError(null);
    } else {
      setPersistent(false);
      setStorageError(result.error);
    }
  }, [notes, storage]);

  const noteById = useMemo(() => {
    const map = new Map<string, PracticeNote>();
    for (const note of notes) map.set(note.id, note);
    return map;
  }, [notes]);

  const noteFor = useCallback(
    (target: PracticeNoteTarget | null | undefined) =>
      target ? (noteById.get(practiceNoteId(target)) ?? null) : null,
    [noteById],
  );

  const updateNote = useCallback((target: PracticeNoteTarget, patch: PracticeNotePatch) => {
    dirtyRef.current = true;
    setNotes((previous) => {
      const id = practiceNoteId(target);
      const existing = previous.find((note) => note.id === id);
      const text =
        patch.text === undefined
          ? (existing?.text ?? '')
          : patch.text.trim().slice(0, PRACTICE_NOTE_MAX_TEXT);
      const tags = patch.tags === undefined ? (existing?.tags ?? []) : normalizeTags(patch.tags);
      const bookmarked = patch.bookmarked === undefined ? (existing?.bookmarked ?? false) : patch.bookmarked;

      if (text.length === 0 && tags.length === 0 && !bookmarked) {
        return existing ? previous.filter((note) => note.id !== id) : previous;
      }

      const now = new Date().toISOString();
      const note: PracticeNote = {
        matchId: target.matchId,
        matchName: target.matchName,
        round: target.round,
        sourceIndex: target.sourceIndex,
        player: target.player,
        clock: target.clock,
        kind: target.kind,
        actor: target.actor,
        victim: target.victim,
        id,
        text,
        tags,
        bookmarked,
        createdAt: existing?.createdAt ?? now,
        updatedAt: now,
      };
      return [...previous.filter((entry) => entry.id !== id), note];
    });
  }, []);

  const deleteNote = useCallback((target: PracticeNoteTarget) => {
    dirtyRef.current = true;
    setNotes((previous) => {
      const id = practiceNoteId(target);
      const next = previous.filter((note) => note.id !== id);
      return next.length === previous.length ? previous : next;
    });
  }, []);

  return { notes, persistent, storageError, noteFor, updateNote, deleteNote };
}
