import type { DetailSheet, FurnitureDetail, ReferenceDetail } from '../types.ts';

const rect = (x0: number, y0: number, x1: number, y1: number) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]] as [number, number][];

const fixture = (id: string, label: string, cue: string, profile: FurnitureDetail['profile'], heightM: number, color: string, outline: [number, number][]): FurnitureDetail =>
  ({ kind: 'furniture', id, label, cue, profile, heightM, color, outline });

const mark = (id: string, cue: string, outline: [number, number][]): ReferenceDetail =>
  ({ id, label: 'Ambiguous floor mark', cue, outline, heightM: 0, confidence: 'ambiguous' });

export const lair: DetailSheet[] = [
  {
    map: 'lair', sheet: 1, floor: 'B', image: '/blueprints/lair-1.jpg', size: [1600, 900],
    references: [
      mark('basement-mark-east', 'Blue-grey floor detail overlaps multiple recorded tracks', rect(1003, 481, 1014, 489)),
      mark('basement-mark-middle', 'Small dark floor detail overlaps multiple recorded tracks', rect(993, 493, 1002, 504)),
      mark('basement-mark-west', 'Narrow contrasting detail overlaps multiple recorded tracks', rect(945, 484, 951, 497)),
    ],
    items: [
      fixture('small-blue-fixture', 'Small blue fixture', 'Compact cool-blue shape against a dark patch just inside the west side', 'block', 0.64, '#617f9a',
        [[852, 436], [856, 435], [856, 443], [853, 444], [851, 442], [851, 437]]),
      fixture('long-blue-fixture', 'Long blue fixture', 'Second blue block with straighter sides and a dark seam along the first block', 'block', 0.82, '#597b94',
        [[858, 437], [862, 436], [866, 437], [866, 447], [864, 449], [859, 448]]),
    ],
  },
  {
    map: 'lair', sheet: 2, floor: '1F', image: '/blueprints/lair-2.jpg', size: [1600, 900],
    references: [],
    items: [
      fixture('green-linear-fixture', 'Shallow green fixture', 'Straight three-pixel green strip with a distinct bright face and end against the blue room', 'block', 0.62, '#7b9c73',
        rect(963, 560, 987, 563)),
    ],
  },
  {
    map: 'lair', sheet: 3, floor: '2F', image: '/blueprints/lair-3.jpg', size: [1600, 900],
    references: [
      mark('pale-strip-west', 'Two narrow pale strips; furnishing versus light marking unresolved', rect(792, 470, 801, 473)),
      mark('pale-strip-east', 'Second narrow pale strip, same unresolved interpretation', rect(804, 470, 813, 473)),
    ],
    items: [],
  },
];
