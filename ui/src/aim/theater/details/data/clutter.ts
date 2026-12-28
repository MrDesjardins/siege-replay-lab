import type { Vec2 } from '../../../types';
import type { DetailSheet } from '../types.ts';

// Scenery that the extractor traced as walls, outlined on each print by eye.
// A wall goes only when both of its ends are inside one outline, so an outline
// never cuts through a building. Coordinates are 1600x900 sheet pixels.
type Box = [number, number, number, number];
type Outline = [number, number][];

const box = ([x0, y0, x1, y1]: Box): Outline => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];

// Areas listed so far per sheet, so a second call for one sheet keeps its ids unique.
const listed = new Map<string, number>();

function scenery(map: string, sheet: number, floor: string, label: string, cue: string,
  areas: (Box | Outline)[], footprint?: Outline): DetailSheet {
  const id = `${map}-${sheet}-scenery`, first = listed.get(id) ?? 0;
  listed.set(id, first + areas.length);
  return {
    map, sheet, floor, image: `/blueprints/${map}-${sheet}.jpg`, size: [1600, 900], references: [],
    items: [
      ...areas.map((area, i) => ({
        kind: 'suppress' as const, id: `${id}-${first + i + 1}`, label, cue,
        outline: (typeof area[0] === 'number' ? box(area as Box) : area) as Vec2[],
      })),
      ...(footprint ? [{
        kind: 'footprint' as const, id: `${id}-footprint`, label: 'Floor fill without scenery',
        cue, outline: footprint as Vec2[],
      }] : []),
    ],
  };
}

const HULL: Outline = [[761, 532], [775, 508], [800, 501], [1150, 501], [1200, 505], [1230, 520],
  [1240, 532], [1230, 545], [1200, 556], [1150, 562], [800, 561], [775, 556]];
const AIRFRAME = 'White wings, tail and boarding stairs outside the fuselage hull';
// Above, below and behind the fuselage.
const OFF_HULL: Box[] = [[0, 0, 1600, 497], [0, 565, 1600, 900], [0, 0, 750, 900],
  [730, 535, 766, 545], [754, 508, 761, 512]];
// Strokes on the nose ahead of the forward bulkhead, on B and 1F only.
const NOSE: Box[] = [[750, 505, 775, 546], [750, 508, 783, 536], [779, 525, 798, 531]];

const ALL: Box = [0, 0, 1600, 900];
const ROOF = 'Roof tiles, plant and neighbouring scenery; no wall is printed on this roof';
const CITY = 'Helipad, tower crown and city roofs left of the building';

export const clutter: DetailSheet[] = [
  scenery('closequarter', 1, '1F', 'Outdoor props', 'Vehicles, crates and paving outside the printed building',
    [[0, 0, 561, 900], [1140, 0, 1600, 900], [540, 720, 630, 900], [0, 680, 600, 900], [0, 652, 573, 658],
      [590, 145, 620, 160], [600, 775, 660, 820], [1125, 745, 1160, 790]],
    [[632, 64], [731, 64], [731, 50], [802, 50], [802, 119], [919, 119], [923, 123], [1072, 123], [1072, 327],
      [1113, 327], [1113, 565], [951, 565], [951, 619], [917, 619], [917, 677], [865, 677], [865, 781], [721, 781],
      [721, 804], [662, 804], [662, 700], [635, 700], [635, 669], [565, 669], [565, 596], [596, 596], [596, 338],
      [658, 338], [658, 208], [632, 208]]),
  scenery('closequarter', 2, '2F', 'Outdoor props', 'Vehicles, crates and paving outside the printed building',
    [[0, 0, 548, 900], [0, 0, 580, 352], [1165, 0, 1600, 900], [0, 720, 655, 900], [0, 590, 560, 600],
      [0, 612, 570, 620], [0, 625, 570, 699], [0, 710, 556, 718], [740, 815, 840, 860], [1140, 135, 1190, 160],
      [1125, 745, 1160, 790]],
    [[632, 64], [731, 64], [731, 50], [802, 50], [802, 102], [1092, 102], [1092, 273], [1096, 327], [1162, 327],
      [1162, 465], [1135, 465], [1135, 581], [1104, 581], [1104, 627], [1031, 627], [1031, 719], [1000, 792],
      [721, 792], [721, 812], [662, 812], [662, 712], [562, 712], [562, 596], [588, 596], [588, 519], [546, 519],
      [546, 358], [592, 342], [592, 108], [627, 96]]),
  scenery('skyscraper', 1, '1F', 'City backdrop and roof plant', CITY, [[0, 0, 385, 900], [1055, 770, 1160, 815]]),
  scenery('skyscraper', 2, '2F', 'City backdrop and roof plant', CITY, [[0, 0, 385, 900], [1055, 770, 1160, 815]]),
  scenery('skyscraper', 3, 'Roof', 'City backdrop', CITY, [[0, 0, 385, 900], [1428, 0, 1600, 900]], []),
  scenery('plane', 1, 'B', 'Airframe and apron', AIRFRAME, [...OFF_HULL, ...NOSE], HULL),
  scenery('plane', 2, '1F', 'Airframe and apron', AIRFRAME, [...OFF_HULL, ...NOSE], HULL),
  scenery('plane', 3, '2F', 'Airframe and apron', AIRFRAME, OFF_HULL, HULL),
  scenery('plane', 4, 'Roof', 'Airframe and apron', AIRFRAME, [[0, 0, 1600, 900]], HULL),
  scenery('yacht', 2, '1F', 'Deck fittings and furniture', 'Short strokes on the open deck and on furniture',
    [[705, 405, 745, 431], [714, 410, 722, 436], [712, 536, 730, 562], [705, 543, 740, 553], [1114, 541, 1142, 562],
      [1140, 498, 1175, 510], [1115, 410, 1136, 420], [928, 512, 965, 540], [848, 470, 858, 510]]),
  scenery('yacht', 3, '2F', 'Deck fittings and furniture', 'Lifeboat davits, bow fittings and furniture',
    [[870, 395, 1040, 430], [1080, 475, 1105, 510], [1115, 515, 1145, 550]]),
  scenery('yacht', 4, '3F', 'Deck fittings and furniture', 'Short strokes on the open deck and on furniture',
    [[975, 405, 1015, 420], [975, 545, 1015, 560], [985, 500, 1010, 530]]),
  scenery('emeraldplains', 2, '2F', 'Garden stroke', 'A single stroke on the lawn', [[505, 805, 535, 845]]),
  scenery('skyscraper', 1, '1F', 'Garden stone', 'Strokes on a stepping stone in the garden', [[795, 270, 830, 300]]),
  scenery('themepark', 3, 'Roof', 'Roof and grounds scenery', ROOF, [ALL]),
  scenery('emeraldplains', 3, 'Roof', 'Roof and grounds scenery', ROOF, [ALL]),
  scenery('stadiumalpha', 5, 'Roof', 'Stadium stands and track', ROOF, [ALL]),
  scenery('stadiumalpha', 4, 'B', 'Stadium stands and track', 'Arcs of the stands left of the building',
    [[0, 0, 500, 900]]),
  scenery('emeraldplains', 2, '2F', 'Terrace and floor debris', 'A terrace edge and strokes on loose debris',
    [[392, 140, 418, 263], [598, 485, 625, 530]]),
  scenery('consulate', 3, '2F', 'Balcony stroke', 'A diagonal across the balcony paving', [[935, 675, 990, 705]]),
  scenery('border', 2, '2F', 'Furniture', 'Short strokes on furniture', [[515, 575, 612, 640]]),
  scenery('house', 4, 'Roof', 'Roof and grounds scenery', ROOF, [ALL]),
  scenery('tower', 4, 'Roof', 'Roof scenery', ROOF, [ALL]),
  scenery('stadiumbravo', 1, 'Roof', 'Stadium roof scenery', ROOF, [ALL]),
  scenery('yacht', 5, 'Roof', 'Hull and deck contours', ROOF, [ALL]),
  scenery('oregon', 2, '1F', 'Yard prop', 'A stroke on a cart in the yard', [[700, 342, 740, 360]]),
  scenery('coastline', 3, 'Roof', 'Roof pipes', ROOF, [ALL]),
  scenery('bank', 4, 'Roof', 'Roof plant and debris', ROOF, [ALL]),
  scenery('favela', 5, 'Roof', 'Roof and alley scenery', ROOF, [ALL]),
  scenery('themepark', 1, '1F', 'Grounds strokes', 'Strokes on the ground below the building', [[600, 621, 1050, 632]]),
  scenery('themepark', 2, '2F', 'Grounds strokes', 'Strokes on the ground below the building', [[600, 621, 1050, 632]]),
];
