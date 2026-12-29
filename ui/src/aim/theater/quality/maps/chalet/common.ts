/** Record helpers for the 1F and 2F data files. Every coordinate is a pixel of that floor's sheet. */
import type { Vec2 } from '../../../../types';
import type { Confidence, FloorRegion, LightPool, PropRecord, TextileRecord } from '../../pack.ts';

type Face = 'N' | 'S' | 'E' | 'W';
type Shape = Pick<PropRecord, 'from' | 'to' | 'width'>;

/** An axis-aligned traced box whose front faces `face` (sheet up = N). */
export function facing(x0: number, y0: number, x1: number, y1: number, face: Face): Shape {
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  if (face === 'E') return { from: [x0, cy], to: [x1, cy], width: y1 - y0 };
  if (face === 'W') return { from: [x1, cy], to: [x0, cy], width: y1 - y0 };
  if (face === 'S') return { from: [cx, y0], to: [cx, y1], width: x1 - x0 };
  return { from: [cx, y1], to: [cx, y0], width: x1 - x0 };
}

/** A tilted outline: centre, front direction on the sheet (y down), depth and width in pixels. */
export function tilted(cx: number, cy: number, dx: number, dy: number, depth: number, width: number): Shape {
  const run = Math.hypot(dx, dy), ux = dx / run * depth / 2, uy = dy / run * depth / 2;
  const round = (v: number) => Math.round(v * 10) / 10;
  return { from: [round(cx - ux), round(cy - uy)], to: [round(cx + ux), round(cy + uy)], width };
}

export const box = (x0: number, y0: number, x1: number, y1: number): Vec2[] => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];

export function records<R extends string>(height: 'estimate' | 'tracks' = 'estimate') {
  return {
    item: (id: string, room: R, kind: string, label: string, shape: Shape, h: number, confidence: Confidence,
      extra: Partial<PropRecord> = {}): PropRecord =>
      ({ id, room, kind, label, ...shape, height: h, heightFrom: height, confidence, mount: 'floor', ...extra }),
    textile: (id: string, room: R, kind: TextileRecord['kind'], label: string, polygon: Vec2[], color?: string,
      confidence: Confidence = 'traced'): TextileRecord => ({ id, room, kind, label, polygon, layer: 0, confidence, color }),
  };
}

export const onWall = { mount: 'wall' } as const;

export const region = (room: string, finish: FloorRegion['finish'], grime: number, tint: string, polygon: Vec2[]): FloorRegion =>
  ({ room, finish, grime, tint, polygon });

export const pool = (x: number, y: number, color: string, intensity: number, radius: number): LightPool =>
  ({ at: [x, y], color, intensity, radius });
