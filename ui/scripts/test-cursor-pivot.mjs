import assert from 'node:assert/strict';
import test from 'node:test';
import { orbitAboutPivot, wheelZoomScale, zoomAboutPivot } from '../src/three/cursorPivot.ts';

// Camera-local coordinates of `point` for a Z-up look-at camera: [right, up, forward].
function local(position, target, point) {
  const f = norm(sub(target, position));
  const r = norm(cross(f, [0, 0, 1]));
  const u = cross(r, f);
  const v = sub(point, position);
  return [dot(v, r), dot(v, u), dot(v, f)];
}
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a) => { const l = Math.hypot(...a); return a.map((x) => x / l); };
// Screen direction of a camera-local point (perspective divide).
const screen = ([x, y, z]) => [x / z, y / z];
const close = (a, b, eps = 1e-9) => a.every((v, i) => Math.abs(v - b[i]) < eps);

const position = [10, -20, 25];
const target = [0, 0, 1];
const pivot = [6, 3, 0]; // off-centre map point under the cursor

test('wheel zoom keeps the pivot at the same screen position', () => {
  const before = screen(local(position, target, pivot));
  for (const s of [0.6, 0.85, 1.2, 2]) {
    const next = zoomAboutPivot(position, target, pivot, s);
    assert.ok(close(screen(local(next.position, next.target, pivot)), before), `scale ${s}`);
    // The view direction does not change.
    assert.ok(close(norm(sub(next.target, next.position)), norm(sub(target, position))));
  }
});

test('wheel zoom moves the orbit target to the pivot depth and respects limits', () => {
  const next = zoomAboutPivot(position, target, pivot, 0.5);
  const dir = norm(sub(next.target, next.position));
  const pivotDepth = dot(sub(pivot, next.position), dir);
  assert.ok(Math.abs(Math.hypot(...sub(next.target, next.position)) - pivotDepth) < 1e-9);
  const near = zoomAboutPivot(position, target, pivot, 1e-6, { minPivotDistance: 1 });
  assert.ok(Math.abs(Math.hypot(...sub(near.position, pivot)) - 1) < 1e-9);
  const far = zoomAboutPivot(position, target, pivot, 1e6, { maxDistance: 400 });
  assert.ok(Math.abs(Math.hypot(...sub(far.position, pivot)) - 400) < 1e-9);
});

test('wheel direction and size', () => {
  assert.ok(wheelZoomScale(100, 0) > 1, 'wheel down zooms out');
  assert.ok(wheelZoomScale(-100, 0) < 1, 'wheel up zooms in');
  assert.equal(wheelZoomScale(3, 1), wheelZoomScale(48, 0));
  assert.equal(wheelZoomScale(10000, 0), wheelZoomScale(300, 0));
});

test('drag orbit keeps the pivot at the same screen position', () => {
  const before = screen(local(position, target, pivot));
  for (const [az, el] of [[0.4, 0], [0, -0.2], [-0.7, 0.15], [1.2, -0.3]]) {
    const next = orbitAboutPivot(position, target, pivot, az, el, 1, 89);
    assert.ok(close(screen(local(next.position, next.target, pivot)), before), `az ${az} el ${el}`);
  }
});

test('drag orbit turns and tilts the view by the requested angles within limits', () => {
  const elevation = (pose) => {
    const o = sub(pose.position, pose.target);
    return Math.asin(o[2] / Math.hypot(...o)) * 180 / Math.PI;
  };
  const start = { position, target };
  const tilted = orbitAboutPivot(position, target, pivot, 0, 10 * Math.PI / 180, 1, 89);
  assert.ok(Math.abs(elevation(tilted) - elevation(start) - 10) < 1e-9);
  assert.ok(Math.abs(elevation(orbitAboutPivot(position, target, pivot, 0, 3, 1, 89)) - 89) < 1e-9);
  assert.ok(Math.abs(elevation(orbitAboutPivot(position, target, pivot, 0, -3, 1, 89)) - 1) < 1e-9);
  const azimuth = (pose) => Math.atan2(pose.position[1] - pose.target[1], pose.position[0] - pose.target[0]);
  const turned = orbitAboutPivot(position, target, pivot, 0.5, 0, 1, 89);
  assert.ok(Math.abs(azimuth(turned) - azimuth(start) - 0.5) < 1e-9);
  // Rigid: camera-to-target distance is preserved.
  assert.ok(Math.abs(Math.hypot(...sub(turned.position, turned.target)) - Math.hypot(...sub(position, target))) < 1e-9);
});
