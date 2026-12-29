import { useEffect, useMemo, type RefObject } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type { Map3DWall, Vec2 } from '../../../types';
import { bindWallChanges, renderedWallThickness, splitPanels, visibleChanges, type Opening } from '../../../../roundRecap/destruction';
import { propGrounding } from './grounding';

type ContactInput = {
  /** x, y, width, depth of the floor in world metres. */
  bounds: [number, number, number, number];
  walls: Map3DWall[];
  /** Spans of `walls` that are not drawn: cuts still bind against them, but they ground nothing. */
  omit?: ReadonlySet<Map3DWall>;
  /** Floor name the timed cuts are recorded against. */
  floorName: string;
  /** Modelled props; their low geometry grounds them. Textiles are skipped. */
  solids: THREE.Object3D | null;
  floorZ: number;
  height: number;
  cutaway: boolean;
  timeline?: { changes: Opening[]; frame: RefObject<{ time: number | null }> };
  /** Told about the spans standing on the floor, whenever they change. */
  onSpans?: (spans: Map3DWall[]) => void;
};

const SIZE = 1024;

/** Rasterize wall bases and prop contacts into the slab shading. The slab clips this
 * at stair and hatch voids, and no contact mesh enters any ray test. */
export function useFloorContact(input: ContactInput | null) {
  const contact = useMemo(() => {
    if (!input) return null;
    const { bounds: [x, y, width, depth], walls, omit, floorName, solids, floorZ, height, timeline, cutaway, onSpans } = input;
    if (!(width > 0 && depth > 0)) return null;
    const scale = SIZE / Math.max(width, depth);
    const canvas = document.createElement('canvas');
    canvas.width = Math.ceil(width * scale);
    canvas.height = Math.ceil(depth * scale);
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    const metres = (target: CanvasRenderingContext2D) =>
      target.setTransform(scale, 0, 0, -scale, -x * scale, canvas.height + y * scale);
    const bounds = new THREE.Vector4(x, y, canvas.width / scale, canvas.height / scale);
    const grounding = solids && propGrounding(solids, floorZ, input.bounds, scale);
    const scratch = document.createElement('canvas');
    scratch.width = canvas.width;
    scratch.height = canvas.height;
    const temp = scratch.getContext('2d');
    const texture = new THREE.CanvasTexture(canvas);
    texture.anisotropy = 4;
    const changes = timeline ? bindWallChanges(timeline.changes, floorName, walls.filter(w => w.kind === 'breakable')) : [];
    let previous: typeof changes | null = null;
    let wasOverhead = false;
    let lastTime: number | null | undefined;
    const update = (overhead: boolean) => {
      const time = timeline?.frame.current?.time ?? null;
      const fromAbove = overhead && !cutaway;
      if (time === lastTime && wasOverhead === fromAbove) return;
      lastTime = time;
      const active = visibleChanges(changes, time);
      if (previous?.length === active.length && previous.every((c, i) => c === active[i]) && wasOverhead === fromAbove) return;
      previous = active;
      wasOverhead = fromAbove;
      const floorSpans = walls.filter(wall => !omit?.has(wall)).flatMap(wall => splitPanels(wall, height, active, fromAbove)
        .filter(panel => panel.bottom < .015).map(panel => panel.wall));
      ctx.resetTransform();
      ctx.filter = 'none';
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      if (grounding) ctx.drawImage(grounding, 0, 0);
      // Stroke sharp, then blur once: a filtered stroke per wall stalls the breach frame.
      const strokes = temp ?? ctx;
      strokes.resetTransform();
      if (temp) temp.clearRect(0, 0, scratch.width, scratch.height);
      metres(strokes);
      strokes.lineCap = 'butt';
      for (const [spread, alpha] of [[.7, .26], [.36, .3], [.16, .36]]) {
        strokes.strokeStyle = `rgba(0,0,0,${alpha})`;
        for (const wall of floorSpans) {
          strokes.lineWidth = renderedWallThickness(wall) + spread;
          strokes.beginPath();
          strokes.moveTo(...wall.a as Vec2);
          strokes.lineTo(...wall.b as Vec2);
          strokes.stroke();
        }
      }
      if (temp) {
        ctx.filter = `blur(${(.09 * scale).toFixed(1)}px)`;
        ctx.drawImage(scratch, 0, 0);
        ctx.filter = 'none';
      }
      texture.needsUpdate = true;
      onSpans?.(floorSpans);
    };
    update(false);
    return { texture, bounds, update };
  }, [input]);
  useEffect(() => () => contact?.texture.dispose(), [contact]);
  useFrame(({ camera }) => contact?.update(camera.matrixWorld.elements[10] >= .7), -2);
  return contact;
}
