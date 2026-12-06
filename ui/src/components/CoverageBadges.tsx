import type { Coverage } from '../types';

export function CoverageBadges({
  coverage,
  compact = false,
}: {
  coverage: Coverage | null;
  compact?: boolean;
}) {
  return (
    <div className={`coverage-badges${compact ? ' coverage-badges--compact' : ''}`}>
      <span
        className={`coverage-chip coverage-chip--${coverage?.positions ? 'on' : 'off'}`}
        title={
          coverage?.positions
            ? 'The decode reports validated position coverage for this replay.'
            : 'No validated player positions were decoded. Locations stay hidden.'
        }
      >
        <span className="coverage-chip__dot" />
        Positions {coverage?.positions ? 'verified' : 'unavailable'}
      </span>
      <span
        className={`coverage-chip coverage-chip--${coverage?.visibility ? 'on' : 'off'}`}
        title={
          coverage?.visibility
            ? 'The decode reports independently verified visibility data.'
            : 'No verified line-of-sight or visibility channel is available.'
        }
      >
        <span className="coverage-chip__dot" />
        Visibility {coverage?.visibility ? 'verified' : 'not recorded'}
      </span>
    </div>
  );
}
