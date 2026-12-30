/** Seeded, tileable surface textures, generated locally. Pure pixel data: no DOM, no network. */

import type { FloorFinish, WallFinish } from '../pack.ts';

export const TEXTURE_SIZE = 512;

export interface Surface {
  /** sRGB albedo in RGB, linear roughness in A. */
  albedo: Uint8Array;
  /** Tangent-space normal, 0..255. */
  normal: Uint8Array;
  /** Mean linear luminance of the albedo: a tint is applied relative to it. */
  mean: number;
  /** Metres covered by one repeat. */
  metres: number;
}

/** Every floor finish of the contract, in upload order. A floor uploads only those it uses. */
export const FLOOR_FINISHES = ['concrete', 'stone', 'tile', 'checker', 'wood', 'parquet', 'carpet', 'metal',
  'asphalt', 'grass', 'snow', 'sand'] as const satisfies readonly FloorFinish[];
export const WALL_FINISHES = ['plaster', 'block', 'brick', 'plank', 'panel', 'tile', 'metal'] as const satisfies readonly WallFinish[];
/** Tile and metal walls are different surfaces from the floors of the same name. */
export const wallSurface = (finish: WallFinish): SurfaceName =>
  finish === 'tile' ? 'walltile' : finish === 'metal' ? 'wallmetal' : finish;
export type SurfaceName = FloorFinish | 'plaster' | 'block' | 'brick' | 'plank' | 'panel' | 'walltile' | 'wallmetal';

export function seeded(seed: number) {
  let state = seed >>> 0 || 1;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ state >>> 15, 1 | state);
    t ^= t + Math.imul(t ^ t >>> 7, 61 | t);
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}

/** Periodic value noise over [0, 1)², `cells` lattice points per side. */
export function periodicNoise(cells: number, seed: number) {
  const random = seeded(seed);
  const lattice = Float32Array.from({ length: cells * cells }, () => random());
  const fade = (t: number) => t * t * (3 - 2 * t);
  return (u: number, v: number) => {
    const x = (u - Math.floor(u)) * cells, y = (v - Math.floor(v)) * cells;
    const i = Math.floor(x), j = Math.floor(y), fx = fade(x - i), fy = fade(y - j);
    // No helper closure here: this runs millions of times on the first Detailed entry.
    const west = i % cells, east = (i + 1) % cells, south = (j % cells) * cells, north = ((j + 1) % cells) * cells;
    const low = lattice[south + west]! + (lattice[south + east]! - lattice[south + west]!) * fx;
    const high = lattice[north + west]! + (lattice[north + east]! - lattice[north + west]!) * fx;
    return low + (high - low) * fy;
  };
}

interface Sample { r: number; g: number; b: number; rough: number; height: number }

interface Recipe {
  metres: number;
  /** Normal strength: metres of relief for height 1. */
  relief: number;
  sample(u: number, v: number, out: Sample): void;
}

function stack(seed: number, base: number, octaves: number) {
  const layers = Array.from({ length: octaves }, (_, i) => periodicNoise(base << i, seed + i * 101));
  const norm = 2 - 2 ** (1 - octaves);
  return (u: number, v: number) => {
    let sum = 0;
    for (let i = 0; i < layers.length; i++) sum += layers[i]!(u, v) / (1 << i);
    return sum / norm;
  };
}

/** A rectangular paver grid: distance to the joint in metres, and a per-paver random value. */
function pavers(columns: number, rows: number, metres: number, offset: number, seed: number) {
  const random = seeded(seed);
  const value = Float32Array.from({ length: columns * rows * 2 }, () => random());
  const w = metres / columns, h = metres / rows;
  return (u: number, v: number) => {
    const y = v * rows, row = Math.floor(y) % rows;
    const x = u * columns + (row % 2) * offset, column = Math.floor(x) % columns;
    const edge = Math.min(Math.min(x % 1, 1 - x % 1) * w, Math.min(y % 1, 1 - y % 1) * h);
    const i = (row * columns + column) * 2;
    return { edge, tone: value[i], warm: value[i + 1] };
  };
}

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

function recipe(name: SurfaceName): Recipe {
  if (name === 'concrete') {
    // Poured slabs: broad mottling, fine aggregate, saw-cut joints and a few hairline cracks.
    const broad = stack(11, 5, 3), fine = stack(23, 64, 3), speck = periodicNoise(256, 31), crack = stack(47, 7, 4);
    const joint = pavers(2, 2, 4.8, 0, 5);
    return { metres: 4.8, relief: .012, sample(u, v, out) {
      const b = broad(u, v), f = fine(u, v), s = speck(u, v), cell = joint(u, v);
      const seam = 1 - smooth(.006, .022, cell.edge);
      const hair = (1 - smooth(0, .008, Math.abs(crack(u, v) - .5))) * smooth(.55, .7, broad(v, u));
      const tone = 128 + (b - .5) * 46 + (f - .5) * 30 + (s > .82 ? 16 : s < .16 ? -18 : 0) + (cell.tone - .5) * 9;
      const k = 1 - .2 * seam - .3 * hair;
      out.r = (tone + 3) * k; out.g = tone * k; out.b = (tone - 6) * k;
      out.rough = 205 + (b - .5) * 90 + seam * 40;
      out.height = f * .35 + b * .3 - seam * .45 - hair * .6;
    } };
  }
  if (name === 'stone') {
    // Cellar setts: warm stone in running bond, darker grout, rounded arrises.
    const paver = pavers(5, 8, 2.4, .5, 71), grain = stack(83, 24, 4), wear = stack(89, 4, 3);
    return { metres: 2.4, relief: .02, sample(u, v, out) {
      const wobble = (grain(v, u) - .5) * .004;
      const cell = paver(u + wobble, v + wobble), g = grain(u, v), w = wear(u, v);
      const grout = 1 - smooth(.007, .02, cell.edge);
      const bevel = smooth(.007, .055, cell.edge);
      const tone = 112 + (cell.tone - .5) * 30 + (g - .5) * 40 + (w - .5) * 30;
      const warm = (cell.warm - .5) * 9;
      out.r = (tone + 6 + warm) * (1 - grout) + 68 * grout;
      out.g = tone * (1 - grout) + 61 * grout;
      out.b = (tone - 9 - warm) * (1 - grout) + 54 * grout;
      out.rough = 178 + (g - .5) * 80 + grout * 60;
      out.height = bevel * (.7 + .3 * cell.tone) + g * .25;
    } };
  }
  if (name === 'tile') {
    // Square grey floor tile with thin grout.
    const paver = pavers(4, 4, 2.4, 0, 97), grain = stack(101, 16, 4), cloud = stack(103, 6, 3);
    return { metres: 2.4, relief: .009, sample(u, v, out) {
      const cell = paver(u, v), g = grain(u, v), c = cloud(u, v);
      const grout = 1 - smooth(.004, .013, cell.edge);
      const tone = 132 + (cell.tone - .5) * 24 + (g - .5) * 26 + (c - .5) * 34;
      out.r = (tone + 1) * (1 - grout) + 72 * grout;
      out.g = (tone + 1) * (1 - grout) + 68 * grout;
      out.b = (tone - 4) * (1 - grout) + 62 * grout;
      out.rough = 140 + (c - .5) * 90 + grout * 80;
      out.height = smooth(.004, .02, cell.edge) + g * .12;
    } };
  }
  if (name === 'plaster') {
    const broad = stack(131, 4, 3), trowel = stack(137, 14, 4), pit = periodicNoise(128, 139);
    return { metres: 2.4, relief: .008, sample(u, v, out) {
      const b = broad(u, v), t = trowel(u, v), p = pit(u, v);
      const tone = 160 + (b - .5) * 26 + (t - .5) * 22 - (p > .85 ? 9 : 0);
      out.r = tone + 4; out.g = tone - 1; out.b = tone - 12;
      out.rough = 222 + (t - .5) * 40;
      out.height = t + b * .4 - (p > .85 ? .25 : 0);
    } };
  }
  if (name === 'block') {
    // Coursed stone for the cellar walls.
    const block = pavers(4, 8, 2.4, .5, 149), grain = stack(151, 20, 4);
    return { metres: 2.4, relief: .03, sample(u, v, out) {
      const wobble = (grain(v, u) - .5) * .007;
      const cell = block(u + wobble, v + wobble), g = grain(u, v);
      const mortar = 1 - smooth(.008, .022, cell.edge);
      const tone = 108 + (cell.tone - .5) * 34 + (g - .5) * 40;
      const warm = (cell.warm - .5) * 10;
      out.r = (tone + 5 + warm) * (1 - mortar) + 92 * mortar;
      out.g = (tone - 1) * (1 - mortar) + 86 * mortar;
      out.b = (tone - 9 - warm) * (1 - mortar) + 78 * mortar;
      out.rough = 205 + (g - .5) * 60;
      out.height = smooth(.008, .07, cell.edge) * (.75 + .25 * cell.tone) + g * .35;
    } };
  }
  if (name === 'checker') {
    const paver = pavers(6, 6, 2.4, 0, 191), grain = stack(193, 24, 3);
    return { metres: 2.4, relief: .006, sample(u, v, out) {
      const cell = paver(u, v), g = grain(u, v);
      const light = (Math.floor(u * 6) + Math.floor(v * 6)) % 2 === 0;
      const grout = 1 - smooth(.003, .01, cell.edge);
      const tone = (light ? 190 : 52) + (cell.tone - .5) * 14 + (g - .5) * 26;
      out.r = tone * (1 - grout) + 92 * grout; out.g = out.r; out.b = out.r - 4;
      out.rough = 130 + (g - .5) * 70 + grout * 80;
      out.height = smooth(.003, .014, cell.edge) + g * .1;
    } };
  }
  if (name === 'wood') {
    // Plank floor: long boards, staggered ends.
    const board = pavers(2, 14, 2.4, .37, 197), grain = stack(199, 6, 4), fibre = periodicNoise(128, 211);
    return { metres: 2.4, relief: .008, sample(u, v, out) {
      const cell = board(u, v), gap = 1 - smooth(.002, .007, cell.edge);
      const g = grain(u + cell.tone, v * 6), f = fibre(u * .12 + cell.warm, v * 3);
      const tone = (.78 + .4 * cell.tone) * (1 + (g - .5) * .4 + (f - .5) * .3) * (1 - .55 * gap);
      out.r = 132 * tone; out.g = 95 * tone; out.b = 62 * tone;
      out.rough = 150 + (f - .5) * 70 + gap * 60;
      out.height = smooth(.002, .012, cell.edge) + f * .12;
    } };
  }
  if (name === 'parquet') {
    // Basket weave: square blocks of four strips, turned a quarter at every other block.
    const grain = stack(223, 8, 4), random = seeded(227);
    const tones = Float32Array.from({ length: 8 * 8 * 4 }, () => random());
    return { metres: 2.4, relief: .006, sample(u, v, out) {
      const bx = Math.floor(u * 8) % 8, by = Math.floor(v * 8) % 8, turn = (bx + by) % 2 === 1;
      const x = u * 8 % 1, y = v * 8 % 1;
      const across = turn ? x : y, along = turn ? y : x;
      const strip = Math.floor(across * 4) % 4;
      const edge = Math.min(Math.min(across * 4 % 1, 1 - across * 4 % 1) * .075, Math.min(along, 1 - along) * .3);
      const gap = 1 - smooth(.0015, .006, edge);
      const tone = tones[((by * 8 + bx) * 4 + strip) % tones.length];
      const g = turn ? grain(u * 6, v + tone) : grain(u + tone, v * 6);
      const k = (.8 + .34 * tone) * (1 + (g - .5) * .5) * (1 - .5 * gap);
      out.r = 140 * k; out.g = 100 * k; out.b = 64 * k;
      out.rough = 128 + (g - .5) * 70 + gap * 70;
      out.height = smooth(.0015, .01, edge) + g * .1;
    } };
  }
  if (name === 'carpet') {
    const pile = periodicNoise(256, 229), cloud = stack(233, 5, 3), tuft = periodicNoise(96, 239);
    return { metres: 1.6, relief: .006, sample(u, v, out) {
      const p = pile(u, v), c = cloud(u, v), t = tuft(u, v);
      const tone = 112 + (p - .5) * 44 + (c - .5) * 24 + (t - .5) * 18;
      out.r = tone + 4; out.g = tone; out.b = tone - 3;
      out.rough = 244;
      out.height = p * .6 + t * .4;
    } };
  }
  if (name === 'metal') {
    // Chequer plate: raised lozenges turned at every other cell.
    const grain = stack(241, 12, 4), scuff = stack(251, 5, 3);
    return { metres: 1.2, relief: .006, sample(u, v, out) {
      const cx = Math.floor(u * 12), cy = Math.floor(v * 12), x = u * 12 % 1 - .5, y = v * 12 % 1 - .5;
      const turn = (cx + cy) % 2 ? 1 : -1;
      const a = (x + y * turn) / Math.SQRT2, b = (x - y * turn) / Math.SQRT2;
      const bump = 1 - smooth(.7, 1, Math.hypot(a / .38, b / .11));
      const tone = 108 + bump * 34 + (grain(u, v) - .5) * 30 + (scuff(u, v) - .5) * 34;
      out.r = tone - 2; out.g = tone + 1; out.b = tone + 6;
      out.rough = 108 + (scuff(v, u) - .5) * 90;
      out.height = bump;
    } };
  }
  if (name === 'asphalt') {
    const grit = periodicNoise(220, 257), broad = stack(263, 4, 4), crack = stack(269, 6, 4);
    return { metres: 3.2, relief: .012, sample(u, v, out) {
      const g = grit(u, v), b = broad(u, v);
      const hair = (1 - smooth(0, .01, Math.abs(crack(u, v) - .5))) * smooth(.52, .68, broad(v, u));
      const tone = (62 + (b - .5) * 22 + (g > .8 ? 24 : g < .2 ? -14 : 0)) * (1 - .35 * hair);
      out.r = tone; out.g = tone + 1; out.b = tone + 3;
      out.rough = 226 + (b - .5) * 30;
      out.height = g * .5 - hair * .5;
    } };
  }
  if (name === 'grass') {
    const blade = periodicNoise(200, 271), clump = stack(277, 10, 4), dry = stack(281, 4, 3);
    return { metres: 3.2, relief: .02, sample(u, v, out) {
      const b = blade(u, v), c = clump(u, v), d = smooth(.45, .75, dry(u, v));
      const k = .7 + .6 * c + (b - .5) * .5;
      out.r = (62 + 48 * d) * k; out.g = (92 + 20 * d) * k; out.b = (44 + 8 * d) * k;
      out.rough = 240;
      out.height = b * .7 + c * .5;
    } };
  }
  if (name === 'snow') {
    const drift = stack(283, 5, 4), sparkle = periodicNoise(256, 293);
    return { metres: 4, relief: .03, sample(u, v, out) {
      const d = drift(u, v), s = sparkle(u, v);
      const tone = 212 + (d - .5) * 46 + (s > .9 ? 16 : 0);
      out.r = tone - 8; out.g = tone - 3; out.b = tone + 8;
      out.rough = s > .9 ? 90 : 205;
      out.height = d;
    } };
  }
  if (name === 'sand') {
    const grit = periodicNoise(240, 307), warp = stack(311, 4, 3);
    return { metres: 3.2, relief: .016, sample(u, v, out) {
      const g = grit(u, v), ripple = Math.sin((v * 14 + warp(u, v) * 3) * Math.PI * 2);
      const tone = 1 + (g - .5) * .24 + ripple * .05 + (warp(v, u) - .5) * .2;
      out.r = 176 * tone; out.g = 146 * tone; out.b = 102 * tone;
      out.rough = 232;
      out.height = ripple * .35 + .35 + g * .2;
    } };
  }
  if (name === 'brick') {
    // Running bond at full brick size.
    const brick = pavers(10, 32, 2.4, .5, 313), grain = stack(317, 24, 4);
    return { metres: 2.4, relief: .016, sample(u, v, out) {
      const cell = brick(u, v), g = grain(u, v);
      const mortar = 1 - smooth(.004, .011, cell.edge);
      const k = .76 + .46 * cell.tone + (g - .5) * .5;
      out.r = (140 + cell.warm * 14) * k * (1 - mortar) + 150 * mortar;
      out.g = 84 * k * (1 - mortar) + 142 * mortar;
      out.b = 64 * k * (1 - mortar) + 130 * mortar;
      out.rough = 208 + (g - .5) * 50;
      out.height = smooth(.004, .016, cell.edge) * (.8 + .2 * cell.tone) + g * .25;
    } };
  }
  if (name === 'panel') {
    // Framed wood panelling, grain running up.
    const grain = stack(331, 6, 4), fibre = periodicNoise(128, 337), random = seeded(347);
    const tones = Float32Array.from({ length: 4 }, () => random());
    return { metres: 2.4, relief: .02, sample(u, v, out) {
      const column = Math.floor(u * 4) % 4, x = (u * 4 % 1) * .6, y = v * 2.4;
      // A rail runs at the dado and at the top of the door head.
      const inset = Math.min(Math.min(x - .08, .52 - x), Math.max(Math.min(y - .16, .9 - y), Math.min(y - 1.06, 2.28 - y)));
      const raised = smooth(0, .028, inset), groove = 1 - smooth(.002, .012, Math.abs(inset));
      const g = grain(u * 6 + tones[column]!, v), f = fibre(u * 2, v * .1 + tones[column]!);
      const k = (.82 + .3 * tones[column]!) * (1 + (g - .5) * .4 + (f - .5) * .28) * (1 - .42 * groove) * (1 + .08 * raised);
      out.r = 130 * k; out.g = 90 * k; out.b = 60 * k;
      out.rough = 140 + (f - .5) * 60 + groove * 60;
      out.height = raised * .8 + f * .08;
    } };
  }
  if (name === 'walltile') {
    const paver = pavers(16, 16, 2.4, 0, 349), cloud = stack(353, 6, 3);
    return { metres: 2.4, relief: .005, sample(u, v, out) {
      const cell = paver(u, v), c = cloud(u, v);
      const grout = 1 - smooth(.0025, .007, cell.edge);
      const tone = 188 + (cell.tone - .5) * 16 + (c - .5) * 26;
      out.r = tone * (1 - grout) + 112 * grout; out.g = (tone + 1) * (1 - grout) + 107 * grout; out.b = (tone - 3) * (1 - grout) + 99 * grout;
      out.rough = 76 + (c - .5) * 60 + grout * 150;
      out.height = smooth(.0025, .012, cell.edge);
    } };
  }
  if (name === 'wallmetal') {
    // Ribbed sheet with a seam every 1.2 m and streaks running down.
    const streak = periodicNoise(96, 359), grain = stack(367, 14, 4), broad = stack(373, 4, 3);
    return { metres: 2.4, relief: .02, sample(u, v, out) {
      const rib = Math.abs(u * 16 % 1 - .5), ridge = smooth(.12, .34, rib);
      const seam = 1 - smooth(.004, .012, Math.min(u * 2 % 1, 1 - u * 2 % 1) * 1.2);
      const s = streak(u, v * .06), tone = 122 + (grain(u, v) - .5) * 24 + (broad(u, v) - .5) * 30 - smooth(.6, .85, s) * 22 - seam * 30;
      out.r = tone - 3; out.g = tone; out.b = tone + 5;
      out.rough = 120 + (s - .5) * 90;
      out.height = ridge - seam * .6;
    } };
  }
  // Rough boards, grain running up each plank.
  const board = pavers(8, 1, 1.28, 0, 163), grain = stack(167, 6, 4), fibre = periodicNoise(128, 173);
  return { metres: 1.28, relief: .012, sample(u, v, out) {
    const cell = board(u, .5), gap = 1 - smooth(.002, .008, cell.edge);
    const g = grain(u * 7, v + cell.tone), f = fibre(u * 2, v * .09 + cell.warm);
    const tone = (.8 + .34 * cell.tone) * (1 + (g - .5) * .42 + (f - .5) * .26) * (1 - .6 * gap);
    out.r = 138 * tone; out.g = 102 * tone; out.b = 68 * tone;
    out.rough = 188 + (f - .5) * 60;
    out.height = smooth(.002, .016, cell.edge) + g * .2 + f * .15;
  } };
}

const cache = new Map<string, Surface>();

export const hasSurface = (name: SurfaceName, size = TEXTURE_SIZE) => cache.has(`${name}:${size}`);
/** Takes a surface generated elsewhere (see warm.ts). */
export function adoptSurface(name: SurfaceName, value: Surface, size = TEXTURE_SIZE) { cache.set(`${name}:${size}`, value); }

/** Deterministic for a name and size. The pixel data is cached for the session; GPU textures are not. */
export function surface(name: SurfaceName, size = TEXTURE_SIZE): Surface {
  const key = `${name}:${size}`;
  const cached = cache.get(key);
  if (cached) return cached;
  const { metres, relief, sample } = recipe(name);
  const albedo = new Uint8Array(size * size * 4), normal = new Uint8Array(size * size * 4);
  const height = new Float32Array(size * size);
  const out: Sample = { r: 0, g: 0, b: 0, rough: 0, height: 0 };
  const linear = Float64Array.from({ length: 256 }, (_, n) => (n / 255) ** 2.2);
  let light = 0;
  const byte = (n: number) => n < 0 ? 0 : n > 255 ? 255 : Math.round(n);
  for (let y = 0, i = 0; y < size; y++) for (let x = 0; x < size; x++, i++) {
    sample((x + .5) / size, (y + .5) / size, out);
    albedo[i * 4] = byte(out.r); albedo[i * 4 + 1] = byte(out.g); albedo[i * 4 + 2] = byte(out.b); albedo[i * 4 + 3] = byte(out.rough);
    height[i] = out.height;
    light += .2126 * linear[albedo[i * 4]!]! + .7152 * linear[albedo[i * 4 + 1]!]! + .0722 * linear[albedo[i * 4 + 2]!]!;
  }
  const step = relief / (2 * metres / size);
  for (let y = 0, i = 0; y < size; y++) for (let x = 0; x < size; x++, i++) {
    const dx = (height[y * size + (x + 1) % size] - height[y * size + (x + size - 1) % size]) * step;
    const dy = (height[((y + 1) % size) * size + x] - height[((y + size - 1) % size) * size + x]) * step;
    const length = Math.hypot(dx, dy, 1);
    normal[i * 4] = byte(127.5 - 127.5 * dx / length);
    normal[i * 4 + 1] = byte(127.5 - 127.5 * dy / length);
    normal[i * 4 + 2] = byte(127.5 + 127.5 / length);
    normal[i * 4 + 3] = 255;
  }
  const result = { albedo, normal, metres, mean: light / (size * size) };
  cache.set(key, result);
  return result;
}
