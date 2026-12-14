# Chalet detail assignments

[Map context](../MAP_DETAIL_QUEUE.md#chalet) · [How to read a task](README.md) · [Shared playbook](../MAP_DETAIL_PLAN.md)

**Fitted registration.** Compare the existing fit with saved climbs. Check fragment IDs below before proposing any connected stair.

**Review view.** View the basement landing from the final step and the 2F right recess from outside. Compare the reported slanted edge to the turn in the track without moving the entire plan.

**Watch for errors.** The large blue patches under the basement vehicle and roof units are negative examples for solid footprints.

## First edge check · 2A

W50 follows the right side of the band. Check its meeting with W23 at the foot. Keep W42 beyond the turn unchanged in any local trial.

## Inspection areas

Run `python research/map3d/detail_packets.py chalet` from the repository root. Add `--task 1A` to prepare just the first row. Each box gives left, top, width and height in original pixels. Read the clean crop before the overlay. These rows describe the original packet. Check the [review log](../../BLUEPRINT_PROPS.md) and any second review below before changing geometry.

| Task | Floor | Box (px) | Action and check |
|---|---|---|---|
| 1A | B | 824,306,110,155 | Check the dark striped run, thin divider and pale landing against the next floor. Avoid widening the stairs into the light corridor. |
| 1B | B | 850,110,121,96 | Isolate the vehicle-like outline and preserve its angle. Exclude the larger blue-gray surrounding patch. |
| 2A | 1F | 808,280,110,140 | Check the striped turn beside the central block and follow the short top return to the red strip. |
| 2B | 1F | 928,420,110,90 | Test the bright long central top against the small repeated side rectangles. Keep the perimeter seats separate. |
| 3A | 2F | 976,498,119,172 | Check the narrow right-hand notch and the clipped return. Expand to find the reported slanted wall. Do not assume this orthogonal notch is that wall. |
| 3B | 2F | 919,391,125,112 | Trace the rotated pale cluster as several parts. Preserve narrow separations and the adjacent dark strip. |
| 4A | Roof | 1010,313,150,257 | Inspect the projecting snowy edge and its short east return. Compare with the balcony below before calling the lip a parapet. |
| 4B | Roof | 955,47,143,128 | Check the two pairs of light roof insets. Use flush panels unless a distinct vertical face is visible. |

## Records in each crop

Published indexes at `ff8ec75` before UI filtering. [Selection rules and colors](README.md#reading-a-packet) explain what qualifies. Empty cells do not prove an area is clear.

| Task | Solid | Breakable | Windows | Hatches | Flights |
|---|---|---|---|---|---|
| 1A | W9 W10 W21 W29 W37 W41 W42 W47 | W60 | — | H1 | F3 |
| 1B | W13 W54 | — | — | — | — |
| 2A | W23 W24 W29 W42 W50 W63 | W91 | V0 V3 | H5 | F3 |
| 2B | W19 W20 W53 W54 W55 W106 W107 W108 | — | — | — | F5 |
| 3A | W20 W21 W22 W27 W33 W35 W40 | W56 W68 W71 W73 W78 W86 | V10 | H0 H1 | — |
| 3B | W54 W81 W82 | — | — | — | — |
| 4A | — | — | — | — | — |
| 4B | — | — | — | — | — |

## Published stair fragments

One row per loaded fragment at `ff8ec75`. The box encloses projected cell centers, rounded outward. A fragment can be part of a larger stair or an unrelated slope. Review the strongest fragment in each pair first, then compare overlapping boxes. Single-climb fragments require corroboration.

| ID | Levels | Box (px) | Climbs | Cell centers |
|---|---|---|---|---|
| F0 | B → 1F | 561,526,79,75 | 13 | 306 |
| F1 | B → 1F | 720,766,115,84 | 22 | 358 |
| F2 | B → 1F | 808,624,18,38 | 1 | 43 |
| F3 | B → 1F | 842,322,53,133 | 12 | 301 |
| F4 | B → 1F | 948,590,26,21 | 1 | 26 |
| F5 | B → 1F | 978,496,34,38 | 1 | 42 |
| F6 | B → 1F | 1115,320,112,86 | 10 | 279 |
| F7 | 1F → 2F | 561,526,96,75 | 15 | 323 |
| F8 | 1F → 2F | 617,849,71,30 | 5 | 81 |
| F9 | 1F → 2F | 817,809,124,62 | 12 | 308 |
| F10 | 1F → 2F | 847,34,124,82 | 17 | 373 |
| F11 | 1F → 2F | 981,835,38,30 | 4 | 48 |
| F12 | 1F → 2F | 1116,274,38,63 | 4 | 101 |

## Second review (2026-12-13)

Sheet 2B now has a tabletop and six low seats. Eight W records inside the table group were print highlights. Check that the nearby longer walls remain when Blueprint props is off. See [checks and limits](../../BLUEPRINT_PROPS.md).

## Return to the reviewer

Use `chalet/<task>` as the key. Record the cue and competing explanation, matching record IDs, anything left flat, and a before/after check from the review view. For an edge, identify both ends and the gap to keep open. For a furnishing, include its support and surrounding clearance. Continue with the [whole-floor sweep](../MAP_DETAIL_PLAN.md#repeatable-task-for-a-small-agent) after the two starter areas.
