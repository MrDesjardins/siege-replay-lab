import { HEATMAP_PHASES, type HeatmapSettings } from '../lib/heatmapCells';

/** Scope and phase pickers shared by the map legend and the Coaching rail. */
export function HeatmapControls({ settings, onChange, idPrefix }: {
  settings: HeatmapSettings;
  onChange: (next: HeatmapSettings) => void;
  idPrefix: string;
}) {
  return (
    <>
      <div className="heat-controls__group" role="group" aria-label="Heatmap: whose time">
        {([['player', 'Player'], ['team', 'Team']] as const).map(([scope, label]) => (
          <button key={scope} id={`${idPrefix}-scope-${scope}`} type="button" className="map-btn"
            aria-pressed={settings.scope === scope}
            onClick={() => onChange({ ...settings, scope })}>{label}</button>
        ))}
      </div>
      <div className="heat-controls__group" role="group" aria-label="Heatmap: round phase">
        {HEATMAP_PHASES.map(({ id, label }) => (
          <button key={id} id={`${idPrefix}-phase-${id}`} type="button" className="map-btn"
            aria-pressed={settings.phase === id}
            onClick={() => onChange({ ...settings, phase: id })}>{label}</button>
        ))}
      </div>
    </>
  );
}
