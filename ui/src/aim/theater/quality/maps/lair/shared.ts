/**
 * Authoring helpers for the Lair pack. Every coordinate is a pixel on that floor's own
 * official sheet. Decoration only: nothing here is cover, sightline or collision evidence.
 */
import type { Vec2 } from '../../../../types';
import type { Confidence, FloorRegion, LightPool, PropRecord, Stain, TextileRecord, WallFinish, WallRegion, FloorFinish } from '../../pack.ts';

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

/** A traced box at an angle: centre, front direction in sheet axes, back-to-front length and width. */
export function angled(cx: number, cy: number, fx: number, fy: number, length: number, width: number): Shape {
  const n = Math.hypot(fx, fy), dx = fx / n * length / 2, dy = fy / n * length / 2;
  const round = (v: number) => Math.round(v * 100) / 100;
  return { from: [round(cx - dx), round(cy - dy)], to: [round(cx + dx), round(cy + dy)], width };
}

export function box(x0: number, y0: number, x1: number, y1: number): Vec2[] {
  return [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
}

export function item(id: string, room: string, kind: string, label: string, shape: Shape, height: number,
  confidence: Confidence, extra: Partial<PropRecord> = {}): PropRecord {
  return { id, room, kind, label, ...shape, height, heightFrom: 'estimate', confidence, mount: 'floor', ...extra };
}

export const onWall = { mount: 'wall' } as const;
export const hung = { mount: 'ceiling' } as const;

export function textile(id: string, room: string, kind: TextileRecord['kind'], label: string, polygon: Vec2[],
  confidence: Confidence, color?: string, layer = 0): TextileRecord {
  return { id, room, kind, label, polygon, layer, confidence, ...(color ? { color } : {}) };
}

export function pool(x: number, y: number, color: string, intensity: number, radius: number): LightPool {
  return { at: [x, y], color, intensity, radius };
}

export const stain = (x: number, y: number, rx: number, ry: number, strength: number): Stain =>
  ({ at: [x, y], radius: [rx, ry], strength });

export const WARM = '#ffd9a0', COOL = '#cfe2ff', WHITE = '#eef3ff', TEAL = '#35e0c8', RED = '#ff8a70';

export interface RoomSpec {
  outline: Vec2[];
  floor: [FloorFinish, string, number];
  wall: [WallFinish, string];
}

/** One entry per room keeps the outline, floor finish and wall finish together. */
export function roomSet(specs: Record<string, RoomSpec>) {
  const entries = Object.entries(specs);
  return {
    rooms: Object.fromEntries(entries.map(([id, r]) => [id, r.outline])),
    regions: entries.map(([room, { outline, floor: [finish, tint, grime] }]): FloorRegion =>
      ({ room, finish, tint, grime, polygon: outline })),
    walls: entries.map(([room, { wall: [finish, tint] }]): WallRegion => ({ room, finish, tint })),
  };
}
