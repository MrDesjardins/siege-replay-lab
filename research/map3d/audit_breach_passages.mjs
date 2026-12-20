// Read saved research and native caches from disk. Write the JSON report to stdout.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { detailContent } from '../../ui/src/aim/theater/details/registry.ts';
import { suppressFloor } from '../../ui/src/aim/theater/details/filter.ts';
import { coastlineBalcony } from '../../ui/src/aim/theater/mapSurfaces.ts';
import { reviewedPlan } from '../../ui/src/aim/theater/reviewedPlan.ts';
import { sheetHatches } from '../../ui/src/aim/theater/sheetHatches.ts';
import { automaticOpenings, bindWallChanges, renderedWallThickness, splitPanels, visibleChanges } from '../../ui/src/roundRecap/destruction.ts';
import { buildRecapRound } from '../../ui/src/roundRecap/model.ts';

// Raw scan coordinates and times are rounded to two decimal places.
const LINE_TOLERANCE = .06;
const TIME_PRECISION = .005001;
const LANE_DISTANCE = .55;
const read = path => JSON.parse(readFileSync(path, 'utf8').replace(/^\uFEFF/, ''));
const readRows = path => readFileSync(path, 'utf8').split(/\r?\n/).filter(line => line.trim()).map(line => JSON.parse(line));

function axis({ a, b }) {
  const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
  return { length, ux: (b[0] - a[0]) / length, uy: (b[1] - a[1]) / length };
}

function project(wall, x, y) {
  const { length, ux, uy } = axis(wall);
  const dx = x - wall.a[0], dy = y - wall.a[1];
  return { length, along: dx * ux + dy * uy, distance: dy * ux - dx * uy };
}

function sameLane(raw, wall, x, y) {
  const u = axis(raw), v = axis(wall);
  const at = project(wall, x, y);
  return Math.abs(u.ux * v.ux + u.uy * v.uy) >= .995 &&
    Math.abs(at.distance) <= LINE_TOLERANCE && at.along >= -LINE_TOLERANCE &&
    at.along <= at.length + LINE_TOLERANCE;
}

// Rendered thickness, not a centreline match: a solid wall drawn across the
// lane blocks it even when its centreline sits outside LINE_TOLERANCE.
function footprintCovers(wall, x, y) {
  const at = project(wall, x, y);
  const depth = renderedWallThickness(wall) / 2;
  return at.along >= 0 && at.along <= at.length && Math.abs(at.distance) <= depth + 1e-9;
}

export function drawnPlan(map, floor) {
  const masks = detailContent(map.map, floor)?.suppress.map(item => item.outline) ?? [];
  const suppressed = suppressFloor({ ...floor, hatches: sheetHatches(map, floor) }, masks);
  const reviewed = reviewedPlan(map, floor, suppressed);
  const balcony = coastlineBalcony(map, floor);
  return { suppressed, reviewed,
    walls: reviewed.walls.filter(wall => !balcony?.belowDeck(wall)),
    windows: (reviewed.windows ?? []).filter(window => !balcony?.belowDeck(window)) };
}

const nearFloor = (row, floor) => Number.isFinite(row[3]) && row[3] >= floor.zBand[0] &&
  row[3] < floor.zBand[1] && Math.abs(row[3] - floor.zBase) <= .5;

function coveredTrack(row, floor, model, rawWall) {
  const actor = row.player ?? row.owner;
  const start = row.began ?? row.time, end = row.endTime ?? row.time;
  const last = Math.min(model.duration, model.deaths.get(actor) ?? Infinity);
  if (end > last + TIME_PRECISION) return false;
  const track = model.players.find(p => p.name === actor)?.track ?? [];
  const clear = Math.max(.38, renderedWallThickness(rawWall) / 2 + .18);
  let previous = null, startCovered = false, laneCrossed = row.kind === 'shots',
    crossed = row.kind === 'shots', farCleared = row.kind === 'shots';
  const reset = () => {
    startCovered = false;
    laneCrossed = row.kind === 'shots';
    crossed = row.kind === 'shots';
    farCleared = row.kind === 'shots';
  };
  for (const sample of track) {
    const [t, x, y, z] = sample;
    if (t < start - .33) continue;
    if (t > end + .33 && !crossed) break;
    if (!Number.isFinite(t + x + y + z) || sample[model.trackRate === 'full' ? 6 : 5] === 'held' ||
        !nearFloor(sample, floor) || t > last + TIME_PRECISION) {
      previous = null;
      reset();
      continue;
    }
    if (previous) {
      const dt = t - previous[0];
      if (dt <= 0 || dt > .32 + TIME_PRECISION || Math.abs(z - previous[3]) > .32 ||
          Math.hypot(x - previous[1], y - previous[2]) > 6.5 * dt + .03) {
        reset();
      } else if (startCovered && row.kind === 'passage' && t >= start && previous[0] <= end) {
        const p = project(rawWall, previous[1], previous[2]), q = project(rawWall, x, y);
        if (Math.sign(q.distance - p.distance) === row.direction && p.distance * q.distance <= 0) {
          const offset = p.along + (q.along - p.along) * p.distance / (p.distance - q.distance);
          if (Math.abs(offset - project(rawWall, row.x, row.y).along) <= LANE_DISTANCE) {
            laneCrossed = true;
            crossed = true;
          }
        }
      }
    }
    if (crossed) {
      const q = project(rawWall, x, y);
      if (q.distance * row.direction >= clear - 1e-9) farCleared = true;
    }
    startCovered ||= t <= start + TIME_PRECISION;
    // A track that stops on the wall centreline has not cleared the far face.
    if (startCovered && laneCrossed && farCleared && t + TIME_PRECISION >= end) return true;
    previous = sample;
  }
  return false;
}

/** Interpolated centre-line crossing time from the cache track, or null. */
function crossingTime(row, floor, model, rawWall) {
  if (row.kind !== 'passage') return null;
  const actor = row.player ?? row.owner;
  const last = Math.min(model.duration, model.deaths.get(actor) ?? Infinity);
  const track = model.players.find(p => p.name === actor)?.track ?? [];
  const lane = project(rawWall, row.x, row.y).along;
  let previous = null, best = null;
  for (const sample of track) {
    const [t, x, y, z] = sample;
    if (t < row.time - .35) { previous = null; continue; }
    if (t > row.time + .35) break;
    if (!Number.isFinite(t + x + y + z) || sample[model.trackRate === 'full' ? 6 : 5] === 'held' ||
        !nearFloor(sample, floor) || t > last + TIME_PRECISION) { previous = null; continue; }
    if (previous) {
      const dt = t - previous[0];
      if (dt > 0 && dt <= .32 + TIME_PRECISION && Math.abs(z - previous[3]) <= .32 &&
          Math.hypot(x - previous[1], y - previous[2]) <= 6.5 * dt + .03 &&
          Number.isFinite(previous[1] + previous[2])) {
        const p = project(rawWall, previous[1], previous[2]), q = project(rawWall, x, y);
        if (Math.sign(q.distance - p.distance) === row.direction && p.distance * q.distance <= 0 &&
            p.distance !== q.distance) {
          const offset = p.along + (q.along - p.along) * p.distance / (p.distance - q.distance);
          if (Math.abs(offset - lane) <= LANE_DISTANCE) {
            const ct = previous[0] + dt * p.distance / (p.distance - q.distance);
            if (best === null || Math.abs(ct - row.time) < Math.abs(best - row.time)) best = ct;
          }
        }
      }
    }
    previous = sample;
  }
  return best;
}

function openingReason(change) {
  if (change.action) return change.action.basis ?? 'action-cue';
  if (change.prep) return 'prep-and-crossing';
  return change.widens ? 'later-paired-crossings-widen' : 'paired-crossings';
}

function firstCut(wall, point, height, changes) {
  const at = project(wall, ...point).along;
  const local = changes.filter(change => change.wall === wall && change.kind !== 'activity');
  for (const change of local) {
    const panels = splitPanels(wall, height, visibleChanges(local, change.time));
    const blocked = panels.some(panel => panel.bottom === 0 && at >= project(wall, ...panel.wall.a).along - 1e-6 &&
      at <= project(wall, ...panel.wall.b).along + 1e-6);
    if (!blocked) return {
      time: change.time, reason: openingReason(change), kind: change.kind, centerAlong: change.along,
      ...(change.action && { cue: change.action.label, confirmingCrossings: change.action.crossings }),
    };
  }
  return null;
}

export function assessObservation(row, rawWall, floor, plan, fixture) {
  const unresolved = reason => ({ status: 'unresolved-fixture', reason });
  if (!floor?.zBand || (row.zBase != null && Math.abs(row.zBase - floor.zBase) > .05)) return unresolved('floor-elevation');
  if (!rawWall || !sameLane(rawWall, rawWall, row.x, row.y)) return unresolved('raw-panel');
  const matches = wall => sameLane(rawWall, wall, row.x, row.y);
  const panels = plan.walls.filter(matches);
  const window = plan.windows.some(matches);
  // A published interval is raw-map evidence. A parallel solid stroke or
  // a window can still be drawn here, so keep those checks independent.
  let staticResult;
  if (!panels.length) {
    const reason = window || row.window ? 'window' : plan.reviewed.passages.some(matches) ? 'reviewed-passage' :
      row.publishedOpen ? 'published-passage' : null;
    staticResult = reason
      ? { status: 'published-or-open-at-start', reason }
      : { status: 'filtered-or-no-panel', reason:
          plan.reviewed.walls.some(matches) ? 'coastline-balcony' :
          plan.reviewed.sills.some(matches) ? 'reviewed-sill' :
          plan.suppressed.walls.some(matches) ? 'reviewed-plan' :
          floor.walls.some(matches) ? 'detail-suppression' : 'no-matching-panel' };
  }
  if (!fixture) return { ...unresolved('cache-round'), staticResult };
  // A cache missing a player the scan used cannot show every cut that cache
  // derived from those tracks. Leave the lane unresolved instead of calling
  // an unexplained gap. Other referenced players must have coverage too.
  if (fixture.missing?.length) return { ...unresolved('incomplete-cache'), staticResult };
  if (!coveredTrack(row, floor, fixture.model, rawWall)) {
    return { ...unresolved('actor-track-coverage'), staticResult };
  }
  if (staticResult) return staticResult;
  const geometry = panels.map(wall => ({ a: wall.a, b: wall.b, kind: wall.kind, thickness: wall.thickness }));
  if (panels.some(wall => wall.kind === 'solid')) return { status: 'solid-still-blocking', panels: geometry };
  // A parallel solid wall whose rendered footprint covers the crossing point
  // is still drawn across the lane, even when its centreline is off-panel.
  const blocking = plan.walls.filter(wall => !panels.includes(wall) && wall.kind === 'solid' &&
    footprintCovers(wall, row.x, row.y));
  if (blocking.length) return { status: 'solid-still-blocking',
    panels: [...geometry, ...blocking.map(wall => ({ a: wall.a, b: wall.b, kind: wall.kind, thickness: wall.thickness }))] };
  const changes = bindWallChanges(fixture.changes, floor.name, panels);
  const height = Math.min(2.1, Math.max(.2, floor.height - .05));
  const cuts = panels.map((wall, index) => ({
    panel: geometry[index], opening: firstCut(wall, [row.x, row.y], height, changes),
  }));
  if (cuts.every(c => c.opening)) {
    const displayFrom = Math.max(...cuts.map(c => c.opening.time));
    // Scan times are rounded to 0.01 s; compare against the interpolated
    // cache crossing when it is available, so rounding cannot reorder them.
    const crossing = crossingTime(row, floor, fixture.model, rawWall);
    const shown = displayFrom <= (crossing ?? row.time);
    return { status: shown ? 'displayed-at-observation' : 'displayed-later', displayFrom, cuts };
  }
  return { status: 'unexplained-soft', cuts };
}

const roundKey = row => JSON.stringify([row.match, row.round, row.build, row.map]);
const wallKey = row => JSON.stringify([row.slug, row.floor, row.wall]);
const laneKey = row => JSON.stringify([roundKey(row), wallKey(row), row.lane]);
const fileMatch = filename => /^(.*)-R\d+\.rec$/i.exec(filename)?.[1];
const lookup = (rows, key) => Map.groupBy(rows, key);

export function cacheFixtures(paths, needed, rate) {
  const entries = new Map(), matches = new Set();
  const files = new Set(paths.flatMap(path => readdirSync(path, { withFileTypes: true })
    .filter(file => file.isFile() && file.name.endsWith('.json')).map(file => resolve(path, file.name))));
  for (const path of [...files].sort()) {
    const doc = read(path);
    const version = Number(/^native_tracks\/(\d+)$/.exec(doc.extractor)?.[1]);
    if (!(version >= 34) || (doc.trackRate ?? '5hz') !== rate || doc.schema !== 'native/1') continue;
    const sources = new Set(doc.provenance?.files?.map(fileMatch));
    if (sources.size !== 1 || sources.has(undefined)) continue;
    const [match] = sources;
    if (!needed.has(match)) continue;
    matches.add(match);
    const provenance = doc.provenance?.files ?? [];
    for (const [index, native] of doc.rounds.entries()) {
      // A single-file cache carries the header's round number, which can differ
      // from the replay file's suffix (e.g. R01 reports round 6). Join on the
      // verified source-file round when provenance lists that file.
      const sourceRound = provenance.length === doc.rounds.length
        ? /-R(\d+)\.rec$/i.exec(provenance[index] ?? '')?.[1] : undefined;
      const round = sourceRound == null ? native.number : Number(sourceRound);
      const key = roundKey({ match, round, build: Number(native.build), map: doc.match.map });
      const existing = entries.get(key);
      const playerSamples = Object.values(native.tracks ?? {}).reduce((total, track) => total + track.length, 0);
      if (existing && (existing.version > version ||
          (existing.version === version && existing.playerSamples >= playerSamples))) continue;
      entries.set(key, { native, version, playerSamples, path, fileRound: round, cacheRound: native.number });
    }
  }
  return { entries, matches: matches.size };
}

function clusterPanel(row, known, rawFloor) {
  // The existing shot JSONL predates endpoint fields. Prefer raw passage
  // endpoints, which survive map revisions, then validate the scan's index
  // against its original along and XY on the supplied raw map.
  const valid = wall => wall?.kind === row.wallKind && sameLane(wall, wall, row.x, row.y) &&
    Math.abs(project(wall, row.x, row.y).along - row.along) <= LINE_TOLERANCE;
  const fromPassages = known?.map(p => ({ a: p.a, b: p.b, kind: p.wallKind })).find(valid);
  if (fromPassages) return fromPassages;
  const index = /#(\d+)$/.exec(row.wall)?.[1];
  return valid(rawFloor?.walls[index]) ? rawFloor.walls[index] : null;
}

function counts(rows, key) {
  const groups = lookup(rows, key);
  return Object.fromEntries([...groups].sort(([a], [b]) => String(a).localeCompare(String(b)))
    .map(([name, items]) => [name ?? 'unknown', items.length]));
}

function gapPriority(lane) {
  if (lane.status === 'solid-still-blocking') return lane.cleanPlayers >= 2 ? 0 : lane.tier === 'clean' ? 1 : 4;
  if (lane.status === 'unexplained-soft') return lane.cleanPlayers >= 2 ? 2 : lane.tier === 'clean' ? 3 : 5;
  if (lane.status === 'displayed-later') return 6;
  if (lane.status === 'unresolved-fixture') return 7;
  return Infinity;
}

export function audit({ scan, cache, maps, rawMaps, rate }) {
  const passages = readRows(join(scan, 'passages.jsonl'));
  const clusters = readRows(join(scan, 'clusters.jsonl'));
  const observations = [...passages, ...clusters];
  const { entries, matches } = cacheFixtures(cache, new Set(observations.map(row => row.match)), rate);
  const neededPlayers = new Map();
  for (const row of observations) {
    const name = row.player ?? row.owner;
    if (!name) continue;
    const key = roundKey(row);
    if (!neededPlayers.has(key)) neededPlayers.set(key, new Set());
    neededPlayers.get(key).add(name);
  }
  const frozenPanels = lookup(passages, wallKey);
  const mapsBySlug = new Map(), rawBySlug = new Map(), fixtures = new Map(), plans = new Map();
  const assessed = new Map();
  function loadMap(slug, directory, store) {
    if (!/^[a-z0-9]+$/.test(slug)) throw new Error(`Invalid map slug: ${slug}`);
    if (!store.has(slug)) {
      const path = join(directory, slug + '.json'), stairs = join(directory, 'stairs', slug + '.json');
      const map = existsSync(path) ? read(path) : null;
      if (map && existsSync(stairs)) map.stairs = read(stairs);
      store.set(slug, map);
    }
    return store.get(slug);
  }
  for (const row of observations) {
    const map = loadMap(row.slug, maps, mapsBySlug);
    const floor = map?.floors.find(f => f.name === row.floor);
    if (map?.registration.status !== 'fitted' || !floor?.zBand) {
      assessed.set(row, { ...row, status: 'unresolved-fixture', reason: 'fitted-floor' });
      continue;
    }
    const key = roundKey(row), cacheEntry = entries.get(key);
    if (cacheEntry && !fixtures.has(key)) {
      const native = { ...cacheEntry.native, trackRate: rate };
      const model = buildRecapRound({ events: [] }, native);
      const missing = [...(neededPlayers.get(key) ?? [])].filter(name =>
        !model.players.some(p => p.name === name && (p.track?.length ?? 0) > 0));
      fixtures.set(key, { model, changes: automaticOpenings(map, model), missing });
    }
    if (!plans.has(floor)) plans.set(floor, drawnPlan(map, floor));
    const rawMap = row.kind === 'shots' ? loadMap(row.slug, rawMaps, rawBySlug) ?? map : null;
    const rawWall = row.kind === 'passage' ? row : clusterPanel(row, frozenPanels.get(wallKey(row)),
      rawMap?.floors.find(f => f.name === row.floor));
    const result = assessObservation(row, rawWall, floor, plans.get(floor), fixtures.get(key));
    const { candidates, ...evidence } = row;
    assessed.set(row, { ...evidence, ...result, extractor: cacheEntry?.version ?? null,
      cacheRound: cacheEntry?.cacheRound ?? null });
  }
  const lanes = [...lookup(passages, laneKey).values()].map(rows => {
    const first = rows.find(r => r.laneFirst) ?? rows[0];
    return { ...assessed.get(first), cleanPlayers: new Set(rows.filter(p => p.tier === 'clean').map(p => p.player)).size,
      traversals: rows.map(p => assessed.get(p)) };
  });
  const shots = clusters.map(row => {
    const linked = passages.find(p => roundKey(p) === roundKey(row) && p.wall === row.wall &&
      p.time === row.laterPassage?.time && p.player === row.laterPassage?.player &&
      Math.abs(p.along - row.along) <= .8);
    return { ...assessed.get(row), laterPassageAudit: linked ? assessed.get(linked) : null };
  });
  const gaps = lanes.filter(lane => Number.isFinite(gapPriority(lane)))
    .sort((a, b) => gapPriority(a) - gapPriority(b) || b.cleanPlayers - a.cleanPlayers || b.traversals.length - a.traversals.length);
  const shotLeads = shots.filter(row => !row.cause && row.laterPassage);
  return {
    schema: 'breach-passage-audit/1', rate, cachedMatches: matches, cachedRounds: entries.size,
    observedRounds: new Set(observations.map(roundKey)).size, matchedObservedRounds: fixtures.size,
    builds: counts(lanes, row => row.build), lanes: counts(lanes, row => row.status),
    crossings: counts(passages.map(row => assessed.get(row)), row => row.status),
    rawNoCauseSoftLanes: counts(lanes.filter(row => row.wallKind === 'breakable' && !row.cause), row => row.status),
    clusters: counts(shots, row => row.status),
    headingOnlyLeads: { total: shotLeads.length, cleanLaterPassage: shotLeads.filter(row => row.laterPassage.tier === 'clean').length,
      mapPanels: new Set(shotLeads.map(wallKey)).size,
      roundPanels: new Set(shotLeads.map(row => JSON.stringify([roundKey(row), wallKey(row)]))).size,
      statuses: counts(shotLeads, row => row.status) },
    byMap: Object.fromEntries([...lookup(lanes, row => row.slug)].map(([slug, rows]) =>
      [slug, counts(rows, row => row.status)])),
    gapCountsByMapAndOperator: Object.fromEntries([...lookup(gaps, row => row.slug)].map(([slug, rows]) =>
      [slug, counts(rows, row => row.operator)])),
    prioritizedGaps: gaps.map(({ traversals, ...lane }) => ({
      ...lane, priority: gapPriority(lane), traversals: traversals.length,
    })),
    laneDetails: lanes, clusterDetails: shots,
  };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { values } = parseArgs({ options: {
    scan: { type: 'string', default: 'out/breach-causes' },
    cache: { type: 'string', multiple: true },
    maps: { type: 'string', default: 'research/map3d' },
    'raw-maps': { type: 'string' },
    rate: { type: 'string', default: '5hz' },
  } });
  if (!['5hz', 'full'].includes(values.rate)) throw new Error('Expected --rate 5hz or full');
  const cache = values.cache ?? ['out/breach-life/v34all', 'out/breach-life/v35'];
  const report = audit({ ...values, cache, rawMaps: values['raw-maps'] ?? values.maps });
  process.stdout.write(JSON.stringify(report, null, 2) + '\n');
}
