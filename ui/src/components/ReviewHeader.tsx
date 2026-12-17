import { useEffect, useRef } from 'react';
import type { MatchSummary } from '../types';
import { formatSeconds } from '../lib/format';
import { groupMatches, matchDisplay } from '../lib/matchLibrary';
import type { FloorChoice, RoundTab, SiteFloorChip } from '../lib/reviewModel';
import { PlayerSwitch, type ReviewPlayerOption } from './PlayerSwitch';
import './ReviewHeader.css';

export interface WorkspaceTab {
  mode: string;
  label: string;
  hint: string;
}

export interface ReviewHeaderProps {
  match: MatchSummary | null;
  matches: MatchSummary[] | null;
  mapLabel: string;
  matchTime: string | null;
  score: string | null;
  rounds: readonly RoundTab[];
  selectedNumber: number;
  pendingRound: number | null;
  onSelectRound: (number: number) => void;
  onMatchChange: (id: string) => void;
  playerOptions: readonly ReviewPlayerOption[];
  player: string | null;
  onPlayer: (value: string, name: string) => void;
  floorChoices: readonly FloorChoice[];
  floor: string | null;
  onFloor: (value: string | null) => void;
  siteChip: SiteFloorChip | null;
  playerFloor: string | null;
  playerName: string | null;
  workspaces: readonly WorkspaceTab[];
  workspace: string;
  onWorkspace: (mode: string) => void;
  plantT: number | null;
  /** How the plant's elapsed placement was derived; the completion is observed. */
  plantSource?: 'clock_reset' | 'feed_clock' | null;
  onSeekPlant: () => void;
  carrier: { label: string; detail: string } | null;
}

function RoundTabButton({ tab, selected, pending, onSelect }: {
  tab: RoundTab; selected: boolean; pending: boolean; onSelect: (number: number) => void;
}) {
  const result = tab.won === true ? 'W' : tab.won === false ? 'L' : null;
  const side = tab.side ? (tab.side.toLowerCase().startsWith('atk') || tab.side.toLowerCase().startsWith('attack') ? 'ATK' : 'DEF') : null;
  const title = [
    `Round ${tab.number}`,
    tab.decoded ? 'decoded' : 'not decoded — click to decode this round',
    result ? (result === 'W' ? 'won' : 'lost') : null,
    side ? side === 'ATK' ? 'attack' : 'defense' : null,
    tab.site,
  ].filter(Boolean).join(' · ');
  return <button
    type="button"
    className={`review-round-tab${selected ? ' is-selected' : ''}${tab.decoded ? '' : ' is-undecoded'}${result ? ` is-${result === 'W' ? 'win' : 'loss'}` : ''}`}
    aria-pressed={selected}
    aria-current={selected ? 'true' : undefined}
    aria-busy={pending || undefined}
    title={title}
    onClick={() => onSelect(tab.number)}
  >
    <span className="review-round-tab__num">R{tab.number}</span>
    {pending ? <span className="spinner review-round-tab__spinner" aria-label="Decoding round" /> : <>
      <span className="review-round-tab__result">{result ?? '·'}</span>
      {side ? <span className="review-round-tab__side">{side}</span> : null}
      {!tab.decoded && <span className="review-round-tab__dot" aria-hidden="true" />}
    </>}
  </button>;
}

export function ReviewHeader({
  match, matches, mapLabel, matchTime, score, rounds, selectedNumber, pendingRound, onSelectRound,
  onMatchChange, playerOptions, player, onPlayer, floorChoices, floor, onFloor,
  siteChip, playerFloor, playerName, workspaces, workspace, onWorkspace, plantT, plantSource, onSeekPlant, carrier,
}: ReviewHeaderProps) {
  const plantLabel = plantT !== null && Number.isFinite(plantT) ? formatSeconds(plantT) : null;
  const roundsRef = useRef<HTMLDivElement>(null);
  const workspacesRef = useRef<HTMLElement>(null);
  // On a narrow phone the round and workspace strips scroll horizontally.
  // Keep the selected chip in view instead of leaving it beyond the edge.
  useEffect(() => {
    const reveal = (container: HTMLElement | null, selector: string) => {
      const el = container?.querySelector<HTMLElement>(selector);
      if (!container || !el) return;
      const box = el.getBoundingClientRect();
      const view = container.getBoundingClientRect();
      if (box.left < view.left) container.scrollBy({ left: box.left - view.left - 8, behavior: 'smooth' });
      else if (box.right > view.right) container.scrollBy({ left: box.right - view.right + 8, behavior: 'smooth' });
    };
    const frame = requestAnimationFrame(() => {
      reveal(roundsRef.current, '.is-selected');
      reveal(workspacesRef.current, '.is-selected');
    });
    return () => cancelAnimationFrame(frame);
  }, [selectedNumber, workspace]);
  const plantBasis = plantSource === 'clock_reset' ? 'estimated from the round clock reset'
    : plantSource === 'feed_clock' ? 'estimated from the feed clock'
      : 'estimated; this payload does not name its source';
  const plantTitle = [
    plantLabel ? `Plant completion observed in the feed. Its ${plantLabel} elapsed placement is ${plantBasis}. Click to seek.` : null,
    plantLabel ? 'The 7 s planting window before it is inferred from the game rule, not observed.' : null,
    carrier ? `${carrier.label}. ${carrier.detail}` : null,
  ].filter(Boolean).join(' ');
  return (
    <header className="review-header" aria-label="Match Review navigation">
      <div className="review-header__row review-header__row--main">
        <div className="review-header__identity">
          <label className="review-header__match">
            <span className="sr-only">Match</span>
            <select value={match?.id ?? ''} onChange={(event) => onMatchChange(event.currentTarget.value)}>
              {!match && <option value="">Choose a match</option>}
              {groupMatches(matches ?? []).map(([day, entries]) => <optgroup key={day} label={day}>
                {entries.map(item => <option key={item.id} value={item.id}>{matchDisplay(item)} · {item.files.length} R</option>)}
              </optgroup>)}
            </select>
          </label>
          <a className="btn btn--ghost btn--compact review-header__browse" href="#review">Browse</a>
          <span className="review-header__facts" title={match?.name}>
            <strong>{mapLabel}</strong>
            {matchTime ? <><span aria-hidden="true">·</span><span>{matchTime}</span></> : null}
            {score ? <><span aria-hidden="true">·</span><span className="review-header__score">{score}</span></> : null}
          </span>
        </div>
        <div className="review-header__rounds" role="group" aria-label="Rounds" ref={roundsRef}>
          {rounds.map(tab => <RoundTabButton key={`${tab.number}:${tab.file ?? ''}`} tab={tab}
            selected={tab.number === selectedNumber} pending={pendingRound === tab.number} onSelect={onSelectRound} />)}
        </div>
        {plantLabel ? <button type="button" className="review-header__plant" onClick={onSeekPlant} title={plantTitle}>
          Plant · <time>{plantLabel}</time> elapsed (est.)
        </button> : null}
      </div>

      <div className="review-header__row review-header__row--controls">
        <PlayerSwitch options={playerOptions} value={player} onChange={onPlayer} />
        <div className="review-floor" role="group" aria-label="Plan floor">
          <span className="review-floor__label">Floor</span>
          <div className="review-floor__choices">
            {floorChoices.map(choice => <button key={choice.label} type="button"
              className={`review-segment${floor === choice.value ? ' is-selected' : ''}`}
              aria-pressed={floor === choice.value} title={choice.label === 'Follow' && playerName ? `Follow ${playerName}` : undefined}
              onClick={() => onFloor(choice.value)}>{choice.label}</button>)}
            {floor === 'all' && !floorChoices.some(choice => choice.value === 'all')
              ? <button type="button" className="review-segment is-selected" aria-pressed="true"
                  title="The stage shows all floors; choose a named floor to limit it" onClick={() => onFloor('all')}>All</button>
              : null}
          </div>
          {(siteChip || playerName) ? <span className="review-floor__meta">
            {siteChip ? <span className={`review-floor__site${siteChip.floor ? '' : ' is-unknown'}`}
              title={siteChip.floor ? `Round site maps to floor ${siteChip.floor}` : 'Round site does not map to a decoded floor'}>
              Site {siteChip.floor ?? siteChip.site}
            </span> : null}
            {playerName ? <span className="review-floor__player">{playerName} on {playerFloor ?? 'floor unknown'}</span> : null}
          </span> : null}
        </div>
        <select className="review-header__mobile" aria-label="Plan floor" value={floor ?? ''}
          onChange={e => onFloor(e.currentTarget.value || null)}>
          {floorChoices.map(choice => <option key={choice.label} value={choice.value ?? ''}>{choice.label}</option>)}
          {floor === 'all' && !floorChoices.some(c => c.value === 'all') && <option value="all">All</option>}
        </select>
        <select className="review-header__mobile" aria-label="Review workspace" value={workspace}
          onChange={e => onWorkspace(e.currentTarget.value)}>
          {workspaces.map(tab => <option key={tab.mode} value={tab.mode}>{tab.label}</option>)}
        </select>
        <nav className="review-header__workspaces" aria-label="Review workspace">
          {workspaces.map(tab => <button key={tab.mode} type="button"
            className={`review-workspace-tab${workspace === tab.mode ? ' is-selected' : ''}`}
            aria-pressed={workspace === tab.mode} title={tab.hint}
            onClick={() => onWorkspace(tab.mode)}>{tab.label}</button>)}
        </nav>
      </div>
    </header>
  );
}
