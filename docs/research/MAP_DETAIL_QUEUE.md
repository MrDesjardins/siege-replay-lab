# 3D map work queue

Use the [agent playbook](MAP_DETAIL_PLAN.md) for the work order, evidence rules, examples and acceptance tests. Check [completed display work](../BLUEPRINT_PROPS.md) before taking a task. The tables retain source counts before display filtering. Open the [individual map assignments](map-detail/README.md) for two bounded tasks per floor, geometry IDs and a reproducible comparison packet. Read the map introduction as its regression check. Each row names the exact local JPEG under `ui/public/blueprints/`. Artwork is ignored by Git.

## Reading the tables

- **Start** is a hand-selected search center in original pixels from the upper left. Open ±100 px first, then expand to include the whole feature. These are approximate navigation aids, never vertices. Left and right refer to the sheet.
- **S/B/W/H** counts published solid spans, breakable spans, windows and hatches before UI filters. These are detections to check, including possible noise. A zero is an invitation to inspect the image.
- **Climb checks** give the strongest published fragment per adjacent pair by climb count (first on ties). The number after the arrow pair counts all fragments for that pair. The point is a real sidecar cell nearest the selected fragment’s XY mean, inverse-projected and rounded on the lower sheet. Inspect both levels. These are search seeds, not guaranteed stair centers or safe rail locations. Review the other fragments in the full sweep. Missing pairs remain unresolved.
- **Scope** follows registration. Fitted maps can enter replay review. Approximate and unregistered maps get pixel traces and standalone comparisons first. All roof rows include perimeter, equipment, void and background checks even if the first task is rejecting false walls.

Snapshot of local catalogue and published geometry at `ff8ec75` on 2026-12-13. Inspected full-sheet thumbnails and crops spanning wall endpoints where available. The rows are visual leads to verify at full scale, not a list of confirmed objects. No game build is established by the sheets. No new match, live session or independent footage was used.

[Bank](#bank) · [Border](#border) · [Calypso Casino](#calypso) · [Chalet](#chalet) · [Close Quarter](#closequarter) · [Clubhouse](#clubhouse) · [Coastline](#coastline) · [Consulate](#consulate) · [Emerald Plains](#emeraldplains) · [Favela](#favela) · [Fortress](#fortress) · [Hereford Base](#hereford) · [House](#house) · [Kafe Dostoyevsky](#kafe) · [Kanal](#kanal) · [Lair](#lair) · [Nighthaven Labs](#nighthaven) · [Oregon](#oregon) · [Outback](#outback) · [Presidential Plane](#plane) · [Skyscraper](#skyscraper) · [Stadium Alpha](#stadiumalpha) · [Stadium Bravo](#stadiumbravo) · [Theme Park](#themepark) · [Tower](#tower) · [Villa](#villa) · [Yacht](#yacht)

## bank

[Open Bank assignments](map-detail/bank.md)

**Bank · fitted · 20 published fragments**

**Curved lobby edge.** Compare the same arc on sheets 1 and 2. Separate the red runner, white rim, straight return and gaps. Inspect the upper edge from both sides before proposing any open section.

| Sheet | Start (px) | S/B/W/H | First inspection and local check |
|---|---|---|---|
| B · 3 · `bank-3.jpg` | 870,480 | 87/21/13/3 | Check the narrow red strip between dark rooms for tread spacing. Trace isolated rectangular islands in the red room to its left, excluding the curved approach below. |
| 1F · 1 · `bank-1.jpg` | 700,400 | 85/36/9/10 | Follow the red bend to the straight neck. Mark posts separately from its border. Test the two repeated banks in the pale bottom room as grouped desks with an aisle. |
| 2F · 2 · `bank-2.jpg` | 690,405 | 93/29/13/12 | Split the inside curve at the short diagonal. Check the long dark inset below the central red rooms and the square cluster to the right for table profiles. |
| Roof · 4 · `bank-4.jpg` | 875,525 | 5/3/0/0 | Follow the blue branching runs to their white end boxes. Separate low ducts from equipment and leave the lower-right terrace outside the run. |

**Climb checks**  B→1F × 5 near (783,629), 14 climbs · 1F→2F × 8 near (786,626), 12 climbs · 2F→Roof × 7 near (822,491), 3 climbs.

## border

[Open Border assignments](map-detail/border.md)

**Border · unregistered · 0 published fragments**

**Striped upper rooms.** First build a paired crop of the light horizontal band left of center. Verify its ends against both sheets. Red diagonals crossing multiple rooms are a negative control for steps.

| Sheet | Start (px) | S/B/W/H | First inspection and local check |
|---|---|---|---|
| 1F · 1 · `border-1.jpg` | 665,395 | 123/62/1/8 | Test the repeated narrow bands and dark edge for a landing. Trace the bright angled forms just above it separately from light spill. |
| 2F · 2 · `border-2.jpg` | 665,395 | 78/57/0/9 | Check the rectangular well and side returns for a guard. Sample the right brown room for a discrete counter clear of the striped overlay. |
| Roof · 3 · `border-3.jpg` | 800,360 | 0/2/0/0 | Inspect the white connected units and round fan-like island. Check why the two wall spans are confined near the upper border before using them. |

## calypso

[Open Calypso Casino assignments](map-detail/calypso.md)

**Calypso Casino · fitted · 5 published fragments**

**Existing furniture control.** Reproduce the green inset and open space under the top before adding profiles. Preserve six raised objects and two flat marks. Use the brightly colored pool outside the plan as a rejection test.

| Sheet | Start (px) | S/B/W/H | First inspection and local check |
|---|---|---|---|
| B · 1 · `calypso-1.jpg` | 970,425 | 79/13/0/1 | Inspect the narrow central passage and paired angled white marks for door trim versus steps. Check the dark oblong to their left for end caps. |
| 1F · 2 · `calypso-2.jpg` | 1070,560 | 101/16/6/9 | Keep three blue sections distinct. Inspect the repeated brown bands above the cyan room on the right against the floor above. Trace the curved pale feature in the upper red room separately. |
| 2F · 3 · `calypso-3.jpg` | 1025,416 | 60/4/5/6 | Retain the 0.72 m table estimate and the pale elbow. Test the lower red room for a second closed silhouette. Do not duplicate the table from the texture. |
| Roof · 4 · `calypso-4.jpg` | 1080,420 | 4/10/0/0 | Inspect the nested rectangular frames and bright central stripes for roof plant versus a shaft. Do not connect them to 2F on pattern alone. |

**Climb checks**  1F→2F × 4 near (771,503), 9 climbs · 2F→Roof × 1 near (1002,586), 1 climb.

## chalet

[Open Chalet assignments](map-detail/chalet.md)

**Chalet · fitted · 13 published fragments**

**Balcony and split landings.** Review the slanted 2F nook in the known issue before shortening anything. Recheck the documented round 6 climb at 153.2–161.0 s elapsed with both slabs visible.

| Sheet | Start (px) | S/B/W/H | First inspection and local check |
|---|---|---|---|
| B · 1 · `chalet-1.jpg` | 900,560 | 61/11/7/2 | Compare the central turn and lower corridor with the climb overlay. Inspect the pale rectangle in the top chamber for a raised rim. |
| 1F · 2 · `chalet-2.jpg` | 970,445 | 78/45/10/12 | Check the bright rectangular cluster below the neck for tabletop and seats. Compare the narrow red run above it with the turn on 2F. |
| 2F · 3 · `chalet-3.jpg` | 1030,510 | 59/36/11/10 | Inspect the right-hand recess and angled edge from outside and inside. Trace the skewed pale cluster just left of it without crossing the landing. |
| Roof · 4 · `chalet-4.jpg` | 960,565 | 0/2/0/0 | Test the small blue-gray projections against snow shadows. Audit both distant spans at the far left before treating roof edges as walls. |

**Climb checks**  B→1F × 7 near (774,816), 22 climbs · 1F→2F × 6 near (909,75), 17 climbs.

## closequarter

[Open Close Quarter assignments](map-detail/closequarter.md)

**Close Quarter · unregistered · 0 published fragments**

**Dense outlines.** Audit the outer yard first. Compare the two floors with the construction background visible and masked. Explain the 654 and 726 spans by region before simplifying any of them.

| Sheet | Start (px) | S/B/W/H | First inspection and local check |
|---|---|---|---|
| 1F · 1 · `closequarter-1.jpg` | 960,440 | 621/33/13/1 | Separate the repeated light vehicle-like forms from stall lines. Test the green striped bay to the left against the upper opening. Keep painted arrows flat. |
| 2F · 2 · `closequarter-2.jpg` | 805,415 | 657/69/9/19 | Check the red corridor bordering the central exposed lower level for short partitions and guard returns. Trace the right-hand inset blocks independently of the red wash. |

## clubhouse

[Open Clubhouse assignments](map-detail/clubhouse.md)

**Clubhouse · fitted · 46 published fragments**

**East stair control.** Start with the existing test path on sheets 2 and 3 from (1175,420) to (1175,351). Inspect the open side, turn and head clearance. Group overlapping mined fragments before proposing a continuous rail. The 2026-12-13 step-1 read is in [the assignment](map-detail/clubhouse.md#stair-run-read-2026-12-13).

| Sheet | Start (px) | S/B/W/H | First inspection and local check |
|---|---|---|---|
| B · 1 · `clubhouse-1.jpg` | 865,395 | 55/12/3/2 | Compare the narrow left slot and right exit with 1F landings. Isolate the bright center rectangle from its patterned surround. |
| 1F · 2 · `clubhouse-2.jpg` | 1175,420 | 104/31/7/9 | Inspect the narrow far-right strip for a rake and level return. Check the dark repeated rows immediately below for a bank of low fixtures. |
| 2F · 3 · `clubhouse-3.jpg` | 1175,351 | 74/32/13/6 | Follow the angled return at the top of the east run. Compare the long inset at the top of the left block with nearby smaller blocks for table versus rug. |
| Roof · 4 · `clubhouse-4.jpg` | 815,380 | 29/16/0/2 | Inspect pale service boxes and gold patches independently. Overlay all 45 spans and two hatch candidates before adding any parapet. |

**Climb checks**  B→1F × 17 near (737,187), 43 climbs · 1F→2F × 11 near (745,175), 34 climbs · 2F→Roof × 18 near (1127,581), 18 climbs.

## coastline

[Open Coastline assignments](map-detail/coastline.md)

**Coastline · fitted · 26 published fragments**

**First rail pilot.** Replace the presentation of the five existing west deck rail runs in a trial. Preserve their endpoints, the open entrance, deck texture, underlying masks and adjoining interior wall. Keep the original low solid option for comparison.

| Sheet | Start (px) | S/B/W/H | First inspection and local check |
|---|---|---|---|
| 1F · 1 · `coastline-1.jpg` | 915,430 | 71/14/11/4 | Trace the U-shaped pale return on the right in pieces. Check the narrow bands above it and the pink elbow at left. Keep the planted center clear. |
| 2F · 2 · `coastline-2.jpg` | 470,300 | 57/22/8/11 | Use the existing deck polygon and roof patch. Inspect the inner courtyard rim separately. Avoid repeating the 1F furniture visible beneath the red stripes. |
| Roof · 3 · `coastline-3.jpg` | 740,500 | 10/1/0/1 | Compare the square tree opening with both lower sheets. Separate white duct elbows from coping. Check roof pixels used on 2F before raising roof-only objects. |

**Climb checks**  1F→2F × 9 near (662,269), 40 climbs · 2F→Roof × 17 near (1038,326), 13 climbs.

## consulate

[Open Consulate assignments](map-detail/consulate.md)

**Consulate · fitted · 19 published fragments**

**Round bay and central well.** Align the rounded top bay on all three interior levels. Determine which arcs are façades, which are overprints and which border a drop. Preserve the thin central circulation path.

| Sheet | Start (px) | S/B/W/H | First inspection and local check |
|---|---|---|---|
| B · 1 · `consulate-1.jpg` | 855,590 | 54/12/0/5 | Audit the red vehicle-like outline and paired dark rectangles in the right room. Inspect the narrow central bands for a stair approach. |
| 1F · 2 · `consulate-2.jpg` | 965,565 | 43/18/1/7 | Check the square nested border for an opening versus floor decoration. Trace the bright repeated squares to the right as possible posts only with corroboration. |
| 2F · 3 · `consulate-3.jpg` | 960,480 | 47/20/0/9 | Inspect the curved rim around the green disk and the clipped corners left of center. Test the long narrow right divider for changes in height. |
| Roof · 4 · `consulate-4.jpg` | 1030,515 | 11/8/0/1 | Check the grille above the rounded bay and repeated white equipment boxes. Exclude garden geometry above the building. |

**Climb checks**  B→1F × 3 near (853,478), 4 climbs · 1F→2F × 6 near (855,489), 6 climbs · 2F→Roof × 10 near (909,643), 3 climbs.

## emeraldplains

[Open Emerald Plains assignments](map-detail/emeraldplains.md)

**Emerald Plains · unregistered · 0 published fragments**

**Paired upper and lower rooms.** Use the top-center symmetry to align the sheets. Check the dark band beneath the upper furniture against the lower room before classifying a gallery edge.

| Sheet | Start (px) | S/B/W/H | First inspection and local check |
|---|---|---|---|
| 1F · 1 · `emeraldplains-1.jpg` | 750,175 | 113/23/15/3 | Test the two repeated blue-gray banks for steps versus seating. Trace the paired red-ended shapes in the right green room with a clear center aisle. |
| 2F · 2 · `emeraldplains-2.jpg` | 790,230 | 105/30/14/12 | Separate the dark long inset and three small adjacent marks. Check both ends of the horizontal dark band for rail returns. Leave the patterned square at right flat. |
| Roof · 3 · `emeraldplains-3.jpg` | 815,315 | 18/6/0/0 | Follow the recessed central rectangle and inner eaves. Audit left-side garden spans separately from roof plant. |

## favela

[Open Favela assignments](map-detail/favela.md)

**Favela · unregistered · 0 published fragments**

**Repeated floor imagery.** Difference sheets 3 and 4 before tracing. A new upper room does not confirm the same furniture on both floors. Keep the tiny basement independent of the surrounding town.

| Sheet | Start (px) | S/B/W/H | First inspection and local check |
|---|---|---|---|
| B · 1 · `favela-1.jpg` | 740,565 | 7/47/0/3 | Inspect only the isolated white box first. Check interruptions around its rim and compare the three hatch detections against the surrounding background. |
| 1F · 2 · `favela-2.jpg` | 800,400 | 55/19/3/5 | Test the angled central border and narrow band to its left for stair edges. Separate the bright cross-shaped mark from nearby loose forms. |
| 2F · 3 · `favela-3.jpg` | 890,425 | 69/19/9/9 | Inspect the long dark return and paired small rectangles in the red middle room. Follow the clipped bottom-right passage to its adjacent landing. |
| 3F · 4 · `favela-4.jpg` | 990,160 | 71/20/7/9 | Isolate the added upper-right block, square cutout and pale strip. Reject duplicated lower-level outlines where floor ownership is uncertain. |
| Roof · 5 · `favela-5.jpg` | 780,385 | 0/46/0/3 | Check round tanks and corrugated bands separately. Distinguish roof perimeter from neighboring buildings and test all three hatch candidates. |

## fortress

[Open Fortress assignments](map-detail/fortress.md)

**Fortress · unregistered · 0 published fragments**

**Small plan and diagonal corners.** Work at native pixels with nearest-neighbor zoom. Bound the building before reviewing the legend. Compare the lower-left angled room with the exposed roof on 2F.

| Sheet | Start (px) | S/B/W/H | First inspection and local check |
|---|---|---|---|
| 1F · 1 · `fortress-1.jpg` | 885,535 | 70/8/0/6 | Trace the clipped corner sequence and inspect the narrow center-left parallel runs. Check the long light island in the upper-right patterned room. |
| 2F · 2 · `fortress-2.jpg` | 900,425 | 70/11/0/4 | Check the rounded dark center and adjoining narrow strips for a stair turn. Distinguish sunlit lower roofs from upper floor volumes. |
| Roof · 3 · `fortress-3.jpg` | 940,475 | 11/9/0/2 | Inspect the central open rectangle, outer coping and bright equipment individually. Reject field boundaries and legend marks. |

## hereford

[Open Hereford Base assignments](map-detail/hereford.md)

**Hereford Base · unregistered · 0 published fragments**

**Legend contamination control.** Overlay the lower-right key on all five sheets. On Roof the entire wall endpoint box falls on the key. Use it as a negative fixture before tracing the much smaller building.

| Sheet | Start (px) | S/B/W/H | First inspection and local check |
|---|---|---|---|
| B · 1 · `hereford-1.jpg` | 1000,625 | 29/6/0/4 | Check the long narrow left strip against the 1F landing. Inspect isolated blocks in the gold-lit room at right without tracing the light pool. |
| 1F · 2 · `hereford-2.jpg` | 1030,675 | 35/10/0/2 | Check the bottom projection and the thin central return for a stair mouth. Isolate the pale short rectangle in the right lower room. |
| 2F · 3 · `hereford-3.jpg` | 1050,640 | 31/9/0/1 | Compare the red right bay with the level above. Look for end posts on the central angled run and exclude the gold square. |
| 3F · 4 · `hereford-4.jpg` | 1015,620 | 29/7/0/5 | Separate the long horizontal divider from the repeated brown shapes above it. Check the hatch symbols before proposing any open edges. |
| Roof · 5 · `hereford-5.jpg` | 1010,650 | 6/1/0/1 | Inspect the actual upper surface at the building location. Review the seven spans and one hatch against the legend at x1192–1276, y763–861 including padding. |

## house

[Open House assignments](map-detail/house.md)

**House · unregistered · 0 published fragments**

**Domestic furniture and short stair turns.** Use the basement vehicle and the upper furniture as scale checks only. Compare the left projection on both residential levels before tracing the stair enclosure.

| Sheet | Start (px) | S/B/W/H | First inspection and local check |
|---|---|---|---|
| B · 1 · `house-1.jpg` | 935,315 | 48/19/4/2 | Trace the angled vehicle-like form separately from the long dark worktop above it. Keep its approach clear and inspect the lower-left narrow band. |
| 1F · 2 · `house-2.jpg` | 635,410 | 58/14/7/8 | Follow the two parallel runs in the left bay to the dark opening. Inspect the small repeated central cluster and pale lower-right L for seating. |
| 2F · 3 · `house-3.jpg` | 785,220 | 60/31/4/4 | Check the dark upper run with its light border for an exposed landing. Trace the diagonal pale pair in the bottom room independently of the striped floor. |
| Roof · 4 · `house-4.jpg` | 825,440 | 0/33/0/0 | Map ridges, valleys and eaves as separate outlines. Audit the distant left and right yard features before using any of the 33 spans. |

## kafe

[Open Kafe Dostoyevsky assignments](map-detail/kafe.md)

**Kafe Dostoyevsky · fitted · 15 published fragments**

**Open upper edge and window control.** Compare 2F center with the 3F U. Review amber exterior stripes separately from interior railing cues. Preserve the published fit and the sole 2F window detection as a comparison.

| Sheet | Start (px) | S/B/W/H | First inspection and local check |
|---|---|---|---|
| 1F · 1 · `kafe-1.jpg` | 1055,520 | 22/13/0/4 | Trace the gray room islands and narrow dark block below the patterned upper room. Check whether the parallel bands at right end at a landing. |
| 2F · 2 · `kafe-2.jpg` | 1040,450 | 18/11/1/3 | Separate the long red top bar, three bright squares and dark center. Compare the inner edge to the U above and the left lower diagonal markings. |
| 3F · 3 · `kafe-3.jpg` | 1065,485 | 20/9/0/1 | Inspect the bent dark outline across the central stripes. Split the long run from its legs and compare the open ends against 2F before choosing counter or guard. |
| Roof · 4 · `kafe-4.jpg` | 1060,460 | 0/3/0/0 | Inspect the short bright projection and roof rim. Check each of the three spans against the cornice without extending a railing around the entire roof. |

**Climb checks**  1F→2F × 6 near (1132,568), 6 climbs · 2F→3F × 6 near (1131,568), 5 climbs · 3F→Roof × 3 near (962,577), 2 climbs.

## kanal

[Open Kanal assignments](map-detail/kanal.md)

**Kanal · fitted · 35 published fragments**

*Floor names changed 2026-12-17 (sheet numbers did not): the rows below say 1F, 2F, 3F for what the app now calls B1, 1F, 2F. [Why](MAP3D.md#kanal-floor-names-2026-12-17).*

**Two buildings and bridges.** Resolve the documented 35 published versus 30 trial flight discrepancy in a separate evidence task. Until reviewed, trace connector edges in pixels only. Do not infer a link across the dark gap.

| Sheet | Start (px) | S/B/W/H | First inspection and local check |
|---|---|---|---|
| B · 1 · `kanal-1.jpg` | 910,505 | 6/1/0/0 | Check both legs of the isolated L against the left building above. Leave the surrounding black area unfilled. |
| 1F · 2 · `kanal-2.jpg` | 1080,455 | 42/11/0/1 | Trace the diagonal dark island in the right wing. Check the narrow left-wing strips and the exposed right perimeter independently. |
| 2F · 3 · `kanal-3.jpg` | 1000,540 | 51/19/2/0 | Follow both sides of the lower bridge between buildings. Split at each threshold. Test the round object in the left red room and pale banks in the right room. |
| 3F · 4 · `kanal-4.jpg` | 1010,430 | 25/10/1/0 | Compare the higher connector with the one below. Separate the bent gray fixture from striped floor and inspect the detached lower-left box. |
| Roof · 5 · `kanal-5.jpg` | 1090,455 | 0/0/0/0 | Inspect the two independent roof masses and round plant on the right. No emitted walls here. Do not span the gap with a single slab patch. |

**Climb checks**  1F→2F × 15 near (855,397), 13 climbs · 2F→3F × 14 near (960,397), 11 climbs · 3F→Roof × 6 near (937,446), 6 climbs.

## lair

[Open Lair assignments](map-detail/lair.md)

**Lair · fitted · 25 published fragments**

**Stair overlap and ambiguous marks.** Start at world XY (41.75,14.75) on the 1F to 2F control. Keep published and trial projections separate. Investigate registration before adding a guard or hiding any wall.

| Sheet | Start (px) | S/B/W/H | First inspection and local check |
|---|---|---|---|
| B · 1 · `lair-1.jpg` | 865,438 | 101/7/15/0 | Preserve the blue pair and three walk-through marks. Inspect the repeated central partitions and the eastern detached runs for fixture banks versus architecture. |
| 1F · 2 · `lair-2.jpg` | 975,560 | 148/11/5/0 | Keep the green strip shallow. Inspect the right-side narrow bands and compare stair cells with both ends of the red central cross. |
| 2F · 3 · `lair-3.jpg` | 805,470 | 82/10/9/0 | Keep both pale strips flat. Examine the angled upper-left spur and the red room edge near the climb in separate crops. |
| Roof · 4 · `lair-4.jpg` | 960,470 | 0/0/0/0 | Compare the light center mass and dark cutbacks with the outline below. No emitted walls. Check for plant silhouettes without extruding surrounding rock. |

**Climb checks**  B→1F × 10 near (997,592), 4 climbs · 1F→2F × 14 near (967,570), 6 climbs · 2F→Roof × 1 near (942,531), 3 climbs.

## nighthaven

[Open Nighthaven Labs assignments](map-detail/nighthaven.md)

**Nighthaven Labs · fitted · 7 published fragments**

**Symbols and stepped wings.** Mark every question-mark icon as excluded. Match the offset upper-right wing across floors using its walls before comparing repeated horizontal strips.

| Sheet | Start (px) | S/B/W/H | First inspection and local check |
|---|---|---|---|
| B · 1 · `nighthaven-1.jpg` | 920,480 | 32/11/1/3 | Inspect the cyan central island and three blue forms to its right. Keep the two large icon regions out of the trace. |
| 1F · 2 · `nighthaven-2.jpg` | 1055,295 | 63/22/2/4 | Test stacked pale bands against the upper wing for treads versus glazing. Inspect the oval center and short green islands clear of symbols. |
| 2F · 3 · `nighthaven-3.jpg` | 1020,295 | 50/16/2/2 | Compare band endpoints with 1F. Trace the isolated object in the tall right red room and inspect the edge above the lower-left blue bay. |
| Roof · 4 · `nighthaven-4.jpg` | 890,485 | 77/3/0/1 | Separate white diagonal framing from the roof below. Audit 80 spans for frame, legend and shoreline contamination before adding equipment. |

**Climb checks**  B→1F × 2 near (1043,497), 5 climbs · 1F→2F × 5 near (1042,526), 12 climbs.

## oregon

[Open Oregon assignments](map-detail/oregon.md)

**Oregon · fitted · 15 published fragments**

**Disconnected wings and tower.** Use only adjacent named levels. Keep the missing 3F band visible in the audit. Never join 2F straight to Roof. Review the west detached block independently.

| Sheet | Start (px) | S/B/W/H | First inspection and local check |
|---|---|---|---|
| B · 1 · `oregon-1.jpg` | 860,390 | 54/12/9/5 | Inspect the narrow red turn, blue banks and left zigzag approach. Check the pale lower room island for a bounded top. |
| 1F · 2 · `oregon-2.jpg` | 695,480 | 86/50/18/17 | Trace the dark island on the checkerboard and test the repeated bands at the right tower neck. Keep hatch grids flat. |
| 2F · 3 · `oregon-3.jpg` | 940,345 | 54/23/11/17 | Check the narrow tower link, side strip and turn. Inspect the short rectangles in the red block and leave the roof gap to the western rooms open. |
| 3F · 4 · `oregon-4.jpg` | 945,250 | 10/6/1/2 | Compare inner and outer square borders and the lower-level image inside. Record possible void edges without cutting the slab on an unbanded floor. |
| Roof · 5 · `oregon-5.jpg` | 940,250 | 0/0/0/0 | Check the tower cap against the 3F ring. Separate the long roofs, connecting strip and courtyard. Zero spans does not establish a flat roof. |

**Climb checks**  B→1F × 5 near (887,257), 15 climbs · 1F→2F × 10 near (705,643), 17 climbs.

## outback

[Open Outback assignments](map-detail/outback.md)

**Outback · fitted · 5 published fragments**

**L-shaped plan with three elevation bands.** Separate the inside elbow from the outdoor slope. Check the [reviewed rail and stair limits](REPLAY_SCENES.md) before extending any run.

| Sheet | Start (px) | S/B/W/H | First inspection and local check |
|---|---|---|---|
| 1F · 1 · `outback-1.jpg` | 820,445 | 76/30/9/8 | Inspect the vehicle-like form at the elbow, upper-left islands and repeated rows at the bottom. Check the inside edge of the turn for a partial divider. |
| 2F · 2 · `outback-2.jpg` | 825,330 | 63/17/12/4 | Trace the paired circular insets in the red room and the dark rectangle to their left. Inspect the boundary above the lower blue bay for a guard. |
| Roof · 3 · `outback-3.jpg` | 945,390 | 5/11/0/0 | Compare the tan and rust wings and trace only bounded plant. Review the 16 spans projecting into the yard below the left wing. |

**Climb checks**  1F→2F × 5 near (572,252), 36 climbs on the strongest fragment.

## plane

[Open Presidential Plane assignments](map-detail/plane.md)

**Presidential Plane · unregistered · 0 published fragments**

**Fuselage versus wing markings.** Start with a narrow cabin mask around y530. Audit repeated wing and apron spans across all four sheets. Use the aisle as a clearance check and avoid inferring seat counts.

| Sheet | Start (px) | S/B/W/H | First inspection and local check |
|---|---|---|---|
| B · 1 · `plane-1.jpg` | 965,530 | 103/5/0/0 | Inspect the dark blue rectangular bays and stops at each end. Check short transverse bands against the main deck before calling them steps. |
| 1F · 2 · `plane-2.jpg` | 1000,530 | 99/7/0/0 | Separate the green bay, repeated modules and gold symbols. Test the aisle between the banks and trace the entry breaks at the cabin sides. |
| 2F · 3 · `plane-3.jpg` | 1010,530 | 116/0/0/0 | Compare the long red strip and short cross partitions with 1F. Inspect the change of width near the nose for a landing. |
| Roof · 4 · `plane-4.jpg` | 1000,530 | 78/0/0/0 | Check the white crown against the cabin strip. Audit the 78 spans for shared wing edges and ground vehicles. Keep the curved shell schematic. |

## skyscraper

[Open Skyscraper assignments](map-detail/skyscraper.md)

**Skyscraper · unregistered · 0 published fragments**

**Multiple detached outlines.** Bound the occupied rooms separately from the helipad, paths and two small top squares. Review red lower surfaces at the right before tracing open gallery returns.

| Sheet | Start (px) | S/B/W/H | First inspection and local check |
|---|---|---|---|
| 1F · 1 · `skyscraper-1.jpg` | 915,540 | 206/82/12/3 | Inspect the center neck and its narrow pale strip. Trace the warm right-hand room island and check the far-left outer line against the helipad. |
| 2F · 2 · `skyscraper-2.jpg` | 740,460 | 208/68/17/6 | Check the light rectangles in the violet room, the dark inset immediately right and the central long opening edge. Keep the connector entrances clear. |
| Roof · 3 · `skyscraper-3.jpg` | 915,435 | 156/23/0/0 | Separate pitched roof ridges from terrace edges. Audit the 179 spans including both image margins before proposing parapets. |

## stadiumalpha

[Open Stadium Alpha assignments](map-detail/stadiumalpha.md)

**Stadium Alpha · approximate · 0 published fragments**

**Track markings and central neck.** Use sheet 4 for B and 5 for Roof. Exclude track lane lines. Keep the two-band approximate registration separate from Bravo and request a saved registration source before replay placement.

| Sheet | Start (px) | S/B/W/H | First inspection and local check |
|---|---|---|---|
| B · 4 · `stadiumalpha-4.jpg` | 930,600 | 24/1/0/0 | Inspect the narrow cross-shaped path, short stubs and curved lower corner. Do not fill black areas or continue the exterior lane marks. |
| 1F · 2 · `stadiumalpha-2.jpg` | 970,565 | 51/24/5/10 | Check the repeated dark forms along the central red room and the L above them. Compare the narrow right projection with the level above. |
| 2F · 3 · `stadiumalpha-3.jpg` | 985,490 | 54/12/5/5 | Test the four light pools for actual bounded furniture. Follow the thin neck to the left block and mark possible open sides separately. |
| Roof · 5 · `stadiumalpha-5.jpg` | 980,525 | 9/0/0/0 | Compare the colored roof areas with the rooms below. Audit the nine far-left track spans before introducing roof detail. |

## stadiumbravo

[Open Stadium Bravo assignments](map-detail/stadiumbravo.md)

**Stadium Bravo · unregistered · 0 published fragments**

**Central logo and raised walkways.** Use sheet 4 for B and 1 for Roof. Compare the center emblem across both. Avoid promoting field markings, shadows and temporary-looking color blocks.

| Sheet | Start (px) | S/B/W/H | First inspection and local check |
|---|---|---|---|
| B · 4 · `stadiumbravo-4.jpg` | 990,555 | 44/1/3/0 | Trace the curved opposing tips and lower horizontal run separately. Check whether the central circle is only painted. |
| 1F · 2 · `stadiumbravo-2.jpg` | 915,510 | 58/19/10/8 | Check the thin horizontal passage and blue band at its left for a stair throat. Isolate rectangular fixtures in the upper-right striped room. |
| 2F · 3 · `stadiumbravo-3.jpg` | 910,405 | 62/15/12/2 | Test the angled white blocks and repeated green units in the upper rooms. Inspect both edges of the center crosswalk without closing its branches. |
| Roof · 1 · `stadiumbravo-1.jpg` | 945,510 | 23/0/0/0 | Inspect the white circular marking and adjacent frame. Separate the 23 spans from field paint and exterior structures. |

## themepark

[Open Theme Park assignments](map-detail/themepark.md)

**Theme Park · unregistered · 0 published fragments**

**Angled corridors and overlay rejection.** Compare the clipped lower-left rooms and central runs across both levels. Exclude the repeated red diagonal overlay before looking for parallel stair bands.

| Sheet | Start (px) | S/B/W/H | First inspection and local check |
|---|---|---|---|
| 1F · 1 · `themepark-1.jpg` | 605,550 | 77/26/15/3 | Inspect the bent dark fixture along the angled room. Trace the central repeated square groups and check the thin vertical passage just left of them. |
| 2F · 2 · `themepark-2.jpg` | 770,435 | 68/46/17/6 | Check the narrow central channel and square symbol. Inspect the circular feature to the right and the dark elbow below it for raised edges. |
| Roof · 3 · `themepark-3.jpg` | 815,425 | 1/124/0/0 | Inspect the pale rectangular rooftop units and stepped west outline. Review the 125 spans extending well beyond the building before tracing any perimeter. |

## tower

[Open Tower assignments](map-detail/tower.md)

**Tower · unregistered · 0 published fragments**

**Radial boundary and upper void.** Use short chords along the curved outer ring. Compare the dark central strip on 2F with the square rooms beneath it. Avoid copying radial lighting as posts.

| Sheet | Start (px) | S/B/W/H | First inspection and local check |
|---|---|---|---|
| 1F · 2 · `tower-2.jpg` | 770,385 | 94/56/0/11 | Inspect the large square inset and flanking small forms. Trace the angled upper booths separately from the outer rim and check the lower central threshold. |
| 2F · 3 · `tower-3.jpg` | 820,370 | 90/26/0/12 | Check both long sides of the central strip and its end returns. Inspect the round right island and angled bottom-left console without covering hatch markers. |
| Roof · 4 · `tower-4.jpg` | 815,430 | 2/0/0/0 | Inspect the long flat strips, small vent-like shapes and circular perimeter. Check the two far-right spans against the actual disk. |

## villa

[Open Villa assignments](map-detail/villa.md)

**Villa · fitted · 12 published fragments**

**Offset wings and skipped sheet.** Use 1, 3, 4 and 5 in floor order. Inspect the narrow waist where the wings meet. Check the result in the existing Villa round 5 recap if locally available.

| Sheet | Start (px) | S/B/W/H | First inspection and local check |
|---|---|---|---|
| B · 1 · `villa-1.jpg` | 1190,280 | 33/2/1/1 | Trace the two angled forms in the right bay and inspect the slim central passage. Distinguish the isolated lower-left block from its shadow. |
| 1F · 3 · `villa-3.jpg` | 1050,365 | 65/24/9/12 | Compare the narrow connector to 2F. Inspect the dark red bar and the bright long rectangle above it as separate fixtures. |
| 2F · 4 · `villa-4.jpg` | 1060,370 | 44/39/4/14 | Check the rim where the two blocks meet and inspect the top-right bright inset. Verify open space around the pale pair in the lower wing. |
| Roof · 5 · `villa-5.jpg` | 1060,365 | 0/0/0/0 | Compare the overlapping pitched forms and recessed connector against the footprint below. Keep ridgelines flat pending height evidence. |

**Climb checks**  B→1F × 5 near (1176,231), 8 climbs · 1F→2F × 7 near (1100,375), 4 climbs.

## yacht

[Open Yacht assignments](map-detail/yacht.md)

**Yacht · unregistered · 0 published fragments**

**Narrow decks and tapering ends.** Align each printed deck independently. Audit the change in width before proposing rails and preserve breaks around boarding points. Keep sea ice and water outside the geometry.

| Sheet | Start (px) | S/B/W/H | First inspection and local check |
|---|---|---|---|
| B · 1 · `yacht-1.jpg` | 695,490 | 35/6/0/0 | Check the long dark group in the red bay and short bright vertical run to its right. Separate the narrow upper corridor from the masked hull. |
| 1F · 2 · `yacht-2.jpg` | 845,460 | 60/21/0/0 | Inspect the pale central island and right green inset. Check the narrow parallel strip at left against both adjacent decks. |
| 2F · 3 · `yacht-3.jpg` | 965,480 | 50/12/1/0 | Compare the dark oblong and curved lower return. Trace the perimeter at the right end in short sections and preserve the small blue recess. |
| 3F · 4 · `yacht-4.jpg` | 1015,480 | 26/7/1/1 | Check the rounded end against the deck below. Inspect the isolated light rectangles and central step-like band separately from the gold squares. |
| Roof · 5 · `yacht-5.jpg` | 980,495 | 15/0/0/0 | Follow the curved white lip and dark inset. Test the 15 spans against trim and shadow before treating any as a continuous guard. |
