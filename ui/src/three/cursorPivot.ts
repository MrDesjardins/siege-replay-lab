// Cursor-anchored camera moves for the Z-up 3D stages.
//
// Wheel zoom and left-drag orbit pivot on the map point under the pointer, so
// that point stays under the pointer. Both moves are rigid transforms about the
// pivot (a scale for zoom, a rotation for orbit) applied to the camera position
// and its look-at target together. The view direction never jumps, and no
// camera-space focal offset is needed.

export type Vec3 = readonly [number, number, number];

const sub = (a: Vec3, b: Vec3): [number, number, number] => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a: Vec3, b: Vec3): [number, number, number] => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const scale = (a: Vec3, s: number): [number, number, number] => [a[0] * s, a[1] * s, a[2] * s];
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const length = (a: Vec3) => Math.hypot(a[0], a[1], a[2]);
const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);

export interface CameraPose {
  position: [number, number, number];
  target: [number, number, number];
}

/** Distance scale for one wheel event: >1 zooms out (wheel down), <1 zooms in. */
export function wheelZoomScale(deltaY: number, deltaMode: number): number {
  const px = deltaMode === 1 ? deltaY * 16 : deltaMode === 2 ? deltaY * 400 : deltaY;
  return Math.exp(clamp(px, -300, 300) * 0.0015);
}

/**
 * Scale the camera toward (s < 1) or away from (s > 1) `pivot`. The pivot keeps
 * its screen position. The new target sits on the unchanged view ray at the
 * pivot's depth, so later orbits and nav-pad steps turn around what is in view.
 */
export function zoomAboutPivot(
  position: Vec3, target: Vec3, pivot: Vec3, s: number,
  { minPivotDistance = 1, minDistance = 3.5, maxDistance = 400 } = {},
): CameraPose {
  const fromPivot = sub(position, pivot);
  const pivotDistance = Math.max(1e-6, length(fromPivot));
  const view = sub(target, position);
  const viewLength = Math.max(1e-6, length(view));
  const dir = scale(view, 1 / viewLength);
  const lo = Math.min(1, minPivotDistance / pivotDistance);
  const hi = Math.max(1, maxDistance / pivotDistance);
  const next = add(pivot, scale(fromPivot, clamp(s, lo, hi)));
  const depth = dot(sub(pivot, next), dir);
  const targetDistance = clamp(depth > 0 ? depth : viewLength, minDistance, maxDistance);
  return { position: next, target: add(next, scale(dir, targetDistance)) };
}

/** Rodrigues rotation of `v` about unit axis `k` by `angle`. */
function rotate(v: Vec3, k: Vec3, angle: number): [number, number, number] {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const cross: Vec3 = [k[1] * v[2] - k[2] * v[1], k[2] * v[0] - k[0] * v[2], k[0] * v[1] - k[1] * v[0]];
  const d = dot(k, v) * (1 - c);
  return [v[0] * c + cross[0] * s + k[0] * d, v[1] * c + cross[1] * s + k[1] * d, v[2] * c + cross[2] * s + k[2] * d];
}

/**
 * Orbit the camera about `pivot`: `dElevation` tilts the view (positive raises
 * the camera), clamped so the view elevation stays within the given degrees,
 * then `dAzimuth` turns it around world +Z. Radians, same signs as `orbitDragDelta`.
 */
export function orbitAboutPivot(
  position: Vec3, target: Vec3, pivot: Vec3, dAzimuth: number, dElevation: number,
  minElevationDeg: number, maxElevationDeg: number,
): CameraPose {
  const offset = sub(position, target);
  const radius = Math.max(1e-6, length(offset));
  const elevation = Math.asin(clamp(offset[2] / radius, -1, 1));
  const nextElevation = clamp(elevation + dElevation, minElevationDeg * Math.PI / 180, maxElevationDeg * Math.PI / 180);
  const tilt = nextElevation - elevation;
  let p = sub(position, pivot);
  let t = sub(target, pivot);
  const horizontal = Math.hypot(offset[0], offset[1]);
  if (Math.abs(tilt) > 1e-9 && horizontal > 1e-9) {
    // Axis h × Z, where h points horizontally from the target to the camera.
    const axis: Vec3 = [offset[1] / horizontal, -offset[0] / horizontal, 0];
    p = rotate(p, axis, tilt);
    t = rotate(t, axis, tilt);
  }
  if (Math.abs(dAzimuth) > 1e-12) {
    p = rotate(p, [0, 0, 1], dAzimuth);
    t = rotate(t, [0, 0, 1], dAzimuth);
  }
  return { position: add(pivot, p), target: add(pivot, t) };
}
