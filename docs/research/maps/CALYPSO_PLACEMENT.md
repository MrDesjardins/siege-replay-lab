# Calypso Casino Detailed placement

2026-12-29. The [Calypso pack](../../../ui/src/aim/theater/quality/maps/calypso/index.ts) furnishes B, 1F and 2F from the published 1600 × 900 sheets 1, 2 and 3. The roof sheet was left out. The plan and mined stairs came from the [published geometry](../../../research/map3d/calypso.json) and [Calypso stair data](../../../research/map3d/stairs/calypso.json); room names came from the project's room labels and the [detail notes](../map-detail/calypso.md). The blueprint build is unspecified. The pack is **not listed in `ready.ts`**, so the app does not offer it yet.

| Floor | Traced spaces | Records by confidence (traced / inferred / low) | Prop triangles | Landmarks |
| --- | ---: | ---: | ---: | --- |
| B | 17 | 27 / 28 / 4 | 182,610 | Camera console and screen wall, server racks, cash counting, lockers, weapons store, baggage scanner, both vaults with cash, gold and deposit boxes, four flights up |
| 1F | 26 | 41 / 47 / 7 | 238,206 | Grand stair in the lobby, slot machines, roulette, blackjack and poker tables, the rounded bar and bottle column, wine racks, betting counter and boards, cash machines, reception, washrooms |
| 2F | 17 | 29 / 23 / 3 | 221,762 | Billiards table, cigar lounge, kitchen, coffee counter, half-round bar, the atrium with its rails, cloakroom, atrium piers |

`traced` is a clear outline and identification, `inferred` a reading of a visible shape, `low` doubtful. Heights, finishes and model details are estimates.

## How the sheets were read

Each room was read from enlarged sheet crops, with displayed walls drawn over a second copy. Every floor-standing record marked `low` was then compared with a clean crop of its own spot, and those with no drawn mark were removed (most stools, several shelves, tables and chairs). The sheets draw many objects larger than life, so footprints were brought within the kit's size limits about their centres, and long rows were split. The red diagonal stripes on the sheets are a sheet marking, so floor finishes follow the uncovered floor. Yellow-and-black checker squares were read as hatches and kept clear. Bright spots are light, not objects.

Things that rest on weak evidence:

- **Slot machines.** The sheets draw repeated small units with a green edge in rows. They are read as slot machines from the casino setting; no in-game view confirmed it.
- **Bottle racks, wine shelving, coat rails, sofas and benches** are inferred from dark shapes and the room name.
- **Sparse rooms.** The credit room, smoking room, bridge and south-west water walk carry little, because the sheet draws little there. The water walk reads as a flat dark path. The wall rifle racks on B are hard to see.
- **Odds boards** in the betting room come from the room's name more than from a drawn shape.
- **Lower lobby flight and crossbar.** The sheet shows the split stair, but the saved match has samples only on the landing and the two upper branches. The lower flight is inferred.
- **Basement flights** have no mined stair data, so they are props. Their climb directions are read from the drawing, and the east flight's is the weakest.
- **Pale table and white unit in the outer vault** are faint shapes; they stand where the published map carries lines.

## Geometry handling

- **Stairs.** The exterior west stair, the U-shaped Aqua stair and the Green stair are redrawn from mined cell heights. The lobby's mined flight is not one the app draws.
- **Visual-only walls.** Published lines that the sheet does not draw as walls are hidden while the object they cross stands there: the bar's rounded block on 1F (the map carries it as a cross); on B the baggage scanner, two server rows, the two faint vault objects and the line across the chip scatter in the outer vault; on 2F the two eastern atrium piers, which the map carries as slanted lines. Ray tests still use them.
- **Open areas.** 1F has two voids over stair openings and 2F one over the lobby atrium. The atrium reading comes from the sheet showing the lower floor's inlay, up to the pool-room wall, and from the saved match having no position there.
- **Extra floor.** Two 1F terraces and the foot of the west stair lie beyond the published footprint.
- **Published hatches.** The published 1F hatch list does not match the checker squares on the sheet (nothing is drawn near sheet pixel 932, 429 where one might be expected). Props avoid both. Not fixed here.
- **Unidentified, left standing.** The published B geometry has a full-height cross in the middle of the inner vault, near sheet pixel (1175, 368), where the sheet draws nothing. It crosses no model, so the pack contract does not allow hiding it. It is the most visible oddity on B.

## Saved-track fit

The [floor-scale sweep](../FLOOR_SCALE_FIT.md) found one committed match for Calypso (4 rounds), without a per-round build ID.

| Floor | Floor-band samples | Scale | Sweep overlaps at scale | Sweep result |
| --- | ---: | ---: | ---: | --- |
| B | 0 | 1.01 | — | no evidence |
| 1F | 967 | 1.01 | 0 | zero from 0.96 to 1.06 |
| 2F | 12,945 | 1.01 | 82 | 77 at 1.00, 168 at 1.02 |

B and 1F take the value 2F supports. One match cannot separate 1.00 from 1.01.

**Track conflicts.** Counting every solid record, including `low` ones, with the sweep's 0.2 m inset: 1F has none; on 2F the cigar lounge's west settee has 18 samples, the coffee-counter table 17, the stock beside it 17, the cigar armchair 9 and its side table 8, a water-walk planter 4, the billiards corner chair and a credit-room planter 3 each, the kitchen bin 2 and sink 1. A sample inside a footprint is not proof of a misplaced prop. These need a labelled in-game view.

## Verification

- The [Calypso tests](../../../ui/scripts/test-pack-calypso.mjs) pass (11 of 11): sheet hashes and dimensions, kinds, clearance from displayed walls, passages, hatches and stairs, wall items against a wall or window, props inside their rooms, size bounds, facing of the main pieces, sheet-read anchors that fail under a 1 m shift or a mirror, stair counts and the prop triangle budget.
- The shared pack tests with `PACK=calypso` report 19 passed and 1 skipped (the pack is not in `ready.ts`). Its pinned rows for `floorScale`, openings and phantom lists still need adding to the shared test.
- `tsc --noEmit -p .` from `ui/` reports no errors.
- The pack was rendered in the local capture harness on the GPU over several rounds. Isolated cutaways draw about 362,000 (B), 485,000 (1F) and 451,000 (2F) triangles including shared scene geometry and render passes. Captures are under `out/render-quality/packs/calypso/`.
- Live app playback, comparison with in-game footage and recognition by other viewers have not been done.
