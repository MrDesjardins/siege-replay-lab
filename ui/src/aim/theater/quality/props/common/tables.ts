/**
 * Tables, desks and counters. Each keeps its top at a normal height, min(standard, H),
 * and only puts things on it when H leaves room above.
 */
import * as THREE from 'three';
import { noise, type Builder, type Finish, type P3, type Prop } from '../kit.ts';
import { workbench as garageWorkbench } from '../garage.ts';
import { variantOf } from './spec.ts';
import { ALLOY, BLACK, BOOKS, BOTTLE, BRASS, CARTON, CHROME, CREAM, DARK, OAK, OAK_DARK, OAK_LIGHT, PAPER, PINE, RED,
  STEEL, STONE, WALNUT, WHITE, ball, bays, block, bookPile, bottle, chip, clamp, counted, fit, handle, keyboard, laptop, legs, mark,
  monitor, mug, papers, pick, plate, reuse, shadeLamp, soft, stick } from './util.ts';

/** Places along the longer side of a top, so dressing follows either orientation. */
function axis(L: number, W: number) {
  const across = L < W;
  const long = across ? W : L, short = across ? L : W;
  const at = (u: number, v: number): [number, number] => across ? [v, u] : [u, v];
  return { long, short, at, yaw: across ? Math.PI / 2 : 0 };
}

/** Things left on a dining or work top; `room` is the clear height above it. */
function setting(prop: Prop, L: number, W: number, z: number, room: number, seed: number) {
  if (room < .045) return;
  const { long, short, at, yaw } = axis(L, W);
  const seats = counted(long - .2, .6, 1, 4);
  bays(seats, long - .1).forEach((u, i) => {
    for (const side of short > .7 ? [-1, 1] : [1]) {
      const [x, y] = at(u, side * (short / 2 - .17));
      plate(prop, x, y, z, Math.min(.13, short * .2));
      const [fx, fy] = at(u + .17, side * (short / 2 - .17));
      chip(prop, 'metal', CHROME, [fx, fy, z + .004], [.016, .19, .006], yaw);
      if (room >= .1 && (i + side) % 2 === 0) {
        const [mx, my] = at(u - .15, side * (short / 2 - .3));
        mug(prop, mx, my, z, pick([WHITE, '#3d5a78', '#8a3b30'], seed, i));
      }
    }
  });
  if (room >= BOTTLE && short > .55) {
    const [x, y] = at(-long * .12, 0), [x2, y2] = at(-long * .12 + .12, .06);
    bottle(prop, x, y, z, '#2b6a3e');
    bottle(prop, x2, y2, z, '#6b2f1f');
  }
  const [bx, by] = at(long * .2, 0);
  prop.lathe('wood', OAK_LIGHT, [bx, by, z], [[0, 0], [.09, 0], [.14, Math.min(.07, room)], [.12, Math.min(.07, room)], [.08, .016], [0, .016]], 16);
  if (room >= .08) for (let i = 0; i < 4; i++) ball(prop, 'paint', pick(['#b5451f', '#c9a52c', '#5f8a35'], seed, i), [bx + Math.cos(i * 1.7) * .045, by + Math.sin(i * 1.7) * .045, z + .045], .033);
}

export const table: Builder = (prop, { L, W, H, variant }) => {
  const v = variantOf('table', variant);
  const top = Math.min(.76, H), room = H - top;
  const { long, short, at, yaw } = axis(L, W);
  if (v === 0) {
    const planks = counted(short, .17, 3, 9);
    bays(planks, short).forEach((s, i) => {
      const [x, y] = at(0, s);
      prop.box('wood', pick([OAK, '#8c6338', '#a17a4e'], i, 2), [x, y, top - .022], [long, short / planks - .006, .044], .008, yaw);
    });
    for (const u of [-1, 1]) {
      const [x, y] = at(u * (long / 2 - .025), 0);
      prop.box('wood', OAK_DARK, [x, y, top - .022], [.05, short, .046], .008, yaw);
    }
    for (const s of [-1, 1]) {
      const [x, y] = at(0, s * (short / 2 - .09));
      prop.box('wood', OAK_DARK, [x, y, top - .09], [long - .2, .03, .09], .006, yaw);
      const [ex, ey] = at(s * (long / 2 - .09), 0);
      prop.box('wood', OAK_DARK, [ex, ey, top - .09], [.03, short - .2, .09], .006, yaw);
    }
    legs(prop, 'wood', OAK_DARK, L, W, top - .04, .085, .09, .055);
    setting(prop, L, W, top, room, 11);
  } else if (v === 1) {
    block(prop, 'metal', '#8f969b', -L / 2, L / 2, -W / 2, W / 2, top - .04, top, .008);
    block(prop, 'metal', STEEL, -L / 2 + .025, L / 2 - .025, -W / 2 + .025, W / 2 - .025, top - .09, top - .04);
    for (const x of [-1, 1]) for (const y of [-1, 1]) {
      prop.box('metal', '#4a5157', [x * (L / 2 - .05), y * (W / 2 - .05), (top - .04) / 2], [.05, .05, top - .04], .007);
      prop.box('rubber', BLACK, [x * (L / 2 - .05), y * (W / 2 - .05), .012], [.065, .065, .024], .006);
    }
    block(prop, 'metal', STEEL, -L / 2 + .06, L / 2 - .06, -W / 2 + .06, W / 2 - .06, .2, .225);
    for (let i = 0, n = counted(long - .3, .45, 1, 5); i < n; i++) {
      const [x, y] = at(-long / 2 + (long) * (i + .5) / n, 0);
      prop.box('paint', pick(['#56632f', '#8a3b2c', '#3d5a70'], i, 4), [x, y, .225 + .09], [.3, .24, .18], .025, yaw + (noise(i, 1) - .5) * .3);
      prop.box('matte', DARK, [x, y, .225 + .19], [.09, .03, .02], .006, yaw);
    }
    if (room >= .1 && long >= .9) {
      const [x, y] = at(long * .25, 0);
      prop.box('paint', RED, [x, y, top + .045], [.34, .17, .09], .018, yaw + .15);
      prop.tube('metal', DARK, [[x - .08, y, top + .09], [x - .08, y, top + .105], [x + .08, y, top + .105], [x + .08, y, top + .09]], .009, .015, 6);
      for (let i = 0; i < 3; i++) {
        const [sx, sy] = at(-long * .22 + i * .07, (i - 1) * .05);
        chip(prop, 'metal', CHROME, [sx, sy, top + .006], [.03, .24, .012], yaw + .3 + i * .25);
      }
      const [tx, ty] = at(-long * .05, short * .18);
      prop.lathe('paint', '#47667a', [tx, ty, top], [[0, 0], [.055, 0], [.055, .095], [0, .095]], 14);
    }
  } else if (v === 2) {
    const cloth = '#e7e1d1', drop = Math.min(.3, top * .45);
    legs(prop, 'wood', WALNUT, L, W, top - .03, .07, .09, .045);
    soft(prop, cloth, [0, 0, top - .014], [L, W, .028], .012, { detail: 0 });
    // One pleated skirt all the way round: alternate points fold inwards.
    const hw = L / 2, hd = W / 2;
    const sides = [[-hw, -hd, hw, -hd, 0, 1], [hw, -hd, hw, hd, -1, 0], [hw, hd, -hw, hd, 0, -1], [-hw, hd, -hw, -hd, 1, 0]];
    const ring = (inset: number, wave: number, z: number) => sides.flatMap(([ax, ay, bx, by, nx, ny]) => {
      const n = 2 * counted(Math.hypot(bx - ax, by - ay), .12, 4, 30);
      return Array.from({ length: n }, (_, i) => {
        const q = inset + (i % 2) * wave;
        // The first point of a side is the corner, pulled in both ways.
        const corner = i === 0 ? q : 0;
        return new THREE.Vector3(ax + (bx - ax) * i / n + nx * q + Math.sign(bx - ax) * corner,
          ay + (by - ay) * i / n + ny * q + Math.sign(by - ay) * corner, z);
      });
    });
    prop.loft('matte', cloth, [ring(.004, .024, top - drop), ring(.002, .018, top - drop * .5), ring(0, .006, top - .03), ring(.012, 0, top - .006)], false);
    if (room >= .012) {
      const [x, y] = at(0, 0);
      prop.box('matte', '#7e2f2c', [x, y, top + .004], [long - .12, short * .3, .006], 0, yaw);
    }
    setting(prop, L, W, top + .006, room - .006, 23);
  } else {
    const wood = '#3a2a22';
    const r = Math.min(.22, short * .3);
    const outline: [number, number][] = [];
    for (const [sx, sy, from] of [[1, 1, 0], [-1, 1, 1], [-1, -1, 2], [1, -1, 3]] as const) for (let i = 0; i <= 5; i++) {
      const a = (from + i / 5) * Math.PI / 2;
      outline.push([sx * (L / 2 - r) + Math.cos(a) * r, sy * (W / 2 - r) + Math.sin(a) * r]);
    }
    prop.slab('wood', wood, outline, top - .05, top - .003, .012);
    prop.slab('matte', '#2a2f33', outline.map(([x, y]) => [x * .84, y * .76]), top - .004, top, .001);
    for (const u of long > 1.6 ? [-long * .3, long * .3] : [0]) {
      const [x, y] = at(u, 0);
      prop.box('wood', wood, [x, y, (top - .05) / 2], [.14, short * .34, top - .05], .02, yaw);
      prop.box('metal', DARK, [x, y, .03], [.34, short * .62, .06], .02, yaw);
    }
    if (room >= .25) {
      const [x, y] = at(long * .22, -short * .1);
      laptop(prop, x, y, top, yaw);
    }
    if (room >= .02) for (let i = 0, n = counted(long, .7, 1, 4); i < n; i++) {
      const [x, y] = at(-long / 2 + long * (i + .5) / n - .12, (i % 2 ? .2 : -.2) * short);
      papers(prop, x, y, top, yaw + i);
      if (room >= .1) mug(prop, x + .18, y + .1, top);
    }
  }
};

const disc = (prop: Prop, finish: Finish, color: string, z0: number, z1: number, r: number, sides = 32) => {
  const b = Math.min(.012, (z1 - z0) / 3);
  prop.lathe(finish, color, [0, 0, z0], [[0, 0], [r - b, 0], [r, b], [r, z1 - z0 - b], [r - b, z1 - z0], [0, z1 - z0]], sides);
};

export const roundTable: Builder = (prop, { L, W, H, variant }) => {
  const v = variantOf('roundTable', variant);
  const r = Math.min(L, W) / 2, top = Math.min(.76, H), room = H - top;
  if (v === 0) {
    disc(prop, 'wood', OAK, top - .045, top, r);
    disc(prop, 'wood', OAK_DARK, top - .085, top - .045, r * .86);
    prop.lathe('wood', OAK_DARK, [0, 0, .06], [[.09, 0], [.1, .08], [.055, .14], [.08, .3], [.05, .5], [.075, top - .14], [0, top - .14]], 16);
    for (let i = 0; i < 4; i++) {
      const a = i * Math.PI / 2 + Math.PI / 4, c = Math.cos(a), s = Math.sin(a);
      prop.tube('wood', OAK_DARK, [[c * .06, s * .06, .22], [c * r * .45, s * r * .45, .1], [c * r * .68, s * r * .68, .03]], .03, .1, 8);
    }
  } else if (v === 1) {
    disc(prop, 'metal', ALLOY, top - .028, top, r);
    prop.tube('metal', CHROME, Array.from({ length: 20 }, (_, i): P3 => [Math.cos(i * Math.PI / 10) * (r - .012), Math.sin(i * Math.PI / 10) * (r - .012), top - .03]), .012, .06, 6, true);
    prop.rod('metal', DARK, [0, 0, .03], [0, 0, top - .03], .035, .03, 12);
    prop.lathe('metal', DARK, [0, 0, 0], [[0, 0], [r * .55, 0], [r * .52, .025], [.05, .07], [0, .07]], 24);
  } else {
    const drop = Math.min(.55, top * .75), n = 28;
    prop.rod('wood', WALNUT, [0, 0, 0], [0, 0, top - .02], .07, .06, 12);
    disc(prop, 'matte', '#e7e1d1', top - .025, top - .004, r - .012, 36);
    const ring = (k: number, z: number, wave: number) => Array.from({ length: n * 2 }, (_, i): [number, number, number] => {
      const a = i / (n * 2) * Math.PI * 2, q = k - (i % 2) * wave;
      return [Math.cos(a) * q * r, Math.sin(a) * q * r, z];
    });
    const rings = [ring(.92, top - drop, .08), ring(.98, top - drop * .5, .05), ring(1, top - .03, .012), ring(.97, top, .004)];
    prop.loft('matte', '#e7e1d1', rings.map(list => list.map(p => new THREE.Vector3(...p))), false);
    disc(prop, 'matte', '#e7e1d1', top - .006, top, r * .975, 36);
  }
  setting(prop, r * 1.5, r * 1.5, top, room, 31 + v);
};

export const coffeeTable: Builder = (prop, { L, W, H, variant }) => {
  const v = variantOf('coffeeTable', variant);
  const top = Math.min(.45, H), room = H - top;
  const { long, short, at, yaw } = axis(L, W);
  if (v === 0) {
    block(prop, 'wood', OAK, -L / 2, L / 2, -W / 2, W / 2, top - .04, top, .012);
    legs(prop, 'wood', OAK_DARK, L, W, top - .04, .065, .065, .045);
    block(prop, 'wood', OAK_DARK, -L / 2 + .07, L / 2 - .07, -W / 2 + .07, W / 2 - .07, .1, .122, .006);
    for (let i = 0; i < 4; i++) {
      const [x, y] = at(-long * .22 + i * .012, (noise(i) - .5) * .03);
      chip(prop, 'matte', BOOKS[i], [x, y, .128 + i * .009], [.21, .28, .008], yaw + i * .2);
    }
  } else if (v === 1) {
    block(prop, 'glass', '#2b3d46', -L / 2 + .02, L / 2 - .02, -W / 2 + .02, W / 2 - .02, top - .016, top - .002, .002);
    const q = (z: number): P3[] => [[L / 2 - .015, W / 2 - .015, z], [-L / 2 + .015, W / 2 - .015, z], [-L / 2 + .015, -W / 2 + .015, z], [L / 2 - .015, -W / 2 + .015, z]];
    for (const z of [top - .015, .09]) prop.tube('metal', DARK, q(z), .015, .03, 6, true);
    for (const [x, y] of q(0)) prop.rod('metal', DARK, [x, y, 0], [x, y, top - .015], .015, .015, 8);
    for (let i = 1; i < 6; i++) {
      const [x, y] = at(-long / 2 + long * i / 6, 0);
      prop.box('metal', DARK, [x, y, .09], [.012, short - .04, .01], .002, yaw);
    }
  } else {
    block(prop, 'wood', '#6d4a2c', -L / 2 + .015, L / 2 - .015, -W / 2 + .015, W / 2 - .015, .045, top - .065, .014);
    block(prop, 'wood', '#835b36', -L / 2, L / 2, -W / 2, W / 2, top - .065, top - .006, .022);
    for (const u of [-long * .32, long * .32]) {
      const [x, y] = at(u, 0);
      prop.box('metal', DARK, [x, y, top - .006], [.055, short + .002, .012], .002, yaw);
      for (const s of [-1, 1]) {
        const [px, py] = at(u, s * (short / 2 - .009));
        prop.box('metal', DARK, [px, py, top / 2], [.055, .018, top - .02], .004, yaw);
      }
    }
    for (const s of [-1, 1]) for (const t of [-1, 1]) block(prop, 'metal', DARK, s * (L / 2 - .05) - .03, s * (L / 2 - .05) + .03, t * (W / 2 - .05) - .03, t * (W / 2 - .05) + .03, 0, .05);
    handle(prop, L / 2 - .03, 0, top * .55, .2, false, BRASS, .016);
  }
  if (room >= .06) {
    const [x, y] = at(long * .2, 0);
    bookPile(prop, x, y, top, room >= .12 ? 3 : 1, 5 + v);
    const [mx, my] = at(-long * .18, short * .12);
    if (room >= .1) mug(prop, mx, my, top);
    const [px, py] = at(-long * .05, -short * .14);
    chip(prop, 'matte', DARK, [px, py, top + .012], [.05, .17, .022], yaw + .5);
  }
};

/** A drawer pedestal with fronts toward +X. */
function pedestal(prop: Prop, finish: Finish, body: string, face: string, x0: number, x1: number, y0: number, y1: number, z1: number) {
  block(prop, finish, body, x0, x1 - .02, y0, y1, .04, z1, .008);
  block(prop, 'matte', BLACK, x0 + .02, x1 - .05, y0 + .02, y1 - .02, 0, .04);
  let z = z1 - .015;
  for (const [i, share] of [.22, .3, .42].entries()) {
    const h = (z1 - .06) * share;
    block(prop, finish, face, x1 - .022, x1 - .004, y0 + .012, y1 - .012, z - h + .008, z, .006);
    handle(prop, x1 - .006, (y0 + y1) / 2, z - (i === 2 ? h * .3 : h / 2), Math.min(.13, (y1 - y0) * .4), false, ALLOY, .012);
    z -= h + .006;
  }
}

export const desk: Builder = (prop, { L, W, H, variant }) => {
  const v = variantOf('desk', variant);
  const top = Math.min(.76, H), room = H - top;
  const side = clamp(W * .27, .3, .46), front = L / 2, rear = -L / 2;
  if (v === 0) {
    block(prop, 'paint', '#b9b7ae', rear, front, -W / 2, W / 2, top - .032, top, .008);
    pedestal(prop, 'paint', '#6d7379', '#80868c', rear + .05, front - .03, W / 2 - side - .02, W / 2 - .02, top - .032);
    for (const x of [rear + .08, front - .08]) block(prop, 'metal', '#4d5257', x - .025, x + .025, -W / 2 + .04, -W / 2 + .09, .03, top - .032);
    block(prop, 'metal', '#4d5257', rear + .04, front - .04, -W / 2 + .03, -W / 2 + .1, 0, .03);
    block(prop, 'paint', '#80868c', rear + .05, rear + .068, -W / 2 + .09, W / 2 - side - .02, top * .38, top - .05);
  } else if (v === 1) {
    block(prop, 'wood', '#5a3521', rear, front, -W / 2, W / 2, top - .045, top, .014);
    for (const s of [-1, 1]) pedestal(prop, 'wood', '#47291a', '#573220', rear + .07, front - .04,
      s > 0 ? W / 2 - side - .03 : -W / 2 + .03, s > 0 ? W / 2 - .03 : -W / 2 + side + .03, top - .045);
    block(prop, 'wood', '#47291a', rear + .07, rear + .095, -W / 2 + side, W / 2 - side, .12, top - .05);
    if (W - side * 2 > .5) {
      block(prop, 'wood', '#573220', front - .066, front - .045, -W / 2 + side + .04, W / 2 - side - .04, top - .13, top - .05);
      handle(prop, front - .046, 0, top - .09, .14, false, BRASS, .014);
    }
  } else {
    block(prop, 'paint', '#5a6444', rear, front, -W / 2, W / 2, top - .035, top, .008);
    block(prop, 'paint', '#4a5338', rear + .02, front - .02, -W / 2 + .02, W / 2 - .02, top - .1, top - .035);
    for (const y of [-W / 2 + .1, W / 2 - .1]) {
      prop.tube('metal', DARK, [[front - .06, y, .018], [rear + .08, y, top - .1]], .018, .02, 8);
      prop.tube('metal', DARK, [[rear + .06, y, .018], [front - .08, y, top - .1]], .018, .02, 8);
      stick(prop, 'metal', DARK, [front - .06, y, .018], [rear + .06, y, .018], .014);
    }
    stick(prop, 'metal', DARK, [0, -W / 2 + .1, top * .45], [0, W / 2 - .1, top * .45], .012);
  }
  if (room < .006) return;
  // Sitter at +X: screen and lamp at the back, papers and drinks at the front.
  if (v === 0) {
    if (room >= .25) laptop(prop, -.02, -W * .06, top);
    else papers(prop, 0, -W * .06, top, .1, 2);
    if (room >= .4) shadeLamp(prop, rear + .17, W / 2 - .2, top, Math.min(.46, room), '#e8e2d0', DARK);
    papers(prop, .02, W * .28, top, .2);
    if (room >= .1) {
      mug(prop, front - .15, -W / 2 + .17, top, RED);
      prop.box('paint', '#2f4a63', [rear + .14, -W / 2 + .2, top + .045], [.11, .19, .09], .015, .2);
      for (let i = 0; i < 4; i++) stick(prop, 'paint', pick(BOOKS, i), [rear + .14, -W / 2 + .16 + i * .025, top + .07], [rear + .12 + i * .012, -W / 2 + .15 + i * .03, top + .098], .005);
    }
  } else if (v === 1) {
    block(prop, 'matte', '#2f4535', -.08, front - .09, -Math.min(.3, W * .2), Math.min(.3, W * .2), top, top + Math.min(.006, room), .001);
    papers(prop, .06, -.04, top + .006, -.06, room >= .02 ? 3 : 1);
    if (room >= .1) {
      mug(prop, front - .14, W / 2 - .18, top);
      bookPile(prop, rear + .17, -W / 2 + .2, top, 3, 9);
    }
    if (room >= .36) shadeLamp(prop, rear + .18, W / 2 - .22, top, Math.min(.44, room), '#2f7a52', BRASS, false);
  } else {
    papers(prop, .05, 0, top, 1.5, room >= .016 ? 4 : 1);
    chip(prop, 'matte', '#8a9a72', [.02, -W * .2, top + .003], [.34, .44, .005], .1);
    if (room >= .22) {
      const x = rear + .18, y = W / 2 - .26;
      block(prop, 'paint', '#3f4a32', x - .09, x + .09, y - .18, y + .18, top, top + .2, .02);
      for (let i = 0; i < 4; i++) chip(prop, 'matte', BLACK, [x + .093, y - .06, top + .05 + i * .03], [.006, .17, .012]);
      for (let i = 0; i < 3; i++) prop.rod('metal', ALLOY, [x + .09, y + .07 + i * .04, top + .13], [x + .11, y + .07 + i * .04, top + .13], .015, .013, 10);
      stick(prop, 'metal', DARK, [x - .05, y + .14, top + .2], [x - .05, y + .14, top + Math.min(room, .55)], .004);
    }
    if (room >= .1) mug(prop, front - .14, -W / 2 + .18, top, '#5a6444');
  }
};

export const monitorDesk: Builder = (prop, { L, W, H, variant }) => {
  const v = variantOf('monitorDesk', variant);
  const top = clamp(H - .42, .66, .76), room = H - top, front = L / 2, rear = -L / 2;
  const screens = counted(W - .2, .62, 1, 4), each = Math.min(.62, (W - .06) / screens - .02);
  const wood = v === 1 ? '#1d1f24' : v === 2 ? '#545b62' : '#c4c0b4';
  block(prop, v === 2 ? 'metal' : 'paint', wood, rear, front, -W / 2, W / 2, top - .035, top, .01);
  for (const s of [-1, 1]) block(prop, 'metal', DARK, rear + .05, front - .06, s * (W / 2 - .05) - .025, s * (W / 2 - .05) + .025, 0, top - .035);
  block(prop, 'metal', DARK, rear + .06, rear + .09, -W / 2 + .07, W / 2 - .07, top * .3, top * .78);
  if (v === 2) {
    // Back panel with two banks of screens and a sloped control surface.
    for (const s of [-1, 1]) block(prop, 'metal', DARK, rear, rear + .05, s * (W / 2 - .03) - .025, s * (W / 2 - .03) + .025, top, H - .02);
    block(prop, 'metal', '#353b42', rear, rear + .04, -W / 2 + .03, W / 2 - .03, top + room * .06, H - .015);
    const rows = room > .6 ? 2 : 1, cols = counted(W - .1, .42, 2, 6);
    const h = (room - .1) / rows, w = (W - .1) / cols;
    for (let row = 0; row < rows; row++) bays(cols, W - .1).forEach((y, i) => {
      const z = top + .075 + h * (row + .5);
      block(prop, 'matte', BLACK, rear + .04, rear + .065, y - w / 2 + .012, y + w / 2 - .012, z - h / 2 + .012, z + h / 2 - .012, .006);
      chip(prop, 'glow', pick(['#35617e', '#2f6b5f', '#4a5f8a', '#587a99'], i, row), [rear + .067, y, z], [.003, w - .065, h - .065]);
      chip(prop, 'glow', '#b7d8e8', [rear + .07, y - w * .1, z + h * .12], [.003, w * .35, h * .14]);
    });
    for (let i = 0; i < counted(W - .4, .1, 4, 30); i++) {
      const y = -W / 2 + .2 + i * .1;
      chip(prop, 'glow', pick(['#e0533c', '#f0b73a', '#4fd07a', '#e8ecef'], i, 3), [-.05, y, top + .008], [.025, .035, .012]);
      chip(prop, 'metal', ALLOY, [.02, y, top + .006], [.05, .012, .01]);
    }
  } else {
    const n = v === 1 ? Math.max(screens, W >= 1.5 ? 3 : screens) : screens;
    const w = Math.min(each, (W - .04) / n - .012);
    bays(n, n * (w + .014)).forEach((y, i) => {
      const off = y / (W / 2);
      monitor(prop, rear + .19 + Math.abs(off) * .05, y, top, w, Math.min(.52, room), -off * .28,
        v === 1 ? pick(['#7a3fa8', '#2f8fb0', '#b0456a'], i) : '#3f7398');
    });
  }
  keyboard(prop, front - .17, -W * .04, top);
  soft(prop, BLACK, [front - .17, -W * .04 + .31, top + .018], [.11, .065, .035], .016);
  chip(prop, 'matte', '#2c3138', [front - .17, -W * .04 + .31, top + .002], [.21, .23, .003]);
  mug(prop, front - .16, -W / 2 + .16, top, v === 1 ? '#c23b4e' : WHITE);
  if (v === 0) {
    papers(prop, front - .2, W / 2 - .22, top, .35);
    for (let i = 0; i < 2; i++) prop.box('paint', '#4d5660', [rear + .2, -W / 2 + .14 + i * .07, top + .14], [.24, .06, .28], .008);
  } else if (v === 1) {
    const y = W / 2 - .2;
    block(prop, 'paint', BLACK, rear + .1, rear + .52, y - .1, y + .1, .02, Math.min(.5, top - .08), .016);
    block(prop, 'glow', '#6b5cff', rear + .522, rear + .526, y - .07, y - .055, .06, Math.min(.46, top - .12), .001);
    for (const z of [.16, .34]) prop.tube('glow', '#39d6e0', Array.from({ length: 12 }, (_, i): P3 => [rear + .525, y + .02 + Math.cos(i * Math.PI / 6) * .055, Math.min(z, top - .2) + Math.sin(i * Math.PI / 6) * .055]), .006, .02, 5, true);
    block(prop, 'glow', '#e0418f', front - .008, front - .003, -W / 2 + .03, W / 2 - .03, top - .026, top - .014, .001);
    // Headset on the desk.
    const hx = front - .2, hy = W / 2 - .24;
    prop.tube('matte', BLACK, [[hx, hy - .08, top + .05], [hx, hy - .06, top + .14], [hx, hy + .06, top + .14], [hx, hy + .08, top + .05]], .012, .06, 6);
    for (const s of [-1, 1]) soft(prop, '#c23b4e', [hx, hy + s * .085, top + .04], [.07, .04, .08], .018);
  }
};

export const counter: Builder = (prop, { L, W, H, variant }) => {
  const v = variantOf('counter', variant);
  const top = Math.min(1.05, H), room = H - top, front = L / 2, rear = -L / 2;
  const [body, face, slabColor, slabFinish] = ([
    ['#6b4a30', '#8c6a48', STONE, 'paint'], ['#35504a', '#41625a', '#d9d3c2', 'wood'],
    ['#8d959b', '#9ea6ac', '#c3c9cd', 'metal'], ['#3c2f27', '#55433a', '#9b9a94', 'paint'],
  ] as const)[v];
  block(prop, 'matte', BLACK, rear + .08, front - .09, -W / 2 + .03, W / 2 - .03, 0, .09);
  // Customer face, ends and an open staff side with shelves.
  block(prop, v === 2 ? 'metal' : 'wood', body, front - .09, front - .05, -W / 2 + .015, W / 2 - .015, .09, top - .045, .008);
  const modules = counted(W, .9, 1, 8);
  for (let i = 0; i <= modules; i++) {
    const y = -W / 2 + .03 + (W - .06) * i / modules;
    block(prop, v === 2 ? 'metal' : 'wood', body, rear + .09, front - .09, y - .015, y + .015, .09, top - .045, .004);
  }
  for (const z of [.12, top * .52]) block(prop, v === 2 ? 'metal' : 'wood', body, rear + .1, front - .09, -W / 2 + .04, W / 2 - .04, z - .012, z + .012, .003);
  for (let i = 0; i < counted(W - .2, .36, 1, 12); i++) {
    const y = -W / 2 + .2 + i * .36, z = top * .52 + .012;
    if (noise(i, v) < .3) continue;
    block(prop, 'matte', pick([CARTON, '#4d5c6b', '#7a3d33', PAPER], i, v), rear + .14, front - .14, y - .12, y + .12, z, z + Math.min(.2, top * .2) * (.5 + noise(i, 2) * .5), .012);
  }
  const bay = (W - .06) / modules;
  bays(modules, W - .06).forEach(y => {
    if (v === 0) {
      const slats = counted(bay - .1, .075, 3, 18);
      bays(slats, bay - .08).forEach(dy => chip(prop, 'wood', face, [front - .04, y + dy, (top + .06) / 2], [.022, (bay - .08) / slats - .022, top - .2]));
    } else if (v === 1) {
      block(prop, 'wood', face, front - .05, front - .032, y - bay / 2 + .07, y + bay / 2 - .07, .18, top - .12, .007);
      block(prop, 'wood', body, front - .036, front - .026, y - bay / 2 + .12, y + bay / 2 - .12, .24, top - .18, .004);
    } else if (v === 2) {
      block(prop, 'metal', face, front - .05, front - .035, y - bay / 2 + .03, y + bay / 2 - .03, .13, top - .08, .006);
      chip(prop, 'matte', BLACK, [front - .033, y, .2], [.006, bay * .5, .03]);
    } else {
      for (const [z0, z1] of [[top - .28, top - .09], [.16, top - .32]] as const) {
        block(prop, 'wood', face, front - .05, front - .034, y - bay / 2 + .045, y + bay / 2 - .045, z0, z1, .007);
        handle(prop, front - .036, y, z1 - .06, Math.min(.18, bay * .35), false, BRASS, .016);
      }
    }
  });
  block(prop, slabFinish, slabColor, rear, front, -W / 2, W / 2, top - .045, top, .012);
  if (room < .004) return;
  const y = W * .22;
  if (room >= .36) monitor(prop, -L * .12, y, top, Math.min(.42, W * .4), Math.min(.4, room), Math.PI);
  else papers(prop, 0, y, top, .2, 1);
  if (room >= .05) keyboard(prop, rear + .11, y, top);
  if (v === 0 || v === 3) {
    papers(prop, .02, -W * .06, top, .5, room >= .02 ? 3 : 1);
    if (room >= .1) {
      prop.lathe('metal', BRASS, [front - .14, -W * .06, top], [[0, 0], [.06, 0], [.05, .012], [.04, .05], [.012, .065], [.01, .085], [0, .085]], 16);
      bookPile(prop, -L * .1, -W * .32, top, 2, 3);
    }
  } else if (v === 1) {
    if (room >= .22) {
      const ty = -W * .24;
      block(prop, 'paint', '#3a3f45', -L * .2, L * .12, ty - .17, ty + .17, top, top + .1, .018);
      prop.box('paint', '#3a3f45', [-L * .06, ty, top + .16], [.15, .3, .1], .02, 0, -.3);
      for (let r = 0; r < 3; r++) for (let c = 0; c < 5; c++) chip(prop, 'matte', PAPER, [-L * .2 + .045 + r * .045, ty - .1 + c * .05, top + .106], [.03, .032, .012]);
    }
  } else if (room >= .1) {
    for (let i = 0; i < 4; i++) {
      const bx = -.04 + (i % 2) * .1, by = -W * .28 + i * .09;
      prop.lathe('glass', '#7fb6c2', [bx, by, top], [[0, 0], [.035, 0], [.035, .07], [.015, .095], [.015, .11], [0, .11]], 10);
    }
    block(prop, 'paint', '#d9d9d4', -.12, .1, -W * .08 - .12, -W * .08 + .12, top, top + Math.min(.16, room), .02);
  }
};

export const barCounter: Builder = (prop, { L, W, H, variant }) => {
  const v = variantOf('barCounter', variant);
  const top = Math.min(1.1, H), room = H - top, front = L / 2, rear = -L / 2;
  const body = ['#3b2116', '#2e1a14', '#3a3f44'][v], slab = ['#5a3019', '#3a2418', '#8a6038'][v];
  const face = front - .1;
  block(prop, 'matte', BLACK, rear + .1, face - .04, -W / 2 + .02, W / 2 - .02, 0, .08);
  block(prop, v === 2 ? 'metal' : 'wood', body, face - .05, face, -W / 2 + .01, W / 2 - .01, .08, top - .055, .008);
  const n = counted(W, .7, 2, 10), bay = (W - .04) / n;
  for (const s of [-1, 1]) block(prop, 'wood', body, rear + .09, face, s * (W / 2 - .02) - .02, s * (W / 2 - .02) + .02, .08, top - .055, .006);
  bays(n, W - .04).forEach((y, i) => {
    if (v === 0) {
      block(prop, 'wood', '#4d2c1b', face, face + .016, y - bay / 2 + .06, y + bay / 2 - .06, .26, top - .13, .007);
      block(prop, 'wood', body, face + .012, face + .022, y - bay / 2 + .12, y + bay / 2 - .12, .33, top - .2, .004);
      block(prop, 'wood', '#4d2c1b', face, face + .028, y - bay / 2 - .012, y - bay / 2 + .022, .09, top - .06, .006);
    } else if (v === 1) {
      const rolls = counted(bay, .12, 3, 8);
      bays(rolls, bay - .01).forEach(dy => soft(prop, '#7a2723', [face + .025, y + dy, (.2 + top - .1) / 2], [.055, (bay - .01) / rolls - .003, top - .32], .026, { detail: 0 }));
      for (const dy of [-bay / 4, bay / 4]) ball(prop, 'metal', BRASS, [face + .052, y + dy, top - .2], .011);
    } else {
      const ribs = counted(bay, .11, 4, 9);
      bays(ribs, bay).forEach(dy => prop.rod('metal', i % 2 ? '#6a7076' : '#747a80', [face + .006, y + dy, .14], [face + .006, y + dy, top - .1], .028, .028, 8));
      block(prop, 'metal', DARK, face + .018, face + .038, y - bay / 2, y - bay / 2 + .03, .09, top - .06);
    }
  });
  block(prop, 'wood', slab, rear + .03, front, -W / 2, W / 2, top - .055, top, .022);
  block(prop, 'metal', v === 2 ? DARK : BRASS, front - .012, front - .001, -W / 2 + .01, W / 2 - .01, top - .045, top - .018, .004);
  // Foot rail.
  stick(prop, 'metal', v === 2 ? ALLOY : BRASS, [front - .03, -W / 2 + .05, .2], [front - .03, W / 2 - .05, .2], .022);
  for (let i = 0; i <= n; i++) {
    const y = -W / 2 + .08 + (W - .16) * i / n;
    stick(prop, 'metal', v === 2 ? ALLOY : BRASS, [face, y, .2], [front - .03, y, .2], .012);
  }
  // Bartender side: shelves of stock under the top.
  for (let i = 0; i <= Math.min(n, 4); i++) {
    const y = -W / 2 + .04 + (W - .08) * i / Math.min(n, 4);
    block(prop, 'wood', body, rear + .1, face - .05, y - .012, y + .012, .08, top - .055, .003);
  }
  for (const z of [.3, .68]) {
    if (z + BOTTLE + .03 > top - .06) continue;
    block(prop, 'wood', OAK_DARK, rear + .11, face - .05, -W / 2 + .04, W / 2 - .04, z - .022, z, .003);
    for (let i = 0, count = counted(W - .2, .12, 3, 40); i < count; i++) {
      if (noise(i, z * 10, v) < .18) continue;
      bottle(prop, rear + .18 + noise(i, 3) * .03, -W / 2 + .12 + (W - .24) * i / (count - 1), z, pick(['#2b6a3e', '#6b2f1f', '#b9863a', '#c3d4d6'], i, z * 7));
    }
  }
  if (room < .012) return;
  block(prop, 'rubber', BLACK, rear + .08, rear + .24, -W * .3, W * .05, top, top + .01, .002);
  if (room >= .22) {
    const tx = -.06, ty = -W * .22, h = Math.min(.36, room);
    prop.rod('metal', CHROME, [tx, ty, top], [tx, ty, top + h - .09], .03, .03, 12);
    block(prop, 'metal', CHROME, tx - .035, tx + .035, ty - .2, ty + .2, top + h - .11, top + h - .07, .012);
    for (let i = -1; i <= 1; i++) {
      prop.tube('metal', CHROME, [[tx - .03, ty + i * .13, top + h - .09], [tx - .09, ty + i * .13, top + h - .1], [tx - .09, ty + i * .13, top + h - .14]], .009, .02, 6);
      prop.rod('paint', ['#a52c24', '#2f6b4f', CREAM][i + 1], [tx, ty + i * .13, top + h - .07], [tx - .02, ty + i * .13, top + h - .005], .012, .018, 8);
    }
    block(prop, 'metal', STEEL, tx - .14, tx - .04, ty - .2, ty + .2, top, top + .02, .006);
  }
  for (let i = 0, count = counted(W, .55, 1, 8); i < count; i++) {
    const y = -W / 2 + W * (i + .5) / count;
    if (room >= .11) {
      prop.lathe('glass', '#b9d4da', [front - .2, y + .1, top], [[0, 0], [.028, 0], [.036, .11], [.031, .11], [.024, .012], [0, .012]], 10);
      chip(prop, 'matte', '#7a2723', [front - .2, y + .1, top + .002], [.09, .09, .004], .3);
    }
    if (room >= BOTTLE && i % 2 === 0) {
      bottle(prop, -L * .12, y - .08, top, pick(['#2b6a3e', '#b9863a', '#6b2f1f'], i));
      bottle(prop, -L * .12 - .07, y, top, '#c3d4d6', .9);
    }
  }
};

export const poolTable: Builder = (prop, { L, W, H, variant }) => {
  const v = variantOf('poolTable', variant);
  const felt = ['#1f6b47', '#8e2b30', '#24557d'][v], lip = ['#17553a', '#732227', '#1c4565'][v];
  const top = Math.min(.82, H - .035), rail = clamp(W * .09, .09, .14);
  const x = L / 2 - rail, y = W / 2 - rail, bed = top - .037;
  const wood = '#4a2a18';
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
    prop.lathe('wood', wood, [sx * (L / 2 - .2), sy * (W / 2 - .17), 0], [[0, 0], [.055, 0], [.075, .03], [.06, .1], [.09, top * .42], [.075, top * .55], [.095, top - .22], [0, top - .22]], 14);
  }
  block(prop, 'wood', wood, -L / 2 + .05, L / 2 - .05, -W / 2 + .05, W / 2 - .05, top - .23, bed - .012, .02);
  block(prop, 'wood', '#5f3820', -L / 2 + .12, L / 2 - .12, -W / 2 + .046, W / 2 - .046, top - .2, top - .09, .004);
  block(prop, 'matte', felt, -x, x, -y, y, bed - .012, bed, .002);
  // Rails split at the pockets, each with a cloth cushion and sight markers.
  const gap = .075;
  for (const s of [-1, 1]) {
    for (const [a, b] of [[-L / 2 + rail + gap - .02, -gap * .8], [gap * .8, L / 2 - rail - gap + .02]] as const) {
      block(prop, 'wood', wood, a - .01, b + .01, s > 0 ? y + .035 : -W / 2, s > 0 ? W / 2 : -y - .035, bed - .02, top, .012);
      block(prop, 'matte', lip, a, b, s > 0 ? y - .012 : -y - .036, s > 0 ? y + .036 : -y + .012, bed + .014, top - .006, .012);
    }
    block(prop, 'wood', wood, s > 0 ? x + .035 : -L / 2, s > 0 ? L / 2 : -x - .035, -y + gap - .02, y - gap + .02, bed - .02, top, .012);
    block(prop, 'matte', lip, s > 0 ? x - .012 : -x - .036, s > 0 ? x + .036 : -x + .012, -y + gap, y - gap, bed + .014, top - .006, .012);
    for (let i = 1; i < 8; i++) if (i !== 4) chip(prop, 'paint', PAPER, [-L / 2 + L * i / 8, s * (W / 2 - rail * .3), top], [.018, .018, .003], Math.PI / 4);
  }
  for (const px of [-1, 0, 1]) for (const s of [-1, 1]) {
    const cx = px * (x + .018), cy = s * (y + (px ? .018 : rail - .075));
    prop.lathe('matte', '#0c0d0e', [cx, cy, bed - .011], [[0, 0], [.058, 0], [.058, .013], [0, .013]], 16);
    prop.tube('metal', BRASS, Array.from({ length: 16 }, (_, i): P3 => [cx + Math.cos(i * Math.PI / 8) * .062, cy + Math.sin(i * Math.PI / 8) * .062, top - .012]), .011, .02, 5, true);
    if (px) block(prop, 'metal', BRASS, px * L / 2 - (px > 0 ? .085 : 0), px * L / 2 + (px < 0 ? .085 : 0), s > 0 ? W / 2 - .085 : -W / 2, s > 0 ? W / 2 : -W / 2 + .085, top - .06, top - .002, .03);
  }
  const R = Math.min(.0286, (H - bed) / 2 - .002);
  const colors = ['#e8b32a', '#2257a8', '#b12a24', '#5c3391', '#d8661f', '#23784a', '#7c1f24', '#141517'];
  let k = 0;
  for (let row = 0; row < 5; row++) for (let i = 0; i <= row; i++) {
    ball(prop, 'paint', colors[k++ % colors.length], [x * .42 + row * R * 1.75, (i - row / 2) * R * 2.02, bed + R], R);
  }
  ball(prop, 'paint', '#f2efe4', [-x * .5, .05, bed + R], R);
  const cue = (cy: number, x0: number) => {
    prop.rod('wood', PINE, [x0, cy, bed + .012], [x0 + 1, cy + .05, bed + .012], .011, .007, 8);
    prop.rod('wood', '#3b2314', [x0, cy, bed + .012], [x0 + .32, cy + .016, bed + .012], .0125, .011, 8);
  };
  if (x > .8) cue(-y * .5, -x * .7);
  block(prop, 'matte', '#3a6ea8', -x * .1, -x * .1 + .03, y + .045, y + .075, top, Math.min(H, top + .022), .004);
};

export const workbench: Builder = (prop, { L, W, H, variant }) => {
  const v = variantOf('workbench', variant);
  if (v === 0 && H >= 1.9 && W >= 1.4 && W <= 2.6) {
    // The Chalet garage bench, pegboard and tools included.
    const from = mark(prop);
    reuse(prop, garageWorkbench, { L, W, H: .9, variant: 0 });
    fit(prop, from, L, W, 0, H);
    return;
  }
  const top = Math.min(.9, H), room = H - top, front = L / 2, rear = -L / 2;
  const steel = v === 1;
  block(prop, steel ? 'metal' : 'wood', steel ? '#848c92' : v === 2 ? '#b9b3a0' : '#cbb98f', rear, front, -W / 2, W / 2, top - .07, top, .012);
  block(prop, 'metal', steel ? '#3f4d5c' : STEEL, rear + .04, front - .04, -W / 2 + .04, W / 2 - .04, top - .14, top - .07);
  const posts = counted(W, 1.4, 2, 4);
  for (let i = 0; i < posts; i++) {
    const y = -W / 2 + .06 + (W - .12) * i / (posts - 1);
    for (const x of [rear + .07, front - .07]) block(prop, 'metal', STEEL, x - .03, x + .03, y - .03, y + .03, 0, top - .07);
  }
  block(prop, 'wood', OAK_DARK, rear + .07, front - .07, -W / 2 + .07, W / 2 - .07, .2, .235, .006);
  for (let i = 0, n = counted(W - .2, .5, 1, 7); i < n; i++) {
    const y = -W / 2 + .1 + (W - .2) * (i + .5) / n;
    block(prop, 'paint', pick(['#3f5563', '#a7281f', '#56632f', '#8a8f94'], i, v), rear + .14, front - .14, y - .17, y + .17, .235, .235 + .14 + noise(i, v) * .14, .03);
  }
  if (steel && W > 1.2) pedestal(prop, 'paint', '#2f5075', '#3a6190', rear + .08, front - .05, -W / 2 + .1, -W / 2 + .55, top - .14);
  if (room >= .5) {
    // Pegboard with hanging tools and a lit strip.
    const z1 = Math.min(H, top + 1), face = rear + .05;
    for (const y of [-W / 2 + .05, W / 2 - .05]) block(prop, 'metal', STEEL, rear, rear + .03, y - .025, y + .025, top - .07, z1);
    block(prop, 'wood', v === 1 ? '#6a7278' : '#a8926a', rear + .02, face, -W / 2 + .03, W / 2 - .03, top + .14, z1 - .04, .004);
    const mid = top + (z1 - top) * .55, reach = Math.min(.18, (z1 - top) * .28);
    for (let i = 0, n = counted(W - .2, .14, 5, 28); i < n; i++) {
      const y = -W / 2 + .14 + (W - .28) * i / (n - 1), kind = Math.floor(noise(i, v, 5) * 5);
      const x = face + .014;
      chip(prop, 'metal', DARK, [face + .008, y, mid + reach + .02], [.02, .012, .012]);
      if (kind === 0) {
        chip(prop, 'wood', '#8a5a30', [x, y, mid + reach * .1], [.022, .03, reach * 1.6]);
        chip(prop, 'metal', DARK, [x, y, mid + reach * .9], [.035, .11, .045]);
      } else if (kind === 1) {
        chip(prop, 'metal', ALLOY, [x, y, mid + reach * .2], [.012, .03, reach * 1.4]);
        prop.tube('metal', ALLOY, [[x, y - .035, mid + reach], [x, y - .025, mid + reach * .72], [x, y + .025, mid + reach * .72], [x, y + .035, mid + reach]], .011, .02, 6);
      } else if (kind === 2) {
        chip(prop, 'metal', ALLOY, [x, y, mid + reach * .05], [.008, .025, reach]);
        chip(prop, 'paint', pick(['#d79a2b', RED, '#2f5d8a'], i), [x, y, mid + reach * .75], [.028, .035, reach * .55]);
      } else if (kind === 3) {
        prop.tube('rubber', BLACK, Array.from({ length: 10 }, (_, j): P3 => [x, y + Math.cos(j * Math.PI / 5) * .06, mid + Math.sin(j * Math.PI / 5) * .06]), .012, .02, 5, true);
      } else {
        chip(prop, 'metal', CHROME, [x, y, mid + reach * .3], [.006, .11, reach * .7], 0, 0, .25);
        chip(prop, 'wood', '#8a4a26', [x, y - .03, mid + reach * .85], [.028, .07, .07]);
      }
    }
    block(prop, 'metal', STEEL, rear, rear + .14, -W * .34, W * .34, z1 - .045, z1, .014);
    block(prop, 'glow', '#eaf8f2', rear + .05, rear + .12, -W * .32, W * .32, z1 - .06, z1 - .045, .004);
  }
  if (room < .012) return;
  if (v === 2) {
    // Electronics: instruments at the back, mat, iron and boards.
    for (let i = 0, n = counted(W - .2, .55, 1, 5); i < n; i++) {
      const y = -W / 2 + .1 + (W - .2) * (i + .5) / n;
      if (room < .2) break;
      block(prop, 'paint', i % 2 ? '#c9cbc6' : '#3f474f', rear + .08, rear + .3, y - .18, y + .18, top, top + .17, .014);
      chip(prop, 'glow', '#59c98a', [rear + .303, y - .06, top + .095], [.004, .13, .09]);
      for (let k = 0; k < 4; k++) prop.rod('matte', BLACK, [rear + .3, y + .05 + k * .032, top + .07], [rear + .32, y + .05 + k * .032, top + .07], .012, .01, 8);
    }
    chip(prop, 'rubber', '#2d5f72', [front - .24, 0, top + .004], [.34, .6, .006]);
    for (let i = 0; i < 3; i++) chip(prop, 'matte', '#2f7a46', [front - .24 + (i % 2) * .05, -.16 + i * .15, top + .012], [.1, .13, .008], i);
  } else {
    // Vise at one end, then loose tools.
    const y = W / 2 - .16;
    if (room >= .16) {
      block(prop, 'metal', '#2f5d8a', front - .2, front - .06, y - .07, y + .07, top, top + .06, .014);
      for (const x of [front - .13, front - .055]) block(prop, 'metal', '#2f5d8a', x - .022, x + .022, y - .08, y + .08, top + .05, top + .15, .012);
      stick(prop, 'metal', CHROME, [front - .02, y - .11, top + .06], [front - .02, y + .11, top + .06], .009);
      prop.rod('metal', CHROME, [front - .06, y, top + .06], [front - .015, y, top + .06], .02, .02, 10);
    }
    if (room >= .1) {
      prop.box('paint', '#e0701f', [.02, -W * .28, top + .045], [.1, .24, .09], .035, -.5);
      prop.box('matte', DARK, [.09, -W * .28, top + .04], [.09, .07, .075], .02, -.5);
    }
    for (let i = 0; i < 4; i++) chip(prop, 'metal', ALLOY, [-.05 + i * .06, -W * .02 + i * .05, top + .008], [.03, .25, .014], .35 + i * .2);
    prop.tube('rubber', '#1c1d20', Array.from({ length: 12 }, (_, i): P3 => [Math.cos(i * Math.PI / 6) * .11, W * .2 + Math.sin(i * Math.PI / 6) * .11, top + .012]), .012, .04, 5, true);
  }
};
