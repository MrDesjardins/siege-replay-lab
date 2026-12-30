/**
 * Tidy flights for Detailed. The published stair cells are mined from saved climbs; they
 * stay ray tested but are not painted where a flight covers them. A pack's runs take the
 * median mined height of every 0.25 m slice, so figures, which stand on the mined cells,
 * stand on these boards. Cells no board covers are drawn as their own boards in the same
 * material. Run outlines are world metres, heights are metres above the floor.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { stairBlocks, type BlueprintStair } from '../../mapSurfaces.ts';
import type { StairRun, Stairwell } from '../pack.ts';
import { surface, TEXTURE_SIZE, type SurfaceName } from './textures.ts';

export type { StairRun, Stairwell };

/** A column is covered when a board under it is within this of its mined height. */
export const STAIR_TOLERANCE = .25;
/** A flight replaces mined cells only when its boards cover at least this share of them. */
const STAIR_COVERAGE = .95;

export interface Tread {
  /** Centre and size of the tread top, world metres. */
  x: number; y: number; width: number; depth: number;
  /** Metres above the floor. */
  top: number;
}

/** Boards of a run from its foot: neighbouring slices of one height make one board. */
export function treads({ box: [x0, y0, x1, y1], climb, heights }: StairRun): Tread[] {
  if (!climb) return [{ x: (x0 + x1) / 2, y: (y0 + y1) / 2, width: x1 - x0, depth: y1 - y0, top: heights[0] }];
  const going = (climb === 'E' || climb === 'W' ? x1 - x0 : y1 - y0) / heights.length;
  const out: Tread[] = [];
  for (let i = 0; i < heights.length;) {
    let j = i + 1;
    while (j < heights.length && heights[j] === heights[i]) j++;
    const s = (i + j) / 2 * going, length = (j - i) * going, top = heights[i];
    if (climb === 'E') out.push({ x: x0 + s, y: (y0 + y1) / 2, width: length, depth: y1 - y0, top });
    else if (climb === 'W') out.push({ x: x1 - s, y: (y0 + y1) / 2, width: length, depth: y1 - y0, top });
    else if (climb === 'N') out.push({ x: (x0 + x1) / 2, y: y0 + s, width: x1 - x0, depth: length, top });
    else out.push({ x: (x0 + x1) / 2, y: y1 - s, width: x1 - x0, depth: length, top });
    i = j;
  }
  return out;
}

/** Mined columns with no board under them near their height. */
export function uncoveredColumns(stair: BlueprintStair, well: Stairwell): BlueprintStair['columns'] {
  const boards = well.runs.flatMap(treads);
  return stair.columns.filter(column => !boards.some(board =>
    Math.abs(column.x - board.x) <= board.width / 2 + 1e-6 && Math.abs(column.y - board.y) <= board.depth / 2 + 1e-6
    && Math.abs(column.top - column.bottom - board.top) <= STAIR_TOLERANCE));
}

/** The flight that stands in for a mined flight from this floor, or null to keep the mined columns. */
export function redrawn(stair: BlueprintStair, floor: number, wells: Stairwell[]): Stairwell | null {
  if (stair.from !== floor || !stair.drawFlight || !stair.columns.length) return null;
  return wells.find(well =>
    uncoveredColumns(stair, well).length <= stair.columns.length * (1 - STAIR_COVERAGE)) ?? null;
}

/** World-metre UVs so one texture reads at the same scale on every face. */
function worldUVs(geometry: THREE.BufferGeometry, metres: number) {
  const position = geometry.getAttribute('position'), normal = geometry.getAttribute('normal'), uv = geometry.getAttribute('uv');
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i), y = position.getY(i), z = position.getZ(i);
    const nx = Math.abs(normal.getX(i)), nz = Math.abs(normal.getZ(i));
    uv.setXY(i, (nz > .5 ? x : nx > .5 ? y : x) / metres, (nz > .5 ? y : z) / metres);
  }
  return geometry;
}

function box(width: number, depth: number, height: number, x: number, y: number, z: number) {
  return new THREE.BoxGeometry(width, depth, height).translate(x, y, z);
}

function texture(name: SurfaceName) {
  const { albedo, metres } = surface(name);
  const map = new THREE.DataTexture(albedo, TEXTURE_SIZE, TEXTURE_SIZE);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.magFilter = THREE.LinearFilter;
  map.generateMipmaps = true;
  map.anisotropy = 8;
  map.colorSpace = THREE.SRGBColorSpace;
  map.needsUpdate = true;
  return { map, metres };
}

const noRaycast = () => undefined;

/** Run outlines lie on mined cell edges, which reach into walls. Structure under the boards
 * stays this far inside them, so it never shows through a wall face. */
const INSET = .1;

export function buildStairs(floorZ: number, wells: Stairwell[], lit: THREE.Material['onBeforeCompile'],
  leftovers: { well: Stairwell; stair: BlueprintStair }[] = []) {
  const group = new THREE.Group();
  group.name = 'Detailed stair flights';
  const materials: THREE.Material[] = [];
  const wood = texture('plank'), concrete = texture('concrete');
  const buffers: { dispose(): void }[] = [wood.map, concrete.map];
  type Part = 'tread' | 'nosing' | 'frame' | 'step';
  const parts: Record<Part, THREE.BufferGeometry[]> = { tread: [], nosing: [], frame: [], step: [] };
  for (const well of wells) {
    for (const run of well.runs) {
      const [x0, y0, x1, y1] = run.box;
      const alongX = run.climb === 'E' || run.climb === 'W';
      /** Towards the foot of the run. */
      const sign = run.climb === 'E' || run.climb === 'N' ? -1 : 1;
      for (const step of treads(run)) {
        const top = floorZ + step.top;
        if (well.look === 'concrete') {
          const height = Math.max(.1, step.top);
          parts.step.push(box(step.width + .005, step.depth + .005, height, step.x, step.y, top - height / 2));
          continue;
        }
        if (!run.climb) {
          parts.tread.push(box(step.width - .14, step.depth - .08, .065, step.x, step.y, top - .032));
          parts.frame.push(box(x1 - x0 - 2 * INSET, y1 - y0 - 2 * INSET, .13, step.x, step.y, top - .13));
          continue;
        }
        // Board with a nosing over a recessed riser; open underneath, like the mined flight.
        // A shadow gap between boards keeps each step countable from above.
        const gap = .05;
        parts.tread.push(box(step.width - (alongX ? gap : .14), step.depth - (alongX ? .14 : gap), .065, step.x, step.y, top - .032));
        parts.nosing.push(box(alongX ? .045 : step.width - .14, alongX ? step.depth - .14 : .045, .012,
          step.x + (alongX ? sign * (step.width - gap - .045) / 2 : 0), step.y + (alongX ? 0 : sign * (step.depth - gap - .045) / 2), top + .004));
        parts.frame.push(box(alongX ? .03 : step.width - .16, alongX ? step.depth - .16 : .03, .15,
          step.x + (alongX ? sign * (step.width / 2 - .05) : 0), step.y + (alongX ? 0 : sign * (step.depth / 2 - .05)), top - .14));
        // Side strings follow the profile board by board.
        for (const side of [0, 1]) {
          const edge = .045 + INSET;
          parts.frame.push(box(alongX ? step.width + .01 : .08, alongX ? .08 : step.depth + .01, .21,
            alongX ? step.x : side ? x1 - edge : x0 + edge, alongX ? side ? y1 - edge : y0 + edge : step.y, top - .155));
        }
      }
    }
  }
  // Mined cells outside every board stay drawn: a board of the flight's own thickness for
  // wood, the solid tread for concrete.
  for (const { well, stair } of leftovers) {
    for (const block of stairBlocks(stair)) {
      const concreteStair = well.look === 'concrete';
      const height = concreteStair ? Math.max(.02, block.top - block.bottom) : .065;
      (concreteStair ? parts.step : parts.tread).push(
        box(block.width, block.depth, height, block.x, block.y, block.top - height / 2));
    }
  }
  const looks: Record<Part, { source: ReturnType<typeof texture>; color: string; roughness: number }> = {
    tread: { source: wood, color: '#f4ece0', roughness: .68 },
    nosing: { source: concrete, color: '#e4dccb', roughness: .6 },
    frame: { source: wood, color: '#82776c', roughness: .84 },
    step: { source: concrete, color: '#c9c6bf', roughness: .9 },
  };
  for (const key of Object.keys(parts) as Part[]) {
    if (!parts[key].length) continue;
    const { source, color, roughness } = looks[key];
    const merged = mergeGeometries(parts[key].map(g => worldUVs(g, source.metres)))!;
    parts[key].forEach(g => g.dispose());
    const material = new THREE.MeshStandardMaterial({ map: source.map, color, roughness });
    material.name = 'Detailed stair ' + key;
    material.onBeforeCompile = lit;
    material.customProgramCacheKey = () => 'detail-lit';
    const mesh = new THREE.Mesh(merged, material);
    mesh.name = material.name;
    mesh.raycast = noRaycast;
    mesh.userData.recapProp = true;
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.renderOrder = 1;
    group.add(mesh);
    buffers.push(merged);
    materials.push(material);
  }
  const release = () => buffers.forEach(resource => resource.dispose());
  return {
    group,
    /** Frees GPU buffers and textures; a remount uploads them again. */
    release,
    dispose() { release(); materials.forEach(resource => resource.dispose()); },
  };
}
