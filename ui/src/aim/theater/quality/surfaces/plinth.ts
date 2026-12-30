/** The foundation under a dressed floor: the edge of the miniature against the void. */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Vec2 } from '../../../types';
import { trimSpikes } from './regions.ts';

/**
 * The lowest floor gets a solid bevelled block. A floor with rooms below gets only a band
 * along its outline, so stair openings and dropped hatches show the void, not a lid.
 */
export function buildPlinth(footprint: Vec2[], floorZ: number, solid = true) {
  const outline = trimSpikes(footprint);
  let geometry: THREE.BufferGeometry;
  if (solid) {
    const shape = new THREE.Shape(outline.map(([x, y]) => new THREE.Vector2(x, y)));
    // The bevel grows the outline outwards, past the outer walls' thickness.
    geometry = new THREE.ExtrudeGeometry(shape, { depth: .2, bevelEnabled: true, bevelThickness: .1, bevelSize: .42, bevelSegments: 2 });
    geometry.translate(0, 0, floorZ - .34);
  } else {
    const edges = outline.map((a, i) => {
      const b = outline[(i + 1) % outline.length]!;
      const dx = b[0] - a[0], dy = b[1] - a[1];
      const edge = new THREE.BoxGeometry(Math.hypot(dx, dy) + .5, .5, .3);
      edge.rotateZ(Math.atan2(dy, dx));
      edge.translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, floorZ - .19);
      return edge;
    });
    geometry = mergeGeometries(edges, false)!;
    edges.forEach(edge => edge.dispose());
  }
  // Pushed back in depth so it never fights the floor above it at a distance.
  const material = new THREE.MeshStandardMaterial({ color: '#2a2724', roughness: .95, metalness: 0,
    polygonOffset: true, polygonOffsetFactor: 3, polygonOffsetUnits: 6 });
  material.name = 'Detailed plinth';
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'Detailed plinth';
  mesh.raycast = () => undefined;
  mesh.userData.recapProp = true;
  mesh.receiveShadow = true;
  return { mesh, release() { geometry.dispose(); }, dispose() { geometry.dispose(); material.dispose(); } };
}
