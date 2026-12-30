/** Baked light pools placed by a pack, in the form the bake takes. Colours and strengths are art direction. */
import * as THREE from 'three';
import type { Vec2 } from '../../../types';
import type { LightPool } from '../pack.ts';
import type { BakedLight } from './bake.ts';

/** Pools are added straight onto albedo, so they stay well under the key light's share. */
const GAIN = .72;

export function packLights(lights: LightPool[], project: (point: Vec2) => Vec2): BakedLight[] {
  return lights.map(({ at, color, intensity, radius }) => {
    const { r, g, b } = new THREE.Color(color);
    return { at: project(at), color: [r * intensity * GAIN, g * intensity * GAIN, b * intensity * GAIN], radius };
  });
}
