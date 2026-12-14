import type { Map3D, Map3DFloor, MapReferenceObject } from '../types';
import type { FurnitureProfile } from './details/types.ts';
import { detailContent } from './details/registry.ts';
import { validOutline } from './details/projection.ts';

export type Reference = MapReferenceObject & {
  id: string;
  profile?: FurnitureProfile;
  /** Furniture items are drawn by the detail kit; legacy traces and API objects by InteriorReference. */
  origin?: 'reference' | 'furniture';
};
type ReferenceFloor = Pick<Map3DFloor, 'name' | 'sheet' | 'image' | 'imageCorners' | 'referenceObjects'>;

export const INTERIOR_REFERENCE_HINT = 'Selected outlines and estimated heights from the static blueprint. Decorative context only; no replay state or visibility data.';

/**
 * Traces live in the per-sheet detail registry. Raised fixtures are returned
 * here as well so coverage and API consumers see one list; the theater filters
 * `origin === 'furniture'` out of the legacy renderer and draws the kit instead.
 */
export function interiorReference(map: string, floor: ReferenceFloor): Reference[] {
  const content = detailContent(map, floor);
  const traced: Reference[] = [];
  if (content) {
    for (const reference of content.references) {
      traced.push({
        id: reference.id, label: reference.label, heightM: reference.heightM, color: reference.color,
        outline: reference.outline, origin: 'reference', confidence: reference.confidence,
        source: `Ubisoft blueprint ${content.sheet.image}: ${reference.cue}`,
      });
    }
    for (const item of content.furniture) {
      traced.push({
        id: item.id, label: item.label, heightM: item.heightM, color: item.color, outline: item.outline,
        profile: item.profile, origin: 'furniture', confidence: 'inferred',
        source: `Ubisoft blueprint ${content.sheet.image}: ${item.cue}`,
      });
    }
  }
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
