/**
 * One entry per CommonKind: the variant list, the sensible size range and what H means.
 * The tests, the contact sheets and docs/research/maps/COMMON_PROPS.md read this file.
 * Sizes are [L, W, H] metres: L along +X (back to front), W along +Y (side to side).
 */
import type { CommonKind } from '../../pack.ts';

export type Triple = [number, number, number];

export interface KindSpec {
  min: Triple;
  typical: Triple;
  large: Triple;
  /** `variant % variants.length` picks one. */
  variants: string[];
  /** What H means and which way the model faces, for map artists. */
  note: string;
  /** Triangle ceiling per instance at any size in range. */
  budget: number;
}

const spec = (min: Triple, typical: Triple, large: Triple, variants: string[], note: string, budget = 4000): KindSpec =>
  ({ min, typical, large, variants, note, budget });

export const SPECS: Record<CommonKind, KindSpec> = {
  table: spec([.6, .6, .65], [1.4, .85, .76], [2.6, 1.3, 1.1], ['wood plank', 'steel workshop', 'dining with cloth', 'dark conference'],
    'Top at min(.76, H). Set H .9 or more to get things on the table.', 6000),
  roundTable: spec([.6, .6, .65], [1, 1, .9], [1.8, 1.8, 1.1], ['wood pedestal', 'cafe metal', 'dining with cloth'],
    'Top at min(.76, H); H .9 or more dresses it.', 6000),
  coffeeTable: spec([.4, .6, .3], [.6, 1.1, .55], [.9, 1.6, .7], ['wood with shelf', 'dark metal frame', 'rustic trunk'],
    'Top at min(.45, H); H .52 or more dresses it.'),
  desk: spec([.55, .9, .68], [.75, 1.5, 1.2], [1, 2.2, 1.3], ['office with laptop', 'wood executive', 'steel field desk'],
    'Sitter side is +X. Top at min(.76, H); H .76 = bare, 1.2 = lamp, screen and papers.', 6000),
  monitorDesk: spec([.6, 1, 1.1], [.8, 1.6, 1.3], [1.1, 2.6, 1.6], ['office dual screens', 'gaming rig', 'security console'],
    'Sitter side is +X, screens face +X. H is the top of the screens.', 6000),
  chair: spec([.4, .4, .8], [.5, .5, .92], [.65, .65, 1.1], ['wood ladder-back', 'plastic stacking', 'leather dining', 'steel folding'],
    'Sitter faces +X, backrest at -X. H is the backrest top.'),
  officeChair: spec([.5, .5, .9], [.65, .65, 1.1], [.75, .75, 1.35], ['black mesh task', 'leather executive', 'grey fabric no arms'],
    'Sitter faces +X. H is the backrest top.', 6000),
  stool: spec([.3, .3, .4], [.4, .4, .7], [.55, .55, .85], ['padded bar stool', 'wood', 'steel industrial'], 'H is the seat top.'),
  sofa: spec([.75, 1.2, .7], [.95, 2.1, .85], [1.2, 3.2, 1.1], ['grey fabric', 'brown tufted leather', 'teal velvet', 'red rustic'],
    'L is the depth (~.95), W the length. Seats face +X, back at -X.', 12000),
  armchair: spec([.7, .65, .75], [.9, .9, .95], [1.1, 1.2, 1.2], ['leather club', 'fabric wingback', 'mustard modern'],
    'Faces +X.', 6000),
  bench: spec([.35, .8, .4], [.5, 1.6, .85], [.7, 3, 1], ['wood slats', 'locker-room steel', 'upholstered'],
    'W is the length. Seat at min(.45, H); a backrest at -X appears when H is .7 or more.'),
  bed: spec([1.8, .8, .5], [2.05, 1.5, 1.1], [2.3, 2.1, 1.8], ['hotel double', 'rustic quilt', 'steel cot', 'bunk'],
    'L is the length, headboard at -X, foot at +X. H is the headboard top; bunk needs H 1.5 (below that variant 3 is an olive army cot).', 12000),
  nightstand: spec([.35, .35, .45], [.45, .5, .95], [.6, .7, 1.1], ['wood', 'white', 'dark two-drawer'],
    'Faces +X. Top at min(.55, H); H .9 adds a lamp.'),
  wardrobe: spec([.45, .8, 1.7], [.6, 1.5, 2.1], [.75, 3, 2.5], ['wood panel doors', 'white sliding mirror', 'antique armoire'], 'Doors face +X.'),
  dresser: spec([.4, .8, .7], [.5, 1.2, 1.3], [.65, 2, 1.6], ['wood', 'white', 'dark with mirror'],
    'Drawers face +X. Top at min(.85, H); headroom gets ornaments, and H 1.25 or more gives variant 2 its mirror.', 5000),
  bookshelf: spec([.25, .6, .9], [.35, 1.2, 2], [.6, 3, 2.6], ['wood', 'white with ornaments', 'dark library', 'office binders'],
    'L is the depth (~.35), W the length. Open side faces +X.', 8000),
  openShelving: spec([.35, .8, 1], [.5, 1.5, 2], [.9, 3.5, 2.6], ['steel warehouse', 'wood pantry', 'archive boxes', 'pots and pans'],
    'L is the depth, W the length. Stock is inside H.', 8000),
  filingCabinet: spec([.5, .35, .7], [.65, .5, 1.32], [.75, 1.6, 1.8], ['grey', 'beige', 'olive'],
    'Drawers face +X. Wide footprints become a row.'),
  locker: spec([.4, .35, 1.5], [.5, 1.2, 1.9], [.6, 3, 2.2], ['blue', 'grey', 'red'], 'Doors face +X; W sets the door count.'),
  cabinet: spec([.3, .5, .7], [.5, 1.1, .9], [.65, 2.4, 2.1], ['wood sideboard', 'steel storage', 'open dish hutch', 'wall cupboard'],
    'Faces +X. Variants 0-2 stand on the floor, H overall. Variant 3 hangs on the wall: H is its centre.', 5000),
  counter: spec([.5, .8, .85], [.7, 2, 1.35], [1, 5, 1.6], ['reception', 'painted shop', 'steel lab', 'stone-top wood'],
    'Customer side +X, staff side -X. Top at min(1.05, H); headroom gets till, screen and papers.', 5000),
  kitchenCounter: spec([.55, .6, .85], [.65, 2.4, 1.25], [.8, 5, 1.5], ['white modern', 'wood rustic', 'stainless commercial', 'green shaker'],
    'Doors face +X. Worktop at min(.92, H); H 1.25 adds kettle, jars, boards.', 6000),
  kitchenSink: spec([.55, .6, .85], [.65, 1.2, 1.2], [.8, 2.4, 1.5], ['stainless double', 'white farmhouse', 'commercial deep'],
    'Faces +X, tap at -X. H is the tap top; the rim is at min(.92, H - .07).', 5000),
  stove: spec([.55, .5, .85], [.65, .75, 1.1], [.8, 1.6, 2.3], ['stainless range', 'black cast iron', 'commercial with hood'],
    'Oven door faces +X. Hob at min(.92, H - .03); pots need H 1.1, the hood H 1.8.', 5000),
  fridge: spec([.55, .55, 1.4], [.7, .75, 1.85], [.85, 1.8, 2.1], ['stainless', 'white', 'drinks cooler'], 'Door faces +X. Wide footprints become a row.', 5000),
  barCounter: spec([.5, 1.2, 1], [.75, 3, 1.45], [1.1, 6, 1.8], ['dark wood brass rail', 'padded leather', 'industrial steel'],
    'Customer side +X. Top at min(1.1, H); H 1.4 adds taps, bottles and glasses.', 12000),
  displayCase: spec([.35, .6, .9], [.6, 1.4, 1.2], [.9, 3, 2.2], ['museum case', 'shop jewellery', 'trophy case'],
    'Front +X. Framed with no panes, so the contents show.', 5000),
  toilet: spec([.6, .35, .65], [.7, .42, .8], [.8, .6, 1.2], ['porcelain', 'steel'], 'Tank at -X, bowl toward +X.'),
  washbasin: spec([.4, .45, .85], [.5, .7, 1.9], [.65, 2, 2], ['vanity with mirror', 'pedestal', 'steel trough'],
    'Tap at -X. Rim at min(.85, H - .07); H 1.6 or more adds the mirror. Wide vanities get two bowls.', 5000),
  bathtub: spec([1.4, .7, .5], [1.7, .8, .85], [2, 1.1, 1.2], ['built-in', 'clawfoot', 'wooden tub'],
    'L is the bath length, taps at the -X end.', 6000),
  shower: spec([.75, .75, 1.8], [.9, .9, 2.1], [1.6, 1.6, 2.4], ['curtain', 'framed screen', 'industrial open'],
    'Plumbing on the -X wall, entry at +X.', 5000),
  urinal: spec([.3, .35, 1], [.38, .45, 1.2], [.45, 2.4, 1.5], ['porcelain', 'steel'], 'Back at -X. Wide footprints become a row; steel with W .9 or more is a trough.'),
  tv: spec([.08, .6, .8], [.35, 1.3, 1.4], [.6, 2.2, 1.9], ['flat on stand', 'wall mounted', 'CRT on stand', 'big screen with speakers'],
    'Screen faces +X. Variants 0, 2, 3 stand on the floor, H overall. Variant 1 is on the wall: H is the screen centre.', 5000),
  serverRack: spec([.6, .55, 1.2], [.9, .6, 2], [1.2, 2.4, 2.3], ['black front door', 'grey open frame', 'network with cables'],
    'Front +X. Wide footprints become a row of racks.', 8000),
  arcade: spec([.6, .55, 1.5], [.8, .7, 1.8], [.95, 2.4, 2], ['red cabinet', 'blue cabinet', 'pinball'],
    'Player side +X. Wide footprints become a row.', 12000),
  piano: spec([.55, 1.3, .9], [1, 1.5, 1.2], [2.4, 1.7, 1.35], ['black upright', 'wood upright', 'black grand'],
    'Player at +X. Upright with L .95 or more includes the stool; variant 2 is a grand only with L 1.5 or more, otherwise an upright.', 12000),
  poolTable: spec([1.8, 1, .8], [2.5, 1.4, .9], [3, 1.7, 1.3], ['green felt', 'red felt', 'blue felt'],
    'L is the long axis. H includes balls and cues lying on the cloth.', 12000),
  fireplace: spec([.35, .9, .9], [.6, 1.6, 1.3], [.9, 2.6, 2.8], ['stone', 'brick', 'white mantel'],
    'Opening faces +X. H 1.8 or more adds the chimney breast.', 8000),
  radiator: spec([.08, .4, .4], [.14, 1, .7], [.25, 2, 1], ['cast iron', 'white panel'], 'Front +X, back to the wall. Stands on the floor, H is its top.', 6000),
  crate: spec([.4, .4, .3], [.8, .8, .7], [1.5, 1.5, 1.5], ['plank', 'military olive', 'flight case'], 'Single crate filling the footprint.'),
  crateStack: spec([.6, .6, .8], [1, 1.4, 1.5], [2, 3, 2.4], ['wooden', 'military', 'flight cases', 'open crates'],
    'Several crates, tallest reaching H.', 8000),
  boxStack: spec([.4, .4, .4], [.8, 1.2, 1.2], [1.5, 3, 2.2], ['cardboard', 'archive boxes', 'shrink-wrapped pallet'],
    'Several cartons, tallest reaching H.', 8000),
  barrel: spec([.4, .4, .6], [.65, .65, .95], [1.6, 1.6, 1.3], ['blue drum', 'wooden cask', 'red drum', 'rusty drum'],
    'A footprint about twice a barrel becomes a cluster.', 6000),
  pallet: spec([.8, .6, .12], [1.2, .8, .7], [1.5, 2.4, 1.6], ['bare stack', 'boxes', 'sacks'], 'H is the top of the load; loads need H .34, lower is a bare pallet.', 6000),
  toolChest: spec([.4, .5, .7], [.5, .8, 1.1], [.65, 1.8, 1.7], ['red rolling', 'black rolling', 'blue with top box'], 'Drawers face +X. Variant 2 has its top box only with H 1.25 or more.', 5000),
  workbench: spec([.55, 1, .85], [.75, 2, 1.9], [1, 4, 2.2], ['wood with pegboard', 'steel with vise', 'electronics'],
    'Worker side +X, pegboard at -X. Top at min(.9, H); H 1.5 or more adds the pegboard.', 6000),
  trashBin: spec([.25, .25, .35], [.45, .45, .7], [1.2, 1.6, 1.4], ['steel can', 'wheelie bin', 'office basket'],
    'Wide footprints of variant 1 become a row.'),
  generator: spec([.7, .5, .6], [1.2, .8, 1], [2.4, 1.2, 1.8], ['yellow portable', 'diesel set', 'boiler'], 'Control panel faces +X.', 6000),
  plant: spec([.25, .25, .35], [.5, .5, 1.2], [1.2, 1.2, 2.4], ['leafy', 'palm', 'fig tree', 'snake plant'], 'H overall, pot included.', 5000),
  floorLamp: spec([.3, .3, 1.2], [.45, .45, 1.6], [.7, .7, 2], ['drum shade', 'tripod', 'torchiere'], 'H overall.'),
  tableLamp: spec([.2, .2, .35], [.35, .35, 1.2], [.5, .5, 1.5], ['fabric shade', 'green banker', 'task lamp'],
    'H is the top of the shade above the floor; the lamp itself is at most .5 tall, so H 1.2 sits on a table.'),
  ceilingLamp: spec([.25, .25, 2], [.5, .5, 2.5], [1.4, 1.4, 3], ['pendant dome', 'fluorescent fitting', 'chandelier'],
    'Ceiling item: H is the middle of the lamp. A fluorescent runs along the longer side.'),
  wallLamp: spec([.1, .15, 1.4], [.25, .35, 1.9], [.35, .8, 2.4], ['sconce', 'caged lantern', 'red tube light', 'emergency light'],
    'Wall item: back at -X, H is the lamp centre.'),
  painting: spec([.02, .3, 1.2], [.06, 1, 1.6], [.1, 2.4, 2], ['landscape', 'portrait', 'abstract', 'pinboard with map'],
    'Wall item: back at -X, W is the width, H is the centre.'),
  pipeRun: spec([.12, .8, .3], [.25, 2.5, 2.3], [.4, 8, 2.8], ['two wall pipes', 'pipes with risers', 'square duct'],
    'Runs along the longer of L and W. H is the axis of the top run; variant 1 drops risers to the floor.', 6000),
  column: spec([.2, .2, 2], [.4, .4, 2.8], [1, 1, 3.5], ['square concrete', 'round stone', 'timber post'], 'Floor to H.'),
  railing: spec([.05, .6, .8], [.1, 2, 1.05], [.2, 6, 1.2], ['wood balusters', 'steel tube', 'cable rail'],
    'Runs along the longer of L and W. H is the handrail top.', 5000),
  car: spec([3.8, 1.7, 1.35], [4.6, 1.95, 1.8], [5.4, 2.2, 2.1], ['grey estate SUV', 'red SUV', 'blue sedan', 'white pickup'], 'Nose at +X.', 24000),
  van: spec([4.2, 1.9, 1.9], [5, 2.1, 2.3], [6.2, 2.4, 2.8], ['white delivery', 'blue camper', 'black tactical'], 'Nose at +X.', 12000),
  motorcycle: spec([1.7, .6, 1], [2.1, .8, 1.2], [2.4, 1, 1.4], ['red sport', 'black cruiser', 'orange dirt bike'], 'Front wheel at +X.', 12000),
};

export const variantOf = (kind: CommonKind, variant: number) => {
  const n = SPECS[kind].variants.length;
  return ((Math.trunc(variant) || 0) % n + n) % n;
};

/** Painting and wall-screen heights follow their width. */
export const paintingHeight = (W: number, variant: number) =>
  Math.min(1.2, Math.max(.25, variant === 1 ? W * 1.3 : W * (variant === 3 ? .66 : .7)));
export const screenHeight = (W: number) => Math.min(1.25, Math.max(.3, W * .58));

/** Allowed z range of a model. Floor items fill [0, H]; wall and ceiling items hang about H. */
export function zRange(kind: CommonKind, variant: number, W: number, H: number): [number, number] {
  const v = variantOf(kind, variant);
  const about = (half: number): [number, number] => [Math.max(0, H - half), H + half];
  if (kind === 'painting') return about(paintingHeight(W, v) / 2);
  if (kind === 'wallLamp') return about(.25);
  if (kind === 'ceilingLamp') return about(.3);
  if (kind === 'pipeRun') return [0, H + .12];
  if (kind === 'tv' && v === 1) return about(screenHeight(W) / 2);
  if (kind === 'cabinet' && v === 3) return about(.36);
  return [0, H];
}
