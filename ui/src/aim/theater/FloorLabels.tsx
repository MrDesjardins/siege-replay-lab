import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { labelWidth, roomLabels, siteBombs } from '../../lib/roomLabels';
import { LABEL_FONT } from '../../lib/vectorPlan';
import type { Map3D, Map3DFloor } from '../types';

/** Above the slab, hatch lids and flat interior references, below anything that stands on the floor. */
const LIFT = .06;
const ROW = 64, PAD = 8, ATLAS = 1024;

/** Every label of a floor in one texture and one draw call, lying on the slab and reading the way the sheet does. */
function printedLabels(map: Map3D, floor: Map3DFloor) {
  const labels = roomLabels(map, floor);
  if (!labels.length || !floor.imageCorners) return null;
  const canvas = document.createElement('canvas');
  canvas.width = ATLAS;
  canvas.height = labels.length * ROW;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'center';
  ctx.lineJoin = 'round';
  ctx.lineWidth = 9;
  ctx.strokeStyle = 'rgba(8,14,22,.9)';
  ctx.fillStyle = '#eef5fc';
  const [tl, tr, , bl] = floor.imageCorners;
  const right = new THREE.Vector2(tr[0] - tl[0], tr[1] - tl[1]).normalize();
  const up = new THREE.Vector2(tl[0] - bl[0], tl[1] - bl[1]).normalize();
  const position: number[] = [], uv: number[] = [], index: number[] = [];
  labels.forEach(({ text, at, size }, row) => {
    // Long names shrink to the atlas width; the quad keeps the printed proportions.
    const font = Math.min(ROW - 2 * PAD, (ATLAS - 4 * PAD) / labelWidth(text, 1));
    const ink = Math.min(ATLAS, labelWidth(text, font) + 4 * PAD), y = (row + .5) * ROW;
    ctx.font = `600 ${font}px ${LABEL_FONT}`;
    ctx.strokeText(text, ATLAS / 2, y, ink - 4 * PAD);
    ctx.fillText(text, ATLAS / 2, y, ink - 4 * PAD);
    const unit = size / font, w = ink * unit / 2, h = ROW * unit / 2;
    for (const [sx, sy] of [[-1, 1], [1, 1], [1, -1], [-1, -1]]) {
      position.push(at[0] + right.x * sx * w + up.x * sy * h, at[1] + right.y * sx * w + up.y * sy * h, 0);
      uv.push(.5 + sx * ink / ATLAS / 2, 1 - (row + (sy > 0 ? 0 : 1)) / labels.length);
    }
    const n = row * 4;
    index.push(n, n + 2, n + 1, n, n + 3, n + 2);
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.setIndex(index);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return { geometry, texture };
}

const ignore = () => undefined;

/** Room names, and the round site's two bomb spots, printed on a floor. Never hit by picking or camera rays. */
export function FloorLabels({ map, floor, site, showRoomLabels = true }: {
  map: Map3D; floor: Map3DFloor; site?: string | null; showRoomLabels?: boolean;
}) {
  const print = useMemo(() => showRoomLabels ? printedLabels(map, floor) : null, [map, floor, showRoomLabels]);
  useEffect(() => () => { print?.geometry.dispose(); print?.texture.dispose(); }, [print]);
  // Nighthaven's own printed diamonds are already stamped on its sheet.
  const bombs = useMemo(() => map.map === 'nighthaven' ? [] : siteBombs(map, floor, site), [map, floor, site]);
  return <group position={[0, 0, floor.zBase + LIFT]}>
    {print && <mesh name="Room labels" geometry={print.geometry} raycast={ignore} renderOrder={1}>
      <meshBasicMaterial map={print.texture} transparent depthWrite={false} toneMapped={false} side={THREE.DoubleSide} />
    </mesh>}
    {bombs.map(([x, y]) => <mesh key={`${x}:${y}`} position={[x, y, 0]} raycast={ignore} renderOrder={1}>
      <circleGeometry args={[.8, 4]} />
      <meshBasicMaterial color="#ffd23f" transparent opacity={.9} depthWrite={false} toneMapped={false} side={THREE.DoubleSide} />
    </mesh>)}
  </group>;
}
