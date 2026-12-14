import type { Map3DFloor, Vec2 } from '../../types';

export type Projector = (point: Vec2) => Vec2;

export function validOutline(outline: unknown): outline is Vec2[] {
  return Array.isArray(outline) && outline.length >= 3
    && outline.every(p => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite));
}

/** Project the same source pixels as BlueprintSlab; use its triangulation so edges also agree with rounded corners. */
export function sheetProjector(corners: Map3DFloor['imageCorners'], size: { width: number; height: number }): Projector | null {
  if (!validOutline(corners) || corners.length !== 4 || !(size.width > 0) || !(size.height > 0)) return null;
  const [tl, tr, br, bl] = corners;
  const cross = (tr[0] - tl[0]) * (bl[1] - tl[1]) - (tr[1] - tl[1]) * (bl[0] - tl[0]);
  if (Math.abs(cross) <= 1e-6) return null;
  return ([x, y]: Vec2): Vec2 => {
    const u = x / size.width, v = y / size.height;
    const w0 = Math.max(0, 1 - u - v), w2 = Math.max(0, u + v - 1);
    const w1 = u - w2, w3 = v - w2;
    return [w0 * tl[0] + w1 * tr[0] + w2 * br[0] + w3 * bl[0], w0 * tl[1] + w1 * tr[1] + w2 * br[1] + w3 * bl[1]];
  };
}
