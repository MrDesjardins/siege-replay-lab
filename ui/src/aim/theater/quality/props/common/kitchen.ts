/** Kitchen run: counters, sinks, stoves and fridges. Fronts face +X, backs against -X. */
import { noise, type Builder, type Finish, type Prop } from '../kit.ts';
import { variantOf } from './spec.ts';
import { ALLOY, BLACK, BOTTLE, BRASS, CHROME, DARK, OAK, OAK_LIGHT, PAPER, PORCELAIN, RED, STEEL,
  ball, bays, block, bottle, chip, counted, handle, mug, pick, soft, stick, vessel } from './util.ts';

interface Style { body: string; face: string; top: string; pull: string; finish: Finish; topFinish: Finish }
const STYLES: Style[] = [
  { body: '#dcdcd6', face: '#eeeee9', top: '#44474b', pull: ALLOY, finish: 'paint', topFinish: 'paint' },
  { body: '#6e4a2e', face: '#8a6040', top: '#b99466', pull: BRASS, finish: 'wood', topFinish: 'wood' },
  { body: '#8d959b', face: '#a3abb1', top: '#bcc3c8', pull: CHROME, finish: 'metal', topFinish: 'metal' },
  { body: '#2f4a3c', face: '#3c5e4c', top: '#a7865a', pull: BRASS, finish: 'paint', topFinish: 'wood' },
];

/** Plinth, carcass and one front per unit up to z. */
function units(prop: Prop, s: Style, L: number, W: number, z: number, shaker: boolean) {
  const rear = -L / 2, face = L / 2 - .03;
  block(prop, 'matte', BLACK, rear + .02, face - .07, -W / 2 + .01, W / 2 - .01, 0, .09);
  block(prop, s.finish, s.body, rear, face - .022, -W / 2 + .004, W / 2 - .004, .09, z, .006);
  const n = counted(W, .6, 1, 9), w = (W - .012) / n;
  bays(n, W - .012).forEach((y, i) => {
    const front = (z0: number, z1: number, knob: number) => {
      block(prop, s.finish, s.face, face - .024, face, y - w / 2 + .006, y + w / 2 - .006, z0, z1, .006);
      if (shaker && z1 - z0 > .2) block(prop, s.finish, s.body, face - .004, face + .003, y - w / 2 + .065, y + w / 2 - .065, z0 + .06, z1 - .06, .002);
      handle(prop, face - .002, y + knob * w * .3, knob ? z1 - .12 : (z0 + z1) / 2 + (z1 - z0) * .22, .13, !!knob, s.pull, .022);
    };
    if (i % 3 === 1) {
      const h = (z - .115) / 3;
      for (let k = 0; k < 3; k++) front(.1 + h * k, .1 + h * (k + 1) - .012, 0);
    } else {
      front(z - .18, z - .012, 0);
      front(.1, z - .195, i % 2 ? -1 : 1);
    }
  });
}

/** Worktop clutter; heights stay under `room`. */
function clutter(prop: Prop, L: number, y: number, z: number, room: number, kind: number, seed: number) {
  const back = -L / 2 + .17;
  if (kind === 0 && room >= .26) {
    // Kettle.
    prop.lathe('metal', pick([CHROME, '#a52c24', '#2f3438'], seed), [back, y, z], [[0, 0], [.085, 0], [.092, .03], [.075, .15], [.04, .185], [0, .19]], 14);
    prop.tube('matte', BLACK, [[back, y - .065, z + .16], [back, y - .055, z + .245], [back, y + .055, z + .245], [back, y + .065, z + .16]], .012, .03, 6);
    prop.tube('metal', ALLOY, [[back + .07, y, z + .11], [back + .15, y, z + .17]], .015, .02, 6);
  } else if (kind === 1 && room >= .12) {
    for (let i = 0; i < 3; i++) {
      const h = Math.min(room - .03, .24 - i * .055);
      prop.lathe('glass', pick(['#d9c9a0', '#8a5a39', '#c9a05a'], seed, i), [back - .02, y - .12 + i * .12, z], [[0, 0], [.05, 0], [.05, h], [0, h]], 12);
      prop.lathe('wood', OAK, [back - .02, y - .12 + i * .12, z + h], [[.052, 0], [.052, .026], [0, .026]], 12);
    }
  } else if (kind === 2) {
    if (room >= .024) block(prop, 'wood', OAK_LIGHT, -.1, .18, y - .2, y + .2, z, z + .022, .01);
    if (room >= .09) {
      soft(prop, '#c08a48', [.0, y - .05, z + .05], [.11, .24, .08], .038, { yaw: .3 });
      chip(prop, 'metal', CHROME, [.11, y + .1, z + .028], [.03, .2, .006], .4);
      chip(prop, 'matte', BLACK, [.07, y + .19, z + .03], [.035, .09, .016], .4);
    } else if (room >= .03) chip(prop, 'metal', CHROME, [.04, y, z + .028], [.03, .24, .006], .4);
  } else if (kind === 3 && room >= .12) {
    prop.lathe('paint', PORCELAIN, [.02, y, z], [[0, 0], [.08, 0], [.15, .085], [.135, .085], [.07, .018], [0, .018]], 16);
    for (let i = 0; i < 5; i++) ball(prop, 'paint', pick(['#b02f24', '#d8a62c', '#638b36', '#c4611f'], seed, i), [.02 + Math.cos(i * 1.4) * .055, y + Math.sin(i * 1.4) * .055, z + .065], .037);
  } else if (room >= .3) {
    block(prop, 'wood', '#5a3b24', back - .09, back + .05, y - .09, y + .09, z, z + .2, .02);
    for (let i = 0; i < 5; i++) {
      chip(prop, 'matte', BLACK, [back - .02, y - .06 + i * .03, z + .235], [.022, .016, .08], 0, -.25);
      chip(prop, 'metal', CHROME, [back - .012, y - .06 + i * .03, z + .2], [.02, .008, .02]);
    }
    for (let i = 0; i < 2; i++) bottle(prop, back + .02, y + .15 + i * .09, z, pick(['#6d8b3a', '#8a6a2a'], seed, i));
  } else if (room >= .1) mug(prop, .02, y, z);
}

export const kitchenCounter: Builder = (prop, { L, W, H, variant }) => {
  const v = variantOf('kitchenCounter', variant), s = STYLES[v];
  const top = Math.min(.92, H), room = H - top, rear = -L / 2;
  if (v === 2) {
    // Commercial bench: open frame with shelves of pans.
    for (let i = 0, n = counted(W, 1.2, 2, 6); i < n; i++) {
      const y = -W / 2 + .035 + (W - .07) * i / (n - 1);
      for (const x of [rear + .04, L / 2 - .06]) prop.rod('metal', s.body, [x, y, 0], [x, y, top - .05], .022, .022, 10);
    }
    for (const z of [.22, .52]) {
      block(prop, 'metal', s.face, rear + .02, L / 2 - .04, -W / 2 + .02, W / 2 - .02, z - .025, z, .006);
      for (let i = 0, n = counted(W - .2, .34, 1, 14); i < n; i++) {
        const y = -W / 2 + .12 + (W - .24) * (i + .5) / n, r = Math.min(.13, L * .2) * (.7 + noise(i, z) * .3), h = .08 + noise(i, z, 2) * .13;
        if (noise(i, z, 3) < .2) continue;
        prop.lathe('metal', pick(['#d3d9dd', ALLOY, '#c98d5f'], i, z * 9), [0, y, z], [[0, 0], [r, 0], [r, h], [r * .9, h], [r * .88, .015], [0, .015]], 14);
      }
    }
  } else units(prop, s, L, W, top - .04, v === 3 || v === 1);
  block(prop, s.topFinish, s.top, rear, L / 2, -W / 2, W / 2, top - .042, top, .012);
  if (room >= .06) {
    const splash = top + Math.min(.16, room);
    block(prop, 'paint', v === 2 ? '#aab1b6' : v === 1 ? '#c9b48e' : '#d8d8d2', rear, rear + .022, -W / 2, W / 2, top, splash, .004);
    if (v !== 2) for (let i = 1, n = counted(W, .15, 4, 34); i < n; i++) chip(prop, 'matte', '#8f9296', [rear + .0235, -W / 2 + W * i / n, (top + splash) / 2], [.001, .006, splash - top - .02]);
  }
  const spots = counted(W, .58, 1, 9);
  bays(spots, W - .1).forEach((y, i) => clutter(prop, L, y, top, room, (i + v * 2) % 5, v * 11 + i));
};

export const kitchenSink: Builder = (prop, { L, W, H, variant }) => {
  const v = variantOf('kitchenSink', variant);
  const top = Math.min(.92, H - .07), tap = Math.min(.3, H - top), rear = -L / 2, front = L / 2;
  const s = STYLES[v === 0 ? 0 : v === 1 ? 1 : 2];
  const basins = W >= .95 ? 2 : 1;
  const deep = v === 2 ? .3 : .19;
  const bx = .03, bd = Math.min(L - .2, .46), total = Math.min(W - .12, basins * .5), bw = total / basins;
  const steel = v === 1 ? PORCELAIN : ALLOY, finish: Finish = v === 1 ? 'paint' : 'metal';
  if (v === 2) {
    for (const x of [rear + .05, front - .07]) for (const y of [-W / 2 + .05, W / 2 - .05]) prop.rod('metal', STEEL, [x, y, 0], [x, y, top - .05], .022, .022, 10);
    block(prop, 'metal', '#8b9298', rear + .03, front - .05, -W / 2 + .03, W / 2 - .03, .2, .22, .005);
  } else units(prop, s, L, W, top - deep - .03, v === 1);
  // Worktop framing the basins.
  const slab = (x0: number, x1: number, y0: number, y1: number) => {
    if (x1 - x0 > .004 && y1 - y0 > .004) block(prop, v === 2 ? 'metal' : s.topFinish, v === 2 ? '#bcc3c8' : s.top, x0, x1, y0, y1, top - .045, top, .008);
  };
  slab(rear, bx - bd / 2, -W / 2, W / 2);
  slab(bx + bd / 2, front, -W / 2, W / 2);
  slab(bx - bd / 2, bx + bd / 2, -W / 2, -total / 2);
  slab(bx - bd / 2, bx + bd / 2, total / 2, W / 2);
  if (v !== 2) for (const y0 of [-W / 2, total / 2]) {
    // Cupboard sides up to the worktop beside the basins.
    const y1 = y0 === -W / 2 ? -total / 2 : W / 2;
    if (y1 - y0 > .03) block(prop, s.finish, s.body, rear + .01, front - .052, y0 + .004, y1 - .004, top - deep - .04, top - .045, .004);
  }
  bays(basins, total).forEach(y => {
    vessel(prop, finish, steel, bx, y, bd / 2, bw / 2 - .006, top - deep, top - .002, .02, 8, .94, top - deep + .018);
    prop.lathe('metal', DARK, [bx, y, top - deep + .018], [[0, 0], [.032, 0], [.028, .005], [0, .003]], 12);
  });
  // False drawer front hides the bowls.
  if (v === 0) block(prop, s.finish, s.body, front - .064, front - .046, -total / 2 - .012, total / 2 + .012, top - deep - .045, top - .045, .006);
  if (v === 1) block(prop, 'paint', PORCELAIN, bx + bd / 2 - .01, front - .004, -total / 2 - .02, total / 2 + .02, top - deep - .04, top - .02, .03);
  // Gooseneck tap at the back.
  const tx = bx - bd / 2 - .06;
  prop.rod('metal', CHROME, [tx, 0, top], [tx, 0, top + Math.min(.05, tap)], .028, .024, 10);
  if (tap >= .12) {
    prop.tube('metal', v === 1 ? BRASS : CHROME, [[tx, 0, top], [tx, 0, top + tap - .016], [tx + .2, 0, top + tap - .016], [tx + .2, 0, top + tap - Math.min(.09, tap * .45)]], .015, .08, 8);
    for (const d of [-1, 1]) prop.rod('metal', CHROME, [tx, d * .11, top], [tx, d * .11, top + .06], .018, .014, 8);
  } else prop.tube('metal', CHROME, [[tx, 0, top + .012], [tx + .03, 0, top + tap - .012], [tx + .17, 0, top + tap - .012]], .012, .02, 6);
  if (W > total + .34 && H - top >= .03) {
    // Draining rack with plates.
    const y = (total / 2 + W / 2) / 2;
    for (const x of [-.14, .14]) stick(prop, 'metal', CHROME, [x, y - .14, top + .012], [x, y + .14, top + .012], .006);
    for (let i = -3; i <= 3; i++) stick(prop, 'metal', CHROME, [-.14, y + i * .045, top + .012], [.14, y + i * .045, top + .012], .004);
    const h = Math.min(.18, H - top - .02);
    if (h > .08) for (let i = 0; i < 3; i++) prop.rod('paint', PORCELAIN, [0, y - .08 + i * .07, top + h / 2 + .012], [0, y - .065 + i * .07, top + h / 2 + .012], h / 2, h / 2, 16);
  }
};

export const stove: Builder = (prop, { L, W, H, variant }) => {
  const v = variantOf('stove', variant);
  const top = Math.min(.92, H - .03), rear = -L / 2, front = L / 2, face = front - .035;
  const [body, trim, knob] = [['#a9b0b5', '#878e94', BLACK], ['#1f2124', '#303338', BRASS], ['#9aa1a7', '#70777d', RED]][v];
  const finish: Finish = v === 1 ? 'paint' : 'metal';
  for (const x of [rear + .06, face - .08]) for (const y of [-W / 2 + .06, W / 2 - .06]) prop.rod('metal', DARK, [x, y, 0], [x, y, .08], .025, .025, 8);
  block(prop, finish, body, rear, face - .02, -W / 2, W / 2, .07, top - .05, .012);
  const ovens = v === 2 || W > 1.15 ? 2 : 1, ow = (W - .03) / ovens;
  bays(ovens, W - .03).forEach(y => {
    block(prop, finish, trim, face - .024, face, y - ow / 2 + .008, y + ow / 2 - .008, .2, top - .2, .008);
    block(prop, 'glass', '#141c22', face - .003, face + .004, y - ow / 2 + .09, y + ow / 2 - .09, .3, top - .33, .003);
    stick(prop, 'metal', CHROME, [face + .022, y - ow * .34, top - .24], [face + .022, y + ow * .34, top - .24], .012);
    for (const s of [-1, 1]) stick(prop, 'metal', CHROME, [face, y + s * ow * .32, top - .24], [face + .022, y + s * ow * .32, top - .24], .008);
    block(prop, finish, trim, face - .022, face - .004, y - ow / 2 + .008, y + ow / 2 - .008, .09, .185, .006);
  });
  block(prop, finish, trim, face - .03, front - .02, -W / 2, W / 2, top - .15, top - .045, .012);
  const knobs = counted(W - .1, .13, 3, 12);
  for (let i = 0; i < knobs; i++) {
    const y = -W / 2 + .09 + (W - .18) * i / (knobs - 1);
    prop.rod('metal', knob, [front - .022, y, top - .097], [front - .001, y, top - .097], .025, .02, 10);
  }
  block(prop, finish, v === 1 ? '#17181a' : '#70767c', rear, front - .01, -W / 2, W / 2, top - .05, top - .022, .006);
  const cols = counted(W, .34, 2, 5), rows = [rear + L * .3, rear + L * .72];
  const r = Math.min(.11, L * .18, (W - .06) / cols * .4);
  bays(cols, W - .03).forEach((y, i) => rows.forEach((x, k) => {
    prop.lathe('matte', BLACK, [x, y, top - .024], [[0, 0], [r, 0], [r * .9, .012], [0, .012]], 16);
    prop.lathe('metal', '#3c3f43', [x, y, top - .012], [[0, 0], [r * .38, 0], [r * .32, .012], [0, .012]], 12);
    for (let a = 0; a < 4; a++) {
      const c = Math.cos(a * Math.PI / 2 + Math.PI / 4), s = Math.sin(a * Math.PI / 2 + Math.PI / 4);
      chip(prop, 'metal', '#232528', [x + c * r * .72, y + s * r * .72, top - .006], [r * .75, .014, .012], a * Math.PI / 2 + Math.PI / 4);
    }
    const room = H - top;
    if (room >= .16 && (i * 2 + k + v) % 3 === 0) {
      const h = Math.min(room - .03, .15), steel = v === 1 ? '#a8643c' : pick([ALLOY, '#8c3b30'], i, k);
      prop.lathe('metal', steel, [x, y, top], [[0, 0], [r, 0], [r, h], [r * 1.06, h], [r * .9, h - .006], [r * .9, .02], [0, .02]], 16);
      for (const s of [-1, 1]) prop.tube('metal', DARK, [[x, y + s * r, top + h * .7], [x, s * Math.min(s * y + r + .045, W / 2 - .012), top + h * .7]], .009, .01, 6);
    } else if (room >= .05 && (i * 2 + k + v) % 3 === 1) {
      prop.lathe('metal', '#26282b', [x, y, top], [[0, 0], [r * .9, 0], [r * 1.05, .04], [r * .93, .04], [r * .8, .012], [0, .012]], 16);
      prop.tube('matte', BLACK, [[x + r * .9, y, top + .03], [Math.min(x + r + .15, front - .014), y + .03, top + .034]], .012, .02, 6);
    }
  }));
  if (H - top >= .12) block(prop, finish, body, rear, rear + .035, -W / 2, W / 2, top - .025, top + Math.min(.16, H - top), .008);
  if (v === 2 && H >= 1.8) {
    // Extraction hood on its back riser.
    for (const s of [-1, 1]) block(prop, 'metal', trim, rear, rear + .03, s * (W / 2 - .03) - .025, s * (W / 2 - .03) + .025, top, H - .3, .004);
    block(prop, 'metal', '#b4bbc0', rear, rear + .02, -W / 2 + .03, W / 2 - .03, top + .16, H - .3, .003);
    const z = H - .42;
    prop.side('metal', body, [[rear, z], [front - .01, z], [front - .01, z + .09], [rear + L * .42, z + .3], [rear, z + .3]], W, .01);
    block(prop, 'metal', trim, rear, rear + L * .38, -W * .18, W * .18, z + .28, H, .014);
    const vents = counted(W, .3, 2, 7);
    bays(vents, W - .1).forEach(y => chip(prop, 'matte', DARK, [rear + L * .45, y, z - .002], [L * .5, (W - .1) / vents - .05, .012]));
  }
};

export const fridge: Builder = (prop, { L, W, H, variant }) => {
  const v = variantOf('fridge', variant);
  const rear = -L / 2, front = L / 2, n = counted(W, .76, 1, 5), w = W / n;
  bays(n, W).forEach((y, i) => {
    const a = y - w / 2 + .006, b = y + w / 2 - .006, hinge = i % 2 ? -1 : 1;
    block(prop, 'matte', BLACK, rear + .04, front - .09, a + .03, b - .03, 0, .06);
    if (v === 2) {
      // Drinks cooler: an open lit frame full of bottles.
      const x = front - .05, color = '#23272c';
      block(prop, 'paint', color, rear, rear + .05, a, b, .05, H, .008);
      for (const s of [a, b - .045]) block(prop, 'paint', color, rear + .04, front - .012, s, s + .045, .05, H, .008);
      block(prop, 'paint', color, rear + .04, front - .012, a, b, .05, .24, .012);
      block(prop, 'paint', color, rear + .04, front - .012, a, b, H - .2, H, .012);
      chip(prop, 'glow', '#d2463c', [front - .011, y, H - .1], [.004, w - .12, .11]);
      chip(prop, 'glow', '#f3e9d2', [front - .008, y, H - .1], [.003, w * .45, .035]);
      block(prop, 'glow', '#cfe3e8', rear + .05, rear + .054, a + .05, b - .05, .25, H - .21, .001);
      const shelves = counted(H - .44, .38, 2, 5), pitch = (H - .44) / shelves;
      for (let level = 0; level < shelves; level++) {
        const z = .24 + pitch * level;
        block(prop, 'metal', ALLOY, rear + .06, x - .02, a + .046, b - .046, z, z + .016, .003);
        const count = counted(w - .14, .095, 2, 7);
        for (let k = 0; k < count; k++) for (const depth of [x - .09, x - .22]) {
          if (depth < rear + .1) continue;
          bottle(prop, depth, a + .09 + (w - .19) * k / (count - 1), z + .016,
            pick(['#b02f24', '#3f7a3a', '#c9861f', '#2a5a8a'], level, k >> 1), Math.min(1, (pitch - .05) / BOTTLE));
        }
      }
      for (const yy of [a + .05, b - .062]) block(prop, 'metal', CHROME, front - .024, front - .006, yy, yy + .012, .25, H - .21, .002);
      handle(prop, front - .022, y - hinge * (w / 2 - .09), H * .55, .4, true, CHROME, .018);
      return;
    }
    const color = v === 0 ? '#aab1b6' : '#e9e7de', finish: Finish = v === 0 ? 'metal' : 'paint';
    const split = H >= 1.3 ? H - Math.min(.55, H * .3) : H - .04;
    if (v === 1) soft(prop, color, [(rear + front - .09) / 2, y, (H + .05) / 2], [L - .09, b - a, H - .05], .07, { finish: 'paint' });
    else block(prop, finish, '#8d949a', rear, front - .08, a, b, .05, H - .01, .012);
    for (const [z0, z1] of H >= 1.3 ? [[.09, split - .006], [split + .006, H - .012]] : [[.09, H - .06]]) {
      if (v === 1) soft(prop, color, [front - .06, y, (z0 + z1) / 2], [.07, b - a - .014, z1 - z0], .03, { finish: 'paint' });
      else block(prop, finish, color, front - .075, front - .04, a + .006, b - .006, z0, z1, .014);
    }
    const hy = y - hinge * (w / 2 - .08);
    const x = v === 1 ? front - .032 : front - .04;
    handle(prop, x, hy, split - .3, Math.min(.42, split * .3), true, CHROME, .024);
    if (H >= 1.3) handle(prop, x, hy, split + Math.min(.16, (H - split) / 2), Math.min(.22, (H - split) * .5), true, CHROME, .024);
    if (v === 0 && i === 0 && H >= 1.5) {
      block(prop, 'matte', BLACK, front - .042, front - .032, y - .1, y + .1, split - .42, split - .12, .006);
      chip(prop, 'glow', '#5fc1d8', [front - .03, y, split - .16], [.002, .1, .035]);
      block(prop, 'matte', '#555b60', front - .033, front - .006, y - .08, y + .08, split - .42, split - .39, .004);
    } else {
      // Notes and magnets.
      for (let k = 0; k < 3; k++) chip(prop, 'matte', pick([PAPER, '#e0c04a', '#c9564a', '#5a8fb0'], i, k), [x + .001, y - w * .1 + k * .09, split * (.66 + noise(k, i) * .16)], [.004, .08, .1], 0, 0, (noise(k, 7) - .5) * .4);
    }
    if (H >= 1.3 && v === 1) block(prop, 'metal', CHROME, front - .03, front - .022, y - .06, y + .06, H - .16, H - .13, .004);
  });
};
