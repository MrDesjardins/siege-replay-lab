import { useEffect, useMemo, useReducer, useState } from 'react';
import * as THREE from 'three';
import type { Map3D } from '../../types';
import { environmentFor } from './lighting/environment';
import { contactScale, propGrounding } from './lighting/grounding';
import { createFloorLoader, type FloorRequest } from './loader';
import { hasPack, loadPack, type LoadedPack } from './maps/registry';
import { detailedPresentation, dressable, type DetailedCoverage, type RenderQuality } from './quality';
import { packPhantoms, packVoids, type FloorSource } from './scene';
import { warmSurfaces } from './surfaces/warm';

/** What the chip and the one-click button need: the coverage and the floor they speak of. */
export interface DetailedState {
  coverage: DetailedCoverage;
  floor: number;
  /** The floor is on screen while the rest of its furnishings are still being built. */
  partial?: boolean;
}

const loadSheet = (url: string) => new Promise<THREE.Texture | null>(resolve => {
  new THREE.TextureLoader().load(url, texture => {
    texture.colorSpace = THREE.SRGBColorSpace;
    resolve(texture);
  }, undefined, () => resolve(null));
});

/**
 * Loads the map's pack and builds its floors (see loader.ts). Lights, slab, walls and
 * stairs of a floor always arrive in the same render; its furnishings may follow in steps.
 * `gl` is undefined until the renderer exists.
 */
export function useDetailedScene(map: Map3D | null, quality: RenderQuality | undefined, interior: boolean,
  gl: THREE.WebGLRenderer | undefined, states: readonly string[], seeThrough: readonly number[], isolated: number | null) {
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

  // Kept for the map once built: switching quality or floor does not regenerate or re-bake.
  const [version, changed] = useReducer((n: number) => n + 1, 0);
  const loader = useMemo(() => !map || !gl || !floors.size ? null : createFloorLoader({
    map, sources: floors, anisotropy: gl.capabilities.getMaxAnisotropy(), onChange: changed,
    sheet: loadSheet,
    surfaces: warmSurfaces,
    upload: texture => gl.initTexture(texture),
    prepare: () => { environmentFor(gl); },
    ground(scene) {
      const bounds = scene.shading.mask.bounds;
      if (scene.props) propGrounding(scene.props.group, map.floors[scene.index]!.zBase, bounds, contactScale(bounds));
    },
  }), [map, floors, gl]);
  useEffect(() => () => loader?.dispose(), [loader]);

  // The others after the floor on stage: those a fighter is on first, then the nearest.
  const from = target >= 0 ? target : indices.find(i => states[i] === 'active') ?? indices[0] ?? 0;
  const rank = (i: number) => (states[i] === 'active' ? 0 : indices.length) + Math.abs(i - from);
  const others = indices.filter(i => i !== target).sort((a, b) => rank(a) - rank(b));
  const order = `${target}:${others.join()}`;
  useEffect(() => {
    if (!loader) return;
    if (!wanted) {
      // Leaving Detailed frees GPU memory and keeps what was built: three uploads it again.
      loader.stop();
      loader.rest(null);
      return;
    }
    const request = (index: number): FloorRequest => ({ index, interior });
    loader.want(target >= 0 ? request(target) : null, others.map(request));
    changed();
  }, [loader, wanted, interior, order]);

  const shown = wanted && loader && target >= 0 ? loader : null;
  // Turning the props off shows the same floor without them at once, if its finishes exist.
  if (!interior) shown?.bare(target);
  const view = shown?.view(target, interior), bare = shown?.view(target, false);
  const failed = view?.status === 'failed';
  // While the furnished floor is being built, the same floor without furnishings may be there.
  const scene = failed ? null : view?.scene ?? bare?.scene ?? null;
  const complete = view?.status === 'ready';
  const shownIndex = scene?.index;
  const furnished = Boolean(scene?.props);

  // After the render that draws it: drop other floors' GPU memory.
  useEffect(() => {
    loader?.rest(shownIndex === undefined ? null : { index: shownIndex, interior: furnished });
  }, [loader, shownIndex, furnished]);

  let coverage: DetailedCoverage = presentation.coverage;
  if (wanted) {
    if (!current) coverage = 'loading';
    else if (!loaded || !indices.length || failed) coverage = 'unavailable';
    else if (target >= 0 && !complete) coverage = 'loading';
  } else coverage = 'inactive';
  // Floors drawn over the dressed one need their voids cut too.
  const voids = useMemo(() => scene && map && loaded ? packVoids(map, loaded.pack.map, loaded.pack.floors) : undefined,
    [Boolean(scene), map, loaded]);
  const phantoms = useMemo(() => scene && map && loaded ? packPhantoms(map, loaded.pack.map, loaded.pack.floors) : undefined,
    [Boolean(scene), map, loaded]);
  return { coverage, floor: target >= 0 ? target : indices[0] ?? -1, scene, voids, phantoms,
    partial: coverage === 'loading' && Boolean(scene),
    /** Disposes replaced steps. Call once the viewer no longer draws them. */
    sweep: () => loader?.sweep(scene),
    /** Changes whenever a build moves on. */
    version };
}
