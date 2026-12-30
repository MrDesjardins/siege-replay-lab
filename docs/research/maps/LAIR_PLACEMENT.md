# Lair: Detailed-mode prop placement

Written 2026-12-29, updated the same day after the polish pass. Covers the pack in
[maps/lair](../../../ui/src/aim/theater/quality/maps/lair/index.ts) and its
[test](../../../ui/scripts/test-pack-lair.mjs). Decoration only: nothing here is cover, sightline or collision evidence.
It has been seen in a local preview and in captures through the viewer's own renderer
(`ui/scripts/render-pack.mjs`), not in Match Review, and not compared with in-game footage.

## Sources

The sheets are local downloads that are not in Git, so they are named as paths rather than linked.

| Floor | Sheet | Size | sha256 |
| --- | --- | --- | --- |
| B | `ui/public/blueprints/lair-1.jpg` | 1600 × 900 | `09567326904564a5cc410b6fa147cc73961aca2ee13a244bb6e22ba16dbb4f7b` |
| 1F | `ui/public/blueprints/lair-2.jpg` | 1600 × 900 | `43d9f30c2e183adae6978413001a2e4f82729add89b88f3095d67f991c43feca` |
| 2F | `ui/public/blueprints/lair-3.jpg` | 1600 × 900 | `de82c136911bf432c48d8f016cead491c3a425d54cc9894a96431cdaf553faeb` |

- Geometry: `research/map3d/lair.json` as changed by `displayedPlan`, stairs from `research/map3d/stairs/lair.json`,
  room notes in [map-detail/lair.md](../map-detail/lair.md).
- Tracks: five saved matches in `research/map3d/tracks/` (slug `lair` or map `LairY10`), 15 rounds. Floor-height
  samples: B 11,819, 1F 9,046, 2F 30,206. The track files record no game build.
- One web search for room themes:
  [Liquipedia's Lair page](https://liquipedia.net/rainbowsix/Lair/siege) and
  [Ubisoft's Lair page](https://www.ubisoft.com/en-us/game/rainbow-six/siege/game-info/maps/lair). Neither is an object
  inventory. No assets were copied.
- Starting point: the reviewed furniture traces in `ui/src/aim/theater/details/data/lair.ts`.

## Method

Rooms were cropped from each sheet and traced in sheet pixels. Where the red sight-line hatching covers a room, a
grey-closing filter of the green channel was used to read under it; shapes read that way are less certain. Footprints
were drawn back over the sheets, then compared with floor-height track samples. All heights are estimates.

**Failed first pass (keep in mind for other tracing tools).** The first crop tool drew an axis gutter (28 px left,
16 px top) around each enlarged crop, and some coordinates were read without subtracting it, leaving objects a few
sheet pixels (up to about 1 m) down and to the right. Props, textiles, room outlines and light points were then drawn
over gutterless crops; displaced props and textiles were re-traced one by one. An entrance mat with nothing under it on
the sheet and a third bunk north of the bunk-room divider were removed.

Confidence: **traced** means the outline is visible on the sheet; **inferred** means the identity is a guess;
**low** means barely visible or added as room dressing (wall lamps, pictures, screens, pipes, some chairs).

There are two rockets, both described by the user, who plays the map (2026-12-29): the one in the basement Rocket Room lies on
its side, and one on 1F stands upright. The sheet draws the first clearly. For the second it shows only a pale, lit object under the
Briefing Room's sightline hatching, near (987, 486), so its room, size and launch table are a guess until the user confirms them.

## Coverage

| Floor | Rooms | Props (traced / inferred / low) | Textiles (traced / inferred / low) | Stairwells | Prop triangles in preview |
| --- | --- | --- | --- | --- | --- |
| B | 30, six of them outdoor or tunnel: filtration, lab, lab support, lockers, rocket room, toxin, stock, warehouse, electrical, pump room, barrels, gallery, dock, dock store, canal, corridors and stairs | 88 (58 / 25 / 5) | 9 (9 / 0 / 0) | 4 | 175,982 |
| 1F | 31, seven outdoor: armory, weapon maintenance, bunks, briefing, medical, entrance, lift room, CCTV, booth, exit, the blue, green and yellow halls, yard, south deck, north terrace | 80 (32 / 28 / 20) | 9 (8 / 1 / 0) | 5 | 176,838 |
| 2F | 26, four outdoor: operational, master office, R6, server, bathroom, gallery, atrium, corridors, pool room, lift room, decks and terrace | 59 (14 / 14 / 31) | 8 (7 / 1 / 0) | 0 | 161,484 |

Rooms with no prop, textile or wall dressing (finishes and light only):

- B: the six outdoor and tunnel zones, filtration stair, pool bay, east store, lab exit, north hall, yellow stairs.
- 1F: the seven outdoor zones, blue stairs, blue alcove, green stairs, main stairs.
- 2F: the four outdoor zones, atrium, shaft, lift room.

Published furniture replaced: `small-blue-fixture`, `long-blue-fixture`, `dark-north-bank`, `short-case`,
`narrow-rack`. Suppressed with no model: `green-linear-fixture` (1F; it is the green hallway's floor trim),
`north-counter` and `east-module` (2F). No phantom walls.

Round ceiling lamps traced from glows on B were removed again: in the cutaway they read as dark discs on the floor.
The baked light pools at the same points carry the glow.

**2F wall dressing.** The bare 2F rooms (bridge, blue stairs, storage hall, six hall, server hall, south corridor,
mezzanine, pool room, decks and terrace) got 20 wall-mounted pipe runs, lamps and signs, ids `dress-*`, all `low`.
The sheet shows none of them. They sit on solid walls, at least 0.3 m from windows, passages and breakable walls. No
floor furniture was invented. They account for most of the rise in 2F prop triangles (about 110k to 161k).

**Floor outside the published footprint.** The dock, dock store and canal (B) and the pool room and east deck (2F) lie
mostly outside the published footprint, so Detailed mode would not have painted them. They are listed in `extraFloor`,
and the test now requires this for any room more than half outside.

**Outdoor finishes.** Concrete, metal deck, grass and dark concrete, by zone, as the sheets suggest. There is no rock
finish: `stone` reads as paving, so the rock areas use `asphalt` with a grey tint. The yard rubble is now six to nine
larger faceted chunks (0.3 to 0.9 m) per pile.

## Floor openings

Cut as `voids` (visual only; the floor below shows through). "Drops through" means saved samples partway between the
two floors.

| Floor | Sheet area (x, y) | Evidence |
| --- | --- | --- |
| 2F atrium | 906–942, 401–449 | 1F walls visible through it; one round drops through; one floor-height sample |
| 2F lift room | 744–820, 454–500 | 1F floor markings visible through it. Tracks are weak here: four mid-storey samples in one round run about 7 m sideways, not straight down; two floor-height samples at the east edge |
| 2F octagon over the main entrance | 926–956, 538–564 | Six rounds drop through at the north rim; the nine floor-height samples are all at that spot, none crosses |
| 2F round opening, west terrace | 773–786, 418–429 | Solid black on the sheet; one round drops through, two floor-height samples, same round |
| 1F central shaft | 905–939, 421–449 | Outline and corner mark match the B east store below; no samples on any floor, so visual evidence only |
| 1F hole over the lower stair | 860–881, 569–583 | Red mark matches the B generator below; one round drops through |

Looked dark but left solid:

| Floor | Sheet area (x, y) | Why |
| --- | --- | --- |
| 1F north shaft | 916–940, 404–417 | Drawn as a stair or recess; no drops |
| 1F east dark areas | 1018–1062, 502–543 | 44 floor-height samples in the southern one, no drops; the B layout does not match |
| 1F north-west dark area | 845–862, 382–400 | No floor below is evident on B |

The earlier dark textiles and lift strips on these 2F areas were removed; the two pale lift strips moved down to 1F,
where the sheet shows them.

## Floor scale

Total samples inside solid floor props (0.2 m in from each edge, `low` confidence left out) at each factor, using the
shared `arrangeFloor`, which stops moved items at room outlines and published walls:

| Floor | Best | At 1.0 | Applied |
| --- | --- | --- | --- |
| B | 132 at 1.015 | 193 | 1.015 |
| 1F | 136 at 0.995 | 140 | none |
| 2F | 127 at 1.005 | 130 | none |

The B lab islands are an exception to the floor factor. Scaled outward they lay across aisles players use, so their
four benches and the strip between them are `unscaled: true` and stay at their traced pixels. Their drawn centres are
the same as with the earlier offset coordinates (tested); each is about 1.5% larger, the size the sheet draws.

1F and 2F show no clear gain from moving outward, although the perspective cause predicts a factor a little above 1 there
too. The fit is left as measured.

## Stairs

Nine of the ten mined flights the viewer draws have a redrawn run covering at least 95% of their cells: four from B,
five from 1F, all with the concrete look. The tenth, the slanting B climb outside the north wall (near sheet x
975–1007, y 375–390), is a `phantomStairs` entry: neither sheet draws steps there and it rests on one saved climb. It
is left unpainted and still ray tested. None of the flights mined from 2F is drawn.

The north terrace flight (1F to 2F, near sheet x 864–890, y 390–400) is kept. Faint stripes are visible there on 1F;
it is the least certain run.

## Track conflicts

Three shapes that players walk over are now flat floor panels: the grey rectangle in B lab support (was
`support-table`, 65 samples in 3 rounds), the lab's north counter (46 in 3) and the dark strip between the lab islands
(was `lab-middle-bench`; 106 samples in 3 rounds through its middle at the sheet position).

The other lab conflicts were samples well inside the drawn box (up to 0.8 m), caused by the floor factor. At the sheet
outline the east bank went from 78 to 15 samples and the west bench from 32 to 7. The west shelf, walked along its
length at the sheet outline (61 samples), is narrowed from the west to 0.65 m deep (3 samples).

Remaining, as samples / rounds at floor height inside a footprint, at the drawn position:

| Floor | Prop | Samples / rounds | Note |
| --- | --- | --- | --- |
| B | rocket | 30 / 1 | One round |
| B | stock-canisters, machine-pit | 19 / 2 each | |
| B | lab-bank-east | 15 / 2 | Within 0.5 m of an edge |
| 1F | armory-gun-table | 74 / 1 | One round |
| 1F | armory-crates | 19 / 1 | One round |
| 2F | office-table-south, office-table-north | 39 / 7, 23 / 6 | Traced under hatching; the weakest of these |
| 2F | rack-wall-south | 12 / 2 | |

Every other conflict has fewer than 10 samples. An `r6-console-north` traced from a single bright mark was dropped:
players walked through it in 10 rounds.

## Open questions and unidentified objects

| Where | What the sheet shows | Drawn as |
| --- | --- | --- |
| B lab support, middle | Grey rectangle between the reclining chairs | Flat floor panel |
| B lab, between the islands | Narrow dark strip | Flat floor panel |
| B lab, south-west | Dark rectangle about 2.8 × 1.9 m | Dark fume cupboard, inferred |
| 1F bunks, north-west | Large black block | Container-like block, low confidence |
| 1F bunks, east half | Two brown rectangles | Flat brown panels |
| 1F briefing, south | Dark diagonal shape under hatching | Table, low confidence |
| 1F south yard | Two rows of dark bars | Floor grates |
| 2F pool room | Dark inset | Flat inset |
| 2F west rooms | Framed blue rectangle and two dark panels | Flat roof light and panels |

## Limits

- The preview is a local page under `out/render-quality/maps/lair/preview` with its own walls, floor textures and
  lights, rendered in headless Edge with SwiftShader. The app's materials, lighting and draw calls will differ. It has
  no hatches. The triangle counts cover each floor's own props only, and the floor seen through an opening is drawn
  without its own openings, so the 2F to 1F to B stack at the atrium has not been seen.
- Weakest areas: everything traced under hatching (2F office, R6, server and operational; 1F armory, entrance, CCTV,
  briefing); 2F west and south, which are still mostly empty floor; the medical cots, which the privacy screens largely
  hide from eye level; outdoor ground, which looks flat; rubble, still small next to the containers.
- Screens, pictures, map boards, pipes and signs are generic dressing.
- Bunk room: two bunk beds north of the divider and one in the south bay. The darker strip along their west side is
  read as the beds' side face in perspective, not a separate object.

## Checks run

- `node --experimental-strip-types --test ui/scripts/test-pack-lair.mjs ui/scripts/test-detailed-packs.mjs`: 49/49
  passed, 14 of them Lair's own, when the pack was written. Those cover sheet hash and size, ids and kinds, published
  furniture handling, room containment, walls, doors, hatches and stairs, wall items backed by a wall, wall dressing
  clear of openings, nothing lying over a void, unpainted rooms, sizes, facing, sheet anchors, stair coverage and a
  triangle budget. Both files are part of `npm test`; [status](../../STATUS.md) has the latest results.
- The anchors are centres read from enlarged sheet crops. A 1 m shift or a mirrored model fails them. They were read by
  the same author as the pack, so they catch placement slips, not a misreading of the sheet.
- Preview captures: several rounds. The current ones are `b.png`, `1f.png`, `2f.png`, `f1-south.png` and
  `f2-openings.png` in `out/render-quality/maps/lair/preview/final/`; the section and eye-level views there predate the
  polish pass.
- In the app: opened in the app on one saved match on 2026-12-29, every dressed floor, with no page errors. Not run: any comparison with footage.
