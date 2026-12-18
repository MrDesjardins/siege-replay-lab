import { useEffect, useRef, useState } from 'react';
import { fetchAimStatus, startAimImport } from '../api';
import type { AimStatus } from '../aim/types';

export function LibraryIndex({ matches, rounds, onIndexed }: {
  matches: number;
  rounds: number;
  onIndexed?: () => void;
}) {
  const [status, setStatus] = useState<AimStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  const [requested, setRequested] = useState(false);
  const importing = status?.importing ?? false;
  const watchedImporting = useRef(false);
  useEffect(() => {
    let active = true;
    let timer: number | undefined;
    const refresh = async () => {
      try {
        const next = await fetchAimStatus();
        if (!active) return;
        setStatus(next);
        if (watchedImporting.current && !next.importing) {
          watchedImporting.current = false;
          onIndexed?.();
        }
        if (next.importing) timer = window.setTimeout(() => void refresh(), 1500);
      } catch {
        if (active && importing) timer = window.setTimeout(() => void refresh(), 2500);
      }
    };
    if (importing) {
      watchedImporting.current = true;
      timer = window.setTimeout(() => void refresh(), 1500);
    } else void refresh();
    return () => { active = false; window.clearTimeout(timer); };
  }, [matches, rounds, importing, onIndexed]);

  const start = async () => {
    setStarting(true);
    setRequested(true);
    setError(null);
    try { setStatus(await startAimImport({ all: true })); }
    catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not start indexing.'); }
    finally { setStarting(false); }
  };
  const done = status?.progress?.done;
  const total = status?.progress?.total;
  return <section className="library-index" aria-label="Library-wide analysis">
    <div>
      <strong>Aim index across all days</strong>
      <p>{matches} saved matches · {rounds} round files. Build the Aim index locally; unchanged matches are skipped. Aim indexing is separate from Match Review decoding.</p>
      <p role="status">{importing ? `Indexing${done != null && total != null ? ` ${done} of ${total} matches` : ' matches'}…` : status ? `${status.matchesStored} matches indexed${status.pending?.length ? ` · ${status.pending.length} new or changed` : ''}` : ''}</p>
      {importing && <>
        <div className={`library-progress${total ? '' : ' library-progress--pending'}`} role="progressbar" aria-label="Library indexing"
          aria-valuemin={0} aria-valuemax={total || undefined} aria-valuenow={total ? done : undefined}>
          <span style={total ? { width: `${Math.min(100, (done ?? 0) / total * 100)}%` } : undefined} />
        </div>
        {status?.progress?.current && <p>Preparing {status.progress.current}</p>}
      </>}
      {requested && !importing && !starting && !error && status && <p role="status">Index check finished. Open Aim analysis for trends across matches.</p>}
      {status?.lastErrors?.length ? <p>{status.lastErrors.length} {status.lastErrors.length === 1 ? 'match needs' : 'matches need'} attention in Aim.</p> : null}
      {error && <p role="alert">{error}</p>}
    </div>
    <div className="library-index__actions">
      <button className="btn btn--primary" type="button" disabled={!matches || starting || importing} onClick={() => void start()}>
        {starting ? 'Starting…' : importing ? 'Indexing library…' : 'Index all saved matches'}
      </button>
      <a className="btn btn--ghost" href="#aim">Open Aim analysis</a>
    </div>
  </section>;
}
