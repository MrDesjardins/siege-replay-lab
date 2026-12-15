import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type { Map3D } from '../aim/types';
import { floorForZ } from '../lib/nativeTracks';
import type { NativeFloor } from '../types';
import { activityAt, effectAt, FLASH_SECONDS, gadgetLabel, type Effect, type replayActivity } from '../lib/replayActivity';
import { OVERLAY_LAYER } from './layers';

// Left edge of the label, clear of the diamond at any zoom.
const LABEL_ANCHOR = new THREE.Vector2(-.1, .5);
const ignore = () => undefined;
// Screen pixels, so a name reads the same at any zoom.
const LABEL_PIXELS = 22;
const LABEL_WIDTH = 512, LABEL_HEIGHT = 64;

function labelTexture(text: string) {
  const canvas = document.createElement('canvas');
  canvas.width = LABEL_WIDTH;
  canvas.height = LABEL_HEIGHT;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.font = '600 34px system-ui';
    ctx.textBaseline = 'middle';
    const width = Math.min(LABEL_WIDTH, ctx.measureText(text).width + 28);
    ctx.fillStyle = '#0a1322ed';
    ctx.beginPath();
    ctx.roundRect(0, 6, width, LABEL_HEIGHT - 12, 8);
    ctx.fill();
    ctx.fillStyle = '#8dffe2';
    ctx.fillText(text, 14, LABEL_HEIGHT / 2 + 2, LABEL_WIDTH - 28);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

export function Activity3D({ signals, effects, map, floors, cursor, visibleFloors, overlay = false }: {
  signals: ReturnType<typeof replayActivity>;
  effects: Effect[];
  map: Map3D | null;
  floors: NativeFloor[];
  cursor: () => { time: number | null; selectedFloor: string | null };
  overlay?: boolean;
  visibleFloors?: string[];
}) {
  const activity = useRef<THREE.Group>(null);
  const labels = useMemo(() => signals.tracks.map(({ owner }) => labelTexture(gadgetLabel(owner))), [signals]);
  useEffect(() => () => labels.forEach(texture => texture.dispose()), [labels]);
  useLayoutEffect(() => {
    if (overlay) activity.current?.traverse(o => o.layers.set(OVERLAY_LAYER));
  }, [signals, effects, overlay]);
  useFrame(({camera, size}) => {
    const {time, selectedFloor} = cursor();
    const pulse = camera instanceof THREE.OrthographicCamera
      ? THREE.MathUtils.clamp((camera.top-camera.bottom) / camera.zoom * .03, .6, 2.8) : .65;
    // One bounded pool per round. Keep inferred and user-marked activity
    // out of scripted clips, and reconstruct it on every seek.
    if (activity.current) {
      const group = activity.current;
      group.visible = time !== null;
      if (group.visible && time !== null) {
        for (const child of group.children) child.visible = false;
        const { shots, gadgets } = activityAt(signals, time, floors, selectedFloor);

        shots.forEach(({x,y,z,time: at}, i) => {
          if (visibleFloors && !visibleFloors.includes(floorForZ(z, floors) ?? '')) return;
          const ring = group.children[i];
          ring.visible = true;
          ring.position.set(x,y,z+.22);
          ring.scale.setScalar(pulse * (1 + (time-at)/FLASH_SECONDS));
        });
        gadgets.forEach(({x,y,z,held,track}) => {
          if (visibleFloors && !visibleFloors.includes(floorForZ(z, floors) ?? '')) return;
          const diamond = group.children[signals.capacity+track] as THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
          diamond.visible = true;
          diamond.position.set(x,y,z+.24);
          diamond.scale.setScalar(pulse*.56);
          diamond.material.opacity = held ? .5 : 1;
          const label = diamond.children[0] as THREE.Sprite;
          label.material.opacity = held ? .7 : 1;
          const view = camera instanceof THREE.OrthographicCamera ? (camera.top-camera.bottom) / camera.zoom
            : 2 * camera.position.distanceTo(diamond.position) * Math.tan(THREE.MathUtils.degToRad((camera as THREE.PerspectiveCamera).fov/2));
          const height = view * LABEL_PIXELS / size.height / diamond.scale.x;
          label.scale.set(height * LABEL_WIDTH / LABEL_HEIGHT, height, 1);
        });
        effects.forEach((effect, i) => {
          if ((selectedFloor && selectedFloor !== effect.floor) || (visibleFloors && !visibleFloors.includes(effect.floor))) return;
          const pose = effectAt(effect, time);
          const level = map?.floors.find(f => f.name === effect.floor);
          if (!level || !pose) return;
          const mesh = group.children[signals.capacity+signals.tracks.length+i] as THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
          mesh.visible = true;
          mesh.position.set(effect.x,effect.y,level.zBase + (effect.kind === 'smoke' ? 1 : .45));
          mesh.scale.setScalar(Math.max(pose.size,pulse * .65));
          mesh.material.opacity = pose.opacity * (effect.kind === 'smoke' ? .42 : .94);
        });
      }
    }
  });
  return (
    <group ref={activity}>
      {Array.from({ length: signals.capacity }, (_,i) => <mesh key={'flash-'+i} renderOrder={5}>
        <ringGeometry args={[.72,1,24]} />
        <meshBasicMaterial color="#ffcd49" side={THREE.DoubleSide} toneMapped={false} depthWrite={false} />
      </mesh>)}
      {signals.tracks.map((_,i) => <mesh key={'device-'+i} renderOrder={5}>
        <octahedronGeometry />
        <meshBasicMaterial color="#48ffd0" transparent toneMapped={false} depthWrite={false} />
        <sprite center={LABEL_ANCHOR} raycast={ignore} renderOrder={6}>
          <spriteMaterial map={labels[i]} transparent depthTest={false} depthWrite={false} toneMapped={false} />
        </sprite>
      </mesh>)}
      {effects.map((e,i) => <mesh key={'effect-'+i} renderOrder={4}>
        {e.kind === 'smoke' ? <sphereGeometry args={[1,24,16]} /> : <octahedronGeometry />}
        <meshBasicMaterial color="#ce9aff" transparent toneMapped={false} depthWrite={false} />
      </mesh>)}
    </group>
  );
}
