import { useId, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import type { NativePayload, NativeRound } from '../types';
import { NativeReplay } from './NativeReplay';
import { clipStem, useClipHandoff } from './ClipHandoff';
import { ShareIcon } from './Icons';
import { ENEMY_REEL_SPEED, enemyReelTime, planEnemyReel } from '../lib/enemyReel';
import { clockLabel, plantTime, teamColor } from '../lib/nativeTracks';
import { matchMap } from '../lib/matchMap';

/**
 * Record the round on the native 2D map at 6×, following one enemy, and hand
 * the video to Discord. The recorder is its own offscreen NativeReplay, so the
 * shared review cursor, floor and zoom are never touched.
 */
const HUD_HEIGHT = 62;
const REC_SIZE = { w: 1280, h: 720, top: HUD_HEIGHT };
const noop = () => {};

type MapDebug = { time?: number; floor?: string | null; plan?: string | null };
const debugOf = (canvas: HTMLCanvasElement) => (canvas as HTMLCanvasElement & { __mapDebug?: MapDebug }).__mapDebug;
const nextFrame = () => new Promise<void>(resolve => requestAnimationFrame(() => resolve()));

export function EnemyReel({ round, payload, fileRevision, matchId, build, mapLabel }: {
  round: NativeRound;
  payload: NativePayload;
  fileRevision?: string;
  matchId: string | null;
  build?: string | null;
  mapLabel?: string | null;
}) {
  const plan = useMemo(() => planEnemyReel(round, payload), [round, payload]);
  const plantT = useMemo(() => plantTime(round), [round]);
  const mapName = useMemo(() => matchMap({ match: { ...payload.match, map: round.map ?? mapLabel ?? payload.match.map },
    rounds: [{ site: round.site ?? null }] }).name || 'Replay', [payload, round, mapLabel]);
  const [recTime, setRecTime] = useState<number | null>(null);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const host = useRef<HTMLDivElement>(null);
  const recording = useRef<AbortController | null>(null);
  const contextId = useId();
  const handoff = useClipHandoff(`${mapName} · Round ${round.number} · enemy 2D`, 'btn btn--ghost');

  const record = async () => {
    if (!plan.ok || recording.current) return;
    const controller = new AbortController();
    recording.current = controller;
    setError(null);
    setProgress(0);
    handoff.reset();
    flushSync(() => setRecTime(plan.start));
    try {
      let canvas: HTMLCanvasElement | null = null;
      for (let i = 0; i < 120 && !canvas; i++) {
        canvas = host.current?.querySelector('canvas') ?? null;
        if (!canvas) await nextFrame();
      }
      if (!canvas) throw new Error('The 2D map did not open for recording.');
      // Give the registered plan up to 6 s to load, so the first seconds are
      // not the bare track grid.
      const until = performance.now() + 6000;
      while (performance.now() < until && /loading|checking/i.test(canvas.getAttribute('aria-label') ?? '')) {
        controller.signal.throwIfAborted();
        await new Promise(resolve => setTimeout(resolve, 100));
      }
      let lastUi = -Infinity;
      const durationMs = plan.videoSeconds * 1000;
      const source = canvas;
      // Loaded on demand: the MP4 muxer is only needed once a recording starts.
      const { captureRecap } = await import('../roundRecap/clip');
      const { blob, extension } = await captureRecap({
        canvas: source,
        durationMs,
        signal: controller.signal,
        beforeFrame: async elapsed => {
          const t = enemyReelTime(plan, elapsed);
          flushSync(() => setRecTime(t));
          // The map draws in a layout effect; wait a frame if it has not yet.
          for (let i = 0; i < 10 && debugOf(source)?.time !== t; i++) await nextFrame();
          const drawn = debugOf(source);
          if (drawn?.time !== t) throw new Error('The 2D map stopped drawing during the recording. Try again with the tab visible.');
          // Opt-in frame trace for browser checks (floor changes per frame).
          const trace = (window as Window & { __enemyReelTrace?: { t: number; floor: string | null }[] }).__enemyReelTrace;
          if (Array.isArray(trace)) trace.push({ t, floor: drawn.floor ?? null });
          if (elapsed - lastUi >= 250) { lastUi = elapsed; setProgress(elapsed / durationMs); }
        },
        renderHud: (ctx, width) => {
          const t = debugOf(source)?.time ?? plan.start;
          const floor = debugOf(source)?.floor;
          const dead = plan.followedDeath !== null && t >= plan.followedDeath;
          ctx.fillStyle = 'rgba(6, 10, 16, 0.78)';
          ctx.fillRect(0, 0, width, HUD_HEIGHT);
          ctx.textBaseline = 'middle';
          ctx.font = '600 22px system-ui, sans-serif';
          ctx.fillStyle = teamColor(plan.team);
          const who = `Enemy ${plan.side?.toLowerCase() ?? 'team'} · ${plan.followed.name}${plan.followed.operator ? ` (${plan.followed.operator})` : ''}`;
          ctx.fillText(who, 18, 22);
          ctx.font = '15px system-ui, sans-serif';
          ctx.fillStyle = '#c9d4e2';
          ctx.fillText(`${dead ? `Eliminated at ${clockLabel(plan.followedDeath!, plantT)} · ` : ''}Floor ${floor ?? 'unknown'} · follows ${plan.followed.name}`, 18, 47);
          ctx.textAlign = 'right';
          ctx.font = '600 20px system-ui, sans-serif';
          ctx.fillStyle = '#e7edf5';
          ctx.fillText(`${clockLabel(t, plantT)}  ·  ${t.toFixed(0)} s elapsed`, width - 18, 22);
          ctx.font = '15px system-ui, sans-serif';
          ctx.fillStyle = '#c9d4e2';
          ctx.fillText(`${mapName} · Round ${round.number} · ${plan.speed}× speed`, width - 18, 47);
          ctx.textAlign = 'left';
        },
      });
      setProgress(1);
      await handoff.deliver(blob, clipStem(mapName, round.number, 'enemy-2d'), extension);
    } catch (reason) {
      const cancelled = reason instanceof DOMException && reason.name === 'AbortError';
      setError(cancelled ? 'Recording cancelled.' : reason instanceof Error ? reason.message : 'Could not record the enemy reel.');
    } finally {
      recording.current = null;
      setRecTime(null);
    }
  };

  const busy = recTime !== null;
  const disabledReason = !plan.ok ? plan.reason
    : handoff.busy ? 'Saving the video for Discord…' : null;
  const context = plan.ok
    ? `Enemy ${plan.followed.name}${plan.followed.operator ? ` (${plan.followed.operator})` : ''} · ~${Math.round(plan.videoSeconds)} s at ${plan.speed}×`
    : plan.reason;
  const buttonTitle = plan.ok
    ? `Records the whole round on the 2D map at ${plan.speed}× (about ${Math.round(plan.videoSeconds)} s), following ${plan.followed.name}, the enemy who stays alive longest. The floor follows them. Saves the video to Videos\\Siege Replay Lab and copies it for Discord.`
    : plan.reason;
  const errorIsAlert = Boolean(error && error !== 'Recording cancelled.');
  return <section className="enemy-reel" aria-label="Share 2D reel">
    <div className="enemy-reel__bar">
      {busy ? <>
        <span className="enemy-reel__recording" role="status">
          Recording · {Math.round(progress * 100)}% · Keep this tab visible
        </span>
        <button type="button" className="btn btn--ghost" onClick={() => recording.current?.abort()}>Cancel recording</button>
      </> : <>
        <button type="button" className="btn btn--primary enemy-reel__share"
          disabled={!plan.ok || handoff.busy}
          aria-describedby={contextId}
          title={handoff.busy ? disabledReason ?? buttonTitle : buttonTitle}
          onClick={() => void record()}>
          <ShareIcon />
          Share 2D reel
        </button>
        <span id={contextId} className="enemy-reel__note" role={errorIsAlert ? 'alert' : 'status'}>
          {disabledReason ?? error ?? context}
        </span>
        {!handoff.busy && handoff.panel}
      </>}
      {busy && error && <span className="enemy-reel__note" role={errorIsAlert ? 'alert' : 'status'}>{error}</span>}
    </div>
    {busy && <div ref={host} className="enemy-reel__stage" aria-hidden="true">
      <NativeReplay
        round={round}
        payload={payload}
        fileRevision={fileRevision}
        matchId={matchId}
        build={build}
        mapLabel={mapLabel}
        time={recTime}
        onTime={noop}
        playing={false}
        onPlaying={noop}
        speed={ENEMY_REEL_SPEED}
        onSpeed={noop}
        floor={null}
        onFloor={noop}
        focus={plan.ok ? plan.followed.name : null}
        onFocus={noop}
        highlight={plan.ok ? [plan.followed.name] : []}
        chrome={false}
        display="Native"
        fixedSize={REC_SIZE}
        followTeam={plan.ok ? plan.team : undefined}
      />
    </div>}
  </section>;
}
