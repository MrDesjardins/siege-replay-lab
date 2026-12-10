import type { DecodeResponse, MatchSummary } from '../types';
import type { ReviewLink } from '../live/reviewLink';

/**
 * Readiness of one saved replay file for Match Review.
 *
 * These states come only from the service's `GET /api/matches` stamps:
 * `decodedFiles` is the last successful decode snapshot minus files that have
 * since changed on disk, and `changedFiles` names those changed files. Aim
 * indexing is a separate job and never makes a review round current.
 */
export type ReviewFileState = 'current' | 'changed' | 'new';

export interface ReviewScopeSummary {
  total: number;
current: number;
  changed: number;
  new: number;
  /** Selected names the current inventory does not contain. */
  missing: number;
  /** Every selected file is current in the service's verified decode snapshot. */
  ready: boolean;
}

export function reviewFileState(match: MatchSummary, file: string): ReviewFileState {
  if (match.changedFiles?.includes(file)) return 'changed';
  if (match.decodedFiles?.includes(file)) return 'current';
  return 'new';
}

/**
 * Summarize the exact selected scope. An empty scope is not ready, and a file
 * that is both listed as decoded and changed is treated as changed because the
 * service has already seen it change since that snapshot.
 */
export function reviewScope(match: MatchSummary | null, selected: Iterable<string>): ReviewScopeSummary {
  const summary: ReviewScopeSummary = { total: 0, current: 0, changed: 0, new: 0, missing: 0, ready: false };
  if (!match) return summary;
  for (const file of new Set(selected)) {
    summary.total += 1;
    if (!match.files.includes(file)) summary.missing += 1;
    else summary[reviewFileState(match, file)] += 1;
  }
  summary.ready = summary.total > 0 && summary.current === summary.total;
  return summary;
}

/** Only reuse a browser decode after a fresh inventory proves this exact snapshot. */
export function verifiedReviewDecode(decode: DecodeResponse | null, match: MatchSummary, selected: Iterable<string>): boolean {
  const files = [...new Set(selected)];
  return decode?.id === match.id && decodeCovers(decode.files, files) && decodeCovers(match.decodedFiles, files)
    && !match.changedFiles?.length && reviewScope(match, files).ready
    && decode.files!.every((file, i) => {
      const revision = decode.rounds[i]?.fileRevision;
      return Boolean(revision && revision === match.fileRevisions?.[file]);
    });
}

/** True when the in-memory decode covers exactly this file scope. */
export function decodeCovers(decodeFiles: readonly string[] | null | undefined, selected: Iterable<string>): boolean {
  if (!decodeFiles) return false;
  const wanted = [...new Set(selected)];
  return wanted.length > 0 && wanted.length === decodeFiles.length
    && wanted.every((file) => decodeFiles.includes(file));
}

/** Check that derived evidence came from the same service snapshot as Decode. */
export function matchesDecodeSnapshot(decode: DecodeResponse, revisions?: Record<string, string>): boolean {
  if (!decode.files || !decode.rounds.some(round => round.fileRevision)) return true; // legacy decode contract
  return decodeCovers(Object.keys(revisions ?? {}), decode.files)
    && decode.files.every((file, index) => {
      const expected = decode.rounds[index]?.fileRevision;
      return Boolean(expected && revisions?.[file] === expected);
    });
}

/** Pair the exact target with Decode's canonical file, not the route's spelling. */
export function decodedReviewIndex(decode: DecodeResponse, files: readonly string[], link?: ReviewLink): number {
  if (link?.file && files.length !== 1) return -1;
  const source = decode.revisionFile ?? (link?.file ? files[0] : link?.revisionFile);
  const candidates = decode.rounds.flatMap((round, index) =>
    (!source || files[index] === source)
    && (link?.round == null || (typeof round.number === 'number' ? round.number : index + 1) === link.round)
    && (!link?.revision || link.revision === round.fileRevision) ? [index] : []);
  return link?.round != null && candidates.length !== 1 ? -1 : candidates[0] ?? -1;
}

/** A short round label from a saved round filename such as `R01.rec` or `...-R04.rec`. */
export function roundFromFile(file: string): number | null {
  const match = /(?:^|[-_])R(\d+)\.rec$/i.exec(file);
  return match ? Number(match[1]) : null;
}
