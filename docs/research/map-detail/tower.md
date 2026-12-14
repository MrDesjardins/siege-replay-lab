# Tower detail assignments

[Map context](../MAP_DETAIL_QUEUE.md#tower) · [How to read a task](README.md) · [Shared playbook](../MAP_DETAIL_PLAN.md)

**Unregistered registration.** Work in original pixels and standalone views. Defer replay placement and connected stairs until a verified fit is available.

**Review view.** Move the camera tangentially along the upper arc, then look along the center strip toward the opposite end. Chords should meet at corners and leave each entry clear.

**Watch for errors.** The two light pools at left on 2F are a deliberate negative test. Their bright circular edges can be stronger than the actual furniture.

## First edge check · 3A

Compare W60 on the left with W43 on the right. The extents differ. Keep the gap between W24 and W20 at the bottom and avoid mirroring either side without checking the print.

## Inspection areas

Run `python research/map3d/detail_packets.py tower` from the repository root. Add `--task 2A` to prepare just the first row. Each box gives left, top, width and height in original pixels. Read the clean crop before the overlay. These rows describe the original packet. Check the [review log](../../BLUEPRINT_PROPS.md) and any second review below before changing geometry.

| Task | Floor | Box (px) | Action and check |
|---|---|---|---|
| 2A | 1F | 794,148,171,108 | Trace the top T with parallel bands on each side and a short central branch. Check its upper exit against 2F. |
| 2B | 1F | 649,257,185,103 | Follow the angled inset in the left bay. Confirm the corner and narrow outer face before modeling a bent counter. |
| 3A | 2F | 828,213,139,317 | Inspect both long edges and the short crosspiece at the lower end. Preserve the distinct dark center and two side strips. |
| 3B | 2F | 548,626,213,148 | Trace the angled lower-left console and identify which repeated cyan marks sit inside its footprint. |
| 4A | Roof | 463,211,247,457 | Approximate the west arc in short chords. Compare inner and outer lines before choosing any continuous raised edge. |
| 4B | Roof | 734,361,254,269 | Count the repeated square units and the two longer right-hand boxes separately. Preserve the intervening flat roof. |

## Records in each crop

Published indexes at `ff8ec75` before UI filtering. [Selection rules and colors](README.md#reading-a-packet) explain what qualifies. Empty cells do not prove an area is clear.

| Task | Solid | Breakable | Windows | Hatches | Flights |
|---|---|---|---|---|---|
| 2A | W11 W15 W25 W60 W72 W74 W75 | W87 W90 | — | H7 | — |
| 2B | W19 W20 W22 W27 W31 W48 W63 W65 W125 | W84 W88 W99 W137 W139 | — | H10 | — |
| 3A | W2 W3 W5 W7 W8 W20 W24 W43 W44 W47 W58 W60 W64 W66 | W79 W81 W92 W94 W97 | — | H10 | — |
| 3B | W21 W100 W107 W110 W114 | — | — | H4 | — |
| 4A | — | — | — | — | — |
| 4B | — | — | — | — | — |

## Return to the reviewer

Use `tower/<task>` as the key. Record the cue and competing explanation, matching record IDs, anything left flat, and a before/after check from the review view. For an edge, identify both ends and the gap to keep open. For a furnishing, include its support and surrounding clearance. Continue with the [whole-floor sweep](../MAP_DETAIL_PLAN.md#repeatable-task-for-a-small-agent) after the two starter areas.
