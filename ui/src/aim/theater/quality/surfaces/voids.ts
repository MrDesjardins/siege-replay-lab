/**
 * Cuts a pack's voids out of a published slab drawn above the dressed floor, in the
 * fragment shader only: geometry, picking and occlusion keep the published slab.
 */
import type * as THREE from 'three';
import type { Vec2 } from '../../../types';

const number = (value: number) => value.toFixed(3);

/** `polygons` are world metres. `after` is the material's own patch, applied first. */
export function voidPatch(polygons: Vec2[][], after?: THREE.Material['onBeforeCompile']) {
  const tests = polygons.map((polygon, k) => {
    const edges = polygon.map((a, i) => {
      const b = polygon[(i + 1) % polygon.length]!;
      return `open${k} = open${k} != detailCrosses(vVoidAt, vec2(${number(a[0])}, ${number(a[1])}), vec2(${number(b[0])}, ${number(b[1])}));`;
    });
    return `bool open${k} = false;\n${edges.join('\n')}\nif (open${k}) discard;`;
  }).join('\n');
  const patch: THREE.Material['onBeforeCompile'] = (shader, renderer) => {
    after?.(shader, renderer);
    shader.vertexShader = `varying vec2 vVoidAt;\n${shader.vertexShader.replace('#include <fog_vertex>',
      '#include <fog_vertex>\nvVoidAt = (modelMatrix * vec4(transformed, 1.0)).xy;')}`;
    shader.fragmentShader = `varying vec2 vVoidAt;
      bool detailCrosses(vec2 p, vec2 a, vec2 b) {
        return (a.y > p.y) != (b.y > p.y) && p.x < a.x + (p.y - a.y) / (b.y - a.y) * (b.x - a.x);
      }
      ${shader.fragmentShader.replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>\n${tests}`)}`;
  };
  return { patch, key: `detail-void:${JSON.stringify(polygons)}` };
}
