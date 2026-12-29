// The blueprint sheets are local downloads: ui/public/blueprints/ is not in Git, so a clean
// checkout and CI have none. A test reads their bytes through this and says what it skipped.
import { existsSync, readFileSync } from 'node:fs';

/** The bytes behind a published `/blueprints/…` path, or null when it has not been downloaded. */
export function sheetBytes(image) {
  const file = new URL(`../public${image}`, import.meta.url);
  return existsSync(file) ? readFileSync(file) : null;
}

/** Marks the test skipped for the sheets it could not read; its other assertions have run. */
export function skipAbsent(t, absent) {
  if (absent.length) t.skip(`sheet not downloaded, bytes unchecked: ${absent.join(', ')}`);
}
