import { healthFill, healthText, type HealthReading } from '../lib/health';
import './HealthBar.css';

export function HealthBar({ health }: { health: HealthReading | null }) {
  const label = healthText(health);
  const fill = health ? healthFill(health) : 0;
  return <span className={`replay-health${health ? '' : ' is-unknown'}${health && fill <= 0.25 ? ' is-low' : ''}`}
    title={health ? `Last recorded ${label} · bar scale ${health.scale} HP · recorded at ${(health.countdownMs / 1000).toFixed(3)} s remaining` : 'HP unavailable at this replay moment'}>
    <span className="replay-health__track" aria-hidden="true"><i style={{ width: `${fill * 100}%` }} /></span>
    <span>{label}</span>
  </span>;
}
