/**
 * Inside the canvas, after the scene it watches. When the Detailed rig comes on, every
 * material needs a new shader; compiling those at the first draw froze the page for about a
 * second. The canvas is held on its last frame while the GPU compiles them in parallel.
 */
import { useEffect, useLayoutEffect } from 'react';
import { useThree } from '@react-three/fiber';
import * as THREE from 'three';
import type { DetailedScene } from './scene';
import { releaseEnvironment } from './lighting/environment';

/** The canvas is never held longer than this. */
const HOLD_LIMIT_MS = 4000;

export function DetailedStage({ scene, hold, offscreen, onCompiled, sweep }: {
  scene: DetailedScene | null;
  /** The canvas's frame loop is stopped and waits for `onCompiled`. */
  hold: boolean;
  /** The scene is drawn into a buffer first (ambient occlusion), which needs other shaders. */
  offscreen: boolean;
  onCompiled(): void;
  sweep(): void;
}) {
  const get = useThree(s => s.get);
  useEffect(() => {
    const { gl } = get();
    return () => releaseEnvironment(gl);
  }, [get]);
  // A frame already asked for would be drawn despite the stopped loop.
  useLayoutEffect(() => { if (hold) get().internal.frames = 0; }, [hold, get]);
  useEffect(() => { sweep(); }, [scene, sweep]);
  useEffect(() => {
    if (!hold) { get().invalidate(); return undefined; }
    let live = true;
    const finish = () => { if (live) { live = false; onCompiled(); } };
    const limit = setTimeout(finish, HOLD_LIMIT_MS);
    // After every effect of this commit: the light rig and the composer set up in theirs.
    const start = setTimeout(async () => {
      const { gl, scene: world, camera } = get();
      const buffer = offscreen ? new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType }) : null;
      try {
        const previous = gl.getRenderTarget(), tone = gl.toneMapping;
        let compiled: Promise<THREE.Object3D>;
        try {
          if (buffer) { gl.setRenderTarget(buffer); gl.toneMapping = THREE.NoToneMapping; }
          // Shaders are requested before this returns; only the waiting is asynchronous.
          compiled = gl.compileAsync(world, camera);
        } finally {
          if (buffer) { gl.setRenderTarget(previous); gl.toneMapping = tone; }
        }
        await compiled;
      } catch (error) {
        console.warn('Detailed shaders were not compiled ahead.', error);
      } finally {
        buffer?.dispose();
        finish();
      }
    }, 0);
    return () => { live = false; clearTimeout(limit); clearTimeout(start); };
  }, [hold, get, offscreen]);
  return null;
}
