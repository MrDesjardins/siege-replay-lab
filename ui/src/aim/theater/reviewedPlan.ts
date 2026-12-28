import type { Map3D, Map3DFloor, Map3DWall, Vec2 } from '../types';
import { sheetProjector } from './details/projection.ts';
import { sheetReview } from './sheetReview.ts';

// Centres in original sheet pixels, from repeated near-level crossings.
// Do not bind overrides to generated span numbers or to a replay owner.
const doorways: Record<string, Vec2[]> = {
  'lair/B': [[894,528],[1018,443],[1036,519],[1036,542],[979,553]],
  'lair/1F': [[938,507]],
  'lair/2F': [[853,517],[937,517],[991,432],[1020,536],[1010,551],[1020,458],[981,468]],
  'coastline/1F': [[866,600],[954,383],[447,230],[1043,259],[917,325],[695,356],[695,590],[770,588]],
  'coastline/2F': [[850,264],[851,642]],
  'outback/1F': [[587,361],[807,546],[901,640],[602,331]],
  'outback/2F': [[596,276],[717,337],[765,337],[890,479],[948,549],[1041,440],
    [746,234],[650,308],[651,366],[928,273],[928,372],[1026,519]],
};

type Span = Pick<Map3DWall, 'a' | 'b'>;
const disputedWalls: Record<string, [Vec2, Vec2][]> = {
  // Full-rate Nighthaven R3 crosses both strokes, including the return at 127.941 s.
  // Endpoints are what is left after the 2026-12-16 openings.
  'nighthaven/1F': [[[975.9,333.8],[1018,333.8]], [[981.4,332],[981.4,357.3]]],
};
// Legacy published spans traced from the printed bomb-site diamonds. Match
// both endpoints on the original sheet to preserve nearby real walls.
const objectiveSpans: Record<string, [Vec2, Vec2][]> = {
  'nighthaven/B': [[[810.5,505],[810.5,518]], [[932,550],[932,563]]],
  'nighthaven/1F': [[[1092,400],[1092,413]], [[805.7,493.5],[805.7,504.5]],
    [[893.2,549.5],[893.3,538.5]], [[1070,353.8],[1085.7,343.4]]],
  'nighthaven/2F': [[[847.6,443.5],[847.7,454.5]], [[914,501],[914,514]]],
};
export const uncertainWallColor = '#efbc72';
export const uncertainWallLegend = 'Dashed amber lines mark uncertain wall geometry.';

type Shown = Pick<Map3DFloor, 'walls' | 'windows' | 'hatches'>;

/** The hand-reviewed corrections, then the reviewed sheet data (doorways, windows, false panels). */
export function reviewedPlan(map: Map3D, floor: Map3DFloor, shown: Shown) {
  return sheetReview(map, floor, handReviewedPlan(map, floor, shown));
}

/** Without the reviewed sheet data: the input of the research script that proposes it. */
export function handReviewedPlan(map: Map3D, floor: Map3DFloor, shown: Shown) {
  const key = map.map + '/' + floor.name;
  const project = sheetProjector(floor.imageCorners, { width: 1600, height: 900 });
  const rails: Map3DWall[] = [];
  const sills: Map3DWall[] = [];
  const passages: Span[] = [];
  const doorFrames: Span[] = [];
  const uncertain: Map3DWall[] = [];
  const objectives = floor.image === `/blueprints/nighthaven-${floor.sheet}.jpg` ? objectiveSpans[key] : undefined;
  const fitted = map.registration.status === 'fitted';
  if (fitted) {
    for (const {floor: name, a, b, open, reviewedDoor} of map.registration.passages?.spans ?? []) {
      if (name !== floor.name || !reviewedDoor) continue;
      const dx = b[0] - a[0], dy = b[1] - a[1], length = Math.hypot(dx, dy);
      if (!(length > 0) || open[0] < 0 || open[1] > length + .001 || !(open[1] > open[0])) continue;
      const at = (distance: number): Vec2 => [a[0] + dx * distance / length, a[1] + dy * distance / length];
      const span = { a: at(open[0]), b: at(Math.min(open[1], length)) };
      passages.push(span);
      doorFrames.push(span);
    }
  }
  const cooking = fitted && key === 'kafe/1F' && floor.sheet === 1 && floor.image === '/blueprints/kafe-1.jpg';
  if (!project || (!cooking && !objectives && !(fitted && (doorways[key] || disputedWalls[key])))) {
    return { ...shown, rails, sills, passages, doorFrames, uncertain };
  }
  const near = ([x,y]: Vec2, p: Vec2) => {
    const [u,v] = project(p);
    return Math.hypot(x-u,y-v) < .22;
  };
  const doors = fitted ? doorways[key] ?? [] : [];
  const windows = shown.windows?.filter(window => {
    const {a,b} = window;
    if (!doors.some(p => near([(a[0]+b[0])/2,(a[1]+b[1])/2], p))) return true;
    passages.push(window);
    doorFrames.push(window);
    return false;
  });
  const segment = (a: Vec2, b: Vec2, thickness: number): Map3DWall =>
    ({ a: project(a), b: project(b), kind: 'solid', thickness });
  const matches = (w: Span, a: Vec2, b: Vec2) =>
    (near(w.a,a) && near(w.b,b)) || (near(w.a,b) && near(w.b,a));
  const walls = shown.walls.flatMap(w => {
    if (w.kind === 'breakable' && objectives?.some(([a, b]) => matches(w, a, b))) return [];
    if (!fitted || w.kind !== 'solid') return [w];
    if (disputedWalls[key]?.some(([a, b]) => matches(w, a, b))) {
      uncertain.push(w);
      return [];
    }
    // Parallel backing stroke of the reviewed Coastline 1F opening. Keep adjacent
    // spans intact; display only. Outback 2F's is opened in the data since 2026-12-16.
    if (key === 'coastline/1F' && matches(w,[857,601.5],[875,601.5])) return [];
    // Player-reported Outback exterior guard: the data opens its printed door,
    // and the two pieces either side are a low guard, not a wall.
    if (key === 'outback/2F' && matches(w,[853,251],[875.9,251])) {
      rails.push(segment([858,251],[875.9,251],.1));
      passages.push(segment([875.9,251],[897.7,251],.1));
      return [];
    }
    if (key === 'outback/2F' && matches(w,[897.7,251],[936,251])) {
      rails.push(segment([897.7,251],[929,251],.1));
      return [];
    }
    if (key === 'coastline/1F' && matches(w,[757,430],[845,430])) {
      // Repeated raised crossings at the corridor edge. Keep the adjoining
      // sections intact. This is static display geometry, never a timed hole.
      sills.push(segment([785,430],[812,430],w.thickness));
      return [segment([757,430],[785,430],w.thickness),segment([812,430],[845,430],w.thickness)];
    }
    return [w];
  });
  if (cooking) {
    // Kitchen Cooking: retain the printed soft panels even where the trace
    // cleanup discarded isolated dashes. Leave the observed crossings open.
    const spans: [Vec2, Vec2, Map3DWall['kind']][] = [
      [[960,486],[975,486],'solid'], [[975,486],[1002,486],'breakable'], [[1002,486],[1018,486],'solid'],
      [[1018,486],[1018,502],'solid'], [[1018,503],[1018,528],'breakable'], [[1018,528],[1018,535],'solid'],
      [[960,521],[960,548],'solid'], [[960,548],[969,548],'solid'], [[979,548],[989,548],'solid'],
    ];
    for (const [a,b,kind] of spans) {
      if (!walls.some(w => matches(w,a,b))) walls.push({ ...segment(a,b,.36), kind });
    }
  }
  return { ...shown, walls, windows, rails, sills, passages, doorFrames, uncertain };
}

// Conservative interiors only. Keep ambiguous approaches and stairs unnamed.
type Zone = [string, number, number, number, number];
const zones: Record<string, Zone[]> = {
  'coastline/1F': [
    ['Courtyard corridor',637,386,873,426], ['Courtyard corridor edge',784,426,817,449],
    ['Courtyard',703,449,838,556], ['Lobby',850,430,994,590],
    ['Kitchen / Service',699,236,837,325], ['Kitchen / Service',849,237,910,375],
    ['Sunrise Bar',457,280,626,374], ['Blue Bar',540,436,688,531],
  ],
  'coastline/2F': [
    ['Hookah / Billiards',542,279,626,424], ['Hookah / Billiards',542,441,690,535],
    ['Hallway',704,389,840,427],
    ['Hallway',855,391,893,607],
  ],
  'outback/2F': [
    ['Laundry / Piano',658,259,739,332], ['Laundry / Piano',755,219,848,301], ['Exterior landing',861,210,924,249],
    ['Garage',902,560,1022,710], ['Party / Office',939,402,1017,472], ['Party / Office',901,485,1017,540],
  ],
  'lair/2F': [
    ['Master Office / R6',929,471,975,511], ['Master Office / R6',987,466,1016,505],
  ],
};

export function roomAt(map: Map3D | null | undefined, floor: string | null, x: number, y: number) {
  if (!map || map.registration.status !== 'fitted' || !floor) return null;
  const areas = zones[map.map + '/' + floor];
  const corners = map.floors.find(f => f.name === floor)?.imageCorners;
  if (!areas || !corners) return null;
  const [a,b,,d] = corners;
  const dx = x-a[0], dy = y-a[1], ux = b[0]-a[0], uy = b[1]-a[1], vx = d[0]-a[0], vy = d[1]-a[1];
  const det = ux*vy-uy*vx;
  const u = 1600*(dx*vy-dy*vx)/det, v = 900*(dy*ux-dx*uy)/det;
  return areas.find(([,l,t,r,b]) => u >= l && u < r && v >= t && v < b)?.[0] ?? null;
}
