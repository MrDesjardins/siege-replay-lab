# Bank: Detailed-mode prop placement

**Update 2026-12-29 (integration).** Wall-height pillars are now ordinary floor records with `unscaled: true`, so the
displayed-wall test covers them; drawn positions did not move. The B garage, ramp and lift hall and the 1F porch are
painted through `extraFloor`. The test is in `npm test`. See [detailed map packs](../DETAILED_MAP_PACKS.md).
The clearance test now checks props where they are drawn. That found three that `floorScale` pushed into something:
the 1F lobby crate into its column, and on 2F the west janitor stack and the lift debris over hatches. All three are
`unscaled`.

Written 2026-12-29. Covers the pack in [maps/bank](../../../ui/src/aim/theater/quality/maps/bank/index.ts) and its
[test](../../../ui/scripts/test-pack-bank.mjs). Decoration only: nothing here is cover, sightline or collision evidence.
The app's own scene builder accepts all three floors headlessly, and `bank` is in `READY_PACKS`
([ready.ts](../../../ui/src/aim/theater/quality/maps/ready.ts)) since it was opened in the app on one saved match on 2026-12-29. Nothing below has
been seen in Match Review or compared with in-game footage.

## Sources

The sheets are local downloads that are not in Git, so they are named as paths rather than linked.

| Floor | Sheet | Size | sha256 |
| --- | --- | --- | --- |
| B | `ui/public/blueprints/bank-3.jpg` | 1600 × 900 | `02f05e715fb2a6ee53f108f0b2f0b79cdfb33a96e4338554b7bd0b6848ef602b` |
| 1F | `ui/public/blueprints/bank-1.jpg` | 1600 × 900 | `38ccabe2af2254376b7793b3ae7d240058df3f9abb5c74ac3661f16de36a68d1` |
| 2F | `ui/public/blueprints/bank-2.jpg` | 1600 × 900 | `0f1cf9265477a95decb4976eb2c4ffe490be6f93bd1920f899c2585c20eeeb2c` |

The sheet order is not the floor order: the basement is sheet 3.

- Geometry: `research/map3d/bank.json` as changed by `displayedPlan`, stairs from `research/map3d/stairs/bank.json`,
  task notes in [map-detail/bank.md](../map-detail/bank.md).
- Tracks: **one** saved Bank match in `research/map3d/tracks/` (the one filed under the Bank slug, 6 rounds; samples
  from 0.5 m below to 0.35 m above each floor: B 8799, 1F 6005, 2F 8079). Files with unresolved map names
  (`Map(436375283234)`, `Map(441408792952)`, `Map(434715462383)`, `Map(447445273533)`, `Map(441825219764)`,
  `Map(409325881472)`, `Map(419965653950)`) were not guessed at and are not counted.
- Game build: the track file records none.
- Room names: RainbowReplays' labels, reused with credit as in `ui/src/lib/roomLabelData.ts`.
- No web search was used and no assets were copied.

## Method

Rooms were cropped from each sheet at 2–8×, visible outlines traced in sheet pixels, and the footprints drawn back
over the sheet. All heights are estimates. Generic furniture comes from `props/common`; the pack adds its own
builders for what is particular to Bank (vault door, deposit boxes, gold racks, armoured trucks, teller counter,
marble columns, cash machines, curved stair trim, compass roses and so on).

Confidence: **traced** means the outline is visible on the sheet; **inferred** means the identity is a guess;
**low** means barely visible or a weak reading of a smudge.

### Floor scale

Sheets are perspective views registered on wall tops, so floor objects are drawn nearer the image centre than they
stand. Each floor sets `floorScale`. **All three factors are weakly supported: one saved match.** The counts below are
from the shared [floor-scale fit](../FLOOR_SCALE_FIT.md), rerun on the final pack on 2026-12-29: floor-height samples
more than 0.2 m inside a solid prop, placed as the app draws it.

| Floor | Factor | At 1.00 | At the factor | Least | Near (within counting noise) | What it supports |
| --- | --- | --- | --- | --- | --- | --- |
| B | 1.05 | 114 | 114 | 113 at 0.99, 1.02, 1.03 | 0.98–1.06 | nothing: the curve is flat, and 1.05 is a choice |
| 1F | 1.03 | 100 | 5 | 5 at 1.03–1.05 | 1.02–1.06 | some outward scale |
| 2F | 1.05 | 77 | 21 | 21 at 1.05 | 1.04–1.08 | some outward scale |

On B most of the conflicting props already stand against walls, so the factor changes little on screen there.

Pillars and columns that the sheet cuts at wall height (1F porch, lobby, colonnade and square piers; 2F atrium piers)
are already true at their drawn pixels, so they are not scaled. The 2F sheet shows each atrium pillar's shaft beside
its cut, ending about 5% nearer the image centre, which agrees with the 2F factor. The B garage columns are drawn as
whole objects with no wall-height cut, so they are scaled like other floor props.

## Coverage

| Floor | Rooms | Props (traced / inferred / low) | Textiles (traced / inferred / low) | Triangles (app builder) |
| --- | --- | --- | --- | --- |
| B | lockers, CCTV, vault, gold, blue stairs, server, red hall, vault entrance, vault lobby, lower corridor, lift shaft, main stairs, lift hall, garage, ramp, rubble tunnel, sewer | 93 (66 / 16 / 11) | 18 (17 / 0 / 1) | 196,447 |
| 1F | porch, ATMs, lobby, teller front, tellers, tellers' office, closet, archives, admin, square, electrical, staff room, store, open area, hallway, both lifts, loan | 171 (129 / 30 / 12) | 24 (23 / 0 / 1) | 279,412 |
| 2F | exec hallway, vestibule, executive lounge, CEO office, meeting, janitor, front desk, atrium, south hall, main stairs, both lifts, stock | 67 (33 / 25 / 9) | 2 (1 / 0 / 1) | 142,038 |

- 1F is over the "under 100 props" aim: the banking hall repeats columns, planters, teller desks and papers.
- The only room without a prop is the 2F exec hallway, where the sheet shows red carpet and nothing else.
- The roof is skipped.

Published furniture replaced: `west-display`, `west-stand`, `desk-chair`, `return-chair`, `west-desk`, `east-desk`,
`east-return`, `conference-bench`. Suppressed with no model: 2F `north-bench` and `square-island`, which are 1F
objects seen through openings on the 2F sheet.

Stairs: the main U (B to 1F and 1F to 2F), the square stair from B and the curved lobby stair are redrawn, each
covering at least 95% of its mined cells. The curved stair is approximated by 70 level blocks on the mined cell grid
with a curved trim prop over them (stone slabs, red carpet, balustrades). Flights the app does not draw are not
authored.

## Findings

- The 2F lobby, ATM and loan area (sheet x below about 635), the middle of the four-pillar atrium and the stair strip
  north of it are open to 1F. The sheet shows 1F furnishings there, shifted toward the image centre (the hedge box,
  stair treads and their balustrade match 1F's). Nothing is placed in them, and they are declared as `voids` (below).
  The saved match has no floor-height sample in the lobby area or the stair strip, and 6 in the atrium void.
- On 1F the flat treads north of the atrium stand in for the opening over the B to 1F square stair.
- The dark strips beside the CEO office's east wall read as the wall's own face seen in perspective. With the wall
  breakable and players walking through that line, they are not modelled as furniture.
- In the 2F stock room, the strip along the window wall breaks where the windows break, and the red and blue strip
  along the south wall follows the wall's face. Neither is modelled.
- The square pillars use a plain marble model of this pack: the shared square column carries hazard stripes.
- The B server room's east wall shows a strip that looks like a third rack at y 437–464, but a player holds that spot.
  Only the two racks above it are placed.
- The 2F janitor room's long pale object runs across a floor hatch. Only its ends beside the hatch are placed.

## Plan segments treated as objects

`phantomWalls` leaves these unpainted; they are still ray tested.

| Floor | Segments | Why |
| --- | --- | --- |
| 1F | crosses at the three western lobby columns | the sheet draws round columns, built as props |
| 1F | two short segments at the staff-room table | the sheet draws a table |
| 2F | three short segments in the janitor room | they outline the floor hatch; the sheet draws no wall |
| 2F | one segment beside the janitor's trolley | it follows the trolley's edge |
| 2F | two segments at the west stock-room table | they follow the edge of a hatch and the table |
| 2F | six short segments at three atrium pillars | they outline the pillars, built as props |

## Track conflicts that remain

Samples at floor height inside a drawn (scaled) footprint, 0.2 m in from each edge, all from the one match. Flat or
walkable kinds (paper, compass roses, gold spill, rubble, flat stair treads) are not counted. Listed from the count
made before the three `unscaled` additions above; the floor totals in the floor-scale table are current.

- B: lockers south 29, server duct 16, server rack 1 14, CCTV north shelf 12, server unit 12, server rack 2 9; six or
  fewer on 16 other props.
- 1F: colonnade post 2 3; one or two on eight others (among them one porch column and both south square piers).
- 2F: meeting sideboards 9 and 6, stock west table 3 (and 499 samples 0.25–2 m above the floor there, so someone
  stands or climbs on that spot), janitor stack 2, one meeting chair 1.

## Open questions and unidentified objects

| Where (sheet px) | What the sheet shows | Drawn as |
| --- | --- | --- |
| 2F x 992–1003, y 335–378 and 440–480 | Dark panels on the CEO office's east wall | Wall finish only |
| 2F x 993–998, y 490–505 | Small red item in the janitor room | Nothing |
| 2F x 678–700, y 525–555 | Dark mass in the front-desk corner | Two dark armchairs (low) |
| 2F x 1029–1037, y 393–417 | Pale oblong with four dark marks | Bench like the lobby's (inferred) |
| 2F x 965–977, y 653–719 | Pale strip along the stock-room windows | Nothing (wall face) |
| 2F x 850–965, y 714–723 | Red and blue strip along the south wall | Nothing (wall face) |
| 2F x 757–822, y 660–682 | Broken glass, most likely on the half landing below | Nothing |
| 2F x 774–785, y 628–657 | Two sloping handrails of the flight down | Nothing (inside the stair opening) |
| 2F x 1062–1108, y 364–369 | Dark toothed line under the atrium's north pillars | Nothing (1F stair balustrade seen through) |
| B x 1134–1144, y 437–464 | Dark strip in the server room | Nothing |
| 2F terrace and both street sides | Umbrellas, planting, paving outside the walls | Nothing |

In-game footage would settle the server-room strip, the CEO wall panels and what the stock room's west desk carries.

## What the pack contract could not express

- `StairRun` is an axis-aligned box, so the curved stair is many blocks plus a trim prop.
- The curved trim uses `mount: 'wall'` so `floorScale` leaves it where it is. The Bank test excuses it from the
  wall-backing and room checks; `test-detailed-packs.mjs` does not check wall-mounted items against walls.

## 2F openings

Declared as `voids`: no 2F floor is painted there, and the published 2F slab is cut when 1F is the dressed floor. In
2F sheet pixels, never scaled:

| Opening | Polygon |
| --- | --- |
| Lobby, ATM and loan area, seen from above | (468,169) (543,169) (543,187) (717,187) (717,169) (791,169) (791,328) (732,327) (702,334) (670,353) (648,379) (636,411) (633,442) (633,629) (468,629) |
| Atrium void and the stair strip north of it | (1055,332) (1131,332) (1131,443) (1055,443) |
| Main stair from 1F | (757,633) (787,633) (787,624) (822,624) (822,690) (757,690) |

The polygons are read by eye from the sheet (about ±4 px). Edges that follow walls or columns are the drawn pixels.
The atrium's west, east and south edges and the stair's north edge are floor-level lines, written where the scaled
rails are drawn; the east half of the stair's north edge follows the head of the mined flight. The test checks that
the floor mask is open inside and painted beside them. The local preview page does not draw voids; the capture script
([render-pack.mjs](../../../ui/scripts/render-pack.mjs)) draws them through the viewer's own renderer.

## Limits

- The preview is a local page under `out/render-quality/maps/bank/preview` with its own walls, floor textures and
  lights, rendered in headless Edge with SwiftShader. The app's materials, lighting and draw calls will differ. The
  app builder reports 92, 116 and 59 prop meshes for B, 1F and 2F; GPU frame time was not measured.
- Weakest looking: the 2F atrium, lifts and ring hallway are sparse, as on the sheet; the CEO office and lounge are
  dark under the preview lights; room floor colours under the sheet's hatching on 2F are guesses.
- Columns and pillars are capped at the app's cut-wall height.
- Wall pictures are generic.

## Checks run

- `node --max-old-space-size=2048 --experimental-strip-types --test ui/scripts/test-pack-bank.mjs`: 13/13 passed.
  Covers sheet hash and size, ids and kinds, published furniture replaced, room containment, walls, doors, hatches and
  stairs, wall items backed by a wall, sizes, facing, sheet anchors, unscaled pillars, the 2F openings, stair coverage and a triangle budget. It is
  part of `npm test`.
- `ui/scripts/test-detailed-packs.mjs` covers the Bank cases with every other pack (records, no solid floor prop
  across a displayed wall as drawn, pinned openings and phantom lists, build and dispose).
- The anchors are centres read by eye from enlarged, unmarked sheet crops; a 1 m shift or a mirrored model fails
  them. The same author read them and traced the pack, so they catch placement slips, not a misreading of the sheet.
- The UI suite, typecheck and build cover the pack; [status](../../STATUS.md) has the latest results.
- The app's `prepareShading` and `buildDetailedScene` run headlessly on each floor: no failed props.
- Outlines drawn back over the three sheets and read; preview cutaways and eye-level views over six rounds.
- In the app: opened in the app on one saved match on 2026-12-29, every dressed floor, with no page errors. Not run: any comparison with footage.
