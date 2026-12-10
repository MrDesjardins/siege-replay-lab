import type { Intersection, Material, Mesh, Object3D } from 'three';

/** Raycasting can still hit meshes on floors that the renderer skips. */
export function visibleRecapHit(hits: readonly Intersection[], map: Object3D | null) {
  return map ? hits.find(({ object, face }) => {
    const surface = (object as Mesh).material as Material | Material[] | undefined;
    const material = Array.isArray(surface) ? surface[face?.materialIndex ?? 0] : surface;
    if (material && (!material.visible || material.opacity <= 0.001)) return false;
    let belongsToMap = false;
    for (let node: Object3D | null = object; node; node = node.parent) {
      if (!node.visible) return false;
      if (node === map) belongsToMap = true;
    }
    return belongsToMap;
  }) : undefined;
}
