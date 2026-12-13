import type { AmmoDeathSummary } from '../types';

/**
 * The recorded counter is not a HUD value: the weapon owner is inferred from
 * prefix refs and the exact field (magazine vs. chamber) is not decoded.
 */
export const AMMO_INFERRED_NOTE =
  'Ammunition from the saved replay. Weapon owner is inferred from prefix refs; this is not a HUD reading.';

/**
 * One compact neutral line for a death card. `you` selects the victim framing;
 * otherwise the killer framing is used. The subject is always named and the
 * inferred-owner qualifier is visible without hovering. Unknown stays unknown;
 * a counter drop never implies a shot, a hit, or that a reload was absent.
 */
export function ammoFactsLine(ammo: AmmoDeathSummary | null | undefined, you: boolean): string | null {
  if (!ammo) return null;
  if (you) {
    // A fully unknown personal death still names the subject.
    if (!ammo.known || !ammo.victimKnown || ammo.victimMagAtDeath === null) {
      const reason = ammo.victimReason ?? ammo.reason;
      return `Your counter at death unknown${reason ? ` (${reason})` : ' (inferred owner)'}`;
    }
    const parts = [`Your counter at death: ${ammo.victimMagAtDeath} (inferred owner)`];
    parts.push(ammo.victimMidReload === true ? 'possible reload or pickup' : 'reload or pickup unknown');
    return parts.join(' · ');
  }
  if (!ammo.known) {
    return `Counter at death unknown${ammo.reason ? ` (${ammo.reason})` : ''}`;
  }
  if (!ammo.killerKnown) {
    return `Killer's counter unknown${ammo.killerReason ? ` (${ammo.killerReason})` : ''}`;
  }
  const parts: string[] = [];
  if (ammo.killerRoundsBefore !== null && ammo.killerRoundsBefore > 0) {
    parts.push(`Killer's counter dropped by ${ammo.killerRoundsBefore} in the 3 s before`);
  }
  if (ammo.killerMagAtKill !== null) {
    parts.push(parts.length ? `${ammo.killerMagAtKill} left` : `Killer's counter at kill: ${ammo.killerMagAtKill} left`);
  }
  if (ammo.killerReloadedAfter === true) parts.push('possible reload or pickup within 5 s');
  else if (ammo.killerReloadedAfter === null) parts.push('reload or pickup after the kill unknown');
  if (!parts.length) return null;
  return `${parts.join(' · ')} (inferred owner)`;
}
