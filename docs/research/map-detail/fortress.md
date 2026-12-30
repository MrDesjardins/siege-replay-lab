# Fortress detail assignments

[Map context](../MAP_DETAIL_QUEUE.md#fortress) · [How to read a task](README.md) · [Shared playbook](../MAP_DETAIL_PLAN.md)

**Registration.** Fortress has a `fitted` registration and, since 2026-12-29, a [Detailed pack](../maps/FORTRESS_PLACEMENT.md). The notes below date from before the fit.

**Review view.** Look across the clipped corners of the lower chamber and down through the upper polygon. Check that short wall pieces meet without a diagonal wall across the interior.

**Watch for errors.** At this scale one bright pixel can bridge an entrance. Inspect the original resolution before joining segments.

## First edge check · 2A

Compare W71 to the short straight W65. The difference between the circular outline and the emitted chords is the inspection target. Do not close the entrance by fitting a complete cylinder.

## Inspection areas

Run `python research/map3d/detail_packets.py fortress` from the repository root. Add `--task 1A` to prepare just the first row. Each box gives left, top, width and height in original pixels. Read the clean crop before the overlay. These rows describe the original packet. Check the [review log](../../BLUEPRINT_PROPS.md) and any second review below before changing geometry.

| Task | Floor | Box (px) | Action and check |
|---|---|---|---|
| 1A | 1F | 843,489,71,66 | Trace the left and bottom chamfers one at a time. Check where each terminates at a short straight run. |
| 1B | 1F | 949,425,59,39 | Inspect the long pale center and two rounded details within the patterned room. Preserve the dark perimeter. |
| 2A | 2F | 864,405,68,81 | Compare the segmented central ring to the room below. Mark which sides are open before selecting a guard profile. |
| 2B | 2F | 957,432,65,38 | Compare the long framed rectangle against 1F and the roof. Assign any fixture to exactly one supporting slab. |
| 3A | Roof | 954,417,76,56 | Check the long dark inset surrounded by pale trim against both floors. Keep it closed until a void is corroborated. |
| 3B | Roof | 904,493,56,51 | Inspect the four dark squares on the single raised-looking case. Exclude the shadow to its right. |

## Records in each crop

Published indexes at `ff8ec75` before UI filtering. [Selection rules and colors](README.md#reading-a-packet) explain what qualifies. Empty cells do not prove an area is clear.

| Task | Solid | Breakable | Windows | Hatches | Flights |
|---|---|---|---|---|---|
| 1A | W4 W10 W41 W46 W55 W57 W60 W67 | W73 W77 | — | H4 H5 | — |
| 1B | W0 W1 W33 W34 W35 W36 W37 | — | — | — | — |
| 2A | W4 W20 W28 W40 W47 W51 W55 W65 W71 | W67 W68 W70 W78 W79 W80 | — | H0 H2 | — |
| 2B | W1 W2 W3 W34 W35 W36 W37 W38 W45 | — | — | — | — |
| 3A | — | — | — | — | — |
| 3B | — | — | — | — | — |

## Second review (2026-12-13)

Confirmed printed key on 2F and Roof. The viewer masks twelve spans and one sample hatch on each. Keep 1F unchanged. See [checks and limits](../../BLUEPRINT_PROPS.md).

## Return to the reviewer

Use `fortress/<task>` as the key. Record the cue and competing explanation, matching record IDs, anything left flat, and a before/after check from the review view. For an edge, identify both ends and the gap to keep open. For a furnishing, include its support and surrounding clearance. Continue with the [whole-floor sweep](../MAP_DETAIL_PLAN.md#repeatable-task-for-a-small-agent) after the two starter areas.
