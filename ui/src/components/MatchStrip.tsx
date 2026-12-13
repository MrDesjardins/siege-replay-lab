import { useMemo } from 'react';
import type { NativeEvent, NativePayload, NativeRound } from '../types';
import {
  clockLabel, fmtSeconds, phaseLabel, plantTime, roundDuration, timelineMarkers,
} from '../lib/nativeTracks';
import { plantWindow } from '../lib/reviewModel';
import { matchMap } from '../lib/matchMap';
import { TimelineMarkers } from './TimelineMarkers';
import type { RoundView } from './RoundRail';
import './MatchStrip.css';

export interface MatchStripProps {
  native: NativePayload;
  round: NativeRound;
  rounds: RoundView[];
  roundIndex: number;
  time: number;
  playing: boolean;
  speed: number;
  onSelectRound: (index: number) => void;
  onTime: (value: number) => void;
  onEvent: (event: NativeEvent) => void;
  onPlaying: (value: boolean) => void;
  onSpeed: (value: number) => void;
  /** Hide native playback controls when another view is active. */
  active?: boolean;
  /** Shared round cursor reported while an external view (3D & aim, Recap) is active. */
  cursorTime?: number | null;
}

export function MatchStrip(props: MatchStripProps) {
  const { native, round, rounds, roundIndex, onSelectRound, active = true, cursorTime = null } = props;
  const score = native.match.finalScore;
  const map = matchMap(native);

  return (
    <section className="match-strip" id="match-strip" aria-label="Match and replay controls" tabIndex={-1}>
      <div className="match-strip__result">
        <span className="match-strip__matchup" title={map.inferred ? `r6-dissect map id is unknown; ${map.note ?? 'inferred from the round data'}.` : undefined}>
          {map.name}
          {map.inferred && map.note ? <small className="match-strip__map-note"> · {map.note}</small> : null}
        </span>
        <strong className="match-strip__score">
          {score ? <><span className="match-strip__map-note">Recorder score </span>{score.us} – {score.them}</> : 'Result unavailable'}
        </strong>
        {cursorTime !== null && <span className="match-strip__shared-clock" title="Shared round cursor">
          {cursorTime.toFixed(2)} s elapsed · R{round.number}
        </span>}
      </div>

      <div className="match-strip__rounds" role="group" aria-label="Rounds">
        {rounds.map((entry, index) => {
          const won = entry.won;
          return (
            <button
              key={entry.number}
              type="button"
              className={`round-chip${index === roundIndex ? ' is-selected' : ''}${won === null ? '' : won ? ' is-win' : ' is-loss'}`}
              aria-pressed={index === roundIndex}
              aria-label={`Round ${entry.number}${won === null ? ', result unknown' : won ? ', won' : ', lost'}`}
              onClick={() => onSelectRound(index)}
            >
              <span className="round-chip__label">R{entry.number}</span>
              <span className="round-chip__result">{won === null ? '—' : won ? 'W' : 'L'}</span>
            </button>
          );
        })}
      </div>

      {active && <ReplayTransport {...props} />}
    </section>
  );
}

export function ReplayTransport({ native, round, time, playing, speed, onTime, onEvent, onPlaying, onSpeed }:
  Omit<MatchStripProps, 'rounds' | 'roundIndex' | 'onSelectRound' | 'active'>) {
  const duration = roundDuration(round);
  const plantT = plantTime(round);
  const phase = phaseLabel(time, plantT);
  const markers = useMemo(() => timelineMarkers(round, native.bounds.floors), [round, native.bounds.floors]);
  // Seeking keeps the current play state, like a media player.
  const seek = (value: number) => {
    onTime(Math.max(0, Math.min(value, duration)));
  };
  return <section className="replay-transport" aria-label="Round playback">
      <div className="match-strip__clock">
        <div className="match-strip__clock-time">{clockLabel(time, plantT)}</div>
        <div className="match-strip__clock-phase">{phase} · R{round.number}</div>
      </div>

      <div className="match-strip__transport">
        <button type="button" className="btn btn--ghost" aria-label="Back 5 seconds" disabled={time <= 0} onClick={() => seek(time - 5)}>−5 s</button>
        <button
          type="button"
          className="btn btn--primary"
          onClick={() => { if (!playing && time >= duration) onTime(0); onPlaying(!playing); }}
          aria-label={playing ? 'Pause replay' : 'Play replay'}
        >
          {playing ? 'Pause' : 'Play'}
        </button>
        <button type="button" className="btn btn--ghost" aria-label="Forward 5 seconds" disabled={time >= duration} onClick={() => seek(time + 5)}>+5 s</button>
        <label className="strip-select">
          <span className="sr-only">Speed</span>
          <select value={speed} onChange={(event) => onSpeed(Number(event.target.value))} aria-label="Replay speed">
            <option value={0.5}>0.5×</option>
            <option value={1}>1×</option>
            <option value={2}>2×</option>
            <option value={4}>4×</option>
          </select>
        </label>
        <details className="shortcut-help">
          <summary aria-label="Keyboard shortcuts">?</summary>
          <div>
            <p><kbd>Space</kbd> play/pause</p>
            <p><kbd>Left</kbd>/<kbd>Right</kbd> scrub 1 s (<kbd>Shift</kbd> 5 s)</p>
            <p><kbd>1</kbd>–<kbd>9</kbd> round</p>
            <p><kbd>F</kbd> cycle floor</p>
            <p><kbd>+</kbd>/<kbd>−</kbd>/<kbd>0</kbd> map zoom, fit</p>
          </div>
        </details>
      </div>

      <div className="match-strip__scrub">
        <div className="replay-transport__elapsed"><span>Round timeline</span><span>{fmtSeconds(time)} / {fmtSeconds(duration)} elapsed</span></div>
        <input
          type="range"
          min={0}
          max={duration}
          step={0.05}
          value={Math.min(duration, Math.max(0, time))}
          aria-label="Scrub replay time"
          aria-valuetext={`${fmtSeconds(time)} elapsed of ${fmtSeconds(duration)}`}
          onChange={(event) => seek(Number(event.target.value))}
        />
        <TimelineMarkers
          markers={markers}
          duration={duration}
          plantT={plantT}
          plantWindow={plantWindow(plantT)}
          onSeek={(_, event) => onEvent(event)}
        />
      </div>
    </section>;
}
