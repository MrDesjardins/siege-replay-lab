import { useEffect, useMemo, useState } from 'react';
import { loadResumePoint, resumeTarget, type ResumePoint } from '../live/returnToReview';
import type { DecodeQueueStatus, MatchSummary } from '../types';
import { groupMatches, matchHeaderFacts } from '../lib/matchLibrary';
import { matchMap } from '../lib/matchMap';
import { blueprintMap } from '../lib/blueprintMaps';
import { EMPTY_LIBRARY_FILTERS, filterMatches, libraryFacets, matchedPeople, peopleTerms, type LibraryFilters } from '../lib/matchFilters';
import { queueCardView, queueEntry, queueSummary } from '../lib/decodeQueue';

function MatchBanner({ match }: { match: MatchSummary }) {
  const [failed, setFailed] = useState(false);
  const slug = match.mapName ? matchMap({ match: { map: match.mapName } }).slug : null;
  // Not every map ships sheet 1 (Stadium Alpha's is an annotated overview the app leaves out).
  const sheets = blueprintMap(slug)?.sheets ?? [];
  const sheet = sheets.length === 0 || sheets.some(item => item.sheet === 1) ? 1 : sheets[0].sheet;
  return <span className="review-match-card__banner" aria-hidden="true">
    {slug && !failed && <img src={`/blueprints/${slug}-${sheet}.jpg`} alt="" loading="lazy" onError={() => setFailed(true)} />}
  </span>;
}

type GalleryFilters = Pick<LibraryFilters, 'people' | 'text' | 'map' | 'mode' | 'from' | 'to'>;
const EMPTY: GalleryFilters = { people: '', text: '', map: '', mode: 'all', from: '', to: '' };
// Kept for the browser tab, so returning from a match keeps the search.
const STORAGE_KEY = 'siege-replay-lab:review-gallery-filters';

function loadFilters(): GalleryFilters {
  try {
    const saved = JSON.parse(sessionStorage.getItem(STORAGE_KEY) ?? 'null') as Partial<GalleryFilters> | null;
    if (!saved || typeof saved !== 'object') return EMPTY;
    const text = (key: keyof GalleryFilters) => typeof saved[key] === 'string' ? saved[key] as string : EMPTY[key] as string;
    const mode = ['all', 'standard', 'custom', 'unknown'].includes(saved.mode as string) ? saved.mode as GalleryFilters['mode'] : 'all';
    return { people: text('people'), text: text('text'), map: text('map'), mode, from: text('from'), to: text('to') };
  } catch { return EMPTY; }
}

export function MatchGallery({ matches, loading, pending, error, lastReview, queue = null, queueError = null, queueOffline = null, queueStarting = false, onDecodeAll, onDecodeMatch }: {
  lastReview: ResumePoint | null;
  matches: MatchSummary[] | null; loading: boolean; pending: boolean; error: string | null;
  queue?: DecodeQueueStatus | null;
  queueError?: string | null;
  queueOffline?: string | null;
  queueStarting?: boolean;
  onDecodeAll?: () => void;
  onDecodeMatch?: (matchId: string) => void;
}) {
  const [saved] = useState<ResumePoint | null>(() => loadResumePoint(lastReview));
  const [filters, setFilters] = useState<GalleryFilters>(loadFilters);
  useEffect(() => {
    try { sessionStorage.setItem(STORAGE_KEY, JSON.stringify(filters)); } catch { /* storage unavailable */ }
  }, [filters]);
  const update = (patch: Partial<GalleryFilters>) => setFilters(previous => ({ ...previous, ...patch }));
  const all = matches ?? [];
  const facets = useMemo(() => libraryFacets(all), [all]);
  const visible = useMemo(() => filterMatches(all, { ...EMPTY_LIBRARY_FILTERS, ...filters }), [all, filters]);
  const active = Object.entries(filters).some(([key, value]) => value !== EMPTY[key as keyof GalleryFilters]);
  const needsRoster = peopleTerms(filters.people).length > 0 || filters.text.trim() !== '';
  const needsMap = filters.map !== '' && filters.map !== 'unknown';
  const noRoster = all.filter(match => !match.players?.length).length;
  const noMap = all.filter(match => !match.mapName).length;
  const unknownCount = needsRoster ? noRoster : needsMap ? noMap : 0;
  const days = groupMatches(visible);
  const resume = !pending && !loading && !error ? resumeTarget(visible, saved) : null;
  const queueState = queueSummary(queue, all);
  const progress = queueState.total > 0 ? Math.min(100, queueState.done / queueState.total * 100) : 0;
  // The last name typed (after a comma) drives the suggestions.
  const typing = filters.people.split(',').at(-1)?.trim().toLocaleLowerCase() ?? '';
  const prefix = filters.people.includes(',') ? `${filters.people.slice(0, filters.people.lastIndexOf(',') + 1).trimEnd()} ` : '';
  const suggestions = typing ? facets.players.filter(name => name.toLocaleLowerCase().includes(typing)).slice(0, 30) : facets.players;

  return <section className="review-gallery" aria-labelledby="review-gallery-title">
    <header className="review-gallery__head">
      <div><p className="eyebrow">Saved replays</p><h1 id="review-gallery-title">Match Review</h1><p>One card per saved match. Open a match to browse its rounds.</p></div>
      {matches && <span className="count-chip" role="status">{active ? `${visible.length} of ${matches.length} matches` : `${matches.length} saved matches`}</span>}
    </header>
    {resume && <div><a className="btn btn--primary" href={resume.href}>{resume.label}</a></div>}
    {all.length > 0 && <div className="review-gallery__actions">
      <button type="button" className="btn btn--primary" onClick={onDecodeAll}
        disabled={queueStarting || queueState.active || queueState.needed === 0}
        title="Decode every saved match that still needs review decoding, regardless of the filters, newest first">
        {queueState.active && <span className="spinner" aria-hidden="true" />}
        {queueStarting ? 'Starting…' : queueState.label}
      </button>
      {queueState.active && <div className={`library-progress review-gallery__queue-progress${queueState.total ? '' : ' library-progress--pending'}`} role="progressbar"
        aria-label="Decoding all needed maps" aria-valuemin={0} aria-valuemax={queueState.total || undefined}
        aria-valuenow={queueState.total ? queueState.done : undefined}>
        <span style={queueState.total ? { width: `${progress}%` } : undefined} />
      </div>}
      <span className="review-gallery__queue-note" role="status">{queueState.note}</span>
      <a className="btn btn--ghost" href="#decode" title="Choose specific replay files and index Aim (legacy Decode Maps)">Advanced picker</a>
    </div>}
    {queueError && <p className="review-gallery__status" role="alert">{queueError}</p>}
    {queueOffline && <p className="review-gallery__status" role="status">{queueOffline}</p>}
    {all.length > 0 && <div className="library-filters review-gallery__filters" role="search" aria-label="Find a saved match">
      <label className="review-gallery__people">Played with
        <input type="search" list="review-gallery-players" value={filters.people} autoComplete="off"
          placeholder="Player name, or several: Alice, Bob"
          aria-describedby="review-gallery-people-hint"
          onChange={event => update({ people: event.target.value })} />
        <datalist id="review-gallery-players">
          {suggestions.map(name => <option key={name} value={`${prefix}${name}`} />)}
        </datalist>
      </label>
      <label>Search
        <input type="search" value={filters.text} placeholder="Match, map or player" onChange={event => update({ text: event.target.value })} />
      </label>
      <label>Map
        <select value={filters.map} onChange={event => update({ map: event.target.value })}>
          <option value="">Any map</option>
          {facets.maps.map(name => <option key={name} value={name.toLocaleLowerCase()}>{name}</option>)}
          {facets.unknownMap && <option value="unknown">Map unknown</option>}
        </select>
      </label>
      <label>Mode
        <select value={filters.mode} onChange={event => update({ mode: event.target.value as GalleryFilters['mode'] })}>
          <option value="all">Any mode</option>
          <option value="standard">Standard</option>
          <option value="custom">Custom</option>
          <option value="unknown">Mode unknown</option>
        </select>
      </label>
      <label>From
        <input type="date" value={filters.from} max={filters.to || undefined} onChange={event => update({ from: event.target.value })} />
      </label>
      <label>To
        <input type="date" value={filters.to} min={filters.from || undefined} onChange={event => update({ to: event.target.value })} />
      </label>
      {active && <button type="button" className="link-btn" onClick={() => setFilters(EMPTY)}>Clear filters</button>}
      <p className="library-filters__note" id="review-gallery-people-hint">
        Partial names work; separate several people with commas to find matches you played with all of them.
        {unknownCount > 0 && <> {unknownCount} of {all.length} saved matches have no decoded {needsRoster ? 'player list' : 'map'} yet, so they can’t match. <a href="#decode">Decode or index them</a>.</>}
      </p>
    </div>}
    {pending && <div className="review-gallery__status" role="status">Opening match… <div className="library-progress library-progress--pending" aria-hidden="true"><span /></div></div>}
    {error && <p className="review-gallery__status" role="alert">{error} <a href="#decode">Open advanced picker</a></p>}
    {loading && !matches && <p role="status">Loading saved matches…</p>}
    {!loading && !error && !all.length && <p>No saved matches yet. <a href="#decode">Check your replay library</a>.</p>}
    {all.length > 0 && !visible.length && <p className="review-gallery__status">No saved match fits these filters. <button type="button" className="link-btn" onClick={() => setFilters(EMPTY)}>Clear filters</button></p>}
    {days.map(([day, entries]) => <section className="review-gallery__day" key={day} aria-label={day}>
      <h2>{day}</h2>
      <ul className="review-gallery__cards">{entries.map(match => {
        const stamp = match.playedAt ? new Date(match.playedAt) : null;
        const time = stamp && Number.isFinite(stamp.valueOf()) ? stamp.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }) : 'Time unknown';
        const people = matchedPeople(match, filters.people) ?? [];
        const facts = matchHeaderFacts(match);
        const view = queueCardView(match, queueEntry(queue, match.id));
        const decoded = match.decodedFiles?.length ?? 0;
        const body = <>
          <MatchBanner key={match.mapName ?? ''} match={match} />
          <span className="review-match-card__body">
            <strong>{match.mapName ?? 'Map unknown'}</strong>
            <span>{time} · {match.files.length} {match.files.length === 1 ? 'round' : 'rounds'}</span>
            {facts.length > 0 && <span className="review-match-card__facts" title={facts.join(' · ')}>{facts.join(' · ')}</span>}
            {people.length > 0 && <span className="review-match-card__people">With {people.join(', ')}</span>}
            <span>{decoded} of {match.files.length} decoded{match.changedFiles?.length ? ' · ' + match.changedFiles.length + ' changed' : ''}</span>
            {view.kind === 'running' && <>
              <span className="review-match-card__queue-detail">{view.detail}</span>
              {view.progress && <span className={`library-progress review-match-card__bar${view.progress.indeterminate ? ' library-progress--pending' : ''}`}
                role="progressbar" aria-label={`Decoding ${match.mapName ?? match.name}`}
                aria-valuemin={0} aria-valuemax={view.progress.total}
                aria-valuenow={view.progress.indeterminate ? undefined : view.progress.done}>
                <span style={view.progress.indeterminate ? undefined : { width: `${view.progress.done / view.progress.total * 100}%` }} />
              </span>}
            </>}
            {(view.kind === 'queued' || view.kind === 'decode') && view.detail && <span className="review-match-card__queue-detail">{view.detail}</span>}
            {view.kind === 'failed' && <span className="review-match-card__error" role="status">{view.error}</span>}
            <span className="review-match-card__cta">{view.label}</span>
          </span>
        </>;
        if (view.kind === 'ready') {
          return <li key={match.id}><a className="review-match-card" href={`#review?${new URLSearchParams({ match: match.id })}`}
            title={[match.name, match.players?.length ? `Players: ${match.players.join(', ')}` : 'Player list not decoded yet', ...facts].join('\n')}>
            {body}
          </a></li>;
        }
        return <li key={match.id}><button type="button"
          className={`review-match-card review-match-card--pending review-match-card--${view.kind}`}
          onClick={() => { if (view.canClick) onDecodeMatch?.(match.id); }}
          disabled={queueStarting || !view.canClick}
          aria-busy={view.kind === 'queued' || view.kind === 'running'}
          title={[match.name, view.detail, view.error].filter(Boolean).join('\n')}>
          {body}
        </button></li>;
      })}</ul>
    </section>)}
  </section>;
}
