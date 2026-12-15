/**
 * Room names and bomb spots printed on the floor, shared by the vector plans and
 * the 3D maps. Positions come from RainbowReplays' callout pages, fitted to each
 * official sheet (docs/research/ROOM_LABELS.md). Display only.
 */
import type { Map3D, Map3DFloor, Vec2 } from '../aim/types';
import { sheetProjector } from '../aim/theater/details/projection.ts';
import { BOMB_SPOTS, ROOM_LABELS } from './roomLabelData.ts';

export const ROOM_LABEL_CREDIT = { text: 'Room names: RainbowReplays', url: 'https://rainbowreplays.com/maps/' };

const SHEET = { width: 1600, height: 900 };
/** Approximate glyph advance of the bold label face, in text heights. */
const ADVANCE = .62;

export interface RoomLabel {
  text: string;
  /** Centre and text height in official-sheet pixels. */
  px: Vec2;
  pxSize: number;
  /** The same in map coordinates. */
  at: Vec2;
  size: number;
}

const key = (map: Map3D, floor: Map3DFloor) =>
  floor.image === `/blueprints/${map.map}-${floor.sheet}.jpg` ? `${map.map}:${floor.sheet}` : '';

const LABELLED = new Set(Object.keys(ROOM_LABELS).map(entry => entry.split(':')[0]));
export const hasRoomLabels = (slug: string | null | undefined) => Boolean(slug && LABELLED.has(slug));

export const labelWidth = (text: string, size: number) => text.length * size * ADVANCE;

/** Labels for one floor, largest first; a smaller one that would print over another moves up or down a line. */
export function roomLabels(map: Map3D, floor: Map3DFloor): RoomLabel[] {
  const project = sheetProjector(floor.imageCorners, SHEET);
  const rows = ROOM_LABELS[key(map, floor)];
  if (!project || !rows) return [];
  const [tl, tr] = floor.imageCorners!;
  const units = Math.hypot(tr[0] - tl[0], tr[1] - tl[1]) / SHEET.width;
  const placed: RoomLabel[] = [];
  for (const [name, u, v, size] of [...rows].sort((a, b) => b[3] - a[3])) {
    const text = name.toUpperCase();
    const clear = (y: number) => placed.every(p => Math.abs(p.px[1] - y) >= (p.pxSize + size) / 2
      || Math.abs(p.px[0] - u) >= (labelWidth(p.text, p.pxSize) + labelWidth(text, size)) / 2);
    const y = [0, .6, -.6, 1.2, -1.2, 1.8, -1.8].map(step => v + step * size).find(clear) ?? v;
    placed.push({ text, px: [u, y], pxSize: size, at: project([u, y]), size: size * units });
  }
  return placed;
}

/** "1F Control Room, 1F Storage" and "1F Controlroom · 1F Storage" name one site. */
function siteKey(site: string): string {
  return site.split(/[,·]/).map(part => part.toLowerCase().replace(/room/g, '').replace(/[^a-z0-9]/g, '')).sort().join('|');
}

/** Bomb spots on this floor for the round's decoded site; empty when the site is unknown or not listed. */
export function siteBombs(map: Map3D, floor: Map3DFloor, site: string | null | undefined): Vec2[] {
  const project = sheetProjector(floor.imageCorners, SHEET);
  if (!project || !site) return [];
  const wanted = siteKey(site);
  const row = BOMB_SPOTS[key(map, floor)]?.find(([name]) => siteKey(name) === wanted);
  return row ? (row.slice(1) as Vec2[]).map(project) : [];
}
