/**
 * Capture page for Detailed packs: the viewer's own Theater3D on one floor in Clean view,
 * with saved track positions for figures. Built into out/ by render-pack.mjs, which
 * serves it to a headless browser; it is not part of the app.
 */
import { createRoot } from 'react-dom/client';
import Theater3D from '../../src/aim/theater/Theater3D';
import { PlaybackClock } from '../../src/aim/theater/clock';
import { sheetProjector } from '../../src/aim/theater/details/projection';
import { loadPack } from '../../src/aim/theater/quality/maps/registry';
import { previewPack } from '../../src/aim/theater/quality/maps/ready';
import type { EngagementActor, Map3D, PlayableEngagement, Vec2 } from '../../src/aim/types';

interface Request {
  map: string;
  floor: string;
  /** A second floor drawn see-through above, as follow mode does. */
  above?: string;
  gated?: boolean;
  /** Blueprint props switched off. */
  bare?: boolean;
  t0: number;
  t: number;
  t1: number;
  actors: EngagementActor[];
}
const view = window as unknown as { __request: Request; __floor?: unknown; __coverage?: unknown; __error?: string };
const nothing = () => {};

const extent = (points: Vec2[]) => {
  const xs = points.map(p => p[0]), ys = points.map(p => p[1]);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  return { centre: [(x0 + x1) / 2, (y0 + y1) / 2], size: [x1 - x0, y1 - y0] };
};

async function start() {
  const request = view.__request;
  // Capture and checks only: the app offers a pack once ready.ts lists it.
  if (!request.gated) previewPack(request.map);
  const map = await (await fetch(`/api/aim/map3d/${request.map}`)).json() as Map3D;
  const index = map.floors.findIndex(floor => floor.name === request.floor);
  const floor = map.floors[index];
  const data = (await loadPack(request.map)).pack.floors.find(entry => entry.source.floor === request.floor);
  if (!floor || !data) throw Error(`No ${request.floor} in the ${request.map} map and pack`);
  const project = sheetProjector(floor.imageCorners, { width: data.source.size[0], height: data.source.size[1] })!;
  const pack = (await loadPack(request.map)).pack;
  // Openings of this floor and of the one drawn above it, for close-ups.
  const voids = pack.floors.filter(entry => [request.floor, request.above].includes(entry.source.floor))
    .flatMap(entry => (entry.voids ?? []).map(polygon => extent(polygon.map(project))));
  view.__floor = { zBase: floor.zBase, voids, ...extent(floor.footprint),
    rooms: Object.fromEntries(Object.entries(data.rooms).map(([id, polygon]) => [id, extent(polygon.map(project))])) };
  const clock = new PlaybackClock(request.t0, request.t1, request.t);
  const detail = {
    engagement: { id: 0, round: 1, matchId: 'capture', t: request.t }, map: request.map, events: [], actors: request.actors,
    window: { t0: request.t0, t1: request.t1, contactT: null, killT: null },
    series: { yawError: [], distance: [], speed: [] },
  } as unknown as PlayableEngagement;
  createRoot(document.getElementById('root')!).render(
    <div className="aim-stage">
      <Theater3D map={map} detail={detail} clock={clock} preset="orbit" renderQuality="detailed" cleanView
        showRoomLabels={false} presetNonce={0} floorMode={request.above ? 'auto' : index} isolateFloor={!request.above}
        showOthers showInterior={!request.bare} selected={null}
        eventAt={() => null} onSelect={nothing} onDeselect={nothing} onPreset={nothing}
        onDetailedCoverage={state => { view.__coverage = state; }} />
    </div>,
  );
}

start().catch(error => { view.__error = String(error); console.error(error); });
