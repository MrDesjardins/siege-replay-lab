// Pure framing and smoothing rules for the Team Recap orthographic camera.
//
// The stage keeps one persistent view and eases it toward a target instead of
// recomputing the camera from scratch each frame. That keeps "Show moment",
// highlight gaps, pause and seek from snapping to the full-map view and then
// pushing back in.

export type Vec3 = readonly [number, number, number];
export interface CameraView { center: [number, number, number]; height: number; /** Spring velocity: center x, y, z and log height per second. */ velocity?: [number, number, number, number] }

export interface OrbitPan {
  pixels: readonly [number, number];
  zoom: number;
  world: Vec3;
}

export function orbitPan(
  previous: OrbitPan, pixels: OrbitPan['pixels'], zoom: number, metresPerPixel: number,
  azimuth: number, elevation: number,
): OrbitPan {
  // Wheel zoom scales the accumulated pixel offset along with the view. Apply
  // only the new displacement, so a change of camera angle cannot swivel the
  // existing offset away from its world-space orbit center.
  const ratio = zoom / previous.zoom;
  const x = -(pixels[0] - previous.pixels[0] * ratio) * metresPerPixel;
  const y = (pixels[1] - previous.pixels[1] * ratio) * metresPerPixel;
  if (x === 0 && y === 0) return { pixels, zoom, world: previous.world };
  const sin = Math.sin(azimuth), cos = Math.cos(azimuth);
  const upXY = -Math.sin(elevation);
  const [wx, wy, wz] = previous.world;
  return { pixels, zoom, world: [wx - sin * x + cos * upXY * y,
    wy + cos * x + sin * upXY * y, wz + Math.cos(elevation) * y] };
}

/** Smallest framed view height in meters. Tighter frames lose the surrounding room. */
export const MIN_FOCUS_HEIGHT = 22;
/** Meters of context added around the framed players. */
export const FOCUS_PADDING = 12;
/** Spring smoothing times in seconds (roughly the time to arrive). Zooming out
 * is quicker than zooming in, so the destination comes into view before the
 * camera tightens on it. */
export const CENTER_EASE = 0.5;
export const ZOOM_IN_EASE = 0.7;
export const ZOOM_OUT_EASE = 0.42;
/** Largest simulated step, so a hidden tab or slow frame cannot jump the view. */
export const MAX_STEP = 0.1;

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

/** Critically damped spring step (no overshoot), stable for any `dt`. */
function spring(current: number, target: number, velocity: number, smoothTime: number, dt: number): [number, number] {
  const omega = 2 / smoothTime;
  const x = omega * dt;
  const decay = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x);
  const change = current - target;
  const temp = (velocity + omega * change) * dt;
  const output = target + (change + temp) * decay;
  // Never pass the target: stop on it instead of bouncing back.
  if ((target - current > 0) === (output > target)) return [target, 0];
  return [output, (velocity - omega * temp) * decay];
}

/**
 * Ease `view` toward `target` over `dt` seconds with a critically damped
 * spring: it starts from rest, accelerates smoothly, and arrives without
 * overshoot. Height moves in log space, so each zoom step feels the same size.
 * Returns the target itself (settled) once the remaining move is
 * imperceptible, or when there is no previous view.
 */
export function stepView(view: CameraView | null, target: CameraView, dt: number): { view: CameraView; settled: boolean } {
  if (!view || !(dt > 0)) return { view: copy(target), settled: true };
  const step = Math.min(MAX_STEP, dt);
  const v = view.velocity ?? [0, 0, 0, 0];
  const center = [0, 0, 0] as [number, number, number];
  const velocity = [0, 0, 0, 0] as [number, number, number, number];
  for (let i = 0; i < 3; i++) [center[i], velocity[i]] = spring(view.center[i], target.center[i], v[i], CENTER_EASE, step);
  const [logHeight, logVelocity] = spring(Math.log(view.height), Math.log(target.height), v[3],
    target.height < view.height ? ZOOM_IN_EASE : ZOOM_OUT_EASE, step);
  velocity[3] = logVelocity;
  const height = Math.exp(logHeight);
  const distance = Math.hypot(...center.map((c, i) => target.center[i] - c));
  const speed = Math.hypot(velocity[0], velocity[1], velocity[2]);
  if (distance < Math.max(0.02, target.height * 0.002) && Math.abs(logHeight - Math.log(target.height)) < 0.006
    && speed < target.height * 0.01 && Math.abs(logVelocity) < 0.01) {
    return { view: copy(target), settled: true };
  }
  return { view: { center, height, velocity }, settled: false };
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

const copy = (view: CameraView): CameraView => ({ center: [view.center[0], view.center[1], view.center[2]], height: view.height });
