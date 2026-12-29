import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { NativeLifeState } from '../lib/nativeTracks';
import type { NativeRosterRow } from '../lib/nativeRoster';
import { operatorLabel, sideLabel, sideTone } from '../lib/format';
import { modalKeyOwned } from '../lib/modalKeys';
import { ChevronLeftIcon, ChevronRightIcon, CrosshairIcon } from './Icons';
import { OperatorIcon } from './OperatorIcon';
import { HealthBar } from './HealthBar';
import { StanceGlyph } from './StanceGlyph';
import './ReviewRail.css';

export function ReviewRail({ collapsed, onToggle, label = 'Match review details', children }: {
  collapsed: boolean;
  onToggle: () => void;
  label?: string;
  children: ReactNode;
}) {
  const toggleRef = useRef<HTMLButtonElement>(null);
  const railRef = useRef<HTMLElement>(null);
  const closeAndFocus = () => {
    onToggle();
    requestAnimationFrame(() => toggleRef.current?.focus());
  };
  useEffect(() => {
    if (collapsed) return undefined;
    const narrow = () => typeof window !== 'undefined' && window.matchMedia('(max-width: 900px)').matches;
    const exit = (event: KeyboardEvent) => {
      if (!narrow()) return;
      const root = railRef.current;
      if (!root || !modalKeyOwned(event, root)) return;
      if (event.key !== 'Escape') {
        if (event.key !== 'Tab') return;
        const items = [...root.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), summary, [tabindex]:not([tabindex="-1"])',
        )].filter((element) => element.getClientRects().length > 0);
        if (!items.length) { event.preventDefault(); root.focus(); return; }
        // Move within our own list so the browser's tab order can never step
        // out of the open drawer (for example past a zero-size last item).
        event.preventDefault();
        const at = items.indexOf(document.activeElement as HTMLElement);
        const step = event.shiftKey ? -1 : 1;
        const next = at < 0 ? (event.shiftKey ? items.length - 1 : 0) : (at + step + items.length) % items.length;
        items[next].focus();
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      closeAndFocus();
    };
    window.addEventListener('keydown', exit, true);
    return () => window.removeEventListener('keydown', exit, true);
  }, [collapsed, onToggle]);
  return <>
    <aside ref={railRef} tabIndex={-1} className={`review-rail${collapsed ? ' is-collapsed' : ''}`} aria-label={label}>
      <button ref={toggleRef} type="button" className="review-rail__toggle" aria-expanded={!collapsed}
        aria-label={collapsed ? 'Expand review rail' : 'Collapse review rail'}
        onClick={() => collapsed ? onToggle() : closeAndFocus()}>
        <span aria-hidden="true">{collapsed ? <ChevronRightIcon /> : <ChevronLeftIcon />}</span>
        <span className="review-rail__toggle-label">{collapsed ? 'Details' : 'Collapse'}</span>
      </button>
      {!collapsed ? <div className="review-rail__body">{children}</div> : null}
    </aside>
    {!collapsed ? <div className="review-rail__scrim" aria-hidden="true" onClick={closeAndFocus} /> : null}
  </>;
}

export function RailSection({ id, title, kicker, defaultOpen = true, children }: {
  id?: string;
  title: string;
  kicker?: string;
  defaultOpen?: boolean;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const [mounted, setMounted] = useState(defaultOpen);
  return <details id={id} className="rail-section" open={open}
    onToggle={event => {
      const next = event.currentTarget.open;
      setOpen(next);
      if (next) setMounted(true);
    }}>
    <summary>
      <span>
        {kicker ? <span className="rail-section__kicker">{kicker}</span> : null}
        {title}
      </span>
      <ChevronRightIcon className="rail-section__chevron" />
    </summary>
    <div className="rail-section__body">{mounted ? children : null}</div>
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
  kills?: number | null;
  deaths?: number | null;
  result?: boolean | null;
  teamIndex?: number;
}

const shortState = (row: NativeRosterRow): string => row.life.state === 'eliminated' ? 'dead'
  : row.life.state === 'reported' ? 'reported'
    : row.life.state === 'downed' ? 'downed'
      : row.life.revivedAt != null ? 'revived' : '';

/** One roster for the rail: global player selection, map-only focus, live map facts and round K/D. */
export function ReviewRoster({
  entries, player, onPick, loading = false, decodedRounds, totalRounds, onDecodeAll,
  live = null, focusPlayer = null, onFocus, onFloor, onJump, highlight = [], mapFloorLabel = null,
}: {
  entries: readonly RosterEntry[];
  player: string | null;
  onPick: (name: string) => void;
  loading?: boolean;
  decodedRounds?: number;
  totalRounds?: number;
  onDecodeAll?: () => void;
  live?: readonly NativeRosterRow[] | null;
  focusPlayer?: string | null;
  onFocus?: (name: string) => void;
  onFloor?: (floor: string) => void;
  onJump?: (name: string, floor: string | null) => void;
  highlight?: readonly string[];
  mapFloorLabel?: string | null;
}) {
  const groups = new Map<string, RosterEntry[]>();
  for (const entry of entries) {
    const key = entry.teamIndex === undefined ? entry.team : `round:${entry.teamIndex}`;
    const bucket = groups.get(key) ?? [];
    bucket.push(entry);
    groups.set(key, bucket);
  }
  const liveByName = new Map((live ?? []).map(row => [row.name, row]));
  const jumpNames = [...new Set([...highlight, ...(focusPlayer ? [focusPlayer] : [])])]
    .map(name => liveByName.get(name)).filter((row): row is NativeRosterRow => Boolean(row));
  const offFloorFloors = [...new Set((live ?? []).filter(row => row.offFloor && row.floor).map(row => row.floor!))];
  return <div className="review-roster">
    {loading ? <p className="rail-note" role="status"><span className="spinner" aria-hidden="true" /> Loading roster…</p> : null}
    {entries.length === 0 && !loading ? <p className="rail-note">Decode a replay to load the ten-player roster.</p> : null}
    {live && live.length > 0 ? <div className="review-roster__mapbar">
      <span className="review-roster__mapsummary">
        {mapFloorLabel ? `${mapFloorLabel} · ` : ''}{live.filter(row => row.rendered).length} poses drawn
      </span>
      {offFloorFloors.length > 0 && onFloor ? <span className="review-roster__floors" role="group" aria-label="Players on other floors">
        {offFloorFloors.map(name => <button key={name} type="button" className="native-floor-switch" onClick={() => onFloor(name)}>
          Show {name} ({live.filter(row => row.floor === name).length})
        </button>)}
      </span> : null}
    </div> : null}
    {jumpNames.length > 0 ? <div className="native-jump-targets review-roster__jump" role="group" aria-label="Jump to a named player and floor">
      {jumpNames.map(row => <button key={row.name} type="button"
        onClick={() => onJump ? onJump(row.name, row.floor) : onFocus?.(row.name)}
        aria-label={`Show ${row.name} on ${row.floor ?? 'their floor'}`}>
        {row.name} · {row.floor ?? 'floor unknown'}
      </button>)}
    </div> : null}
    {[...groups.entries()].map(([team, members]) => {
      const result = members[0].result;
      return <section className="review-roster__group" key={team}>
        <h3 className="review-roster__head">
          <span className={`side-dot side-dot--${sideTone(members[0]?.side)}`} aria-hidden="true" />
          {members[0].team}
          {result !== undefined ? <span className="review-roster__result">{result === true ? 'Won' : result === false ? 'Lost' : 'Result unknown'}</span> : null}
          <span className="review-roster__count">{members.length}</span>
        </h3>
        <ul>{members.map(entry => {
          const row = liveByName.get(entry.name) ?? null;
          const focused = Boolean(row && onFocus && entry.name === focusPlayer);
          const state = row ? shortState(row) : '';
          return <li key={entry.name} className={`review-roster__row${row ? ' has-live' : ''}${entry.name === focusPlayer ? ' is-map-focus' : ''}`}>
            <div className="review-roster__rowline">
              <button type="button" className={`review-roster__player${entry.name === player ? ' is-current' : ''}${entry.absent ? ' is-absent' : ''}`}
                aria-pressed={entry.name === player} onClick={() => onPick(entry.name)}
                title={`${entry.name} · ${operatorLabel(entry.operator)} · ${sideLabel(entry.side)}`}>
                <OperatorIcon operator={entry.operator} size={28} />
                <span className="review-roster__text">
                  <span className="review-roster__name">{row ? `${row.index} · ` : ''}{entry.name}</span>
                  <span className="review-roster__meta">
                    {operatorLabel(entry.operator)}{entry.side ? ` · ${sideLabel(entry.side)}` : ''}
                    {entry.kills !== undefined || entry.deaths !== undefined
                      ? ` · ${entry.kills ?? 0}K / ${entry.deaths ?? 0}D` : ''}
                  </span>
                </span>
                <span className="review-roster__tags">
                  {entry.recording ? <span className="tag tag--pov">REC</span> : null}
                  {entry.absent ? <span className="tag tag--warn">absent</span> : null}
                  {row ? (state ? <span className={`tag review-roster__state${row.stateClass}`} title={row.stateLabel}>{state}</span> : null)
                    : <>
                      {entry.life === 'downed' ? <span className="tag tag--warn">downed</span> : null}
                      {entry.life === 'eliminated' ? <span className="tag tag--danger">dead</span> : null}
                    </>}
                </span>
              </button>
              {row && onFocus ? <button type="button"
                className={`review-roster__map${focused ? ' is-focus' : ''}`}
                aria-pressed={focused}
                aria-label={`Show ${row.label}`}
                title={`Show ${entry.name} on the map${row.floor ? ` · ${row.floor}` : ''} (map focus only)`}
                onClick={() => onFocus(entry.name)}>
                <CrosshairIcon />
              </button> : null}
            </div>
            {row ? <details className="review-roster__details">
              <summary aria-label={`Map details for ${entry.name}`}>Map details</summary>
              <dl className="review-roster__facts">
                <div><dt>Floor</dt><dd>{row.floor ?? 'floor unknown'}{row.floorHeld ? ' · held' : ''}{row.offFloor ? ' · other floor' : ''}</dd></div>
                <div><dt>Pose</dt><dd>{row.poseLabel}{' · '}{row.headingKnown
                  ? (row.headingAgeS === null || row.headingAgeS <= 0.05 ? 'yaw at pose' : `yaw ${row.headingAgeS.toFixed(1)} s old`)
                  : 'yaw unavailable'}</dd></div>
                <div><dt>State</dt><dd>{row.stateLabel}</dd></div>
                <div><dt>HP</dt><dd><HealthBar health={row.health} /></dd></div>
                <div><dt>Stance</dt><dd><StanceGlyph reading={row.stance} /></dd></div>
                <div><dt>Speed</dt><dd>{row.speed === null ? 'Speed —' : `${row.speed.toFixed(1)} m/s`}</dd></div>
                <div><dt>Near</dt><dd>{row.mate
                  ? `Near ${row.mate.name} ${row.mate.distance.toFixed(1)} m${row.mate.sameFloor ? '' : ` (${row.mate.floor ?? 'floor unknown'})`}`
                  : 'No living teammate'}</dd></div>
              </dl>
            </details> : null}
          </li>;
        })}</ul>
      </section>;
    })}
    {typeof decodedRounds === 'number' && typeof totalRounds === 'number' && totalRounds > 1
      && decodedRounds < totalRounds && onDecodeAll ? <div className="review-roster__decode">
        <p className="rail-note">{decodedRounds} of {totalRounds} rounds decoded.</p>
        <button type="button" className="btn btn--primary btn--compact" onClick={onDecodeAll}>Decode all</button>
      </div> : null}
  </div>;
}
