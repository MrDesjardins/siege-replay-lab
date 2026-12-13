import { useRef } from 'react';
import { ChevronRightIcon } from './Icons';
import { OperatorIcon } from './OperatorIcon';
import { sideLabel, sideTone } from '../lib/format';
import './ReviewHeader.css';

export interface ReviewPlayerOption {
  name: string;
  /** URL value; Aim match pages use profile ids here. */
  value?: string;
  operator?: string | null;
  side?: string | null;
  /** Group heading; falls back to the side label. */
  team?: string | null;
  recording?: boolean;
  absent?: boolean;
}

/** The single "Review as" switch shared by Match Review and the Aim match page. */
export function PlayerSwitch({ options, value, onChange, label = 'Review as', disabled = false, compact = false }: {
  options: readonly ReviewPlayerOption[];
  value: string | null;
  onChange: (value: string, name: string) => void;
  label?: string;
  disabled?: boolean;
  compact?: boolean;
}) {
  const root = useRef<HTMLDetailsElement>(null);
  const current = options.find(option => (option.value ?? option.name) === value)
    ?? options.find(option => option.name === value) ?? null;
  const groups = new Map<string, ReviewPlayerOption[]>();
  for (const option of options) {
    const key = option.team ?? sideLabel(option.side);
    const bucket = groups.get(key) ?? [];
    bucket.push(option);
    groups.set(key, bucket);
  }
  const pick = (option: ReviewPlayerOption) => {
    onChange(option.value ?? option.name, option.name);
    if (root.current) root.current.open = false;
  };
  return (
    <details className={`player-switch${compact ? ' player-switch--compact' : ''}`} ref={root}>
      <summary className="player-switch__current" aria-label={`${label}: ${current?.name ?? 'no player selected'}`}>
        <span className="player-switch__label">{label}</span>
        {current ? <span className="player-switch__value">
          <OperatorIcon operator={current.operator} size={22} />
          <strong>{current.name}</strong>
          {current.side ? <span className={`side-dot side-dot--${sideTone(current.side)}`} aria-hidden="true" /> : null}
          <span className="player-switch__side">{sideLabel(current.side)}</span>
        </span> : <span className="player-switch__value player-switch__value--empty">Choose a player</span>}
        <ChevronRightIcon className="player-switch__caret" />
      </summary>
      <div className="player-switch__panel" role="listbox" aria-label="Choose review player">
        {options.length === 0 ? <p className="player-switch__empty">Decode a replay to load the roster.</p> : null}
        {[...groups.entries()].map(([team, entries]) => (
          <section className="player-switch__group" key={team}>
            <h3>{team}</h3>
            <ul>{entries.map(option => {
              const optionValue = option.value ?? option.name;
              const selected = optionValue === value;
              return <li key={optionValue}>
                <button type="button" role="option" aria-selected={selected}
                  className={`player-switch__option${selected ? ' is-selected' : ''}`}
                  disabled={disabled} onClick={() => pick(option)}>
                  <OperatorIcon operator={option.operator} size={26} />
                  <span className="player-switch__option-text">
                    <span>{option.name}</span>
                    <small>{option.operator ?? 'operator unknown'}{option.absent ? ' · absent this round' : ''}</small>
                  </span>
                  {option.recording ? <span className="tag tag--pov">REC</span> : null}
                </button>
              </li>;
            })}</ul>
          </section>
        ))}
      </div>
    </details>
  );
}
