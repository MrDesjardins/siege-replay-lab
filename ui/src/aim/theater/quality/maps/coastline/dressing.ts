/** Wall dressing for rooms whose floors the sheets show empty. Wall items: back at -X. */
import type { Builder } from '../../props/kit.ts';

/** Floor-length drapes on a brass rail; H is the rail height. */
export const curtain: Builder = (prop, { L, W, H, color }) => {
  const tone = color ?? '#6a2a3a', folds = Math.max(3, Math.round(W / .14)), pitch = (W - .06) / folds;
  const radius = Math.min(pitch * .62, L * .32);
  for (let i = 0; i < folds; i++) {
    const y = -W / 2 + .03 + pitch * (i + .5);
    prop.rod('matte', tone, [-L / 2 + radius + (i % 2) * .025, y, .03], [-L / 2 + radius + (i % 2) * .025, y, H - .03], radius * 1.05, radius * .85, 14);
  }
  prop.rod('metal', '#c79e4e', [-L / 2 + radius + .02, -W / 2, H], [-L / 2 + radius + .02, W / 2, H], .022);
};

/** Dark skirting board; H is its top. */
export const skirting: Builder = (prop, { L, W, H, color }) => {
  prop.box('wood', color ?? '#4a3226', [-L / 2 + .02, 0, H / 2], [.04, W, H], .008);
};
