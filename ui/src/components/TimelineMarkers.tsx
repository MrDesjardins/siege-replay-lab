import { useEffect, useMemo, useRef, useState } from 'react';
import type { TimelineMarker } from '../lib/nativeTracks';
import { clockLabel } from '../lib/nativeTracks';
import { PLANT_SECONDS } from '../lib/reviewModel';
import type { NativeEvent } from '../types';
import './TimelineMarkers.css';

/** Two timeline targets closer than this many CSS px become one list. */
const MIN_SEPARATION = 26;
const LIST_WIDTH = 248;

function markerName(marker: TimelineMarker): string {
  if (marker.type === 'plant') {
    return 'Plant';
  }
  if (marker.type === 'death') return marker.victim ? `${marker.victim} died` : 'Death';
  if (marker.type === 'locate') {
    return marker.victim ? `Located ${marker.victim}` : marker.killer ? `Locate event by ${marker.killer}` : 'Locate event';
  }
  if (marker.killer && marker.victim) return `${marker.killer} killed ${marker.victim}`;
  return 'Kill';
}

function markerClock(marker: TimelineMarker, plantT: number | null): string {
  return clockLabel(marker.t, plantT);
}

function markerLabel(marker: TimelineMarker): string {
  return `${markerName(marker)} · ${marker.estimated ? 'Estimated feed time, no verified time to seek' : marker.floor ?? 'Floor unavailable'}`;
}

interface Cluster {
  x: number;
  t: number;
  markers: TimelineMarker[];
}

export function TimelineMarkers({
  markers,
  duration,
  plantT,
  plantWindow = null,
  onSeek,
  label = 'Round event markers',
}: {
  markers: TimelineMarker[];
  duration: number;
  plantT: number | null;
  /** The derived [T−7 s, T] planting band; never observed evidence. */
  plantWindow?: { start: number; end: number } | null;
  onSeek: (t: number, event: NativeEvent) => void;
  label?: string;
}) {
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRefs = useRef<Map<number, HTMLButtonElement>>(new Map());
  const [width, setWidth] = useState(340);
  const [open, setOpen] = useState<number | null>(null);

  const closeList = (index: number | null) => {
    setOpen(null);
    // The list unmounts with the focused option, so return focus to the
    // cluster trigger instead of leaving it on <body>.
    if (index === null) return;
    requestAnimationFrame(() => triggerRefs.current.get(index)?.focus());
  };

  useEffect(() => {
    const node = rootRef.current;
    if (!node) return;
    const observer = new ResizeObserver((entries) => {
      const next = entries[0]?.contentRect.width;
      if (next && next > 0) setWidth(next);
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    setOpen(null);
  }, [markers.length, duration]);

  const clusters = useMemo<Cluster[]>(() => {
    const span = duration > 0 ? duration : 1;
    const sorted = [...markers].sort((a, b) => a.t - b.t);
    const out: Cluster[] = [];
    for (const marker of sorted) {
      const x = (marker.t / span) * width;
      const last = out[out.length - 1];
      if (last && Math.abs(x - last.x) < MIN_SEPARATION) {
        last.markers.push(marker);
        last.t = last.markers.reduce((sum, item) => sum + item.t, 0) / last.markers.length;
        last.x = (last.t / span) * width;
        continue;
      }
      out.push({ x, t: marker.t, markers: [marker] });
    }
    return out;
  }, [markers, duration, width]);

  if (markers.length === 0) return <div className="timeline-markers" ref={rootRef} />;

  return (
    <div className="timeline-markers" ref={rootRef} role="group" aria-label={label}>
      {plantWindow && duration > 0 ? (
        <div className="timeline-plant-window" aria-hidden="true"
          style={{
            left: `${Math.max(0, Math.min(100, (plantWindow.start / duration) * 100))}%`,
            width: `${Math.max(0, Math.min(100, ((plantWindow.end - plantWindow.start) / duration) * 100))}%`,
          }}
          title={`Planting… (inferred: ${PLANT_SECONDS} s plant assumed)`} />
      ) : null}
      {clusters.map((cluster, index) => {
        const clock = clockLabel(cluster.t, plantT);
        const count = cluster.markers.length;
        const single = count === 1 ? cluster.markers[0] : null;
        const isOpen = open === index;
        const left = Math.max(6, Math.min(width - LIST_WIDTH - 6, cluster.x - LIST_WIDTH / 2));
        return (
          <div key={`${cluster.t}-${index}`} className="timeline-markers__slot">
            <button
              type="button"
              ref={(node) => {
                if (node) triggerRefs.current.set(index, node);
                else triggerRefs.current.delete(index);
              }}
              className={`timeline-marker${single ? ` timeline-marker--${single.type}` : ' timeline-marker--cluster'}`}
              style={{ left: `${cluster.x}px` }}
              title={single
                ? `${clock} — ${markerLabel(single)}`
                : `${count} events near ${clock}. Open the list to choose one.`}
              aria-label={single
                ? `${clock}: ${markerLabel(single)}`
                : `${count} events near ${clock}. Open the list.`}
              aria-expanded={count > 1 ? isOpen : undefined}
              onClick={() => {
                if (single) {
                  onSeek(single.t, single.event);
                  return;
                }
                setOpen(isOpen ? null : index);
              }}
            >
              {count > 1 ? <span aria-hidden="true">{count}</span> : null}
            </button>
            {isOpen && count > 1 ? (
              <div
                className="timeline-markers__list"
                style={{ left: `${left}px` }}
                role="group"
                aria-label={`Events near ${clock}`}
                onKeyDown={(event) => {
                  if (event.key === 'Escape') {
                    event.stopPropagation();
                    closeList(open);
                  }
                }}
              >
                <p>{count} events near {clock}</p>
                {cluster.markers.map((marker, markerIndex) => (
                  <button
                    key={`${marker.type}-${marker.t}-${markerIndex}`}
                    type="button"
                    autoFocus={markerIndex === 0}
                    onClick={() => {
                      onSeek(marker.t, marker.event);
                      closeList(index);
                    }}
                  >
                    <span>{markerClock(marker, plantT)}</span>
                     <span>{markerLabel(marker)}</span>
                  </button>
                ))}
              </div>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}
