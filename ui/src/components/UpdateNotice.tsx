import { useEffect, useRef, useState } from 'react';
import { fetchHealthIdentity } from '../api';
import type { UpdateStatus } from '../types';
import {
  isInstalling,
  reconnectDecision,
  serviceRestarted,
  updateHeadline,
  updatePhase,
  updateProgressLabel,
  updateProgressPercent,
} from '../lib/update';
import './UpdateNotice.css';

const RECONNECT_TICK_MS = 2000;

export interface UpdateNoticeProps {
  bootId?: string;
  status: UpdateStatus | null;
  onInstall: () => void;
  onRetry: () => void;
}

export function UpdateNotice({ bootId, status, onInstall, onRetry }: UpdateNoticeProps) {
  const [notesOpen, setNotesOpen] = useState(false);
  const installingVersion = isInstalling(status?.state) ? status?.currentVersion : null;
  const [reconnect, setReconnect] = useState<'waiting' | 'give_up' | null>(null);
  const downSince = useRef<number | null>(null);

  useEffect(() => {
    downSince.current = null;
    setReconnect(null);
    if (!installingVersion && !bootId) return;
    let active = true;
    let timer: number;
    const tick = async () => {
      const health = await fetchHealthIdentity();
      if (!active) return;
      timer = window.setTimeout(tick, installingVersion || !health ? RECONNECT_TICK_MS : 15000);
      // A quick restart can finish between polls.
      if (serviceRestarted(bootId, installingVersion, health)) {
        window.location.reload();
        return;
      }
      if (health && bootId && health.bootId) {
        downSince.current = null;
        setReconnect(null);
        return;
      }
      if (downSince.current === null) {
        if (!health) downSince.current = Date.now();
        return;
      }
      const elapsed = Date.now() - downSince.current;
      const decision = reconnectDecision(elapsed, Boolean(health));
      if (decision === 'reload') {
        window.location.reload();
        return;
      }
      setReconnect(decision === 'give_up' ? 'give_up' : 'waiting');
    };
    timer = window.setTimeout(tick, RECONNECT_TICK_MS);
    return () => { active = false; window.clearTimeout(timer); };
  }, [installingVersion, bootId]);

  const phase = updatePhase(status);

  if (reconnect) {
    return (
      <aside className="update-notice update-notice--restart" role="status" aria-live="polite">
        <div className="update-notice__text">
          <strong>{installingVersion ? 'Siege Replay Lab is updating.' : 'Connection interrupted.'} Reconnecting automatically…</strong>
          {reconnect === 'give_up' ? (
            <span>
              The app did not come back within two minutes. Reopen
              Siege Replay Lab from the Start menu.
            </span>
          ) : (
            <span>Waiting for the local service to restart…</span>
          )}
        </div>
      </aside>
    );
  }

  if (!status) return null;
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
          <strong>Update unsuccessful</strong>
          {status.error && <span className="update-notice__error" role="alert">{status.error}</span>}
        </div>
        <div className="update-notice__actions">
          <button type="button" className="btn btn--primary btn--compact" onClick={onRetry}>
            Retry
          </button>
          <a href="https://github.com/MrDesjardins/siege-replay-lab/releases/latest" target="_blank" rel="noopener noreferrer" className="update-notice__link">Get installer</a>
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
