import { useMemo, useState } from 'react';
import type { MatchSummary } from '../types';
import { fileNameLabel } from '../lib/format';
import { groupMatches, matchDisplay } from '../lib/matchLibrary';
import {
  EMPTY_LIBRARY_FILTERS,
  filterMatches,
  libraryFacets,
  matchCoverage,
  type LibraryFilters,
} from '../lib/matchFilters';
import { reviewFileState, reviewScope, roundFromFile } from '../lib/roundReadiness';
import { loadResumePoint, resumeTarget, type ResumePoint } from '../live/returnToReview';
import { ChevronRightIcon, FileIcon } from './Icons';
import { ErrorBanner, SkeletonLines } from './Feedback';
import { LibraryIndex } from './LibraryIndex';

export interface MatchPickerProps {
  matches: MatchSummary[] | null;
  loading: boolean;
  error: string | null;
  selected: MatchSummary | null;
  selectedFiles: Set<string>;
  decoding: boolean;
  decodeError: string | null;
  lastReview?: ResumePoint | null;
  /** Verify and open the selected scope without re-parsing. */
  onOpenDecoded: () => void;
  onRetryMatches: () => void;
  onSelect: (match: MatchSummary) => void;
  onToggleFile: (file: string) => void;
  onAllFiles: (selected: boolean) => void;
  onDecode: () => void;
  onIndexed?: () => void;
}

export function MatchPicker({
  matches,
  loading,
  error,
  selected,
  selectedFiles,
  decoding,
  decodeError,
  lastReview = null,
  onOpenDecoded,
  onRetryMatches,
  onSelect,
  onToggleFile,
  onAllFiles,
  onDecode,
  onIndexed,
}: MatchPickerProps) {
  // The day groups share one inventory scroller. The file scope and primary
  // action sit beside that list without nested day scroll areas.
  const [filters, setFilters] = useState<LibraryFilters>(EMPTY_LIBRARY_FILTERS);
  const [saved] = useState<ResumePoint | null>(() => loadResumePoint(lastReview));
  const scope = useMemo(() => reviewScope(selected, selectedFiles), [selected, selectedFiles]);
  const scopeReady = scope.ready;
  const scopeTone = scope.total === 0 ? 'none' : scopeReady ? 'current' : scope.changed > 0 ? 'changed' : 'new';
  const scopeSummary = scope.total === 0 ? 'none selected'
    : scopeReady ? 'ready in this decode'
      : [scope.changed && `${scope.changed} changed`, scope.new && `${scope.new} not decoded`, scope.missing && `${scope.missing} unavailable`].filter(Boolean).join(' · ');
  const filtered = useMemo(() => filterMatches(matches ?? [], filters), [matches, filters]);
  const resume = !decoding && !loading && !error ? resumeTarget(filtered, saved) : null;
  const facets = useMemo(() => libraryFacets(matches ?? []), [matches]);
  const filterActive = filters.text !== '' || filters.map !== '' || filters.mode !== 'all'
    || filters.from !== '' || filters.to !== '' || filters.player !== ''
    || filters.indexed !== 'all' || filters.coverage !== 'all';
  const update = (patch: Partial<LibraryFilters>) => setFilters((previous) => ({ ...previous, ...patch }));
  const allSelected = selected ? selectedFiles.size === selected.files.length : false;
  const noneSelected = selectedFiles.size === 0;

  return (
    <section className="panel replay-library" aria-labelledby="replays-heading">
      <header className="panel__head">
        <div>
          <p className="eyebrow">Source</p>
          <h2 id="replays-heading">Replay library</h2>
        </div>
        {matches ? <span className="count-chip">
          {filterActive ? `${filtered.length} / ${matches.length}` : matches.length}
        </span> : null}
      </header>
      {resume && <div><a className="btn btn--primary" href={resume.href}>{resume.label}</a></div>}
      {matches && matches.length > 0 && <LibraryIndex matches={matches.length} rounds={matches.reduce((n, match) => n + match.files.length, 0)} onIndexed={onIndexed} />}
      {matches && matches.length > 0 ? <div className="library-filters" role="group" aria-label="Filter saved matches">
        <label>Search
          <input type="search" value={filters.text} placeholder="Match, player or map"
            onChange={(event) => update({ text: event.target.value })} />
        </label>
        <label>Map
          <select value={filters.map} onChange={(event) => update({ map: event.target.value })}>
            <option value="">Any map</option>
            {facets.unknownMap ? <option value="unknown">Map unknown</option> : null}
            {facets.maps.map((name) => <option key={name} value={name}>{name}</option>)}
          </select>
        </label>
        <label>Mode
          <select value={filters.mode} onChange={(event) => update({ mode: event.target.value as LibraryFilters['mode'] })}>
            <option value="all">Any mode</option>
            <option value="standard">Standard</option>
            <option value="custom">Custom</option>
            <option value="unknown">Mode unknown</option>
          </select>
        </label>
        <label>Player
          <select value={filters.player} onChange={(event) => update({ player: event.target.value })}>
            <option value="">Any player</option>
            {facets.players.map((name) => <option key={name} value={name}>{name}</option>)}
          </select>
        </label>
        <label>From
          <input type="date" value={filters.from} onChange={(event) => update({ from: event.target.value })} />
        </label>
        <label>To
          <input type="date" value={filters.to} onChange={(event) => update({ to: event.target.value })} />
        </label>
        <label>Index
          <select value={filters.indexed} onChange={(event) => update({ indexed: event.target.value as LibraryFilters['indexed'] })}>
            <option value="all">Any index state</option>
            <option value="indexed">Aim indexed</option>
            <option value="pending">Aim update pending</option>
            <option value="unindexed">Not Aim indexed</option>
          </select>
        </label>
        <label>Coverage
          <select value={filters.coverage} onChange={(event) => update({ coverage: event.target.value as LibraryFilters['coverage'] })}>
            <option value="all">Any coverage</option>
            <option value="reviewed">Review decoded</option>
            <option value="partial">Partly decoded</option>
            <option value="none">Not decoded</option>
            <option value="aim-validated">Aim round validated</option>
            <option value="aim-excluded">Aim round excluded</option>
          </select>
        </label>
        {filterActive ? <button type="button" className="link-btn" onClick={() => setFilters(EMPTY_LIBRARY_FILTERS)}>
          Clear filters
        </button> : null}
        <p className="library-filters__note" role="status">
          {filtered.length} of {matches.length} matches. Map comes from a current decode or the Aim index, and mode can also come from the replay header;
          {' '}dates and coverage missing from this checkout stay unknown, not guessed.
        </p>
      </div> : null}

      <div className="replay-library__columns">
      <div className="replay-library__matches" tabIndex={0} aria-label="Saved matches by date">
      {loading ? (
        <SkeletonLines count={4} />
      ) : error ? (
        <ErrorBanner
          title="Cannot list replays"
          message={error}
          action={
            <button type="button" className="btn btn--ghost" onClick={onRetryMatches}>
              Retry
            </button>
          }
        />
      ) : matches && matches.length === 0 ? (
        <p className="panel__muted">
          No matches were found under the configured replay root. Add saved matches, then reload.
        </p>
      ) : (
        <>
          {filtered.length === 0 ? <p className="panel__muted">
            No saved match matches these filters. {matches?.length ? 'Clear or widen the filters to see the library.' : ''}
          </p> : null}
          {groupMatches(filtered).map(([day, entries]) => <section className="match-library-day" key={day}>
          <h3>{day} <small>· {entries.length} {entries.length === 1 ? 'match' : 'matches'}</small></h3>
          <ul className="match-list">
            {entries.map((match) => {
              const active = selected?.id === match.id;
              return (
                <li key={match.id}>
                  <button
                    type="button"
                    className={`match-item${active ? ' is-active' : ''}`}
                    onClick={() => onSelect(match)}
                    aria-pressed={active}
                  >
                    <FileIcon className="match-item__icon" />
                    <span className="match-item__body">
                      <span className="match-item__name" title={match.name}>{matchDisplay(match)}</span>
                      <span className="match-item__meta">
                        {match.files.length} saved {match.files.length === 1 ? 'round' : 'rounds'}
                        {' · '}{matchCoverage(match).review}
                        {' · '}{matchCoverage(match).aim}
                        {match.mode ? ` · ${match.mode === 'custom' ? 'Custom' : 'Standard'}` : ' · mode unknown'}
                        {match.aimValidation?.excludedRounds
                          ? ` · ${match.aimValidation.excludedRounds} Aim round(s) excluded`
                          : ''}
                      </span>
                      {active && <span className={`match-item__scope scope-summary--${scopeTone}`}>
                        {scope.total === 0 ? 'No rounds selected' : `Selected ${scope.total} · ${scopeSummary}`}
                      </span>}
                    </span>
                    <ChevronRightIcon className="match-item__chevron" />
                  </button>
                </li>
              );
            })}
          </ul></section>)}
        </>
      )}
      </div>

      {selected ? (
        <div className="file-block">
          <div className={`scope-summary scope-summary--${scopeTone}`} role="status">
            <span>
              <strong>{scope.total}</strong> of {selected.files.length} replay file{selected.files.length === 1 ? '' : 's'} selected · {scope.current} decoded · {scopeSummary}
            </span>
            {allSelected ? <span className="tag tag--pov">all</span> : null}
          </div>
          {scopeReady ? (
            <button type="button" className="btn btn--primary btn--block" onClick={onOpenDecoded} disabled={decoding || loading}>
              {decoding ? 'Opening selected files…' : `Open Match Review · ${scope.total} of ${selected.files.length} files`}
            </button>
          ) : (
            <button type="button" className="btn btn--primary btn--block" onClick={onDecode} disabled={decoding || loading || noneSelected}>
              {decoding ? <><span className="spinner" aria-hidden="true" />Preparing rounds…</>
                : scope.total === 0 ? 'Select at least one round'
                  : `Decode ${scope.total} of ${selected.files.length} file${selected.files.length === 1 ? '' : 's'}`}
            </button>
          )}
          {decoding && <div className="library-progress library-progress--pending" role="status" aria-label="Preparing selected round files"><span /></div>}
          <div className="file-block__head">
            <span className="field-label">Rounds · {matchDisplay(selected)}</span>
            <div className="file-block__links">
              <button
                type="button"
                className="link-btn"
                onClick={() => onAllFiles(true)}
                disabled={allSelected || decoding || loading}
              >
                All
              </button>
              <span aria-hidden="true">·</span>
              <button
                type="button"
                className="link-btn"
                onClick={() => onAllFiles(false)}
                disabled={noneSelected || decoding || loading}
              >
                None
              </button>
            </div>
          </div>

          <ul className="file-list">
            {selected.files.map((file, index) => {
              const checked = selectedFiles.has(file);
              const state = reviewFileState(selected, file);
              const round = roundFromFile(file);
              return (
                <li key={file}>
                  <label className="file-check" htmlFor={`file-${index}`}>
                    <input
                      id={`file-${index}`}
                      type="checkbox"
                      checked={checked}
                      onChange={() => onToggleFile(file)}
                      disabled={decoding || loading}
                    />
                    <span className="file-check__box" aria-hidden="true" />
                    <span className="file-check__name" title={file}>
                       {round !== null ? `Round ${round}` : fileNameLabel(file)}
                    </span>
                    <span className={`library-file-status library-file-status--${state}${state === 'current' ? ' is-ready' : ''}`}>
                      {state === 'current' ? 'Review ready' : state === 'changed' ? 'Changed' : 'Not decoded'}
                    </span>
                  </label>
                </li>
              );
            })}
          </ul>

          <p className="panel__hint">
            The browser never parses <code>.rec</code> files. Opening a round already proven current
            by the service reuses its decode; otherwise decoding replaces the latest decode for this match.
          </p>

          {decodeError ? <ErrorBanner title="Decode failed" message={decodeError} /> : null}
        </div>
      ) : null}
      </div>
    </section>
  );
}
