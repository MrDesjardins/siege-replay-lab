# Emerald Plains detail assignments

[Map context](../MAP_DETAIL_QUEUE.md#emeraldplains) · [How to read a task](README.md) · [Shared playbook](../MAP_DETAIL_PLAN.md)

**Unregistered registration.** Work in original pixels and standalone views. Defer replay placement and connected stairs until a verified fit is available.

**Review view.** Compare the two outer blue-gray runs with the long dark opening on the level above. Check left and right halves independently from the center divider.

**Watch for errors.** Mirrored artwork does not prove mirrored landings. Preserve the opening between the right-hand seat pairs even if using instances.

## First edge check · 2A

W13 and W6 bound the dark bay. Compare their endpoints to W52 and W69. Keep the two long spans independent until the level on each side is known.

## Inspection areas

Run `python research/map3d/detail_packets.py emeraldplains` from the repository root. Add `--task 1A` to prepare just the first row. Each box gives left, top, width and height in original pixels. Read the clean crop before the overlay. These rows describe the original packet. Check the [review log](../../BLUEPRINT_PROPS.md) and any second review below before changing geometry.

| Task | Floor | Box (px) | Action and check |
|---|---|---|---|
| 1A | 1F | 576,100,351,176 | Identify whether the parallel pale bands end at the dark center strip. Record separate widths on each side. |
| 1B | 1F | 955,355,182,134 | Trace the two rows of red-ended shapes within the green inset. Treat the inset as floor unless supported separately. |
| 2A | 2F | 646,286,276,141 | Inspect the long dark bay directly under the rectangular top. Compare its front and back edges to the paired runs below. |
| 2B | 2F | 714,180,179,115 | Check the dark island, its internal pale strip and three lights. Model the island without the light glow. |
| 3A | Roof | 633,236,313,203 | Trace the frame and cross members within the central recess. Preserve the three intervening dark bands. |
| 3B | Roof | 725,184,144,77 | Separate the six small circular caps from their common base. Use texture detail at distance. |

## Records in each crop

Published indexes at `ff8ec75` before UI filtering. [Selection rules and colors](README.md#reading-a-packet) explain what qualifies. Empty cells do not prove an area is clear.

| Task | Solid | Breakable | Windows | Hatches | Flights |
|---|---|---|---|---|---|
| 1A | W1 W2 W3 W13 W17 W19 W34 W40 W47 W53 W57 W58 W59 W62 W72 | W109 W115 W116 | V7 V9 V11 V12 | — | — |
| 1B | — | — | — | — | — |
| 2A | W6 W13 W51 W52 W69 | W107 W112 | — | H3 H6 | — |
| 2B | — | W101 | — | H9 | — |
| 3A | — | — | — | — | — |
| 3B | — | — | — | — | — |

## Return to the reviewer

Use `emeraldplains/<task>` as the key. Record the cue and competing explanation, matching record IDs, anything left flat, and a before/after check from the review view. For an edge, identify both ends and the gap to keep open. For a furnishing, include its support and surrounding clearance. Continue with the [whole-floor sweep](../MAP_DETAIL_PLAN.md#repeatable-task-for-a-small-agent) after the two starter areas.
