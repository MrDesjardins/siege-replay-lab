/**
 * Builds Detailed floors in slices, one at a time: the floor on stage first, shown in steps,
 * then, only when the page is idle, the map's other pack floors. It owns every sheet,
 * finish and scene it makes. No React; the browser-only parts are passed in.
 */
import type * as THREE from 'three';
import type { Map3D } from '../../types';
import { displayedPlan } from '../displayedPlan.ts';
import { detailContent } from '../details/registry.ts';
import { splitPhantoms } from './props/build.ts';
import { buildDetailedScene, sceneSteps, shadingSteps, sheetFloor, type DetailedScene, type FloorSource, type SheetFloor } from './scene.ts';
import { shadingSurfaces, type Shading } from './surfaces/shading.ts';
import type { SurfaceName } from './surfaces/textures.ts';

/** How long one slice may run, in milliseconds. A single model may take longer. */
const BUDGET = 8;

export interface FloorRequest { index: number; interior: boolean }

/** `loading` with a scene is a floor shown with only part of its furnishings. */
export interface FloorView { status: 'loading' | 'ready' | 'failed'; scene: DetailedScene | null }

/** A wait for the next slice; `hurry` ends it at once. */
export interface Turn { ready: Promise<void>; hurry(): void }

export interface LoaderOptions {
  map: Map3D;
  sources: ReadonlyMap<number, FloorSource>;
  anisotropy: number;
  /** The decoded sheet, or null when it cannot be loaded. The loader disposes it. */
  sheet(url: string): Promise<THREE.Texture | null>;
  onChange(): void;
  /** Resolves when surfaces generated elsewhere have arrived. */
  surfaces?(names: SurfaceName[]): Promise<void>;
  /** Sends a texture of the floor on stage to the GPU ahead of its first draw. */
  upload?(texture: THREE.Texture): void;
  /** Anything else the first published step needs, once per build of the floor on stage. */
  prepare?(): void;
  /** Computes a built scene's contact shade ahead of its first draw. */
  ground?(scene: DetailedScene): void;
  turn?(background: boolean): Turn;
  budget?: number;
}

/** Between frames for the floor on stage; only in idle time for the others. */
function browserTurn(background: boolean): Turn {
  let hurry = () => {};
  const ready = new Promise<void>(resolve => {
    if (background && typeof requestIdleCallback === 'function') {
      const id = requestIdleCallback(() => resolve());
      hurry = () => { cancelIdleCallback(id); resolve(); };
    } else if (typeof MessageChannel === 'function') {
      const channel = new MessageChannel();
      hurry = () => { channel.port1.close(); channel.port2.close(); resolve(); };
      channel.port1.onmessage = hurry;
      channel.port2.postMessage(null);
    } else {
      const id = setTimeout(resolve, 0);
      hurry = () => { clearTimeout(id); resolve(); };
    }
  });
  return { ready, hurry: () => hurry() };
}

interface Job {
  key: string;
  request: FloorRequest;
  background: boolean;
  cancelled: boolean;
  steps: Generator<DetailedScene | undefined, DetailedScene | null, void> | null;
  hurry(): void;
  partial: DetailedScene | null;
}

const keyOf = ({ index, interior }: FloorRequest) => `${index}:${interior}`;

export function createFloorLoader(options: LoaderOptions) {
  const { map, sources, anisotropy, turn = browserTurn, budget = BUDGET } = options;
  const views = new Map<string, FloorView>();
  const shadings = new Map<number, Shading | null>();
  const plans = new Map<number, SheetFloor>();
  const sheets = new Map<string, Promise<THREE.Texture | null>>();
  const loaded = new Map<string, THREE.Texture>();
  /** Floors whose sheet did not arrive: tried again when asked for again. */
  const retry = new Set<string>();
  /** Replaced steps, disposed once the viewer no longer draws them. */
  const retired: DetailedScene[] = [];
  let job: Job | null = null;
  let active: FloorRequest | null = null;
  let queue: FloorRequest[] = [];

  const done = (key: string) => {
    const status = views.get(key)?.status;
    return status === 'ready' || status === 'failed';
  };
  const urlOf = (index: number) => sources.get(index)!.data.source.image;

  function sheet(url: string) {
    let held = sheets.get(url);
    if (!held) {
      const made: Promise<THREE.Texture | null> = options.sheet(url).catch(() => null).then(texture => {
        // Asked for before a dispose, arriving after it.
        if (sheets.get(url) !== made) { texture?.dispose(); return null; }
        if (texture) { texture.anisotropy = Math.min(8, anisotropy); loaded.set(url, texture); }
        else sheets.delete(url);
        return texture;
      });
      sheets.set(url, held = made);
    }
    return held;
  }

  function cancel() {
    const stopped = job;
    if (!stopped) return;
    job = null;
    stopped.cancelled = true;
    // Suspended between slices, so this runs its cleanup now.
    stopped.steps?.return(null);
    stopped.hurry();
    if (stopped.partial) retired.push(stopped.partial);
    if (!done(stopped.key)) views.delete(stopped.key);
  }

  function finish(own: Job, scene: DetailedScene | null) {
    if (own.partial) retired.push(own.partial);
    views.set(own.key, { status: scene ? 'ready' : 'failed', scene });
    job = null;
    options.onChange();
    pump();
  }

  async function wait(own: Job) {
    const next = turn(own.background);
    own.hurry = next.hurry;
    await next.ready;
    return !own.cancelled;
  }

  function* floorSteps(own: Job, texture: THREE.Texture, drawn: SheetFloor | null) {
    const { index, interior } = own.request;
    const source = sources.get(index)!, floor = map.floors[index]!;
    let shading = shadings.get(index);
    if (shading === undefined) {
      shading = yield* shadingSteps(map, floor, source, texture, Math.min(8, anisotropy), drawn);
      shadings.set(index, shading);
    }
    const own_ = drawn ?? sheetFloor(map, floor, source, texture);
    if (!shading || !own_) return null;
    if (!own.background) {
      for (const item of [texture, ...shading.textures]) { options.upload?.(item); yield undefined; }
      options.prepare?.();
      yield undefined;
    }
    // The wall shadows the first draw will ask for, one light at a time.
    const shown = displayedPlan(map, floor, detailContent(map.map, floor)?.suppress.map(item => item.outline) ?? [], true).shown;
    const walls = [...shown.walls, ...(shown.windows ?? []).map(span => ({ ...span, kind: 'solid' as const }))];
    const phantoms = interior ? own_.data.phantomWalls.map(wall => ({ a: own_.project(wall.a), b: own_.project(wall.b) })) : [];
    yield* shading.bake.prepare(splitPhantoms(walls, phantoms).painted);
    const scene = yield* sceneSteps(map, index, source, texture, shading, interior, { drawn: own_, staged: () => !own.background });
    if (!scene || !options.ground) return scene;
    let handed = false;
    try {
      // The contact shade gets a slice of its own.
      yield undefined;
      options.ground(scene);
      handed = true;
    } finally {
      if (!handed) scene.dispose();
    }
    return scene;
  }

  async function run(own: Job) {
    const { index } = own.request;
    try {
      if (own.background && !await wait(own)) return;
      const texture = await sheet(urlOf(index));
      if (own.cancelled) return;
      if (!texture) { retry.add(own.key); finish(own, null); return; }
      if (!await wait(own)) return;
      const drawn = plans.get(index) ?? sheetFloor(map, map.floors[index]!, sources.get(index)!, texture);
      if (!drawn) { finish(own, null); return; }
      plans.set(index, drawn);
      if (drawn && !shadings.has(index)) {
        await options.surfaces?.(shadingSurfaces(drawn.data));
        if (own.cancelled) return;
      }
      const steps = own.steps = floorSteps(own, texture, drawn);
      for (;;) {
        if (!await wait(own)) return;
        const began = performance.now();
        for (;;) {
          const next = steps.next();
          if (next.done) { finish(own, next.value); return; }
          if (next.value) {
            if (own.partial) retired.push(own.partial);
            own.partial = next.value;
            views.set(own.key, { status: 'loading', scene: next.value });
            options.onChange();
            break;
          }
          if (own.cancelled || performance.now() - began >= budget) break;
        }
        if (own.cancelled) return;
      }
    } catch (error) {
      console.warn('Detailed floor unavailable; keeping the published view.', error);
      if (!own.cancelled) finish(own, null);
    }
  }

  function pump() {
    if (job) return;
    const request = [...active ? [active] : [], ...queue].find(item => !done(keyOf(item)));
    if (!request) return;
    const key = keyOf(request);
    const own: Job = { key, request, background: !active || key !== keyOf(active), cancelled: false, steps: null, hurry: () => {}, partial: null };
    job = own;
    if (!views.has(key)) views.set(key, { status: 'loading', scene: null });
    void run(own);
  }

  const forget = (key: string) => {
    if (!retry.delete(key)) return;
    views.delete(key);
  };

  return {
    /**
     * What to build now: the floor on stage, if it is one of the pack's, then the others in
     * this order. A floor still being built is dropped when another one is needed.
     */
    want(next: FloorRequest | null, others: FloorRequest[]) {
      const key = next && keyOf(next);
      if (key && key !== (active && keyOf(active))) forget(key);
      active = next;
      queue = others;
      if (job) {
        const needed = key !== null && !done(key);
        if (needed ? job.key !== key : job.key !== key && !others.some(other => keyOf(other) === job!.key)) cancel();
        else {
          const background = job.key !== key;
          if (job.background !== background) { job.background = background; job.hurry(); }
        }
      }
      pump();
    },
    view(index: number, interior: boolean) { return views.get(keyOf({ index, interior })); },
    /**
     * The floor without furnishings, at once, when its finishes exist already: turning the
     * props off must not wait.
     */
    bare(index: number): DetailedScene | null {
      const held = views.get(keyOf({ index, interior: false }));
      if (held) return held.scene;
      const source = sources.get(index), shading = shadings.get(index);
      const texture = source && loaded.get(source.data.source.image);
      if (!source || !shading || !texture) return null;
      const scene = buildDetailedScene(map, index, source, texture, shading, false);
      views.set(keyOf({ index, interior: false }), { status: scene ? 'ready' : 'failed', scene });
      return scene;
    },
    /** Disposes replaced steps, except one the viewer still draws. */
    sweep(drawn: DetailedScene | null = null) {
      for (const scene of retired.splice(0)) if (scene === drawn) retired.push(scene); else scene.dispose();
    },
    /** Frees the GPU memory of everything but the floor shown; what was built is kept. */
    rest(shown: FloorRequest | null) {
      const key = shown && keyOf(shown);
      for (const [held, view] of views) if (held !== key && view.status === 'ready') view.scene?.release();
      for (const [index, shading] of shadings) if (index !== shown?.index) shading?.dispose();
      for (const [url, texture] of loaded) if (!shown || url !== urlOf(shown.index)) texture.dispose();
    },
    /** Stops building. Failed sheets are tried again at the next `want`. */
    stop() {
      cancel();
      active = null;
      queue = [];
      [...retry].forEach(forget);
    },
    /** True while a build is running or waiting. */
    get busy() { return job !== null; },
    /** Frees everything and forgets it. The loader can be used again. */
    dispose() {
      cancel();
      active = null;
      queue = [];
      retired.splice(0).forEach(scene => scene.dispose());
      views.forEach(view => view.scene?.dispose());
      shadings.forEach(shading => shading?.dispose());
      loaded.forEach(texture => texture.dispose());
      views.clear();
      shadings.clear();
      plans.clear();
      sheets.clear();
      loaded.clear();
      retry.clear();
    },
  };
}

export type FloorLoader = ReturnType<typeof createFloorLoader>;
