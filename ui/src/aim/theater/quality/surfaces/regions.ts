/**
 * Floor and wall finishes as masks over the floor plane. Coordinates given to a pack are
 * sheet pixels; the published floor footprint decides inside and outside, and the region
 * polygons only pick the material, so doorways and wall undersides never open onto a void.
 * Finishes are a reading of one overhead sheet, not surveyed materials.
 */
import type { Vec2 } from '../../../types';
import type { FloorFinish, FloorPack, WallFinish } from '../pack.ts';
import { periodicNoise } from './textures.ts';

export interface FloorMask {
  /** RGBA: floor layer index in R, grime in G, inside-building flag in B. */
  data: Uint8Array;
  /** RGBA: sRGB tint in RGB, 255 in A where a region is tinted; null when none is. */
  tint: Uint8Array | null;
  width: number;
  height: number;
  /** x, y, width, depth in world metres; row 0 is the lowest y. */
  bounds: [number, number, number, number];
}

/** Even-odd scanline fill; calls `paint` for every texel whose centre is inside the world polygon. */
export function fillPolygon(mask: Pick<FloorMask, 'width' | 'height' | 'bounds'>, polygon: Vec2[],
  paint: (index: number, x: number, y: number) => void) {
  const { width, height, bounds: [x0, y0, w, d] } = mask;
  const points = polygon.map(([x, y]) => [(x - x0) / w * width, (y - y0) / d * height]);
  const ys = points.map(p => p[1]!);
  for (let row = Math.max(0, Math.floor(Math.min(...ys))); row < Math.min(height, Math.ceil(Math.max(...ys))); row++) {
    const scan = row + .5;
    const hits: number[] = [];
    for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
      const [ax, ay] = points[i]!, [bx, by] = points[j]!;
      if ((ay! > scan) !== (by! > scan)) hits.push(ax! + (scan - ay!) / (by! - ay!) * (bx! - ax!));
    }
    hits.sort((a, b) => a - b);
    for (let k = 0; k + 1 < hits.length; k += 2) {
      for (let column = Math.max(0, Math.ceil(hits[k]! - .5)); column < Math.min(width, hits[k + 1]! - .5); column++) {
        paint(row * width + column, x0 + (column + .5) / width * w, y0 + (row + .5) / height * d);
      }
    }
  }
}

/** The published outline can carry needle-thin spurs; painted, they float in the void as bars. */
export function trimSpikes(outline: Vec2[], degrees = 8): Vec2[] {
  const limit = Math.cos(degrees * Math.PI / 180);
  return outline.filter((p, i) => {
    const a = outline.at(i - 1)!, b = outline[(i + 1) % outline.length]!;
    const ax = a[0] - p[0], ay = a[1] - p[1], bx = b[0] - p[0], by = b[1] - p[1];
    const lengths = Math.hypot(ax, ay) * Math.hypot(bx, by);
    return !lengths || (ax * bx + ay * by) / lengths < limit;
  });
}

export function maskBounds(footprint: Vec2[], pad = 1): FloorMask['bounds'] {
  const xs = footprint.map(p => p[0]), ys = footprint.map(p => p[1]);
  const x = Math.min(...xs) - pad, y = Math.min(...ys) - pad;
  return [x, y, Math.max(...xs) + pad - x, Math.max(...ys) + pad - y];
}

export const rgb = (hex: string): [number, number, number] => {
  const value = parseInt(hex.slice(1), 16);
  return [value >> 16 & 255, value >> 8 & 255, value & 255];
};

/** `layers` is the upload order of the floor textures; the first is the default. */
export function floorMask(footprint: Vec2[], project: (point: Vec2) => Vec2,
  floor: Pick<FloorPack, 'regions' | 'stains' | 'voids' | 'extraFloor'>, layers: readonly FloorFinish[], metresPerTexel = .04): FloorMask {
  const extra = (floor.extraFloor ?? []).map(polygon => polygon.map(project));
  const bounds = maskBounds([...footprint, ...extra.flat()]);
  const width = Math.ceil(bounds[2] / metresPerTexel), height = Math.ceil(bounds[3] / metresPerTexel);
  const data = new Uint8Array(width * height * 4);
  const tint = floor.regions.some(region => region.tint) ? new Uint8Array(width * height * 4) : null;
  const mask = { data, tint, width, height, bounds };
  const blotch = periodicNoise(48, 211), fleck = periodicNoise(210, 223);
  for (const polygon of [trimSpikes(footprint), ...extra]) fillPolygon(mask, polygon, (i) => {
    data[i * 4 + 2] = 255;
    data[i * 4 + 1] = 90;
    data[i * 4 + 3] = 255;
  });
  for (const region of floor.regions) {
    const layer = Math.max(0, layers.indexOf(region.finish));
    const colour = region.tint ? rgb(region.tint) : null;
    fillPolygon(mask, region.polygon.map(project), (i) => {
      data[i * 4] = layer;
      data[i * 4 + 1] = Math.round(region.grime * 160);
      if (tint) tint.set(colour ? [...colour, 255] : [0, 0, 0, 0], i * 4);
    });
  }
  // Inside the floor with alpha 0: the slab shader leaves it open.
  for (const polygon of floor.voids ?? []) fillPolygon(mask, polygon.map(project), (i) => {
    data[i * 4 + 2] = 255;
    data[i * 4 + 3] = 0;
  });
  const stains = floor.stains.map(({ at, radius, strength }) => {
    const centre = project(at), edge = project([at[0] + radius[0], at[1] + radius[1]]);
    return { centre, rx: Math.abs(edge[0] - centre[0]), ry: Math.abs(edge[1] - centre[1]), strength };
  });
  for (let row = 0, i = 0; row < height; row++) for (let column = 0; column < width; column++, i++) {
    if (!data[i * 4 + 2]) continue;
    const x = bounds[0] + (column + .5) / width * bounds[2], y = bounds[1] + (row + .5) / height * bounds[3];
    // Wear breaks up over a few metres so no room reads as one flat value.
    const n = blotch(x / 37, y / 37) * .7 + fleck(x / 41, y / 41) * .3;
    let grime = data[i * 4 + 1]! / 255 * (.35 + 1.3 * n);
    for (const stain of stains) {
      const dx = (x - stain.centre[0]) / stain.rx, dy = (y - stain.centre[1]) / stain.ry;
      const fall = 1 - (dx * dx + dy * dy) - (fleck(x / 9, y / 9) - .5) * 1.1;
      if (fall > 0) grime += stain.strength * Math.min(1, fall * 1.8);
    }
    data[i * 4 + 1] = Math.round(Math.min(1, grime) * 255);
  }
  return mask;
}

/**
 * Which finish a wall face takes, by the room it looks into. RGB is the sRGB tint; A is
 * the wall layer, plus 128 where tinted. Room shapes are the floor regions, which reach
 * the wall centres; a room with a finish but no region uses its inner outline.
 */
export function wallMask(bounds: FloorMask['bounds'], project: (point: Vec2) => Vec2,
  floor: Pick<FloorPack, 'regions' | 'walls' | 'rooms'>, layers: readonly WallFinish[], metresPerTexel = .04) {
  const width = Math.ceil(bounds[2] / metresPerTexel), height = Math.ceil(bounds[3] / metresPerTexel);
  const data = new Uint8Array(width * height * 4);
  const mask = { data, width, height, bounds };
  for (const wall of floor.walls) {
    const colour = wall.tint ? rgb(wall.tint) : null;
    const value = [...colour ?? [0, 0, 0], Math.max(0, layers.indexOf(wall.finish)) + (colour ? 128 : 0)];
    const regions = floor.regions.filter(region => region.room === wall.room).map(region => region.polygon);
    const room = floor.rooms[wall.room];
    for (const polygon of regions.length ? regions : room ? [room] : []) {
      fillPolygon(mask, polygon.map(project), (i) => data.set(value, i * 4));
    }
  }
  return mask;
}
