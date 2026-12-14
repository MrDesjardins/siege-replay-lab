# Skyscraper detail assignments

[Map context](../MAP_DETAIL_QUEUE.md#skyscraper) · [How to read a task](README.md) · [Shared playbook](../MAP_DETAIL_PLAN.md)

**Unregistered registration.** Work in original pixels and standalone views. Defer replay placement and connected stairs until a verified fit is available.

**Review view.** Look along the center passage from the left block to the right. Check the rectangular opening in both directions and verify the two remote upper squares stay detached.

**Watch for errors.** Separate the rooftop courtyard, covered paths and helipad from the occupied footprint. Repeated tile seams cannot establish fence posts.

## First edge check · 2A

W113 extends from y340 to y704. Inspect only the part next to the dark rectangle between W37 and W75. Protect both exterior continuations and check the gap at the lower end.

## Inspection areas

Run `python research/map3d/detail_packets.py skyscraper` from the repository root. Add `--task 1A` to prepare just the first row. Each box gives left, top, width and height in original pixels. Read the clean crop before the overlay. These rows describe the original packet. Check the [review log](../../BLUEPRINT_PROPS.md) and any second review below before changing geometry.

| Task | Floor | Box (px) | Action and check |
|---|---|---|---|
| 1A | 1F | 760,523,112,108 | Compare the repeated band at the narrow lower threshold with the returns on 2F. Check that the opening is free of posts. |
| 1B | 1F | 930,437,115,99 | Trace the framed red island in the central bay. Leave the bright outer rim on the correct side. |
| 2A | 2F | 925,433,119,147 | Follow all four sides of the dark central rectangle. Check the narrow strip on the left against the lower passage. |
| 2B | 2F | 597,392,123,139 | Isolate the angled pale group from the two lower white and blue insets in the purple room. Avoid a single merged volume. |
| 3A | Roof | 749,199,348,165 | Trace the covered passage, bend and exposed court in separate outlines. Mark unresolved roof heights at the joints. |
| 3B | Roof | 1113,397,181,177 | Inspect the four triangular roof facets meeting at the apex. Keep seams out of the wall layer. |

## Records in each crop

Published indexes at `ff8ec75` before UI filtering. [Selection rules and colors](README.md#reading-a-packet) explain what qualifies. Empty cells do not prove an area is clear.

| Task | Solid | Breakable | Windows | Hatches | Flights |
|---|---|---|---|---|---|
| 1A | W58 W67 W137 | W178 W184 W201 W252 W263 | — | — | — |
| 1B | W53 W54 W71 W118 W121 W122 | W195 W209 W211 W212 W251 W275 | V4 V10 | — | — |
| 2A | W37 W62 W66 W75 W113 | W180 W193 W202 | — | — | — |
| 2B | W54 W76 W89 W100 W101 W120 W145 W151 W158 W159 | W189 W190 | V7 | — | — |
| 3A | — | — | — | — | — |
| 3B | — | — | — | — | — |

## Return to the reviewer

Use `skyscraper/<task>` as the key. Record the cue and competing explanation, matching record IDs, anything left flat, and a before/after check from the review view. For an edge, identify both ends and the gap to keep open. For a furnishing, include its support and surrounding clearance. Continue with the [whole-floor sweep](../MAP_DETAIL_PLAN.md#repeatable-task-for-a-small-agent) after the two starter areas.
