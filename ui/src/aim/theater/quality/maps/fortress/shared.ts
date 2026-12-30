/**
 * Authoring helpers for the Fortress pack. Every coordinate is a pixel on that floor's own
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

export function box(x0: number, y0: number, x1: number, y1: number): Vec2[] {
  return [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
}

/** Which look of each shared kind suits this old fortified house; see props/common/spec.ts. */
const LOOK: Record<string, number> = {
  table: 0, roundTable: 0, chair: 0, stool: 1, bench: 0, bed: 2, nightstand: 0, wardrobe: 2, cabinet: 0,
  openShelving: 1, bookshelf: 2, crate: 0, crateStack: 0, barrel: 1, painting: 0, plant: 1, wallLamp: 1,
  displayCase: 0, poolTable: 0, armchair: 0, locker: 1, filingCabinet: 2, desk: 1,
};

export function item(id: string, room: string, kind: string, label: string, shape: Shape, height: number,
  confidence: Confidence, extra: Partial<PropRecord> = {}): PropRecord {
  const variant = LOOK[kind] ? { variant: LOOK[kind] } : {};
  return { id, room, kind, label, ...shape, height, heightFrom: 'estimate', confidence, mount: 'floor', ...variant, ...extra };
}

export const onWall = { mount: 'wall' } as const;

export type Side = Face;

/** A wall item `depth` px deep whose back is at (x, y) on the given wall, hanging `height` m up. */
export function hung(id: string, room: string, kind: string, label: string, wall: Side, x: number, y: number,
  width: number, height: number, confidence: Confidence = 'low', extra: Partial<PropRecord> = {}, depth = 1.2): PropRecord {
  const out: Record<Side, Vec2> = { N: [x, y + depth], S: [x, y - depth], W: [x + depth, y], E: [x - depth, y] };
  return item(id, room, kind, label, { from: [x, y], to: out[wall], width }, height, confidence, { ...onWall, ...extra });
}

export function textile(id: string, room: string, kind: TextileRecord['kind'], label: string, polygon: Vec2[],
  confidence: Confidence, color?: string, layer = 0): TextileRecord {
  return { id, room, kind, label, polygon, layer, confidence, ...(color ? { color } : {}) };
}

export function pool(x: number, y: number, color: string, intensity: number, radius: number): LightPool {
  return { at: [x, y], color, intensity, radius };
}
