# Villa detail assignments

[Map context](../MAP_DETAIL_QUEUE.md#villa) · [How to read a task](README.md) · [Shared playbook](../MAP_DETAIL_PLAN.md)

**Fitted registration.** Compare the existing fit with saved climbs. Check fragment IDs below before proposing any connected stair.

**Review view.** View the waist looking from the upper block down to the lower left wing. Toggle the lower slab to check that short walls in the connector do not obstruct the route.

**Watch for errors.** Use the correct archive numbering. Check alignment of the lower wing separately from the upper rooms before authoring a through-level detail.

## First edge check · 4A

Compare W7 and W34 at the right corner of the dark inset. Audit W12, W16 and W15 as three separate bottom pieces and leave the gaps intact.

## Inspection areas

Run `python research/map3d/detail_packets.py villa` from the repository root. Add `--task 1A` to prepare just the first row. Each box gives left, top, width and height in original pixels. Read the clean crop before the overlay. These rows describe the original packet. Check the [review log](../../BLUEPRINT_PROPS.md) and any second review below before changing geometry.

| Task | Floor | Box (px) | Action and check |
|---|---|---|---|
| 1A | B | 1004,295,79,112 | Inspect the narrow left run, small transverse breaks and bottom return. Compare its upper end to sheet 3. |
| 1B | B | 1160,245,76,77 | Trace the two angled units individually. Exclude the bright diagonal stripe between them. |
| 3A | 1F | 1023,346,125,84 | Compare the two narrow runs and the short T on the right. Keep the center route open between the wings. |
| 3B | 1F | 1093,193,58,49 | Check the pale oblong against the longer unit parallel to the upper wall. Preserve the margin between them. |
| 4A | 2F | 956,349,164,72 | Trace the dark inset at the waist, its top lip and the short turn to the right. Check whether lower-level texture is visible. |
| 4B | 2F | 952,417,78,87 | Separate the small angled inset from the large pale rectangle below it. Keep the surrounding floor visible. |
| 5A | Roof | 949,329,186,94 | Compare the narrow overlap of pitched forms with the waist. Avoid a vertical wall across the roof joint. |
| 5B | Roof | 961,382,140,124 | Trace the flat rectangular center and compare both short ends to the surrounding slopes. Defer any open shaft. |

## Records in each crop

Published indexes at `ff8ec75` before UI filtering. [Selection rules and colors](README.md#reading-a-packet) explain what qualifies. Empty cells do not prove an area is clear.

| Task | Solid | Breakable | Windows | Hatches | Flights |
|---|---|---|---|---|---|
| 1A | W2 W3 W5 W9 W13 W15 W19 W27 W29 W31 | — | — | H0 | — |
| 1B | W1 W6 W21 W24 W26 W28 W30 W32 | — | — | — | F3 |
| 3A | W2 W12 W13 W19 W24 W33 W43 W48 W54 W62 | W64 W72 W73 W76 W78 W87 | V4 | H0 H10 H11 | F2 F11 |
| 3B | W9 W23 W57 | W66 W81 W85 | — | — | — |
| 4A | W3 W7 W8 W10 W12 W15 W16 W19 W23 W25 W34 W37 | W55 W59 W60 W63 W64 W67 W68 W80 | — | — | F11 |
| 4B | W9 | W46 W50 W55 W59 W60 W65 W78 W82 | — | H9 | F7 |
| 5A | — | — | — | — | — |
| 5B | — | — | — | — | — |

## Published stair fragments

One row per loaded fragment at `ff8ec75`. The box encloses projected cell centers, rounded outward. A fragment can be part of a larger stair or an unrelated slope. Review the strongest fragment in each pair first, then compare overlapping boxes. Single-climb fragments require corroboration.

| ID | Levels | Box (px) | Climbs | Cell centers |
|---|---|---|---|---|
| F0 | B → 1F | 1010,219,11,17 | 2 | 64 |
| F1 | B → 1F | 1036,223,8,13 | 1 | 42 |
| F2 | B → 1F | 1084,356,30,24 | 2 | 213 |
| F3 | B → 1F | 1156,207,33,42 | 8 | 335 |
| F4 | B → 1F | 1158,194,39,7 | 1 | 125 |
| F5 | 1F → 2F | 947,386,7,13 | 1 | 34 |
| F6 | 1F → 2F | 973,505,23,25 | 3 | 186 |
| F7 | 1F → 2F | 996,495,15,30 | 3 | 117 |
| F8 | 1F → 2F | 1002,536,19,11 | 2 | 56 |
| F9 | 1F → 2F | 1034,229,9,13 | 2 | 44 |
| F10 | 1F → 2F | 1039,207,36,16 | 2 | 140 |
| F11 | 1F → 2F | 1082,357,35,33 | 4 | 354 |

## Return to the reviewer

Use `villa/<task>` as the key. Record the cue and competing explanation, matching record IDs, anything left flat, and a before/after check from the review view. For an edge, identify both ends and the gap to keep open. For a furnishing, include its support and surrounding clearance. Continue with the [whole-floor sweep](../MAP_DETAIL_PLAN.md#repeatable-task-for-a-small-agent) after the two starter areas.
