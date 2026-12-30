# Fortress: Detailed-mode prop placement

Written 2026-12-29. Covers the pack in [maps/fortress](../../../ui/src/aim/theater/quality/maps/fortress/index.ts) and
its [test](../../../ui/scripts/test-pack-fortress.mjs). Decoration only: nothing here is cover, sightline or collision
evidence. The app offers it since 2026-12-29. That day it was rendered with the real renderer (both floors,
`out/render-quality/packs/fortress/`) and opened in the app on one saved match with no page errors. Nothing has
been compared with in-game footage.

## Sources

The sheets are local downloads that are not in Git, so they are named as paths rather than linked.

| Floor | Sheet | Size | sha256 |
| --- | --- | --- | --- |
| 1F | `ui/public/blueprints/fortress-1.jpg` | 1600 × 900 | `a7f2cb8052690bf47111678fbc3f6bc245ff436e3030243b67e46e358646088c` |
| 2F | `ui/public/blueprints/fortress-2.jpg` | 1600 × 900 | `10f1131fd3e90fe0f492ba334cb1c654d6713681f7a2b5502e8c6daaadce4425` |

- Geometry: `research/map3d/fortress.json` as changed by `displayedPlan`, stairs from
  `research/map3d/stairs/fortress.json`, room notes in [map-detail/fortress.md](../map-detail/fortress.md).
- Room names: RainbowReplays' labels (`research/map3d/rooms/room_labels.json`).
- Tracks: one saved match, `research/map3d/tracks/Match-2026-12-29_14-20-56-32112.json.gz` (map code
  `Map(398899676157)`), which appeared while this pack was being written and held 4 rounds when last read. It was used
  for the floor-scale sweep and the raised-floor check. Four cached public matches (32 rounds, ignored `out/`) were
  used for placement, positions only. No game build was looked up for either.
- No web search. No assets copied.

The sheets put the whole building in about 210 × 220 pixels at about 0.25 m per pixel, so most objects are only a
few pixels across. Identities are far less certain than footprints.

## Method

Each room was cropped from its sheet, enlarged, and its visible shapes traced in sheet pixels. Footprints were checked
against the displayed walls, hatches and stairs, and against floor-height track samples. All heights are estimates.

Confidence: **traced** means the outline is visible on the sheet; **inferred** means the identity is a guess;
**low** means barely visible or added as room dressing (wall fittings, some jars and lanterns).

## Coverage

| Floor | Bomb sites | Props (traced / inferred / low) | Textiles | Triangles in preview |
| --- | --- | --- | --- | --- |
| 1F | Cafeteria and Waiting Room; Hammam and Sitting Room | 81 (11 / 36 / 34) | 8 | 200,178 |
| 2F | Bathroom and Commander's Office; Dormitory and Games Room | 67 (13 / 16 / 38) | 11 | 156,278 |

The preview counts props and textiles only, not walls or slabs. The roof is skipped.

Unfurnished: the stair rooms, and the 2F office niche and west passage, where the sheet shows a bare passage or
landing. The 2F alcove has only flat rugs.

Published furniture replaced or suppressed: `west-island`, `pale-table`, `north-bench` (1F); `tiled-island`,
`north-bench`, `front-pad` (2F).

## Floor scale

`floorScale` is 1.02 on both floors.

The shared [sweep](../FLOOR_SCALE_FIT.md) on the saved match, run on the final pack, marks both floors **weak** (one
match):

| Floor | Floor samples | Solid props | At 1.02 | Least | Near |
| --- | --- | --- | --- | --- | --- |
| 1F | 709 | 40 | 0 | 0 at 0.96–1.04 | 0.96–1.06 |
| 2F | 14,691 | 21 | 115 | 108 at 1.00 | 0.99–1.02 |

A separate count on the cached public matches, on the final pack, leaving out the flush hammam centrepiece:

| Floor | 1.00 | 1.01 | 1.02 | 1.03 | 1.04 |
| --- | --- | --- | --- | --- | --- |
| 1F | 1,120 | 1,045 | 1,071 | 1,206 | 1,326 |
| 2F | 833 | 684 | 678 | 571 | 742 |

On 2F the lead of 1.03 comes from one prop, the lounge table (173 samples at 1.02, 87 at 1.03); without it the two are
505 and 484. These counts were also used to remove conflicting props, so they are not independent evidence. The fitted
camera's 0.47 % per metre of height, over a 4.4 m floor, also gives about 2 %.

## Track findings

- **Hammam centrepiece.** Players walk across the printed octagon at floor height, so it is a low step, not a block.
- **Hammam south-west.** Players stand 0.82 m above the main floor south-west of the diagonal the sheet draws there,
  with in-between heights along it. It is modelled as a raised floor with two steps, and the two fountains and the jars
  stand on it. The height comes from tracks; the outline is approximate and the steps are a guess.
- **Removed.** Low-confidence dressing that players walk straight through, the lounge lockers, two planters and one
  footlocker left without its bunk. A round red shape in the 2F alcove became a flat rug.
- **Kept despite traffic** (more samples per m² than their room, identity still the best reading of the sheet): 1F
  east shower stall (open-fronted), south pantry shelves, waiting seat, music-room tea table, kitchen fridge; 2F
  lounge table, games round table, gallery wall basin, south-alcove jars. The west sitting-room divan is walked about
  as much as the room around it.

## Choices a reader should know

- The 2F bathroom shows only a dark vanity and a spot by the north-east corner. There is no bathtub. Towel rails and
  a mat come from the room name.
- The infirmary's framed pale shape is wider than one bed and was read as two cots side by side.
- Wall fittings stand on the nearest wall the 3D view draws. Where the sheet's wall is breakable or was dropped, a
  lantern or hanging moved, in places by several metres.
- The courtyard opening on 2F is a `voids` polygon with parapets round it.
- Three 1F flights are redrawn and each covers at least 95 % of its mined cells. The mined cells on 2F are hidden
  with `phantomStairs` and `modelledStairs`; the two tower stairs there are props.

## Weak points

- The authoring previews in `out/render-quality/maps/fortress/` are a plain rasteriser with flat walls and floors.
- Many props are low confidence, and several (bright spots read as fountains, dark runs read as lockers or cabinets)
  are guesses about shapes a few pixels wide.
- The bathroom, the tower rooms, the terrace and the south corridor look sparse. So does the south half of the
  dormitory, a bomb site: players walk all over it and the sheet draws nothing clear, so it has wall pieces only.
- The test's anchor points were read from separate enlarged crops, but by the same author as the placements.

## Checks

2026-12-29, from `ui/`:

- `node --max-old-space-size=2000 --experimental-strip-types --test scripts/test-pack-fortress.mjs`: 11 pass.
- `PACK=fortress node --max-old-space-size=2000 --experimental-strip-types --test scripts/test-detailed-packs.mjs`:
  19 pass, the ready-list test skipped.
- `npx tsc --noEmit -p .`: clean.

Later the same day the pack was listed, and the build, the full UI suite (800 passed) and the typecheck were run.