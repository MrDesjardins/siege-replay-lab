# Kanal detail assignments

> **Floor names changed 2026-12-17.** The inspection-area rows below use the new names for sheets 2, 3 and 4: **B1**, **1F** and **2F**. Sheet numbers did not change. The published stair-fragment table and the record indexes at `ff8ec75` keep the old names: read old 1F as **B1**, old 2F as **1F** and old 3F as **2F**. [Why](../MAP3D.md#kanal-floor-names-2026-12-17).

[Map context](../MAP_DETAIL_QUEUE.md#kanal) · [How to read a task](README.md) · [Shared playbook](../MAP_DETAIL_PLAN.md)

**Fitted registration.** Compare the existing fit with saved climbs. Check fragment IDs below before proposing any connected stair.

**Review view.** Sight along each connector from the western threshold. The two connectors must occupy distinct strips on different levels with empty space between the buildings elsewhere.

**Watch for errors.** Do not use the center of the gap to align the buildings. Match doorway corners at both ends and retain any measured mismatch.

## First edge check · 3A

Compare W8, W12 and W9 on the upper side with W10 and W11 below. Preserve the end gaps and check connector ownership before adding rail posts. Keep the west vertical W36 independent.

## Inspection areas

Run `python research/map3d/detail_packets.py kanal` from the repository root. Add `--task 1A` to prepare just the first row. Each box gives left, top, width and height in original pixels. Read the clean crop before the overlay. These rows describe the original packet. Check the [review log](../../BLUEPRINT_PROPS.md) and any second review below before changing geometry.

| Task | Floor | Box (px) | Action and check |
|---|---|---|---|
| 1A | B | 878,408,43,99 | Check the top cap and the two long parallel sides. Compare their alignment against the left wing on B1. |
| 1B | B | 897,481,68,57 | Trace the two small steps in the L outline. Leave each as an edge until there is evidence of a height change. |
| 2A | B1 | 1065,477,60,83 | Check the narrow lower projection of the east wing for a tread pattern. Keep the white outer loop separate. |
| 2B | B1 | 1021,419,62,59 | Trace the diagonal dark block in the red west-facing room. Do not extend it through the connector gap. |
| 3A | 1F | 950,513,105,55 | Split each bridge side at both thresholds. Check continuity with the narrow strip inside the left building. |
| 3B | 1F | 854,494,52,50 | Inspect the round feature in the left red bay and exclude the gold symbol and stripe pattern. |
| 4A | 2F | 954,389,109,57 | Identify both returns of the upper connector. Check its east entrance against the bent gray shape. |
| 4B | 2F | 1048,423,101,79 | Separate the parallel dark banks from the short pale elbow. Keep the hatch clear. |
| 5A | Roof | 956,407,94,155 | Trace both short roof links and preserve the dark opening between them. Check the ends against the two bridge floors. |
| 5B | Roof | 1125,413,85,87 | Isolate the large pale circular cap and red rim. Keep the dark lower-right shadow flat. |

## Records in each crop

Published indexes at `ff8ec75` before UI filtering. [Selection rules and colors](README.md#reading-a-packet) explain what qualifies. Empty cells do not prove an area is clear.

| Task | Solid | Breakable | Windows | Hatches | Flights |
|---|---|---|---|---|---|
| 1A | W3 W4 | W6 | — | — | — |
| 1B | W0 W1 W2 W4 W5 | — | — | — | — |
| 2A | W10 W11 W12 W20 W33 W34 W36 | — | — | — | F9 F10 |
| 2B | W6 W32 | — | — | — | — |
| 3A | W7 W8 W9 W10 W11 W12 W31 W36 W37 W47 | — | V0 | — | F7 F20 |
| 3B | W14 | — | — | — | F3 F4 |
| 4A | W0 W2 W7 W8 W12 W13 W20 W21 W24 | — | V0 | — | F21 F30 F31 |
| 4B | W9 W10 W14 W22 | W25 W27 W31 W32 | — | — | F23 F32 |
| 5A | — | — | — | — | — |
| 5B | — | — | — | — | F32 F33 F34 |

## Published stair fragments

One row per loaded fragment at `ff8ec75`. The box encloses projected cell centers, rounded outward. A fragment can be part of a larger stair or an unrelated slope. Review the strongest fragment in each pair first, then compare overlapping boxes. Single-climb fragments require corroboration.

| ID | Levels | Box (px) | Climbs | Cell centers |
|---|---|---|---|---|
| F0 | 1F → 2F | 832,448,8,21 | 1 | 65 |
| F1 | 1F → 2F | 835,588,46,24 | 5 | 283 |
| F2 | 1F → 2F | 840,379,35,43 | 13 | 326 |
| F3 | 1F → 2F | 864,496,17,12 | 1 | 45 |
| F4 | 1F → 2F | 882,494,9,10 | 1 | 22 |
| F5 | 1F → 2F | 883,454,7,9 | 1 | 28 |
| F6 | 1F → 2F | 908,388,17,12 | 4 | 54 |
| F7 | 1F → 2F | 929,502,33,32 | 13 | 301 |
| F8 | 1F → 2F | 1080,570,8,6 | 1 | 19 |
| F9 | 1F → 2F | 1094,524,12,20 | 1 | 60 |
| F10 | 1F → 2F | 1110,517,14,24 | 1 | 73 |
| F11 | 1F → 2F | 1144,411,11,8 | 1 | 35 |
| F12 | 1F → 2F | 1199,541,6,8 | 1 | 20 |
| F13 | 1F → 2F | 1199,507,6,11 | 1 | 28 |
| F14 | 1F → 2F | 1203,444,13,34 | 2 | 101 |
| F15 | 2F → 3F | 829,570,9,17 | 1 | 48 |
| F16 | 2F → 3F | 831,562,7,6 | 2 | 20 |
| F17 | 2F → 3F | 831,549,8,9 | 1 | 30 |
| F18 | 2F → 3F | 868,373,11,7 | 1 | 35 |
| F19 | 2F → 3F | 889,373,15,8 | 1 | 50 |
| F20 | 2F → 3F | 938,505,26,29 | 7 | 225 |
| F21 | 2F → 3F | 942,382,32,34 | 11 | 273 |
| F22 | 2F → 3F | 1061,570,19,6 | 1 | 48 |
| F23 | 2F → 3F | 1072,454,9,9 | 2 | 24 |
| F24 | 2F → 3F | 1092,517,34,30 | 10 | 305 |
| F25 | 2F → 3F | 1149,440,9,9 | 1 | 28 |
| F26 | 2F → 3F | 1152,411,19,8 | 1 | 60 |
| F27 | 2F → 3F | 1184,444,17,37 | 7 | 207 |
| F28 | 2F → 3F | 1199,515,6,19 | 1 | 48 |
| F29 | 3F → Roof | 931,440,10,13 | 6 | 37 |
| F30 | 3F → Roof | 981,397,19,8 | 1 | 60 |
| F31 | 3F → Roof | 1015,398,4,7 | 1 | 15 |
| F32 | 3F → Roof | 1117,464,26,27 | 4 | 100 |
| F33 | 3F → Roof | 1180,489,9,8 | 1 | 29 |
| F34 | 3F → Roof | 1182,455,11,14 | 2 | 49 |

## Return to the reviewer

Use `kanal/<task>` as the key. Record the cue and competing explanation, matching record IDs, anything left flat, and a before/after check from the review view. For an edge, identify both ends and the gap to keep open. For a furnishing, include its support and surrounding clearance. Continue with the [whole-floor sweep](../MAP_DETAIL_PLAN.md#repeatable-task-for-a-small-agent) after the two starter areas.
