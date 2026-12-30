/**
 * Saved-track overlap with the Chalet B Detailed props.
 *
 *   node --experimental-strip-types research/rendering/chalet_prop_tracks.mjs [out.json] [floorScale]
 *
 * Reads every Chalet file in research/map3d/tracks/ (older files carry `slug`,
 * newer ones only `map`) and counts samples whose point falls inside a floor
 * prop's footprint rectangle. No player body radius is applied, and a rectangle
 * overstates items with gaps. Props are placed as drawn, with the pack's floor
 * scale unless one is given. This says where saved players stood, not what a
 * prop looks like in game.
 */
import fs from 'node:fs';
import zlib from 'node:zlib';
import chalet from '../../ui/src/aim/theater/quality/maps/chalet/index.ts';
import { drawnFloor } from '../../ui/src/aim/theater/quality/scene.ts';
import { packProjector, placeProp } from '../../ui/src/aim/theater/quality/props/build.ts';

const root = new URL('../../', import.meta.url);
const map = JSON.parse(fs.readFileSync(new URL('research/map3d/chalet.json', root), 'utf8'));
const floor = map.floors.find(entry => entry.name === 'B');
const data = chalet.floors[0];
const project = packProjector({ map: 'chalet', registration: { status: 'fitted' } }, floor, 'chalet', data.source);
const scale = Number(process.argv[3] ?? data.floorScale ?? 1);
const placed = drawnFloor(floor, { slug: 'chalet', data: { ...data, floorScale: scale }, builders: chalet.builders }, project, map)
  .props.filter(record => record.mount === 'floor').map(record => placeProp(record, project));
const tracks = new URL('research/map3d/tracks/', root);

/** Height band above the floor B base: the storey, stairs included. */
const BAND = [-.9, 1.7];
/** Below this a sample stands on the floor; above it, on or over something. */
const ON_FLOOR = .2;

const files = [], hits = new Map();
let rounds = 0, total = 0;
for (const name of fs.readdirSync(tracks).filter(entry => entry.endsWith('.json.gz')).sort()) {
  const match = JSON.parse(zlib.gunzipSync(fs.readFileSync(new URL(name, tracks))));
  if (match.slug !== 'chalet' && !/^Chalet/i.test(match.map ?? '')) continue;
  files.push(name);
  for (const round of match.rounds) {
    rounds++;
    for (const [player, track] of Object.entries(round.tracks)) for (const [, x, y, z] of track) {
      const h = z - floor.zBase;
      if (!(h > BAND[0] && h < BAND[1])) continue;
      total++;
      for (const prop of placed) {
        const c = Math.cos(prop.yaw), s = Math.sin(prop.yaw), dx = x - prop.centre[0], dy = y - prop.centre[1];
        const depth = Math.min(prop.length / 2 - Math.abs(dx * c + dy * s), prop.width / 2 - Math.abs(dy * c - dx * s));
        if (depth <= 0) continue;
        const row = hits.get(prop.record.id) ?? { floor: 0, deep: 0, raised: 0, maxDepth: 0, players: new Set(), pairs: new Set(), heights: [] };
        if (h < ON_FLOOR) {
          row.floor++;
          if (depth > .2) row.deep++;
          row.maxDepth = Math.max(row.maxDepth, depth);
          row.players.add(player);
          row.pairs.add(name + '/' + player);
        } else {
          row.raised++;
          row.heights.push(h);
        }
        hits.set(prop.record.id, row);
      }
    }
  }
}

const props = [...hits].map(([id, row]) => {
  const heights = row.heights.sort((a, b) => a - b);
  return { id, floorSamples: row.floor, deeperThan20cm: row.deep, maxDepth: +row.maxDepth.toFixed(2), players: row.players.size, playerMatches: row.pairs.size,
    raisedSamples: row.raised, raisedMedian: heights.length ? +heights[heights.length >> 1].toFixed(2) : null };
}).sort((a, b) => b.floorSamples - a.floorSamples || a.id.localeCompare(b.id));

console.log({ files: files.length, rounds, basementSamples: total, floorScale: scale });
console.table(props);
if (process.argv[2]) fs.writeFileSync(process.argv[2], JSON.stringify({ files, rounds, basementSamples: total, floorScale: scale, props }, null, 2) + '\n');
