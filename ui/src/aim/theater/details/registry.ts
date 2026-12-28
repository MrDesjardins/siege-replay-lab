import type { Map3DFloor, Vec2 } from '../../types';
import type { DetailSheet, FurnitureDetail, RailDetail, ReferenceDetail, SuppressDetail, FootprintDetail } from './types.ts';
import { furnished } from './data/furnished.ts';
import { floorDetails } from './data/floors.ts';
import { rooms } from './data/rooms.ts';
import { reviewed } from './data/reviewed.ts';
import { calypso } from './data/calypso.ts';
import { lair } from './data/lair.ts';
import { legends } from './data/legends.ts';
import { clutter } from './data/clutter.ts';
import { sheetProjector } from './projection.ts';

// A furniture pass can share a sheet with a printed-key mask.
const INDEX = new Map<string, DetailSheet>();
for (const sheet of [...calypso, ...lair, ...legends, ...clutter, ...reviewed, ...furnished, ...floorDetails, ...rooms]) {
  const key = sheet.map + ':' + sheet.sheet;
  const previous = INDEX.get(key);
  if (previous && (previous.image !== sheet.image || previous.floor !== sheet.floor ||
      previous.size[0] !== sheet.size[0] || previous.size[1] !== sheet.size[1])) {
    throw new Error('Conflicting blueprint detail sources for ' + key);
  }
  INDEX.set(key, previous ? { ...sheet, items: [...previous.items, ...sheet.items],
    references: [...previous.references, ...sheet.references] } : sheet);
}

export type DetailFloor = Pick<Map3DFloor, 'name' | 'sheet' | 'image' | 'imageCorners'>;

export function detailSheet(map: string, floor: DetailFloor | null | undefined): DetailSheet | null {
  if (!map || !floor || !Number.isFinite(floor.sheet)) return null;
  const sheet = INDEX.get(`${map}:${floor.sheet}`);
  return sheet && sheet.floor === floor.name && sheet.image === floor.image ? sheet : null;
}

export interface DetailContent {
  sheet: DetailSheet;
  references: ReferenceDetail[];
  furniture: FurnitureDetail[];
  rails: RailDetail[];
  suppress: SuppressDetail[];
  /** Reviewed replacement for the floor's footprint; null keeps the published one. */
  footprint: Vec2[] | null;
}

/** Project a sheet's traces into registered replay metres; null when the floor cannot be placed. */
export function detailContent(map: string, floor: DetailFloor | null | undefined): DetailContent | null {
  const sheet = detailSheet(map, floor);
  if (!sheet || !floor) return null;
  const project = sheetProjector(floor.imageCorners, { width: sheet.size[0], height: sheet.size[1] });
  if (!project) return null;
  const trace = (outline: Vec2[]): Vec2[] => outline.map(project);
  return {
    sheet,
    references: sheet.references.map(reference => ({ ...reference, outline: trace(reference.outline) })),
    furniture: sheet.items.filter((item): item is FurnitureDetail => item.kind === 'furniture')
      .map(item => ({ ...item, outline: trace(item.outline) })),
    rails: sheet.items.filter((item): item is RailDetail => item.kind === 'rail')
      .map(item => ({ ...item, path: trace(item.path) })),
    suppress: sheet.items.filter((item): item is SuppressDetail => item.kind === 'suppress')
      .map(item => ({ ...item, outline: trace(item.outline) })),
    footprint: sheet.items.filter((item): item is FootprintDetail => item.kind === 'footprint')
      .map(item => trace(item.outline))[0] ?? null,
  };
}
