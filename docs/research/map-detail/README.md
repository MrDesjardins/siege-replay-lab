# 3D detail assignments by map

Give an agent **one map and one task ID**. Each of the 103 modeled sheets has two starter areas, one for an edge or change of level and one for a second feature such as furniture, trim or roof equipment. The first edge task for each map below has a targeted check against published geometry. The [floor queue](../MAP_DETAIL_QUEUE.md) gives broader context for the rest of each sheet. Use the [implementation plan](../MAP_DETAIL_PLAN.md) for shared rendering work.

## Quick start

1. Open the map page below. Read its review view, first edge check and the row for the task. The number in the ID is the archive sheet, so Bank basement starts at 3A. The ID and crop box are sufficient to find the source. Do not treat the box as a footprint.
2. Run the [packet helper](../../../research/map3d/detail_packets.py) from the repository root. It needs Pillow and the selected local JPEG. If the sheet is absent, use the [official sheet fetcher](../../../research/fetch_blueprints.py) for that map. The printed tables remain usable without artwork for code review only.
3. Compare the clean crop to the overlay. Check the original sheet beyond all four crop edges, especially where a span continues. Read the entries in the corresponding JSON. For a stair, inspect the same area on both named levels. An overlapping fragment may lead to another floor.
4. Return the short decision record below. Check [implemented profiles and masks](../../BLUEPRINT_PROPS.md) before authoring. Return pixel traces and evidence for unsupported profiles. Use the same ID for later implementation and review. Never change generated map geometry to finish a tracing assignment.

```powershell
python research/map3d/detail_packets.py clubhouse --task 3A
python research/map3d/detail_packets.py clubhouse
python research/map3d/detail_packets.py all
python -m unittest test_detail_packets -v
```

Use the first command for a single job, the second for one map or the third to refresh all local packets. Output under `out/map-detail/<slug>/<task>/` is ignored and overwritten on rerun. Save review notes separately. The helper does not download artwork, load replay caches or change any map.

## Assignments

| Map | Start here | Tasks | Published fragments |
|---|---|---|---|
| [Bank](bank.md) | `bank/2A` | 8 | 20 |
| [Border](border.md) | `border/2A` | 6 | 0 |
| [Calypso Casino](calypso.md) | `calypso/3A` | 8 | 5 |
| [Chalet](chalet.md) | `chalet/2A` | 8 | 13 |
| [Close Quarter](closequarter.md) | `closequarter/2A` | 4 | 0 |
| [Clubhouse](clubhouse.md) | `clubhouse/3A` | 8 | 46 |
| [Coastline](coastline.md) | `coastline/2A` | 6 | 26 |
| [Consulate](consulate.md) | `consulate/2A` | 8 | 19 |
| [Emerald Plains](emeraldplains.md) | `emeraldplains/2A` | 6 | 0 |
| [Favela](favela.md) | `favela/4A` | 10 | 0 |
| [Fortress](fortress.md) | `fortress/2A` | 6 | 0 |
| [Hereford Base](hereford.md) | `hereford/5A` | 10 | 0 |
| [House](house.md) | `house/2A` | 8 | 0 |
| [Kafe Dostoyevsky](kafe.md) | `kafe/3A` | 8 | 15 |
| [Kanal](kanal.md) | `kanal/3A` | 10 | 35 |
| [Lair](lair.md) | `lair/3A` | 8 | 25 |
| [Nighthaven Labs](nighthaven.md) | `nighthaven/2A` | 8 | 7 |
| [Oregon](oregon.md) | `oregon/4A` | 10 | 15 |
| [Outback](outback.md) | `outback/2A` | 6 | 0 |
| [Presidential Plane](plane.md) | `plane/2A` | 8 | 0 |
| [Skyscraper](skyscraper.md) | `skyscraper/2A` | 6 | 0 |
| [Stadium Alpha](stadiumalpha.md) | `stadiumalpha/4B` | 8 | 0 |
| [Stadium Bravo](stadiumbravo.md) | `stadiumbravo/4A` | 8 | 0 |
| [Theme Park](themepark.md) | `themepark/1A` | 6 | 0 |
| [Tower](tower.md) | `tower/3A` | 6 | 0 |
| [Villa](villa.md) | `villa/4A` | 8 | 12 |
| [Yacht](yacht.md) | `yacht/4A` | 10 | 0 |

## Reading a packet

- `clean.png` shows the selected source at 4× nearest-neighbor zoom. `overlay.png` adds projected geometry. To convert a point in either image to source pixels, divide by four, round down and add the box origin. The original sheet uses rightward X and downward Y.
- `packet.json` stores the task, source image, SHA-256 hashes, registration status and source-pixel records. All IDs use **zero-based indexes** in the current loaded model. W, V and H are per floor. F is per map. The card tables are a snapshot at `ff8ec75`. Compare endpoints, thickness, hashes and floor names before reuse after changes. Rebuild the lookup if they drift. Never store an array index alone as a permanent override.
- Cyan W is solid, amber W breakable, violet V a window. A line is listed when its centerline meets the closed crop, even if both ends are outside. Endpoints in the JSON are unclipped, thickness in meters. The drawing uses equal line widths for legibility. Check nearby spans for thickness overlaps outside the box.
- Red H is a hatch whose center or outline meets the crop. Dots are colored by height within each flight, from blue through green to red. They are cell centers from any F touching that floor and falling inside the box, excluding the right and bottom boundaries. Each tuple in `cellsPxZ` is sheet X, sheet Y and published world Z in meters. A dot is not an independently measured tread. The flight table on each fitted map includes every published fragment, even outside the two starter areas.
- The overlay shows published data before renderer-specific filtering. It omits wall thickness, slab cuts, Coastline’s deck patch, UI props and other view-specific geometry. Check the actual UI before proposing a deletion. Empty results are valid, especially for missing features. The helper does not infer where banisters exist.

## Example handoff

> **clubhouse/3A · needs review** — Inspect W37 and W58 at the turn. Compare F26 on sheets 2 and 3. Keep W94 intact. Look for a visible gap under a handrail and identify the end post on both approaches. If open construction cannot be established, retain the original wall. Return the clean crop and overlay paths, proposed pixel interval, supporting evidence, remaining uncertainty and matching camera views.

For other tasks use `map/task | observed cue | alternative | record IDs | trace or interval | decision | check | missing evidence`. A rejected candidate is useful when the reason is specific. A successful starter job leaves the full-floor sweep pending.

## Evidence and verification

2026-12-13, local normalized Ubisoft sheets and published map geometry. No game build is established by the sheets. Reviewed gridded sheet regions and crop contact sheets across all 27 maps. Generated the 206 packets twice and compared their record counts. Spot-checked overlays for Clubhouse 2A, Lair 3A and Hereford 5A. The legend crop contains all seven Hereford roof spans and H0, while 5B has none. The Lair control near (41.75,14.75) projects to approximately (862,432) in F11’s region. [Automated tests](../../../test_detail_packets.py) cover all task keys, centerline clipping, transformed coordinates, floor filtering and output sizes. These checks establish where to look. For later checks in the saved viewer see [current status](../../STATUS.md). Independent footage validation is still open.
