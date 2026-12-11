import { STANCE_GLYPH, stanceText, stanceTitle, type StanceReading } from '../lib/stance';
import './StanceGlyph.css';

export function StanceGlyph({ reading, label = true, className = '', timebase = 'elapsed' }: {
  reading: StanceReading | null | undefined;
  label?: boolean;
  className?: string;
  timebase?: 'elapsed' | 'raw_ticks';
}) {
  const key = reading?.stance ?? 'unknown';
  const source = reading?.source === 'annotation' ? 'annotation' : 'candidate';
  return (
    <span
      className={`stance-glyph stance-glyph--${key}${reading ? ` stance-glyph--${source}` : ''}${className ? ` ${className}` : ''}`}
      title={stanceTitle(reading, timebase)}
    >
      <span className="stance-glyph__mark" aria-hidden="true">{reading ? STANCE_GLYPH[reading.stance] : '\u003f'}</span>
      {label ? <span className="stance-glyph__text">{reading ? `${reading.label}${reading.held ? ' (held)' : ''}` : 'Stance unknown'}</span>
        : <span className="sr-only">{stanceText(reading)}</span>}
      {reading && label && <span className={`stance-glyph__source stance-glyph__${source}`}>{source}</span>}
    </span>
  );
}
