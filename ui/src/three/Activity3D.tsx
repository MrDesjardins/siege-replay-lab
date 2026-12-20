import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type { Map3D } from '../aim/types';
import { floorForZ } from '../lib/nativeTracks';
import type { NativeFloor } from '../types';
import { activityAt, burst, candidateCue, candidateLabel, effectAt, gadgetLabel, MUZZLE_HEIGHT, MUZZLE_REACH, placeCue, SHOT_COLORS, shotDirection, shotFade, shotLength, type Effect, type replayActivity } from '../lib/replayActivity';
import { OVERLAY_LAYER } from './layers';
import { drawGadgetIcon, gadgetIcon, HELD_OPACITY } from '../lib/gadgetIcons';

const ICON_TEXTURE = 128;

function iconTexture(label: string, held: boolean) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = ICON_TEXTURE;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, ICON_TEXTURE, ICON_TEXTURE);
    drawGadgetIcon(ctx, label, ICON_TEXTURE / 2, ICON_TEXTURE / 2, held, ICON_TEXTURE);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

// The sprite's anchor sits clear of the cue at any zoom; placeLabel adjusts it per label.
const LABEL_ANCHOR = new THREE.Vector2(0, .5);
const ignore = () => undefined;
// Screen pixels, so a name reads the same at any zoom.
const LABEL_PIXELS = 26;
const LABEL_WIDTH = 512, LABEL_HEIGHT = 64;
const LABEL_FULL_WIDTH_PX = LABEL_WIDTH * LABEL_PIXELS / LABEL_HEIGHT;
const LABEL_GAP = 6;
/** Label on a shot cue whose line has no recorded pitch. */
const HEADING_ONLY_TEXT = 'heading only';
/** The label's canvas starts at its left edge, so anchor it there. */
const NOTE_ANCHOR = new THREE.Vector2(0, .5);
// Rows a label may move to when names would cover each other, nearest first.
const LABEL_ROWS = [0, 1, -1, 2, -2, 3, -3, 4, -4];
const LABEL_COLORS = {
  gadget: { text: '#8dffe2', border: '#2f9c87' },
  candidate: { text: '#fff1c9', border: '#ffc24a' },
  headingOnly: { text: '#ffe9a8', border: '#a9812c' },
};

function labelTexture(text: string, palette = LABEL_COLORS.gadget) {
  const canvas = document.createElement('canvas');
  canvas.width = LABEL_WIDTH;
  canvas.height = LABEL_HEIGHT;
  const ctx = canvas.getContext('2d');
  let width = LABEL_WIDTH;
  if (ctx) {
    ctx.font = '700 36px system-ui';
    ctx.textBaseline = 'middle';
    width = Math.min(LABEL_WIDTH, ctx.measureText(text).width + 34);
    ctx.fillStyle = '#07111ff2';
    ctx.beginPath();
    ctx.roundRect(1, 5, width - 2, LABEL_HEIGHT - 10, 8);
    ctx.fill();
    ctx.strokeStyle = palette.border;
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = palette.text;
    ctx.fillText(text, 17, LABEL_HEIGHT / 2 + 2, LABEL_WIDTH - 34);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.userData.pixels = width * LABEL_PIXELS / LABEL_HEIGHT;
  return texture;
}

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
  const labels = useMemo(() => signals.tracks.map(({ owner }) => labelTexture(gadgetLabel(owner), LABEL_COLORS.gadget)), [signals]);
  /** Says on the cue itself that the line is level because no up/down aim was recorded for this shot. */
  const headingOnlyLabel = useMemo(() => labelTexture(HEADING_ONLY_TEXT, LABEL_COLORS.headingOnly), []);
  const candidateLabels = useMemo(() => signals.candidates.map(candidate => labelTexture(candidateLabel(candidate), LABEL_COLORS.candidate)), [signals]);
  const icons = useMemo(() => new Map([...new Set(signals.candidates.map(c => c.label))].map(label =>
    [label, { fresh: iconTexture(label, false), held: gadgetIcon(label).placement ? iconTexture(label, true) : null }]
  )), [signals]);
  useEffect(() => () => icons.forEach(({ fresh, held }) => { fresh.dispose(); held?.dispose(); }), [icons]);
  useEffect(() => () => [...labels, ...candidateLabels].forEach(texture => texture.dispose()), [labels, candidateLabels]);
  useEffect(() => () => headingOnlyLabel.dispose(), [headingOnlyLabel]);
  const screen = useMemo(() => new THREE.Vector3(), []);
  const flash = useMemo(flashTexture, []);
  const facing = useMemo(facingGeometry, []);
  const cueRing = useMemo(() => new THREE.RingGeometry(.5, .62, 28), []);
  const cueStem = useMemo(() => new THREE.CylinderGeometry(.025, .025, 1, 8).rotateX(Math.PI / 2), []);
  const leaders = useMemo(() => signals.candidates.map(() => {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(6), 3));
    return geometry;
  }), [signals]);
  const shift = useMemo(() => new THREE.Vector3(), []);
  const basis = useMemo(() => new THREE.Vector3(), []);
  const up = useMemo(() => new THREE.Vector3(), []);
  useEffect(() => () => { flash.dispose(); facing.dispose(); cueRing.dispose(); cueStem.dispose(); }, [flash, facing, cueRing, cueStem]);
  useEffect(() => () => leaders.forEach(geometry => geometry.dispose()), [leaders]);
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
          const {x,y,z,heading,pitch} = shot;
          if (visibleFloors && !visibleFloors.includes(floorForZ(z, floors) ?? '')) return;
          const cue = group.children[i];
          const burstSprite = cue.children[0] as THREE.Sprite;
          const line = cue.children[1] as THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
          // The line follows the recorded heading and pitch; without a pitch it stays level (heading-only).
          const dir = shotDirection(heading, pitch);
          const reach = dir ? MUZZLE_REACH : 0;
          cue.visible = true;
          cue.position.set(x+(dir?.[0] ?? 0)*reach, y+(dir?.[1] ?? 0)*reach, z+MUZZLE_HEIGHT+(dir?.[2] ?? 0)*reach);
          // ZYX: yaw about +Z, then tilt about the local Y axis (negative turns +X up).
          cue.rotation.set(0, -(pitch ?? 0), heading ?? 0, 'ZYX');
          const view = camera instanceof THREE.OrthographicCamera ? (camera.top-camera.bottom) / camera.zoom
            : 2 * camera.position.distanceTo(cue.position) * Math.tan(THREE.MathUtils.degToRad((camera as THREE.PerspectiveCamera).fov/2));
          const fade = shotFade(shot, time);
          // Readable from far away, without filling a first-person view.
          burstSprite.scale.setScalar(Math.min(view * .25, Math.max(1.1, view * .1)));
          burstSprite.material.opacity = fade;
          line.visible = heading !== null;
          const width = Math.min(.8, Math.max(.03, view * 3.5 / size.height));
          const { metres, headingOnly } = shotLength(shot);
          line.scale.set(headingOnly ? Math.max(metres, view * .2) : metres, width, width);
          line.material.opacity = fade;
          const note = cue.children[2] as THREE.Sprite;
          note.visible = heading !== null && headingOnly;
          if (note.visible) {
            const noteHeight = view * LABEL_PIXELS / size.height;
            note.scale.set(noteHeight * LABEL_WIDTH / LABEL_HEIGHT, noteHeight, 1);
            note.position.set(Math.max(metres, view * .2), 0, 0);
            note.material.opacity = fade;
          }
        });
        const named: { x: number; y: number; right: number }[] = [];
        const placeLabel = (position: THREE.Vector3, label: THREE.Sprite, texture: THREE.Texture, iconRadiusPx: number) => {
          const at = screen.copy(position).project(camera);
          const left = (at.x + 1) * size.width / 2, middle = (1 - at.y) * size.height / 2;
          const boxLeft = left + iconRadiusPx + LABEL_GAP;
          const boxRight = boxLeft + (texture.userData.pixels as number);
          const row = LABEL_ROWS.find(n => named.every(o => Math.abs(o.y - (middle - n * LABEL_PIXELS)) >= LABEL_PIXELS - 1
            || o.x > boxRight || o.right < boxLeft)) ?? 0;
          named.push({ x: boxLeft, y: middle - row * LABEL_PIXELS, right: boxRight });
          label.center.set(-(iconRadiusPx + LABEL_GAP) / LABEL_FULL_WIDTH_PX, LABEL_ANCHOR.y - row);
        };
        gadgets.forEach(({x,y,z,held,track}) => {
          if (visibleFloors && !visibleFloors.includes(floorForZ(z, floors) ?? '')) return;
          const diamond = group.children[signals.capacity+track] as THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
          diamond.visible = true;
          diamond.position.set(x,y,z+.24);
          diamond.scale.setScalar(pulse*.56);
          diamond.material.opacity = held ? .5 : 1;
          const label = diamond.children[0] as THREE.Sprite;
          // Keep the last-known diamond, but reserve owner labels for live tracks.
          label.visible = !held;
          if (held) return;
          const view = camera instanceof THREE.OrthographicCamera ? (camera.top-camera.bottom) / camera.zoom
            : 2 * camera.position.distanceTo(diamond.position) * Math.tan(THREE.MathUtils.degToRad((camera as THREE.PerspectiveCamera).fov/2));
          const height = view * LABEL_PIXELS / size.height / diamond.scale.x;
          label.scale.set(height * LABEL_WIDTH / LABEL_HEIGHT, height, 1);
          const radiusPx = Math.max(7, diamond.scale.x * size.height / view);
          placeLabel(diamond.position, label, labels[track], radiusPx);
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
        const occupied: { x: number; y: number; radius: number }[] = [];
        const ordered = candidates.slice().sort((a, b) =>
          Number(candidateCue(time - b.time).held) - Number(candidateCue(time - a.time).held));
        ordered.forEach(candidate => {
          if (visibleFloors && !visibleFloors.includes(floorForZ(candidate.z, floors) ?? '')) return;
          const cue = group.children[candidateBase + candidate.index] as THREE.Group;
          const icon = cue.children[0] as THREE.Sprite;
          const label = cue.children[1] as THREE.Sprite;
          const ring = cue.children[2] as THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
          const stem = cue.children[3] as THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
          const leader = cue.children[4] as THREE.LineSegments<THREE.BufferGeometry, THREE.LineBasicMaterial>;
          const anchor = cue.position.set(candidate.x, candidate.y, candidate.z + .18);
          const style = candidateCue(time - candidate.time);
          const at = screen.copy(anchor).project(camera);
          const x = (at.x + 1) * size.width / 2, y = (1 - at.y) * size.height / 2;
          const edgePx = style.iconPixels * style.emphasis;
          const radius = edgePx * .65;
          const iconRadiusPx = edgePx / 2;
          // Only anchors whose icon intersects the camera view can reserve screen space.
          if (at.z < -1 || at.z > 1 || x + iconRadiusPx <= 0 || x - iconRadiusPx >= size.width
            || y + iconRadiusPx <= 0 || y - iconRadiusPx >= size.height) {
            cue.visible = false;
            return;
          }
          // History stays quiet and yields space; fresh observations offset with a leader.
          const slot = placeCue(x, y, radius, occupied, { x0: 0, y0: 0, x1: size.width, y1: size.height });
          if (!slot || (style.held && (slot.dx !== 0 || slot.dy !== 0))) { cue.visible = false; return; }
          occupied.push({ x: slot.x, y: slot.y, radius });
          cue.visible = true;
          ring.visible = stem.visible = !style.held;
          ring.position.set(0, 0, -.14);
          const view = camera instanceof THREE.OrthographicCamera ? (camera.top - camera.bottom) / camera.zoom
            : 2 * camera.position.distanceTo(anchor) * Math.tan(THREE.MathUtils.degToRad((camera as THREE.PerspectiveCamera).fov / 2));
          const worldPerPx = view / size.height;
          basis.setFromMatrixColumn(camera.matrixWorld, 0);
          up.setFromMatrixColumn(camera.matrixWorld, 1);
          shift.copy(basis).multiplyScalar(slot.dx * worldPerPx).addScaledVector(up, -slot.dy * worldPerPx);
          icon.position.copy(shift);
          label.position.copy(shift);
          leader.visible = slot.dx !== 0 || slot.dy !== 0;
          if (leader.visible) {
            const positions = leader.geometry.getAttribute('position') as THREE.BufferAttribute;
            positions.setXYZ(0, 0, 0, 0);
            positions.setXYZ(1, shift.x, shift.y, shift.z);
            positions.needsUpdate = true;
          }
          const textures = icons.get(candidate.label)!;
          icon.material.map = style.held ? textures.held ?? textures.fresh : textures.fresh;
          icon.material.opacity = style.held ? HELD_OPACITY : 1;
          const edge = view * edgePx / size.height;
          icon.scale.set(edge, edge, 1);
          ring.scale.setScalar(pulse * style.ringScale);
          ring.material.opacity = style.ringOpacity;
          ring.material.color.set(style.held ? '#c99a46' : '#ffd166');
          stem.scale.set(1, 1, style.held ? .45 : .9);
          stem.material.opacity = style.held ? .22 : .8;
          stem.material.color.set(style.held ? '#c99a46' : '#ffd166');
          label.visible = !style.held;
          if (!label.visible) return;
          const height = view * LABEL_PIXELS / size.height;
          label.scale.set(height * LABEL_WIDTH / LABEL_HEIGHT, height, 1);
          placeLabel(shift.add(anchor), label, candidateLabels[candidate.index], iconRadiusPx);
        });
      }
    }
  });
  return (
    <group ref={activity}>
      {Array.from({ length: signals.capacity }, (_,i) => <group key={'shot-'+i}>
        <sprite raycast={ignore} renderOrder={11}>
          <spriteMaterial map={flash} transparent depthTest={false} depthWrite={false} toneMapped={false} fog={false} />
        </sprite>
        <mesh geometry={facing} raycast={ignore} renderOrder={10}>
          <meshBasicMaterial vertexColors transparent depthTest={false} depthWrite={false} toneMapped={false} fog={false} />
        </mesh>
        <sprite center={NOTE_ANCHOR} raycast={ignore} renderOrder={12} visible={false}>
          <spriteMaterial map={headingOnlyLabel} transparent depthTest={false} depthWrite={false} toneMapped={false} fog={false} />
        </sprite>
      </group>)}
      {signals.tracks.map((_,i) => <mesh key={'device-'+i} renderOrder={18}>
        <octahedronGeometry />
        <meshBasicMaterial color="#48ffd0" transparent depthTest={false} toneMapped={false} depthWrite={false} fog={false} />
        <sprite center={LABEL_ANCHOR} raycast={ignore} renderOrder={19}>
          <spriteMaterial map={labels[i]} transparent depthTest={false} depthWrite={false} toneMapped={false} fog={false} />
        </sprite>
      </mesh>)}
      {effects.map((e,i) => <mesh key={'effect-'+i} renderOrder={14}>
        {e.kind === 'smoke' ? <sphereGeometry args={[1,24,16]} /> : <octahedronGeometry />}
        <meshBasicMaterial color="#ce9aff" transparent toneMapped={false} depthWrite={false} fog={false} />
      </mesh>)}
      {signals.candidates.map((candidate,i) => <group key={'candidate-'+i}>
        <sprite renderOrder={20} raycast={ignore}>
          <spriteMaterial map={icons.get(candidate.label)!.fresh} transparent depthTest={false} toneMapped={false} depthWrite={false} fog={false} />
        </sprite>
        <sprite center={LABEL_ANCHOR} raycast={ignore} renderOrder={21}>
          <spriteMaterial map={candidateLabels[i]} transparent depthTest={false} depthWrite={false} toneMapped={false} fog={false} />
        </sprite>
        <mesh geometry={cueRing} position={[0, 0, -.14]} renderOrder={17} raycast={ignore}>
          <meshBasicMaterial color="#ffd166" transparent opacity={.8} depthTest={false} depthWrite={false}
            side={THREE.DoubleSide} toneMapped={false} fog={false} />
        </mesh>
        <mesh geometry={cueStem} position={[0, 0, .25]} renderOrder={16} raycast={ignore}>
          <meshBasicMaterial color="#ffd166" transparent opacity={.8} depthTest={false} depthWrite={false}
            toneMapped={false} fog={false} />
        </mesh>
        <lineSegments geometry={leaders[i]} frustumCulled={false} renderOrder={16} raycast={ignore}>
          <lineBasicMaterial color="#ffd166" transparent opacity={.9} depthTest={false} depthWrite={false}
            toneMapped={false} fog={false} />
        </lineSegments>
      </group>)}
    </group>
  );
}
