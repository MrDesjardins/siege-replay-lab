import { resultTone, sideLabel, sideTone, resultLabel } from '../lib/format';
import { OperatorIcon } from './OperatorIcon';

export interface RoundView {
  index: number;
  number: number;
  site: string | null;
  side: string | null;
  operator: string | null;
  won: boolean | null;
  score: string | null;
  kills: number | null;
  deaths: number | null;
  reviewed: boolean;
}

export interface RoundRailProps {
  rounds: RoundView[];
  selectedIndex: number;
  reviewReady: boolean;
  onSelect: (index: number) => void;
}

export function RoundRail({ rounds, selectedIndex, reviewReady, onSelect }: RoundRailProps) {
  return (
    <section className="panel" aria-labelledby="rounds-heading">
      <header className="panel__head">
        <div>
          <p className="eyebrow">Navigation</p>
          <h2 id="rounds-heading">Rounds</h2>
        </div>
        <span className="count-chip">{rounds.length}</span>
      </header>

      {rounds.length === 0 ? (
        <p className="panel__muted">Rounds appear after a replay is decoded.</p>
      ) : (
        <ol className="round-list">
          {rounds.map((round) => {
            const active = round.index === selectedIndex;
            return (
              <li key={round.index}>
                <button
                  type="button"
                  className={`round-item round-item--${resultTone(round.won)}${active ? ' is-active' : ''}`}
                  onClick={() => onSelect(round.index)}
                  aria-pressed={active}
                  title={resultLabel(round.won)}
                >
                   <span className="operator-lockup"><span className="round-item__badge">R{round.number}</span>
                     <OperatorIcon operator={round.operator} size={23} /></span>
                  <span className="round-item__body">
                    <span className="round-item__site">{round.site || 'Site unknown'}</span>
                    <span className="round-item__meta">
                      {round.side || round.operator ? (
                        <>
                          <span className={`side-dot side-dot--${sideTone(round.side)}`} />
                          {sideLabel(round.side)}
                          {round.operator ? ` · ${round.operator}` : ''}
                          {round.reviewed && round.kills !== null && round.deaths !== null ? (
                            <span className="round-item__kd">
                              {round.kills}K · {round.deaths}D
                            </span>
                          ) : null}
                          {reviewReady && !round.reviewed ? (
                            <span className="round-item__absent">POV absent</span>
                          ) : null}
                        </>
                      ) : reviewReady ? (
                        'Round context unavailable'
                      ) : (
                        'Review loading…'
                      )}
                    </span>
                  </span>
                  <span className="round-item__tail">
                    <span className="round-item__result">
                      {resultLabel(round.won).replace('Round ', '')}
                    </span>
                    {round.score ? <span className="round-item__score">{round.score}</span> : null}
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
      )}

      <p className="panel__hint">
        Native playback: <kbd>Space</kbd> play/pause, <kbd>Left</kbd> <kbd>Right</kbd> scrub 1 s
        (<kbd>Shift</kbd> 5 s), <kbd>1</kbd>–<kbd>9</kbd> rounds, <kbd>F</kbd> cycle floor.
        Outside native playback, arrows change rounds and step events.
      </p>
    </section>
  );
}
