# Presidential Plane detail assignments

[Map context](../MAP_DETAIL_QUEUE.md#plane) · [How to read a task](README.md) · [Shared playbook](../MAP_DETAIL_PLAN.md)

**Unregistered registration.** Work in original pixels and standalone views. Defer replay placement and connected stairs until a verified fit is available.

**Review view.** Move down the cabin centerline in a standalone view. Check that the short dividers do not cross the entire aisle and that the exterior wings never render as partitions.

**Watch for errors.** The four prints share the same apron. Suppress identical ground markings in the candidate pass while keeping true cabin walls for review.

## First edge check · 2A

No wall or window centerline crosses this box. Compare its bright green stripe to the short partitions one level higher. Keep any band as a candidate until a bounded flight or module can be traced.

## Inspection areas

Run `python research/map3d/detail_packets.py plane` from the repository root. Add `--task 1A` to prepare just the first row. Each box gives left, top, width and height in original pixels. Read the clean crop before the overlay. These rows describe the original packet. Check the [review log](../../BLUEPRINT_PROPS.md) and any second review below before changing geometry.

| Task | Floor | Box (px) | Action and check |
|---|---|---|---|
| 1A | B | 930,490,98,78 | Compare the narrow transverse band at the change of bay width to 1F. Separate the dark upper strip from the passage below. |
| 1B | B | 1031,500,103,59 | Trace the isolated narrow dark top and leave a gap at the skirt of the nose-side partition. |
| 2A | 1F | 850,489,89,77 | Inspect the narrow repeated run by the green light. Match the diagonal end to the deck below before assigning a slope. |
| 2B | 1F | 1097,497,155,60 | Inspect the red accents in the forward rooms. Keep the tapering end of the aisle clear. |
| 3A | 2F | 798,488,128,84 | Identify the short cross partitions at the tail end. Check the open central strip using the top and bottom edges independently. |
| 3B | 2F | 1042,501,102,61 | Inspect the pale triangular transition from the striped area to the light cabin. Separate it from the gold square. |
| 4A | Roof | 774,486,341,84 | Trace the two long cabin edges independently from the wing roots. Treat hull curvature as unresolved. |
| 4B | Roof | 938,450,163,59 | Compare the upper wing seam with the lettering along the crown. Neither establishes rooftop equipment. |

## Records in each crop

Published indexes at `ff8ec75` before UI filtering. [Selection rules and colors](README.md#reading-a-packet) explain what qualifies. Empty cells do not prove an area is clear.

| Task | Solid | Breakable | Windows | Hatches | Flights |
|---|---|---|---|---|---|
| 1A | W29 W52 | W98 W101 W102 | — | — | — |
| 1B | W29 W30 W47 W57 W92 | W99 W100 | — | — | — |
| 2A | — | — | — | — | — |
| 2B | W49 | W97 | — | — | — |
| 3A | W36 W39 W42 W43 W48 W61 W99 W100 W103 W104 W106 W109 W111 W112 | — | — | — | — |
| 3B | W36 W39 W50 W51 W53 W56 W101 W102 W108 W115 | — | — | — | — |
| 4A | W19 W29 W49 | — | — | — | — |
| 4B | W7 W8 W9 W19 W25 W49 | — | — | — | — |

## Return to the reviewer

Use `plane/<task>` as the key. Record the cue and competing explanation, matching record IDs, anything left flat, and a before/after check from the review view. For an edge, identify both ends and the gap to keep open. For a furnishing, include its support and surrounding clearance. Continue with the [whole-floor sweep](../MAP_DETAIL_PLAN.md#repeatable-task-for-a-small-agent) after the two starter areas.
