/** Shelving, cupboards and cases. Doors, drawers and open sides face +X. */
import { noise, type Builder, type P3, type Prop } from '../kit.ts';
import { sideboard } from '../cellar.ts';
import { toolChest as garageToolChest } from '../garage.ts';
import { openShelving as cellarShelving } from '../storage.ts';
import { variantOf, zRange } from './spec.ts';
import { ALLOY, BLACK, BOOKS, BRASS, CHROME, CREAM, DARK, OAK, OAK_DARK, PAPER, PORCELAIN, STEEL, WALNUT, WHITE,
  ball, bays, block, bottle, chip, clamp, counted, fit, handle, mark, mug, pick, plate, reuse, shadeLamp, soft, stick } from './util.ts';

/** A panelled cupboard door or drawer front standing on the face at x. */
function door(prop: Prop, x: number, y0: number, y1: number, z0: number, z1: number, face: string, inset: string, finish: 'wood' | 'paint' | 'metal' = 'wood') {
  block(prop, finish, face, x - .022, x, y0 + .006, y1 - .006, z0 + .006, z1 - .006, .007);
  const m = Math.min(.06, (y1 - y0) * .18, (z1 - z0) * .18);
  if (m > .025) block(prop, finish, inset, x - .004, x + .004, y0 + m, y1 - m, z0 + m, z1 - m, .004);
}

/** Books (or binders) standing along a shelf, spines at `front`. */
function row(prop: Prop, front: number, depth: number, y0: number, y1: number, z: number, room: number, seed: number, binders = false) {
  let y = y0 + .012;
  for (let i = 0; y < y1 - .03 && i < 60; i++) {
    const k = noise(seed, i);
    if (!binders && k > .93) { y += .07 + noise(seed, i, 2) * .07; continue; }
    if (!binders && k > .86 && y1 - y > .26) {
      // A few lying flat.
      let top = z;
      for (let j = 0; j < 3; j++) {
        const h = .03 + noise(seed + j, i) * .016;
        if (top + h > z + room) break;
        chip(prop, 'matte', pick(BOOKS, seed + i, j), [front - depth * .42, y + .11, top + h / 2], [depth * .72, .21 - j * .015, h]);
        top += h;
      }
      y += .24;
      continue;
    }
    const thick = binders ? .072 : .038 + noise(seed, i, 3) * .03;
    if (y + thick > y1) break;
    const tall = Math.min(room, binders ? .31 : .18 + noise(seed, i, 4) * .12);
    const deep = depth * (binders ? .84 : .58 + noise(seed, i, 5) * .26);
    const x = front - .012 - deep / 2 - noise(seed, i, 6) * (binders ? .006 : .025);
    const color = binders ? pick(['#2f4f73', '#8a3b32', '#3f6145', '#4a4f57'], Math.floor(seed + i / 5)) : pick(BOOKS, seed * 3 + i);
    chip(prop, 'matte', color, [x, y + thick / 2, z + tall / 2], [deep, thick - .004, tall]);
    chip(prop, 'matte', binders ? PAPER : '#e2d3a4', [x + deep / 2 + .001, y + thick / 2, z + tall * (binders ? .68 : .76)],
      [.004, thick * (binders ? .7 : .8), binders ? tall * .24 : .014]);
    if (binders) chip(prop, 'metal', ALLOY, [x + deep / 2 + .001, y + thick / 2, z + tall * .18], [.006, .024, .024]);
    y += thick;
  }
}

function ornament(prop: Prop, x: number, y: number, z: number, room: number, seed: number) {
  const kind = Math.floor(noise(seed, 9) * 4), h = Math.min(room, .24);
  if (kind === 0) {
    prop.lathe('paint', pick(['#3d6e74', '#a5563b', CREAM, '#4a5a86'], seed), [x, y, z], [[0, 0], [.05, 0], [.075, h * .35], [.03, h * .7], [.04, h], [.03, h], [0, h * .9]], 12);
  } else if (kind === 1 && h > .12) {
    prop.lathe('metal', BRASS, [x, y, z], [[0, 0], [.055, 0], [.015, .025], [.01, .05], [0, .05]], 12);
    ball(prop, 'paint', '#3c6c8c', [x, y, z + .05 + h * .28], h * .28);
  } else if (kind === 2) {
    block(prop, 'wood', OAK_DARK, x - .02, x, y - .09, y + .09, z, z + h, .006);
    chip(prop, 'matte', '#9fb1a7', [x + .002, y, z + h / 2], [.006, .13, h - .05]);
  } else {
    block(prop, 'matte', pick(['#8a6b4a', '#5d6b72'], seed), x - .08, x + .08, y - .11, y + .11, z, z + h * .55, .014);
    block(prop, 'matte', OAK_DARK, x - .085, x + .085, y - .115, y + .115, z + h * .55, z + h * .68, .008);
  }
}

export const bookshelf: Builder = (prop, { L, W, H, variant }) => {
  const v = variantOf('bookshelf', variant);
  const [frame, shelf, back] = [[OAK_DARK, OAK, '#3c2a1c'], ['#dcdad2', '#e8e6df', '#b8b8b0'], [WALNUT, '#5a3b28', '#23170f'],
    ['#8b9095', '#a2a7ab', '#555b61']][v];
  const finish = v === 3 ? 'metal' : 'wood';
  const rear = -L / 2, front = L / 2, side = .034;
  const n = counted(W, .85, 1, 6), bay = (W - side) / n;
  const plinth = .08, crown = v === 2 ? .09 : .03;
  block(prop, finish, back, rear, rear + .016, -W / 2 + .01, W / 2 - .01, plinth * .5, H - .02, .002);
  for (let i = 0; i <= n; i++) {
    const y = -W / 2 + side / 2 + bay * i;
    block(prop, finish, frame, rear, front - .006, y - side / 2, y + side / 2, 0, H - crown * .5, .006);
  }
  block(prop, finish, frame, rear, front - .025, -W / 2 + side, W / 2 - side, 0, plinth, .006);
  block(prop, finish, shelf, rear, front, -W / 2, W / 2, H - crown, H, v === 2 ? .025 : .008);
  if (v === 2) block(prop, 'wood', frame, rear, front - .012, -W / 2 + .004, W / 2 - .004, H - crown - .03, H - crown, .008);
  const shelves = counted(H - plinth - crown, .37, 2, 7), pitch = (H - plinth - crown) / shelves;
  for (let level = 0; level < shelves; level++) {
    const z = plinth + pitch * level;
    if (level) for (let b = 0; b < n; b++) {
      block(prop, finish, shelf, rear + .016, front - .012, -W / 2 + side + bay * b, -W / 2 + bay * (b + 1), z - .014, z + .012, .005);
    }
    for (let b = 0; b < n; b++) {
      const y0 = -W / 2 + side + bay * b, y1 = -W / 2 + bay * (b + 1), seed = v * 101 + level * 17 + b * 5 + 1;
      const room = pitch - .05, base = z + .012;
      if (v === 1 && (level + b) % 3 === 0) {
        row(prop, front, L - .04, y0, y0 + (y1 - y0) * .5, base, room, seed);
        ornament(prop, 0, y1 - (y1 - y0) * .25, base, room, seed);
      } else if (noise(seed, 8) < .18 && v !== 3) {
        row(prop, front, L - .04, y0 + (y1 - y0) * .35, y1, base, room, seed);
        ornament(prop, .0, y0 + (y1 - y0) * .17, base, room, seed + 7);
      } else row(prop, front, L - .04, y0, y1, base, room, seed, v === 3);
    }
  }
};

export const openShelving: Builder = (prop, { L, W, H, variant }) => {
  const v = variantOf('openShelving', variant);
  if (v === 0) {
    // The cellar's stocked steel rack; its top stock stands above the top shelf.
    const from = mark(prop);
    reuse(prop, cellarShelving, { L, W, H: H - .28, variant: 3 });
    fit(prop, from, L, W, 0, H);
    return;
  }
  const rear = -L / 2, front = L / 2;
  const post = v === 1 ? OAK_DARK : v === 2 ? '#56616b' : ALLOY, board = v === 1 ? OAK : v === 2 ? '#8d959c' : '#9ea5aa';
  const finish = v === 1 ? 'wood' : 'metal';
  const bayCount = counted(W, 1.1, 1, 5);
  for (let i = 0; i <= bayCount; i++) {
    const y = -W / 2 + .022 + (W - .044) * i / bayCount;
    for (const x of [rear + .022, front - .022]) block(prop, finish, post, x - .02, x + .02, y - .02, y + .02, 0, H, .005);
  }
  const top = H - .34, shelves = counted(top - .1, .46, 1, 5), pitch = (top - .1) / shelves;
  for (let level = 0; level <= shelves; level++) {
    const z = .1 + pitch * level;
    block(prop, finish, board, rear, front, -W / 2, W / 2, z - .026, z, .005);
    // Folded steel shelf lip gives the archive rack a readable horizontal edge.
    if (v === 2) block(prop, 'metal', post, front - .018, front - .002, -W / 2 + .045, W / 2 - .045, z - .045, z - .026, .002);
    const room = level === shelves ? Math.min(.3, H - z) : pitch - .06;
    let y = -W / 2 + .06;
    for (let i = 0; i < 40; i++) {
      const s = v * 97 + level * 13 + i;
      if (v === 1) {
        const r = .055 + noise(s, 1) * .045;
        if (y + r * 2 > W / 2 - .05) break;
        const h = Math.min(room, .14 + noise(s, 2) * .18);
        for (const x of L > .42 && W < 2 ? [L * .2, -L * .2] : [L * .1]) {
          prop.lathe('glass', pick(['#b9772e', '#7c2f28', '#6d8b3a', '#c9b370', '#5f7d86'], s, x > 0 ? 1 : 2), [x, y + r, z], [[0, 0], [r, 0], [r, h * .78], [r * .72, h * .88], [0, h * .88]], 8);
          prop.lathe('metal', ALLOY, [x, y + r, z + h * .88], [[r * .76, 0], [r * .76, h * .12], [0, h * .12]], 8);
        }
        y += r * 2 + .035;
      } else if (v === 2) {
        const span = .11 + noise(s, 1) * .05;
        if (y + span > W / 2 - .05) break;
        const h = Math.min(room, .28);
        if (noise(s, 2) > .12) {
          const color = pick(['#c4ab7d', '#b59a6a', '#d5d0c2'], s);
          block(prop, 'matte', color, -L * .34, L * .34, y + .004, y + span - .004, z, z + h - .021, .01);
          // Lid and recessed handhold distinguish archive cartons from binders.
          block(prop, 'matte', '#a48d68', -L * .35, L * .35, y + .002, y + span - .002, z + h - .025, z + h, .004);
          chip(prop, 'matte', PAPER, [L * .34 + .002, y + span / 2, z + h * .66], [.004, span * .65, h * .2]);
          chip(prop, 'matte', '#51483b', [L * .34 + .003, y + span / 2, z + h * .3], [.006, span * .38, .025]);
        }
        y += span + .012;
      } else {
        const r = Math.min(.09 + noise(s, 1) * Math.min(.08, L * .2), L * .36);
        if (y + r * 2 > W / 2 - .05) break;
        const h = Math.min(room, .1 + noise(s, 2) * .2), steel = pick([ALLOY, '#8f969b', '#2f3337', '#a8643c'], s);
        prop.lathe('metal', steel, [0, y + r, z], [[0, 0], [r * .9, 0], [r, .012], [r, h], [r * 1.05, h], [r * .92, h - .008], [r * .9, .02], [0, .02]], W > 2 ? 10 : 12);
        if (noise(s, 3) > .5) prop.tube('metal', DARK, [[r - .005, y + r, z + h * .8], [Math.min(r + .09, L / 2 - .012), y + r, z + h * .82]], .012, .02, 6);
        if (noise(s, 3) < .4 && h + .02 < room) prop.lathe('metal', steel, [0, y + r, z + h], [[r * .98, 0], [r * .7, .018], [.02, .022], [.022, .04], [0, .04]], 14);
        y += r * 2 + .05 + (noise(s, 3) > .5 ? .03 : 0);
      }
    }
  }
};

export const filingCabinet: Builder = (prop, { L, W, H, variant }) => {
  const v = variantOf('filingCabinet', variant);
  const [body, face] = [['#7b8288', '#8d949a'], ['#b3a98d', '#c2b89c'], ['#56603f', '#66714b']][v];
  const front = L / 2, n = counted(W, .48, 1, 6), w = W / n;
  const drawers = counted(H - .08, .33, 2, 5), pitch = (H - .08) / drawers;
  bays(n, W).forEach(y => {
    block(prop, 'paint', body, -L / 2, front - .026, y - w / 2 + .004, y + w / 2 - .004, .03, H, .012);
    block(prop, 'matte', BLACK, -L / 2 + .02, front - .05, y - w / 2 + .03, y + w / 2 - .03, 0, .03);
    for (let i = 0; i < drawers; i++) {
      const z = .045 + pitch * i;
      block(prop, 'paint', face, front - .03, front - .012, y - w / 2 + .02, y + w / 2 - .02, z + .006, z + pitch - .012, .006);
      handle(prop, front - .014, y, z + pitch * .7, w * .34, false, ALLOY, .012);
      chip(prop, 'metal', ALLOY, [front - .01, y, z + pitch * .42], [.006, w * .3, .055]);
      chip(prop, 'matte', PAPER, [front - .0065, y, z + pitch * .42], [.004, w * .25, .038]);
    }
    chip(prop, 'metal', CHROME, [front - .01, y + w * .36, H - .05], [.012, .018, .018]);
  });
};

export const locker: Builder = (prop, { L, W, H, variant }) => {
  const v = variantOf('locker', variant);
  const [body, face, dark] = [['#34567a', '#3f6790', '#223a55'], ['#71787e', '#848b91', '#4b5156'], ['#8a302a', '#a03b33', '#5d1f1b']][v];
  const front = L / 2, rear = -L / 2, n = counted(W, .42, 1, 7), w = W / n;
  const open = n > 2 ? Math.floor(noise(v, n) * n) : -1;
  block(prop, 'matte', BLACK, rear + .03, front - .05, -W / 2 + .03, W / 2 - .03, 0, .07);
  block(prop, 'paint', body, rear, rear + .025, -W / 2, W / 2, .07, H, .004);
  block(prop, 'paint', body, rear, front - .02, -W / 2, W / 2, H - .03, H, .008);
  block(prop, 'paint', body, rear, front - .02, -W / 2, W / 2, .07, .1, .006);
  for (let i = 0; i <= n; i++) {
    const y = clamp(-W / 2 + w * i, -W / 2 + .012, W / 2 - .012);
    block(prop, 'paint', body, rear + .02, front - .02, y - .012, y + .012, .1, H - .03, .003);
  }
  bays(n, W).forEach((y, i) => {
    if (i === open) {
      // Door off: coat, helmet and boots inside.
      block(prop, 'paint', dark, rear + .025, front - .03, y - w / 2 + .02, y + w / 2 - .02, H - .4, H - .375, .003);
      stick(prop, 'metal', ALLOY, [rear + .14, y - w / 2 + .02, H - .46], [rear + .14, y + w / 2 - .02, H - .46], .008);
      soft(prop, '#4d5638', [rear + .14, y, H - .84], [.16, w - .12, .68], .07);
      for (const s of [-1, 1]) soft(prop, '#434b31', [rear + .15, y + s * (w / 2 - .09), H - .88], [.09, .08, .54], .038);
      soft(prop, '#2e3438', [rear + .18, y, H - .25], [.24, Math.min(.26, w - .1), .19], .09);
      for (const s of [-1, 1]) soft(prop, '#241d16', [rear + .2, y + s * .07, .19], [.26, .1, .18], .045);
      return;
    }
    block(prop, 'paint', face, front - .03, front - .012, y - w / 2 + .016, y + w / 2 - .016, .11, H - .045, .006);
    for (const z of [H - .24, .36]) for (let k = 0; k < 4; k++) chip(prop, 'matte', dark, [front - .011, y, z - k * .038], [.006, w * .55, .014]);
    handle(prop, front - .013, y + w * .28, H * .52, .13, true, ALLOY, .011);
    chip(prop, 'metal', CHROME, [front - .008, y, H - .34], [.006, .08, .04]);
  });
};

export const cabinet: Builder = (prop, { L, W, H, variant }) => {
  const v = variantOf('cabinet', variant);
  const rear = -L / 2, front = L / 2;
  if (v === 0) {
    const from = mark(prop);
    reuse(prop, sideboard, { L: L - .012, W, H, variant: W > 1.4 ? 1 : 0 });
    fit(prop, from, L, W, 0, H);
    return;
  }
  if (v === 1) {
    const n = counted(W, .5, 1, 5), w = (W - .04) / n;
    block(prop, 'matte', BLACK, rear + .03, front - .06, -W / 2 + .03, W / 2 - .03, 0, .07);
    block(prop, 'paint', '#4b5258', rear, front - .035, -W / 2, W / 2, .07, H, .014);
    bays(n, W - .04).forEach((y, i) => {
      block(prop, 'paint', '#5c646b', front - .038, front - .016, y - w / 2 + .006, y + w / 2 - .006, .1, H - .03, .006);
      handle(prop, front - .018, y + (i % 2 ? -1 : 1) * w * .32, H * .55, Math.min(.18, H * .2), true, ALLOY, .014);
      for (let k = 0; k < 3; k++) chip(prop, 'matte', BLACK, [front - .015, y, .2 + k * .035], [.005, w * .5, .013]);
      chip(prop, 'matte', '#d9b12f', [front - .014, y, H - .14], [.004, w * .3, .06]);
    });
    return;
  }
  if (v === 2) {
    // Hutch: cupboards below, open framed shelves of crockery above.
    const waist = Math.min(.9, H * .52), n = counted(W, .55, 1, 4), w = (W - .08) / n, upper = L * .66;
    block(prop, 'wood', '#3a2517', rear + .03, front - .07, -W / 2 + .03, W / 2 - .03, 0, .08);
    block(prop, 'wood', '#5e3f29', rear, front - .04, -W / 2 + .02, W / 2 - .02, .08, waist - .04, .01);
    block(prop, 'wood', '#7a5336', rear, front, -W / 2, W / 2, waist - .04, waist, .012);
    bays(n, W - .08).forEach(y => {
      door(prop, front - .02, y - w / 2, y + w / 2, .12, waist - .07, '#6d4a30', '#5a3b26');
      ball(prop, 'metal', BRASS, [front - .012, y + w * .32, waist * .6], .014);
    });
    block(prop, 'wood', '#3a2517', rear, rear + .02, -W / 2 + .04, W / 2 - .04, waist, H - .05, .003);
    for (const s of [-1, 1]) block(prop, 'wood', '#5e3f29', rear, rear + upper, s * (W / 2 - .045) - .022, s * (W / 2 - .045) + .022, waist, H - .05, .006);
    block(prop, 'wood', '#7a5336', rear, rear + upper + .03, -W / 2 + .004, W / 2 - .004, H - .07, H, .022);
    const shelves = counted(H - waist, .36, 1, 4), pitch = (H - waist - .08) / shelves;
    for (let level = 0; level < shelves; level++) {
      const z = waist + pitch * level;
      if (level) block(prop, 'wood', '#6d4a30', rear + .02, rear + upper - .02, -W / 2 + .06, W / 2 - .06, z - .018, z, .004);
      for (let i = 0, count = counted(W - .2, .17, 2, 16); i < count; i++) {
        const y = -W / 2 + .14 + (W - .28) * i / (count - 1), s = level * 31 + i, x = rear + upper * .5;
        const h = Math.min(pitch - .06, .15);
        if (h < .05) continue;
        if (noise(s, 1) < .4) {
          // Plate standing against the back.
          prop.rod('paint', PORCELAIN, [rear + .05, y, z + h * .5], [rear + .068, y, z + h * .5], h * .5, h * .5, 16);
          prop.rod('paint', '#3c5f86', [rear + .068, y, z + h * .5], [rear + .071, y, z + h * .5], h * .28, h * .28, 16);
        } else if (noise(s, 1) < .7) mug(prop, x, y - .015, z, pick([PORCELAIN, '#3c5f86', '#a5563b'], s));
        else if (noise(s, 1) < .9) prop.lathe('paint', pick([CREAM, '#56806b'], s), [x, y, z], [[0, 0], [.04, 0], [.065, h * .4], [.035, h * .75], [.042, h * .8], [0, h * .8]], 12);
        else plate(prop, x, y, z, .07);
      }
    }
    // Door frames stand open-fronted so the contents show.
    bays(n, W - .08).forEach(y => {
      const q = rear + upper + .004, a = y - w / 2 + .014, b = y + w / 2 - .014, z0 = waist + .02, z1 = H - .09;
      for (const yy of [a, b]) block(prop, 'wood', '#6d4a30', q - .02, q, yy - .014, yy + .014, z0, z1, .005);
      for (const zz of [z0 + .014, z1 - .014]) block(prop, 'wood', '#6d4a30', q - .02, q, a, b, zz - .014, zz + .014, .005);
    });
    return;
  }
  const [low, high] = zRange('cabinet', 3, W, H), deep = Math.min(L, .38), x1 = rear + deep;
  const n = counted(W, .45, 1, 6), w = W / n;
  block(prop, 'paint', '#d8d5ca', rear, x1 - .024, -W / 2, W / 2, low, high, .01);
  bays(n, W).forEach((y, i) => {
    door(prop, x1 - .002, y - w / 2 + .004, y + w / 2 - .004, low + .01, high - .01, '#e6e3d9', '#cbc7ba', 'paint');
    handle(prop, x1 - .012, y + (i % 2 ? -1 : 1) * w * .3, low + .14, .11, true, STEEL, .01);
  });
  block(prop, 'wood', OAK, rear, x1 - .006, -W / 2, W / 2, high - .022, high, .006);
};

export const wardrobe: Builder = (prop, { L, W, H, variant }) => {
  const v = variantOf('wardrobe', variant);
  const rear = -L / 2, front = L / 2;
  const n = counted(W, v === 1 ? .8 : .55, 2, 6), w = (W - .08) / n;
  if (v === 0) {
    block(prop, 'wood', '#4c2f1d', rear + .02, front - .03, -W / 2 + .02, W / 2 - .02, 0, .09, .008);
    block(prop, 'wood', '#6b472e', rear, front - .03, -W / 2 + .015, W / 2 - .015, .09, H - .09, .012);
    block(prop, 'wood', '#7d5537', rear, front, -W / 2, W / 2, H - .09, H, .03);
    bays(n, W - .08).forEach((y, i) => {
      door(prop, front - .012, y - w / 2, y + w / 2, .38, H - .12, '#7d5537', '#6b472e');
      door(prop, front - .012, y - w / 2, y + w / 2, .12, .36, '#7d5537', '#6b472e');
      handle(prop, front - .01, y + (i % 2 ? -1 : 1) * w * .34, H * .52, .18, true, BRASS, .008);
      handle(prop, front - .01, y, .24, .12, false, BRASS, .008);
    });
  } else if (v === 1) {
    block(prop, 'paint', '#d6d4cd', rear, front - .075, -W / 2, W / 2, .02, H, .01);
    for (const [z0, z1] of [[0, .04], [H - .05, H]] as const) block(prop, 'metal', ALLOY, rear + .02, front, -W / 2, W / 2, z0, z1, .006);
    const panes = (W - .04) / n;
    bays(n, W - .04).forEach((y, i) => {
      const x = front - (i % 2 ? .04 : .006);
      block(prop, 'paint', WHITE, x - .03, x - .006, y - panes / 2, y + panes / 2 + .01, .045, H - .055, .006);
      for (const s of [-1, 1]) block(prop, 'metal', ALLOY, x - .008, x, y + s * (panes / 2 - .014) - .012, y + s * (panes / 2 - .014) + .012, .045, H - .055, .004);
      if (i % 2 === 0) {
        block(prop, 'glass', '#93aab5', x - .006, x - .002, y - panes / 2 + .04, y + panes / 2 - .04, .1, H - .11, .001);
        for (const [dy, len] of [[-.12, .7], [.02, .34]] as const) chip(prop, 'glow', '#cfdde3', [x - .0015, y + dy * panes, H * .62], [.001, .012, len * Math.min(.8, panes)], 0, 0, .5);
      } else for (let k = 1; k < 4; k++) chip(prop, 'paint', '#c9c5b8', [x - .004, y, H * k / 4], [.004, panes - .06, .012]);
    });
  } else {
    for (const x of [rear + .08, front - .08]) for (const y of [-W / 2 + .08, W / 2 - .08]) {
      prop.lathe('wood', '#2d1a10', [x, y, 0], [[0, 0], [.035, 0], [.055, .04], [.04, .09], [.06, .14], [0, .14]], 12);
    }
    const body = H - .24;
    block(prop, 'wood', '#3c2315', rear, front - .035, -W / 2 + .03, W / 2 - .03, .13, body, .012);
    block(prop, 'wood', '#53321f', rear, front - .01, -W / 2, W / 2, .13, .19, .018);
    block(prop, 'wood', '#53321f', rear, front, -W / 2, W / 2, body, body + .07, .025);
    // Curved crest and finials.
    const crest: [number, number][] = [[-W / 2 + .05, 0], [W / 2 - .05, 0], [W / 2 - .12, .05], [W * .2, .08], [W * .08, H - body - .07], [-W * .08, H - body - .07], [-W * .2, .08], [-W / 2 + .12, .05]];
    const geometry = prop.side('wood', '#53321f', crest, .06, .012);
    geometry.rotateZ(Math.PI / 2).translate(front - .07, 0, body + .07);
    for (const s of [-1, 1]) prop.lathe('wood', '#2d1a10', [front - .07, s * (W / 2 - .07), body + .07], [[0, 0], [.035, 0], [.015, .03], [.035, .07], [0, .12]], 10);
    const aw = (W - .12) / n;
    bays(n, W - .12).forEach((y, i) => {
      door(prop, front - .018, y - aw / 2, y + aw / 2, .5, body - .04, '#53321f', '#6a4129');
      prop.tube('wood', '#7a4d31', [[front - .012, y - aw * .28, body - .3], [front - .012, y, body - .13], [front - .012, y + aw * .28, body - .3]], .012, .2, 6);
      door(prop, front - .018, y - aw / 2, y + aw / 2, .22, .46, '#53321f', '#6a4129');
      ball(prop, 'metal', BRASS, [front - .012, y + (i % 2 ? -1 : 1) * aw * .34, H * .48], .017);
      ball(prop, 'metal', BRASS, [front - .012, y, .34], .015);
    });
  }
};

export const dresser: Builder = (prop, { L, W, H, variant }) => {
  const v = variantOf('dresser', variant);
  const [body, face, pull] = [['#7a5434', '#8d633e', BRASS], ['#d9d7cf', '#e8e6df', STEEL], ['#2f1f17', '#3f2a1e', BRASS]][v];
  const rear = -L / 2, front = L / 2, top = Math.min(.85, H), room = H - top;
  for (const x of [rear + .05, front - .05]) for (const y of [-W / 2 + .05, W / 2 - .05]) prop.rod('wood', body, [x, y, 0], [x, y, .12], .018, .03, 8);
  block(prop, 'wood', body, rear, front - .025, -W / 2 + .015, W / 2 - .015, .1, top - .035, .012);
  block(prop, 'wood', face, rear, front, -W / 2, W / 2, top - .035, top, .012);
  const rows = counted(top - .15, .22, 2, 4), cols = counted(W, .65, 1, 4), h = (top - .16) / rows;
  for (let r = 0; r < rows; r++) {
    const split = r === rows - 1 ? cols * 2 : cols, sw = (W - .06) / split;
    bays(split, W - .06).forEach(y => {
      block(prop, 'wood', face, front - .03, front - .012, y - sw / 2 + .008, y + sw / 2 - .008, .125 + h * r, .125 + h * (r + 1) - .016, .007);
      for (const dy of sw > .5 ? [-sw * .25, sw * .25] : [0]) ball(prop, 'metal', pull, [front - .012, y + dy, .12 + h * (r + .5)], .012);
    });
  }
  if (room < .05) return;
  if (v === 2 && room >= .4) {
    // Tilting mirror between two posts.
    const z1 = top + Math.min(.7, room), mw = Math.min(.8, W * .6), x = rear + .06;
    for (const s of [-1, 1]) prop.rod('wood', body, [x, s * (mw / 2 + .03), top], [x, s * (mw / 2 + .03), z1 - .12], .018, .012, 8);
    block(prop, 'wood', body, x - .02, x + .012, -mw / 2, mw / 2, top + .08, z1, .025);
    block(prop, 'glass', '#98b0bb', x + .012, x + .017, -mw / 2 + .04, mw / 2 - .04, top + .12, z1 - .04, .002);
    chip(prop, 'glow', '#d5e3e8', [x + .018, -mw * .15, (top + z1) / 2 + .05], [.001, .014, (z1 - top) * .5], 0, 0, .45);
    for (let i = 0; i < 3; i++) bottle(prop, front - .14, W * .26 + i * .065, top, pick(['#b9863a', '#7fa8b5', '#8a4a66'], i), Math.min(.55, room / .3));
    block(prop, 'wood', OAK_DARK, -.02, .14, -W * .34, -W * .18, top, top + Math.min(.08, room), .016);
    return;
  }
  if (room >= .36) shadeLamp(prop, -.02, -W / 2 + .2, top, Math.min(.46, room));
  else block(prop, 'wood', OAK_DARK, -.07, .07, -W * .34, -W * .16, top, top + Math.min(.1, room), .016);
  if (room >= .2) {
    block(prop, 'wood', BRASS, rear + .09, rear + .11, W * .08, W * .08 + .17, top, top + .2, .006);
    chip(prop, 'matte', '#8aa0a8', [rear + .112, W * .08 + .085, top + .1], [.004, .13, .15]);
  }
  plate(prop, .02, W * .32, top, Math.min(.1, room * 2), pick([CREAM, '#3c5f86'], v));
};

export const nightstand: Builder = (prop, { L, W, H, variant }) => {
  const v = variantOf('nightstand', variant);
  const [body, face, pull] = [['#7a5434', '#8d633e', BRASS], ['#d9d7cf', '#e9e7e0', ALLOY], ['#31231b', '#3f2d22', BRASS]][v];
  const rear = -L / 2, front = L / 2, top = Math.min(.55, H), room = H - top;
  legsTapered(prop, body, L, W, Math.min(.16, top * .3));
  const base = Math.min(.16, top * .3);
  block(prop, 'wood', body, rear, front - .025, -W / 2 + .012, W / 2 - .012, base - .02, top - .03, .012);
  block(prop, 'wood', face, rear, front, -W / 2, W / 2, top - .03, top, .01);
  const drawers = v === 2 ? 2 : 1, span = (top - .04 - base) / (v === 1 ? 2 : drawers);
  for (let i = 0; i < drawers; i++) {
    const z1 = top - .04 - span * i;
    block(prop, 'wood', face, front - .03, front - .012, -W / 2 + .035, W / 2 - .035, z1 - span + .012, z1, .007);
    ball(prop, 'metal', pull, [front - .012, 0, z1 - span / 2], .014);
  }
  if (v === 1) {
    block(prop, 'matte', '#5a5f66', front - .035, front - .028, -W / 2 + .035, W / 2 - .035, base, top - .05 - span, .002);
    for (let i = 0; i < 3; i++) chip(prop, 'matte', BOOKS[i], [front - .1, -W * .15 + i * .05, base + .085], [.14, .036, .17]);
  }
  if (room >= .3) shadeLamp(prop, -L * .08, -W * .12, top, Math.min(.45, room, Math.min(L, W) * 1.05), v === 1 ? '#f0e8d4' : CREAM, v === 1 ? ALLOY : BRASS);
  if (room >= .08) {
    block(prop, 'paint', BLACK, front - .15, front - .08, W * .1, W * .1 + .13, top, top + .07, .012);
    chip(prop, 'glow', '#e0564a', [front - .078, W * .1 + .065, top + .037], [.003, .08, .03]);
  }
};
const legsTapered = (prop: Prop, color: string, L: number, W: number, z: number) => {
  for (const x of [-L / 2 + .045, L / 2 - .065]) for (const y of [-W / 2 + .045, W / 2 - .045]) prop.rod('wood', color, [x, y, 0], [x, y, z], .016, .028, 8);
};

export const displayCase: Builder = (prop, { L, W, H, variant }) => {
  const v = variantOf('displayCase', variant);
  const rear = -L / 2, front = L / 2;
  const posts = (z0: number, z1: number, color: string, finish: 'wood' | 'metal', size: number) => {
    const n = counted(W, 1.1, 1, 4);
    for (let i = 0; i <= n; i++) {
      const y = -W / 2 + size / 2 + (W - size) * i / n;
      for (const x of [rear + size / 2, front - size / 2]) block(prop, finish, color, x - size / 2, x + size / 2, y - size / 2, y + size / 2, z0, z1, size * .2);
    }
  };
  const frame = (z0: number, z1: number, color: string, finish: 'wood' | 'metal', size: number) => {
    for (const x of [rear + size / 2, front - size / 2]) block(prop, finish, color, x - size / 2, x + size / 2, -W / 2, W / 2, z0, z1, size * .2);
    for (const y of [-W / 2 + size / 2, W / 2 - size / 2]) block(prop, finish, color, rear + size, front - size, y - size / 2, y + size / 2, z0, z1, size * .2);
  };
  if (v === 0) {
    const deck = H * .66;
    block(prop, 'matte', BLACK, rear + .03, front - .03, -W / 2 + .03, W / 2 - .03, 0, .08);
    block(prop, 'wood', '#3b291d', rear, front, -W / 2, W / 2, .08, deck - .03, .016);
    block(prop, 'matte', '#6d1f26', rear + .04, front - .04, -W / 2 + .04, W / 2 - .04, deck - .03, deck, .004);
    posts(deck - .03, H - .02, BRASS, 'metal', .03);
    frame(H - .035, H, BRASS, 'metal', .045);
    const n = counted(W, .45, 1, 6), room = H - deck - .08;
    bays(n, W - .14).forEach((y, i) => {
      block(prop, 'matte', CREAM, -.09, .09, y - .09, y + .09, deck, deck + .045, .008);
      const z = deck + .045;
      if (i % 3 === 0) ornament(prop, 0, y, z, room - .05, 3);
      else if (i % 3 === 1) {
        // A helmet.
        prop.lathe('metal', '#7b6a45', [0, y, z], [[.09, 0], [.095, .02], [.075, .03], [.065, Math.min(.12, room * .6)], [.03, Math.min(.16, room * .8)], [0, Math.min(.17, room * .85)]], 14);
      } else {
        const h = Math.min(.14, room * .7);
        prop.rod('metal', ALLOY, [0, y - .1, z + h * .2], [.02, y + .1, z + h], .011, .004, 6);
        block(prop, 'metal', BRASS, -.03, .03, y - .085, y - .065, z + h * .2, z + h * .42, .004);
      }
      chip(prop, 'matte', PAPER, [front - .1, y, deck + .004], [.05, .11, .006]);
    });
  } else if (v === 1) {
    const deck = H - .2;
    block(prop, 'matte', BLACK, rear + .04, front - .06, -W / 2 + .03, W / 2 - .03, 0, .09);
    block(prop, 'paint', '#3a4450', rear, front - .02, -W / 2, W / 2, .09, deck - .015, .016);
    const n = counted(W, .6, 1, 5), w = (W - .08) / n;
    bays(n, W - .08).forEach(y => door(prop, front - .004, y - w / 2, y + w / 2, .16, deck - .09, '#46525f', '#3a4450', 'paint'));
    block(prop, 'matte', '#1d2530', rear + .035, front - .055, -W / 2 + .035, W / 2 - .035, deck - .015, deck, .003);
    posts(deck - .015, H - .02, CHROME, 'metal', .024);
    frame(H - .03, H, CHROME, 'metal', .034);
    bays(counted(W - .1, .24, 2, 14), W - .1).forEach((y, i) => {
      block(prop, 'matte', '#23324a', -L * .28, L * .26, y - .085, y + .085, deck, deck + .018, .004);
      for (let k = 0; k < 3; k++) {
        const x = -L * .17 + k * L * .17;
        if ((i + k) % 3 === 0) prop.tube('metal', BRASS, Array.from({ length: 10 }, (_, j): P3 => [x + Math.cos(j * Math.PI / 5) * .045, y + Math.sin(j * Math.PI / 5) * .045, deck + .025]), .007, .01, 5, true);
        else if ((i + k) % 3 === 1) ball(prop, 'glass', pick(['#8fd0e0', '#e06a7a', '#7fd09a'], i, k), [x, y, deck + .032], .017);
        else chip(prop, 'metal', CHROME, [x, y, deck + .028], [.05, .09, .016], .3);
      }
    });
  } else {
    block(prop, 'wood', '#2b1c12', rear + .02, front - .02, -W / 2 + .02, W / 2 - .02, 0, .1, .01);
    const waist = Math.min(.55, H * .35);
    block(prop, 'wood', '#4c3120', rear, front - .01, -W / 2, W / 2, .1, waist, .016);
    const n = counted(W, .55, 1, 5), w = (W - .08) / n;
    bays(n, W - .08).forEach(y => door(prop, front - .002, y - w / 2, y + w / 2, .14, waist - .05, '#5c3c27', '#4c3120'));
    block(prop, 'wood', '#2b1c12', rear, rear + .02, -W / 2 + .03, W / 2 - .03, waist, H - .08, .003);
    posts(waist, H - .06, '#5c3c27', 'wood', .045);
    block(prop, 'wood', '#5c3c27', rear, front, -W / 2, W / 2, H - .08, H, .025);
    const shelves = counted(H - waist, .42, 1, 4), pitch = (H - .08 - waist) / shelves;
    for (let level = 0; level < shelves; level++) {
      const z = waist + pitch * level;
      block(prop, 'wood', '#6d4a30', rear + .02, front - .04, -W / 2 + .045, W / 2 - .045, z, z + .022, .004);
      chip(prop, 'glow', '#ffdf9e', [front - .08, 0, z + pitch - .012], [.02, W - .14, .008]);
      for (let i = 0, count = counted(W - .2, .34, 2, 7); i < count; i++) {
        const y = -W / 2 + .16 + (W - .32) * i / (count - 1), h = Math.min(pitch - .1, .18 + noise(i, level) * .12), metal = pick(['#d4a93f', '#c3c9ce', '#b2733e'], i, level);
        if (h < .08) continue;
        block(prop, 'wood', BLACK, -.045, .045, y - .045, y + .045, z + .022, z + .055, .006);
        prop.lathe('metal', metal, [0, y, z + .055], [[0, 0], [.035, 0], [.012, .015], [.01, h * .35], [.05, h * .55], [.065, h * .85], [.055, h * .85], [0, h * .55]], 10);
        if (noise(i, level + 3) > .4) for (const s of [-1, 1]) prop.tube('metal', metal, [[0, y + s * .045, z + .055 + h * .55], [0, y + s * .095, z + .055 + h * .7], [0, y + s * .06, z + .055 + h * .82]], .006, .02, 4);
      }
    }
  }
};

export const toolChest: Builder = (prop, { L, W, H, variant }) => {
  const v = variantOf('toolChest', variant);
  if (v === 0 && H >= .95 && H <= 1.2) {
    const from = mark(prop);
    reuse(prop, garageToolChest, { L, W, H: H - .09, variant: 0 });
    fit(prop, from, L, W, 0, H);
    return;
  }
  const [body, face] = [['#a7281f', '#bb322a'], ['#25282c', '#34383d'], ['#2c5282', '#36639b']][v];
  const front = L / 2, rear = -L / 2;
  const boxed = v === 2 && H >= 1.25, deck = boxed ? Math.min(.95, H * .65) : H - .04;
  for (const x of [rear + .08, front - .1]) for (const y of [-W / 2 + .1, W / 2 - .1]) {
    prop.rod('rubber', BLACK, [x, y - .03, .055], [x, y + .03, .055], .055, .055, 12);
  }
  const columns = W > 1.1 ? 2 : 1, cw = (W - .1) / columns;
  block(prop, 'paint', body, rear + .02, front - .045, -W / 2 + .035, W / 2 - .035, .11, deck - .04, .016);
  const drawers = (x: number, z0: number, z1: number, count: number) => bays(columns, W - .1).forEach(y => {
    const weights = Array.from({ length: count }, (_, i) => 1 + (count - 1 - i) * .25);
    const total = weights.reduce((a, b) => a + b, 0);
    let z = z0;
    weights.forEach(weight => {
      const h = (z1 - z0) * weight / total;
      block(prop, 'paint', face, x - .024, x, y - cw / 2 + .008, y + cw / 2 - .008, z + .007, z + h - .007, .005);
      block(prop, 'metal', ALLOY, x - .004, x + .016, y - cw * .36, y + cw * .36, z + h - .034, z + h - .016, .005);
      z += h;
    });
  });
  drawers(front - .026, .13, deck - .05, counted(deck - .2, .14, 3, 7));
  block(prop, 'paint', body, rear + .01, front - .02, -W / 2 + .02, W / 2 - .02, deck - .045, deck, .014);
  for (const s of [-1, 1]) prop.tube('metal', ALLOY, [[-L * .25, s * (W / 2 - .035), deck - .14], [-L * .25, s * (W / 2 - .01), deck - .14], [L * .25, s * (W / 2 - .01), deck - .14], [L * .25, s * (W / 2 - .035), deck - .14]], .009, .015, 6);
  if (boxed) {
    block(prop, 'paint', body, rear + .03, front - .09, -W / 2 + .06, W / 2 - .06, deck, H - .06, .02);
    drawers(front - .07, deck + .02, H - .08, 3);
    block(prop, 'paint', face, rear + .025, front - .065, -W / 2 + .05, W / 2 - .05, H - .06, H, .025);
  } else {
    block(prop, 'rubber', BLACK, rear + .05, front - .06, -W / 2 + .06, W / 2 - .06, deck, deck + .01, .002);
    block(prop, 'metal', ALLOY, -.04, .05, W * .1, W * .1 + Math.min(.26, W * .3), deck + .01, H - .006, .012);
    block(prop, 'paint', '#d8a629', -.09, .07, -W * .34, -W * .1, deck + .01, H, .012);
    for (let i = 0; i < 3; i++) chip(prop, 'metal', CHROME, [rear + .12 + i * .05, -W * .02 + i * .03, deck + .018], [.022, .2, .014], .5 + i * .2);
  }
};
