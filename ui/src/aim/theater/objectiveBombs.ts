/**
 * Bombs a round's defenders can use as cover. Only positions someone has pointed out in the game
 * are listed; the printed diamond on the official sheet is a label and can sit metres away.
 */
import { matchObjectiveSite } from '../../lib/blueprintGlyphs.ts';

export interface ObjectiveBomb {
  /** The objective glyph id this bomb belongs to. */
  id: string;
  floor: string;
  /** Centre on the 1600x900 sheet. */
  at: [number, number];
  /** Metres: east-west, north-south and height. All three are estimates. */
  size: [number, number, number];
}

const BOMBS: Record<string, readonly ObjectiveBomb[]> = {
  nighthaven: [{ id: '2F Command Center', floor: '2F', at: [868, 449.5], size: [1, .6, 1.1] }],
};

export function objectiveBombs(map: string, floor: string, site: string | null | undefined): ObjectiveBomb[] {
  const active = matchObjectiveSite(site)?.glyphIds;
  if (!active) return [];
  return (BOMBS[map] ?? []).filter(bomb => bomb.floor === floor && active.includes(bomb.id));
}

/** Describe only cases drawn on the dressed floor. Unknown sites get no inferred positions. */
export function bombCoverageLabel(map: string, floor: string, site: string | null | undefined): string | null {
  if (!site?.trim()) return 'Site unknown · bombs omitted';
  const count = objectiveBombs(map, floor, site).length;
  if (count === 0) return 'Bomb cover not shown';
  return count === 1 ? '1 of 2 bombs shown · estimated' : null;
}
