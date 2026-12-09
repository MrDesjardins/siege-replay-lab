import { useClock, type PlaybackClock } from './theater/clock';
import { activeReplayEvent, type EventContext, type ReplayEvent } from './theater/events';
import { offsetLabel } from './theater/placement';
import { POSITION_EVIDENCE_LABEL } from './theater/sample';
import type { Map3D, PlayableEngagement } from './types';

export function ReplayEvents({ clock, detail, events, selected, contexts, map, matchHref, roundHref, onSeek }: {
  clock: PlaybackClock; detail: PlayableEngagement; player: string | null; events: ReplayEvent[]; selected: string | null;
  contexts: Map<string, EventContext>; map: Map3D | null; matchHref: string; roundHref: string;
  onSeek: (event: ReplayEvent) => void;
}) {
  const { t } = useClock(clock);
  const { round } = detail.engagement;
  const { killT, contactT } = detail.window;
  const anchor = killT ?? contactT;
  const active = activeReplayEvent(events, selected, t);
  return <section className="aim-card aim-replay-events" aria-labelledby="aim-event-title">
    <header className="aim-card__head">
      <div><p className="eyebrow">Encounter window</p><h3 id="aim-event-title">Replay events</h3></div>
      <span className="aim-muted">{events.length} {events.length === 1 ? 'moment' : 'moments'}</span>
    </header>
    {events.length === 0 ? <p className="aim-muted">No timed events in this playback window.</p> : <ol className="aim-replay-events__list">
      {events.map((event) => {
        const context = contexts.get(event.id);
        return <li key={event.id}>
          <button type="button" className={`aim-replay-event aim-replay-event--${event.kind}${event.teamKill ? ' is-team-kill' : ''}`} aria-current={active?.id === event.id ? 'time' : undefined} onClick={() => onSeek(event)}>
            <span className="aim-replay-event__main"><strong>{event.label}</strong><time>{event.t.toFixed(3)} s</time></span>
            <span>{event.description || event.source}</span>
            {event.teamKill && <small className="aim-replay-event__flag">Team kill · both names share a validated roster team</small>}
            {event.description && <small>{event.source}</small>}
            {anchor !== null && <small>{offsetLabel(event.t - anchor)} from {killT !== null ? 'elimination' : 'contact'}</small>}
            {event.kind === 'kill' && <small>{context?.ghosts.length ? context.ghosts.map((g) => `${g.name}: ${map ? g.floor === null ? 'outside mapped bands' : map.floors[g.floor].name : `${g.position[2].toFixed(1)} m elevation`} (${POSITION_EVIDENCE_LABEL[g.positionEvidence]})`).join(' · ') : 'No paired positions drawn'}
              {context?.notes.length ? <>{context.ghosts.length ? '. ' : ''}{context.notes.join(' ')}</> : ''}</small>}
          </button>
        </li>;
      })}
    </ol>}
    <p className="aim-footnote">Times are elapsed since prep start. Event rings mark tracked feet; dashed connectors join paired positions. Team kills are labeled only when both names are in the stored roster on the same team; otherwise the feed wording stays generic. Visibility and health are unknown.</p>
    <nav className="aim-replay-events__nav" aria-label="Replay context">
      <a href={roundHref}>Open round {round}</a>
      <a href={matchHref}>Open match</a>
    </nav>
  </section>;
}
