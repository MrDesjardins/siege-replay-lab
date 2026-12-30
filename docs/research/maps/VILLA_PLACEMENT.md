# Villa Detailed placement

2026-12-29. The [Villa pack](../../../ui/src/aim/theater/quality/maps/villa/index.ts) furnishes B, 1F and 2F from the published 1600 × 900 sheets 1, 3 and 4. Sheet 5 shows roof surfaces and a skylight without a playable interior to furnish. The plan, room labels and mined stairs came from the [published geometry](../../../research/map3d/villa.json), [room-label research](../ROOM_LABELS.md) and [Villa stair data](../../../research/map3d/stairs/villa.json). The blueprint build is unspecified. The [registration history](../MAP3D.md#known-caveats) records the first Villa replay as `Y11S4_Alpha05`. The compressed tracks used here carry map and sample data without per-round build IDs.

| Floor | Traced spaces | Props by confidence (traced / inferred / low) | Landmarks |
| --- | ---: | ---: | --- |
| B | 15 | 3 / 17 / 17 | Wine cellar and barrel bays, tasting tables, Art Study and Art Storage, Old Office, garage car and trailer, and three stairs |
| 1F | 36 | 15 / 36 / 21 | Kitchen island, scullery and pantry, Dining Room, memorial displays, draped gallery figure, library, living room, grand piano, entrance inlay, lounge, studio and porches |
| 2F | 26 | 11 / 32 / 13 | Billiards, cards and bar in Games, aircraft pieces in Aviator, Trophy Room cases, Statuary, the vault display, astronomy telescope, Study and the master suite |

The pass used enlarged sheet crops and prop outlines overlaid on each sheet. `traced` covers clear outlines and identifications, `inferred` covers a reading of a visible object, and `low` marks the doubtful ones. Heights, small model details and finishes are estimates. Dark forms in the bike room, astronomy stair landing and along the Trophy and Statuary walls were too ambiguous for a bicycle, globe, mounted trophies or busts. The Statuary floor remains mostly open, with one low-confidence curved seat. Other weak readings include the north wine racks, the Dining Room table under a bright ceiling mark, the pale set in the Study and the furniture silhouettes in Old Office. The piano room and the west hall look sparse from some angles.

## Registration and clearance

The 1F void removes an exterior patch east of the piano room included by the published footprint. The east loggia and west porch use extra floor. The bright 2F strip east of Trophy shows what reads as the level below. Three saved matches contribute zero floor-band samples inside x 1078–1101, y 269–321 on sheet 4, against 665 in an equally sized Trophy strip and 627 in an equally sized Statuary strip. This supports leaving it open in Detailed. The counts alone cannot establish the opening or its edge. Painted boundary segments from the published plan remain around both voids.

Four displayed 2F breakable spans crossed furnishings or floor markings with no corresponding upright wall in the crops. The pack marks one near the telescope, two by the billiard table and one by the Study scatter as visual-only phantom walls. The north master dresser stays at its traced pixels because the fitted placement puts its back in the partition. Six lower-floor stairwells redraw the mined flights, with each run fitted to the median cell height in quarter-metre slices and level landings. The uncovered column counts were 11/341, 3/255 and 13/365 for B, and 11/386, 0/195 and 12/483 for 1F. Arrivals from the level below can still show a jagged edge.

## Saved-track fit

2026-12-30: Removed the low-confidence 1F mud-room shelf. The sheet's dark edge is ambiguous; the placed rectangle contained 28 floor-band samples, 17 over 0.2 m inside, across three rounds in the three saved matches. This is a footprint comparison, not proof of collision or an independent footage check. The pantry north shelf and 2F master nightstand had no floor-band samples in their placed footprints; that does not establish their accuracy. Builds are not recorded per compressed track. Verification: `node --experimental-strip-types --test ui/scripts/test-pack-villa.mjs`.

The [floor-scale sweep](../FLOOR_SCALE_FIT.md) used all 15 rounds in the three committed Villa tracks from December 12, 15 and 16. It counted samples from 0.5 m below to 0.35 m above the floor base and counted overlaps more than 0.2 m inside the footprint of a solid, eligible prop. Samples are consecutive positions rather than independent observations. Footprint rectangles include space under desks, between casks, and inside the U-shaped bar.

| Floor | Floor-band samples | Props counted | Scale | Overlaps at scale | Sweep minimum |
| --- | ---: | ---: | ---: | ---: | --- |
| B | 15,933 | 19 | 1.02 | 845 | 527 at 0.96 |
| 1F | 4,769 | 39 | 1.04 | 21 | 21 at 1.04 |
| 2F | 31,673 | 27 | 1.02 | 857 | 849 at 1.01 |

The downstairs sweep minimum calls for an inward move outside the supported outward fit. B uses the 1.02 supported by 2F until placement can be checked against footage. The largest B overlaps are the office desk (154), tasting table (134), car (121) and closet boxes (113). On 1F the kitchen dresser contributes 12 of the 21. On 2F the largest are the U-shaped bar (342), wing frame (129) and propeller (99). Those counters describe footprint conflicts, including the open middle of the bar. They do not measure collision or establish which samples reflect a registration error. The next evidence to resolve these placements is a labeled view of the object and its adjacent route from the same map revision.

## Verification

- The [Villa tests](../../../ui/scripts/test-pack-villa.mjs) check all three sheet hashes and dimensions, model kinds and plausible sizes, nine crop anchors and facing directions, the landmarks' drawn clearance from passages, hatches, stairs and voids, the six fitted flights, and the prop and triangle budgets.
- The shared pack tests with `PACK=villa` also check displayed-wall clearance, painted coverage, resource disposal and that Detailed décor is outside reference rays. The combined run reported 27 passes and one intentional skip for the global ready-list assertion.
- TypeScript passed with `tsc --noEmit -p .` from `ui/`. Local links in this note resolved.
- Three local GPU capture passes covered the pack during authoring. The first pass covered B and 1F. The second added 2F, including the opening by Trophy. The 45 final shots cover all three floors, with clean-view cutaways, top views and room close-ups, plus 1F with 2F above it. All four configurations built every prop. B, 1F and 2F drew 150,556, 176,972 and 137,150 prop triangles. The whole cutaways drew 314,548, 373,021 and 283,387 triangles respectively, including shared scene geometry and render passes. Local PNGs and reports are under `out/render-quality/maps/villa/final/`. The actors in these stills use saved replay positions. The capture harness selects actors by elevation, so it can include outdoor actors beyond an isolated floor's slab.
- The pack is implemented and checked in the capture harness. Production enablement, live app playback, independent footage comparison and room recognition by other viewers are pending.
