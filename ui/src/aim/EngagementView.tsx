import { Component, Suspense, lazy, memo, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ErrorBanner } from '../components/Feedback';
import { OperatorIcon } from '../components/OperatorIcon';
import { ChevronLeftIcon, ChevronRightIcon } from '../components/Icons';
import { InfoTip, SeriesChart } from './charts';
import { FIXTURE_MODE, errorText, getEngagement, getMap3D, getMatch, isNotFound } from './data';
import { dateLabel, deg, elevationLabel, fightRange, mapLabel, motionLabel, num, signedDeg, verticalDeg } from './format';
import { AIM_FALLBACK_LABEL, Breadcrumbs, ExcludedChip, FactGrid, OutcomePill, combineTrades, estimatedContact, eventClass, isContact, isFight, isMutualTrade, playerDied, type EngagementBrowse } from './parts';
import { aimHref, navigateAim } from './route';
import { PlaybackClock, useClock, useClockDriver } from './theater/clock';
import { deathTime, floorAt, gapThreshold, hasPosition, liveSeries, positionGaps, sampleLivePose, yawError, yawSpacing, yawSpans, type YawSpan } from './theater/sample';
import type { CameraPreset, FloorMode } from './theater/Theater3D';
import type { AimMatch, EngagementDetail, Map3D, Map3DFloor, PlayableEngagement, Vec2 } from './types';

const Theater3D = lazy(() => import('./theater/Theater3D'));

const PRESETS: { key: CameraPreset; label: string; hint: string }[] = [
  { key: 'orbit', label: 'Orbit', hint: 'Framed on both fighters; drag to orbit, scroll to zoom' },
  { key: 'overhead', label: 'Tactical', hint: 'Top-down tactical view' },
  { key: 'pov', label: 'Your view', hint: 'Reconstructed from heading, available pitch, and assumed eye height' },
  { key: 'enemy', label: 'Enemy view', hint: "Reconstructed from the enemy's heading, available pitch, and assumed eye height" },
  { key: 'chase', label: 'Chase', hint: 'Behind your shoulder' },
];
const SPEEDS = [0.25, 0.5, 1, 1.5, 2];

function hasWebGL(): boolean {
  try {
    const canvas = document.createElement('canvas');
    return Boolean(canvas.getContext('webgl2') || canvas.getContext('webgl'));
  } catch {
    return false;
  }
}

class SceneBoundary extends Component<{ fallback: ReactNode; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

function perspectiveOf(detail: EngagementDetail, fallback: string | null): string | null {
  const actor = detail.actors.find((a) => a.role === 'player');
  return detail.engagement.playerProfileId || detail.playerProfileId || detail.engagement.player || detail.player || actor?.name || fallback;
}

export function EngagementView({ id, player, browse, matchId, roundScope }: { id: number; player: string | null; browse?: EngagementBrowse; matchId?: string; roundScope?: number }) {
  const [detail, setDetail] = useState<EngagementDetail | null>(null);
  const [match, setMatch] = useState<AimMatch | null>(null);
  const [map, setMap] = useState<Map3D | null | undefined>(undefined);
  const [error, setError] = useState<{ message: string; missing: boolean } | null>(null);

  useEffect(() => {
    let live = true;
    setError(null);
    setDetail(null);
    setMatch(null);
    setMap(undefined);
    getEngagement(id)
      .then((d) => {
        if (!live) return;
        setDetail(d);
        if (!d.window) return;
        getMatch(d.engagement.matchId, perspectiveOf(d, player)).then((m) => live && setMatch(m)).catch(() => undefined);
        getMap3D(d.map).then((m) => live && setMap(m)).catch(() => live && setMap(null));
      })
      .catch((e) => live && setError({ message: errorText(e), missing: isNotFound(e) }));
    return () => {
      live = false;
    };
  }, [id, player]);

  const perspective = detail ? perspectiveOf(detail, player) : player;
  const home = aimHref({ view: 'home', player: perspective });
  const backMatchId = detail?.engagement.matchId ?? matchId;
  if (error || (detail && !detail.window)) {
    const unavailable = !error || error.missing;
    return (
      <div className="aim-page">
        <Breadcrumbs items={[{ label: 'Aim', href: home }, { label: `Engagement ${id}` }]} />
        <ErrorBanner title={unavailable ? 'Engagement replay unavailable' : 'Could not load this engagement'}
          message={error?.missing ? 'This engagement may have been replaced during an import. Open the match to find the current replay.' : error?.message ?? 'This event has no recorded playback window.'}
          action={<a className="btn btn--ghost" href={backMatchId ? aimHref({ view: 'match', matchId: backMatchId, player: perspective }) : home}>{backMatchId ? 'Back to match' : 'Back to Aim'}</a>} />
      </div>
    );
  }
  if (!detail?.window) {
    return (
      <div className="aim-page aim-page--wide" aria-busy="true">
        <div className="aim-skel aim-skel--title" />
        <div className="aim-theater-layout">
          <div className="aim-stage aim-skel" />
          <div className="aim-skel aim-skel--side" />
        </div>
      </div>
    );
  }
  return <Theater key={id} detail={{ ...detail, window: detail.window }} match={match} map={map} browse={browse} player={perspective} roundScope={roundScope === detail.engagement.round ? roundScope : undefined} />;
}

function Theater({ detail, match, map, browse, player, roundScope }: { detail: PlayableEngagement; match: AimMatch | null; map: Map3D | null | undefined; browse?: EngagementBrowse; player: string | null; roundScope?: number }) {
  const e = detail.engagement;
  const { t0, t1, contactT, killT } = detail.window;
  const clock = useMemo(() => new PlaybackClock(t0, t1, contactT ?? e.t), [t0, t1, contactT, e.t]);
  useClockDriver(clock);
  const [preset, setPreset] = useState<CameraPreset>('orbit');
  const [presetNonce, setPresetNonce] = useState(0);
  const [floorMode, setFloorMode] = useState<FloorMode>('auto');
  const [showOthers, setShowOthers] = useState(true);
  const [selected, setSelected] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const webgl = useMemo(hasWebGL, []);
  const [stageView, setStageView] = useState<'3d' | 'tracks'>(() => webgl ? '3d' : 'tracks');

  const kind = eventClass(e);
  // The other row of a mutual kill (the same opponent answered within 3 s), from the match list.
  const partner = useMemo(() => match?.rounds.flatMap((r) => r.engagements).find((x) => isMutualTrade(e, x)) ?? null, [match, e]);
  const defaultScope = isContact(e) ? 'contacts' : isFight(e) || (partner && isFight(partner)) ? undefined : 'all';
  const scope = browse ?? defaultScope;
  const ordered = useMemo(() => {
    const rounds = (match?.rounds ?? []).filter((r) => roundScope === undefined || r.round === roundScope);
    if (scope === 'all') return rounds.flatMap((r) => r.engagements);
    if (scope === 'contacts') return rounds.flatMap((r) => r.engagements.filter(isContact));
    // Duels, with both rows of a mutual kill kept next to each other.
    return rounds.flatMap((r) => combineTrades(r.engagements).flatMap(({ e: x, pair, mutual }) =>
      isFight(x) ? [x, ...(pair && (mutual || isFight(pair)) ? [pair] : [])] : []));
  }, [match, scope, roundScope]);
  const index = ordered.findIndex((x) => x.id === e.id);
  const prev = index > 0 ? ordered[index - 1] : null;
  const next = index >= 0 && index < ordered.length - 1 ? ordered[index + 1] : null;
  const round = match?.rounds.find((r) => r.round === e.round);
  const playerActor = detail.actors.find((a) => a.role === 'player');
  const enemyActor = detail.actors.find((a) => a.role === 'enemy');
  // One set of yaw validity spans drives the scrubber hatches, chart shading and chart breaks.
  const yaw = useMemo(() => {
    if (!playerActor) return [] as YawSpan[];
    const death = deathTime(detail, playerActor);
    return yawSpans(playerActor.track, t0, death !== null ? Math.min(t1, death) : t1);
  }, [detail, playerActor, t0, t1]);
  const sampleHz = useMemo(() => Math.round(1 / Math.max(0.01, playerActor ? yawSpacing(playerActor.track) : 0.037)), [playerActor]);
  const sampleTimes = useMemo(() => {
    const times = (a?: Actor) => [...new Set((a?.track ?? []).filter(hasPosition).map((s) => s[0]))].sort((x, y) => x - y);
    return [times(playerActor), times(enemyActor)];
  }, [playerActor, enemyActor]);
  const contactEstimated = estimatedContact(e);
  const mapStatus = map === undefined ? 'loading' : map === null ? 'missing' : map.registration.status;
  const mapUsable = map && map.registration.status !== 'unregistered' && map.floors.length > 0;
  const watchHref = (id: number, browseMode = scope) => aimHref({ view: 'engagement', id, browse: browseMode, player, matchId: e.matchId, round: roundScope });

  const choosePreset = useCallback((p: CameraPreset) => {
    setPreset(p);
    setPresetNonce((n) => n + 1);
  }, []);
  const step = useCallback(
    (dir: number, big = false) => {
      clock.setPlaying(false);
      if (big) {
        clock.seek(clock.t + dir);
        return;
      }
      // Step to the adjacent recorded sample of the player (the enemy's once the player's run out).
      const eps = 1e-4;
      for (const times of sampleTimes) {
        const next = dir > 0 ? times.find((t) => t > clock.t + eps) : [...times].reverse().find((t) => t < clock.t - eps);
        if (next !== undefined) {
          clock.seek(next);
          return;
        }
      }
      clock.seek(dir > 0 ? t1 : t0);
    },
    [clock, sampleTimes, t0, t1],
  );

  useEffect(() => {
    const onKey = (ev: KeyboardEvent) => {
      const target = ev.target as HTMLElement | null;
      if (target?.closest('input, textarea, select, [contenteditable="true"]')) return;
      if (ev.metaKey || ev.ctrlKey || ev.altKey) return;
      if (ev.code === 'Space' && !target?.closest('button, a, summary')) {
        ev.preventDefault();
        clock.setPlaying(!clock.playing);
      } else if (ev.key === 'ArrowLeft' || ev.key === 'ArrowRight') {
        if (target?.closest('[role="slider"]')) return;
        ev.preventDefault();
        step(ev.key === 'ArrowRight' ? 1 : -1, ev.shiftKey);
      } else if (stageView === '3d' && /^[1-5]$/.test(ev.key)) {
        choosePreset(PRESETS[Number(ev.key) - 1].key);
      } else if (ev.key === '[' && prev) {
        navigateAim({ view: 'engagement', id: prev.id, browse: scope, player, matchId: e.matchId, round: roundScope });
      } else if (ev.key === ']' && next) {
        navigateAim({ view: 'engagement', id: next.id, browse: scope, player, matchId: e.matchId, round: roundScope });
      } else if (ev.key === 'k' || ev.key === 'K') {
        clock.setPlaying(false);
        if (killT !== null) clock.seek(killT);
      } else if (ev.key === 'c' || ev.key === 'C') {
        clock.setPlaying(false);
        if (contactT !== null) clock.seek(contactT);
      } else if (stageView === '3d' && (ev.key === 'f' || ev.key === 'F')) {
        const floors = mapUsable && map ? map.floors.map((_, i) => i) : [];
        const choices: FloorMode[] = ['auto', 'all', ...floors];
        setFloorMode((m) => choices[(choices.indexOf(m) + 1) % choices.length]);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [clock, step, choosePreset, prev, next, killT, contactT, map, mapUsable, scope, player, e.matchId, roundScope, stageView]);

  const rel = (t: number) => (killT !== null ? t - killT : t - t0);
  const packetMarkers = new Map<number, boolean>();
  for (const ev of detail.events) {
    if ((ev.type !== 'kill' && ev.type !== 'death') || ev.packetT == null || ev.packetT < t0 || ev.packetT > t1 ||
      (killT !== null && Math.abs(ev.packetT - killT) <= 0.05)) continue;
    const estimated = ev.timestampSource !== 'packet' || ev.packetBracketed !== true;
    packetMarkers.set(ev.packetT, estimated && (packetMarkers.get(ev.packetT) ?? true));
  }
  const markers: Marker[] = [
    ...(contactT !== null ? [{ t: contactT, kind: 'contact', estimated: contactEstimated }] : []),
    ...(killT !== null ? [{ t: killT, kind: 'kill' }] : []),
    ...(Array.from(packetMarkers, ([t, estimated]) => ({ t, estimated, kind: 'feed' }))),
  ];
  const aimLabel = contactT === null ? 'anchor' : 'contact';
  const aimFactLabel = contactEstimated ? AIM_FALLBACK_LABEL : `Aim at ${aimLabel}`;
  // In a mutual kill the death-side row carries the pre-death facing measurement.
  const deathRow = partner && partner.playerDied && !partner.playerKilled ? partner : e;
  const support = useMemo(() => {
    if (!playerActor || !playerDied(e) || e.playerDeathT == null) return null;
    const t = e.playerDeathT - .5;
    if (t < t0 || t > t1) return null;
    const me = sampleLivePose(playerActor.track, t, e.playerDeathT);
    if (!me) return null;
    const teammates = detail.actors.filter((a) => a.role === 'teammate' && (deathTime(detail, a) ?? Infinity) > t);
    const observed = teammates.flatMap((a) => {
      const p = sampleLivePose(a.track, t, deathTime(detail, a));
      return p ? [{ name: a.name, range: Math.hypot(p.x - me.x, p.y - me.y, p.z - me.z), height: p.z - me.z }] : [];
    });
    const closest = observed.reduce<(typeof observed)[number] | undefined>((best, next) => !best || next.range < best.range ? next : best, undefined);
    return closest ? { ...closest, coverage: `${observed.length}/${teammates.length} teammates with no earlier timed death had positions` } : null;
  }, [detail, e, playerActor, t0, t1]);

  const aimFacts = [
    {
      label: aimFactLabel,
      value: e.horizontalErrorDeg == null ? e.reasons?.horizontalErrorDeg ?? 'Not measured' : signedDeg(e.horizontalErrorDeg),
      hint: `Horizontal angle between your view and the enemy. R = crosshair right of target.${contactEstimated ? ' No contact was detected, so this is read 2 s before the kill.' : ''}`,
      tone: e.horizontalErrorDeg === null ? 'na' : Math.abs(e.horizontalErrorDeg) <= 5 ? 'good' : Math.abs(e.horizontalErrorDeg) > 20 ? 'bad' : undefined,
    },
    { label: `Vertical offset at ${aimLabel} · estimated`, value: e.verticalErrorDeg == null ? 'Not measured' : verticalDeg(e.verticalErrorDeg),
      hint: e.reasons?.verticalErrorDeg ?? 'Uses decoded viewing angle and assumes both players have the same eye height above the floor.' },
    ...(e.pitchDeg != null ? [{ label: 'Recorded pitch from level', value: verticalDeg(e.pitchDeg) }] : []),
    ...(e.verticalErrorKillDeg != null && killT !== null ? [{ label: 'Vertical offset at elimination · estimated', value: verticalDeg(e.verticalErrorKillDeg) }] : []),
    { label: 'In head-widths', value: e.horizontalErrorHead === null ? 'n/a' : `${Math.abs(e.horizontalErrorHead).toFixed(1)}`, hint: e.reasons?.horizontalErrorHead },
    { label: 'Best in last 2 s', value: deg(e.minAbsError2sDeg), hint: 'Smallest horizontal error in the 2 s before the kill' },
    {
      label: 'Time to align',
      value: e.timeToAlignMs === null ? 'n/a' : `${e.timeToAlignMs} ms`,
      hint: e.reasons?.timeToAlignMs,
      tone: e.timeToAlignMs === null ? 'na' : undefined,
    },
    ...(playerDied(e)
      ? [{ label: 'Facing killer · 0.5 s before death', value: deathRow.facingKiller == null ? deathRow.reasons?.facingKiller ?? 'Not measured' : deathRow.facingKiller ? 'Yes' : 'No — looking away', hint: 'Within 30° horizontally of the killer, 0.5 seconds before death.', tone: deathRow.facingKiller === false ? 'bad' : deathRow.facingKiller ? 'good' : 'na' }]
      : []),
    { label: 'Longest yaw gap', value: e.maxYawGapMs === null ? 'n/a' : `${e.maxYawGapMs} ms`, hint: 'Longest time between heading samples in the window' },
  ];
  const facts = [
    { label: kind === 'contact' ? 'Separation at contact' : 'Separation near elimination', value: fightRange(e),
      hint: e.reasons?.distanceM ?? (e.distanceKind === '3d' ? 'Straight-line separation between recorded pawn positions, including elevation.' : undefined) },
    { label: 'Elevation', value: elevationLabel(e.elevationRel) },
    ...aimFacts,
    { label: 'Your movement', value: motionLabel(e.motion) },
  ];

  const scene3d =
    !webgl ? (
      <StageFallback reason="WebGL isn't available in this browser, so the 3D theater is off. Every fact and chart on this page is still accurate." />
    ) : (
      <SceneBoundary fallback={<StageFallback reason="The 3D renderer failed to start. Choose Top-down tracks to replay the same moment." />}>
        <Suspense fallback={<div className="aim-stage__loading"><span className="spinner spinner--large" /> Loading 3D theater…</div>}>
          {map !== undefined ? (
            <Theater3D
              detail={detail}
              map={mapUsable ? map : null}
              clock={clock}
              preset={preset}
              presetNonce={presetNonce}
              floorMode={floorMode}
              showOthers={showOthers}
              selected={selected}
              onSelect={setSelected}
              onPreset={(p) => setPreset(p)}
              onReady={() => setReady(true)}
            />
          ) : (
            <div className="aim-stage__loading"><span className="spinner spinner--large" /> Loading map geometry…</div>
          )}
        </Suspense>
      </SceneBoundary>
    );

  return (
    <div className="aim-page aim-page--wide">
      <Breadcrumbs
        items={[
          { label: 'Aim', href: aimHref({ view: 'home', player }) },
          { label: match ? `${mapLabel(match.match.map, match.match.mapName)} · ${dateLabel(match.match.playedAt)}` : mapLabel(detail.map, detail.mapName), href: aimHref({ view: 'match', matchId: e.matchId, player }) },
          { label: `Round ${e.round}`, href: aimHref({ view: 'match', matchId: e.matchId, round: e.round, player }) },
          { label: `vs ${e.enemy}` },
        ]}
      />

      <header className="aim-eng-hero">
        <div className="aim-eng-hero__text">
          <div className="aim-eng-hero__line">
            <OutcomePill outcome={e.outcome} headshot={e.headshot} kind={kind} />
            {e.excluded ? <ExcludedChip reason={e.excludedReason} /> : null}
            <span className="aim-muted">Round {e.round} · {e.clock ?? '—'} on the clock{round?.side ? ` · ${round.side}` : ''}</span>
          </div>
          <h2>
            <span className="aim-eng-hero__fighter">
              <span className="aim-eng-hero__op aim-eng-hero__op--you"><OperatorIcon operator={e.playerOp} size={34} /></span>
              <span>{playerActor?.name ?? 'Player'} <small>{e.playerOp ?? 'Unknown operator'}</small></span>
            </span>
            <span className="aim-eng-hero__vs">vs</span>
            <span className="aim-eng-hero__fighter">
              <span className="aim-eng-hero__op aim-eng-hero__op--enemy"><OperatorIcon operator={e.enemyOp} size={34} /></span>
              <span>{e.enemy} <small>{e.enemyOp ?? 'Unknown operator'}</small></span>
            </span>
          </h2>
          {e.excludedReason ? <p className="aim-muted">{e.excludedReason}</p> : null}
          {partner ? (
            <p className="aim-eng-hero__trade">
              Mutual kill · traded with <strong>{e.enemy}</strong> ·{' '}
              <a href={watchHref(partner.id)}>{partner.playerKilled ? 'Open your kill' : 'Open your death'} ({partner.clock ?? '—'})</a>
              {isFight(e) ? null : <span className="aim-muted"> · this side is kept out of duel stats</span>}
            </p>
          ) : null}
        </div>
        <div className="aim-eng-hero__nav" aria-label="Browse engagements">
          <button type="button" className="aim-browse" aria-pressed={scope === 'all'} disabled={defaultScope === 'all'}
            title={scope === 'all' ? 'Restore the default browse list' : 'Include duels, close contacts and other events when browsing'}
            onClick={() => navigateAim({ view: 'engagement', id: e.id, browse: scope === 'all' ? defaultScope : 'all', player, matchId: e.matchId, round: roundScope })}>
            {scope === 'all' ? 'All engagements' : scope === 'contacts' ? 'Contacts only' : 'Duels only'}
          </button>
          <a className={`btn btn--ghost btn--icon${prev ? '' : ' is-disabled'}`} href={prev ? watchHref(prev.id) : undefined}
            aria-label="Previous engagement ([)" aria-disabled={!prev} title="Previous engagement  [">
            <ChevronLeftIcon width={18} height={18} />
          </a>
          <span className="aim-eng-hero__count">{index >= 0 ? `${index + 1} / ${ordered.length}` : '—'}</span>
          <a className={`btn btn--ghost btn--icon${next ? '' : ' is-disabled'}`} href={next ? watchHref(next.id) : undefined}
            aria-label="Next engagement (])" aria-disabled={!next} title="Next engagement  ]">
            <ChevronRightIcon width={18} height={18} />
          </a>
        </div>
      </header>

      <div className="aim-theater-layout">
        <section className="aim-card aim-fight-brief" aria-labelledby="fight-brief">
          <p className="eyebrow">Review this moment</p>
          <h3 id="fight-brief">{playerDied(e) ? 'What happened before the loss?' : 'What shaped this fight?'}</h3>
          <dl>
            <div><dt>Aim · {contactEstimated ? '2 s before elimination' : 'opening offset'}</dt><dd>{e.horizontalErrorDeg != null ? `${signedDeg(e.horizontalErrorDeg)} horizontally` : 'Horizontal aim not measured'}{e.verticalErrorDeg != null ? ` · ${verticalDeg(e.verticalErrorDeg)} vertically (est.)` : ' · no vertical estimate'}</dd></div>
            <div><dt>Position · {kind === 'contact' ? 'at contact' : 'near elimination'}</dt><dd>{fightRange(e)} · {e.elevationRel ? elevationLabel(e.elevationRel) : 'elevation unavailable'}</dd></div>
            {playerDied(e) && <div><dt>Facing · ½ second before death</dt><dd>{deathRow.facingKiller == null ? 'Heading not measured' : deathRow.facingKiller ? 'Facing the opponent' : 'Looking away from the opponent'}</dd></div>}
            {support && <div><dt>Nearest tracked teammate · ½ second before death</dt><dd>{support.name} · {num(support.range, 1, ' m')}{Math.abs(support.height) >= 1.5 ? ` · ${num(Math.abs(support.height), 1, ' m')} ${support.height > 0 ? 'higher' : 'lower'}` : ''}<br /><small className="aim-muted">{support.coverage}. Distance alone doesn’t establish trade coverage.</small></dd></div>}
          </dl>
          {playerDied(e) && e.playerDeathT != null && e.playerDeathT - .5 >= t0 && e.playerDeathT - .5 <= t1 &&
            <button className="btn btn--ghost" type="button" onClick={() => { clock.setPlaying(false); clock.seek(e.playerDeathT! - .5); }}>Replay ½ second before death</button>}
          <p className="aim-footnote">Facing shows view direction; the replay does not establish what the player saw or knew, or why the shots missed.</p>
        </section>
        <div className="aim-theater-main">
          <div className="aim-match-filter aim-stage-modes" role="group" aria-label="Encounter display">
            <button type="button" disabled={!webgl} aria-pressed={stageView === '3d'} onClick={() => setStageView('3d')}>3D encounter</button>
            <button type="button" aria-pressed={stageView === 'tracks'} onClick={() => setStageView('tracks')}>Top-down tracks</button>
            {!webgl && <span>3D unavailable in this browser</span>}
          </div>
          <div className="aim-stage" data-ready={ready ? 'true' : 'false'}>
            {stageView === '3d' ? scene3d : <EncounterTracks clock={clock} detail={detail} map={mapUsable ? map : null} />}
            <div className="aim-stage__chips">
              {!mapUsable && mapStatus !== 'loading' ? (
                <span className="aim-stage-chip aim-stage-chip--warn">{mapStatus === 'unregistered' ? 'Map not aligned · native floor grid' : 'No map geometry · native floor grid'}</span>
              ) : mapStatus === 'approximate' ? (
                <span className="aim-stage-chip" title={map?.registration.method}>Map alignment approximate</span>
              ) : mapStatus === 'fitted' ? (
                <span className="aim-stage-chip aim-stage-chip--ok" title={map?.registration.method}>Map fitted to tracks</span>
              ) : null}
              {stageView === '3d' && <span className="aim-stage-chip" title="Stance is not decoded; eye height is assumed 1.6 m">Eye 1.6 m · assumed standing</span>}
              {FIXTURE_MODE ? <span className="aim-stage-chip">{sampleHz} Hz demo tracks</span> : null}
            </div>
            {stageView === '3d' && <div className="aim-stage__cams" role="toolbar" aria-label="Camera">
              {PRESETS.map((p, i) => (
                <button key={p.key} type="button" className={preset === p.key ? 'is-active' : ''} aria-pressed={preset === p.key}
                  onClick={() => choosePreset(p.key)} title={`${p.hint}  (${i + 1})`}>
                  <kbd>{i + 1}</kbd>{p.label}
                </button>
              ))}
            </div>}
            {stageView === '3d' && <StageReadout clock={clock} detail={detail} playerActor={playerActor} enemyActor={enemyActor} preset={preset} />}
            {stageView === '3d' && <Legend enemyPov={preset === 'enemy'} duel={kind === 'duel'} />}
          </div>

          <Transport clock={clock} t0={t0} t1={t1} markers={markers} yaw={yaw} rel={rel} step={step} killT={killT} contactT={contactT} contactEstimated={contactEstimated} />

          <details className="aim-card aim-fight-details"><summary>Aim and distance over time</summary>
            <EngagementCharts clock={clock} detail={detail} markers={markers} yaw={yaw} />
          </details>
        </div>

        <aside className="aim-theater-side">
          <section className="aim-card">
            <header className="aim-card__head">
              <div>
                <p className="eyebrow">This engagement</p>
                <h3>Measurements</h3>
              </div>
              <InfoTip label="About these numbers">
                {contactEstimated ? 'No contact was detected, so aim offset is estimated 2 s before the kill' : `Aim offset is measured at ${aimLabel}`} from decoded position and heading. Crosshair placement is where the view pointed, not where bullets went. No line of sight is decoded — proximity is not proof the players saw each other.
              </InfoTip>
            </header>
            <details className="aim-fight-details"><summary>Show calculations and coverage</summary><FactGrid facts={facts} /></details>
            <p className="aim-footnote">
              {kind === 'duel' ? 'Kill-anchored duel.' : kind === 'contact' ? 'Proximity-only contact (no kill).' : 'Non-duel event; excluded from duel metrics.'}
            </p>
          </section>

          {stageView === '3d' && <section className="aim-card">
            <header className="aim-card__head">
              <div>
                <p className="eyebrow">View</p>
                <h3>Floors &amp; players</h3>
              </div>
            </header>
            {mapUsable && map ? (
              <><div className="aim-floorsel" role="radiogroup" aria-label="Floors (F)">
                {(['auto', 'all'] as FloorMode[]).concat(map.floors.map((_, i) => i)).map((m) => (
                  <button key={String(m)} type="button" role="radio" aria-checked={floorMode === m} className={floorMode === m ? 'is-active' : ''}
                    onClick={() => setFloorMode(m)} title={typeof m === 'number' && map.floors[m].zBand === null ? 'No decoded altitude band for this floor' : undefined}>
                    {m === 'auto' ? 'Auto' : m === 'all' ? 'All' : `${map.floors[m].name}${map.floors[m].zBand === null ? ' · unbanded' : ''}`}
                  </button>
                ))}
              </div><FloorReadout clock={clock} map={map} detail={detail} playerActor={playerActor} /></>
            ) : (
              <p className="aim-muted">Floor geometry unavailable — grids show the native floor levels.</p>
            )}
            <label className="aim-toggle">
              <input type="checkbox" checked={showOthers} onChange={(ev) => setShowOthers(ev.target.checked)} />
              <span>Show the other {Math.max(0, detail.actors.length - 2)} players (dimmed)</span>
            </label>
            <ul className="aim-actor-list">
              {detail.actors.filter((a) => showOthers || a.role === 'player' || a.role === 'enemy').map((a) => (
                <ActorRow key={a.name} actor={a} detail={detail} clock={clock} selected={selected === a.name} onSelect={() => setSelected(selected === a.name ? null : a.name)} />
              ))}
            </ul>
          </section>}

          <section className="aim-card aim-keys">
            <p className="eyebrow">Shortcuts</p>
            <dl>
              <div><dt><kbd>Space</kbd></dt><dd>Play / pause</dd></div>
              <div><dt><kbd>←</kbd><kbd>→</kbd></dt><dd>Step a sample (Shift = 1 s)</dd></div>
              <div><dt><kbd>C</kbd> <kbd>K</kbd></dt><dd>Jump to contact / kill</dd></div>
              <div><dt><kbd>1</kbd>–<kbd>5</kbd></dt><dd>Cameras</dd></div>
              <div><dt><kbd>F</kbd></dt><dd>Cycle floors</dd></div>
              <div><dt><kbd>[</kbd> <kbd>]</kbd></dt><dd>Previous / next engagement</dd></div>
              <div><dt>Double-click</dt><dd>Focus a player</dd></div>
            </dl>
          </section>
        </aside>
      </div>
    </div>
  );
}

type Actor = EngagementDetail['actors'][number];
type Marker = { t: number; kind: string; estimated?: boolean };

function useActorPose(clock: PlaybackClock, detail: PlayableEngagement, actor?: Actor) {
  const sampling = useMemo(() => actor && ({ death: deathTime(detail, actor), gap: gapThreshold(actor.track) }), [detail, actor]);
  return actor && sampling ? {
    dead: sampling.death !== null && clock.t >= sampling.death,
    pose: sampleLivePose(actor.track, clock.t, sampling.death, sampling.gap),
  } : null;
}

function FloorReadout({ clock, detail, playerActor, map }: { clock: PlaybackClock; detail: PlayableEngagement; playerActor?: Actor; map: Map3D }) {
  useClock(clock);
  // Same rule as the Auto floor view, so the two never disagree.
  const floor = playerActor ? floorAt(map, playerActor.track, clock.t, deathTime(detail, playerActor), gapThreshold(playerActor.track)) : null;
  return <p className="aim-muted aim-floor-readout">Player floor: {floor !== null ? map.floors[floor].name : 'Unavailable at this moment'}</p>;
}

function ActorRow({ clock, detail, actor, selected, onSelect }: {
  clock: PlaybackClock; detail: PlayableEngagement; actor: Actor; selected: boolean; onSelect: () => void;
}) {
  useClock(clock);
  const now = useActorPose(clock, detail, actor);
  return (
    <li>
      <button type="button" className={`aim-actor aim-actor--${actor.role}${selected ? ' is-selected' : ''}`}
        onClick={onSelect} aria-pressed={selected}>
        <i className={`aim-actor__mark aim-actor__mark--${actor.role}`} aria-hidden="true" />
        <OperatorIcon operator={actor.operator} size={20} />
        <span className="aim-actor__name">{actor.name}</span>
        <span className="aim-actor__role">{now?.dead ? 'eliminated' : !now?.pose ? 'no position' : actor.role === 'player' ? 'player' : actor.role}</span>
      </button>
    </li>
  );
}

function StageReadout({ clock, detail, playerActor, enemyActor, preset }: {
  clock: PlaybackClock; detail: PlayableEngagement; playerActor?: Actor; enemyActor?: Actor; preset: CameraPreset;
}) {
  useClock(clock);
  const me = useActorPose(clock, detail, playerActor);
  const enemy = useActorPose(clock, detail, enemyActor);
  const enemyPov = preset === 'enemy';
  const who = enemyPov ? enemy : me;
  const opponent = enemyPov ? me : enemy;
  const shooter = who?.pose;
  const target = opponent?.pose;
  const err = shooter && target ? yawError(shooter, target) : null;
  return (
    <div className="aim-stage__telemetry">
      {who?.dead ? <div className="aim-telemetry is-gap"><span>{enemyPov ? 'Enemy' : 'Player'} eliminated</span><strong>Aim ended</strong></div> :
        !shooter ? <div className="aim-telemetry is-gap"><span>{enemyPov ? 'Enemy' : 'Player'}</span><strong>No position</strong></div> :
        shooter.yaw == null ? <div className="aim-telemetry is-gap" title="No heading sample covers this moment"><span>{enemyPov ? 'Enemy' : 'Player'} horizontal aim · heading unknown</span><strong>—</strong></div> :
        <div className={`aim-telemetry${enemyPov ? ' is-enemy' : ''}${shooter.yawGap ? ' is-gap' : ''}`}>
          <span>{enemyPov ? 'Enemy horizontal aim' : 'Player horizontal aim'}{shooter.yawGap ? ' · held' : ''}</span><strong>{err == null ? 'No target position' : signedDeg(err)}</strong>
          {shooter.pitch == null || shooter.yawGap ? <span>Pitch unavailable · heading only</span> : <span>View pitch {verticalDeg(shooter.pitch)}</span>}
        </div>}
    </div>
  );
}

const TrackFloorPlan = memo(function TrackFloorPlan({ floor, xy }: { floor: Map3DFloor; xy: (x: number, y: number) => Vec2 }) {
  let transform: string | undefined;
  if (floor.imageCorners) {
    // Map the SVG image's unit square into the same projection as the tracks.
    const [tl, tr, , bl] = floor.imageCorners.map(([x, y]) => xy(x, y));
    transform = `matrix(${tr[0] - tl[0]} ${tr[1] - tl[1]} ${bl[0] - tl[0]} ${bl[1] - tl[1]} ${tl[0]} ${tl[1]})`;
  }
  const walls = floor.walls.map(({ a, b }) => `M${xy(...a)} L${xy(...b)}`).join(' ');
  return <g aria-hidden="true">
    {floor.footprint.length >= 3 && <polygon points={floor.footprint.map((p) => xy(...p).join(',')).join(' ')} fill="#253447" stroke="#7890a8" />}
    {walls && <path d={walls} fill="none" stroke="#9db2c7" strokeWidth={1.5} />}
    {floor.image && transform && <image href={floor.image} width={1} height={1} preserveAspectRatio="none" transform={transform}
      style={{ filter: 'brightness(0.7) saturate(0.65)' }} />}
  </g>;
});

function EncounterTracks({ clock, detail, map }: { clock: PlaybackClock; detail: PlayableEngagement; map: Map3D | null }) {
  useClock(clock);
  const fighters = useMemo(() => detail.actors.filter((a) => a.role === 'player' || a.role === 'enemy')
    .map((a) => ({ a, death: deathTime(detail, a), gap: gapThreshold(a.track) })), [detail]);
  const frame = useMemo(() => {
    const all = fighters.flatMap(({ a }) => a.track.filter(hasPosition));
    if (!all.length) return { x: -5, y: 5, scale: 1 };
    const xs = all.map((r) => r[1]);
    const ys = all.map((r) => r[2]);
    const xmin = Math.min(...xs), xmax = Math.max(...xs), ymin = Math.min(...ys), ymax = Math.max(...ys);
    const scale = Math.min(480 / Math.max(10, xmax - xmin + 6), 240 / Math.max(10, ymax - ymin + 6));
    return { x: (xmin + xmax) / 2, y: (ymin + ymax) / 2, scale };
  }, [fighters]);
  const xy = useCallback((x: number, y: number): Vec2 => [280 + (x - frame.x) * frame.scale, 150 - (y - frame.y) * frame.scale], [frame]);
  const states = fighters.map(({ a, death, gap }) => {
    const pose = sampleLivePose(a.track, clock.t, death, gap);
    const floorIndex = map ? floorAt(map, a.track, clock.t, death, gap) : null;
    const floor = floorIndex !== null ? map?.floors[floorIndex] : undefined;
    return { a, death, pose, floor, color: a.role === 'enemy' ? 'aim-encounter-enemy' : 'aim-encounter-player' };
  });
  // Follow the reviewed player; use the opponent's floor if the player's is unknown.
  const floor = states.find(({ a }) => a.role === 'player')?.floor ?? states.find(({ a }) => a.role === 'enemy')?.floor;
  const floorPlan = floor && ((floor.image && floor.imageCorners) || floor.walls.length || floor.footprint.length >= 3) ? floor : undefined;
  return <>
    <svg className="aim-encounter-tracks" viewBox="0 0 560 300" role="img"
      aria-label={`Top-down paths of the encounter participants${floorPlan ? ` over the ${floorPlan.name} floor plan` : ''}`}>
    {floorPlan && <TrackFloorPlan floor={floorPlan} xy={xy} />}
    {states.map(({ a, death, pose, color }) => {
      const segments: string[] = [];
      let pen = false;
      let previous = -Infinity;
      for (const r of a.track) {
        if (r[0] > clock.t || (death !== null && r[0] >= death)) break;
        if (!hasPosition(r)) { pen = false; continue; }
        if (r[0] - previous > 0.5 + 1e-9) pen = false;
        segments.push(`${pen ? 'L' : 'M'}${xy(r[1], r[2]).join(',')}`);
        pen = true;
        previous = r[0];
      }
      const [x, y] = pose ? xy(pose.x, pose.y) : [0, 0];
      return <g key={a.name} className={color}>
        <path d={segments.join(' ')} fill="none" stroke="currentColor" strokeWidth={2.5} strokeOpacity={0.7} />
        {pose && <>
          <circle cx={x} cy={y} r={6} fill="currentColor" />
          {pose.yaw != null && <path d="M 6 0 L 18 0" stroke="currentColor" strokeWidth={2} transform={`translate(${x} ${y}) rotate(${-pose.yaw})`} />}
        </>}
      </g>;
    })}
    </svg>
    <ul className="aim-encounter-readouts" aria-label="Track elevations and status">
      {map && <li className="aim-muted">{floorPlan ? `Map floor: ${floorPlan.name}` : 'No floor plan at this moment'}</li>}
      {states.map(({ a, death, pose, color, floor }) => <li key={a.name} className={color}>
        {a.name} · {pose ? `${floor ? `${floor.name} · ` : ''}elevation ${pose.z.toFixed(1)} m` : death !== null && clock.t >= death ? 'eliminated' : 'no position'}
      </li>)}
    </ul>
  </>;
}

function EngagementCharts({ clock, detail, markers, yaw }: {
  clock: PlaybackClock; detail: PlayableEngagement;
  markers: Marker[]; yaw: YawSpan[];
}) {
  useClock(clock);
  const { t0, t1 } = detail.window;
  const series = useMemo(() => {
    const actors = detail.actors.filter((a) => a.role === 'player' || a.role === 'enemy');
    const breaks = actors.flatMap((a) => positionGaps(a.track, t0, t1));
    const end = Math.min(t1 + 1, ...actors.map((a) => deathTime(detail, a) ?? Infinity));
    const cutoff = end <= t1 ? end : null;
    // Where the player's heading is unknown there is no aim error to draw.
    const unknown = yaw.filter((s) => s.state === 'unknown').map((s): [number, number] => [s.a, s.b]);
    return { yaw: liveSeries(detail.series.yawError, [...breaks, ...unknown], cutoff), distance: liveSeries(detail.series.distance, breaks, cutoff),
      pitch: liveSeries(detail.series.verticalError ?? [], breaks, cutoff) };
  }, [detail, t0, t1, yaw]);
  const gaps = useMemo(() => yaw.map((s): [number, number] => [s.a, s.b]), [yaw]);
  const seek = (t: number) => {
    clock.setPlaying(false);
    clock.seek(t);
  };
  return (
    <div className="aim-series-row">
      <SeriesChart title="Horizontal aim error (+ = right)" points={series.yaw} t0={t0} t1={t1} time={clock.t}
        unit="degrees" symmetric signedAngle markers={markers} gaps={gaps} onSeek={seek} format={signedDeg} />
      {series.pitch.some(([, value]) => value !== null) && <SeriesChart title="Estimated vertical aim error (+ = high)" points={series.pitch} t0={t0} t1={t1} time={clock.t}
        unit="degrees" symmetric markers={markers} onSeek={seek} format={verticalDeg} />}
      <SeriesChart title={detail.engagement.distanceKind === 'planar' ? 'Planar separation' : 'Separation between players'} points={series.distance} t0={t0} t1={t1} time={clock.t}
        unit="metres" markers={markers} onSeek={seek} format={(v) => `${v.toFixed(1)} m`} />
    </div>
  );
}

function StageFallback({ reason }: { reason: string }) {
  return (
    <div className="aim-stage__fallback" role="note">
      <strong>3D view unavailable</strong>
      <p>{reason}</p>
    </div>
  );
}

function Legend({ enemyPov, duel }: { enemyPov: boolean; duel: boolean }) {
  return (
    <div className="aim-stage__legend" aria-label="Legend">
      <span><i className="lg lg--you" /> Player</span>
      <span><i className="lg lg--enemy" /> Enemy</span>
      <span title="The long line uses both heading and pitch. A short line shows heading only."><i className={`lg lg--beam${enemyPov ? ' lg--enemy-beam' : ''}`} /> View direction</span>
      <span><i className="lg lg--gap" /> Yaw gap (held)</span>
      {duel ? <span title="Connects the two recorded positions immediately before the elimination; does not show a bullet path"><i className="lg lg--kill" /> Position connector</span> : null}
      <span><i className="lg lg--breakable" /> Breakable wall</span>
    </div>
  );
}

function Transport({
  clock,
  t0,
  t1,
  markers,
  yaw,
  rel,
  step,
  killT,
  contactT,
  contactEstimated,
}: {
  clock: PlaybackClock;
  t0: number;
  t1: number;
  markers: Marker[];
  yaw: YawSpan[];
  rel: (t: number) => number;
  step: (dir: number, big?: boolean) => void;
  killT: number | null;
  contactT: number | null;
  contactEstimated: boolean;
}) {
  useClock(clock);
  const track = useRef<HTMLDivElement>(null);
  const pct = (t: number) => `${((t - t0) / (t1 - t0 || 1)) * 100}%`;
  const seekFromPointer = (clientX: number) => {
    const box = track.current?.getBoundingClientRect();
    if (!box) return;
    clock.seek(t0 + ((clientX - box.left) / box.width) * (t1 - t0));
  };
  const r = rel(clock.t);
  return (
    <div className="aim-transport">
      <div className="aim-transport__btns">
        <button type="button" className="aim-tbtn" onClick={() => step(-1)} aria-label="Step back">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 6v12M18 6l-8 6 8 6z" fill="currentColor" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" /></svg>
        </button>
        <button type="button" className="aim-tbtn aim-tbtn--play" onClick={() => clock.setPlaying(!clock.playing)}
          aria-label={clock.playing ? 'Pause' : 'Play'}>
          {clock.playing ? (
            <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="6" y="5" width="4" height="14" rx="1" fill="currentColor" /><rect x="14" y="5" width="4" height="14" rx="1" fill="currentColor" /></svg>
          ) : (
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 5l12 7-12 7z" fill="currentColor" /></svg>
          )}
        </button>
        <button type="button" className="aim-tbtn" onClick={() => step(1)} aria-label="Step forward">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M17 6v12M6 6l8 6-8 6z" fill="currentColor" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" /></svg>
        </button>
      </div>
      <div className="aim-transport__time" aria-live="off">
        <strong>{r >= 0 ? '+' : '−'}{Math.abs(r).toFixed(2)} s</strong>
        <span>{killT !== null ? 'from kill' : 'from start'}</span>
      </div>
      <div
        className="aim-scrub"
        ref={track}
        role="slider"
        tabIndex={0}
        aria-label="Engagement time"
        aria-valuemin={0}
        aria-valuemax={Number((t1 - t0).toFixed(2))}
        aria-valuenow={Number((clock.t - t0).toFixed(2))}
        aria-valuetext={killT === null ? `${Math.max(0, r).toFixed(1)} seconds from start` : `${r >= 0 ? 'plus' : 'minus'} ${Math.abs(r).toFixed(1)} seconds from elimination`}
        onPointerDown={(ev) => {
          ev.currentTarget.setPointerCapture(ev.pointerId);
          clock.setPlaying(false);
          seekFromPointer(ev.clientX);
        }}
        onPointerMove={(ev) => ev.buttons === 1 && seekFromPointer(ev.clientX)}
        onKeyDown={(ev) => {
          if (ev.key === 'ArrowLeft' || ev.key === 'ArrowRight') {
            ev.preventDefault();
            step(ev.key === 'ArrowRight' ? 1 : -1, ev.shiftKey);
          } else if (ev.key === 'Home') {
            clock.seek(t0);
          } else if (ev.key === 'End') {
            clock.seek(t1);
          }
        }}
      >
        <div className="aim-scrub__rail" />
        {contactT !== null && killT !== null ? (
          <div className="aim-scrub__fight" style={{ left: pct(contactT), width: `calc(${pct(killT)} - ${pct(contactT)})` }} />
        ) : null}
        {yaw.map(({ a, b, state }) => (
          <div key={a} className={`aim-scrub__gap aim-scrub__gap--${state}`} style={{ left: pct(Math.max(t0, a)), width: `calc(${pct(Math.min(t1, b))} - ${pct(Math.max(t0, a))})` }}
            title={state === 'held' ? 'Yaw gap: last heading held' : 'Heading unknown: no yaw sample covers this time'} />
        ))}
        <div className="aim-scrub__fill" style={{ width: pct(clock.t) }} />
        {markers.map((m) => (
          <span key={`${m.kind}${m.t}`} className={`aim-scrub__mark aim-scrub__mark--${m.kind}${m.estimated ? ' is-est' : ''}`} style={{ left: pct(m.t) }}
            title={m.kind === 'contact' ? (m.estimated ? 'Estimated contact: none detected, placed 2 s before the kill' : 'Engagement contact anchor') : m.kind === 'kill' ? 'Elimination anchor (track or feed timing)' : `${m.estimated ? 'Estimated feed timing' : 'Kill-feed timestamp'}; may trail the elimination`} />
        ))}
        <span className="aim-scrub__head" style={{ left: pct(clock.t) }} />
        <div className="aim-scrub__labels" aria-hidden="true">
          {contactT !== null ? <span style={{ left: pct(contactT) }} className={contactEstimated ? 'is-est' : undefined}>{contactEstimated ? '~2 s before kill' : 'contact'}</span> : null}
          {killT !== null ? <span style={{ left: pct(killT) }} className="is-kill">kill</span> : null}
        </div>
      </div>
      <div className="aim-speed" role="radiogroup" aria-label="Playback speed">
        {SPEEDS.map((s) => (
          <button key={s} type="button" role="radio" aria-checked={clock.speed === s} className={clock.speed === s ? 'is-active' : ''}
            onClick={() => clock.setSpeed(s)}>
            {s}×
          </button>
        ))}
      </div>
    </div>
  );
}
