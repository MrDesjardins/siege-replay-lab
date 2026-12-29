/**
 * Starts what a first Detailed floor needs, side by side, as soon as the user reaches for
 * the control: the map's pack and the common models, the sheets on stage and their
 * textures. Nothing here runs for someone who never touches Detailed.
 */
import type { Map3D } from '../../types';
import { loadPack } from './maps/registry';
import { dressable } from './quality';

const started = new Set<string>();

export function preloadDetailed(map: Map3D, floorIndices: readonly number[]) {
  const key = `${map.map}:${floorIndices.join()}`;
  if (started.has(key)) return;
  started.add(key);
  // The published floor names the same sheet a pack floor was traced from.
  for (const index of floorIndices) {
    const url = map.floors[index]?.image;
    if (url) new Image().src = url;
  }
  Promise.all([loadPack(map.map), import('./surfaces/shading.ts'), import('./surfaces/warm.ts')])
    .then(([{ pack }, { shadingSurfaces }, { warmSurfaces }]) => {
      const names = pack.floors.filter(data => floorIndices.some(i => map.floors[i] && dressable(map, map.floors[i]!, data.source)))
        .flatMap(shadingSurfaces);
      return warmSurfaces([...new Set(names)]);
    })
    // The click will try again and report what is wrong.
    .catch(() => { started.delete(key); });
}
