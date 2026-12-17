import { useState } from 'react';
import { knownMapName } from '../lib/mapLabels';
import type { CoachingFinding, CoachingRound } from '../types';
import type { PracticeCue, PracticeCuesStore } from '../lib/practiceCues';
import {
  PRACTICE_CUE_MAX_NOTE,
  compatibleCues,
  compatibleFindings,
} from '../lib/practiceCues';
import './PracticeNotebook.css';

export interface PracticeCuesProps {
  store: PracticeCuesStore;
  currentMatchId: string | null;
  rounds: CoachingRound[];
  onOpenCue: (cue: PracticeCue) => void;
  unavailableReason?: (cue: PracticeCue) => string | null;
  onOpenFinding: (finding: CoachingFinding) => void;
}

export function PracticeCues({
  store, currentMatchId, rounds, onOpenCue, onOpenFinding, unavailableReason,
}: PracticeCuesProps) {
  const [filter, setFilter] = useState<'current' | 'all'>('current');
  const visible = filter === 'current' && currentMatchId
    ? store.cues.filter((cue) => cue.matchId === currentMatchId)
    : store.cues;
  const sorted = [...visible].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));

  return (
    <section className="panel practice-notebook practice-cues" aria-labelledby="practice-cues-heading">
      <header className="panel__head panel__head--spread">
        <div>
          <p className="eyebrow">Practice loop</p>
          <h2 id="practice-cues-heading">Saved cues and later evidence</h2>
        </div>
        <div className="practice-notebook__head-actions">
          <span className="chip">{store.cues.length} saved</span>
          <button type="button" className="btn btn--ghost" aria-pressed={filter === 'current'}
            onClick={() => setFilter('current')} disabled={!currentMatchId}>This match</button>
          <button type="button" className="btn btn--ghost" aria-pressed={filter === 'all'}
            onClick={() => setFilter('all')}>All matches</button>
        </div>
      </header>
      <p className="panel__hint">
        A cue keeps the exact match, round, source event or verified round time, player, map and site.
        The note below is written by you; it is separate from the decoded observation. Compatible
        later evidence only compares rounds this decode actually has, with the same map, site and side
        for that player. Missing rounds and bins stay unavailable rather than being filled in.
      </p>
      {store.storageError ? <p className="practice-notebook__storage" role="status">{store.storageError}</p> : null}
      {sorted.length === 0 ? (
        <p className="panel__muted">
          No saved cues {filter === 'current' ? 'for this match' : 'yet'}. Open a coaching finding and
          choose <strong>Save practice cue</strong>.
        </p>
      ) : (
        <ul className="practice-note-list">
          {sorted.map((cue) => {
            const sameMatch = cue.matchId === currentMatchId;
            const matches = sameMatch ? compatibleFindings(cue, rounds) : [];
            const otherCues = compatibleCues(cue, store.cues);
            const unavailable = unavailableReason
              ? unavailableReason(cue)
              : (sameMatch ? null : 'Open this match to revisit');
            return (
              <li key={cue.id}>
                <article className="practice-note practice-note--cue">
                  <div className="practice-note__head">
                    <span className="practice-note__where">
                      {cue.matchName} · R{cue.round} · {cue.clock ?? (cue.t === null ? 'untimed' : `${cue.t.toFixed(1)}s elapsed`)}
                    </span>
                    <span className="practice-note__player">{cue.player}</span>
                  </div>
                  <h3 className="practice-note__title">{cue.title}</h3>
                  <p className="practice-note__meta">
                    {cue.category.replace(/_/g, ' ')} · {knownMapName(cue.map) ?? cue.map ?? 'map unknown'} · {cue.site ?? 'site unknown'} · {cue.side ?? 'side unknown'}
                    {cue.eventId ? ` · ${cue.eventId}` : ''}
                  </p>
                  <label className="field-label" htmlFor={`cue-note-${cue.id}`}>Your observation or practice goal</label>
                  <textarea id={`cue-note-${cue.id}`} className="practice-editor__textarea" rows={2}
                    maxLength={PRACTICE_CUE_MAX_NOTE} value={cue.note}
                    placeholder="What will you hold, test or repeat when this moment appears again?"
                    onChange={(event) => store.updateNote(cue, event.target.value)} />
                  <div className="practice-note__actions">
                    <button type="button" className="link-btn" disabled={Boolean(unavailable)} onClick={() => onOpenCue(cue)}>
                      Open exact cue
                    </button>
                    {unavailable && <small>{unavailable}</small>}
                    <button type="button" className="link-btn practice-note__danger" onClick={() => store.removeCue(cue)}>
                      Delete cue
                    </button>
                  </div>
                  <div className="practice-note__later">
                    <strong>Compatible later evidence</strong>
                    {matches.length === 0 && otherCues.length === 0 ? (
                      <p className="panel__muted">
                        {sameMatch
                          ? 'No compatible decoded round shares this map, site, side and finding category yet.'
                          : 'This cue was saved from another match. Open that match to compare its decoded rounds.'}
                      </p>
                    ) : null}
                    {matches.length ? <ul>
                      {matches.map((match) => <li key={`${match.round.number}:${match.finding.id}`}>
                        <button type="button" className="link-btn" onClick={() => onOpenFinding(match.finding)}>
                          R{match.round.number} · {match.finding.clock ?? 'clock unavailable'} · {match.relation}
                        </button>
                        <small>{match.finding.title}</small>
                      </li>)}
                    </ul> : null}
                    {otherCues.length ? <ul>
                      {otherCues.map((other) => <li key={other.id}>
                        <span>{other.matchName} · R{other.round} · {other.clock ?? 'untimed'}</span>
                        <small>{other.title}</small>
                      </li>)}
                    </ul> : null}
                  </div>
                </article>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
