/** Bathroom fixtures. Plumbing is at -X. */
import * as THREE from 'three';
import { loftGeometry, type Builder, type Finish, type P3, type Prop } from '../kit.ts';
import { variantOf } from './spec.ts';
import { ALLOY, BLACK, BRASS, CHROME, DARK, OAK_DARK, PAPER, PORCELAIN, STEEL, ball, bays, block, bottle, chip, counted,
  handle, pick, ring, soft, stick, vessel } from './util.ts';

function tap(prop: Prop, x: number, y: number, z: number, height: number, reach: number, color = CHROME) {
  if (height < .03) return;
  prop.rod('metal', color, [x, y, z], [x, y, z + Math.min(.04, height)], .022, .018, 10);
  if (height < .06) return;
  prop.tube('metal', color, [[x, y, z], [x, y, z + height - .014], [x + reach, y, z + height - .014], [x + reach, y, z + height - Math.min(.06, height * .45)]], .013, .04, 8);
  chip(prop, 'metal', color, [x - .012, y + .045, z + Math.min(.05, height * .5)], [.02, .055, .014]);
}

export const toilet: Builder = (prop, { L, W, H, variant }) => {
  const v = variantOf('toilet', variant);
  const d = Math.min(L, .76), rear = -L / 2, rim = Math.min(.42, H * .6), w = Math.min(W, .44);
  const finish: Finish = v ? 'metal' : 'paint', body = v ? '#aeb5ba' : PORCELAIN;
  const cx = rear + d * .62, a = d * .36, b = w * .43;
  prop.loft(finish, body, [ring(cx - .05, 0, a * .68, b * .62, 0, 3), ring(cx - .05, 0, a * .55, b * .5, rim * .25, 3), ring(cx - .03, 0, a * .6, b * .6, rim * .55, 2.4)]);
  vessel(prop, finish, body, cx, 0, a, b, rim * .48, rim, .055, 2.3, .62, rim * .62);
  prop.lathe('glass', '#9cc4cc', [cx + a * .02, 0, rim * .624], [[0, 0], [b * .48, 0]], 16);
  // Seat ring.
  const seat = v ? '#23262a' : '#f7f6f2';
  prop.tube(v ? 'matte' : 'paint', seat, ring(cx, 0, a - .028, b - .028, rim + .012, 2.3, 20).map((p): P3 => [p.x, p.y, p.z]), .022, .04, 6, true);
  block(prop, finish, body, rear + .02, cx - a + .09, -b * .72, b * .72, rim * .3, rim - .005, .03);
  if (v === 0) {
    soft(prop, body, [rear + .095, 0, (rim + H - .03) / 2], [.18, w, H - .03 - rim], .035, { finish: 'paint' });
    soft(prop, body, [rear + .098, 0, H - .022], [.196, Math.min(W, w + .018), .044], .018, { finish: 'paint' });
    chip(prop, 'metal', CHROME, [rear + .19, w * .28, H - .1], [.02, .07, .022]);
    // Lid raised against the cistern.
    const lid = prop.slab('paint', seat, ring(0, 0, a * .92, b * .96, 0, 2.3, 20).map(p => [p.x, p.y]), 0, .025, .008);
    lid.rotateY(-Math.PI / 2 + .08).translate(cx - a + .045, 0, Math.min(rim + a * .92 + .02, H - a * .92));
  } else {
    block(prop, finish, '#9aa1a7', rear, rear + .12, -w / 2, w / 2, rim * .3, Math.min(H, rim + .34), .025);
    prop.rod('metal', CHROME, [rear + .12, w * .2, Math.min(H, rim + .34) - .08], [rear + .14, w * .2, Math.min(H, rim + .34) - .08], .025, .022, 12);
    stick(prop, 'metal', CHROME, [rear + .03, 0, Math.min(rim + .3, H - .06)], [rear + .03, 0, H - .02], .018);
  }
  if (W >= .52) {
    // Paper roll and brush beside the bowl.
    const y = -W / 2 + .065;
    prop.lathe('metal', STEEL, [rear + .1, y, 0], [[0, 0], [.055, 0], [.048, .14], [.01, .15], [.008, .34], [0, .34]], 10);
    prop.rod('matte', PAPER, [cx - .02, y - .035, rim + .08], [cx - .02, y + .035, rim + .08], .058, .058, 14);
    stick(prop, 'metal', CHROME, [rear + .1, y, .34], [cx - .02, y, rim + .08], .007);
  }
};

export const washbasin: Builder = (prop, { L, W, H, variant }) => {
  const v = variantOf('washbasin', variant);
  const rear = -L / 2, front = L / 2, top = Math.min(.85, H - .07), room = H - top;
  const mirrored = H >= 1.6;
  const basins = v === 0 && W >= 1.25 ? Math.min(3, Math.floor(W / .65)) : 1;
  if (v === 0) {
    block(prop, 'matte', BLACK, rear + .04, front - .09, -W / 2 + .02, W / 2 - .02, 0, .09);
    block(prop, 'wood', '#6d4a32', rear, front - .05, -W / 2 + .012, W / 2 - .012, .09, top - .17, .008);
    const doors = counted(W, .42, 1, 6), dw = (W - .04) / doors;
    bays(doors, W - .04).forEach((y, i) => {
      block(prop, 'wood', '#82603f', front - .052, front - .03, y - dw / 2 + .006, y + dw / 2 - .006, .11, top - .19, .006);
      handle(prop, front - .032, y + (i % 2 ? -1 : 1) * dw * .3, top * .55, .12, true, CHROME, .018);
    });
    // Counter with cut-outs for the bowls.
    const bd = Math.min(L - .16, .38), bw = Math.min(.46, W / basins - .1), bx = .03;
    const slab = (x0: number, x1: number, y0: number, y1: number) => {
      if (x1 - x0 > .004 && y1 - y0 > .004) block(prop, 'paint', '#cfcac0', x0, x1, y0, y1, top - .04, top, .006);
    };
    slab(rear, bx - bd / 2, -W / 2, W / 2);
    slab(bx + bd / 2, front, -W / 2, W / 2);
    let edge = -W / 2;
    bays(basins, W).forEach(y => {
      slab(bx - bd / 2, bx + bd / 2, edge, y - bw / 2);
      edge = y + bw / 2;
      // Deck filling the corners between the square cut-out and the oval bowl.
      const deck = new THREE.Shape([[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => new THREE.Vector2(bx + i * bd / 2, y + j * bw / 2)));
      deck.holes.push(new THREE.Path(ring(bx, y, bd / 2 - .008, bw / 2 - .008, top, 2.6, 28).map(p => new THREE.Vector2(p.x, p.y))));
      prop.add('paint', '#cfcac0', new THREE.ShapeGeometry(deck).translate(0, 0, top - .001));
      vessel(prop, 'paint', PORCELAIN, bx, y, bd / 2 + .004, bw / 2 + .004, top - .15, top + .004, .024, 2.6, .72, top - .115);
      prop.lathe('metal', CHROME, [bx, y, top - .115], [[0, 0], [.022, 0], [.018, .004], [0, .002]], 10);
      tap(prop, bx - bd / 2 - .04, y, top, Math.min(.2, room), .11);
    });
    slab(bx - bd / 2, bx + bd / 2, edge, W / 2);
    for (const y0 of [-W / 2 + .012, W / 2 - .032]) block(prop, 'wood', '#6d4a32', rear, front - .05, y0, y0 + .02, top - .17, top - .04, .003);
    if (room >= .15) {
      const y = -W / 2 + .07;
      prop.lathe('paint', '#5f8fa0', [-.02, y, top], [[0, 0], [.03, 0], [.03, .1], [.012, .12], [0, .12]], 10);
      stick(prop, 'metal', CHROME, [-.02, y, top + .12], [-.02, y, top + .14], .007);
      prop.lathe('paint', PORCELAIN, [.1, W / 2 - .08, top], [[0, 0], [.03, 0], [.033, .085], [.028, .085], [.026, .01], [0, .01]], 10);
      stick(prop, 'paint', '#3f8f6a', [.1, W / 2 - .09, top + .02], [.1, W / 2 - .065, top + .14], .006);
    }
  } else if (v === 1) {
    prop.lathe('paint', PORCELAIN, [rear + .2, 0, 0], [[0, 0], [.12, 0], [.11, .03], [.07, .1], [.065, top - .22], [.11, top - .12], [0, top - .12]], 16);
    const a = Math.min(L, .52) / 2, b = Math.min(W, .6) / 2, cx = rear + a;
    vessel(prop, 'paint', PORCELAIN, cx, 0, a, b, top - .17, top, .045, 3.2, .55, top - .11);
    block(prop, 'paint', PORCELAIN, rear, rear + .1, -b * .96, b * .96, top - .06, top, .02);
    prop.lathe('metal', CHROME, [cx + .03, 0, top - .11], [[0, 0], [.024, 0], [.02, .004], [0, .002]], 10);
    tap(prop, rear + .055, 0, top, Math.min(.2, room), Math.min(.13, a));
    if (room >= .06) block(prop, 'matte', '#d9c2a0', rear + .03, rear + .08, b * .45, b * .75, top, top + .03, .014);
  } else {
    // Steel trough on legs with a tap per station.
    const taps = counted(W, .5, 1, 5);
    for (const y of [-W / 2 + .06, W / 2 - .06]) for (const x of [rear + .07, front - .09]) prop.rod('metal', STEEL, [x, y, 0], [x, y, top - .2], .022, .022, 10);
    vessel(prop, 'metal', ALLOY, 0, 0, L / 2 - .01, W / 2 - .004, top - .22, top, .026, 10, .9, top - .18);
    block(prop, 'metal', '#98a0a6', rear, rear + .03, -W / 2, W / 2, top - .08, Math.min(H, top + .14), .006);
    bays(taps, W - .1).forEach(y => {
      tap(prop, rear + .065, y, top - .004, Math.min(.2, room), .1);
      prop.lathe('metal', DARK, [0, y, top - .18], [[0, 0], [.03, 0], [.026, .005], [0, .003]], 10);
    });
    stick(prop, 'metal', STEEL, [rear + .1, -W / 2 + .06, .18], [rear + .1, W / 2 - .06, .18], .016);
    prop.tube('metal', STEEL, [[0, 0, top - .22], [0, 0, .25], [rear + .02, 0, .25]], .022, .06, 8);
  }
  if (mirrored) {
    const z0 = Math.max(top + .28, 1.1), z1 = Math.min(H, z0 + .75);
    for (let i = 0; i < basins; i++) {
      const y = -W / 2 + W * (i + .5) / basins, half = Math.min(.32, W / basins / 2 - .03);
      if (v !== 0) for (const s of [-1, 1]) block(prop, 'metal', STEEL, rear, rear + .012, y + s * half * .6 - .008, y + s * half * .6 + .008, top - .05, z0 + .02, .002);
      else block(prop, 'paint', '#cfcac0', rear, rear + .012, y - half, y + half, top, z0 + .02, .002);
      block(prop, 'metal', CHROME, rear, rear + .03, y - half, y + half, z0, z1, .008);
      block(prop, 'glass', '#a9c0c9', rear + .028, rear + .034, y - half + .025, y + half - .025, z0 + .025, z1 - .025, .001);
      for (const [dy, len] of [[-.35, .7], [-.12, .35]] as const) chip(prop, 'glow', '#e2edf0', [rear + .035, y + dy * half, (z0 + z1) / 2], [.001, .013, (z1 - z0) * len], 0, 0, .55);
    }
  }
};

export const bathtub: Builder = (prop, { L, W, H, variant }) => {
  const v = variantOf('bathtub', variant);
  const top = Math.min(.6, H), room = H - top, rear = -L / 2;
  const a = L / 2 - .006, b = W / 2 - .006;
  if (v === 0) {
    vessel(prop, 'paint', PORCELAIN, 0, 0, a, b, .09, top, .085, 9, .97, .2, 36);
    block(prop, 'paint', '#d8d8d2', rear + .03, -rear - .03, -b + .03, b - .03, 0, .1, .006);
    for (let i = -1; i <= 1; i++) block(prop, 'paint', '#dddcd6', i * L * .29 - L * .12, i * L * .29 + L * .12, b - .004, b + .004, .14, top - .12, .003);
  } else if (v === 1) {
    vessel(prop, 'paint', PORCELAIN, 0, 0, a, b, .14, top, .05, 3.2, .68, .22, 36);
    prop.tube('paint', PORCELAIN, ring(0, 0, a - .016, b - .016, top - .012, 3.2, 28).map((p): P3 => [p.x, p.y, p.z]), .016, .06, 8, true);
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
      const x = sx * a * .62, y = sy * b * .66;
      prop.tube('metal', BRASS, [[x * .92, y * .9, .2], [x * 1.04, y * 1.04, .1], [x * 1.1, y * 1.1, .034]], .028, .06, 8);
      ball(prop, 'metal', BRASS, [x * 1.1, y * 1.1, .033], .032);
    }
  } else {
    vessel(prop, 'wood', '#8a5f39', 0, 0, a, b, .02, top, .06, 2.6, .86, .1, 32);
    for (const z of [.14, top - .14]) {
      const k = .93 + .06 * (z / top);
      prop.tube('metal', '#3a3d40', ring(0, 0, a * k, b * k, z, 2.6, 28).map((p): P3 => [p.x, p.y, p.z]), .012, .06, 5, true);
    }
    for (let i = 0; i < 28; i++) {
      const t = i / 28 * Math.PI * 2, c = Math.cos(t), s = Math.sin(t);
      const x = Math.sign(c) * Math.abs(c) ** (2 / 2.6) * a * .955, y = Math.sign(s) * Math.abs(s) ** (2 / 2.6) * b * .955;
      stick(prop, 'wood', OAK_DARK, [x * .92, y * .92, .06], [x, y, top - .04], .006);
    }
  }
  const floor = v === 0 ? .2 : v === 1 ? .22 : .1;
  // Water, plug and tap at the head of the tub.
  const water = floor + (top - floor) * .34;
  prop.loft('glass', '#7fb2bd', [ring(0, 0, a * .8, b * .74, water - .004, v === 0 ? 9 : 3, 28), ring(0, 0, a * .82, b * .76, water, v === 0 ? 9 : 3, 28)]);
  const reach = .13, tx = rear + (v === 2 ? .02 : .045), height = Math.min(.24, room);
  if (v === 0) tap(prop, tx, 0, top, height, reach);
  else {
    prop.tube('metal', v === 1 ? BRASS : STEEL, [[rear + .012, 0, .012], [rear + .012, 0, Math.min(H - .014, top + .2)], [rear + reach + .05, 0, Math.min(H - .014, top + .2)], [rear + reach + .05, 0, Math.min(H - .05, top + .14)]], .012, .05, 8);
    for (const s of [-1, 1]) ball(prop, 'metal', v === 1 ? BRASS : STEEL, [rear + .02, s * .05, Math.min(H - .02, top + .06)], .018);
  }
  if (W >= .78 && room >= .14) for (let i = 0; i < 3; i++) bottle(prop, -rear - .06, -.1 + i * .08, top, pick(['#5f8fa0', '#c98ab0', '#e0d9c4'], i), Math.min(.6, (room - .01) / .29));
};

export const shower: Builder = (prop, { L, W, H, variant }) => {
  const v = variantOf('shower', variant);
  const rear = -L / 2, front = L / 2;
  vessel(prop, 'paint', v === 2 ? '#8d8f8a' : PORCELAIN, 0, 0, L / 2, W / 2, 0, v === 2 ? .06 : .11, .05, 12, .99, .028);
  prop.lathe('metal', DARK, [0, 0, .028], [[0, 0], [.05, 0], [.045, .006], [0, .006]], 14);
  for (let i = -1; i <= 1; i++) chip(prop, 'metal', CHROME, [0, i * .022, .037], [.07, .008, .004]);
  // Tiled back wall panel.
  const wallTop = H - .08;
  block(prop, 'paint', v === 2 ? '#a9aca4' : '#b9cfd2', rear, rear + .035, -W / 2, W / 2, .05, wallTop, .004);
  for (let z = .35; z < wallTop - .05; z += .28) chip(prop, 'matte', '#6f8184', [rear + .036, 0, z], [.002, W - .02, .007]);
  for (let i = 1, n = counted(W, .28, 2, 7); i < n; i++) chip(prop, 'matte', '#6f8184', [rear + .036, -W / 2 + W * i / n, wallTop / 2], [.002, .007, wallTop - .06]);
  const heads = v === 2 && W >= 1.3 ? 2 : 1;
  bays(heads, W).forEach(y => {
    prop.tube('metal', CHROME, [[rear + .05, y, 1.05], [rear + .05, y, H - .02], [rear + .24, y, H - .02], [rear + .26, y, H - .07]], .012, .05, 8);
    prop.lathe('metal', CHROME, [rear + .26, y, H - .11], [[0, 0], [.075, 0], [.07, .02], [.02, .045], [0, .045]], 16);
    prop.rod('metal', CHROME, [rear + .035, y, 1.1], [rear + .085, y, 1.1], .045, .035, 14);
    chip(prop, 'metal', CHROME, [rear + .09, y, 1.1], [.015, .11, .018]);
  });
  block(prop, 'metal', CHROME, rear + .035, rear + .12, -W * .36, -W * .2, 1.2, 1.215, .004);
  for (let i = 0; i < 2; i++) bottle(prop, rear + .08, -W * .32 + i * .08, 1.215, pick(['#5f8fa0', '#c98ab0'], i), .8);
  const rail = H - .14;
  if (v === 0) {
    // Curtain drawn across half the entry.
    for (const [a, b] of [[[front - .05, -W / 2 + .02], [front - .05, W / 2 - .02]], [[rear + .04, -W / 2 + .05], [front - .05, -W / 2 + .05]]] as const) {
      stick(prop, 'metal', CHROME, [a[0], a[1], rail], [b[0], b[1], rail], .012);
    }
    const wave = (z: number, k: number) => {
      const pts: THREE.Vector3[] = [], n = 26;
      for (let i = 0; i <= n; i++) pts.push(new THREE.Vector3(front - .055 + Math.sin(i * 1.45) * .028 * k + .007, -W / 2 + .03 + (W - .06) * .56 * i / n, z));
      for (let i = n; i >= 0; i--) pts.push(new THREE.Vector3(pts[i].x - .012, pts[i].y, z));
      return pts;
    };
    prop.add('matte', '#4f7f8c', loftGeometry([wave(.16, 1), wave(rail - .02, .7)]));
    for (let i = 0; i < 8; i++) ball(prop, 'metal', CHROME, [front - .05, -W / 2 + .05 + (W - .06) * .54 * i / 7, rail], .022);
    stick(prop, 'metal', CHROME, [rear + .02, W / 2 - .02, rail], [front - .05, W / 2 - .02, rail], .012);
  } else if (v === 1) {
    const q = .016;
    const post = (x: number, y: number) => block(prop, 'metal', ALLOY, x - q, x + q, y - q, y + q, .08, rail, .004);
    post(front - q, -W / 2 + q); post(front - q, W / 2 - q); post(front - q, W * .04); post(rear + .05, -W / 2 + q); post(rear + .05, W / 2 - q);
    for (const z of [.09, rail]) {
      for (const y of [-W / 2 + q, W / 2 - q]) stick(prop, 'metal', ALLOY, [rear + .05, y, z], [front - q, y, z], q * .8);
      stick(prop, 'metal', ALLOY, [front - q, -W / 2 + q, z], [front - q, W / 2 - q, z], q * .8);
    }
    for (const y of [-W / 2 + q, W / 2 - q]) stick(prop, 'metal', ALLOY, [rear + .05, y, 1.05], [front - q, y, 1.05], .008);
    handle(prop, front - q - .034, W * .1, 1.05, .3, true, CHROME, .026);
    for (const [y, len] of [[-.32, .5], [-.22, .26]] as const) chip(prop, 'glow', '#dceaee', [front - q, W * y, rail * .62], [.003, .01, len], 0, 0, .55);
  } else {
    for (const y of [-W / 2 + .03, W / 2 - .03]) {
      block(prop, 'paint', '#a9aca4', rear + .03, rear + L * .55, y - .03, y + .03, .05, 1.5, .008);
      block(prop, 'metal', STEEL, rear + .03, rear + L * .56, y - .035, y + .035, 1.5, 1.53, .006);
    }
    stick(prop, 'metal', ALLOY, [rear + .06, -W * .1, 1.5], [rear + .06, W * .3, 1.5], .01);
    block(prop, 'matte', '#4a6a8a', rear + .05, rear + .085, W * .06, W * .24, .95, 1.52, .016);
  }
};

export const urinal: Builder = (prop, { L, W, H, variant }) => {
  const v = variantOf('urinal', variant);
  const rear = -L / 2, front = L / 2, rim = Math.min(.65, H - .4);
  if (v === 1 && W >= .9) {
    // Legs stand under the tapered trough bottom and end inside it.
    for (const s of [-1, 1]) block(prop, 'metal', STEEL, rear + .045, rear + .095, s * (W * .42 - .06) - .02, s * (W * .42 - .06) + .02, 0, rim - .15, .004);
    vessel(prop, 'metal', ALLOY, rear + L * .5, 0, L / 2 - .002, W / 2, rim - .17, rim, .024, 10, .84, rim - .13);
    block(prop, 'metal', '#a5acb1', rear, rear + .025, -W / 2, W / 2, rim - .04, H - .08, .006);
    stick(prop, 'metal', CHROME, [rear + .05, -W / 2 + .02, H - .1], [rear + .05, W / 2 - .02, H - .1], .016);
    stick(prop, 'metal', CHROME, [rear + .03, 0, H - .1], [rear + .03, 0, H - .008], .012);
    for (let i = 0, n = counted(W - .1, .18, 2, 14); i < n; i++) stick(prop, 'metal', CHROME, [rear + .05, -W / 2 + .08 + (W - .16) * i / (n - 1), H - .1], [rear + .075, -W / 2 + .08 + (W - .16) * i / (n - 1), H - .14], .007);
    prop.tube('metal', STEEL, [[rear + L * .5, 0, rim - .17], [rear + L * .5, 0, .18], [rear + .02, 0, .18]], .022, .05, 8);
    return;
  }
  // Wall bowls with side flanks; the steel version adds privacy screens.
  const n = counted(W, .7, 1, 4), steel = v === 1;
  const w = Math.min(steel ? .34 : .42, W / n - (n > 1 ? .12 : 0));
  const skin: Finish = steel ? 'metal' : 'paint', color = steel ? ALLOY : PORCELAIN;
  bays(n, W).forEach((y, i) => {
    soft(prop, color, [rear + .035, y, (rim - .28 + H - .14) / 2], [.07, w * .9, H - .14 - rim + .28], .03, { finish: skin });
    const cx = rear + L * .52;
    vessel(prop, skin, color, cx, y, L * .46, w / 2, rim - .28, rim, .045, 2.6, .4, rim - .2);
    for (const s of [-1, 1]) soft(prop, color, [rear + .07 + L * .15, y + s * (w / 2 - .03), rim + .06], [L * .32, .05, .46], .024, { finish: skin });
    prop.lathe('metal', DARK, [cx, y, rim - .2], [[0, 0], [.03, 0], [.026, .006], [0, .004]], 10);
    prop.tube('metal', CHROME, [[rear + .08, y, H - .13], [rear + .08, y, H - .02], [rear + .03, y, H - .012]], .012, .03, 8);
    prop.rod('metal', CHROME, [rear + .05, y, H - .11], [rear + .13, y, H - .11], .028, .022, 12);
    prop.tube('metal', CHROME, [[rear + .06, y, rim - .26], [rear + .06, y, rim - .44], [rear + .024, y, rim - .44]], .022, .04, 8);
    if (i) block(prop, 'paint', '#8e9aa0', rear, front - .02, y - W / n / 2 - .014, y - W / n / 2 + .014, .42, Math.min(H, 1.3), .008);
  });
  if (steel) for (const y of [-W / 2 + .012, W / 2 - .012]) block(prop, 'paint', '#5f6b73', rear, front - .02, y - .01, y + .01, .3, Math.min(H, 1.35), .006);
};
