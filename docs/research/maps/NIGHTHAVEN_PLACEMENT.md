# Nighthaven Labs: furniture and floor placement for Detailed

**Update 2026-12-29 (integration).** The two 2F openings are now `voids`. The floor gratings are drawn as dark rubber,
not stripes. Most of the Command Center hall and part of the terrace are painted through `extraFloor`. The test is
in `npm test`. The pack has been viewed in the capture harness and opened in the app on one saved match on 2026-12-29, where it is offered. See
[detailed map packs](../DETAILED_MAP_PACKS.md).

Scene pack: [`ui/src/aim/theater/quality/maps/nighthaven/`](../../../ui/src/aim/theater/quality/maps/nighthaven/index.ts).
Test: [`ui/scripts/test-pack-nighthaven.mjs`](../../../ui/scripts/test-pack-nighthaven.mjs).
It follows the frozen contract in [`pack.ts`](../../../ui/src/aim/theater/quality/pack.ts).

**Status (2026-12-29):** implemented and covered by automated tests. Looked at in a
private preview page, not in the app. Not checked against in-game footage. It is
decoration only and says nothing about what a player could see or walk through.

## Sources

| Floor | Sheet (1600×900) | SHA-256 |
|---|---|---|
| B | `ui/public/blueprints/nighthaven-1.jpg` | `b0a3a387f6dc68ce273ff71010163d992af539cfd8887e1ef7645f61a2e8280a` |
| 1F | `ui/public/blueprints/nighthaven-2.jpg` | `67d4732c1f961e9f376ef081cb655865217be181c3966c5940ea344a5a23923b` |
| 2F | `ui/public/blueprints/nighthaven-3.jpg` | `1785c89feb2cc315e254eff5bc923bdca8c336f6838acf1f2e4f1602194165a4` |

- Objects, finishes and light colours: enlarged crops of the sheets.
- Walls, openings and hatches: the plan the app displays (`displayedPlan`).
- Walk-through checks: four saved Nighthaven matches in `research/map3d/tracks/`
  (2026-12-05 `48640`, 12-13 `65044`, 12-16 `50236`, 12-19 `9440`; 21 rounds; game
  build not recorded in the track files). Samples within 0.12 m of floor
  height: B 23,432, 1F 21,985, 2F 35,816. Track files whose map is only `Map(441825219764)` or
  `Map(447445273533)` were not assigned to any map.
- No web search was used and no assets were copied.

Heights are estimates, except `asm-bench`, `asm-crate` (B), `office-crate`,
`cafe-cooler` and `kitchen-island-w` (1F), which follow samples of players on top.

## Floor plane correction

The plan is registered on the tops of the drawn walls, and the sheets are perspective
views about their centre (800, 450). Floor-level objects are therefore drawn closer
to the centre than they stand. The floor files keep the drawn pixels and set
`floorScale`; the shared `arrangeFloor` in
[`placement.ts`](../../../ui/src/aim/theater/quality/placement.ts) moves floor props,
textiles, lights and stains outward when drawing.

| Floor | `floorScale` | Shared sweep, final pack, 2026-12-29: samples inside solid props |
|---|---|---|
| B | 1.025 | 314 at 1.00; 189–162 at the factor's two steps; least 162 at 1.03 |
| 1F | 1.04 | 226 at 1.00; 97 at 1.04, the least |
| 2F | 1.055 | 802 at 1.00; 259 at 1.05, the least; 263 at 1.06 |

The sweep is [floor_scale_sweep.mjs](../../../research/rendering/floor_scale_sweep.mjs); see the
[floor-scale fit](../FLOOR_SCALE_FIT.md). The factors are fits
to four matches on this map, not measured from the game, with about ±0.02 of
uncertainty (roughly 0.5 m for an object 200 px from the centre). Tall objects need
less correction than low ones; one factor per floor ignores that.

Samples inside traced and inferred floor props (footprint pulled in by 0.3 m), at
drawn pixels against as placed: B 199 to 104, 1F 152 to 81, 2F 572 to 122.

### Difference from round one

Round one scaled inside the pack and held some objects back. The drawn pixels are
kept, but the shared function stops at wall faces and keeps sizes, so placement is
close rather than identical:

- Floor props that round one scaled fully are within 0.4 m of where it put them (test).
- Objects round one held at their drawn spot now move: `cafe-counter-side` 1.7 m,
  `cafe-counter-top` 1.7 m, `storage-pallet` 0.8 m, `wh-case-w` and `wh-case-e`
  0.5 m, `wh-cables-n` 0.5 m.
- Retraced: `east-desk` (now 1.4 m from round one) and `cafe-cooler` (0.8 m).
- Removed: `east-desk-files`, `it-cabinet`. Added: `it-chair`, `el-switches`,
  `el-vent`, and yellow floor lines in the warehouse.
- Textiles, light pools and stains also shift slightly.

Printed hatches are not moved by the shared function, so a moved prop may graze one;
the test allows 2 px.

## Contents

| Floor | Rooms | Props (traced / inferred / low) | Textiles (traced / inferred / low) | Lights | Preview triangles |
|---|---|---|---|---|---|
| B | 10 | 42 (20 / 15 / 7) | 19 (17 / 0 / 2) | 18 | 88k |
| 1F | 21 | 80 (37 / 29 / 14) | 16 (11 / 2 / 3) | 28 | 133k |
| 2F | 14 (`lobbyVoid` is an opening) | 42 (15 / 16 / 11) | 7 (2 / 0 / 5) | 22 | 110k |

*Traced* means the outline is visible on the sheet, *inferred* that its identity is a
guess, and *low* that it is barely visible.

Roof has no pack. Outdoor terraces outside the plan footprint are skipped. The one
terrace object inside it (a timber bench on 2F) is modelled.

Published furniture replaced: `north-pod`, `south-pod`, `lit-base` (B);
`yellow-case`, `upper-storage` (1F); `west-chair` (2F). The 2F `dark-case` is left to
the published view.

### Look

Lab counters, cabinets, the lit white table, the kitchen prep run, crates, trays, the
electrical appliance and wall fittings are Nighthaven builders in `builders.ts`. The
sheets show these as small pale or dark blocks, so drawers, seams, lamps, equipment
and food on them are invented dressing. Lab and circulation walls use the glossy
`tile` finish; offices and stores use `plaster`. The yellows in this pack's own
models are muted.

### Stairs

The app draws six of this map's 18 mined flights. Each has a concrete stairwell in
`stairs.ts`, covering at least 99% of its mined columns: cargo and the U-shaped
vending stair on B, and the west, warehouse, north and lobby flights on 1F. Four run
boxes are one 0.25 m cell wider than the mined outline, so stray columns are not left
as blocks; two vending and two warehouse columns still are.

The other 12 are climbs onto furniture, through windows or over walls, and are not
stairs on the sheet. All their cells are listed in `phantomStairs` (3 polygons on B,
5 on 1F, 4 on 2F). The round-one text said the app drew them as stair blocks; that
was wrong. Only the private preview did.

### 2F openings

The two 2F openings are the pack's `voids` (`OPENINGS_2F` in `f2.ts`). Nothing scales voids
or regions, so both are stored at placed pixels: the drawn edges times 1.055 about the sheet
centre, kept inside the room. The floor regions are cut to the same edges and the two balcony
guard rails, which `floorScale` does move, land on them.

| Opening | Polygon (placed) |
|---|---|
| North lobby | (977.2,222) (1077,222) (1077,272.8) (1030,272.8) (1030,289.6) (977.2,289.6) |
| South-west balcony | (775.7,559.2) (854.9,559.2) (854.9,591.4) (753.6,591.4) (753.6,579.8) (775.7,579.8) |

Until 2026-12-29 the voids were stored at drawn pixels, up to 23 px from their own rails and
floor edges. The notches keep clear of the slab holes the app already cuts above the 1F flights.

## Remaining track conflicts

Floor-height samples inside the footprint pulled in by 0.3 m, as placed. Every floor
prop with 10 or more is listed.

| Model | Samples | Note |
|---|---|---|
| `srv-console` (2F) | 70 | One side of the drawn console is walked; it may be smaller or partly low |
| `con-console-e`, `con-console-w` (2F) | 24, 13 | Partly crossed |
| `nano-bench-n`, `nano-capsule` (B) | 27, 12 | Edges are crossed |
| `water-tank`, `exo-racks` (B) | 16, 12 | |
| `east-desk`, `white-counter`, `stair-planter` (1F) | 15, 15, 14 | |
| `storage-pallet` (1F) | 11 | A flat plank |

`stair-bed` was retraced into its recess and `cafe-banquette` over the whole olive module row on 2026-12-29,
after this count; neither is in the table.

Removed after review, because players walk or pass where the model stood, or it stood
on a drawn wall face. Each is still visible on the sheet and unmodelled:

- 1F: a unit in the vending room, and a thin yellow bench-like shape inside the
  lounge's east doorway, about 0.35 m from its wall line (now a flat strip on the floor).
- 2F: a cabinet in the connector beside the meeting hall, floor switchgear in the
  electrical room, and a bed and cabinet drawn on the meeting hall's east wall face
  (one flat panel remains).
- B: a small arm in Nano Tech.

Things the tracks did settle:

- The two large blue Exosuit cylinders are drawn over floor that players walk. They
  are modelled as see-through suspended pods with a cradle only at the unwalked west
  end. A see-through hull is a choice to keep players visible from above; the sheet
  shows them solid.
- The Assembly parts table carries standing samples at about 0.7 m.

## Unidentified or weak

- Identity is weakest for the low-confidence props: B `cargo-arm`, `animus-case`,
  `asm-generator`, `asm-light`, `exo-pod-n`, `exo-pod-s`, `vend-machine`; 1F
  `lobby-green-w`, `lobby-console`, `lobby-console-e`, `stair-bed`, `hall-unit`,
  `cafe-banquette`, `kitchen-rack`, `closet-rack`, `alcove-yellow`, `control-shelf`,
  `control-chair`, `storage-white`, `storage-locker`, `storage-sign`; 2F `mh-panel`,
  two server racks and two ducts, `it-shelf`, `con-bed`, `meet-board`, `landing-lamp`,
  `el-switches`, `el-vent`.
- Not modelled: a dark strip on the Server room's north-east wall, because a model
  there would have covered a breakable panel; a dark divider line in the 1F control
  room (x≈828). The switch panel by the 2F electrical room's east doorway is set just
  above the door gap, a little north of where it is drawn.
- Printed checker squares at 1F (986.5, 490) and 2F (1074, 470) are not in the app's
  hatch list. They were kept clear of props.
- The west hall of 2F has two bright glows and no drawn fitting, so it has lights and
  no lamp models. The pale panel drawn on its floor is a flat patch. The four white
  dots on its east wall are drawn; calling them wall lamps is a guess.
- The basement cargo room is mostly open floor on the sheet, so it holds only floor
  lines, a vent, wall fittings and an overhead arm.

## Limits of the contract and app

- Library models began applying a record's `color` late in this work (the two lounge
  armchairs use it). This pack's own builders set their own colours.
- The research map's 2F footprint leaves out the west part of the Command Center hall
  (sheet x<784, y 432–500), although the sheet draws a walled room there. The pack
  lists the hall in `extraFloor`, so Detailed finishes it. The test also accepts textile
  points inside their own traced room for this reason.
- Seven object edges are traced in the plan as walls and declared in `phantomWalls`
  (`animus`, `exo-pillar`, `white-counter`, `curved-counter`, `storage-crate`,
  `kitchen-island-e`, `terrace-table`). The `curved-counter` one is a breakable span.

## Checks

Run from the repo root:

```powershell
node --experimental-strip-types --test ui/scripts/test-pack-nighthaven.mjs
```

20 tests pass on 2026-12-29: sheet hashes, ids and kinds, replaced ids, room
containment, clearances, sizes, builder bounds, wall fittings over doorways, floor
props clear of doorway gaps and of each other, textiles inside their room, anchor
positions and facing, items on the plan, the floor factors against the saved tracks
and against round one, stairwell coverage, phantom stair cells, phantom wall spans
and the 2F openings. The tests place items with the shared `arrangeFloor`. Anchor
centres were read from separate sheet crops; a 1 m shift, a mirrored layout and
reversed models fail them. The doorway test only sees gaps between wall spans in one
line, so a door beside a corner can slip past it. The test is part of `npm test`.

The shared `ui/scripts/test-detailed-packs.mjs` covers this pack with the others. The UI typecheck and build
cover it too; [status](../../STATUS.md) has the latest results. It has been captured through the viewer's own
renderer (`ui/scripts/render-pack.mjs`), not used in Match Review. Preview captures are local, ignored files under
`out/render-quality/maps/nighthaven/preview/`. The preview draws its own walls and lights, so app lighting will
differ.
