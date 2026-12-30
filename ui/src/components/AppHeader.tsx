import type { ReactNode } from 'react';
import type { MatchSummary } from '../types';
import { LogoMark, SettingsIcon } from './Icons';
import { LIVE_HREF } from '../live/poller';
import { SETUPS_HREF } from '../lib/typicalSetups';
import clanIcon from '../circus-maximus.webp';
import './Community.css';

const WORKSPACES = { Review: 'Match Review', Aim: 'Aim', Setups: 'Setups', Live: 'Live Review' } as const;
export type AppMode = keyof typeof WORKSPACES;
/** Phone labels, so all four workspaces stay visible without scrolling. */
const SHORT: Partial<Record<AppMode, string>> = { Review: 'Review', Live: 'Live' };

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
        {(['Review', 'Aim', 'Setups', 'Live'] as const).map((item) => (
          <a
            key={item}
            href={item === 'Review' ? reviewHref : item === 'Aim' ? aimHref : item === 'Setups' ? SETUPS_HREF : LIVE_HREF}
            className={`mode-switch__btn${mode === item ? ' is-active' : ''}`}
            aria-current={mode === item ? 'page' : undefined}
          >
            {SHORT[item] ? <><span className="mode-switch__long">{WORKSPACES[item]}</span><span className="mode-switch__short">{SHORT[item]}</span></> : WORKSPACES[item]}
          </a>
        ))}
      </nav>

      <div className="topbar__right">
        {children}
        <button type="button" className="clan-trigger" {...{ popovertarget: 'clan-info' }} aria-label="Circus Maximus · Siege Discord">
          <img src={clanIcon} width="32" height="32" alt="" />
          <span>Circus Maximus<small>Siege Discord</small></span>
        </button>
        <aside id="clan-info" {...{ popover: 'auto' }} aria-label="Circus Maximus">
          <strong>Circus Maximus</strong>
          <p>We take Siege seriously, but having fun comes first. We’re a mature crew who share callouts, laugh off a bad round and queue up together again.</p>
          <a href="https://discord.com/channels/1224166062581612574" target="_blank" rel="noopener noreferrer">Open Discord ↗ (members)</a>
        </aside>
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
