import { useEffect, useState } from 'react';
import type { MatchSummary } from '../types';
import { fileNameLabel } from '../lib/format';
import { groupMatches, matchDisplay } from '../lib/matchLibrary';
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
  hasDecoded: boolean;
  onRetryMatches: () => void;
  onSelect: (match: MatchSummary) => void;
  onToggleFile: (file: string) => void;
  onAllFiles: (selected: boolean) => void;
  onDecode: () => void;
}

export function MatchPicker({
  matches,
  loading,
  error,
  selected,
  selectedFiles,
  decoding,
  decodeError,
  hasDecoded,
  onRetryMatches,
  onSelect,
  onToggleFile,
  onAllFiles,
  onDecode,
}: MatchPickerProps) {
  const [showMatchList, setShowMatchList] = useState(!hasDecoded);
  const [showFileList, setShowFileList] = useState(!hasDecoded);

  useEffect(() => {
    setShowMatchList(!hasDecoded);
    setShowFileList(!hasDecoded);
  }, [hasDecoded]);

  useEffect(() => {
    setShowMatchList(true);
    setShowFileList(true);
  }, [selected?.id]);

  const allSelected = selected ? selectedFiles.size === selected.files.length : false;
  const noneSelected = selectedFiles.size === 0;
  const collapsedMatch = Boolean(hasDecoded && selected && !showMatchList);
  const collapsedFiles = Boolean(hasDecoded && selected && !showFileList);

  return (
    <section className="panel replay-library" aria-labelledby="replays-heading">
      <header className="panel__head">
        <div>
          <p className="eyebrow">Source</p>
          <h2 id="replays-heading">Replay library</h2>
        </div>
        {matches ? <span className="count-chip">{matches.length}</span> : null}
      </header>
      {matches && matches.length > 0 && <LibraryIndex matches={matches.length} rounds={matches.reduce((n, match) => n + match.files.length, 0)} />}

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
      ) : collapsedMatch && selected ? (
        <div className="match-current">
          <FileIcon className="match-item__icon" />
          <span className="match-current__body">
            <span className="match-current__name" title={selected.name}>{matchDisplay(selected)}</span>
            <span className="match-current__meta">
              {selected.files.length} replay file{selected.files.length === 1 ? '' : 's'} · decoded
            </span>
          </span>
          <button type="button" className="link-btn" onClick={() => setShowMatchList(true)}>
            Change
          </button>
        </div>
      ) : (
        <>
          {groupMatches(matches ?? []).map(([day, entries]) => <section className="match-library-day" key={day}>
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
                        {' · '}{match.decodedFiles?.length ?? 0}/{match.files.length} review ready
                        {match.aimIndexed ? ' · Aim ready' : match.aimIndexed === false ? ' · Aim update needed' : ''}
                      </span>
                    </span>
                    <ChevronRightIcon className="match-item__chevron" />
                  </button>
                </li>
              );
            })}
          </ul></section>)}
          {hasDecoded ? (
            <div className="scope-actions">
              <button type="button" className="link-btn" onClick={() => setShowMatchList(false)}>
                Hide match list
              </button>
            </div>
          ) : null}
        </>
      )}
      </div>

      {selected ? (
        <div className="file-block">
          <button type="button" className="btn btn--primary btn--block" onClick={onDecode} disabled={decoding || noneSelected}>
            {decoding ? <><span className="spinner" aria-hidden="true" />Preparing rounds…</> : `${selectedFiles.size > 0 && [...selectedFiles].every(file => selected.decodedFiles?.includes(file)) ? 'Open decoded' : 'Decode'} ${selectedFiles.size} of ${selected.files.length} files`}
          </button>
          {decoding && <div className="library-progress library-progress--pending" role="status" aria-label="Preparing selected round files"><span /></div>}
          <div className="file-block__head">
            <span className="field-label">Rounds · {matchDisplay(selected)}</span>
            {collapsedFiles ? (
              <button type="button" className="link-btn" onClick={() => setShowFileList(true)}>
                Edit files
              </button>
            ) : (
              <div className="file-block__links">
                <button
                  type="button"
                  className="link-btn"
                  onClick={() => onAllFiles(true)}
                  disabled={allSelected || decoding}
                >
                  All
                </button>
                <span aria-hidden="true">·</span>
                <button
                  type="button"
                  className="link-btn"
                  onClick={() => onAllFiles(false)}
                  disabled={noneSelected || decoding}
                >
                  None
                </button>
              </div>
            )}
          </div>

          {collapsedFiles ? (
            <div className="scope-summary">
              <span>
                <strong>{selectedFiles.size}</strong> of {selected.files.length} replay files
                selected
              </span>
              {allSelected ? <span className="tag tag--pov">all</span> : null}
            </div>
          ) : (
            <>
              <ul className="file-list">
                {selected.files.map((file, index) => {
                  const checked = selectedFiles.has(file);
                  return (
                    <li key={file}>
                      <label className="file-check" htmlFor={`file-${index}`}>
                        <input
                          id={`file-${index}`}
                          type="checkbox"
                          checked={checked}
                          onChange={() => onToggleFile(file)}
                          disabled={decoding}
                        />
                        <span className="file-check__box" aria-hidden="true" />
                        <span className="file-check__name" title={file}>
                          {/[-_]R(\d+)\.rec$/i.test(file) ? `Round ${Number(file.match(/[-_]R(\d+)\.rec$/i)?.[1])}` : fileNameLabel(file)}
                        </span>
                        <span className={`library-file-status${selected.decodedFiles?.includes(file) ? ' is-ready' : ''}`}>{selected.changedFiles?.includes(file) ? 'Changed' : selected.decodedFiles?.includes(file) ? 'Review ready' : 'Not decoded'}</span>
                      </label>
                    </li>
                  );
                })}
              </ul>
              {hasDecoded ? (
                <div className="scope-actions">
                  <button
                    type="button"
                    className="link-btn"
                    onClick={() => setShowFileList(false)}
                  >
                    Hide file list
                  </button>
                </div>
              ) : null}
            </>
          )}

          <p className="panel__hint">
            The browser never parses <code>.rec</code> files. Decoding runs on the local service and
            replaces the latest decode for this match.
          </p>

          {decodeError ? <ErrorBanner title="Decode failed" message={decodeError} /> : null}
        </div>
      ) : null}
      </div>
    </section>
  );
}
