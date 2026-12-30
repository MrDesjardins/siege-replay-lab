# Border detail assignments

[Map context](../MAP_DETAIL_QUEUE.md#border) · [How to read a task](README.md) · [Shared playbook](../MAP_DETAIL_PLAN.md)

**Unregistered registration.** Work in original pixels and standalone views. Defer replay placement and connected stairs until a verified fit is available.

**Review view.** Look along the light stair band from the checkerboard side and compare the upper rectangular opening. Both ends should remain readable without a crossbar at the exit.

**Watch for errors.** Count stripes inside the bounded flight separately from the long diagonal red overlay. Only the former may support tread spacing.

## First edge check · 2A

Compare W51 on the left with W40 on the right. W40 continues to y583 past this crop. Protect its continuation when reviewing the band between y369 and y451.

## Inspection areas

Run `python research/map3d/detail_packets.py border` from the repository root. Add `--task 1A` to prepare just the first row. Each box gives left, top, width and height in original pixels. Read the clean crop before the overlay. These rows describe the original packet. Check the [review log](../../BLUEPRINT_PROPS.md) and any second review below before changing geometry.

| Task | Floor | Box (px) | Action and check |
|---|---|---|---|
| 1A | 1F | 565,360,182,100 | Trace the two ends of the light band and the short perpendicular dark return. Check for a landing on the left. |
| 1B | 1F | 630,198,131,160 | Separate the bent green and blue panels around the pale island. Keep the cables or painted lines flat. |
| 2A | 2F | 622,345,140,125 | Compare the white rectangle around the same band with 1F. Mark entry, exit and the two lateral edge candidates separately. |
| 2B | 2F | 953,360,140,135 | Check the angled slatted object against the dark rectangular unit below it. Preserve the triangular gap at the turn. |
| 3A | Roof | 920,307,135,127 | Check the polygonal rim and central hub. Model the rim as a low ring only if it stands apart from the surface. |
| 3B | Roof | 660,245,203,235 | Trace the two banks of white units and their two narrow connectors. Keep air between the connectors. |

## Records in each crop

Published indexes at `ff8ec75` before UI filtering. [Selection rules and colors](README.md#reading-a-packet) explain what qualifies. Empty cells do not prove an area is clear.

| Task | Solid | Breakable | Windows | Hatches | Flights |
|---|---|---|---|---|---|
| 1A | W4 W6 W16 W51 W61 W82 W104 W109 | W118 W124 W133 W134 W146 W151 W161 W162 W179 | — | H1 H6 | — |
| 1B | W12 W13 W14 W18 W22 W23 W24 W39 W45 W47 W61 W66 W67 W68 W69 W70 W79 W80 W81 W89 W99 W101 W163 W167 W172 | W113 W127 W129 W174 W177 W178 W180 | — | H0 H3 H6 H7 | — |
| 2A | W8 W14 W19 W40 W51 W65 | W73 W75 W93 W100 W127 | — | H1 H4 H8 | — |
| 2B | W5 W36 W43 W44 W57 | W83 W98 W105 | — | — | — |
| 3A | — | — | — | — | — |
| 3B | — | — | — | — | — |

## Archives 2F correction (2026-12-30)

The user reported from the viewer that two Detailed shelves did not exist (one stood in the east doorway) and that the sorting table is really a tall shelf splitting the room. `archive-shelf-east-b` and `archive-rack-east` are removed. `archive-table` is replaced by a double-sided stack, 2.35 m high, across the room at sheet y 211–226, x 822–916, open at its west end.

Support: the user report, plus two saved Border matches (build `BorderY10`) whose tracks stand on top of that line at about 2.35 m above the floor and pass west of it, with no floor-level crossing east of x 821. The official sheet hides this area under its stripes. Automated tests and a headless render were checked; it is not compared with in-game footage. The published wall data is unchanged, so Tactical and coaching do not include the stack.

Same day, second report: the north shelving covered the exterior window. The sheet draws it at x 837–858 and two saved tracks cross the wall at x 841–842. The shelving now stops either side and a window model marks it in Detailed. The published floor lists no window there, so Tactical still shows a plain wall.

## Return to the reviewer

Use `border/<task>` as the key. Record the cue and competing explanation, matching record IDs, anything left flat, and a before/after check from the review view. For an edge, identify both ends and the gap to keep open. For a furnishing, include its support and surrounding clearance. Continue with the [whole-floor sweep](../MAP_DETAIL_PLAN.md#repeatable-task-for-a-small-agent) after the two starter areas.
