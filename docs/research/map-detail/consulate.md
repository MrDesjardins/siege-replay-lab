# Consulate detail assignments

[Map context](../MAP_DETAIL_QUEUE.md#consulate) · [How to read a task](README.md) · [Shared playbook](../MAP_DETAIL_PLAN.md)

**Fitted registration.** Compare the existing fit with saved climbs. Check fragment IDs below before proposing any connected stair.

**Review view.** Center the camera on the circular bay and look back through the straight neck. Compare the center feature on the floor below before treating its rim as a balcony.

**Watch for errors.** A semicircular exterior wall can frame a round planter. Keep their radii and materials independent and preserve the neck.

## First edge check · 2A

Follow W53, W8 and W52 across the crown. Preserve both side runs W26 and W27 when testing a curved inner planter or guard.

## Inspection areas

Run `python research/map3d/detail_packets.py consulate` from the repository root. Add `--task 1A` to prepare just the first row. Each box gives left, top, width and height in original pixels. Read the clean crop before the overlay. These rows describe the original packet. Check the [review log](../../BLUEPRINT_PROPS.md) and any second review below before changing geometry.

| Task | Floor | Box (px) | Action and check |
|---|---|---|---|
| 1A | B | 911,419,106,97 | Check the broken inner arc and outer arc separately. Test the narrow exit at the lower right. |
| 1B | B | 791,569,112,66 | Separate the red vehicle, thin post and pale neighboring shapes without filling the whole parking strip. |
| 2A | 1F | 923,424,87,113 | Split the curve into outer façade, inner circle and straight returns. Check continuity of the narrow band at the bottom. |
| 2B | 1F | 933,533,60,66 | Inspect the skewed pale top in the dark square. Require distinct boundaries for the frame and its contents. |
| 3A | 2F | 991,504,74,142 | Follow the narrow vertical strip to the lower right-angle turn. Inspect each side for an open landing. |
| 3B | 2F | 856,544,82,53 | Test the bright rectangle in the chamfered room. Exclude the larger polygonal border. |
| 4A | Roof | 924,421,92,93 | Compare the curved top with the upper façade and the grille inside it. Keep the bars independent of the rim. |
| 4B | Roof | 1005,541,76,74 | Separate the fan case and paired pipes from the cast shadow. Trace each turn once. |

## Records in each crop

Published indexes at `ff8ec75` before UI filtering. [Selection rules and colors](README.md#reading-a-packet) explain what qualifies. Empty cells do not prove an area is clear.

| Task | Solid | Breakable | Windows | Hatches | Flights |
|---|---|---|---|---|---|
| 1A | W1 W7 W14 W18 W27 W28 W34 W41 W60 W61 W63 | — | — | — | F1 |
| 1B | W0 W3 W6 W25 W36 W40 W49 W62 | — | — | — | — |
| 2A | W2 W5 W8 W17 W20 W26 W27 W36 W37 W38 W52 W53 | W42 W48 W59 | — | H4 H6 | F1 F6 |
| 2B | W17 W36 | — | — | — | — |
| 3A | W0 W4 W6 W9 W13 W14 W19 W22 W28 W29 W30 W33 | W43 W45 W46 W52 W53 W60 W61 | — | H2 H3 | F7 F14 F15 |
| 3B | W25 W31 W59 | W44 W47 W51 | — | H5 H6 H8 | — |
| 4A | W0 W4 W8 | — | — | — | — |
| 4B | — | — | — | — | — |

## Published stair fragments

One row per loaded fragment at `ff8ec75`. The box encloses projected cell centers, rounded outward. A fragment can be part of a larger stair or an unrelated slope. Review the strongest fragment in each pair first, then compare overlapping boxes. Single-climb fragments require corroboration.

| ID | Levels | Box (px) | Climbs | Cell centers |
|---|---|---|---|---|
| F0 | B → 1F | 838,461,26,42 | 4 | 257 |
| F1 | B → 1F | 946,436,50,31 | 2 | 213 |
| F2 | B → 1F | 995,610,18,12 | 1 | 43 |
| F3 | 1F → 2F | 831,639,9,8 | 1 | 30 |
| F4 | 1F → 2F | 838,468,34,38 | 6 | 278 |
| F5 | 1F → 2F | 888,639,7,8 | 1 | 20 |
| F6 | 1F → 2F | 941,432,57,37 | 3 | 361 |
| F7 | 1F → 2F | 1023,604,43,14 | 3 | 157 |
| F8 | 1F → 2F | 1147,571,7,15 | 2 | 45 |
| F9 | 2F → Roof | 807,580,11,9 | 1 | 29 |
| F10 | 2F → Roof | 819,619,6,6 | 1 | 16 |
| F11 | 2F → Roof | 827,604,17,21 | 2 | 71 |
| F12 | 2F → Roof | 841,639,13,8 | 1 | 40 |
| F13 | 2F → Roof | 894,639,33,8 | 3 | 100 |
| F14 | 2F → Roof | 1016,500,55,8 | 3 | 132 |
| F15 | 2F → Roof | 1038,639,43,8 | 1 | 130 |
| F16 | 2F → Roof | 1106,548,18,12 | 1 | 49 |
| F17 | 2F → Roof | 1121,529,8,13 | 2 | 38 |
| F18 | 2F → Roof | 1147,548,7,24 | 2 | 75 |

## Return to the reviewer

Use `consulate/<task>` as the key. Record the cue and competing explanation, matching record IDs, anything left flat, and a before/after check from the review view. For an edge, identify both ends and the gap to keep open. For a furnishing, include its support and surrounding clearance. Continue with the [whole-floor sweep](../MAP_DETAIL_PLAN.md#repeatable-task-for-a-small-agent) after the two starter areas.
