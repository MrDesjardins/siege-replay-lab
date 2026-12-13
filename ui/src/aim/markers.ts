/**
 * A stable, distinct id for one aim marker. Two recorded marks can share a
 * kind and an elapsed time (coincident counter drops, or a rounded packet
 * time), so the position in the marker list disambiguates them without
 * implying a second reading.
 */
export function markerKey(marker: { kind: string; t: number }, index: number): string {
  return `${marker.kind}-${marker.t}-${index}`;
}
