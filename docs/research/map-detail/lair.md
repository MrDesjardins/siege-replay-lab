# Lair detail assignments

[Map context](../MAP_DETAIL_QUEUE.md#lair) · [How to read a task](README.md) · [Shared playbook](../MAP_DETAIL_PLAN.md)

**Fitted registration.** Compare the existing fit with saved climbs. Check fragment IDs below before proposing any connected stair.

**Review view.** Render a cross-section through the documented overlap at world XY (41.75,14.75). Compare the same tread centers to original and proposed walls with the prop layer off first.

**Watch for errors.** Trace conflicts into an issue instead of shaving wall length. A successful decorative pass leaves the overlap count unchanged.

## First edge check · 3A

Inspect F11 against W22 near (862,432). Repeat on 2A with the same F11 cells. Compare endpoints and thickness in each packet because wall indexes differ by floor. Never lower a wall to hide a registration conflict.

## Inspection areas

Run `python research/map3d/detail_packets.py lair` from the repository root. Add `--task 1A` to prepare just the first row. Each box gives left, top, width and height in original pixels. Read the clean crop before the overlay. These rows describe the original packet. Check the [review log](../../BLUEPRINT_PROPS.md) and any second review below before changing geometry.

| Task | Floor | Box (px) | Action and check |
|---|---|---|---|
| 1A | B | 1044,443,81,158 | Check where the vertical right-side passage meets the short lower return. Distinguish the external strip from indoor partitions. |
| 1B | B | 844,417,53,46 | Compare both blue blocks and the separation line with the existing footprints. Preserve the three flat marks elsewhere. |
| 2A | 1F | 800,381,110,100 | Check the curved west path, straight divider and small rectangular upper return. Mark endpoints where width changes. |
| 2B | 1F | 943,544,87,31 | Verify the shallow green line against the adjacent wall and the dark floor below. Do not lengthen it to the wall. |
| 3A | 2F | 830,394,170,135 | Check F11 near (862,432) against 2A and the red corridor. Compare the same fragment on both sheets. Keep any disputed boundary unchanged. |
| 3B | 2F | 769,446,70,52 | Compare the two ambiguous pale strips with the adjacent repeated stripes. Require new evidence to change their flat status. |
| 4A | Roof | 828,374,171,119 | Trace the raised-looking border of the dark central rectangle. Keep the adjoining narrow stripe group separate. |
| 4B | Roof | 895,470,165,92 | Split the light mechanical cluster from the winding dark run. Look for a case around each small circular feature. |

## Records in each crop

Published indexes at `ff8ec75` before UI filtering. [Selection rules and colors](README.md#reading-a-packet) explain what qualifies. Empty cells do not prove an area is clear.

| Task | Solid | Breakable | Windows | Hatches | Flights |
|---|---|---|---|---|---|
| 1A | W6 W13 W21 W22 W23 W24 W31 W35 W40 W59 W61 W74 W75 W76 W77 W78 W85 W86 | W102 | V7 V8 | — | F8 |
| 1B | W36 W54 W88 W98 | W107 | — | — | F0 |
| 2A | W11 W13 W14 W18 W35 W44 W46 W49 W55 W65 W71 W79 W83 W102 W104 W116 W121 W149 W150 W153 | W140 W143 | V0 V2 | — | F0 F2 F11 F13 |
| 2B | W6 W24 W25 W67 W78 W99 W110 W119 W120 W132 | W139 | — | — | F6 F7 F19 |
| 3A | W7 W8 W17 W18 W19 W20 W22 W23 W24 W30 W32 W35 W36 W37 W38 W42 W47 W48 W49 W53 W57 W65 W66 W67 W72 W74 W75 W76 | W79 W80 W81 W82 W89 W90 W91 | V1 V2 V3 V8 | — | F11 F12 F13 F17 F20 F21 F22 F23 F24 |
| 3B | W11 W64 | — | — | — | — |
| 4A | — | — | — | — | — |
| 4B | — | — | — | — | F24 |

## Published stair fragments

One row per loaded fragment at `ff8ec75`. The box encloses projected cell centers, rounded outward. A fragment can be part of a larger stair or an unrelated slope. Review the strongest fragment in each pair first, then compare overlapping boxes. Single-climb fragments require corroboration.

| ID | Levels | Box (px) | Climbs | Cell centers |
|---|---|---|---|---|
| F0 | B → 1F | 861,408,20,19 | 3 | 172 |
| F1 | B → 1F | 876,481,12,15 | 1 | 73 |
| F2 | B → 1F | 888,477,12,11 | 1 | 43 |
| F3 | B → 1F | 984,378,31,14 | 1 | 118 |
| F4 | B → 1F | 992,588,10,9 | 4 | 43 |
| F5 | B → 1F | 1010,590,9,8 | 2 | 39 |
| F6 | B → 1F | 1014,536,9,12 | 2 | 51 |
| F7 | B → 1F | 1015,561,25,21 | 3 | 180 |
| F8 | B → 1F | 1061,564,12,25 | 3 | 152 |
| F9 | B → 1F | 1071,432,5,8 | 2 | 27 |
| F10 | 1F → 2F | 800,501,18,12 | 1 | 66 |
| F11 | 1F → 2F | 861,421,32,14 | 4 | 232 |
| F12 | 1F → 2F | 871,486,17,17 | 2 | 88 |
| F13 | 1F → 2F | 873,393,25,9 | 2 | 103 |
| F14 | 1F → 2F | 873,582,24,8 | 2 | 75 |
| F15 | 1F → 2F | 884,547,7,10 | 1 | 39 |
| F16 | 1F → 2F | 895,529,14,17 | 2 | 85 |
| F17 | 1F → 2F | 940,442,10,13 | 1 | 62 |
| F18 | 1F → 2F | 943,307,6,12 | 2 | 43 |
| F19 | 1F → 2F | 947,556,31,23 | 6 | 236 |
| F20 | 1F → 2F | 970,518,6,6 | 1 | 16 |
| F21 | 1F → 2F | 974,391,31,28 | 4 | 251 |
| F22 | 1F → 2F | 981,444,12,18 | 2 | 81 |
| F23 | 1F → 2F | 985,481,18,8 | 1 | 69 |
| F24 | 2F → Roof | 938,527,8,10 | 3 | 44 |

## Return to the reviewer

Use `lair/<task>` as the key. Record the cue and competing explanation, matching record IDs, anything left flat, and a before/after check from the review view. For an edge, identify both ends and the gap to keep open. For a furnishing, include its support and surrounding clearance. Continue with the [whole-floor sweep](../MAP_DETAIL_PLAN.md#repeatable-task-for-a-small-agent) after the two starter areas.
