import type { DetailSheet } from '../types.ts';
import { part, rect, sheet } from './traces.ts';

const bar = 'Dark shallow U with a lighter rim on the striped upper floor';
const desk = 'Repeated light inset inside paired dark banks, leaving the middle aisle clear';
const dining = 'Pale top between two rows of three rounded seats, with a dark seam around the top';
const pink = 'Pink L-shaped bay on the lower print, with a narrow dark gap between facing arms';

export const reviewed: DetailSheet[] = [
  sheet('chalet', 2, '1F',
    { kind: 'suppress', id: 'dining-reflections', label: 'Table highlights', cue: dining, outline: rect(952, 431, 1018, 488) },
    part('dining-table', dining, 'table', 0.75, '#c7a984', rect(958, 447, 1012, 470)),
    ...[438, 475].flatMap((y, row) => [964, 980, 997].map((x, i) =>
      part(`dining-seat-${row}-${i}`, dining, 'seat', 0.45, '#b5a38d', rect(x, y, x + 10, y + 8))))),
  sheet('bank', 1, '1F',
    part('west-desk', desk, 'counter', 0.76, '#9c976e', rect(851, 645, 885, 665)),
    part('east-desk', desk, 'counter', 0.76, '#9c976e', rect(914, 645, 949, 665)),
    part('east-return', desk, 'counter', 0.76, '#9c976e', rect(914, 671, 949, 681))),
  sheet('kafe', 3, '3F',
    part('short-side-counter', 'Small copper return within the straight white outline', 'counter', .85, '#926b49', rect(1015,495,1018,509)),
    part('center-counter', bar, 'counter', 0.94, '#867362', rect(1049, 483, 1099, 487)),
    part('west-return', bar, 'counter', 0.94, '#867362', rect(1049, 487, 1053, 496)),
    part('east-return', bar, 'counter', 0.94, '#867362', rect(1095, 487, 1099, 496))),
  sheet('oregon', 2, '1F',
    part('kitchen-island', 'Dark oblong isolated from the checkerboard pattern', 'counter', 0.85, '#836955', rect(673, 473, 705, 482))),
  sheet('coastline', 1, '1F',
    part('pale-return', 'Pale crosspiece at the top of the wood-tone inset', 'counter', .83, '#af977d', rect(913,482,943,492)),
    part('west-seat', pink, 'seat', 0.46, '#a04e73', rect(460, 299, 468, 321)),
    part('north-arm', pink, 'seat', 0.46, '#a04e73', rect(468, 312, 487, 321)),
    part('south-arm', pink, 'seat', 0.46, '#a04e73', rect(463, 328, 494, 337))),
];
