import { useLayoutEffect, useMemo, useRef } from 'react';
import { useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

/** The void around the isolated floor. */
export const VOID = '#151b25';

/**
 * Isolated-floor rig: one shadow-casting key, sky/ground fill and a locally
 * generated environment for paint, glass and metal. Local colour comes from the
 * baked pools. Unmounting restores what Tactical uses.
 */
export function SceneLighting({ x, y, z, span, shadowSize }: { x: number; y: number; z: number; span: number; shadowSize: number }) {
  const gl = useThree(s => s.gl);
  const scene = useThree(s => s.scene);
  const invalidate = useThree(s => s.invalidate);
  const key = useRef<THREE.DirectionalLight>(null);
  const target = useMemo(() => new THREE.Object3D(), []);

  // A layout effect, so the first frame already has the environment: set after it, every
  // lit shader on the floor compiled a second time.
  useLayoutEffect(() => {
    const generator = new THREE.PMREMGenerator(gl);
    const room = new RoomEnvironment();
    const environment = generator.fromScene(room, .04);
    room.dispose();
    generator.dispose();
    const previous = { environment: scene.environment, intensity: scene.environmentIntensity, exposure: gl.toneMappingExposure };
    scene.environment = environment.texture;
    scene.environmentRotation.set(Math.PI / 2, 0, 0);
    scene.environmentIntensity = .16;
    gl.toneMappingExposure = 1.08;
    invalidate();
    return () => {
      scene.environment = previous.environment;
      scene.environmentIntensity = previous.intensity;
      scene.environmentRotation.set(0, 0, 0);
      gl.toneMappingExposure = previous.exposure;
      environment.dispose();
      invalidate();
    };
  }, [gl, scene, invalidate]);

  useLayoutEffect(() => {
    const light = key.current;
    if (!light) return;
    target.position.set(x, y, z);
    target.updateMatrixWorld();
    light.target = target;
    const camera = light.shadow.camera;
    const half = span * .72;
    camera.left = camera.bottom = -half;
    camera.right = camera.top = half;
    camera.near = 1;
    camera.far = 110;
    camera.updateProjectionMatrix();
    light.shadow.mapSize.set(shadowSize, shadowSize);
    light.shadow.map?.dispose();
    light.shadow.map = null;
    invalidate();
    return () => { light.shadow.map?.dispose(); light.shadow.map = null; };
  }, [x, y, z, span, shadowSize, target, invalidate]);

  return <>
    <hemisphereLight args={['#c4d2ee', '#4d3f34', .42]} />
    <directionalLight ref={key} castShadow position={[x - 15, y - 21, z + 34]} color="#ffe2c0" intensity={2.4}
      shadow-bias={-.0002} shadow-normalBias={.035} shadow-radius={3.5} />
    <directionalLight position={[x + 24, y + 16, z + 16]} color="#a9c2f2" intensity={.5} />
  </>;
}
