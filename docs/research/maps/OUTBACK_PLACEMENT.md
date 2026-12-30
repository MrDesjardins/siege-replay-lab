# Outback: Detailed-mode prop placement

Written 2026-12-29. Covers the pack in [maps/outback](../../../ui/src/aim/theater/quality/maps/outback/index.ts) and its
[test](../../../ui/scripts/test-pack-outback.mjs). Decoration only: nothing here is cover, sightline or collision
evidence. The app does not offer this pack, so nothing below has been seen in Match Review or compared with in-game
footage. See [detailed map packs](../DETAILED_MAP_PACKS.md).

## Sources

The sheets are local downloads that are not in Git, so they are named as paths rather than linked.

| Floor | Sheet | Size | sha256 |
| --- | --- | --- | --- |
| 1F | `ui/public/blueprints/outback-1.jpg` | 1600 × 900 | `592aa634171ac6ace1c5758cdd2dc40820e78e838017b832cd276fb3a4ea5059` |
| 2F | `ui/public/blueprints/outback-2.jpg` | 1600 × 900 | `ea7ce05c9f9b5acff086574a1007d2a11c9733cf043927d576e9e20f4d29da72` |

- Geometry: `research/map3d/outback.json` as changed by `displayedPlan`, stairs from `research/map3d/stairs/outback.json`,
  room notes in [map-detail/outback.md](../map-detail/outback.md).
- Tracks: 5 saved matches filed under `Map(441825219764)`, which the app maps to Outback from a player-labelled match
  (see [status](../../STATUS.md)). Used for the floor scale and to check where players walk.
- Game build: not recorded per track file here.
- Room names: RainbowReplays' labels, reused with credit as in `ui/src/lib/roomLabelData.ts`.
- One web search for room themes, covering Fandom, Ubisoft and siege.gg pages. It gave no room layout. No assets were
  copied.

## Method

Each room was cropped from its sheet, its visible outlines traced in sheet pixels, and the footprints drawn back over
the sheet. Heights are estimates. Confidence: **traced** means the outline is visible on the sheet; **inferred** means
the identity is a guess; **low** means barely visible, unidentified, or added as wall dressing.

Reading traps on these sheets, none of which is furniture: coloured strips along east walls are wall faces seen in
perspective; sunburst circles on 1F are lamp pools; red diagonal bands on 2F are the line-of-sight overlay; five-arm
stars are ceiling fans (not modelled).

## Coverage

| Floor | Props (traced / inferred / low) | Textiles (traced / inferred / low) | Prop triangles |
| --- | --- | --- | --- |
| 1F | 96 (30 / 32 / 34) | 15 (7 / 6 / 2) | 193,624 |
| 2F | 64 (22 / 26 / 16) | 9 (4 / 0 / 5) | 151,724 |

The preview's whole-scene counts, walls and figures included, were about 420,000 (1F) and 315,000 (2F). The Roof is
skipped. The forecourt, pumps and outdoor vehicles lie outside the published footprint and are not modelled. No room
on the sheets or in the labels could be identified as a convenience store.

| Floor | Room | What is there |
| --- | --- | --- |
| 1F | Restaurant | three red booths, servery, register, chair, pot, pictures, lamp |
| 1F | Kitchen | island with hobs, pass, counters, prep table, sink, grill, griddle, fridge |
| 1F | Reception and entry | L-shaped counter, screen, chair, plant, mat, loose papers, bench |
| 1F | Lobby and east lobby | booth, sign, cabinets, crate, stool; two seats, settee, board |
| 1F | Red bedroom | striped-quilt bed on an olive rug, dresser, shelf, nightstand, stools |
| 1F | Green bedroom | green-quilt bed, desk with papers, white units, bundles |
| 1F | Bathroom and washroom | tub, two basins, toilet; a basin unit and radiator |
| 1F | Motel hall (reptile display) | two reptile tanks, cabinet, pot, picture |
| 1F | Garage and mechanic shop | rally car 24 on a two-post lift, tool chests, benches, compressor, parts rack |
| 1F | Bike room | two motorcycles, work tables, shelf |
| 1F | Waiting, porch, east corridor, yellow room | lantern stands and clutter; gas tanks; cabinet and rack; lamps, shelf, tarp |
| 2F | Shark room | hung shark over the stair opening, rails, display case, bench, pictures |
| 2F | Bull hall | mechanical bull in an oval ring, lamp, trophies |
| 2F | Party room | DJ deck, lit dance floor, two couches |
| 2F | Piano room | upright piano, sofa, cabinet, round rug |
| 2F | Games | green-felt card table, dartboard, armchair, game machine, shelf, case |
| 2F | Office and supplies | long table, grey table, filing cabinets, desk; racking |
| 2F | Lounge | settee corner, long bench, two screens, chair, rail |
| 2F | Dorms | bunk frame, cot, two locker rows, rug |
| 2F | Laundry and showers | sorting island, basket, pipes and shelves; shower stalls |
| 2F | Motel hall, terrace, restaurant lobby | rails, cabinet, plants; table, cooler, pots, drum; bench, cabinet |

Rooms without furniture: the closet (finish only) and the nook (one striped floor mark).

Published furniture replaced: `bed-foot`, `green-end`, `corner-seat`, `checker-island`, `cafe-seat`, `cafe-return`,
`white-rack`, `pale-top`, `garage-hood`, `wood-case`, `piano-top`, `dark-top`, `games-side`, `green-case`,
`inset-chair`, `office-table`, `dark-box`.

Left out on purpose:

- A dorm footlocker, a low grey dorm unit and a red seat in the piano room. Each sits at the edge of a floor hatch and
  would have covered it in 3D.
- A brown strip in the closet and a grey fitting in the compressor shop. Both fall where the displayed plan has a door
  or an opening.
- A small red object with a black loop by the bike room stair (about x 846–856, y 562–576), not identified.

Stairs: five flights are redrawn on 1F (west exterior, yellow, garage, north exterior, shark), with step heights taken
from the median mined height every 0.25 m. Each covers at least 95% of its mined cells. The garage stair uses the wood
look because the concrete look drew a solid grey block. Four openings on 2F (garage, shark, yellow stair, lounge
stair) let 1F show.

The shark is declared as a floor item with `unscaled`, because the shared pack test does not allow a custom ceiling
kind.

## Floor scale

`research/rendering/floor_scale_sweep.mjs outback`, 5 matches. The score counts saved positions inside furniture
footprints, so a lower score is better. See [floor scale fit](../FLOOR_SCALE_FIT.md).

| Floor | Samples | Least | Near (within counting noise) | Chosen |
| --- | --- | --- | --- | --- |
| 1F | 20,385 | 451 at 0.98 | 0.96–1.00 (490 at 1.00; 569 at 1.02) | 1.00 |
| 2F | 41,111 | 1,236 at 1.04 | 1.02–1.05 | 1.04 |

The sweep marks both floors **weak**. 1F has five near factors. The pack test does not allow a factor below 1, so 1.00
is the near factor available; Kafe 1F and Lair 1F and 2F are also set at 1. The usual fallback of 1.02 was not used
because it lies outside the near band. On 2F, leaving out the walk-in showers and the bull ring gives 638 at 1.04, near
1.02–1.04.

## Track conflicts that remain

Floor-level samples more than 0.2 m inside a footprint. The check treats every footprint as a full rectangle.

| Floor | Prop (samples) | Likely reading |
| --- | --- | --- |
| 1F | reception counter (84) | L-shaped: the rectangle includes the standing space inside the L |
| 1F | green bed (78), rally car (56), reptile tank (41), reptile cabinet (31) | unexplained; position or floor scale may be off |
| 2F | shower stalls (401), bull ring (197) | walk-in by design |
| 2F | grey office table (124), piano sofa (123), supply unit (97), office shelf (88) | footprint may be too deep, or the piece is low enough to step over |

## Unidentified and weak

- Unidentified or guessed: a red and yellow striped object in the office (flat mark), the glowing six-circle clusters
  in the waiting room (drawn as lantern stands), the white square fitting in the washroom, the long dark laundry trough
  (drawn as a sorting island), the items on the green rugs in the games room, and the terrace pieces.
- Many footprints are larger than real furniture because they follow the drawing. The size check is looser than
  Kafe's, which allows 0.03 m over the common models' tested range. Here any common prop may be up to 1.5 times the
  largest tested footprint (and down to 0.85 of the smallest), and 18 named pieces up to 2.6 times. Heights stay in
  range.
- The motel hall, lobby and entry are sparse.
- The 2F side of the stairs shows the jagged mined cells, and the exterior west and north stairs stick out past the
  walls.

## Checks run

On 2026-12-29, from `ui/`:

- `test-pack-outback.mjs`: 11 pass. It checks sheet hashes, ids and kinds, rooms, clearances against displayed walls,
  passages, hatches and stair treads (a tread more than 0.3 m above a prop's top is ignored; the hung shark is left out
  of this check altogether), wall items, sizes, facing, anchors (a 1 m shift or a mirror fails), stair
  coverage, the triangle budget and the 2F openings.
- `PACK=outback test-detailed-packs.mjs`: 19 pass, 1 skip.
- `tsc --noEmit -p .`: exit 0.
- `RENDER_HARDWARE=1 scripts/render-pack.mjs outback`: no failed props. Captures are local, in
  `out/render-quality/packs/outback/`.

Not run: the full UI suite, a build, and any check in the app or against game footage.

The 2026-12-30 follow-up omitted the 2F Office shelf and Terrace unit. The sheet trace did not justify their drawn volumes across repeated floor-level routes. The pack test checks both approaches. See the [opening review](../WINDOW_REVIEW.md).
