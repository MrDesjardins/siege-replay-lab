import type { ReactNode } from 'react';
import type { MatchSummary } from '../types';
import { LogoMark, SettingsIcon } from './Icons';
import { LIVE_HREF } from '../live/poller';
import { SETUPS_HREF } from '../lib/typicalSetups';

const WORKSPACES = { Decode: 'Decode Maps', Review: 'Match Review', Aim: 'Aim', Setups: 'Typical setups', Live: 'Live Review' } as const;
export type AppMode = keyof typeof WORKSPACES;

export interface AppHeaderProps {
  selectedMatch: MatchSummary | null;
  mode?: AppMode;
  aimHref: string;
  reviewHref?: string;
  appVersion?: string;
  onOpenReplayFolder?: () => void;
  onQuit?: () => void;
  onCheckForUpdates?: () => void;
  updateCheckBusy?: boolean;
  updateCheckMessage?: string | null;
  children?: ReactNode;
}

/**
 * One slim application bar: brand, mode tabs, and a settings menu for the
 * desktop-only actions. Match identity belongs to the review header.
 */
export function AppHeader({
  mode = 'Review', aimHref, reviewHref = '#review', children,
  appVersion, onOpenReplayFolder, onQuit,
  onCheckForUpdates, updateCheckBusy = false, updateCheckMessage = null,
}: AppHeaderProps) {
  const menu = onOpenReplayFolder || onQuit || onCheckForUpdates || appVersion || updateCheckMessage;
  return (
    <header className="topbar">
      <a className="brand" href={reviewHref} aria-label="Siege Replay Lab — Match Review">
        <span className="brand__mark">
          <LogoMark />
        </span>
        <span className="brand__text"><h1>Siege Replay Lab</h1></span>
      </a>

      <nav className="mode-switch" aria-label="Workspace">
        {(['Decode', 'Review', 'Aim', 'Setups', 'Live'] as const).map((item) => (
          <a
            key={item}
            href={item === 'Decode' ? '#decode' : item === 'Review' ? reviewHref : item === 'Aim' ? aimHref : item === 'Setups' ? SETUPS_HREF : LIVE_HREF}
            className={`mode-switch__btn${mode === item ? ' is-active' : ''}`}
            aria-current={mode === item ? 'page' : undefined}
          >
            {WORKSPACES[item]}
          </a>
        ))}
      </nav>

      <div className="topbar__right">
        {children}
        {menu ? (
          <details className="app-menu">
            <summary className="icon-btn app-menu__trigger" aria-label="Application menu" title="Application menu">
              <SettingsIcon />
            </summary>
            <div className="app-menu__panel">
              {appVersion ? <p className="app-menu__meta">Siege Replay Lab v{appVersion}</p> : null}
              {onOpenReplayFolder ? (
                <button type="button" className="app-menu__item" onClick={onOpenReplayFolder}>Replay folder…</button>
              ) : null}
              {onCheckForUpdates ? (
                <button type="button" className="app-menu__item" disabled={updateCheckBusy} onClick={onCheckForUpdates}>
                  {updateCheckBusy ? 'Checking for updates…' : 'Check for updates'}
                </button>
              ) : null}
              {updateCheckMessage ? <p className="app-menu__note" role="status" aria-live="polite">{updateCheckMessage}</p> : null}
              {onQuit ? <button type="button" className="app-menu__item app-menu__item--danger" onClick={onQuit}>Quit</button> : null}
            </div>
          </details>
        ) : null}
      </div>
    </header>
  );
}
