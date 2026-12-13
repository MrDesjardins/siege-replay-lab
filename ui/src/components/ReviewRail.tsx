import type { ReactNode } from 'react';
import type { NativeLifeState } from '../lib/nativeTracks';
import { operatorLabel, sideLabel, sideTone } from '../lib/format';
import { ChevronLeftIcon, ChevronRightIcon } from './Icons';
import { OperatorIcon } from './OperatorIcon';
import './ReviewRail.css';

export function ReviewRail({ collapsed, onToggle, label = 'Match review details', children }: {
  collapsed: boolean;
  onToggle: () => void;
  label?: string;
  children: ReactNode;
}) {
  return (
    <aside className={`review-rail${collapsed ? ' is-collapsed' : ''}`} aria-label={label}>
      <button type="button" className="review-rail__toggle" aria-expanded={!collapsed}
        aria-label={collapsed ? 'Expand review rail' : 'Collapse review rail'} onClick={onToggle}>
        <span aria-hidden="true">{collapsed ? <ChevronRightIcon /> : <ChevronLeftIcon />}</span>
        <span className="review-rail__toggle-label">{collapsed ? 'Details' : 'Collapse'}</span>
      </button>
      {!collapsed ? <div className="review-rail__body">{children}</div> : null}
    </aside>
  );
}

export function RailSection({ title, kicker, defaultOpen = true, children }: {
  title: string;
  kicker?: string;
  defaultOpen?: boolean;
  children: ReactNode;
}) {
  return <details className="rail-section" open={defaultOpen}>
    <summary>
      <span>
        {kicker ? <span className="rail-section__kicker">{kicker}</span> : null}
        {title}
      </span>
      <ChevronRightIcon className="rail-section__chevron" />
    </summary>
    <div className="rail-section__body">{children}</div>
  </details>;
}

export interface RosterEntry {
  name: string;
  operator: string | null;
  side: string | null;
  team: string;
  recording: boolean;
  absent: boolean;
  life: NativeLifeState | null;
}

/** Real roster for the rail: both teams, operator icons, side, REC/absent/life. */
export function ReviewRoster({ entries, player, onPick, loading = false, decodedRounds, totalRounds, onDecodeAll }: {
  entries: readonly RosterEntry[];
  player: string | null;
  onPick: (name: string) => void;
  loading?: boolean;
  decodedRounds?: number;
  totalRounds?: number;
  onDecodeAll?: () => void;
}) {
  const groups = new Map<string, RosterEntry[]>();
  for (const entry of entries) {
    const bucket = groups.get(entry.team) ?? [];
    bucket.push(entry);
    groups.set(entry.team, bucket);
  }
  return <div className="review-roster">
    {loading ? <p className="rail-note" role="status"><span className="spinner" aria-hidden="true" /> Loading roster…</p> : null}
    {entries.length === 0 && !loading ? <p className="rail-note">Decode a replay to load the ten-player roster.</p> : null}
    {[...groups.entries()].map(([team, members]) => <section className="review-roster__group" key={team}>
      <h3 className="review-roster__head">
        <span className={`side-dot side-dot--${sideTone(members[0]?.side)}`} aria-hidden="true" />
        {team}
        <span className="review-roster__count">{members.length}</span>
      </h3>
      <ul>{members.map(entry => <li key={entry.name}>
        <button type="button" className={`review-roster__player${entry.name === player ? ' is-current' : ''}${entry.absent ? ' is-absent' : ''}`}
          aria-pressed={entry.name === player} onClick={() => onPick(entry.name)}
          title={`${entry.name} · ${operatorLabel(entry.operator)} · ${sideLabel(entry.side)}`}>
          <OperatorIcon operator={entry.operator} size={28} />
          <span className="review-roster__text">
            <span className="review-roster__name">{entry.name}</span>
            <span className="review-roster__meta">{operatorLabel(entry.operator)}{entry.side ? ` · ${sideLabel(entry.side)}` : ''}</span>
          </span>
          <span className="review-roster__tags">
            {entry.recording ? <span className="tag tag--pov">REC</span> : null}
            {entry.absent ? <span className="tag tag--warn">absent</span> : null}
            {entry.life === 'downed' ? <span className="tag tag--warn">downed</span> : null}
            {entry.life === 'eliminated' ? <span className="tag tag--danger">dead</span> : null}
          </span>
        </button>
      </li>)}</ul>
    </section>)}
    {typeof decodedRounds === 'number' && typeof totalRounds === 'number' && totalRounds > 1
      && decodedRounds < totalRounds && onDecodeAll ? <div className="review-roster__decode">
        <p className="rail-note">{decodedRounds} of {totalRounds} rounds decoded.</p>
        <button type="button" className="btn btn--primary btn--compact" onClick={onDecodeAll}>Decode all</button>
      </div> : null}
  </div>;
}
