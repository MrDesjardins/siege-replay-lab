import * as THREE from 'three';
import { chamferBox, creased, gradient, matrix, type Builder, type P3, type Prop } from './kit.ts';

const BODY = '#73787e', CREAM = '#e3dbc3', TRIM = '#222529', BLACK = '#101113', ALLOY = '#b4b9bd', GLASS = '#243540';

const AXLE = 1.45, WHEEL = .37, ARCH = .46;

/** A side silhouette swept across the car, pinched at the nose and tail in plan. */
function shell(prop: Prop, color: string, outline: [number, number][], width: number, k: number, bevel: number) {
  const geometry = prop.side('paint', color, outline, width, bevel);
  const position = geometry.getAttribute('position');
  for (let i = 0; i < position.count; i++) {
    const x = Math.abs(position.getX(i)) / k, z = position.getZ(i);
    const end = THREE.MathUtils.smoothstep(x, 1.7, 2.4);
    const sill = 1 - THREE.MathUtils.smoothstep(z, .38, .62);
    position.setY(i, position.getY(i) * (1 - .075 * end * end - .03 * sill));
  }
  prop.parts[prop.parts.length - 1].geometry = creased(geometry);
}

function arch(cx: number, from: number, to: number): [number, number][] {
  return Array.from({ length: 11 }, (_, i) => {
    const a = from + (to - from) * i / 10;
    return [cx + Math.cos(a) * ARCH, WHEEL + Math.sin(a) * ARCH];
  });
}

function wheel(prop: Prop, x: number, y: number, side: number) {
  const profile = [[.235, -.12], [.325, -.135], [.362, -.105], [.37, -.06], [.37, .06], [.362, .105], [.325, .135], [.235, .12]];
  const tyre = new THREE.LatheGeometry(profile.map(([r, h]) => new THREE.Vector2(r, h)), 28);
  tyre.translate(x, y, WHEEL);
  prop.add('rubber', '#17181a', creased(tyre));
  for (let i = 0; i < 24; i++) {
    const a = i / 24 * Math.PI * 2;
    prop.instance('car-tread', () => chamferBox([.035, .2, .022], .004), 'rubber', '#222326',
      matrix(x + Math.cos(a) * .366, y, WHEEL + Math.sin(a) * .366, 0, Math.PI / 2 - a));
  }
  prop.rod('matte', BLACK, [x, y - .11, WHEEL], [x, y + .11, WHEEL], .24, .24, 24);
  const face = y + side * .122;
  const rim = new THREE.TorusGeometry(.222, .022, 8, 28).rotateX(Math.PI / 2).translate(x, face, WHEEL);
  prop.add('metal', ALLOY, rim);
  for (let i = 0; i < 6; i++) {
    const a = i / 6 * Math.PI * 2;
    prop.box('metal', ALLOY, [x + Math.cos(a) * .11, face - side * .004, WHEEL + Math.sin(a) * .11], [.2, .022, .05], .008, 0, -a);
  }
  prop.rod('metal', ALLOY, [x, face - side * .02, WHEEL], [x, face + side * .028, WHEEL], .075, .05, 14);
}

export const car: Builder = (prop, { L, W, H }) => {
  const k = L / 4.79;
  const half = W / 2;
  const axle = AXLE * k;
  const low = Math.asin((.41 - WHEEL) / ARCH);
  const body: [number, number][] = [
    [-2.36 * k, .41], [-2.385 * k, .66], [-2.375 * k, 1.12], [.98 * k, 1.135], [2.2 * k, 1.02], [2.345 * k, .93], [2.385 * k, .6], [2.32 * k, .41],
    ...arch(axle, low, Math.PI - low), ...arch(-axle, low, Math.PI - low),
  ];
  shell(prop, BODY, body, W - .06, k, .13);
  // Dark wheel wells and underside keep daylight from showing through the arches.
  for (const x of [-axle, axle]) prop.box('matte', BLACK, [x, 0, .62], [.9, W - .62, .44], .02);
  prop.box('matte', BLACK, [0, 0, .42], [1.9 * k, W - .2, .12], .02);

  for (const x of [-axle, axle]) for (const side of [-1, 1]) {
    wheel(prop, x, side * (half - .14), side);
    const flare = arch(x, .12, Math.PI - .12).map(([px, pz]): P3 => [px, side * (half - .025), pz]);
    prop.tube('matte', TRIM, flare, .038, .02, 8);
  }

  // Raised bonnet with a centre swage; the gap around it reads as a shut line.
  const hood: [number, number][] = [[1.04 * k, 1.11], [1.04 * k, 1.165], [1.6 * k, 1.135], [2.2 * k, 1.055], [2.25 * k, 1.0]];
  shell(prop, BODY, hood, W - .26, k, .05);
  shell(prop, '#80858b', [[1.1 * k, 1.14], [1.1 * k, 1.19], [1.65 * k, 1.158], [2.1 * k, 1.09], [2.1 * k, 1.05]], W * .42, k, .022);
  prop.box('matte', BLACK, [1.02 * k, 0, 1.145], [.09, W - .22, .025], .006);
  for (const [y, reach] of [[-.34, .5], [.18, .42]] as const) {
    prop.tube('matte', BLACK, [[.99 * k, y, 1.17], [.78 * k, y + reach * .7, 1.34]], .011);
  }

  // Glasshouse: one dark volume with painted pillars standing proud of it.
  const belt = 1.125, top = H - .12;
  const ring = (x0: number, x1: number, y: number, z: number) => [
    new THREE.Vector3(x1, y - .1, z), new THREE.Vector3(x1 - .1, y, z), new THREE.Vector3(x0 + .08, y, z), new THREE.Vector3(x0, y - .08, z),
    new THREE.Vector3(x0, -y + .08, z), new THREE.Vector3(x0 + .08, -y, z), new THREE.Vector3(x1 - .1, -y, z), new THREE.Vector3(x1, -y + .1, z),
  ];
  const lowY = half - .075, highY = half - .19;
  gradient(prop.loft('glass', GLASS, [ring(-2.34 * k, .98 * k, lowY, belt), ring(-2.22 * k, .42 * k, highY, top)]), belt, top, '#1b2b35', '#7398ad');
  const pillar = (from: number, to: number, radius: number) => {
    for (const side of [-1, 1]) {
      prop.tube('paint', BODY, [[from * k, side * (lowY - .008), belt - .02], [to * k, side * (highY - .004), top]], radius, radius, 4);
    }
  };
  pillar(.94, .39, .046);
  pillar(-.28, -.32, .05);
  pillar(-1.34, -1.33, .055);
  pillar(-2.3, -2.19, .08);
  prop.tube('paint', BODY, [[.94 * k, -lowY + .06, belt], [.98 * k, 0, belt + .006], [.94 * k, lowY - .06, belt]], .03);
  prop.tube('paint', BODY, [[-2.33 * k, -lowY + .06, belt], [-2.34 * k, 0, belt], [-2.33 * k, lowY - .06, belt]], .045);
  for (const side of [-1, 1]) prop.tube('metal', ALLOY, [[.95 * k, side * (lowY + .006), belt + .012], [-2.3 * k, side * (lowY + .006), belt + .012]], .014);

  // Cream roof with a crown, rails and feet.
  const plan = (x0: number, x1: number, y: number, r: number): [number, number][] =>
    [[x0 + r, -y], [x1 - r, -y], [x1, -y + r], [x1, y - r], [x1 - r, y], [x0 + r, y], [x0, y - r], [x0, -y + r]];
  prop.slab('paint', CREAM, plan(-2.25 * k, .46 * k, highY + .035, .12), top - .01, H - .045, .065);
  prop.slab('paint', CREAM, plan(-2.1 * k, .28 * k, highY - .1, .16), H - .06, H, .025);
  for (const side of [-1, 1]) {
    const y = side * (highY - .03);
    prop.tube('metal', TRIM, [[.12 * k, y, H - .02], [.0, y, H + .055], [-1.85 * k, y, H + .055], [-1.98 * k, y, H - .02]], .024, .08);
    for (const x of [-.6, -1.3]) prop.box('metal', TRIM, [x * k, y, H + .012], [.07, .05, .07], .012);
  }

  // Nose: grille, lamps, bumper.
  const nose = 2.355 * k;
  prop.box('matte', BLACK, [nose, 0, .77], [.075, W * .46, .25], .012);
  for (let i = 0; i < 4; i++) prop.box('metal', ALLOY, [nose + .04, 0, .69 + i * .055], [.018, W * .43, .018], .004);
  for (const side of [-1, 1]) {
    prop.box('metal', ALLOY, [nose - .005, side * W * .335, .79], [.07, .29, .19], .025);
    prop.rod('glass', '#cfdfe6', [nose + .015, side * W * .345, .79], [nose + .047, side * W * .345, .79], .07, .062, 16);
    prop.box('paint', '#d98a2b', [nose - .06, side * (half - .1), .79], [.08, .06, .11], .015);
  }
  for (const end of [-1, 1]) {
    prop.side('matte', TRIM, [[end * 2.28 * k, .39], [end * 2.455 * k, .42], [end * 2.47 * k, .56], [end * 2.30 * k, .6]], W - .1, .055);
    prop.box('metal', ALLOY, [end * 2.465 * k, 0, .50], [.014, .42, .1], .004);
  }
  // Tail: lamps, gate seam and handle.
  const tail = -2.385 * k;
  for (const side of [-1, 1]) {
    prop.box('paint', '#a5241f', [tail + .015, side * (half - .17), .92], [.06, .12, .30], .02);
    prop.box('paint', '#d98a2b', [tail - .012, side * (half - .17), .83], [.015, .09, .07], .006);
  }
  prop.box('matte', BLACK, [tail + .006, 0, .88], [.018, W * .55, .4], .006);
  prop.box('paint', BODY, [tail - .004, 0, .9], [.022, W * .51, .34], .008);
  prop.box('metal', ALLOY, [tail - .026, 0, 1.0], [.028, .2, .035], .008);

  // Doors, handles, mirrors and side steps.
  for (const side of [-1, 1]) {
    const y = side * (half - .028);
    for (const x of [.93, -.3, -1.34]) prop.box('matte', BLACK, [x * k, y, .79], [.014, .012, x === -1.34 ? .5 : .66], .002);
    prop.box('matte', BLACK, [-.2 * k, y, .485], [2.2 * k, .012, .014], .002);
    for (const x of [-.12, -1.16]) prop.box('metal', ALLOY, [x * k, y + side * .012, .99], [.15, .028, .035], .01);
    prop.box('matte', TRIM, [-.02, side * (half - .02), .345], [1.75 * k, .2, .055], .018);
    prop.tube('matte', TRIM, [[.83 * k, side * (half - .08), 1.14], [.8 * k, side * (half + .07), 1.21]], .024);
    prop.box('paint', BODY, [.79 * k, side * (half + .1), 1.27], [.11, .15, .19], .04);
    prop.box('glass', '#8fa6b2', [.73 * k, side * (half + .1), 1.27], [.012, .12, .15], .004);
  }
  prop.rod('metal', ALLOY, [-1.75 * k, -half + .03, .93], [-1.75 * k, -half + .012, .93], .06, .06, 14);
};
