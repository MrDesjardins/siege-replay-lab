# Hereford Base detail assignments

[Map context](../MAP_DETAIL_QUEUE.md#hereford) · [How to read a task](README.md) · [Shared playbook](../MAP_DETAIL_PLAN.md)

**Unregistered registration.** Work in original pixels and standalone views. Defer replay placement and connected stairs until a verified fit is available.

**Review view.** Show the roof and the bottom-right key together. After the proposed correction the actual building should stay fixed, with no detached cluster near the legend.

**Watch for errors.** Hold the seven spans and hatch as a negative fixture. Do not increase apparent coverage by shifting the key detections onto the roof.

## First edge check · 5A

W0, W1 and W2 follow lettering. W3 follows a swatch. W4, W5 and W6 run through more lettering. H0 encloses the second icon. Flag all eight records and use 5B as the control.

## Inspection areas

Run `python research/map3d/detail_packets.py hereford` from the repository root. Add `--task 1A` to prepare just the first row. Each box gives left, top, width and height in original pixels. Read the clean crop before the overlay. These rows describe the original packet. Check the [review log](../../BLUEPRINT_PROPS.md) and any second review below before changing geometry.

| Task | Floor | Box (px) | Action and check |
|---|---|---|---|
| 1A | B | 914,566,65,120 | Compare the long open-ended strip and short lateral return against 1F. Check for a service passage versus steps. |
| 1B | B | 1052,598,54,58 | Inspect the pale paired forms in the upper-right room. Exclude the dotted left edge from any object. |
| 2A | 1F | 935,587,80,75 | Trace the short L in the upper-left bay. Compare its open side with the larger lower passage. |
| 2B | 1F | 1050,656,49,59 | Check the small dark rectangle in the right room. Keep the nearby hatch symbol independent. |
| 3A | 2F | 976,651,72,83 | Inspect the angled lower turn and the vertical strip to its right. Compare with the band above. |
| 3B | 2F | 1002,563,61,53 | Trace the rotated light rectangle away from the gold marker. Check for surrounding glow. |
| 4A | 3F | 937,594,119,57 | Follow both ends of the narrow horizontal channel. Check the green end band before modeling steps. |
| 4B | 3F | 960,552,72,48 | Compare the small bright forms under the top edge. Exclude light cones, text and repeated wall ink. |
| 5A | Roof | 1192,763,84,98 | Mark the four legend rows. Account for all six solid segments, one breakable segment and the false hatch. |
| 5B | Roof | 947,556,173,177 | Examine the real roof ridge and changes of pitch. Confirm this crop remains free of key-derived geometry. |

## Records in each crop

Published indexes at `ff8ec75` before UI filtering. [Selection rules and colors](README.md#reading-a-packet) explain what qualifies. Empty cells do not prove an area is clear.

| Task | Solid | Breakable | Windows | Hatches | Flights |
|---|---|---|---|---|---|
| 1A | W0 W9 W14 W15 W16 W22 W24 | W27 | — | H2 | — |
| 1B | W0 W7 W18 | — | — | — | — |
| 2A | W1 W2 W10 W14 W19 W22 | W34 W35 W36 W37 W42 W43 | — | — | — |
| 2B | W18 W28 | W33 | — | — | — |
| 3A | W15 W22 | W29 W31 | — | — | — |
| 3B | W26 | W32 W33 W39 | — | — | — |
| 4A | W3 W5 W7 W15 W19 | W27 W29 W34 | — | H0 H1 H2 | — |
| 4B | W0 | — | — | H1 H2 | — |
| 5A | W0 W1 W2 W4 W5 W6 | W3 | — | H0 | — |
| 5B | — | — | — | — | — |

## Second review (2026-12-13)

All five sheets have identical printed swatches at this location. The viewer masks seven spans and one hatch per sheet. The unfiltered packet should still report them. See [checks and limits](../../BLUEPRINT_PROPS.md).

## Return to the reviewer

Use `hereford/<task>` as the key. Record the cue and competing explanation, matching record IDs, anything left flat, and a before/after check from the review view. For an edge, identify both ends and the gap to keep open. For a furnishing, include its support and surrounding clearance. Continue with the [whole-floor sweep](../MAP_DETAIL_PLAN.md#repeatable-task-for-a-small-agent) after the two starter areas.
