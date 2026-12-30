/**
 * Arsenal and supply models. Own frame: +X front, +Y left, +Z up, metres, floor at 0.
 * Shapes are original procedural art; the public video only told which object stands where.
 */
import { matrix, noise, chamferBox, type Builder, type P3, type Prop } from '../../props/kit.ts';

const STEEL = '#6d7378', DARK = '#1d1f22', ALU = '#aab0b4', WOOD = '#b98a52', WOOD_DARK = '#7a5533', BRASS = '#b9944a';

/** A moulded hard case with lid seam, two latches and a handle on each long face. */
function hardCase(prop: Prop, at: P3, size: P3, color: string, edge = DARK) {
  const [x, y, z] = at, [sx, sy, sz] = size;
  prop.box('paint', color, [x, y, z + sz / 2], [sx, sy, sz - .012], .028);
  prop.box('matte', edge, [x, y, z + sz * .72], [sx + .006, sy + .006, .014], .003);
  const alongY = sy >= sx;
  for (const side of [-1, 1]) {
    const face: P3 = alongY ? [x + side * (sx / 2 + .006), y, z + sz * .48] : [x, y + side * (sy / 2 + .006), z + sz * .48];
    prop.box('matte', DARK, face, alongY ? [.016, Math.min(.26, sy * .4), .07] : [Math.min(.26, sx * .4), .016, .07], .006);
    for (const k of [-.33, .33]) {
      const latch: P3 = alongY ? [face[0], y + k * sy, z + sz * .72] : [x + k * sx, face[1], z + sz * .72];
      prop.box('metal', '#8d9296', latch, alongY ? [.018, .035, .05] : [.035, .018, .05], .003);
    }
  }
}

const CASES = ['#6e6c49', '#c8a47c', '#d9d5c8', '#26272a', '#b33a30', '#5d5a40', '#cfc4ad', '#3a3430'];

/** Tall square stack of hard cases, two or three to a course. */
export const caseStack: Builder = (prop, { L, W, H, variant }) => {
  const lid = .17, courses = Math.max(2, Math.round((H - lid) / .38));
  const tall = (H - lid) / courses;
  for (let c = 0; c < courses; c++) {
    const turned = c % 2 === 1;
    const n = 2 + (noise(c, variant, 3) > .72 ? 1 : 0);
    const span = turned ? L : W, across = turned ? W : L;
    let cursor = -span / 2;
    for (let i = 0; i < n; i++) {
      const share = i === n - 1 ? span / 2 - cursor : span / n * (.85 + .3 * noise(c, i, variant));
      const mid = cursor + share / 2;
      cursor += share;
      const color = CASES[Math.floor(noise(c * 7 + i, variant * 13, 1) * CASES.length)];
      const depth = across * (.93 + .07 * noise(i, c, variant));
      const at: P3 = turned ? [mid, 0, c * tall] : [0, mid, c * tall];
      hardCase(prop, at, turned ? [share - .015, depth, tall - .006] : [depth, share - .015, tall - .006], color);
    }
  }
  // The top course is small cases, two by four: the red and cream patchwork seen on the sheet.
  for (let i = 0; i < 2; i++) for (let j = 0; j < 4; j++) {
    const red = noise(i * 5 + j, variant * 11, 7);
    const rise = lid * (.72 + .28 * noise(j, i, variant + 2));
    hardCase(prop, [(i - .5) * L * .48, (j - 1.5) * W * .235, H - lid], [L * .44, W * .215, rise],
      red > .62 ? '#b33a30' : red > .25 ? '#d6cbb0' : '#3a3430');
  }
};

/** Dark road case with aluminium edging and ball corners. */
export function flightCase(prop: Prop, at: P3, size: P3, color = '#2b3242') {
  const [x, y, z] = at, [sx, sy, sz] = size;
  prop.box('paint', color, [x, y, z + sz / 2], [sx - .02, sy - .02, sz - .02], .012);
  for (const i of [-1, 1]) for (const j of [-1, 1]) {
    prop.box('metal', ALU, [x + i * (sx / 2 - .012), y + j * (sy / 2 - .012), z + sz / 2], [.024, .024, sz], .004);
    prop.box('metal', ALU, [x + i * (sx / 2 - .012), y, z + (j > 0 ? sz - .012 : .012)], [.024, sy, .024], .004);
    prop.box('metal', ALU, [x, y + i * (sy / 2 - .012), z + (j > 0 ? sz - .012 : .012)], [sx, .024, .024], .004);
  }
  for (const k of [-.25, .25]) prop.box('metal', '#d0d4d6', [x + sx / 2, y + k * sy, z + sz * .6], [.018, .06, .075], .006);
}

/** Open steel shelving loaded with flight cases, ammunition boxes and two big cases on top. */
export const caseRack: Builder = (prop, { L, W, H }) => {
  const h = H * .74;
  for (const i of [-1, 1]) for (const j of [-1, 1]) prop.box('metal', STEEL, [i * (L / 2 - .02), j * (W / 2 - .02), h / 2], [.035, .035, h], .004);
  for (const z of [.08, h * .38, h * .68, h - .02]) {
    prop.box('metal', STEEL, [0, 0, z], [L - .02, W - .02, .028], .004);
    prop.box('metal', DARK, [L / 2 - .02, 0, z], [.02, W - .08, .05], .004);
  }
  flightCase(prop, [0, W * .18, .095], [L * .86, W * .56, h * .32]);
  flightCase(prop, [0, -W * .3, .095], [L * .86, W * .32, h * .32]);
  for (let i = 0; i < 4; i++) {
    const y = -W * .36 + i * W * .24;
    prop.box('paint', i % 2 ? '#4f5c34' : '#8a6a3a', [0, y, h * .38 + .11], [L * .6, W * .19, .18 + .04 * noise(i)], .012);
    prop.box('matte', '#d9c27a', [L * .3, y, h * .38 + .12], [.006, W * .12, .05], .001);
  }
  prop.box('wood', WOOD, [0, W * .12, h * .68 + .09], [L * .7, W * .6, .15], .008);
  prop.box('paint', '#3c3f34', [0, -W * .32, h * .68 + .1], [L * .6, W * .24, .17], .02);
  flightCase(prop, [0, W * .21, h], [L * .9, W * .52, H - h], '#262b36');
  flightCase(prop, [0, -W * .28, h], [L * .8, W * .36, (H - h) * .82], '#30343c');
};

function shotgun(prop: Prop, x: number, y: number, z: number) {
  prop.box('wood', '#9c3a26', [x, y, z + .17], [.06, .055, .34], .016);
  prop.box('metal', DARK, [x, y, z + .42], [.05, .045, .2], .008);
  prop.rod('metal', '#2c2f33', [x, y, z + .5], [x, y, z + 1.0], .014);
  prop.box('wood', '#9c3a26', [x + .012, y, z + .64], [.04, .045, .18], .012);
}

/** Glass-fronted steel locker with long guns and a rolled bag. */
export const gunCabinet: Builder = (prop, { L, W, H }) => {
  prop.box('metal', '#33373b', [-L / 2 + .02, 0, H / 2], [.035, W, H], .006);
  for (const j of [-1, 1]) prop.box('metal', '#33373b', [0, j * (W / 2 - .018), H / 2], [L, .035, H], .006);
  prop.box('metal', '#33373b', [0, 0, .06], [L, W, .12], .01);
  prop.box('metal', '#3d4146', [0, 0, H - .03], [L + .01, W + .01, .06], .01);
  const n = Math.max(3, Math.floor(W / .17));
  for (let i = 0; i < n; i++) shotgun(prop, -L * .08, (i - (n - 1) / 2) * (W - .2) / n, .42);
  prop.box('matte', '#46463a', [0, 0, .3], [L * .7, W * .8, .2], .07);
  prop.box('wood', WOOD_DARK, [0, 0, .86], [L * .5, W - .1, .03], .004);
  // Frames of the two doors; the glass itself is left open so the guns read from any view.
  for (const y of [-W / 2 + .03, -.012, .012, W / 2 - .03]) prop.box('metal', '#565b60', [L / 2, y, H / 2], [.024, .024, H - .12], .004);
  for (const z of [.14, H - .09]) prop.box('metal', '#565b60', [L / 2, 0, z], [.024, W - .03, .03], .004);
};

/** A stockless-to-skeleton-stock rifle hung flat on a wall panel, muzzle toward +Y. */
function rifle(prop: Prop, x: number, y: number, z: number, s = 1) {
  prop.box('metal', '#26282a', [x, y, z], [.05, .34 * s, .085], .012);
  prop.rod('metal', '#1b1c1e', [x, y + .17 * s, z + .012], [x, y + .46 * s, z + .012], .018);
  prop.rod('metal', '#3a3529', [x, y + .1 * s, z - .045], [x, y + .34 * s, z - .045], .032);
  prop.tube('metal', '#2b2b2b', [[x, y - .17 * s, z + .025], [x, y - .46 * s, z + .02], [x, y - .46 * s, z - .09], [x, y - .24 * s, z - .025]], .012);
  prop.box('matte', '#2a211b', [x, y - .09 * s, z - .1], [.035, .055, .13], .01, 0, 0, -.28);
  prop.box('metal', '#8a6c46', [x + .004, y, z + .02], [.045, .18 * s, .03], .004);
}

/** Painted tool board with guns and spanners, mounted above a bench. Back face at -L/2. */
export const gunWall: Builder = (prop, { L, W, H }) => {
  const x = -L / 2;
  const low = .94;
  prop.box('matte', '#6f7b5e', [x + .012, 0, (low + H) / 2], [.024, W, H - low], .004);
  const face = x + .05;
  rifle(prop, face, -W * .26, H - .18);
  rifle(prop, face, W * .24, H - .18);
  rifle(prop, face, -W * .28, H - .46, .92);
  for (let i = 0; i < 5; i++) {
    const y = W * .12 + i * .1;
    prop.rod('metal', ALU, [face - .02, y, low + .12], [face - .02, y + .02, low + .32 + .05 * (i % 2)], .009);
    prop.box('metal', ALU, [face - .02, y + .022, low + .35 + .05 * (i % 2)], [.012, .045, .035], .006);
  }
  prop.rod('paint', '#b4352b', [face - .015, W * .05, low + .46], [face - .015, W * .05, low + .56], .018);
  prop.rod('metal', ALU, [face - .015, W * .05, low + .32], [face - .015, W * .05, low + .46], .007);
};

/** Wall cabinets hung over a bench: door panels with round knobs. */
export const upperCabinets: Builder = (prop, { L, W, H }) => {
  const low = H - .55;
  prop.box('wood', '#6b6157', [0, 0, low + .275], [L, W, .55], .012);
  const n = Math.max(2, Math.round(W / .55));
  for (let i = 0; i < n; i++) {
    const y = (i - (n - 1) / 2) * W / n;
    prop.box('wood', '#80746a', [L / 2 + .006, y, low + .275], [.02, W / n - .035, .5], .006);
    prop.rod('metal', ALU, [L / 2 + .016, y + (i % 2 ? -1 : 1) * (W / n / 2 - .08), low + .09],
      [L / 2 + .045, y + (i % 2 ? -1 : 1) * (W / n / 2 - .08), low + .09], .018);
  }
};

function grinder(prop: Prop, x: number, y: number, z: number) {
  prop.box('paint', '#a8302a', [x, y, z + .03], [.16, .2, .06], .012);
  prop.rod('paint', '#b9362e', [x, y - .1, z + .13], [x, y + .1, z + .13], .085, .085, 18);
  for (const j of [-1, 1]) {
    prop.rod('matte', '#3a3a3c', [x, y + j * .11, z + .13], [x, y + j * .165, z + .13], .095, .095, 18);
    prop.rod('metal', ALU, [x, y + j * .165, z + .13], [x, y + j * .18, z + .13], .028);
  }
  prop.box('matte', '#e8e2d2', [x + .086, y, z + .15], [.004, .1, .07], .001);
}

/**
 * Armourer's bench: pale wooden top on white drawer units, red grinder, kettle, radio
 * and loose tools and brass. `variant` 1 is the green-topped bench without the appliances.
 */
export const armsBench: Builder = (prop, { L, W, H, variant }) => {
  const top = H - .045;
  prop.box('wood', variant ? '#77835f' : '#c59a63', [0, 0, top + .022], [L, W, .045], .008);
  const units = Math.max(2, Math.round(W / .75));
  for (let i = 0; i < units; i++) {
    const y = (i - (units - 1) / 2) * W / units, w = W / units - .03;
    prop.box('paint', variant ? '#4c5148' : '#d7d4cb', [-.02, y, top / 2 + .02], [L - .1, w, top - .08], .01);
    if (i % 3 === 2) for (let k = 0; k < 7; k++) prop.box('paint', '#bcb9b1', [L / 2 - .065, y, .15 + k * (top - .25) / 7], [.014, w - .06, .035], .004);
    else for (let k = 0; k < 4; k++) {
      const z = .08 + (k + .5) * (top - .14) / 4;
      prop.box('paint', variant ? '#5a6053' : '#e4e1d8', [L / 2 - .062, y, z], [.018, w - .05, (top - .2) / 4], .004);
      prop.rod('metal', STEEL, [L / 2 - .035, y - .07, z + .03], [L / 2 - .035, y + .07, z + .03], .008);
    }
  }
  prop.box('matte', DARK, [-.03, 0, .035], [L - .16, W - .06, .07], .004);
  grinder(prop, -L * .1, W * .34, H);
  if (!variant) {
    prop.lathe('paint', '#e9e7e2', [-L * .15, -W * .38, H], [[0, 0], [.085, 0], [.095, .02], [.075, .2], [.055, .235], [0, .24]]);
    prop.tube('matte', DARK, [[-L * .15, -W * .38 - .07, H + .2], [-L * .15, -W * .38 - .15, H + .17], [-L * .15, -W * .38 - .09, H + .04]], .014);
    prop.box('paint', '#cfcabb', [-L * .28, -W * .23, H + .07], [.09, .26, .14], .012);
    prop.box('matte', '#26302a', [-L * .28 + .048, -W * .27, H + .07], [.004, .1, .09], .001);
    for (const k of [0, 1]) prop.rod('metal', ALU, [-L * .24, -W * .19 + k * .05, H + .085], [-L * .24 + .02, -W * .19 + k * .05, H + .085], .014);
    prop.rod('metal', ALU, [-L * .3, -W * .15, H + .13], [-L * .34, -W * .09, H + .36], .004);
  } else {
    prop.box('paint', '#a8302a', [L * .08, -W * .12, H + .045], [.16, .3, .09], .02);
    prop.rod('metal', ALU, [L * .08, -W * .28, H + .07], [L * .08, -W * .12, H + .07], .012);
  }
  for (let i = 0; i < 16; i++) {
    const y = -W * .2 + noise(i, 2) * W * .44, x = L * .05 + noise(i, 5) * L * .34, a = noise(i, 9) * 6.3;
    if (i % 2) prop.instance('club-brass', () => chamferBox([.07, .022, .022], .008), 'metal', BRASS, matrix(x, y, H + .011, a));
    else prop.instance('club-tool', () => chamferBox([.19, .02, .014], .004), 'metal', '#70767b', matrix(x, y, H + .008, a));
  }
  prop.box('matte', '#b98d5c', [L * .14, -W * .22, H + .004], [.2, .3, .008], .002, .3);
};

/** Steel table stacked with weapon parts and open ammunition tins (the lit table of the north room). */
export const gunBench: Builder = (prop, { L, W, H }) => {
  // Long side runs along Y.
  for (const i of [-1, 1]) for (const j of [-1, 1]) prop.box('metal', '#51575c', [i * (L / 2 - .04), j * (W / 2 - .05), (H - .05) / 2], [.05, .05, H - .05], .006);
  prop.box('metal', '#868d92', [0, 0, H - .03], [L, W, .05], .008);
  prop.box('metal', '#5a6066', [0, 0, .24], [L - .1, W - .1, .035], .005);
  for (let i = 0; i < 4; i++) {
    const y = -W * .34 + i * W * .2;
    prop.box('paint', i % 2 ? '#4f5c34' : '#3f4538', [0, y, .35], [L * .55, W * .14, .18], .02);
  }
  // Uneven working clutter with gaps: two tins, loose receivers and barrels, a cloth and a tray.
  for (const [at, wide] of [[-.38, .26], [-.27, .17]] as const) {
    prop.box('paint', '#5c6640', [-L * .2, at * W, H + .07], [L * .34, wide, .14], .012);
    prop.box('metal', BRASS, [-L * .2, at * W, H + .143], [L * .24, wide * .6, .008], .002);
  }
  for (const [at, x, turn] of [[-.1, .12, .2], [.02, -.08, -.5], [.3, .1, .12]] as const) {
    prop.box('metal', '#24262a', [x * L, at * W, H + .028], [L * .4, .075, .05], .008, turn);
    prop.rod('metal', '#2e3134', [x * L + .05, at * W + .05, H + .03], [x * L + .05 + .1 * turn, at * W + .34, H + .03], .014);
  }
  prop.box('matte', '#4a5a6a', [0, W * .17, H + .006], [L * .6, .36, .012], .003, .12);
  for (let i = 0; i < 5; i++) prop.rod('metal', BRASS, [-L * .14 + i * .045, W * .17 - .05, H + .03], [-L * .14 + i * .045, W * .17 + .05, H + .03], .012);
  prop.box('paint', '#8c2f28', [L * .08, W * .42, H + .035], [L * .42, .24, .07], .01);
  for (let i = 0; i < 4; i++) prop.box('metal', ALU, [L * .08 + (i - 1.5) * .06, W * .42, H + .08], [.035, .18, .012], .002);
};

/** Pale counter carrying a bench drill. */
export const drillBench: Builder = (prop, { L, W, H }) => {
  const top = .92;
  prop.box('paint', '#c9c6bc', [-.02, 0, top / 2], [L - .08, W - .04, top - .04], .012);
  prop.box('metal', '#a9adb0', [0, 0, top], [L, W, .045], .008);
  for (let k = 0; k < 3; k++) prop.rod('metal', STEEL, [L / 2 - .045, -W * .2, .25 + k * .24], [L / 2 - .045, W * .2, .25 + k * .24], .01);
  const y = W * .18;
  prop.box('metal', '#4b5055', [0, y, top + .05], [.34, .26, .06], .012);
  prop.rod('metal', ALU, [-.12, y, top + .08], [-.12, y, H], .03);
  prop.box('paint', '#5d646a', [.02, y, H - .12], [.34, .2, .24], .05);
  prop.box('matte', DARK, [-.14, y, H - .1], [.12, .16, .16], .04);
  prop.rod('metal', ALU, [.14, y, H - .24], [.14, y, H - .4], .016);
  prop.box('metal', '#5a6066', [.12, y, top + .26], [.22, .2, .03], .006);
  prop.box('paint', '#8a6a3a', [0, -W * .24, top + .1], [L * .6, W * .28, .15], .015);
  prop.box('paint', '#a8302a', [0, -W * .24, top + .2], [L * .4, W * .18, .05], .012);
};

/** White steel drawer bank with a few things left on top. */
export const drawerBank: Builder = (prop, { L, W, H }) => {
  prop.box('paint', '#c9cbc7', [-.01, 0, H / 2], [L - .04, W, H - .02], .012);
  prop.box('metal', '#9ea3a6', [0, 0, H - .01], [L, W + .02, .035], .006);
  const units = Math.max(1, Math.round(W / .62));
  for (let i = 0; i < units; i++) {
    const y = (i - (units - 1) / 2) * W / units;
    for (let k = 0; k < 4; k++) {
      const z = .05 + (k + .5) * (H - .1) / 4;
      prop.box('paint', '#dbddd8', [L / 2 - .02, y, z], [.018, W / units - .05, (H - .16) / 4], .004);
      prop.box('metal', STEEL, [L / 2 - .002, y, z + .045], [.016, W / units * .5, .022], .006);
    }
  }
  prop.box('paint', '#3c4a57', [0, W * .22, H + .08], [L * .7, W * .26, .14], .02);
  prop.box('wood', WOOD, [0, -W * .2, H + .05], [L * .55, W * .34, .09], .008);
};

/** Blue job box with a white label and corner guards. */
export const blueCrate: Builder = (prop, { L, W, H }) => {
  prop.box('paint', '#22406e', [0, 0, H / 2], [L, W, H - .04], .025);
  for (const z of [.05, H - .04]) prop.box('matte', DARK, [0, 0, z], [L + .012, W + .012, .05], .008);
  prop.box('matte', '#e6e8ea', [L / 2 + .004, 0, H * .62], [.006, W * .55, H * .14], .001);
  prop.box('matte', '#e6e8ea', [L / 2 + .004, -W * .15, H * .42], [.006, W * .25, H * .07], .001);
  for (const j of [-1, 1]) prop.box('metal', ALU, [L / 2, j * W * .3, H * .82], [.03, .08, .06], .006);
};

/** Raw boards and ply sheets leaning against the wall behind (-X). */
export const planks: Builder = (prop, { L, W, H }) => {
  const n = 5;
  for (let i = 0; i < n; i++) {
    const y = (i - (n - 1) / 2) * W / n;
    const h = H * (.82 + .18 * noise(i, 4));
    const lean = .16 + .05 * noise(i, 7);
    const x = -L / 2 + h / 2 * Math.sin(lean) + .03 * noise(i);
    prop.box('wood', i % 2 ? '#c19a68' : '#a98255', [x, y, h / 2], [.035, W / n - .025, h], .006, 0, -lean);
  }
  prop.box('wood', '#b08b5c', [L * .28, 0, .03], [L * .4, W * .9, .055], .008, .06);
};

export const extinguisher: Builder = (prop, { L, H }) => {
  const x = -L / 2 + .09, z = H - .55;
  prop.lathe('paint', '#b0261f', [x, 0, z], [[0, 0], [.075, .01], [.08, .05], [.08, .4], [.05, .46], [.025, .48], [0, .48]]);
  prop.rod('metal', DARK, [x, 0, z + .47], [x, 0, z + .55], .02);
  prop.tube('rubber', DARK, [[x, 0, z + .52], [x + .12, 0, z + .5], [x + .09, .02, z + .2]], .012);
  prop.box('metal', STEEL, [x - .07, 0, z + .3], [.03, .12, .04], .004);
};

export const WOODS = { WOOD, WOOD_DARK };
