/**
 * The locally generated environment of the Detailed light rig. Made once per renderer: it
 * blocks for about 0.1 s the first time, so a floor build makes it ahead of the first frame.
 */
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

const made = new WeakMap<THREE.WebGLRenderer, { target: THREE.WebGLRenderTarget; release(): void }>();

export function releaseEnvironment(gl: THREE.WebGLRenderer) {
  made.get(gl)?.release();
}

export function environmentFor(gl: THREE.WebGLRenderer) {
  let held = made.get(gl);
  if (!held) {
    const generator = new THREE.PMREMGenerator(gl);
    const room = new RoomEnvironment();
    let target: THREE.WebGLRenderTarget;
    try {
      target = generator.fromScene(room, .04);
    } finally {
      room.dispose();
      generator.dispose();
    }
    const release = () => {
      target.dispose();
      made.delete(gl);
      gl.domElement.removeEventListener('webglcontextlost', release);
    };
    made.set(gl, held = { target, release });
    // A restored context comes back without the render target's contents.
    gl.domElement.addEventListener('webglcontextlost', release, { once: true });
  }
  return held.target.texture;
}
