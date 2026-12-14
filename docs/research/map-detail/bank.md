# Bank detail assignments

[Map context](../MAP_DETAIL_QUEUE.md#bank) · [How to read a task](README.md) · [Shared playbook](../MAP_DETAIL_PLAN.md)

**Fitted registration.** Compare the existing fit with saved climbs. Check fragment IDs below before proposing any connected stair.

**Review view.** Stand inside the upper curve looking toward the left-hand white posts. Then reverse the camera from the tiled floor below. The end of the runner, inside rim and discrete posts must remain distinguishable in both views.

**Watch for errors.** A repeated post is evidence for post spacing only. Keep an opaque return at the straight neck until the edge type is resolved.

## First edge check · 2A

Compare W108 and W85 at the inner bend to W60 on the straight stretch. Preserve the inside radius by matching endpoints, never replace the whole curve with a single straight span. Check F6 and F8 separately for floor pair.

## Inspection areas

Run `python research/map3d/detail_packets.py bank` from the repository root. Add `--task 3A` to prepare just the first row. Each box gives left, top, width and height in original pixels. Read the clean crop before the overlay. These rows describe the original packet. Check the [review log](../../BLUEPRINT_PROPS.md) and any second review below before changing geometry.

| Task | Floor | Box (px) | Action and check |
|---|---|---|---|
| 3A | B | 730,420,180,125 | Check which dark bays the narrow red strip actually connects. Separate the two dotted sides from any tread faces. |
| 3B | B | 650,330,160,85 | Compare two horizontal light tops with the shorter upright pair. Trace individual islands, leaving the gap between the rows. |
| 1A | 1F | 610,305,185,220 | Follow the outside of the bend through the white dots. Split the level and rising portions only if cells support the turn. |
| 1B | 1F | 834,610,145,95 | Count the two striped banks and preserve the narrow aisle. Make a shared desk module only where the outer boundaries repeat. |
| 2A | 2F | 620,310,205,160 | Trace the inner arc from the vertical stem to the straight east section. Identify short chords before matching a span. |
| 2B | 2F | 765,486,110,62 | Fit a rotated top to the oblique dark rectangle. Reject the broader red carpet as its footprint. |
| 4A | Roof | 610,245,150,330 | Trace the long blue trunk through its two cross branches. Keep junctions continuous without turning the run into a room divider. |
| 4B | Roof | 510,295,105,270 | Compare the stacked square plinths and bright caps. Use one repeatable module and omit their rightward shadows. |

## Records in each crop

Published indexes at `ff8ec75` before UI filtering. [Selection rules and colors](README.md#reading-a-packet) explain what qualifies. Empty cells do not prove an area is clear.

| Task | Solid | Breakable | Windows | Hatches | Flights |
|---|---|---|---|---|---|
| 3A | W22 W23 W25 W34 W35 W36 W44 W65 W69 W76 W79 W81 W82 W106 | W92 W96 W97 W98 W99 W100 | V7 | — | F1 F2 |
| 3B | — | W103 W104 | — | H0 H1 | — |
| 1A | W1 W25 W26 W35 W36 W42 W45 W46 W66 W69 W71 W78 W107 W108 W109 W110 W111 | W103 W112 | V0 | H9 | F1 F6 |
| 1B | — | — | — | — | — |
| 2A | W0 W1 W27 W41 W42 W43 W53 W54 W60 W67 W68 W73 W82 W85 W86 W108 W109 W110 W111 | W91 W112 | V3 V10 | H0 | F6 F8 |
| 2B | — | — | — | H5 | F14 |
| 4A | — | — | — | — | — |
| 4B | — | — | — | — | — |

## Published stair fragments

One row per loaded fragment at `ff8ec75`. The box encloses projected cell centers, rounded outward. A fragment can be part of a larger stair or an unrelated slope. Review the strongest fragment in each pair first, then compare overlapping boxes. Single-climb fragments require corroboration.

| ID | Levels | Box (px) | Climbs | Cell centers |
|---|---|---|---|---|
| F0 | B → 1F | 747,601,72,55 | 14 | 385 |
| F1 | B → 1F | 791,511,13,16 | 1 | 27 |
| F2 | B → 1F | 908,449,15,13 | 2 | 19 |
| F3 | B → 1F | 946,447,42,31 | 2 | 91 |
| F4 | B → 1F | 1028,329,69,31 | 11 | 245 |
| F5 | 1F → 2F | 477,214,14,36 | 1 | 65 |
| F6 | 1F → 2F | 573,417,70,67 | 5 | 200 |
| F7 | 1F → 2F | 744,599,75,57 | 12 | 357 |
| F8 | 1F → 2F | 823,311,42,11 | 1 | 60 |
| F9 | 1F → 2F | 872,569,33,16 | 1 | 55 |
| F10 | 1F → 2F | 879,546,33,19 | 2 | 59 |
| F11 | 1F → 2F | 958,315,13,10 | 1 | 20 |
| F12 | 1F → 2F | 1075,341,31,22 | 1 | 69 |
| F13 | 2F → Roof | 476,270,13,33 | 1 | 60 |
| F14 | 2F → Roof | 792,478,54,26 | 3 | 115 |
| F15 | 2F → Roof | 846,312,72,11 | 2 | 100 |
| F16 | 2F → Roof | 861,654,19,28 | 2 | 52 |
| F17 | 2F → Roof | 938,314,27,11 | 1 | 40 |
| F18 | 2F → Roof | 970,315,63,11 | 2 | 85 |
| F19 | 2F → Roof | 1183,474,14,42 | 1 | 61 |

## Second review (2026-12-13)

Three 1F desk sections were raised. Omit the west return at x851–885, y671–681 because the saved cache has 27 near-slab samples inside it. See [checks and limits](../../BLUEPRINT_PROPS.md).

## Return to the reviewer

Use `bank/<task>` as the key. Record the cue and competing explanation, matching record IDs, anything left flat, and a before/after check from the review view. For an edge, identify both ends and the gap to keep open. For a furnishing, include its support and surrounding clearance. Continue with the [whole-floor sweep](../MAP_DETAIL_PLAN.md#repeatable-task-for-a-small-agent) after the two starter areas.
