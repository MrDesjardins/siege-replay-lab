# Favela detail assignments

[Map context](../MAP_DETAIL_QUEUE.md#favela) · [How to read a task](README.md) · [Shared playbook](../MAP_DETAIL_PLAN.md)

**Unregistered registration.** Work in original pixels and standalone views. Defer replay placement and connected stairs until a verified fit is available.

**Review view.** Alternate 2F and 3F while keeping the same crop. The lower room details should not appear twice when the levels are stacked.

**Watch for errors.** The basement is a small isolated island. Reject background detections even when the same roof appears on several sheets.

## First edge check · 4A

W29, W63 and W64 enclose three sides of the square. Only part of W11 forms the remaining edge. Preserve the portion of W11 west of x994 in any opening study.

## Inspection areas

Run `python research/map3d/detail_packets.py favela` from the repository root. Add `--task 1A` to prepare just the first row. Each box gives left, top, width and height in original pixels. Read the clean crop before the overlay. These rows describe the original packet. Check the [review log](../../BLUEPRINT_PROPS.md) and any second review below before changing geometry.

| Task | Floor | Box (px) | Action and check |
|---|---|---|---|
| 1A | B | 620,580,260,112 | Count the interruptions along the lower white edge. Keep the short center segment separate from its neighbors. |
| 1B | B | 681,529,143,109 | Test the illuminated group for raised modules versus a single patterned patch. Exclude the glow. |
| 2A | 1F | 585,310,171,200 | Inspect the short diagonal between the two vertical dotted runs. Keep the bend independent of the bright floor boundary. |
| 2B | 1F | 762,306,112,105 | Check the rotated rounded rectangle with a dark inset. Trace the rim only if it closes. |
| 3A | 2F | 919,407,102,227 | Compare the long narrow right passage and the lower diagonal threshold with 3F. Check the hatch before assigning a landing. |
| 3B | 2F | 693,507,112,123 | Trace the skewed pale top and the smaller adjacent form. Match the same pixels on 3F to avoid duplication. |
| 4A | 3F | 945,71,127,114 | Inspect all four sides of the dark square and compare the interrupted outline below. Do not cut through both slabs. |
| 4B | 3F | 840,82,102,100 | Check the pale block touching the left wall of the added room. Preserve its offset from the square. |
| 5A | Roof | 662,40,216,225 | Compare corrugated runs at the upper step. Separate the roof overlap from any short guard. |
| 5B | Roof | 645,285,154,157 | Fit the blue round tank to its rim. Exclude the dark lower-right shadow and check the gap to the small white unit. |

## Records in each crop

Published indexes at `ff8ec75` before UI filtering. [Selection rules and colors](README.md#reading-a-packet) explain what qualifies. Empty cells do not prove an area is clear.

| Task | Solid | Breakable | Windows | Hatches | Flights |
|---|---|---|---|---|---|
| 1A | W1 W2 W3 W4 W5 | — | — | — | — |
| 1B | — | — | — | — | — |
| 2A | W16 W69 | W59 | — | H1 | — |
| 2B | — | — | — | — | — |
| 3A | W16 W18 W25 W26 W27 W30 W37 W45 W46 W55 W56 W57 | W69 W78 W83 W85 | V4 | — | — |
| 3B | — | — | — | — | — |
| 4A | W11 W29 W63 W64 | W76 | — | — | — |
| 4B | W2 W11 W36 | — | — | — | — |
| 5A | — | — | — | — | — |
| 5B | — | — | — | — | — |

## Return to the reviewer

Use `favela/<task>` as the key. Record the cue and competing explanation, matching record IDs, anything left flat, and a before/after check from the review view. For an edge, identify both ends and the gap to keep open. For a furnishing, include its support and surrounding clearance. Continue with the [whole-floor sweep](../MAP_DETAIL_PLAN.md#repeatable-task-for-a-small-agent) after the two starter areas.
