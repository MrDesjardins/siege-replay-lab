import * as THREE from 'three';
import { section, type Builder, type P3 } from '../../props/kit.ts';

const HULL = '#c3cacf', RAIL = '#5c656c', BOARD = '#a58c6a', INNER = '#7f878d', MOTOR = '#202328', TIMBER = '#6c4a2e';

/** Stations from transom (0) to bow tip (1): half beam, gunwale height, keel height. */
const LINES = [
  [0, .70, .50, .05], [.12, .77, .50, .02], [.3, .83, .49, 0], [.48, .85, .49, 0], [.64, .78, .51, .005],
  [.76, .65, .54, .02], [.85, .49, .57, .06], [.92, .31, .61, .15], [.97, .15, .66, .3], [1, .025, .70, .52],
];
const DRAUGHT = .29, SKIN = .042;
/** The traced footprint includes the outboard behind the transom. */
export const OUTBOARD = .4;

function at(u: number) {
  const i = Math.max(1, LINES.findIndex(line => line[0] >= u));
  const [a, b] = [LINES[i - 1], LINES[i]];
  const t = (u - a[0]) / (b[0] - a[0]);
  return [1, 2, 3].map(n => a[n] + (b[n] - a[n]) * t) as [number, number, number];
}

export const boat: Builder = (prop, { L, W }) => {
  const scale = W / 1.7;
  const hull = L - OUTBOARD;
  const x = (u: number) => -L / 2 + OUTBOARD + u * hull;
  const half = (u: number) => at(u)[0] * scale;
  const rings = LINES.map(([u]) => {
    const [, sheer, keel] = at(u);
    const b = half(u), depth = sheer - keel;
    const outer: [number, number][] = [[b, sheer], [b * .955, keel + depth * .46], [b * .68, keel + depth * .1], [0, keel]];
    const inner: [number, number][] = [[Math.max(0, b - SKIN), sheer], [Math.max(0, b * .955 - SKIN), keel + depth * .48 + SKIN * .3],
      [Math.max(0, b * .68 - SKIN), keel + depth * .1 + SKIN], [0, keel + SKIN]];
    const points = [
      ...outer, ...outer.slice(0, -1).reverse().map(([y, z]): [number, number] => [-y, z]),
      ...inner.slice(0, -1).map(([y, z]): [number, number] => [-y, z]), ...inner.slice().reverse(),
    ];
    return points.map(([y, z]) => new THREE.Vector3(x(u), y, z + DRAUGHT));
  });
  prop.loft('paint', HULL, rings);

  // Transom plate closes the stern.
  const [, stern, sternKeel] = at(0);
  const b = half(0);
  const plate: [number, number][] = [[-b, stern], [-b * .955, sternKeel + (stern - sternKeel) * .46], [-b * .68, sternKeel + .05],
    [0, sternKeel], [b * .68, sternKeel + .05], [b * .955, sternKeel + (stern - sternKeel) * .46], [b, stern]];
  prop.loft('paint', HULL, [0, .06].map(dx => plate.map(([y, z]) => new THREE.Vector3(x(0) + dx, y, z + DRAUGHT))));

  // Gunwale rails, spray chine and keel strip.
  for (const side of [-1, 1]) {
    const rail = LINES.map(([u]): P3 => [x(u), side * (half(u) - .012), at(u)[1] + DRAUGHT + .012]);
    prop.tube('metal', RAIL, rail, .034, .2, 6);
    prop.tube('metal', ALLOY_LINE, LINES.slice(0, -1).map(([u]): P3 => {
      const [, sheer, keel] = at(u);
      return [x(u), side * (half(u) * .962), keel + (sheer - keel) * .5 + DRAUGHT];
    }), .011, .2, 5);
  }
  prop.tube('metal', RAIL, [[x(0) + .02, -half(0), stern + DRAUGHT + .012], [x(0) + .02, half(0), stern + DRAUGHT + .012]], .034);
  prop.tube('metal', RAIL, LINES.map(([u]): P3 => [x(u), 0, at(u)[2] + DRAUGHT - .008]), .018, .1, 6);

  // Sole boards, ribs, stern bench and two thwarts.
  for (const y of [-.27, -.135, 0, .135, .27]) {
    prop.box('wood', '#6f5c45', [x(.41), y * scale, DRAUGHT + .11], [hull * .52, .115, .022], .006);
  }
  for (const u of [.24, .42, .6, .74]) {
    const [, sheer, keel] = at(u);
    const w = half(u) - SKIN - .012;
    const rib: P3[] = [[x(u), -w, sheer - .03], [x(u), -w * .92, keel + (sheer - keel) * .46], [x(u), -w * .66, keel + .11],
      [x(u), 0, keel + .07], [x(u), w * .66, keel + .11], [x(u), w * .92, keel + (sheer - keel) * .46], [x(u), w, sheer - .03]]
      .map(([px, py, pz]): P3 => [px, py, pz + DRAUGHT]);
    prop.tube('metal', INNER, rib, .016, .06, 6);
  }
  const span = (u: number) => (half(u) - SKIN) * 1.96;
  const sternDeck = [.015, .2];
  prop.slab('paint', '#d7dcde', [[x(sternDeck[0]), -span(sternDeck[0]) / 2], [x(sternDeck[1]), -span(sternDeck[1]) / 2],
    [x(sternDeck[1]), span(sternDeck[1]) / 2], [x(sternDeck[0]), span(sternDeck[0]) / 2]], DRAUGHT + .36, DRAUGHT + .42, .012);
  for (const u of [.41, .66]) {
    prop.box('wood', BOARD, [x(u), 0, DRAUGHT + .37], [.27, span(u), .05], .012);
    prop.box('paint', INNER, [x(u), 0, DRAUGHT + .23], [.06, .1, .23], .008);
  }
  prop.slab('paint', '#d7dcde', [[x(.86), -half(.86) + .03], [x(.995), 0], [x(.86), half(.86) - .03]], DRAUGHT + .50, DRAUGHT + .55, .01);
  prop.box('metal', RAIL, [x(.94), 0, DRAUGHT + .575], [.1, .03, .035], .01);
  prop.box('paint', '#9d2b25', [x(.11), .32 * scale, DRAUGHT + .48], [.3, .2, .12], .025);
  prop.box('matte', MOTOR, [x(.11), .32 * scale, DRAUGHT + .555], [.14, .03, .03], .008);
  prop.tube('matte', '#26282b', [[x(.08), -.4, DRAUGHT + .44], [x(.14), -.18, DRAUGHT + .44], [x(.1), -.05, DRAUGHT + .44]], .018, .06);

  // Outboard: powerhead, clamp, leg, gear case and propeller.
  const mx = x(0) - .19;
  prop.box('metal', RAIL, [x(0) - .03, 0, stern + DRAUGHT], [.13, .26, .17], .02);
  prop.loft('paint', MOTOR, [[-.19, .09, .86, 1.04], [-.12, .155, .81, 1.14], [.07, .16, .82, 1.15], [.15, .11, .87, 1.08]]
    .map(([dx, hw, z0, z1]) => section(mx + dx, hw, z0, z1, .75, 0, .7)));
  prop.box('paint', '#b8bec2', [mx - .02, 0, 1.0], [.26, .325, .025], .006);
  prop.box('metal', MOTOR, [mx - .02, 0, .56], [.11, .07, .52], .025);
  prop.box('metal', MOTOR, [mx - .01, 0, .325], [.24, .14, .025], .008);
  prop.rod('metal', MOTOR, [mx - .12, 0, .2], [mx + .11, 0, .2], .055, .04);
  prop.box('metal', MOTOR, [mx - .01, 0, .11], [.11, .02, .12], .006);
  for (let i = 0; i < 3; i++) {
    const a = i * Math.PI * 2 / 3;
    prop.box('metal', '#868c90', [mx - .15, Math.cos(a) * .075, .2 + Math.sin(a) * .075], [.02, .13, .06], .008, 0, 0, a);
  }
  prop.tube('metal', MOTOR, [[mx + .1, .05, .99], [x(0) + .12, .12, 1.0], [x(0) + .38, .19, .96]], .024, .08);
  prop.rod('rubber', '#121315', [x(0) + .3, .165, .975], [x(0) + .46, .215, .945], .033);

  // Two timber trestles with sloped bolsters under the hull.
  for (const u of [.2, .66]) {
    const w = half(u);
    prop.box('wood', TIMBER, [x(u), 0, .235], [.13, w * 1.5, .085], .012);
    for (const side of [-1, 1]) {
      prop.box('wood', TIMBER, [x(u), side * w * .55, .33], [.12, w * .42, .07], .012, 0, 0, side * .24);
      prop.rod('wood', TIMBER, [x(u) - .17, side * w * .74, .02], [x(u), side * w * .66, .22], .032);
      prop.rod('wood', TIMBER, [x(u) + .17, side * w * .74, .02], [x(u), side * w * .66, .22], .032);
      prop.box('wood', TIMBER, [x(u), side * w * .74, .024], [.44, .07, .048], .01);
    }
  }
};

const ALLOY_LINE = '#8f989f';
