import { useMemo, useState } from 'react';
import { activityIndex, candidateBasisTitle, candidateLabel, filterCandidates, type replayActivity } from '../lib/replayActivity';
import type { NativeFloor, NativeGadgetCandidate } from '../types';
import { GadgetIcon } from './GadgetIcon';

export function ActivityIndex3D({ activity, floors, window, enabled, onEnabled, notice, onJump }: {
  activity: ReturnType<typeof replayActivity> | null;
  floors: NativeFloor[];
  window?: { t0: number; t1: number } | null;
  enabled: boolean;
  onEnabled: (value: boolean) => void;
  notice: string | null;
  onJump: (candidate: NativeGadgetCandidate, floor: string | null) => void;
}) {
  const [query, setQuery] = useState('');
  const candidates = activity?.candidates ?? [];
  const rows = useMemo(() => activityIndex(candidates, floors, window), [candidates, floors, window]);
  const matches = useMemo(() => new Set(filterCandidates(candidates, floors, query)), [candidates, floors, query]);
  const shown = rows.filter(row => matches.has(row.candidate));
  const inside = rows.filter(row => row.inWindow).length;
  return <div className="aim-activity-index">
    <div className="aim-activity-index__head">
      <div>
        <strong>Gadget observations</strong>
        <span>{activity ? `${activity.flashes.length} shots · ${activity.tracks.length} likely drones · ${candidates.length} possible uses` : 'No activity data'}</span>
      </div>
      <label className="aim-toggle">
        <input type="checkbox" checked={enabled} onChange={event => onEnabled(event.target.checked)} />
        <span>Show</span>
      </label>
    </div>
    {!enabled ? <p className="aim-muted">Turn on Show to display activity cues on the 3D stage and jump to observations.</p>
      : candidates.length === 0 ? <p className="aim-muted">No timed gadget observations in this round. Some uses can go unrecorded.</p>
        : <>
          <input type="search" className="aim-activity-index__search" value={query} onChange={event => setQuery(event.target.value)}
            placeholder="Gadget, operator or floor" aria-label="Filter 3D activity by gadget, operator or floor" />
          <p className="aim-activity-index__count" role="status">
            {shown.length} of {rows.length} possible uses{window ? ` · ${inside} inside this encounter window` : ''} · seconds from prep
          </p>
          {!shown.length && <button type="button" className="btn btn--ghost" onClick={() => setQuery('')}>Clear filter</button>}
          <ul className="aim-activity-index__list">
            {shown.map(row => {
              const label = candidateLabel(row.candidate);
              const basis = candidateBasisTitle(row.candidate);
              const detail = row.inWindow
                ? `Jump to ${label} at ${row.time.toFixed(1)} s on ${row.floor ?? 'an unknown floor'}`
                : `Outside this encounter's playback window. Use Replay to seek the full round.`;
              return <li key={row.index}>
                <button type="button" className={row.inWindow ? undefined : 'is-outside'}
                  title={basis ? `${basis}. ${detail}` : detail}
                  onClick={() => onJump(row.candidate, row.floor)}>
                  <GadgetIcon label={row.candidate.label} size={22} />
                  <span>{label}</span>
                  <span>{row.floor ?? '—'}</span>
                  <strong>{row.time.toFixed(1)} s</strong>
                </button>
              </li>;
            })}
          </ul>
        </>}
    {notice && <p className="aim-activity-index__notice" role="status">{notice}</p>}
    <p className="aim-footnote">Possible uses from decoded gadget records; whether a device is still there is unknown. A jump pauses, seeks within this encounter window and switches to the observation floor. A label ending in * takes its operator from the header role; the parser label differs.</p>
  </div>;
}
