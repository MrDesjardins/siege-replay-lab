/**
 * Courtyard, washroom and ornament models particular to Coastline. Local frame: +X front,
 * +Y left, +Z up, origin on the floor at the centre of the traced footprint.
 */
import * as THREE from 'three';
import { matrix, noise, type Builder } from '../../props/kit.ts';

const PORCELAIN = '#f3f2ec', CHROME = '#cfd5da', OAK_DARK = '#4a2a18', BRASS = '#c79e4e', STONE = '#d9cfba';

/** One frond along +X: a drooping spine with leaflets, unit length, tip down. */
function frondGeometry() {
  const position: number[] = [];
  const spine = (t: number) => new THREE.Vector3(t, 0, .34 * Math.sin(t * 2.3) - .3 * t * t);
  const tri = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3) => {
    for (const p of [a, b, c, a, c, b]) position.push(p.x, p.y, p.z);
  };
  for (let i = 0; i < 9; i++) {
    const t = .08 + i * .1, a = spine(t), b = spine(t + .07);
    const span = .3 * Math.sin(Math.PI * (t * .85 + .12));
    for (const side of [-1, 1]) {
      const tip = spine(Math.min(1, t + .17)).add(new THREE.Vector3(0, side * span, -.05));
      tri(a, b, tip);
    }
    tri(a.clone().add(new THREE.Vector3(0, .012, 0)), a.clone().add(new THREE.Vector3(0, -.012, 0)), b);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.computeVertexNormals();
  return geometry;
}
const LEAF = ['#7d9a32', '#98ad3c', '#65872b', '#aebb4a'];

/**
 * Courtyard palm. The footprint is the planter; the crown, about 2 m in radius, spreads past it
 * at head height H as the sheet draws it.
 */
export const palm: Builder = (prop, { L, W, H, variant }) => {
  const r = Math.min(L, W) / 2;
  prop.lathe('matte', STONE, [0, 0, 0], [[0, 0], [r * .82, 0], [r, .42], [r * .9, .46], [r * .8, .4], [0, .4]], 14);
  prop.lathe('matte', '#4a3826', [0, 0, .38], [[0, 0], [r * .82, 0], [0, .05]], 14);
  const lean = variant % 2 ? .18 : -.14;
  for (let i = 0; i < 10; i++) {
    const t0 = i / 10, t1 = (i + 1) / 10, z0 = .4 + (H - .55) * t0, z1 = .4 + (H - .55) * t1;
    prop.rod('wood', i % 2 ? '#8a6a44' : '#76583a', [lean * t0 * t0, 0, z0], [lean * t1 * t1, 0, z1], .15 - t0 * .05, .13 - t0 * .045, 9);
  }
  const top = H - .15;
  prop.lathe('matte', '#6b7a2c', [lean, 0, top - .12], [[0, 0], [.17, .08], [.13, .24], [0, .3]], 10);
  for (let i = 0; i < 24; i++) {
    const yaw = i * 2.399 + variant, ring = i % 3, reach = 2.05 - ring * .38 + noise(i, variant) * .2;
    prop.instance('coastline-frond', frondGeometry, 'matte', LEAF[(i + ring + variant) % LEAF.length],
      matrix(lean, 0, top + ring * .09, yaw, -ring * .22, 0, [reach, reach * .95, reach * .62]));
  }
};

/** Toilet cubicle: timber sides, a half-open door at +X and the pan against -X. */
export const stall: Builder = (prop, { L, W, H }) => {
  const tone = '#7a5238';
  for (const side of [-1, 1]) {
    prop.box('wood', tone, [0, side * (W / 2 - .025), (H + .14) / 2], [L, .05, H - .14], .01);
    prop.box('metal', CHROME, [L / 2 - .05, side * (W / 2 - .025), .07], [.05, .05, .14], .006);
    prop.box('metal', CHROME, [0, side * (W / 2 - .025), H + .02], [L, .04, .03], .006);
  }
  prop.box('wood', tone, [-L / 2 + .03, 0, (H + .14) / 2], [.05, W - .1, H - .14], .01);
  const door = W - .16, yaw = .72, hinge = -W / 2 + .06;
  prop.box('wood', '#9a6c48', [L / 2 - .02 + Math.sin(yaw) * door / 2 - .04, hinge + Math.cos(yaw) * door / 2, (H + .14) / 2],
    [.045, door, H - .2], .01, -yaw);
  const x = -L / 2 + .12;
  prop.box('paint', PORCELAIN, [x + .06, 0, .58], [.18, .42, .36], .03);
  prop.lathe('paint', PORCELAIN, [x + .42, 0, 0], [[0, 0], [.11, 0], [.1, .2], [.2, .36], [.21, .41], [.17, .42], [.13, .34], [0, .3]], 18);
  prop.lathe('paint', '#d9d8d2', [x + .42, 0, .42], [[.13, 0], [.2, .006], [.19, .03], [.14, .028]], 18);
  prop.rod('matte', PORCELAIN, [x + .34, W / 2 - .12, .7], [x + .48, W / 2 - .12, .7], .065);
};

/** Low ledge: variant 0 pale stone, 1 timber bench, 2 rough rock. */
export const ledge: Builder = (prop, { L, W, H, variant }) => {
  if (variant === 2) {
    const alongY = W >= L, span = alongY ? W : L, deep = alongY ? L : W, n = Math.max(1, Math.round(span / .7));
    for (let i = 0; i < n; i++) {
      const u = -span / 2 + span * (i + .5) / n, h = H * (.65 + noise(i, 5) * .35);
      prop.box('matte', i % 2 ? '#b9b2a4' : '#a39b8e', alongY ? [0, u, h / 2] : [u, 0, h / 2],
        alongY ? [deep * (.75 + noise(i, 6) * .25), span / n + .03, h] : [span / n + .03, deep * (.75 + noise(i, 6) * .25), h], .16, (noise(i, 7) - .5) * .18);
    }
    return;
  }
  const body = variant === 1 ? '#8a5a34' : '#e8ddc8', cap = variant === 1 ? '#b07c48' : '#f7f0e0';
  prop.box(variant === 1 ? 'wood' : 'matte', body, [0, 0, (H - .06) / 2], [L - .08, W - .08, H - .06], .02);
  prop.box(variant === 1 ? 'wood' : 'matte', cap, [0, 0, H - .03], [L, W, .06], .018);
};

/** Terrestrial globe on a turned stand. */
export const globe: Builder = (prop, { L, W, H }) => {
  const r = Math.min(L, W) * .42;
  prop.lathe('wood', OAK_DARK, [0, 0, 0], [[0, 0], [r * 1.1, 0], [r, .04], [.03, .09], [.025, H - 2 * r - .06], [.05, H - 2 * r - .02], [0, H - 2 * r]], 14);
  const sphere = new THREE.SphereGeometry(r, 18, 12).translate(0, 0, H - r);
  prop.add('paint', '#2f7fa8', sphere);
  for (let i = 0; i < 7; i++) {
    const a = noise(i, 1) * 6.28, b = (noise(i, 2) - .5) * 2.2;
    const patch = new THREE.SphereGeometry(r * (.25 + noise(i, 3) * .18), 8, 6).scale(1, 1, .7)
      .translate(Math.cos(a) * Math.cos(b) * r * .8, Math.sin(a) * Math.cos(b) * r * .8, H - r + Math.sin(b) * r * .8);
    prop.add('paint', '#9fae5a', patch);
  }
  prop.tube('metal', BRASS, Array.from({ length: 13 }, (_, i): [number, number, number] => {
    const a = -Math.PI / 2 + i / 12 * Math.PI;
    return [0, Math.cos(a) * r * 1.12, H - r + Math.sin(a) * r * 1.12];
  }), .012, .05);
};
