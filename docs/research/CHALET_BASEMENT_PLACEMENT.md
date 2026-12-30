# Chalet basement prop placement

Where each Detailed-only prop on Chalet floor B comes from, how sure we are, and what is still unresolved. It replaces the prop work described in the R04 row of the [Detailed pilot](RENDERING_PILOT.md): the two landmark boxes were rejected as too bare and `quality/landmarks/` is gone.

Game context: ChaletY10, build 10079330. Capture fixture: the Chalet R9 replay of the [rendering pilot](RENDERING_PILOT.md).

## Status

| Level | State |
| --- | --- |
| Implemented | 64 props and 12 floor textiles, shown when Chalet B is the active floor, **Rendering quality** is **Detailed** and the interior is shown. Tactical draws the same furniture as before. |
| Automated-tested | [Prop tests](../../ui/scripts/test-chalet-props.mjs): sheet hash and size, fail-closed build and fallback, no reference raycast, `recapProp`, scale and facing, footprint bounds, walls, doors and stair cells, triangle and mesh budget. |
| Observed | Screenshots of the saved round above on an RTX 5080. |
| Verified against in-game footage | **None.** Every shape and height below is a reading of one overhead sheet. The models are decoration and carry no cover or sight data. |

## Source and method

- Sheet: `ui/public/blueprints/chalet-1.jpg`, 1600 × 900, SHA-256 `314279faea65f3e853e352ad554ea11a69287f94528125b69a7bbea6ebf0e0e3`. Outlines were traced in sheet pixels and projected through the floor's own image corners (`sheetProjector`). Sheet up is world +Y.
- The build returns nothing if the map, floor, sheet number, image path or image size differ. The hash is checked by the unit test, not at runtime.
- Records live in [floor-b.ts](../../ui/src/aim/theater/quality/maps/chalet/floor-b.ts), the Chalet [Detailed map pack](DETAILED_MAP_PACKS.md); geometry is procedural, with no third-party models or textures.
- Tables below give the traced position. Detailed draws floor props, textiles and light pools **moved outward about the sheet centre by 1.02** ([floor-scale fit](FLOOR_SCALE_FIT.md)), stopped at room outlines and displayed walls. Wall and ceiling items do not move.
- **Confidence:** `traced` = outline and identity are clear on the sheet; `inferred` = outline is clear, identity is a reading; `low` = both are doubtful.
- **Height:** `estimate` is a judgement from the item's type. `tracks` means saved players stand on that spot at about that height.
- One public web search for Chalet wine cellar and snowmobile garage references returned callout guides (bo3.gg, the Ubisoft launch guide, the Rainbow Six wiki, alviran.net, playhub.com) and nothing that settles the furniture. The wine racks are therefore **inferred**: the sheet shows dark runs along those walls, and they are modelled as timber racks with recessed bottles.

## What was added, replaced or left out

- **Added** beyond the first inventory: a coiled strap beside the snowmobile, flat cardboard in the Basement Hallway, and the barrel, extinguisher and pipe in the East corridor.
- **Changed after review:** the floor bucket became a hanging ceiling lamp over the same outline, which the sheet shows lit from above. The south-room drawer pile became a low scatter of drawer fronts (0.18 m) with a separate tipped chest, `drawer-chest`, in its north-east corner (see below). The radiator, the north-east rug and the north tarp of the West corridor were re-traced.
- **2026-12-29:** hung lamp bodies are no longer drawn in any pack, so `ceiling-lamp` keeps its record and light pool and Detailed draws 63 of the 64 models.
- **Replaced** published furniture, only when the model builds: `white-unit` (SUV), `narrow-table` (green bench), `dark-case` (dark case). If a builder throws, the old box stays.
- **Left out:**
  - The large dark unit in the south-west of the Snowmobile Garage and the planks that look like a dock in the West corridor are stairs; published B→1F stair cells cover them.
  - The flat square at sheet 926–942, 324–342 in the Basement Hallway sits where a ceiling hatch is published.
  - The two frames in the side room are the window already in the map.
  - The dark southern part of the side room, and floor stains, dust and scuffs.
- **Walls hidden in Detailed only:** published segments (877,148)–(919,148) and (893,148)–(909,148) cross the SUV, and (967,353)–(979,364) crosses the hall paper stack. No wall is drawn there on the sheet. They stop being painted once the prop builds; ray tests still hit them. Breakable walls are never hidden.

## Saved-track overlap

Method: [chalet_prop_tracks.mjs](../../research/rendering/chalet_prop_tracks.mjs) over the six Chalet files in `research/map3d/tracks/` (40 rounds, 47,290 samples from 0.9 m below to 1.7 m above the floor B base). A sample counts when its point falls inside a floor prop's footprint rectangle, with props placed as drawn (scale 1.02). "On the floor" means under 0.2 m above the base. No player body radius is applied, and a rectangle overstates items with gaps, such as the snowmobile's skis.

```sh
node --experimental-strip-types research/rendering/chalet_prop_tracks.mjs [out.json] [floorScale]
```

| Prop | Floor samples | More than 0.2 m inside | Deepest (m) | Players | Reading |
| --- | --- | --- | --- | --- | --- |
| `hall-card` | 257 | 167 | 0.61 | 23 | Expected: flat cardboard on the floor. |
| `drawer-pile` | 100 | 0 | 0.15 | 8 | Low scatter; see below. |
| `east-ledge` | 56 | 0 | 0.14 | 13 | A 0.14 m ledge can be stepped on. |
| `east-crates` | 28 | 9 | 0.35 | 7 | **Still a conflict.** At scale 1: 129 floor samples, 40 deeper than 0.2 m. |
| `snowmobile` | 19 | 2 | 0.22 | 9 | Possibly the ski gaps of the rectangle; not proven. At scale 1: 71 and 27. |
| `east-cabinet`, `side-pipes` | 6, 10 | 2, 2 | 0.32, 0.23 | 3 | Edge contacts. |
| `corner-cabinet`, `hall-stack`, `fuel-can`, `rack-east`, `row-boat`, `snow-bench` | 2–13 | 0 | ≤ 0.17 | 1–5 | Within body radius of the edge. |

**Drawer pile.** The first reading was one solid pile 0.7 m high over sheet 929–975, 710–747. Saved players stand inside it: at scale 1.02, 193 floor samples fall in that outline, 31 more than 0.2 m deep, from 12 players. The model is therefore low scattered fronts that a player can walk through, with the tall chest kept to the corner. Which the game has is unverified.

Some samples stand above the floor inside a footprint. These match the modelled top, which supports position and height:

| Prop | Samples | Median height (m) | Modelled (m) |
| --- | --- | --- | --- |
| `tasting-table` | 44 | 0.81 | 0.80 |
| `wood-bench` | 39 | 0.80 | 0.80 |
| `cellar-sink` | 38 | 0.90 | 0.92 |
| `workbench` | 12 | 0.84 | 0.85 |
| `hall-stack` | 11 | 0.83 | 0.88 |

These do not match and are **unresolved**: `red-table` (11 samples at 0.90, modelled 0.76), `armchair` (4 at 0.81; modelled seat about 0.49, back 0.96), `drawer-pile` (3 at 1.20, modelled 0.18), `east-ledge` (3 at 0.83, modelled 0.14), `east-crates` (4 at 0.26, modelled 0.85), `hall-card` (2 at 0.84) and `south-shelving` (1 at 0.61, modelled 1.65).

## Cost

Measured 2026-12-29 on the GPU: the props add 203,453 triangles in 19 meshes (63 models), against a brief of under 300,000 and under 150 added draw calls. Whole frames were 273–297 draw calls and about 344,000–411,000 triangles, depending on the camera. Frame rate was not measured.

## Checks

Run 2026-12-29 on the final sources:

- `npm.cmd --prefix ui test`: 687 passed, 0 failed, 0 skipped (with the downloaded sheets; without them 8 report skipped).
- `npx tsc --noEmit -p .` clean; `npm.cmd --prefix ui run build` clean apart from the existing chunk-size warning.
- [The capture script](../../ui/scripts/render-quality.cjs) on the GPU: the Clean view shots, the full flow (cut, contact, camera, wheel-pivot, floor-coverage, garage and Tactical round-trip assertions) and the stress run each exited 0.
- Against the captures taken just after the 1.02 floor scale landed, 12 of 21 shots are pixel-identical. The other nine differ in under 0.4% of pixels (more than 8 levels), from the lamp body no longer drawn and from 1–2 px shifts where floor items are held clear of displayed walls.
- Rerun after the second review's fixes: the capture script's three runs exited 0; 19 of 21 shots are pixel-identical
  to the run above; the other two differ in one and in four pixels, by 1 level.
- Not run: Python tests (no Python code changed), a live Custom match comparison.

## Reproduce the captures

With the app serving a fresh `ui/dist` on `127.0.0.1:8765`, from the repo root (Git Bash):

```sh
RENDER_HARDWARE=1 RENDER_PROP_SHOTS=all \
RENDER_NATIVE_CACHE=out/native/<full-rate cache of the pilot replay>.json \
node ui/scripts/render-quality.cjs out/render-quality/rebuild/w1/final
```

`RENDER_PROP_SHOTS` also takes a comma-separated list of camera names, and `RENDER_PROP_LOOKS` picks `clay`, `colour` or both. [The script](../../ui/scripts/render-quality.cjs) logs the WebGL renderer and writes `prop-shots.json` beside the images. Output stays in ignored `out/`.

## Unresolved

- Identity of the wine racks, the Car Garage basin and green unit, and every `low` row.
- The crate conflict, what the south-room pile really is, and the height mismatches above.
- Detailed redraws the flights from the mined treads; published stair geometry, which ray tests use, stays coarse voxels ([Known issues](../KNOWN_ISSUES.md)).
- Floors, walls, lighting and contact shading came in the later [scene rebuild](RENDERING_PILOT.md#scene-rebuild-2026-12-28), which also removed the printed sheet from under the models. That pass toned down the tarp blue and weave and rounded the SUV's body, hood and roof edges. No prop moved.

## Inventory

Crop is the bounding box of the traced footprint on the sheet. L runs from the item's back to its front, W across it.

### Car Garage

| Id | Item | Sheet crop (px x0–x1, y0–y1) | World centre x, y (m) | L × W × H (m) | Height evidence | Confidence |
| --- | --- | --- | --- | --- | --- | --- |
| `suv` | Estate SUV, hood east (replaces `white-unit`) | 866.5–945, 141.2–171.6 | 5.44, 15.49 | 4.79 × 1.85 × 1.86 | estimate | traced |
| `green-bench` | Pale green bench with round tin (replaces `narrow-table`) | 888–920, 61–77 | 5.33, 20.82 | 0.98 × 1.95 × 0.78 | estimate | traced |
| `garage-sink` | Small wash basin | 920.5–932.5, 60–72 | 6.70, 21.01 | 0.73 × 0.73 × 0.90 | estimate | inferred |
| `green-chest` | Dark green unit | 933–958, 60–72 | 7.86, 21.01 | 0.73 × 1.52 × 0.88 | estimate | inferred |
| `red-can` | Small red can | 881–887.5, 65–74 | 4.13, 20.79 | 0.55 × 0.40 × 0.46 | estimate | inferred |
| `north-shelf` | Wall shelf with tins · wall | 961–996, 55–61 | 9.87, 21.49 | 0.37 × 2.13 × 1.75 | estimate | inferred |
| `north-frame` | Wall frame · wall | 862–876, 54–56.5 | 3.20, 21.66 | 0.15 × 0.85 × 1.70 | estimate | low |
| `workbench` | Lit workbench with tools | 999.8–1013.8, 159–192 | 11.60, 14.33 | 0.85 × 2.01 × 0.85 | tracks | traced |
| `tool-chest` | Red tool chest | 1005–1013.5, 193–210 | 11.75, 12.74 | 0.52 × 1.04 × 1.02 | estimate | traced |
| `red-vise` | Red vise stand | 1004–1016, 212.5–228 | 11.79, 11.60 | 0.73 × 0.95 × 1.05 | estimate | inferred |
| `small-cabinet` | Small dark cabinet by the step | 985–996, 142–156 | 10.61, 15.94 | 0.67 × 0.85 × 0.95 | estimate | inferred |
| `dark-case` | Dark case south of the car (replaces `dark-case`) | 922.3–948.2, 203.8–219.8 | 7.24, 12.11 | 1.50 × 0.83 × 0.40 | estimate | traced |
| `sw-pipes` | Floor pipe loop in the south-west corner | 847–886.5, 233–275 | 3.06, 9.54 | 2.56 × 2.41 × 0.34 | estimate | traced |
| `sw-clutter` | Orange and yellow clutter | 850–870, 249–272.5 | 2.65, 9.13 | 1.43 × 1.22 × 0.55 | estimate | inferred |
| `paint-cans` | Cans along the south wall | 887–905, 266.5–274.5 | 4.84, 8.54 | 0.49 × 1.10 × 0.34 | estimate | inferred |
| `round-pots` | Round pots | 908–924, 267–275 | 6.06, 8.51 | 0.49 × 0.98 × 0.30 | estimate | inferred |
| `hose-reel` | Coiled hose on a stand | 999–1009, 251–261 | 11.43, 9.42 | 0.61 × 0.61 × 0.75 | estimate | low |
| `east-rail` | Pipe run on the east wall · wall | 1018.5–1022.5, 224–272 | 12.43, 9.91 | 0.24 × 2.93 × 1.20 | estimate | inferred |

### Side room off the Car Garage

| Id | Item | Sheet crop (px x0–x1, y0–y1) | World centre x, y (m) | L × W × H (m) | Height evidence | Confidence |
| --- | --- | --- | --- | --- | --- | --- |
| `red-table` | Red table with round white dish | 1042–1058, 85–115 | 14.23, 18.93 | 0.98 × 1.83 × 0.76 | estimate | traced |
| `side-pipes` | Pipe elbows | 1008–1029, 121.5–131.5 | 12.31, 17.32 | 0.61 × 1.28 × 0.30 | estimate | inferred |

### Basement Hallway

| Id | Item | Sheet crop (px x0–x1, y0–y1) | World centre x, y (m) | L × W × H (m) | Height evidence | Confidence |
| --- | --- | --- | --- | --- | --- | --- |
| `hall-stack` | Stacked papers, boxes and rolls | 964–985, 332–390 | 9.63, 3.02 | 1.28 × 3.54 × 0.88 | estimate | traced |
| `hall-shelf` | Narrow shelving | 981.5–988, 290–326 | 10.26, 6.25 | 0.40 × 2.20 × 1.60 | estimate | inferred |
| `hall-card` | Flattened cardboard | 993–1024, 416–437 | 11.70, -0.98 | 1.28 × 1.89 × 0.05 | estimate | low |

### East corridor

| Id | Item | Sheet crop (px x0–x1, y0–y1) | World centre x, y (m) | L × W × H (m) | Height evidence | Confidence |
| --- | --- | --- | --- | --- | --- | --- |
| `east-crates` | Crates by the south end | 1092–1107, 577–600 | 17.25, -10.86 | 0.91 × 1.40 × 0.85 | estimate | traced |
| `east-barrel` | Dark drum | 1068–1080, 478–492 | 15.70, -4.54 | 0.73 × 0.85 × 0.90 | estimate | low |
| `east-lamp` | Red wall lamp · wall | 1106–1111.5, 510–526 | 17.82, -6.56 | 0.34 × 0.98 × 1.60 | estimate | traced |
| `east-pipe` | Pipe on the east wall · wall | 1107–1111.5, 478–600 | 17.85, -7.84 | 0.27 × 7.44 × 1.90 | estimate | inferred |
| `east-extinguisher` | Small cylinder on the wall · wall | 1104–1111, 548–560 | 17.74, -8.75 | 0.43 × 0.73 × 1.10 | estimate | low |

### Wine Cellar

| Id | Item | Sheet crop (px x0–x1, y0–y1) | World centre x, y (m) | L × W × H (m) | Height evidence | Confidence |
| --- | --- | --- | --- | --- | --- | --- |
| `rack-west` | West wall wine rack | 866.5–880.5, 507–565 | 3.47, -7.65 | 0.85 × 3.54 × 1.90 | estimate | inferred |
| `rack-alcove-north` | Alcove wine rack, north | 965–984, 543–569.5 | 9.63, -8.89 | 1.16 × 1.62 × 1.80 | estimate | inferred |
| `cellar-sink` | Pale counter with sink | 961–983, 570–600 | 9.48, -10.64 | 1.34 × 1.83 × 0.92 | tracks | traced |
| `rack-alcove-south` | Alcove wine rack, south | 965–984, 600.5–628.5 | 9.63, -12.44 | 1.16 × 1.71 × 1.80 | estimate | inferred |
| `rack-east` | East wall wine rack beside the rug | 1049–1062.5, 466–504 | 14.58, -4.54 | 0.82 × 2.32 × 1.90 | estimate | inferred |
| `tasting-table` | Long dark table with lamp | 942.6–997.9, 512.9–536.7 | 9.37, -6.97 | 1.45 × 3.37 × 0.80 | tracks | traced |
| `west-sideboard` | Dark low unit on the west wall | 866.5–879, 586–610 | 3.43, -11.43 | 0.76 × 1.46 × 0.98 | estimate | inferred |
| `armchair` | Dark armchair by the north-east rug | 1041–1062, 508–529.5 | 14.33, -6.60 | 1.28 × 1.31 × 0.96 | estimate | inferred |
| `radiator` | Radiator on the short wall | 1027–1047, 531.5–537.5 | 13.44, -7.56 | 0.37 × 1.22 × 0.66 | estimate | inferred |
| `red-bench` | Red item on the north wall | 888–909, 461.5–469.5 | 5.00, -3.36 | 0.49 × 1.28 × 0.50 | estimate | low |
| `ceiling-lamp` | Hanging lamp · ceiling | 941–949.5, 586–594.5 | 7.85, -10.96 | 0.52 × 0.52 × 2.08 | estimate | inferred |
| `corner-cabinet` | Brown unit at the rug room corner | 972–980, 669–683 | 9.72, -16.19 | 0.49 × 0.85 × 0.90 | estimate | inferred |
| `east-ledge` | Pale ledge on the breakable wall | 1055–1060.5, 546–602 | 14.71, -9.97 | 0.34 × 3.41 × 0.14 | estimate | low |
| `east-cabinet` | Brown cabinet by the south-east wall | 1050.5–1061.5, 607–629 | 14.60, -12.65 | 0.67 × 1.34 × 0.90 | estimate | inferred |
| `east-jars` | Two pale crocks | 1046–1054, 655–670 | 14.23, -15.37 | 0.49 × 0.91 × 0.55 | estimate | low |
| `vent-a` | Pale wall panel · wall | 998–1011, 675–677 | 11.46, -16.19 | 0.12 × 0.79 × 1.45 | estimate | low |
| `vent-b` | Pale wall panel · wall | 1024–1036, 675–677 | 13.01, -16.19 | 0.12 × 0.73 × 1.45 | estimate | low |
| `vent-c` | Pale wall panel · wall | 1040–1050, 675–677 | 13.93, -16.19 | 0.12 × 0.61 × 1.45 | estimate | low |
| `lantern-nw` | Wall lantern · wall | 870–877, 461–467 | 3.47, -3.26 | 0.37 × 0.43 × 1.75 | estimate | traced |
| `lantern-ne` | Wall lantern · wall | 991–998, 461–467 | 10.85, -3.26 | 0.37 × 0.43 × 1.75 | estimate | traced |
| `lantern-w` | Wall lantern · wall | 866–872, 564–571 | 3.20, -9.57 | 0.37 × 0.43 × 1.75 | estimate | traced |
| `lantern-s` | Wall lantern · wall | 953.5–960.5, 680–686 | 8.56, -16.62 | 0.37 × 0.43 × 1.75 | estimate | traced |
| `lantern-e` | Wall lantern · wall | 1042.5–1049.5, 542–548 | 13.99, -8.20 | 0.37 × 0.43 × 1.75 | estimate | traced |

### Snowmobile Garage

| Id | Item | Sheet crop (px x0–x1, y0–y1) | World centre x, y (m) | L × W × H (m) | Height evidence | Confidence |
| --- | --- | --- | --- | --- | --- | --- |
| `snowmobile` | Snowmobile, skis south-west | 820.4–873.8, 747.7–787.5 | 1.86, -21.78 | 3.07 × 1.16 × 1.22 | estimate | traced |
| `fuel-can` | Red fuel can on the tarp | 832–839.5, 787.5–796.5 | 1.17, -23.26 | 0.55 × 0.46 × 0.40 | estimate | traced |
| `tarp-coil` | Coiled strap on the tarp | 851.5–859.5, 770–777.5 | 2.37, -22.15 | 0.46 × 0.49 × 0.05 | estimate | low |
| `row-boat` | Row boat with outboard, bow south | 737.5–766, 618–704 | -3.96, -15.28 | 5.24 × 1.74 × 1.12 | estimate | traced |
| `snow-bench` | Grey bench below the bow | 735–766, 730.5–742 | -4.03, -19.86 | 1.89 × 0.70 × 0.50 | estimate | inferred |
| `bow-drum` | Small drum under the bow | 735–744, 705–714 | -4.70, -18.23 | 0.55 × 0.55 × 0.45 | estimate | low |
| `wood-bench` | Wooden cabinet with orange item | 810–842, 616–633 | 0.58, -13.05 | 1.04 × 1.95 × 0.80 | tracks | traced |
| `red-case` | Red case | 778.5–793.5, 789.5–799.5 | -1.86, -23.42 | 0.61 × 0.91 × 0.32 | estimate | traced |
| `yellow-case` | Yellow case | 794–807, 789.5–802 | -0.98, -23.49 | 0.76 × 0.79 × 0.36 | estimate | traced |

### South room

| Id | Item | Sheet crop (px x0–x1, y0–y1) | World centre x, y (m) | L × W × H (m) | Height evidence | Confidence |
| --- | --- | --- | --- | --- | --- | --- |
| `drawer-pile` | Low scattered drawer fronts in a shallow frame | 930.5–974, 721–747 | 8.27, -19.73 | 2.65 × 1.59 × 0.18 | estimate | inferred |
| `drawer-chest` | Chest of drawers tipped on its back | 965–974, 710–729 | 9.33, -18.84 | 0.55 × 1.16 × 0.55 | estimate | inferred |
| `south-shelving` | Shelving on the east wall | 975.5–981.5, 748–796 | 9.87, -22.04 | 0.37 × 2.93 × 1.65 | estimate | inferred |

### West corridor

| Id | Item | Sheet crop (px x0–x1, y0–y1) | World centre x, y (m) | L × W × H (m) | Height evidence | Confidence |
| --- | --- | --- | --- | --- | --- | --- |
| `west-pipes` | Low pipes on the south wall · wall | 648–728, 631–636 | -7.84, -13.60 | 0.30 × 4.88 × 0.45 | estimate | inferred |

### Floor textiles (all traced outlines, thin meshes)

| Id | Room | Item | Sheet outline (px) |
| --- | --- | --- | --- |
| `tarp-garage-north` | Car Garage | Blue tarp by the north bench | 883,73.6 935.7,77.4 945.7,87.4 941.4,135.7 877.9,130 |
| `tarp-garage-south` | Car Garage | Blue tarp south-east of the car | 959,212 1007.5,212 1008,274 951,274 951,222.5 |
| `mat-garage` | Car Garage | Striped mat by the bench | 982.5,192.5 994,183 1005.6,208 994,213 |
| `mat-side` | Side room off the Car Garage | Striped mat | 1006.5,69 1016,70 1016,90 1012,94 1006.5,94 |
| `tarp-snow` | Snowmobile Garage | Blue tarp under the snowmobile | 813.5,745 865,740.5 877,747.5 880,796 816.5,800 |
| `tarp-west-a` | West corridor | Blue tarp, north run | 820,477 851,478 852.5,539 821.5,538 |
| `tarp-west-b` | West corridor | Blue tarp, middle run | 821,543 853,542 856,604 825,604.5 |
| `tarp-west-c` | West corridor | Blue tarp, west run | 754.5,576 815,570 817.5,599 757,605 |
| `rug-south` | Wine Cellar | Red patterned rug, east-west | 873,637 951.4,637 951.4,678 873,678 |
| `rug-northeast` | Wine Cellar | Red patterned rug, north-south | 1050,464 1050,540 1011.6,540 1011.6,464 |
| `mat-hall` | Basement Hallway | Striped mat | 956.6,331 970,331 970,358 956.6,358 |
| `mat-east` | East corridor | Striped mat by the crates | 1083,570 1096,570 1096,599 1083,599 |

Counts: 64 props, 12 textiles.
