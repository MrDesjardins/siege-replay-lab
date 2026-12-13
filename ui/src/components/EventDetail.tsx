import type { AmmoDeathSummary, DecodeEvent, EncounterResponse, Insight, PersonalEvent, RoundPlayer } from '../types';
import { AMMO_INFERRED_NOTE, ammoFactsLine } from '../lib/ammo';
import { OperatorIcon } from './OperatorIcon';
import { aliveLabel, clockLabel, eventHeadline, kindLabel } from '../lib/format';
import type { EventLink } from '../lib/replay';
import type { PracticeNoteContext, PracticeNotesStore } from '../lib/practiceNotes';
import { buildPracticeNoteTarget, practiceNoteId } from '../lib/practiceNotes';
import { ChevronLeftIcon, ChevronRightIcon, CrosshairIcon } from './Icons';
import { EmptyNote } from './Feedback';
import { EventNoteEditor } from './PracticeNotebook';
import { HealthBar } from './HealthBar';
import { StanceGlyph } from './StanceGlyph';
import type { HealthReading } from '../lib/health';
import type { StanceReading } from '../lib/stance';

export interface EventDetailOverride {
  personal: PersonalEvent;
  insight?: Insight;
}

export interface EventDetailProps {
  events: DecodeEvent[];
  roster?: RoundPlayer[];
  selectedIndex: number | null;
  link: EventLink | undefined;
  override: EventDetailOverride | null;
  player: string | null;
  encounter?: EncounterResponse | null;
  encounterSelected?: boolean;
  noteContext?: PracticeNoteContext | null;
  notebook?: PracticeNotesStore | null;
  mapLocation?: { label: string; floor: string | null; onShow: () => void };
  eventHealth?: (name: string) => HealthReading | null;
  eventStance?: (name: string) => StanceReading | null;
  ammo?: AmmoDeathSummary | null;
  onOpenSourceIndex?: (sourceIndex: number) => void;
  onPrev: () => void;
  onNext: () => void;
}

function sourceLabel(source: string | undefined): string {
  if (!source) return 'Decoded kill feed';
  const cleaned = source.replace(/_/g, ' ');
  return cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
}

function importedCanonical(encounter: EncounterResponse): string {
  const canonical = encounter.event.canonical;
  if (canonical.status !== 'ok' || canonical.value === null) {
    return `Canonical time unavailable (${canonical.reason ?? 'unknown'})`;
  }
  const uncertainty =
    canonical.uncertainty === null ? '' : ` \u00b1 ${canonical.uncertainty.toFixed(2)} s`;
  return `Canonical t = ${canonical.value.toFixed(2)} s${uncertainty} via ${canonical.segment ?? 'anchor segment'}`;
}

function importedPlayback(encounter: EncounterResponse): string {
  const video = encounter.video;
  if (!video) return 'No optional clip segment declared';
  if (video.status === 'available' && video.clipTime !== null) {
    return `Clip ${video.segment} at ${video.clipTime.toFixed(2)} s`;
  }
  return `Playback unavailable for ${video.segment} (${video.reason ?? 'unknown'})`;
}

export function EventDetail({
  events,
  roster,
  selectedIndex,
  link,
  override,
  player,
  encounter = null,
  encounterSelected = false,
  noteContext = null,
  notebook = null,
  mapLocation,
  eventHealth,
  eventStance,
  ammo = null,
  onOpenSourceIndex,
  onPrev,
  onNext,
}: EventDetailProps) {
  const event = selectedIndex !== null ? events[selectedIndex] : undefined;
  const personal = override?.personal ?? link?.personal;
  const insight = override?.insight ?? link?.insight;
  const actor = personal?.killer ?? event?.actor;
  const target = personal?.victim ?? event?.target;
  const duel = !!actor && !!target && (personal || event?.kind === 'Kill');
  const clock = personal ? clockLabel(personal.clock, event?.seconds) : event ? clockLabel(event.clock, event.seconds) : '—';

  const noteResult = event && noteContext ? buildPracticeNoteTarget(noteContext, event) : null;
  const noteTarget = noteResult?.ok ? noteResult.target : null;
  const noteUnavailable =
    noteResult && !noteResult.ok
      ? noteResult.reason
      : event && !noteContext
        ? 'This event has no active match and round context, so a note cannot be linked.'
        : null;
  const note = noteTarget && notebook ? notebook.noteFor(noteTarget) : null;

  const isDeath = personal ? personal.victim === player : false;
  const isKill = personal ? personal.killer === player : false;
  const objective = Boolean(event && /^Defuser(?:Plant|Disable)/i.test(event.kind ?? ''));
  const involvement = objective ? 'Objective report' : personal
    ? isDeath
      ? 'Your death'
      : isKill
        ? 'Your elimination'
        : 'POV event'
    : event
      ? 'Not your event'
      : null;

  const title = objective && event ? eventHeadline(event) : personal
    ? isDeath
      ? `Died to ${personal.killer || 'unknown player'}`
      : `Eliminated ${personal.victim || 'unknown player'}`
    : event
      ? eventHeadline(event)
      : 'No event selected';
  const ammoLine = ammoFactsLine(ammo, isDeath);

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
          {duel && <div className="operator-duel" aria-label={`${actor} eliminated ${target}`}>
            {[actor, target].map((name, index) => {
              const operator = roster?.find(entry => entry.name === name)?.operator;
              return <div className="operator-duel__person" key={index}>
                <OperatorIcon operator={operator} size={39} />
                <span><small>{index === 0 ? 'Elimination' : 'Eliminated'}</small><strong>{name}</strong><small>{operator ?? 'Unknown operator'}</small>
                  <HealthBar health={name ? eventHealth?.(name) ?? null : null} />
                  <StanceGlyph reading={name ? eventStance?.(name) ?? null : null} />
                </span>
              </div>;
            })}
          </div>}
          {ammoLine && <p className="event-ammo" title={AMMO_INFERRED_NOTE}>{ammoLine}</p>}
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
          {objective && <p className="event-unlinked">Objective actor not verified{event?.actor ? ` · feed reports ${event.actor}` : ''}.</p>}

          {mapLocation && (mapLocation.floor ? (
            <button type="button" className="btn btn--ghost" onClick={mapLocation.onShow}>
              Show {mapLocation.label} on map · {mapLocation.floor}
            </button>
          ) : <p className="event-unlinked">No map location is available for this event.</p>)}

          {encounter && encounterSelected ? (
            <div className="event-import">
              <div className="event-import__head">
                <span className="evidence-chip">Imported encounter</span>
                <span className="event-import__id">{encounter.id}</span>
              </div>
              <p>{importedCanonical(encounter)}</p>
              <p>{importedPlayback(encounter)}</p>
              <p className="event-import__note">
                Calibrated annotations only; no native replay positions or POV visibility are
                claimed.
              </p>
            </div>
          ) : null}

          {override && !event ? (
            <p className="event-unlinked">
              This watchlist item could not be matched to a decoded feed event by clock or names. The
              review facts below still come from the same round decode.
            </p>
          ) : null}

          {!objective && !personal && event ? (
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
                  {personal.answered_by ? (
                    <>
                      {personal.answered_by.player} at {clockLabel(personal.answered_by.clock, null)}
                      {personal.answered_by.event_index != null && onOpenSourceIndex ? (
                        <button type="button" className="link-btn"
                          onClick={() => onOpenSourceIndex(personal.answered_by!.event_index!)}>
                          Open exact reply
                        </button>
                      ) : null}
                      <small className="event-feed-rule">
                        {personal.answered_by.rule ?? 'Feed order; no elapsed-time window.'}
                      </small>
                    </>
                  ) : 'No later feed answer'}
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
              Life state comes from the feed. HP comes from replay observations linked to the event time.
            </p>
          </div>

          {event && notebook ? (
            <EventNoteEditor
              key={noteTarget ? practiceNoteId(noteTarget) : `event-${selectedIndex ?? 'none'}`}
              target={noteTarget}
              unavailableReason={noteUnavailable}
              note={note}
              onSave={notebook.updateNote}
              onDelete={notebook.deleteNote}
            />
          ) : null}
        </div>
      )}
    </section>
  );
}
