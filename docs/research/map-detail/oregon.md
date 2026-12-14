# Oregon detail assignments

[Map context](../MAP_DETAIL_QUEUE.md#oregon) · [How to read a task](README.md) · [Shared playbook](../MAP_DETAIL_PLAN.md)

**Fitted registration.** Compare the existing fit with saved climbs. Check fragment IDs below before proposing any connected stair.

**Review view.** Use the narrow tower connection as the camera axis. Toggle 2F, the unbanded 3F and Roof. The disconnected west rooms must stay separate and a stair must never jump a level.

**Watch for errors.** The visible area inside the square on 3F is an image cue. Keep slab cuts and rail heights unresolved without corroborating vertical evidence.

## First edge check · 4A

Check the four inner spans W3, W4, W8 and W9 as a group. Keep the gap between W0 and W1 on the outer ring and do not bridge it with a post array.

## Inspection areas

Run `python research/map3d/detail_packets.py oregon` from the repository root. Add `--task 1A` to prepare just the first row. Each box gives left, top, width and height in original pixels. Read the clean crop before the overlay. These rows describe the original packet. Check the [review log](../../BLUEPRINT_PROPS.md) and any second review below before changing geometry.

| Task | Floor | Box (px) | Action and check |
|---|---|---|---|
| 1A | B | 634,496,119,178 | Trace the short zigzag and terminal turn. Check whether the bands at its lower tip meet the stair cells. |
| 1B | B | 806,526,94,50 | Test the bright central unit and adjoining small pale block against the light gradient on the floor. |
| 2A | 1F | 790,310,105,193 | Follow the narrow run left of the tower chamber. Split the short bottom return at the opening. |
| 2B | 1F | 655,445,121,78 | Trace the dark elbow in the checkerboard room and the small lower strip separately. Do not raise any floor squares. |
| 3A | 2F | 846,301,112,165 | Inspect the tower connector and both ends. Separate the narrow external roof strip on the right. |
| 3B | 2F | 367,471,194,111 | Inspect the detached western double room and its lower inset. Keep the space to the main building unobstructed. |
| 4A | 3F | 864,178,155,152 | Compare both sides of the outer ring with the central rectangle. Record potential guard intervals only. |
| 4B | 3F | 889,226,71,66 | Identify the repeated internal bands and bright lower shape. Test for a view of 2F before labeling anything as a fixture. |
| 5A | Roof | 843,194,187,154 | Compare the tower cap, roof seam and lower throat. Map the short overlap on the left. |
| 5B | Roof | 654,495,207,162 | Identify the three blue folded surfaces by their individual outlines. Treat their creases as texture. |

## Records in each crop

Published indexes at `ff8ec75` before UI filtering. [Selection rules and colors](README.md#reading-a-packet) explain what qualifies. Empty cells do not prove an area is clear.

| Task | Solid | Breakable | Windows | Hatches | Flights |
|---|---|---|---|---|---|
| 1A | W1 W3 W8 W14 W15 W28 W32 W44 W45 | — | — | — | F0 F1 |
| 1B | W13 W38 W53 | — | — | H0 | — |
| 2A | W10 W20 W22 W23 W30 W31 W32 W37 W59 W74 W75 W76 | W87 W94 W96 W107 W110 W111 W116 W121 W128 W129 | V0 V5 V6 V10 | H1 H2 H3 H5 H10 H12 H16 | F2 F11 |
| 2B | W37 W122 | W99 W104 | — | — | — |
| 3A | W2 W13 W14 W15 W30 W31 W32 | W59 W69 | V5 V6 | H4 | F11 F14 |
| 3B | W3 W26 W27 W33 W42 W43 W52 | W76 | — | H13 | F6 |
| 4A | W0 W1 W2 W3 W4 W5 W6 W7 W8 W9 | W11 W12 W13 W14 W15 | V0 | H0 H1 | — |
| 4B | W3 W4 W9 | W12 | — | H0 H1 | — |
| 5A | — | — | — | — | — |
| 5B | — | — | — | — | — |

## Published stair fragments

One row per loaded fragment at `ff8ec75`. The box encloses projected cell centers, rounded outward. A fragment can be part of a larger stair or an unrelated slope. Review the strongest fragment in each pair first, then compare overlapping boxes. Single-climb fragments require corroboration.

| ID | Levels | Box (px) | Climbs | Cell centers |
|---|---|---|---|---|
| F0 | B → 1F | 658,603,77,52 | 10 | 293 |
| F1 | B → 1F | 744,526,31,13 | 1 | 49 |
| F2 | B → 1F | 795,483,19,19 | 2 | 39 |
| F3 | B → 1F | 860,224,60,68 | 15 | 341 |
| F4 | B → 1F | 932,594,28,74 | 8 | 205 |
| F5 | 1F → 2F | 366,592,16,13 | 3 | 27 |
| F6 | 1F → 2F | 385,476,51,45 | 2 | 140 |
| F7 | 1F → 2F | 467,661,42,14 | 1 | 75 |
| F8 | 1F → 2F | 619,670,27,24 | 3 | 40 |
| F9 | 1F → 2F | 651,659,13,18 | 2 | 26 |
| F10 | 1F → 2F | 672,627,66,31 | 17 | 235 |
| F11 | 1F → 2F | 841,270,34,89 | 9 | 235 |
| F12 | 1F → 2F | 878,233,42,54 | 10 | 174 |
| F13 | 1F → 2F | 917,602,46,80 | 11 | 246 |
| F14 | 1F → 2F | 938,345,15,18 | 1 | 26 |

## Second review (2026-12-13)

A low kitchen island follows the isolated dark rectangle on sheet 2. Leave the surrounding checkered floor clear. See [checks and limits](../../BLUEPRINT_PROPS.md).

## Return to the reviewer

Use `oregon/<task>` as the key. Record the cue and competing explanation, matching record IDs, anything left flat, and a before/after check from the review view. For an edge, identify both ends and the gap to keep open. For a furnishing, include its support and surrounding clearance. Continue with the [whole-floor sweep](../MAP_DETAIL_PLAN.md#repeatable-task-for-a-small-agent) after the two starter areas.
