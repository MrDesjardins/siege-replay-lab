/**
 * The one eligibility decision for a Detailed floor. It is all or nothing: the pack's
 * sheet at its recorded size, then every model, finish, stair flight and the plinth.
 * Anything missing leaves the published view, lights included. A floor can be built in
 * slices and shown in steps (see loader.ts); a step that fails takes the whole floor back.
 */
import type * as THREE from 'three';
import type { Map3D, Map3DFloor, Vec2 } from '../../types';
import { detailContent } from '../details/registry.ts';
import { displayedPlan } from '../displayedPlan.ts';
import { blueprintStairs, upperStairTreads } from '../mapSurfaces.ts';
import type { FloorPack } from './pack.ts';
import { arrangeFloor, sheetWalls } from './placement.ts';
import { buildProps, packProjector, propBuilder, splitPhantoms, type DetailProps } from './props/build.ts';
import type { Projector } from '../details/projection.ts';
import { pendant, strayCells } from './quiet.ts';
import type { Builder } from './props/kit.ts';
import { buildPlinth } from './surfaces/plinth.ts';
import { createShadingSteps, type Shading } from './surfaces/shading.ts';
import { propStages } from './stages.ts';
import { buildStairs, redrawn, uncoveredColumns } from './surfaces/stairs.ts';

export type DetailedStatus = 'off' | 'loading' | 'ready' | 'unavailable';

/** One floor of a pack, with the builders its records resolve through. */
export interface FloorSource {
  slug: string;
  data: FloorPack;
  builders: Record<string, Builder>;
}

export interface DetailedScene {
  /** Index of the dressed floor. */
  index: number;
  /** The verified sheet the dressed slab samples. */
  texture: THREE.Texture;
  shading: Shading;
  /** Null only when the user hid the blueprint props. */
  props: DetailProps | null;
  flights: {
    /** Indices into blueprintStairs(map) of the flights drawn over. */
    covered: Set<number>;
    built: ReturnType<typeof buildStairs>;
  } | null;
  /** True for a mined stair cell not to draw (no stair on the sheet, or a prop draws it): still ray tested. */
  phantomStair: ((x: number, y: number) => boolean) | null;
  /** By blueprintStairs index: cells outside this floor of a flight that does not lead into it. */
  strays: Map<number, (x: number, y: number) => boolean>;
  plinth: ReturnType<typeof buildPlinth>;
  /** Frees GPU buffers and textures; the scene uploads them again if it is drawn again. */
  release(): void;
  dispose(): void;
}

/** A floor build: yields between slices, and yields a scene where one is ready to show. */
export type SceneSteps = Generator<DetailedScene | undefined, DetailedScene | null, void>;

/** Natural pixel size of a loaded sheet, or null while there is no decoded image. */
export function sheetSize(texture: THREE.Texture): [number, number] | null {
  const image = texture.image as { width?: number; height?: number } | null | undefined;
  return image?.width && image.height ? [image.width, image.height] : null;
}

function inside([x, y]: Vec2, polygon: Vec2[]) {
  let hit = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [ax, ay] = polygon[i]!, [bx, by] = polygon[j]!;
    if ((ay > y) !== (by > y) && x < ax + (y - ay) / (by - ay) * (bx - ax)) hit = !hit;
  }
  return hit;
}

/** The walls the viewer draws on a floor: the published ones after its masks and reviewed corrections. */
export function displayedWalls(map: Map3D, floor: Map3DFloor) {
  const masks = detailContent(map.map, floor)?.suppress.map(item => item.outline) ?? [];
  return displayedPlan(map, floor, masks, true).shown.walls;
}

/**
 * The pack floor as drawn on this published floor: scaled, and stopped at the walls the
 * viewer shows. Without `map` it can only stop at the published walls.
 */
export function drawnFloor(floor: Map3DFloor, source: FloorSource, project: Projector, map?: Map3D): FloorPack {
  const walls = map ? displayedWalls(map, floor) : floor.walls;
  const phantoms = source.data.phantomWalls.map(wall => ({ a: project(wall.a), b: project(wall.b) }));
  return arrangeFloor(source.data, sheetWalls(project, splitPhantoms(walls, phantoms).painted));
}

const covers = (polygons: Vec2[][]) => polygons.length ? (x: number, y: number) => polygons.some(polygon => inside([x, y], polygon)) : null;

/** Each published floor's cells its pack marks as no stair, for the floors beside the dressed one. */
export function packPhantoms(map: Map3D, slug: string, floors: FloorPack[]) {
  return map.floors.map(floor => {
    const data = floors.find(entry => entry.source.floor === floor.name);
    const project = data?.phantomStairs?.length ? packProjector(map, floor, slug, data.source) : null;
    return project ? covers(data!.phantomStairs!.map(polygon => polygon.map(project))) : null;
  });
}

/** Each published floor's voids in world metres, for the floors whose sheet matches the pack's. */
export function packVoids(map: Map3D, slug: string, floors: FloorPack[]): (Vec2[][] | undefined)[] {
  return map.floors.map(floor => {
    const data = floors.find(entry => entry.source.floor === floor.name);
    const project = data?.voids?.length ? packProjector(map, floor, slug, data.source) : null;
    return project ? data!.voids!.map(polygon => polygon.map(project)) : undefined;
  });
}

/** The pack floor as drawn, for a sheet of the expected size; null otherwise. */
export function sheetFloor(map: Map3D, floor: Map3DFloor, source: FloorSource, texture: THREE.Texture) {
  const size = sheetSize(texture);
  const project = size ? packProjector(map, floor, source.slug, source.data.source, size) : null;
  return size && project ? { size, project, data: drawnFloor(floor, source, project, map) } : null;
}

export type SheetFloor = NonNullable<ReturnType<typeof sheetFloor>>;

/** Finishes for the floor, only for the expected sheet at its traced size. */
export function prepareShading(map: Map3D, floor: Map3DFloor, source: FloorSource, texture: THREE.Texture,
  anisotropy: number): Shading | null {
  const steps = shadingSteps(map, floor, source, texture, anisotropy);
  for (;;) {
    const next = steps.next();
    if (next.done) return next.value;
  }
}

/** `prepareShading` in slices. `drawn` saves placing the floor a second time. */
export function* shadingSteps(map: Map3D, floor: Map3DFloor, source: FloorSource, texture: THREE.Texture,
  anisotropy: number, drawn?: SheetFloor | null): Generator<undefined, Shading | null, void> {
  try {
    const own = drawn ?? sheetFloor(map, floor, source, texture);
    if (!own) return null;
    yield undefined;
    return yield* createShadingSteps(floor, own.data, anisotropy, own.size);
  } catch (error) {
    console.warn('Detailed finishes failed; keeping the published view.', error);
    return null;
  }
}

/** Everything that stands on the finishes. Null when any part cannot be built. */
export function buildDetailedScene(map: Map3D, index: number, source: FloorSource, texture: THREE.Texture, shading: Shading,
  interior: boolean, build: typeof buildProps = buildProps): DetailedScene | null {
  const steps = sceneSteps(map, index, source, texture, shading, interior, { build });
  for (;;) {
    const next = steps.next();
    if (next.done) return next.value;
  }
}

/** Props take the same baked pools as the floor and walls around them. */
function lightProps(props: DetailProps, shading: Shading) {
  props.group.traverse(object => {
    const material = (object as THREE.Mesh).material as THREE.Material & { isMeshStandardMaterial?: boolean } | undefined;
    if (!material?.isMeshStandardMaterial) return;
    material.onBeforeCompile = shading.lit;
    material.customProgramCacheKey = () => 'detail-lit';
    material.needsUpdate = true;
  });
}

/**
 * `buildDetailedScene` in slices. While `staged` answers true it also yields a scene with the
 * furnishings of each finished step; those share the flights and plinth, and each is the
 * caller's to dispose. The returned scene is the same as the one-shot build.
 */
export function* sceneSteps(map: Map3D, index: number, source: FloorSource, texture: THREE.Texture, shading: Shading,
  interior: boolean, options: { drawn?: SheetFloor | null; staged?: () => boolean; build?: typeof buildProps } = {}): SceneSteps {
  const floor = map.floors[index];
  const size = sheetSize(texture);
  const project = floor && size ? packProjector(map, floor, source.slug, source.data.source, size) : null;
  if (!floor || !project) return null;
  const owned: { dispose(): void }[] = [];
  const dispose = () => owned.forEach(item => item.dispose());
  let builder: ReturnType<typeof propBuilder> | undefined;
  let done = false;
  try {
    const data = options.drawn?.data ?? drawnFloor(floor, source, project, map);
    const covered = blueprintStairs(map).flatMap((stair, k) => {
      const well = redrawn(stair, index, data.stairwells);
      return well ? [{ k, well, stair: { ...stair, columns: uncoveredColumns(stair, well) } }] : [];
    });
    const wells = [...new Set(covered.map(entry => entry.well))];
    let flights: DetailedScene['flights'] = null;
    if (wells.length) {
      flights = { covered: new Set(covered.map(entry => entry.k)), built: buildStairs(floor.zBase, wells, shading.lit, covered) };
      owned.push(flights.built);
    }
    // Cells a prop draws are hidden only while that prop is on stage.
    const hidden = [...data.phantomStairs ?? [], ...interior ? data.modelledStairs ?? [] : []].map(polygon => polygon.map(project));
    const phantomStair = covers(hidden);
    const outlines = [floor.footprint, ...(data.extraFloor ?? []).map(polygon => polygon.map(project))];
    const strays: DetailedScene['strays'] = new Map();
    blueprintStairs(map).forEach((stair, k) => {
      if (!stair.drawFlight || stair.from !== index && stair.to !== index) return;
      // From above only the upper treads are drawn.
      const stray = strayCells(stair.to === index ? upperStairTreads(stair, floor.zBase) : stair, floor.zBase, outlines);
      if (stray) strays.set(k, stray);
    });
    // Anything built below this floor shows through its openings, so only the lowest floor is solid.
    const plinth = buildPlinth(floor.footprint, floor.zBase, !map.floors.some(other => other.zBase < floor.zBase));
    owned.push(plinth);
    yield undefined;

    const scene = (props: DetailProps | null, release: () => void, free: () => void): DetailedScene =>
      ({ index, texture, shading, props, flights, phantomStair, strays, plinth, release, dispose: free });

    let props: DetailProps | null = null;
    if (interior) {
      const records = data.props.filter(record => !pendant(record));
      const incomplete = (failed: string[]) => Error(`Props incomplete: ${failed.join(', ')}`);
      if (options.build && options.build !== buildProps) {
        props = options.build({ ...data, props: records }, floor.zBase, project, source.builders);
        if (!props) throw Error('No props were built');
        owned.push(props);
        if (props.failed.length) throw incomplete(props.failed);
      } else {
        builder = propBuilder(data, floor.zBase, project, source.builders);
        const steps = options.staged ? propStages(data, records, project) : [records];
        const shown: typeof records = [];
        for (let step = 0; step < steps.length; step++) {
          for (const record of steps[step]!) {
            if (!builder.add(record)) throw incomplete([record.id]);
            shown.push(record);
            yield undefined;
          }
          // Nothing to show after the last step, or when a later step adds nothing.
          if (!options.staged?.() || !steps.slice(step + 1).some(list => list.length)) continue;
          yield undefined;
          const part = builder.assemble(records.filter(record => shown.includes(record)), false);
          lightProps(part, shading);
          yield scene(part, () => part.release(), () => part.dispose());
        }
        builder.textiles();
        yield undefined;
        props = builder.assemble(records);
        owned.push(props);
        if (props.failed.length) throw incomplete(props.failed);
      }
      lightProps(props, shading);
    }
    done = true;
    return scene(props, () => { props?.release(); flights?.built.release(); plinth.release(); }, dispose);
  } catch (error) {
    console.warn('Detailed floor unavailable; keeping the published view.', error);
    return null;
  } finally {
    builder?.dispose();
    // Also when the caller abandons the build half way.
    if (!done) dispose();
  }
}
