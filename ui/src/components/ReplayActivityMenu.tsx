import { useRef, useState, type ReactNode } from 'react';
import { floorForZ } from '../lib/nativeTracks';
import { activityHint, candidateLabel, filterCandidates, type replayActivity } from '../lib/replayActivity';
import type { NativeFloor, NativeGadgetCandidate } from '../types';
import { GadgetIcon } from './GadgetIcon';

export function ReplayActivityMenu({ activity, floors, height, enabled, onEnabled, onJump, onClearTool, notice, children }: {
  activity: ReturnType<typeof replayActivity> | null;
  floors: NativeFloor[];
  height: number;
  enabled: boolean;
  onEnabled: (value: boolean) => void;
  onJump: (candidate: NativeGadgetCandidate, floor: string | null) => void;
  onClearTool: () => void;
  notice: string | null;
  children: ReactNode;
}) {
  const panel = useRef<HTMLDetailsElement>(null);
  const [page, setPage] = useState<'Gadgets' | 'Mark' | 'Key'>('Gadgets');
  const [query, setQuery] = useState('');
  const candidates = activity?.candidates ?? [];
  const matches = filterCandidates(candidates, floors, query);
  return <details className="native-activity" ref={panel}
    onToggle={e => { if (!e.currentTarget.open) onClearTool(); }}
    onKeyDown={e => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      e.currentTarget.open = false;
      e.currentTarget.querySelector('summary')?.focus();
    }}>
    <summary>Activity {enabled ? candidates.length || '' : '· Off'}</summary>
    <div style={{maxHeight: Math.max(100, height - 98)}}>
      <div className="native-activity-nav">
        {(['Gadgets', 'Mark', 'Key'] as const).map(item =>
          <button key={item} type="button" aria-pressed={page === item}
            onClick={() => { onClearTool(); setPage(item); }}>{item}</button>)}
        <label><input type="checkbox" checked={enabled} aria-label="Show activity" onChange={e => onEnabled(e.target.checked)} />Show</label>
      </div>
      {page === 'Key' ? <>
        {activity && <p>{activity.flashes.length} timed drops · {activity.tracks.length} likely drones</p>}
        <p>{activityHint} Cyan marks estimated openings. Pink marks come from 3D Team Recap.</p>
      </> : !enabled ? <p>Turn on Show to view activity and add marks.</p> : page === 'Mark' ? children :
        candidates.length === 0 ? <p>No timed gadget observations in this round. Some uses can go unrecorded.</p> :
        <div className="native-candidate-list">
          <input type="search" value={query} onChange={e => setQuery(e.target.value)}
            placeholder="Gadget, operator or floor" aria-label="Filter by gadget, operator or floor" />
          <div className="native-activity-count" role="status">{matches.length} of {candidates.length} possible uses · seconds from prep</div>
          {!matches.length && <button type="button" onClick={() => setQuery('')}>Clear filter</button>}
          <ul>{matches.map(candidate => {
            const band = floorForZ(candidate.z, floors);
            return <li key={candidates.indexOf(candidate)}>
              <button type="button" onClick={() => {
                if (panel.current) panel.current.open = false;
                onJump(candidate, band);
              }}>
                <GadgetIcon label={candidate.label} size={24} />
                <span title={candidate.basis === 'header role' ? 'Operator taken from the header role: the parser\u2019s operator label differs' : undefined}>{candidateLabel(candidate)}{candidate.basis === 'header role' ? ' *' : ''}</span>
                <span>{band ?? '—'}</span>
                <strong>{candidate.time.toFixed(1)} s</strong>
              </button>
            </li>;
          })}</ul>
        </div>}
      {notice && <p>{notice}</p>}
    </div>
  </details>;
}
