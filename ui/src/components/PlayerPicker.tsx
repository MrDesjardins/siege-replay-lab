import type { RoundPlayer } from '../types';
import { operatorLabel, sideLabel, sideTone } from '../lib/format';
import { CheckIcon, UsersIcon } from './Icons';
import { SkeletonLines } from './Feedback';

export interface PlayerPickerProps {
  players: string[];
  roundPlayers: RoundPlayer[];
  player: string | null;
  recordingPlayer: string | null;
  loading: boolean;
  onPick: (player: string) => void;
}

function initials(name: string): string {
  const cleaned = name.replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  if (!cleaned) return '?';
  const parts = cleaned.split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export function PlayerPicker({
  players,
  roundPlayers,
  player,
  recordingPlayer,
  loading,
  onPick,
}: PlayerPickerProps) {
  const meta = new Map(roundPlayers.map((entry) => [entry.name, entry]));
  const groups = new Map<string, string[]>();
  for (const name of players) {
    const side = sideLabel(meta.get(name)?.side);
    const bucket = groups.get(side) ?? [];
    bucket.push(name);
    groups.set(side, bucket);
  }
  const orderedSides = [...groups.keys()].sort((a, b) => {
    const rank = (side: string) => (side === 'Defense' ? 0 : side === 'Attack' ? 1 : 2);
    return rank(a) - rank(b);
  });

  return (
    <section className="panel" aria-labelledby="roster-heading">
      <header className="panel__head">
        <div>
          <p className="eyebrow">Point of view</p>
          <h2 id="roster-heading">Roster</h2>
        </div>
        <div className="panel__head-actions">
          {loading ? (
            <span className="loading-chip" title="Loading player review">
              <span className="spinner" aria-hidden="true" />
              Review
            </span>
          ) : null}
          <span className="count-chip">{players.length}</span>
        </div>
      </header>

      {players.length === 0 && loading ? (
        <SkeletonLines count={5} />
      ) : players.length === 0 ? (
        <p className="panel__muted">Decode a replay to load the ten-player roster.</p>
      ) : (
        <>
          <p className="panel__hint">
            Pick any decoded player. The review and timeline follow their perspective for the
            selected round.
          </p>
          <div className="roster-groups">
            {orderedSides.map((side) => (
              <div className="roster-group" key={side}>
                <div className="roster-group__head">
                  <span className={`side-dot side-dot--${sideTone(side)}`} />
                  <span>{side}</span>
                  <span className="roster-group__count">{groups.get(side)?.length ?? 0}</span>
                </div>
                <ul>
                  {groups.get(side)?.map((name) => {
                    const entry = meta.get(name);
                    const current = name === player;
                    return (
                      <li key={name}>
                        <button
                          type="button"
                          className={`roster-player${current ? ' is-current' : ''}`}
                          onClick={() => onPick(name)}
                          aria-pressed={current}
                          title={`${name} · ${operatorLabel(entry?.operator)}`}
                        >
                          <span className="roster-player__avatar">{initials(name)}</span>
                          <span className="roster-player__body">
                            <span className="roster-player__name">{name}</span>
                            <span className="roster-player__op">
                              {operatorLabel(entry?.operator)}
                            </span>
                          </span>
                          {name === recordingPlayer ? (
                            <span className="tag tag--pov">REC</span>
                          ) : null}
                          {current ? <CheckIcon className="roster-player__check" /> : null}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
          </div>
          {players.length < 10 ? (
            <p className="panel__hint panel__hint--warn">
              <UsersIcon className="inline-icon" /> Only {players.length} players decoded for this
              selection. Review still covers every player the service reports.
            </p>
          ) : null}
        </>
      )}
    </section>
  );
}
