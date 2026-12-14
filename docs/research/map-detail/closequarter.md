# Close Quarter detail assignments

[Map context](../MAP_DETAIL_QUEUE.md#closequarter) · [How to read a task](README.md) · [Shared playbook](../MAP_DETAIL_PLAN.md)

**Unregistered registration.** Work in original pixels and standalone views. Defer replay placement and connected stairs until a verified fit is available.

**Review view.** Compare the center vehicle lane looking straight down on both sheets, then from the west bay. A vehicle visible through 2F should occur once and have space above it.

**Watch for errors.** Inventory off-building detections separately. Use the identical yard objects in both prints as controls for background leakage.

## First edge check · 2A

W433 and W455 lie near x882 but leave an interval around y388-462. Check the gap against the visible lower vehicle. Do not merge collinear pieces through that gap.

## Inspection areas

Run `python research/map3d/detail_packets.py closequarter` from the repository root. Add `--task 1A` to prepare just the first row. Each box gives left, top, width and height in original pixels. Read the clean crop before the overlay. These rows describe the original packet. Check the [review log](../../BLUEPRINT_PROPS.md) and any second review below before changing geometry.

| Task | Floor | Box (px) | Action and check |
|---|---|---|---|
| 1A | 1F | 620,365,143,149 | Compare the green slats and inset corner at the top of the west bay. Locate their endpoints on both floors. |
| 1B | 1F | 895,327,109,177 | Separate the red module from the two pale ones below. Test the painted stall divisions as a negative case. |
| 2A | 2F | 740,296,165,230 | Walk the entire edge around the tan vehicle visible below. Mark the two open passage ends before proposing side guards. |
| 2B | 2F | 570,93,187,115 | Inspect dark red benches and two skewed light tops. Check for continuous floor coloring below both. |

## Records in each crop

Published indexes at `ff8ec75` before UI filtering. [Selection rules and colors](README.md#reading-a-packet) explain what qualifies. Empty cells do not prove an area is clear.

| Task | Solid | Breakable | Windows | Hatches | Flights |
|---|---|---|---|---|---|
| 1A | W78 W79 W90 W91 W92 W139 W265 W338 W376 W427 | — | V0 V1 | — | — |
| 1B | W69 W70 W71 W349 W364 W438 W481 | — | V4 V8 | H0 | — |
| 2A | W75 W142 W176 W178 W186 W369 W388 W390 W402 W433 W455 W458 W512 | W595 W615 W620 W625 W626 W627 W639 W641 W707 W709 W712 W713 W718 W719 | — | H6 H7 H10 H13 | — |
| 2B | W88 W124 W125 W243 W318 W387 W438 W459 W549 W576 W577 W578 | W607 W614 | — | — | — |

## Return to the reviewer

Use `closequarter/<task>` as the key. Record the cue and competing explanation, matching record IDs, anything left flat, and a before/after check from the review view. For an edge, identify both ends and the gap to keep open. For a furnishing, include its support and surrounding clearance. Continue with the [whole-floor sweep](../MAP_DETAIL_PLAN.md#repeatable-task-for-a-small-agent) after the two starter areas.
