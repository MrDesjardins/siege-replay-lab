import type { DetailSheet, FurnitureDetail, ReferenceDetail } from '../types.ts';

const rect = (x0: number, y0: number, x1: number, y1: number) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]] as [number, number][];

const fixture = (id: string, label: string, cue: string, profile: FurnitureDetail['profile'], heightM: number, color: string, outline: [number, number][]): FurnitureDetail =>
  ({ kind: 'furniture', id, label, cue, profile, heightM, color, outline });

const mark = (id: string, cue: string, outline: [number, number][]): ReferenceDetail =>
  ({ id, label: 'Ambiguous floor mark', cue, outline, heightM: 0, confidence: 'ambiguous' });

// Hand traces from the bundled Ubisoft sheets. Silhouettes and swatches follow
// the image; heights and object interpretations are schematic. Do not auto-lift
// a color class: pool water, carpet, lights, stairs and walls can share colors.
export const calypso: DetailSheet[] = [
  {
    map: 'calypso', sheet: 2, floor: '1F', image: '/blueprints/calypso-2.jpg', size: [1600, 900],
    references: [],
    items: [
      { kind: 'suppress', id: 'blue-seam', label: 'Blue fixture seam',
        cue: 'Short line ends on the uninterrupted blue top, with no white wall stroke', outline: rect(1068,548,1073,574) },
      fixture('blue-fixture-west', 'Blue fixture, west section', 'Purple-blue block with a dark vertical separator and a sloping lower edge', 'block', 0.88, '#726fa3',
        [[1049, 555], [1063, 557], [1063, 571], [1056, 571], [1049, 569]]),
      fixture('blue-fixture-middle', 'Blue fixture, middle section', 'Narrow parallel purple-blue block enclosed by two dark separators', 'block', 0.88, '#706b8f',
        [[1065, 557], [1070, 557], [1071, 573], [1066, 572]]),
      fixture('blue-fixture-east', 'Blue fixture, east section', 'Matching purple-blue block with a tapered upper edge', 'block', 0.88, '#746f98',
        [[1072, 558], [1080, 560], [1079, 573], [1072, 573]]),
    ],
  },
  {
    map: 'calypso', sheet: 3, floor: '2F', image: '/blueprints/calypso-3.jpg', size: [1600, 900],
    references: [
      mark('pool-room-west-detail', 'Dark interior linework near the billiards-table room; object type and elevation unknown', rect(1004, 438, 1013, 452)),
      mark('pool-room-east-detail', 'Broken dark outline on the far side of the billiards-table room; object type unknown', rect(1041, 429, 1051, 448)),
    ],
    items: [
      fixture('green-billiards-table', 'Billiards-like table', 'Green inset with a closed rectangular rail, surrounded by a contrasting floor', 'table', 0.72, '#638b6b',
        [[1017, 402], [1031, 402], [1033, 404], [1033, 428], [1031, 430], [1017, 430], [1016, 428], [1016, 404]]),
      fixture('pale-fixture', 'Low pale fixture', 'Short blue-grey rectangular top with a darker edge against the warm floor', 'counter', 0.52, '#8d9faf',
        rect(1094, 508, 1110, 513)),
      fixture('blue-return', 'Low blue fixture return', 'A narrow blue-grey strip turns at a right angle from the adjoining rectangular top', 'counter', 0.52, '#8495aa',
        [[1088, 510], [1093, 510], [1093, 514], [1090, 514], [1090, 524], [1088, 524]]),
    ],
  },
];
