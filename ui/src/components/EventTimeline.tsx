import { useEffect, useMemo, useRef, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import type { DecodeEvent } from '../types';
import { clockLabel, kindLabel } from '../lib/format';
import { eventFamily, eventTone, type EventLink } from '../lib/replay';
import { TimelineIcon } from './Icons';
import { EmptyNote } from './Feedback';

export interface EventTimelineProps {
  events: DecodeEvent[];
  links: EventLink[];
  resets: Set<number>;
  selectedIndex: number | null;
  player: string | null;
  onSelect: (index: number) => void;
}

const MIN_WIDTH = 760;
const HEIGHT = 172;
const BASELINE = 94;
const PAD = 56;

export function EventTimeline({
  events,
  links,
  resets,
  selectedIndex,
  player,
  onSelect,
}: EventTimelineProps) {
  const scrollRef = useRef<HTMLDivElement>(null);

  const layout = useMemo(() => {
    const count = events.length;
    const spacing = count <= 1 ? 0 : Math.max(70, Math.min(124, 880 / (count - 1)));
    const width = Math.max(MIN_WIDTH, PAD * 2 + spacing * Math.max(0, count - 1));
    return {
      count,
      spacing,
      width,
      x: (index: number) => PAD + index * spacing,
    };
  }, [events.length]);

  useEffect(() => {
    if (selectedIndex === null || !scrollRef.current) return;
    const x = layout.x(selectedIndex);
    const container = scrollRef.current;
    const target = x - container.clientWidth / 2;
    container.scrollTo({ left: Math.max(0, target), behavior: 'smooth' });
  }, [selectedIndex, layout]);

  const selectedEvent = selectedIndex !== null ? events[selectedIndex] : undefined;

  const handleKey = (event: ReactKeyboardEvent<SVGGElement>, index: number) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      onSelect(index);
      return;
    }
    const delta = event.key === 'ArrowLeft' ? -1 : event.key === 'ArrowRight' ? 1 : 0;
    if (delta === 0) return;
    event.preventDefault();
    event.stopPropagation();
    const next = Math.min(events.length - 1, Math.max(0, index + delta));
    onSelect(next);
    requestAnimationFrame(() => {
      const target = scrollRef.current?.querySelector<SVGElement>(
        `[data-marker-index="${next}"]`,
      );
      target?.focus();
    });
  };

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
        </div>
      </header>

      <p className="timeline-note">
        Positions are ordinal, not elapsed time. Countdowns can reset at a plant, so clock labels
        are never treated as a monotonic axis.
      </p>

      {events.length === 0 ? (
        <EmptyNote icon={<TimelineIcon />} title="No events decoded for this round">
          The service returned no eliminations, plants, or defuses here. There is nothing to plot.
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
              aria-label="Round events in decoded source order"
            >
              <line
                className="tl-baseline"
                x1={PAD - 26}
                y1={BASELINE}
                x2={layout.x(events.length - 1) + 26}
                y2={BASELINE}
              />

              {Array.from(resets).map((index) => {
                if (index <= 0 || index >= events.length) return null;
                const mid = (layout.x(index - 1) + layout.x(index)) / 2;
                return (
                  <g className="tl-reset" key={`reset-${index}`} transform={`translate(${mid}, 0)`}>
                    <line x1="0" y1="44" x2="0" y2="142" />
                    <text x="0" y="34" textAnchor="middle">
                      ↻ clock reset
                    </text>
                  </g>
                );
              })}

              {events.map((event, index) => {
                const tone = eventTone(event, player);
                const family = eventFamily(event.kind);
                const link = links[index];
                const personal = Boolean(link?.personal);
                const selected = selectedIndex === index;
                const clock = clockLabel(event.clock, event.seconds);
                const x = layout.x(index);
                const label = `${clock} · ${kindLabel(event.kind)}${
                  event.actor ? ` · ${event.actor}` : ''
                }${event.target ? ` → ${event.target}` : ''}${personal ? ' · POV event' : ''}`;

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
                    onClick={() => onSelect(index)}
                    onKeyDown={(nativeEvent) => handleKey(nativeEvent, index)}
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
                      <rect className="tl-glyph" x="-7.5" y="-7.5" width="15" height="15" rx="2.5" />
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
    </section>
  );
}
