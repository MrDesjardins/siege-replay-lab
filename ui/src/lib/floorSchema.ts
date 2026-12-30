import { knownMapSlug } from './mapLabels.ts';

/** Current floor-label schema. Schema 1 used the pre-2026-12-17 Kanal names. */
export const FLOOR_SCHEMA = 2;

const KANAL_SCHEMA_1_FLOORS: Record<string, string> = { '1F': 'B1', '2F': '1F', '3F': '2F' };

/** A positive integer schema version; missing or invalid values are legacy schema 1. */
export function floorSchemaVersion(value: unknown): number {
  const number = typeof value === 'number' ? value
    : typeof value === 'string' && /^[1-9]\d*$/.test(value) ? Number(value) : NaN;
  return Number.isSafeInteger(number) && number > 0 ? number : 1;
}

/** Translate a stored floor label from an older schema once the map is known. */
export function resolveFloorLabel(
  map: string | null | undefined,
  floor: unknown,
  schema: unknown = 1,
): string | null {
  if (typeof floor !== 'string' || !floor) return null;
  if (floorSchemaVersion(schema) >= FLOOR_SCHEMA) return floor;
  return knownMapSlug(map) === 'kanal' ? (Object.hasOwn(KANAL_SCHEMA_1_FLOORS, floor) ? KANAL_SCHEMA_1_FLOORS[floor] : floor) : floor;
}
