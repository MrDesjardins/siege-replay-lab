import { gadgetIcon, HELD_OPACITY, ICON_BG, ICON_INK, ICON_SIZE } from '../lib/gadgetIcons';

export function GadgetIcon({ label, held = false, size = ICON_SIZE }: {
  label: string; held?: boolean; size?: number;
}) {
  return <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true"
    stroke={ICON_INK} opacity={held ? HELD_OPACITY : 1}>
    <circle cx={12} cy={12} r={11} fill={ICON_BG} strokeWidth={1.25} strokeDasharray={held ? '3 2' : undefined} />
    <path d={gadgetIcon(label).path} fill="none" strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" />
  </svg>;
}
