import { useState } from 'react';
import type { MatchSummary } from '../types';
import { groupMatches } from '../lib/matchLibrary';
import { matchMap } from '../lib/matchMap';

function MatchBanner({ match }: { match: MatchSummary }) {
  const [failed, setFailed] = useState(false);
  const slug = match.mapName ? matchMap({ match: { map: match.mapName } }).slug : null;
  return <span className="review-match-card__banner" aria-hidden="true">
    {slug && !failed && <img src={`/blueprints/${slug}-1.jpg`} alt="" loading="lazy" onError={() => setFailed(true)} />}
  </span>;
}

export function MatchGallery({ matches, loading, pending, error }: {
  matches: MatchSummary[] | null; loading: boolean; pending: boolean; error: string | null;
}) {
  const days = groupMatches(matches ?? []);
  return <section className="review-gallery" aria-labelledby="review-gallery-title">
    <header className="review-gallery__head">
      <div><p className="eyebrow">Saved replays</p><h1 id="review-gallery-title">Match Review</h1><p>One card per saved match. Open a match to browse its rounds.</p></div>
      {matches && <span className="count-chip">{matches.length} saved matches</span>}
    </header>
    {pending && <div className="review-gallery__status" role="status">Opening match… <div className="library-progress library-progress--pending" aria-hidden="true"><span /></div></div>}
    {error && <p className="review-gallery__status" role="alert">{error} <a href="#decode">Open Decode Maps</a></p>}
    {loading && !matches && <p role="status">Loading saved matches…</p>}
    {!loading && !error && !days.length && <p>No saved matches yet. <a href="#decode">Check your replay library</a>.</p>}
    {days.map(([day, entries]) => <section className="review-gallery__day" key={day} aria-label={day}>
      <h2>{day}</h2>
      <ul className="review-gallery__cards">{entries.map(match => {
        const stamp = match.playedAt ? new Date(match.playedAt) : null;
        const time = stamp && Number.isFinite(stamp.valueOf()) ? stamp.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }) : 'Time unknown';
        return <li key={match.id}><a className="review-match-card" href={`#review?${new URLSearchParams({ match: match.id })}`} title={match.name}>
          <MatchBanner key={match.mapName ?? ''} match={match} />
          <span className="review-match-card__body">
            <strong>{match.mapName ?? 'Map unknown'}</strong>
            <span>{time} · {match.files.length} {match.files.length === 1 ? 'round' : 'rounds'}</span>
            <span className="review-match-card__cta">Review match <span aria-hidden="true">→</span></span>
          </span>
        </a></li>;
      })}</ul>
    </section>)}
  </section>;
}
