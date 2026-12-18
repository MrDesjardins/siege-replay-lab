// Original line drawings in a 24 × 24 view box. Only the placement layouts
// in gadget_evidence.RULES (c003/e003) support a last-observed pin. A thrown
// trap can be stationary later, but its first point may be the thrower's hand.
type Icon = { path: string; placement?: boolean };
const icons = new Map<string, Icon>([
  ['Claymore?', { placement: true, path: 'M6 11Q12 9 18 11V16Q12 14 6 16ZM9 16L8 19M15 16L16 19M7 8L5 5M12 7V3M17 8L19 5' }],
  ['EDD?', { placement: true, path: 'M6 6V18M18 6V18M6 10H10V15H6M10 12H12M15 12H18' }],
  ['Volcán?', { placement: true, path: 'M12 4C13 9 6 10 7 15A5 5 0 0 0 17 14Q17 11 15 9L14 12Q15 7 12 4ZM10 18L12 14L14 18' }],
  ['Jammer?', { placement: true, path: 'M6 13H18V17H6ZM8 13V9M16 13V9M11 10L12 9L13 10M9 7Q12 4 15 7' }],
  ['Battery?', { placement: true, path: 'M6 8H18V17H6ZM8 8V6M16 8V6M8 12H10M13 12H16M14.5 10.5V13.5' }],
  ['ADS?', { placement: true, path: 'M5 12A7 7 0 1 0 19 12A7 7 0 1 0 5 12M12 4V8M12 16V20M4 12H8M16 12H20M12 12h.1' }],
  ['Banshee?', { placement: true, path: 'M9 12L12 7L15 12L12 17ZM7 9Q5 12 7 15M17 9Q19 12 17 15' }],
  ['SELMA?', { path: 'M8 5H16V19H8ZM8 10H16M8 14H16M5 9V15M19 9V15' }],
  ['Mag-NET?', { path: 'M4 11A8 4 0 1 0 20 11A8 4 0 1 0 4 11M4 11V13Q4 17 12 17T20 13V11M10 11H14' }],
  ['Kiba?', { path: 'M6 16L14 6L18 5L17 9L8 18ZM6 13L11 18M7 17L5 19' }],
  ['Razorbloom?', { path: 'M12 4L14 10L19 8L16 13L18 17L12 15L6 17L8 13L5 8L10 10ZM12 12h.1' }],
  ['Grzmot?', { path: 'M7 8L12 5L17 8V16L12 19L7 16ZM13 8L10 12H14L11 16' }],
  ['Gu?', { path: 'M5 14L7 8L9 14L12 5L15 14L17 8L19 14ZM8 17H16' }],
  ['Electroclaw?', { path: 'M14 4L9 12H14L10 20M6 8L4 12L6 16M18 8L20 12L18 16' }],
  ['Mine?', { path: 'M4 12Q12 2 20 12Q12 22 4 12ZM10 12A2 2 0 1 0 14 12A2 2 0 1 0 10 12' }],
  ['Gas?', { path: 'M6 10Q6 5 12 5T18 10L16 16L12 19L8 16ZM9 10H10M14 10H15M10 15L12 13L14 15' }],
  ['Frag?', { path: 'M6 13Q6 9 11 9T16 13Q16 19 11 19T6 13ZM10 9V5H15L19 11M11 9V18M6 14H16' }],
  ['Flash?', { path: 'M12 3L14 9L19 6L16 11L21 13L15 14L17 19L12 16L8 20L9 14L3 13L8 10L6 6L10 9Z' }],
  ['Smoke?', { path: 'M7 17A3.5 3.5 0 0 1 7 10A5 5 0 0 1 17 10A3.5 3.5 0 0 1 17 17ZM7 10Q9 10 10 12' }],
  ['Nitro?', { path: 'M5 8H19V17H5ZM10 11H8V14H10M13 11V13H16M15 11V15M9 8C8 4 14 4 13 8' }],
]);
const unknown: Icon = { path: 'M9 9A3 3 0 1 1 14 11L12 13V14M12 17h.1' };
export const gadgetIcon = (label: string) => icons.get(label) ?? unknown;
export const ICON_SIZE = 26;
export const ICON_INK = '#ffd166';
export const ICON_BG = '#101927';
export const HELD_OPACITY = .68;

type Box = { x: number; y: number; w: number; h: number };

/** Move the callout in screen pixels only. A leader stays on the observation. */
export function gadgetCallout(x: number, y: number, labelWidth: number, width: number, height: number, occupied: Box[]) {
  const r = ICON_SIZE / 2 + 2;
  const offsets = [[0,0], [0,-40], [0,40], [-40,0], [40,0], [-34,-34], [34,-34], [-34,34], [34,34]];
  for (const [dx,dy] of offsets) {
    const cx = x + dx, cy = y + dy;
    for (const side of [1,-1]) {
      const box = { x: cx - r - (side < 0 ? labelWidth : 0), y: cy - r, w: 2*r + labelWidth, h: 2*r };
      if (box.x < 0 || box.y < 0 || box.x + box.w > width || box.y + box.h > height) continue;
      if (occupied.some(o => box.x < o.x + o.w && box.x + box.w > o.x && box.y < o.y + o.h && box.y + box.h > o.y)) continue;
      return { cx, cy, side, box };
    }
  }
  // Dense clusters can exhaust the label positions. Retain the icon at its anchor.
  return { cx: x, cy: y, side: 0, box: { x: x-r, y: y-r, w: r*2, h: r*2 } };
}
const paths = new Map<string, Path2D>();

/** Shared by the replay canvas and the camera-facing 3D sprite textures. */
export function drawGadgetIcon(ctx: CanvasRenderingContext2D, label: string, x: number, y: number, held: boolean, size = ICON_SIZE) {
  const { path } = gadgetIcon(label);
  let glyph = paths.get(path);
  if (!glyph) {
    glyph = new Path2D(path);
    paths.set(path, glyph);
  }
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(size / 24, size / 24);
  ctx.translate(-12, -12);
  ctx.fillStyle = ICON_BG;
  ctx.strokeStyle = ICON_INK;
  ctx.lineWidth = 1.25;
  ctx.beginPath();
  ctx.arc(12, 12, 11, 0, Math.PI * 2);
  ctx.fill();
  ctx.setLineDash(held ? [3, 2] : []);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.lineWidth = 1.7;
  ctx.lineCap = ctx.lineJoin = 'round';
  ctx.stroke(glyph);
  ctx.restore();
}
