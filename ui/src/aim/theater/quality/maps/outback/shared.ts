/**
 * Authoring helpers for the Outback pack. Every coordinate is a pixel on that floor's own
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

/** A round or stadium-shaped outline inscribed in the box, long ends rounded. */
export function oval(x0: number, y0: number, x1: number, y1: number, steps = 8): Vec2[] {
  const r = Math.min(x1 - x0, y1 - y0) / 2, tall = y1 - y0 >= x1 - x0;
  const out: Vec2[] = [];
  for (const [end, from] of [[0, 180], [1, 0]] as const) {
    const cx = tall ? (x0 + x1) / 2 : end ? x1 - r : x0 + r;
    const cy = tall ? (end ? y1 - r : y0 + r) : (y0 + y1) / 2;
    for (let i = 0; i <= steps; i++) {
      const a = (from + i * 180 / steps + (tall ? 0 : 90)) * Math.PI / 180;
      out.push([Math.round((cx + Math.cos(a) * r) * 10) / 10, Math.round((cy + Math.sin(a) * r) * 10) / 10]);
    }
  }
  return out;
}

/** Which look of each shared kind suits this roadhouse; see props/common/spec.ts. */
const LOOK: Record<string, number> = {
  kitchenCounter: 2, openShelving: 0, chair: 0, stool: 1, bench: 0, barrel: 2, toolChest: 0, cabinet: 1, crate: 0,
  workbench: 1, plant: 3, sofa: 0, desk: 0, filingCabinet: 2, painting: 3, wallLamp: 1,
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
