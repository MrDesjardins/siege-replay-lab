import type { ReactNode } from 'react';
import type { MatchSummary } from '../types';
import { FileIcon, LogoMark } from './Icons';
import { LIVE_HREF } from '../live/poller';

const WORKSPACES = { Decode: 'Decode Maps', Review: 'Match Review', Aim: 'Aim', Live: 'Live Review' } as const;
export type AppMode = keyof typeof WORKSPACES;

export interface AppHeaderProps {
  selectedMatch: MatchSummary | null;
  mode?: AppMode;
  aimHref: string;
  reviewHref?: string;
  children?: ReactNode;
}

export function AppHeader({ selectedMatch, mode = 'Review', aimHref, reviewHref = '#review', children }: AppHeaderProps) {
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

      <nav className="mode-switch" aria-label="Workspace">
        {(['Decode', 'Review', 'Aim', 'Live'] as const).map((item) => (
          <a
            key={item}
            href={item === 'Decode' ? '#decode' : item === 'Review' ? reviewHref : item === 'Aim' ? aimHref : LIVE_HREF}
            className={`mode-switch__btn${mode === item ? ' is-active' : ''}`}
            aria-current={mode === item ? 'page' : undefined}
          >
            {WORKSPACES[item]}
          </a>
        ))}
      </nav>

      <div className="topbar__right">
        {mode !== 'Review' ? null : selectedMatch ? (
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
        {mode === 'Review' && <span className="topbar__divider" aria-hidden="true" />}
        {children ?? <span className="topbar__status">Local service · 127.0.0.1:8765</span>}
      </div>
    </header>
  );
}
