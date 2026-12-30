/**
 * The two curved flights in the north bay, as wedge treads about one centre each. Centre,
 * radii and the angle at which every 0.2 m level starts are fitted to the mined stair
 * cells (flights 2 and 11). The test holds the treads to those cells. Each floor lists the
 * bay in `phantomStairs`, so the mined blocks under these treads are ray tested only.
 */
import type { Builder } from '../../props/kit.ts';

export interface Spiral {
  /** Index into blueprintStairs(map), and the floor it climbs from. */
  flight: number; floor: string;
  /** World metres. */
  centre: [number, number]; rIn: number; rOut: number;
  /** Degrees anticlockwise from east: the foot, where each next tread starts, and the head. */
  edges: number[];
}

export const RISE = .2;

/** A record's `variant` indexes this list. */
export const SPIRALS: Spiral[] = [
  { flight: 2, floor: 'B', centre: [4.125, 26.5], rIn: 2.55, rOut: 4.36,
    edges: [-6, 8.5, 17, 26, 36, 44, 52.5, 62, 68, 79.5, 87.5, 95.5, 104.5, 113, 122.5, 131, 143, 148] },
  { flight: 11, floor: '1F', centre: [4.125, 26.875], rIn: 1.96, rOut: 4.6,
    edges: [-19, -1.5, 6.5, 16, 26, 34.5, 42.5, 54, 60, 73.5, 84.5, 93.5, 104, 113.5, 123.5, 135.5, 145, 155, 164.5, 174, 183.5, 196, 202] },
];

const TREAD = '#96693f', NOSE = '#d8bd8e', RISER = '#5c3d24', STRING = '#47301d', RAIL = '#2b2622', HAND = '#6b4426';

const polar = (r: number, degrees: number): [number, number] =>
  [r * Math.cos(degrees * Math.PI / 180), r * Math.sin(degrees * Math.PI / 180)];

/** An annular sector from angle a to b between radii r0 and r1. */
function sector(r0: number, r1: number, a: number, b: number): [number, number][] {
  const n = Math.max(1, Math.ceil((b - a) / 5));
  const angles = Array.from({ length: n + 1 }, (_, i) => a + (b - a) * i / n);
  return [...angles.map(t => polar(r1, t)), ...angles.reverse().map(t => polar(r0, t))];
}

export const curvedStair: Builder = (prop, { variant }) => {
  const { rIn, rOut, edges } = SPIRALS[variant]!;
  const rail = rIn + .1, hand: [number, number, number][] = [];
  for (let i = 0; i + 1 < edges.length; i++) {
    const a = edges[i]!, b = edges[i + 1]!, top = RISE * (i + 1);
    prop.slab('wood', TREAD, sector(rIn, rOut, a, b), top - .07, top, .01);
    prop.slab('wood', NOSE, sector(rIn, rOut, a, a + 1.1), top - .008, top + .012, 0);
    prop.slab('wood', RISER, sector(rIn + .09, rOut - .09, a, a + .9), Math.max(0, top - RISE - .07), top - .07, 0);
    for (const [r0, r1] of [[rIn, rIn + .1], [rOut - .1, rOut]] as const) {
      prop.slab('wood', STRING, sector(r0, r1, a, b + .4), Math.max(0, top - .38), top - .06, 0);
    }
    if (i === 0) continue;
    const middle = (a + b) / 2, [x, y] = polar(rail, middle);
    prop.rod('metal', RAIL, [x, y, top], [x, y, top + .9], .022, .022, 6);
    hand.push([x, y, top + .92]);
  }
  prop.tube('wood', HAND, hand, .042, .12, 6);
};
