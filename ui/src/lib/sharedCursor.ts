/**
 * How a round-elapsed time moves between Match Review surfaces.
 *
 * Every consumer plays the same round on the same file revision, and the shared
 * playhead is round-elapsed seconds. A bounded view (an Aim encounter window, for
 * example) cannot show a time outside its own window; that is reported honestly
 * instead of clamping to a nearby moment or silently keeping an old cursor.
 */
export type CursorTransfer =
  | { kind: 'inside'; t: number }
  | { kind: 'outside'; windowStart: number; windowEnd: number };

/** Keep only a real, non-negative round-elapsed time. */
export function normalizeCursor(t: number | null | undefined): number | null {
  return typeof t === 'number' && Number.isFinite(t) && t >= 0 ? t : null;
}

/** A link remains a seed until a verified round can actually display it. */
export function boundedCursor(t: number | null | undefined, duration: number | null): number | null {
  const time = normalizeCursor(t);
  return time !== null && duration !== null && Number.isFinite(duration) && time <= duration ? time : null;
}

/** Read a cursor only from the exact decoded round that published it. */
export function cursorForRound<T>(cursor: { round: T; t: number } | null, round: T | undefined): number | null {
  return cursor && cursor.round === round ? cursor.t : null;
}

/**
 * Hand the shared round cursor to a bounded view with window `[start, end]`.
 * A missing window cannot place the cursor, so it is `outside` with an empty
 * range rather than pretending the time is inside.
 */
export function usableInWindow(t: number | null | undefined, start: number | null | undefined,
  end: number | null | undefined): CursorTransfer {
  const time = normalizeCursor(t);
  const from = normalizeCursor(start);
  const to = normalizeCursor(end);
  if (from === null || to === null || to <= from || time === null || time < from || time > to) {
    return { kind: 'outside', windowStart: from ?? 0, windowEnd: to ?? from ?? 0 };
  }
  return { kind: 'inside', t: time };
}
