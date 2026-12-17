# Nighthaven Labs detail assignments

[Map context](../MAP_DETAIL_QUEUE.md#nighthaven) · [How to read a task](README.md) · [Shared playbook](../MAP_DETAIL_PLAN.md)

**Fitted registration.** Compare the existing fit with saved climbs. Check fragment IDs below before proposing any connected stair.

**Review view.** Look from the lower central cluster toward the upper right wing on each floor. The narrow parallel lines should stop at their actual landings and avoid the adjacent icon boxes.

**Watch for errors.** The printed question marks identify possible bomb sites. They obscure the blueprint underneath; a similar neighboring object is insufficient to infer what is behind them.

## Bomb-site symbols (2026-12-14)

The focused extractor and UI tests for glyph masking and legacy destruction filtering passed. The production UI build passed. The full UI suite passed 348 of 349 tests (existing furniture-clearance failure); Python ran 881 tests with six skips and one existing Nighthaven registration-metrics failure (`heldOutInsideRatio`). Site matching, masking, and keeping the site unknown in embedded Aim despite a known indexed site have automated coverage. Switching rounds in the rendered views has not yet been checked in WebGL.

The local parser returned five English Nighthaven rounds: two `B Assembly, B Tank`, two `2F Command Center, 2F Servers`, and one `1F Kitchen, 1F Cafeteria`. Saved metadata review found all four English forms and all four floor-qualified Simplified Chinese pairs (14 Chinese cache rows). The matcher accepts those observed spellings. Checks on the actual JPEGs confirmed the selected seeds, the removal of sampled gold rim pixels, and the preservation of sampled adjacent Cafeteria print.

The 1600×900 Ubisoft sheets contain eight objective glyphs. The [R6Calls labeled plan](https://r6calls.com/img/maps/labs.svg) independently assigns them to four pairs. In source-sheet pixels (near each glyph):

- B: Tank `(806,511)` and Assembly `(927,556)`.
- 1F: Cafeteria `(1069,352)` and Kitchen `(1087,406)`; Control `(801,498)` and Storage `(888,543)`.
- 2F: Command Center `(843,448)` and Servers `(909,507)`.

Projecting the original `pixelToWorld` matrix back to sheet pixels exposed eight matching breakable spans in the old published geometry. Seven closely follow the glyph ink; the Cafeteria span angles from the glyph toward adjacent print. The extractor excludes the glyph ink from its wall masks. Comparing before/after `--keep-registration` trials removed exactly 2, 4, and 2 breakable spans on B, 1F, and 2F, with all other extracted geometry and registration identical. The replay viewer also excludes those legacy spans from rendering and destruction tools when reading an older map. The repeated symbol in the lower-right legend is outside the room markings. This is blueprint and labeled-map evidence, without independent in-game footage; the separate [Kitchen crossing conflict](../REPLAY_SCENES.md#nighthaven-kitchen-wall-conflict) is unrelated.

## First edge check · 2A

Compare W16 to W28 at y305. Leave their intervening gap clear. W9 crosses the other side of the run, so examine it independently of both shorter pieces.

## Inspection areas

Run `python research/map3d/detail_packets.py nighthaven` from the repository root. Add `--task 1A` to prepare just the first row. Each box gives left, top, width and height in original pixels. Read the clean crop before the overlay. These rows describe the original packet. Check the [review log](../../BLUEPRINT_PROPS.md) and any second review below before changing geometry.

| Task | Floor | Box (px) | Action and check |
|---|---|---|---|
| 1A | B | 870,413,93,42 | Compare the paired narrow edges along the top passage to the abrupt left turn. Check the wall gap at each end. |
| 1B | B | 944,459,70,82 | Separate the bright cyan repeated blue forms from the dark strip between them. Preserve their gap to the right wall. |
| 2A | 1F | 948,268,119,74 | Count repeated stripes in the upper wing and trace the slant between the two landings. Check both ends on 2F. |
| 2B | 1F | 888,421,89,76 | Separate the pale oval inset and three green blocks at left. Avoid merging the red floor wash. |
| 3A | 2F | 952,252,124,74 | Check how the slanted run ends at the tall red room. Match the upper edge to 1F before drawing any rail. |
| 3B | 2F | 1019,320,48,99 | Inspect the narrow repeated cluster within the red strip. Test the module width against both side gaps. |
| 4A | Roof | 948,441,134,114 | Follow the diagonal-to-vertical frame junction. Preserve both open triangles and keep framing independent of the deck. |
| 4B | Roof | 829,423,58,58 | Inspect the small skewed white case and its offset shadow. Exclude the nearby triangular planting border. |

## Records in each crop

Published indexes at `ff8ec75` before UI filtering. [Selection rules and colors](README.md#reading-a-packet) explain what qualifies. Empty cells do not prove an area is clear.

| Task | Solid | Breakable | Windows | Hatches | Flights |
|---|---|---|---|---|---|
| 1A | W0 W11 W23 W41 | W35 W36 W40 | — | H1 H2 | F0 |
| 1B | W7 W13 W14 W18 W22 W24 W25 W42 | W36 | V0 | — | — |
| 2A | W8 W9 W16 W22 W27 W28 W33 W35 W39 W56 | W66 | — | H1 | — |
| 2B | W4 W15 W20 W21 W25 W26 W34 W46 W52 | W63 W67 W69 W80 | — | H2 | — |
| 3A | W8 W28 W30 | W50 W63 | — | H0 | — |
| 3B | W22 W29 W42 | W49 W52 | — | — | — |
| 4A | W5 W6 W7 W8 W9 W10 W18 W19 W20 W21 W28 W30 W33 W47 W48 W49 W50 W51 W52 W66 W77 | — | — | — | — |
| 4B | W38 | — | — | — | — |

## Published stair fragments

One row per loaded fragment at `ff8ec75`. The box encloses projected cell centers, rounded outward. A fragment can be part of a larger stair or an unrelated slope. Review the strongest fragment in each pair first, then compare overlapping boxes. Single-climb fragments require corroboration.

| ID | Levels | Box (px) | Climbs | Cell centers |
|---|---|---|---|---|
| F0 | B → 1F | 868,401,38,17 | 2 | 170 |
| F1 | B → 1F | 1029,481,29,31 | 5 | 302 |
| F2 | 1F → 2F | 735,524,24,11 | 1 | 76 |
| F3 | 1F → 2F | 814,518,27,42 | 7 | 302 |
| F4 | 1F → 2F | 869,387,40,15 | 3 | 190 |
| F5 | 1F → 2F | 1024,517,41,17 | 12 | 238 |
| F6 | 1F → 2F | 1034,482,6,11 | 2 | 32 |

## Second review (2026-12-13)

The viewer masks eleven spans and a hatch from the printed Roof key. The proposed 3B fixture had two near-slab samples inside it and stays flat. See [checks and limits](../../BLUEPRINT_PROPS.md).

## Lab stair display review (2026-12-14)

**Superseded 2026-12-16.** The disagreement came from the plan's scale (0.190 m/px instead of about 0.136). With the [re-fitted plan](../MAP3D.md#second-pass-roofs-printed-doors-and-three-more-maps-2026-12-16-evening) the saved climbs fall on the printed L, so the 24 px display shift below was removed and `test-map-details.mjs` now checks that the flight lies over the printed stair. The rest of this section is the record of the earlier review.

A player-marked 1F Orbit screenshot identified the southwest 1F→2F flight (F3 in the old table) sitting east of the L-shaped stair printed beside the hatch. Its source cells span x 21.5–26.25 and y −19.25…−12.25. The print and saved climbs disagree: the current sidecar records 10 climbs by 8 players across 7 rounds in both build-`10050079` matches, following the same L shape at the original location. A two-match sheet audit measured 19.38 solid-wall crossings per 1,000 steps (18.78 and 19.99 separately), below the 25 gate; this does not resolve the local landmark conflict. No independent in-game footage was checked.

The player explicitly chose the printed landmark after being shown that conflict. `reviewedStairPlacement` therefore moves only this flight's rendered columns and upper-slab opening **24 source pixels west**. It identifies the flight by source bounds, not a generated index. The JSON sidecar, recorded XYZ, support `treads` and rappel exclusion stay at the mined coordinates. Consequently, recorded climbers can be supported away from the visible stair and reach 2F through solid slab; this is a deliberate schematic display override, not a registration correction. A source-sheet before/after crop is in ignored `out/map3d/nighthaven-lab-stair-review.png`. Independent visual review of both 1F and 2F crops found the west leg and short run aligned within the source art's resolution; the south end remains shorter because the saved climbs did not cover the printed extent. The focused regression and TypeScript check passed. Revisit the offset and the separated support when labelled footage shows both landings and the adjoining wall.

## 2F furniture clearance

The 2F `lit-table` trace stays flat: its sheet bounds `(951,358)–(963,363)` touch the full width of solid span 23 in the two-match geometry. The raised west chair and the span are preserved. The registration regression now pins the two-match result (held-out prep containment `0.943`, from a training-only fit); this does not validate the individual wall or table in-game. Revisit when a labelled view shows the adjoining wall and furniture.

## Return to the reviewer

Use `nighthaven/<task>` as the key. Record the cue and competing explanation, matching record IDs, anything left flat, and a before/after check from the review view. For an edge, identify both ends and the gap to keep open. For a furnishing, include its support and surrounding clearance. Continue with the [whole-floor sweep](../MAP_DETAIL_PLAN.md#repeatable-task-for-a-small-agent) after the two starter areas.
