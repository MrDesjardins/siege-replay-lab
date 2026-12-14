# Yacht detail assignments

[Map context](../MAP_DETAIL_QUEUE.md#yacht) · [How to read a task](README.md) · [Shared playbook](../MAP_DETAIL_PLAN.md)

**Unregistered registration.** Work in original pixels and standalone views. Defer replay placement and connected stairs until a verified fit is available.

**Review view.** Look lengthwise down each deck toward the rounded right end. Compare each successive deck width independently and inspect the lower boarding breaks from outside.

**Watch for errors.** Do not copy a rounded guard from one deck to the next. The unprinted black hull area and surrounding ice are negative controls.

## First edge check · 4A

Follow W5, W31, W19, W28 and W8 around the rounded tip. Check each joint separately. Preserve the offsets to W1 and W2 where the deck widens.

## Inspection areas

Run `python research/map3d/detail_packets.py yacht` from the repository root. Add `--task 1A` to prepare just the first row. Each box gives left, top, width and height in original pixels. Read the clean crop before the overlay. These rows describe the original packet. Check the [review log](../../BLUEPRINT_PROPS.md) and any second review below before changing geometry.

| Task | Floor | Box (px) | Action and check |
|---|---|---|---|
| 1A | B | 729,401,124,85 | Inspect the short upper band and change of width near the bright room. Keep both ends of the narrow run open. |
| 1B | B | 653,443,102,97 | Check the two long modules in the red area. Reject the larger red patch and preserve the gap. |
| 2A | 1F | 666,420,95,126 | Inspect the narrow strip along the side of the curved room. Match its upper end to the deck above. |
| 2B | 1F | 778,422,117,113 | Trace the long light island and short perpendicular form in the blue room. Keep the thin central aisle. |
| 3A | 2F | 1020,414,96,130 | Check the straight-to-curved transition, gold markers and blue recess. Split the lip around openings. |
| 3B | 2F | 908,437,83,75 | Inspect the short dark oblong and small offset form separately from the red wash. |
| 4A | 3F | 1018,414,77,137 | Compare the short flat sections and curved end with 2F. Mark the gaps independently from the outer hull. |
| 4B | 3F | 841,418,70,116 | Trace the two short pale bars against their darker support. Keep the nearby gold square uncovered. |
| 5A | Roof | 955,407,211,160 | Follow the outer white curve, inner arc and breaks near the side channels. Distinguish a lip from the hull silhouette. |
| 5B | Roof | 877,426,157,100 | Isolate the recessed gray center from the surrounding white U and the two small protrusions to the left. |

## Records in each crop

Published indexes at `ff8ec75` before UI filtering. [Selection rules and colors](README.md#reading-a-packet) explain what qualifies. Empty cells do not prove an area is clear.

| Task | Solid | Breakable | Windows | Hatches | Flights |
|---|---|---|---|---|---|
| 1A | W0 W1 W2 W10 W15 W16 W17 W18 W20 W28 W30 W31 W40 | W35 W36 W38 | — | — | — |
| 1B | W3 W6 W7 W15 W25 W32 | W34 W35 W37 W38 | — | — | — |
| 2A | W4 W7 W17 W20 W29 W31 W32 W33 W34 W35 W41 W42 W43 W48 W50 W56 W57 W74 | W78 | — | — | — |
| 2B | W8 W12 W13 W24 W25 W26 W27 W30 W44 W45 W53 W54 W55 | W61 W62 W67 W71 W77 | — | — | — |
| 3A | W5 W8 W9 W12 W14 W15 W28 W29 W31 W34 W41 W56 W57 | W46 W47 W49 W50 W51 W55 | — | — | — |
| 3B | W40 W42 W45 W59 | W48 W54 W61 | — | — | — |
| 4A | W1 W2 W5 W8 W19 W28 W31 | — | — | — | — |
| 4B | W7 W9 | W22 W23 W27 | — | — | — |
| 5A | W0 W1 W2 W3 W4 W5 W6 W7 W8 W9 W10 W11 W14 | — | — | — | — |
| 5B | W0 W2 W12 | — | — | — | — |

## Return to the reviewer

Use `yacht/<task>` as the key. Record the cue and competing explanation, matching record IDs, anything left flat, and a before/after check from the review view. For an edge, identify both ends and the gap to keep open. For a furnishing, include its support and surrounding clearance. Continue with the [whole-floor sweep](../MAP_DETAIL_PLAN.md#repeatable-task-for-a-small-agent) after the two starter areas.
