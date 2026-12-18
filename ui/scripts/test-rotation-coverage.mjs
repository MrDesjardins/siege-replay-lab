import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { BoxGeometry, Mesh, MeshBasicMaterial, Raycaster, Vector3 } from 'three';
import { BLUEPRINT_MAPS } from '../src/lib/blueprintMaps.ts';
import { reviewedPlan } from '../src/aim/theater/reviewedPlan.ts';
import { bindWallChanges, splitPanels, visibleChanges } from '../src/roundRecap/destruction.ts';

test('rotation openings clear both faces and restore on rewind across fitted plans', t => {
  const geometry = new BoxGeometry(), material = new MeshBasicMaterial();
  const maps = new Set();
  let checked = 0;
  for (const {slug} of BLUEPRINT_MAPS) {
    const map = JSON.parse(readFileSync(new URL(`../../research/map3d/${slug}.json`, import.meta.url)));
    if (map.registration.status !== 'fitted') continue;
    for (const floor of map.floors) {
      const walls = reviewedPlan(map, floor, floor).walls.filter(w => w.kind === 'breakable');
      for (const wall of walls) {
        const [x,y] = wall.a, dx = wall.b[0]-x, dy = wall.b[1]-y;
        const length = Math.hypot(dx,dy);
        if (length < 1.2) continue;
        const change = {floor:floor.name, wall:structuredClone(wall), kind:'rotate', along:length/2, time:3, source:'marked'};
        const bound = bindWallChanges([change], floor.name, [wall]);
        assert.equal(bindWallChanges([change], 'another floor', [wall]).length, 0);
        const middle = new Vector3(x+dx/2, y+dy/2, .8);
        for (const time of [3,2.99]) {
          const meshes = splitPanels(wall,2.1,visibleChanges(bound,time)).map(({wall:{a,b},bottom,top}) => {
            const mesh = new Mesh(geometry, material);
            mesh.position.set((a[0]+b[0])/2,(a[1]+b[1])/2,(bottom+top)/2);
            mesh.rotation.z = Math.atan2(dy,dx);
            mesh.scale.set(Math.hypot(a[0]-b[0],a[1]-b[1]),wall.thickness,top-bottom);
            mesh.updateMatrixWorld();
            return mesh;
          });
          for (const side of [1,-1]) {
            const dir = new Vector3(-dy,dx,0).normalize().multiplyScalar(side);
            const ray = new Raycaster(middle.clone().addScaledVector(dir,-2), dir);
            assert.equal(ray.intersectObjects(meshes).length === 0, time === 3, `${slug}/${floor.name}`);
            ray.ray.origin.z = 1.9;
            assert.ok(ray.intersectObjects(meshes).length, 'lintel remains');
          }
        }
        maps.add(slug); checked++;
      }
    }
  }
  geometry.dispose(); material.dispose();
  assert.ok(checked > 0);
  t.diagnostic(`${checked} panels in ${maps.size} fitted maps`);
});
