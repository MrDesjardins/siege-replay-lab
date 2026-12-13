import type { Map3D, Map3DFloor, Vec2 } from '../aim/types';
import type { NativeFloor } from '../types';

export function registeredReplayBands(map: Map3D | null | undefined): NativeFloor[] {
  if (!map || (map.registration.status !== 'fitted' && map.registration.status !== 'approximate')) return [];
  return map.floors.flatMap(({ name, zBand }) => zBand && zBand.every(Number.isFinite) && zBand[0] < zBand[1]
    ? [{ name, zMin: zBand[0], zMax: zBand[1] }] : []).sort((a, b) => b.zMin - a.zMin);
}

/** Bands a floor control offers: the registered map's when it has any, else the decoder's coarse bands. */
export function replayFloorBands(map: Map3D | null | undefined, decoded: readonly NativeFloor[] | null | undefined): NativeFloor[] {
  const registered = registeredReplayBands(map);
  return registered.length ? registered : [...(decoded ?? [])];
}

/** Pair a sheet only with its own registered band; heuristic bands never identify a sheet. */
export function registeredReplayFloor(map: Map3D | null | undefined, band: NativeFloor | undefined): Map3DFloor | null {
  if (!band || !registeredReplayBands(map).some(entry => entry.name === band.name && entry.zMin === band.zMin && entry.zMax === band.zMax)) return null;
  return map?.floors.find(floor => floor.name === band.name) ?? null;
}

/**
 * A map's official sheets share one image frame, so any sheet of a fitted or approximate map can
 * borrow its registered corners. Unregistered maps carry placeholder corners and return null.
 */
export function registeredSheetFloor(map: Map3D | null | undefined, sheet: number): Map3DFloor | null {
  if (!registeredReplayBands(map).length) return null;
  return map?.floors.find(floor => floor.sheet === sheet && floor.imageCorners?.length === 4) ?? null;
}

/** Canvas/SVG affine transform for a normalized sheet, including rotation or reflection. */
export function sheetTransform(corners: Map3DFloor['imageCorners'], project: (x: number, y: number) => Vec2):
  [number, number, number, number, number, number] | null {
  if (!corners || corners.length !== 4) return null;
  const [tl, tr, , bl] = corners.map(([x, y]) => project(x, y));
  const a = tr[0] - tl[0], b = tr[1] - tl[1], c = bl[0] - tl[0], d = bl[1] - tl[1];
  const result: [number, number, number, number, number, number] = [a, b, c, d, tl[0], tl[1]];
  return result.every(Number.isFinite) && Math.abs(a * d - b * c) > 1e-8 ? result : null;
}
