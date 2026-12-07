import type { Map3D, Map3DFloor, MapReferenceObject, Vec2 } from '../types';

type Reference = MapReferenceObject & { id: string; profile?: 'table' };
type PixelReference = Omit<Reference, 'source'> & { cue: string };
type SheetReferences = { image: string; floor: string; width: number; height: number; objects: PixelReference[] };
type ReferenceFloor = Pick<Map3DFloor, 'name' | 'sheet' | 'image' | 'imageCorners' | 'referenceObjects'>;

export const INTERIOR_REFERENCE_HINT = 'Selected outlines and estimated heights from the static blueprint. Decorative context only; no replay state or visibility data.';

const rect = (x0: number, y0: number, x1: number, y1: number): Vec2[] => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];

const volume = (id: string, label: string, cue: string, heightM: number, color: string, outline: Vec2[], profile?: 'table'): PixelReference =>
  ({ id, label, cue, heightM, color, outline, profile, confidence: 'inferred' });

const mark = (id: string, cue: string, outline: Vec2[]): PixelReference =>
  ({ id, label: 'Ambiguous floor mark', cue, outline, heightM: 0, confidence: 'ambiguous' });

const sheet = (map: string, n: number, floor: string, objects: PixelReference[]): SheetReferences =>
  ({ image: `/blueprints/${map}-${n}.jpg`, floor, width: 1600, height: 900, objects });

// Hand traces from the bundled Ubisoft sheets. Silhouettes and swatches follow
// the image; heights and object interpretations are schematic. Do not auto-lift
// a color class: pool water, carpet, lights, stairs and walls can share colors.
const REFERENCES: ReadonlyMap<string, SheetReferences> = new Map([
  ['calypso:2', sheet('calypso', 2, '1F', [
    volume('blue-fixture-west', 'Blue fixture, west section', 'Purple-blue block with a dark vertical separator and a sloping lower edge', 0.88, '#726fa3',
      [[1049, 555], [1063, 557], [1063, 571], [1056, 571], [1049, 569]]),
    volume('blue-fixture-middle', 'Blue fixture, middle section', 'Narrow parallel purple-blue block enclosed by two dark separators', 0.88, '#706b8f',
      [[1065, 557], [1070, 557], [1071, 573], [1066, 572]]),
    volume('blue-fixture-east', 'Blue fixture, east section', 'Matching purple-blue block with a tapered upper edge', 0.88, '#746f98',
      [[1072, 558], [1080, 560], [1079, 573], [1072, 573]]),
  ])],
  ['calypso:3', sheet('calypso', 3, '2F', [
    volume('green-billiards-table', 'Billiards-like table', 'Green inset with a closed rectangular rail, surrounded by a contrasting floor', 0.72, '#638b6b',
      [[1017, 402], [1031, 402], [1033, 404], [1033, 428], [1031, 430], [1017, 430], [1016, 428], [1016, 404]], 'table'),
    volume('pale-fixture', 'Low pale fixture', 'Short blue-grey rectangular top with a darker edge against the warm floor', 0.52, '#8d9faf',
       rect(1094, 508, 1110, 513)),
    volume('blue-return', 'Low blue fixture return', 'A narrow blue-grey strip turns at a right angle from the adjoining rectangular top', 0.52, '#8495aa',
      [[1088, 510], [1093, 510], [1093, 514], [1090, 514], [1090, 524], [1088, 524]]),
    mark('pool-room-west-detail', 'Dark interior linework near the billiards-table room; object type and elevation unknown', rect(1004, 438, 1013, 452)),
    mark('pool-room-east-detail', 'Broken dark outline on the far side of the billiards-table room; object type unknown', rect(1041, 429, 1051, 448)),
  ])],
  ['lair:1', sheet('lair', 1, 'B', [
    volume('small-blue-fixture', 'Small blue fixture', 'Compact cool-blue shape against a dark patch just inside the west side', 0.64, '#617f9a',
      [[852, 436], [856, 435], [856, 443], [853, 444], [851, 442], [851, 437]]),
    volume('long-blue-fixture', 'Long blue fixture', 'Second blue block with straighter sides and a dark seam along the first block', 0.82, '#597b94',
      [[858, 437], [862, 436], [866, 437], [866, 447], [864, 449], [859, 448]]),
    mark('basement-mark-east', 'Blue-grey floor detail overlaps multiple recorded tracks', rect(1003, 481, 1014, 489)),
    mark('basement-mark-middle', 'Small dark floor detail overlaps multiple recorded tracks', rect(993, 493, 1002, 504)),
    mark('basement-mark-west', 'Narrow contrasting detail overlaps multiple recorded tracks', rect(945, 484, 951, 497)),
  ])],
  ['lair:2', sheet('lair', 2, '1F', [
    volume('green-linear-fixture', 'Shallow green fixture', 'Straight three-pixel green strip with a distinct bright face and end against the blue room', 0.62, '#7b9c73',
      rect(963, 560, 987, 563)),
  ])],
  ['lair:3', sheet('lair', 3, '2F', [
    mark('pale-strip-west', 'Two narrow pale strips; furnishing versus light marking unresolved', rect(792, 470, 801, 473)),
    mark('pale-strip-east', 'Second narrow pale strip, same unresolved interpretation', rect(804, 470, 813, 473)),
  ])],
]);

function validOutline(outline: unknown): outline is Vec2[] {
  return Array.isArray(outline) && outline.length >= 3
    && outline.every(p => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite));
}

/** Project the same source pixels as BlueprintSlab; use its triangulation so edges also agree with rounded corners. */
function sheetProjector(corners: Map3DFloor['imageCorners'], { width, height }: SheetReferences) {
  if (!validOutline(corners) || corners.length !== 4) return null;
  const [tl, tr, br, bl] = corners;
  const cross = (tr[0] - tl[0]) * (bl[1] - tl[1]) - (tr[1] - tl[1]) * (bl[0] - tl[0]);
  if (Math.abs(cross) <= 1e-6) return null;
  return ([x, y]: Vec2): Vec2 => {
    const u = x / width, v = y / height;
    const w0 = Math.max(0, 1 - u - v), w2 = Math.max(0, u + v - 1);
    const w1 = u - w2, w3 = v - w2;
    return [w0 * tl[0] + w1 * tr[0] + w2 * br[0] + w3 * bl[0], w0 * tl[1] + w1 * tr[1] + w2 * br[1] + w3 * bl[1]];
  };
}

export function interiorReference(map: string, floor: ReferenceFloor): Reference[] {
  const references = REFERENCES.get(`${map}:${floor.sheet}`);
  const annotations = references && references.floor === floor.name && references.image === floor.image ? references : null;
  const project = annotations && sheetProjector(floor.imageCorners, annotations);
  const traced: Reference[] = annotations && project ? annotations.objects.map(({ cue, outline, ...ref }) => ({
    ...ref, outline: outline.map(project), source: `Ubisoft blueprint ${annotations.image}: ${cue}`,
  })) : [];
  for (const [index, ref] of (Array.isArray(floor.referenceObjects) ? floor.referenceObjects : []).entries()) {
    if (!ref || typeof ref.source !== 'string' || !ref.source.trim() || typeof ref.label !== 'string' || !ref.label.trim()
      || !validOutline(ref.outline) || !Number.isFinite(ref.heightM) || ref.heightM < 0 || ref.heightM > 4) continue;
    traced.push({ ...ref, id: `map-reference-${index}`, heightM: ref.confidence === 'inferred' ? ref.heightM : 0,
      color: /^#[0-9a-f]{6}$/i.test(ref.color ?? '') ? ref.color : undefined });
  }
  return traced;
}

export function interiorCoverage(map: Map3D | null) {
  let volumes = 0, marks = 0, floors = 0;
  if (!map) return { volumes, marks, floors };
  for (const floor of map.floors) {
    const refs = interiorReference(map.map, floor);
    if (refs.length) floors += 1;
    for (const ref of refs) {
      if (ref.heightM > 0) volumes += 1;
      else marks += 1;
    }
  }
  return { volumes, marks, floors };
}
