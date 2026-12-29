import * as THREE from 'three';

/** Top-down silhouette of prop geometry below `ceiling` metres above the floor. */
export function silhouette(solids: THREE.Object3D, floorZ: number, ceiling: number, ctx: CanvasRenderingContext2D) {
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  const local = new THREE.Matrix4(), world = new THREE.Matrix4();
  solids.updateWorldMatrix(true, true);
  ctx.beginPath();
  solids.traverse(object => {
    const mesh = object as THREE.Mesh;
    if (!mesh.isMesh || mesh.userData.textile) return;
    const position = mesh.geometry.getAttribute('position'), index = mesh.geometry.getIndex();
    const count = index?.count ?? position.count;
    const instances = mesh instanceof THREE.InstancedMesh ? mesh.count : 1;
    for (let n = 0; n < instances; n++) {
      world.copy(mesh.matrixWorld);
      if (mesh instanceof THREE.InstancedMesh) { mesh.getMatrixAt(n, local); world.multiply(local); }
      for (let i = 0; i < count; i += 3) {
        a.fromBufferAttribute(position, index ? index.getX(i) : i).applyMatrix4(world);
        b.fromBufferAttribute(position, index ? index.getX(i + 1) : i + 1).applyMatrix4(world);
        c.fromBufferAttribute(position, index ? index.getX(i + 2) : i + 2).applyMatrix4(world);
        if (Math.min(a.z, b.z, c.z) - floorZ > ceiling) continue;
        const turn = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
        if (Math.abs(turn) < 1e-7) continue;
        // One winding for every triangle, so overlaps add up under the non-zero rule.
        ctx.moveTo(a.x, a.y);
        if (turn > 0) { ctx.lineTo(b.x, b.y); ctx.lineTo(c.x, c.y); } else { ctx.lineTo(c.x, c.y); ctx.lineTo(b.x, b.y); }
      }
    }
  });
  // fill() closes every subpath. closePath() per triangle took seconds on a floor of props:
  // the canvas cost grew with the square of the triangle count.
  ctx.fill();
}

type Bounds = readonly [x: number, y: number, width: number, depth: number];
/** Contact texels per metre: the longer side of the floor gets this many in all. */
const CONTACT_SIZE = 1024;
export const contactScale = ([, , width, depth]: Bounds) => CONTACT_SIZE / Math.max(width, depth);
const drawn = new WeakMap<THREE.Object3D, { key: string; canvas: HTMLCanvasElement }>();

/**
 * The contact shade under a prop set. Props do not move, so it is drawn once per prop set and
 * reused when the wall contact is rebuilt, as it is on every change between cutaway and
 * full-height cameras.
 */
export function propGrounding(solids: THREE.Object3D, floorZ: number, [x, y, width, depth]: Bounds, scale: number,
  createCanvas = () => document.createElement('canvas')): HTMLCanvasElement | null {
  const key = [floorZ, x, y, width, depth, scale].join();
  const held = drawn.get(solids);
  if (held?.key === key) return held.canvas;
  const canvas = createCanvas(), scratch = createCanvas();
  canvas.width = scratch.width = Math.ceil(width * scale);
  canvas.height = scratch.height = Math.ceil(depth * scale);
  const under = canvas.getContext('2d'), temp = scratch.getContext('2d');
  if (!under || !temp) return null;
  for (const [ceiling, blur, alpha] of [[.09, .045, .55], [.55, .16, .42]] as const) {
    temp.resetTransform();
    temp.clearRect(0, 0, scratch.width, scratch.height);
    temp.setTransform(scale, 0, 0, -scale, -x * scale, scratch.height + y * scale);
    temp.fillStyle = '#000';
    silhouette(solids, floorZ, ceiling, temp);
    under.filter = `blur(${(blur * scale).toFixed(1)}px)`;
    under.globalAlpha = alpha;
    under.drawImage(scratch, 0, 0);
  }
  drawn.set(solids, { key, canvas });
  return canvas;
}
