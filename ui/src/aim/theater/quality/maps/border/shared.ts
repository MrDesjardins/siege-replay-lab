/**
 * Authoring helpers for the Border pack. Every coordinate is a pixel on that floor's own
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

/** A box `depth` x `width` sheet pixels about (x, y), front turned `degrees` clockwise from east. */
export function turned(x: number, y: number, depth: number, width: number, degrees: number): Shape {
  const a = degrees * Math.PI / 180, dx = Math.cos(a) * depth / 2, dy = Math.sin(a) * depth / 2;
  const n = (v: number) => Math.round(v * 100) / 100;
  return { from: [n(x - dx), n(y - dy)], to: [n(x + dx), n(y + dy)], width };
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

/** A painted floor arrow from `tail` to `tip`, `width` pixels across the head. */
export function arrow(tail: Vec2, tip: Vec2, width = 14): Vec2[] {
  const dx = tip[0] - tail[0], dy = tip[1] - tail[1], run = Math.hypot(dx, dy) || 1;
  const ux = dx / run, uy = dy / run, shaft = width * .2, head = Math.min(run * .45, width * .7);
  const at = (along: number, across: number): Vec2 => [
    Math.round((tail[0] + ux * along - uy * across) * 10) / 10, Math.round((tail[1] + uy * along + ux * across) * 10) / 10];
  return [at(0, -shaft), at(run - head, -shaft), at(run - head, -width / 2), at(run, 0), at(run - head, width / 2),
    at(run - head, shaft), at(0, shaft)];
}
