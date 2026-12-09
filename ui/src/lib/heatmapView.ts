/** Bounded pan/zoom math for the coaching heatmap. Pure so it can be tested. */

export interface HeatmapView {
  zoom: number;
  panX: number;
  panY: number;
}

export interface HeatmapRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** The SVG user-space viewport (the viewBox). */
export interface HeatmapViewport {
  width: number;
  height: number;
}

export interface HeatmapWorldBounds {
  x: [number, number];
  y: [number, number];
}

export interface HeatmapCellPoint {
  x: number;
  y: number;
}

/**
 * World bounds cover the payload, the registered sheet corners and the full
 * drawn extent of every visible occupied cell. Without the cell extent an edge
 * cell can sit outside the pan reach and stay unreachable at maximum zoom.
 */
export function heatmapWorldBounds(
  bounds: HeatmapWorldBounds,
  corners: readonly (readonly [number, number])[] = [],
  cells: readonly HeatmapCellPoint[] = [],
  halfCellSize = 1,
): HeatmapWorldBounds {
  let [x0, x1] = bounds.x;
  let [y0, y1] = bounds.y;
  const include = (x: number, y: number) => {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    x0 = Math.min(x0, x); x1 = Math.max(x1, x);
    y0 = Math.min(y0, y); y1 = Math.max(y1, y);
  };
  for (const [x, y] of corners) include(x, y);
  for (const cell of cells) {
    include(cell.x - halfCellSize, cell.y - halfCellSize);
    include(cell.x + halfCellSize, cell.y + halfCellSize);
  }
  return { x: [x0, x1], y: [y0, y1] };
}

export const HEATMAP_MIN_ZOOM = 1;
export const HEATMAP_MAX_ZOOM = 4;
export const HEATMAP_ZOOM_STEP = 1.25;

export const FIT_HEATMAP_VIEW: HeatmapView = { zoom: 1, panX: 0, panY: 0 };

export function clampHeatmapZoom(value: number): number {
  if (!Number.isFinite(value)) return HEATMAP_MIN_ZOOM;
  return Math.min(HEATMAP_MAX_ZOOM, Math.max(HEATMAP_MIN_ZOOM, value));
}

/**
 * The group transform is `translate(tx, ty) scale(zoom)`, where pan is applied
 * around the viewport centre. At zoom 1 and no pan the content is unchanged.
 */
export function heatmapMatrix(view: HeatmapView, viewport: HeatmapViewport) {
  const cx = viewport.width / 2;
  const cy = viewport.height / 2;
  return {
    tx: cx * (1 - view.zoom) + view.panX,
    ty: cy * (1 - view.zoom) + view.panY,
    scale: view.zoom,
  };
}

function clampAxis(
  pan: number, zoom: number, center: number, start: number, size: number, viewportSize: number,
): number {
  const origin = center * (1 - zoom);
  const scaled = zoom * size;
  if (scaled >= viewportSize) {
    // Content is larger than the viewport: keep its edges at or beyond the view.
    const minimum = viewportSize - origin - zoom * (start + size);
    const maximum = -origin - zoom * start;
    return Math.min(maximum, Math.max(minimum, pan));
  }
  // Content is smaller than the viewport: keep it centred instead of adrift.
  return viewportSize / 2 - (origin + zoom * (start + size / 2));
}

/** Keep the scaled content covering (or centred in) the viewport. */
export function clampHeatmapView(
  view: HeatmapView, content: HeatmapRect, viewport: HeatmapViewport,
): HeatmapView {
  const zoom = clampHeatmapZoom(view.zoom);
  return {
    zoom,
    panX: clampAxis(view.panX, zoom, viewport.width / 2, content.x, content.width, viewport.width),
    panY: clampAxis(view.panY, zoom, viewport.height / 2, content.y, content.height, viewport.height),
  };
}

/** Zoom around the viewport centre, preserving the point under the cursor. */
export function zoomHeatmapView(
  view: HeatmapView, factor: number, content: HeatmapRect, viewport: HeatmapViewport,
): HeatmapView {
  const zoom = clampHeatmapZoom(view.zoom * factor);
  if (zoom === view.zoom) return clampHeatmapView(view, content, viewport);
  const ratio = zoom / view.zoom;
  return clampHeatmapView(
    { zoom, panX: view.panX * ratio, panY: view.panY * ratio }, content, viewport,
  );
}

/**
 * Zoom by `factor` keeping the content under `anchor` (viewport units, e.g. the
 * mouse pointer) in place, then clamp like every other view change.
 */
export function zoomHeatmapViewAt(
  view: HeatmapView, factor: number, anchor: { x: number; y: number }, content: HeatmapRect, viewport: HeatmapViewport,
): HeatmapView {
  const zoom = clampHeatmapZoom(view.zoom * factor);
  if (zoom === view.zoom) return clampHeatmapView(view, content, viewport);
  const ratio = zoom / view.zoom;
  // Screen = center + zoom * (content - center) + pan, solved for a fixed anchor.
  const ax = anchor.x - viewport.width / 2, ay = anchor.y - viewport.height / 2;
  return clampHeatmapView(
    { zoom, panX: ax * (1 - ratio) + view.panX * ratio, panY: ay * (1 - ratio) + view.panY * ratio }, content, viewport,
  );
}

export function panHeatmapView(
  view: HeatmapView, dx: number, dy: number, content: HeatmapRect, viewport: HeatmapViewport,
): HeatmapView {
  return clampHeatmapView(
    { zoom: view.zoom, panX: view.panX + dx, panY: view.panY + dy }, content, viewport,
  );
}

export function fitHeatmapView(): HeatmapView {
  return { ...FIT_HEATMAP_VIEW };
}
