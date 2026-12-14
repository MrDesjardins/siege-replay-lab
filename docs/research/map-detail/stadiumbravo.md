# Stadium Bravo detail assignments

[Map context](../MAP_DETAIL_QUEUE.md#stadiumbravo) · [How to read a task](README.md) · [Shared playbook](../MAP_DETAIL_PLAN.md)

**Unregistered registration.** Work in original pixels and standalone views. Defer replay placement and connected stairs until a verified fit is available.

**Review view.** Look along the strip between the two curved basement tips, then down from the upper crosswalk. Compare the central logo to the roof print to separate paint from raised edges.

**Watch for errors.** Keep the two green-blue stair-like strips separate. Their location on opposite sides of the center matters more than their similar coloring.

## First edge check · 4A

Inspect W15 and W16 around y560 as tiny fragments at the opposing tips. Preserve the space between them. Do not connect the long runs W9 and W10 across this opening.

## Inspection areas

Run `python research/map3d/detail_packets.py stadiumbravo` from the repository root. Add `--task 4A` to prepare just the first row. Each box gives left, top, width and height in original pixels. Read the clean crop before the overlay. These rows describe the original packet. Check the [review log](../../BLUEPRINT_PROPS.md) and any second review below before changing geometry.

| Task | Floor | Box (px) | Action and check |
|---|---|---|---|
| 4A | B | 924,520,137,72 | Fit each rounded end separately. Record the open distance between their inner tips and leave the passage open. |
| 4B | B | 892,590,208,47 | Check the row of repeated narrow divisions under the red glow against the emblem. Avoid filling the long inset with posts. |
| 2A | 1F | 821,467,108,80 | Check the left-side band, short wall and return. Compare with the west run on 2F before considering steps. |
| 2B | 1F | 911,483,65,61 | Inspect the yellow octagonal inset and surrounding frame. Leave both adjacent narrow exits clear. |
| 3A | 2F | 996,588,76,75 | Follow the paired blue runs and thin center divider. Compare the head of each run against the floor below. |
| 3B | 2F | 1003,370,57,80 | Trace the paired green units at the upper right. Check separate ends rather than filling the whole bay. |
| 1A | Roof | 899,461,124,136 | Compare the circular center and broken square corners with the basement. Keep painted shapes out of structural profiles. |
| 1B | Roof | 1031,553,82,78 | Check the pale parallel forms and small blue square against the long truss shadow. Reject the shadow as a solid. |

## Records in each crop

Published indexes at `ff8ec75` before UI filtering. [Selection rules and colors](README.md#reading-a-packet) explain what qualifies. Empty cells do not prove an area is clear.

| Task | Solid | Breakable | Windows | Hatches | Flights |
|---|---|---|---|---|---|
| 4A | W9 W10 W15 W16 W19 W20 W21 W22 W31 W38 W42 | — | V1 | — | — |
| 4B | W2 W39 W43 | — | — | — | — |
| 2A | W9 W10 W15 W18 W28 W41 W49 W52 W57 | W67 W69 W75 | — | H0 H1 H3 H7 | — |
| 2B | W15 W28 W31 W48 W52 W57 | W69 | — | H0 | — |
| 3A | W1 W10 W18 W26 W41 W44 W51 | — | V2 | — | — |
| 3B | W3 W4 W53 W57 | — | V1 | — | — |
| 1A | W0 W1 W2 W3 W4 W6 W8 W11 W13 W14 W15 W18 W19 W20 W21 W22 | — | — | — | — |
| 1B | — | — | — | — | — |

## Return to the reviewer

Use `stadiumbravo/<task>` as the key. Record the cue and competing explanation, matching record IDs, anything left flat, and a before/after check from the review view. For an edge, identify both ends and the gap to keep open. For a furnishing, include its support and surrounding clearance. Continue with the [whole-floor sweep](../MAP_DETAIL_PLAN.md#repeatable-task-for-a-small-agent) after the two starter areas.
