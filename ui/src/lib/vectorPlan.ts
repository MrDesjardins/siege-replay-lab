/**
 * Vector 2D floor plans, built from the same display geometry as the 3D view:
 * reviewed wall corrections, legend masks, stair overrides and interior traces.
 * Shapes are SVG path strings in plan metres `(x, -y)`, so SVG, canvas and the
 * standalone file all draw them with one affine transform. Display only.
 */
import type { Map3D, Map3DFloor, Map3DWall, Vec2 } from '../aim/types';
import { bindWallChanges, splitPanels, visibleChanges, type Opening } from '../roundRecap/destruction.ts';
import { pointInPolygon } from '../aim/theater/details/filter.ts';
import { sheetProjector } from '../aim/theater/details/projection.ts';
import { detailContent } from '../aim/theater/details/registry.ts';
import { interiorReference } from '../aim/theater/interiorReference.ts';
import { blueprintStairs, clearStairTreads, coastlineBalcony, stairBlocks, upperStairTreads, type BlueprintStair } from '../aim/theater/mapSurfaces.ts';
import { displayedPlan } from '../aim/theater/displayedPlan.ts';
import { printedStairs } from '../aim/theater/sheetStairs.ts';
import { blueprintGlyphPlan } from './blueprintGlyphs.ts';
import { labelWidth, ROOM_LABEL_CREDIT, roomLabels, siteBombs, type RoomLabel } from './roomLabels.ts';
import { APPROXIMATE_SCALE, PLAN_HATCHES } from './planSheetData.ts';

export type PlanInk = 'paper' | 'floor' | 'floorLine' | 'wall' | 'breakable' | 'window' | 'hatch' | 'tread'
  | 'stair' | 'detail' | 'uncertain' | 'passage' | 'rail' | 'objective' | 'text';

export interface PlanShape {
  key: string;
  d: string;
  fill?: PlanInk;
  stroke?: PlanInk;
  /** Stroke width and dash lengths in plan units. */
  width?: number;
  dash?: number[];
  opacity?: number;
}

export interface VectorPlan {
  map: string;
  floor: string;
  status: Map3D['registration']['status'];
  shapes: PlanShape[];
  /** Retain the reviewed spans so playback can cut only the breakable stroke. */
  breakableWalls?: Map3DWall[];
  /** Room names, drawn upright after the shapes. */
  labels: RoomLabel[];
}

/** Room names never draw smaller than this on screen; one that then has no room waits for the viewer to zoom in. */
export const MIN_LABEL_PX = 9;
/** System faces only: the installed app works offline. */
export const LABEL_FONT = "'Bahnschrift SemiCondensed', 'Arial Narrow', 'Roboto Condensed', system-ui, sans-serif";

/** Drawn wall thickness. Traced strokes are pixel widths, so they do not give a real thickness. */
export const WALL_M = { solid: .25, breakable: .15 } as const;

const DARK: Record<PlanInk, string> = {
  paper: '#121a24', floor: '#223042', floorLine: '#4a5f78', wall: '#eef3f8', breakable: '#e8a64f', window: '#9fd8ff',
  hatch: '#d6e2ee', tread: '#8a9bb0', stair: '#c3d1e0', detail: '#7c8ea3', uncertain: '#efbc72', passage: '#73debc',
  rail: '#bad3dd', objective: '#ffd23f', text: '#dbe6f2',
};
const LIGHT: Record<PlanInk, string> = {
  paper: '#f7f9fb', floor: '#e3e9f0', floorLine: '#8a9db3', wall: '#1f2a37', breakable: '#b26a00', window: '#1478c8',
  hatch: '#33485e', tread: '#8fa0b3', stair: '#4a5f78', detail: '#93a5b8', uncertain: '#9a6700', passage: '#0b8a66',
  rail: '#4a5f78', objective: '#c28b00', text: '#1f2a37',
};
export const planPalette = (light = false): Record<PlanInk, string> => light ? LIGHT : DARK;

const num = (value: number) => Math.round(value * 1000) / 1000;
const at = ([x, y]: Vec2) => `${num(x)} ${num(-y) || 0}`;
const line = (a: Vec2, b: Vec2) => `M${at(a)}L${at(b)}`;
const lines = (spans: Pick<Map3DWall, 'a' | 'b'>[]) => spans.map(({ a, b }) => line(a, b)).join('');
const jambs = (spans: Pick<Map3DWall, 'a' | 'b'>[]) => spans.map(({ a, b }) => {
  const dx = b[0] - a[0], dy = b[1] - a[1], length = Math.hypot(dx, dy);
  if (!length) return '';
  const x = -.19 * dy / length, y = .19 * dx / length;
  return [a, b].map(p => line([p[0] - x, p[1] - y], [p[0] + x, p[1] + y])).join('');
}).join('');
const polygon = (points: Vec2[]) => points.length < 3 ? '' : `M${points.map(at).join('L')}Z`;
const rectangle = (x: number, y: number, w: number, h: number): Vec2[] =>
  [[x - w / 2, y - h / 2], [x + w / 2, y - h / 2], [x + w / 2, y + h / 2], [x - w / 2, y + h / 2]];
const SHEET = { width: 1600, height: 900 };

/** The same display geometry `MapModel` draws for one floor. */
function floorGeometry(map: Map3D, floor: Map3DFloor) {
  const details = detailContent(map.map, floor);
  const { shown } = displayedPlan(map, floor, details?.suppress.map(item => item.outline) ?? []);
  const balcony = coastlineBalcony(map, floor);
  return {
    details, balcony, shown,
    walls: balcony ? shown.walls.filter(w => !balcony.belowDeck(w)) : shown.walls,
    windows: (balcony ? shown.windows?.filter(w => !balcony.belowDeck(w)) : shown.windows) ?? [],
    openings: balcony ? shown.openings.filter(o => !balcony.belowDeck(o)) : shown.openings,
    footprint: details?.footprint ?? floor.footprint,
  };
}

/** Step centres from the lowest to the highest tread, and each step's half width across the path. */
function stairPath(stair: BlueprintStair) {
  const steps = new Map<number, Vec2[]>();
  for (const column of stair.columns) steps.set(column.step, [...steps.get(column.step) ?? [], [column.x, column.y]]);
  const sorted = [...steps].sort((a, b) => a[0] - b[0]).map(([, points]) => points);
  const centres = sorted.map((points): Vec2 => [
    points.reduce((sum, p) => sum + p[0], 0) / points.length, points.reduce((sum, p) => sum + p[1], 0) / points.length,
  ]);
  return sorted.map((points, i) => {
    const from = centres[Math.max(0, i - 2)], to = centres[Math.min(centres.length - 1, i + 2)];
    const length = Math.hypot(to[0] - from[0], to[1] - from[1]) || 1;
    const dir: Vec2 = [(to[0] - from[0]) / length, (to[1] - from[1]) / length];
    const half = Math.min(1.1, Math.max(.35, ...points.map(p =>
      Math.abs((p[0] - centres[i][0]) * -dir[1] + (p[1] - centres[i][1]) * dir[0]))));
    return { centre: centres[i], dir, half };
  });
}

/**
 * Tread lines across the climb and an arrow up it, following L-shaped flights.
 * Climb cells are jittery, so the path is smoothed, treads follow the sheet axes
 * and one flight keeps one width. A drawing, not a measured tread layout.
 */
function stairSymbol(stair: BlueprintStair, corners: Map3DFloor['imageCorners']): { treads: string; arrow: string } {
  const path = stairPath(stair);
  if (path.length < 2) return { treads: '', arrow: '' };
  const centres = path.map((_, i): Vec2 => {
    const near = path.slice(Math.max(0, i - 2), i + 3).map(step => step.centre);
    return [near.reduce((sum, p) => sum + p[0], 0) / near.length, near.reduce((sum, p) => sum + p[1], 0) / near.length];
  });
  const half = path.map(step => step.half).sort((a, b) => a - b)[Math.floor(path.length / 2)];
  const unit = (a: Vec2, b: Vec2): Vec2 => {
    const dx = b[0] - a[0], dy = b[1] - a[1], length = Math.hypot(dx, dy) || 1;
    return [dx / length, dy / length];
  };
  const u: Vec2 = corners ? unit(corners[0], corners[1]) : [1, 0];
  const v: Vec2 = corners ? unit(corners[0], corners[3]) : [0, 1];
  const marks: Vec2[] = [centres[0]];
  for (const p of centres) if (Math.hypot(p[0] - marks[marks.length - 1][0], p[1] - marks[marks.length - 1][1]) >= .5) marks.push(p);
  let treads = '';
  marks.forEach(([x, y], i) => {
    const from = marks[Math.max(0, i - 1)], to = marks[Math.min(marks.length - 1, i + 1)];
    const dx = to[0] - from[0], dy = to[1] - from[1];
    const [tx, ty] = Math.abs(dx * u[0] + dy * u[1]) >= Math.abs(dx * v[0] + dy * v[1]) ? v : u;
    treads += line([x - half * tx, y - half * ty], [x + half * tx, y + half * ty]);
  });
  const points = marks.length > 1 ? marks : [centres[0], centres[centres.length - 1]];
  const tip = points[points.length - 1], back = points[points.length - 2];
  const angle = Math.atan2(tip[1] - back[1], tip[0] - back[0]);
  const wing = (turn: number): Vec2 => [tip[0] - .6 * Math.cos(angle + turn), tip[1] - .6 * Math.sin(angle + turn)];
  return { treads, arrow: `M${points.map(at).join('L')}${line(wing(.55), tip)}L${at(wing(-.55))}` };
}

function stairShapes(map: Map3D, index: number): PlanShape[] {
  const out: PlanShape[] = [];
  blueprintStairs(map).forEach((source, k) => {
    if (!source.drawFlight) return;
    const leaves = source.from === index, arrives = source.to === index;
    if (!leaves && !arrives) return;
    const floor = map.floors[source.from];
    const display = map.map === 'outback'
      ? clearStairTreads(source, floorGeometry(map, floor).shown.walls,
        Math.min(2.35, Math.max(.2, floor.height - .05)), detailContent(map.map, floor)?.furniture ?? [])
      : source;
    const stair = arrives ? upperStairTreads(display, map.floors[index].zBase) : display;
    const { treads, arrow } = stairSymbol(stair, map.floors[index].imageCorners);
    if (arrives && source.opening) out.push({ key: `opening-${k}`, d: polygon(source.opening), stroke: 'stair', width: .08, dash: [.4, .25], opacity: .8 });
    stairBlocks(stair).forEach((block, i) => out.push({
      key: `tread-${k}-${i}`, d: polygon(rectangle(block.x, block.y, block.width, block.depth)), fill: 'tread', opacity: leaves ? .28 : .14,
    }));
    out.push({ key: `steps-${k}`, d: treads, stroke: 'stair', width: .07, opacity: leaves ? .85 : .4 });
    if (leaves) out.push({ key: `up-${k}`, d: arrow, stroke: 'stair', width: .14 });
  });
  return out.filter(shape => shape.d);
}

/** World units in one sheet pixel. */
function unitsPerPixel(floor: Map3DFloor): number {
  if (!floor.imageCorners) return 0;
  const [tl, tr] = floor.imageCorners;
  return Math.hypot(tr[0] - tl[0], tr[1] - tl[1]) / SHEET.width;
}

/** Plan units per real metre: 1 except on an unregistered map with a scale estimate. */
export function unitsPerMetre(map: Map3D): number {
  const estimate = map.registration.status === 'unregistered' ? APPROXIMATE_SCALE[map.map] : undefined;
  const units = map.floors[0] ? unitsPerPixel(map.floors[0]) : 0;
  return estimate && units ? units / estimate : 1;
}

/**
 * Hatch squares read from the official sheet; the published `floor.hatches`
 * include furniture, so they are only the fallback for a floor with no sheet data.
 */
function hatchOutlines(map: Map3D, floor: Map3DFloor, extracted: Map3DFloor['hatches'], masks: Vec2[][]): Vec2[][] {
  const project = sheetProjector(floor.imageCorners, SHEET);
  const printed = floor.image === `/blueprints/${map.map}-${floor.sheet}.jpg` ? PLAN_HATCHES[`${map.map}:${floor.sheet}`] : undefined;
  if (!project || !printed) return extracted.map(({ center: [x, y], size: [w, h] }) => rectangle(x, y, w, h));
  return printed.filter(([u, v]) => !masks.some(mask => pointInPolygon(mask, project([u, v]))))
    .map(([u, v, w, h]) => rectangle(u, v, w, h).map(project));
}

/**
 * Roof sheets print almost no walls, so a traced roof is stray fragments: show the
 * official picture there, and the vector only where that picture is not installed.
 */
export const drawsVector = (art: 'vector' | 'sheet', floor: Map3DFloor, imageMissing: boolean) =>
  art === 'vector' && (floor.name !== 'Roof' || !floor.image || !floor.imageCorners || imageMissing);

/** Shapes for `map.floors[index]`, painted in order. Null when the floor does not exist. */
export function vectorPlan(map: Map3D, index: number, { site = null as string | null } = {}): VectorPlan | null {
  const floor = map.floors[index];
  if (!floor) return null;
  const { details, balcony, shown, walls, windows, openings, footprint } = floorGeometry(map, floor);
  const shapes: PlanShape[] = [];
  const add = (shape: PlanShape) => { if (shape.d) shapes.push(shape); };

  add({ key: 'floor', d: polygon(footprint), fill: 'floor', stroke: 'floorLine', width: .1 });
  shapes.push(...stairShapes(map, index));
  // Stairs the sheet prints that no mined flight draws: treads only, never an arrow.
  printedStairs(map, index, unitsPerMetre(map)).forEach((treads, i) =>
    add({ key: `printed-steps-${i}`, d: treads.map(([a, b]) => line(a, b)).join(''), stroke: 'stair', width: .07, opacity: .85 }));
  interiorReference(map.map, floor).forEach(item =>
    add({ key: `detail-${item.id}`, d: polygon(item.outline), fill: 'detail', stroke: 'detail', width: .06, opacity: .45 }));

  for (const kind of ['solid', 'breakable'] as const) {
    add({ key: kind, d: lines(walls.filter(w => w.kind === kind)), stroke: kind === 'solid' ? 'wall' : 'breakable', width: WALL_M[kind] });
  }
  add({ key: 'uncertain', d: lines(shown.uncertain), stroke: 'uncertain', width: .18, dash: [.45, .3] });
  const doors = openings.filter(o => o.kind === 'door'), unknown = openings.filter(o => o.kind === 'opening');
  add({ key: 'passages', d: lines([...shown.passages, ...doors]), stroke: 'passage', width: .08, dash: [.25, .25], opacity: .8 });
  add({ key: 'door-jambs', d: jambs([...shown.doorFrames, ...doors]), stroke: 'passage', width: .13 });
  // Barricadable, but the sheet does not say door or window: dotted, in the window colour.
  add({ key: 'openings', d: lines(unknown), stroke: 'window', width: .14, dash: [.08, .22] });
  add({ key: 'opening-jambs', d: jambs(unknown), stroke: 'window', width: .13 });
  const rails = [...shown.rails, ...shown.sills, ...balcony?.rails ?? []];
  const traced = (details?.rails ?? []).map(rail => `M${rail.path.map(at).join('L')}`).join('');
  add({ key: 'rails', d: lines(rails) + traced, stroke: 'rail', width: .1, dash: [.3, .2] });

  // A window reads as a double line: a wide pale stroke with a floor-coloured core.
  add({ key: 'windows', d: lines(windows), stroke: 'window', width: .3 });
  add({ key: 'window-core', d: lines(windows), stroke: 'floor', width: .1 });

  hatchOutlines(map, floor, shown.hatches, details?.suppress.map(item => item.outline) ?? []).forEach((outline, i) => {
    add({ key: `hatch-${i}`, d: polygon(outline), fill: 'floor', stroke: 'hatch', width: .12 });
    add({ key: `hatch-x-${i}`, d: line(outline[0], outline[2]) + line(outline[1], outline[3]), stroke: 'hatch', width: .08 });
  });

  // The printed objective diamonds, only for the round's decoded site.
  const project = sheetProjector(floor.imageCorners, SHEET);
  const glyphs = project && blueprintGlyphPlan(map.map, floor.sheet, site);
  if (project && glyphs) for (const glyph of glyphs.glyphs.filter(g => glyphs.active.includes(g.id))) {
    // A marker sized in metres; the printed diamond is an icon several metres wide.
    const [x, y] = project(glyph.center), r = .8;
    add({ key: `objective-${glyph.id}`, d: polygon([[x, y - r], [x + r, y], [x, y + r], [x - r, y]]), fill: 'objective', stroke: 'paper', width: .08 });
  }

  // Other maps print no diamonds, so their spots come from the labelled plans.
  if (!glyphs) siteBombs(map, floor, site).forEach(([x, y], i) => {
    const r = .8 * unitsPerMetre(map);
    add({ key: `objective-${i}`, d: polygon([[x, y - r], [x + r, y], [x, y + r], [x - r, y]]), fill: 'objective', stroke: 'paper', width: .08 });
  });

  // An unregistered map is drawn at a placeholder scale; size strokes by the hatch estimate.
  const k = unitsPerMetre(map);
  if (k !== 1) for (const shape of shapes) {
    if (shape.width) shape.width *= k;
    if (shape.dash) shape.dash = shape.dash.map(value => value * k);
  }
  return { map: map.map, floor: floor.name, status: map.registration.status, shapes, labels: roomLabels(map, floor),
    breakableWalls: walls.filter(w => w.kind === 'breakable') };
}

/** A horizontal slice through the same openings as the theater, below any lintel. */
export function replayPlan(plan: VectorPlan, changes: Opening[], time: number): VectorPlan {
  if (!plan.breakableWalls?.length || !changes.length) return plan;
  const active = bindWallChanges(visibleChanges(changes, time), plan.floor, plan.breakableWalls)
    .filter(c => c.kind !== 'activity');
  if (!active.length) return plan;
  const d = lines(plan.breakableWalls.flatMap(wall => splitPanels(wall, 1, active).map(p => p.wall)));
  return { ...plan, shapes: plan.shapes.map(shape => shape.key === 'breakable' ? { ...shape, d } : shape) };
}

/** Draw on a canvas where plan units map to `(ox + x * scale, oy + y * scale)`. */
export function drawPlan(ctx: CanvasRenderingContext2D, plan: VectorPlan, palette: Record<PlanInk, string>,
  scale: number, ox: number, oy: number, alpha = 1) {
  ctx.save();
  ctx.transform(scale, 0, 0, scale, ox, oy);
  for (const shape of plan.shapes) {
    const path = new Path2D(shape.d);
    ctx.globalAlpha = alpha * (shape.opacity ?? 1);
    if (shape.fill) { ctx.fillStyle = palette[shape.fill]; ctx.fill(path); }
    if (!shape.stroke) continue;
    ctx.strokeStyle = palette[shape.stroke];
    ctx.lineWidth = Math.max(shape.width ?? .1, 1 / scale);
    ctx.setLineDash(shape.dash ?? []);
    ctx.stroke(path);
  }
  ctx.restore();
  drawRoomLabels(ctx, plan.labels, palette, scale, ox, oy, alpha);
}

/** Room names in screen pixels, always upright; also used over the official sheet image. */
export function drawRoomLabels(ctx: CanvasRenderingContext2D, labels: readonly RoomLabel[], palette: ReturnType<typeof planPalette>, scale: number, ox: number, oy: number, alpha = 1): void {
  ctx.save();
  // A dimmed plan should not take its names below reading contrast.
  ctx.globalAlpha = Math.max(.85, alpha);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = palette.floor;
  ctx.fillStyle = palette.text;
  const drawn: [number, number, number, number][] = [];
  for (const { text, at: [x, y], size } of labels) {
    const px = Math.max(MIN_LABEL_PX, size * scale), half = labelWidth(text, px) / 2;
    if (drawn.some(([u, v, w, h]) => Math.abs(u - x * scale) < w + half && Math.abs(v - y * scale) < h + px / 2)) continue;
    drawn.push([x * scale, y * scale, half, px / 2]);
    ctx.font = `600 ${px}px ${LABEL_FONT}`;
    ctx.lineWidth = px * .22;
    ctx.strokeText(text, ox + x * scale, oy - y * scale, half * 2);
    ctx.fillText(text, ox + x * scale, oy - y * scale, half * 2);
  }
  ctx.restore();
}

const escape = (text: string) => text.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

/** The 16:9 window, in sheet pixels, around every floor's building. */
export function planView(map: Map3D): [number, number, number, number] {
  const xs: number[] = [], ys: number[] = [];
  for (const floor of map.floors) {
    if (!floor.imageCorners) continue;
    const [tl, tr, , bl] = floor.imageCorners;
    const a = tr[0] - tl[0], b = tr[1] - tl[1], c = bl[0] - tl[0], d = bl[1] - tl[1], det = a * d - b * c;
    if (!det) continue;
    // Frame what is drawn, so removed scenery does not keep the view zoomed out.
    // Roof sheets carry traced lines far beyond the building; its footprint bounds that floor.
    const { walls, footprint } = floorGeometry(map, floor);
    const traced = floor.name === 'Roof' ? [] : walls.flatMap(wall => [wall.a, wall.b]);
    for (const [x, y] of [...footprint, ...traced]) {
      xs.push(SHEET.width * (d * (x - tl[0]) - c * (y - tl[1])) / det);
      ys.push(SHEET.height * (a * (y - tl[1]) - b * (x - tl[0])) / det);
    }
  }
  if (!xs.length) return [0, 0, SHEET.width, SHEET.height];
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  // The title and scale sit in the left margin, beside the centred building.
  const width = Math.min(SHEET.width, Math.max(480, (x1 - x0) * 1.1, (y1 - y0) * 1.14 * 16 / 9));
  const height = width * 9 / 16;
  return [Math.round((x0 + x1 - width) / 2), Math.round((y0 + y1 - height) / 2), Math.round(width), Math.round(height)];
}

/**
 * A standalone SVG in the official sheet's 1600×900 pixel coordinates, cropped
 * to `planView`, so it can be laid over the JPG and its landmarks. Null without corners.
 */
export function planSvg(map: Map3D, index: number, { title = map.map, light = false, site = null as string | null } = {}): string | null {
  const plan = vectorPlan(map, index, { site });
  const corners = map.floors[index]?.imageCorners;
  if (!plan || !corners) return null;
  const [tl, tr, , bl] = corners;
  // Sheet (u, v) to plan coordinates, then invert.
  const a = (tr[0] - tl[0]) / SHEET.width, b = -(tr[1] - tl[1]) / SHEET.width;
  const c = (bl[0] - tl[0]) / SHEET.height, d = -(bl[1] - tl[1]) / SHEET.height;
  const det = a * d - b * c;
  if (!(Math.abs(det) > 1e-12)) return null;
  const e = tl[0], f = -tl[1];
  const matrix = [d / det, -b / det, -c / det, a / det, (c * f - d * e) / det, (b * e - a * f) / det];
  const units = Math.hypot(a, b);
  const [vx, vy, vw, vh] = planView(map);
  const ratio = vw / SHEET.width;
  const palette = planPalette(light);
  const body = plan.shapes.map(shape => {
    const width = Math.max(shape.width ?? .1, 1.6 * units * ratio);
    return `<path d="${shape.d}" fill="${shape.fill ? palette[shape.fill] : 'none'}"`
      + (shape.stroke ? ` stroke="${palette[shape.stroke]}" stroke-width="${num(width)}"` : '')
      + (shape.dash ? ` stroke-dasharray="${shape.dash.map(num).join(' ')}"` : '')
      + (shape.opacity === undefined ? '' : ` opacity="${shape.opacity}"`) + '/>';
  }).join('');
  // Room names go in sheet pixels, outside the mirrored plan matrix.
  const names = plan.labels.map(({ text, px: [u, v], pxSize }) =>
    `<text x="${num(u)}" y="${num(v)}" font-size="${pxSize}">${escape(text)}</text>`).join('');
  // Text and scale sit in the view's own 1600x900 space, so they stay one size after cropping.
  const text = (x: number, y: number, value: string, size = 20) =>
    `<text x="${x}" y="${y}" fill="${palette.text}" font-family="system-ui,sans-serif" font-size="${size}">${escape(value)}</text>`;
  const fitted = plan.status === 'fitted';
  // Metres per sheet pixel, where anything supports one.
  const metres = plan.status === 'unregistered' ? APPROXIMATE_SCALE[map.map] : units;
  let scale = text(40, 866, 'Scale unknown');
  if (metres) {
    const bar = num(5 / metres / ratio);
    const label = fitted ? '5 m' : plan.status === 'approximate' ? '≈ 5 m · approximately aligned' : '≈ 5 m · from hatch symbols, ±25%';
    scale = `<path d="M40 856v12M40 862h${bar}M${num(40 + bar)} 856v12" stroke="${palette.text}" stroke-width="3" fill="none"`
      + `${fitted ? '' : ' opacity="0.55"'}/>${text(40, 846, label, 18)}`;
  }
  const source = plan.status === 'unregistered' ? 'Derived from the official sheet; stylized; not aligned to replays.'
    : 'Derived from the official sheet and saved tracks; stylized.';
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="900" viewBox="${vx} ${vy} ${vw} ${vh}">`
    + `<rect x="${vx}" y="${vy}" width="${vw}" height="${vh}" fill="${palette.paper}"/>`
    + `<g transform="matrix(${matrix.map(v => Math.round(v * 1e6) / 1e6).join(' ')})" stroke-linecap="square">${body}</g>`
    + (names && `<g text-anchor="middle" dominant-baseline="central" font-family="${LABEL_FONT}" font-weight="600" fill="${palette.text}" `
      + `stroke="${palette.floor}" stroke-width="${num(2.4 * ratio)}" stroke-linejoin="round" paint-order="stroke">${names}</g>`)
    + `<g transform="translate(${vx} ${vy}) scale(${ratio})">`
    + text(40, 48, `${title} · ${plan.floor}`, 28) + text(40, 74, source, 16)
    + (names && text(40, 96, `${ROOM_LABEL_CREDIT.text} · rainbowreplays.com`, 16))
    + scale + '</g></svg>';
}
