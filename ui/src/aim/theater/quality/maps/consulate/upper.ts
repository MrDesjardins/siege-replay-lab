/**
 * Office-floor models particular to Consulate. Local frame: +X front, +Y left, +Z up,
 * origin on the floor at the centre of the traced footprint.
 */
import type { Builder } from '../../props/kit.ts';

const WOOD = '#6a3a20', WOOD_DARK = '#3f2416', LEATHER = '#7d1f1d', BRASS = '#b9954f', PAPER = '#e9e5da', PLASTIC = '#d8d6cf';

/** A long conference table: rounded top along the longer side, two pedestals, blotters and water. */
export const boardTable: Builder = (prop, { L, W, H }) => {
  const long = Math.max(L, W), short = Math.min(L, W), alongY = W >= L;
  const at = (s: number, t: number, z: number): [number, number, number] => alongY ? [t, s, z] : [s, t, z];
  const top = Math.min(.76, H - .06), r = short / 2;
  const outline: [number, number][] = [];
  for (let i = 0; i <= 10; i++) {
    const a = -Math.PI / 2 + i / 10 * Math.PI;
    outline.push([long / 2 - r + Math.cos(a) * r, Math.sin(a) * r]);
  }
  for (let i = 0; i <= 10; i++) {
    const a = Math.PI / 2 + i / 10 * Math.PI;
    outline.push([-long / 2 + r + Math.cos(a) * r, Math.sin(a) * r]);
  }
  prop.slab('wood', WOOD, outline.map(([s, t]): [number, number] => alongY ? [-t, s] : [s, t]), top - .07, top, .015);
  for (const s of [-long * .28, long * .28]) {
    prop.box('wood', WOOD_DARK, at(s, 0, (top - .07) / 2 + .03), alongY ? [short * .45, .22, top - .13] : [.22, short * .45, top - .13], .02);
    prop.box('wood', WOOD_DARK, at(s, 0, .03), alongY ? [short * .7, .4, .06] : [.4, short * .7, .06], .012);
  }
  const places = Math.max(2, Math.floor(long / .8));
  for (let i = 0; i < places; i++) {
    const s = -long / 2 + (i + .5) * long / places;
    for (const side of [-1, 1]) {
      prop.box('matte', LEATHER, at(s, side * short * .25, top + .006), alongY ? [.26, .38, .01] : [.38, .26, .01], .002);
      prop.box('paint', PAPER, at(s, side * short * .25, top + .016), alongY ? [.2, .27, .008] : [.27, .2, .008], .001);
    }
    if (i % 2 === 0) prop.lathe('glass', '#cfe2e8', at(s, 0, top), [[0, 0], [.05, 0], [.055, Math.min(.2, H - top)], [0, Math.min(.2, H - top)]], 10);
  }
  prop.rod('metal', BRASS, at(-.18, 0, top + .025), at(.18, 0, top + .025), .025);
};

/** Office copier: pale body, paper drawers, scanner lid, control panel and an output tray. Front +X. */
export const copier: Builder = (prop, { L, W, H }) => {
  const body = H * .76;
  prop.box('matte', '#2b2d30', [0, 0, .04], [L * .9, W * .9, .08], .01);
  prop.box('paint', PLASTIC, [0, 0, body / 2 + .06], [L - .04, W, body - .12], .03);
  for (let i = 0; i < 3; i++) {
    prop.box('paint', '#c4c2bb', [L / 2 - .02, 0, .2 + i * body * .2], [.03, W - .08, body * .16], .006);
    prop.box('metal', '#55585c', [L / 2, 0, .2 + i * body * .2 + body * .05], [.02, W * .3, .025], .004);
  }
  prop.box('matte', '#3a3d42', [-.03, 0, body + .03], [L * .9, W * .92, .08], .015);
  prop.box('paint', PLASTIC, [-.08, 0, H - .05], [L * .74, W * .9, .1], .02);
  prop.box('matte', '#24262a', [L * .36, -W * .18, body + .09], [L * .2, W * .4, .05], .008);
  prop.box('glow', '#64c8ff', [L * .36, -W * .2, body + .118], [L * .1, W * .2, .006], .001);
  prop.box('paint', PAPER, [L * .12, W * .24, body + .08], [.3, .22, .02], .002);
};

/** A plain dressed stone pillar: plinth, shaft and capital, without the shared column's hazard marks. */
export const squarePillar: Builder = (prop, { L, W, H }) => {
  prop.box('matte', '#a59c8a', [0, 0, .09], [L, W, .18], .015);
  prop.box('matte', '#d3cbb8', [0, 0, H / 2], [L * .82, W * .82, H - .34], .02);
  prop.box('matte', '#bdb39d', [0, 0, H - .12], [L * .94, W * .94, .08], .012);
  prop.box('matte', '#a59c8a', [0, 0, H - .04], [L, W, .08], .012);
};
