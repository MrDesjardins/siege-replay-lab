import type { DetailSheet } from '../types.ts';

// Verified against each print. Close Quarter has outdoor detail here and a
// different key position, so the rectangle must never be a global crop.
function legend(map: string, sheet: number, floor: string): DetailSheet {
  return {
    map, sheet, floor, image: `/blueprints/${map}-${sheet}.jpg`, size: [1600, 900],
    references: [],
    items: [{
      kind: 'suppress', id: `${floor.toLowerCase()}-legend-keys`,
      label: 'Printed legend and keys block',
      cue: 'Four legend rows with swatches, key labels and a hatch sample in the lower-right corner',
      outline: [[1186, 752], [1288, 752], [1288, 864], [1186, 864]],
    }],
  };
}

export const legends: DetailSheet[] = [
  ...['B', '1F', '2F', '3F', 'Roof'].map((floor, i) => legend('hereford', i + 1, floor)),
  legend('fortress', 2, '2F'), legend('fortress', 3, 'Roof'),
  legend('nighthaven', 4, 'Roof'),
];
