# Consulate: Detailed-mode prop placement

**Update 2026-12-29 (integration).** The curved flights are now declared in `modelledStairs`, not `phantomStairs`,
so their mined boards return when props are off. The "Limit of that hook" note below is closed. See
[detailed map packs](../DETAILED_MAP_PACKS.md).

Pack: [`ui/src/aim/theater/quality/maps/consulate/`](../../../ui/src/aim/theater/quality/maps/consulate/index.ts),
test: [`ui/scripts/test-pack-consulate.mjs`](../../../ui/scripts/test-pack-consulate.mjs). Decoration only: nothing
here is cover, sightline or collision evidence.

## Sources

| Floor | Sheet | SHA-256 | Floor scale |
|---|---|---|---|
| B | `consulate-1.jpg` | `eabbe7e402a03a8dbf58d7bcaa71b65c2e32c53d29d1df02214dcff7a2b40e86` | 1.015 |
| 1F | `consulate-2.jpg` | `cadc2aa4f7e2b84a371e3a47496094caac32be06a75ed0a55b026db8639b7a85` | 1.015 |
| 2F | `consulate-3.jpg` | `7e8c3426b7abddf43143660bb9496f6bc2647b9aba62aac97d286d93277b9c98` | 1.01 |

All sheets are 1600x900. The roof sheet was not dressed. Also used: the published plan (`research/map3d/consulate.json`),
the mined stair cells and the saved tracks of two Consulate matches (2026-12-05 and 2026-12-16, 9 rounds). No web search
and no game footage were used.

Track files with unresolved map names were not counted or guessed (name and file count): `Map(441825219764)` 5,
`Map(434715462383)` 4, `Map(436375283234)` 4, `Map(409325881472)` 2, `Map(447445273533)` 1, `Map(441408792952)` 1.

## Method

- Positions are traced at drawn sheet pixels. `facing` anchors in the test were read from enlarged crops.
- **Floor scale.** `out/render-quality/maps/consulate/sweep.mjs` (local) counts floor-height samples inside solid
  footprints as floor items move outward with `arrangeFloor` (stopped at room outlines and wall faces, as in the
  renderer). B has its minimum at 1.015. 2F has its minimum at 1.010, both in the first sweep, run before any 2F piece
  was moved for tracks (77 samples against 196 at 1.0), and in later ones. The later ones are partly circular. 1F has no
  clear minimum (small counts, about half from one piece in one round), so it uses the 1.015 that B supports.
- **Red "line of sight floor" hatching** covers much of 1F and most of 2F. It is a sheet legend, not carpet. Under it,
  shapes are faint: identities and floor finishes there come from faint outlines, room labels and where tracked players
  did not walk. Treat them as `inferred` or `low`.
- On 2F, several inferred or low pieces that tracks walked through were moved up to about 0.6 m, the south shelf was
  moved to the west wall, and a side table and the catering table were removed (the latter lay on the line between the
  room's two doors). Four `low` rugs with no visible edge on the sheet were removed, so the hatched rooms show more
  open floor.

## Coverage

| Floor | Rooms | Props: traced / inferred / low | Textiles: traced / inferred / low | Triangles (props) |
|---|---|---|---|---|
| B | 17 | 73: 25 / 33 / 15 | 12: 9 / 0 / 3 | 249,072 |
| 1F | 16 | 91: 27 / 30 / 34 | 36: 32 / 0 / 4 | 177,612 |
| 2F | 18 | 88: 22 / 15 / 51 | 6: 5 / 0 / 1 | 170,596 |

Triangle counts are from the local preview's prop meshes. Every room has a floor and wall finish. The B server stairs,
the 2F bath lobby and the small 2F stair opening beside the checkered corridor hold no props. Many textiles on 1F are thin inlay strips.

Models particular to this map: serving counter, screen panel, coffee station, lumber stack, cable bench, planter,
glazed teller counter, queue rope, lounge balustrade, conference table, copier, curved stair and a plain stone pillar (the shared
square column carries hazard stripes).

## Findings

- **Stairs.** The four straight flights are pack stairwells, covering 0.96 to 1.00 of their mined cells. The two curved
  flights in the north bay are the `curvedStair` model (`spiral.ts`): 17 and 22 wedge treads about one centre each,
  with centre, radii and tread angles fitted to the mined cells. They cover 212 of 212 and 390 of 391 cells; the test
  requires 0.96. The mined blocks under them are unpainted through `phantomStairs` and stay ray tested.
- **Limit of that hook.** `phantomStairs` also applies when blueprint props are hidden, so the curved flights then show
  nothing. In views with more than one floor, the published upper treads of a flight can still be drawn.
- **2F openings.** The north bay's garden and the curved stair round it are seen from 2F through the floor opening.
  `garden-well` stands in for that view; it is not a planter on 2F. The curved stair and the north-west stair well are
  drawn on 2F as flat wood floor, and the flights themselves belong to 1F.
- **2F to roof.** Flight 22 (132 cells, world x 11.25 to 19.25, y 20.25 to 21.25) runs outside the north wall where the
  sheet shows no stair. It is listed in `phantomStairs`. This says nothing about whether players can climb there.
- **Garage floor is sunken.** Tracked heights in the B garage (sheet x about 778 to 872) sit about 1.0 m below the
  floor's `zBase`. The pack contract cannot express floor height, so the garage is drawn level.
- **Saved tracks stand on the red car** (79 samples above floor height in 2 rounds at the drawn position), which agrees
  with a solid vehicle there.

## Sheet walls missing from the plan, or the reverse

- 1F: a plan wall crosses the lounge display case drawn on the sheet; it is listed in `phantomWalls` for `pale-case`.
- Several door marks and yellow floor traps on the sheets are not in the plan. The test holds them as sheet pixels and
  keeps floor props off them.

## Track conflicts that remain

Floor-height samples inside a footprint (0.2 m in from each edge), at corrected positions. A sample inside a footprint
can be a vault, a lean or a position error; it is not proof the object is wrong.

- B: red car 27 (2 rounds); coffee sink 1; a few raised samples over three other pieces.
- 1F: vestibule unit 21 (1 round); nine other pieces 1 to 4 samples; 26 raised samples over the round garden rim.
- 2F: consul sofa and low table (also 14 and 4 raised samples), catering shelf, two long-desk chairs, south cartons and
  several small pieces, 1 to 3 floor samples each.

## Unidentified objects and open questions

- 2F break room: a dark bar with a red core at about x 1047-1053, y 556-573. Tracked players cross it, so it is not
  modelled as a solid object.
- 2F meeting room, north-east corner: a pale slanted shape at about x 985-998, y 578-595. Not modelled.
- Most other shapes under the hatching on 2F, including whatever stands in the west part of the meeting room and the
  south part of the front office. Those areas are left as open floor.
- The black square core in the north-west stair room on 2F is drawn only as the plan's wall.
- The gallery opening in the 2F secretary area is drawn as a rail and a patterned floor, not as a hole.
- The diamond medallion in the 1F vestibule and the dark inlay strips are read as floor decoration.
- Whether the yellow cross-hatched squares not listed in the plan are all breakable traps.

## Limits

- Heights are estimates. No prop was compared with labeled in-game footage.
- Paintings, several lamps and some south-side 2F pieces are dressing marked `low`. That includes twelve wall items
  added to the hatched 2F rooms. Parquet tones under the hatching are chosen per room, not read from the sheet.
- The preview is a simplified local renderer (SwiftShader, its own textures and lights), not the app. It draws no
  stains, plinth or published furniture. No GPU benchmark was run, and the app was not opened.

## Checks run

- `node --max-old-space-size=2048 --experimental-strip-types --test ui/scripts/test-pack-consulate.mjs`: 12 pass.
  The shared `test-detailed-packs.mjs` passes its three Consulate checks.
  Room containment, clearance of walls, doors, traps and stairs are checked at traced positions and at the
  renderer's own drawn positions (`drawnFloor`).
  The test is listed in `ui/package.json`.
- `tsc -p ui/tsconfig.json --noEmit`: no errors.
- Local previews: `out/render-quality/maps/consulate/preview/final/` (git-ignored).
