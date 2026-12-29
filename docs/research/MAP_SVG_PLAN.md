# Vector 2D floor plans

Status: **the vector plan is now the default on all 27 maps** in 2D where plan geometry is available. Nighthaven and Chalet were the original pilot maps. The implementation was checked in the running app on one saved Nighthaven match and has not been checked against in-game footage.

Floor names in the earlier audit tables below follow the geometry when each audit ran. Kanal's sheets 2, 3 and 4 were renamed **B1/1F/2F** on 2026-12-17 ([why](MAP3D.md#kanal-floor-names-2026-12-17)), so older Kanal floor labels in those tables read one level high.

## What the user sees

| View | Control |
|---|---|
| Match Review → Replay map | **Plan → Vector**, beside Registered plan / Sheet / Off |
| Match Review → Plan reference | **Vector plan / Official sheet**, with **Download SVG** |
| 3D & Aim → Top-down tracks | **Vector plan** button |

The choice is remembered per map in the viewer's browser. Previously saved **Official sheet** choices still apply, and views fall back to their existing sheet or grid when vector geometry is unavailable. The 3D view still uses the official sheet.

## How it is built

The plan is generated in the UI at run time by [`vectorPlan.ts`](../../ui/src/lib/vectorPlan.ts), not by an offline Python generator with committed SVG files as first proposed. The wall corrections, legend masks, Nighthaven Lab stair override and interior traces already live in TypeScript. Building there keeps one copy of each, and a rebuilt map JSON cannot leave a stale SVG behind.

- **Walls, windows and the footprint** come from the selected floor in `research/map3d/<slug>.json` after the same display corrections the 3D view applies. The vector no longer draws the lower floor's walls through it. Walls are drawn 0.25 m (solid) and 0.15 m (breakable). Those are drawing choices, not measurements. Breakable walls are solid amber, as in 3D. Dashed amber means uncertain geometry. Doorways have mint jambs and an open threshold; windows have a blue double line; a dotted blue line marks an exterior opening whose sheet does not show whether it is a door or a window. See [the official-sheet review](#official-sheet-review-2026-12-19). Other gaps have no type.
- **Hatches** come from the checker symbol on the official sheet, at its printed position and size ([`planSheetData.ts`](../../ui/src/lib/planSheetData.ts)), not from the published `floor.hatches` ([why](../KNOWN_ISSUES.md#published-hatches-include-furniture)).
- **Stairs** come from saved climbs, plus the [stairs the sheets print](#printed-stairs-2026-12-20) where no climb was saved. The rest of this bullet is about the mined flights. Incoming flights show the upper landing approach, not the full lower flight. Tread lines follow the registered sheet axes, including on rotated fits; the footprint and centerline still come from saved climb cells. The symbol is not a measured tread layout.
- **Objective diamonds** appear only for the round's decoded site. Nighthaven's positions come from the sheet.
- **Unregistered maps** draw strokes and a greyed scale bar from the estimate below. Where the two cues disagree the plan says **Scale unknown**.
- **Room names** and bomb spots on maps other than Nighthaven come from [RainbowReplays](ROOM_LABELS.md).
- **Roofs show the official sheet.** Their sheets print almost no walls, so a traced roof was stray fragments, and Kanal, Lair, Oregon and Villa had no roof walls at all. The vector roof draws only when the picture is not installed, and the Vector toggle is hidden there.
- Not built: a north arrow. The official image is still what the 3D view textures its floor with, and what the match gallery banners show.

## Official-sheet review (2026-12-19)

Display only. No published map JSON, stair sidecar, track or candidate changed. Everything is keyed by map and sheet in 1600x900 official-sheet pixels, so it applies to fitted, approximate and unregistered maps alike. The 2D plan, the 3D view and Team Recap's breach detection all read the same result. Nothing was checked against in-game footage.

**Scenery.** Reviewed outlines in [`clutter.ts`](../../ui/src/aim/theater/details/data/clutter.ts) drop traced vehicles, wings, city roofs, stands and roof plant. A stroke goes only when both ends are inside one outline. There is no footprint clip, so Kanal's two buildings, the Coastline deck, Lair's tunnels and the Villa colonnade stay. Close Quarter, Plane and Skyscraper also get a tighter floor fill.

**Openings and false breakable strokes.** [`sheet_review.py`](../../research/map3d/sheet_review.py) reads the printed pixels and writes [`sheetReviewData.ts`](../../ui/src/aim/theater/sheetReviewData.ts). Hand decisions are in [`review/openings.json`](../../research/map3d/review/openings.json).

- An automatic opening needs a printed slot or exterior gap and a matching cue in the [RainbowReplays](ROOM_LABELS.md) drawing. That drawing states no game build and omits real structures.
- An interior slot with a matching doorway cue is a door. A double line can mark a window. Other exterior marks stay `opening` when the print cannot distinguish a door from a window.
- 254 of the 684 openings are hand entries, including all of Hereford's: a dark slot with jamb ticks and floor on both sides. Most have no second cue.
- The hand review records 39 explicit exclusions for shafts, spans across open floor and spans on unbroken walls. An opening with no drawn wall or opening within 10 px of either end is dropped.
- A solid wall under an opening is cut. A breakable panel is never cut.
- An amber stroke stays if it is hazard dashes, if the second drawing has a breakable line there, or if a saved crossing or destruction cluster is within 0.5 m. One on a printed white wall becomes solid. One beside solid wall that is already drawn (within 0.6 m along 80% of its length), or on no printed wall, is removed, whether or not it also sits on white print. Where only the second drawing has a wall, the stroke stays.

Result, including the openings on the walls added below: 423 doors, 260 `opening` and one window (684 in all); 371 amber strokes removed, 22 made solid, 15 kept for saved replay evidence.

### Walls the first tracing missed (2026-12-20)

Display only, in the same layer. Nothing was checked against in-game footage.

[`wall_additions.py`](../../research/map3d/wall_additions.py) proposes walls from two sources:

- A wall line in the second drawing that lies on the sheet's own white ink (solid), or a `soft` line on printed hazard dashes (breakable). The second drawing says where to look. The sheet's ink decides where the wall starts and ends, so a printed doorway, window or gap ends it.
- A polyline traced by eye in [`review/walls.json`](../../research/map3d/review/walls.json), for what the second drawing lacks or flattens. This covers Hereford, Close Quarter and the bent and slanted walls. A flattened stroke it replaces is listed under `drop`.

Added walls are not drawn over a wall that is already there, across a hatch or a stairwell, or across a reviewed passage. Where a traced shell leaves a gap at an exterior opening the second drawing lists, and the print shows no wall there, the gap is marked `opening` or `window`.

**Saved replay veto.** On fitted maps with saved tracks, a solid candidate that a same-floor step crosses is refused. If the crossings sit at one end, the end is trimmed. If they sit at a printed doorway, the wall is split there. A breakable candidate that players cross is kept, because walls get opened during rounds. A panel crossed routinely is first split at a printed opening, when there is one. Saved steps come from the collected files under `out/map3d/contacts` and from the committed [track archive](../../research/map3d/tracks), which holds matches the first folder does not. Coverage differs: Calypso has one match of 4 rounds, so little there could be refused. Stadium Alpha's fit is only approximate, so it has no veto.

Result: 500 solid and 221 breakable spans added, 91 drawn strokes replaced or removed, and 65 solid candidates refused. The removals include three stair treads traced as walls on Nighthaven 1F.

| Map | Solid refused | Breakable kept although routinely crossed |
|---|---:|---:|
| Bank | 7 | 19 |
| Border | 12 | 5 |
| Chalet | 10 | 1 |
| Clubhouse | 10 | 6 |
| Coastline | 2 | 0 |
| Consulate | 2 | 3 |
| Fortress | 14 | 13 |
| Kafe | 0 | 10 |
| Kanal | 2 | 0 |
| Lair | 1 | 1 |
| Nighthaven | 1 | 1 |
| Outback | 1 | 0 |
| Villa | 3 | 5 |

The counts are candidates, so one wall can appear twice (once from each source). Also 15 ends were trimmed, 1 walls were split at a printed opening, and 39 breakable walls with a few crossings were kept.

The first version refused a breakable panel that saved players crossed routinely (3 or more matches and 6 or more player-rounds). That removed real site walls, such as Clubhouse Cash/CCTV, because players open the same panels most rounds. Crossings now never remove a breakable panel. Amber only means "can be broken", so a standing panel drawn there does not claim the route was closed. Two Kafe 1F panels are rejected by hand, because they lay across routes an earlier review had confirmed open.

A printed solid wall on Villa B (sheet x 1069–1115, y 312) stays out: 8 matches and 80 player-rounds cross it (an earlier count of 57 merged rounds, see the second review below). The cause is unresolved. The full list is written to `out/map-accuracy/sheet_review.json` when the generator runs.

### Results of both steps

**Scoreboard** ([`plan_scoreboard.py`](../../research/map3d/plan_scoreboard.py)), 66 floors that have a second drawing. It measures agreement with that drawing, not with the game.

| Measure | Before | Openings review | Added walls (2026-12-21) |
|---|---:|---:|---:|
| Drawn wall (m) | 28,040 | 24,889 | 26,522 |
| Extra: we draw it, they do not (m) | 10,634 | 7,845 | 8,382 |
| Outside their building outline (m) | 5,341 | 3,030 | 3,133 |
| Amber without their breakable support (m) | 1,452 | 782 | 979 |
| Missing: they draw it, we do not (m) | 7,686 | 7,842 | 6,256 |
| Of that, inside marked openings (m) | — | 354 | 357 |
| Their doors: shown / gap / blocked | 103 / 354 / 60 | 259 / 234 / 24 | 285 / 206 / 26 |
| Their exterior openings we mark, of 517 | 103 | 259 | 285 (11 door, 98 window, 176 `opening`) |

- `extra` rises on Plane (1F +115 m, 2F +81 m, B +55 m), Tower (2F +98 m, 1F +89 m), and by 11 m or less on Kanal 3F, Villa 1F, Fortress 1F, Lair 1F and 2F, Yacht 1F and 3F, Bank 2F and Border 2F. No floor rises by more than the length of added wall that the second drawing lacks. These are hull, shell, tunnel and partition lines the sheet prints.
- Unsupported amber rises with hazard walls the second drawing lacks (Plane, Fortress, Bank 1F, Villa).
- 26 of their doors are blocked, against 24 in the openings review. The first pass found an unbroken printed wall at four of them (Plane 1F two, Oregon 1F, Emerald Plains 1F). The others were not re-examined.
- Tower's exterior openings are now marked: 17 of 17 on 1F. On 2F, 18 of 19 are within 1.1 m (10 within the scoreboard's 0.45 m). Plane's are mostly not: 1 of 7, because the rest sit on unbroken printed hull or where nothing is printed.
- Consulate 2F `missing` net of openings rose 2.2 m. The second drawing draws straight chords across the round bay.
- In the openings review, `missing` rose 0.7 m on Favela 1F, 0.3 m on Skyscraper 2F and 0.1 m on Calypso B beyond the marked openings, all beside a cut.

`missing` net of openings barely moved on Lair (all three floors), Calypso B, Clubhouse B and 2F, Chalet 2F, Consulate 2F and Nighthaven 2F. The overlays show their printed walls were already drawn. What remains is second-drawing offsets, lines with no printed ink, or candidates refused by saved tracks. Close Quarter and Hereford have no second drawing and are not scored.

**Breach check.** The [saved-crossing audit](../../research/map3d/audit_breach_passages.mjs) was run before and after each step. The openings review changed 6 of 335 lanes, all of them saved crossings through a wall drawn solid that a printed slot now cuts (Oregon B, four lanes; Coastline 2F, two). The added walls changed none of the 335 lanes and none of the 310 clusters. The 2026-12-21 review changed none of the 335 lanes, 310 clusters or 297 prioritized gaps against the pass-1 audit (`out/map-accuracy/p1/audit.json`) and left every status count the same. That is a narrow result: lanes are keyed on published walls, so an added wall across a saved route does not show up as a lane. The veto and the crossing check are what protect routes.

**Crossing check** ([`wall_crossings.py`](../../research/map3d/wall_crossings.py)): saved same-floor steps through displayed solid walls, per 1,000 steps, before and after the added walls. It may rise by 0.1 at most.

| Map | Rounds | Before | After |
|---|---:|---:|---:|
| Bank | 76 | 1.75 | 1.70 |
| Border | 75 | 1.01 | 1.01 |
| Calypso | 4 | 3.74 | 3.74 |
| Chalet | 152 | 0.94 | 0.94 |
| Clubhouse | 150 | 2.17 | 2.17 |
| Coastline | 35 | 4.08 | 4.08 |
| Consulate | 39 | 1.57 | 1.56 |
| Fortress | 77 | 0.90 | 0.90 |
| Kafe | 115 | 0.23 | 0.23 |
| Kanal | 11 | 1.04 | 1.00 |
| Lair | 122 | 1.35 | 1.34 |
| Nighthaven | 99 | 1.44 | 1.10 |
| Oregon | 23 | 1.27 | 1.24 |
| Outback | 20 | 7.07 | 7.07 |
| Villa | 64 | 0.91 | 0.91 |

**Limits.**

- The solid walls refused by saved tracks, above.
- Plane's exterior openings are mostly unmarked.
- Most small Kafe interior doorways and the Fortress slots that are unreadable at 1600x900 stay unmarked.
- A printed door beside a wall that is still missing is not marked.
- Left out as ambiguous: the red and black line-of-sight walls on Plane and Yacht, the bottom-left diagonal of the Fortress 1F hex room (a dark bench), and the small rounded corners on Stadium Alpha.
- Bank 2F's curved lobby wall stays as two straight strokes, because saved steps cross the traced curve. Its south-east diagonal is traced on the inner face, because two saved steps end inside the printed wall.
- Left as drawn because the print is ambiguous: Clubhouse roof units, Consulate and Calypso roof parapets, the Oregon 3F outline, the Nighthaven roof, a Clubhouse 2F planter ledge, the Border 1F porch, Yacht hull edges and balcony strokes, some amber furniture and hatch borders on Tower, and amber on Favela outdoor scenery.

**Regenerate** (needs the local sheets, the saved crossing files under `out/` and the track archive):

```powershell
cd ui
node --experimental-strip-types scripts/export-plan-geometry.mjs --base
cd ..
$env:PYTHONPATH = 'out/fitlibs'
python research/map3d/sheet_review.py --write
cd ui
node --experimental-strip-types scripts/export-plan-geometry.mjs
cd ..
python research/map3d/plan_scoreboard.py --json out/plans/score.json --overlays out/plans/overlay
```

For the crossing check, copy `out/plans/geometry.json` aside before a change, then run `python research/map3d/wall_crossings.py <copy> out/plans/geometry.json` with the same `PYTHONPATH`.

## Review corrections (2026-12-20)

The first review found that yellow furniture and floor could be read as breakable walls and that thin white partitions could be read as door slots. Automatic breakable additions now require alternating hazard ink along the retained span. The opening scan distinguishes thin white lines from slots and uses an alternate-plan cue for automatic interior marks. Removed confirmed false openings over continuous walls, including on Stadium Bravo, Fortress and Plane. Kept two visually confirmed marks on Coastline sheet 2 and three on Lair sheet 3 as explicit readings after the stricter scan hid them. Restored the Yacht 2F hull and seven printed breakable spans on Favela 3F, and left the printed slot open on Hereford sheet 2. Reviewed the confirmed examples and 55 added breakable spans on Bank and Fortress against the local Ubisoft sheets.

The generator refuses `--write` with missing contacts, unrecognized archive maps or insufficient fitted-map match/round coverage. It validates hand edits before writing and detects stale entries that fail to match the generated plan.

The 1,062-round solid-crossing audit across 15 fitted maps had a maximum increase of 0.04 crossings per 1,000 same-floor steps, on Bank, against the pre-fix review geometry. Coastline and Lair returned to their previous rates once their printed openings were restored.

On 30 saved 5 Hz matches (164 rounds across 14 fitted maps, builds 10079330 and 10050079), the same detector produced 144 wall-opening estimates with the sheet-review tables disabled and 191 with the final tables. The pre-fix review tables also produced 191 in this sample. Device-timed estimates rose from 18 to 24 with sheet review enabled. By map, totals before and after were Bank 4→16, Clubhouse 27→40, Fortress 4→9, Kanal 2→9, Border 10→13, Villa 11→14, Chalet 25→27, Kafe 15→16 and Calypso 0→1. Consulate, Coastline, Nighthaven, Oregon and Outback had identical counts. These counts measure the effect of the table on a fixed saved sample. Verifying individual breach timing or passability requires independent footage.

## Second review (2026-12-21)

Display only, same layer. A second reviewer found false breakable walls, false openings and doors across open floor. This pass looked at them again on enlarged crops of the official sheets. Nothing was checked against in-game footage or in the app.

**What was looked at.** All 224 breakable additions (220 kept plus 4 the hazard check refused) and the 438 automatic openings on contact sheets, 61 automatic solid additions, and every opening or wall that changed (listed below) on overlays of the final plan. The 254 hand openings and the 423 hand-traced solid spans were not re-read except where the review named them.

**Changes against the 2026-12-20 data.**

| | Removed | Added | Moved or retyped |
|---|---:|---:|---:|
| Openings (710 → 684) | 31 | 5 | 8 |
| Breakable walls | 10 | 7 | 3 |
| Solid walls | 4 | 1 | 2 |

- *Breakable removed:* Border 1 (721, 383), Clubhouse 3 (1029, 460), Consulate 3 (872, 542), Fortress 1 (855, 471), Kafe 2 (966, 461), Nighthaven 2 (865, 459), Skyscraper 1 (744, 507), Tower 2 (1061, 446; a wall 7 px below was already drawn), Villa 1 (1218, 240) and Villa 3 (1087, 303). Fortress, Border, Skyscraper and Consulate 3 had been added by the second drawing on yellow that is not alternating hazard ink; the hazard check now refuses them. Chalet 2's panel moved from y 799 to the printed wall at y 810, and Consulate 2's from x 898 to the real wall at x 889 (plus its solid corner).
- *Breakable added:* seven printed hazard walls on Favela 4 that no source had.
- *Solid removed:* Nighthaven 3 (993, 245) paving, Border 2 (1127, 487) furniture, Villa 4 (1098, 281) a wooden door frame, and Bank 2's (761–770, 329), which sat on an unbroken printed wall. The published Bank 2 stroke stays. Added: the Yacht 3 hull gap at x 872–900. Hereford 2 (1099, 631) now stops at y 641, where the print stops.
- *Openings removed:* spans on unbroken printed wall or across open floor on Calypso 1 and 3, Fortress 2, House 2 and 3, Plane 1 and 2, Skyscraper 1, Stadium Alpha 3, Stadium Bravo 2 and 3, Emerald Plains 2, Yacht 4, Border 2, Lair 3, Nighthaven 2, Theme Park 1 and 2, Tower 2. Spans moved to the printed slot: Border 2, Consulate 2, Emerald Plains 1, House 3, Outback 1, Plane 2, Stadium Alpha 3, Stadium Bravo 3. Added: Favela 4 (the hand door returns now its wall exists), Lair 1 (a door with jambs), Border 2 and House 3 slots.
- *Solid amber:* 20 strokes that were made solid although a solid wall already runs 4–9 px beside them (Clubhouse 2 x 606, House 3 y 482, Bank 1 y 326, Close Quarter 1 y 796 and 16 others) are now removed instead. They doubled the wall.

**The two checks that cannot be automatic.**

- *A thin white wall is not a gap.* The scan now labels a pure-white 2–3 px line with only anti-aliasing beside it as wall, and never accepts it as an opening. The first attempt also treated every light-grey 2–3 px mark as thin wall and refused doors that need a slot. That removed more than 100 real printed doors and windows (Border, Emerald Plains, Consulate, Kanal, Lair), so it was reverted. Measuring slot against floor contrast did not separate real slots from open gaps either: the two sets overlapped completely.
- *Doors across open floor.* The tool cannot tell a door from a wall gap by pixels alone. Where two aligned wall ends flank a gap it still proposes a door when the second drawing has a cue. Those were reviewed by eye and the false ones rejected (Theme Park 1, Tower 2, Nighthaven 2, Lair 3, Stadium Alpha 3 x 2, Theme Park 2, Border 2). A bare gap stays open and unmarked. A reader who finds another must add a `reject`.

**Generator safety.** `--write` now stops, with nothing written, on a missing `openings.json` or `walls.json`, a missing sheet image, missing contacts, an unresolved track archive, or saved coverage below the per-map minimum in [`review/coverage.json`](../../research/map3d/review/coverage.json). It also stops on an unknown map or sheet key, a malformed or off-sheet span, an entry in both `add` and `reject`, or a `reject`, `keepAmber`, `drop` or `add` that matches nothing. Twenty-six of the 52 track archives name their map only in the `map` field; they are resolved with the same helper as the rest. All 26 also exist in `out/map3d/contacts`, so the solid veto gives the same result as before.

- Saved crossings now come from the tracked [`review/crossings.json`](../../research/map3d/review/crossings.json) (33 floors, 1,443 points) instead of an untracked audit file. It was built from the same saved crossings and destruction clusters, on the reviewed plan before the sheet layer.
- The two generated files begin with a hash of their hand inputs and a hash of their body. A test fails when an input changes without regenerating, or when the file is edited by hand.
- A saved round has no number in its track file, so the old player-round count merged every round of a match into one. Identity is now the match, the round's place in it and the player. The corrected total is 7,039 player-rounds (4,359 before). Four note classes moved: "kept: crossed routinely" 65 → 69, "opened walls are crossed" 43 → 39. No generated table changed. Villa B's refused wall is crossed by 80 player-rounds, not 57.
- The doubled-amber and thin-white rules above are the only logic changes that alter output.

**More estimated breaches, on purpose.** Added breakable walls give the replay detector more panels to open. The sheets print them; saved tracks cross them; the cause of any one crossing is not known. On the saved 5 Hz sample from the previous section (30 matches, 164 rounds, 14 fitted maps) `automaticOpenings` finds 191 wall-opening estimates with the final tables and 144 without the sheet layer. This pass changed none of the 191: the counts match the 2026-12-20 tables map by map.

| Map | Matches | Rounds | Without sheet layer | Final |
|---|---:|---:|---:|---:|
| Bank | 1 | 8 | 4 | 16 |
| Border | 2 | 11 | 10 | 13 |
| Calypso | 1 | 5 | 0 | 1 |
| Chalet | 4 | 21 | 25 | 27 |
| Clubhouse | 3 | 16 | 27 | 40 |
| Coastline | 1 | 8 | 4 | 4 |
| Consulate | 2 | 9 | 12 | 12 |
| Fortress | 1 | 4 | 4 | 9 |
| Kafe | 4 | 23 | 15 | 16 |
| Kanal | 2 | 14 | 2 | 9 |
| Nighthaven | 3 | 16 | 13 | 13 |
| Oregon | 3 | 18 | 17 | 17 |
| Outback | 1 | 1 | 0 | 0 |
| Villa | 2 | 10 | 11 | 14 |
| **Total** | 30 | 164 | 144 | 191 |

Limits: this is the sample that has decoded 5 Hz documents, not every saved round. The reviewers measured roughly +400 to +450 on a larger set, mostly Bank, Fortress and Clubhouse, which fits the direction here but is not reproduced here. Estimates here are counted, not matched to footage, so they say how much the tables move the detector and not how often it is right. The wall estimates driven by sheet-added panels were spot-checked on the sheets: 17 of them on Bank 1, 2 and 3, Fortress 1 and 2 and Clubhouse 1 and 3 (for example Bank 2 (889–933, 483), Fortress 1 (853–874, 483), Clubhouse 3 (1036–1112, 564)) are printed yellow and black hazard walls. The 2026-12-21 check of the crossing rates (above) rose nowhere; Nighthaven fell from 1.44 to 1.10.

**How the change is guarded.** The 2D plan, the 3D view and the breach detector now take their plan from one helper, [`displayedPlan.ts`](../../ui/src/aim/theater/displayedPlan.ts), and a test fails if any of them builds its own or reads the hand-reviewed plan alone. Other new tests cover: the sheet's hatch and solid tables, false panels removing no solid wall, a doorway cutting solid walls only, the pinned number of strokes each scenery outline hides, the Nighthaven objective spans, every table key and span, unique detail ids, and in Python the saved-track veto, hazard-ink gate, thin-white label, amber twin rule, saved-crossing amber guard, each generator refusal, and the stale-data hash. Fifteen temporary mutations in a copy of the tree each made a test fail (listed in the handoff, not kept).

## Printed stairs (2026-12-20)

Display only, 2D only. Nothing was checked against in-game footage.

**Reading.** All 103 floor sheets were read by eye. [`review/stairs.json`](../../research/map3d/review/stairs.json) holds each straight or curved run as a centre line and a width, in sheet pixels, keyed by map and sheet. It has no field for height or climb direction. It also lists 86 things that look like stairs and are not drawn, each with a reason, and the sheets with no entry.

- A flight seen from an upper sheet through an open void is not recorded on that sheet.
- Outdoor steps count only where they give access to the building. Garden, grounds and roof-level steps are left out.
- Ladders, gratings, rails with uprights, a plane boarding ramp and floor paint are left out. So are stairwells too dark or coarse to show a tread. All of Fortress and Favela are in this case.

**Drawing.** `sheet_review.py --write` checks the readings and writes [`sheetReviewStairs.ts`](../../ui/src/aim/theater/sheetReviewStairs.ts). It stops on an unknown map or sheet, a malformed run or any extra field. [`sheetStairs.ts`](../../ui/src/aim/theater/sheetStairs.ts) projects the runs with the same sheet projector as the openings. The plan draws tread lines in the stair style, about 0.45 m apart. **The spacing is a symbol, not a step count.** There is no arrow, no tread fill and no upper-slab outline.

**No double drawing.** A run is left out when at least 34% of its tread marks lie within 1.2 m of a drawn mined flight that leaves or arrives on that floor. The split is clear on these readings: of 128 runs on maps with mined flights, 98 were fully covered, 26 not at all and 4 in between. One of the four is a borderline case: on Coastline 1F a short printed flight at sheet (963, 603) is half covered and is left out, although it may be a separate leg of that stairwell.

**Walls.** No printed tread crosses a displayed solid wall. Seventeen readings were narrowed or shifted by a few pixels to achieve this. Printed stairs feed nothing else: walls, openings, hatches, floor holes, breach detection and player support are unchanged.

**3D.** Printed stairs are not shown in 3D. The sheets give no height or direction. The 3D slab has no hole or rise at these places, so a flat mark would read as paint on a walkable floor, next to mined flights that do climb. This was not tried in a rendered view.

A run is one stretch of treads, so one stairwell is often two or three. **Roof floors show the official sheet**, so the 6 runs on the Border, Calypso, Emerald Plains, Nighthaven and Theme Park roofs are drawn only when that picture is missing. By default the app shows 136 runs on 37 floors.

| Map | Registration | Runs read | Runs drawn | Drawn per floor |
|---|---|---:|---:|---|
| Bank | fitted | 10 | 1 | 2F 1 |
| Border | fitted | 5 | 1 | Roof 1 |
| Calypso | fitted | 9 | 7 | B 1, 1F 3, 2F 2, Roof 1 |
| Chalet | fitted | 14 | 0 | |
| Close Quarter | unregistered | 25 | 25 | 1F 12, 2F 13 |
| Clubhouse | fitted | 16 | 4 | B 1, 1F 2, 2F 1 |
| Coastline | fitted | 6 | 1 | 1F 1 |
| Consulate | fitted | 8 | 0 | |
| Emerald Plains | unregistered | 13 | 13 | 1F 6, 2F 6, Roof 1 |
| Favela | unregistered | 0 | 0 | |
| Fortress | fitted | 0 | 0 | |
| Hereford | unregistered | 3 | 3 | 1F 1, 2F 1, 3F 1 |
| House | unregistered | 14 | 14 | B 2, 1F 7, 2F 5 |
| Kafe | fitted | 2 | 0 | |
| Kanal | fitted | 13 | 2 | 1F 2 |
| Lair | fitted | 7 | 4 | B 1, 1F 2, 2F 1 |
| Nighthaven | fitted | 13 | 2 | Roof 2 |
| Oregon | fitted | 12 | 1 | 1F 1 |
| Outback | fitted | 6 | 3 | 1F 1, 2F 2 |
| Plane | unregistered | 1 | 1 | B 1 |
| Skyscraper | unregistered | 16 | 16 | 1F 6, 2F 10 |
| Stadium Alpha | approximate | 10 | 10 | 1F 4, 2F 6 |
| Stadium Bravo | unregistered | 7 | 7 | 1F 4, 2F 3 |
| Theme Park | unregistered | 17 | 17 | 1F 9, 2F 7, Roof 1 |
| Tower | unregistered | 9 | 9 | 1F 5, 2F 4 |
| Villa | fitted | 7 | 0 | |
| Yacht | unregistered | 1 | 1 | 1F 1 |
| **Total** | | **244** | **142** | **42 of 103 floors** |

Of the 142 drawn runs, 116 are on maps with no mined flights and 26 add to mined ones. On 23 floors every run read was already mined. No run was read on 38 floors: 21 roofs, plus Favela B to 3F, Fortress 1F and 2F, Hereford B, Kafe 1F, Kanal B, Oregon 3F, Plane 1F and 2F, both Stadium B floors, and Yacht B, 2F and 3F. Some of these still show mined flights.

Regenerate with the commands for the [official-sheet review](#official-sheet-review-2026-12-19):

```powershell
cd ui; node --experimental-strip-types scripts/export-plan-geometry.mjs --base; cd ..
$env:PYTHONPATH = 'out/fitlibs'; python research/map3d/sheet_review.py --write
```

## Local comparison gallery

Export every plan to the ignored `out/plans/` folder and a browsable gallery at `out/plans/index.html` for side-by-side review:

```powershell
cd ui
node --experimental-strip-types scripts/export-vector-plans.mjs
```

The gallery pairs each generated SVG with the official sheet for the same floor, resolving the repo-local JPGs under `ui/public/blueprints/` relative to the page. Nighthaven Labs and Chalet come first, then the rest in catalogue order. A map jump list and a direct SVG link on every floor speed navigation. Images load lazily, and a floor with no local official JPG shows a placeholder instead of a broken image.

Pass one or more slugs to write the selected view only: those maps' SVGs and an `index.html` restricted to them.

```powershell
node --experimental-strip-types scripts/export-vector-plans.mjs nighthaven chalet
```

Run with no arguments again to regenerate the full gallery. Unknown slugs are skipped with a warning; if no known slug is given nothing is written.

## Scale audit (Phase 0)

Regenerate with `python research/map3d/scale_audit.py --write`. It needs the local official sheets.

**Source.** The local official sheets fetched by `fetch_blueprints.py` into `ui/public/blueprints/`. Their revision is not tied to a game build, and all hatch positions read from them are sheet-level, not observed in a match.

**Method.** For each cue, take its median size in sheet pixels per map. On fitted maps, multiply by the fitted metres per pixel to get a real size. To test a cue, predict each fitted map's scale from the median real size on the *other* fitted maps.

| Cue | Real size across fitted maps | Median error | Worst error | Verdict |
|---|---|---|---|---|
| Printed hatch checker | 2.11 m | 7% | 27% (Lair) | Usable as a rough estimate |
| Window width | 1.63 m | 20% | 36% (Clubhouse) | Too weak on its own |
| Doorway gap between wall ends | 1.77 m | 25% | 60% (Nighthaven) | Second opinion only |

The 7% is not a held-out figure: the detector's thresholds and same-size filter were tuned while watching these sheets. Treat the worst case, about ±25%, as the uncertainty. Two cues from the first proposal were not used: stair run length and track reach both depend on the fit they would be checking.

**Correction to the first proposal.** It said the hatch symbol was a fixed-size icon reading 0.98 m to 3.91 m. That was wrong. The spread came from the extractor counting rugs, sofas and planters as hatches. The printed symbol itself scales with the sheet.

**What this says about the fitted maps.** Most sheets are roughly to scale. **Lair, Nighthaven and Bank** read their hatches 15% to 35% larger than the other maps do (2.84 m, 2.76 m and 2.46 m). Either those sheets draw a bigger symbol or those fitted scales are too high. Their fits pass the wall-crossing audit, so nothing was refit then. The 2026-12-16 refit brought Bank to 2.35 m and kept Lair. See [Known issues](../KNOWN_ISSUES.md#some-hatch-symbols-measure-larger-than-others).

**Unregistered maps.** Nine get an estimate because the hatch and doorway cues agree within 25%: Emerald Plains, Favela, Hereford, House, Plane, Skyscraper, Stadium Bravo, Theme Park and Tower. Hereford and Plane come out near 0.2 m/px, so their 0.08 placeholder was about 2.5 times too small. Border, Close Quarter, Fortress and Yacht stay **Scale unknown**. Emerald Plains rests on a single hatch.

### Per map

| Map | Status | Fitted or placeholder m/px | Hatch px (n) | m/px from hatch | from window | from doorway gap |
|---|---|---|---|---|---|---|
| bank | fitted | 0.08486 | 29.0 (7) | 0.0727 | 0.0684 | 0.0708 |
| border | unregistered | 0.08 | 34.5 (4) | 0.0611 | 0.1089 | 0.0931 |
| calypso | fitted | 0.12613 | 15.75 (2) | 0.1338 | 0.1485 | 0.0842 |
| chalet | fitted | 0.06123 | 32.5 (5) | 0.0649 | 0.0605 | 0.0737 |
| closequarter | unregistered | 0.08 | 32.5 (7) | 0.0649 | 0.0641 | 0.0885 |
| clubhouse | fitted | 0.06348 | 36.5 (4) | 0.0578 | 0.0855 | 0.0926 |
| coastline | fitted | 0.07995 | 26.0 (5) | 0.0811 | 0.0961 | 0.0907 |
| consulate | fitted | 0.14724 | 13.75 (2) | 0.1533 | 0.1816 | 0.1751 |
| emeraldplains | unregistered | 0.08 | 34.5 (1) | 0.0611 | 0.0654 | 0.0708 |
| favela | unregistered | 0.08 | 38.75 (4) | 0.0544 | 0.0584 | 0.0694 |
| fortress | unregistered | 0.08 | - (0) | - | - | 0.1106 |
| hereford | unregistered | 0.08 | 10.5 (5) | 0.2008 | - | 0.2081 |
| house | unregistered | 0.08 | 34.0 (5) | 0.0620 | 0.0710 | 0.0737 |
| kafe | fitted | 0.1674 | 12.0 (4) | 0.1757 | 0.2042 | 0.2527 |
| kanal | fitted | 0.15435 | 13.0 (3) | 0.1622 | 0.1257 | 0.1415 |
| lair | fitted | 0.21004 | 13.5 (5) | 0.1561 | 0.1634 | 0.1179 |
| nighthaven | fitted | 0.19029 | 14.5 (3) | 0.1454 | 0.1634 | 0.0804 |
| oregon | fitted | 0.0855 | 25.0 (5) | 0.0843 | 0.1021 | 0.1041 |
| outback | fitted | 0.0983 | 22.5 (3) | 0.0937 | 0.0913 | 0.0983 |
| plane | unregistered | 0.08 | 10.75 (4) | 0.1961 | - | 0.1769 |
| skyscraper | unregistered | 0.08 | 27.0 (2) | 0.0781 | 0.1257 | 0.1041 |
| stadiumalpha | approximate | 0.12545 | 15.5 (3) | 0.1360 | 0.1421 | 0.1361 |
| stadiumbravo | unregistered | 0.08 | 13.5 (3) | 0.1561 | 0.1257 | 0.1264 |
| themepark | unregistered | 0.08 | 21.5 (4) | 0.0980 | 0.0990 | 0.1041 |
| tower | unregistered | 0.08 | 25.0 (6) | 0.0843 | - | 0.1041 |
| villa | fitted | 0.17197 | 12.5 (1) | 0.1686 | 0.1720 | 0.1608 |
| yacht | unregistered | 0.08 | 15.5 (7) | 0.1360 | 0.1307 | 0.0931 |

The status column says what the m/px column is: a fit, or the 0.08 placeholder. A dash means the cue was not found.

## Checks

- **Default rollout (2026-12-18):** production build passed with the existing chunk-size warning; UI suite passed 355 of 356, with the existing Nighthaven furniture clearance failure. The regenerated gallery contains 103 SVGs and 103 local sheets across 27 maps. No browser or footage checks were repeated for the rollout.
- `ui/scripts/test-vector-plan.mjs` (7 tests): stair override position, hatch source and placement, legend masks, site-gated objectives, scale estimates and badges, finite and deterministic output for every floor of all 27 maps, sheet-pixel alignment and cropping.
- `test_scale_audit.py` (3 tests): the detector on a synthetic image (so it needs no sheets), the same-size filter and the two-cue rule.
- Integration runs: all 356 UI tests passed; Python ran 884 tests with 6 skipped and no failures. The [Nighthaven furniture and registration follow-up](map-detail/nighthaven.md#2f-furniture-clearance) resolved the earlier failures. The production build passed with the existing chunk-size warning.
- Headless Edge on the saved Dec 13 8:13 PM Nighthaven match: the replay map in dark and light themes, and the Plan reference viewer, with no page errors. The top-down tracks view was type-checked but not opened in a browser. Phone widths were not checked.
- Detector output was inspected by eye on montages of the detections. Misses were not counted systematically.

- **Official-sheet review (2026-12-19):** `ui/scripts/test-sheet-review.mjs` and `test_sheet_review.py`; all 477 UI tests, 79 tests in the map Python modules and the production build passed (existing chunk-size warning). Overlays and contact sheets of the openings and amber changes were read by eye. The app was not opened in a browser for this change.
- **Added walls (2026-12-20):** 482 UI tests, 93 tests in the six map Python modules and the production build passed (existing chunk-size warning). Every floor with added walls was read as an overlay. The breach audit and the crossing check above ran on the final geometry. The app was not opened in a browser and nothing was checked against footage.

- **Printed stairs (2026-12-20):** 488 UI tests, 97 tests in the six map Python modules and the production build passed (existing chunk-size warning). The wall and opening data file is byte-identical to before. A sheet and plan pair was read for each of the 42 floors with printed runs, and the busy floors again at higher zoom. The app was not opened in a browser and nothing was checked against footage.

## Still open

**Scale.** Capture one known distance on Nighthaven or Lair to check the disagreement above ([checklist](../CUSTOM_MATCH_CAPTURE.md)). The 2D rollout does not change any fitted scale.
