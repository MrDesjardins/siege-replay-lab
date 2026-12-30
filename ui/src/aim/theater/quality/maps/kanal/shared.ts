/**
 * Authoring helpers for the Kanal pack. Every coordinate is a pixel on that floor's own
 * official sheet. Decoration only: nothing here is cover, sightline or collision evidence.
 */
import type { Vec2 } from '../../../../types';
import type { Confidence, FloorRegion, FloorFinish, LightPool, PropRecord, TextileRecord, WallFinish, WallRegion } from '../../pack.ts';

export type Face = 'N' | 'S' | 'E' | 'W';
export type Shape = Pick<PropRecord, 'from' | 'to' | 'width'>;

/** An axis-aligned traced box whose front faces `face` (sheet up = N). */
export function facing(x0: number, y0: number, x1: number, y1: number, face: Face): Shape {
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  if (face === 'E') return { from: [x0, cy], to: [x1, cy], width: y1 - y0 };
  if (face === 'W') return { from: [x1, cy], to: [x0, cy], width: y1 - y0 };
  if (face === 'S') return { from: [cx, y0], to: [cx, y1], width: x1 - x0 };
  return { from: [cx, y1], to: [cx, y0], width: x1 - x0 };
}

export function box(x0: number, y0: number, x1: number, y1: number): Vec2[] {
  return [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
}

export function item(id: string, room: string, kind: string, label: string, shape: Shape, height: number,
  confidence: Confidence, extra: Partial<PropRecord> = {}): PropRecord {
  return { id, room, kind, label, ...shape, height, heightFrom: 'estimate', confidence, mount: 'floor', ...extra };
}

export const onWall = { mount: 'wall' } as const;

export function textile(id: string, room: string, kind: TextileRecord['kind'], label: string, polygon: Vec2[],
  confidence: Confidence, color?: string, layer = 0): TextileRecord {
  return { id, room, kind, label, polygon, layer, confidence, ...(color ? { color } : {}) };
}

export function pool(x: number, y: number, color: string, intensity: number, radius: number): LightPool {
  return { at: [x, y], color, intensity, radius };
}

/** One row per room: outline, floor finish and wall finish. */
export interface Room { outline: Vec2[]; floor: [FloorFinish, number, string]; wall: [WallFinish, string] }

export function rooms(table: Record<string, Room>): { rooms: Record<string, Vec2[]>; regions: FloorRegion[]; walls: WallRegion[] } {
  const entries = Object.entries(table);
  return {
    rooms: Object.fromEntries(entries.map(([id, room]) => [id, room.outline])),
    regions: entries.map(([id, { outline, floor: [finish, grime, tint] }]) => ({ room: id, finish, grime, tint, polygon: outline })),
    walls: entries.map(([id, { wall: [finish, tint] }]) => ({ room: id, finish, tint })),
  };
}

export const COOL = '#e4efff', WARM = '#ffd9a8', PALE = '#fff2dc';
