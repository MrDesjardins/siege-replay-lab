/**
 * Models particular to Nighthaven Labs. Frame as in props/kit.ts: metres, +X front,
 * Z up, origin on the floor at the centre of the traced footprint. Everything stays
 * inside L x W x H.
 */
import * as THREE from 'three';
import { matrix, noise, type Builder, type P3 } from '../../props/kit.ts';

const leaf = () => new THREE.IcosahedronGeometry(1, 0).scale(1, .55, .3);
const GREENS = ['#2f6b34', '#3f8240', '#5b9a47', '#27542c'];

/** Raised trough with a soil bed and two layers of leaves. */
export const planter: Builder = (prop, { L, W, H, variant }) => {
  const box = Math.min(.45, H * .55), rim = Math.min(.07, L * .2, W * .2);
  for (const s of [-1, 1]) {
    prop.box('paint', '#c9ceca', [s * (L / 2 - rim / 2), 0, box / 2], [rim, W, box], .02);
    prop.box('paint', '#c9ceca', [0, s * (W / 2 - rim / 2), box / 2], [L - 2 * rim, rim, box], .02);
  }
  prop.box('matte', '#3a2d20', [0, 0, box - .09], [L - 2 * rim, W - 2 * rim, .1], .006);
  const rows = Math.max(1, Math.round((L - 2 * rim) / .24)), cols = Math.max(1, Math.round((W - 2 * rim) / .24));
  const size = Math.min(.17, L * .28, W * .28);
  for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) {
    for (let k = 0; k < 4; k++) {
      const seed = variant * 37 + i * 131 + j * 17 + k;
      const x = -L / 2 + rim + (L - 2 * rim) * (i + .5) / rows + (noise(seed, 1) - .5) * .06;
      const y = -W / 2 + rim + (W - 2 * rim) * (j + .5) / cols + (noise(seed, 2) - .5) * .06;
      const s = size * (.65 + .35 * noise(seed, 3));
      const z = box - .03 + (H - box - s * .5) * (k / 4 + noise(seed, 4) * .2);
      const reach = Math.max(0, s - rim * .5);
      prop.instance('leaf', leaf, 'matte', GREENS[(i + j + k) % GREENS.length],
        matrix(THREE.MathUtils.clamp(x, -L / 2 + reach, L / 2 - reach), THREE.MathUtils.clamp(y, -W / 2 + reach, W / 2 - reach), z,
          noise(seed, 5) * Math.PI * 2, (noise(seed, 6) - .5) * .9, 0, [s, s, s]));
    }
  }
};

/** Outline with a straight back at -X and a bowed front reaching +X. */
function bow(back: number, sideX: number, front: number, half: number): [number, number][] {
  const points: [number, number][] = [[back, -half]];
  for (let i = 0; i <= 10; i++) {
    const t = i / 10, y = -half + 2 * half * t;
    points.push([sideX + (front - sideX) * Math.sin(Math.PI * t), y]);
  }
  points.push([back, half]);
  return points;
}

/** Reception counter: orange work top along the straight back, raised yellow bowed front. */
export const curvedCounter: Builder = (prop, { L, W, H }) => {
  const half = W / 2;
  prop.slab('paint', '#3b3f41', bow(-L / 2 + .08, -.02, L / 2 - .12, half - .06), 0, .1);
  prop.slab('paint', '#d9dbd4', bow(-L / 2 + .02, .04, L / 2 - .06, half - .02), .1, H - .27);
  prop.slab('wood', '#d2702a', bow(-L / 2, .06, L / 2 - .02, half), H - .27, H - .22);
  // The raised ledge only covers the front half, so the work top stays visible.
  const ledge: [number, number][] = [];
  const front = bow(0, .06, L / 2, half).slice(1, -1);
  ledge.push(...front);
  for (const [x, y] of [...front].reverse()) ledge.push([x - Math.min(.3, L * .3), y * .985]);
  prop.slab('paint', '#c6a844', ledge, H - .22, H - .04, .02);
  prop.slab('paint', '#f4f1e6', ledge, H - .04, H, .01);
  // Screen, keyboard and two paper stacks on the work top.
  prop.box('rubber', '#1d2023', [-L * .12, W * .12, H - .02], [.05, .48, .28], .008);
  prop.box('glow', '#5fb8c8', [-L * .12 - .028, W * .12, H - .015], [.006, .43, .23], .001);
  prop.box('rubber', '#2b2e31', [-L * .3, W * .12, H - .208], [.16, .42, .022], .004);
  prop.box('matte', '#ece9dd', [-L * .25, -W * .2, H - .205], [.22, .3, .028], .003, .2);
  prop.box('paint', '#b7352b', [-L * .2, -W * .32, H - .2], [.18, .22, .035], .004, -.3);
};

/** Low seat in a dark frame with yellow slats running front to back. */
export const daybed: Builder = (prop, { L, W, H }) => {
  const frame = .12;
  for (const s of [-1, 1]) prop.box('paint', '#2b302b', [0, s * (W / 2 - frame / 2), H * .42], [L, frame, H * .84], .02);
  prop.box('paint', '#2b302b', [-L / 2 + frame, 0, H / 2], [frame * 2, W - 2 * frame, H], .02);
  prop.box('paint', '#343b33', [frame, 0, H * .3], [L - 2 * frame, W - 2 * frame, H * .36], .02);
  const inner = W - 2 * frame, count = Math.max(3, Math.round(inner / .22));
  for (let i = 0; i < count; i++) {
    prop.box('matte', i % 2 ? '#a89143' : '#b8a052', [frame, -inner / 2 + inner * (i + .5) / count, H * .56],
      [L - 2 * frame - .08, inner / count - .045, H * .2], .035);
  }
};

/** Large glass table on a dark frame that forks toward both ends. */
export const yTable: Builder = (prop, { L, W, H }) => {
  const z = H - .1;
  const beam = (a: P3, b: P3) => prop.rod('metal', '#22282a', a, b, .05, .05, 8);
  const x = L * .18, ex = L * .42, ey = W * .34;
  beam([-x, 0, z], [x, 0, z]);
  for (const end of [-1, 1]) for (const side of [-1, 1]) {
    beam([end * x, 0, z], [end * ex, side * ey, z]);
    prop.rod('metal', '#2c3335', [end * ex, side * ey, 0], [end * ex, side * ey, z], .06, .045, 10);
  }
  prop.slab('glass', '#a9d6cf', [[-L / 2, -W / 2 + .1], [-L / 2 + .1, -W / 2], [L / 2 - .1, -W / 2], [L / 2, -W / 2 + .1],
    [L / 2, W / 2 - .1], [L / 2 - .1, W / 2], [-L / 2 + .1, W / 2], [-L / 2, W / 2 - .1]], H - .045, H - .004);
  // Rim so the glass reads from above.
  for (const s of [-1, 1]) {
    prop.box('metal', '#8fa4a3', [s * (L / 2 - .03), 0, H - .025], [.06, W - .2, .05], .012);
    prop.box('metal', '#8fa4a3', [0, s * (W / 2 - .03), H - .025], [L - .2, .06, .05], .012);
  }
};

/** Loose black cables lying on the floor. */
export const cables: Builder = (prop, { L, W, variant }) => {
  const inset = .06;
  const clampX = (v: number) => THREE.MathUtils.clamp(v, -L / 2 + inset, L / 2 - inset);
  const clampY = (v: number) => THREE.MathUtils.clamp(v, -W / 2 + inset, W / 2 - inset);
  for (let c = 0; c < 4; c++) {
    const points: P3[] = [];
    let y = (noise(variant, c, 1) - .5) * W * .8;
    for (let i = 0; i <= 6; i++) {
      y = clampY(y + (noise(variant, c, i + 2) - .5) * W * .45);
      points.push([clampX(-L / 2 + L * i / 6), y, .016 + .006 * (c % 2)]);
    }
    prop.tube('rubber', c % 3 ? '#17191b' : '#2a3a44', points, .016, .35, 5);
  }
};

/*
 * The items below are coloured by their builder: the yellow lounge set, blue cases and
 * olive modules are how these rooms are recognised, so this pack does not rely on a
 * record colour.
 */

const YELLOW = '#bb9f45', YELLOW_DARK = '#8b7630';

/** Block upholstery on a dark base, yellow, facing +X. Variant 1 has no back (bench). */
export const loungeSeat: Builder = (prop, { L, W, H, variant }) => {
  const bench = variant % 2 === 1;
  const seat = Math.min(.45, H * (bench ? .9 : .55)), arm = Math.min(.14, W * .12), back = Math.min(.24, L * .3);
  prop.box('paint', '#2c2f2b', [0, 0, .06], [L - .08, W - .08, .12], .02);
  prop.box('matte', YELLOW_DARK, [0, 0, (seat - .1) / 2 + .09], [L, W, seat - .2], .03);
  const x0 = bench ? -L / 2 : -L / 2 + back, inner = W - (bench ? 0 : 2 * arm);
  const count = Math.max(1, Math.round(inner / .7));
  for (let i = 0; i < count; i++) {
    prop.box('matte', YELLOW, [(x0 + L / 2) / 2, -inner / 2 + inner * (i + .5) / count, seat - .02],
      [L / 2 - x0 - .02, inner / count - .02, .16], .05);
  }
  if (bench) return;
  prop.box('matte', YELLOW, [-L / 2 + back / 2, 0, (H + .12) / 2], [back, W, H - .12], .07);
  for (const s of [-1, 1]) prop.box('matte', YELLOW_DARK, [back / 2, s * (W / 2 - arm / 2), (seat + .1) / 2 + .06], [L - back, arm, seat], .05);
};

/** Ribbed hard case, blue; variant 1 carries a green case on top. */
export const blueCase: Builder = (prop, { L, W, H, variant }) => {
  const two = variant % 2 === 1, top = two ? H * .68 : H;
  const body = (z0: number, z1: number, l: number, w: number, tone: string) => {
    prop.box('paint', tone, [0, 0, (z0 + z1) / 2], [l - .03, w - .03, z1 - z0 - .012], .035);
    for (const s of [-1, 1]) for (const k of [-.3, .3]) prop.box('paint', tone, [s * (l / 2 - .02), k * w, (z0 + z1) / 2], [.04, .07, z1 - z0 - .06], .012);
    prop.box('metal', '#aeb8c0', [0, 0, z1 - (z1 - z0) * .28], [l, w - .01, .02], .006);
  };
  body(0, top * .52, L, W, '#2d5f95');
  body(top * .52, top, L * .95, W * .95, '#3a72ad');
  for (const k of [-.25, .25]) prop.box('metal', '#1f2a33', [0, k * W, top - .006], [L * .7, .05, .012], .003);
  if (two) body(top, H, L * .6, W * .55, '#5f8a4a');
};

/** Run of low olive cushions on a dark plinth; the run lies along the longer side. */
export const oliveModules: Builder = (prop, { L, W, H }) => {
  const along = L >= W, run = along ? L : W, deep = along ? W : L;
  const count = Math.max(2, Math.round(run / .42));
  prop.box('paint', '#2d3128', [0, 0, .05], [L - .06, W - .06, .1], .015);
  for (let i = 0; i < count; i++) {
    const at = -run / 2 + run * (i + .5) / count, size = run / count - .03;
    prop.box('matte', i % 2 ? '#8a8a35' : '#9a9940', along ? [at, 0, (H + .1) / 2] : [0, at, (H + .1) / 2],
      along ? [size, deep, H - .1] : [deep, size, H - .1], .06);
  }
};

/** Floor machine with a blue cowl, dark deck and two yellow lamps toward +X. */
export const blueMachine: Builder = (prop, { L, W, H }) => {
  prop.box('metal', '#24272b', [0, 0, H * .24], [L * .96, W * .94, H * .34], .03);
  prop.box('paint', '#2f6597', [-L * .17, 0, H * .66], [L * .58, W * .86, H * .5], .09);
  prop.box('matte', '#15171a', [L * .27, 0, H * .52], [L * .34, W * .7, H * .22], .03);
  for (const s of [-1, 1]) {
    for (const k of [-.3, .3]) {
      prop.rod('rubber', '#121314', [k * L, s * (W / 2 - .14), .14], [k * L, s * (W / 2 - .01), .14], .14, .14, 14);
    }
    prop.rod('metal', '#3b4046', [L * .42, s * W * .27, H * .5], [L * .42, s * W * .27, H * .88], .028);
    prop.box('glow', '#ffc43d', [L * .42, s * W * .27, H * .93], [.11, .11, .1], .03);
  }
  for (let i = 0; i < 4; i++) prop.box('metal', '#1b3d5c', [-L * .17, -W * .26 + i * W * .17, H * .915], [L * .42, .04, .012], .003);
};

/** Orange-topped work surface on dark ends. Variant 1 adds a screen and papers, sitter at +X. */
export const orangeTop: Builder = (prop, { L, W, H, variant }) => {
  const screen = variant % 2 === 1, top = screen ? Math.min(.76, H * .65) : H - .012;
  prop.box('paint', '#2f3235', [-L * .08, 0, (top - .06) / 2], [L * .7, W - .06, top - .06], .015);
  prop.box('paint', '#d9752b', [0, 0, top - .03], [L, W, .06], .014);
  prop.box('paint', '#e8933f', [0, 0, top + .003], [L - .08, W - .08, .008], .002);
  if (!screen) return;
  // Two drawers at the -Y end, facing the sitter.
  for (const z of [top * .38, top * .72]) {
    prop.box('paint', '#454b50', [L * .28, -W * .3, z], [.022, W * .32, top * .26], .005);
    prop.box('metal', '#aeb6ba', [L * .28 + .016, -W * .3, z], [.012, W * .14, .016], .003);
  }
  prop.box('rubber', '#1b1e21', [-L * .22, 0, H - .17], [.05, Math.min(.55, W * .45), .32], .01);
  prop.box('glow', '#63b7cf', [-L * .22 + .028, 0, H - .17], [.006, Math.min(.5, W * .4), .27], .001);
  prop.box('metal', '#2b2e31', [-L * .22, 0, (top + H - .33) / 2], [.04, .06, Math.max(.02, H - .33 - top)], .005);
  prop.box('rubber', '#2b2e31', [L * .08, 0, top + .014], [.15, Math.min(.42, W * .4), .02], .004);
  for (let i = 0; i < 4; i++) {
    prop.box('matte', i % 2 ? '#ece9dd' : '#c23b30', [(noise(i, 3) - .5) * L * .4, (i - 1.5) * W * .2, top + .012 + i * .002],
      [Math.min(.24, L * .35), Math.min(.18, W * .12), .008], .001, noise(i, 7));
  }
};

/** Command Center screen wall: a pale stepped dais at -X carrying three angled screens facing +X. */
export const screenBank: Builder = (prop, { L, W, H }) => {
  prop.box('paint', '#c6ccce', [-L * .02, 0, .14], [L * .96, W, .28], .04);
  prop.box('paint', '#dde1e1', [-L * .2, 0, .42], [L * .56, W * .82, .3], .08);
  prop.box('paint', '#31383d', [-L * .32, 0, .72], [L * .26, W * .66, .34], .04);
  for (const k of [-1, 0, 1]) {
    const y = k * W * .3, x = -L * .34 + Math.abs(k) * .16, yaw = -k * .32, tall = H - .95;
    prop.box('rubber', '#111417', [x, y, .9 + tall / 2], [.07, W * .27, tall], .015, yaw);
    prop.box('glow', k ? '#3f86a8' : '#62c3d8', [x + Math.cos(yaw) * .04, y + Math.sin(yaw) * .04, .9 + tall / 2], [.01, W * .25, tall - .08], .002, yaw);
  }
  // Sloped key deck toward the room.
  prop.box('paint', '#3a4248', [L * .24, 0, .66], [L * .26, W * .6, .07], .015, 0, .22);
  for (let i = 0; i < 9; i++) prop.box('glow', i % 3 ? '#79d3e0' : '#ffb24a', [L * .24, (i - 4) * W * .06, .705], [.09, W * .032, .012], .002, 0, .22);
  for (const s of [-1, 1]) prop.box('paint', '#8c979b', [L * .24, s * W * .32, .44], [L * .22, .1, .32], .02);
};

/** Dark console wings around a low teal disc; the operator stands on the +X side. */
export const serverConsole: Builder = (prop, { L, W, H }) => {
  const wing = W * .24;
  for (const s of [-1, 1]) {
    prop.box('paint', '#252d31', [-L * .08, s * (W / 2 - wing / 2), H * .42], [L * .8, wing, H * .84], .05);
    prop.box('glow', '#48c6cf', [-L * .08, s * (W / 2 - wing / 2), H * .842], [L * .5, wing * .55, .008], .002);
    for (let i = 0; i < 3; i++) prop.box('glow', i ? '#63d07f' : '#ffb24a', [L * .325, s * (W / 2 - wing / 2), H * (.3 + i * .14)], [.008, wing * .5, .025], .002);
  }
  prop.box('paint', '#20282c', [-L * .4, 0, H * .48], [L * .18, W - 2 * wing, H * .96], .04);
  prop.box('glow', '#2f8d99', [-L * .306, 0, H * .7], [.008, W - 2 * wing - .12, H * .34], .002);
  const r = Math.min(L * .38, (W - 2 * wing) * .48);
  prop.rod('paint', '#38464b', [L * .08, 0, 0], [L * .08, 0, H * .62], r * .5, r * .42, 16);
  prop.rod('paint', '#8fb7bb', [L * .08, 0, H * .62], [L * .08, 0, H * .68], r, r, 24);
  prop.rod('glow', '#57cbd4', [L * .08, 0, H * .68], [L * .08, 0, H * .688], r * .78, r * .78, 24);
  for (let i = 0; i < 4; i++) {
    const a = i * 1.7 + .4;
    prop.box('rubber', '#1b1f22', [L * .08 + Math.cos(a) * r * .5, Math.sin(a) * r * .5, H * .7], [.1, .07, .025], .005, a);
  }
};

/** Curved blue desk: seat side at +X, raised back with a dark screen at -X. */
export const blueConsole: Builder = (prop, { L, W, H }) => {
  const c = Math.min(L, W) * .24, top = Math.min(.82, H * .72);
  const outline = (grow: number): [number, number][] => [
    [-L / 2 + grow, -W / 2 + c], [-L / 2 + c, -W / 2 + grow], [L / 2 - grow, -W / 2 + grow], [L / 2 - grow, -W * .24],
    [L * .08, -W * .18], [L * .08, W * .18], [L / 2 - grow, W * .24], [L / 2 - grow, W / 2 - grow], [-L / 2 + c, W / 2 - grow], [-L / 2 + grow, W / 2 - c],
  ];
  prop.slab('paint', '#1f4766', outline(.09), 0, top - .07);
  prop.slab('paint', '#2f93c9', outline(0), top - .07, top);
  prop.box('paint', '#2576a8', [-L / 2 + .14, 0, (top + H - .26) / 2], [.18, W * .66, H - .26 - top + .06], .04);
  prop.box('rubber', '#121a21', [-L / 2 + .2, 0, H - .16], [.06, W * .52, .32], .012);
  prop.box('glow', '#1f5f8c', [-L / 2 + .232, 0, H - .16], [.006, W * .48, .27], .001);
  for (const s of [-1, 1]) prop.box('glow', '#8fe0ff', [L * .22, s * W * .34, top + .006], [L * .3, W * .14, .006], .001);
  prop.box('matte', '#e8e8e0', [-L * .1, -W * .05, top + .006], [.2, .28, .008], .001, .3);
  prop.rod('paint', '#d9d6c8', [-L * .06, W * .3, top], [-L * .06, W * .3, top + .1], .045, .045, 10);
};

/** Oval wooden table with teal chairs round it; the long axis is +X. */
export const meetingTable: Builder = (prop, { L, W, H }) => {
  const top = Math.min(.76, H), a = L / 2 - .42, b = W / 2 - .42;
  const oval = (ra: number, rb: number): [number, number][] => Array.from({ length: 28 }, (_, i) => {
    const t = i / 28 * Math.PI * 2, c = Math.cos(t), s = Math.sin(t);
    return [Math.sign(c) * ra * Math.abs(c) ** .5, Math.sign(s) * rb * Math.abs(s) ** .65];
  });
  prop.slab('wood', '#c99a63', oval(a, b), top - .06, top - .02);
  prop.slab('wood', '#8a5e38', oval(a - .12, b - .12), top - .02, top);
  for (const x of [-a * .55, a * .55]) prop.rod('metal', '#2b2f32', [x, 0, 0], [x, 0, top - .06], .16, .07, 12);
  for (let i = 0; i < 6; i++) {
    const x = (noise(i, 2) - .5) * a * 1.4, y = (noise(i, 5) - .5) * b;
    if (i % 2) prop.box('matte', '#eceae0', [x, y, top + .006], [.3, .21, .008], .001, noise(i, 9) * 2);
    else prop.rod('paint', '#2b3033', [x, y, top], [x, y, top + .09], .038, .038, 10);
  }
  prop.box('rubber', '#1c2023', [0, 0, top + .025], [.32, .32, .05], .02, .6);
  const chairs: [number, number, number][] = [[-a - .17, 0, 0], [a + .17, 0, Math.PI]];
  for (const k of [-.62, 0, .62]) chairs.push([k * a, -b - .17, Math.PI / 2], [k * a, b + .17, -Math.PI / 2]);
  for (const [x, y, yaw] of chairs) {
    const c = Math.cos(yaw), s = Math.sin(yaw);
    prop.box('matte', '#1f8ea6', [x, y, .47], [.44, .44, .09], .035, yaw);
    prop.box('matte', '#24a3bd', [x - c * .2, y - s * .2, .74], [.08, .42, .46], .035, yaw);
    prop.rod('metal', '#3a3f43', [x, y, .06], [x, y, .43], .03, .03, 8);
    prop.rod('metal', '#3a3f43', [x, y, .02], [x, y, .06], .2, .17, 10);
  }
};

/** Basement test tank: railed plinth of lit water with a round hatch ring in the middle. */
export const testTank: Builder = (prop, { L, W, H }) => {
  const rim = Math.min(.3, L * .09, W * .09), deck = H - .1;
  prop.box('metal', '#3e555c', [0, 0, (deck - .14) / 2], [L - .04, W - .04, deck - .14], .03);
  for (const s of [-1, 1]) {
    prop.box('metal', '#8fa3a8', [s * (L / 2 - rim / 2), 0, (H + deck - .14) / 2], [rim, W, H - deck + .14], .025);
    prop.box('metal', '#8fa3a8', [0, s * (W / 2 - rim / 2), (H + deck - .14) / 2], [L - 2 * rim, rim, H - deck + .14], .025);
    for (const t of [-1, 1]) prop.box('glow', '#c9fbff', [s * (L / 2 - rim / 2), t * (W / 2 - rim / 2), H - .012], [.12, .12, .02], .006);
  }
  prop.box('glow', '#2f9fb8', [0, 0, deck - .1], [L - 2 * rim, W - 2 * rim, .05], .004);
  const R = Math.min(L, W) * .27;
  const ring = (radius: number, z: number): P3[] => Array.from({ length: 28 }, (_, i): P3 =>
    [Math.cos(i * Math.PI / 14) * radius, Math.sin(i * Math.PI / 14) * radius, z]);
  prop.tube('glow', '#bdf4fb', ring(R * 1.3, deck - .06), .035, .2, 6, true);
  prop.tube('metal', '#7d9096', ring(R, deck - .02), .085, .2, 8, true);
  prop.lathe('matte', '#0d2a33', [0, 0, deck - .08], [[R, 0], [R * .5, .012], [0, .012]], 28);
  prop.rod('metal', '#5d7077', [-R, 0, deck - .02], [R, 0, deck - .02], .03);
  prop.rod('metal', '#5d7077', [0, -R, deck - .02], [0, R, deck - .02], .03);
};

/** Lit lab bench. Variant 1 carries a dark red console on its front half, 2 is a parts table. */
export const labBench: Builder = (prop, { L, W, H, variant }) => {
  const v = variant % 3;
  for (const s of [-1, 1]) prop.box('paint', '#d9e2e2', [0, s * (W / 2 - .12), (H - .08) / 2], [L * .86, .2, H - .08], .03);
  prop.box('paint', '#2c3a3f', [0, 0, H * .38], [L * .6, W - .44, H * .5], .02);
  prop.box('paint', v === 2 ? '#d8d8cc' : '#c3d2d4', [0, 0, H - .055], [L, W, .07], .018);
  if (v !== 2) {
    prop.box('glow', '#43bfd0', [0, 0, H - .016], [L - .1, W - .5, .008], .002);
    for (const s of [-1, 1]) prop.box('paint', '#eef3f2', [0, s * (W / 2 - .13), H - .012], [L - .06, .2, .016], .004);
  }
  if (v === 1) {
    prop.box('paint', '#6c332b', [L / 2 - .2, 0, H + .02], [.36, W * .5, .07], .015);
    for (let i = 0; i < 7; i++) prop.box('rubber', '#2a1a18', [L / 2 - .2, -W * .21 + i * W * .07, H + .058], [.24, W * .045, .012], .003);
    return;
  }
  for (let i = 0; i < 9; i++) {
    const x = (noise(i, v, 1) - .5) * L * .55, y = (noise(i, v, 2) - .5) * W * .6, turn = noise(i, v, 3) * Math.PI;
    if (i % 3) prop.box('metal', '#1d2224', [x, y, H - .002], [.05, .16 + noise(i, 4) * .14, .03], .008, turn);
    else prop.box('paint', i % 2 ? '#d8d5cc' : '#b4432f', [x, y, H + .012], [.13, .19, .055], .012, turn);
  }
};

/** Glass capsule lying across a dark cradle against a wall, control lamp on top. */
export const cryoUnit: Builder = (prop, { L, W, H }) => {
  const base = H * .3, r = Math.min(L * .4, (H - base) / 2);
  prop.box('metal', '#26343a', [0, 0, base / 2], [L - .04, W - .04, base], .05);
  prop.box('metal', '#3d525a', [-L / 2 + .1, 0, (base + H * .9) / 2], [.18, W * .9, H * .9 - base], .03);
  prop.rod('glass', '#5fd4e4', [L * .06, -W * .38, base + r], [L * .06, W * .38, base + r], r, r, 20);
  prop.rod('glow', '#63d9e8', [L * .06, -W * .34, base + r], [L * .06, W * .34, base + r], r * .55, r * .55, 14);
  for (const k of [-.41, 0, .41]) {
    prop.rod('metal', '#506a72', [L * .06, k * W - .06, base + r], [L * .06, k * W + .06, base + r], r * 1.05, r * 1.05, 20);
  }
  prop.box('paint', '#dfe9ea', [L * .06, -W * .24, base + 2 * r - .02], [.22, .22, .08], .03);
  prop.box('glow', '#e6feff', [L * .06, -W * .24, base + 2 * r + .03], [.1, .1, .03], .01);
};

/** Small floor robot arm with an orange joint. */
export const robotArm: Builder = (prop, { L, W, H }) => {
  const r = Math.min(L, W) * .3;
  prop.lathe('metal', '#43494e', [0, 0, 0], [[r, 0], [r * .9, .09], [r * .4, .14], [0, .14]], 18);
  const elbow: P3 = [-L * .18, W * .08, H * .84], wrist: P3 = [L * .26, -W * .12, H * .62];
  prop.rod('paint', '#d9862c', [0, 0, .12], elbow, .07, .055, 10);
  prop.rod('paint', '#e6e2d6', elbow, wrist, .05, .04, 10);
  prop.box('rubber', '#1d2023', elbow, [.13, .13, .13], .04);
  for (const s of [-1, 1]) prop.rod('metal', '#2b2e31', wrist, [wrist[0] + L * .1, wrist[1] + s * .06, wrist[2] - .12], .016);
};

/**
 * Suspended exosuit pod. H is its top. Players walk under its free (+X) end, so only
 * the cradle at -X reaches the floor.
 */
export const exoPod: Builder = (prop, { L, W, H }) => {
  const deep = Math.min(1.2, H - 2), half = W * .46, mid = H - .05 - deep / 2;
  const hull = () => new THREE.CylinderGeometry(1, 1, 1, 24, 1).rotateZ(-Math.PI / 2);
  const cap = () => new THREE.SphereGeometry(1, 20, 10);
  const run = L * .72;
  // See-through hull: players walk under these and the cutaway view looks down.
  prop.instance('pod-hull', hull, 'glass', '#2591a8', matrix(0, 0, mid, 0, 0, 0, [run, half, deep / 2]));
  for (const s of [-1, 1]) prop.instance('pod-cap', cap, 'glass', '#1f7c92', matrix(s * run / 2, 0, mid, 0, 0, 0, [(L - run) / 2 - .03, half * .94, deep / 2 * .94]));
  for (const k of [-.34, 0, .34]) prop.instance('pod-band', hull, 'metal', '#8fd2dc', matrix(k * L, 0, mid, 0, 0, 0, [.09, half * 1.03, deep / 2 * 1.02]));
  prop.box('glow', '#8ff0fb', [0, 0, H - .045], [run * .7, .1, .03], .008);
  // Dark round hatch on the cradle end, with a lit collar.
  const r = Math.min(half, deep / 2) * .62;
  prop.rod('rubber', '#10181b', [-L / 2 + .02, 0, mid], [-L / 2 + .2, 0, mid], r, r, 20);
  prop.rod('metal', '#9bd8e0', [-L / 2 + .17, 0, mid], [-L / 2 + .23, 0, mid], r * 1.18, r * 1.18, 20);
  for (const s of [-1, 1]) {
    prop.box('metal', '#39484e', [-L / 2 + .18, s * (W / 2 - .09), mid / 2], [.14, .14, mid], .025);
    prop.box('metal', '#39484e', [-L / 2 + .18, s * (W / 2 - .09), .03], [.3, .18, .06], .015);
  }
};

/** Shallow lit wall rail. Drawn centred on height H, back at -X. */
export const labRail: Builder = (prop, { L, W, H }) => {
  prop.box('metal', '#8b8578', [-L / 2 + .04, 0, H], [.08, W, .34], .015);
  prop.box('paint', '#d9d2bf', [.04, 0, H + .1], [L - .08, W - .08, .07], .02);
  for (const s of [-1, 1]) {
    prop.box('glow', '#7fe4f2', [.05, s * (W / 2 - .32), H + .15], [L * .55, .4, .04], .012);
    prop.box('paint', '#b9622f', [.05, s * W * .2, H + .15], [L * .4, W * .17, .03], .008);
    prop.rod('metal', '#6e6a5e', [.05, s * W * .02, H + .15], [L / 2 - .09, s * W * .09, H + .15], .025);
    prop.rod('metal', '#6e6a5e', [.05, s * W * .02, H + .15], [-L / 2 + .14, s * W * .09, H + .15], .025);
  }
};

/** The Animus: a white reclining couch on a pale base with a scanner arm. */
export const animusBed: Builder = (prop, { L, W, H }) => {
  const seat = H * .5;
  prop.box('paint', '#c7cbcb', [0, 0, .09], [L * .8, W * .72, .18], .06);
  prop.box('paint', '#e9ecea', [0, 0, seat - .2], [L * .58, W * .46, .26], .09);
  prop.box('paint', '#f3f4f1', [0, 0, seat - .02], [L - .06, W * .62, .12], .05);
  prop.box('matte', '#e3e6e4', [L * .1, 0, seat + .07], [L * .62, W * .44, .09], .04);
  prop.box('matte', '#f7f7f3', [-L * .34, 0, seat + .2], [L * .24, W * .5, .2], .08);
  for (const s of [-1, 1]) prop.box('paint', '#dfe3e2', [L * .05, s * (W / 2 - .09), seat], [L * .5, .14, .12], .05);
  prop.tube('metal', '#9aa3a6', [[-L * .42, -W * .36, .18], [-L * .42, -W * .36, H - .12], [-L * .2, -W * .1, H - .05]], .035, .18, 8);
  prop.box('paint', '#e9ecea', [-L * .2, -W * .1, H - .07], [.24, .3, .08], .03);
  prop.box('glow', '#86dfe6', [-L * .2, -W * .1, H - .118], [.16, .22, .012], .003);
};

/** White structural block with a dark square shaft in its top. */
export const pillarBox: Builder = (prop, { L: outerL, W: outerW, H }) => {
  // The shell is inset so the face fittings stand proud of it, inside the footprint.
  const L = outerL - .04, W = outerW - .04;
  const wallL = L * .28, wallW = W * .28;
  for (const s of [-1, 1]) {
    prop.box('paint', '#e6e7e3', [s * (L - wallL) / 2, 0, H / 2], [wallL, W, H], .02);
    prop.box('paint', '#e6e7e3', [0, s * (W - wallW) / 2, H / 2], [L - 2 * wallL, wallW, H], .02);
  }
  // Skirting, a service band and a lit access panel on each face.
  for (const s of [-1, 1]) {
    prop.box('metal', '#5d666a', [s * (L / 2 + .008), 0, .09], [.02, W - .06, .18], .006);
    prop.box('metal', '#5d666a', [0, s * (W / 2 + .008), .09], [L - .06, .02, .18], .006);
    prop.box('metal', '#8d9598', [s * (L / 2 + .008), 0, H * .78], [.016, W - .08, .09], .004);
    prop.box('metal', '#8d9598', [0, s * (W / 2 + .008), H * .78], [L - .08, .016, .09], .004);
    prop.box('paint', '#b9bfbd', [s * (L / 2 + .007), 0, H * .45], [.018, W * .42, .62], .006);
    prop.box('glow', '#5fe0b0', [s * (L / 2 + .018), W * .12, H * .45 + .2], [.002, .09, .05], .0005);
    prop.box('paint', '#c99a2e', [0, s * (W / 2 + .007), H * .5], [L * .34, .018, .24], .004);
  }
  prop.box('matte', '#3a2c16', [0, 0, H - .3], [L - 2 * wallL, W - 2 * wallW, .06], .004);
  for (const s of [-1, 1]) prop.box('metal', '#7a5a26', [s * .09, 0, H - .25], [.04, W - 2 * wallW, .04], .006);
};

/** Low white equipment case with a lid seam and two latches. */
export const whiteCase: Builder = (prop, { L, W, H }) => {
  prop.box('rubber', '#3a4043', [0, 0, .04], [L - .1, W - .1, .08], .02);
  prop.box('paint', '#e6e7e0', [0, 0, (H + .06) / 2], [L - .02, W - .02, H - .06], .05);
  prop.box('metal', '#8a9296', [0, 0, H * .68], [L, W, .025], .006);
  for (const s of [-1, 1]) prop.box('metal', '#3d4548', [L / 2 - .02, s * W * .22, H * .62], [.035, .14, .12], .012);
  for (let i = -1; i <= 1; i++) prop.box('paint', '#cfd1c9', [i * L * .24, 0, H - .006], [L * .14, W * .7, .012], .003);
};

/** Wide slatted timber bench on steel end frames, slats running front to back. */
export const slatBench: Builder = (prop, { L, W, H }) => {
  const count = Math.max(4, Math.round(W / .2));
  for (let i = 0; i < count; i++) {
    prop.box('wood', i % 2 ? '#b0713c' : '#c0824a', [0, -W / 2 + W * (i + .5) / count, H - .035], [L - .16, W / count - .025, .07], .012);
  }
  for (const s of [-1, 1]) {
    prop.box('metal', '#4a5256', [s * (L / 2 - .05), 0, H - .06], [.1, W, .1], .02);
    for (const k of [-1, 1]) prop.box('metal', '#3a4246', [s * (L / 2 - .05), k * (W / 2 - .06), (H - .1) / 2], [.08, .08, H - .1], .015);
    prop.box('metal', '#3a4246', [s * (L / 2 - .05), 0, .14], [.05, W - .14, .05], .012);
  }
};

/*
 * Lab fittings. The sheets draw these as small pale or dark blocks; the panel seams,
 * drawers, lamps and worktop equipment are inferred dressing on the traced footprint.
 */

const CYAN = '#57d6e4', GRAPHITE = '#2a3236', PALE = '#d5dcdc';

/** Long white light-box table in a dark frame; a small red item lies toward +Y. */
export const lightCounter: Builder = (prop, { L, W, H }) => {
  prop.box('rubber', '#14181a', [-.04, 0, .05], [L - .16, W - .1, .1], .012);
  prop.box('paint', GRAPHITE, [0, 0, (H - .05) / 2 + .05], [L - .06, W - .04, H - .15], .025);
  const bays = Math.max(2, Math.round(W / .85)), step = (W - .08) / bays;
  for (let i = 0; i < bays; i++) {
    const y = -(W - .08) / 2 + step * (i + .5);
    prop.box('paint', '#3b464b', [L / 2 - .025, y, H * .45], [.02, step - .05, H * .55], .008);
    prop.box('metal', '#aab6ba', [L / 2 - .011, y, H * .66], [.012, step * .4, .025], .004);
  }
  prop.box('glow', CYAN, [L / 2 - .014, 0, H - .13], [.012, W - .12, .022], .002);
  prop.box('metal', '#3a4347', [0, 0, H - .055], [L, W, .05], .015);
  prop.box('glow', '#eefcff', [0, 0, H - .026], [L - .14, W - .16, .016], .004);
  for (let i = 1; i < bays; i++) prop.box('metal', '#8b999e', [0, -W / 2 + .08 + (W - .16) * i / bays, H - .016], [L - .14, .012, .006], .001);
  prop.box('paint', '#b8332c', [L * .12, W * .39, H - .004], [L * .28, Math.min(.2, W * .06), .03], .008, .2);
  prop.box('matte', '#ece9e0', [-L * .16, W * .33, H - .012], [L * .24, .24, .008], .001, -.3);
};

/** Pale lab counter with drawers toward +X. 0 bench optics, 1 instruments with a dial, 2 parts trays. */
export const labCounter: Builder = (prop, { L, W, H, variant }) => {
  const v = variant % 3, top = Math.min(.82, H - .12);
  prop.box('rubber', '#1b2023', [-.05, 0, .05], [L - .16, W - .08, .1], .01);
  prop.box('paint', PALE, [-.015, 0, (top + .02) / 2], [L - .08, W - .04, top - .14], .018);
  const bays = Math.max(2, Math.round(W / .55)), step = (W - .08) / bays;
  for (let i = 0; i < bays; i++) {
    const y = -(W - .08) / 2 + step * (i + .5);
    for (const [z, tall] of [[top - .17, .14], [top * .4, top * .46]]) {
      prop.box('paint', '#eef2f1', [L / 2 - .045, y, z], [.022, step - .035, tall], .006);
      prop.box('metal', '#596468', [L / 2 - .022, y, z + tall / 2 - .035], [.018, step * .45, .016], .004);
    }
  }
  prop.box('glow', CYAN, [L / 2 - .035, 0, top - .075], [.012, W - .1, .016], .002);
  prop.box('paint', '#323c41', [0, 0, top - .025], [L, W, .05], .012);
  const tall = H - top;
  if (v === 2) {
    for (let i = 0; i < 4; i++) {
      const y = W * (i - 1.5) * .22, h = tall * (.4 + .5 * noise(i, 41));
      prop.box('paint', ['#6f8790', '#d9b43a', '#4f636b', '#b8bfc0'][i], [-L * .08, y, top + h / 2], [L * .55, W * .14, h], .015, (noise(i, 42) - .5) * .4);
    }
    return;
  }
  // Instrument case with a lit readout at -Y.
  prop.box('paint', '#f1f4f3', [-L * .1, -W * .3, top + tall * .42], [L * .55, W * .24, tall * .84], .03);
  prop.box('rubber', '#10171b', [L * .185, -W * .3, top + tall * .46], [.012, W * .18, tall * .5], .002);
  prop.box('glow', CYAN, [L * .196, -W * .32, top + tall * .46], [.006, W * .11, tall * .28], .001);
  for (let k = 0; k < 2; k++) prop.rod('metal', '#2c3336', [L * .18, -W * .22 + k * .001, top + tall * (.22 + k * .44)], [L * .22, -W * .22, top + tall * (.22 + k * .44)], .022, .022, 10);
  if (v === 1) {
    const r = Math.min(tall * .42, L * .26);
    prop.rod('metal', '#aab4b7', [-L * .12, W * .12, top + r], [L * .08, W * .12, top + r], r, r, 20);
    prop.rod('paint', '#f7f6ee', [L * .08, W * .12, top + r], [L * .1, W * .12, top + r], r * .82, r * .82, 20);
    prop.box('rubber', '#b8332c', [L * .112, W * .12 + r * .2, top + r + r * .18], [.006, .014, r * .7], .001, 0, 0, -.8);
    prop.box('paint', '#59666c', [-L * .05, W * .36, top + tall * .3], [L * .55, W * .16, tall * .6], .025);
    for (let i = 0; i < 3; i++) prop.box('glow', i ? '#63d07f' : '#ffb24a', [L * .23, W * (.31 + i * .05), top + tall * .34], [.006, .026, .026], .002);
    return;
  }
  // Optical bench: a small microscope and two sample trays.
  prop.box('paint', GRAPHITE, [0, W * .12, top + .02], [L * .5, .2, .04], .01);
  prop.tube('metal', '#dfe5e6', [[-L * .16, W * .12, top + .04], [-L * .18, W * .12, H - .05], [L * .06, W * .12, H - .06]], .025, .08, 8);
  prop.rod('rubber', '#1c2124', [L * .06, W * .12, H - .02], [L * .06, W * .12, top + tall * .45], .034, .022, 12);
  for (const k of [.28, .4]) {
    prop.box('metal', '#9aa5a8', [L * .02, W * k, top + .012], [L * .6, W * .09, .024], .005);
    for (let i = 0; i < 3; i++) prop.rod('glass', '#8fe3ea', [L * (-.14 + i * .15), W * k, top + .02], [L * (-.14 + i * .15), W * k, top + .09], .022, .022, 8);
  }
};

const CABINET_TONES: [string, string, string][] = [
  ['#3f5c60', '#557378', '#2b3f43'], ['#30383c', '#454f54', '#1f2528'], ['#dfe4e2', '#f3f5f2', '#aab3b4'],
  ['#c4c9c6', '#dde0dc', '#6b7477'], ['#353c3f', '#444d51', '#22282b'],
];

/**
 * Equipment cabinet with its doors toward +X.
 * 0 slate, 1 graphite, 2 white, 3 pale control unit with three buttons, 4 ribbed sideboard.
 */
export const techCabinet: Builder = (prop, { L, W, H, variant }) => {
  const v = variant % CABINET_TONES.length, [body, door, trim] = CABINET_TONES[v];
  prop.box('rubber', '#16191b', [-.03, 0, .04], [L - .1, W - .06, .08], .008);
  prop.box('paint', body, [-.015, 0, (H + .02) / 2], [L - .05, W - .02, H - .1], .02);
  prop.box('paint', trim, [0, 0, H - .03], [L, W, .045], .012);
  const count = Math.max(1, Math.round(W / .6)), step = (W - .06) / count;
  for (let i = 0; i < count; i++) {
    const y = -(W - .06) / 2 + step * (i + .5);
    prop.box('paint', door, [L / 2 - .03, y, H * .5], [.022, step - .025, H - .26], .008);
    if (v === 4) {
      for (let k = 1; k < 5; k++) prop.box('rubber', trim, [L / 2 - .016, y, .13 + (H - .26) * k / 5], [.008, step - .06, .012], .001);
      continue;
    }
    prop.box('metal', '#b9c2c4', [L / 2 - .011, y + (i % 2 ? -1 : 1) * step * .32, H * .55], [.016, .022, Math.min(.3, H * .2)], .004);
    for (let k = 0; k < 4; k++) prop.box('rubber', trim, [L / 2 - .016, y, .18 + k * .045], [.008, step * .55, .016], .002);
    prop.box('glow', i % 2 ? '#63d07f' : CYAN, [L / 2 - .015, y - (i % 2 ? -1 : 1) * step * .24, H - .19], [.008, .05, .022], .002);
  }
  if (v === 4) {
    for (let k = 1; k < 6; k++) prop.box('metal', '#5a666a', [0, -W / 2 + W * k / 6, H - .006], [L - .08, .014, .008], .001);
    return;
  }
  prop.box('glow', CYAN, [L / 2 - .006, 0, H - .075], [.008, W - .08, .012], .001);
  if (v === 3) {
    for (let i = -1; i <= 1; i++) {
      prop.rod('metal', '#4a5458', [L * .1, i * Math.min(.22, W * .24), H - .014], [L * .1, i * Math.min(.22, W * .24), H + .004], .055, .055, 14);
      prop.rod('glow', i ? '#e9f6f8' : '#ffb24a', [L * .1, i * Math.min(.22, W * .24), H], [L * .1, i * Math.min(.22, W * .24), H + .012], .032, .032, 14);
    }
    prop.box('rubber', '#141a1e', [-L * .24, 0, H - .002], [L * .24, W * .62, .016], .004);
    prop.box('glow', '#2f8d99', [-L * .24, 0, H + .008], [L * .18, W * .54, .004], .001);
  } else {
    // Recessed top with vent slots, so it does not read as a blank slab from above.
    prop.box('rubber', trim, [-.02, 0, H - .006], [L * .55, W * .7, .008], .002);
    const slots = Math.max(3, Math.round(W * .65 / .09));
    for (let i = 0; i < slots; i++) prop.box('metal', '#6d797d', [-.02, W * .65 * ((i + .5) / slots - .5), H - .001], [L * .45, .02, .006], .001);
  }
};

/** Low dark console under a glossy top. 0 is cut away at +Y, 1 at -Y. */
export const lowConsole: Builder = (prop, { L, W, H, variant }) => {
  const s = variant % 2 ? -1 : 1, cut = Math.min(W * .22, .5);
  const plan = (grow: number): [number, number][] => {
    const points: [number, number][] = [[-L / 2 + grow, -W / 2 + grow], [L / 2 - grow, -W / 2 + grow], [L / 2 - grow, W / 2 - cut], [-L / 2 + grow, W / 2 - grow]];
    return points.map(([x, y]) => [x, y * s]);
  };
  const wound = (points: [number, number][]) => s > 0 ? points : points.reverse();
  prop.slab('rubber', '#15191b', wound(plan(.05)), 0, .08);
  prop.slab('paint', '#343c40', wound(plan(.02)), .08, H - .06);
  prop.slab('metal', '#20272b', wound(plan(0)), H - .06, H - .012);
  prop.box('glow', CYAN, [-L * .08, -s * W * .08, H - .007], [.035, W * .62, .006], .001);
  for (let i = 0; i < 3; i++) prop.box('rubber', '#0f1416', [L * .12, s * W * (-.3 + i * .22), H - .007], [L * .28, W * .14, .006], .001);
};

/** Dark terminal stand with two warm lit screens toward +X. */
export const wallTerminal: Builder = (prop, { L, W, H }) => {
  prop.box('rubber', '#16191b', [-.02, 0, .05], [L - .08, W - .1, .1], .01);
  prop.box('paint', '#39444a', [-L * .14, 0, (H - .16) / 2 + .06], [L * .68, W - .08, H - .22], .025);
  prop.box('paint', '#222a2e', [0, 0, H - .1], [L, W, .09], .02);
  for (const s of [-1, 1]) {
    prop.box('glow', s > 0 ? '#ffca7a' : '#ffe2b0', [L * .06, s * W * .2, H - .052], [L * .56, W * .26, .012], .002);
    for (let k = 0; k < 3; k++) prop.box('rubber', '#8a5a22', [L * (-.1 + k * .14), s * W * .2, H - .044], [.012, W * .18, .004], .001);
  }
  prop.box('glow', CYAN, [L / 2 - .006, 0, H - .1], [.008, W - .1, .016], .001);
};

/** 0 is an olive ribbed crate under a lit white lid, 1 a white wedge case. */
export const litCrate: Builder = (prop, { L, W, H, variant }) => {
  if (variant % 2) {
    const lip = H * .62;
    prop.box('rubber', '#2b3134', [0, 0, .04], [L - .08, W - .08, .08], .012);
    prop.side('paint', '#e4e6df', [[-L / 2 + .02, .08], [L / 2 - .02, .08], [L / 2 - .02, lip], [-L * .05, H - .02], [-L / 2 + .02, H - .02]], W - .02, .03);
    prop.box('metal', '#8b9599', [L * .22, 0, lip + (H - lip) * .42 + .012], [.022, W * .6, .02], .004);
    for (const s of [-1, 1]) prop.box('metal', '#4b5458', [L / 2 - .02, s * W * .26, lip * .72], [.03, W * .14, .08], .008);
    prop.box('glow', CYAN, [L / 2 - .014, 0, lip * .42], [.008, W * .66, .016], .001);
    // Gasket round the flat lid and two latches, so the white case reads from above.
    for (const s of [-1, 1]) prop.box('rubber', '#545d61', [-L * .28, s * (W / 2 - .07), H - .016], [L * .4, .035, .012], .002);
    for (const x of [-L * .47, -L * .09]) prop.box('rubber', '#545d61', [x, 0, H - .016], [.035, W - .11, .012], .002);
    for (const s of [-1, 1]) prop.box('metal', '#6a7478', [-L * .28, s * W * .2, H - .012], [.09, .13, .018], .004);
    return;
  }
  const lid = .1;
  prop.box('paint', '#6f7a3a', [0, 0, (H - lid) / 2 + .02], [L - .06, W - .06, H - lid - .04], .03);
  for (const s of [-1, 1]) for (const k of [-.36, 0, .36]) {
    prop.box('paint', '#8a9348', [s * (L / 2 - .025), k * W, (H - lid) / 2], [.035, .06, H - lid - .08], .01);
    prop.box('paint', '#8a9348', [k * L, s * (W / 2 - .025), (H - lid) / 2], [.06, .035, H - lid - .08], .01);
  }
  prop.box('metal', '#3c4248', [0, 0, H - lid], [L, W, .03], .008);
  prop.box('paint', '#f4f6f4', [0, 0, H - lid / 2], [L - .04, W - .04, lid - .02], .03);
  prop.box('glow', '#f2fbff', [0, 0, H - .012], [L * .72, W * .76, .012], .003);
  for (const s of [-1, 1]) prop.box('metal', '#aeb8bb', [L / 2 - .02, s * W * .24, H - lid], [.03, .09, .07], .008);
};

/** Stack of slatted grey trays, each set down slightly askew. */
export const trayStack: Builder = (prop, { L, W, H }) => {
  const count = 4, gap = H / count, l = L - .12, w = W - .12;
  for (let i = 0; i < count; i++) {
    const z = i * gap, yaw = (noise(i, 61) - .5) * .12, c = Math.cos(yaw), s = Math.sin(yaw);
    const at = (x: number, y: number, h: number): P3 => [x * c - y * s, x * s + y * c, h];
    prop.box('paint', '#566166', at(0, 0, z + gap * .2), [l - .03, w - .03, gap * .3], .008, yaw);
    for (const side of [-1, 1]) prop.box('paint', '#b3bbbd', at(side * (l / 2 - .025), 0, z + gap * .55), [.05, w, gap * .6], .01, yaw);
    for (let k = 0; k < 5; k++) prop.box('paint', k % 2 ? '#c6cccd' : '#d9dedd', at(0, w * (k - 2) * .19, z + gap * .7), [l - .08, w * .12, gap * .22], .006, yaw);
  }
};

/** Rounded white appliance: three buttons at +X of the lid, a dark slot behind them. */
export const applianceUnit: Builder = (prop, { L, W, H }) => {
  const c = Math.min(L, W) * .14;
  const plan = (grow: number): [number, number][] => [
    [-L / 2 + grow + c, -W / 2 + grow], [L / 2 - grow - c, -W / 2 + grow], [L / 2 - grow, -W / 2 + grow + c], [L / 2 - grow, W / 2 - grow - c],
    [L / 2 - grow - c, W / 2 - grow], [-L / 2 + grow + c, W / 2 - grow], [-L / 2 + grow, W / 2 - grow - c], [-L / 2 + grow, -W / 2 + grow + c],
  ];
  prop.slab('rubber', '#2c3336', plan(.05), 0, .07);
  prop.slab('paint', '#e4e9e9', plan(.015), .07, H - .09, .03);
  prop.slab('paint', '#f6f8f7', plan(0), H - .09, H - .016, .025);
  for (let i = -1; i <= 1; i++) {
    prop.rod('metal', '#4b565a', [L * .34, i * W * .22, H - .02], [L * .34, i * W * .22, H - .004], W * .07, W * .07, 14);
    prop.rod('glow', i ? '#cfeff4' : CYAN, [L * .34, i * W * .22, H - .006], [L * .34, i * W * .22, H], W * .04, W * .04, 12);
  }
  prop.box('rubber', '#131a1d', [L * .06, 0, H - .014], [L * .13, W * .62, .01], .003);
  prop.box('metal', '#aab5b8', [L * .46, 0, H * .55], [.018, W * .5, .024], .004);
  for (let k = 0; k < 4; k++) prop.box('rubber', '#606c70', [-L * (.2 + k * .06), 0, H - .014], [.018, W * .5, .006], .001);
};

/** Wall panel with three white switches, centred on height H, back at -X. */
export const switchPanel: Builder = (prop, { L, W, H }) => {
  prop.box('paint', '#20272a', [-L / 2 + .03, 0, H], [.06, W, .36], .012);
  for (let i = -1; i <= 1; i++) {
    prop.box('paint', '#eef1ee', [-L / 2 + .068, i * W * .25, H + .015], [.02, W * .12, .2], .006);
    prop.box('glow', i ? '#63d07f' : CYAN, [-L / 2 + .066, i * W * .25, H - .13], [.012, W * .08, .025], .002);
  }
};

/** Dark louvred wall vent, centred on height H, back at -X. */
export const wallVent: Builder = (prop, { L, W, H }) => {
  prop.box('metal', '#313a3e', [-L / 2 + .025, 0, H], [.05, W, .32], .01);
  for (let i = 0; i < 6; i++) prop.box('metal', '#7b888d', [-L / 2 + .058, 0, H - .12 + i * .048], [.022, W - .1, .018], .003, 0, .3);
};

/** Thin wall rail with four lit studs, centred on height H, back at -X. `W` runs along the wall. */
export const studRail: Builder = (prop, { L, W, H }) => {
  for (const z of [-.09, .09]) prop.box('metal', '#8d999d', [-L / 2 + .03, 0, H + z], [.04, W, .025], .006);
  for (const k of [-.45, -.056, .15, .37]) {
    prop.box('metal', '#3a4448', [-L / 2 + .035, k * W, H], [.07, .12, .26], .012);
    prop.box('glow', '#e6fbff', [-L / 2 + .08, k * W, H], [.02, .06, .08], .004);
  }
};

/** Galley run being worked at: boards and produce on a warm top, a sink with its tap. */
export const prepCounter: Builder = (prop, { L, W, H }) => {
  const top = H - .2;
  prop.box('rubber', '#1b1f21', [-.04, 0, .05], [L - .12, W - .06, .1], .01);
  prop.box('metal', '#aeb6b8', [-.01, 0, (top + .04) / 2], [L - .05, W - .02, top - .12], .015);
  const bays = Math.max(2, Math.round(W / .6)), step = (W - .06) / bays;
  for (let i = 0; i < bays; i++) {
    const y = -(W - .06) / 2 + step * (i + .5);
    prop.box('metal', '#c8cfd0', [L / 2 - .028, y, top * .52], [.018, step - .035, top - .24], .006);
    prop.box('metal', '#4d575b', [L / 2 - .014, y, top - .17], [.016, step * .45, .018], .004);
  }
  prop.box('paint', '#c9a184', [0, 0, top - .025], [L, W, .05], .012);
  // Sink at -Y with its tap on the -X side.
  prop.box('metal', '#8d979b', [0, -W * .3, top + .006], [L * .68, W * .2, .012], .003);
  prop.box('rubber', '#40494d', [.02, -W * .3, top + .013], [L * .5, W * .15, .006], .001);
  prop.tube('metal', '#e2e7e8', [[-L * .38, -W * .3, top], [-L * .38, -W * .3, H - .03], [-L * .05, -W * .3, H - .03], [-L * .05, -W * .3, H - .09]], .016, .05, 8);
  for (let i = 0; i < 3; i++) {
    const y = W * (-.08 + i * .17), yaw = (noise(i, 71) - .5) * .5;
    prop.box('wood', i === 1 ? '#e3dccb' : '#a9743f', [L * .04, y, top + .012], [L * .56, W * .11, .022], .006, yaw);
    for (let k = 0; k < 5; k++) {
      const x = L * (noise(i, k, 72) - .5) * .4, z = top + .044;
      prop.rod('paint', ['#b83a2e', '#4f8a3a', '#d98a2b', '#e9d9a0'][(i + k) % 4], [x, y + (noise(i, k, 73) - .5) * W * .08, z - .02],
        [x, y + (noise(i, k, 73) - .5) * W * .08, z + .02], .035, .022, 8);
    }
  }
  prop.lathe('metal', '#cfd5d6', [-L * .1, W * .42, top], [[0, 0], [.09, 0], [.12, .08], [.11, .08], [.08, .012], [0, .012]], 16);
};

/** One upright white gas cylinder with its valve cap. */
export const whiteCylinder: Builder = (prop, { L, W, H }) => {
  const r = Math.min(L, W) * .46;
  prop.lathe('paint', '#e7ebe8', [0, 0, 0], [[0, 0], [r * .92, 0], [r, .04], [r, H - .2], [r * .86, H - .12], [r * .45, H - .07], [0, H - .07]], 20);
  prop.rod('metal', '#8c979b', [0, 0, H - .08], [0, 0, H], r * .3, r * .26, 12);
  for (const z of [H * .22, H * .7]) prop.lathe('metal', '#aab4b6', [0, 0, z], [[r * .98, 0], [r, .012], [r, .035], [r * .98, .047]], 20);
};

/** Ribbed hard cases in one colour: variant 0 is an orange one, 1 a cluster of yellow ones. */
export const hardCases: Builder = (prop, { L, W, H, variant }) => {
  const yellow = variant % 2 === 1, tone = yellow ? '#b99a36' : '#c5702c', light = yellow ? '#c9ac4a' : '#d7833c';
  const one = (x: number, y: number, l: number, w: number, h: number) => {
    prop.box('paint', tone, [x, y, h * .34], [l - .02, w - .02, h * .66], .03);
    prop.box('paint', light, [x, y, h * .83], [l - .04, w - .04, h * .32], .03);
    for (const k of [-.26, .26]) prop.box('paint', tone, [x, y + k * w, h - .008], [l * .8, .045, .016], .004);
    for (const s of [-1, 1]) prop.box('metal', '#3d4346', [x + l / 2 - .016, y + s * w * .25, h * .66], [.028, .07, .1], .008);
  };
  if (!yellow) { one(0, 0, L, W, H); return; }
  const along = L >= W, run = along ? L : W, count = Math.max(2, Math.round(run / .5));
  for (let i = 0; i < count; i++) {
    const at = -run / 2 + run * (i + .5) / count, size = run / count - .03, h = H * (i % 2 ? .72 : 1);
    one(along ? at : 0, along ? 0 : at, along ? size : L - .04, along ? W - .04 : size, h);
  }
};

/** Yellow hazard placard with a dark triangle, centred on height H, back at -X. */
export const hazardSign: Builder = (prop, { L, W, H }) => {
  const d = Math.min(L, .05), x = -L / 2 + d / 2, half = Math.min(.24, W * .4);
  prop.box('paint', '#d3ab2c', [x, 0, H], [d, W, half * 2], .008);
  const face = x + d / 2 + .004;
  const corners: P3[] = [[face, -half * .8, H - half * .65], [face, half * .8, H - half * .65], [face, 0, H + half * .72]];
  for (let i = 0; i < 3; i++) prop.rod('rubber', '#1c1d1a', corners[i], corners[(i + 1) % 3], .004, .004, 6);
  prop.box('rubber', '#1c1d1a', [face, 0, H], [.006, .03, half * .5], .001);
  prop.box('rubber', '#1c1d1a', [face, 0, H - half * .42], [.006, .03, .03], .001);
};
