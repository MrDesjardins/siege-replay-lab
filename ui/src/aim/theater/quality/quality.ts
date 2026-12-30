import type { Map3D, Map3DFloor } from '../../types';
import type { FloorPack } from './pack.ts';

export type RenderQuality = 'tactical' | 'detailed';
/** Loading can show either the published view or the finished steps of the Detailed floor. */
export type DetailedCoverage = 'inactive' | 'partial' | 'isolated' | 'loading' | 'unavailable';

/** A published floor a pack floor was traced for. The loaded sheet's size is checked later. */
export function dressable(map: Pick<Map3D, 'registration'>, floor: Map3DFloor, source: FloorPack['source']) {
  return map.registration.status === 'fitted' && floor.name === source.floor && floor.sheet === source.sheet
    && floor.image === source.image && floor.imageCorners?.length === 4;
}

const footprintArea = (ring: readonly (readonly number[])[]) => Math.abs(ring.reduce(
  (sum, p, i) => sum + p[0]! * ring.at(i - 1)![1]! - ring.at(i - 1)![0]! * p[1]!, 0)) / 2;

/**
 * A floor far smaller than the map's largest, such as a tower. Blanking everything around it
 * would leave a camera that is looking elsewhere with an empty picture.
 */
export function tinyFloor(floors: readonly Pick<Map3DFloor, 'footprint'>[], index: number) {
  const areas = floors.map(floor => footprintArea(floor.footprint ?? []));
  return areas[index]! < Math.max(...areas) / 4;
}

/**
 * Which floor to dress, one at a time: the isolated one if a pack covers it, else the
 * lowest covered floor on stage. It counts as isolated only when nothing else is drawn.
 */
export function detailedPresentation(quality: RenderQuality | undefined, floors: readonly number[],
  states: readonly string[], seeThrough: readonly number[], isolated: number | null = null) {
  const onStage = quality === 'detailed' ? floors.filter(i => states[i] === 'active' && !seeThrough.includes(i)) : [];
  const floor = isolated !== null && onStage.includes(isolated) ? isolated : onStage.length ? Math.min(...onStage) : -1;
  const coverage: DetailedCoverage = floor < 0 ? 'inactive'
    : isolated !== floor || states.some((state, i) => i !== floor && state !== 'hidden') ? 'partial' : 'isolated';
  return { floor, coverage };
}
