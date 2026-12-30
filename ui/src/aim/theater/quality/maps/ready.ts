/**
 * The packs the app offers. A finished folder in quality/maps is not enough: add its slug
 * here only after the map has been checked in the viewer.
 */
export const READY_PACKS: readonly string[] = ['chalet','clubhouse','consulate','nighthaven','coastline','kafe','bank','lair','border','kanal','oregon','villa','outback','calypso','fortress'];

const previewed = new Set<string>();
/** Capture page and tests only, to look at a pack before it is listed. The app never calls this. */
export function previewPack(map: string) { previewed.add(map); }

/** Whether `map` is offered, given the pack modules that exist (`./<slug>/index.ts`). */
export const packOffered = (map: string, modules: readonly string[]) =>
  (READY_PACKS.includes(map) || previewed.has(map)) && modules.includes(`./${map}/index.ts`);
