/**
 * The Detailed map packs, one folder each, loaded only when Detailed is chosen on that
 * map. Each pack is its own chunk: one that throws while loading makes only its own map
 * unavailable. A syntax error still fails the shared build.
 */
import type { Builder } from '../props/kit.ts';
import type { ScenePack } from '../pack.ts';
import { packOffered } from './ready.ts';

const packs = import.meta.glob<{ default: ScenePack }>('./*/index.ts');

export interface LoadedPack { pack: ScenePack; builders: Record<string, Builder> }

/** True when Detailed is offered for the map: it has a pack and the pack is listed in ready.ts. */
export const hasPack = (map: string) => packOffered(map, Object.keys(packs));

export async function loadPack(map: string): Promise<LoadedPack> {
  const [module, common] = await Promise.all([packs[`./${map}/index.ts`]!(), import('../props/common/index.ts')]);
  return { pack: module.default, builders: { ...common.COMMON_BUILDERS, ...module.default.builders } };
}
