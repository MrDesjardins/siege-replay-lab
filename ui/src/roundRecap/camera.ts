// Pure framing rules for the Team Recap orthographic camera. The stage hands
// each framing to camera-controls, which eases the camera there.

export type Vec3 = readonly [number, number, number];
export interface CameraView { center: [number, number, number]; height: number }

/** Smallest framed view height in meters. Tighter frames lose the surrounding room. */
export const MIN_FOCUS_HEIGHT = 22;
/** Meters of context added around the framed players. */
export const FOCUS_PADDING = 12;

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
