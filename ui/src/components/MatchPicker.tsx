import { useEffect, useState } from 'react';
import type { MatchSummary } from '../types';
import { fileNameLabel } from '../lib/format';
import { ChevronRightIcon, FileIcon } from './Icons';
import { ErrorBanner, SkeletonLines } from './Feedback';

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
    <section className="panel" aria-labelledby="replays-heading">
      <header className="panel__head">
        <div>
          <p className="eyebrow">Source</p>
          <h2 id="replays-heading">Replay files</h2>
        </div>
        {matches ? <span className="count-chip">{matches.length}</span> : null}
      </header>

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
            <span className="match-current__name">{selected.name}</span>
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
          <ul className="match-list">
            {matches?.map((match) => {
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
                      <span className="match-item__name">{match.name}</span>
                      <span className="match-item__meta">
                        {match.files.length} replay file{match.files.length === 1 ? '' : 's'}
                      </span>
                    </span>
                    <ChevronRightIcon className="match-item__chevron" />
                  </button>
                </li>
              );
            })}
          </ul>
          {hasDecoded ? (
            <div className="scope-actions">
              <button type="button" className="link-btn" onClick={() => setShowMatchList(false)}>
                Hide match list
              </button>
            </div>
          ) : null}
        </>
      )}

      {selected ? (
        <div className="file-block">
          <div className="file-block__head">
            <span className="field-label">Decode scope</span>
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
                          {fileNameLabel(file)}
                        </span>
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

          <button
            type="button"
            className="btn btn--primary btn--block"
            onClick={onDecode}
            disabled={decoding || selectedFiles.size === 0}
          >
            {decoding ? (
              <>
                <span className="spinner" aria-hidden="true" />
                Decoding on the local service…
              </>
            ) : (
              <>
                {hasDecoded ? 'Re-decode' : 'Decode'} {selectedFiles.size} of{' '}
                {selected.files.length} file{selected.files.length === 1 ? '' : 's'}
              </>
            )}
          </button>

          <p className="panel__hint">
            The browser never parses <code>.rec</code> files. Decoding runs on the local service and
            replaces the latest decode for this match.
          </p>

          {decodeError ? <ErrorBanner title="Decode failed" message={decodeError} /> : null}
        </div>
      ) : null}
    </section>
  );
}
