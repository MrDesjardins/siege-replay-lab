/**
 * Meeting hall, stage, kitchen and tower models for Oregon. Local frame: +X front, +Y left,
 * +Z up, origin on the floor at the centre of the traced footprint.
 */
import { noise, type Builder, type Prop } from '../../props/kit.ts';

const OAK = '#7a4428', OAK_DARK = '#3b2114', PINE = '#a8825a', FLEECE = '#d8cfb8', IRON = '#2c2d2f', STEEL = '#9aa2a8',
  PLASTER = '#c9b99a';

/** A plank seat on slab ends, with a back rail at -X. */
function benchFrame(prop: Prop, L: number, W: number, H: number) {
  const seat = Math.min(.46, H * .55), depth = L * .8;
  for (const y of [-W / 2 + .07, W / 2 - .07]) {
    prop.box('wood', OAK_DARK, [L * .06, y, seat / 2], [depth, .08, seat], .015);
    prop.box('wood', OAK_DARK, [-L / 2 + .06, y, H / 2], [.1, .08, H], .015);
  }
  for (const x of [-.2, .08, .34]) prop.box('wood', OAK, [x * depth, 0, seat], [depth * .27, W, .055], .012);
  for (const z of [H - .1, H - .32]) prop.box('wood', OAK, [-L / 2 + .07, 0, z], [.05, W - .06, .15], .012);
  prop.box('wood', OAK_DARK, [L * .06, 0, seat * .35], [.06, W - .2, .07], .01);
}

/** A meeting-hall pew. */
export const pew: Builder = (prop, { L, W, H }) => benchFrame(prop, L, W, H);

/** The same pew with something thrown over it: a sheepskin (0) or a striped blanket (1). */
export const coveredPew: Builder = (prop, { L, W, H, variant }) => {
  benchFrame(prop, L, W, H);
  const seat = Math.min(.46, H * .55);
  if (variant % 2 === 0) {
    for (let i = 0; i < 11; i++) {
      const y = -W * .42 + i * W * .084, dx = (noise(i, 3) - .5) * .07;
      prop.box('matte', i % 3 ? FLEECE : '#c6bba0', [L * .06 + dx, y, seat + .06], [L * (.52 + noise(i, 4) * .14), W * .1, .09], .04);
      if (i % 2 === 0) prop.box('matte', FLEECE, [L * .4 + dx, y, seat - .06], [.07, W * .08, .24], .03);
    }
    return;
  }
  const bands = ['#b7b09a', '#7e3b34', '#d6cfbc', '#43566a'];
  for (let i = 0; i < 12; i++) {
    const y = -W * .44 + i * W * .08;
    prop.box('matte', bands[i % 4], [L * .05, y, seat + .05], [L * .66, W * .081, .07], .012);
    prop.box('matte', bands[i % 4], [L * .39, y, seat - .08], [.04, W * .081, .26], .008);
  }
};

/** A low plank deck: the stage at the north end of the Meeting Hall. +X faces the hall. */
export const stageDeck: Builder = (prop, { L, W, H }) => {
  prop.box('wood', OAK_DARK, [-.02, 0, (H - .04) / 2], [L - .04, W - .04, H - .04], .008);
  const boards = Math.max(4, Math.round(W / .22));
  for (let i = 0; i < boards; i++) {
    const y = -W / 2 + (i + .5) * W / boards;
    prop.box('wood', i % 3 === 0 ? '#8f6b47' : i % 3 === 1 ? PINE : '#99754e', [0, y, H - .02], [L, W / boards - .012, .04], .004);
  }
  prop.box('wood', OAK, [L / 2 - .025, 0, H - .035], [.05, W, .07], .012);
};

/** A speaker's lectern with a slanted top and an open book. +X faces the audience. */
export const lectern: Builder = (prop, { L, W, H }) => {
  prop.box('wood', OAK_DARK, [0, 0, .03], [L, W, .06], .012);
  prop.box('wood', OAK, [0, 0, (H - .1) / 2], [L * .55, W * .6, H - .16], .02);
  prop.box('wood', OAK_DARK, [L * .28, 0, H * .5], [.02, W * .4, H * .45], .004);
  prop.box('wood', OAK, [0, 0, H - .08], [L * .9, W, .06], .012, 0, .22);
  prop.box('paint', '#e7ddc4', [-.01, -W * .16, H - .035], [L * .55, W * .3, .012], .003, 0, .22);
  prop.box('paint', '#ded3b8', [-.01, W * .16, H - .035], [L * .55, W * .3, .012], .003, 0, .22);
};

/** Upright wooden posts of a bare shelf or rail, with a few offcuts: used along corridor walls. */
export const wallRail: Builder = (prop, { L, W, H }) => {
  for (let i = 0; i <= 4; i++) {
    const y = -W / 2 + .06 + i * (W - .12) / 4;
    prop.box('wood', OAK_DARK, [0, y, H / 2], [L * .7, .09, H], .015);
  }
  prop.box('wood', OAK, [0, 0, H - .03], [L, W, .06], .016);
  prop.box('wood', OAK, [0, 0, H * .48], [L * .8, W - .08, .045], .01);
};

/**
 * The L-shaped kitchen island the sheet draws: a long arm across the back (-X) and a short
 * leg running to the front at the -Y end. Dark range top, wooden sides, a few pans.
 */
export const kitchenIsland: Builder = (prop, { L, W, H }) => {
  const arm = L * .58, legW = W * .22, top = Math.min(.92, H);
  const parts: [number, number, number, number][] = [
    [-L / 2 + arm / 2, 0, arm, W], // arm
    [-L / 2 + arm + (L - arm) / 2, -W / 2 + legW / 2, L - arm, legW], // leg
  ];
  for (const [x, y, l, w] of parts) {
    prop.box('matte', '#1d140e', [x, y, .05], [l - .08, w - .08, .1], .006);
    prop.box('wood', '#8a6038', [x, y, (top - .06) / 2 + .03], [l - .03, w - .03, top - .12], .02);
    prop.box('wood', PINE, [x, y, top - .03], [l, w, .06], .014);
  }
  const x = -L / 2 + arm / 2;
  prop.box('matte', '#17120f', [x + .04, .05, top + .006], [arm * .5, W * .72, .014], .004);
  for (const y of [-W * .22, W * .06, W * .28]) {
    prop.rod('metal', IRON, [x, y, top + .01], [x, y, top + .05], .13, .13, 14);
  }
  prop.rod('metal', STEEL, [x - arm * .28, W * .3, top], [x - arm * .28, W * .3, top + .22], .13, .12, 14);
  prop.rod('metal', '#6b7076', [x - arm * .28, -W * .28, top], [x - arm * .28, -W * .28, top + .14], .15, .14, 14);
  for (let i = 0; i < 4; i++) prop.box('wood', '#4a2d1a', [L * .5 - .02, -W / 2 + legW / 2, .2 + i * .17], [.02, legW - .14, .012], .003);
};

/** Concrete U stair in the tower: up the -Y side, across a landing at +X, up the +Y side. */
export const towerFlight: Builder = (prop, { L, W, H }) => {
  const landing = L * .3, run = L - landing, gap = .14, width = (W - gap) / 2, mid = H * .72;
  const steps = 9, going = run / steps;
  for (let i = 0; i < steps; i++) {
    const h = mid * (i + 1) / steps, x = -L / 2 + (i + .5) * going;
    prop.box('matte', '#8d8a83', [x, -width / 2 - gap / 2, h / 2], [going + .004, width, h], .006);
    prop.box('matte', '#c3bdb0', [x - going / 2 + .03, -width / 2 - gap / 2, h + .006], [.05, width - .06, .012], .002);
  }
  prop.box('matte', '#96928a', [L / 2 - landing / 2, 0, mid / 2], [landing, W, mid], .01);
  const upper = 4, rise = (H - mid) / upper;
  for (let i = 0; i < upper; i++) {
    const h = mid + rise * (i + 1), x = L / 2 - landing - (i + .5) * going;
    prop.box('matte', '#9b978e', [x, width / 2 + gap / 2, h / 2], [going + .004, width, h], .006);
    prop.box('matte', '#c3bdb0', [x + going / 2 - .03, width / 2 + gap / 2, h + .006], [.05, width - .06, .012], .002);
  }
  // The dividing wall's handrail the sheet draws as a dark diagonal.
  prop.tube('metal', IRON, [[-L / 2 + .05, -gap / 2, .95], [L / 2 - landing, -gap / 2, Math.min(H, mid + .9)],
    [L / 2 - landing - upper * going, gap / 2, H - .05]], .035);
  for (let i = 0; i <= 4; i++) {
    const x = -L / 2 + .05 + i * (run - .05) / 4, h = mid * i / 4;
    prop.rod('metal', IRON, [x, -gap / 2, h], [x, -gap / 2, Math.min(H, h + .95)], .022, .022, 8);
  }
};

/** A low plaster bulkhead unused elsewhere: the box heater by the rear stage. */
export const boxHeater: Builder = (prop, { L, W, H }) => {
  prop.box('paint', '#d7d3c4', [0, 0, H / 2], [L, W, H], .03);
  for (let i = 0; i < 6; i++) prop.box('matte', '#6f6b60', [L / 2 + .004, -W * .35 + i * W * .14, H * .45], [.008, W * .07, H * .6], .002);
  prop.box('paint', PLASTER, [0, 0, H - .015], [L * .7, W * .7, .03], .006);
};

/** The timber tie across the open centre of the tower gallery, lying along Y. */
export const wellBeam: Builder = (prop, { L, W, H }) => {
  prop.box('wood', '#4a3524', [0, 0, H / 2], [L, W, H], .03);
  for (const y of [-W / 2 + .12, 0, W / 2 - .12]) prop.box('metal', IRON, [0, y, H / 2], [L + .012, .07, H + .008], .006);
};
