# Kafe Dostoyevsky: Detailed-mode prop placement

**Update 2026-12-29 (integration).** The app offers Kafe; it was opened in the app on one saved match on 2026-12-29. The test is in `npm test`.
Lights were raised and the floor and panel tints desaturated and varied by room after captures; hung lamps are not
drawn. See [detailed map packs](../DETAILED_MAP_PACKS.md).

Written 2026-12-28. Covers the pack in [maps/kafe](../../../ui/src/aim/theater/quality/maps/kafe/index.ts) and its
[test](../../../ui/scripts/test-pack-kafe.mjs). Decoration only: nothing here is cover, sightline or collision evidence.
The app does not offer this pack, so nothing below has been seen in Match Review or compared with in-game footage.

## Sources

The sheets are local downloads that are not in Git, so they are named as paths rather than linked.

| Floor | Sheet | Size | sha256 |
| --- | --- | --- | --- |
| 1F | `ui/public/blueprints/kafe-1.jpg` | 1600 × 900 | `9f39f521ab15320826bc76cae13e73d645a84a5b6eab4ebc0963a482f81e7040` |
| 2F | `ui/public/blueprints/kafe-2.jpg` | 1600 × 900 | `68267ef0631359ace505b16dfbacaca961e86537a119373709d83b6d5cd8a169` |
| 3F | `ui/public/blueprints/kafe-3.jpg` | 1600 × 900 | `546d5ad579805287533aee491374e1d72d3db7be47372ad9cfd2516d2cbc17cf` |

- Geometry: `research/map3d/kafe.json` as changed by `displayedPlan`, stairs from `research/map3d/stairs/kafe.json`,
  room notes in [map-detail/kafe.md](../map-detail/kafe.md).
- Tracks: the saved Kafe matches in `research/map3d/tracks/` (4 matches, 22 rounds). Two files carry unresolved map
  names, `Map(447445273533)` and `Map(441825219764)`; they were not guessed at and are not counted.
- Game build: the track files record none. The 2026-12-17 20:45 match is documented as build 10079330 in
  [STANCE.md](../STANCE.md); the other three builds are unrecorded.
- Room names: RainbowReplays' labels, reused with credit as in `ui/src/lib/roomLabelData.ts`.
- One web search for room themes: [Ubisoft's Kafe page](https://www.ubisoft.com/en-us/game/rainbow-six/siege/game-info/maps/kafe-dostoyevsky),
  [a siege.gg map guide](https://siege.gg/news/3058-rainbow-six-siege-map-guide-kafe) and
  [timesaver.gg callouts](https://timesaver.gg/blog/rainbow-six-siege-kafe-dostoyevsky-callouts-y11s3).
  None is an authoritative object inventory. No assets were copied.

## Method

Each room was cropped from its sheet at 3–4×, its visible outlines traced in sheet pixels, and the footprints drawn
back over the sheet. Footprints were then compared with floor-height track samples and moved, shrunk or dropped where
players clearly walk through them. All heights are estimates except the 3F stage (0.45 m) and the 2F train display
platform (0.4 m), which come from where tracks stand.

Confidence: **traced** means the outline is visible on the sheet; **inferred** means the identity is a guess;
**low** means barely visible or added as room dressing (framed pictures, some lamps).

## Coverage

| Floor | Rooms | Props (traced / inferred / low) | Textiles (traced / inferred / low) | Triangles in preview |
| --- | --- | --- | --- | --- |
| 1F | kitchen (cooking, service, freezer), bakery, small bakery, prep, cooking storage, bakery corridor, coat room, reception, dining, restaurant, VIP and its corridor | 49 (13 / 17 / 19) | 10 (6 / 2 / 2) | 153,082 |
| 2F | north hall, mining room, train room, red hall and corridor, reading room, reading room east, fireplace hall, laundry, south corridor, stairs | 49 (21 / 18 / 10) | 7 (4 / 1 / 2) | 126,612 |
| 3F | piano room and stage, cigar lounge, bar, back bar, cocktail lounge, its aisle and north end, north-west room, storage, bathroom, utility, corridors, stairs | 56 (23 / 17 / 16) | 6 (4 / 0 / 2) | 81,504 |

Rooms with no furniture, because the sheet shows none that survives the track check:

- Lamp only: 1F VIP corridor; 2F red corridor, south corridor and white stair room; 3F storage, south corridor and
  white stair room. Storage and the 3F south corridor also get the flat marks listed below.
- Finish only: the stair rooms on 1F, the 3F hatch room and the 3F cocktail-lounge aisle.

The roof is skipped.

Published furniture replaced: `end-case`, `back-counter`, `west-banquette`, `short-display`, `east-case`,
`center-counter`, `west-return`, `east-return`, `dark-booth`, `short-side-counter`. `inner-unit`
(x 1097–1103, y 515–531 on 1F) is deliberately left alone: tracks walk there.

Stairs: the white U, red U and short north flights are redrawn. Each covers at least 95% of its mined cells. The white
stairs use the wood look: the sheet shows them brown, and the concrete look drew a solid grey block in the preview.

One 3F `phantomStairs` polygon (x 964–987, y 580–587) hides ten mined cells of the flight to the roof that lie on the
piano room's south wall, 1.4 to 2.4 m above the floor. The sheet draws no stair there. Painted, they stood on the wall
as loose stone blocks.
The 3F-to-roof flight is outside the walls and is not redrawn.

Pillars are capped at 2.35 m, the app's cut-wall height, although the real ones reach the ceiling.

## Findings

- **The plan is essentially complete.** Kafe's roughly 30 walls per floor are long merged runs (longest 32 m on 1F),
  and they line up with the sheets' white lines.
- The 1F cooking "island" is a range plus a separate steel unit with a walkway between them.
- Dark rectangles in the bakery, prep, cooking storage and the grey kitchen service floor are walked at floor height,
  so they are mats or a grate, not objects. The dark shape in the 2F train room is the same.
- The 1F bakery counter is the narrow strip at x 938–942, which no track enters.
- The 1F north stair at x 1066–1103, y 425–443 is confirmed by climbing heights. On 3F, the shape at the same place is
  published as a dark booth and drawn as one.
- Red and olive diagonal bands on the sheets are read as breakable-floor markings and drawn as boards, not carpet.
  This is an inference.

## Sheet walls missing from the plan

Sheet pixels, approximate. The plan was not edited.

| Floor | Missing on the plan |
| --- | --- |
| 1F | White stubs near x 1035.5 at y 464–466 and 480–486, breakable wall below them to y 498; breakable wall near x 960, y 502–521 (the hand review leaves this open because crossings were observed) |
| 2F | Three square pillars (x 1024–1031, 1055–1062, 1086–1094; y 448–457); L stub near y 477, x 1023–1030; stub near x 1101, y 510–521 |
| 3F | Three pillars (x 1028–1036, 1059–1067, 1091–1099; y 448–458); wall near y 458, x 1045–1067; alcove wall near y 511–512, x 1055–1100 with a jog to y 505 between x 1068–1089; breakable wall at x 1119, y 496–508 |

The six pillars are drawn as props, so they look solid but do not block anything.

## Track conflicts that remain

Samples / rounds at floor height inside a footprint (0.2 m in from each edge):

- 1F: range 26/2, restaurant banquette 19/1, reception banquette 15/1, west service rack 12/3, west bakery stand 12/4,
  prep north 12/2, north bakery rack 12/2; smaller counts elsewhere.
- 2F: train table 24/2, washer 13/2, laundry shelf 11/2, banquet table 9/2, great fire 8/2.
- 3F: bar counter 126/4 across its bounding box. Most is the walkable inside of the U, but the two returns are also
  entered (sheet x 1048–1053: 26 samples in 4 rounds; x 1096–1101: 55 in 1). The three cocktail tables, faint shapes
  on the sheet, have 12–18 samples over 3–4 rounds each and may sit slightly off. Humidor 13/1.
- Expected: the 3F stage and 2F train platform are stood on.

## Open questions and unidentified objects

Shapes on the sheets that were not modelled as objects, all walked at floor height unless noted:

| Where (sheet px) | What the sheet shows | Drawn as |
| --- | --- | --- |
| 1F x 962–970, y 511–522 | Dark block beside the range | Flat dark patch |
| 3F x 1093–1099, y 514–534 | Thick white strip in storage (142 samples, 4 rounds) | Flat pale strip |
| 3F x 1102–1107, y 514–535 | Blue slab | Flat tarp |
| 3F x 1083–1089, y 506–512 | Small pale square in the storage alcove (33 samples, 1 round) | Nothing |
| 3F x 1137–1146, y 448–455 | Dark brown shape in the north-east corner (62 samples, 3 rounds) | Nothing |
| 3F x 1143–1150 | Banquette or window ledge along the cocktail lounge | Flat boards |
| 2F train room | Long dark shape | Flat mat |
| 1F coat room | Pale bar | Overhead light |

- **3F stage:** tracks ring a nearly empty middle (13 of 527 samples), which suggests an object there, perhaps a grand
  piano. The sheet shows nothing, so it is left bare and the piano sits by the east divider. Footage would settle it.
- The cigar lounge sofa was shifted to fit the tracks, which still clip it.
- The 3F back-bar zone north of the pillars is never entered in the saved rounds.

## Limits

- The preview is a local page under `out/render-quality/maps/kafe/preview` with its own walls, floor textures and
  lights, rendered in headless Edge with SwiftShader. The app's materials, lighting and draw calls will differ.
- Chandeliers and the coat-room light hang at about 3 m, above the app's cut walls.
- Upper floors have no stair openings: where a flight arrives, the floor is drawn closed.
- Wall pictures are generic. Lamps and chandeliers hang above cut-away walls.
- 3F and parts of 2F are dim dark-red rooms; brightness needs a check under the app's lighting.

## Checks run

- `node --experimental-strip-types --test ui/scripts/test-pack-kafe.mjs`: 10/10 passed. Covers sheet hash and size, ids
  and kinds, room containment, walls, doors, hatches and stairs, wall items backed by a wall, sizes, facing, sheet
  anchors, stair coverage and a triangle budget. It is part of `npm test`.
- The anchors are centres read by eye from enlarged, unmarked sheet crops. A 1 m shift or a mirrored model fails them.
  They were read by the same author as the pack, so they catch placement slips, not a misreading of the sheet. Reading
  them found the 2F ore table 0.5 m wide of its outline; it was corrected.
- The UI typecheck and build cover the pack; [status](../../STATUS.md) has the latest results.
- Preview captures of three cutaways and 22 eye-level views, over several rounds of fixes.
- In the app: opened in the app on one saved match on 2026-12-29, every dressed floor, with no page errors. Not run: any comparison with footage.
