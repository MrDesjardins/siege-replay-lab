/**
 * Models of the Border checkpoint: screening, passport control, waiting room and detention.
 * Local frame: +X front, +Y left, +Z up, origin on the floor at the centre of the traced
 * footprint. L is along from->to, W across it.
 */
import * as THREE from 'three';
import { matrix, noise, type Builder, type P3 } from '../../props/kit.ts';

const STEEL = '#aab1b6', STEEL_DARK = '#4b5157', IRON = '#1c1e21', RUBBER = '#242527', WHITE = '#dedbd2';
const OAK = '#a8743f', OAK_DARK = '#6b4526', HAZARD = '#e0a91c', BLACK = '#17181a', SCANNER = '#8f9ea6';
const BAGS = ['#6e2b25', '#24384f', '#2e2d2b', '#7a5a36', '#41523a', '#8d8a80'];

const unitBox = () => new THREE.BoxGeometry(1, 1, 1);

/**
 * Baggage X-ray line along X: roller bed, rubber belt, lead-curtained tunnel in the middle,
 * trays with luggage and the operator's screen. The hero piece of Customs Inspections.
 */
export const baggageScanner: Builder = (prop, { L, W, H }) => {
  const bed = Math.min(.74, H * .5), belt = Math.min(.82, W * .52), tunnel = Math.min(1.7, L * .24);
  const rail = belt / 2 + .045;
  for (const side of [-1, 1]) {
    prop.box('metal', STEEL, [0, side * rail, bed], [L - .04, .07, .11], .015);
    prop.box('metal', STEEL_DARK, [0, side * (rail - .02), bed * .36], [L - .3, .04, .05], .008);
  }
  const legs = Math.max(3, Math.round(L / 1.15));
  for (let i = 0; i <= legs; i++) {
    const x = -L / 2 + .12 + i * (L - .24) / legs;
    for (const side of [-1, 1]) {
      prop.box('metal', STEEL_DARK, [x, side * rail, bed / 2], [.06, .06, bed], .008);
      prop.box('rubber', BLACK, [x, side * rail, .02], [.12, .12, .04], .008);
    }
    prop.box('metal', STEEL_DARK, [x, 0, bed * .36], [.04, belt, .04], .006);
  }
  // Belt through the tunnel and to the east; open rollers at the west infeed.
  const beltFrom = -tunnel / 2 - L * .1;
  prop.box('rubber', RUBBER, [(beltFrom + L / 2 - .08) / 2, 0, bed + .045], [L / 2 - .08 - beltFrom, belt, .05], .012);
  const rollers = Math.floor((beltFrom + L / 2 - .1) / .17);
  for (let i = 0; i < rollers; i++) {
    const x = -L / 2 + .14 + i * .17;
    prop.rod('metal', '#c3c8cc', [x, -belt / 2, bed + .035], [x, belt / 2, bed + .035], .042, .042, 10);
  }
  // Tunnel: two cabinets with a bridge over the belt.
  for (const side of [-1, 1]) {
    const y = side * (rail + (W / 2 - rail) / 2 + .02);
    prop.box('paint', SCANNER, [0, y, H / 2 - .02], [tunnel, W / 2 - rail - .02, H - .04], .06);
    prop.box('matte', STEEL_DARK, [0, y, .06], [tunnel - .1, W / 2 - rail, .12], .01);
  }
  const roof = bed + .52;
  prop.box('paint', SCANNER, [0, 0, (roof + H) / 2], [tunnel, belt + .24, H - roof], .07);
  prop.box('paint', '#c9d0d3', [0, 0, H - .005], [tunnel * .72, W * .66, .03], .01);
  prop.box('paint', HAZARD, [0, 0, H + .016], [.3, .3, .012], .004, Math.PI / 4);
  prop.box('matte', BLACK, [0, 0, H + .026], [.09, .09, .01], .002);
  // Curtain strips hanging at both mouths.
  const strips = Math.max(5, Math.round(belt / .12));
  for (const end of [-1, 1]) for (let i = 0; i < strips; i++) {
    const y = -belt / 2 + (i + .5) * belt / strips;
    prop.box('rubber', i % 2 ? '#34383b' : '#2a2d30', [end * (tunnel / 2 - .02), y, roof - .2], [.025, belt / strips - .012, .42], .004);
  }
  // Trays and bags waiting on the belt.
  const trayAt = [-.41, -.27, .25, .38];
  trayAt.forEach((u, i) => {
    const x = u * L, top = bed + .09;
    if (i % 2 === 0) {
      prop.box('paint', '#6f777d', [x, 0, top + .015], [.6, belt - .14, .03], .008);
      for (const side of [-1, 1]) prop.box('paint', '#7d858b', [x, side * (belt / 2 - .08), top + .055], [.6, .025, .07], .006);
    }
    const colour = BAGS[Math.floor(noise(i, 3) * BAGS.length)];
    prop.box('matte', colour, [x + .03, (noise(i, 1) - .5) * .12, top + .13], [.42 + noise(i, 2) * .14, belt * .52, .18], .06, noise(i, 5) - .5);
    prop.rod('matte', BLACK, [x - .1, 0, top + .24], [x + .1, 0, top + .24], .016);
  });
  // Operator screen on a post beside the tunnel.
  const y = W / 2 - .12;
  prop.rod('metal', STEEL_DARK, [tunnel / 2 + .28, y, 0], [tunnel / 2 + .28, y, H - .2], .03);
  prop.box('paint', IRON, [tunnel / 2 + .28, y - .03, H - .08], [.46, .06, .3], .012);
  prop.box('glow', '#5fb7a4', [tunnel / 2 + .28, y - .064, H - .08], [.4, .008, .24], .002);
};

/** Walk-through metal detector: people pass along X. */
export const detectorArch: Builder = (prop, { L, W, H }) => {
  const depth = L * .7, leg = Math.min(.18, W * .16);
  prop.box('rubber', '#2c3032', [0, 0, .012], [L, W - leg * 2, .024], .006);
  for (const side of [-1, 1]) {
    const y = side * (W / 2 - leg / 2);
    prop.box('paint', '#c5c9c6', [0, y, H / 2], [depth, leg, H], .045);
    prop.box('metal', STEEL_DARK, [0, y, .035], [L, leg + .06, .07], .012);
    for (let i = 0; i < 6; i++) {
      prop.box('glow', i < 4 ? '#3fd08a' : '#e0493f', [depth / 2 + .006, y, H * .42 + i * .16], [.008, leg * .34, .09], .002);
    }
  }
  prop.box('paint', '#d3d6d2', [0, 0, H - .13], [depth + .04, W, .26], .05);
  prop.box('paint', IRON, [depth / 2 + .03, 0, H - .13], [.012, W * .42, .13], .004);
  prop.box('glow', '#5ad19a', [depth / 2 + .04, 0, H - .13], [.006, W * .2, .05], .002);
};

/** The yellow and black striped barrier the sheets draw, on two weighted feet. Runs along X. */
export const stripedBarrier: Builder = (prop, { L, W, H }) => {
  const beam = Math.min(W, .26), count = Math.max(6, Math.round(L / .24));
  for (let i = 0; i < count; i++) {
    const x = -L / 2 + (i + .5) * L / count;
    prop.box('paint', i % 2 ? BLACK : HAZARD, [x, 0, H - .09], [L / count + .002, beam, .16], .006);
  }
  // Stripe across the top too, so it reads from above.
  prop.box('paint', HAZARD, [0, 0, H - .006], [L - .08, beam * .34, .014], .003);
  for (const end of [-1, 1]) {
    const x = end * (L / 2 - .16);
    prop.box('rubber', BLACK, [x, 0, .045], [.2, W, .09], .025);
    for (const side of [-1, 1]) prop.rod('metal', STEEL_DARK, [x, side * beam * .3, .08], [x, side * beam * .2, H - .16], .025);
  }
};

/**
 * Passport control desk, an L of oak with a glass screen: the long arm on the +Y side and
 * the short arm down the -X end, as drawn on 1F. The officer sits inside the L.
 */
export const passportCounter: Builder = (prop, { L, W, H }) => {
  const top = Math.min(1.02, H - .36), armY = W * .3, armX = L * .36;
  const arms: [P3, P3][] = [
    [[0, W / 2 - armY / 2, 0], [L, armY, 0]],
    [[-L / 2 + armX / 2, -armY / 2, 0], [armX, W - armY, 0]],
  ];
  for (const [[x, y], [sx, sy]] of arms) {
    prop.box('wood', OAK_DARK, [x, y, (top - .05) / 2], [sx - .09, sy - .09, top - .05], .012);
    prop.box('wood', OAK, [x, y, top - .025], [sx, sy, .05], .01);
    prop.box('matte', IRON, [x, y, .04], [sx - .06, sy - .06, .08], .008);
  }
  // Raised panels on the public faces.
  const panels = Math.max(3, Math.round(L / .65));
  for (let i = 0; i < panels; i++) {
    prop.box('wood', OAK, [-L / 2 + (i + .5) * L / panels, W / 2 - .03, top * .5], [L / panels - .14, .02, top * .6], .008);
  }
  for (let i = 0; i < 4; i++) {
    prop.box('wood', OAK, [-L / 2 + .03, -W / 2 + .1 + (i + .5) * (W - .2) / 4, top * .5], [.02, (W - .2) / 4 - .12, top * .6], .008);
  }
  // Glass screen on posts along the outer edges, with a speaking gap.
  const post = (x: number, y: number) => prop.rod('metal', STEEL, [x, y, top], [x, y, H], .022);
  for (let i = 0; i <= 4; i++) post(-L / 2 + .05 + i * (L - .1) / 4, W / 2 - .06);
  for (let i = 1; i <= 2; i++) post(-L / 2 + .05, W / 2 - .06 - i * (W - .18) / 2);
  for (let i = 0; i < 4; i++) {
    prop.box('glass', '#bcd6da', [-L / 2 + .05 + (i + .5) * (L - .1) / 4, W / 2 - .06, (top + .16 + H) / 2], [(L - .1) / 4 - .07, .014, H - top - .18], .003);
  }
  prop.rod('metal', STEEL, [-L / 2 + .05, W / 2 - .06, H], [L / 2 - .05, W / 2 - .06, H], .02);
  prop.rod('metal', STEEL, [-L / 2 + .05, -W / 2 + .12, H], [-L / 2 + .05, W / 2 - .06, H], .02);
  // Screen, keyboard, passports and stamps on the desk.
  const screenX = L * .05, y = W / 2 - armY * .55;
  prop.box('paint', IRON, [screenX, y + .08, top + .2], [.44, .05, .3], .012);
  prop.box('glow', '#7db7d8', [screenX, y + .052, top + .2], [.38, .008, .24], .002);
  prop.rod('metal', STEEL_DARK, [screenX, y + .08, top], [screenX, y + .08, top + .08], .025);
  prop.box('matte', BLACK, [screenX, y - .17, top + .012], [.4, .15, .024], .004);
  for (let i = 0; i < 5; i++) {
    prop.box('paint', ['#6e2430', '#22344d', '#1f4636'][i % 3], [L * .24 + i * .09, y - .05 - noise(i, 4) * .12, top + .012 + i * .002], [.09, .13, .018], .003, noise(i, 7) - .5);
  }
  for (let i = 0; i < 3; i++) prop.box('matte', WHITE, [-L / 2 + armX * .55, -W * .22 + i * .2, top + .008], [.21, .29, .012], .002, noise(i, 9) * .5);
  prop.lathe('wood', '#3b2a1c', [-L * .18, y - .1, top], [[0, 0], [.04, 0], [.04, .02], [.016, .04], [.016, .09], [.03, .11], [0, .12]], 10);
  prop.lathe('paint', '#8a2a24', [-L * .11, y - .02, top], [[0, 0], [.055, 0], [.055, .035], [0, .035]], 10);
};

/** A row of linked waiting-room seats on a steel beam, across W, facing +X. Variant 1 has one red seat. */
export const seatRow: Builder = (prop, { L, W, H, variant }) => {
  const n = Math.max(3, Math.round(W / .62)), pitch = W / n, depth = Math.min(L, .62);
  prop.box('metal', STEEL_DARK, [-.04, 0, .3], [.1, W, .07], .012);
  for (const side of [-1, 1]) {
    const y = side * (W / 2 - .2);
    prop.box('metal', STEEL_DARK, [-.04, y, .15], [.07, .07, .3], .008);
    prop.box('metal', STEEL, [0, y, .022], [depth, .09, .044], .01);
  }
  for (let i = 0; i < n; i++) {
    const y = -W / 2 + (i + .5) * pitch;
    const shell = variant === 1 && i === 0 ? '#93332c' : '#262a30';
    prop.box('paint', shell, [.05, y, .43], [depth - .16, pitch - .09, .09], .03);
    prop.box('paint', shell, [-depth / 2 + .09, y, H - .24], [.085, pitch - .1, .42], .03, 0, -.16);
    prop.box('metal', STEEL, [-depth / 2 + .12, y, .4], [.05, .06, .18], .008);
  }
  for (let i = 0; i <= n; i++) {
    const y = Math.max(-W / 2 + .025, Math.min(W / 2 - .025, -W / 2 + i * pitch));
    prop.box('metal', STEEL, [.02, y, .57], [depth * .6, .045, .045], .012);
    prop.box('metal', STEEL, [.02, y, .47], [.045, .04, .18], .006);
  }
};

/** Cable runs traced on the Server room floor: each set is normalised to its own traced box (sheet pixels). */
export const CABLE_SETS: { box: [number, number, number, number]; paths: [number, number][][] }[] = [
  { box: [634, 186, 700, 370], paths: [
    [[645, 188], [639, 220], [645, 236], [657, 246], [671, 250], [684, 248]],
    [[650, 188], [653, 210], [661, 228], [665, 246], [672, 255], [684, 254]],
    [[637, 222], [636, 260], [643, 294], [645, 340], [649, 362], [660, 368], [682, 364]],
    [[643, 268], [641, 310], [649, 348], [658, 362], [682, 356]],
  ] },
  { box: [667, 250, 726, 332], paths: [
    [[669, 258], [672, 274], [686, 290], [704, 306], [714, 320], [716, 329]],
    [[708, 252], [719, 258], [720, 280], [715, 300], [712, 322]],
    [[724, 256], [722, 284], [718, 302], [720, 324]],
  ] },
  { box: [720, 242, 757, 284], paths: [[[755, 246], [744, 250], [737, 258], [731, 272], [723, 282]]] },
];

export const floorCables: Builder = (prop, { L, W, variant }) => {
  const { box: [x0, y0, x1, y1], paths } = CABLE_SETS[variant % CABLE_SETS.length];
  // Built facing east: +X is sheet right, +Y is sheet up.
  paths.forEach((path, i) => {
    const points = path.map(([px, py]): P3 => [((px - x0) / (x1 - x0) - .5) * L, (.5 - (py - y0) / (y1 - y0)) * W, .045 + (i % 3) * .012]);
    prop.tube('rubber', i === 1 ? '#2d3035' : '#111315', points, .036, .22, 6);
    prop.box('metal', STEEL_DARK, points[points.length - 1], [.14, .09, .07], .012);
  });
};

const PAPER = ['#d9d5c8', '#cfc8b4', '#e4e1d8', '#b9b4a6', '#d9d5c8', '#a8493a', '#4f8f8a'];

/** Scattered paper and card, as strewn over most Border floors. Variant changes the scatter. */
export const litter: Builder = (prop, { L, W, variant }) => {
  const count = Math.min(37, Math.max(6, Math.round(L * W * 5)));
  for (let i = 0; i < count; i++) {
    // Pulled towards the middle so the patch has no straight edge.
    const u = (noise(i, variant, 1) + noise(i, variant, 2)) / 2 - .5, v = (noise(i, variant, 3) + noise(i, variant, 4)) / 2 - .5;
    const colour = PAPER[Math.floor(noise(i, variant, 5) * PAPER.length)];
    const small = noise(i, variant, 6) > .45;
    prop.instance('border-paper', unitBox, 'matte', colour, matrix(u * (L - .25) * 1.25, v * (W - .25) * 1.25, .006 + (i % 5) * .002,
      noise(i, variant, 7) * Math.PI, 0, 0, [small ? .11 : .21, small ? .09 : .15, .006]));
  }
};

/** Suitcases and holdalls left on the floor. */
export const suitcases: Builder = (prop, { L, W, H, variant }) => {
  const count = Math.max(2, Math.min(4, Math.round(L * W * 3)));
  for (let i = 0; i < count; i++) {
    const colour = BAGS[Math.floor(noise(i, variant, 11) * BAGS.length)];
    const x = (i % 2 - .5) * L * .42, y = ((i >> 1) - (count > 2 ? .5 : 0)) * W * .42;
    const sx = Math.min(L * .46, .62), sy = Math.min(W * .42, .42), sz = Math.min(H, .2 + noise(i, variant, 12) * .14);
    const yaw = (noise(i, variant, 13) - .5) * .9;
    prop.box('matte', colour, [x, y, sz / 2], [sx, sy, sz], .06, yaw);
    for (const band of [-.22, .22]) {
      prop.box('matte', BLACK, [x + Math.cos(yaw) * band * sx, y + Math.sin(yaw) * band * sx, sz / 2], [.035, sy + .012, sz + .012], .008, yaw);
    }
    prop.tube('rubber', BLACK, [[x - .08, y, sz], [x - .08, y, sz + .05], [x + .08, y, sz + .05], [x + .08, y, sz]], .012, .03, 5);
  }
};

/** Detention bars across W, floor to H, with a barred door leaf. */
export const cellBars: Builder = (prop, { L, W, H }) => {
  const bars = Math.max(8, Math.round(W / .13));
  for (const z of [.06, H * .5, H - .04]) prop.box('metal', STEEL_DARK, [0, 0, z], [Math.min(.08, L), W, .07], .012);
  for (let i = 0; i <= bars; i++) {
    const y = -W / 2 + .025 + i * (W - .05) / bars;
    prop.rod('metal', '#6a7076', [0, y, 0], [0, y, H], .018, .018, 8);
  }
  for (const y of [-W / 2 + .03, -W * .06, W / 2 - .03]) prop.box('metal', STEEL_DARK, [0, y, H / 2], [Math.min(.1, L), .06, H], .012);
  prop.box('metal', IRON, [0, -W * .06, H * .48], [Math.min(.13, L), .1, .18], .012);
};

/** The long bunk plank of the cell on a welded frame, along X. */
export const cellBench: Builder = (prop, { L, W, H }) => {
  prop.box('wood', '#b79a6c', [0, 0, H - .04], [L, W, .07], .018);
  for (let i = -1; i <= 1; i++) prop.box('wood', '#8f744c', [0, i * W * .25, H + .001], [L - .04, .012, .008], .002);
  for (const end of [-1, 1]) for (const side of [-1, 1]) {
    prop.box('metal', STEEL_DARK, [end * (L / 2 - .14), side * (W / 2 - .07), (H - .07) / 2], [.06, .06, H - .07], .008);
  }
  for (const side of [-1, 1]) prop.box('metal', STEEL_DARK, [0, side * (W / 2 - .07), H * .45], [L - .28, .035, .035], .006);
};

/** Customs search desk: dark bench with a pale side unit and confiscated goods. Front +X. */
export const inspectionDesk: Builder = (prop, { L, W, H }) => {
  const top = Math.min(.92, H - .08), dark = W * .66;
  const at = -W / 2 + dark / 2;
  prop.box('matte', '#24262a', [0, at, (top - .06) / 2], [L - .1, dark - .06, top - .06], .02);
  prop.box('rubber', '#33363b', [0, at, top - .025], [L, dark, .06], .012);
  const pale = W - dark - .05, py = W / 2 - pale / 2;
  prop.box('paint', '#b9b8b0', [0, py, (top - .04) / 2 + .02], [L, pale, top - .04], .025);
  prop.box('paint', WHITE, [0, py, top + .01], [L - .02, pale - .02, .03], .008);
  for (let i = 0; i < 3; i++) prop.box('metal', STEEL_DARK, [L / 2 + .004, py - pale / 2 + (i + .5) * pale / 3, top * .62], [.012, pale / 3 - .06, .03], .003);
  const goods = ['#b23a2c', '#2b5a9c', '#c7a04a', '#3d6b4a'];
  for (let i = 0; i < 4; i++) {
    prop.box('paint', goods[i], [(noise(i, 21) - .5) * L * .5, py + (noise(i, 22) - .5) * pale * .5, top + .05 + i * .004],
      [.22, .16, .06], .012, noise(i, 23) * 2);
  }
  // A scale tray on the dark top.
  prop.box('metal', STEEL, [0, at - dark * .12, top + .025], [L * .55, dark * .42, .035], .012);
};

/** A stall door standing open: thin leaf across W with a pull and two hinges. */
export const stallDoor: Builder = (prop, { L, W, H }) => {
  const t = Math.min(.05, L);
  prop.box('wood', '#8b5a34', [0, 0, H / 2 + .1], [t, W, H - .1], .01);
  prop.box('metal', STEEL, [t / 2 + .012, W * .34, H * .55], [.02, .05, .14], .004);
  for (const z of [.35, H - .2]) prop.box('metal', STEEL_DARK, [0, -W / 2 + .03, z], [t + .02, .05, .09], .004);
};
