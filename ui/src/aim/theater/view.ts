import type { Vec2 } from '../types';

export type FloorMode = 'auto' | 'all' | number;

/** Other fighters' floors can provide context, but only one floor is active in isolation. */
export function activeFloor(mode: FloorMode, preferred: number | null, other: number | null, eventFloors: (number | null)[]): number | null {
  return typeof mode === 'number' ? mode : preferred ?? other ?? eventFloors.find((floor) => floor !== null) ?? null;
}

export type TrackViewport = { x: number; y: number; scale: number };
export const TRACK_WIDTH = 560;
export const TRACK_HEIGHT = 300;
export const TRACK_MIN_ZOOM = 0.25;
export const TRACK_MAX_ZOOM = 8;
export const DEFAULT_TRACK_VIEW: TrackViewport = { x: 0, y: 0, scale: 1 };
export const TRACK_CENTER: Vec2 = [TRACK_WIDTH / 2, TRACK_HEIGHT / 2];

/** Keep the map point under the pointer fixed in the viewport as its scale changes. */
export function zoomTrack(view: TrackViewport, factor: number, [x, y]: Vec2): TrackViewport {
  const scale = Math.min(TRACK_MAX_ZOOM, Math.max(TRACK_MIN_ZOOM, view.scale * factor));
  if (scale === view.scale) return view;
  const ratio = scale / view.scale;
  return { x: x - (x - view.x) * ratio, y: y - (y - view.y) * ratio, scale };
}
