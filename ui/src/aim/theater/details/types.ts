import type { Vec2 } from '../../types';

export type FurnitureProfile = 'table' | 'seat' | 'counter' | 'cabinet' | 'block';

export interface ReferenceDetail {
  id: string;
  label: string;
  cue: string;
  outline: Vec2[];
  heightM: number;
  color?: string;
  confidence: 'inferred' | 'ambiguous';
}

export interface FurnitureDetail {
  kind: 'furniture';
  id: string;
  label: string;
  cue: string;
  profile: FurnitureProfile;
  fanGrid?: [columns: number, rows: number];
  outline: Vec2[];
  heightM: number;
  color?: string;
}

/** A drawn guard rail. Path points are source-sheet pixels, in order along the run. */
export interface RailDetail {
  kind: 'rail';
  id: string;
  label: string;
  cue: string;
  path: Vec2[];
  heightM: number;
  postSpacingM?: number;
}

/** Blueprint content that must not be drawn as live geometry (e.g. a printed legend). */
export interface SuppressDetail {
  kind: 'suppress';
  id: string;
  label: string;
  cue: string;
  outline: Vec2[];
}

/**
 * Replaces a published floor footprint that fills traced scenery (a wing, a
 * yard). An empty outline drops the fill. Display only.
 */
export interface FootprintDetail {
  kind: 'footprint';
  id: string;
  label: string;
  cue: string;
  outline: Vec2[];
}

export type DetailItem = FurnitureDetail | RailDetail | SuppressDetail | FootprintDetail;

export interface DetailSheet {
  map: string;
  sheet: number;
  floor: string;
  image: string;
  size: [number, number];
  references: ReferenceDetail[];
  items: DetailItem[];
}
