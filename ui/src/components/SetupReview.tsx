import { useState } from 'react';
import { candidateBasisTitle, candidateLabel } from '../lib/replayActivity';
import { SETUP_RADIUS, type findSetups, type Setup } from '../lib/setupReview';
import { GadgetIcon } from './GadgetIcon';
import './SetupReview.css';

interface Props {
  result: ReturnType<typeof findSetups>;
  active: Setup | null;
  time: number;
  duration: number;
  playing: boolean;
  onSelect: (setup: Setup, mode: 'then' | 'event' | 'approach') => void;
  onBack: () => void;
  canReturn?: boolean;
  onList: () => void;
  onRecap?: () => void;
  recapNote?: string | null;
  children?: React.ReactNode;
}

function Evidence({ pair }: { pair: Setup }) {
  return <span className="setup-evidence">
    <GadgetIcon label={pair.candidate.label} size={30} />
    <span title={candidateBasisTitle(pair.candidate)}><strong>{candidateLabel(pair.candidate)}</strong> · {pair.floor}
      <small>{pair.distance.toFixed(1)} m from death · {pair.age.toFixed(1)} s earlier</small></span>
  </span>;
}

export function SetupReview({ result, active, time, duration, playing, onSelect, onBack, canReturn = false, onList, onRecap, recapNote, children }: Props) {
  const [expanded, setExpanded] = useState(false);
  const first = result.choices[0];
  const multiple = result.count > 1;
  const choose = (pair: Setup) => { setExpanded(false); onSelect(pair,'then'); };
  return <section className="setup-review" aria-label="Earlier placements near selected elimination">
    {!active ? <>
      <div className="setup-review__row">
        {first ? <>
          <button type="button" className="btn btn--primary" aria-expanded={multiple ? expanded : undefined}
            onClick={() => multiple ? setExpanded(!expanded) : choose(first)}>Rewind the setup</button>
          {multiple ? <strong>{result.count} earlier placements within {SETUP_RADIUS} m</strong> : <Evidence pair={first} />}
        </> : <span>{result.reason}</span>}
        {canReturn && <button type="button" className="btn btn--ghost" onClick={onBack}>Back to play</button>}
        <button type="button" className="link-btn" onClick={onList}>All activity</button>
      </div>
      {expanded && multiple && <div className="setup-review__choices">
        {result.choices.map((pair,i) => <button key={i} type="button" onClick={() => choose(pair)}>
          <Evidence pair={pair} /><strong>{pair.candidate.time.toFixed(1)} s</strong></button>)}
      </div>}
    </> : <>
      <div className="setup-review__row">
        <Evidence pair={active} />
        <div className="setup-review__pair">
          <button type="button" className="btn btn--ghost" aria-pressed={Math.abs(time-active.candidate.time)<.001}
            onClick={() => onSelect(active,'then')}>Then · {active.candidate.time.toFixed(1)} s</button>
          <button type="button" className="btn btn--ghost" aria-pressed={Math.abs(time-active.event.t)<.001}
            onClick={() => onSelect(active,'event')}>Death · {active.event.t.toFixed(1)} s</button>
        </div>
        <button type="button" className="btn btn--primary" onClick={() => onSelect(active,'approach')}>
          {playing ? 'Restart approach' : 'Replay approach'}</button>
        <button type="button" className="btn btn--ghost" disabled={!onRecap} onClick={onRecap}>View in 3D</button>
        <button type="button" className="link-btn" onClick={onBack}>Back to play</button>
      </div>
      <div className="setup-review__line" aria-hidden="true">
        <span style={{ left: active.candidate.time / duration * 100 + '%', width: active.age / duration * 100 + '%' }} />
        <i style={{ left: time / duration * 100 + '%' }} />
      </div>
      <small>Elapsed from prep · {SETUP_RADIUS} m search · device status and cause unknown.
        {!onRecap && (recapNote ? ` ${recapNote}` : ' No aligned 3D view here.')}</small>
      {children}
    </>}
  </section>;
}
