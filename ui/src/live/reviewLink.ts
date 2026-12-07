/** Link to the round currently displayed, even if a newer save is still pending. */
export function reviewRoundHref(matchId: string, round: number, player?: string | null, file?: string, recap = false): string {
  const params = new URLSearchParams({ match: matchId, round: String(round) });
  if (player) params.set('player', player);
  if (file) params.set('file', file);
  if (recap) params.set('view', 'recap');
  return `#review?${params}`;
}

export function parseReviewRound(hash: string) {
  if (!hash.startsWith('#review?')) return null;
  const params = new URLSearchParams(hash.slice(8));
  const matchId = params.get('match');
  const value = params.get('round') ?? '';
  const round = Number(value);
  return matchId && /^[1-9]\d*$/.test(value) && Number.isSafeInteger(round)
    ? { matchId, round, player: params.get('player'), file: params.get('file'), recap: params.get('view') === 'recap' } : null;
}
