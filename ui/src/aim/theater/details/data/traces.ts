import type { DetailSheet, FurnitureDetail, SuppressDetail } from '../types.ts';

export const rect = (x: number, y: number, right: number, bottom: number): FurnitureDetail['outline'] =>
  [[x, y], [right, y], [right, bottom], [x, bottom]];

export function sheet(map: string, sheet: number, floor: string, ...items: (FurnitureDetail | SuppressDetail)[]): DetailSheet {
  return { map, sheet, floor, size: [1600, 900], image: `/blueprints/${map}-${sheet}.jpg`, references: [], items };
}

export function part(id: string, cue: string, profile: FurnitureDetail['profile'], heightM: number,
  color: string, outline: FurnitureDetail['outline']): FurnitureDetail {
  return { id, label: id.replaceAll('-', ' '), cue, kind: 'furniture', profile, heightM, color, outline };
}

