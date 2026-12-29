import { useState } from 'react';
import type { CoachingFinding, NativeRound } from '../types';
import { setupCueFindingId, type PracticeCueContext, type PracticeCuesStore } from '../lib/practiceCues';
import { candidateLabel } from '../lib/replayActivity';
import type { Setup } from '../lib/setupReview';

export function SetupCue({ pair, round, context, store }: {
  pair: Setup; round: NativeRound; context: PracticeCueContext; store: PracticeCuesStore;
}) {
  const { event, candidate } = pair;
  const finding: CoachingFinding = {
    id: setupCueFindingId(event.feedIndex, event.t, candidate),
    category: 'setup_review', title: candidateLabel(candidate) + ' · ' + pair.floor,
    severity: 'info', impact: 0, whyItMatters: 'Earlier observation near a death. Cause unknown.',
    round: round.number, t: candidate.time, clock: null, players: [], evidence: {},
    jump: { round: round.number, t: candidate.time, clock: null, players: [], floor: pair.floor },
  };
  const spatialMatches = (round.gadgetCandidates ?? []).filter(point => point.time === candidate.time &&
    point.x === candidate.x && point.y === candidate.y && point.z === candidate.z);
  const legacyId = JSON.stringify([event.feedIndex, event.t, candidate.time, candidate.x, candidate.y, candidate.z]);
  const saved = store.cueFor(finding, context) ?? (spatialMatches.length === 1
    ? store.cueFor({ ...finding, id: legacyId }, context) : null);
  const [draft,setDraft] = useState(saved?.note ?? '');
  const [error,setError] = useState('');
  if (!context.player || !context.revision || !Number.isInteger(event.feedIndex))
    return <small>Choose a player and a verified replay event to save a cue.</small>;
  return <form className="setup-cue" onSubmit={e => {
    e.preventDefault();
    const text = draft.trim();
    if (!text) return;
    if (saved) {
      store.updateNote(saved, text);
    } else {
      const result = store.saveCue(finding, context);
      if (!result.ok) { setError(result.reason); return; }
      store.updateNote(result.cue, text);
    }
    setDraft(text);
    setError('');
  }}>
    <input aria-label="Practice cue" placeholder="What will you check next time?" value={draft}
      maxLength={180} onChange={e => setDraft(e.target.value)} />
    <button type="submit" className="btn btn--ghost" disabled={!draft.trim() || draft.trim() === saved?.note}>
      {saved ? 'Update cue' : 'Save cue'}</button>
    <small role="status">{error || store.storageError || (saved ? 'Saved in Notes' : '')}</small>
  </form>;
}
