import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import type { Map3D } from '../../types';
import { hasPack, loadPack, type LoadedPack } from './maps/registry';
import { detailedPresentation, dressable, type DetailedCoverage, type RenderQuality } from './quality';
import { packPhantoms, packVoids, buildDetailedScene, prepareShading, type DetailedScene, type FloorSource } from './scene';
import type { Shading } from './surfaces/shading';

type Sheet = { texture: THREE.Texture | null };

/** What the chip and the one-click button need: the coverage and the floor they speak of. */
export interface DetailedState { coverage: DetailedCoverage; floor: number }

/**
 * Sheets, finishes and scenes built for one map. Disposing only frees GPU memory: three
 * uploads a disposed resource again if it is drawn again.
 */
function createCache() {
  const shadings = new Map<number, Shading | null>();
  const scenes = new Map<string, DetailedScene | null>();
  const releaseScenes = () => scenes.forEach(scene => scene?.dispose());
  return {
    shadings, scenes, releaseScenes,
    dispose() { releaseScenes(); scenes.clear(); shadings.forEach(shading => shading?.dispose()); shadings.clear(); },
  };
}

/**
 * Loads the map's pack and the floor's sheet, and builds the Detailed scene. The result
 * changes in one render, so lights, slab, walls, stairs and props never disagree.
 * `anisotropy` is undefined until the renderer exists.
 */
export function useDetailedScene(map: Map3D | null, quality: RenderQuality | undefined, interior: boolean,
  anisotropy: number | undefined, states: readonly string[], seeThrough: readonly number[], isolated: number | null) {
  const slug = map?.map ?? null;
  const wanted = quality === 'detailed' && slug !== null && hasPack(slug);
  const [pack, setPack] = useState<{ slug: string; loaded: LoadedPack | null } | null>(null);
  const current = pack && pack.slug === slug ? pack : null;
  // A pack or sheet that failed to load is tried again the next time Detailed is chosen.
  const fetchPack = wanted && !current?.loaded ? slug : null;
  useEffect(() => {
    if (!fetchPack) return undefined;
    let live = true;
    setPack(null);
    loadPack(fetchPack).then(loaded => { if (live) setPack({ slug: fetchPack, loaded }); }, error => {
      console.warn('Detailed pack unavailable; keeping the published view.', error);
      if (live) setPack({ slug: fetchPack, loaded: null });
    });
    return () => { live = false; };
  }, [fetchPack]);

  const loaded = current?.loaded ?? null;
  const floors = useMemo(() => {
    const out = new Map<number, FloorSource>();
    if (map && loaded && loaded.pack.map === map.map) {
      for (const data of loaded.pack.floors) {
        const index = map.floors.findIndex(floor => dressable(map, floor, data.source));
        if (index >= 0) out.set(index, { slug: loaded.pack.map, data, builders: loaded.builders });
      }
    }
    return out;
  }, [map, loaded]);
  const indices = useMemo(() => [...floors.keys()].sort((a, b) => a - b), [floors]);
  const presentation = detailedPresentation(quality, indices, states, seeThrough, isolated);
  const target = presentation.floor;
  const source = floors.get(target) ?? null;
  const url = source?.data.source.image ?? null;

  const [sheets, setSheets] = useState<Record<string, Sheet>>({});
  const sheet = url ? sheets[url] : undefined;
  const kept = useRef(sheets);
  kept.current = sheets;
  useEffect(() => () => { Object.values(kept.current).forEach(held => held.texture?.dispose()); }, []);
  const fetching = url && !sheet?.texture ? url : null;
  useEffect(() => {
    if (!fetching) return undefined;
    let live = true;
    setSheets(all => { const { [fetching]: _, ...rest } = all; return rest; });
    new THREE.TextureLoader().load(fetching, texture => {
      if (!live) { texture.dispose(); return; }
      texture.colorSpace = THREE.SRGBColorSpace;
      setSheets(all => ({ ...all, [fetching]: { texture } }));
    }, undefined, () => { if (live) setSheets(all => ({ ...all, [fetching]: { texture: null } })); });
    return () => { live = false; };
  }, [fetching]);

  // Kept for the map once built: switching quality or floor does not regenerate or re-bake.
  const cache = useMemo(createCache, [map, loaded, anisotropy]);
  useEffect(() => () => cache.dispose(), [cache]);
  // Leaving Detailed frees GPU memory and keeps what was built: three uploads it again.
  useEffect(() => { if (!wanted) cache.releaseScenes(); }, [wanted, cache]);
  const texture = sheet?.texture ?? null;
  const scene = useMemo(() => {
    if (!wanted || !map || !source || !texture || anisotropy === undefined) return null;
    const key = `${target}:${interior}`;
    let shading = cache.shadings.get(target);
    if (shading === undefined) {
      texture.anisotropy = Math.min(8, anisotropy);
      cache.shadings.set(target, shading = prepareShading(map, map.floors[target]!, source, texture, Math.min(8, anisotropy)));
    }
    if (!shading) return null;
    let built = cache.scenes.get(key);
    if (built === undefined) {
      cache.scenes.set(key, built = buildDetailedScene(map, target, source, texture, shading, interior));
    }
    return built;
  }, [wanted, map, source, texture, anisotropy, target, interior, cache]);

  let coverage: DetailedCoverage = presentation.coverage;
  if (wanted) {
    if (!current || (target >= 0 && (!sheet || (texture && anisotropy === undefined)))) coverage = 'loading';
    else if (!loaded || !indices.length || (target >= 0 && !scene)) coverage = 'unavailable';
  } else coverage = 'inactive';
  // Floors drawn over the dressed one need their voids cut too.
  const voids = useMemo(() => scene && map && loaded ? packVoids(map, loaded.pack.map, loaded.pack.floors) : undefined,
    [Boolean(scene), map, loaded]);
  const phantoms = useMemo(() => scene && map && loaded ? packPhantoms(map, loaded.pack.map, loaded.pack.floors) : undefined,
    [Boolean(scene), map, loaded]);
  return { coverage, floor: target >= 0 ? target : indices[0] ?? -1, scene, voids, phantoms };
}
