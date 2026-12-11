import type { ReviewRound } from '../types';
import { aliveLabel, clockLabel } from '../lib/format';
import type { PersonalLink } from '../lib/replay';
import { CrosshairIcon } from './Icons';
import { EmptyNote, SkeletonLines } from './Feedback';
import { HealthBar } from './HealthBar';
import { StanceGlyph } from './StanceGlyph';
import type { HealthReading } from '../lib/health';
import type { StanceReading } from '../lib/stance';

export interface PovWatchlistProps {
  round: ReviewRound | undefined;
  player: string | null;
  absent: boolean;
  personalLinks: PersonalLink[];
  selectedEventIndex: number | null;
  overrideEventIndex: number | null;
  loading: boolean;
  eventHealth?: (index: number | null, name: string) => HealthReading | null;
  eventStance?: (index: number | null, name: string) => StanceReading | null;
  onSelect: (link: PersonalLink) => void;
}

export function PovWatchlist({
  round,
  player,
  absent,
  personalLinks,
  selectedEventIndex,
  overrideEventIndex,
  loading,
  eventHealth,
  eventStance,
  onSelect,
}: PovWatchlistProps) {
  const kills = round?.kills ?? 0;
  const deaths = round?.deaths ?? 0;

  return (
    <section className="panel" aria-labelledby="pov-heading">
      <header className="panel__head">
        <div>
          <p className="eyebrow">Evidence</p>
          <h2 id="pov-heading">
            <CrosshairIcon className="heading-icon" /> POV watchlist
          </h2>
        </div>
        <span className="kd-chip" title="Kills and deaths in this round">
          <span className="kd-chip__kill">{kills}K</span>
          <span className="kd-chip__sep">/</span>
          <span className="kd-chip__death">{deaths}D</span>
        </span>
      </header>

      {loading ? (
        <SkeletonLines count={4} />
      ) : !player ? (
        <p className="panel__muted">Select a player to load their review.</p>
      ) : absent ? (
        <EmptyNote icon={<CrosshairIcon />} title={`${player} is absent from this round`}>
          The decoded roster for this round does not include the selected player, so there is no
          POV review. The timeline still shows the decoded round.
        </EmptyNote>
      ) : !round ? (
        <p className="panel__muted">No review round is available for this selection.</p>
      ) : personalLinks.length === 0 ? (
        <EmptyNote icon={<CrosshairIcon />} title="No personal eliminations decoded">
          {player} was not involved in a decoded kill feed event in this round. The full timeline
          still shows team events in source order.
        </EmptyNote>
      ) : (
        <ul className="watch-list">
          {personalLinks.map((link) => {
            const { personal, insight } = link;
            const isDeath = personal.victim === player;
            const active =
              (link.eventIndex !== null && link.eventIndex === selectedEventIndex) ||
              (link.eventIndex === null && personal.event_index === overrideEventIndex);
            const isOpening = insight?.code === 'opening_duel';
            return (
              <li key={personal.event_index}>
                <button
                  type="button"
                  className={`watch-item watch-item--${isDeath ? 'death' : 'kill'}${
                    active ? ' is-active' : ''
                  }`}
                  onClick={() => onSelect(link)}
                  aria-pressed={active}
                >
                  <span className="watch-item__clock">
                    {clockLabel(personal.clock, null)}
                  </span>
                  <span className="watch-item__body">
                    <span className="watch-item__action">
                      {isDeath
                        ? `Eliminated by ${personal.killer || 'unknown'}`
                        : `Eliminated ${personal.victim || 'unknown'}`}
                    </span>
                    <span className="watch-item__meta">
                      {insight?.label ?? 'Personal elimination'} · {aliveLabel(personal.alive_before)}{' '}
                      before
                      {isOpening ? <span className="tag tag--opening">opening</span> : null}
                      {link.eventIndex === null ? (
                        <span className="tag tag--warn" title="No matching decoded feed event">
                          unlinked
                        </span>
                      ) : null}
                    </span>
                    <HealthBar health={player ? eventHealth?.(link.eventIndex, player) ?? null : null} />
                    <StanceGlyph reading={player ? eventStance?.(link.eventIndex, player) ?? null : null} />
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}

      <p className="panel__hint">
        The watchlist shows players remaining and HP where a replay observation is linked to the event.
      </p>
    </section>
  );
}
