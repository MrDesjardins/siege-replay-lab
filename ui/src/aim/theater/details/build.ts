import type { Vec2 } from '../../types';
import type { FurnitureProfile } from './types.ts';

export interface RailSegment { a: Vec2; b: Vec2 }

type OpeningSpan = RailSegment & { thickness?: number };
export const WINDOW_SILL = .85;
export const OPENING_HEAD = 2;

export interface FramePart {
  center: [number, number, number];
  size: [number, number, number];
  angle: number;
  color: string;
}

/** Trim hugs the outside of the clear opening. The sill projects beyond both faces. */
export function openingFrames(windows: OpeningSpan[], doors: OpeningSpan[], height: number,
  unknown: OpeningSpan[] = []): FramePart[] {
  const parts: FramePart[] = [];
  // `tint` marks an opening whose type the sheet does not say: no sill, no door colour.
  function frame({ a, b, thickness = .2 }: OpeningSpan, window: boolean, tint?: string) {
    const dx = b[0] - a[0], dy = b[1] - a[1];
    const length = Math.hypot(dx, dy);
    const bottom = window ? WINDOW_SILL : 0;
    const head = Math.min(OPENING_HEAD, height - .065);
    if (length < .2 || head - bottom < .2) return;
    const angle = Math.atan2(dy, dx);
    const depth = Math.max(.08, thickness) + .05;
    const trim = tint ?? (window ? '#88b7c8' : '#63c5aa');
    const width = .055;
    function box(along: number, z: number, span: number, deep: number, tall: number, color: string) {
      parts.push({
        center: [a[0] + dx * along / length, a[1] + dy * along / length, z],
        angle, size: [span, deep, tall], color,
      });
    }
    for (const along of [-width / 2, length + width / 2]) {
      box(along, (bottom + head) / 2, width, depth, head - bottom, trim);
    }
    box(length / 2, head + .03, length + 2 * width, depth, .06, trim);
    if (window) {
      box(length / 2, bottom - .04, length + .17, depth + .09, .085, '#b1d2dc');
      // A slim inlay identifies the window above the otherwise solid lintel.
      box(length / 2, height + .006, length, .055, .012, '#8acbdd');
    }
  }
  for (const span of windows) frame(span, true);
  for (const span of doors) frame(span, false);
  for (const span of unknown) frame(span, false, '#7fa6d6');
  return parts;
}

export interface RailPart {
  kind: 'cap' | 'post';
  a: Vec2;
  b: Vec2;
  z0: number;
  z1: number;
}

const key = ([x, y]: Vec2) => `${x.toFixed(3)},${y.toFixed(3)}`;

/** Open guard rail: a thin top cap plus spaced posts, with gaps between posts. */
export function railParts(segments: RailSegment[], zBase: number, heightM: number, postSpacingM = 1.2): RailPart[] {
  if (!(heightM > 0)) return [];
  const parts: RailPart[] = [];
  const posts = new Map<string, Vec2>();
  const addPost = (point: Vec2) => { posts.set(key(point), point); };
  for (const { a, b } of segments) {
    parts.push({ kind: 'cap', a, b, z0: zBase + Math.max(0, heightM - 0.07), z1: zBase + heightM });
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const steps = Math.max(1, Math.ceil(length / Math.max(0.2, postSpacingM)));
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      addPost([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
    }
  }
  for (const point of posts.values()) parts.push({ kind: 'post', a: point, b: point, z0: zBase, z1: zBase + heightM });
  return parts;
}

export interface FurniturePart {
  kind: 'body' | 'top' | 'leg' | 'trim';
  outline?: Vec2[];
  center?: Vec2;
  size?: Vec2;
  z0: number;
  z1: number;
}

export interface PropSurface {
  opacity: number;
  transparent: boolean;
  depthWrite: boolean;
  edgeOpacity: number;
}

/** Active-floor props are opaque and write depth; other floors stay quiet and see-through. */
export function propSurface(state: 'active' | 'below' | 'ghost' | 'hidden', seeThrough = false): PropSurface {
  if (state === 'active' && !seeThrough) return { opacity: 1, transparent: false, depthWrite: true, edgeOpacity: .9 };
  if (state === 'active') return { opacity: .2, transparent: true, depthWrite: false, edgeOpacity: .25 };
  if (state === 'below') return { opacity: .42, transparent: true, depthWrite: false, edgeOpacity: .5 };
  if (state === 'ghost') return { opacity: .18, transparent: true, depthWrite: false, edgeOpacity: .3 };
  return { opacity: 0, transparent: true, depthWrite: false, edgeOpacity: 0 };
}

export function outlineCenter(outline: Vec2[]): Vec2 {
  if (!outline.length) return [0, 0];
  let sx = 0, sy = 0;
  for (const [x, y] of outline) { sx += x; sy += y; }
  return [sx / outline.length, sy / outline.length];
}

function scaleOutline(outline: Vec2[], scale: number, center: Vec2): Vec2[] {
  return outline.map(([x, y]) => [center[0] + (x - center[0]) * scale, center[1] + (y - center[1]) * scale] as Vec2);
}

// Limit overhangs in metres along each local edge. Uniform scaling alone
// leaves the ends of long bars and narrow tables hanging far past their bases.
function inset(outline: Vec2[], amount: number, fraction: number, center: Vec2): Vec2[] {
  if (outline.length !== 4) return scaleOutline(outline, 1 - 2 * fraction, center);
  return outline.map(([x, y], i) => {
    let px = x, py = y;
    for (const offset of [1, 3]) {
      const [u, v] = outline[(i + offset) % 4];
      const t = Math.min(fraction, amount / Math.hypot(u - x, v - y));
      px += (u - x) * t;
      py += (v - y) * t;
    }
    return [px, py];
  });
}

function polygonArea(points: Vec2[]): number {
  let area = 0;
  for (let i = 0; i < points.length; i++) {
    const [x, y] = points[i], [u, v] = points[(i + 1) % points.length];
    area += x * v - u * y;
  }
  return area / 2;
}

// A frame under a tabletop reads as an apron; a solid slab reads as a thick top.
function apronParts(outline: Vec2[], center: Vec2, z0: number, z1: number): FurniturePart[] {
  const inner = inset(outline, .05, .2, center);
  if (outline.length !== 4) return [{ kind: 'trim', outline: inner, z0, z1 }];
  const bars: FurniturePart[] = [];
  for (let i = 0; i < 4; i++) {
    const bar: Vec2[] = [outline[i], outline[(i + 1) % 4], inner[(i + 1) % 4], inner[i]];
    if (Math.abs(polygonArea(bar)) > 1e-6) bars.push({ kind: 'trim', outline: bar, z0, z1 });
  }
  return bars.length ? bars : [{ kind: 'trim', outline: inner, z0, z1 }];
}

function legAnchors(outline: Vec2[], center: Vec2): Vec2[] {
  // A rotated rectangle can have the same extreme vertex in two quadrants.
  if (outline.length === 4) return inset(outline, .14, .12, center);
  const anchors: Vec2[] = [];
  for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) {
    let best = outline[0], bestScore = -Infinity;
    for (const point of outline) {
      const score = (point[0] - center[0]) * sx + (point[1] - center[1]) * sy;
      if (score > bestScore) { bestScore = score; best = point; }
    }
    if (!anchors.some((anchor: Vec2) => Math.hypot(anchor[0] - best[0], anchor[1] - best[1]) < 1e-6)) anchors.push(best);
  }
  return scaleOutline(anchors, .82, center);
}

function cushion(outline: Vec2[]): Vec2[] {
  if (outline.length !== 4) return outline;
  return outline.flatMap(([x, y], i) => [3, 1].map(offset => {
    const [u, v] = outline[(i + offset) % 4];
    const amount = Math.min(.14, .06 / Math.hypot(u - x, v - y));
    return [x + (u - x) * amount, y + (v - y) * amount] as Vec2;
  }));
}

// Divide long upholstered runs along their own axis, including rotated or
// tapered benches. The seams are styling inside the traced footprint.
function seatPads(outline: Vec2[]): Vec2[][] {
  if (outline.length !== 4) return [outline];
  const length = (a: Vec2, b: Vec2) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  const [a, b, c, d] = outline;
  const width = Math.min(length(a,b), length(d,c));
  const depth = Math.min(length(a,d), length(b,c));
  const long = Math.max(width, depth), short = Math.min(width, depth);
  if (long < 1.3 || short < .32 || long < 1.6 * short) return [cushion(outline)];
  const [left, right, farRight, farLeft] = width >= depth ? outline : [b,c,d,a];
  const count = Math.min(6, Math.round(long / .72));
  const lerp = (p: Vec2, q: Vec2, t: number): Vec2 =>
    [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t];
  return Array.from({ length: count }, (_, i) => {
    const lo = i / count + (i === 0 ? 0 : .009 / long);
    const hi = (i + 1) / count - (i === count - 1 ? 0 : .009 / long);
    return cushion([lerp(left,right,lo), lerp(left,right,hi), lerp(farLeft,farRight,hi), lerp(farLeft,farRight,lo)]);
  });
}

function grilles([a, b, , d]: Vec2[], [cols, rows]: Vec2, height: number): FurniturePart[] {
  const dx = (b[0] - a[0]) / cols, dy = (b[1] - a[1]) / cols;
  const ex = (d[0] - a[0]) / rows, ey = (d[1] - a[1]) / rows;
  const radius = .37 * Math.min(Math.hypot(dx, dy), Math.hypot(ex, ey));
  const parts: FurniturePart[] = [];
  for (let i = .5; i < cols; i++) for (let j = .5; j < rows; j++) {
    const x = a[0] + i * dx + j * ex, y = a[1] + i * dy + j * ey;
    const outline = Array.from({ length: 16 }, (_, k): Vec2 => {
      const angle = k * Math.PI / 8;
      return [x + radius * Math.cos(angle), y + radius * Math.sin(angle)];
    });
    parts.push({ kind: 'trim', outline, z0: height - .025, z1: height });
  }
  return parts;
}

/** Kitted parts for a traced fixture; z is relative to the floor slab. */
export function furnitureParts(profile: FurnitureProfile, outline: Vec2[], heightM: number, fanGrid?: Vec2): FurniturePart[] {
  if (!(heightM > 0) || outline.length < 3) return [];
  const center = outlineCenter(outline);
  const topThickness = Math.min(0.09, heightM * 0.3);
  const bodyTop = Math.max(0.02, heightM - topThickness);
  const parts: FurniturePart[] = [];
  if (profile === 'table') {
    const apron = Math.min(bodyTop * .25, .09);
    const legTop = Math.max(0.02, bodyTop - apron);
    for (const leg of legAnchors(outline, center)) {
      parts.push({ kind: 'leg', center: leg, size: [0.075, 0.075], z0: 0, z1: bodyTop });
    }
    parts.push(...apronParts(outline, center, legTop, bodyTop));
    parts.push({ kind: 'top', outline, z0: bodyTop, z1: heightM });
  } else if (profile === 'counter' || profile === 'cabinet') {
    const base = Math.min(.11, bodyTop * .25);
    parts.push({ kind: 'trim', outline: inset(outline, .1, .12, center), z0: 0, z1: base });
    const body = profile === 'counter' ? inset(outline, .06, .065, center) : inset(outline, .02, .015, center);
    parts.push({ kind: 'body', outline: body, z0: base, z1: bodyTop });
    const fans = fanGrid && outline.length === 4 && topThickness > .025 ? grilles(outline, fanGrid, heightM) : [];
    parts.push({ kind: 'top', outline, z0: bodyTop, z1: fans[0]?.z0 ?? heightM }, ...fans);
  } else if (profile === 'seat') {
    const padTop = Math.min(bodyTop, Math.max(0.05, heightM * 0.55));
    parts.push({ kind: 'body', outline: inset(outline, .08, .09, center), z0: 0, z1: padTop * .85 });
    parts.push({ kind: 'trim', outline: cushion(inset(outline, .025, .03, center)), z0: padTop * .85, z1: padTop });
    for (const pad of seatPads(outline)) parts.push({ kind: 'top', outline: pad, z0: padTop, z1: heightM });
  } else {
    const base = Math.min(.06, heightM * .15);
    // Preserve concave rims and bent ducts. Scaling about the centroid can
    // move the foot of a return into empty space.
    parts.push({ kind: 'trim', outline: outline.length === 4 ? inset(outline, .035, .04, center) : outline, z0: 0, z1: base });
    parts.push({ kind: 'body', outline, z0: base, z1: heightM });
  }
  return parts.filter(part => part.z1 - part.z0 > 1e-6);
}
