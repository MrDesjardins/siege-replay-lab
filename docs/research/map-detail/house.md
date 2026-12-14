# House detail assignments

[Map context](../MAP_DETAIL_QUEUE.md#house) · [How to read a task](README.md) · [Shared playbook](../MAP_DETAIL_PLAN.md)

**Unregistered registration.** Work in original pixels and standalone views. Defer replay placement and connected stairs until a verified fit is available.

**Review view.** Inspect the left bay staircase through three levels. Look back toward the basement garage from the lower landing to check the angled vehicle clearance.

**Watch for errors.** Reject the diagonal red hatching as step marks. A dark staircase-shaped L may be a cabinet unless confirmed across floors.

## First edge check · 2A

Inspect W4 above the paired runs. It continues east to x887. Restrict any trial to the width actually supported by the stair outline. Leave the separate W8 and W9 edge below untouched.

## Inspection areas

Run `python research/map3d/detail_packets.py house` from the repository root. Add `--task 1A` to prepare just the first row. Each box gives left, top, width and height in original pixels. Read the clean crop before the overlay. These rows describe the original packet. Check the [review log](../../BLUEPRINT_PROPS.md) and any second review below before changing geometry.

| Task | Floor | Box (px) | Action and check |
|---|---|---|---|
| 1A | B | 604,374,122,109 | Compare the dark L and parallel strips in the left projection with the run directly above. Keep the corner opening clear. |
| 1B | B | 899,253,88,125 | Fit the angled vehicle-like body and short front section independently. Exclude the surrounding reflection. |
| 2A | 1F | 586,380,135,114 | Distinguish the two bands across the dark left projection. Align each end with B and 2F. |
| 2B | 1F | 844,538,62,113 | Compare the two pale square elements on the gray floor. Preserve the space between them. |
| 3A | 2F | 820,236,162,114 | Check the dark bent strip, its rounded corner and narrower return. Avoid shortening the horizontal dotted edge. |
| 3B | 2F | 858,524,124,128 | Trace the skewed pale object and the horizontal piece below it as separate groups. |
| 4A | Roof | 738,399,239,120 | Pick the endpoints of the central ridge and the four descending seams. Review the seams as roof topology only. |
| 4B | Roof | 930,234,67,62 | Inspect the small twin circular protrusions at the junction. Keep the shadow separate. |

## Records in each crop

Published indexes at `ff8ec75` before UI filtering. [Selection rules and colors](README.md#reading-a-packet) explain what qualifies. Empty cells do not prove an area is clear.

| Task | Solid | Breakable | Windows | Hatches | Flights |
|---|---|---|---|---|---|
| 1A | W6 W7 W8 W12 W13 W30 W31 | W52 W61 W65 | V0 | — | — |
| 1B | W9 | — | — | — | — |
| 2A | W3 W4 W8 W9 W30 W38 W50 W51 W53 | — | — | — | — |
| 2B | — | — | — | — | — |
| 3A | W38 W50 | W58 W60 W61 W75 W77 W78 | — | H1 | — |
| 3B | W54 | — | — | — | — |
| 4A | — | W11 W15 | — | — | — |
| 4B | — | — | — | — | — |

## Return to the reviewer

Use `house/<task>` as the key. Record the cue and competing explanation, matching record IDs, anything left flat, and a before/after check from the review view. For an edge, identify both ends and the gap to keep open. For a furnishing, include its support and surrounding clearance. Continue with the [whole-floor sweep](../MAP_DETAIL_PLAN.md#repeatable-task-for-a-small-agent) after the two starter areas.
