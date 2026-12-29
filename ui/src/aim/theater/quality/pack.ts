/**
 * Contract for a Detailed map. One folder per map under `quality/maps/<slug>/`, whose
 * `index.ts` default-exports a ScenePack. Packs are data plus prop builders: they never
 * touch React, MapModel, Theater3D or another map's folder. Every coordinate is a pixel
 * on that floor's own sheet unless a field says metres. Decoration only: nothing here is
 * cover, sightline or collision evidence.
 */
import type { Vec2 } from '../../types';
import type { Builder } from './props/kit.ts';

export type Confidence = 'traced' | 'inferred' | 'low';

/** Finishes the shared renderer provides. `tint` on a region shifts the base colour. */
export type FloorFinish = 'concrete' | 'stone' | 'tile' | 'checker' | 'wood' | 'parquet' | 'carpet' | 'metal'
  | 'asphalt' | 'grass' | 'snow' | 'sand';
export type WallFinish = 'plaster' | 'block' | 'brick' | 'plank' | 'panel' | 'tile' | 'metal';

/** Generic furniture every map may use by name, from `props/common/`. +X is the front, floor at z = 0. */
export type CommonKind =
  | 'table' | 'roundTable' | 'coffeeTable' | 'desk' | 'chair' | 'officeChair' | 'stool' | 'sofa' | 'armchair' | 'bench'
  | 'bed' | 'nightstand' | 'wardrobe' | 'dresser' | 'bookshelf' | 'openShelving' | 'filingCabinet' | 'locker' | 'cabinet'
  | 'counter' | 'kitchenCounter' | 'kitchenSink' | 'stove' | 'fridge' | 'barCounter' | 'displayCase'
  | 'toilet' | 'washbasin' | 'bathtub' | 'shower' | 'urinal'
  | 'tv' | 'monitorDesk' | 'serverRack' | 'arcade' | 'piano' | 'poolTable' | 'fireplace' | 'radiator'
  | 'crate' | 'crateStack' | 'boxStack' | 'barrel' | 'pallet' | 'toolChest' | 'workbench' | 'trashBin' | 'generator'
  | 'plant' | 'floorLamp' | 'tableLamp' | 'ceilingLamp' | 'wallLamp' | 'painting' | 'pipeRun' | 'column' | 'railing'
  | 'car' | 'van' | 'motorcycle';

export interface PropRecord {
  id: string;
  room: string;
  /** A CommonKind, or a key of the pack's own `builders`. */
  kind: string;
  label: string;
  /** Rear and front ends of the footprint's centre line. +X runs from -> to. */
  from: Vec2;
  to: Vec2;
  /** Footprint width across that line. */
  width: number;
  /** Metres above the floor. */
  height: number;
  heightFrom: 'tracks' | 'estimate';
  confidence: Confidence;
  mount: 'floor' | 'wall' | 'ceiling';
  /** `floorScale` leaves this record at its traced pixels: the sheet draws it where it stands (a pillar cut at wall height). */
  unscaled?: true;
  /** Published furniture ids this model stands in for. */
  replaces?: string[];
  variant?: number;
  color?: string;
}

export interface TextileRecord {
  id: string;
  room: string;
  kind: 'persian' | 'plain' | 'striped' | 'tarp' | 'cardboard' | 'rubber';
  label: string;
  /** The first edge sets the direction of the weave or stripes. */
  polygon: Vec2[];
  /** Stacking order where textiles overlap. */
  layer: number;
  confidence: Confidence;
  color?: string;
  /** As on `PropRecord`. */
  unscaled?: true;
}

export interface FloorRegion { room: string; finish: FloorFinish; grime: number; polygon: Vec2[]; tint?: string }
export interface WallRegion { room: string; finish: WallFinish; tint?: string }
export interface Stain { at: Vec2; radius: Vec2; strength: number }
/** Baked, shadowless pool. `radius` is metres. */
export interface LightPool { at: Vec2; color: string; intensity: number; radius: number }

/** World metres, on the edges of the mined stair cells; see `surfaces/stairs.ts`. */
export interface StairRun {
  box: [number, number, number, number];
  climb: 'N' | 'S' | 'E' | 'W' | null;
  heights: number[];
}
export interface Stairwell { id: string; look: 'wood' | 'concrete'; runs: StairRun[] }

export interface FloorPack {
  source: { floor: string; sheet: number; image: string; size: [number, number]; sha256: string };
  /** Inner faces of every room and corridor on the floor. Keys are the room ids used below. */
  rooms: Record<string, Vec2[]>;
  regions: FloorRegion[];
  walls: WallRegion[];
  stains: Stain[];
  props: PropRecord[];
  textiles: TextileRecord[];
  lights: LightPool[];
  stairwells: Stairwell[];
  /** Published wall segments that cross a model and are not on the sheet: unpainted, still ray tested. */
  phantomWalls: { prop: string; a: Vec2; b: Vec2 }[];
  /**
   * Sheets are perspective views registered on wall tops, so things on the floor are drawn
   * closer to the image centre than they stand. The renderer scales floor props, textiles,
   * lights and stains outward from the sheet centre by this factor, then keeps them inside
   * their room. Data stays at the drawn pixels. Default 1; fitted per floor against tracks.
   */
  floorScale?: number;
  /** Sheet polygons where mined stair cells are not stairs on the sheet: unpainted, still ray tested. */
  phantomStairs?: Vec2[][];
  /**
   * Sheet polygons whose mined stair cells are drawn by a prop (a curved flight, say): their
   * boards are hidden, still ray tested, only while the props are built and shown.
   */
  modelledStairs?: Vec2[][];
  /** Published furniture ids hidden with no model in their place. */
  suppress?: string[];
  /**
   * Sheet polygons where this floor is open (a courtyard, a garage seen from above): no
   * floor is painted there, so a floor below shows when it is drawn. Visual only; the
   * published slab keeps its geometry for occlusion and analysis. Never scaled.
   */
  voids?: Vec2[][];
  /**
   * Sheet polygons of floor the published footprint leaves out, painted like the rest in
   * Detailed only. Regions say which finish. Footprint, occlusion and analysis are unchanged.
   */
  extraFloor?: Vec2[][];
}

export interface ScenePack {
  map: string;
  /** Models only this map needs. A key must not repeat a CommonKind. */
  builders: Record<string, Builder>;
  floors: FloorPack[];
}
