import type { DecodeEvent, Insight, PersonalEvent } from '../types';
import { aliveLabel, clockLabel, eventHeadline, kindLabel } from '../lib/format';
import type { EventLink } from '../lib/replay';
import { ChevronLeftIcon, ChevronRightIcon, CrosshairIcon } from './Icons';
import { EmptyNote } from './Feedback';

export interface EventDetailOverride {
  personal: PersonalEvent;
  insight?: Insight;
}

export interface EventDetailProps {
  events: DecodeEvent[];
  selectedIndex: number | null;
  link: EventLink | undefined;
  override: EventDetailOverride | null;
  player: string | null;
  onPrev: () => void;
  onNext: () => void;
}

function sourceLabel(source: string | undefined): string {
  if (!source) return 'Decoded kill feed';
  const cleaned = source.replace(/_/g, ' ');
  return cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
}

export function EventDetail({
  events,
  selectedIndex,
  link,
  override,
  player,
  onPrev,
  onNext,
}: EventDetailProps) {
  const event = selectedIndex !== null ? events[selectedIndex] : undefined;
  const personal = override?.personal ?? link?.personal;
  const insight = override?.insight ?? link?.insight;
  const clock = personal ? clockLabel(personal.clock, event?.seconds) : event ? clockLabel(event.clock, event.seconds) : '—';

  const isDeath = personal ? personal.victim === player : false;
  const isKill = personal ? personal.killer === player : false;
  const involvement = personal
    ? isDeath
      ? 'Your death'
      : isKill
        ? 'Your elimination'
        : 'POV event'
    : event
      ? 'Not your event'
      : null;

  const title = personal
    ? isDeath
      ? `Died to ${personal.killer || 'unknown player'}`
      : `Eliminated ${personal.victim || 'unknown player'}`
    : event
      ? eventHeadline(event)
      : 'No event selected';

  const position = selectedIndex !== null ? selectedIndex + 1 : null;
  const atStart = selectedIndex === null || selectedIndex <= 0;
  const atEnd = selectedIndex === null || selectedIndex >= events.length - 1;

  return (
    <section className="panel event-detail" aria-labelledby="event-heading">
      <header className="panel__head panel__head--spread">
        <div>
          <p className="eyebrow">Evidence</p>
          <h2 id="event-heading">Event detail</h2>
        </div>
        <div className="event-nav">
          <button
            type="button"
            className="icon-btn"
            onClick={onPrev}
            disabled={atStart}
            aria-label="Previous event"
            title="Previous event"
          >
            <ChevronLeftIcon />
          </button>
          <span className="event-nav__pos">
            {position !== null ? `${position}/${events.length}` : '—'}
          </span>
          <button
            type="button"
            className="icon-btn"
            onClick={onNext}
            disabled={atEnd}
            aria-label="Next event"
            title="Next event"
          >
            <ChevronRightIcon />
          </button>
        </div>
      </header>

      {!event && !personal ? (
        <EmptyNote icon={<CrosshairIcon />} title="Select an event">
          Click a timeline marker or a POV watchlist entry to see its decoded evidence.
        </EmptyNote>
      ) : (
        <div className="event-body">
          <div className="event-topline">
            <span className="event-clock">{clock}</span>
            {involvement ? (
              <span
                className={`event-involvement event-involvement--${
                  isDeath ? 'death' : isKill ? 'kill' : 'neutral'
                }`}
              >
                {involvement}
              </span>
            ) : null}
            <span className="event-kind">{kindLabel(event?.kind ?? 'Kill')}</span>
          </div>

          <h3 className="event-title">{title}</h3>

          {override && !event ? (
            <p className="event-unlinked">
              This watchlist item could not be matched to a decoded feed event by clock or names. The
              review facts below still come from the same round decode.
            </p>
          ) : null}

          {!personal && event ? (
            <p className="event-unlinked">
              This feed event does not involve {player ?? 'the selected player'}. It stays in the
              timeline for team context only.
            </p>
          ) : null}

          {insight ? (
            <div className={`insight-card insight-card--${insight.code}`}>
              <div className="insight-card__head">
                <span className="insight-card__label">{insight.label}</span>
                <span className="insight-card__source">{sourceLabel(insight.source)}</span>
              </div>
              <p className="insight-card__fact">{insight.fact}</p>
              <div className="insight-card__question">
                <span className="insight-card__q-label">Review question</span>
                <p>{insight.review_question}</p>
              </div>
            </div>
          ) : null}

          {personal ? (
            <dl className="event-facts">
              <div>
                <dt>Player count before</dt>
                <dd>{aliveLabel(personal.alive_before)}</dd>
              </div>
              <div>
                <dt>Team kill gap</dt>
                <dd>
                  {typeof personal.seconds_since_team_kill === 'number'
                    ? `${personal.seconds_since_team_kill}s before`
                    : 'Not applicable'}
                </dd>
              </div>
              <div>
                <dt>Answered by</dt>
                <dd>
                  {personal.answered_by
                    ? `${personal.answered_by.player} at ${clockLabel(personal.answered_by.clock, null)}`
                    : 'No later feed answer'}
                </dd>
              </div>
              <div>
                <dt>Source index</dt>
                <dd>#{personal.event_index}</dd>
              </div>
            </dl>
          ) : event ? (
            <dl className="event-facts">
              <div>
                <dt>Actor</dt>
                <dd>{event.actor || 'Unknown'}</dd>
              </div>
              <div>
                <dt>Target</dt>
                <dd>{event.target || 'Unknown'}</dd>
              </div>
              <div>
                <dt>Round clock</dt>
                <dd>{clockLabel(event.clock, event.seconds)}</dd>
              </div>
              <div>
                <dt>Source index</dt>
                <dd>{typeof event.event_index === 'number' ? `#${event.event_index}` : 'Not published'}</dd>
              </div>
            </dl>
          ) : null}

          <div className="event-evidence">
            <span className="evidence-chip">{sourceLabel(insight?.source)}</span>
            <p>
              Decoded elimination facts only. This feed cannot verify route, crosshair placement,
              intel use, teammate spacing or line of sight.
            </p>
          </div>
        </div>
      )}
    </section>
  );
}
