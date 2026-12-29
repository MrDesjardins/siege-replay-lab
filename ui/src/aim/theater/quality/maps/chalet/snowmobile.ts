import * as THREE from 'three';
import { chamferBox, matrix, section, type Builder, type P3, type Prop } from '../../props/kit.ts';

const WHITE = '#e6e8e8', DARK = '#202327', BLACK = '#141517', RED = '#b62a26', ALLOY = '#83888d', STEEL = '#45494e';

/** Belt path in (x, z): skid on the floor, up round the drive sprocket, back over the rear wheel. */
const BELT: [number, number][] = [
  [-1.12, .025], [-.62, .025], [-.3, .03], [-.12, .08], [.04, .17], [.08, .27], [.03, .36], [-.1, .385],
  [-.6, .36], [-1.12, .345], [-1.24, .30], [-1.29, .19], [-1.25, .08],
];

function track(prop: Prop, k: number) {
  const outer = BELT.map(([x, z]): [number, number] => [x * k, z]);
  const cx = -.6 * k, cz = .2;
  const inner = outer.map(([x, z]): [number, number] => [cx + (x - cx) * .9, cz + (z - cz) * .72]);
  prop.side('rubber', '#1d1e20', outer, .40, .008, 0, [inner]);
  // Tread lugs stand proud of the belt and read from the side and from above the tail.
  const path = new THREE.CatmullRomCurve3(outer.map(([x, z]) => new THREE.Vector3(x, 0, z)), true, 'catmullrom', .1);
  const count = Math.round(path.getLength() / .082);
  for (let i = 0; i < count; i++) {
    const at = path.getPointAt(i / count), t = path.getTangentAt(i / count);
    const out = new THREE.Vector3(t.z, 0, -t.x);
    if (out.dot(at.clone().sub(new THREE.Vector3(cx, 0, cz))) < 0) out.negate();
    const p = at.addScaledVector(out, .012);
    prop.instance('sled-lug', () => chamferBox([.03, .43, .03], .006), 'rubber', '#2a2c2f',
      matrix(p.x, p.y, Math.max(.016, p.z), 0, -Math.atan2(t.z, t.x)));
  }
  for (const side of [-1, 1]) {
    for (const [x, z, r] of [[-1.12, .18, .14], [-.82, .12, .085], [-.5, .12, .085], [-.04, .255, .105]] as const) {
      prop.rod('metal', STEEL, [x * k, side * .12, z], [x * k, side * .185, z], r, r, 14);
      prop.rod('metal', ALLOY, [x * k, side * .186, z], [x * k, side * .198, z], r * .35, r * .3, 10);
    }
    prop.tube('metal', ALLOY, [[-1.12 * k, side * .15, .12], [-.45 * k, side * .15, .07], [-.18 * k, side * .15, .14]], .014);
    prop.rod('metal', STEEL, [-.95 * k, side * .15, .09], [-.72 * k, side * .17, .36], .022);
    prop.rod('metal', STEEL, [-.35 * k, side * .15, .09], [-.5 * k, side * .17, .36], .022);
  }
}

function ski(prop: Prop, side: number, y: number) {
  // [x, underside z]: flat runner, then a tip curled well clear of the floor.
  const path: [number, number][] = [[.30, .07], [.40, .022], [.60, .004], [1.12, .004], [1.25, .025], [1.36, .075], [1.45, .155], [1.51, .25], [1.53, .31]];
  const widths = [.07, .14, .165, .165, .15, .13, .11, .085, .05];
  const rings = path.map(([x, z], i) => {
    const [ax, az] = path[Math.max(0, i - 1)], [bx, bz] = path[Math.min(path.length - 1, i + 1)];
    const length = Math.hypot(bx - ax, bz - az);
    const nx = -(bz - az) / length, nz = (bx - ax) / length;
    const w = widths[i] / 2;
    return ([[-w, 0], [w, 0], [w, .026], [w * .32, .03], [w * .18, .056], [-w * .18, .056], [-w * .32, .03], [-w, .026]] as const)
      .map(([across, up]) => new THREE.Vector3(x + nx * up, y + across, z + nz * up));
  });
  prop.loft('paint', '#2b2f34', rings);
  for (const edge of [-1, 1]) {
    prop.tube('metal', ALLOY, path.slice(1, 8).map(([x, z]): P3 => [x, y + edge * .062, z + .036]), .008);
  }
  // Grab loop over the curled tip.
  prop.tube('metal', RED, [[1.17, y, .06], [1.24, y, .2], [1.39, y, .31], [1.515, y, .29]], .017, .08);
  // Ski saddle and spindle.
  prop.box('metal', STEEL, [.93, y, .085], [.3, .075, .07], .02);
  prop.rod('metal', STEEL, [.94, y, .09], [.90, y - side * .02, .40], .038, .032);
}

function suspension(prop: Prop, side: number, y: number) {
  const hub: P3 = [.90, y - side * .02, .36], low: P3 = [.93, y - side * .01, .21];
  prop.tube('metal', STEEL, [[.62, side * .18, .34], low, [1.04, side * .14, .34]], .021, .02);
  prop.tube('metal', ALLOY, [[.56, side * .2, .52], hub, [.95, side * .15, .52]], .018, .02);
  const top: P3 = [.74, side * .2, .66], bottom: P3 = [.90, y - side * .1, .27];
  prop.rod('metal', ALLOY, top, bottom, .022);
  for (let i = 0; i < 6; i++) {
    const t = .24 + i * .1;
    const at = top.map((v, n) => v + (bottom[n] - v) * t) as P3;
    const next = top.map((v, n) => v + (bottom[n] - v) * (t + .035)) as P3;
    prop.rod('paint', RED, at, next, .048, .048, 10);
  }
  prop.tube('metal', STEEL, [[.66, side * .14, .7], [.86, y - side * .08, .45]], .012);
}

export const snowmobile: Builder = (prop, { L, W, H }) => {
  const k = L / 3.07;
  const skiY = W / 2 - .085;
  track(prop, k);
  for (const side of [-1, 1]) {
    ski(prop, side, side * skiY);
    suspension(prop, side, side * skiY);
  }

  // Tunnel over the belt: white side plates, dark deck, red flash.
  for (const side of [-1, 1]) {
    prop.side('paint', WHITE, [[-1.33, .34], [-1.24, .47], [-.02, .50], [.24, .42], [.16, .28], [-.2, .34], [-.6, .39], [-1.2, .385]], .035, .01, side * .235);
    prop.box('paint', RED, [-.74, side * .257, .43], [.62, .01, .045], .004, 0, -.02);
    prop.box('paint', RED, [-1.18, side * .257, .42], [.09, .01, .06], .004);
    // Running board with a kicked-up toe hold.
    prop.box('matte', BLACK, [-.08, side * .335, .215], [.98, .19, .03], .01);
    prop.tube('metal', ALLOY, [[-.58, side * .42, .24], [.34, side * .435, .24], [.52, side * .41, .31], [.62, side * .3, .50]], .019, .09);
    for (const x of [-.42, -.22, -.02, .18]) prop.box('metal', ALLOY, [x, side * .34, .237], [.035, .16, .018], .006);
    prop.rod('metal', STEEL, [-.4, side * .24, .37], [-.4, side * .39, .22], .018);
    prop.rod('metal', STEEL, [.2, side * .24, .36], [.24, side * .39, .22], .018);
  }
  prop.box('matte', DARK, [-.64, 0, .475], [1.3, .45, .05], .015);

  // Stepped saddle on a white seat base.
  const seatBase = [[-1.22, .18, .46, .55], [-1.05, .225, .46, .58], [-.5, .215, .47, .575], [.02, .2, .47, .58], [.2, .16, .48, .60]];
  prop.loft('paint', WHITE, seatBase.map(([x, hw, z0, z1]) => section(x * k, hw, z0, z1, .5)));
  const saddle = [[-1.14, .11, .56, .73], [-1.08, .165, .55, .82], [-.72, .17, .55, .815], [-.62, .14, .55, .715],
    [-.34, .13, .55, .70], [-.06, .145, .55, .745], [.10, .11, .56, .815]];
  prop.loft('matte', BLACK, saddle.map(([x, hw, z0, z1]) => section(x * k, hw, z0, z1, .85, 0, .72)));
  for (const x of [-.98, -.86]) prop.box('matte', '#3a3d41', [x * k, 0, .822], [.022, .24, .012], .004);

  // White tail cap, lamp, bumper loop and snow flap.
  prop.loft('paint', WHITE, [[-1.36, .17, .44, .54], [-1.24, .23, .43, .575], [-1.1, .215, .46, .57]]
    .map(([x, hw, z0, z1]) => section(x * k, hw, z0, z1, .6)));
  prop.box('glow', '#c4261f', [-1.365 * k, 0, .50], [.035, .17, .055], .012);
  for (const side of [-1, 1]) prop.box('paint', RED, [-1.22 * k, side * .13, .578], [.11, .045, .008], .003);
  prop.tube('metal', STEEL, [[-1.08 * k, -.26, .47], [-1.46 * k, -.25, .50], [-1.52 * k, 0, .50], [-1.46 * k, .25, .50], [-1.08 * k, .26, .47]], .025, .1);
  prop.box('rubber', BLACK, [-1.37 * k, 0, .27], [.028, .42, .34], .006, 0, .24);
  prop.box('matte', DARK, [-1.19 * k, 0, .60], [.2, .26, .075], .035);

  // Belly pan and the tapered cowl.
  prop.loft('matte', DARK, [[.12, .23, .22, .46], [.45, .29, .2, .46], [.86, .25, .22, .44], [1.08, .12, .28, .42]]
    .map(([x, hw, z0, z1]) => section(x * k, hw, z0, z1, .6)));
  const cowl = [[.20, .25, .40, .80], [.34, .345, .38, .87], [.56, .36, .38, .875], [.80, .32, .38, .775], [1.0, .23, .39, .665], [1.15, .10, .42, .55]];
  prop.loft('paint', WHITE, cowl.map(([x, hw, z0, z1]) => section(x * k, hw, z0, z1, .75, 0, .68)));
  prop.loft('paint', DARK, [[.54, .1, .86, .892], [.74, .125, .79, .832], [.95, .075, .68, .712]]
    .map(([x, hw, z0, z1]) => section(x * k, hw, z0, z1, .8)));
  for (const side of [-1, 1]) {
    prop.tube('paint', RED, [[.26 * k, side * .318, .63], [.56 * k, side * .358, .65], [.86 * k, side * .312, .595], [1.08 * k, side * .185, .525]], .016, .1);
    for (let i = 0; i < 4; i++) {
      prop.box('matte', BLACK, [(.44 + i * .085) * k, side * .347, .52], [.028, .028, .15], .006, side * -.02, -.5);
    }
    prop.box('glow', '#efe9c8', [1.115 * k, side * .075, .525], [.05, .09, .06], .016, side * -.45);
  }
  prop.box('matte', BLACK, [1.155 * k, 0, .46], [.04, .17, .05], .01);

  // Console between the saddle and the screen.
  prop.loft('paint', WHITE, [[.02, .12, .56, .80], [.16, .17, .55, .90], [.34, .2, .55, .92], [.46, .2, .55, .88]]
    .map(([x, hw, z0, z1]) => section(x * k, hw, z0, z1, .7, 0, .7)));
  prop.box('matte', BLACK, [.16 * k, 0, .905], [.14, .17, .05], .02);

  // Tilted wrap-around windscreen.
  const screen: THREE.Vector3[][] = [], lip: P3[] = [];
  for (let i = -6; i <= 6; i++) {
    const a = i / 6 * 1.22, bend = 1 - Math.cos(a);
    const low = new THREE.Vector3(.62 * k - bend * .24, Math.sin(a) * .29, .87 - bend * .05);
    const high = new THREE.Vector3(.40 * k - bend * .18, Math.sin(a) * .215, H + .02 - bend * .17);
    const thick = new THREE.Vector3(-.016, 0, 0);
    screen.push([low, high, high.clone().add(thick), low.clone().add(thick)]);
    lip.push([high.x - .006, high.y, high.z]);
  }
  prop.loft('glass', '#3d5564', screen);
  prop.tube('metal', ALLOY, lip, .012, .02);

  // Steering column and bars.
  prop.rod('metal', STEEL, [.30 * k, 0, .86], [.18 * k, 0, 1.03], .034);
  const bar: P3[] = [[.08, -.43, 1.005], [.13, -.24, 1.07], [.19, -.06, 1.055], [.19, .06, 1.055], [.13, .24, 1.07], [.08, .43, 1.005]];
  prop.tube('metal', STEEL, bar.map(([x, y, z]): P3 => [x * k, y, z]), .021, .05);
  prop.box('matte', BLACK, [.19 * k, 0, 1.065], [.075, .17, .055], .02);
  for (const side of [-1, 1]) {
    prop.rod('rubber', BLACK, [.08 * k, side * .435, 1.005], [.11 * k, side * .30, 1.045], .033);
    prop.rod('metal', ALLOY, [.15 * k, side * .27, 1.055], [.20 * k, side * .41, 1.02], .009);
    prop.box('paint', RED, [.135 * k, side * .265, 1.066], [.05, .05, .04], .012);
  }
};
