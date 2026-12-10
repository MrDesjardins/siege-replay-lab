import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
} from 'react';
import type { DecodeEvent, RoundPlayer } from '../types';
import { clockLabel, kindLabel } from '../lib/format';
import { eventFamily, eventTone, isInvolved, type EventLink } from '../lib/replay';
import {
  buildTimelineModel,
  reconnectSelection,
  stepMatch,
  TIMELINE_FILTER_OPTIONS,
  type TimelineFilter,
} from '../lib/timelineFilter';
import { ChevronLeftIcon, ChevronRightIcon, TimelineIcon } from './Icons';
import { EmptyNote } from './Feedback';
import { HealthBar } from './HealthBar';
import type { HealthReading } from '../lib/health';
import './EventTimeline.css';

export interface EventTimelineProps {
  events: DecodeEvent[];
  links: EventLink[];
  resets: Set<number>;
  selectedIndex: number | null;
  player: string | null;
  roster?: RoundPlayer[] | string[];
  eventHealth?: (name: string) => HealthReading | null;
  onSelect: (index: number) => void;
  onOpen?: (index: number) => void;
}

const MIN_WIDTH = 760;
const HEIGHT = 172;
const BASELINE = 94;
const PAD = 56;
const FILTER_KEYS = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'];

export function EventTimeline({
  events,
  links,
  resets,
  selectedIndex,
  player,
  roster,
  eventHealth,
  onSelect,
  onOpen = onSelect,
}: EventTimelineProps) {
  const [filter, setFilter] = useState<TimelineFilter>('all');
  const scrollRef = useRef<HTMLDivElement>(null);
  const filterGroupRef = useRef<HTMLDivElement>(null);
  const lastFilterRef = useRef<TimelineFilter>('all');

  const model = useMemo(
    () => buildTimelineModel(events, links, resets, player, filter, roster),
    [events, links, resets, player, filter, roster],
  );

  const layout = useMemo(() => {
    const count = model.matches.length;
    const spacing = count <= 1 ? 0 : Math.max(70, Math.min(124, 880 / (count - 1)));
    const width = Math.max(MIN_WIDTH, PAD * 2 + spacing * Math.max(0, count - 1));
    const start = count === 1 ? width / 2 : PAD;
    return {
      count,
      spacing,
      width,
      x: (position: number) => start + position * spacing,
    };
  }, [model.matches.length]);

  const selectedVisible =
    selectedIndex !== null ? model.positionByIndex.get(selectedIndex) : undefined;
  const selectedEvent = selectedIndex !== null ? events[selectedIndex] : undefined;

  useEffect(() => {
    if (selectedVisible === undefined || !scrollRef.current) return;
    const x = layout.x(selectedVisible);
    const container = scrollRef.current;
    const target = x - container.clientWidth / 2;
    container.scrollTo({
      left: Math.max(0, target),
      behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
    });
  }, [selectedVisible, layout]);

  // When the filter changes, keep a selection that is still visible. If it was
  // filtered out, reconnect to the nearest source event rather than clearing it.
  useEffect(() => {
    if (lastFilterRef.current === filter) return;
    lastFilterRef.current = filter;
    const target = reconnectSelection(model.matches, selectedIndex);
    if (target !== null && target !== selectedIndex) onSelect(target);
  }, [filter, model, onSelect, selectedIndex]);

  const focusMarker = (index: number) => {
    requestAnimationFrame(() => {
      scrollRef.current
        ?.querySelector<SVGElement>(`[data-marker-index="${index}"]`)
        ?.focus();
    });
  };

  const focusFilter = (id: TimelineFilter) => {
    requestAnimationFrame(() => {
      filterGroupRef.current
        ?.querySelector<HTMLButtonElement>(`[data-filter="${id}"]`)
        ?.focus();
    });
  };

  const handleFilterKey = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (!FILTER_KEYS.includes(event.key)) return;
    event.preventDefault();
    event.stopPropagation();
    const count = TIMELINE_FILTER_OPTIONS.length;
    const current = TIMELINE_FILTER_OPTIONS.findIndex((option) => option.id === filter);
    let next = current;
    if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
      next = (current - 1 + count) % count;
    } else if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
      next = (current + 1) % count;
    } else if (event.key === 'Home') {
      next = 0;
    } else if (event.key === 'End') {
      next = count - 1;
    }
    const option = TIMELINE_FILTER_OPTIONS[next];
    if (option.id !== filter) setFilter(option.id);
    focusFilter(option.id);
  };

  const handleMarkerKey = (
    event: ReactKeyboardEvent<SVGGElement>,
    index: number,
  ) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      event.stopPropagation();
      onOpen(index);
      return;
    }
    let target: number | null = null;
    if (event.key === 'ArrowLeft') target = stepMatch(model.matches, index, -1);
    else if (event.key === 'ArrowRight') target = stepMatch(model.matches, index, 1);
    else if (event.key === 'Home') target = model.matches[0] ?? null;
    else if (event.key === 'End') target = model.matches[model.matches.length - 1] ?? null;
    else return;
    event.preventDefault();
    event.stopPropagation();
    if (target === null) return;
    onSelect(target);
    focusMarker(target);
  };

  const previousMatch = stepMatch(model.matches, selectedIndex, -1);
  const nextMatch = stepMatch(model.matches, selectedIndex, 1);

  const handleNavKey = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    let target: number | null = null;
    if (event.key === 'ArrowLeft') target = previousMatch;
    else if (event.key === 'ArrowRight') target = nextMatch;
    else if (event.key === 'Home') target = model.matches[0] ?? null;
    else if (event.key === 'End') target = model.matches[model.matches.length - 1] ?? null;
    else return;
    // Keep arrow keys from reaching the app-wide round/event shortcuts.
    event.preventDefault();
    event.stopPropagation();
    if (target === null) return;
    onSelect(target);
    focusMarker(target);
  };

  const ally = (name: string | null | undefined) =>
    Boolean(name) && name !== player && model.team.get(name ?? '') === 'ally';

  const activeFilter =
    TIMELINE_FILTER_OPTIONS.find((option) => option.id === filter) ??
    TIMELINE_FILTER_OPTIONS[0];

  const emptyCopy = (() => {
    if (!player) {
      return {
        title: 'No player selected',
        body: 'Choose a decoded player to review their personal and teammate events.',
      };
    }
    if (filter === 'personal') {
      return {
        title: 'No personal events in this round',
        body: `${player} is not named as the actor or target of a decoded event here.`,
      };
    }
    if (filter === 'teammate') {
      return {
        title: 'No teammate eliminations in this round',
        body: 'The decoded kill feed connects no other player to this team in this round, or no elimination involved one. Unclassified players are never shown as teammates.',
      };
    }
    return {
      title: 'No objective events in this round',
      body: 'The decoder reported no plant or defuse events here.',
    };
  })();

  return (
    <section className="panel timeline-panel" aria-labelledby="timeline-heading">
      <header className="panel__head panel__head--spread">
        <div>
          <p className="eyebrow">Round flow</p>
          <h2 id="timeline-heading">
            <TimelineIcon className="heading-icon" /> Event-order timeline
          </h2>
        </div>
        <div className="timeline-readout">
          <span className="timeline-readout__label">Selected clock</span>
          <span className="timeline-readout__value">
            {selectedEvent ? clockLabel(selectedEvent.clock, selectedEvent.seconds) : '—'}
          </span>
          {selectedEvent && <ul className="replay-health-roster">{[...new Set([selectedEvent.actor, selectedEvent.target])].flatMap(name => {
            const health = name ? eventHealth?.(name) : null;
            return health ? [<li key={name}><span>{name}</span><HealthBar health={health} /></li>] : [];
          })}</ul>}
          {selectedEvent && selectedVisible === undefined && filter !== 'all' ? (
            <span className="timeline-readout__flag">outside this filter</span>
          ) : null}
        </div>
      </header>

      <p className="timeline-note">
        Positions are ordinal, not elapsed time. A ↻ marker shows a displayed countdown jump
        between the visible events; it does not identify a phase or side change.
      </p>

      {events.length === 0 ? (
        <EmptyNote icon={<TimelineIcon />} title="No events decoded for this round">
          The service returned no eliminations, plants, or defuses here. There is nothing to plot.
        </EmptyNote>
      ) : (
        <>
          <div className="timeline-controls">
            <div
              className="timeline-filters"
              role="radiogroup"
              aria-label="Timeline event filter"
              ref={filterGroupRef}
              onKeyDown={handleFilterKey}
            >
              {TIMELINE_FILTER_OPTIONS.map((option) => {
                const active = option.id === filter;
                return (
                  <button
                    key={option.id}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    tabIndex={active ? 0 : -1}
                    className={`timeline-filter${active ? ' is-active' : ''}`}
                    data-filter={option.id}
                    title={option.hint}
                    onClick={() => setFilter(option.id)}
                  >
                    {option.label}
                    <span className="timeline-filter__count">{model.counts[option.id]}</span>
                  </button>
                );
              })}
            </div>

            <div
              className="timeline-nav"
              role="group"
              aria-label="Navigate filtered events"
              onKeyDown={handleNavKey}
            >
              <button
                type="button"
                className="btn btn--ghost btn--icon"
                aria-label="Previous matching event"
                disabled={previousMatch === null}
                onClick={() => {
                  if (previousMatch !== null) onSelect(previousMatch);
                }}
              >
                <ChevronLeftIcon />
              </button>
              <span className="timeline-nav__count" aria-live="polite" aria-atomic="true">
                {model.matches.length} / {events.length}
              </span>
              <button
                type="button"
                className="btn btn--ghost btn--icon"
                aria-label="Next matching event"
                disabled={nextMatch === null}
                onClick={() => {
                  if (nextMatch !== null) onSelect(nextMatch);
                }}
              >
                <ChevronRightIcon />
              </button>
            </div>
          </div>

          <p className="timeline-filter-hint">{activeFilter.hint}</p>

          {model.matches.length === 0 ? (
            <EmptyNote icon={<TimelineIcon />} title={emptyCopy.title}>
              <p>{emptyCopy.body}</p>
              <button
                type="button"
                className="btn btn--ghost timeline-empty__action"
                onClick={() => {
                  setFilter('all');
                  focusMarker(selectedIndex ?? 0);
                }}
              >
                Show all events
              </button>
            </EmptyNote>
          ) : (
            <>
              <div className="timeline-scroll" ref={scrollRef}>
                <svg
                  className="timeline-svg"
                  width={layout.width}
                  height={HEIGHT}
                  viewBox={`0 0 ${layout.width} ${HEIGHT}`}
                  role="group"
                  aria-label="Filtered round events in decoded source order"
                >
                  <line
                    className="tl-baseline"
                    x1={layout.x(0) - 26}
                    y1={BASELINE}
                    x2={layout.x(model.matches.length - 1) + 26}
                    y2={BASELINE}
                  />

                  {model.matches.map((index, position) => {
                    if (position === 0 || !model.resetBefore.has(index)) return null;
                    const mid = (layout.x(position - 1) + layout.x(position)) / 2;
                    return (
                      <g
                        className="tl-reset"
                        key={`reset-${index}`}
                        transform={`translate(${mid}, 0)`}
                      >
                        <title>
                          Displayed countdown changed between the previous and this visible
                          event. This is a clock label, not a phase change.
                        </title>
                        <line x1="0" y1="44" x2="0" y2="142" />
                        <text x="0" y="34" textAnchor="middle">
                          ↻ clock reset
                        </text>
                      </g>
                    );
                  })}

                  {model.matches.map((index, position) => {
                    const event = events[index];
                    const link = links[index];
                    const tone = eventTone(event, player);
                    const family = eventFamily(event.kind);
                    const personal =
                      Boolean(link?.personal) || isInvolved(event, player);
                    const teammate = ally(event.actor) || ally(event.target);
                    const selected = selectedIndex === index;
                    const clock = clockLabel(event.clock, event.seconds);
                    const x = layout.x(position);
                    const label = `${clock} · ${kindLabel(event.kind)}${
                      event.actor ? ` · ${event.actor}` : ''
                    }${event.target ? ` → ${event.target}` : ''}${
                      personal ? ' · POV event' : teammate ? ' · teammate event' : ''
                    }`;

                    return (
                      <g
                        key={`${event.kind}-${index}`}
                        data-marker-index={index}
                        className={`tl-marker tl-marker--${tone} tl-marker--${family}${
                          personal ? ' is-personal' : ''
                        }${selected ? ' is-selected' : ''}`}
                        transform={`translate(${x}, ${BASELINE})`}
                        role="button"
                        tabIndex={0}
                        aria-pressed={selected}
                        aria-label={label}
                         onClick={() => onOpen(index)}
                        onKeyDown={(nativeEvent) => handleMarkerKey(nativeEvent, index)}
                      >
                        <title>{label}</title>
                        <circle className="tl-hit" r="19" />
                        {selected ? <circle className="tl-selected-ring" r="20" /> : null}
                        {personal ? <circle className="tl-pov-ring" r="16" /> : null}

                        {family === 'elimination' ? <circle className="tl-glyph" r="8.5" /> : null}
                        {family === 'plant' ? (
                          <polygon className="tl-glyph" points="0,-10 10,0 0,10 -10,0" />
                        ) : null}
                        {family === 'defuse' ? (
                          <rect
                            className="tl-glyph"
                            x="-7.5"
                            y="-7.5"
                            width="15"
                            height="15"
                            rx="2.5"
                          />
                        ) : null}
                        {family === 'other' ? <circle className="tl-glyph" r="5.5" /> : null}

                        {personal ? (
                          <text className="tl-you" y="-28" textAnchor="middle">
                            POV
                          </text>
                        ) : null}
                        <text
                          className={`tl-clock${personal ? ' tl-clock--personal' : ''}`}
                          y="38"
                          textAnchor="middle"
                        >
                          {clock}
                        </text>
                      </g>
                    );
                  })}
                </svg>
              </div>

              <div className="timeline-legend" aria-hidden="true">
                <span className="legend-item">
                  <span className="legend-dot legend-dot--kill" /> Your elimination
                </span>
                <span className="legend-item">
                  <span className="legend-dot legend-dot--death" /> Your death
                </span>
                <span className="legend-item">
                  <span className="legend-dot legend-dot--neutral" /> Other elimination
                </span>
                <span className="legend-item">
                  <span className="legend-diamond" /> Plant
                </span>
                <span className="legend-item">
                  <span className="legend-square" /> Defuse
                </span>
                <span className="legend-item">
                  <span className="legend-ring" /> POV event marker
                </span>
              </div>
            </>
          )}
        </>
      )}
    </section>
  );
}
