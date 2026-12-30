# Oregon Detailed placement

2026-12-29. The [Oregon pack](../../../ui/src/aim/theater/quality/maps/oregon/index.ts) covers B, 1F, 2F and the 3F tower gallery. The gallery renders in isolation at the published `zBase` of 7.15 m. Its `zBand` is null, so isolated rendering gives no evidence of automatic floor assignment. Roof has no published footprint and is outside the pack.

## Sources and coverage

The four 1600 × 900 blueprint JPEGs came from the paths and sheet numbers in the [published map](../../../research/map3d/oregon.json). Enlarged clean crops, displayed-wall overlays, and prop outlines were compared on each sheet. A filtered green-channel crop helped read furniture under the red overlay on 2F. The markings and dark areas in those crops can still obscure object identity. Plan cues and published object identifiers came from the [Oregon detail notes](../map-detail/oregon.md) and the published furniture registry. Stair run profiles use the [mined cells](../../../research/map3d/stairs/oregon.json). Individual heights, materials and small model details are estimates.

| Floor | Coverage | Traced / inferred / low | Scale |
| --- | --- | ---: | ---: |
| B | 12 zones across Laundry, Supply, the closet, Freezer, Pillar and Blue rooms, South Store, corridors and three stairwells. | 9 / 12 / 9 | 1.00 |
| 1F | 17 interior zones plus the south yard. Meeting Hall has the low stage, lectern, runners and pews. Kitchen has the checkerboard and L-shaped island. Dining, Showers, Security, Classroom, the Small Tower and Garage have separate finishes and furniture. The yard has the yellow bus and timber pile. | 16 / 34 / 22 | 1.02 |
| 2F | 16 zones across Kids' Dorms, the main dorm, the master bedroom, Trophy, Armory, the attic, the tower landing, the Office, the Small Tower rim and roof terrace. | 14 / 28 / 11 | 1.00 |
| 3F | Four sides of the gallery and the beam crossing the open centre. | 1 / 0 / 0 | 1.00 |

- **B and 1F stairs.** Three runs start in B. On 1F, Small Tower, White and Armory Stairs use profiles sampled in 0.25 m slices. The 1F tower model follows the printed steps. Some mined cells continue south over the flat-looking Rear Stage. The visual stairs stop at the printed run and leave that stage level. The stage and the gate between tower levels need vertical evidence.
- **1F walls and yard.** Ten short spans associated with hatch or stage markings and one kitchen stroke are hidden as Detailed phantom walls. The south yard is a sheet-traced apron at the rendered floor height of 0.5 m. The map's outside base is 0.2 m. The yard height and the bus's side and roof treatment are estimates. The rest of the compound remains outside this painted apron.
- **2F floor and armory.** Extra floor restores the terrace and western rooms missing from the published footprint. The 1F sheet matches the lower floor visible through the western Small Tower inset. That inset and the arriving Tower, White and Armory stairs have cuts on 2F. Four spans over the printed Armory floor trap are hidden in Detailed. The rack contents and the identity of the diagonally placed Trophy Room object are interpretations of the sheet. The latter is modelled as a low table.
- **3F gallery.** The centre shows the bright lower room and a transverse dark beam. The cut and beam model follow that reading. The east-side stripe and small mark are ambiguous. Two disconnected breakable wall records northeast of the gallery still draw outside the slab. The sheet shows striped yard clutter there. Its identity and height remain unresolved.

## Saved position check

The [floor-scale sweep](../../../research/rendering/floor_scale_sweep.mjs) compared strong overlaps with the prop rectangles in six saved Oregon matches before the final yard pass and removal of uncertain fittings. The compressed track fixtures do not identify their game builds. The sheets have no build metadata. The comparison measures overlaps within the sampled fits and gives no independent labels for player crossings, dynamic cover or objects.

| Floor | Samples | Overlaps at 1.00 / 1.02 | Result |
| --- | ---: | ---: | --- |
| B | 20,595 | 793 / 710 | Broad minimum at 1.08 (567). Tested 1.02 in the scene and found wall crossings at the Laundry board and south shelf. Kept 1.00. |
| 1F | 16,946 | 239 / 215 | Broad minimum at 1.06 (168). Used 1.02 as a modest adjustment that passed the drawn-wall and sampled clearance checks. Yard props use the traced pixels. |
| 2F | 30,671 | 502 / 581 | Minimum at 1.00. |
| 3F | 57 | 0 / 0 | No solid props in the sweep's set. The samples give no scale estimate. |

## Verification

- The [generic pack checks](../../../ui/scripts/test-detailed-packs.mjs) and [Oregon checks](../../../ui/scripts/test-pack-oregon.mjs) ran together with `PACK=oregon`. Twenty-three passed and one ready-list test was skipped by the filter. All four sheets were present. The Oregon checks cover hashes and dimensions, kind and size limits, landmark anchors and facing, synthetic 1 m shifts and a mirror, and selected hatch and aisle points at drawn positions. The generic suite covers displayed walls, painted rooms, stair replacement, scene construction, ray exclusion and disposal.
- Hardware captures use the [pack harness](../../../ui/scripts/render-pack.mjs) and anonymous figures positioned from saved tracks. Local output is under `out/render-quality/packs/oregon/`. The isolated cutaways drew 123,620 triangles on B, 255,486 on 1F, 177,701 on 2F and 926 on 3F. The `1F+2F` stacked cutaway shows the Small Tower opening above the furnished 1F. The `2F+3F` capture timed out waiting for the viewer's coverage state. The isolated 3F capture succeeded with the camera framed on the gallery.
- Oregon is listed in the [Detailed registry](../../../ui/src/aim/theater/quality/maps/ready.ts). The app capture of 3F was at first an empty viewport: Detailed hid everything around the floor and the default camera looks away from the small tower. Fixed 2026-12-29 by keeping the surroundings on a floor that small; the [open limit](../../KNOWN_ISSUES.md#2026-12-29--detailed-map-packs-open-limits) records the framing. A comparison against independently labelled footage remains open.

## Flagged obstruction review (2026-12-30)

Compared the local blueprint crops at `pillar-shelf`, `corridor-bench`, `closet-shelf`, `rear-shelf`, `garage-bench` and `lobby-rail` with the authored rectangles. The basement crops show dark wall-side markings at the three proposed positions; their identity and depth are not independently established. The 1F crops show dark edge markings near Rear Stage and Garage and a stair-side boundary at Lobby, but do not by themselves establish the modeled objects or clearance. The sheets have no build metadata.

A rectangular-footprint probe of the compressed saved Oregon tracks (six matches, builds not recorded) counted floor-band samples more than 0.2 m inside each drawn rectangle: 125 at `pillar-shelf`, 59 at `corridor-bench`, 60 at `closet-shelf`, and at most four each at `rear-shelf`, `garage-bench` and `lobby-rail`. These are repeated samples, not independent crossings; the probe uses bounding rectangles, not mesh collision, and permits registration and vertical uncertainty. It does not establish whether a player walked through an intact prop. No placement was initially changed on this evidence.

The follow-up removed the Pillar and Closet shelves and Corridor bench after continuous floor-level runs in three matches per prop. The pack test protects four route points. See the [opening review](../WINDOW_REVIEW.md).
