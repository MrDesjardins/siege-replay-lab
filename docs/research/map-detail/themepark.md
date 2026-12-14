# Theme Park detail assignments

[Map context](../MAP_DETAIL_QUEUE.md#themepark) · [How to read a task](README.md) · [Shared playbook](../MAP_DETAIL_PLAN.md)

**Unregistered registration.** Work in original pixels and standalone views. Defer replay placement and connected stairs until a verified fit is available.

**Review view.** Compare the southwest diagonal from the interior and from the terrace. Check that the bent fixture stays within the wall while the upper edge keeps its own width.

**Watch for errors.** The small central gold square and diagonal red graphics should never generate a second stair. Use the clean lower print to test ownership.

## First edge check · 1A

Compare the slopes of W90 and W91 and the straight sides W43 and W68. Use the inside of the bend for the fixture. It must not bridge to the outside diagonal.

## Inspection areas

Run `python research/map3d/detail_packets.py themepark` from the repository root. Add `--task 1A` to prepare just the first row. Each box gives left, top, width and height in original pixels. Read the clean crop before the overlay. These rows describe the original packet. Check the [review log](../../BLUEPRINT_PROPS.md) and any second review below before changing geometry.

| Task | Floor | Box (px) | Action and check |
|---|---|---|---|
| 1A | 1F | 540,477,141,137 | Trace the outside clipped corner and internal parallel edge. Record the offset before selecting any low partition. |
| 1B | 1F | 757,518,108,84 | Trace the pale-edged rectangular top and four dark corner pieces. Compare to the red floor shading. |
| 2A | 2F | 732,373,78,138 | Inspect the narrow channel on either side of the gold square. Mark changes of width and keep the symbol clear. |
| 2B | 2F | 888,454,97,96 | Inspect the small yellow ring within the dark bent island. Keep the enclosing perimeter separate. |
| 3A | Roof | 519,230,128,215 | Follow the upper-left curved lip, steps in the outline and short band below. Compare the band to the exterior strip on 2F. |
| 3B | Roof | 584,445,188,138 | Count the two equipment groups independently. Separate the short right run and upper elbow from their bases. |

## Records in each crop

Published indexes at `ff8ec75` before UI filtering. [Selection rules and colors](README.md#reading-a-packet) explain what qualifies. Empty cells do not prove an area is clear.

| Task | Solid | Breakable | Windows | Hatches | Flights |
|---|---|---|---|---|---|
| 1A | W2 W24 W43 W58 W68 W71 W90 W91 | W89 W96 W99 W101 | — | — | — |
| 1B | — | — | — | — | — |
| 2A | W25 W30 W32 W46 W50 W53 | W67 W71 W72 W74 W77 W90 W91 | V6 V16 | H0 H5 | — |
| 2B | W13 W24 | W78 W81 W82 W83 W84 W106 | — | H2 | — |
| 3A | — | — | — | — | — |
| 3B | — | — | — | — | — |

## Return to the reviewer

Use `themepark/<task>` as the key. Record the cue and competing explanation, matching record IDs, anything left flat, and a before/after check from the review view. For an edge, identify both ends and the gap to keep open. For a furnishing, include its support and surrounding clearance. Continue with the [whole-floor sweep](../MAP_DETAIL_PLAN.md#repeatable-task-for-a-small-agent) after the two starter areas.
