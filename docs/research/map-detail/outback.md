# Outback detail assignments

[Map context](../MAP_DETAIL_QUEUE.md#outback) · [How to read a task](README.md) · [Shared playbook](../MAP_DETAIL_PLAN.md)

**Fitted registration (2026-12-14).** See the [saved-round review](../REPLAY_SCENES.md) for three elevation bands, the exterior rail hypothesis and five published 1F–2F flights. Require repeated traversals near both landings. Review the fragments near (537,293), (572,252), (882,594), (933,215) and (1012,257).

**Review view.** Stand at the interior elbow and look across the dark lower bay with both sheets aligned. Check that the far end stays open and that the 1F vehicle does not repeat on 2F.

**Watch for errors.** The roof band includes exterior ascents. No connected roof flight has been established. The old packet IDs below predate the refit. Regenerate the packet before using a span number.

## First edge check · 2A

Recheck the gap near x940–957 and its short side separately from the rail at y251. The original packet used W14, W15 and W67.

## Inspection areas

Run `python research/map3d/detail_packets.py outback` from the repository root. Add `--task 1A` to prepare just the first row. Each box gives left, top, width and height in original pixels. Read the clean crop before the overlay. These rows describe the original packet. Check the [review log](../../BLUEPRINT_PROPS.md) and any second review below before changing geometry.

| Task | Floor | Box (px) | Action and check |
|---|---|---|---|
| 1A | 1F | 723,365,103,99 | Trace the clipped inner corner and the gap into the narrow passage. Separate that lip from the yard boundary. |
| 1B | 1F | 848,334,94,114 | Inspect the pale object on a darker top and the narrow repeated units to its right. Keep the aisle clear. |
| 2A | 2F | 847,491,186,93 | Trace the boundary between the lower dark area and red upper room. Test the two short side returns separately. |
| 2B | 2F | 766,303,80,113 | Trace the two round insets and compare the paired marks around each. Exclude the stripe overlay. |
| 3A | Roof | 974,239,135,196 | Inspect the bright three-sided outline on the rust wing. Keep its missing left side open. |
| 3B | Roof | 561,292,118,110 | Separate the six-cap case, adjacent smaller case and connecting elbow. Keep the lower shadow flat. |

## Records in each crop

Published indexes at `ff8ec75` before UI filtering. [Selection rules and colors](README.md#reading-a-packet) explain what qualifies. Empty cells do not prove an area is clear.

| Task | Solid | Breakable | Windows | Hatches | Flights |
|---|---|---|---|---|---|
| 1A | W1 W38 W53 W81 W86 | W88 W94 | — | — | — |
| 1B | W30 W31 W32 W64 W72 | W92 W107 W114 | — | H0 H2 H3 | — |
| 2A | W14 W15 W40 W62 W66 W67 | W74 W77 | V4 V11 | — | — |
| 2B | W6 W24 W34 W61 W68 W69 | W71 W81 | V2 | — | — |
| 3A | — | — | — | — | — |
| 3B | — | — | — | — | — |

## Return to the reviewer

Use `outback/<task>` as the key. Record the cue and competing explanation, matching record IDs, anything left flat, and a before/after check from the review view. For an edge, identify both ends and the gap to keep open. For a furnishing, include its support and surrounding clearance. Continue with the [whole-floor sweep](../MAP_DETAIL_PLAN.md#repeatable-task-for-a-small-agent) after the two starter areas.
