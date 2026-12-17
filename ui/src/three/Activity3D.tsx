import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type { Map3D } from '../aim/types';
import { floorForZ } from '../lib/nativeTracks';
import type { NativeFloor } from '../types';
import { activityAt, burst, candidateLabel, effectAt, FACING_METRES, gadgetLabel, SHOT_COLORS, shotFade, type Effect, type replayActivity } from '../lib/replayActivity';
import { OVERLAY_LAYER } from './layers';
import { drawGadgetIcon, gadgetIcon, HELD_OPACITY, ICON_SIZE } from '../lib/gadgetIcons';

function iconTexture(label: string, held: boolean) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = ICON_SIZE * 4;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.scale(4, 4);
    drawGadgetIcon(ctx, label, ICON_SIZE / 2, ICON_SIZE / 2, held);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

// Left edge of the label, clear of the diamond at any zoom.
const LABEL_ANCHOR = new THREE.Vector2(-.1, .5);
const ignore = () => undefined;
// Screen pixels, so a name reads the same at any zoom.
const LABEL_PIXELS = 22;
const LABEL_WIDTH = 512, LABEL_HEIGHT = 64;
// Rows a label may move to when names would cover each other, nearest first.
const LABEL_ROWS = [0, 1, -1, 2, -2, 3, -3, 4, -4];

function labelTexture(text: string, color = '#8dffe2') {
  const canvas = document.createElement('canvas');
  canvas.width = LABEL_WIDTH;
  canvas.height = LABEL_HEIGHT;
  const ctx = canvas.getContext('2d');
  let width = LABEL_WIDTH;
  if (ctx) {
    ctx.font = '600 34px system-ui';
    ctx.textBaseline = 'middle';
    width = Math.min(LABEL_WIDTH, ctx.measureText(text).width + 28);
    ctx.fillStyle = '#0a1322ed';
    ctx.beginPath();
    ctx.roundRect(0, 6, width, LABEL_HEIGHT - 12, 8);
    ctx.fill();
    ctx.fillStyle = color;
    ctx.fillText(text, 14, LABEL_HEIGHT / 2 + 2, LABEL_WIDTH - 28);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.userData.pixels = width * LABEL_PIXELS / LABEL_HEIGHT;
  return texture;
}

const MUZZLE_HEIGHT = 1.4, MUZZLE_REACH = .75;

/** A soft glow behind the same burst the 2D plan draws. */
function flashTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.translate(64, 64);
    const glow = ctx.createRadialGradient(0, 0, 0, 0, 0, 64);
    glow.addColorStop(0, '#ffb52ecc');
    glow.addColorStop(1, '#ff7a1a00');
    ctx.fillStyle = glow;
    ctx.fillRect(-64, -64, 128, 128);
    for (const [radius, color] of [[56, SHOT_COLORS.edge], [40, SHOT_COLORS.flash], [22, SHOT_COLORS.core]] as const) {
      ctx.beginPath();
      burst(radius).forEach(([u, v], i) => i ? ctx.lineTo(u, v) : ctx.moveTo(u, v));
      ctx.closePath();
      ctx.fillStyle = color;
      ctx.fill();
    }
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/** Unit line along +X that fades out, so it never ends at a point of impact. */
function facingGeometry() {
  const geometry = new THREE.CylinderGeometry(.5, .5, 1, 8, 1, true).rotateZ(-Math.PI / 2).translate(.5, 0, 0);
  const at = geometry.attributes.position;
  const color = new THREE.Color(SHOT_COLORS.flash);
  geometry.setAttribute('color', new THREE.BufferAttribute(Float32Array.from(
    Array.from({ length: at.count }, (_, i) => [color.r, color.g, color.b, at.getX(i) > .5 ? 0 : 1]).flat()), 4));
  return geometry;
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
  const candidateLabels = useMemo(() => signals.candidates.map(candidate => labelTexture(candidateLabel(candidate), '#ffe6a3')), [signals]);
  const icons = useMemo(() => new Map([...new Set(signals.candidates.map(c => c.label))].map(label =>
    [label, { fresh: iconTexture(label, false), held: gadgetIcon(label).placement ? iconTexture(label, true) : null }]
  )), [signals]);
  useEffect(() => () => icons.forEach(({ fresh, held }) => { fresh.dispose(); held?.dispose(); }), [icons]);
  useEffect(() => () => [...labels, ...candidateLabels].forEach(texture => texture.dispose()), [labels, candidateLabels]);
  const screen = useMemo(() => new THREE.Vector3(), []);
  const flash = useMemo(flashTexture, []);
  const facing = useMemo(facingGeometry, []);
  useEffect(() => () => { flash.dispose(); facing.dispose(); }, [flash, facing]);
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
        const { shots, gadgets, candidates } = activityAt(signals, time, floors, selectedFloor);

        shots.forEach((shot, i) => {
          const {x,y,z,heading} = shot;
          if (visibleFloors && !visibleFloors.includes(floorForZ(z, floors) ?? '')) return;
          const cue = group.children[i];
          const burstSprite = cue.children[0] as THREE.Sprite;
          const line = cue.children[1] as THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
          const reach = heading === null ? 0 : MUZZLE_REACH;
          cue.visible = true;
          cue.position.set(x+Math.cos(heading ?? 0)*reach, y+Math.sin(heading ?? 0)*reach, z+MUZZLE_HEIGHT);
          cue.rotation.z = heading ?? 0;
          const view = camera instanceof THREE.OrthographicCamera ? (camera.top-camera.bottom) / camera.zoom
            : 2 * camera.position.distanceTo(cue.position) * Math.tan(THREE.MathUtils.degToRad((camera as THREE.PerspectiveCamera).fov/2));
          const fade = shotFade(shot, time);
          // Readable from far away, without filling a first-person view.
          burstSprite.scale.setScalar(Math.min(view * .25, Math.max(1.1, view * .1)));
          burstSprite.material.opacity = fade;
          line.visible = heading !== null;
          const width = Math.min(.8, Math.max(.03, view * 3.5 / size.height));
          line.scale.set(Math.max(FACING_METRES, view * .2), width, width);
          line.material.opacity = fade;
        });
        const named: { x: number; y: number; right: number }[] = [];
        const placeLabel = (position: THREE.Vector3, label: THREE.Sprite, texture: THREE.Texture) => {
          const at = screen.copy(position).project(camera);
          const left = (at.x + 1) * size.width / 2, middle = (1 - at.y) * size.height / 2;
          const right = left + texture.userData.pixels + LABEL_WIDTH * LABEL_PIXELS / LABEL_HEIGHT * .1;
          const row = LABEL_ROWS.find(n => named.every(o => Math.abs(o.y - (middle - n * LABEL_PIXELS)) >= LABEL_PIXELS - 1
            || o.x > right || o.right < left)) ?? 0;
          named.push({ x: left, y: middle - row * LABEL_PIXELS, right });
          label.center.set(LABEL_ANCHOR.x, LABEL_ANCHOR.y - row);
        };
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
          placeLabel(diamond.position, label, labels[track]);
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
        const candidateBase = signals.capacity + signals.tracks.length + effects.length;
        candidates.forEach(candidate => {
          if (visibleFloors && !visibleFloors.includes(floorForZ(candidate.z, floors) ?? '')) return;
          const cue = group.children[candidateBase + candidate.index] as THREE.Group;
          const icon = cue.children[0] as THREE.Sprite;
          const label = cue.children[1] as THREE.Sprite;
          cue.visible = true;
          cue.position.set(candidate.x, candidate.y, candidate.z + .18);
          const textures = icons.get(candidate.label)!;
          icon.material.map = candidate.held ? textures.held : textures.fresh;
          icon.material.opacity = candidate.held ? HELD_OPACITY : 1;
          const view = camera instanceof THREE.OrthographicCamera ? (camera.top-camera.bottom) / camera.zoom
            : 2 * camera.position.distanceTo(cue.position) * Math.tan(THREE.MathUtils.degToRad((camera as THREE.PerspectiveCamera).fov/2));
          const edge = view * ICON_SIZE / size.height;
          icon.scale.set(edge, edge, 1);
          label.visible = !candidate.held;
          if (candidate.held) return;
          const height = view * LABEL_PIXELS / size.height;
          label.scale.set(height * LABEL_WIDTH / LABEL_HEIGHT, height, 1);
          placeLabel(cue.position, label, candidateLabels[candidate.index]);
        });
      }
    }
  });
  return (
    <group ref={activity}>
      {Array.from({ length: signals.capacity }, (_,i) => <group key={'shot-'+i}>
        <sprite raycast={ignore} renderOrder={8}>
          <spriteMaterial map={flash} transparent depthTest={false} depthWrite={false} toneMapped={false} fog={false} />
        </sprite>
        <mesh geometry={facing} raycast={ignore} renderOrder={7}>
          <meshBasicMaterial vertexColors transparent depthTest={false} depthWrite={false} toneMapped={false} fog={false} />
        </mesh>
      </group>)}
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
      {signals.candidates.map((candidate,i) => <group key={'candidate-'+i}>
        <sprite renderOrder={5} raycast={ignore}>
          <spriteMaterial map={icons.get(candidate.label)!.fresh} transparent toneMapped={false} depthWrite={false} />
        </sprite>
        <sprite center={LABEL_ANCHOR} raycast={ignore} renderOrder={6}>
          <spriteMaterial map={candidateLabels[i]} transparent depthTest={false} depthWrite={false} toneMapped={false} />
        </sprite>
      </group>)}
    </group>
  );
}
