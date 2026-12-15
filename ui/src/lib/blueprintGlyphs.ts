/**
 * Printed Nighthaven Labs objective glyphs on the original 1600x900 sheets.
 *
 * The print shows eight gold diamond-and-question-mark markers (two per bomb
 * site pair). A round only belongs to one pair, so the shared builders mask
 * the other printed markers at runtime and stamp back the active pair from the
 * untouched source image. The local JPEGs stay unchanged and uncommitted.
 */

export const BLUEPRINT_GLYPH_WIDTH = 1600;
export const BLUEPRINT_GLYPH_HEIGHT = 900;

type GlyphFloor = 'B' | '1F' | '2F';
type GlyphSheet = 1 | 2 | 3;

export interface ObjectiveGlyph {
  /** Floor-qualified site name shown in the decoded round. */
  id: string;
  floor: GlyphFloor;
  /** Normalized room name used for exact pair matching. */
  room: string;
  sheet: GlyphSheet;
  /** Verified glyph seed on the 1600x900 sheet. */
  seed: [number, number];
  /** Inclusive bounds of the printed gold diamond/ink, in source pixels. */
  box: [number, number, number, number];
  /** Diamond centre derived from the measured ink bounds. */
  center: [number, number];
  /** Tight rhombus half extents (inclusive pixel bounds plus half a pixel). */
  halfWidth: number;
  halfHeight: number;
}

type GlyphSeed = Pick<ObjectiveGlyph, 'id' | 'floor' | 'room' | 'sheet' | 'seed'> & {
  box: [number, number, number, number];
};

const SEEDS: readonly GlyphSeed[] = [
  { id: 'B Tank', floor: 'B', room: 'tank', sheet: 1, seed: [806, 511], box: [798, 495, 821, 527] },
  { id: 'B Assembly', floor: 'B', room: 'assembly', sheet: 1, seed: [927, 556], box: [918, 539, 943, 572] },
  { id: '1F Cafeteria', floor: '1F', room: 'cafeteria', sheet: 2, seed: [1069, 352], box: [1061, 336, 1085, 367] },
  { id: '1F Kitchen', floor: '1F', room: 'kitchen', sheet: 2, seed: [1087, 406], box: [1079, 390, 1103, 422] },
  { id: '1F Control', floor: '1F', room: 'control', sheet: 2, seed: [801, 498], box: [793, 482, 817, 515] },
  { id: '1F Storage', floor: '1F', room: 'storage', sheet: 2, seed: [888, 543], box: [881, 528, 904, 559] },
  { id: '2F Command Center', floor: '2F', room: 'command center', sheet: 3, seed: [843, 448], box: [835, 432, 858, 465] },
  { id: '2F Servers', floor: '2F', room: 'servers', sheet: 3, seed: [909, 507], box: [902, 491, 925, 523] },
];

export const NIGHTHAVEN_OBJECTIVE_GLYPHS: readonly ObjectiveGlyph[] = SEEDS.map((seed) => {
  const [left, top, right, bottom] = seed.box;
  return {
    ...seed,
    center: [(left + right) / 2, (top + bottom) / 2],
    halfWidth: (right - left) / 2 + 0.5,
    halfHeight: (bottom - top) / 2 + 0.5,
  };
});

// Alternate floor-qualified labels observed in saved replay metadata.
const ROOM_ALIASES = new Map([
  ['1f control room', '1f control'],
  ['地下 组装室', 'b assembly'], ['地下 水箱', 'b tank'],
  ['1层 餐厅', '1f cafeteria'], ['1层 厨房', '1f kitchen'],
  ['1层 控制室', '1f control'], ['1层 贮藏室', '1f storage'],
  ['2层 指挥中心', '2f command center'], ['2层 机房', '2f servers'],
]);

type SitePair = { floor: GlyphFloor; rooms: [string, string] };

const SITE_PAIRS: readonly SitePair[] = [
  { floor: 'B', rooms: ['assembly', 'tank'] },
  { floor: '1F', rooms: ['cafeteria', 'kitchen'] },
  { floor: '1F', rooms: ['control', 'storage'] },
  { floor: '2F', rooms: ['command center', 'servers'] },
];

export interface MatchedObjectiveSite {
  floor: GlyphFloor;
  rooms: [string, string];
  glyphIds: [string, string];
}

/** Match Review must not substitute a site from an unverified Aim index. */
export function aimBlueprintSite(embedded: boolean, replaySite?: string | null, indexSite?: string | null): string | null {
  return (embedded ? replaySite : indexSite)?.trim() || null;
}

/**
 * Require a comma-separated pair of floor-qualified rooms that is exactly one
 * of the known Nighthaven site pairs. Order and case are ignored. Only known
 * alternate floor-qualified labels are accepted. Unknown pairs show no glyph.
 */
export function matchObjectiveSite(site: string | null | undefined): MatchedObjectiveSite | null {
  if (typeof site !== 'string') return null;
  const parts = site.split(',').map(part => part.trim().toLowerCase().replace(/\s+/g, ' '));
  if (parts.length !== 2 || parts.some(part => !part)) return null;
  const parsed = parts.map((part) => {
    const match = /^(b|1f|2f) (.+)$/.exec(ROOM_ALIASES.get(part) ?? part);
    if (!match) return null;
    const floor: GlyphFloor = match[1] === 'b' ? 'B' : match[1] === '1f' ? '1F' : '2F';
    return { floor, room: match[2] };
  });
  const [first, second] = parsed;
  if (!first || !second || first.floor !== second.floor || first.room === second.room) return null;
  const rooms = new Set([first.room, second.room]);
  const pair = SITE_PAIRS.find(candidate => candidate.floor === first.floor
    && candidate.rooms.length === rooms.size && candidate.rooms.every(room => rooms.has(room)));
  if (!pair) return null;
  const glyphIds = NIGHTHAVEN_OBJECTIVE_GLYPHS
    .filter(glyph => glyph.floor === pair.floor && rooms.has(glyph.room))
    .map(glyph => glyph.id);
  if (glyphIds.length !== 2) return null;
  return { floor: pair.floor, rooms: pair.rooms, glyphIds: glyphIds as [string, string] };
}

export interface BlueprintGlyphPlan {
  map: 'nighthaven';
  sheet: GlyphSheet;
  /** Every printed glyph on this sheet, each needing a mask or stamp. */
  glyphs: readonly ObjectiveGlyph[];
  /** Glyphs belonging to the active round site; empty when the site is unknown. */
  active: readonly string[];
  /** Stable cache key for the active selection. */
  signature: string;
}

/**
 * Which printed glyphs on a sheet to keep. Returns null for every map or sheet
 * that has no printed Nighthaven glyphs, leaving the original texture alone.
 */
export function blueprintGlyphPlan(
  mapSlug: string | null | undefined,
  sheet: number | null | undefined,
  site: string | null | undefined,
): BlueprintGlyphPlan | null {
  if (mapSlug !== 'nighthaven' || (sheet !== 1 && sheet !== 2 && sheet !== 3)) return null;
  const glyphs = NIGHTHAVEN_OBJECTIVE_GLYPHS.filter(glyph => glyph.sheet === sheet);
  if (!glyphs.length) return null;
  const matched = matchObjectiveSite(site);
  const active = matched
    ? glyphs.filter(glyph => matched.glyphIds.includes(glyph.id)).map(glyph => glyph.id)
    : [];
  return { map: 'nighthaven', sheet, glyphs, active, signature: active.length ? active.join('|') : 'none' };
}

/** Rhombus test for a source pixel coordinate; matches the printed diamond tight. */
function glyphDistance(glyph: ObjectiveGlyph, x: number, y: number): number {
  return Math.abs(x - glyph.center[0]) / glyph.halfWidth + Math.abs(y - glyph.center[1]) / glyph.halfHeight;
}

export function glyphCoversPixel(glyph: ObjectiveGlyph, x: number, y: number): boolean {
  return glyphDistance(glyph, x, y) <= 1;
}

function printedYellow(r: number, g: number, b: number): boolean {
  return r > 40 && g > 30 && b < 55 && r - b > 22 && g - b > 12 && r >= g * 0.8 && g >= r * 0.55;
}

/**
 * Local backdrop colour for masking a glyph: average non-yellow, non-bright
 * pixels in a thin ring just outside the diamond. Keeps the patch small and
 * close to the surrounding print instead of painting a flat global colour.
 */
export function glyphBackdropColor(source: ArrayLike<number>, width: number, height: number, glyph: ObjectiveGlyph): [number, number, number] {
  let red = 0, green = 0, blue = 0, count = 0;
  const x0 = Math.max(0, Math.floor(glyph.center[0] - glyph.halfWidth - 8));
  const x1 = Math.min(width - 1, Math.ceil(glyph.center[0] + glyph.halfWidth + 8));
  const y0 = Math.max(0, Math.floor(glyph.center[1] - glyph.halfHeight - 8));
  const y1 = Math.min(height - 1, Math.ceil(glyph.center[1] + glyph.halfHeight + 8));
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const distance = glyphDistance(glyph, x, y);
      if (distance <= 1 || distance > 1.35) continue;
      const index = (y * width + x) * 4;
      const r = source[index], g = source[index + 1], b = source[index + 2];
      if (printedYellow(r, g, b)) continue;
      if (0.299 * r + 0.587 * g + 0.114 * b > 95) continue;
      red += r; green += g; blue += b; count++;
    }
  }
  if (!count) return [18, 24, 34];
  return [Math.round(red / count), Math.round(green / count), Math.round(blue / count)];
}

/**
 * Mask every printed glyph on the selected sheet and stamp back the active
 * round's glyphs from the untouched source pixels. Returns false when the map
 * or sheet has no glyphs to gate (target is then left unchanged).
 */
export function applyGlyphGate(
  target: Uint8ClampedArray,
  source: ArrayLike<number>,
  width: number,
  height: number,
  mapSlug: string | null | undefined,
  sheet: number | null | undefined,
  site: string | null | undefined,
): boolean {
  const plan = blueprintGlyphPlan(mapSlug, sheet, site);
  if (!plan) return false;
  const active = new Set(plan.active);
  for (const glyph of plan.glyphs) {
    const [fillR, fillG, fillB] = glyphBackdropColor(source, width, height, glyph);
    const [left, top, right, bottom] = glyph.box;
    const x0 = Math.max(0, left - 1), x1 = Math.min(width - 1, right + 1);
    const y0 = Math.max(0, top - 1), y1 = Math.min(height - 1, bottom + 1);
    const keep = active.has(glyph.id);
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const index = (y * width + x) * 4;
        const distance = glyphDistance(glyph, x, y);
        // The JPEG's printed rim extends just beyond the ideal diamond. Cover
        // gold fringe in that narrow band, leaving non-gold plan ink intact.
        if (distance > 1 && (distance > 1.13 || !printedYellow(source[index], source[index + 1], source[index + 2]))) continue;
        if (keep) {
          target[index] = source[index];
          target[index + 1] = source[index + 1];
          target[index + 2] = source[index + 2];
          target[index + 3] = source[index + 3] ?? 255;
        } else {
          target[index] = fillR;
          target[index + 1] = fillG;
          target[index + 2] = fillB;
          target[index + 3] = 255;
        }
      }
    }
  }
  return true;
}
