# Coastline detail assignments

[Map context](../MAP_DETAIL_QUEUE.md#coastline) · [How to read a task](README.md) · [Shared playbook](../MAP_DETAIL_PLAN.md)

**Fitted registration.** Compare the existing fit with saved climbs. Check fragment IDs below before proposing any connected stair.

**Review view.** Stand on the west patch looking toward its open side, then look across the planted central court. Test the two edge systems independently. No guard should connect them.

**Watch for errors.** Check the five existing segments individually, including the closing bottom segment. The existing roof patch must still sample the same pixels.

## First edge check · 2A

W37 and W4 belong to the raw print. Check them against the west deck exclusion in the UI before considering a replacement. Draw the pilot using the existing deck path, never by lowering every W in the box.

## Inspection areas

Run `python research/map3d/detail_packets.py coastline` from the repository root. Add `--task 1A` to prepare just the first row. Each box gives left, top, width and height in original pixels. Read the clean crop before the overlay. These rows describe the original packet. Check the [review log](../../BLUEPRINT_PROPS.md) and any second review below before changing geometry.

| Task | Floor | Box (px) | Action and check |
|---|---|---|---|
| 1A | 1F | 648,238,63,143 | Check short repeated bands above the dark vertical strip. Compare with the narrow upper passage before considering a stair. |
| 1B | 1F | 865,413,131,203 | Split the pale inner U from its surrounding border. Preserve the inset and gap on the left. |
| 2A | 2F | 394,196,175,202 | Follow the existing five segments in order, keep the east entrance open and compare post bases with the slab. |
| 2B | 2F | 741,214,94,117 | Test the large blue circle under diagonal stripes for a physical rim. Keep the striped field flat. |
| 3A | Roof | 687,405,181,180 | Compare the square rim and the three tree crowns with the court below. Verify ownership of all four edges. |
| 3B | Roof | 545,435,104,161 | Separate the white equipment case from both thin pipes, including the elbow and short exposed end. |

## Records in each crop

Published indexes at `ff8ec75` before UI filtering. [Selection rules and colors](README.md#reading-a-packet) explain what qualifies. Empty cells do not prove an area is clear.

| Task | Solid | Breakable | Windows | Hatches | Flights |
|---|---|---|---|---|---|
| 1A | W23 W34 W48 W62 W69 | — | V8 | — | F2 F3 |
| 1B | W12 W17 W19 W20 W47 W54 W60 W66 | W80 W81 W84 | V2 | — | — |
| 2A | W4 W16 W19 W22 W34 W37 W46 W47 W50 | W63 W65 | V0 V3 V4 | H9 | F0 F9 F13 |
| 2B | W0 | — | — | H3 | F4 |
| 3A | — | — | — | — | F16 F17 F18 F19 F20 |
| 3B | W2 W3 W6 W7 W8 W9 | — | — | — | F12 |

## Published stair fragments

One row per loaded fragment at `ff8ec75`. The box encloses projected cell centers, rounded outward. A fragment can be part of a larger stair or an unrelated slope. Review the strongest fragment in each pair first, then compare overlapping boxes. Single-climb fragments require corroboration.

| ID | Levels | Box (px) | Climbs | Cell centers |
|---|---|---|---|---|
| F0 | 1F → 2F | 415,272,29,67 | 8 | 172 |
| F1 | 1F → 2F | 534,675,41,14 | 1 | 55 |
| F2 | 1F → 2F | 627,241,67,57 | 40 | 331 |
| F3 | 1F → 2F | 699,297,36,54 | 3 | 93 |
| F4 | 1F → 2F | 731,225,13,14 | 2 | 20 |
| F5 | 1F → 2F | 812,657,63,10 | 2 | 84 |
| F6 | 1F → 2F | 890,619,73,35 | 33 | 264 |
| F7 | 1F → 2F | 909,381,17,20 | 3 | 29 |
| F8 | 1F → 2F | 1015,241,29,41 | 2 | 101 |
| F9 | 2F → Roof | 430,294,33,23 | 1 | 49 |
| F10 | 2F → Roof | 521,650,45,45 | 4 | 94 |
| F11 | 2F → Roof | 524,513,11,32 | 2 | 44 |
| F12 | 2F → Roof | 540,556,17,20 | 2 | 27 |
| F13 | 2F → Roof | 546,256,70,14 | 4 | 114 |
| F14 | 2F → Roof | 571,638,79,13 | 2 | 105 |
| F15 | 2F → Roof | 602,678,14,17 | 1 | 24 |
| F16 | 2F → Roof | 693,450,14,36 | 1 | 60 |
| F17 | 2F → Roof | 718,556,36,17 | 4 | 58 |
| F18 | 2F → Roof | 728,413,32,32 | 5 | 71 |
| F19 | 2F → Roof | 796,425,11,14 | 1 | 20 |
| F20 | 2F → Roof | 862,491,13,20 | 2 | 24 |
| F21 | 2F → Roof | 868,347,64,39 | 3 | 111 |
| F22 | 2F → Roof | 918,613,17,20 | 1 | 26 |
| F23 | 2F → Roof | 993,625,14,14 | 1 | 25 |
| F24 | 2F → Roof | 993,400,14,26 | 1 | 45 |
| F25 | 2F → Roof | 1031,269,20,110 | 13 | 194 |

## Second review (2026-12-13)

The 2F rail now uses one instanced mesh for caps and posts. The 1F pink seat group uses three low parts. Check the gap between facing arms with the interior switch on and off. See [checks and limits](../../BLUEPRINT_PROPS.md).

## Return to the reviewer

Use `coastline/<task>` as the key. Record the cue and competing explanation, matching record IDs, anything left flat, and a before/after check from the review view. For an edge, identify both ends and the gap to keep open. For a furnishing, include its support and surrounding clearance. Continue with the [whole-floor sweep](../MAP_DETAIL_PLAN.md#repeatable-task-for-a-small-agent) after the two starter areas.
