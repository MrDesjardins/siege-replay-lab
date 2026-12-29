# Floor-scale fit for Detailed packs

Why Detailed moves floor props away from the sheet centre, and how each factor was chosen. It is a **fit to saved player tracks**, not a check against game footage.

## Why

The blueprint sheets are perspective views registered on wall tops. A thing on the floor is drawn closer to the image centre than it stands. A model traced at its drawn pixels then sits where saved players walk. `FloorPack.floorScale` scales the centre of each floor prop, textile, light pool and stain outward about the sheet centre, keeping its size, and stops it at its room outline and the displayed walls. Rooms, regions, walls and wall or ceiling items stay where traced.

Published (Tactical) furniture comes from the same sheets and is **not** corrected.

## Method

[floor_scale_sweep.mjs](../../research/rendering/floor_scale_sweep.mjs), run from the repo root:

```sh
node --experimental-strip-types research/rendering/floor_scale_sweep.mjs [map,map] [--exclude=id,id] [--json=out.json]
```

- Samples: every point in the committed tracks of that map from 0.5 m below to 0.35 m above the floor base.
- Props counted: floor-mounted, not `unscaled`, confidence above `low`, not centred in a void, not a `below-` dressing, and solid as built: the model reaches at least 0.35 m (lower things are walked over) and starts no higher than 0.5 m. Hung lamps are not drawn and not counted.
- A sample counts when it is more than 0.2 m inside a prop's footprint rectangle.
- Factors 0.96 to 1.10 in steps of 0.01. Props are placed exactly as the renderer places them.
- **Near** lists the factors within counting noise of the least (10%, or twice its square root, at least two samples). More than three near factors, or a single match, marks the floor **weak**.
- Where the set factor falls between two steps, **At set** shows the counts on both sides.

The rectangle overstates items with gaps and no body radius is applied. Consecutive samples are not independent, so the real noise is larger than the near band.

## Results

Run 2026-12-29 on the final packs. The script prints the count for every factor.

| Map | Floor | Matches | Floor samples | Solid props | Set | At set | Least | Near | Strength |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Bank | B | 1 | 8,799 | 53 | 1.05 | 114 | 113 at 0.99, 1.02, 1.03 | 0.98–1.06 | weak |
| Bank | 1F | 1 | 6,005 | 107 | 1.03 | 5 | 5 at 1.03, 1.04, 1.05 | 1.02–1.06 | weak |
| Bank | 2F | 1 | 8,079 | 42 | 1.05 | 21 | 21 at 1.05 | 1.04–1.08 | weak |
| Chalet | B | 6 | 41,551 | 36 | 1.02 | 18 | 12 at 1.04 | 1.02–1.05 | weak |
| Clubhouse | B | 7 | 20,041 | 37 | 1.01 | 52 | 52 at 1.01 | 1–1.01 |  |
| Clubhouse | 1F | 7 | 26,420 | 55 | 1.02 | 71 | 71 at 1.02 | 1.01–1.03 |  |
| Clubhouse | 2F | 7 | 79,246 | 20 | 1.03 | 190 | 190 at 1.03 | 1.02–1.05 | weak |
| Coastline | 1F | 6 | 39,205 | 68 | 1.03 | 125 | 125 at 1.03 | 1.03–1.04 |  |
| Coastline | 2F | 6 | 78,573 | 37 | 1.03 | 299 | 280 at 1.02 | 1–1.03 | weak |
| Consulate | B | 2 | 3,478 | 52 | 1.015 | 47–38 | 38 at 1.02 | 1–1.02 |  |
| Consulate | 1F | 2 | 3,579 | 52 | 1.015 | 38–37 | 19 at 1.05 | 1.04–1.05 |  |
| Consulate | 2F | 2 | 19,157 | 33 | 1.01 | 5 | 5 at 1.01 | 1.01 |  |
| Kafe | 1F | 4 | 34,650 | 29 | 1 | 150 | 150 at 1 | 1 |  |
| Kafe | 2F | 4 | 14,751 | 33 | 1.01 | 221 | 221 at 1.01 | 1.01 |  |
| Kafe | 3F | 4 | 26,868 | 33 | 1.01 | 371 | 371 at 1.01 | 1.01 |  |
| Lair | B | 5 | 11,819 | 79 | 1.015 | 117–119 | 117 at 1.01 | 1.01–1.02 |  |
| Lair | 1F | 5 | 9,046 | 58 | 1 | 145 | 145 at 1 | 0.99–1.01 |  |
| Lair | 2F | 5 | 30,206 | 28 | 1 | 130 | 130 at 1 | 1 |  |
| Nighthaven | B | 4 | 23,595 | 19 | 1.025 | 189–162 | 162 at 1.03 | 1.03–1.04 |  |
| Nighthaven | 1F | 4 | 22,470 | 56 | 1.04 | 97 | 97 at 1.04 | 1.04–1.06 |  |
| Nighthaven | 2F | 4 | 36,626 | 24 | 1.055 | 259–263 | 259 at 1.05 | 1.05–1.07 |  |

The sweep now also reads the Coastline matches whose map the parser leaves as `Map(436375283234)` (identified in [MAP3D](MAP3D.md#known-caveats)), which takes Coastline from two matches to six. Its 1F minimum moved from 1.04 to the set 1.03 and its 2F minimum from 1.01 to 1.02.

No factor was changed by this run. Bank rests on one match and its B floor is flat from 0.99 to 1.05, so that factor is not determined. Treat every **weak** factor as a choice, not a measurement.

Two set factors lie outside their near band without the floor being marked weak. Consulate 1F is the clear one: 19 samples at 1.05 against 38 at the set 1.015. The counts are small and the [placement notes](maps/CONSULATE_PLACEMENT.md) found about half came from one piece in one round, so the pack keeps the 1.015 that Consulate B supports. Nighthaven B (1.025) sits half a step below its near band. Check both against footage.

For Chalet the factor resolved most of one conflict (`drawer-pile`, from 44 samples more than 0.2 m inside to none) and reduced the others; see [Chalet placement](CHALET_BASEMENT_PLACEMENT.md#saved-track-overlap).
