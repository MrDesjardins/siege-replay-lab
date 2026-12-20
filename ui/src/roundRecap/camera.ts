// Pure framing rules for the Team Recap orthographic camera. The stage hands
// each framing to camera-controls, which eases the camera there.
import type { Map3D } from '../aim/types';
import type { NativeFloor } from '../types';
import { recapFloor, type RecapPose } from './model.ts';

export type Vec3 = readonly [number, number, number];
export interface CameraView { center: [number, number, number]; height: number }

/** Smallest framed view height in meters. Tighter frames lose the surrounding room. */
export const MIN_FOCUS_HEIGHT = 22;
/** Meters of context added around the framed players. */
export const FOCUS_PADDING = 12;

/** Project the building once in the default orbit's horizontal and depth axes.
 * Expand to include visible outdoor players only while they are on this floor. */
export function floorOverviews(map: Map3D | null, floors: NativeFloor[], yaw: number, pitch: number) {
  const c = Math.cos(yaw), s = Math.sin(yaw);
  type Bounds = { left: number; right: number; near: number; far: number; z: number };
  const bounds = new Map<string, Bounds>();
  function add(box: Bounds, x: number, y: number) {
    const across = -s * x + c * y, depth = c * x + s * y;
    box.left = Math.min(box.left, across);
    box.right = Math.max(box.right, across);
    box.far = Math.min(box.far, depth);
    box.near = Math.max(box.near, depth);
  }
  for (const level of map?.floors ?? []) {
    if (level.name === 'Roof' || !level.walls.length || !floors.some(f => f.name === level.name)) continue;
    const box = { left: Infinity, right: -Infinity, near: -Infinity, far: Infinity, z: level.zBase };
    for (const [x, y] of level.footprint) add(box, x, y);
    for (const { a, b } of [...level.walls, ...(level.windows ?? [])]) {
      add(box, ...a);
      add(box, ...b);
    }
    bounds.set(level.name, box);
  }
  return (name: string, aspect: number, wideHeight: number, poses: readonly Pick<RecapPose, 'point'>[]): CameraView | null => {
    const building = bounds.get(name);
    if (!building) return null;
    const box = { ...building };
    for (const { point } of poses) if (recapFloor(point, floors) === name) add(box, point[0], point[1]);
    const across = (box.left + box.right) / 2, depth = (box.near + box.far) / 2;
    // Leave space for the tops of the walls, bodies and labels.
    const height = Math.max(MIN_FOCUS_HEIGHT, (box.right - box.left + 6) / aspect,
      (box.near - box.far) * Math.sin(pitch) + 6);
    return { center: [c * depth - s * across, s * depth + c * across, box.z], height: Math.min(wideHeight, height) };
  };
}

/** Frame a set of points with comfortable context, never wider than the map view. */
export function focusFrame(points: readonly Vec3[], aspect: number, wideHeight: number): CameraView | null {
  if (!points.length) return null;
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (const p of points) for (let i = 0; i < 3; i++) { min[i] = Math.min(min[i], p[i]); max[i] = Math.max(max[i], p[i]); }
  const spread = Math.hypot(max[0] - min[0], max[1] - min[1], max[2] - min[2]);
  const portrait = Math.max(1, 1.28 / Math.max(0.5, aspect));
  const height = Math.min(wideHeight, Math.max(MIN_FOCUS_HEIGHT * portrait, (spread + FOCUS_PADDING) * portrait));
  return { center: [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2], height };
}

/**
 * Current frame height of the orthographic view. A floor change re-targets
 * the camera with this height so the zoom stays where the user left it.
 */
export function viewHeightAtZoom(wideHeight: number, zoom: number): number {
  return wideHeight / Math.max(0.001, zoom);
}

/**
 * Whether automatic framing should command the camera: no goal yet, a forced
 * framing request (selection, Reset camera, overview or floor), or a real
 * change of target. A repeated selection still re-frames even when its target
 * matches the last goal.
 */
export function framingMoved(last: CameraView | null, target: CameraView, force: boolean): boolean {
  return !last || force
    || Math.hypot(last.center[0] - target.center[0], last.center[1] - target.center[1], last.center[2] - target.center[2]) > 0.005
    || Math.abs(Math.log(last.height / target.height)) > 0.001;
}

/**
 * How far the current view has moved from the map view toward a focused view,
 * from 0 (wide) to 1 (at or inside the focus). Used to fade upper floors,
 * bystander labels and bystander tokens with the camera rather than ahead of it.
 */
export function focusAmount(height: number, wideHeight: number, focusHeight: number): number {
  const span = Math.log(wideHeight / focusHeight);
  if (!(span > 0.05)) return height <= wideHeight * 1.001 ? 1 : 0;
  return Math.max(0, Math.min(1, Math.log(wideHeight / height) / span));
}
