# Coastline: Detailed-mode prop placement

**Update 2026-12-29 (integration).** The 1F sun room is painted through `extraFloor`, the openings were seen in the
capture harness and the test is in `npm test`. See [detailed map packs](../DETAILED_MAP_PACKS.md).

Written 2026-12-29. Covers the pack in [maps/coastline](../../../ui/src/aim/theater/quality/maps/coastline/index.ts)
and its [test](../../../ui/scripts/test-pack-coastline.mjs). Decoration only: nothing here is cover, sightline or
collision evidence. Which packs the app loads is decided by the renderer's
[pack registry](../../../ui/src/aim/theater/quality/maps/registry.ts). This pack was opened in the app on one saved match on 2026-12-29. It has
not been compared with in-game footage.

## Sources

The sheets are local downloads that are not in Git, so they are named as paths rather than linked.

| Floor | Sheet | Size | sha256 |
| --- | --- | --- | --- |
| 1F | `ui/public/blueprints/coastline-1.jpg` | 1600 × 900 | `6541c76f1ee5c2102cef7d5b4c880c778a52776724627d7dc3fb2b11cf3a5970` |
| 2F | `ui/public/blueprints/coastline-2.jpg` | 1600 × 900 | `49d9baa8b55c7f355b3ce60eec55306b850c510d8c10c3263d625ad0d624bbea` |

- Geometry: `research/map3d/coastline.json` as changed by `displayedPlan`, stairs from
  `research/map3d/stairs/coastline.json`, room notes in [map-detail/coastline.md](../map-detail/coastline.md). The sheets
  map to the world through the map's registration (fitted from 2 matches, about 0.08 m per pixel).
- Tracks: the saved Coastline matches in `research/map3d/tracks/` (6 matches, 35 rounds). 13 other files carry only
  unresolved map names (`Map(434715462383)` × 4, `Map(441825219764)` × 5, `Map(409325881472)` × 2,
  `Map(441408792952)` and `Map(447445273533)`); they were not guessed at and are not counted.
- Game build: the track files record none.
- Room names: RainbowReplays' labels, reused with credit as in `ui/src/lib/roomLabelData.ts`.
- One web search for room descriptions: [Ubisoft's Coastline page](https://www.ubisoft.com/en-ca/game/rainbow-six/siege/game-info/maps/coastline),
  [a siege.gg map guide](https://siege.gg/news/3235-rainbow-six-siege-map-guide-coastline) and the
  [Fandom page](https://rainbowsix.fandom.com/wiki/Coastline). It gave room and site names, not an object inventory.
  No assets were copied.

## Method

Each room was cropped from its sheet, its visible outlines traced in sheet pixels, and the footprints drawn back over
the sheet. Footprints were then compared with floor-height track samples. All heights are estimates except the two
sideboards on the 2F penthouse's east wall (from where tracks stand).

Floor scale (the sheets are perspective views): **1.03** on both floors. The shared
[floor-scale fit](../FLOOR_SCALE_FIT.md), rerun on 2026-12-29 over six saved matches, counts samples inside solid floor
props for factors 0.96–1.10. 1F has a clear minimum (303 samples at 1.00, 125 at 1.03, the least). 2F is shallow and
marked weak (294 at 1.00, 280 at 1.02, 299 at 1.03), so it takes the factor 1F supports.

Confidence: **traced** means the outline is visible on the sheet; **inferred** means the identity is a guess; **low**
means barely visible or added as room dressing (framed pictures, wall lamps, planters, screens, curtains, skirting).

## Coverage

| Floor | Rooms | Props (traced / inferred / low) | Textiles (traced / inferred / low) | Prop triangles |
| --- | --- | --- | --- | --- |
| 1F | sunrise entrance, Sunrise Bar, north hall, kitchen, pantry, service entrance, north-east room, toilets, lobby, Blue Bar, library, courtyard, sun room, security | 104 (60 / 17 / 27) | 21 (20 / 0 / 1) | 184,378 |
| 2F | Hookah Lounge, Billiards, the room beside it, Aqua, south strip, hall, VIP, bathroom, washroom, Penthouse, Theater, TV hallway, south-east room, south-east stair head, luggage | 84 (29 / 13 / 42) | 8 (4 / 3 / 1) | 104,466 |

- Map-specific builders (20): timber counter, curtain, skirting board, L booth, screen partition, light strip, rounded bar corner, bottle shelf, hookah seating,
  round sofa, ottoman, tub chair, daybed, trunk, cue rack, towel rail, palm, toilet cubicle, ledge, globe.
  Everything else uses the common kinds.
- Sparse rooms: the 1F entrance (the sheet shows a dome overhead), the 2F Theater (a glow and three low pale pieces along its walls, which are modelled), the
  south strip and the south-east stair head. Their floors stay empty where the sheet's are.
- Wall dressing (low confidence, nothing on the sheets shows it): drapes, framed pictures and skirting in the Theater,
  Penthouse and Aqua, and drapes and pictures in the Blue Bar and 1F entrance. A test keeps every wall item on a solid
  wall, clear of doors, windows and breakable runs.
- Stairs: the west-deck flight, the Sunrise U and the south-east flight are redrawn, each covering at least 95% of its
  mined cells. The mined climb along the 2F Penthouse's east wall has no stair on the sheet and is listed in
  `phantomStairs`.
- Published furniture replaced: `west-seat`, `north-arm`, `south-arm`, `brown-chair`, `pale-return`, `blue-bench`.
  `west-booth` is suppressed: it is printed on the west deck from the room below. These are
  all the published furniture items on both floors; the test checks that.
- Phantom wall: the plan traces the library fireplace's white face as a wall.

## Choices that depart from the drawn outline

- The billiard table is drawn about 3.5 × 2 m on the sheet and built at 2.9 × 1.7 m. The angled Blue Bar table is
  narrowed to 1.6 m.
- The pale rim and the west timber seat of the lobby's sunken lounge are 0.2 m high: tracks cross them in 22 and 19
  rounds.
- The bathroom's large glossy surface is drawn as a flat sunken bath. That reading is an inference.
- The 1F library's room outline is notched around the partition spur on its east wall.
- Aqua: a faint dark shape under the sheet's red bands sits where the saved tracks leave a gap about 2.8 × 1 m, with
  heavy walking around it. It is drawn as a plain dark unit (low confidence, identity unknown), sized to the gap. An
  earlier aquarium reading was dropped: players crossed it, and nothing on the sheet shows a tank.
- A short VIP bench that tracks stood in was removed, and the dressing stove in the kitchen moved clear of tracks.
- The library desk uses the oak table for its honey colour. The Blue Bar counter is a map-specific light timber counter
  with a blue strip on the staff side, and the lit floor beside it is a light blue patch.
- Hookah Lounge and VIP use darker floor and wall tints and tighter lights, after their darker look on the sheet.

## What the renderer or plan needs

| Item | Effect now |
| --- | --- |
| 1F lobby middle is a sunken lounge; players stand about 0.75 m below the floor there | Drawn flat: the contract has one floor height |
| 2F courtyard (sheet x 699–848, y 437–571) is open to below, but the 2F footprint has no hole | Authored as a `voids` polygon, so no floor is painted there. Occlusion keeps the published slab. Not checked in the app |
| 2F south strip (y 656–677) shows the 1F library through; `coastlineBalcony` covers only the west deck | Plain pale floor |
| 1F sun room (x 697–769, y 563–621) lies outside the published 1F footprint, though tracks walk it | Its floor finish is likely clipped |
| West deck: drawn by the app from the roof sheet | The pack adds nothing on it; the deck seating printed there is not modelled |
| Pool: outside the footprint | Not modelled |

Stray plan segments with no prop across them cannot be hidden by `phantomWalls` and stay painted (sheet pixels):
1F service entrance around x 858–899, y 359–380; x 863.5, y 259–288; a short diagonal at x 565–575, y 576–579; 2F
south-east stair lines around x 906–983, y 630–655. Breakable strays also remain: 2F (577, 383–404), (541–562, 637),
(822–843, 600), (590–611, 276), (613–629, 422–430), (960, 241–256); 1F (994, 593–618).

Sheet openings and walls missing from the plan: the west-deck door in the Hookah Lounge's west wall (about x 533,
y 328–354; tracks cross the solid wall) and the diagonal door wall between Billiards and Aqua (about 595,566 to
614,547). The plan also lists few interior doorways; the test carries a hand-read list.

## Track conflicts that remain

Samples / rounds inside a floor-scaled footprint (0.2 m in from each edge); counts under 8 are omitted.

- 1F: lobby rim north 104/22 (median 0.34 m below the floor, stepping into the lounge), lobby timber seat 59/19, lobby
  rim west 26/11, lobby counter east 19/3 (at −0.8 m), courtyard stone platform 19/4, hall bench east 13/4, courtyard
  slab 13/1, hall bench west 11/3, library red seat 11/3, small booth 10/2, Sunrise Bar west 8/3.
- 2F: VIP round sofa 104/18 (players enter its open middle, which the square footprint includes), Penthouse daybed
  54/4, billiards side table 31/14, Aqua pink chair 28/5, Penthouse ottoman 23/5, washroom basin counter 21/1, middle
  luggage trunk 14/3, south sideboard 11/3, north sideboard 8/3.

The daybed, Aqua chair and billiards side table are clear on the sheet and were left where drawn.

## Open questions and unidentified objects

| Where (sheet px) | What the sheet shows | Drawn as |
| --- | --- | --- |
| 1F x 465–540, y 213–262 | Large egg-shaped dome; tracks pass under it | Nothing |
| 1F x 700–734, y 297–351 | Nothing clear; mined cells 0.5–0.8 m high suggest a counter or vault | Nothing beyond the pass counter |
| 1F x 1024–1029, y 253–269 | Red item beside a doorway | Nothing |
| 1F x 945–975, y 260–266 | Faded shadow | Nothing |
| 1F x 630–636, y 503–521 | Leg of the Blue Bar's L, walked through | Nothing |
| 1F x 981–986, y 486–519 | Framed item beside the lobby door | Nothing |
| South-east stair | Diagonal handrail | Nothing |
| 2F x 606–621, y 552–570 | L-shaped ledge, walked through | Nothing |
| 2F x 960–985, y 297–311 | Small scattered items in the Penthouse, walked through | Nothing |
| 2F x 902–1001, y 437–570 | Theater: a bright glow in the open middle | Nothing; only the carpet, the pale pieces by the walls and wall items |

## Limits

- The preview is a local page under `out/render-quality/maps/coastline/preview` with its own walls, floor textures,
  lights and balcony stand-in, rendered in headless Edge with SwiftShader. The app's materials and lighting will differ.
- The test's anchors are centres read by eye from unmarked sheet crops by the same author as the pack, so they catch
  placement slips, not a misreading of the sheet.
- The hookah seating is an inference: the sheet shows little under its red bands.
- Ceiling fittings hang at about 3 m, above the app's cut walls. Wall pictures are generic.
- 1F has 104 props, slightly over the under-100 budget, because of the wall dressing.

## Checks run

- `node --experimental-strip-types --test ui/scripts/test-pack-coastline.mjs`: 14/14 passed. Covers sheet hash and size,
  ids and kinds, room containment, walls, doors, hatches and stairs (traced and floor-scaled), phantom walls, wall items
  on solid wall, the empty courtyard void, sizes, facing, sheet anchors, published furniture ids, stair coverage and a triangle budget. It is part of
  `npm test`; [status](../../STATUS.md) has the latest results.
- A local script ran both floors through the renderer's projector, prop builder and stair matcher: no prop failed.
  Textile drawing needs a browser and was only exercised by the preview.
- Preview captures of both cutaways, both top views and 16 eye-level views over four rounds. After the polish changes,
  three more rounds covering the cutaways and the changed rooms.
- In the app: opened in the app on one saved match on 2026-12-29, every dressed floor, with no page errors. Not run: any comparison with footage.
