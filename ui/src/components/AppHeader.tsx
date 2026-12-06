import type { ReactNode } from 'react';
import type { MatchSummary } from '../types';
import { FileIcon, LogoMark } from './Icons';

export type AppMode = 'Review' | 'Aim';

export interface AppHeaderProps {
  selectedMatch: MatchSummary | null;
  mode?: AppMode;
  onModeChange?: (mode: AppMode) => void;
  children?: ReactNode;
}

export function AppHeader({ selectedMatch, mode = 'Review', onModeChange, children }: AppHeaderProps) {
  return (
    <header className="topbar">
      <div className="brand">
        <span className="brand__mark">
          <LogoMark />
        </span>
        <div className="brand__text">
          <h1>Siege Replay Lab</h1>
          <p>Local round review workbench</p>
        </div>
      </div>

      {onModeChange ? (
        <nav className="mode-switch" aria-label="Workspace">
          {(['Review', 'Aim'] as const).map((item) => (
            <button
              key={item}
              type="button"
              className={`mode-switch__btn${mode === item ? ' is-active' : ''}`}
              aria-current={mode === item ? 'page' : undefined}
              onClick={() => onModeChange(item)}
            >
              {item === 'Review' ? 'Match review' : 'Aim'}
            </button>
          ))}
        </nav>
      ) : null}

      <div className="topbar__right">
        {mode === 'Aim' ? null : selectedMatch ? (
          <span
            className="topbar__match"
            title={`${selectedMatch.name} · ${selectedMatch.files.length} replay file${
              selectedMatch.files.length === 1 ? '' : 's'
            }`}
          >
            <FileIcon className="topbar__match-icon" />
            <span className="topbar__match-text">{selectedMatch.name}</span>
          </span>
        ) : (
          <span className="topbar__match topbar__match--empty">No match selected</span>
        )}
        {mode === 'Aim' ? null : <span className="topbar__divider" aria-hidden="true" />}
        {children ?? <span className="topbar__status">Local service · 127.0.0.1:8765</span>}
      </div>
    </header>
  );
}
