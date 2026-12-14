# Nighthaven Labs detail assignments

[Map context](../MAP_DETAIL_QUEUE.md#nighthaven) · [How to read a task](README.md) · [Shared playbook](../MAP_DETAIL_PLAN.md)

**Fitted registration.** Compare the existing fit with saved climbs. Check fragment IDs below before proposing any connected stair.

**Review view.** Look from the lower central cluster toward the upper right wing on each floor. The narrow parallel lines should stop at their actual landings and avoid the adjacent icon boxes.

**Watch for errors.** Treat every overlaid question mark as missing image information. A similar neighboring object is insufficient to fill the obscured area.

## First edge check · 2A

Compare W16 to W28 at y305. Leave their intervening gap clear. W9 crosses the other side of the run, so examine it independently of both shorter pieces.

## Inspection areas

Run `python research/map3d/detail_packets.py nighthaven` from the repository root. Add `--task 1A` to prepare just the first row. Each box gives left, top, width and height in original pixels. Read the clean crop before the overlay. These rows describe the original packet. Check the [review log](../../BLUEPRINT_PROPS.md) and any second review below before changing geometry.

| Task | Floor | Box (px) | Action and check |
|---|---|---|---|
| 1A | B | 870,413,93,42 | Compare the paired narrow edges along the top passage to the abrupt left turn. Check the wall gap at each end. |
| 1B | B | 944,459,70,82 | Separate the bright cyan repeated blue forms from the dark strip between them. Preserve their gap to the right wall. |
| 2A | 1F | 948,268,119,74 | Count repeated stripes in the upper wing and trace the slant between the two landings. Check both ends on 2F. |
| 2B | 1F | 888,421,89,76 | Separate the pale oval inset and three green blocks at left. Avoid merging the red floor wash. |
| 3A | 2F | 952,252,124,74 | Check how the slanted run ends at the tall red room. Match the upper edge to 1F before drawing any rail. |
| 3B | 2F | 1019,320,48,99 | Inspect the narrow repeated cluster within the red strip. Test the module width against both side gaps. |
| 4A | Roof | 948,441,134,114 | Follow the diagonal-to-vertical frame junction. Preserve both open triangles and keep framing independent of the deck. |
| 4B | Roof | 829,423,58,58 | Inspect the small skewed white case and its offset shadow. Exclude the nearby triangular planting border. |

## Records in each crop

Published indexes at `ff8ec75` before UI filtering. [Selection rules and colors](README.md#reading-a-packet) explain what qualifies. Empty cells do not prove an area is clear.

| Task | Solid | Breakable | Windows | Hatches | Flights |
|---|---|---|---|---|---|
| 1A | W0 W11 W23 W41 | W35 W36 W40 | — | H1 H2 | F0 |
| 1B | W7 W13 W14 W18 W22 W24 W25 W42 | W36 | V0 | — | — |
| 2A | W8 W9 W16 W22 W27 W28 W33 W35 W39 W56 | W66 | — | H1 | — |
| 2B | W4 W15 W20 W21 W25 W26 W34 W46 W52 | W63 W67 W69 W80 | — | H2 | — |
| 3A | W8 W28 W30 | W50 W63 | — | H0 | — |
| 3B | W22 W29 W42 | W49 W52 | — | — | — |
| 4A | W5 W6 W7 W8 W9 W10 W18 W19 W20 W21 W28 W30 W33 W47 W48 W49 W50 W51 W52 W66 W77 | — | — | — | — |
| 4B | W38 | — | — | — | — |

## Published stair fragments

One row per loaded fragment at `ff8ec75`. The box encloses projected cell centers, rounded outward. A fragment can be part of a larger stair or an unrelated slope. Review the strongest fragment in each pair first, then compare overlapping boxes. Single-climb fragments require corroboration.

| ID | Levels | Box (px) | Climbs | Cell centers |
|---|---|---|---|---|
| F0 | B → 1F | 868,401,38,17 | 2 | 170 |
| F1 | B → 1F | 1029,481,29,31 | 5 | 302 |
| F2 | 1F → 2F | 735,524,24,11 | 1 | 76 |
| F3 | 1F → 2F | 814,518,27,42 | 7 | 302 |
| F4 | 1F → 2F | 869,387,40,15 | 3 | 190 |
| F5 | 1F → 2F | 1024,517,41,17 | 12 | 238 |
| F6 | 1F → 2F | 1034,482,6,11 | 2 | 32 |

## Second review (2026-12-13)

The viewer masks eleven spans and a hatch from the printed Roof key. The proposed 3B fixture had two near-slab samples inside it and stays flat. See [checks and limits](../../BLUEPRINT_PROPS.md).

## Return to the reviewer

Use `nighthaven/<task>` as the key. Record the cue and competing explanation, matching record IDs, anything left flat, and a before/after check from the review view. For an edge, identify both ends and the gap to keep open. For a furnishing, include its support and surrounding clearance. Continue with the [whole-floor sweep](../MAP_DETAIL_PLAN.md#repeatable-task-for-a-small-agent) after the two starter areas.
