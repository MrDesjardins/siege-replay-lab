/** Screens, racks, cabinets and instruments. Screens and players' sides face +X. */
import { noise, type Builder, type P3, type Prop } from '../kit.ts';
import { screenHeight, variantOf } from './spec.ts';
import { ALLOY, BLACK, BRASS, CHROME, DARK, OAK_DARK, PAPER, ball, bays, block, chip, clamp, counted, pick, soft, stick } from './util.ts';

/** A flat panel centred at (x, 0, z) facing +X, with a simple picture. */
function screen(prop: Prop, x: number, z: number, w: number, h: number) {
  block(prop, 'matte', BLACK, x - .022, x + .012, -w / 2, w / 2, z - h / 2, z + h / 2, .008);
  const iw = w - .05, ih = h - .05, f = x + .0145;
  chip(prop, 'glow', '#4f86b4', [f, 0, z + ih * .2], [.002, iw, ih * .6]);
  chip(prop, 'glow', '#2f5f43', [f, 0, z - ih * .3], [.002, iw, ih * .4]);
  chip(prop, 'glow', '#f4e3a8', [f + .002, iw * .24, z + ih * .24], [.002, ih * .2, ih * .2], 0, 0, Math.PI / 4);
  for (const [y, k] of [[-.26, .34], [-.08, .2], [.12, .27]] as const) {
    chip(prop, 'glow', '#3d7350', [f + .001, iw * y, z - ih * .1 - .002], [.002, iw * .16, ih * k]);
  }
  chip(prop, 'glow', '#e8eef2', [f + .002, -iw * .25, z - ih * .4], [.002, iw * .36, ih * .045]);
}

export const tv: Builder = (prop, { L, W, H, variant }) => {
  const v = variantOf('tv', variant);
  const rear = -L / 2, front = L / 2;
  if (v === 1) {
    const h = screenHeight(W), z = Math.max(H, h / 2);
    block(prop, 'metal', DARK, rear, rear + .02, -.16, .16, z - .12, z + .12, .004);
    block(prop, 'metal', DARK, rear + .018, rear + .04, -.05, .05, z - .06, z + .06, .004);
    screen(prop, rear + Math.min(.062, L - .016), z, W, h);
    return;
  }
  if (v === 2) {
    // Boxy tube set on a small wheeled stand.
    const tw = Math.min(W * .72, .85), th = Math.min(tw * .76, H - .36), base = H - th - .1;
    const d = Math.min(L - .02, tw * .7), x1 = Math.min(front - .012, d / 2);
    for (const x of [-d / 2 + .03, Math.max(-d / 2 + .03, d / 2 - .05)]) for (const y of [-tw * .42, tw * .42]) {
      prop.rod('metal', DARK, [x, y, .05], [x, y, base], .018, .018, 8);
      prop.rod('rubber', BLACK, [x, y - .018, .03], [x, y + .018, .03], .03, .03, 10);
    }
    for (const z of [base * .35, base]) block(prop, 'wood', OAK_DARK, -d / 2, d / 2, -tw / 2, tw / 2, z - .025, z, .006);
    block(prop, 'paint', '#2a2c30', -d * .34, d * .3, -tw * .3, tw * .3, base * .35, base * .35 + Math.min(.1, base * .3), .012);
    for (let i = 0; i < 3; i++) chip(prop, 'glow', ['#4fd07a', '#e8a33c', '#d0d8de'][i], [d * .302, -.06 + i * .05, base * .35 + .04], [.003, .018, .012]);
    soft(prop, '#55585d', [x1 - d * .2, 0, base + th / 2], [d * .4, tw, th], .03, { finish: 'paint' });
    block(prop, 'paint', '#44474c', x1 - d * .82, x1 - d * .34, -tw * .36, tw * .36, base + th * .12, base + th * .88, .06);
    block(prop, 'paint', '#1b1d20', x1 - .014, x1 + .004, -tw * .44, tw * .3, base + th * .08, base + th * .92, .014);
    soft(prop, '#6f9aa8', [x1 + .002, -tw * .07, base + th / 2], [.016, tw * .66, th * .76], .007, { finish: 'glow' });
    for (let i = 0; i < 3; i++) prop.rod('metal', ALLOY, [x1, tw * .39, base + th * (.75 - i * .16)], [x1 + .012, tw * .39, base + th * (.75 - i * .16)], .02, .018, 10);
    for (const s of [-1, 1]) stick(prop, 'metal', CHROME, [x1 - d * .4, s * .02, base + th], [x1 - d * .45, s * tw * .22, H - .006], .004);
    return;
  }
  const big = v === 3;
  const tw = big ? W * .7 : W * .9;
  const h = Math.min(screenHeight(tw), H - .3), z = H - h / 2;
  const stand = Math.max(.18, H - h - .09), d = Math.min(L, .5);
  for (const x of [-d / 2 + .04, d / 2 - .04]) for (const y of [-W * (big ? .28 : .46), W * (big ? .28 : .46)]) prop.rod('metal', DARK, [x, y, 0], [x, y, .07], .014, .022, 8);
  const half = big ? W * .32 : W / 2;
  block(prop, 'wood', big ? '#2b2522' : '#6b4a30', -d / 2, d / 2 - .012, -half, half, .06, stand - .025, .01);
  block(prop, 'wood', big ? '#3b322d' : '#83603f', -d / 2, d / 2, -half, half, stand - .025, stand, .008);
  const doors = counted(half * 2, .5, 2, 5), dw = (half * 2 - .03) / doors;
  bays(doors, half * 2 - .03).forEach((y, i) => {
    if (i === Math.floor(doors / 2)) {
      block(prop, 'matte', '#17181a', d / 2 - .014, d / 2 - .008, y - dw / 2 + .01, y + dw / 2 - .01, .09, stand - .05, .002);
      block(prop, 'paint', '#3a3f46', d / 2 - .03, d / 2 - .002, y - dw * .36, y + dw * .36, .1, Math.min(.16, stand - .06), .006);
      chip(prop, 'glow', '#4fc7d8', [d / 2, y + dw * .2, .12], [.003, .03, .008]);
    } else {
      block(prop, 'wood', big ? '#342c28' : '#775437', d / 2 - .015, d / 2 - .004, y - dw / 2 + .008, y + dw / 2 - .008, .085, stand - .045, .004);
      chip(prop, 'metal', ALLOY, [d / 2 - .001, y, stand - .09], [.008, .09, .012]);
    }
  });
  block(prop, 'metal', DARK, Math.max(-.1, -d / 2), Math.min(.1, d / 2), -Math.min(.2, tw * .2), Math.min(.2, tw * .2), stand, stand + .016, .004);
  block(prop, 'metal', DARK, Math.max(-.055, -d / 2), -.012, -.04, .04, stand, z - h * .3, .008);
  screen(prop, -.008, z, tw, h);
  if (H - h - stand >= .085) block(prop, 'matte', '#222428', Math.max(-d / 2, d / 2 - .13), Math.max(-d / 2 + .06, d / 2 - .05), -tw * .3, tw * .3, stand, stand + .07, .03);
  if (big) for (const s of [-1, 1]) {
    const y = s * (W / 2 - W * .065), tall = Math.min(H - .05, 1.05), sw = W * .12;
    block(prop, 'wood', '#211c1a', -d * .3, d * .34, y - sw / 2, y + sw / 2, 0, tall, .02);
    block(prop, 'matte', '#2c2e31', d * .34, d * .36, y - sw * .42, y + sw * .42, .05, tall - .04, .008);
    for (const [k, r] of [[.82, .17], [.56, .34], [.28, .34]] as const) {
      prop.rod('rubber', '#101113', [d * .36, y, tall * k], [d * .378, y, tall * k], sw * r, sw * r, 16);
      prop.rod('metal', ALLOY, [d * .37, y, tall * k], [d * .388, y, tall * k], sw * r * .3, sw * r * .2, 12);
    }
  }
};

export const serverRack: Builder = (prop, { L, W, H, variant }) => {
  const v = variantOf('serverRack', variant);
  const rear = -L / 2, front = L / 2, n = counted(W, .6, 1, 4), w = W / n;
  const frame = ['#1e2024', '#6b7278', '#2b2f36'][v];
  bays(n, W).forEach((y, i) => {
    const a = y - w / 2 + .004, b = y + w / 2 - .004;
    block(prop, 'metal', frame, rear, front - .01, a, b, .04, .1, .008);
    block(prop, 'metal', ['#41464f', '#8b9298', '#4b525c'][v], rear, front - .01, a, b, H - .065, H - .025, .01);
    // Raised fan grilles and a cable-entry strip, so the rack reads from above.
    const fan = Math.min(w * .28, (L - .2) * .22);
    for (const x of [-L * .12, L * .2]) {
      prop.lathe('metal', '#8b9298', [x, y, H - .025], [[fan * .72, 0], [fan, 0], [fan * .94, .025], [fan * .78, .025], [fan * .72, 0]], 14);
      for (const turn of [0, Math.PI / 2]) chip(prop, 'metal', '#8b9298', [x, y, H - .012], [fan * 1.6, .012, .008], turn);
    }
    block(prop, 'matte', '#0b0c0d', rear + .05, rear + .13, a + .05, b - .05, H - .026, H - .008, .003);
    for (const x of [rear + .025, front - .035]) for (const yy of [a + .022, b - .022]) block(prop, 'metal', frame, x - .022, x + .022, yy - .022, yy + .022, 0, H - .04, .005);
    if (v !== 1) {
      // Side skins.
      for (const yy of [a + .006, b - .006]) block(prop, 'paint', frame, rear + .04, front - .06, yy - .006, yy + .006, .1, H - .05, .002);
    }
    let z = .13, k = 0;
    while (z < H - .13 && k < 24) {
      const s = i * 37 + k + v * 11;
      const units = noise(s, 1) < .2 ? 3 : noise(s, 2) < .45 ? 2 : 1;
      const h = Math.min(units * .075, H - .07 - z);
      if (h < .04) break;
      const face = front - .06, gap = noise(s, 3) < .12;
      if (!gap) {
        const color = pick(['#3a3f46', '#2c3036', '#555b62', '#43484f'], s);
        block(prop, 'metal', color, rear + .12, face, a + .05, b - .05, z + .005, z + h - .006, .005);
        for (const yy of [a + .057, b - .057]) chip(prop, 'metal', CHROME, [face + .008, yy, z + h / 2], [.018, .012, h * .6]);
        if (v === 2 && units < 2) {
          // Patch panel with looped cables.
          for (let p = 0; p < 8; p++) chip(prop, 'matte', '#0b0c0d', [face + .001, a + .09 + p * (w - .18) / 7, z + h / 2], [.004, .024, h * .4]);
          if (noise(s, 4) < .75) {
            const y0 = a + .09 + Math.floor(noise(s, 5) * 3) * (w - .18) / 7, y1 = b - .09 - Math.floor(noise(s, 6) * 3) * (w - .18) / 7;
            const zz = Math.max(.12, z - .09);
            prop.tube('rubber', pick(['#2e6fd0', '#d8b02c', '#d0433a', '#3fa05a'], s), [[face, y0, z + h / 2], [front - .006, y0, z + h / 2 - .02], [front - .006, (y0 + y1) / 2, zz], [front - .006, y1, z + h / 2 - .02], [face, y1, z + h / 2]], .007, .06, 5);
          }
        } else {
          for (let d = 0; d < (units > 1 ? 5 : 2); d++) chip(prop, 'matte', '#15171a', [face + .002, a + .11 + d * .045, z + h / 2], [.004, .036, h * .66]);
          for (let p = 0; p < 4; p++) if (noise(s, p + 7) > .2) {
            chip(prop, 'glow', noise(s, p + 9) > .85 ? '#f0a330' : p === 3 ? '#4aa8ff' : '#48e07f', [face + .003, b - .1 - p * .034, z + h / 2 + (p % 2) * .012], [.004, .016, .012]);
          }
        }
      }
      z += units * .075;
      k++;
    }
    if (v === 0) {
      // Barred front door with a wide frame and a handle; the units show between the bars.
      for (const yy of [a + .03, b - .03]) block(prop, 'metal', '#101215', front - .014, front - .004, yy - .026, yy + .026, .08, H - .03, .004);
      for (const zz of [.11, H * .5, H - .065]) block(prop, 'metal', '#101215', front - .014, front - .004, a + .05, b - .05, zz - .03, zz + .03, .004);
      for (let j = 1, bars = counted(b - a - .1, .055, 4, 14); j < bars; j++) chip(prop, 'metal', '#3a3f46', [front - .008, a + .056 + (b - a - .112) * j / bars, H / 2], [.005, .008, H - .2]);
      block(prop, 'metal', CHROME, front - .006, front, b - .055, b - .032, H * .52, H * .52 + .18, .003);
    }
  });
};

function cabinet(prop: Prop, y: number, w: number, L: number, H: number, color: string, seed: number) {
  const rear = -L / 2, front = L / 2, panel = H * .53;
  const art = pick(['#e8b730', '#e0457a', '#38c0d8'], seed);
  // Stepped side profile: kick, control deck, sloped screen and marquee.
  const outline: [number, number][] = [[rear, 0], [front - L * .16, 0], [front - L * .16, panel - .1], [front - .015, panel - .02], [front - .015, panel + .03],
    [front - L * .34, panel + .09], [front - L * .46, H - .34], [front - L * .24, H - .2], [front - L * .24, H - .03], [front - L * .34, H], [rear, H]];
  for (const s of [-1, 1]) {
    prop.side('paint', color, outline, .034, .008, y + s * (w / 2 - .02));
    prop.tube('paint', art, outline.slice(2, 9).map(([x, z]): P3 => [x, y + s * (w / 2 - .02), z]), .01, .02, 5);
    prop.side('paint', art, [[rear + .06, .12], [rear + L * .2, .12], [front - L * .36, panel - .14], [front - L * .36, panel - .02]], .004, 0, y + s * (w / 2 - .001));
  }
  const inner = w - .072;
  block(prop, 'paint', '#1b1c20', rear + .02, front - L * .17, y - inner / 2, y + inner / 2, .02, panel - .1, .006);
  block(prop, 'metal', '#45494f', front - L * .17 - .004, front - L * .17 + .008, y - inner * .22, y + inner * .22, .22, .5, .006);
  for (const s of [-1, 1]) chip(prop, 'glow', '#f0682c', [front - L * .17 + .01, y + s * inner * .09, .42], [.004, .03, .05]);
  // Control deck.
  block(prop, 'paint', '#24262b', front - L * .36, front - .02, y - inner / 2, y + inner / 2, panel - .06, panel + .02, .012);
  const deck = panel + .02;
  for (const s of w > .5 ? [-1, 1] : [1]) {
    const cy = y + s * inner * .24;
    const x = front - L * .2;
    stick(prop, 'metal', CHROME, [x, cy - .05, deck], [x, cy - .05, deck + .07], .008);
    ball(prop, 'paint', s > 0 ? '#d03a30' : '#2f6fd0', [x, cy - .05, deck + .085], .026);
    for (let k = 0; k < 4; k++) prop.rod('paint', ['#d03a30', '#e8c02c', '#3fa05a', '#2f6fd0'][k], [x + (k % 2) * .045 - .02, cy + .02 + Math.floor(k / 2) * .045, deck], [x + (k % 2) * .045 - .02, cy + .02 + Math.floor(k / 2) * .045, deck + .016], .017, .015, 10);
  }
  // Screen on the slope.
  const x0 = front - L * .34, z0 = panel + .09, x1 = front - L * .46, z1 = H - .34;
  const tilt = -Math.atan2(x0 - x1, z1 - z0), mx = (x0 + x1) / 2, mz = (z0 + z1) / 2, len = Math.hypot(x0 - x1, z1 - z0);
  prop.box('matte', BLACK, [mx - .012, y, mz], [.02, inner, len], .004, 0, tilt);
  prop.box('glow', '#102a4a', [mx, y, mz], [.004, inner - .07, len - .07], .001, 0, tilt);
  for (let i = 0; i < 14; i++) {
    const u = (noise(seed, i) - .5) * (inner - .14), t = (noise(seed, i, 2) - .5) * (len - .16);
    chip(prop, 'glow', pick(['#f4d23c', '#48e07f', '#ff5e7a', '#59c8ff'], seed + i), [mx + .004 + Math.sin(tilt) * t, y + u, mz + Math.cos(tilt) * t], [.003, .035 + noise(i, seed) * .035, .028], 0, tilt);
  }
  // Marquee.
  block(prop, 'paint', color, rear + .02, front - L * .26, y - inner / 2, y + inner / 2, H - .19, H - .008, .008);
  chip(prop, 'glow', art, [front - L * .26 + .004, y, H - .1], [.004, inner - .05, .13]);
  for (let i = 0; i < 4; i++) chip(prop, 'glow', '#fff4d8', [front - L * .26 + .007, y - inner * .26 + i * inner * .17, H - .1], [.003, inner * .09, .05]);
  block(prop, 'paint', color, rear, rear + .025, y - inner / 2, y + inner / 2, .02, H - .01, .004);
}

function pinball(prop: Prop, y: number, w: number, L: number, H: number, seed: number) {
  const rear = -L / 2, front = L / 2, lo = H * .46, hi = H * .56;
  for (const s of [-1, 1]) for (const [x, z] of [[front - .06, lo - .05], [rear + .12, hi - .05]] as const) {
    prop.rod('metal', CHROME, [x + .02, y + s * (w / 2 - .06), 0], [x, y + s * (w / 2 - .07), z], .022, .022, 10);
    prop.rod('rubber', BLACK, [x + .02, y + s * (w / 2 - .06), 0], [x + .02, y + s * (w / 2 - .06), .025], .03, .03, 10);
  }
  const art = pick(['#8b2fb0', '#c0392b', '#1f7a8c'], seed);
  prop.side('paint', art, [[rear + .04, hi - .17], [front, lo - .15], [front, lo - .02], [rear + .04, hi - .02]], w - .03, .012, y);
  const slope = Math.atan2(hi - lo, L - .06), mid = (lo + hi) / 2, len = Math.hypot(L - .06, hi - lo);
  prop.box('paint', '#1d3b55', [.03, y, mid - .014], [len - .03, w - .09, .012], .002, 0, slope);
  for (const s of [-1, 1]) prop.tube('metal', CHROME, [[rear + .08, y + s * (w / 2 - .028), hi + .004], [front - .02, y + s * (w / 2 - .028), lo + .004]], .016, .02, 8);
  stick(prop, 'metal', CHROME, [front - .02, y - w / 2 + .03, lo + .004], [front - .02, y + w / 2 - .03, lo + .004], .018);
  const at = (t: number, u: number, up: number): P3 => [front - .05 - (L - .24) * t, y + u * (w - .14), lo + (hi - lo) * t + up];
  for (let i = 0; i < 5; i++) {
    const [x, yy, z] = at(.45 + noise(seed, i) * .42, noise(i, seed) - .5, -.008);
    prop.lathe('paint', ['#e8c02c', '#e0457a', '#38c0d8'][i % 3], [x, yy, z], [[0, 0], [.035, 0], [.03, .035], [.04, .042], [0, .05]], 10);
  }
  for (const s of [-1, 1]) {
    stick(prop, 'paint', '#e8e3d6', at(.1, s * .2, .006), at(.04, s * .05, .006), .012);
    stick(prop, 'metal', CHROME, at(.14, s * .42, .006), at(.34, s * .28, .006), .008);
    ball(prop, 'paint', '#d03a30', [front - .02, y + s * (w / 2 - .02), lo - .08], .022);
  }
  ball(prop, 'metal', CHROME, at(.22, .12, .012), .014);
  const top = H;
  block(prop, 'paint', art, rear, rear + .17, y - w / 2 + .012, y + w / 2 - .012, hi - .02, top, .018);
  chip(prop, 'glow', '#22304a', [rear + .173, y, (hi + top) / 2 + .01], [.004, w - .09, top - hi - .1]);
  for (let i = 0; i < 5; i++) chip(prop, 'glow', pick(['#f4d23c', '#ff5e7a', '#59c8ff'], seed, i), [rear + .177, y - w * .26 + i * w * .13, (hi + top) / 2 + (noise(seed, i, 5) - .2) * (top - hi) * .4], [.003, .05, .05], 0, 0, Math.PI / 4);
  chip(prop, 'glow', '#fff0c8', [rear + .177, y, top - .09], [.003, w * .6, .045]);
}

export const arcade: Builder = (prop, { L, W, H, variant }) => {
  const v = variantOf('arcade', variant);
  const n = counted(W, v === 2 ? .75 : .7, 1, 3), w = W / n;
  bays(n, W).forEach((y, i) => {
    if (v === 2) pinball(prop, y, Math.min(w - .02, .78), L, H, i + 3);
    else cabinet(prop, y, Math.min(w - .012, .8), L, H, (i % 2 ? ['#2f3c8c', '#a8332c'] : ['#a8332c', '#2f3c8c'])[v], i + v * 5);
  });
};

/** 52 white and 36 black keys across `width`, fronts toward +X. */
function keys(prop: Prop, x: number, width: number, z: number, depth: number) {
  const n = 36, w = width / n;
  for (let i = 0; i < n; i++) {
    chip(prop, 'paint', '#f1eee2', [x, -width / 2 + w * (i + .5), z], [depth, w - .004, .022]);
    if (i < n - 1 && ![2, 6].includes(i % 7)) chip(prop, 'paint', '#0d0d0f', [x - depth * .2, -width / 2 + w * (i + 1), z + .018], [depth * .6, w * .55, .02]);
  }
}

export const piano: Builder = (prop, { L, W, H, variant }) => {
  const v = variantOf('piano', variant);
  const rear = -L / 2, front = L / 2;
  const grand = v === 2 && L >= 1.5;
  const color = v === 1 ? '#5a3420' : '#141418', finish = v === 1 ? 'wood' : 'paint';
  const bench = (x: number) => {
    const bw = Math.min(.75, W * .5);
    for (const dx of [-.12, .12]) for (const dy of [-bw / 2 + .04, bw / 2 - .04]) prop.rod(finish, color, [x + dx, dy, 0], [x + dx, dy, .43], .016, .026, 8);
    block(prop, finish, color, x - .15, x + .15, -bw / 2, bw / 2, .42, .47, .012);
    soft(prop, '#5d1f26', [x, 0, .495], [.28, bw - .03, .055], .025);
  };
  if (!grand) {
    const stool = L >= .95, deep = stool ? Math.min(.62, L - .34) : L;
    const x1 = rear + deep * .66, x2 = rear + deep, kz = Math.min(.72, H - .24), body = H - .035;
    block(prop, finish, color, rear + .012, x1, -W / 2 + .02, W / 2 - .02, .06, body, .014);
    block(prop, finish, color, rear, x1 + .015, -W / 2, W / 2, body, H, .014);
    block(prop, finish, color, rear + .012, x1 + .01, -W / 2 + .02, W / 2 - .02, 0, .1, .01);
    for (const s of [-1, 1]) {
      const y = s * (W / 2 - .04);
      block(prop, finish, color, x1 - .01, x2, y - .04, y + .04, kz - .09, kz + .06, .014);
      prop.lathe(finish, color, [x2 - .06, y, 0], [[0, 0], [.035, 0], [.022, .05], [.038, .2], [.022, kz - .16], [.035, kz - .09], [0, kz - .09]], 12);
    }
    block(prop, finish, color, x1 - .01, x2 - .012, -W / 2 + .06, W / 2 - .06, kz - .085, kz - .03, .01);
    keys(prop, (x1 + x2) / 2 - .008, W - .17, kz - .016, x2 - x1 - .05);
    block(prop, finish, color, x1 - .005, x1 + .02, -W / 2 + .06, W / 2 - .06, kz, kz + .055, .006);
    // Front panels, music desk and sheets.
    for (const s of [-1, 1]) block(prop, finish, color, x1 - .004, x1 + .008, s * W * .05, s * (W / 2 - .12), kz + .08, body - .05, .004);
    block(prop, finish, color, x1, x1 + .045, -W * .25, W * .25, kz + .09, kz + .11, .004);
    if (body - kz > .2) for (const s of [-1, 1]) prop.box('matte', PAPER, [x1 + .022, s * .12, kz + .11 + (body - kz - .14) / 2], [.006, .21, Math.min(.28, body - kz - .14)], .001, 0, -.14);
    block(prop, finish, color, x1 - .004, x1 + .008, -W / 2 + .1, W / 2 - .1, .16, kz - .14, .004);
    for (const y of [-.11, 0, .11]) {
      chip(prop, 'metal', BRASS, [x1 + .06, y, .045], [.1, .032, .014]);
      stick(prop, 'metal', BRASS, [x1 + .012, y, .05], [x1 + .02, y, .12], .006);
    }
    if (stool) bench(front - .17);
    return;
  }
  // Grand: straight bass side, curved tail toward -X, keyboard at +X.
  const x1 = front - .42, len = x1 - rear, hw = W / 2 - .022;
  const outline: [number, number][] = [[x1, hw], [x1, -hw], [x1 - len * .42, -hw], [x1 - len * .68, -hw * .5], [x1 - len * .8, -hw * .02],
    [rear + .12, hw * .16], [rear + .025, hw * .5], [rear + .1, hw * .88], [rear + .27, hw]];
  const inner = outline.map(([x, y]): [number, number] => [x + (x < x1 - .05 ? .045 : -.02), y * .92]);
  const z0 = .66, z1 = Math.min(.95, H - .02);
  prop.slab('paint', color, outline, z0, z0 + .05, .012);
  for (let i = 0; i < outline.length; i++) {
    const [ax, ay] = outline[i], [bx, by] = outline[(i + 1) % outline.length];
    prop.box('paint', color, [(ax + bx) / 2, (ay + by) / 2, (z0 + .04 + z1) / 2], [Math.hypot(bx - ax, by - ay) + .02, .04, z1 - z0 - .04], .008, Math.atan2(by - ay, bx - ax));
  }
  prop.slab('metal', '#a8823c', inner, z0 + .05, z0 + .09, .004);
  for (let i = 0; i < 22; i++) {
    const y = -hw * .8 + hw * 1.6 * i / 21, end = y < -hw * .3 ? x1 - len * .5 : y < hw * .1 ? x1 - len * .72 : rear + .2;
    stick(prop, 'metal', CHROME, [x1 - .12, y, z0 + .1], [end + .1, y, z0 + .1], .0025);
  }
  for (const [x, y] of [[x1 - .1, hw - .1], [x1 - .1, -hw + .1], [rear + .28, hw * .5]] as const) {
    prop.lathe('paint', color, [x, y, 0], [[0, 0], [.03, 0], [.04, .05], [.035, .12], [.06, z0 - .1], [.075, z0], [0, z0]], 12);
    ball(prop, 'metal', BRASS, [x, y, .03], .028);
  }
  // Key bed, fallboard and lyre.
  block(prop, 'paint', color, x1 - .02, x1 + .2, -hw + .02, hw - .02, z0 + .01, z0 + .075, .01);
  for (const s of [-1, 1]) block(prop, 'paint', color, x1 - .02, x1 + .2, s * (hw - .045) - .045, s * (hw - .045) + .045, z0 + .01, z1 - .08, .02);
  keys(prop, x1 + .105, W - .2, z0 + .09, .16);
  block(prop, 'paint', color, x1 - .02, x1 + .02, -hw + .05, hw - .05, z0 + .1, z1, .008);
  for (const y of [-.07, .07]) stick(prop, 'metal', BRASS, [x1 - .1, y, .08], [x1 - .1, y, z0], .012);
  block(prop, 'paint', color, x1 - .14, x1 - .06, -.11, .11, .06, .12, .012);
  for (const y of [-.06, 0, .06]) chip(prop, 'metal', BRASS, [x1 - .02, y, .08], [.09, .026, .012]);
  // Lid propped open from the bass side, and the music desk.
  const rise = clamp(H - z1 - .05, 0, .34), angle = Math.asin(rise / (W * .96));
  const lid = prop.slab('paint', color, outline.map(([x, y]): [number, number] => [Math.min(x, x1 - .16), y - hw]), 0, .022, .008);
  lid.rotateX(-angle).translate(0, hw, z1);
  if (rise > .05) stick(prop, 'metal', BRASS, [x1 - len * .42, -hw + .03, z1 - .01], [x1 - len * .42, -hw + .05, z1 + rise * .92], .009);
  prop.box('paint', color, [x1 - .1, 0, Math.min(H - .1, z1 + .09)], [.02, W * .42, .18], .004, 0, -.3);
  for (const s of [-1, 1]) prop.box('matte', PAPER, [x1 - .085, s * .11, Math.min(H - .1, z1 + .095)], [.006, .2, .15], .001, 0, -.3);
};
