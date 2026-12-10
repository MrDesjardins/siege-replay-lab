/**
 * Pure geometry for the target-paper silhouette and the dartboard head.
 *
 * Units are head-widths (0.25 m, `HEAD_WIDTH_M` in aim_engine.py). The plot
 * origin is the enemy's eye/head level under the engine's equal-eye-height
 * model, and the head is centred on it. The body is decorative: stance, lean
 * and the true eye offset are not in the replay data, so a crouched or leaning
 * target would sit elsewhere. Positive horizontal = right, positive vertical =
 * up, matching AimPlotPoint.
 */

/** Head half-width: one head-width across. */
export const HEAD_RX = 0.5;
/** Head half-height: slightly taller than wide. */
export const HEAD_RY = 0.6;
/** Depth of the decorative torso below the origin (~1 m at 0.25 m per unit). */
export const TORSO_DEPTH = 4;

const NECK_TOP = 0.55;
const NECK_BOTTOM = 0.9;
const NECK_HALF = 0.3;
const SHOULDER_HALF = 1.15;
const SHOULDER_DEPTH = 1.6;
const SHOULDER_CONTROL_HALF = SHOULDER_HALF - 0.1;
const SHOULDER_CONTROL_DEPTH = NECK_BOTTOM + 0.1;
const WAIST_HALF = 0.95;

export interface SilhouetteGeometry {
  scale: number;
  head: { cx: number; cy: number; rx: number; ry: number };
  headPath: string;
  bodyPath: string;
  /** Bottom edge of the decorative torso in svg px. */
  bodyBottom: number;
}

const fixed = (n: number) => Number(n.toFixed(2));

/** Head and torso outlines in svg px for an origin at (cx, cy) and `scale` px per head-width. */
export function silhouetteGeometry(cx: number, cy: number, scale: number): SilhouetteGeometry {
  const rx = HEAD_RX * scale;
  const ry = HEAD_RY * scale;
  const X = (u: number) => fixed(cx + u * scale);
  const Y = (d: number) => fixed(cy + d * scale); // d = depth below the origin
  const headPath = `M${fixed(cx - rx)} ${fixed(cy)}a${fixed(rx)} ${fixed(ry)} 0 1 0 ${fixed(2 * rx)} 0a${fixed(rx)} ${fixed(ry)} 0 1 0 ${fixed(-2 * rx)} 0`;
  const bodyPath = `M${X(-NECK_HALF)} ${Y(NECK_TOP)}L${X(-NECK_HALF)} ${Y(NECK_BOTTOM)}`
    + `Q${X(-SHOULDER_CONTROL_HALF)} ${Y(SHOULDER_CONTROL_DEPTH)} ${X(-SHOULDER_HALF)} ${Y(SHOULDER_DEPTH)}`
    + `L${X(-WAIST_HALF)} ${Y(TORSO_DEPTH)}L${X(WAIST_HALF)} ${Y(TORSO_DEPTH)}L${X(SHOULDER_HALF)} ${Y(SHOULDER_DEPTH)}`
    + `Q${X(SHOULDER_CONTROL_HALF)} ${Y(SHOULDER_CONTROL_DEPTH)} ${X(NECK_HALF)} ${Y(NECK_BOTTOM)}L${X(NECK_HALF)} ${Y(NECK_TOP)}Z`;
  return { scale, head: { cx, cy, rx, ry }, headPath, bodyPath, bodyBottom: Y(TORSO_DEPTH) };
}

/** Plot position in svg px of a signed head-width offset (right/up positive). */
export function plotPosition(cx: number, cy: number, scale: number, horizontal: number, vertical: number) {
  return { x: cx + horizontal * scale, y: cy - vertical * scale };
}

export type SilhouetteRegion = 'head' | 'body' | 'outside';

export function insideHead(horizontal: number, vertical: number): boolean {
  return (horizontal / HEAD_RX) ** 2 + (vertical / HEAD_RY) ** 2 <= 1;
}

function shoulderHalfWidth(depth: number): number {
  // Invert the monotonic depth of the SVG quadratic, then evaluate its width at the same parameter.
  const offset = depth - NECK_BOTTOM;
  const linear = 2 * (SHOULDER_CONTROL_DEPTH - NECK_BOTTOM);
  const quadratic = SHOULDER_DEPTH - NECK_BOTTOM - linear;
  const t = 2 * offset / (linear + Math.sqrt(linear ** 2 + 4 * quadratic * offset));
  return (1 - t) ** 2 * NECK_HALF + 2 * (1 - t) * t * SHOULDER_CONTROL_HALF + t ** 2 * SHOULDER_HALF;
}

/**
 * Where an offset falls on the decorative standing figure. This is a plot
 * location, not a hit location: no shot, impact or crosshair is decoded.
 */
export function silhouetteRegion(horizontal: number, vertical: number): SilhouetteRegion {
  if (insideHead(horizontal, vertical)) return 'head';
  const depth = -vertical;
  if (depth < NECK_TOP || depth > TORSO_DEPTH) return 'outside';
  let half: number;
  if (depth <= NECK_BOTTOM) half = NECK_HALF;
  else if (depth <= SHOULDER_DEPTH) half = shoulderHalfWidth(depth);
  else half = SHOULDER_HALF + (WAIST_HALF - SHOULDER_HALF) * ((depth - SHOULDER_DEPTH) / (TORSO_DEPTH - SHOULDER_DEPTH));
  return Math.abs(horizontal) <= half ? 'body' : 'outside';
}

export const REGION_TEXT: Record<SilhouetteRegion, string> = {
  head: 'inside the head outline',
  body: 'inside the torso outline',
  outside: 'outside the figure',
};
