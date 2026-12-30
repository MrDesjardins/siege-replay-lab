/**
 * Helpers for the Nighthaven Labs floor files. Coordinates are sheet pixels on that
 * floor's own 1600x900 sheet; heights are metres and are estimates unless noted.
 * Sheet scale differs per floor (0.145, 0.136 and 0.127 m per pixel on B, 1F, 2F).
 */
import type { Vec2 } from '../../../../types';
import type { FloorRegion, PropRecord, TextileRecord, WallFinish, WallRegion } from '../../pack.ts';

type Face = 'N' | 'S' | 'E' | 'W';
type Box = [number, number, number, number];

/** An axis-aligned traced box whose front faces `face` (sheet up = N). */
export function facing([x0, y0, x1, y1]: Box, face: Face): Pick<PropRecord, 'from' | 'to' | 'width'> {
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  if (face === 'E') return { from: [x0, cy], to: [x1, cy], width: y1 - y0 };
  if (face === 'W') return { from: [x1, cy], to: [x0, cy], width: y1 - y0 };
  if (face === 'S') return { from: [cx, y0], to: [cx, y1], width: x1 - x0 };
  return { from: [cx, y1], to: [cx, y0], width: x1 - x0 };
}

export function item(id: string, room: string, kind: string, label: string, box: Box, face: Face, height: number,
  confidence: PropRecord['confidence'], extra: Partial<PropRecord> = {}): PropRecord {
  return { id, room, kind, label, ...facing(box, face), height, heightFrom: 'estimate', confidence, mount: 'floor', ...extra };
}

export const wall = { mount: 'wall' } as const;
export const ceiling = { mount: 'ceiling' } as const;

export const rect = (x0: number, y0: number, x1: number, y1: number): Vec2[] => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];

export function textile(id: string, room: string, kind: TextileRecord['kind'], label: string, polygon: Vec2[],
  confidence: TextileRecord['confidence'], color?: string, layer = 0): TextileRecord {
  return { id, room, kind, label, polygon, layer, confidence, ...(color ? { color } : {}) };
}

export function region(room: string, polygon: Vec2[], finish: FloorRegion['finish'], grime: number, tint?: string): FloorRegion {
  return { room, polygon, finish, grime, ...(tint ? { tint } : {}) };
}

export const walls = (finish: WallFinish, tint: string, ...rooms: string[]): WallRegion[] =>
  rooms.map(room => ({ room, finish, tint }));

export const source = (floor: string, sheet: number, sha256: string) => ({
  floor, sheet, image: `/blueprints/nighthaven-${sheet}.jpg`, size: [1600, 900] as [number, number], sha256,
});

/*
 * The floor files keep drawn sheet pixels. The plan is registered on wall tops, so the
 * floor files set `floorScale` (fitted to the saved tracks) and the shared
 * `arrangeFloor` in ../../placement.ts moves floor items outward when drawing.
 */
