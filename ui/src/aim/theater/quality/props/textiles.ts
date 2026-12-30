import * as THREE from 'three';
import type { Vec2 } from '../../../types';
import { noise } from './kit.ts';
import type { TextileRecord } from '../pack.ts';

export type TextileKind = TextileRecord['kind'];

/** Sutherland-Hodgman against the axis-aligned bounds of a room rectangle. */
export function clipToBox(polygon: Vec2[], [x0, y0, x1, y1]: [number, number, number, number]) {
  let out = polygon;
  for (const [axis, limit, sign] of [[0, x0, 1], [1, y0, 1], [0, x1, -1], [1, y1, -1]] as const) {
    const source = out;
    out = [];
    for (let i = 0; i < source.length; i++) {
      const a = source[i], b = source[(i + 1) % source.length];
      const da = (a[axis] - limit) * sign, db = (b[axis] - limit) * sign;
      if (da >= 0) out.push(a);
      if (da * db < 0) {
        const t = da / (da - db);
        out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
      }
    }
  }
  return out;
}

/**
 * A thin draped sheet over a world polygon. UVs run along the polygon's first
 * edge (u) and across it (v), normalised to its extent.
 */
export function drape(polygon: Vec2[], z: number, wrinkle: number, seed: number) {
  const [a, b] = polygon;
  const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const ux = (b[0] - a[0]) / length, uy = (b[1] - a[1]) / length;
  const local = polygon.map(([x, y]) => new THREE.Vector2((x - a[0]) * ux + (y - a[1]) * uy, -(x - a[0]) * uy + (y - a[1]) * ux));
  const u0 = Math.min(...local.map(p => p.x)), u1 = Math.max(...local.map(p => p.x));
  const v0 = Math.min(...local.map(p => p.y)), v1 = Math.max(...local.map(p => p.y));
  let triangles = THREE.ShapeUtils.triangulateShape(local, []).map(t => t.map(i => local[i].clone()));
  // Split the longest edge until facets are small enough to crinkle.
  const limit = wrinkle > 0 ? .17 : 1.2;
  for (let pass = 0; pass < 12; pass++) {
    const next: THREE.Vector2[][] = [];
    let split = false;
    for (const t of triangles) {
      const lengths = [t[0].distanceTo(t[1]), t[1].distanceTo(t[2]), t[2].distanceTo(t[0])];
      const i = lengths.indexOf(Math.max(...lengths));
      if (lengths[i] <= limit) { next.push(t); continue; }
      split = true;
      const p = t[i], q = t[(i + 1) % 3], r = t[(i + 2) % 3];
      const m = p.clone().add(q).multiplyScalar(.5);
      next.push([p, m, r], [m, q, r]);
    }
    triangles = next;
    if (!split) break;
  }
  const position: number[] = [], uv: number[] = [];
  for (const t of triangles) {
    const world = t.map(p => [a[0] + p.x * ux - p.y * uy, a[1] + p.x * uy + p.y * ux]);
    const cross = (world[1][0] - world[0][0]) * (world[2][1] - world[0][1]) - (world[1][1] - world[0][1]) * (world[2][0] - world[0][0]);
    for (const i of cross >= 0 ? [0, 1, 2] : [0, 2, 1]) {
      const [x, y] = world[i];
      const edge = Math.min(t[i].x - u0, u1 - t[i].x, t[i].y - v0, v1 - t[i].y);
      // Ridges of a folded sheet: two slanted waves, pinned flat at the hem.
      const fold = Math.sin(x * 9.1 + y * 3.3 + seed) * .5 + Math.sin(x * 2.7 - y * 11.7 + seed * 2) * .32
        + noise(Math.round(x * 40), Math.round(y * 40), seed) * .5;
      position.push(x, y, z + wrinkle * Math.max(0, fold + .55) * Math.min(1, Math.max(0, edge) * 5));
      uv.push((t[i].x - u0) / (u1 - u0), (t[i].y - v0) / (v1 - v0));
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.computeVertexNormals();
  return geometry;
}

type Pixel = [number, number, number];
const mix = (a: Pixel, b: Pixel, t: number): Pixel => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

const CRIMSON: Pixel = [134, 36, 32], RUST: Pixel = [172, 70, 46], CREAM: Pixel = [206, 178, 136], INDIGO: Pixel = [40, 40, 72];

/** Persian-style field: layered border bands, lattice ground and a stepped medallion. */
function rugPixel(u: number, v: number): Pixel {
  const edge = Math.min(u * 2.0, (1 - u) * 2.0, v, 1 - v);   // long side is about twice the short
  const cell = (s: number) => Math.abs((u * s * 2) % 1 - .5) + Math.abs((v * s) % 1 - .5);
  if (edge < .025) return CREAM;
  if (edge < .06) return INDIGO;
  if (edge < .15) return cell(14) < .28 ? CREAM : cell(14) < .5 ? INDIGO : CRIMSON;
  if (edge < .175) return CREAM;
  if (edge < .2) return INDIGO;
  const du = Math.abs(u - .5) * 2, dv = Math.abs(v - .5) * 2;
  const diamond = du * 1.15 + dv * 1.35 + Math.abs((du * 9) % 1 - .5) * .07;
  if (diamond < .16) return CREAM;
  if (diamond < .27) return INDIGO;
  if (diamond < .5) return cell(18) < .3 ? CREAM : CRIMSON;
  if (diamond < .58) return INDIGO;
  if (diamond < .86) return cell(16) < .26 ? CREAM : RUST;
  if (diamond < .93) return CREAM;
  const corner = (1 - du) * .8 + (1 - dv);
  if (corner < .36) return corner < .3 ? CREAM : INDIGO;
  return cell(12) < .24 ? INDIGO : cell(12) > .78 ? CREAM : CRIMSON;
}

/** Value noise over a unit lattice. */
function smooth(x: number, y: number) {
  const i = Math.floor(x), j = Math.floor(y), a = x - i, b = y - j;
  const ease = (t: number) => t * t * (3 - 2 * t);
  const top = noise(i, j, 5) + (noise(i + 1, j, 5) - noise(i, j, 5)) * ease(a);
  const bottom = noise(i, j + 1, 5) + (noise(i + 1, j + 1, 5) - noise(i, j + 1, 5)) * ease(a);
  return top + (bottom - top) * ease(b);
}

function tarpPixel(u: number, v: number, i: number, j: number): Pixel {
  const weave = (i % 4 < 2 ? 1 : -1) * (j % 4 < 2 ? 1 : -1) * 1;
  // Broad mottled sheen plus two straight fold lines, as a stored tarp keeps them.
  const mottle = (smooth(u * 7, v * 7) - .5) * 26 + (smooth(u * 19, v * 19) - .5) * 16;
  let color: Pixel = [56 + weave + mottle * .6, 80 + weave + mottle, 116 + weave + mottle * 1.2];
  const wander = (smooth(u * 5 + 3, v * 5) - .5) * .09 + (smooth(u * 14, v * 14 + 7) - .5) * .03;
  // Each fold is one soft lit side and one shaded side; they fade along their length.
  for (const [fold, strength, width, run] of [[u - .47 - v * .05, .18, .06, v], [v - .55 + u * .06, .13, .05, u],
    [u - v * .7 + .05, .1, .08, v], [u + v * .5 - 1.08, .09, .09, u]] as const) {
    const d = fold + wander;
    if (Math.abs(d) >= width) continue;
    const t = d / width, fade = .35 + .65 * smooth(run * 4 + width * 50, strength * 40);
    color = mix(color, t > 0 ? [84, 124, 184] : [28, 56, 108], strength * fade * Math.sin(Math.PI * Math.abs(t)));
  }
  const hem = Math.min(u, 1 - u, v, 1 - v);
  if (hem < .026) color = [38, 68, 118];
  const eyelet = (t: number) => Math.abs(t * 5 - Math.round(t * 5)) < .07;
  if (hem > .008 && hem < .022 && (u < .03 || u > .97 ? eyelet(v) : eyelet(u))) color = [176, 182, 188];
  return color;
}

function matPixel(_u: number, v: number, i: number, j: number): Pixel {
  const grain = (noise(i, j) - .5) * 18 + (i % 2 ? 4 : -4);
  const stripe = [0, 0, 1, 0, 2, 0, 0, 1, 1, 0, 2, 0, 1, 0][Math.floor(v * 14) % 14];
  const base: Pixel = stripe === 1 ? [142, 48, 46] : stripe === 2 ? [96, 90, 86] : [190, 180, 162];
  return [base[0] + grain, base[1] + grain, base[2] + grain];
}

const shade = (color: Pixel, k: number): Pixel => [color[0] * k, color[1] * k, color[2] * k];
function parse(hex: string): Pixel {
  const value = parseInt(hex.slice(1), 16);
  return [value >> 16 & 255, value >> 8 & 255, value & 255];
}

/** A plain carpet: fine pile with a narrow woven border. */
function plainPixel(u: number, v: number, i: number, j: number, base: Pixel = [112, 78, 62]): Pixel {
  const edge = Math.min(u, 1 - u, v, 1 - v);
  const tone = 1 + (noise(i, j, 9) - .5) * .2 + (smooth(u * 9, v * 9) - .5) * .12;
  return shade(base, tone * (edge < .05 ? .66 : edge < .075 ? 1.22 : 1));
}

/** Flattened cardboard: flat kraft paper, two flap creases and a strip of tape. */
function cardboardPixel(u: number, v: number, i: number, j: number, base: Pixel = [156, 118, 76]): Pixel {
  const tone = 1 + (noise(i, j, 3) - .5) * .13 + (smooth(u * 6, v * 6) - .5) * .16;
  const crease = Math.min(Math.abs(u - .34), Math.abs(u - .71)) < .008 ? .72 : 1;
  const tape = Math.abs(v - .5) < .045;
  return shade(base, tone * crease * (tape ? 1.17 : 1));
}

/** Ribbed rubber matting. */
function rubberPixel(u: number, v: number, i: number, j: number, base: Pixel = [50, 52, 56]): Pixel {
  const rib = (i % 8 < 4 ? 1.18 : .82) * (Math.min(u, 1 - u, v, 1 - v) < .04 ? .7 : 1);
  return shade(base, rib * (1 + (noise(i, j, 11) - .5) * .16));
}

/** Pattern per kind; `color` replaces the pattern's main colour. */
function paint(kind: TextileKind, color: Pixel | null): (u: number, v: number, i: number, j: number) => Pixel {
  if (kind === 'persian') return color ? (u, v) => {
    const c = rugPixel(u, v);
    return c === CRIMSON ? color : c === RUST ? shade(color, 1.3) : c;
  } : rugPixel;
  if (kind === 'striped') return color ? (u, v, i, j) => {
    const c = matPixel(u, v, i, j);
    // The red stripes take the colour; grey and linen ones stay.
    return c[0] - c[1] > 40 ? shade(color, c[0] / 142) : c;
  } : matPixel;
  if (kind === 'tarp') return color ? (u, v, i, j) => {
    const c = tarpPixel(u, v, i, j);
    return shade(color, (c[0] + c[1] + c[2]) / 252);
  } : tarpPixel;
  const fill = kind === 'plain' ? plainPixel : kind === 'cardboard' ? cardboardPixel : rubberPixel;
  return (u, v, i, j) => fill(u, v, i, j, color ?? undefined);
}

const RESOLUTION: Record<TextileKind, [number, number]> = {
  persian: [384, 192], tarp: [256, 256], striped: [64, 128], plain: [192, 192], cardboard: [128, 128], rubber: [128, 128],
};

/** Generated in memory, so the pattern also exists under Node and needs no asset. */
export function textileTexture(kind: TextileKind, color?: string) {
  const [width, height] = RESOLUTION[kind];
  const pixel = paint(kind, color ? parse(color) : null);
  const data = new Uint8Array(width * height * 4);
  for (let j = 0; j < height; j++) for (let i = 0; i < width; i++) {
    const [r, g, b] = pixel((i + .5) / width, (j + .5) / height, i, j);
    const wear = kind === 'persian' ? (noise(Math.floor(i / 2), Math.floor(j / 2)) - .5) * 20 : 0;
    data.set([r + wear, g + wear, b + wear].map(v => Math.max(0, Math.min(255, v))).concat(255), (j * width + i) * 4);
  }
  const texture = new THREE.DataTexture(data, width, height);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 8;
  texture.needsUpdate = true;
  return texture;
}
