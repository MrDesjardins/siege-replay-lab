# Stadium Alpha detail assignments

[Map context](../MAP_DETAIL_QUEUE.md#stadiumalpha) · [How to read a task](README.md) · [Shared playbook](../MAP_DETAIL_PLAN.md)

**Approximate registration.** Work in original pixels and standalone views. Defer replay placement and connected stairs until a verified fit is available.

**Review view.** Follow the basement cross toward its curved end, then isolate the upper rooms. Compare the distant lane curves separately to avoid joining stadium infrastructure to the floor.

**Watch for errors.** Alpha uses its own two-band fit. A shared stadium silhouette is insufficient for copying Bravo objects or heights.

## First edge check · 4B

Check W2 and W10 as the outer return and W3 and W17 as the inner one. Compare the curved pixels between endpoints and avoid a diagonal shortcut across the lane.

## Inspection areas

Run `python research/map3d/detail_packets.py stadiumalpha` from the repository root. Add `--task 4A` to prepare just the first row. Each box gives left, top, width and height in original pixels. Read the clean crop before the overlay. These rows describe the original packet. Check the [review log](../../BLUEPRINT_PROPS.md) and any second review below before changing geometry.

| Task | Floor | Box (px) | Action and check |
|---|---|---|---|
| 4A | B | 863,509,121,185 | Trace the short north and south stubs and locate the two transverse openings. Keep black masks out of the candidate layer. |
| 4B | B | 1074,644,83,109 | Trace the paired curved returns at the right end independently. Keep both endpoints open toward the horizontal run. |
| 2A | 1F | 926,332,132,109 | Compare the upper outlined extension with the parallel bands to its left. Identify whether the run is outside the enclosed footprint. |
| 2B | 1F | 949,514,113,105 | Inspect the dark angled form and short facing blocks within the red room. Exclude the light pool next door. |
| 3A | 2F | 857,622,118,93 | Compare the two lower dark strips beside the thin white return. Do not extend either across the adjacent room. |
| 3B | 2F | 993,431,81,92 | Test the central dark rectangle and four light pools for a distinct support. Do not turn the pools into columns. |
| 5A | Roof | 327,320,290,450 | Review the nine remote spans against the running lanes. Exclude the printed lane markings from any railing proposal. |
| 5B | Roof | 967,548,109,147 | Identify paired narrow insets on the rust half. Keep the broad blue transition flat. |

## Records in each crop

Published indexes at `ff8ec75` before UI filtering. [Selection rules and colors](README.md#reading-a-packet) explain what qualifies. Empty cells do not prove an area is clear.

| Task | Solid | Breakable | Windows | Hatches | Flights |
|---|---|---|---|---|---|
| 4A | W0 W1 W4 W5 W6 W7 W8 W11 W12 W13 W14 W15 W16 W19 | — | — | — | — |
| 4B | W2 W3 W10 W17 | — | — | — | — |
| 2A | W5 W8 W17 W18 W20 W28 W29 W38 W41 W44 W47 | W51 W66 | V1 V3 | — | — |
| 2B | W0 W12 W21 W22 W26 W30 W45 W48 | W52 W56 W58 W59 W61 W70 W71 W74 | V4 | H0 H6 H8 | — |
| 3A | W1 W3 W8 W11 W15 W19 W23 W36 W37 W44 W47 W48 W49 | — | V0 V3 | — | — |
| 3B | W17 W26 W27 W52 | W55 W62 | — | H4 | — |
| 5A | W0 W1 W2 W3 W4 W5 W6 W7 W8 | — | — | — | — |
| 5B | — | — | — | — | — |

## Return to the reviewer

Use `stadiumalpha/<task>` as the key. Record the cue and competing explanation, matching record IDs, anything left flat, and a before/after check from the review view. For an edge, identify both ends and the gap to keep open. For a furnishing, include its support and surrounding clearance. Continue with the [whole-floor sweep](../MAP_DETAIL_PLAN.md#repeatable-task-for-a-small-agent) after the two starter areas.
