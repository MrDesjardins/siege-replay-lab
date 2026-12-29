/**
 * The roadhouse's showpieces: the hung shark, the mechanical bull and the reptile tanks.
 * Local frame: +X front, +Y left, +Z up, origin on the floor at the centre of the traced footprint.
 */
import * as THREE from 'three';
import { noise, type Builder } from '../../props/kit.ts';

const SHARK = '#7f8b90', SHARK_DARK = '#59666d', BELLY = '#e4e2da', MOUTH = '#7c2f33', TOOTH = '#f2efe4',
  STEEL = '#3b3f44', HIDE = '#7a4a2c', HIDE_DARK = '#3a2418', CREAM = '#e8dcc2', MAT = '#2c5a8c', MAT_RIM = '#b33a2e',
  OAK = '#5f3b22', SAND = '#c2a26b', LEAF = '#4c7a38';

/** An elliptical ring across the body at station `x`. */
function ring(x: number, half: number, rise: number, mid: number, steps = 16) {
  return Array.from({ length: steps }, (_, i) => {
    const a = i / steps * Math.PI * 2;
    return new THREE.Vector3(x, Math.cos(a) * half, mid + Math.sin(a) * rise);
  });
}

/**
 * A great white hung nose first over the stair: torpedo body, pale belly, tall dorsal fin,
 * swept pectorals, crescent tail and two hanging cables. `H` is the top of the cables.
 */
export const shark: Builder = (prop, { L, W, H }) => {
  const mid = H * .55, girth = Math.min(.62, W * .2), at = (t: number) => -L / 2 + L * t;
  // [station along tail-to-nose, half width, half height, lift]
  const body: [number, number, number, number][] = [
    [.06, .09, .1, .04], [.16, .2, .24, .02], [.3, .52, .58, 0], [.46, .86, .94, 0], [.62, 1, 1, 0], [.76, .9, .88, .01],
    [.88, .66, .62, .03], [.96, .36, .32, .06], [1, .06, .06, .08],
  ];
  prop.loft('paint', SHARK, body.map(([t, w, h, lift]) => ring(at(t), girth * w, girth * h, mid + lift)));
  prop.loft('paint', BELLY, body.slice(2, 8).map(([t, w, h, lift]) =>
    ring(at(t), girth * w * .93, girth * h * .62, mid + lift - girth * h * .46, 12)));
  // Back stripe so the top view reads as a fish and not a torpedo.
  prop.loft('paint', SHARK_DARK, body.slice(1, 8).map(([t, w, h, lift]) =>
    ring(at(t), girth * w * .46, girth * h * .25, mid + lift + girth * h * .8, 10)));
  // Dorsal fin, pectorals and the tail crescent.
  prop.side('paint', SHARK_DARK, [[at(.5), mid + girth * .8], [at(.53), mid + girth * 1.9], [at(.66), mid + girth * .85]], .07, .025);
  prop.side('paint', SHARK_DARK, [[at(.2), mid + girth * .18], [at(.23), mid + girth * .66], [at(.29), mid + girth * .3]], .04, .012);
  for (const side of [-1, 1]) {
    prop.slab('paint', SHARK, [[at(.7), side * girth * .75], [at(.51), side * W * .47], [at(.56), side * W * .48],
      [at(.6), side * girth * .8]], mid - girth * .5, mid - girth * .34, .02);
    prop.slab('paint', SHARK_DARK, [[at(.3), side * girth * .4], [at(.23), side * girth * 1.15], [at(.34), side * girth * .45]],
      mid - girth * .35, mid - girth * .25, .012);
  }
  prop.side('paint', SHARK_DARK, [[at(.09), mid], [at(0), mid + girth * 1.7], [at(.035), mid + girth * 1.75],
    [at(.14), mid + girth * .1]], .08, .025);
  prop.side('paint', SHARK_DARK, [[at(.08), mid + girth * .05], [at(.14), mid - girth * .05], [at(.02), mid - girth * 1.05]], .08, .025);
  // Gills, eyes and the open jaw.
  for (const side of [-1, 1]) {
    for (let i = 0; i < 4; i++) {
      const t = .735 - i * .022, half = girth * .92;
      prop.tube('matte', HIDE_DARK, [[at(t), side * half * 1.0, mid + girth * .2], [at(t - .006), side * half * 1.02, mid - girth * .05],
        [at(t), side * half * .9, mid - girth * .3]], .018);
    }
    prop.lathe('matte', '#111214', [at(.89), side * girth * .62, mid + girth * .18], [[0, -.04], [.045, 0], [0, .045]], 10);
  }
  prop.loft('matte', MOUTH, [ring(at(.82), girth * .5, girth * .16, mid - girth * .5, 10),
    ring(at(.9), girth * .44, girth * .15, mid - girth * .42, 10), ring(at(.955), girth * .18, girth * .07, mid - girth * .28, 10)]);
  for (let i = -4; i <= 4; i++) {
    const y = i * girth * .1, x = at(.965 - Math.abs(i) * .017);
    prop.rod('paint', TOOTH, [x, y, mid - girth * .24], [x, y, mid - girth * .42], .026, .002, 5);
    prop.rod('paint', TOOTH, [x - .02, y, mid - girth * .66], [x - .02, y, mid - girth * .48], .024, .002, 5);
  }
  for (const t of [.34, .68]) {
    const top = mid + girth * (t > .5 ? .9 : .6);
    prop.tube('matte', STEEL, [[at(t), -girth * .55, top - .08], [at(t), 0, top + .16], [at(t), girth * .55, top - .08]], .02);
    prop.rod('metal', STEEL, [at(t), 0, top + .16], [at(t), 0, H], .014, .014, 6);
  }
};

/** A rodeo bull on its spring mount in a padded, oval ring. Length is the long axis of the ring. */
export const mechanicalBull: Builder = (prop, { L, W, H }) => {
  const r = W / 2, straight = Math.max(0, L / 2 - r);
  const oval = (inset: number): [number, number][] => {
    const out: [number, number][] = [];
    for (let i = 0; i <= 12; i++) {
      const a = -Math.PI / 2 + i / 12 * Math.PI;
      out.push([straight + Math.cos(a) * (r - inset), Math.sin(a) * (r - inset)]);
    }
    for (let i = 0; i <= 12; i++) {
      const a = Math.PI / 2 + i / 12 * Math.PI;
      out.push([-straight + Math.cos(a) * (r - inset), Math.sin(a) * (r - inset)]);
    }
    return out;
  };
  prop.slab('matte', MAT_RIM, oval(0), 0, .14, .04);
  prop.slab('matte', MAT, oval(.14), 0, .22, .05);
  const rim = oval(.09).map(([x, y]) => [x, y, .17] as [number, number, number]);
  prop.tube('matte', MAT_RIM, rim, .09, .1, 8, true);
  for (let i = -2; i <= 2; i++) prop.box('matte', '#224a76', [i * L * .14, 0, .222], [.035, W - .55, .006], .002);
  // Turntable, spring stem and saddle height.
  const back = H * .72;
  prop.lathe('metal', STEEL, [0, 0, .22], [[0, 0], [.46, 0], [.42, .07], [.14, .1], [.12, .1], [0, .1]], 18);
  prop.rod('metal', '#1d1f22', [0, 0, .3], [0, 0, back - .3], .13, .1, 10);
  for (let i = 0; i < 5; i++) {
    prop.lathe('metal', '#8b9096', [0, 0, .4 + i * (back - .75) / 5], [[.13, 0], [.19, .02], [.13, .04]], 14);
  }
  const s = Math.min(1.25, L / 4);
  prop.loft('matte', HIDE, [ring(-.86 * s, .14, .18, back + .02), ring(-.7 * s, .33, .31, back), ring(-.2 * s, .34, .3, back - .03),
    ring(.25 * s, .4, .38, back + .01), ring(.55 * s, .31, .32, back + .03), ring(.68 * s, .2, .22, back + .05)]);
  for (const [x, y, rr] of [[-.55, .2, .15], [.3, -.26, .18], [.02, .22, .1]] as const) {
    prop.lathe('matte', CREAM, [x * s, y, back + .2], [[0, -.02], [rr, .02], [rr * .7, .09], [0, .1]], 10);
  }
  // Saddle and grip.
  prop.box('matte', '#8a2f25', [-.1 * s, 0, back + .3], [.46, .46, .09], .04);
  prop.tube('matte', CREAM, [[.12 * s, -.14, back + .33], [.12 * s, 0, back + .48], [.12 * s, .14, back + .33]], .025);
  // Head, muzzle, ears, horns and tail.
  const hx = .9 * s, hz = back + .06;
  prop.loft('matte', HIDE_DARK, [ring(.66 * s, .19, .2, hz), ring(hx, .2, .18, hz - .03), ring(hx + .25, .11, .1, hz - .12)]);
  prop.box('matte', CREAM, [hx + .27, 0, hz - .12], [.07, .17, .13], .03);
  for (const side of [-1, 1]) {
    prop.tube('paint', CREAM, [[hx - .06, side * .14, hz + .12], [hx - .02, side * .36, hz + .17], [hx + .14, side * .4, hz + .33]], .035, .08);
    prop.lathe('matte', HIDE_DARK, [hx - .14, side * .24, hz + .06], [[0, 0], [.07, .02], [0, .04]], 8);
    prop.lathe('matte', '#0f0d0c', [hx + .14, side * .13, hz + .02], [[0, 0], [.03, .01], [0, .035]], 8);
  }
  prop.tube('matte', HIDE_DARK, [[-.84 * s, 0, back + .06], [-1.08 * s, 0, back - .04], [-1.14 * s, .05, back - .36]], .03, .12);
  prop.lathe('matte', HIDE_DARK, [-1.14 * s, .05, back - .46], [[0, 0], [.06, .05], [0, .13]], 8);
};

/**
 * A reptile tank on a timber base: sand, rocks, a branch, leaves and a coiled snake or a
 * lizard behind glass, with a warm heat lamp in the hood. The long side is W.
 */
export const terrarium: Builder = (prop, { L, W, H, variant }) => {
  const base = H * .42, tank = H - base - .1, d = L - .08, w = W - .08;
  prop.box('wood', OAK, [0, 0, base / 2], [L, W, base], .02);
  const doors = Math.max(2, Math.round(W / .7));
  for (let i = 0; i < doors; i++) {
    const y = -w / 2 + (i + .5) * w / doors;
    prop.box('wood', '#432a18', [L / 2, y, base * .48], [.02, w / doors - .08, base * .68], .006);
    prop.lathe('metal', '#c8a555', [L / 2 + .02, y, base * .5], [[0, 0], [.018, .01], [0, .03]], 8);
  }
  prop.box('matte', SAND, [0, 0, base + .03], [d, w, .06], .01);
  for (let i = 0; i < 6; i++) {
    const x = (noise(i, variant, 1) - .5) * d * .7, y = (noise(i, variant, 2) - .5) * w * .85;
    prop.lathe('matte', i % 2 ? '#8a6e52' : '#a3896a', [x, y, base + .05],
      [[0, 0], [.07 + noise(i, 3) * .07, .02], [.05, .09], [0, .11]], 7);
  }
  prop.tube('wood', '#7a5232', [[-d * .2, -w * .42, base + .1], [d * .05, -w * .15, base + tank * .45], [-d * .1, w * .12, base + tank * .3],
    [d * .15, w * .4, base + tank * .55]], .035, .15);
  if (variant % 2) {
    // A lizard basking on the sand.
    prop.loft('paint', '#8fbf4a', [ring(-.36, .025, .025, base + .11, 8), ring(0, .13, .08, base + .13, 8), ring(.24, .08, .06, base + .15, 8),
      ring(.42, .045, .035, base + .15, 8)]);
    for (const side of [-1, 1]) for (const x of [-.06, .13]) {
      prop.rod('matte', '#556b2c', [x, side * .06, base + .1], [x + .06, side * .17, base + .065], .016, .012, 5);
    }
  } else {
    const coil = Array.from({ length: 22 }, (_, i) => {
      const a = i * .72, r = .26 - i * .008;
      return [Math.cos(a) * Math.min(r, d * .36), w * .18 + Math.sin(a) * r, base + .09 + i * .005] as [number, number, number];
    });
    prop.tube('paint', '#e0b23c', coil, .055, .08, 6);
  }
  for (const [fx, fy] of [[-.3, -.4], [-.34, .36], [.26, -.3]] as const) {
    for (let i = 0; i < 5; i++) {
      const a = i * 1.26;
      prop.rod('matte', LEAF, [fx * d, fy * w, base + .06], [fx * d + Math.cos(a) * .11, fy * w + Math.sin(a) * .11,
        base + .24 + noise(i, fx) * .14], .022, .002, 5);
    }
  }
  for (const x of [-d / 2, d / 2]) for (const y of [-w / 2, w / 2]) {
    prop.box('metal', '#25282b', [x, y, base + tank / 2], [.035, .035, tank], .006);
  }
  for (const x of [-d / 2, d / 2]) prop.box('metal', '#25282b', [x, 0, base + tank], [.04, w + .04, .045], .008);
  for (const y of [-w / 2, w / 2]) prop.box('metal', '#25282b', [0, y, base + tank], [d, .04, .045], .008);
  // A narrow lamp hood along the back keeps the inside in view from above.
  prop.box('metal', '#2f3236', [-d * .36, 0, H - .045], [d * .2, w * .5, .09], .02);
  prop.box('glow', '#ffc46e', [-d * .36, 0, H - .095], [d * .12, w * .42, .012], .002);
  prop.box('glow', '#7fae6a', [-d / 2 + .02, 0, base + tank * .45], [.012, w - .1, tank * .7], .002);
};
