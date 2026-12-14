import * as THREE from 'three';
import type { Map3DFloor, Vec2 } from '../types';

/** Use the same texture coordinates with or without stair and hatch cuts. */
export function slabGeometry(floor: Map3DFloor, openings: Vec2[][], patch?: { outline: Vec2[] }) {
  if (!floor.imageCorners) return null;
  const [tl, tr, br, bl] = floor.imageCorners;
  const z = floor.zBase + 0.005;
  if (openings?.length || patch) {
    const path = (points: Vec2[]) => points.map(([x, y]) => new THREE.Vector2(x, y));
    const shape = new THREE.Shape(path(patch?.outline ?? [tl, tr, br, bl]));
    for (const opening of openings ?? []) shape.holes.push(new THREE.Path(path(opening)));
    const g = new THREE.ShapeGeometry(shape);
    const pos = g.getAttribute('position'), uv = g.getAttribute('uv');
    const ux = tr[0] - tl[0], uy = tr[1] - tl[1], vx = bl[0] - tl[0], vy = bl[1] - tl[1];
    const det = ux * vy - uy * vx;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i) - tl[0], y = pos.getY(i) - tl[1];
      uv.setXY(i, (x * vy - y * vx) / det, 1 - (ux * y - uy * x) / det);
    }
    return g.translate(0, 0, z);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([...tl, z, ...tr, z, ...br, z, ...bl, z], 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 1, 1, 1, 1, 0, 0, 0], 2));
  g.setAttribute('normal', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1], 3));
  // Winding chosen so the face points +z whichever way the sheet maps.
  const cross = (tr[0] - tl[0]) * (bl[1] - tl[1]) - (tr[1] - tl[1]) * (bl[0] - tl[0]);
  g.setIndex(cross < 0 ? [0, 3, 1, 1, 3, 2] : [0, 1, 3, 1, 2, 3]);
  return g;
}
