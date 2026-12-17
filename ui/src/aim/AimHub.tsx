import { useCallback, useEffect, useRef, useState } from 'react';
import './aim.css';
import { ApiError } from '../api';
import { ErrorBanner } from '../components/Feedback';
import { CrosshairIcon } from '../components/Icons';
import { FIXTURE_MODE, errorText, getStatus, importMatches, isNotFound } from './data';
import { aimHref, parseAimHash, useHash } from './route';
import type { AimStatus } from './types';
import { AimHome } from './AimHome';
import { AimMatchView } from './AimMatch';
import { EngagementView } from './EngagementView';

/**
 * Top-level Aim experience: gates on /api/aim/status (import call-to-action,
 * progress polling, missing backend), then routes by hash to Home, Match or
 * the Engagement theater.
 */
export default function AimHub() {
  const hash = useHash();
  const route = parseAimHash(hash);
  const [status, setStatus] = useState<AimStatus | null>(null);
  const [statusError, setStatusError] = useState<{ message: string; missing: boolean } | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const pollTimer = useRef<number | null>(null);

  const loadStatus = useCallback(async () => {
    try {
      const next = await getStatus();
      setStatus(next);
      setStatusError(null);
      if (!next.importing && next.matchesStored > 0) setImportError(null);
      return next;
    } catch (error) {
      setStatusError({ message: errorText(error), missing: isNotFound(error) });
      return null;
    }
  }, []);

  useEffect(() => {
    void loadStatus();
  }, [loadStatus]);

  // Poll every 1.5 s while an import runs; refresh the views when it ends.
  useEffect(() => {
    if (!status?.importing) return;
    pollTimer.current = window.setTimeout(async () => {
      const next = await loadStatus();
      if (next && !next.importing) setRefreshKey((k) => k + 1);
    }, 1500);
    return () => {
      if (pollTimer.current) window.clearTimeout(pollTimer.current);
    };
  }, [status, loadStatus]);

  // Scroll to top on view changes, but never on a home filter or tab update.
  const navigationKey = route.view === 'match' ? `match:${route.matchId}:${route.round ?? ''}`
    : route.view === 'engagement' ? `engagement:${route.id}:${route.browse ?? ''}`
      : route.view;
  const previousNavigation = useRef(navigationKey);
  const exactRound = route.view === 'match' && route.round !== undefined;
  useEffect(() => {
    if (previousNavigation.current === navigationKey) return;
    if (!exactRound) window.scrollTo({ top: 0, behavior: 'auto' });
    previousNavigation.current = navigationKey;
  }, [navigationKey, exactRound]);

  const startImport = async (retry = false) => {
    setImportError(null);
    try {
      const failures = status?.lastErrors?.map((e) => e.matchId);
      const failed = status?.failed ?? [];
      if (route.view === 'match') {
        // A Retry repeats the failed job's verified scope, not a wider match.
        const scope = retry ? failed.find((entry) => entry.matchId === route.matchId)?.files : undefined;
        await importMatches({ matches: [route.matchId], force: retry,
          ...(scope?.length ? { files: scope } : {}) });
      } else if (retry && failures?.length) {
        // Prefer a recorded failed scope when exactly one job failed.
        const scoped = failed.find((entry) => entry.files?.length);
        const request = scoped?.files?.length && failures.length === 1
          ? { matches: [scoped.matchId], files: scoped.files, force: true }
          : { matches: failures, force: true };
        await importMatches(request);
      } else {
        await importMatches({ all: true });
      }
      const next = await loadStatus();
      if (next && !next.importing) setRefreshKey((k) => k + 1);
    } catch (error) {
      setImportError(errorText(error));
    }
  };

  // A match page that needs an index starts the same import automatically.
  // One automatic POST per distinct status; only a terminal `aim_auto_failed`
  // closes the attempt for this match, and the explicit Index/Retry button
  // remains either way.
  const routeMatchId = route.view === 'match' ? route.matchId : null;
  const autoAttempted = useRef<string | null>(null);
  const autoFailed = useRef(new Set<string>());
  useEffect(() => {
    if (!routeMatchId || !status || status.importing) return;
    const pending = !status.matchesStored || status.pending?.some((entry) => entry.matchId === routeMatchId);
    if (!pending) return;
    const signature = JSON.stringify([
      routeMatchId,
      status.importing,
      status.matchesStored,
      status.pending?.map((entry) => `${entry.matchId}:${entry.reason}`) ?? [],
      status.lastErrors?.map((entry) => entry.matchId) ?? [],
    ]);
    if (autoFailed.current.has(routeMatchId) || autoAttempted.current === signature) return;
    autoAttempted.current = signature;
    setImportError(null);
    void importMatches({ matches: [routeMatchId], auto: true }).then((next) => {
      setStatus(next);
      if (!next.importing) setRefreshKey((k) => k + 1);
    }).catch(async (error) => {
      if (error instanceof ApiError && error.status === 409) {
        // Busy/unverified: the next status change re-arms. A failed
        // fingerprint is terminal for this match until a manual retry.
        if (error.code === 'aim_auto_failed') autoFailed.current.add(routeMatchId);
        await loadStatus();
        return;
      }
      setImportError(errorText(error));
    });
  }, [routeMatchId, status, loadStatus]);

  let body;
  const player = status?.defaultPlayer ?? status?.players[0]?.profileId ?? status?.players[0]?.name ?? null;
  const requestedPlayer = route.view === 'invalid' ? null : route.player;
  const activePlayer = requestedPlayer ?? player;
  if (route.view === 'invalid') {
    body = <div className="aim-page"><ErrorBanner title="Invalid Aim link" message="This Aim address is incomplete or malformed. Open Aim to find the match or engagement again."
      action={<a className="btn btn--ghost" href={aimHref({ view: 'home', player })}>Back to Aim</a>} /></div>;
  } else if (statusError) {
    body = statusError.missing ? (
      <section className="aim-gate" aria-labelledby="aim-gate-title">
        <span className="aim-gate__icon"><CrosshairIcon /></span>
        <h2 id="aim-gate-title">Aim service not available on this server build</h2>
        <p>
          The local service answered, but it has no <code>/api/aim</code> routes yet. Update and restart
          <code> server.py</code>{import.meta.env.DEV ? ', or preview the experience with demo data.' : '.'}
        </p>
        <div className="aim-gate__actions">
          {import.meta.env.DEV ? <a className="btn btn--primary" href="?aimFixtures=1#aim">Open demo data</a> : null}
          <button type="button" className="btn btn--ghost" onClick={() => void loadStatus()}>Retry</button>
        </div>
      </section>
    ) : (
      <div className="aim-page">
        <ErrorBanner
          title="Aim service unreachable"
          message={statusError.message}
          action={<button type="button" className="btn btn--ghost" onClick={() => void loadStatus()}>Retry</button>}
        />
      </div>
    );
  } else if (!status) {
    body = <AimSkeleton />;
  } else if (route.view === 'match' && (status.importing || !status.matchesStored || status.pending?.some((entry) => entry.matchId === route.matchId))) {
    body = status.importing ? <ImportGate status={status} error={importError} onImport={() => void startImport()} onRetry={() => void startImport(true)} /> : (
      <section className="aim-gate" aria-labelledby="aim-gate-title">
        <h2 id="aim-gate-title">Index this match{route.round ? ` · Round ${route.round}` : ''}</h2>
        <p>Indexing reads the saved rounds locally and builds duel windows and measurements. Large matches can take longer. You can keep reviewing while it runs.</p>
        <button type="button" className="btn btn--primary" onClick={() => void startImport()}>Index this match</button>
        <ImportFeedback status={status} error={importError} onRetry={() => void startImport(true)} />
      </section>
    );
  } else if (status.importing || status.matchesStored === 0) {
    body = <ImportGate status={status} error={importError} onImport={() => void startImport()} onRetry={() => void startImport(true)} />;
  } else if (route.view === 'match') {
    body = <AimMatchView key={JSON.stringify([route.matchId, activePlayer, refreshKey])} matchId={route.matchId} round={route.round}
      player={activePlayer} filter={route.filter} focus={route.focus} />;
  } else if (route.view === 'engagement') {
    body = <EngagementView key={JSON.stringify([route.id, route.matchId, route.round, route.player, route.from, route.chosen, route.at, refreshKey])} id={route.id} browse={route.browse} player={route.player ?? null}
      matchId={route.matchId} roundScope={route.round} from={route.from} chosen={route.chosen} at={route.at} returnTo={route.returnTo} players={status.players} />;
  } else {
    const home = route.view === 'home' ? route : { view: 'home' as const };
    body = (
      <AimHome
        key={refreshKey}
        status={status}
        player={activePlayer}
        map={route.view === 'home' ? route.map ?? '' : ''}
        range={route.view === 'home' ? route.range ?? 'all' : 'all'}
        tab={route.view === 'home' ? route.tab : undefined}
        compare={home.compare}
        onPlayer={(name) => {
          window.location.hash = aimHref({ ...home, player: name });
        }}
        onFilters={(next) => {
          window.location.hash = aimHref({ ...home, player: activePlayer, map: next.map || undefined, range: next.range });
        }}
        onTab={(tab) => {
          window.location.hash = aimHref({ ...home, player: activePlayer, tab });
        }}
        onCompare={(compare) => { window.location.hash = aimHref({ ...home, player: activePlayer, tab: 'compare', compare }); }}
        onImport={() => void startImport()}
        importFeedback={<ImportFeedback status={status} error={importError} onRetry={() => void startImport(true)} />}
      />
    );
  }

  return (
    <div className="aim-root">
      {FIXTURE_MODE ? (
        <div className="aim-demo-banner" role="note">
          <strong>Demo data</strong>
          <span>Fictional players and synthetic tracks for development.</span>
          <a href={window.location.pathname + window.location.hash}>Use live data</a>
        </div>
      ) : null}
      {body}
    </div>
  );
}

export const pendingCount = (status: AimStatus) => status.pending?.length ?? Math.max(0, status.matchesInRoot - status.matchesStored);

function ImportFeedback({ status, error, onRetry }: { status: AimStatus; error: string | null; onRetry: () => void }) {
  const recent = status.progress?.errors?.map((e) => ({ name: e.match, error: e.error }));
  const errors = status.importing ? recent : status.lastErrors?.length ? status.lastErrors : recent;
  return <>
    {errors?.length ? (
      <details className="aim-gate__errors">
        <summary>{errors.length} {errors.length === 1 ? 'match' : 'matches'} could not be imported</summary>
        <ul>{errors.map((e, i) => <li key={`${e.name}:${i}`}><code>{e.name}</code> — {e.error}</li>)}</ul>
        {!status.importing ? <button type="button" className="btn btn--ghost" onClick={onRetry}>Retry failed imports</button> : null}
      </details>
    ) : null}
    {error ? <ErrorBanner title="Import did not start" message={error} /> : null}
  </>;
}

function ImportGate({ status, error, onImport, onRetry }: { status: AimStatus; error: string | null; onImport: () => void; onRetry: () => void }) {
  const progress = status.progress;
  const total = progress?.total || status.matchesInRoot || 0;
  const done = progress?.done ?? 0;
  const ratio = total ? Math.min(1, done / total) : 0;
  return (
    <section className="aim-gate" aria-labelledby="aim-gate-title">
      <span className="aim-gate__icon"><CrosshairIcon /></span>
      {status.importing ? (
        <>
          <h2 id="aim-gate-title">Importing your matches</h2>
          <p>Decoding replays, rebuilding native tracks and measuring every engagement. This runs on the local service; you can keep the page open.</p>
          <div className="aim-progress" role="progressbar" aria-valuemin={0} aria-valuemax={total} aria-valuenow={done}
            aria-label="Import progress">
            <span style={{ width: `${ratio * 100}%` }} />
          </div>
          <p className="aim-gate__meta">
            <strong>{done}</strong> of {total} matches{progress?.current ? <> · now <code>{progress.current}</code></> : null}
          </p>
        </>
      ) : (
        <>
          <h2 id="aim-gate-title">Import your matches</h2>
          <p>
            {status.matchesInRoot > 0
              ? `${status.matchesInRoot} match${status.matchesInRoot === 1 ? '' : 'es'} found in your replay folder. Import them once to measure recorded-heading placement, duel outcomes and trends across all of them.`
              : 'No replays were found in the configured replay folder yet. Play a match with replay recording on, then import.'}
          </p>
          <div className="aim-gate__actions">
            <button type="button" className="btn btn--primary" onClick={onImport} disabled={status.matchesInRoot === 0}>
              Import {pendingCount(status) || ''} {pendingCount(status) === 1 ? 'match' : 'matches'}
            </button>
            {import.meta.env.DEV ? <a className="btn btn--ghost" href="?aimFixtures=1#aim">Preview with demo data</a> : null}
          </div>
          <p className="aim-gate__meta">Nothing leaves your machine. Already-imported matches are skipped.</p>
        </>
      )}
      <ImportFeedback status={status} error={error} onRetry={onRetry} />
    </section>
  );
}

export function AimSkeleton() {
  return (
    <div className="aim-page" aria-busy="true" aria-label="Loading aim data">
      <div className="aim-skel aim-skel--title" />
      <div className="aim-kpis">
        {Array.from({ length: 5 }, (_, i) => (
          <div key={i} className="aim-card aim-skel aim-skel--card" />
        ))}
      </div>
      <div className="aim-skel aim-skel--block" />
    </div>
  );
}
