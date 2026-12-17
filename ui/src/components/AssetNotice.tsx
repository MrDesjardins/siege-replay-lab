import { useEffect, useState } from 'react';
import { fetchAssetStatus, installAssets } from '../api';
import type { AssetStatus } from '../types';
import { assetPhase, assetProgressLabel } from '../lib/assets';
import './AssetNotice.css';

function messageOf(error: unknown): string {
  return error instanceof Error && error.message ? error.message : String(error);
}

export function AssetNotice({ initial = null }: { initial?: AssetStatus | null }) {
  const [status, setStatus] = useState<AssetStatus | null>(initial);
  const [started, setStarted] = useState(initial?.state === 'downloading');
  const [dismissed, setDismissed] = useState(() => {
    try { return window.localStorage.getItem('srl.assetNotice.dismissed') === '1'; } catch { return false; }
  });
  const dismiss = () => {
    setDismissed(true);
    try { window.localStorage.setItem('srl.assetNotice.dismissed', '1'); } catch { /* private mode */ }
  };
  const [busy, setBusy] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (initial) {
      setStatus(initial);
      if (initial.state === 'downloading') setStarted(true);
    }
  }, [initial]);

  useEffect(() => {
    if (initial) return;
    let active = true;
    fetchAssetStatus()
      .then((next) => {
        if (!active) return;
        setStatus(next);
        if (next.state === 'downloading') setStarted(true);
      })
      .catch(() => { /* an older service without the asset route just hides the notice */ });
    return () => { active = false; };
  }, [initial]);

  useEffect(() => {
    if (status?.state !== 'downloading') return;
    setStarted(true);
    const timer = window.setTimeout(() => {
      fetchAssetStatus().then(setStatus).catch(() => { /* keep the last state and retry next tick */ });
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [status]);

  const install = async () => {
    setBusy(true);
    setError(null);
    try {
      const next = await installAssets();
      setStarted(true);
      setStatus(next);
    } catch (exc) {
      setError(messageOf(exc));
    } finally {
      setBusy(false);
    }
  };

  const phase = assetPhase(status, started);
  if (dismissed || phase === 'hidden') return null;

  if (phase === 'downloading') {
    const percent = status && status.progress.total > 0
      ? Math.min(100, Math.round((status.progress.done / status.progress.total) * 100))
      : 0;
    return <aside className="asset-notice" role="status" aria-live="polite">
      <div className="asset-notice__text">
        <strong>Downloading map sheets and operator icons</strong>
        <span>{status ? assetProgressLabel(status) : 'Starting…'}</span>
        <div className="asset-notice__progress" aria-hidden="true"><span style={{ width: `${percent}%` }} /></div>
      </div>
      <div className="asset-notice__actions">
        <button type="button" className="link-btn" onClick={dismiss}>Hide</button>
      </div>
    </aside>;
  }

  if (phase === 'done') {
    return <aside className="asset-notice asset-notice--done" role="status">
      <div className="asset-notice__text">
        <strong>Map sheets and operator icons are installed</strong>
        <span>Reload to see the map sheets and operator icons in this match.</span>
      </div>
      <div className="asset-notice__actions">
        <button type="button" className="btn btn--primary btn--compact" onClick={() => window.location.reload()}>
          Reload to see map sheets
        </button>
      </div>
    </aside>;
  }

  const failure = error ?? (phase === 'error' ? status?.error ?? null : null);
  const showDetails = expanded || phase === 'error';
  return <aside className="asset-notice" role="status">
    {phase === 'error' ? <strong>Artwork download failed</strong> :
      <button type="button" className="asset-notice__toggle" aria-expanded={showDetails}
        onClick={() => setExpanded(!expanded)}>
        {showDetails ? 'Hide download details' : 'Get map sheets and icons'} <span aria-hidden="true">{showDetails ? '−' : '+'}</span>
      </button>}
    <button type="button" className="link-btn" onClick={dismiss}>Not now</button>
    {showDetails && <div className="asset-notice__details">
      <div className="asset-notice__text">
        <span>You can keep reviewing while missing artwork downloads.</span>
        {status && status.blueprints.expected > 0 && (
          <span className="asset-notice__count">
            Installed: {status.blueprints.have}/{status.blueprints.expected} map sheets,{' '}
            {status.operators.have}/{status.operators.expected} operator icons.
          </span>
        )}
        {failure && <span className="asset-notice__error" role="alert">{failure}</span>}
      </div>
      <button type="button" className="btn btn--primary btn--compact" disabled={busy} onClick={() => void install()}>
        {busy ? 'Starting…' : 'Download (~60 MB from Ubisoft)'}
      </button>
    </div>}
  </aside>;
}
