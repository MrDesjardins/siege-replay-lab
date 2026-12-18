import type { DecodeQueueEntry, DecodeQueueStatus, MatchSummary } from '../types';
import { reviewScope } from './roundReadiness.ts';

/** A saved match is review ready only when every inventory file is current. */
export function matchNeedsDecode(match: MatchSummary): boolean {
  return !reviewScope(match, match.files).ready;
}

/** Matches needing a review decode, newest first (unknown dates last). */
export function matchesNeedingDecode(matches: MatchSummary[]): MatchSummary[] {
  const stamp = (match: MatchSummary) => {
    const parsed = match.playedAt ? Date.parse(match.playedAt) : NaN;
    return Number.isFinite(parsed) ? parsed : -Infinity;
  };
  return matches.filter(matchNeedsDecode)
    .sort((a, b) => stamp(b) - stamp(a) || b.name.localeCompare(a.name));
}

export function queueEntry(status: DecodeQueueStatus | null, matchId: string): DecodeQueueEntry | null {
  return status?.entries.find((entry) => entry.matchId === matchId) ?? null;
}

export type QueueCardKind = 'ready' | 'decode' | 'queued' | 'running' | 'failed';

export interface QueueCardView {
  kind: QueueCardKind;
  label: string;
  detail: string;
  canClick: boolean;
  progress: { done: number; total: number; indeterminate: boolean } | null;
  error: string | null;
}

/** Honest card state from the service's verified snapshot and queue entry. */
export function queueCardView(match: MatchSummary, entry: DecodeQueueEntry | null): QueueCardView {
  if (!matchNeedsDecode(match)) {
    return { kind: 'ready', label: 'Review match', detail: '', canClick: true, progress: null, error: null };
  }
  if (entry?.state === 'queued') {
    return { kind: 'queued', label: 'Queued', detail: 'Waiting to decode', canClick: false, progress: null, error: null };
  }
  if (entry?.state === 'running') {
    const total = Math.max(entry.filesTotal || 0, match.files.length);
    const done = Math.max(0, Math.min(entry.filesDone || 0, total));
    const file = entry.file ? `Decoding ${entry.file}` : 'Decoding';
    return {
      kind: 'running',
      label: 'Decoding…',
      detail: total > 0 ? `${file} · ${done} of ${total} files` : file,
      canClick: false,
      progress: total > 0 ? { done, total, indeterminate: done === 0 } : null,
      error: null,
    };
  }
  if (entry?.state === 'failed') {
    return {
      kind: 'failed',
      label: 'Retry decode',
      detail: 'Decode failed',
      canClick: true,
      progress: null,
      error: entry.error ?? 'Decode failed',
    };
  }
  return {
    kind: 'decode',
    label: 'Decode match',
    detail: `${match.files.length} ${match.files.length === 1 ? 'file' : 'files'} not decoded`,
    canClick: true,
    progress: null,
    error: null,
  };
}

export function queueIsActive(status: DecodeQueueStatus | null): boolean {
  if (!status) return false;
  return status.running || status.entries.some((entry) => entry.state === 'queued' || entry.state === 'running');
}

/** Poll delay in ms; failures back off to 5 s and never stop reconnecting. */
export function nextQueuePollDelay(active: boolean, failures: number): number | null {
  if (!active && failures === 0) return null;
  if (failures > 0) return Math.min(5000, 1000 * 2 ** Math.min(failures - 1, 3));
  return 1000;
}

/** Silent inventory refreshes retry with the same backoff after a failure. */
export function nextInventoryRefreshDelay(failures: number): number {
  return Math.min(5000, 1000 * 2 ** Math.min(Math.max(failures - 1, 0), 3));
}

export type DecodeQueueRequest = { all: true } | { matches: string[] };

/**
 * A POST whose response was lost or malformed may already have started work.
 * Clear HTTP rejections (for example 403 from Vite dev with no token) are not
 * uncertain and must not trigger a status probe.
 */
export function isUncertainEnqueueError(error: unknown): boolean {
  if (!error || typeof error !== 'object' || !('status' in error)) return false;
  const status = (error as { status?: unknown }).status;
  if (typeof status !== 'number') return false;
  return status === 0 || status >= 500 || (status >= 200 && status < 300);
}

/** True when a status GET shows the requested enqueue actually took effect. */
export function enqueueReflected(
  previous: DecodeQueueStatus | null,
  next: DecodeQueueStatus | null,
  request: DecodeQueueRequest,
): boolean {
  if (!next) return false;
  if (next.batchId && next.batchId !== previous?.batchId) return true;
  if (next.progress.done > (previous?.progress.done ?? 0)
      || next.progress.total > (previous?.progress.total ?? 0)) return true;
  if ('matches' in request) {
    const wanted = new Set(request.matches);
    if (next.active !== null && wanted.has(next.active)) return true;
    if (next.current && wanted.has(next.current.matchId)) return true;
    return next.entries.some((entry) => wanted.has(entry.matchId));
  }
  const previousEntries = new Map((previous?.entries ?? []).map((entry) => [entry.matchId, entry]));
  if (next.entries.some((entry) => !previousEntries.has(entry.matchId))) return true;
  if ((next.active ?? null) !== (previous?.active ?? null)) return true;
  if ((next.current?.matchId ?? null) !== (previous?.current?.matchId ?? null)) return true;
  return next.queued > (previous?.queued ?? 0) || next.failed > (previous?.failed ?? 0);
}

/** Inventory refreshes silently when the queue finishes a match or goes idle. */
export function shouldRefreshInventory(
  previous: DecodeQueueStatus | null,
  next: DecodeQueueStatus | null,
): boolean {
  if (!next) return false;
  if (!previous) return next.progress.done > 0;
  if (next.batchId !== previous.batchId && next.progress.done > 0) return true;
  if (next.progress.done !== previous.progress.done) return true;
  return queueIsActive(previous) && !queueIsActive(next);
}

export interface QueueSummary {
  active: boolean;
  needed: number;
  failed: number;
  done: number;
  total: number;
  label: string;
  note: string;
}

export function queueSummary(status: DecodeQueueStatus | null, matches: MatchSummary[]): QueueSummary {
  const needed = matches.filter(matchNeedsDecode).length;
  const active = queueIsActive(status);
  const done = status?.progress.done ?? 0;
  const total = status?.progress.total ?? 0;
  const failed = status?.failed ?? 0;
  const label = active
    ? `Decoding ${done} of ${total || needed} maps…`
    : needed === 0 ? 'All maps decoded' : 'Decode all maps';
  const parts: string[] = [];
  if (active) parts.push(`${done} of ${total || needed} matches finished`);
  else if (needed === 0) parts.push('All saved matches are review ready.');
  else parts.push(`${needed} ${needed === 1 ? 'match needs' : 'matches need'} decoding, newest first.`);
  if (failed > 0) parts.push(`${failed} failed.`);
  return { active, needed, failed, done, total, label, note: parts.join(' ') };
}
