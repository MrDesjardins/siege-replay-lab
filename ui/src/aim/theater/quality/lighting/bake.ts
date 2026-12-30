/**
 * Local light pools baked into one floor-plane irradiance map, shadowed by the drawn
 * walls. No runtime point lights, so light cannot leak through a wall, and a timed cut
 * re-bakes only the lights whose nearby spans changed. Art direction, not replay data.
 */
import type { Map3DWall, Vec2 } from '../../../types';

export interface BakedLight {
  /** World position on the floor plane. */
  at: Vec2;
  /** Linear RGB, already scaled by intensity. */
  color: [number, number, number];
  radius: number;
}

export type Bounds = [number, number, number, number];
type Span = Pick<Map3DWall, 'a' | 'b'>;

/** The byte map stores irradiance divided by this. */
export const LIGHT_RANGE = 3;

function crosses(ax: number, ay: number, bx: number, by: number, span: Span) {
  const [cx, cy] = span.a, [dx, dy] = span.b;
  const d = (bx - ax) * (dy - cy) - (by - ay) * (dx - cx);
  if (Math.abs(d) < 1e-9) return false;
  const t = ((cx - ax) * (dy - cy) - (cy - ay) * (dx - cx)) / d;
  const u = ((cx - ax) * (by - ay) - (cy - ay) * (bx - ax)) / d;
  return t > 0 && t < 1 && u >= -.01 && u <= 1.01;
}

function distanceToSpan([px, py]: Vec2, { a, b }: Span) {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const t = Math.max(0, Math.min(1, ((px - a[0]) * dx + (py - a[1]) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(px - a[0] - t * dx, py - a[1] - t * dy);
}

export function createLightBake(lights: BakedLight[], bounds: Bounds, metresPerTexel = .09) {
  const [x0, y0, w, d] = bounds;
  const width = Math.ceil(w / metresPerTexel), height = Math.ceil(d / metresPerTexel);
  const data = new Uint8Array(width * height * 4);
  type Layer = { key: string; column: number; row: number; columns: number; rows: number; value: Float32Array };
  const cache = new Map<string, Layer>();

  function layer(light: BakedLight, spans: Span[]): Layer {
    const near = spans.filter(span => distanceToSpan(light.at, span) < light.radius);
    const key = light.at.join() + '|' + near.map(({ a, b }) => [...a, ...b].map(n => n.toFixed(3)).join()).join(';');
    const cached = cache.get(key);
    if (cached) return cached;
    const column = Math.max(0, Math.floor((light.at[0] - light.radius - x0) / w * width));
    const row = Math.max(0, Math.floor((light.at[1] - light.radius - y0) / d * height));
    const columns = Math.max(0, Math.min(width, Math.ceil((light.at[0] + light.radius - x0) / w * width)) - column);
    const rows = Math.max(0, Math.min(height, Math.ceil((light.at[1] + light.radius - y0) / d * height)) - row);
    const value = new Float32Array(columns * rows);
    // Three source points soften each wall's shadow edge.
    const sources: Vec2[] = [[0, 0], [.22, .13], [-.17, -.2]].map(([i, j]) => [light.at[0] + i, light.at[1] + j]);
    for (let r = 0, i = 0; r < rows; r++) for (let c = 0; c < columns; c++, i++) {
      const x = x0 + (column + c + .5) / width * w, y = y0 + (row + r + .5) / height * d;
      const distance = Math.hypot(x - light.at[0], y - light.at[1]) / light.radius;
      if (distance >= 1) continue;
      let seen = 0;
      for (const [sx, sy] of sources) if (!near.some(span => crosses(sx, sy, x, y, span))) seen++;
      const fall = 1 - distance * distance;
      value[i] = seen / sources.length * fall * fall;
    }
    const out = { key, column, row, columns, rows, value };
    // A round has a handful of cuts; keep enough layers to rewind across them.
    if (cache.size >= lights.length * 6) cache.delete(cache.keys().next().value!);
    cache.set(key, out);
    return out;
  }

  let previous = '';
  return {
    data, width, height, bounds,
    /** Fills the layers `update(spans)` will need, pausing after each light. */
    *prepare(spans: Span[]) {
      for (const light of lights) { layer(light, spans); yield undefined; }
    },
    /** Returns true when the map changed. */
    update(spans: Span[]) {
      const layers = lights.map(light => layer(light, spans));
      const signature = layers.map(l => l.key).join('#');
      if (signature === previous) return false;
      previous = signature;
      const sum = new Float32Array(width * height * 3);
      layers.forEach(({ column, row, columns, rows, value }, n) => {
        const [r, g, b] = lights[n].color;
        for (let j = 0, i = 0; j < rows; j++) for (let k = 0; k < columns; k++, i++) {
          if (!value[i]) continue;
          const at = ((row + j) * width + column + k) * 3;
          sum[at] += r * value[i]; sum[at + 1] += g * value[i]; sum[at + 2] += b * value[i];
        }
      });
      for (let i = 0; i < width * height; i++) {
        for (let c = 0; c < 3; c++) data[i * 4 + c] = Math.min(255, Math.round(sum[i * 3 + c] / LIGHT_RANGE * 255));
        data[i * 4 + 3] = 255;
      }
      return true;
    },
  };
}
