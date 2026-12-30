/**
 * Garage, compressor room, laundry, showers and dorm models. Local frame: +X front, +Y left,
 * +Z up, origin on the floor at the centre of the traced footprint.
 */
import { bed } from '../../props/common/seating.ts';
import { noise, type Builder, type Prop } from '../../props/kit.ts';

const RED = '#b92a20', RED_DARK = '#7c1a14', WHITE = '#e9e6dc', BLACK = '#17181b', RUBBER = '#222326', CHROME = '#c3c8cc',
  STEEL = '#5b636b', YELLOW = '#d9a51f', YELLOW_DARK = '#a57a12', LIFT = '#3f79b5', OAK = '#7c5233', LINEN = '#d9d6cc',
  TICKING = '#8b9096';

/** A wheel lying along the width: tyre and hub, centred at (x, y, z). */
function wheel(prop: Prop, x: number, y: number, z: number, r: number, side: number) {
  prop.rod('rubber', RUBBER, [x, y - .14, z], [x, y + .14, z], r, r, 18);
  prop.rod('metal', CHROME, [x, y + side * .14, z], [x, y + side * .16, z], r * .55, r * .5, 12);
  prop.rod('metal', STEEL, [x, y + side * .16, z], [x, y + side * .175, z], r * .2, r * .16, 8);
}

/** Flat digit strokes on the roof, so the number reads from above. */
function digit(prop: Prop, which: '2' | '4', x: number, y: number, z: number, size: number) {
  // Segments of a seven-segment digit; "up" is toward the nose (+X), "right" is -Y.
  const half = size / 2, bar = size * .2;
  const seg = (dx: number, dy: number, lx: number, ly: number) => prop.box('paint', BLACK, [x + dx, y + dy, z], [lx, ly, .014], .002);
  const top = () => seg(half, 0, bar, half + bar), mid = () => seg(0, 0, bar, half + bar), low = () => seg(-half, 0, bar, half + bar);
  const upLeft = () => seg(half / 2, half / 2, half, bar), upRight = () => seg(half / 2, -half / 2, half, bar);
  const lowLeft = () => seg(-half / 2, half / 2, half, bar), lowRight = () => seg(-half / 2, -half / 2, half, bar);
  if (which === '2') { top(); upRight(); mid(); lowLeft(); low(); }
  else { upLeft(); mid(); upRight(); lowRight(); }
}

/**
 * A rally car raised on a two-post lift: red shell, white roof with the number 24, window
 * glass, roof scoop, rear wing, lamp pod, and the blue lift beam reaching in from +Y.
 * The car sits centred a little toward -Y; `L` is its length.
 */
export const rallyCar: Builder = (prop, { L, W, H }) => {
  const half = Math.min(1.02, W * .29), cy = -W / 2 + half + .32, z = Math.min(.55, H * .25), k = L / 4.9;
  const x = (v: number) => v * k;
  // Lift deck and ramps under the wheels.
  for (const side of [-1, 1]) {
    prop.box('metal', '#33373c', [0, cy + side * (half - .16), z - .1], [L - .1, .34, .09], .02);
    for (const end of [-1, 1]) prop.box('metal', '#4a5056', [end * L * .36, cy + side * (half + .2), (z - .1) / 2], [.14, .14, z - .1], .02);
  }
  for (const end of [-1, 1]) prop.box('metal', '#4a5056', [end * L * .36, cy, z - .18], [.14, half * 2 + .4, .08], .016);
  const axle = z + .25;
  for (const sx of [-1.6, 1.55]) for (const side of [-1, 1]) wheel(prop, x(sx), cy + side * (half - .14), axle, .37, side);
  // Shell.
  const shell: [number, number][] = [[x(-2.38), z + .34], [x(-2.4), z + .9], [x(-1.55), z + 1], [x(.7), z + .98], [x(2.2), z + .72],
    [x(2.42), z + .52], [x(2.38), z + .3], [x(1.99), z + .28], [x(1.82), z + .62], [x(1.55), z + .7], [x(1.28), z + .62],
    [x(1.11), z + .28], [x(-1.16), z + .28], [x(-1.33), z + .62], [x(-1.6), z + .7], [x(-1.87), z + .62], [x(-2.04), z + .28]];
  prop.side('paint', RED, shell, half * 1.78, .1, cy);
  prop.side('matte', RED_DARK, [[x(-1.9), z + .2], [x(1.9), z + .2], [x(1.9), z + .34], [x(-1.9), z + .34]], half * 1.6, .03, cy);
  for (const sx of [-1.6, 1.55]) for (const side of [-1, 1]) {
    prop.box('paint', RED_DARK, [x(sx), cy + side * (half - .1), z + .72], [.92, .22, .1], .045);
  }
  prop.side('glass', '#2a3a46', [[x(-1.45), z + .96], [x(-1.05), z + 1.42], [x(.3), z + 1.44], [x(1.0), z + .96]], half * 1.52, .05, cy);
  prop.box('paint', WHITE, [x(-.38), cy, z + 1.47], [x(1.42), half * 1.46, .07], .03);
  for (const side of [-1, 1]) {
    prop.tube('paint', RED, [[x(-1.45), cy + side * half * .76, z + .97], [x(-1.05), cy + side * half * .74, z + 1.45],
      [x(.3), cy + side * half * .74, z + 1.47], [x(1.0), cy + side * half * .78, z + .97]], .045, .1);
    prop.rod('paint', RED, [x(-.35), cy + side * half * .77, z + .98], [x(-.35), cy + side * half * .75, z + 1.45], .04);
    // Door number panels.
    prop.box('paint', WHITE, [x(-.2), cy + side * half * .905, z + .66], [x(.8), .014, .4], .006);
    prop.box('matte', BLACK, [x(-.2), cy + side * half * .918, z + .66], [x(.3), .012, .26], .004);
    prop.box('glow', '#fff0c4', [x(2.38), cy + side * half * .55, z + .58], [.05, .34, .13], .02);
    prop.box('matte', '#d8372a', [x(-2.39), cy + side * half * .6, z + .72], [.05, .32, .12], .02);
    prop.box('matte', BLACK, [x(.85), cy + side * (half + .02), z + 1.06], [.16, .2, .11], .035);
  }
  digit(prop, '2', x(-.38), cy + .36, z + 1.512, .52);
  digit(prop, '4', x(-.38), cy - .36, z + 1.512, .52);
  // White flashes on the bonnet, lamp pod, scoop and wing.
  for (const side of [-1, 1]) prop.box('paint', WHITE, [x(1.5), cy + side * half * .36, z + .875], [x(1.05), .15, .014], .004, 0, .17);
  for (let i = -1.5; i <= 1.5; i++) {
    prop.rod('metal', BLACK, [x(2.28), cy + i * .26, z + .78], [x(2.36), cy + i * .26, z + .78], .11, .11, 14);
    prop.rod('glow', '#fff4d0', [x(2.36), cy + i * .26, z + .78], [x(2.375), cy + i * .26, z + .78], .085, .085, 14);
  }
  prop.box('matte', BLACK, [x(.05), cy, z + 1.54], [.34, .34, .08], .03);
  prop.box('paint', WHITE, [x(-2.2), cy, z + 1.3], [.36, half * 1.72, .055], .022);
  for (const side of [-1, 1]) prop.box('matte', BLACK, [x(-2.16), cy + side * half * .55, z + 1.13], [.14, .06, .32], .012);
  // Lift beam and post on the +Y side.
  const bx = x(-1.3), post = W / 2 - .18;
  prop.box('paint', LIFT, [bx, post, H * .5], [.26, .26, H], .035);
  prop.box('metal', '#2a2d31', [bx, post, .03], [.5, .36, .06], .014);
  prop.box('paint', LIFT, [bx, (post + cy - half) / 2, z + 1.66], [.22, post - cy + half, .12], .03);
  prop.box('matte', BLACK, [bx, post, H * .62], [.3, .3, .16], .02);
  prop.tube('matte', BLACK, [[bx, post - .14, H * .55], [bx + .5, post - .5, .1], [bx + 1.2, post - .3, .05]], .022, .2);
};

/** A yellow workshop compressor: a long tank on feet along Y with motor, pump, gauge and pipework. */
export const compressor: Builder = (prop, { L, W, H }) => {
  const r = Math.min(L * .32, H * .28), z = r + .2, end = W / 2 - .08;
  prop.rod('paint', YELLOW, [-L * .12, -end + .16, z], [-L * .12, end - .16, z], r, r, 22);
  for (const side of [-1, 1]) {
    prop.rod('paint', YELLOW_DARK, [-L * .12, side * (end - .16), z], [-L * .12, side * end, z], r, r * .45, 22);
    prop.box('metal', '#2e3135', [-L * .12, side * end * .6, .09], [r * 2, .12, .18], .016);
    prop.rod('metal', CHROME, [-L * .12, side * end * .42, z - r * 1.02], [-L * .12, side * end * .42, z + r * 1.02], .016);
  }
  prop.box('metal', '#2e3135', [-L * .12, 0, z + r + .03], [r * 1.5, W * .72, .06], .012);
  // Motor with cooling fins, belt guard and twin-cylinder pump.
  prop.rod('paint', '#26313d', [-L * .12, -W * .31, z + r + .24], [-L * .12, -W * .07, z + r + .24], .17, .17, 16);
  for (let i = 0; i < 6; i++) {
    prop.rod('metal', '#46515d', [-L * .12, -W * .29 + i * W * .037, z + r + .24], [-L * .12, -W * .28 + i * W * .037, z + r + .24], .195, .195, 16);
  }
  for (const dx of [-.11, .11]) {
    prop.box('metal', STEEL, [-L * .12 + dx, W * .17, z + r + .24], [.17, .22, .34], .04);
    for (let i = 0; i < 4; i++) prop.box('metal', CHROME, [-L * .12 + dx, W * .17, z + r + .14 + i * .075], [.2, .26, .018], .004);
  }
  prop.rod('matte', BLACK, [-L * .12, W * .31, z + r + .24], [-L * .12, W * .35, z + r + .24], .2, .2, 20);
  prop.tube('metal', '#b8743c', [[-L * .12, W * .17, z + r + .42], [L * .12, W * .06, z + r + .46], [L * .14, -W * .12, z + r * .7],
    [-L * .12 + r, -W * .16, z]], .026, .08);
  // Front control box with gauges and a red valve.
  prop.box('paint', '#c9711c', [L * .36, W * .06, z * .72], [L * .2, W * .56, .26], .03);
  for (const [y, c] of [[-.14, WHITE], [.08, WHITE]] as const) {
    prop.rod('metal', CHROME, [L * .46, y * W, z * .76], [L * .485, y * W, z * .76], .085, .085, 16);
    prop.rod('paint', c, [L * .485, y * W, z * .76], [L * .49, y * W, z * .76], .066, .066, 16);
  }
  prop.lathe('paint', RED, [L * .36, W * .26, z * .72 + .13], [[0, 0], [.03, .02], [.08, .05], [.03, .07], [0, .075]], 12);
};

/** The laundry's middle island: two long dark troughs in a steel frame with taps and folded cloth. */
export const washIsland: Builder = (prop, { L, W, H }) => {
  const top = Math.min(.9, H - .2), rim = .1;
  for (const x of [-L / 2 + .06, L / 2 - .06]) for (const y of [-W / 2 + .06, 0, W / 2 - .06]) {
    prop.box('metal', STEEL, [x, y, top / 2], [.08, .08, top], .012);
  }
  prop.box('metal', STEEL, [0, 0, .24], [L - .08, W - .08, .035], .008);
  for (const x of [-L / 2 + rim / 2, 0, L / 2 - rim / 2]) prop.box('metal', CHROME, [x, 0, top], [rim, W, .06], .018);
  for (const y of [-W / 2 + rim / 2, W / 2 - rim / 2]) prop.box('metal', CHROME, [0, y, top], [L, rim, .06], .018);
  for (const side of [-1, 1]) {
    const x = side * (L / 4 - rim / 8), inner = L / 2 - rim * 1.4;
    prop.box('matte', '#2b3331', [x, 0, top - .16], [inner, W - rim * 2, .04], .008);
    for (const dx of [-inner / 2, inner / 2]) prop.box('metal', '#7e878d', [x + dx, 0, top - .07], [.02, W - rim * 2, .17], .004);
    for (let i = 0; i < 9; i++) {
      const y = -W / 2 + .3 + i * (W - .6) / 8;
      prop.box('matte', ['#44525f', '#6f6a5c', '#8d9aa0', '#3f4a3e'][(i + (side > 0 ? 2 : 0)) % 4]!,
        [x + (noise(i, side) - .5) * .2, y, top - .11 + noise(i, 2) * .04], [inner * .55, (W - .6) / 9, .07], .03, noise(i, side, 5) - .5);
    }
  }
  for (const y of [-W * .25, W * .25]) prop.tube('metal', CHROME, [[0, y, top], [0, y, H - .03], [L * .14, y, H - .03], [L * .14, y, H - .1]], .022, .06);
  // Folded towels and a soap box on the rim.
  for (let i = 0; i < 3; i++) prop.box('matte', i % 2 ? LINEN : '#7a98a8', [0, -W * .02, top + .05 + i * .035], [.3, .42, .034], .012, i * .08);
  prop.box('paint', '#d1662c', [0, W * .4, top + .1], [.09, .2, .15], .012);
};

/** Shower stalls along a wall (-X): timber dividers, a tiled tray, drain, pipe and head in each. */
export const showerStalls: Builder = (prop, { L, W, H }) => {
  // Divider positions as drawn, as shares of the width from the +Y end.
  const at = [.02, .28, .69, .98].map(share => W / 2 - share * W);
  for (const y of at) {
    prop.box('wood', OAK, [0, y, H * .48], [L, .14, H * .9], .02);
    prop.box('wood', '#9c6b42', [0, y, H * .945], [L, .18, .07], .018);
    prop.box('metal', CHROME, [L / 2 - .03, y, H * .5], [.05, .1, H * .9], .012);
  }
  for (let i = 0; i < at.length - 1; i++) {
    const y = (at[i]! + at[i + 1]!) / 2, w = at[i]! - at[i + 1]! - .16;
    prop.box('paint', '#cfd2ce', [0, y, .03], [L - .06, w, .06], .012);
    for (let j = 1; j < 5; j++) prop.box('matte', '#9da39f', [-L / 2 + j * L / 5, y, .062], [.012, w - .06, .004], .001);
    prop.lathe('metal', '#565d63', [.05, y, .062], [[0, .004], [.07, .006], [.09, 0]], 14);
    prop.tube('metal', CHROME, [[-L / 2 + .05, y, .9], [-L / 2 + .05, y, H - .12], [-L / 2 + .38, y, H - .12]], .025, .08);
    prop.lathe('metal', CHROME, [-L / 2 + .38, y, H - .2], [[0, 0], [.12, .01], [.04, .08], [0, .08]], 14);
    for (const dy of [-.14, .14]) prop.rod('metal', CHROME, [-L / 2 + .02, y + dy, 1.05], [-L / 2 + .09, y + dy, 1.05], .045, .045, 10);
    // A towel over the rail beside the head.
    prop.box('matte', ['#5c7f8e', '#8f3a32', '#c9b487'][i % 3]!, [-L / 2 + .05, y + w * .3, H * .55], [.07, .24, .48], .022);
  }
};

/**
 * The dorm frame: two steel bunks side by side along Y. The -X one has its mattress, pillow
 * and blanket on top; the +X one is bare slats. `H` is the top of the posts.
 */
export const dormBunk: Builder = (prop, { L, W, H }) => {
  const half = L / 2, upper = H - .42, frame = '#3a3d41';
  for (const x of [-half + .04, 0, half - .04]) for (const y of [-W / 2 + .04, W / 2 - .04]) {
    prop.box('metal', frame, [x, y, H / 2], [.075, .075, H], .014);
    prop.lathe('metal', STEEL, [x, y, H - .02], [[0, 0], [.05, .005], [0, .02]], 8);
  }
  for (const [side, mattressed] of [[-1, true], [1, false]] as const) {
    const x = side * half / 2, d = half - .14;
    for (const z of [.34, upper]) {
      for (const dx of [-d / 2 - .03, d / 2 + .03]) prop.box('metal', frame, [x + dx, 0, z], [.05, W - .1, .09], .012);
      for (const y of [-W / 2 + .05, W / 2 - .05]) prop.box('metal', frame, [x, y, z], [d, .05, .09], .012);
      const bare = z === upper && !mattressed;
      if (bare) {
        for (let i = 0; i < 11; i++) prop.box('wood', i % 2 ? OAK : '#8d6140', [x, -W / 2 + .16 + i * (W - .32) / 10, z + .02], [d, .13, .035], .006);
        continue;
      }
      prop.box('matte', TICKING, [x, 0, z + .1], [d, W - .16, .16], .055);
      prop.box('matte', LINEN, [x, -W / 2 + .36, z + .21], [d * .7, .42, .09], .04);
      if (z !== upper) prop.box('matte', '#6d5b49', [x, W * .16, z + .19], [d + .02, W * .5, .05], .02);
    }
    for (let i = 0; i < 3; i++) prop.rod('metal', frame, [x + side * (d / 2 + .06), W / 2 - .5 + i * .001, .55 + i * .34],
      [x + side * (d / 2 + .06), W / 2 - .1, .55 + i * .34], .018);
  }
  prop.box('matte', '#5d7a3c', [-half / 2, -W * .34, upper + .23], [.34, .5, .07], .035, .25);
};

/** An open parts rack: slatted steel shelves with tyres, oil tins and cartons showing between the slats. */
export const partsRack: Builder = (prop, { L, W, H }) => {
  const x = L / 2 - .04, y = W / 2 - .04, frame = '#8a4b26';
  for (const sx of [-x, 0, x]) for (const sy of [-y, y]) prop.box('metal', frame, [sx, sy, H / 2], [.07, .07, H], .012);
  const levels = [.22, H * .5, H - .34];
  levels.forEach((z, level) => {
    for (const sx of [-x, x]) prop.box('metal', frame, [sx, 0, z], [.07, W - .05, .06], .01);
    for (const sy of [-y, y]) prop.box('metal', frame, [0, sy, z], [L - .05, .06, .05], .01);
    for (let i = 0; i < 4; i++) prop.box('wood', '#b08a56', [-L * .375 + i * L * .25, 0, z + .03], [L * .09, W - .08, .025], .004);
    const n = Math.floor(W / .55);
    for (let i = 0; i < n; i++) for (const sx of [-L * .25, L * .25]) {
      const at = -W / 2 + (i + .5) * W / n, pick = Math.floor(noise(i, level, sx + 3) * 4), room = level === 2 ? .3 : H * .2;
      if (pick === 0) {
        prop.tube('rubber', RUBBER, Array.from({ length: 12 }, (_, k) => [sx + Math.cos(k / 12 * Math.PI * 2) * .17,
          at + Math.sin(k / 12 * Math.PI * 2) * .17, z + .13] as [number, number, number]), .08, .06, 7, true);
      } else if (pick === 1) {
        for (const d of [-.1, .1]) prop.lathe('metal', d > 0 ? '#b7372a' : '#2f6ea3', [sx + d * .3, at + d, z + .045],
          [[0, 0], [.085, 0], [.085, Math.min(.22, room)], [.03, Math.min(.25, room + .03)], [0, Math.min(.25, room + .03)]], 10);
      } else {
        prop.box('matte', pick === 2 ? '#2f4a75' : '#b9883f', [sx, at, z + .04 + Math.min(.24, room) / 2],
          [L * .32, W / n * .66, Math.min(.24, room)], .02, noise(i, level, 9) * .3 - .15);
      }
    }
  });
};

/** A round card table: timber rim, green felt, dealt cards, stacks of chips and two glasses. */
export const cardTable: Builder = (prop, { L, W, H }) => {
  const top = Math.min(.78, H - .14), rx = L / 2 - .02, ry = W / 2 - .02;
  const ring = (k: number): [number, number][] => Array.from({ length: 24 }, (_, i) =>
    [Math.cos(i / 24 * Math.PI * 2) * rx * k, Math.sin(i / 24 * Math.PI * 2) * ry * k]);
  prop.lathe('wood', '#4a2b18', [0, 0, 0], [[0, 0], [Math.min(rx, ry) * .6, 0], [.08, .08], [.06, top - .08], [0, top - .08]], 14);
  prop.slab('wood', '#6b4023', ring(1), top - .08, top, .022);
  prop.slab('matte', '#1f6b45', ring(.84), top - .002, top + .012, .003);
  for (let i = 0; i < 9; i++) {
    const a = i * .7;
    prop.box('paint', '#f4f1e8', [Math.cos(a) * rx * .52, Math.sin(a) * ry * .52, top + .016], [.13, .09, .006], .001, a);
  }
  ['#c0392b', '#2e6fb7', '#e8e4da', '#1f1f22'].forEach((color, i) => {
    prop.lathe('paint', color, [(i % 2 - .5) * .24, (Math.floor(i / 2) - .5) * .2, top + .012],
      [[0, 0], [.045, 0], [.045, .04 + i * .012], [0, .04 + i * .012]], 12);
  });
  for (const side of [-1, 1]) prop.lathe('glass', '#c7a262', [side * rx * .2, side * ry * .66, top + .012], [[0, 0], [.035, 0], [.045, .12], [0, .12]], 10);
};

/** A dartboard in its cabinet with both doors open. Wall item: back at -X, `H` is its centre. */
export const dartboard: Builder = (prop, { L, W, H }) => {
  const r = Math.min(.28, W * .26), back = -L / 2;
  prop.box('wood', '#3b2314', [back + .02, 0, H], [.04, r * 2.4, r * 2.4], .012);
  for (const side of [-1, 1]) {
    prop.box('wood', '#5a371f', [back + .02, side * (r * 1.2 + r * .55), H], [.035, r * 1.05, r * 2.4], .01);
    prop.box('matte', '#22332a', [back + .04, side * (r * 1.75), H], [.012, r * .85, r * 2.1], .003);
  }
  [['#17181b', 1], ['#b9352a', .92], ['#e7dcc0', .82], ['#17181b', .58], ['#2f7a45', .48], ['#e7dcc0', .38], ['#2f7a45', .14],
    ['#b9352a', .07]].forEach(([color, k], i) => {
    prop.rod('matte', color as string, [back + .04, 0, H], [back + .05 + i * .004, 0, H], r * (k as number), r * (k as number), 20);
  });
  prop.rod('metal', CHROME, [back + .08, r * .3, H + r * .2], [back + .15, r * .36, H + r * .24], .008, .004, 6);
};

/** Two green gas bottles lying in a cradle, long along X. */
export const gasTanks: Builder = (prop, { L, W, H }) => {
  const r = Math.min(W * .22, H * .42), end = L / 2 - r * .6;
  for (const side of [-1, 1]) {
    const y = side * W * .25;
    prop.rod('paint', '#55663a', [-end, y, r + .1], [end, y, r + .1], r, r, 18);
    for (const e of [-1, 1]) prop.rod('paint', '#44532e', [e * end, y, r + .1], [e * L / 2, y, r + .1], r, r * .5, 18);
    for (const x of [-end * .6, end * .6]) prop.rod('metal', STEEL, [x - .03, y, r + .1], [x + .03, y, r + .1], r * 1.04, r * 1.04, 18);
    prop.lathe('metal', '#b59a52', [L * .12, y, r * 2 + .08], [[0, 0], [.05, 0], [.035, .09], [.065, .1], [0, .12]], 10);
  }
  for (const x of [-L * .3, L * .3]) prop.box('metal', '#35393e', [x, 0, .06], [.12, W - .04, .12], .016);
};

/** Six warm lanterns in two rows on a low dark stand, long along W. */
export const lanternStand: Builder = (prop, { L, W, H }) => {
  const top = H - .28;
  prop.box('wood', '#3b2a20', [0, 0, top - .03], [L, W, .06], .014);
  for (const x of [-L * .36, L * .36]) for (const y of [-W * .42, W * .42]) prop.box('wood', '#2c1f17', [x, y, (top - .06) / 2], [.07, .07, top - .06], .012);
  for (const x of [-L * .22, L * .22]) for (let i = 0; i < 3; i++) {
    const y = -W * .3 + i * W * .3;
    prop.lathe('metal', '#3a3f44', [x, y, top], [[0, 0], [.1, 0], [.07, .04], [0, .04]], 10);
    prop.lathe('glow', '#ffe08a', [x, y, top + .04], [[0, 0], [.075, .02], [.09, .1], [.055, .18], [0, .19]], 12);
    prop.lathe('metal', '#3a3f44', [x, y, top + .22], [[.08, 0], [.03, .045], [0, .06]], 10);
  }
};

/** The red bedroom's bed: the rustic frame with a tan striped quilt, as the sheet draws it. */
export const quiltBed: Builder = (prop, size) => {
  bed(prop, { ...size, variant: 1 });
  const swap: Record<string, string> = { '#3f6247': '#c8a268', '#9a3a30': '#8a5a34', '#cbb079': '#efe0bb' };
  for (const piece of [...prop.parts, ...prop.instances]) piece.color = swap[piece.color] ?? piece.color;
};
