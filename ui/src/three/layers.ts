import * as THREE from 'three';

/**
 * Camera layers for interactive 3D stages. The map and other base content stay
 * on layer 0. Player bodies and their cues live on the overlay layer so the
 * stage can clear only the depth buffer and draw them over the map without
 * losing depth testing between the body's own parts.
 */
export const BASE_LAYER = 0;
export const OVERLAY_LAYER = 1;
export const ALL_LAYERS_MASK = (1 << BASE_LAYER) | (1 << OVERLAY_LAYER);

/** A normal, fully depth-tested pass that can still see overlay-layer bodies. */
export function renderSingleScene(
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene,
  camera: THREE.Camera,
): void {
  const mask = camera.layers.mask;
  camera.layers.mask = ALL_LAYERS_MASK;
  try {
    renderer.render(scene, camera);
  } finally {
    camera.layers.mask = mask;
  }
}

/**
 * Draw the base scene, clear only the depth buffer, then draw the overlay so
 * bodies stay visible through the map while depth-testing against each other.
 *
 * A Three Color background forces a clear even when autoClear is false, so the
 * background is detached for both manual passes and restored afterwards along
 * with the renderer and camera state. The map and its raycasts stay on layer 0.
 */
export function renderOverlayScene(
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene,
  camera: THREE.Camera,
): void {
  const mask = camera.layers.mask;
  const autoClear = renderer.autoClear;
  const background = scene.background;
  const previousClear = renderer.getClearColor(new THREE.Color()).clone();
  const previousAlpha = renderer.getClearAlpha();
  const clear = background instanceof THREE.Color ? background : previousClear;
  const alpha = background instanceof THREE.Color ? 1 : previousAlpha;
  scene.background = null;
  renderer.autoClear = false;
  renderer.setClearColor(clear, alpha);
  try {
    renderer.clear(true, true, true);
    camera.layers.mask = 1 << BASE_LAYER;
    renderer.render(scene, camera);
    renderer.clearDepth();
    camera.layers.mask = 1 << OVERLAY_LAYER;
    renderer.render(scene, camera);
  } finally {
    scene.background = background;
    renderer.autoClear = autoClear;
    renderer.setClearColor(previousClear, previousAlpha);
    camera.layers.mask = mask;
  }
}
