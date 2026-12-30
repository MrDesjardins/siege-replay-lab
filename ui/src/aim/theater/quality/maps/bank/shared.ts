/**
 * Authoring helpers for the Bank pack. Every coordinate is a pixel on that floor's own
 * official sheet. Decoration only: nothing here is cover, sightline or collision evidence.
 */
import type { Vec2 } from '../../../../types';
import type { Confidence, LightPool, PropRecord, TextileRecord } from '../../pack.ts';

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

/**
 * A run drawn along the line a-b (its width), `depth` pixels thick, whose front faces the
 * side of the line that `front` is on. For the pieces the sheet draws at an angle.
 */
export function along(a: Vec2, b: Vec2, depth: number, front: Vec2): Shape {
  const dx = b[0] - a[0], dy = b[1] - a[1], run = Math.hypot(dx, dy);
  const mid: Vec2 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const sign = (-dy * (front[0] - mid[0]) + dx * (front[1] - mid[1])) >= 0 ? 1 : -1;
  const n: Vec2 = [-dy / run * sign * depth / 2, dx / run * sign * depth / 2];
  return { from: [mid[0] - n[0], mid[1] - n[1]], to: [mid[0] + n[0], mid[1] + n[1]], width: run };
}

export function box(x0: number, y0: number, x1: number, y1: number): Vec2[] {
  return [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
}

export function item(id: string, room: string, kind: string, label: string, shape: Shape, height: number,
  confidence: Confidence, extra: Partial<PropRecord> = {}): PropRecord {
  return { id, room, kind, label, ...shape, height, heightFrom: 'estimate', confidence, mount: 'floor', ...extra };
}

export const onWall = { mount: 'wall' } as const;
/**
 * Pillars and columns the sheet cuts at wall height. The sheets are registered on wall tops, so
 * these pixels are already true and must not get floorScale.
 */
export const cutShape = { unscaled: true } as const;
export const hung = { mount: 'ceiling' } as const;

export function textile(id: string, room: string, kind: TextileRecord['kind'], label: string, polygon: Vec2[],
  confidence: Confidence, color?: string, layer = 0): TextileRecord {
  return { id, room, kind, label, polygon, layer, confidence, ...(color ? { color } : {}) };
}

export function pool(x: number, y: number, color: string, intensity: number, radius: number): LightPool {
  return { at: [x, y], color, intensity, radius };
}
