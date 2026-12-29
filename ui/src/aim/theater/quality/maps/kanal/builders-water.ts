/**
 * Boat-house and dive models: kayaks on their rack, air cylinders, the dive bench and
 * wetsuits, and the pipework and pressure tank. Local frame: +X front, +Y left, +Z up,
 * origin on the floor at the centre of the traced footprint.
 */
import * as THREE from 'three';
import { section, type Builder, type Prop } from '../../props/kit.ts';

const STEEL = '#8d969c', DARK = '#23272a', BLACK = '#17181a', YELLOW = '#e2b431', ORANGE = '#d9621f', RED = '#b4362b',
  WOOD = '#9a6b3d', RUBBER = '#1c2426', NEOPRENE = '#1b2a33';

/** One sea kayak lying along X, keel at z, with deck, cockpit and hatch. */
function kayak(prop: Prop, y: number, z: number, length: number, beam: number, color: string) {
  const rings: THREE.Vector3[][] = [];
  const depth = beam * .55;
  for (let i = 0; i <= 12; i++) {
    const t = i / 12, u = t * 2 - 1;
    const half = beam / 2 * Math.max(.06, Math.pow(1 - u * u, .62));
    const rise = depth * .45 * Math.pow(Math.abs(u), 3);
    rings.push(section(-length / 2 + t * length, half, z + rise, z + depth + rise * .35, .92, y));
  }
  prop.loft('paint', color, rings);
  const top = z + depth;
  prop.lathe('rubber', BLACK, [-length * .06, y, top - .03], [[0, 0], [beam * .34, 0], [beam * .34, .06], [beam * .25, .07], [beam * .24, .02], [0, .02]], 16);
  for (const x of [length * .2, -length * .27]) prop.lathe('rubber', DARK, [x, y, top - .025], [[0, .02], [beam * .2, .02], [beam * .18, .055], [0, .065]], 12);
  for (const x of [length * .3, -length * .36]) prop.tube('rubber', BLACK, [[x, y - beam * .2, top], [x + length * .06, y, top + .035], [x, y + beam * .2, top]], .012, .03, 5);
}

function paddle(prop: Prop, a: [number, number, number], b: [number, number, number]) {
  prop.rod('metal', '#2b2e31', a, b, .018, .018, 6);
  const dx = b[0] - a[0], dy = b[1] - a[1], n = Math.hypot(dx, dy) || 1, yaw = Math.atan2(dy, dx);
  for (const [p, s] of [[a, -1], [b, 1]] as const) {
    prop.box('paint', YELLOW, [p[0] + s * dx / n * .16, p[1] + s * dy / n * .16, p[2]], [.36, .17, .022], .009, yaw);
  }
}

/** A low steel rack holding two sea kayaks side by side, their paddles across the bearers. */
export const kayakRack: Builder = (prop, { L, W, H }) => {
  const bed = Math.max(.25, H - .55);
  const beam = Math.min(.66, (W - .12) / 2);
  for (const x of [-L * .32, L * .32]) {
    for (const y of [-W / 2 + .05, W / 2 - .05]) {
      prop.box('metal', DARK, [x, y, (bed + .18) / 2], [.07, .07, bed + .18], .012);
      prop.box('metal', DARK, [x, y, .025], [.34, .09, .05], .012);
    }
    prop.box('metal', STEEL, [x, 0, bed - .04], [.08, W - .1, .07], .016);
    prop.box('metal', STEEL, [x, 0, bed * .45], [.05, W - .1, .05], .012);
    for (const y of [-W * .25, W * .25]) prop.box('rubber', RUBBER, [x, y, bed + .02], [.12, beam * .7, .05], .018);
  }
  prop.box('metal', STEEL, [0, 0, bed * .45], [L * .64, .05, .05], .012);
  kayak(prop, -W / 2 + beam / 2 + .03, bed + .03, L, beam, ORANGE);
  kayak(prop, W / 2 - beam / 2 - .03, bed + .03, L * .94, beam, YELLOW);
  paddle(prop, [-L * .3, -.03, H - .1], [L * .34, .04, H - .1]);
  paddle(prop, [-L * .28, .02, bed * .45 + .08], [L * .26, -.06, bed * .45 + .08]);
};

/** A standing rack of compressed-air cylinders, two deep, with valves and hoses. */
export const tankRack: Builder = (prop, { L, W, H }) => {
  const columns = Math.max(2, Math.floor(W / .26)), rows = L > .55 ? 2 : 1;
  const radius = Math.min(.11, (W / columns) * .42, (L / rows) * .42);
  const tall = H - .12;
  for (const y of [-W / 2 + .025, W / 2 - .025]) for (const x of [-L / 2 + .025, L / 2 - .025]) {
    prop.box('metal', DARK, [x, y, H * .36], [.05, .05, H * .72], .01);
  }
  prop.box('metal', DARK, [0, 0, .04], [L, W, .08], .016);
  for (const x of [-L / 2 + .025, L / 2 - .025]) prop.box('metal', STEEL, [x, 0, H * .62], [.04, W, .05], .01);
  for (const y of [-W / 2 + .025, W / 2 - .025]) prop.box('metal', STEEL, [0, y, H * .62], [L, .04, .05], .01);
  for (let r = 0; r < rows; r++) for (let c = 0; c < columns; c++) {
    const x = rows === 1 ? 0 : (r - .5) * L * .48, y = -W / 2 + (c + .5) * W / columns;
    const color = (c + r) % 3 === 2 ? BLACK : YELLOW;
    prop.lathe('paint', color, [x, y, .08], [[0, 0], [radius, 0], [radius, tall * .76], [radius * .82, tall * .86], [radius * .34, tall * .9], [radius * .3, tall * .93], [0, tall * .93]], 14);
    prop.lathe('paint', color === BLACK ? YELLOW : BLACK, [x, y, .08 + tall * .6], [[radius * 1.03, 0], [radius * 1.03, tall * .09]], 14);
    prop.rod('metal', '#c3b063', [x, y, .08 + tall * .93], [x, y, H - .02], .035, .035, 8);
    prop.box('rubber', BLACK, [x, y, H - .01], [.09, .035, .04], .01);
  }
};

/** The dive kit bench: slats with fins, masks, a coiled regulator hose and a folded suit. +X is the long front edge. */
export const gearBench: Builder = (prop, { L, W, H }) => {
  const seat = Math.min(.5, H - .15);
  for (const y of [-W / 2 + .12, 0, W / 2 - .12]) {
    for (const x of [-L / 2 + .08, L / 2 - .08]) prop.box('metal', DARK, [x, y, (seat - .05) / 2], [.06, .06, seat - .05], .01);
    prop.box('metal', DARK, [0, y, seat - .08], [L - .1, .05, .05], .01);
  }
  const slats = Math.max(3, Math.floor(L / .2));
  for (let i = 0; i < slats; i++) prop.box('wood', WOOD, [-L / 2 + (i + .5) * L / slats, 0, seat - .025], [L / slats - .03, W, .05], .012);
  const z = seat + .012;
  // Two pairs of fins lying blade-out.
  for (const [y, color] of [[-W * .34, BLACK], [-W * .2, BLACK], [W * .2, YELLOW], [W * .34, YELLOW]] as const) {
    prop.slab('rubber', color, [[-L * .36, y - .06], [-L * .05, y - .075], [L * .42, y - .13], [L * .42, y + .13], [-L * .05, y + .075], [-L * .36, y + .06]], z, z + .035, .01);
    prop.box('rubber', DARK, [-L * .27, y, z + .06], [L * .22, .11, .06], .025);
  }
  for (const [x, y] of [[L * .12, -W * .03], [-L * .18, W * .05]]) {
    prop.box('rubber', BLACK, [x, y, z + .045], [.13, .24, .09], .035);
    prop.box('glass', '#7fc4d6', [x + .068, y, z + .05], [.012, .18, .055], .004);
  }
  const hose: [number, number, number][] = [];
  for (let i = 0; i <= 18; i++) {
    const a = i / 18 * Math.PI * 3;
    hose.push([-L * .02 + Math.cos(a) * L * .2, W * .1 + Math.sin(a) * .16, z + .02 + i * .002]);
  }
  prop.tube('rubber', BLACK, hose, .018, .05, 5);
  prop.box('matte', NEOPRENE, [0, -W * .11, z + .05], [L * .7, .3, .09], .035);
  prop.box('paint', ORANGE, [0, -W * .11, z + .1], [L * .5, .05, .012], .004);
};

/** Wetsuits and buoyancy jackets hung on a rail. +X faces into the room. */
export const wetsuitRack: Builder = (prop, { L, W, H }) => {
  for (const y of [-W / 2 + .04, W / 2 - .04]) {
    prop.box('metal', STEEL, [0, y, H / 2], [.06, .06, H], .012);
    prop.box('metal', STEEL, [0, y, .03], [L * .9, .08, .06], .012);
  }
  prop.rod('metal', STEEL, [0, -W / 2 + .04, H - .04], [0, W / 2 - .04, H - .04], .022, .022, 8);
  const count = Math.max(3, Math.floor((W - .15) / .3));
  for (let i = 0; i < count; i++) {
    const y = -W / 2 + .1 + (i + .5) * (W - .2) / count, width = Math.min(L * .8, .46);
    const color = i % 3 === 1 ? '#24404c' : NEOPRENE;
    prop.tube('metal', STEEL, [[0, y, H - .05], [0, y, H - .16]], .008, .02, 4);
    prop.side('rubber', color, [[-width * .32, H - .16], [width * .32, H - .16], [width * .48, H * .72], [width * .26, H * .55], [width * .24, H * .18], [width * .04, H * .18],
      [0, H * .45], [-width * .04, H * .18], [-width * .24, H * .18], [-width * .26, H * .55], [-width * .48, H * .72]], .15, .05, y);
    prop.box('paint', i % 2 ? ORANGE : YELLOW, [width * .2, y, H * .68], [.05, .16, .09], .02);
  }
};

/** A large horizontal pressure tank on two saddles with a hatch, bands and pipe stubs. Lies along X. */
export const pressureTank: Builder = (prop, { L, W, H }) => {
  const radius = Math.min(W / 2 - .04, (H - .25) / 2), z = H - radius - .12, body = L - radius * 1.1;
  for (const x of [-body * .3, body * .3]) {
    prop.side('metal', DARK, [[x - .12, 0], [x + .12, 0], [x + .09, z - radius * .55], [x - .09, z - radius * .55]], W * .86, .02);
    prop.rod('metal', STEEL, [x - .04, 0, z], [x + .04, 0, z], radius + .025, radius + .025, 24);
  }
  prop.rod('paint', '#7c8a8f', [-body / 2, 0, z], [body / 2, 0, z], radius, radius, 24);
  for (const s of [-1, 1]) {
    const rings: THREE.Vector3[][] = [];
    for (let i = 0; i <= 4; i++) {
      const a = i / 4 * Math.PI / 2 * .97;
      const x = s * (body / 2 + Math.sin(a) * radius * .55), r = Math.cos(a) * radius;
      rings.push(Array.from({ length: 24 }, (_, k) => {
        const t = k / 24 * Math.PI * 2;
        return new THREE.Vector3(x, Math.cos(t) * r, z + Math.sin(t) * r);
      }));
    }
    prop.loft('paint', '#67757b', rings);
  }
  prop.lathe('metal', STEEL, [body * .12, 0, z + radius - .03], [[0, 0], [.17, 0], [.17, .09], [.12, .11], [0, .12]], 16);
  prop.lathe('paint', RED, [body * .12, 0, z + radius + .1], [[.09, 0], [.11, .012], [.09, .026], [.07, .012], [.09, 0]], 16);
  prop.tube('metal', DARK, [[-body * .2, 0, z + radius - .02], [-body * .2, 0, H - .02], [-body * .45, 0, H - .02]], .045, .09, 8);
  prop.lathe('paint', '#e8e4d8', [body * .42, 0, z + radius - .01], [[0, 0], [.07, 0], [.07, .03], [0, .035]], 14);
};

/** Black service pipes running low over the floor along the longer side, with flanges and clamps. */
export const floorPipe: Builder = (prop, { L, W, H }) => {
  const along = L >= W, length = along ? L : W, span = along ? W : L;
  const radius = Math.min(.1, span * .3, H * .34), z = H - radius;
  const at = (d: number, side: number, height: number): [number, number, number] => along ? [d, side, height] : [side, d, height];
  const sides = span > .45 ? [-span * .24, span * .24] : [0];
  for (const side of sides) {
    prop.rod('metal', '#1d2023', at(-length / 2, side, z), at(length / 2, side, z), radius, radius, 10);
    for (let d = -length / 2 + .25; d < length / 2 - .1; d += 1.3) {
      prop.rod('metal', STEEL, at(d, side, z), at(d + .07, side, z), radius * 1.3, radius * 1.3, 10);
      prop.box('metal', DARK, at(d + .5, side, z / 2), [.09, .09, z], .012);
    }
  }
  const wheel = at(length * .18, sides[0], H + .02);
  prop.rod('metal', STEEL, at(length * .18, sides[0], z), wheel, .02, .02, 6);
  prop.lathe('paint', RED, wheel, [[radius * .9, 0], [radius * 1.25, .012], [radius * .9, .025], [radius * .7, .012], [radius * .9, 0]], 14);
};

/** A pale sheet-metal duct lying along the longer side, with flanged joints. */
export const ventDuct: Builder = (prop, { L, W, H }) => {
  const along = L >= W, length = along ? L : W, span = along ? W : L;
  const size = (l: number, w: number, h: number): [number, number, number] => along ? [l, w, h] : [w, l, h];
  prop.box('metal', '#b9bcb6', size(0, 0, 0).map((_, i) => i === 2 ? H * .58 : 0) as [number, number, number], size(length, span * .88, H * .72), .06);
  const joints = Math.max(2, Math.round(length / .9));
  for (let i = 0; i <= joints; i++) {
    const d = -length / 2 + .03 + i * (length - .06) / joints;
    prop.box('metal', '#8f948f', along ? [d, 0, H * .58] : [0, d, H * .58], size(.06, span, H * .8), .012);
  }
  for (const d of [-length * .34, length * .34]) prop.box('metal', DARK, along ? [d, 0, H * .1] : [0, d, H * .1], size(.1, span * .7, H * .22), .01);
};
