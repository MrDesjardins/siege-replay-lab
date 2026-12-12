import { useEffect, useRef, useState } from 'react';
import { fetchHealth } from '../api';
import type { UpdateStatus } from '../types';
import {
  isInstalling,
  reconnectDecision,
  updateHeadline,
  updatePhase,
  updateProgressLabel,
  updateProgressPercent,
} from '../lib/update';
import './UpdateNotice.css';

const RECONNECT_TICK_MS = 2000;

export interface UpdateNoticeProps {
  status: UpdateStatus | null;
  onInstall: () => void;
  onRetry: () => void;
}

export function UpdateNotice({ status, onInstall, onRetry }: UpdateNoticeProps) {
  const [notesOpen, setNotesOpen] = useState(false);
  const [installStarted, setInstallStarted] = useState(false);
  const [reconnect, setReconnect] = useState<'waiting' | 'give_up' | null>(null);
  const downSince = useRef<number | null>(null);

  useEffect(() => {
    if (isInstalling(status?.state)) setInstallStarted(true);
  }, [status?.state]);

  useEffect(() => {
    if (!installStarted) return;
    let active = true;
    const tick = async () => {
      const healthy = await fetchHealth();
      if (!active) return;
      // Leave the page alone while the service is still running; only treat a
      // dropped health route as the restart having begun.
      if (downSince.current === null) {
        if (!healthy) downSince.current = Date.now();
        return;
      }
      const elapsed = Date.now() - downSince.current;
      const decision = reconnectDecision(elapsed, healthy);
      if (decision === 'reload') {
        window.location.reload();
        return;
      }
      setReconnect(decision === 'give_up' ? 'give_up' : 'waiting');
    };
    const timer = window.setInterval(() => { void tick(); }, RECONNECT_TICK_MS);
    return () => { active = false; window.clearInterval(timer); };
  }, [installStarted]);

  const phase = updatePhase(status);
  if (!status) return null;

  if (reconnect) {
    return (
      <aside className="update-notice update-notice--restart" role="status" aria-live="polite">
        <div className="update-notice__text">
          <strong>Siege Replay Lab is updating. This page will reconnect automatically.</strong>
          {reconnect === 'give_up' ? (
            <span>
              The app did not come back within two minutes. If the installer finished, reopen
              Siege Replay Lab from the Start menu.
            </span>
          ) : (
            <span>Waiting for the local service to restart…</span>
          )}
        </div>
      </aside>
    );
  }

  if (phase === 'installing') {
    const percent = updateProgressPercent(status);
    return (
      <aside className="update-notice" role="status" aria-live="polite">
        <div className="update-notice__text">
          <strong>{updateProgressLabel(status)}</strong>
          {percent !== null && (
            <div className="update-notice__progress" aria-hidden="true">
              <span style={{ width: `${percent}%` }} />
            </div>
          )}
          <span>The app will restart when the installer finishes.</span>
        </div>
      </aside>
    );
  }

  if (phase === 'error') {
    return (
      <aside className="update-notice update-notice--error" role="status">
        <div className="update-notice__text">
          <strong>Could not install the update</strong>
          {status.error && <span className="update-notice__error" role="alert">{status.error}</span>}
        </div>
        <div className="update-notice__actions">
          <button type="button" className="btn btn--primary btn--compact" onClick={onRetry}>
            Retry
          </button>
        </div>
      </aside>
    );
  }

  if (phase !== 'available' || !status.latest) return null;

  return (
    <aside className="update-notice update-notice--available" role="status" aria-live="polite">
      <div className="update-notice__text">
        <strong>{updateHeadline(status)}</strong>
        <div className="update-notice__meta">
          <button
            type="button"
            className="link-btn"
            aria-expanded={notesOpen}
            onClick={() => setNotesOpen((open) => !open)}
          >
            {notesOpen ? 'Hide what’s new' : 'What’s new'}
          </button>
          {status.latest.htmlUrl && (
            <a
              className="update-notice__link"
              href={status.latest.htmlUrl}
              target="_blank"
              rel="noreferrer noopener"
            >
              View release on GitHub
            </a>
          )}
        </div>
        {notesOpen && (
          <pre className="update-notice__notes">
            {status.latest.notes?.trim() || 'No release notes were provided.'}
          </pre>
        )}
      </div>
      <div className="update-notice__actions">
        <button type="button" className="btn btn--primary btn--compact" onClick={onInstall}>
          Download and install
        </button>
      </div>
    </aside>
  );
}
