import type CameraControlsImpl from 'camera-controls';
import * as THREE from 'three';
import { clampElevation, DEG2RAD, MAX_ELEVATION_DEG, RAD2DEG } from '../lib/cameraNav.ts';

// Orbit state for a camera-controls stage (Team Recap). The nav pad edits this
// state, so rotate, tilt and north-up keep the camera at the same distance
// from the same target. The Aim theater keeps its own copy in this change.

export interface OrbitState {
  target: THREE.Vector3;
  radius: number;
  /** Degrees above the floor plane. */
  elevation: number;
  /** Radians around world +z from the pivot to the camera. */
  azimuth: number;
}

/** Read the orbit state the controls are heading to (transition end values). */
export function orbitState(controls: CameraControlsImpl): OrbitState {
  const target = controls.getTarget(new THREE.Vector3());
  const position = controls.getPosition(new THREE.Vector3());
  const offset = position.sub(target);
  const radius = Math.max(0.001, offset.length());
  // Clamp the sine, not the angle: clamping the angle to +/-1 would cap every
  // view above 57.3 degrees and make Top view read back wrong.
  const elevation = Math.asin(THREE.MathUtils.clamp(offset.z / radius, -1, 1)) * RAD2DEG;
  return { target, radius, elevation, azimuth: Math.atan2(offset.y, offset.x) };
}

export function applyOrbitState(controls: CameraControlsImpl, state: OrbitState, animate: boolean, minElevationDeg = 1): Promise<void> {
  const elevation = clampElevation(state.elevation, minElevationDeg, MAX_ELEVATION_DEG) * DEG2RAD;
  const horizontal = Math.cos(elevation) * state.radius;
  const { target } = state;
  return controls.setLookAt(
    target.x + Math.cos(state.azimuth) * horizontal,
    target.y + Math.sin(state.azimuth) * horizontal,
    target.z + Math.sin(elevation) * state.radius,
    target.x, target.y, target.z, animate,
  );
}
