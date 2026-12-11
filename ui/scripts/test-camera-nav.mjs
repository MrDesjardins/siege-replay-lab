import assert from 'node:assert/strict';
import test from 'node:test';
import {
  azimuthDeg,
  clampElevation,
  compassAngleDeg,
  elevationToPolar,
  MAX_ELEVATION_DEG,
  MIN_ELEVATION_DEG,
  northUpAzimuth,
  orbitDragDelta,
  polarToElevation,
  wrapDegrees,
} from '../src/lib/cameraNav.ts';

const near = (actual, expected, epsilon = 1e-9) =>
  assert.ok(Math.abs(actual - expected) < epsilon, `${actual} should be within ${epsilon} of ${expected}`);

test('compass angle reports map north clockwise from screen up', () => {
  assert.equal(compassAngleDeg([0, 1]), 0, 'looking north puts north at the top');
  near(compassAngleDeg([1, 0]), 270, 1e-9);
  near(compassAngleDeg([0, -1]), 180, 1e-9);
  near(compassAngleDeg([-1, 0]), 90, 1e-9);
  // A north-east look puts north just left of up.
  near(compassAngleDeg([Math.SQRT1_2, Math.SQRT1_2]), 315, 1e-9);
  for (const forward of [[0, 1], [1, 0], [0, -1], [-1, 0], [3, -4], [-2, -7]]) {
    const angle = compassAngleDeg(forward);
    assert.ok(angle >= 0 && angle < 360, 'angle stays in [0, 360)');
  }
});

test('the north-up azimuth is the signed turn that faces world +y', () => {
  assert.equal(northUpAzimuth([0, 1]), 0);
  near(northUpAzimuth([1, 0]), Math.PI / 2);
  near(northUpAzimuth([-1, 0]), -Math.PI / 2);
  near(Math.abs(northUpAzimuth([0, -1])), Math.PI);
  // Applying the reported turn points the vector due north (within wrap).
  for (const forward of [[1, 0], [-1, 0], [0, -1], [2, 3], [-4, 1]]) {
    const turned = Math.atan2(forward[1], forward[0]) + northUpAzimuth(forward);
    const north = Math.atan2(1, 0);
    near(Math.cos(turned - north), 1, 1e-9);
    near(Math.sin(turned - north), 0, 1e-9);
  }
});

test('elevation clamping keeps the camera above the floor and below straight down', () => {
  assert.equal(clampElevation(-40), MIN_ELEVATION_DEG);
  assert.equal(clampElevation(0), MIN_ELEVATION_DEG);
  assert.equal(clampElevation(45), 45);
  assert.equal(clampElevation(90), MAX_ELEVATION_DEG);
  assert.equal(clampElevation(120), MAX_ELEVATION_DEG);
  assert.equal(clampElevation(2, 1, 89), 2, 'callers can widen the downward range');
});

test('polar and elevation conversions round-trip', () => {
  for (const elevation of [MIN_ELEVATION_DEG, 45, MAX_ELEVATION_DEG]) {
    near(polarToElevation(elevationToPolar(elevation)), elevation, 1e-9);
  }
  near(elevationToPolar(90), 0);
  near(elevationToPolar(0), Math.PI / 2);
});

test('Z-up orbit drags follow Aim direction and scale with viewport height', () => {
  const [right, up] = orbitDragDelta(50, -25, 400);
  near(right, -Math.PI / 4);
  near(up, -Math.PI / 8);
  const [left, down] = orbitDragDelta(-100, 50, 800);
  near(left, -right);
  near(down, -up);
});

test('azimuth and degree wrapping stay in their documented ranges', () => {
  near(azimuthDeg([0, 1]), 90);
  near(azimuthDeg([-1, 0]), 180);
  assert.equal(wrapDegrees(190), -170);
  assert.equal(wrapDegrees(-190), 170);
  assert.equal(wrapDegrees(180), 180);
  assert.equal(wrapDegrees(-180), 180);
});
