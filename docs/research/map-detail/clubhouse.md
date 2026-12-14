# Clubhouse detail assignments

[Map context](../MAP_DETAIL_QUEUE.md#clubhouse) · [How to read a task](README.md) · [Shared playbook](../MAP_DETAIL_PLAN.md)

**Fitted registration.** Compare the existing fit with saved climbs. Check fragment IDs below before proposing any connected stair.

**Review view.** Orbit the east flight below, at and above the turn. Count a single landing and check that the rail ends before the right door. Compare the garage fixtures across floors independently.

**Watch for errors.** The mined grid and the sheet can disagree at the bend. Preserve original foot heights and flag the mismatched run by ID.

## First edge check · 3A

Check the corner between W37 and W58 against the lower flight in 2A. Keep the exterior diagonal W94 separate. Compare the short return to the turn in F26 before proposing a banister.

## Stair run read (2026-12-13)

Method: `python research/map3d/detail_packets.py clubhouse --task 2A` and `--task 3A` at `ff8ec75`, then the saved sidecar cells (`research/map3d/stairs/clubhouse.json`). Cells were grouped by height and checked for rank order and straight-line residual. This is a numeric read of the saved climbs; the packet PNGs were not inspected visually in that session. No geometry was authored.

**F26 is the full east control.** It is 1F→2F, 358 cells, z 0.54–4.30 m, with 32 climbs from 23 players in 14 rounds of 5 saved matches. The sampled cells split into three parts:

| Part | Cells | Pixel extent | Height |
|---|---|---|---|
| Long run | 166 | x 1172–1216, y 352–411 | 0.54–2.99 m |
| Flat turn/landing | 122 | x 1152–1215, y 290–345 | 3.32–3.71 m, median plateau 3.54 |
| Final run | 40 | x 1144–1156, y 290–329 | 3.91–4.30 m |

- The long run is monotone: Spearman ρ(z, −y) = 0.995, a straight fit of −4.4 cm per pixel with 4.8 cm residual standard deviation. The corridor drifts 3.6 px in x across a 44 px width, so it is one run, not two, and the treads are in order.
- The flat turn is one connected cluster, 0.061 m thick in z, with its diagonal band drifting south about 0.46 px per pixel of x. That matches the 3A action's "short diagonal at the upper turn"; it is not a second landing at another height.
- The final run varies in height along −x, not y (three columns at 4.3/4.2 m west of the 3.91–3.96 m east edge). The turn is therefore about 90°: northbound up the long run, then westward last steps that land flush with the 2F `zBase` of 4.30 m. The 3.54 m landing sits 0.76 m below that slab.
- 2A agrees on the shared part and clips the rest: 213 cells with max 3.54 m (10 cells at 3.54) because its box starts at y 334 and omits the landing north of y≈345 and the final run at y 290–329.

**Review-only in these crops.** F11 (full 214 cells, z −0.50–0.40 m) contributes 25 cells, all at −0.50 m; F14 (full 439 cells, z −4.42–0.37 m) contributes 178. Both are B→1F. F14's published box overlaps F26's long run in plan (x 1168–1268, y 383–490 against 1143–1216, 289–412), consistent with a stacked stairwell, but the pair is not grouped across floor pairs. F44 (2F→Roof, 10 climbs, 152 cells, 4.28–7.89 m) shows only its upper part in 3A (29 cells, 6.04–7.89 m); F45 (4 climbs, 76 cells) stops at 5.10 m, 0.94 m below F44's lowest crop cell and short of the Roof band. F45 also overlaps F26 in plan at a different floor pair. Neither joins F26, and they are not joined to each other: keep the sample gap and the height mismatch.

**Not established.** The packets do not say which side of either run is open, the post offset, where a rail ends relative to the right door, or any game dimension. Step 2's centerline is viable for the long run; step 3's handrail remains blocked until footage or an independently labeled view fixes the open side.

## Inspection areas

Run `python research/map3d/detail_packets.py clubhouse` from the repository root. Add `--task 1A` to prepare just the first row. Each box gives left, top, width and height in original pixels. Read the clean crop before the overlay. These rows describe the original packet. Check the [review log](../../BLUEPRINT_PROPS.md) and any second review below before changing geometry.

| Task | Floor | Box (px) | Action and check |
|---|---|---|---|
| 1A | B | 665,110,110,200 | Check the thin northwestern slot, short divider and dark horizontal bands at the turn. Compare against the top room of 1F. |
| 1B | B | 802,291,111,146 | Check the warm rectangular center for an actual rim inside the larger patterned surround. Exclude the light gradient. |
| 2A | 1F | 1135,334,86,136 | Mark the bottom and top of the existing east flight control. Test whether the narrow white side is continuous to the turn. |
| 2B | 1F | 988,591,130,146 | Compare three dark repeated blocks in a row and a separate lower block. Preserve the transverse aisle. |
| 3A | 2F | 1124,284,112,148 | Inspect the short diagonal at the upper turn. Split the angled edge from the straight side before fitting posts. |
| 3B | 2F | 816,115,145,100 | Separate the long top from the small forms along both sides. Compare with the patterned basement rectangle. |
| 4A | Roof | 471,398,187,128 | Follow the pale elbow where two roofs meet. Check for a lower surface under it before adding a parapet. |
| 4B | Roof | 1007,611,126,116 | Trace the large circular unit separately from the long shadow extending down and left. |

## Records in each crop

Published indexes at `ff8ec75` before UI filtering. [Selection rules and colors](README.md#reading-a-packet) explain what qualifies. Empty cells do not prove an area is clear.

| Task | Solid | Breakable | Windows | Hatches | Flights |
|---|---|---|---|---|---|
| 1A | W2 W7 W11 W18 W29 W32 W34 W36 | W56 W59 W64 W65 | — | — | F2 |
| 1B | W15 W47 W52 | W63 | V2 | — | F4 F5 F6 |
| 2A | W10 W13 W27 W56 W74 | — | — | — | F11 F14 F26 |
| 2B | — | — | — | — | F9 F10 F24 |
| 3A | W0 W14 W37 W56 W57 W58 W61 W94 W95 | — | — | H2 | F26 F44 F45 |
| 3B | W24 W28 W53 | W92 W97 W105 | — | H0 | F23 F35 |
| 4A | W0 W3 W4 W6 W7 W8 W10 W11 W12 W14 W15 W16 W22 W42 | — | — | — | F28 |
| 4B | — | — | — | — | — |

## Published stair fragments

One row per loaded fragment at `ff8ec75`. The box encloses projected cell centers, rounded outward. A fragment can be part of a larger stair or an unrelated slope. Review the strongest fragment in each pair first, then compare overlapping boxes. Single-climb fragments require corroboration.

| ID | Levels | Box (px) | Climbs | Cell centers |
|---|---|---|---|---|
| F0 | B → 1F | 593,325,20,37 | 1 | 43 |
| F1 | B → 1F | 692,407,52,53 | 4 | 129 |
| F2 | B → 1F | 697,131,84,108 | 43 | 497 |
| F3 | B → 1F | 859,181,56,45 | 3 | 104 |
| F4 | B → 1F | 865,382,80,72 | 16 | 253 |
| F5 | B → 1F | 888,339,25,24 | 1 | 32 |
| F6 | B → 1F | 895,216,60,76 | 8 | 174 |
| F7 | B → 1F | 921,106,25,29 | 1 | 36 |
| F8 | B → 1F | 1041,278,37,41 | 1 | 57 |
| F9 | B → 1F | 1063,565,41,49 | 5 | 108 |
| F10 | B → 1F | 1068,703,33,29 | 6 | 55 |
| F11 | B → 1F | 1094,431,56,68 | 18 | 214 |
| F12 | B → 1F | 1099,171,25,29 | 2 | 43 |
| F13 | B → 1F | 1130,541,37,53 | 14 | 116 |
| F14 | B → 1F | 1168,383,100,107 | 28 | 439 |
| F15 | B → 1F | 1262,359,37,17 | 1 | 43 |
| F16 | B → 1F | 1274,406,65,21 | 3 | 66 |
| F17 | 1F → 2F | 290,446,17,60 | 3 | 80 |
| F18 | 1F → 2F | 316,686,17,17 | 1 | 25 |
| F19 | 1F → 2F | 467,326,44,57 | 7 | 101 |
| F20 | 1F → 2F | 497,283,14,29 | 1 | 32 |
| F21 | 1F → 2F | 697,135,88,84 | 34 | 366 |
| F22 | 1F → 2F | 748,100,21,17 | 2 | 30 |
| F23 | 1F → 2F | 953,102,21,36 | 2 | 43 |
| F24 | 1F → 2F | 977,598,17,13 | 1 | 19 |
| F25 | 1F → 2F | 1021,743,96,52 | 28 | 249 |
| F26 | 1F → 2F | 1143,289,73,123 | 32 | 358 |
| F27 | 1F → 2F | 1216,525,49,17 | 3 | 65 |
| F28 | 2F → Roof | 535,400,83,116 | 15 | 328 |
| F29 | 2F → Roof | 620,250,28,45 | 3 | 62 |
| F30 | 2F → Roof | 663,293,56,33 | 3 | 72 |
| F31 | 2F → Roof | 672,470,29,33 | 5 | 49 |
| F32 | 2F → Roof | 755,399,96,91 | 7 | 250 |
| F33 | 2F → Roof | 853,425,37,25 | 3 | 41 |
| F34 | 2F → Roof | 889,469,29,16 | 1 | 35 |
| F35 | 2F → Roof | 910,110,28,37 | 2 | 38 |
| F36 | 2F → Roof | 952,448,13,17 | 1 | 20 |
| F37 | 2F → Roof | 962,204,28,48 | 1 | 57 |
| F38 | 2F → Roof | 976,515,21,25 | 3 | 38 |
| F39 | 2F → Roof | 975,405,29,29 | 3 | 45 |
| F40 | 2F → Roof | 991,448,41,56 | 4 | 85 |
| F41 | 2F → Roof | 998,298,95,107 | 11 | 305 |
| F42 | 2F → Roof | 1036,585,40,25 | 5 | 62 |
| F43 | 2F → Roof | 1087,537,76,73 | 18 | 186 |
| F44 | 2F → Roof | 1157,403,40,119 | 10 | 152 |
| F45 | 2F → Roof | 1160,356,33,48 | 4 | 76 |

## Second review (2026-12-13)

Reviewed the 2A and 3A height overlays. Joined treads preserve the published F26 turn and step heights. The side of the guard is still unknown. Leave W37 and W58 unchanged until a second view supports an open edge. See [checks and limits](../../BLUEPRINT_PROPS.md).

## Return to the reviewer

Use `clubhouse/<task>` as the key. Record the cue and competing explanation, matching record IDs, anything left flat, and a before/after check from the review view. For an edge, identify both ends and the gap to keep open. For a furnishing, include its support and surrounding clearance. Continue with the [whole-floor sweep](../MAP_DETAIL_PLAN.md#repeatable-task-for-a-small-agent) after the two starter areas.
