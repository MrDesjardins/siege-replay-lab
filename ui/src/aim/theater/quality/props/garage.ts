import { noise, type Builder, type P3, type Prop } from './kit.ts';

const STEEL = '#565b60', DARK = '#26282b', ALLOY = '#b5babd', RED = '#a7281f', TIMBER = '#b8a47e', BLACK = '#141517';

function legs(prop: Prop, L: number, W: number, z: number, color: string, size = .055, inset = .06) {
  for (const x of [-1, 1]) for (const y of [-1, 1]) {
    prop.box('metal', color, [x * (L / 2 - inset), y * (W / 2 - inset), z / 2], [size, size, z], .008);
  }
}
function tin(prop: Prop, x: number, y: number, z: number, r: number, h: number, color: string) {
  prop.lathe('paint', color, [x, y, z], [[0, 0], [r, 0], [r, h], [r * 1.07, h], [r * 1.07, h + .012], [r * .9, h + .012], [r * .85, h - .006], [0, h - .006]], 14);
  prop.lathe('paint', '#d8d4c8', [x, y, z + h * .3], [[r * 1.012, 0], [r * 1.012, h * .36]], 14);
}

export const greenBench: Builder = (prop, { L, W, H }) => {
  prop.box('paint', '#a9bf8c', [0, 0, H - .03], [L, W, .06], .016);
  legs(prop, L, W, H - .06, '#5d6b52', .07);
  prop.box('wood', '#6f7f60', [0, 0, .2], [L - .14, W - .14, .035], .008);
  prop.box('paint', '#8fa476', [L / 2 - .06, -W * .22, H - .17], [.05, W * .46, .2], .008);
  prop.box('metal', ALLOY, [L / 2 - .028, -W * .22, H - .17], [.012, .22, .025], .005);
  prop.lathe('paint', '#e7e5da', [-L * .2, W * .32, H], [[0, 0], [.17, 0], [.18, .03], [.185, .07], [.15, .075], [.13, .05], [0, .05]], 22);
  tin(prop, -L * .25, -W * .3, H, .075, .17, '#8c3b30');
  tin(prop, -L * .1, -W * .38, H, .055, .11, '#47667a');
  prop.box('metal', ALLOY, [.1, -W * .05, H + .015], [.05, .34, .02], .006, .5);
  prop.box('paint', '#c77d2c', [.16, W * .1, H + .045], [.11, .24, .09], .025, -.4);
  prop.box('wood', TIMBER, [-.02, 0, .27], [L * .45, W * .28, .11], .012, .1);
  tin(prop, 0, W * .3, .22, .13, .24, '#7d8489');
};

export const garageSink: Builder = (prop, { L, W, H }) => {
  prop.box('paint', '#8b8f8c', [-.03, 0, (H - .2) / 2], [L - .1, W - .1, H - .2], .012);
  prop.box('matte', DARK, [L / 2 - .078, 0, .36], [.008, .016, .52], .002);
  for (const y of [-.06, .06]) prop.box('metal', ALLOY, [L / 2 - .07, y, .52], [.022, .022, .11], .006);
  const rim = H - .04;
  prop.box('paint', '#e6e7e2', [0, 0, H - .19], [L - .02, W - .02, .03], .008);
  for (const side of [-1, 1]) {
    prop.box('paint', '#e6e7e2', [side * (L / 2 - .05), 0, rim - .06], [.09, W, .18], .03);
    prop.box('paint', '#e6e7e2', [0, side * (W / 2 - .045), rim - .06], [L - .18, .08, .18], .03);
  }
  prop.rod('metal', DARK, [0, 0, H - .175], [0, 0, H - .165], .03);
  prop.tube('metal', '#c8cdd0', [[-L / 2 + .05, 0, H], [-L / 2 + .05, 0, H + .22], [-.02, 0, H + .22], [-.02, 0, H + .14]], .019, .09);
  for (const y of [-.11, .11]) prop.box('metal', '#c8cdd0', [-L / 2 + .06, y, H + .05], [.035, .08, .022], .008);
};

export const greenChest: Builder = (prop, { L, W, H }) => {
  const green = '#2c4a37';
  prop.box('matte', BLACK, [0, 0, .035], [L - .1, W - .1, .07], .008);
  prop.box('paint', green, [0, 0, (H - .1) / 2 + .07], [L - .05, W - .04, H - .17], .025);
  prop.box('paint', '#355844', [0, 0, H - .05], [L, W, .1], .03);
  prop.box('matte', BLACK, [0, 0, H - .102], [L - .01, W - .015, .008], .002);
  for (const y of [-W * .25, 0, W * .25]) prop.box('paint', '#24402f', [L / 2 - .018, y, H * .45], [.022, .07, H * .55], .008);
  for (const y of [-W * .3, W * .3]) prop.box('metal', ALLOY, [L / 2 + .004, y, H - .12], [.02, .07, .09], .006);
  for (const side of [-1, 1]) prop.tube('metal', DARK, [[-.14, side * (W / 2 - .02), H * .66], [-.1, side * (W / 2 + .03), H * .66], [.1, side * (W / 2 + .03), H * .66], [.14, side * (W / 2 - .02), H * .66]], .014, .03);
};

export const jerryCan: Builder = (prop, { L, W, H, variant }) => {
  const body = H * .82, d = Math.min(L, W) * .72, w = Math.max(L, W) * .95;
  const red = variant ? '#b62420' : '#a93327';
  prop.box('paint', red, [0, 0, body / 2], [d, w, body], .045);
  for (const x of [-1, 1]) for (const a of [-1, 1]) {
    prop.box('paint', '#8c1c18', [x * (d / 2 + .002), 0, body * .48], [.012, Math.hypot(w, body) * .62, .022], .004, 0, 0, a * Math.atan2(body, w));
  }
  for (const y of [-w * .18, -w * .02, w * .14]) {
    prop.tube('paint', red, [[0, y - .0, body - .01], [0, y, H - .025], [0, y + w * .07, H - .025], [0, y + w * .07, body - .01]], .014, .025);
  }
  prop.rod('metal', DARK, [0, w * .33, body - .02], [0, w * .4, H + .015], .035, .03, 12);
};

export const wallShelf: Builder = (prop, { L, W, H }) => {
  const back = -L / 2;
  for (const [z, seed] of [[H, 3], [H - .42, 11]] as const) {
    prop.box('wood', '#8b7354', [0, 0, z], [L, W, .035], .006);
    for (const y of [-W / 2 + .12, W / 2 - .12]) {
      prop.box('metal', DARK, [back + .02, y, z - .1], [.025, .03, .2], .004);
      prop.box('metal', DARK, [back + .12, y, z - .1], [.26, .022, .022], .004, 0, .72);
    }
    let y = -W / 2 + .16;
    for (let i = 0; y < W / 2 - .12; i++) {
      const kind = noise(seed, i);
      if (kind < .45) tin(prop, 0, y, z + .02, .06 + noise(i, seed) * .025, .1 + noise(seed, i, 2) * .09, ['#8c3b30', '#47667a', '#b39a4a', '#70766f'][i % 4]);
      else if (kind < .8) prop.box('paint', ['#a57b4c', '#5b6472', '#8a4a35'][i % 3], [0, y, z + .09], [L * .7, .17, .14], .015);
      y += .24;
    }
  }
};

export const wallFrame: Builder = (prop, { L, W, H, variant }) => {
  const x = -L / 2 + .03, tall = variant ? .5 : .4;
  prop.box('wood', variant ? '#2e241c' : '#6b4a2c', [x, 0, H], [.04, W, tall], .01);
  prop.box('paint', variant ? '#7d8c8e' : '#c4b89c', [x + .022, 0, H], [.006, W - .1, tall - .1], .002);
  prop.box('paint', '#57604f', [x + .027, -W * .1, H - .06], [.004, W * .4, tall * .35], .001);
};

export const workbench: Builder = (prop, { L, W, H }) => {
  const back = -L / 2;
  prop.box('wood', '#d0c3a3', [0, 0, H - .04], [L, W, .08], .018);
  prop.box('metal', STEEL, [0, 0, H - .11], [L - .08, W - .08, .07], .008);
  legs(prop, L, W, H - .08, STEEL, .065);
  prop.box('wood', '#8d7a58', [0, 0, .24], [L - .14, W - .14, .035], .008);
  prop.box('paint', '#3f5563', [.02, -W * .28, .37], [L * .55, .42, .22], .025);
  prop.box('paint', RED, [-.04, W * .2, .34], [L * .5, .34, .16], .03);
  // Pegboard with hanging tools and the lit strip above them.
  prop.box('wood', '#9b8763', [back + .03, 0, H + .46], [.035, W - .06, .86], .006);
  const board = back + .056;
  const hang = (y: number, z: number) => prop.rod('metal', DARK, [board, y, z], [board + .03, y, z], .01);
  for (let i = 0; i < 3; i++) {
    const y = -W * .36 + i * .14;
    prop.box('metal', ALLOY, [board + .012, y, H + .38], [.016, .04, .3 - i * .05], .006);
    prop.tube('metal', ALLOY, [[board + .012, y - .045, H + .56 - i * .025], [board + .012, y - .03, H + .52 - i * .025], [board + .012, y + .03, H + .52 - i * .025], [board + .012, y + .045, H + .56 - i * .025]], .014, .02);
    hang(y, H + .59);
  }
  prop.box('metal', ALLOY, [board + .01, -W * .02, H + .42], [.008, .46, .16], .003, 0, 0, .28);
  prop.box('wood', '#8a4a26', [board + .018, W * .1, H + .49], [.03, .12, .14], .02, 0, 0, .28);
  prop.rod('wood', '#8a5a30', [board + .02, W * .2, H + .24], [board + .02, W * .2, H + .6], .022);
  prop.box('metal', DARK, [board + .025, W * .2, H + .62], [.05, .19, .065], .012);
  for (let i = 0; i < 4; i++) {
    prop.rod('paint', '#d79a2b', [board + .02, W * .3 + i * .075, H + .42], [board + .02, W * .3 + i * .075, H + .52], .018);
    prop.rod('metal', ALLOY, [board + .02, W * .3 + i * .075, H + .28], [board + .02, W * .3 + i * .075, H + .42], .007);
  }
  prop.box('metal', STEEL, [back + .09, 0, H + .95], [.14, W * .66, .07], .02);
  prop.box('glow', '#e8fbf6', [back + .1, 0, H + .9], [.085, W * .62, .025], .01);
  // Tools on the top: drill, dark fixture, case and a few spanners. The bench faces west, so local
  // +Y is south: the sheet has the orange tool at the north end and the dark fixture at the south.
  prop.box('paint', '#e0701f', [.05, -W * .34, H + .09], [.1, .24, .1], .035, -.5);
  prop.rod('metal', DARK, [.05 + Math.cos(.5 + Math.PI / 2) * .12, -W * .34 - Math.sin(.5 + Math.PI / 2) * .12, H + .09],
    [.05 + Math.cos(.5 + Math.PI / 2) * .2, -W * .34 - Math.sin(.5 + Math.PI / 2) * .2, H + .09], .028, .018);
  prop.box('matte', DARK, [.02, -W * .33, H + .035], [.08, .09, .07], .02, -.5);
  prop.box('metal', DARK, [L * .22, W * .36, H + .03], [.17, .16, .06], .012);
  for (const y of [-.075, .035]) prop.box('metal', '#2e3134', [L * .22, W * .36 + y, H + .11], [.15, .05, .11], .012);
  prop.rod('metal', ALLOY, [L * .22, W * .36 - .08, H + .09], [L * .22, W * .36 - .24, H + .09], .012);
  for (let i = 0; i < 3; i++) prop.box('metal', ALLOY, [-.08 + i * .09, -W * .07 + i * .03, H + .008], [.028, .27, .014], .004, .35 + i * .14);
  tin(prop, -L * .24, W * .08, H, .07, .14, '#4d6b80');
};

export const toolChest: Builder = (prop, { L, W, H }) => {
  const front = L / 2;
  for (const x of [-1, 1]) for (const y of [-1, 1]) {
    prop.rod('rubber', BLACK, [x * (L / 2 - .07), y * (W / 2 - .1), .055], [x * (L / 2 - .07), y * (W / 2 - .05), .055], .055);
  }
  prop.box('paint', RED, [-.02, 0, (.11 + H - .1) / 2], [L - .08, W - .04, H - .21], .018);
  const rows = [.16, .14, .12, .11, .11];
  let z = .14;
  for (const h of rows) {
    prop.box('paint', '#bb322a', [front - .035, 0, z + h / 2], [.025, W - .11, h - .018], .006);
    prop.box('metal', ALLOY, [front - .012, 0, z + h - .035], [.022, W * .66, .022], .006);
    z += h + .006;
  }
  prop.box('paint', RED, [-.02, 0, H - .06], [L - .04, W, .09], .025);
  prop.box('rubber', BLACK, [-.02, 0, H - .012], [L - .1, W - .08, .016], .004);
  prop.box('metal', ALLOY, [.0, W * .2, H + .03], [.09, .26, .05], .012, .3);
  prop.box('paint', '#d8a629', [-.02, -W * .18, H + .035], [.16, .2, .07], .02, -.2);
  prop.tube('metal', ALLOY, [[-.16, W / 2 - .02, .82], [-.16, W / 2 + .06, .82], [.14, W / 2 + .06, .82], [.14, W / 2 - .02, .82]], .016, .03);
};

export const viseStand: Builder = (prop, { L, W, H }) => {
  prop.box('metal', '#7c1f1a', [0, 0, .025], [L * .72, W * .62, .05], .012);
  prop.box('paint', RED, [-.04, 0, H * .38], [.16, .17, H * .7], .035);
  prop.box('paint', RED, [0, 0, H * .74], [L * .62, W * .42, .07], .018);
  prop.rod('paint', '#a9281f', [0, -.2, H * .87], [0, .2, H * .87], .11, .11, 18);
  for (const side of [-1, 1]) {
    prop.rod('matte', '#8f8d88', [0, side * .22, H * .87], [0, side * .29, H * .87], .14, .14, 20);
    prop.rod('metal', DARK, [0, side * .2, H * .87], [0, side * .31, H * .87], .025);
    prop.side('paint', '#6d1a16', [[-.02, H * .93], [.11, H * .99], [.15, H * .93], [.04, H * .87]], .08, .012, side * .255);
  }
  prop.box('metal', DARK, [.11, 0, H * .84], [.02, .07, .045], .006);
  prop.box('metal', ALLOY, [.18, .1, H * .79], [.13, .09, .016], .004);
  prop.box('paint', '#8d241d', [.06, -W * .3, .14], [.22, .26, .18], .03);
};

export const smallCabinet: Builder = (prop, { L, W, H }) => {
  prop.box('paint', '#2e3338', [-.015, 0, H / 2], [L - .03, W, H], .018);
  prop.box('paint', '#3c434a', [L / 2 - .022, 0, H / 2], [.02, W - .08, H - .1], .008);
  prop.box('metal', ALLOY, [L / 2, W * .28, H * .6], [.02, .025, .13], .006);
  for (let i = 0; i < 4; i++) prop.box('matte', BLACK, [L / 2 - .008, 0, H * .2 + i * .045], [.006, W * .55, .016], .002);
  prop.box('paint', '#8f9499', [0, -W * .1, H + .06], [L * .55, W * .45, .12], .03);
};

export const hardCase: Builder = (prop, { L, W, H }) => {
  const half = H / 2;
  for (const [z, h] of [[half / 2, half - .012], [half + half / 2, half - .012]] as const) {
    prop.box('paint', '#24272a', [0, 0, z], [L - .04, W - .04, h], .045);
  }
  prop.box('matte', BLACK, [0, 0, half], [L - .09, W - .09, .03], .004);
  for (let i = -2; i <= 2; i++) prop.box('paint', '#303438', [i * L * .15, 0, H - .006], [.07, W - .2, .022], .009);
  for (const x of [-1, 1]) for (const y of [-1, 1]) prop.box('paint', '#1a1c1f', [x * (L / 2 - .07), y * (W / 2 - .07), half], [.14, .14, H + .004], .045);
  for (const x of [-L * .24, L * .24]) prop.box('metal', ALLOY, [x, W / 2 - .012, half + .01], [.09, .03, .1], .008);
  prop.tube('rubber', BLACK, [[-.17, -W / 2 + .03, half], [-.13, -W / 2 - .045, half], [.13, -W / 2 - .045, half], [.17, -W / 2 + .03, half]], .02, .04);
};

export const pipeRun: Builder = (prop, { L, W, H, variant }) => {
  const rust = '#8a5a3c', iron = '#75797d';
  const clamp = (x: number, y: number, z: number) => {
    prop.box('metal', DARK, [x, y, z / 2], [.05, .05, z], .006);
    prop.box('metal', ALLOY, [x, y, z], [.11, .11, .09], .02);
  };
  if (variant) {
    for (const [inset, color] of [[0, iron], [.17, rust]] as const) {
      const z = H - inset * .5;
      prop.tube('metal', color, [[-L / 2, -W / 2 + .05 + inset, z], [L / 2 - .08 - inset, -W / 2 + .05 + inset, z], [L / 2 - .08 - inset, W / 2 - .05, z]], .045, .14);
      clamp(-L / 2 + .12, -W / 2 + .05 + inset, z);
    }
    return;
  }
  // Two parallel runs from the west wall that turn down to the south wall.
  for (const [inset, color] of [[0, iron], [.27, rust]] as const) {
    const x = L / 2 - .06 - inset, y = -W / 2 + .08 + inset;
    prop.tube('metal', color, [[x, W / 2 - .03, H - .08], [x, y, H - .08], [-L / 2 + .04, y, H - .08]], .058, .2, 10);
    for (const [px, py] of [[x, W * .1], [-L * .05, y], [-L / 2 + .25, y], [x, W / 2 - .2]]) clamp(px, py, H - .08);
    prop.rod('metal', DARK, [x, W * .24, H - .08], [x, W * .24 - .06, H - .08], .085, .085, 14);
  }
  const vx = L / 2 - .06, vy = -W * .08;
  prop.rod('metal', iron, [vx, vy, H - .08], [vx, vy, H + .14], .022);
  prop.tube('metal', RED, Array.from({ length: 10 }, (_, i): P3 => [vx + Math.cos(i * Math.PI / 5) * .09, vy + Math.sin(i * Math.PI / 5) * .09, H + .14]), .016, .03, 6, true);
  prop.box('metal', RED, [vx, vy, H + .14], [.18, .018, .014], .004);
  prop.box('metal', RED, [vx, vy, H + .14], [.018, .18, .014], .004);
};

export const clutter: Builder = (prop, { L, W, H }) => {
  // Yellow canister, orange crate, two sacks and loose items.
  prop.box('paint', '#d9a521', [-L * .24, W * .2, H * .36], [.34, .24, H * .7], .07, .35);
  prop.rod('paint', DARK, [-L * .24, W * .2, H * .7], [-L * .24, W * .2, H * .8], .04);
  prop.tube('paint', '#d9a521', [[-L * .24 - .09, W * .2 - .03, H * .68], [-L * .24 - .05, W * .2 - .02, H * .86], [-L * .24 + .08, W * .2 + .03, H * .86], [-L * .24 + .11, W * .2 + .04, H * .68]], .022, .06);
  for (const z of [.035, .14, .245]) {
    for (const s of [-1, 1]) {
      prop.box('paint', '#c8621f', [L * .17 + s * .19, -W * .08, z], [.035, .46, .065], .008);
      prop.box('paint', '#c8621f', [L * .17, -W * .08 + s * .215, z], [.36, .035, .065], .008);
    }
  }
  prop.box('paint', '#a9521b', [L * .17, -W * .08, .012], [.4, .46, .02], .004);
  for (const s of [-1, 1]) for (const t of [-1, 1]) prop.box('paint', '#a9521b', [L * .17 + s * .19, -W * .08 + t * .215, .14], [.045, .045, .28], .008);
  tin(prop, L * .1, -W * .14, .02, .075, .24, '#47667a');
  tin(prop, L * .24, -W * .02, .02, .065, .3, '#8c3b30');
  prop.box('wood', '#8a6a40', [L * .17, -W * .08, .25], [.05, .5, .035], .006, .5);
  for (const [x, y, s, yaw, color] of [[-L * .18, -W * .28, 1, .4, '#a8805a'], [L * .2, W * .29, .78, -.6, '#8d8466']] as const) {
    prop.box('matte', color, [x, y, .11 * s], [.46 * s, .32 * s, .22 * s], .1, yaw);
    prop.box('matte', color, [x + .04, y, .23 * s], [.3 * s, .22 * s, .12 * s], .055, yaw + .3);
  }
  prop.rod('wood', '#8a6a40', [-L * .42, -W * .1, .02], [L * .02, W * .42, .06], .02);
};

export const paintCans: Builder = (prop, { L, W }) => {
  const n = 6, colors = ['#b9bfc2', '#47667a', '#b9bfc2', '#c79a35', '#8c3b30', '#d8d4c8'];
  for (let i = 0; i < n; i++) {
    const y = -W / 2 + .09 + i * (W - .18) / (n - 1);
    const r = .07 + noise(i, 3) * .03, h = .16 + noise(i, 7) * .14;
    tin(prop, (noise(i, 5) - .5) * (L - .2), y, 0, r, h, colors[i]);
  }
};

export const pots: Builder = (prop, { W, H }) => {
  for (const [y, r] of [[-W * .28, .17], [W * .02, .15], [W * .32, .12]] as const) {
    const h = H * (.6 + r * 2);
    prop.lathe('matte', '#c9b598', [0, y, 0], [[0, 0], [r * .68, 0], [r, h * .86], [r * 1.1, h * .86], [r * 1.1, h], [r * .86, h], [r * .7, h * .35], [0, h * .35]], 18);
    prop.lathe('matte', '#3c2d20', [0, y, h * .66], [[0, 0], [r * .82, 0]], 14);
  }
};

export const hoseReel: Builder = (prop, { L, H, variant }) => {
  const r = L / 2 * .8;
  if (variant) {
    // A loose coil of strap lying flat.
    for (const k of [1, .7]) {
      prop.tube('rubber', '#17181a', Array.from({ length: 14 }, (_, i): P3 => [Math.cos(i * Math.PI / 7) * L / 2 * k, Math.sin(i * Math.PI / 7) * L / 2 * k, .02]), .022, .1, 6, true);
    }
    return;
  }
  prop.rod('metal', DARK, [-.05, 0, 0], [-.05, 0, H - .1], .025);
  prop.box('metal', DARK, [-.05, 0, .02], [.34, .34, .04], .01);
  for (let k = 0; k < 4; k++) {
    prop.tube('rubber', k % 2 ? '#2f6d3b' : '#285c33', Array.from({ length: 14 }, (_, i): P3 =>
      [-.02 + k * .035, Math.cos(i * Math.PI / 7) * (r - k * .012), H - r - .02 + Math.sin(i * Math.PI / 7) * (r - k * .012)]), .022, .06, 7, true);
  }
  prop.rod('metal', ALLOY, [-.05, 0, H - r - .02], [.16, 0, H - r - .02], .035);
  prop.tube('rubber', '#2f6d3b', [[.06, r, H - r], [.14, r, .1], [.2, r * .4, .025], [.16, -r, .025]], .022, .12, 7);
};

export const redTable: Builder = (prop, { L, W, H }) => {
  prop.box('paint', '#b4403a', [0, 0, H - .03], [L, W, .06], .018);
  prop.box('paint', '#8c2f2b', [0, 0, H - .1], [L - .14, W - .14, .08], .01);
  legs(prop, L, W, H - .06, '#3b3f43', .06, .09);
  // The table faces west, so local +Y is south, where the sheet has the dish.
  prop.lathe('paint', '#f0eee6', [0, W * .22, H], [[0, 0], [.13, 0], [.19, .035], [.2, .055], [.175, .055], [.11, .022], [0, .022]], 24);
  prop.box('paint', '#c9b98b', [-.06, -W * .24, H + .035], [.22, .3, .07], .012, -.25);
  tin(prop, .16, -W * .06, H, .045, .12, '#5d6d78');
};
