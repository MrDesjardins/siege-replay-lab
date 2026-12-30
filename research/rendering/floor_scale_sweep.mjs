/**
 * Fits each Detailed pack floor's outward scale to saved player tracks.
 *
 *   node --experimental-strip-types research/rendering/floor_scale_sweep.mjs [map,map] [--exclude=id,id] [--json=out]
 *
 * For every factor it places the floor's solid props exactly as the renderer would
 * (quality/placement.ts, stopped at room outlines and published walls) and counts floor-height samples more
 * than 0.2 m inside one. Solid means a drawn, floor-mounted prop whose identity is not
 * `low`, whose built model reaches at least 0.35 m (lower ones can be walked over) and
 * starts no higher than 0.5 m (higher ones can be walked under).
 * `unscaled` records never move, so they are not counted either.
 * A minimum says which factor the saved tracks disagree with least. `near` lists every
 * factor within counting noise of it (10%, or twice its square root, at least two
 * samples; consecutive samples are not independent, so true noise is larger). A list of
 * more than three, or a single match, marks the factor weakly supported. It is a fit to reconstructed positions, not a check against
 * game footage.
 */
import fs from 'node:fs';
import zlib from 'node:zlib';
import { drawnFloor } from '../../ui/src/aim/theater/quality/scene.ts';
import * as THREE from '../../ui/node_modules/three/build/three.module.js';
import { buildProps, packProjector, placeProp } from '../../ui/src/aim/theater/quality/props/build.ts';
import { COMMON_BUILDERS } from '../../ui/src/aim/theater/quality/props/common/index.ts';
import { pendant } from '../../ui/src/aim/theater/quality/quiet.ts';

const root = new URL('../../', import.meta.url);
const args = process.argv.slice(2);
const option = name => args.find(arg => arg.startsWith(`--${name}=`))?.split('=')[1];
const excluded = new Set(option('exclude')?.split(',') ?? []);
const packs = new URL('ui/src/aim/theater/quality/maps/', root);
const wanted = args.find(arg => !arg.startsWith('--'))?.split(',')
  ?? fs.readdirSync(packs).filter(name => fs.existsSync(new URL(`${name}/index.ts`, packs)));
const directory = new URL('research/map3d/tracks/', root);
const matches = fs.readdirSync(directory).filter(name => name.endsWith('.json.gz'))
  .map(name => JSON.parse(zlib.gunzipSync(fs.readFileSync(new URL(name, directory)))));
/** Map ids r6-dissect does not name, as identified in docs/research/MAP3D.md. */
const UNNAMED = { coastline: 'Map(436375283234)', outback: 'Map(441825219764)', oregon: 'Map(434715462383)', villa: 'Map(409325881472)',
  kanal: 'Map(441408792952)', calypso: 'Map(419965653950)', stadiumalpha: 'Map(447445273533)' };
/** Older track files carry `slug`; newer ones only the game's map name, such as ChaletY10. */
const belongs = (match, slug) => match.slug === slug || match.map === UNNAMED[slug]
  || String(match.map ?? '').toLowerCase().replace(/[^a-z]/g, '').startsWith(slug);
const factors = Array.from({ length: 15 }, (_, i) => +(.96 + i * .01).toFixed(2));

const report = [];
for (const slug of wanted) {
  const { default: pack } = await import(new URL(`${slug}/index.ts`, packs));
  const map = JSON.parse(fs.readFileSync(new URL(`research/map3d/${slug}.json`, root), 'utf8'));
  const tracks = matches.filter(match => belongs(match, slug));
  for (const data of pack.floors) {
    const floor = map.floors.find(entry => entry.name === data.source.floor);
    const project = packProjector({ map: slug, registration: { status: 'fitted' } }, floor, slug, data.source);
    if (!project) { console.log(slug, data.source.floor, 'no matching published floor'); continue; }
    // On the floor itself: below furniture tops and above the storey below.
    const samples = [];
    for (const match of tracks) for (const round of match.rounds) for (const track of Object.values(round.tracks)) {
      for (const [, x, y, z] of track) if (z > floor.zBase - .5 && z < floor.zBase + .35) samples.push([x, y]);
    }
    /** What the built model occupies above the floor. */
    const builders = { ...COMMON_BUILDERS, ...pack.builders };
    const stands = record => {
      const built = buildProps(data, floor.zBase, project, builders, [record]);
      const box = new THREE.Box3();
      built.group.updateMatrixWorld(true);
      built.group.traverse(object => {
        if (!object.isMesh) return;
        object.geometry.computeBoundingBox();
        if (object.isInstancedMesh) { object.computeBoundingBox(); box.union(object.boundingBox.clone().applyMatrix4(object.matrixWorld)); }
        else box.union(object.geometry.boundingBox.clone().applyMatrix4(object.matrixWorld));
      });
      built.dispose();
      return !box.isEmpty() && box.max.z - floor.zBase >= .35 && box.min.z - floor.zBase <= .5;
    };
    const upright = new Set(data.props.filter(prop => prop.mount === 'floor' && !pendant(prop) && stands(prop)).map(prop => prop.id));
    // Solid, on this floor: not hung, not of low identity, and not standing in an opening.
    const open = point => (data.voids ?? []).some(polygon => polygon.reduce((hit, [ax, ay], i) => {
      const [bx, by] = polygon[(i + 1) % polygon.length];
      return (ay > point[1]) !== (by > point[1]) && point[0] < ax + (point[1] - ay) / (by - ay) * (bx - ax) ? !hit : hit;
    }, false));
    const counted = prop => upright.has(prop.id) && !prop.unscaled && prop.confidence !== 'low' && !excluded.has(prop.id)
      && !prop.id.startsWith('below-') && !open([(prop.from[0] + prop.to[0]) / 2, (prop.from[1] + prop.to[1]) / 2]);
    const inside = factor => {
      const placed = drawnFloor(floor, { slug, data: { ...data, floorScale: factor }, builders: {} }, project, map).props
        .filter(counted)
        .map(prop => placeProp(prop, project));
      let count = 0;
      for (const prop of placed) {
        const c = Math.cos(prop.yaw), s = Math.sin(prop.yaw), l = prop.length / 2 - .2, w = prop.width / 2 - .2;
        if (l <= 0 || w <= 0) continue;
        for (const [x, y] of samples) {
          const dx = x - prop.centre[0], dy = y - prop.centre[1];
          if (Math.abs(dx * c + dy * s) < l && Math.abs(dy * c - dx * s) < w) count++;
        }
      }
      return count;
    };
    const counts = factors.map(inside);
    const least = Math.min(...counts);
    const row = { map: slug, floor: data.source.floor, matches: tracks.length, samples: samples.length,
      props: data.props.filter(counted).length,
      set: data.floorScale ?? 1, best: factors.filter((_, i) => counts[i] === least),
      near: factors.filter((_, i) => counts[i] <= least + Math.max(2, least * .1, 2 * Math.sqrt(least))),
      left: data.props.filter(prop => prop.mount === 'floor' && !upright.has(prop.id)).length,
      counts: Object.fromEntries(factors.map((factor, i) => [factor.toFixed(2), counts[i]])) };
    row.weak = row.near.length > 3 || tracks.length < 2;
    report.push(row);
    console.log(slug, data.source.floor, `matches ${row.matches}, floor samples ${row.samples}, solid props ${row.props} (${row.left} walkable or raised),`,
      `set ${row.set}, least ${least} at ${row.best}, near ${row.near[0]}..${row.near.at(-1)} (${row.near.length})${row.weak ? ', weak' : ''}`);
    console.log('  ', Object.entries(row.counts).map(([k, n]) => `${k}:${n}`).join(' '));
  }
}
if (option('json')) fs.writeFileSync(option('json'), JSON.stringify({ excluded: [...excluded], floors: report }, null, 2) + '\n');
