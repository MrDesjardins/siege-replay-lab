type Point = [number, number];
export interface Registration {
  map: string;
  build: string;
  floor: number;
  sheet: number;
  project: (x: number, y: number) => Point;
  residual: number;
}

export function parseRegistration(text: string): Registration {
  if (text.length > 16000) throw new Error('Registration exceeds 16,000 characters.');
  const value = JSON.parse(text);
  if (value?.format !== 'siege-blueprint/1' || typeof value.map !== 'string' || !value.map.trim() ||
    typeof value.build !== 'string' || !value.build.trim() || !Number.isInteger(value.floor) ||
    !Number.isInteger(value.sheet) || value.sheet < 1 || !Array.isArray(value.points) || value.points.length !== 4) {
    throw new Error('Expected map, build, floor, sheet and four landmark pairs.');
  }
  const pair = (p: unknown): p is Point => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite);
  if (!value.points.every((p: { world?: unknown; uv?: unknown } | null) => p && pair(p.world) && pair(p.uv) &&
    p.uv.every(v => v >= 0 && v <= 1))) throw new Error('Each landmark needs finite world XY and image UV in [0, 1].');
  const [a, b, c, check] = value.points as { world: Point; uv: Point }[];
  const dx1 = b.world[0] - a.world[0], dy1 = b.world[1] - a.world[1];
  const dx2 = c.world[0] - a.world[0], dy2 = c.world[1] - a.world[1];
  const det = dx1 * dy2 - dy1 * dx2;
  const ux1 = b.uv[0] - a.uv[0], uy1 = b.uv[1] - a.uv[1];
  const ux2 = c.uv[0] - a.uv[0], uy2 = c.uv[1] - a.uv[1];
  if (!Number.isFinite(det) || Math.abs(det) <= 1e-6 * Math.max(1, Math.hypot(dx1, dy1) * Math.hypot(dx2, dy2)) ||
    Math.abs(ux1 * uy2 - uy1 * ux2) < 1e-5) throw new Error('Calibration landmarks must span a non-collinear area.');
  const project = (x: number, y: number): Point => {
    const dx = x - a.world[0], dy = y - a.world[1];
    const p = (dx * dy2 - dy * dx2) / det;
    const q = (dx1 * dy - dy1 * dx) / det;
    return [a.uv[0] + p * ux1 + q * ux2, a.uv[1] + p * uy1 + q * uy2];
  };
  const [u, v] = project(...check.world);
  const residual = Math.hypot(u - check.uv[0], v - check.uv[1]);
  if (!Number.isFinite(residual) || residual > 0.02) throw new Error('The held-out landmark misses by more than 2% in normalized image coordinates.');
  return { map: value.map, build: value.build, floor: value.floor, sheet: value.sheet, project, residual };
}
