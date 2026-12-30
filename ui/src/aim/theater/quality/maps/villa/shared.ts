/**
 * Authoring helpers for the Villa pack. Every coordinate is a pixel on that floor's own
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

/** Which look of each shared kind suits this old Italian house; see props/common/spec.ts. */
const LOOK: Record<string, number> = {
  table: 2, roundTable: 0, coffeeTable: 0, chair: 2, sofa: 1, armchair: 1, cabinet: 0, dresser: 2, bookshelf: 2,
  wardrobe: 2, bed: 0, nightstand: 2, fireplace: 0, piano: 2, poolTable: 0, barrel: 1, crate: 0, crateStack: 0,
  openShelving: 1, floorLamp: 2, tableLamp: 0, wallLamp: 0, painting: 0, plant: 2, displayCase: 0,
};

export function item(id: string, room: string, kind: string, label: string, shape: Shape, height: number,
  confidence: Confidence, extra: Partial<PropRecord> = {}): PropRecord {
  const variant = LOOK[kind] ? { variant: LOOK[kind] } : {};
  return { id, room, kind, label, ...shape, height, heightFrom: 'estimate', confidence, mount: 'floor', ...variant, ...extra };
}

export const onWall = { mount: 'wall' } as const;

export function textile(id: string, room: string, kind: TextileRecord['kind'], label: string, polygon: Vec2[],
  confidence: Confidence, color?: string, layer = 0): TextileRecord {
  return { id, room, kind, label, polygon, layer, confidence, ...(color ? { color } : {}) };
}

export function pool(x: number, y: number, color: string, intensity: number, radius: number): LightPool {
  return { at: [x, y], color, intensity, radius };
}
