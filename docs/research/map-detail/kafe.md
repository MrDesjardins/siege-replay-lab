# Kafe Dostoyevsky detail assignments

[Map context](../MAP_DETAIL_QUEUE.md#kafe) · [How to read a task](README.md) · [Shared playbook](../MAP_DETAIL_PLAN.md)

**Fitted registration.** Compare the existing fit with saved climbs. Check fragment IDs below before proposing any connected stair.

**Review view.** Look across the 3F U toward the three white marks and down into the corresponding 2F room. The opening, counter candidate and wall should be distinguishable.

**Watch for errors.** Gold window bars, hatch squares and red diagonal bands require separate masks. The existing 2F window count must remain unchanged by a furniture pass.

## First edge check · 3A

No span centerline intersects this U. Investigate a missing freestanding feature first. Never delete a nearby room boundary to make the shape fit. Compare both short ends with the room below.

## Inspection areas

Run `python research/map3d/detail_packets.py kafe` from the repository root. Add `--task 1A` to prepare just the first row. Each box gives left, top, width and height in original pixels. Read the clean crop before the overlay. These rows describe the original packet. Check the [review log](../../BLUEPRINT_PROPS.md) and any second review below before changing geometry.

| Task | Floor | Box (px) | Action and check |
|---|---|---|---|
| 1A | 1F | 1027,431,87,71 | Inspect the narrow brown run, repeated square pattern and adjacent dark divider. Check where the bands stop. |
| 1B | 1F | 955,493,65,64 | Compare the central dark island and pale border against the surrounding gray room. Preserve the gap to the lower unit. |
| 2A | 2F | 1009,435,112,46 | Compare the three white blocks along the top red run. Check for gaps between posts versus isolated highlights. |
| 2B | 2F | 1046,474,63,59 | Examine the dark inset and bright object in its lower right. Avoid covering the striped passage beside it. |
| 3A | 3F | 1039,468,74,43 | Trace the shallow U and identify both short returns. Compare to the dark room below before choosing counter or guard. |
| 3B | 3F | 1000,477,35,39 | Inspect the separate small elbow to the left. Keep the hatch above it visible. |
| 4A | Roof | 1030,440,75,113 | Follow the pale T through its crossing to the bent lower section. Keep the overhead run separate from parapets. |
| 4B | Roof | 968,411,74,65 | Compare the two gold patches to the equipment edges. Record the discrepancy with zero published roof hatches without creating openings. |

## Records in each crop

Published indexes at `ff8ec75` before UI filtering. [Selection rules and colors](README.md#reading-a-packet) explain what qualifies. Empty cells do not prove an area is clear.

| Task | Solid | Breakable | Windows | Hatches | Flights |
|---|---|---|---|---|---|
| 1A | W3 W5 W14 W19 | W33 | — | H2 H3 | F4 |
| 1B | W16 W21 | W26 W27 | — | — | — |
| 2A | W6 W17 | W18 W23 W26 W27 | — | H0 H1 | F4 |
| 2B | W7 W8 W13 W17 | W20 W21 W27 | — | H2 | F3 |
| 3A | — | — | — | H0 | — |
| 3B | — | W26 | — | — | — |
| 4A | — | W0 W1 W2 | — | — | — |
| 4B | — | W0 | — | — | — |

## Published stair fragments

One row per loaded fragment at `ff8ec75`. The box encloses projected cell centers, rounded outward. A fragment can be part of a larger stair or an unrelated slope. Review the strongest fragment in each pair first, then compare overlapping boxes. Single-climb fragments require corroboration.

| ID | Levels | Box (px) | Climbs | Cell centers |
|---|---|---|---|---|
| F0 | 1F → 2F | 914,459,10,8 | 1 | 32 |
| F1 | 1F → 2F | 962,430,31,28 | 5 | 221 |
| F2 | 1F → 2F | 972,412,6,6 | 1 | 16 |
| F3 | 1F → 2F | 1044,505,13,16 | 1 | 70 |
| F4 | 1F → 2F | 1077,418,41,21 | 5 | 263 |
| F5 | 1F → 2F | 1119,553,27,31 | 6 | 306 |
| F6 | 2F → 3F | 957,574,6,10 | 1 | 28 |
| F7 | 2F → 3F | 957,484,9,16 | 4 | 43 |
| F8 | 2F → 3F | 962,429,31,29 | 4 | 294 |
| F9 | 2F → 3F | 984,492,13,8 | 1 | 31 |
| F10 | 2F → 3F | 1013,412,12,6 | 1 | 36 |
| F11 | 2F → 3F | 1117,553,29,29 | 5 | 287 |
| F12 | 3F → Roof | 956,557,22,31 | 2 | 125 |
| F13 | 3F → Roof | 957,502,6,9 | 1 | 24 |
| F14 | 3F → Roof | 1113,444,8,8 | 1 | 25 |

## Second review (2026-12-13)

Three joined 3F counter sections follow the shallow U on the striped floor. Inspect the gap between the returns before extending the counter. See [checks and limits](../../BLUEPRINT_PROPS.md).

## Return to the reviewer

Use `kafe/<task>` as the key. Record the cue and competing explanation, matching record IDs, anything left flat, and a before/after check from the review view. For an edge, identify both ends and the gap to keep open. For a furnishing, include its support and surrounding clearance. Continue with the [whole-floor sweep](../MAP_DETAIL_PLAN.md#repeatable-task-for-a-small-agent) after the two starter areas.
