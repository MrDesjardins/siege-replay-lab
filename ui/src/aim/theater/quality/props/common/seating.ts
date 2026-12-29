/** Chairs, sofas, benches and beds. The sitter faces +X; a bed's headboard is at -X. */
import { type Builder, type P3, type Prop } from '../kit.ts';
import { armchair as clubChair } from '../cellar.ts';
import { variantOf } from './spec.ts';
import { ALLOY, BLACK, BRASS, CHROME, DARK, OAK, OAK_DARK, PINE, STEEL, WALNUT, ball, bays, block, chip, clamp, counted,
  fit, mark, reuse, soft, stick } from './util.ts';

export const chair: Builder = (prop, { L, W, H, variant }) => {
  const v = variantOf('chair', variant);
  const d = Math.min(L, .58), w = Math.min(W, .56), seat = Math.min(.47, H * .52);
  const x = -d / 2, back = x + .03;
  if (v === 0) {
    for (const s of [-1, 1]) {
      prop.rod('wood', OAK_DARK, [back, s * (w / 2 - .03), 0], [back, s * (w / 2 - .03), H - .02], .022, .02, 8);
      prop.rod('wood', OAK_DARK, [d / 2 - .04, s * (w / 2 - .04), 0], [d / 2 - .04, s * (w / 2 - .04), seat - .03], .018, .024, 8);
      stick(prop, 'wood', OAK_DARK, [back, s * (w / 2 - .03), .16], [d / 2 - .04, s * (w / 2 - .04), .16], .012);
    }
    stick(prop, 'wood', OAK_DARK, [d / 2 - .04, -w / 2 + .04, .22], [d / 2 - .04, w / 2 - .04, .22], .012);
    block(prop, 'wood', OAK, x + .01, d / 2, -w / 2, w / 2, seat - .035, seat, .014);
    soft(prop, '#8e4438', [.02, 0, seat + .012], [d - .1, w - .08, .028], .013, { detail: 0 });
    block(prop, 'wood', OAK, back - .02, back + .018, -w / 2 + .03, w / 2 - .03, H - .09, H, .016);
    for (const k of [.32, .6]) block(prop, 'wood', OAK, back - .012, back + .012, -w / 2 + .05, w / 2 - .05, seat + (H - seat) * k - .025, seat + (H - seat) * k + .025);
  } else if (v === 1) {
    const shell = '#3f6f93';
    soft(prop, shell, [.015, 0, seat - .016], [d - .05, w - .04, .032], .015, { finish: 'paint' });
    soft(prop, shell, [back + .015, 0, H - (H - seat) * .34], [.03, w - .08, (H - seat) * .66], .014, { finish: 'paint' });
    for (const s of [-1, 1]) {
      const y = s * (w / 2 - .05);
      prop.tube('metal', CHROME, [[d / 2 - .03, s * (w / 2 - .02), .012], [d / 2 - .09, y, seat - .04], [back + .06, y, seat - .04], [back, y, seat + .06], [back, y, H - .08]], .012, .05, 6);
      prop.tube('metal', CHROME, [[x + .015, s * (w / 2 - .02), .012], [back + .09, y, seat - .04]], .012, .02, 6);
      for (const px of [d / 2 - .03, x + .015]) chip(prop, 'rubber', BLACK, [px, s * (w / 2 - .02), .01], [.028, .028, .02]);
    }
  } else if (v === 2) {
    for (const sx of [-1, 1]) for (const s of [-1, 1]) {
      prop.rod('wood', WALNUT, [sx * (d / 2 - .03), s * (w / 2 - .035), 0], [sx * (d / 2 - .06), s * (w / 2 - .05), seat - .08], .016, .028, 8);
    }
    block(prop, 'wood', WALNUT, x + .02, d / 2 - .02, -w / 2 + .02, w / 2 - .02, seat - .11, seat - .055);
    soft(prop, '#5b3426', [.012, 0, seat - .03], [d - .04, w - .02, .065], .03, { puff: .012 });
    const h = H - seat - .02;
    soft(prop, '#5b3426', [x + .075, 0, H - h / 2 - .005], [.065, w - .08, h - .008], .03, { pitch: -.06 });
    for (const z of [.3, .62]) for (const y of [-.09, .09]) ball(prop, 'metal', BRASS, [x + .115 - z * h * .06, y, seat + h * z], .009);
  } else {
    for (const s of [-1, 1]) {
      const y = s * (w / 2 - .03);
      prop.tube('metal', STEEL, [[d / 2 - .02, y, .012], [back + .02, y, H - .02]], .013, .02, 6);
      prop.tube('metal', STEEL, [[x + .02, y, .012], [d / 2 - .08, y, seat - .02]], .013, .02, 6);
    }
    for (const [px, z] of [[d / 2 - .06, .1], [x + .09, .1]] as const) stick(prop, 'metal', STEEL, [px, -w / 2 + .03, z], [px, w / 2 - .03, z], .009);
    block(prop, 'paint', '#8b8f87', x + .09, d / 2 - .03, -w / 2 + .035, w / 2 - .035, seat - .02, seat, .008);
    const lean = (d - .07) * ((H - .09 - .012) / (H - .032));
    block(prop, 'paint', '#8b8f87', d / 2 - .02 - lean - .022, d / 2 - .02 - lean + .002, -w / 2 + .045, w / 2 - .045, H - .16, H, .008);
  }
};

export const stool: Builder = (prop, { L, W, H, variant }) => {
  const v = variantOf('stool', variant);
  const r = Math.min(L, W) / 2;
  if (v === 0) {
    prop.lathe('matte', '#7b2f2a', [0, 0, H - .09], [[0, 0], [r * .78, 0], [r * .86, .03], [r * .82, .07], [r * .55, .09], [0, .09]], 20);
    prop.lathe('metal', CHROME, [0, 0, H - .105], [[0, 0], [r * .8, 0], [r * .8, .018], [0, .018]], 20);
    prop.rod('metal', CHROME, [0, 0, .03], [0, 0, H - .09], .03, .03, 12);
    prop.lathe('metal', DARK, [0, 0, 0], [[0, 0], [r, 0], [r * .95, .02], [r * .2, .05], [0, .05]], 20);
    const z = Math.min(.28, H * .42), ring = r * .7;
    prop.tube('metal', CHROME, Array.from({ length: 12 }, (_, i): P3 => [Math.cos(i * Math.PI / 6) * ring, Math.sin(i * Math.PI / 6) * ring, z]), .011, .06, 6, true);
    for (let i = 0; i < 3; i++) stick(prop, 'metal', CHROME, [0, 0, z], [Math.cos(i * 2.09) * ring, Math.sin(i * 2.09) * ring, z], .009);
  } else if (v === 1) {
    prop.lathe('wood', OAK, [0, 0, H - .045], [[0, 0], [r * .82, 0], [r * .9, .012], [r * .9, .035], [r * .82, .045], [0, .04]], 20);
    for (let i = 0; i < 4; i++) {
      const a = i * Math.PI / 2 + Math.PI / 4, c = Math.cos(a), s = Math.sin(a);
      prop.rod('wood', OAK_DARK, [c * r * .9, s * r * .9, 0], [c * r * .55, s * r * .55, H - .045], .018, .024, 8);
      const n = a + Math.PI / 2, z = H * .32;
      stick(prop, 'wood', OAK_DARK, [c * r * .79, s * r * .79, z], [Math.cos(n) * r * .79, Math.sin(n) * r * .79, z], .011);
    }
  } else {
    prop.lathe('metal', ALLOY, [0, 0, H - .035], [[0, 0], [r * .88, 0], [r * .92, .025], [r * .84, .035], [r * .3, .022], [0, .022]], 18);
    for (let i = 0; i < 6; i++) chip(prop, 'matte', DARK, [Math.cos(i) * r * .5, Math.sin(i) * r * .5, H - .01], [.022, .022, .006]);
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
      prop.rod('metal', STEEL, [sx * r * .66, sy * r * .66, 0], [sx * r * .45, sy * r * .45, H - .035], .016, .016, 6);
    }
    const z = H * .34, q = r * .59;
    prop.tube('metal', STEEL, [[q, q, z], [-q, q, z], [-q, -q, z], [q, -q, z]], .012, .02, 6, true);
  }
};

export const officeChair: Builder = (prop, { L, W, H, variant }) => {
  const v = variantOf('officeChair', variant);
  const r = Math.min(L, W) / 2, w = Math.min(W, .72), d = Math.min(L, .7);
  const seat = Math.min(.5, H * .47);
  for (let i = 0; i < 5; i++) {
    const a = i * Math.PI * 2 / 5 + Math.PI / 5, c = Math.cos(a), s = Math.sin(a), out = r - .045;
    prop.rod('metal', v === 1 ? CHROME : DARK, [0, 0, .1], [c * out, s * out, .07], .028, .018, 8);
    prop.rod('rubber', BLACK, [c * out - s * .022, s * out + c * .022, .033], [c * out + s * .022, s * out - c * .022, .033], .033, .033, 10);
  }
  prop.lathe('metal', DARK, [0, 0, .07], [[0, 0], [.05, 0], [.04, .05], [0, .05]], 12);
  prop.rod('metal', CHROME, [0, 0, .1], [0, 0, seat - .1], .025, .025, 10);
  prop.rod('metal', DARK, [0, 0, seat - .17], [0, 0, seat - .1], .036, .036, 10);
  block(prop, 'metal', DARK, -.12, .12, -.1, .1, seat - .11, seat - .075);
  const cloth = v === 0 ? '#2b2f35' : v === 1 ? '#3a2118' : '#6f747b';
  const sd = d * .76, sw = w * .76, back = -d / 2 + .075;
  soft(prop, cloth, [.04, 0, seat - .035], [sd, sw, .085], .04, { puff: .018 });
  const h = H - seat - .1, mid = H - h / 2 - .006;
  prop.tube('metal', DARK, [[-.05, 0, seat - .09], [back - .03, 0, seat - .07], [back - .022, 0, seat + .2]], .026, .08, 8);
  if (v === 0) {
    // Mesh back: a frame with slats and a lumbar pad, open between them.
    const half = sw * .46;
    prop.tube('paint', DARK, [[back, -half, H - h], [back - .02, -half, H - .02], [back - .02, half, H - .02], [back, half, H - h]], .019, .08, 8, true);
    for (let i = 1; i < 11; i++) stick(prop, 'matte', '#41474f', [back - .006, -half, H - h + h * i / 11], [back - .006, half, H - h + h * i / 11], .006);
    for (let i = 1; i < 5; i++) stick(prop, 'matte', '#41474f', [back - .01, -half + half * 2 * i / 5, H - h], [back - .02, -half + half * 2 * i / 5, H - .03], .005);
    soft(prop, cloth, [back + .016, 0, H - h + h * .24], [.035, sw * .66, h * .2], .016);
  } else {
    soft(prop, cloth, [back + .012, 0, mid], [.085, sw * .94, h - .012], .042, { pitch: -.05 });
    soft(prop, v === 1 ? '#46281c' : '#7b8087', [back + .062, 0, mid - h * .13], [.04, sw * .66, h * .4], .019, { pitch: -.05 });
    if (v === 1) soft(prop, '#46281c', [back + .05, 0, H - h * .16], [.05, sw * .62, h * .2], .024, { pitch: -.05 });
  }
  if (v !== 2) {
    for (const s of [-1, 1]) {
      const y = s * (w / 2 - .045);
      prop.tube('metal', v === 1 ? CHROME : DARK, [[-.04, s * .1, seat - .09], [-.04, y, seat - .09], [-.02, y, seat + .17]], .018, .05, 6);
      soft(prop, v === 1 ? cloth : '#1b1d20', [.015, y, seat + .192], [sd * .56, .065, .038], .018);
    }
  }
};

/** Loose scatter cushion turned a little, standing against an arm. */
function pillow(prop: Prop, color: string, x: number, y: number, z: number, size: number, yaw: number) {
  soft(prop, color, [x, y, z], [.12, size, size * .82], .055, { yaw, pitch: -.3 });
}

export const sofa: Builder = (prop, { L, W, H, variant }) => {
  const v = variantOf('sofa', variant);
  const [body, cushion, accent] = [['#6c7077', '#7d8289', '#b98a3c'], ['#5a2f1c', '#6d3a22', '#8d5433'],
    ['#1f5257', '#28676c', '#c9b48a'], ['#7a2b25', '#8f352c', '#d3bd8f']][v];
  const front = L / 2, rear = -L / 2;
  const seat = Math.min(.45, H * .54), arm = clamp(W * .09, .13, .23), deep = clamp(L * .24, .17, .26);
  const armTop = v === 2 ? seat + .12 : Math.min(H - .08, seat + (v === 1 ? .28 : .21));
  const inner = W - arm * 2, n = counted(inner, v === 2 ? .8 : .68, 1, 5), lift = v === 2 || v === 3 ? .14 : .065;
  for (const x of [rear + .08, front - .09]) for (const y of [-W / 2 + .09, W / 2 - .09]) {
    prop.rod(v === 2 ? 'metal' : 'wood', v === 2 ? BRASS : WALNUT, [x, y, 0], [x, y, lift + .01], v === 2 ? .018 : .025, v === 2 ? .028 : .038, 8);
  }
  if (v === 3) {
    // Rustic timber frame carrying loose cushions.
    for (const s of [-1, 1]) {
      const y = s * (W / 2 - arm / 2);
      for (const x of [rear + .05, front - .05]) block(prop, 'wood', OAK_DARK, x - .045, x + .045, y - .045, y + .045, 0, armTop, .016);
      block(prop, 'wood', OAK, rear, front, y - arm / 2, y + arm / 2, armTop - .06, armTop, .02);
      for (let i = 1; i < 5; i++) stick(prop, 'wood', OAK_DARK, [rear + L * i / 5, y, lift], [rear + L * i / 5, y, armTop - .05], .014);
    }
    block(prop, 'wood', OAK_DARK, rear, front - .02, -W / 2 + .02, W / 2 - .02, lift, seat - .15, .014);
    for (let i = 0; i < 3; i++) block(prop, 'wood', OAK, rear + .01, rear + .05, -W / 2 + arm, W / 2 - arm, seat + i * (H - seat - .14) / 2, seat + i * (H - seat - .14) / 2 + .09);
  } else {
    soft(prop, body, [.0, 0, (lift + seat - .12) / 2], [L - .01, W - .02, seat - .12 - lift], .04);
    soft(prop, body, [rear + deep * .36, 0, (lift + H - .09) / 2], [deep * .72, W - arm, H - .09 - lift], .06);
    for (const s of [-1, 1]) {
      const y = s * (W / 2 - arm / 2);
      if (v === 1) {
        // Rolled arms with a brass-nailed scroll front.
        soft(prop, body, [0, y - s * arm * .12, (lift + armTop - arm * .4) / 2], [L - .02, arm * .76, armTop - arm * .4 - lift], .03);
        const radius = arm / 2;
        prop.rod('matte', cushion, [rear + .02, y, armTop - radius], [front - .025, y, armTop - radius], radius, radius, 18);
        prop.rod('matte', body, [front - .025, y, armTop - radius], [front - .005, y, armTop - radius], radius * .66, radius * .6, 16);
        for (let i = 0; i < 9; i++) {
          const a = i / 9 * Math.PI * 2;
          ball(prop, 'metal', BRASS, [front - .018, y + Math.cos(a) * radius * .82, armTop - radius + Math.sin(a) * radius * .82], .01);
        }
      } else {
        soft(prop, body, [0, y, (lift + armTop) / 2], [L - .005, arm, armTop - lift], v === 2 ? .045 : .07);
      }
    }
  }
  const thick = v === 3 ? .15 : .13;
  bays(n, inner).forEach(y => soft(prop, cushion, [(rear + deep + front) / 2 - .006, y, seat - thick / 2],
    [L - deep - .012, inner / n - .012, thick], .05, { puff: .02 }));
  const h = H - seat + .02, pitch = -.11;
  const tall = h - .032, cz = H - (tall * .994 + .17 * .11) / 2;
  const cx = rear + deep * .5 + .085;
  bays(n, inner).forEach(y => {
    const wide = inner / n - .014;
    if (v === 2) {
      // Vertical channel tufting.
      bays(counted(wide, .15, 2, 7), wide).forEach(dy => soft(prop, cushion, [cx, y + dy, cz], [.15, wide / counted(wide, .15, 2, 7) - .004, tall], .05, { pitch, detail: 0 }));
    } else soft(prop, cushion, [cx, y, cz], [.17, wide, tall], .075, { pitch });
    if (v === 1) {
      // Deep buttoning in a diamond.
      for (const [dy, dz] of [[-.28, .2], [0, .2], [.28, .2], [-.14, -.04], [.14, -.04]] as const) {
        ball(prop, 'matte', '#3c1d10', [cx + .085 * .99 - dz * tall * .11, y + dy * wide, cz + dz * tall], .016);
      }
    }
  });
  if (v === 3) {
    // Plaid stripes over the back cushions.
    bays(n, inner).forEach(y => {
      for (const dz of [-.12, .14]) chip(prop, 'matte', accent, [cx + .088 - dz * tall * .11, y, cz + dz * tall], [.008, inner / n - .09, .018], 0, pitch);
      chip(prop, 'matte', accent, [cx + .09, y + inner / n * .18, cz], [.008, .018, tall * .7], 0, pitch);
    });
  }
  const size = Math.min(.4, H - seat - .04, inner * .3);
  const py = inner / 2 - size * .42, px = rear + deep + .14;
  if (size > .2) {
    pillow(prop, accent, px, py, seat + size * .42, size, -.3);
    if (inner > 1) pillow(prop, v === 0 ? '#3d5563' : v === 1 ? '#7a6a4f' : v === 2 ? '#a5562f' : '#31493b', px, -py, seat + size * .42, size * .92, .3);
  }
};

export const armchair: Builder = (prop, { L, W, H, variant }) => {
  const v = variantOf('armchair', variant);
  if (v === 0) {
    const from = mark(prop);
    reuse(prop, clubChair, { L, W, H, variant: 0 });
    fit(prop, from, L, W, 0, H);
    for (let i = 0; i < 7; i++) ball(prop, 'metal', BRASS, [L / 2 - .045, -W / 2 + .2 + i * (W - .4) / 6, .3], .009);
    return;
  }
  const front = L / 2, rear = -L / 2, seat = Math.min(.45, H * .5);
  if (v === 1) {
    const cloth = '#3f5a45', trim = '#4b6a52', arm = clamp(W * .16, .1, .18), top = Math.min(H - .2, seat + .2);
    for (const x of [rear + .08, front - .09]) for (const y of [-W / 2 + .09, W / 2 - .09]) {
      prop.lathe('wood', WALNUT, [x, y, 0], [[0, 0], [.02, 0], [.028, .04], [.018, .08], [.038, .15], [0, .15]], 10);
    }
    soft(prop, cloth, [0, 0, (.14 + seat - .1) / 2], [L - .02, W - .04, seat - .24], .045);
    soft(prop, trim, [.09, 0, seat - .06], [L - .2, W - arm * 2 - .01, .12], .05, { puff: .022 });
    const h = H - .18;
    soft(prop, cloth, [rear + .14, 0, .17 + h / 2 - .006], [.18, W - arm - .06, h - .016], .08, { pitch: -.08 });
    soft(prop, trim, [rear + .235, 0, seat + (H - seat) * .46], [.07, W - arm * 2 - .06, (H - seat) * .74], .033, { pitch: -.08, puff: .01 });
    for (const s of [-1, 1]) {
      const y = s * (W / 2 - arm / 2);
      soft(prop, cloth, [0, y, (.15 + top - .07) / 2], [L - .08, arm * .7, top - .22], .035);
      prop.rod('matte', trim, [rear + .16, y, top - arm / 2], [front - .02, y, top - arm / 2], arm / 2, arm / 2, 14);
      ball(prop, 'metal', BRASS, [front - .012, y, top - arm / 2], .012);
      // Wing beside the head.
      soft(prop, cloth, [rear + .27, s * (W / 2 - arm * .7), seat + (H - seat) * .6], [.2, .075, (H - seat) * .62], .036, { yaw: s * -.12 });
    }
  } else {
    const mustard = '#b4842b', arm = .075;
    for (const s of [-1, 1]) {
      const y = s * (W / 2 - arm / 2);
      prop.tube('wood', OAK, [[front - .06, y, .024], [front - .12, y, seat + .17], [rear + .14, y, seat + .17], [rear + .03, y, .024]], .024, .07, 8);
      soft(prop, WALNUT, [-.02, y, seat + .2], [L * .72, arm, .03], .014, { finish: 'wood', detail: 0 });
    }
    block(prop, 'wood', OAK, rear + .1, front - .09, -W / 2 + arm * .6, W / 2 - arm * .6, seat - .19, seat - .135);
    soft(prop, mustard, [.055, 0, seat - .065], [L - .16, W - arm * 2 - .02, .14], .06, { puff: .02 });
    soft(prop, mustard, [rear + .17, 0, seat + (H - seat) / 2 - .01], [.14, W - arm * 2 - .04, H - seat - .05], .065, { pitch: -.18 });
    for (const y of [-.1, .1]) ball(prop, 'matte', '#8c6520', [rear + .235, y, seat + (H - seat) * .55], .015);
  }
};

export const bench: Builder = (prop, { L, W, H, variant }) => {
  const v = variantOf('bench', variant);
  const seat = Math.min(.46, H), rest = H >= .7;
  const d = Math.min(L, .55), rear = -d / 2, ends = counted(W, 1.2, 2, 5);
  const supports = Array.from({ length: ends }, (_, i) => -W / 2 + .07 + (W - .14) * i / (ends - 1));
  if (v === 0) {
    for (const y of supports) {
      prop.tube('metal', DARK, [[d / 2 - .04, y, .022], [d / 2 - .05, y, seat - .04], [rear + .06, y, seat - .04], [rear + .05, y, .022]], .022, .05, 8);
      if (rest) prop.tube('metal', DARK, [[rear + .08, y, seat - .05], [rear + .025, y, H - .03]], .022, .02, 8);
    }
    const slats = 4, pitch = d / slats;
    for (let i = 0; i < slats; i++) block(prop, 'wood', i % 2 ? '#8a5f39' : OAK, rear + i * pitch + .006, rear + (i + 1) * pitch - .006, -W / 2, W / 2, seat - .03, seat, .01);
    if (rest) for (let i = 0; i < 3; i++) {
      const z = seat + .09 + (H - seat - .14) * i / 2;
      block(prop, 'wood', OAK, rear, rear + .03, -W / 2, W / 2, z - .035, Math.min(H, z + .05), .01);
    }
  } else if (v === 1) {
    for (const y of supports) {
      prop.rod('metal', STEEL, [0, y, .02], [0, y, seat - .045], .028, .028, 10);
      block(prop, 'metal', DARK, -d * .4, d * .4, y - .04, y + .04, 0, .025);
      block(prop, 'metal', STEEL, -d * .38, d * .38, y - .03, y + .03, seat - .065, seat - .04);
    }
    for (let i = 0; i < 3; i++) block(prop, 'wood', PINE, rear + i * d / 3 + .008, rear + (i + 1) * d / 3 - .008, -W / 2, W / 2, seat - .04, seat, .012);
    if (rest) {
      for (const y of supports) prop.rod('metal', STEEL, [rear + .03, y, seat - .06], [rear + .03, y, H - .03], .016, .016, 8);
      for (const z of [H - .045, H - .16]) block(prop, 'wood', PINE, rear + .005, rear + .045, -W / 2, W / 2, z - .04, z + .045);
      for (let i = 0; i < counted(W, .3); i++) chip(prop, 'metal', CHROME, [rear + .06, -W / 2 + .2 + i * .3, H - .16], [.03, .012, .05]);
    }
  } else {
    for (const y of supports) for (const x of [rear + .05, d / 2 - .05]) prop.rod('wood', WALNUT, [x, y, 0], [x, y, seat - .14], .018, .028, 8);
    block(prop, 'wood', WALNUT, rear, d / 2, -W / 2, W / 2, seat - .16, seat - .09);
    const n = counted(W, .8, 1, 5);
    bays(n, W).forEach(y => {
      soft(prop, '#7d2f37', [0, y, seat - .05], [d - .01, W / n - .006, .1], .035, { puff: .016 });
      for (const x of [-d * .2, d * .2]) ball(prop, 'matte', '#541d24', [x, y, seat - .012], .012);
      if (rest) soft(prop, '#7d2f37', [rear + .045, y, (seat + .06 + H) / 2], [.08, W / n - .012, H - seat - .06], .035);
    });
    if (rest) for (const y of supports) block(prop, 'wood', WALNUT, rear, rear + .03, y - .03, y + .03, seat - .12, H - .1);
  }
};

export const bed: Builder = (prop, { L, W, H, variant }) => {
  let v = variantOf('bed', variant);
  // Without bunk height, variant 3 stays an olive army cot.
  const army = v === 3;
  if (v === 3 && H < 1.5) v = 2;
  const head = -L / 2, foot = L / 2;
  const top = Math.min(.58, H * .72);
  const pillows = W > 1.15 ? 2 : 1;
  const sheet = (x0: number, x1: number, width: number, z: number, thick: number, color: string, puff = .02) =>
    soft(prop, color, [(x0 + x1) / 2, 0, z - thick / 2], [x1 - x0, width, thick], thick * .45, { puff });
  const rest = (x: number, z: number, width: number, color = '#f1efe9') => bays(pillows, width).forEach((y, i) =>
    soft(prop, color, [x, y, z], [.36, width / pillows - .09, .13], .062, { puff: .045, pitch: .16, yaw: i ? .04 : -.03 }));
  if (v === 0) {
    block(prop, 'wood', WALNUT, head, head + .07, -W / 2, W / 2, 0, H, .02);
    for (let i = 0; i < counted(W, .55, 2, 4); i++) {
      const n = counted(W, .55, 2, 4);
      soft(prop, '#8d6f55', [head + .085, -W / 2 + W * (i + .5) / n, (top + H - .06) / 2 + .02], [.05, W / n - .05, H - .1 - top], .024);
    }
    for (const x of [head + .12, foot - .08]) for (const y of [-W / 2 + .08, W / 2 - .08]) block(prop, 'wood', WALNUT, x - .04, x + .04, y - .04, y + .04, 0, .09);
    block(prop, 'matte', '#3c3330', head + .07, foot - .015, -W / 2 + .025, W / 2 - .025, .08, top - .24, .02);
    soft(prop, '#e4e0d6', [(head + .09 + foot) / 2, 0, top - .17], [L - .11, W - .06, .18], .06);
    sheet(head + L * .3, foot - .005, W - .01, top + .02, .13, '#f0eee8', .025);
    soft(prop, '#dcd8cc', [head + L * .3 + .06, 0, top + .018], [.16, W - .004, .075], .035);
    sheet(foot - L * .3, foot - L * .1, W, top + .032, .06, '#8e2d2a', .006);
    for (const s of [-1, 1]) block(prop, 'matte', '#8e2d2a', foot - L * .3 + .02, foot - L * .1 - .02, s * (W / 2) - (s > 0 ? .012 : 0), s * (W / 2) + (s < 0 ? .012 : 0), top - .22, top - .02, .004);
    rest(head + .32, top + .03, W - .08);
    if (W > 1) bays(pillows, W - .2).forEach(y => soft(prop, '#a9844f', [head + .52, y, top + .05], [.14, .36, .12], .055, { puff: .035, pitch: .35 }));
  } else if (v === 1) {
    for (const s of [-1, 1]) {
      const y = s * (W / 2 - .045);
      prop.lathe('wood', OAK, [head + .05, y, 0], [[0, 0], [.045, 0], [.045, H - .06], [.028, H - .045], [.045, H - .025], [0, H]], 12);
      const low = Math.min(H - .15, top + .2);
      prop.lathe('wood', OAK, [foot - .05, y, 0], [[0, 0], [.045, 0], [.045, low - .06], [.028, low - .045], [.045, low - .025], [0, low]], 12);
      block(prop, 'wood', OAK_DARK, head + .05, foot - .05, y - .022, y + .022, .2, .34);
    }
    for (const [x, z] of [[head + .05, H - .12], [head + .05, top + .02], [foot - .05, Math.min(H - .22, top + .12)], [foot - .05, .26]] as const) {
      block(prop, 'wood', OAK, x - .025, x + .025, -W / 2 + .07, W / 2 - .07, z - .045, z + .045);
    }
    for (let i = 1, n = counted(W, .2, 4, 11); i < n; i++) {
      block(prop, 'wood', PINE, head + .038, head + .062, -W / 2 + .07 + (W - .14) * i / n - .032, -W / 2 + .07 + (W - .14) * i / n + .032, top + .05, H - .15);
    }
    soft(prop, '#e8e3d3', [0, 0, top - .12], [L - .18, W - .11, .17], .06);
    const x0 = head + L * .3, x1 = foot - .1;
    sheet(x0, x1, W - .07, top + .025, .09, '#3f6247', .02);
    for (const y of [-.3, -.08, .2, .34]) chip(prop, 'matte', y < 0 ? '#9a3a30' : '#cbb079', [(x0 + x1) / 2, y * W, top + .022], [x1 - x0 - .12, y === -.08 ? .045 : .02, .004]);
    for (const k of [.2, .46, .76]) chip(prop, 'matte', k < .5 ? '#9a3a30' : '#cbb079', [x0 + (x1 - x0) * k, 0, top + .024], [.025, W - .16, .004]);
    soft(prop, '#e8e3d3', [x0 + .05, 0, top + .012], [.13, W - .06, .06], .028);
    rest(head + .3, top + .028, W - .14);
  } else {
    const bunk = v === 3, radius = .022;
    const levels = bunk ? [.34, Math.max(1.0, H - .52)] : [Math.min(.42, H * .6)];
    const frame = army ? '#3f4a44' : '#575d63';
    for (const s of [-1, 1]) {
      const y = s * (W / 2 - radius - .004);
      for (const x of [head + radius, foot - radius]) {
        const tall = bunk ? H : x < 0 ? H : Math.min(H, levels[0] + .34);
        prop.rod('metal', frame, [x, y, 0], [x, y, tall - .012], radius, radius, 10);
        ball(prop, 'metal', ALLOY, [x, y, tall - radius], radius);
      }
    }
    levels.forEach((z, level) => {
      for (const s of [-1, 1]) block(prop, 'metal', frame, head + .03, foot - .03, s * (W / 2 - .02) - .02, s * (W / 2 - .02) + .02, z - .1, z - .045);
      for (const x of [head + radius, foot - radius]) {
        const tall = x < 0 && !bunk ? H - .03 : Math.min(H - .016, z + .28);
        for (const h of [tall, z - .07]) stick(prop, 'metal', frame, [x, -W / 2 + .03, h], [x, W / 2 - .03, h], .016);
        for (let i = 1, n = counted(W, .16, 4, 13); i < n; i++) stick(prop, 'metal', frame, [x, -W / 2 + .03 + (W - .06) * i / n, z - .07], [x, -W / 2 + .03 + (W - .06) * i / n, tall], .009);
      }
      soft(prop, '#c9c4b2', [0, 0, z + .01], [L - .1, W - .09, .11], .045);
      for (let i = 1; i < 8; i++) chip(prop, 'matte', '#7d8593', [0, -W / 2 + .045 + (W - .09) * i / 8, z + .066], [L - .2, .018, .004]);
      const x0 = head + L * (level ? .42 : .34);
      sheet(x0, foot - .06, W - .06, z + .1, .065, army ? '#5d6a45' : '#6b6f74', .012);
      soft(prop, '#dad6c9', [x0 + .05, 0, z + .085], [.12, W - .055, .05], .024);
      rest(head + .27, z + .1, W - .12, '#dcd9cf');
    });
    if (bunk) {
      const y = W / 2 - .022, x = foot - .42;
      for (const dx of [0, .3]) prop.rod('metal', ALLOY, [x + dx, y, 0], [x + dx, y, levels[1] + .2], .016, .016, 8);
      for (let z = .28; z < levels[1]; z += .27) stick(prop, 'metal', ALLOY, [x, y, z], [x + .3, y, z], .013);
      prop.tube('metal', frame, [[head + .3, y, levels[1]], [head + .3, y, levels[1] + .24], [x - .12, y, levels[1] + .24], [x - .12, y, levels[1]]], .016, .08, 8);
    }
  }
};
