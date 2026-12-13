import type { AmmoDeathSummary } from '../types';

/**
 * The recorded counter is not a HUD value: the weapon owner is inferred from
 * prefix refs and the exact field (magazine vs. chamber) is not decoded.
 */
export const AMMO_INFERRED_NOTE =
  'Ammunition from the saved replay. Weapon owner is inferred from prefix refs; this is not a HUD reading.';

function rounds(count: number): string {
  return `${count} round${count === 1 ? '' : 's'}`;
}

/**
 * One compact neutral line for a death card. `you` selects the victim framing
 * ("You had N rounds left"); otherwise the killer framing is used. Unknown
 * sides return null rather than a guess. No shot or hit is implied by a
 * counter drop, and a drop can aggregate a burst.
 */
export function ammoFactsLine(ammo: AmmoDeathSummary | null | undefined, you: boolean): string | null {
  if (!ammo || !ammo.known) return null;
  if (you) {
    if (!ammo.victimKnown || ammo.victimMagAtDeath === null) return null;
    const parts = [`You had ${rounds(ammo.victimMagAtDeath)} left`];
    if (ammo.victimMidReload === true) parts.push('reloading');
    else if (ammo.victimMidReload === false) parts.push('not reloading');
    return parts.join(' · ');
  }
  if (!ammo.killerKnown) return null;
  const parts: string[] = [];
  if (ammo.killerRoundsBefore !== null && ammo.killerRoundsBefore > 0) {
    parts.push(`Killer fired ${rounds(ammo.killerRoundsBefore)} in 3 s`);
  }
  if (ammo.killerMagAtKill !== null) parts.push(`${ammo.killerMagAtKill} left`);
  if (ammo.killerReloadedAfter === true) parts.push('reloaded within 5 s');
  return parts.length ? parts.join(' · ') : null;
}
