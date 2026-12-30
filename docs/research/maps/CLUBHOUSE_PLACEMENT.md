# Clubhouse Detailed pack: placement notes

**Update 2026-12-29 (integration).** The sections below record the pack as it was written. Since then: the test is
in `npm test`; the garage opening is a `voids` polygon; the footprint gaps are painted through `extraFloor`; hung lamps
are not drawn; the pack has been viewed in the capture harness and opened in the app on one saved match on 2026-12-29, where it is offered. See
[detailed map packs](../DETAILED_MAP_PACKS.md).

Pack: [`ui/src/aim/theater/quality/maps/clubhouse/`](../../../ui/src/aim/theater/quality/maps/clubhouse/index.ts)
(floors B, 1F, 2F; no Roof). Decoration only: nothing here is cover, sightline or collision evidence.

**Status (2026-12-29):** data and builders written and automated-tested after one polish round;
track checks run on saved matches. The pack has been captured through the viewer's own renderer
(`ui/scripts/render-pack.mjs`); the app does not offer it, and nothing was checked against labelled in-game
footage.

```
node --max-old-space-size=2048 --experimental-strip-types --test ui/scripts/test-pack-clubhouse.mjs
```

[The test](../../../ui/scripts/test-pack-clubhouse.mjs) has 11 cases, all passing. It is not
registered in `ui/package.json`. `tsc --noEmit -p ui/tsconfig.json` exits 0, and the cross-pack
`test-detailed-packs.mjs` passes its 20 cases (both on 2026-12-29).

It covers sheet hash and size; unique ids and known kinds; model sizes and triangle budget;
footprints inside rooms and off walls and stair cells; open doorways; position anchors typed
separately from the data (B 5, 1F 7, 2F 6; a 1 m shift fails every one); facing of 7 hero props
(each fails when turned round); the three floor scales; every drawn mined flight being either
authored or marked phantom; stair coverage; the track walk-through check at the scaled position;
and nobody walking over the garage opening.

## Sources

| Source | Used for | Limits |
|---|---|---|
| Floor sheets `clubhouse-1.jpg`, `-2.jpg`, `-3.jpg`, 1600x900 | Every position and footprint | A few pixels per small object (about 15 px per metre) |
| Saved tracks: 7 files, 166,653 points | Room floor height, walk-through check, stair columns | Positions only; player names were not read |
| Public video (identity only) | What stands in the armory, church, kitchen, garage and catwalk | No positions, art or assets taken; 2F rooms are barely shown |

Sheet SHA-256:

- B: `8650e51644b081ce26fadd69fb1a71c3323dc1bf4b3de2c97bcf9dee33111485`
- 1F: `b49ac4a702c897242e887c91cad84bd175f8dc24f90f9ef85fdc685fea7f3c6d`
- 2F: `fabacde7be3e8ffea269b430474557f13fcdeed5e245699fbf3b19c2f163fc85`

No web search was made for object shapes.

## Coverage

| Floor | Rooms | Props (traced / inferred / low) | Textiles (traced / inferred / low) | Preview triangles, cutaway / with lamps |
|---|---:|---|---|---|
| B | 9 | 64 (24 / 29 / 11) | 3 (1 / 0 / 2) | 142,924 / 150,044 |
| 1F | 19 | 110 (27 / 46 / 37) | 9 (3 / 3 / 3) | 205,706 / 216,386 |
| 2F | 14 | 89 (7 / 39 / 43) | 16 (8 / 2 / 6) | 117,004 / 129,464 |

1F passes the "under 100 props if possible" guide because of the lounge, bar and garage dressing
(stools, tyres, boards, signs). `traced` means the outline is clear on the sheet. `inferred` means
the outline is there and the object type is a judgement. `low` means a blurred mark, a wall fitting
or clutter given a plausible object.

Some room ids differ from the published room labels:

| Floor | Pack id → published label |
|---|---|
| B | `arsenal` Arsenal Room, `hall` Church Hallway, `supply` Bike, `eaststair` Blue Stairs, `stair` Central Stairwell |
| 1F | `stock` Stage, `stage` Strip Club, `passage` Lobby, `storage` Lounge, `east` Stock, `annex` Storage, `office` Changing, `northstair` Main Stairs, `eaststair` Red Stairs |
| 2F | `cash` Cash Room, `cctv` CCTV Room, `corridor` Bedroom Hallway, `eaststair` Red Stairs |

On 2F the cash table and camera desk sit on outlines that show on the sheet; what they are comes from
the room names (Cash Room, CCTV Room), so they are `inferred`. The motorcycle in the B `supply` room
follows the label "Bike".

The 1F `stock` room is published as "Stage". Saved positions on its east side sit 1 m above the west
side, at the plan's floor level, so that side is finished as boards and nothing is raised. The west side
is one of the low rooms in contract gap 3.

### Outside the published footprint

- 2F: the roof deck west of the gym (published label "Graffiti") has 2,465 saved positions and the
  sheet draws a small table with chairs, a blue block and a plant on it. It is not dressed. Short plan
  wall pieces traced from the rooftop vents below it show as loose fragments.
- 1F: the porch south of the bar is bare.

## Floor scale

Sheets are perspective views registered on wall tops, so floor things are drawn nearer the image
centre than they stand. Data stays at the drawn pixels and `arrangeFloor` moves floor props, textiles,
lights and stains outward, stopping at room edges and walls: B 1.01, 1F 1.02, 2F 1.03 (the
orchestrator's sweep). No single prop was nudged to hide the offset.

The sweep counts saved positions inside non-`low` floor props per factor. The `below-` props must be
left out of it: they are under the floor, and counting them changes the 2F curve. A copy that skips
them (`tools/sweep-nobelow.mjs`, local) gives B minimum 1.01 (52 samples), 1F 1.02 (170), and for 2F
330, 266, 222, 198, 188, 215, 241 at 1.01 to 1.07. The 2F minimum is shallow, at 1.04 to 1.05; 1.03
is kept. At 1.05 the test would need `bath-toilet` and `cash-light` looked at and the garage rim
recomputed.

## What the tracks changed

Tracks are compared per room, against that room's most common height, because many 1F rooms sit
1.0 m below the floor's nominal height. The check now looks where the scaled prop would stand, kept
inside its room.

- With the scale applied, several things flattened or removed in stage 1 are solid again: the 1F
  fridge (the counter run is shortened), the second toilet basin, the garage fuel cans, and the 2F
  bench beside the rug and the washroom toilet.
- Still flat: the red runner and stair-foot patch on 1F, and the purple shape in the 2F east stair
  room. Saved positions walk straight across them.
- Still out: a red-brown unit at the east end of the 1F corridor (it would stand in a doorway the
  tracks use), a box on the garage's south wall (it sits on the garage stair), and the garage's west
  racking (12 samples, 0.70).
- Removed in review: a lamp 2.7 m from any wall in the B church, tyres that cut into the red tool
  chest, and a second toilet basin 22 cm wide (the first basin is wider instead). Wall fittings that
  floated or sat inside a wall were moved onto its face.
- The green ducting of stage 1 is gone. Saved positions walk inside those strips at floor level, so
  they are drawn as the lower painted face of the wall seen in perspective (`wallBand`).
- The 2F cash room has a hole in the walked area where people stand about 1.25 m up. It holds a
  covered pallet of notes, `low`, with `heightFrom: 'tracks'`. The sheet shows only a small pale mark
  there, washed out by the lamp.

## Garage opening on 2F

The south-east room is a catwalk around an open garage. Room `garagevoid` has walls but no floor
finish. The sheet draws the rim at x 1018 (west), y 595 (north) and y 750 (south-west). Rooms and
floor finishes are not moved by `floorScale`, and a rim is a floor-level edge, so the inner edges are
stored scaled by 1.03. Opening to cut, in sheet pixels:

`(1024.5,599) (1172,599) (1172,798) (1047,798) (1047,759) (1024.5,759)`, declared in `voids`.

(as drawn: `(1018,595) (1172,595) (1172,798) (1040,798) (1040,750) (1018,750)`). Saved 2F positions
essentially stop at x 1025 on the west and y 590 on the north (a few between y 605 and 615, taken to
be drops). The rails land on the stored rim once scaled; the east side is the outer wall.

The `below-` props are dressing on the garage floor, 3.8 m down, so a cut opening is not an empty
hole. They follow what the 2F sheet shows through the opening, not the 1F garage.

## Track conflicts that remain

"Walk" counts saved positions at room-floor height inside the placed footprint shrunk by 12 cm.
"Ratio" is their density over the room's average. Every floor prop with more than 4 is listed.

Above the test's 0.45 limit, kept for the reason given:

| Prop | Walk | Ratio | Note |
|---|---:|---:|---|
| `chair-w0` to `chair-w3`, `chair-head` (B church) | 6, 6, 13, 7, 26 | 1.03 to 2.24 | Tracks cross the whole chair row |
| `supply-crate` (B) | 8 | 0.52 | At one edge |
| `case-rack` (B armory) | 32 | 0.60 | Passed unscaled; all samples are in the half nearest the wall |
| `stage-arcade` (1F) | 6 | 2.09 | Passed unscaled; 5 of 6 in its front half |
| `chair-stack` (1F) | 6 | 0.50 | Loose chairs |
| `gym-weights` (2F) | 101 | 1.19 | Loose, knee-high; higher than at the drawn position |

With the match of 2026-12-28 added, `counter-box` on 1F was walked 35 times at 5.64 of the room
density, so it was removed. `pool-bench` (5 samples, 1.10) is kept and listed.

Below the limit (walk / ratio):

- B: `gun-bench` 5/0.05, `east-keg` 6/0.22.
- 1F: `u-bar` 48/0.35, `wash-tub` 8/0.36, `island` 19/0.35, `garage-jerry` 6/0.26
  (21/0.70 with the 2026-12-28 match added; kept and listed as a loose low object).
- 2F: `cons-lumber` 11/0.41, `cctv-white` 114/0.41, `red-rack` 20/0.27, `bed-sofa` 23/0.18,
  `gym-rack` 17/0.37, `cash-pallet` 66/0.20, `cash-stacks` 10/0.15, `cctv-case` 12/0.07,
  `cctv-desk` 26/0.06, `cash-table` 12/0.04.

Seven track files carry the Clubhouse name. Others have unresolved names and no slug; they were not
used and not guessed: `Map(441825219764)`, `Map(434715462383)`, `Map(436375283234)`,
`Map(409325881472)`, `Map(447445273533)`, `Map(441408792952)`.

## Stairs

Runs use world positions on the mined stair cells; coverage is 0.95 to 1.00 per well (B north-west
0.970, east 0.977; 1F north 0.956, garage 1.000, east 0.951). The flights do not register exactly
on the sheets: the B east flight pokes through drawn walls. 2F has no stairwell of its own: the one mined "flight" the app would draw there
(328 cells, sheet 541-623 x 401-515) is the rooftop air-conditioning units, listed in
`phantomStairs`.

The contract has no open concrete look. The B east stair uses `wood` because solid concrete columns
buried its lower run. The garage flight is solid `concrete`.

The B tunnel has no authored flight. The sheet draws a few steps there, and saved players rise 1 m
on the mined cells under them (flight 9: 108 cells, 5 climbs by 5 players in 3 matches), but that is
less than the two thirds of a storey the app draws a flight for, in Tactical and Detailed alike.
An authored well for it sat in the pack until 2026-12-29 and was never drawn. The steps still show
as printed on the floor. Drawing them would need a renderer rule for part-storey flights.

## Sheet marks that are not what they seem

- The plan's `hatches` include false positives (a counter and a breakable wall on B, a rug on 2F).
- Plan walls traced from furniture outlines are unpainted through `phantomWalls`: the B lit table and
  meeting table, the 1F pool table and island, and the 2F catwalk rails.

Segments the plan marks breakable with no yellow hazard print under them, in sheet pixels. Some may
be real windows or doors; any that are not would draw as false breakable outlines the pack cannot hide.

- B (5 of 10): (681,451)-(681,463), (814,410)-(817,395), (756,136)-(756,154), (1187,420)-(1205,420),
  (756,157)-(756,172).
- 1F (13 of 27): (1053,298)-(1080,298), (1032,298)-(1050,298), (968,460)-(968,508),
  (639,297)-(639,329), (732,174)-(732,198), (306,489)-(306,503), (698,135)-(698,162),
  (605,603)-(605,624), (781,107)-(796,107), (781,67)-(797,65), (856,468)-(871,468),
  (791,56)-(804,56), (605,568)-(605,584).
- 2F (12 of 26): (854,225)-(878,225), (800,226)-(829,226), (877,453)-(890,453), (692,271)-(696,271),
  (1181,465)-(1186,465), (967,253)-(970,253), (831,237)-(831,254), (1186,439)-(1186,461),
  (840,224)-(841,235), (742,168)-(743,185), (700,179)-(700,194), (988,608)-(988,623).

## Contract and integration gaps

1. Closed: openings are declared in `voids` (see the garage, above).
2. There is no per-room floor height. In 1F rooms whose tracks sit 1.0 m low, players will show below
   the dressed floor.
3. Wall fittings on breakable segments stay in the air when the wall is breached: the B church lamp
   and the 1F bar's north-wall red light; on 2F the two green lower wall faces on the east side and the
   stair-room lamp. The sheets show the fitting or face on each, except the two lamps marked `low`.
4. The 2F bedroom wall light is over a plan window.
5. The plan has no wall between the 2F construction and cash rooms from y 365 to 437, though the sheet
   prints a hazard stripe there and few saved positions cross. The bare studs stand on that line.
6. `phantomWalls` cannot unpaint a breakable segment.
7. The published 1F footprint leaves out the strip club, green room, south-west room and most of the
   west hall (tile, carpet and concrete regions, 85 to 94% outside). These rooms are listed in
   `extraFloor`, so Detailed finishes them.

## Published decoration

Every published B, 1F and 2F Clubhouse shape is listed in some model's `replaces`, and the test fails
if one is left over. Roof shapes are untouched.

## Not identified, and what looks weak

- 2F is still the weakest floor for identity. The north room's furniture, the washroom, the
  vestibule, the bedroom's red seat and the east stair room are guesses from blurred marks, and most
  construction, cash and gym clutter is `low`.
- The covered money pallet is a large object placed mainly from where players do not walk.
- Signs, posters, speakers, the dart board, tool board, tyres and the garage emblem are scene-setting
  (`low`), placed on walls or unwalked spots; the sheet does not show them. Artwork is original.
- A skull mural seen in the video is not placed; the garage has an original emblem instead.
- The B bunker and supply room are sparse, as the sheet shows little there.
- The 1F toilet stall doors hide the bowls from some angles.
- Wall colours and finishes are judged by eye. Heights are estimates.

## Preview

Renders are local, under `out/render-quality/maps/clubhouse/` (not committed): `b-cutaway.png`,
`1f-cutaway.png`, `2f-cutaway.png`, hero views `*-hero-*.png`, with sheet crops in `crops/` and helper
scripts in `tools/`. The preview places things with `arrangeFloor`, cuts the garage opening itself
(with side faces), and uses its own wall, floor and textile materials, so the app will look different.
