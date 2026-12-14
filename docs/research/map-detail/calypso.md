# Calypso Casino detail assignments

[Map context](../MAP_DETAIL_QUEUE.md#calypso) · [How to read a task](README.md) · [Shared playbook](../MAP_DETAIL_PLAN.md)

**Fitted registration.** Compare the existing fit with saved climbs. Check fragment IDs below before proposing any connected stair.

**Review view.** Follow the cyan recess on the right from 1F to 2F, then view the billiards room edge-on. Check that the table still has leg space and the cyan pattern never becomes a second staircase.

**Watch for errors.** Keep the three existing purple pieces separate. The green and magenta patterned rectangles on 1F are useful false positives for the 2F table.

## First edge check · 3A

Inspect W60 and W61 as separate angled end details. W36 runs parallel to the long blue strip. Confirm the gap between those details before proposing any linking geometry.

## Inspection areas

Run `python research/map3d/detail_packets.py calypso` from the repository root. Add `--task 1A` to prepare just the first row. Each box gives left, top, width and height in original pixels. Read the clean crop before the overlay. These rows describe the original packet. Check the [review log](../../BLUEPRINT_PROPS.md) and any second review below before changing geometry.

| Task | Floor | Box (px) | Action and check |
|---|---|---|---|
| 1A | B | 1040,210,71,50 | Compare the narrow top band with the dark parallel run directly above on 1F. Look for a matching change of level. |
| 1B | B | 950,375,53,65 | Inspect the long center island for repeated short seats versus checkerboard squares. Keep the aisle on both sides. |
| 2A | 1F | 1100,280,116,121 | Inspect the diagonal brown run, pale end bar and adjacent dark return. Separate any rake from the horizontal landing. |
| 2B | 1F | 972,392,89,75 | Compare the framed blue-centered island with the two colored rugs below. Require a visible rim before lifting it. |
| 3A | 2F | 1070,369,90,115 | Compare both bright rails around the blue pattern to 1F. Do not fill the dark strip between them. |
| 3B | 2F | 1006,389,38,54 | Check the clipped corners of the green tabletop and the inset border. Preserve the current outline and support inside it. |
| 4A | Roof | 998,310,190,230 | Trace the nested U frames independently of the dark central area. Test whether any edge really encloses an opening. |
| 4B | Roof | 1090,230,73,85 | Inspect the pale rotated forms above the frames. Keep the dark rectangular surface to their left separate. |

## Records in each crop

Published indexes at `ff8ec75` before UI filtering. [Selection rules and colors](README.md#reading-a-packet) explain what qualifies. Empty cells do not prove an area is clear.

| Task | Solid | Breakable | Windows | Hatches | Flights |
|---|---|---|---|---|---|
| 1A | W1 W17 W71 | W79 | — | — | — |
| 1B | — | — | — | — | — |
| 2A | W7 W15 W16 W27 W34 W50 W68 W76 W99 | W116 | — | — | — |
| 2B | W23 W24 W46 W47 W64 W67 W95 | — | — | H2 H6 H7 | — |
| 3A | W20 W27 W36 W60 W61 | — | — | — | F3 |
| 3B | — | — | — | — | — |
| 4A | W0 W1 W2 W3 | W4 W6 W9 W10 W12 | — | — | — |
| 4B | — | — | — | — | — |

## Published stair fragments

One row per loaded fragment at `ff8ec75`. The box encloses projected cell centers, rounded outward. A fragment can be part of a larger stair or an unrelated slope. Review the strongest fragment in each pair first, then compare overlapping boxes. Single-climb fragments require corroboration.

| ID | Levels | Box (px) | Climbs | Cell centers |
|---|---|---|---|---|
| F0 | 1F → 2F | 749,475,34,57 | 9 | 242 |
| F1 | 1F → 2F | 832,501,42,37 | 4 | 284 |
| F2 | 1F → 2F | 845,243,59,21 | 4 | 247 |
| F3 | 1F → 2F | 1126,453,11,19 | 1 | 46 |
| F4 | 2F → Roof | 996,582,15,9 | 1 | 40 |

## Return to the reviewer

Use `calypso/<task>` as the key. Record the cue and competing explanation, matching record IDs, anything left flat, and a before/after check from the review view. For an edge, identify both ends and the gap to keep open. For a furnishing, include its support and surrounding clearance. Continue with the [whole-floor sweep](../MAP_DETAIL_PLAN.md#repeatable-task-for-a-small-agent) after the two starter areas.
