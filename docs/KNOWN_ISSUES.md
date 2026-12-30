# Known issues and evidence limits

## 2026-12-30 · Detailed opening and bomb coverage

Only Nighthaven 2F Command Center has a registered bomb case. Missing cases can make players look exposed. Verify each site against player annotations or footage before placing more. Printed objective labels alone are insufficient.

The [opening review](research/WINDOW_REVIEW.md) added nine inferred window frames across six of the 17 floors that lacked classified windows and removed seven of 18 flagged props. Eleven floors still have no classified frames and eleven proximity flags remain unresolved. Missing frames can make a window look like a doorway. Compare the remaining gaps and the single-crossing Kafe 3F inference with labelled footage. Detailed now warns about absent bomb cases. Only the Command Center case has an annotated position.

## 2026-12-30 · Fixed: Shift + drag sometimes did not pan

Reported by the user. Reproduced in headless Edge on the 3D & Aim stage: after a rotate drag, the next Shift + drag moved nothing. camera-controls skips drag moves until it has updated since the last drag ended, and the canvas draws only on request. Every press now requests a frame. Verified there in Orbit, Tactical and Chase; the same one-line change in Team Recap and the Custom scene is not separately browser-checked.

## 2026-12-30 · Bombs are missing from the 3D views

- **Expected:** a site's bombs stand in the scene, since players use them as cover. **Observed:** the user reported being shown exposed while behind the Nighthaven Command Center bomb.
- **Done:** that one bomb is drawn in Detailed, in rounds played on Command Center / Servers. Its place was pointed out by the user on their own screenshot; its size (1.0 × 0.6 × 1.1 m) is an estimate, not checked against footage. The sheet's objective diamond sits about 2.7 m west of it, so diamonds are not used as positions.
- **Impact:** every other bomb on every map, and all bombs in Tactical, are still absent, so cover can look missing. Sightlines and coaching do not use the drawn bomb.
- **Next check:** a pointed-out position for each further bomb (`ui/src/aim/theater/objectiveBombs.ts`).

## 2026-12-30 · Gadget records: the clock gate refuses whole rounds

Affects Custom 3D gadget points, breach objects and [Typical setups](TYPICAL_SETUPS.md). The gate (`usable_fit`) predates that page and was not changed.

- **Expected:** a round with prep and action clock readings gets gadget points. **Observed:** on nine saved matches (build `10079330`), 10 of 45 rounds had both but were refused; in each, the median difference between one straight-line clock fit and the readings of prep or action was above the 3 s limit. Two more rounds lacked the readings.
- **Impact:** those rounds add nothing and are reported as not read.
- **Next check:** compare the fit per phase with the clock in footage before changing the gate.

## 2026-12-30 · Narrow headers hide workspace links

The workspace bar scrolls sideways with no scrollbar. In headless Edge at 390px, Live Review's own page (with its status chip) shows **Review** and **Aim** only; at 320px **Live** is cut off on the other pages too. The three-tab header measured the same way also clipped links at these widths. Next: move the status chip or wrap the bar.

## 2026-12-30 · Typical setups: open limits

[Typical setups](TYPICAL_SETUPS.md).

- **Labels and positions are unverified against footage.**
- **It shares the death-pattern walk's limits** below: a worse retry can replace a better result, a match can stay pending with no reason shown after a restart, the walk slows other requests, the native payload cache grows, and a file that always fails is retried each run. The Patterns entry asks for the retry gaps to be fixed with its next change; this change touched the shared service and left them.
- **Two walks can run at once** (Patterns and Setups), so two parsers can run beside the game, more than the one that the [death-pattern decision](DECISIONS.md) intended. Not timed together. Next: share one walk lock if it is felt in play.
- **Not checked:** the installed app, a fully cold walk of a large library, and a folder change or app exit during a real walk.

## 2026-12-29 · Repeated deaths: retry and notice gaps

From the second review of the port; none changes a counted death by itself. Next check: fix with the next change to Patterns.

- **A worse retry can replace a better result.** Expected: analysing again never loses deaths already read. Observed with test fakes: when every file timed out on a second run, the stored deaths dropped to zero until a good run.
- **A match can stay pending with no reason shown.** A file that becomes unavailable, a parser that cannot start or a missing decoder dependency is only counted; the reason stays in the job errors.
- **A retry can be promised but not offered.** When another folder already supplied the round, Analyse is hidden while the failed copy still says it will be retried.

## 2026-12-29 · Death patterns: open limits

[Death patterns](DEATH_PATTERNS.md).

- **Setup and room cards are unit-tested only.** Expected: populated cards when deaths repeat near a placement or a printed name. Observed: the saved library (30 folders, one player) filled 13 area cards and no setup or room card. Next: check a larger library or another player, then run `ui/scripts/check-death-patterns.cjs`.
- **A death opened from another match decodes one round.** The other round tabs stay undecoded, and the rail may need scrolling back to the card, which is closed again. On phone widths the rail also stays over the map until **Collapse** is tapped. Next: decide whether Open should decode the whole match and restore the card.
- **Room names are label proximity,** within 4 m of a printed point on a `fitted` map, not room membership. Next: compare with footage or reviewed room outlines.
- **Two accounts with one name and no profile ids cannot be separated.** Next: revisit if a library has such a pair.
- **The walk slows other requests.** Expected: the tab and match list stay responsive during **Analyse**. Observed: the code reviewer of this change measured p95 `/api/matches` latency at 31 ms idle and 595 ms during a walk (one machine; method and sample size not recorded here, not re-measured). Impact: the UI can feel slow while a walk runs; the walk extracts in the service process on purpose, to stay light beside the game. Next: measure again with a script, then decide between yielding between rounds and one low-priority worker process.
- **The native payload cache grows without eviction.** Expected: a bounded cache. Observed (reviewer, and `native_tracks.build_payload`): every match id and set of files writes `<cache>/native/<id>-<key>.json`; only full-rate payloads remove older revisions. A walk touches the whole library, and the one-file-at-a-time fallback adds a payload per file. Impact: disk use grows with the library and with each extractor or replay change. Next: measure the size on a large library and remove superseded 5 Hz revisions.
- **A file that always fails is retried every time.** Expected: a lasting failure settles. Observed by design: parser and decode errors cannot be told apart from passing ones (locked file, timeout), so such a match stays pending and **Analyse** repeats it. Next: revisit if a real library holds such a file.
- **Other builds are unidentified.** The header reader covers builds `10050079` and `10079330`; on any other build no recording forms a pattern. Next: add the build to the header reader when it is checked.
- **Not checked:** the installed app (the spec now ships `room_labels.json`; no release build was run), a fully cold walk of a whole library, a replay-folder change or app exit during a real walk, a locked or corrupt real file, a real unidentified recording (the saved library has none), header-role placements on real rows (none occurred), the changed tab in a browser, and footage.

## 2026-12-29 · Parallel decode: open limits

[Decode performance](research/DECODE_PERFORMANCE.md).

- **The installed app and an update have not been run with the process pool.** Expected: one app with decode workers, and no file left in use when the installer replaces it. A one-folder PyInstaller build of `server.py` behaved (one server, four workers, none left after a forced kill), but the release spec, installer and updater were not exercised, and that build predates the [shutdown changes](research/DECODE_PERFORMANCE.md#shutdown). Next: open a multi-round match in the next installed build, then update it; `SRL_DECODE_WORKERS=1` turns the pool off.
- **Low-core PCs are not timed.** The worker count is half the logical CPUs, at most four. Next: time a 2-4 core machine.
- **A failed parallel parse does not stop parsers already running.** The request returns the first error in file order; the others finish on their own timeout and can fill the raw cache. Closing the app does kill them.

## 2026-12-29 · Detailed map packs: open limits

Applies to the [map packs](research/DETAILED_MAP_PACKS.md). Fifteen maps are offered in the app.

- **Published furniture has the same sheet offset.** Sheets are perspective views registered on wall tops, so furniture is drawn closer to the image centre than it stands. Detailed packs correct their own props with a [fitted floor scale](research/FLOOR_SCALE_FIT.md); Tactical furniture, occlusion and cover data still use the drawn positions and were not changed. Next: check against footage, then decide whether the map pipeline should correct it.
- **Sunken rooms are drawn level.** Expected: figures stand on the floor. Observed in saved tracks: most Clubhouse 1F samples in the washroom, kitchen, north stair, corridor, toilets, west hall, bar, stock room, east stair and annex are about 1.0 m below the floor base; 40% of Coastline 1F lobby samples are below -0.4 m (median of those -0.80 m); the Consulate B west garage is about 1.0 m below. Figures keep their recorded height, so the painted floor hides their lower body; Tactical draws the same floor at the same height. Next: per-room floor heights in the map pipeline.
- **The published footprint is incomplete in places.** Clubhouse 1F (strip club, green room, south-west room, most of the west hall) and the Coastline 1F sun room have no published floor. Their packs paint it through `extraFloor`; Tactical, occlusion and analysis still lack it. The Bank B garage, ramp and lift hall, the Bank 1F porch, parts of Nighthaven 2F and Lair's outdoor strips are painted the same way. Pack regions also lie outside the footprint on Lair B (37% of region area) and Lair 2F (14%). Next: fix the footprints in the map pipeline.
- **Walls the published plan lacks.** Clubhouse 1F is missing solid wall masses the sheet draws west of the pool room (sheet x 558–578, y 337–416) and along the west of the strip club (x 330–388, y 530–625). Detailed leaves them unpainted or unwalled; they are walls, not floor. Next: add them to the plan.
- **Four later packs have the least checking.** Border, Kanal, Oregon and Villa were rendered floor by floor and opened in the app once, with no independent review. Kanal's basement has few furnishings (7), Oregon's 3F is a nearly empty gallery, and Kanal's floor-scale fit is weakly supported. Next: visual review by someone who plays the maps.
- **Outback and Calypso are weakly fitted and lightly reviewed.** Floor scales rest on little saved data. Outback's motel hall, lobby and entry are sparse, stairs look jagged from 2F and some outside stairs pass the walls. Calypso's B inner vault has a published wall cross the sheet does not draw, and several rooms are sparse. Next: visual review, then footage.
- **Stadium Alpha cannot get Detailed yet.** Expected: a Detailed choice like other maps. Observed: its registration is `approximate` (one match, nothing held out) and it has no mined stairs, so the app withholds Detailed on purpose. Next: record more Stadium Alpha matches, refit to `fitted`, mine stairs, then author the pack.
- **The default camera does not frame the Oregon tower.** Expected: choosing 3F brings the tower into view. Observed 2026-12-29: Tactical and Detailed 3F both show roofs and yard with the tower off screen; panning or zooming out finds it. Detailed was blank there because it hid everything around the floor, and now keeps the surroundings for a floor under a quarter of the largest floor's area (Oregon 3F and Kanal B; both were looked at in the app). The camera is unchanged. The capture harness also timed out drawing 2F and 3F together. Next: decide whether choosing a floor should move the camera.
- **Fortress is sparse and lightly checked.** Most 2F props are low-confidence, the south part of the Dormitory (a bomb site) has wall pieces only because the sheet draws nothing clear, and no independent review was done. Next: visual review by someone who plays the map.
- **The upright Lair rocket's place is a guess.** The user says one stands on 1F; the sheet shows only a lit object in the Briefing Room. On 2026-12-29 the user thought it looked right but was not sure. Next: the user checks it in game.
- **Arriving stairs look rough.** On an upper floor, a flight from below is its mined cells: jagged blocks over the opening (Bank 2F). Upper floors have no solid underside, so cells below the floor level also peek out under the rim (Nighthaven 1F south-east, Clubhouse 2F garage corner). Next: redraw arriving flights as treads.
- **Other rough spots in captures.** Bank 2F shows three short wall stubs standing in the lobby opening (published 2F wall segments with no floor around them). The Consulate 1F server stair reads as a solid stone mass from the south. Next: visual review decides whether either needs a change.
- **Wall fittings stay on an opened wall.** A wall or ceiling prop on a breakable segment is still drawn after that segment is opened. Next: tie the fitting to its segment.
- **Common furniture ignores record colours.** No common builder reads `color`; the renderer recolours the largest paint, wood or matte part instead. Next: pass it through the builders.
- **The floor scale does not stop at hatches or passages.** It stops at room outlines and displayed walls only. Three Bank records that landed over a hatch or a column are now `unscaled`; a later factor change can reintroduce this elsewhere. Next: stop at hatches, or test every pack's drawn props against them.
- **Clubhouse B tunnel steps are not drawn.** Saved movement rises about 1 m (5 climbs, 5 players, 3 matches) and the sheet shows steps; the floor is painted flat. Next: draw partial flights.
- **Detailed still pauses briefly.** Expected: no frame gap over 0.1 s. Observed on this PC ([measurements](research/DETAILED_MAP_PACKS.md#detailed-loading-measurements)): 0.22 to 0.34 s on the first choice, up to 0.18 s on a floor switch, and up to 0.8 s the first time **All** floors is chosen. Other hardware was not measured. Next: profile the All-floors build and the first texture uploads.
- **Detailed maps are not footage-verified.** All fifteen packs are offered. Each was opened in the app on one saved match, every dressed floor, with no page errors (2026-12-29). Placement comes from the plan sheets and saved tracks. None has been compared with in-game footage. Next check: labelled Custom match captures.

## 2026-12-28 · Chalet Detailed scene: open limits

- **One prop still conflicts with saved tracks.** Expected: players do not stand inside solid furniture. Observed at floor scale 1.02: 9 of 28 floor samples in `east-crates` are more than 0.2 m inside (40 of 129 at scale 1), and `snowmobile` has 2 of 19 ([method](research/CHALET_BASEMENT_PLACEMENT.md#saved-track-overlap)). Impact: the decoration may suggest cover that is not there. Next: Custom match look.
- **The south-room pile is a choice, not a reading.** One solid 0.7 m pile conflicts with saved players (31 of 193 floor samples in its outline more than 0.2 m deep, 12 players), so it is drawn as low scattered fronts with a tipped chest in one corner. Next: footage.
- **Heights disagree.** `red-table`, `armchair`, `east-ledge`, `east-crates` and `drawer-pile` do not match the few samples standing on them. Next: same capture.
- **Drawn and ray-tested shapes differ in places.** Three published wall segments that cross the SUV and a paper stack, and the mined stair columns under the redrawn flights, are not painted in Detailed but still answer rays and sightline tests. Impact: a click or occlusion can respond to something unseen. Next: decide with footage whether the published geometry should change.
- **Stair boards follow mined cells, not footage.** Fixed on 2026-12-28: the first hand-fitted flights left 186 saved samples on the four basement stairs sinking more than 0.25 m into a board and 754 floating (of 5,442); the refit has 0 of either (of 5,517), measured against the drawn boards. Remaining: 12 mined columns (9 snow-room, 1 hall, 2 east) have no tread within 0.25 m and are drawn as single boards. West of the snow-room flight, cells mined at 3.4 to 3.6 m show as planks floating in the air. They come from saved climbs, so they are not hidden. Next: footage of the snow-room stairs.
- **Footprint spur in the map data.** The Chalet B footprint has a needle from (19.97, 6.49) to (19.97, 9.66) and back to (20.21, 6.49). Detailed leaves it unpainted; the published data and Tactical are unchanged. Next: remove it in the map pipeline.
- **Frame pacing not shown to hold 60 fps.** Expected: p95 under 16.7 ms on the RTX 5080. Observed, before the review fixes: interval p95 25 ms in Detailed and 25-33 ms in Tactical, with Rainbow Six running; forced frames cost 8 ms or less at p95. Next: rerun `RENDER_BENCH_SECONDS` in a visible window on an idle machine and profile the main thread.
- **Tactical round trip.** After Detailed and back at 116 s a few edge pixels differ (0.07% of the RTX 5080 frame). Cause, confirmed in the software renderer: three.js sorts opaque meshes by material id, so rebuilt materials change which of two coplanar faces wins. The HTML legend swatches that also differ on the RTX 5080 are unexplained. Impact: cosmetic.
- **Context loss and display scale.** WebGL context loss, and moving the window to a display with another scale factor while the occlusion composer is mounted, have not been exercised. Impact unknown. Next: force a context loss and change the scale in a visible window.
- **Look.** Above the walls, eye-level views show the plain void, which reads as night. Stairs are dark in places.

## 2026-12-28 / Chalet basement landmarks missing

In Detailed Chalet R9 at 122 s oblique, the cellar lacks recognizable storage and the garage vehicle reads as boxes. The snowmobile is missing from the modeled inventory. This prevents orientation without labels. **Update:** the snowmobile, car and racks are now modelled and read in screenshots; this stays open until the recognition check is run. See the [Chalet basement rebuild](CHALET_BASEMENT_REBUILD.md) for evidence, placement checks and the required six-view retest.

## 2026-12-28 · Detailed Chalet pilot evidence

- **The fixture crosses outside the indexed encounter.** The saved R9 track crosses the opening at about 137.47 s. The matched contact ends at 129.063 s and the crossing player's later indexed duel ends at 132.897 s. The late crossing is checked in full-round data. An encounter capture of it needs an indexed window with actor coverage.
- **Detailed finishes remain illustrative.** Sheet placement and render parity can be checked with saved files. Physical finishes, breach shape, pose precision and line of sight need independent footage. The hardware timing and reviewer preference gates remain open. See the [pilot results](research/RENDERING_PILOT.md).

## 2026-12-20 — Printed stairs are a sheet reading

- **Not checked in game.** *Expected:* each drawn flight exists where shown. *Observed:* [142 runs](research/MAP_SVG_PLAN.md#printed-stairs-2026-12-20) are hand readings of prints with no stated build. *Impact:* some can be wrong or stale. *Next check:* footage, starting with the faint ones: Skyscraper 1F and 2F (sheet x 1124–1175, y 461–494), Tower 1F east stair (x 1064–1092, y 553), Theme Park 1F and 2F (x 548–577, y 436–459).
- **Stairs still missing.** *Observed:* no printed run on Fortress or Favela. Sheets there are too coarse or show only floor paint. Other dark stairwells are listed under `rejected` in [`review/stairs.json`](../research/map3d/review/stairs.json). *Next check:* footage.
- **Some mined flights sit where the sheet shows no stair.** *Expected:* a mined flight matches a stair. *Observed:* no drawn mined flight was found offset from a printed flight in the same stairwell. These are more than 5 m from any reading, on sheet area that is readable and shows no stair (judged by eye; positions are sheet pixels of the flight's middle on its lower floor): Chalet 1F→2F (633, 882), outside the south wall; Clubhouse 2F→Roof (588, 471), among roof units; Coastline 1F→2F (431, 319), flat paving, and 2F→Roof (1038, 301), a roof walkway; Consulate 2F→Roof (1044, 504), along the terrace wall; Kafe 3F→Roof (966, 560), the roof edge; Lair B→1F (991, 381), along a pipe, one climb; Outback 1F→2F (927, 233), paving outside the north wall. *Impact:* the plan may show a stair where players only climbed props or ledges. No sidecar was edited. *Next check:* footage, then the next stair re-mine.
- **No comparison possible for other mined flights.** Another group is more than 5 m from any reading because the sheet there is dim, hatched or coarse: Border east stairs, Calypso green stairs, Chalet trophy stairs, the Consulate server stairs, the Kafe stairwells, Kanal west of Pipes, several Lair stairwells, the Oregon small tower, the Outback shark stairs, Villa's cellar stairs and all of Fortress. This is not evidence against those flights.
- **Mined treads over walls.** Chalet 1F→2F (888, 849) lies across the south wall, Consulate 2F→Roof (1044, 504) lies along a wall, and Lair 1F→2F (872, 592) draws treads wider than its narrow corridor. Some other stairwell flights spill a little past a wall, often on the upper landing: Bank (788, 644), Border (679, 383), Calypso (771, 501), Chalet (776, 792), Clubhouse (588, 471), Coastline (662, 285) and (928, 644), Consulate (1036, 612), Fortress (930, 525) and Lair (865, 418). Found by measuring at least half the tread lines on a floor crossing a display wall, then read over the sheet.

## 2026-12-19 — Floor plan openings and clutter are a sheet reading

- **Not checked in game.** *Expected:* each marked door and window matches the map. *Observed:* types come from the official sheet print and a second drawing with no stated build; 254 of 684 openings are hand entries, most with no second cue. *Impact:* some can be wrong or stale, and a wrong one opens a solid wall in the drawing. *Next check:* compare a few floors with in-game footage, starting with Hereford, which has no second drawing.
- **Unmarked openings.** Exterior openings are `opening`, not door or window, unless two lines are printed. Plane has 1 of 7 marked and one Tower 2F opening is unmarked. Small Kafe doorways, unreadable Fortress slots and doors in walls that are still missing are unmarked.
- **Printed walls still missing.** *Expected:* every wall the sheet prints is drawn. *Observed:* many were added on 2026-12-20, but saved tracks refused 65 solid candidates, most on Fortress, Border, Chalet and Clubhouse. *Impact:* those spots show no wall. *Next check:* compare one refused wall (Villa B at sheet x 1069–1115, y 312) with in-game footage of the current build. Method, numbers and the strokes left alone are in [the vector plan](research/MAP_SVG_PLAN.md#walls-the-first-tracing-missed-2026-12-20).
- **Added walls are a sheet reading.** *Observed:* 500 solid and 221 breakable spans come from the official print, partly traced by eye. The 2026-12-21 review looked at the 224 breakable and 61 automatic solid candidates, not at the 423 hand-traced solid spans beyond those the review named. Saved tracks routinely cross 65 of the breakable candidates, which fits panels opened most rounds but is not proof. Unfitted maps and Stadium Alpha (approximate fit) have no replay veto, and Calypso has only one saved match. *Impact:* a wrong one blocks a route in the drawing. *Next check:* footage, starting with Hereford and Tower.
- **Doors across open floor can remain.** *Expected:* a `door` marks a printed slot. *Observed:* the 2026-12-21 review rejected 8 across open floor, but no pixel rule separates a slot from a bare gap, so the tool still proposes a door where two wall ends are aligned and the second drawing has a cue. *Impact:* an unlisted false door draws a door symbol across open floor. *Next check:* look at the remaining automatic doors beside footage. Yacht 4's printed slot on a diagonal wall near (1030, 435) is not marked; it was not added in this pass.
- **Added breakables raise estimated breaches.** *Expected:* estimates track real breaches. *Observed:* on 30 saved 5 Hz matches, 144 estimates without the sheet layer, 191 with it (Bank 4 → 16, Clubhouse 27 → 40, Fortress 4 → 9, Kanal 2 → 9). The panels spot-checked on the sheets are printed hazard walls. *Impact:* more breach markers in Team Recap than before. *Next check:* intact and damaged panels in footage ([table](research/MAP_SVG_PLAN.md#second-review-2026-12-21)).

## 2026-12-19 — Wall passages the recap cannot draw

- **Sampling can change which lane opens.** In Clubhouse R4 the 149.97 s diagonal 2F passage supports a Thermite cut at full rate. At 5 Hz the track does not meet the path checks. Compare synchronized footage and raw track continuity before relaxing the jamb guard.
- **Effective wall gaps.** *Expected:* the drawn plan preserves known passages and estimates openings when the evidence supports them. *Observed:* after the parser rebuild and the [Oregon 1F doorway](research/MAP3D.md#doorway-corrections-from-saved-traversal-2026-12-19), the [5 Hz audit](research/GADGET_DISCOVERY.md#parser-rebuild-and-solid-span-plan-review--2026-12-19) over 166 cached rounds found 31 lanes with a matching drawn solid panel, 175 with a matching soft panel and no modeled cut, and 97 where the cut appears after the first crossing. *Impact:* the schematic can block a recorded route at its first use. Movement-only labels now identify the confirming clearance and leave opening time and cause unknown. *Next check:* the seven remaining solid-blocking lanes with two clean crossers span Coastline 1F/2F and Calypso 1F/2F; all five spans draw a continuous white wall on the official sheet and only the alternate plan disagrees, so they stay solid pending another replay source and synchronized footage. Check spare headings against decoded impacts before changing cue timing.
- **Remaining unexplained passages and unnamed devices.** *Expected:* every wall passage has a decoded cause or a stated reason it has none. *Observed:* the rebuilt [scan](research/GADGET_DISCOVERY.md#wall-passage-cause-scan--2026-12-19) left 226 of 298 breakable lanes with no non-excluded candidate (113 walked straight through repeatedly, 85 once, 25 with aim or dwell evidence, 3 inside a map-file open span), plus 37 solid-drawn lanes. `e500` is a shared attacker wall charge: its owners are Striker, Zofia, Zero, Fuze, Grim and Ying, so its identity (Hard Breach Charge or another gadget) is unresolved and it shows as "Wall charge?". Shotgun, hammer and melee holes have no decoded object at all (28 shot clusters with a later passage have no candidate, and most crossers there are defenders), so those walls stay on movement timing. *Impact:* those walls open late or not at all in the recap, and a decoded device shown as an opening can be a hole nobody else caused. *Next check:* footage of a Thermite and a wall-charge breach, and a decode of a weapon-impact record.
- **Resolved: `r6d.exe` panicked on two 2026-12-18 rounds.** `Match-2026-12-18_18-32-29-26812-R08.rec` and `Match-2026-12-18_19-35-14-26812-R06.rec` failed with `panic: runtime error: index out of range [-1]` in `dissect.(*Reader).roundEnd` (`dissect/time.go:68`) under the stale source-checkout `r6d.exe` (SHA-256 prefix `98f0e4da29f3`). Rebuilding from the pinned r6-dissect commit plus `parser.patch` (SHA-256 prefix `109902167f64`; `go test ./dissect` passed) parses both (exit 0) and headers were regenerated. A source checkout must still be [rebuilt](../README.md#rebuild-the-parser) once to replace its old binary.

## 2026-12-19 — Breach cause and start time remain inferred

The replay model lacks authoritative wall damage time, cause and contour. In the [Clubhouse check](WALL_STATE_RESEARCH.md#action-timed-breach-estimates-2026-12-19), a possible SELMA cue supports an estimated cut about 96 s before the earliest later clearance. Another action could have made the lane passable in that interval. The 5 Hz freshness heuristic can omit a genuinely steady throw, and ambiguous or missing cue data keep movement-based timing when crossings exist. Unused openings can leave the fitted wall intact. Compare the cue, visible breach and first crossing in synchronized footage, then check separate successful and interrupted uses, Frag and Nitro, and a single-shot or hammer opening before expanding automatic coverage.

**Start time precedes the wall contact (found 2026-12-19; fixed for `native_tracks/33` caches).** Expected: the cut starts no earlier than the first replay evidence at the wall. Observed: the [breach lifecycle check](research/GADGET_DISCOVERY.md#breach-lifecycle-check--2026-12-19) puts the Clubhouse R1 SELMA on the wall at about 75.1 s. Its first charge stage in the lane ends at 78.64 s and a lower one at 81.62 s, but the cut starts at the 74.18 s throw observation. Impact: the schematic hole appears about 1–7 s early. The battery terminal tags (78.92 s, cause unknown) and the Thatcher EMP the player infers (not observed) are not shown, and no EMP record has been identified. Fix: `native_tracks/33` caches carry SELMA rest points, charge stages and battery lifecycles, and the cut starts at the first charge record end at the rest point (78.64 s here, both rates). Caches without `breachObjects` still use the throw observation. Still open: battery end cause, the EMP, and passability timing; confirm against synchronized footage.

## 2026-12-18 — Static wall coverage and trace artifacts

The expected model preserves known routes and separates walls from decoration. The [two-plan follow-up](research/MAP3D.md#cross-checking-individual-partitions-2026-12-18) corrected twelve locations across seven maps. Ambiguous Kafe 3F and Fortress 2F strokes remain withheld. The scan misses diagonal walls and lacks sufficient data for some maps. Close Quarter's earlier trial generated hundreds of spans per floor. The outdoor strokes in its published 1F and 2F are now [hidden for display](research/MAP_SVG_PLAN.md#official-sheet-review-2026-12-19); the data keeps them. Compare ambiguous segments against labelled in-game footage and rerun opening and scene checks before publishing more.

Short climb clusters on Kafe R6 and Clubhouse R1 produced tall columns and slab holes in the 2F view. The new height coverage rule removes these artifacts, but can hide a real stair where saved players only climbed part of the way. Foot placement still uses those measurements. Compare footage of partial flights and roof approaches with the [stair display](research/MAP3D.md#2026-12-13--stair-flights-mined-from-saved-climbs) before widening coverage.

## 2026-12-18 — Review fixes: limits left open

- **Round end time can be unverified.** *Expected:* every round shows when and how it ended. *Observed:* on saved Kafe R5 (`eca59340d997dd74`) the final defender elimination at 141.679 s is packet-timed without a clock bracket, so [Team Recap](ROUND_RECAP.md#round-ending-and-missing-round-data-2026-12-18) says the last elimination has no verified time and marks the end of replay data (145.29 s). Rounds with no wipe or timed defuse say the end reason is not decoded. *Impact:* the end marker is a position in elapsed time, not a feed-clock claim. *Next check:* a captured round with an annotated end time.
- **Shot pitch is observed only above the shooter.** *Observed:* the sign (positive = up) is supported by two kills with the victim clearly above the shooter (R1 120.5 s, 25.6° observed against 27.5°; R2 130.8 s, 16.5° against 18.3°); over 24 matched kills the correlation is 0.90, but only 0.37 without those two ([rerunnable check](research/REPLAY_SCENES.md#shot-pitch-and-the-3d-shot-cue-2026-12-18)). No victim clearly below a shooter existed in these matches. The Team Recap look ray is still heading-only. See [shot pitch](research/REPLAY_SCENES.md#shot-pitch-and-the-3d-shot-cue-2026-12-18). *Next check:* a [capture](CUSTOM_MATCH_CAPTURE.md) with a shooter firing down a stair or hatch at a known target, and footage for the 3D cue.
- **Native cache and 5 Hz rebuild.** *Expected:* opening a saved match is as quick as before. *Observed:* `native_tracks/35` (wall-charge and Thermite breach objects, after `/34` and `/33` SELMA lifecycles and `/32` shot pitch) changes the cache key and the Aim import fingerprint. Saved matches rebuild on first open once the server runs the new code, and Aim indexes need **Update matches**. *Impact:* a one-time rebuild per match. *Next check:* none needed once rebuilt.
- **Native payload memory.** *Expected:* bounded memory. *Observed:* the in-memory native cache keeps up to 4 scopes per match for 8 matches (`server.py`), so the worst case is 32 payloads (about 3.5–5.5 MB JSON each at 5 Hz, 7–17 MB at full rate, several times that as Python objects). *Impact:* high memory only when many scopes of many matches are opened in one session. *Next check:* a global byte or count cap if memory is reported.
- **Focus view on short windows.** *Expected:* the whole Focus dock fits the viewport. *Observed:* the Activity index sits in the Focus analysis column (in the dock at compact sizes under 700 px tall), so reading it never moves the stage, but the dock itself still scrolls at 1366×768 (stage, controls and transport together exceed the viewport), so reaching the scrubber and floor readout can scroll the stage partly out of view. *Impact:* an extra scroll on laptop-height windows. Checked by `ui/scripts/focus-layout-check.cjs` at 1440×900, 1366×768 and a compact 1366×650 (one Activity index). *Next check:* move the transport beside the stage or shrink the stage minimum at that height.
- **Coaching arrival persists.** *Observed:* a Live **Coaching** link writes `coach=findings`; it stays on later Replay links (round switches, copied links), so reopening one scrolls to the Coaching rail section again. *Impact:* cosmetic. *Next check:* drop `coach=` from links built after the arrival scroll.
- **A permanent 503 has no feed-only fallback.** *Observed:* when the native dependency is missing, Team Recap shows the error panel with **Retry**, which cannot succeed; before this change it fell back to the feed-only recap. *Impact:* no recap without the parser. *Next check:* treat a missing-dependency 503 like the 422 unsupported-clock case.

## 2026-12-18 — Local server disappearing between sessions

This checkout now runs the launcher via the on-demand Windows task `SiegeReplayLab-Local-8765`. After sign-in use `Start-ScheduledTask -TaskName SiegeReplayLab-Local-8765` if needed. Starting over an existing listener does not take ownership. Stopping the task alone may leave the child running; check the listener and launcher log before restarting. A deliberate child exit triggered a retry after one second and the Kafe API returned the updated extractor version.

Earlier direct starts logged serving on 8765 without a stop or exception, and later requests failed. The cause is unknown. [Local recovery](../run_local.py) restarted a deliberately terminated server child after one second. Closing the launcher, logging off or terminating the whole process tree still requires relaunch. Check `out/local-launcher.log` and `out/local-server.log` if it happens again. No installed launcher or update recovery test was performed.

## Gadget probes still do not establish identity, ownership or lifecycle (2026-12-17)

- **Expected:** gadget type, owner and removal/destruction would be named from decoded fields and confirmed against footage.
- **Observed:** the [type, ownership and lifecycle probes](research/GADGET_DISCOVERY.md#gadget-type-ownership-and-lifecycle-probes-2026-12-17) found strong agreement between the roster link and nearest recent pawn (19,106/19,314, 98.9%) but only 12.9% with handle order, and 28 unlisted single-role layout leads remain unnamed. Terminal tags occurred on 4,173 of 6,855 moving drone tracks and 20,101 of 36,860 inventory placeholder handles, almost always before round end; only 228 tagged drone tracks had the recording player on the opposing side (all local files) and 87 of those had a recorded shot within 2.5 s before the tag. The lifecycle counts in the report are layout-matched placeholder hits ungated by usable clock, operator/header-role resolution or display eligibility. In the ownership probe, unmatched references are reported as `rawRef` with no link rather than as `many` links.
- **Impact:** agreement is consistency, not proof; a terminal tag could be destruction, pickup, removal, a stationary tail or cleanup. Labels stay tentative, the dim placement history can remain after removal, and a likely drone stays at its last position through round end. The local-only shot evidence is not published as local-player data. Probe summaries require a complete scan header and retain explicit error rows.
- **Next check:** a labelled capture of a placement, pickup/removal or drone destruction with known owner and type, and a verified loadout source. Compare before promoting any new layout or using terminal tags in playback.

## Replay Share 2D reel and merged roster are not browser-checked (2026-12-17)

- **Expected:** the primary **Share 2D reel** toolbar sits above the map on desktop and phone, records, cancels and hands off as before; the single rail roster selects globally, focuses the map separately, shows K/D and expands map details without crowding the phone drawer.
- **Observed:** automated UI tests cover the row model, source structure and build; no browser run, real recording or phone drawer check was performed in this pass.
- **Impact:** a layout overlap or a recording failure from the moved button would not yet be visible. The roster's effective floor is computed in `App.tsx` with the same registered bands and follow rules as `NativeReplay`; a map geometry load in progress could briefly show the previous fallback floor in the roster header.
- **Next check:** open saved rounds at desktop and phone widths, expand details on the drawer, map-focus another player without changing the reviewed player, and record/cancel one enemy reel from the new toolbar. See [Match Review](MATCH_REVIEW.md) and [Enemy 2D reel](ROUND_RECAP.md#enemy-2d-reel-2026-12-16).

## Circus Maximus invite (2026-12-17)

The Discord invite API returned 404 for server ID `1224166062581612574`.
The header opens the server for members; newcomers need a valid permanent
invite. Verify the invite resolves to that server and test joining with a
nonmember before changing the label to Join.

For new entries, include the expected and observed behavior, scope or reproduction, impact and next check. When resolved, record the verification in the relevant topic page and close the active entry.

## Background decode queue is in memory (2026-12-17)

- **Expected:** **Decode all maps** keeps its queue and progress across a service restart, and shows progress inside one slow replay file.
- **Observed:** Queue entries and verified full-match snapshots live only in service memory; a restart drops queued, running and failed entries. Progress is per completed file because the parser reports no intra-file percentage. A foreground open of a file already being parsed waits for that shared parser run. Automated tests cover ordering, skip-ready, coalescing, failure isolation, changed stamps, foreground precedence, shared parsing, full readiness surviving an exact-round open and LRU eviction, same-folder-name root switches rejecting old foreground/queue work, the decode-queue POST token guard (GET stays open), silent-refresh retry and uncertain-enqueue status reconciliation; no browser or real saved-library queue run was performed in this pass.
- **Impact:** After a restart, clicking **Decode all maps** starts the remaining work again. There is no cancel action or persisted queue history. Verified full-match snapshots are retained per match until a root switch or service restart, not bounded by the general decode LRU.
- **Next check:** Run the gallery against a real library in a browser, time a full decode, and decide whether the queue needs persistence or cancellation. See [Match Review](MATCH_REVIEW.md#unified-library-and-background-decode-queue-2026-12-17).

## Default camera state is unknown

- **Expected:** Match Review shows when a stock camera is destroyed or disabled, and whether someone is watching through it.
- **Observed:** On the reported Consulate R2 (build `10079330`), the [stock camera markers](research/REPLAY_SCENES.md#consulate-default-cameras) are location references only. No camera identity, availability transition or viewer is decoded.
- **Next check:** Run the [labelled camera control](CUSTOM_MATCH_CAPTURE.md#4-entity-and-world-state-controls-wanted-2026-12-14) before assigning a replay record to one of these states.

## Small screens put replay controls below the fold (2026-12-17)

People should see the stage and playback controls when opening a review. On saved Villa R1 with the collapsed artwork offer, Team Recap started at y=743 on a 390×844 viewport and y=797 on a 360×640 viewport. On the smaller one the whole stage is below the fold. The initial phone Aim stage was only 150 px tall. Move secondary analysis and export below playback and repeat [the phone checks](reviews/review-6.md) with and without artwork, including keyboard and touch. Low priority: phone is best effort since the [desktop-first decision](DECISIONS.md#2026-12-17---desktop-first-phone-layout-is-best-effort).

## Discord paste of a saved reel is not checked live (2026-12-16)

- **Expected:** after a reel is recorded, Ctrl+V in Discord attaches the video, and Explorer opens with it selected.
- **Observed:** a real `POST /api/app/clips` on this machine saved the clip and put it on the clipboard as a file drop. The route, naming and fallback pass their tests. Pasting into Discord and the Explorer window were not observed.
- **Impact:** if Discord refuses the pasted file, the user can still drag it from the Explorer window or the clips folder. Free Discord accounts cannot upload files over 10 MB. The default six-moment 3D reel (about 100 s) is about 19 MB, so choose fewer chapters for those accounts.
- **Next check:** record either reel in the installed app, paste into a Discord channel, and confirm that Explorer selected the file. See [Send a reel to Discord](ROUND_RECAP.md#send-a-reel-to-discord-2026-12-16).

## Build 10079330 has no stance

- **Expected:** matches recorded from 2026-12-15 on show everything older matches do.
- **Observed (2026-12-16):** shots, HP and view pitch [were checked and work](research/GAME_BUILDS.md). Stance, the header details on match cards, duplicate flags and decode diagnostics still accepted only build `10050079`.
- **Fixed (2026-12-29), except stance:** header details, duplicate flags and decode diagnostics [are read on this build](research/GAME_BUILDS.md#header-clock-and-scoreboard-readers-on-10079330-checked-2026-12-29), checked on 162 saved rounds and synthetic tests.
- **Observed (2026-12-17):** Kafe R6 (`eca59340d997dd74`) put the plant at 200.298 s. The reporting player's post-plant prone appears only as type `3005` records at `206.159-207.848`, `217.770-218.081` and `228.684-229.365 s`; the exact stance extension has no accepted value after the plant and misses that prone. See [the R6 check](research/STANCE.md#build-10079330-and-kafe-r6-2026-12-17).
- **Impact:** stance reads unknown.
- **Next check:** [labelled stance recordings](CUSTOM_MATCH_CAPTURE.md#stance-on-build-10079330) on `10079330`.

## Build 10079330: some counters, header values and clocks are not read

- **Expected:** the same values as on `10050079`.
- **Observed (2026-12-29):** the parser reports 0 for every player's assists and score (1,597 players, 162 rounds) lists no `gmSettings` (the header holds 484 tokens) and outputs no `matchResult` or `maxPlayersPerTeam`, so these have nothing to be compared with. No Custom round is saved on this build, and on the two type 13 rounds the counters disagree with the feed on 19 of 20 rows.
- **Impact:** Decode diagnostics shows **not read** for assists and score, and for every counter, with no clock, on any match type but 1, 2, 7 and 22. The parser's own `stats` assists and score are wrong on this build; do not use them.
- **Next check:** assists and score need a visible scoreboard before and after a known assist and kill. A Custom round recorded that way would also check its counters and clock; rerun `research.probe_build_readers` on it.

## Build 10079330: some death counters have no kill-feed death

- **Expected:** a player's death counter rises only with a feed death.
- **Observed (2026-12-29):** 23 of 1,587 player rows (type 13 aside) have a death counter of 1 and no feed death; 20 are in rounds where the parser names no winner. Health reached 0 for 19 of the 23, so the feed is likely missing those; the other 4 are unresolved. 54 kill rows differ, partly for the same reason and partly teammate credit.
- **Impact:** feed-based kills, deaths and alive counts may be incomplete on those rounds.
- **Next check:** footage of a round that ends without a winner; find where the parser stops reading its feed.

## Published hatches include furniture

- **Expected:** `floor.hatches` in `research/map3d/<slug>.json` holds only the sheet's checkered floor traps.
- **Observed:** it also holds rugs, sofas and planters, and misses some real traps. Since 2026-12-16 the 3D views and drop estimates use the printed checkers, as the 2D plan already did. The published field is unchanged.
- **Impact:** only floors with no sheet data, and other readers of the JSON, still see furniture. Fortress now shows no hatches, because none are detected on its sheets. Drop estimates were not recounted on saved matches.
- **Next check:** count drop estimates before and after on saved rounds, then replace the published field.

## Sheet hatch detector misses small or covered symbols

- **Expected:** the vector plan draws every printed floor trap.
- **Observed:** checkers about 12 px wide or partly hidden by walls and furniture are skipped, for example on Villa, Hereford and Nighthaven 2F. Fortress has none detected.
- **Impact:** some vector plans show fewer hatches than the official sheet. Use the **Official sheet** toggle to confirm.
- **Next check:** count misses per sheet by eye and add reviewed positions, or detect at a higher sheet resolution.

## Some hatch symbols measure larger than others

- **Expected:** a floor trap reads about the same size on every fitted map.
- **Observed (2026-12-16):** medians are 1.9 to 2.35 m on nine re-fitted maps. Border went from 2.76 to 2.11 m. Lair still reads 2.71 m. Changing Lair's scale by 5% either way [doubles its crossings](research/MAP3D.md#is-the-scale-right), so its scale is kept and its symbol is probably larger.
- **Resolved for Nighthaven (2026-12-16, evening):** its plan was drawn 40% too large (0.190 m/px). The [second pass](research/MAP3D.md#second-pass-roofs-printed-doors-and-two-more-maps-2026-12-16-evening) fits 0.136, which agrees with RainbowReplays (0.139), brings its hatch to about 1.98 m, and puts the reported Lab stair climbs on the printed stair.
- **Impact:** Lair's hatch symbols may be drawn larger than in game.
- **Next check:** [measure a known distance in game](CUSTOM_MATCH_CAPTURE.md#map-scale-check) on Lair.

## Stadium floor names and stacking look wrong

- **Expected:** a floor name matches the sheet it labels, and the sheet on a lower elevation band is the lower floor.
- **Observed:** on Stadium Alpha and Bravo, our 1F (sheet 2) matches RainbowReplays' 2F drawing and our 2F (sheet 3) matches its 1F (wall match 0.81 and 0.78 for Alpha, 0.80 and 0.89 for Bravo; the other pairing scores 0.20-0.35). Swapping them on one saved Alpha match (four of five rounds decoded) cut upper-floor wall crossings from about 47 to 24 per 1,000 steps; the lower floor barely changed. On Alpha, sheet 2 sits on the 30.21-35.30 m band and sheet 3 on 35.30-62.51 m, so if RainbowReplays is right the two sheets are stacked the wrong way round. That is a re-fit, not only a rename. Bravo is unregistered (no local replay).
- **Not available:** no decoded site name for either map. [`floor_names_probe.py`](../research/map3d/floor_names_probe.py) ran on 2026-12-17 against the only local Alpha match (Quick Match, 2026-12-12, five rounds): the four readable rounds had no site, R1 and R5 defenders stood at median z 34.7 m (current 1F band) and R2 and R4 at 38.6 m (current 2F band), and R3 failed in the parser. Without a site name the probe cannot say which band is the game's 1F or 2F. No local Bravo replay exists and the [public collection](research/PUBLIC_REPLAYS.md) has no Stadium file. The only independent evidence is one third-party drawing and one match.
- **Impact:** floor labels, and on Stadium the stacking of levels, may be wrong. Room names follow the sheet art, so they stay in the right rooms, but a Stadium player can appear on the other floor's plan.
- **Next check:** a Stadium Alpha or Bravo round whose header names a site (a standard or Custom bomb round), compared with the defenders' prep height as in [`floor_names_probe.py`](../research/map3d/floor_names_probe.py); or labelled footage. If it agrees, change the sheet order in `map3d.MAPS` for both maps and re-fit Alpha in a separate change. Kanal was fixed on 2026-12-17: [evidence](research/MAP3D.md#kanal-floor-names-2026-12-17). See [Room names](research/ROOM_LABELS.md#what-it-says-about-our-walls).

## Gadget points outside the published plan (2026-12-16)

The [saved-file check](research/GADGET_DISCOVERY.md#playback-and-map-checks) expected a registered sheet location for each timed point. Eighteen Clubhouse basement points project above the sheet (rounded y from -143 to -14 px, 16 possible canisters and two possible frags). The Activity jump now centers the observation even beyond the player footprint. Another 11 have no matching height band (Clubhouse 1, Kafe 2, Lair 3, Oregon 5). A point can fall outside a selected floor or the displayed drawing. Compare the Clubhouse basement edge and unbanded elevations with labelled footage and exterior positions before changing a fit. Do not snap observations into the building.

## Replay activity and map uncertainty (2026-12-14)

- **Coastline and Outback.** The reported Coastline R4 route should stay in the corridor. At 95.79 s the projection still sits about 0.6 m beyond the printed edge. On Outback R1 at 105.97 s the new 2F scene has a proposed guard and stairs, but their extents remain estimates. Prep containment also falls by 0.31 and 0.63 percentage points against a fresh legacy control. Room labels and apparent occlusion can be wrong. Check a third Outback match and labelled corridor, landing and railing footage against the [recorded points](research/REPLAY_SCENES.md).
- **Gadgets and smoke.** [Roster-linked markers](research/GADGET_DISCOVERY.md) can miss uses, particularly after repicks or without a clock fit. In [Villa R1](research/ENTITY_WORLD_STATE.md#a-still-deployable-one-labelled-claymore-death) a possible claymore has a later tag near a death, but the tag's cause is unknown. A dim dashed icon marks an earlier placement. It can remain after destruction or pickup. Throw icons disappear after two seconds. Device lifetimes and effect intervals remain unknown. Smoke areas are manual. A likely drone stays at its last recorded position through round end. Compare [paired captures](CUSTOM_MATCH_CAPTURE.md) before interpreting end tags, naming effects or claiming destruction.

## Library metadata is header evidence only (2026-12-14)

- **Expected:** A match list can show format, start time, perspectives and possible duplicate copies without reading whole files, and without treating header capacity as attendance.
- **Observed:** [`read_metadata`](research/TICK_CLOCK.md#read_metadata) checks the signature, build, field count, table-length bound and first table row, but not later rows; `durationS` is null. Folder time is compared with the earliest header time with a 120 s tolerance, so a renamed or copied folder that keeps its original time is not flagged. Both are zone-free wall times, so a match created within about a minute of a daylight-saving change would be flagged although nothing is wrong. Possible duplicates and perspective counts show on Match Review cards only, not in the advanced picker list. Content is hashed only when the same match, round and perspective repeats; a changed-byte group is labelled changed, not resolved. A list hashes at most 256 MiB of new copies, so in a heavily duplicated library some groups read as neither identical nor changed until later lists. The native match endpoint still returns the raw match ID and recording profile ID, and Live Review's round key contains the raw match ID (read in code, both predate library metadata). Header and hash caches are bounded at 4,096 entries each. On 112 saved files every header was `ok`, every inferred offset was UTC−8, and no duplicate group existed, so changed bytes and DST are covered only by synthetic tests.
- **Impact:** The card says only that a copy is possible; it never says which file is authoritative, and "perspectives" counts distinct recording keys, not players or team size. A corrupt tail can pass the metadata read. Keep capacity `maxPlayersPerTeam` out of roster and alive counts.
- **Next check:** Compare a changed-byte group and a folder-time conflict with a supplied copy, and revisit the cache bound if a library grows beyond 4,096 files. Use `read_header` when row order or duration matters.

## Decode diagnostics limits (2026-12-14)

- **Expected:** A diagnostics run is stopped at its time budget and uses little memory.
- **Observed:** It runs in the server process. The 60 s budget is checked between steps and inside the frame walk only, and crafted files inside the limits peaked at about 914 MiB ([measurements](DECODE_DIAGNOSTICS.md#limits-on-damaged-or-hostile-files)). The slowest of 112 saved files took 1.5 s.
- **Impact:** A crafted file could hold that memory and one busy thread for about a minute. Other requests are still served and a second run is refused. Native decode and Custom inspection call the same frame walk without a deadline or these limits; that predates diagnostics and was not tested here.
- **Next check:** Move the run into a child process if a real file approaches the budget. Decide in integration whether the other frame-walk callers need a limit.

## The native payload still carries profile IDs (2026-12-14)

- **Expected:** Browser responses carry player identity only where the page uses it.
- **Observed:** `rounds[].players[].profileId` was removed from decode responses, which nothing read. `native_tracks` still puts `profileId` on players in `/native`; its consumers were not audited here. Aim responses use profile IDs on purpose.
- **Impact:** None off the machine; the service is loopback only.
- **Next check:** In integration, trace `/native` consumers before removing it, and check the native cache revision.

## A bare `--parser r6d.exe` is accepted and then cannot start (2026-12-14)

- **Expected:** A parser path that passes the startup check can be run.
- **Observed:** `python server.py --parser r6d.exe` reports the parser present, and decode answered 500. The full path works. Seen once while testing the older parser from Git Bash on Windows; the cause was not traced. The default path is absolute.
- **Impact:** Affects only that hand-typed option.
- **Next check:** Resolve the `--parser` argument to an absolute path at startup.

## Collapsed rail handle covers content on narrow screens (2026-12-14)

- **Expected:** The collapsed Match Review rail leaves the main column readable.
- **Observed:** In headless Edge at 390×844, the floating **Details** handle (x 4–44 px) covered the left edge of Round Lab moment buttons, support summaries and attacker spawn group headings when they were scrolled under it. Main-column content starts at x 27–37 px.
- **Impact:** A few leading characters are hidden until the page is scrolled further.
- **Next check:** Reserve a left gutter or move the handle below 900 px (`ui/src/components/ReviewRail.css`), then repeat the hit test.

## Partial rosters still get app-derived alive counts (2026-12-14)

- **Expected:** Alive counts, 1vX clutches and man-advantage findings are held unknown when the roster does not describe who played.
- **Observed:** The [patched parser](research/PARSER_RELIABILITY.md) keeps the recorded roster and marks what it withholds, but Round Lab, player review and Coaching still count alive players from that roster. Five saved rounds have kill or death names the roster does not list, and one of them also lists five players against seven. Three of the five could not be opened before the parser fix.
- **Impact:** Player counts and the findings built on them can be wrong for these rounds.
- **Next check:** [Decode diagnostics](DECODE_DIAGNOSTICS.md) now shows `partial.offRosterNames` and each listed player's side. Decide in integration whether to suppress the count-based findings.

## Win conditions and objective actors are not available (2026-12-14)

- **Expected:** A round names why it was won and who planted or disabled.
- **Observed:** On build `10050079` the defuser timer's player ID matches no roster player, so the patched parser leaves the actor empty and writes no `winCondition`. Earlier output named the first roster entry in all 22 completions. Winners come from the score header and have not been compared with a final screen. A source checkout keeps its old `r6d.exe`, with the old values and the three crashes, until [rebuilt](../README.md#rebuild-the-parser).
- **Impact:** Do not use `winCondition`, `matchresult` or an objective `username` as observed evidence.
- **Next check:** Record a completed plant and a completed disable with both usernames and the final screen, then find the field that identifies the actor. See [Custom match capture](CUSTOM_MATCH_CAPTURE.md).

## Round Lab post-plant elapsed uses a feed estimate (2026-12-14)

- **Expected:** A moment's elapsed time places it on the same round axis as native playback.
- **Observed:** On saved match `9dd756bb7b9bef72`, round 2's raw `DefuserPlantComplete` carries `time: "1:26"` and `timeInSeconds: 86`; [Round Lab](../round_lab.py) therefore estimates plant elapsed `225-86 = 139 s`. Native clock reset gives `125.94 s` (`clock 0:45`), and the round lasts `132.16 s`, so the estimate is impossible. Later Round Lab moments inherit the error: kills at `142` and `168` s against native `127.395` and `131.84` s. Maximum event-time differences against native were `1.588 s` before plant on round 2 and up to `36.16 s` after it; other rounds in the same match differed by `7.134-22.155 s`, again mostly after plant. The raw round has no duration or plant timestamp, so parser-only decode cannot recover the native plant time. Round Lab displays the raw feed `clock` (correct labels such as `1:26` and `0:42`) and uses `t` for ordering and links.
- **Impact:** Round Lab and feed-only Live Review rows keep a feed-derived elapsed estimate after plant, while native tracks, Aim and Recap use the clock-reset time. Evidence jumps resolve the native event and clamp to round duration, so they do not seek past the end, but ordering or text that uses `t` can disagree with native by tens of seconds. Extended Custom rounds have no native clock and remain raw-tick only.
- **Next check:** Record a completed plant with the HUD and a known action time, or enrich Round Lab from native clock-reset data if the extra decode cost is accepted. Until then, keep the raw `clock` label as the displayed value and treat post-plant `t` as an estimate.

## Clock origin and scoreboard coverage (2026-12-14)

The [follow-up](research/REPLAY_FOLLOWUP.md) found about 985 ms between whole-label and dense countdown calibration, plus substantial linear drift on some rounds. A seek should identify the same moment across phases. Compare against visible phase boundaries before changing the elapsed axis. The [candidate tick clock](research/TICK_CLOCK.md) measures the gap between the two on held-out packets but does not change playback; its pause handling has no saved-match example. JSON reports no positive assists or score despite 266 candidate assist increments and 8,523 joined score writes. Compare the same player's scoreboard before and after an assist. Keep the possible planter counter unavailable as a confirmed identity until a named capture verifies it.

## Scoreboard candidates disagree with the feed and miss two increments (2026-12-14)

- **Expected:** Candidate kill counters match feed credit, and each round's last value equals the next round's baseline.
- **Observed:** On 109 parsed build `10050079` rounds, 27 of 1,000 player rows disagree on kills (23 show only a teammate being credited, for an unknown reason; 1 a team kill; 1 both; 2 feed names missing from the roster). Two of 798 adjacent links have a fourth-field increment with no write in the round. [Evidence](research/SCOREBOARD_READER.md#evidence). The patched parser also reads the two match type 13 rounds, where counters and feed differ far more: 19 of the 19 new kill rows and 19 of the 20 new death rows, with counters rising by 226 kills against 102 in the feed. See [the rerun](research/SCOREBOARD_READER.md#patched-parser-rerun).
- **Impact:** Do not replace feed credit with the counters, and do not treat a zero fourth-field delta as proof that nothing happened. F must flag or suppress counter and feed comparisons for match type 13.
- **Next check:** Record a kill where one player downs and a teammate finishes, a team kill, and a completed and canceled plant, each with the visible scoreboard before and after. See [the capture checklist](CUSTOM_MATCH_CAPTURE.md). Reproduce with `python -m research.replay_scoreboard_gaps`.

## Some maps were not improved by the new placement (2026-12-16)

- **Expected:** every fitted map gains from the [overhead camera fit](research/MAP3D.md#overhead-camera-fit-2026-12-16).
- **Observed:** Nighthaven's scale could not be pinned down. Outback showed no clear gain. Coastline's wall contacts agreed better but its crossings did not fall. Stadium Alpha has one match and stayed over the gate (27.6). Calypso has no new match. All five kept their earlier plan. Maps with no saved match remain unregistered.
- **Update (2026-12-16, evening):** Nighthaven and Outback are now placed, from a [starting point read by eye](research/MAP3D.md#second-pass-roofs-printed-doors-and-two-more-maps-2026-12-16-evening). Outback is the weakest placed map: 8.3 to 11.6 crossings per 1,000 steps on held-out matches. The Coastline candidate lines up better with the printed doors and hatches but crossed more walls (5.7 against 4.7 per 1,000 steps), so it was not published. Stadium Alpha and Calypso still keep their earlier plan.
- **Impact:** on Coastline, Stadium Alpha and Calypso players can still cross drawn walls; on Outback, less often.
- **Next check:** refit Coastline when two more matches are saved. Save or download Stadium Alpha and Calypso matches and fit from a placement read by eye; for Stadium Alpha also try its 1F and 2F sheets swapped.

## Re-fitted maps keep tracing errors (2026-12-16)

- **Expected:** every drawn wall exists in game and every game wall is drawn.
- **Observed:** Bank 2F lacks a diagonal outside wall. On Lair 2F, outdoor diagonals are traced as straight strokes. Some large furniture is still traced as wall. Kanal was fitted on one match, so only other rounds of it could be held out, and no wall was opened. Oregon's 8 to 17 crossings per 1,000 steps on unseen matches fell to 2.3 to 3.3 once its printed doors were opened (2026-12-16, evening).
- **Impact:** a player can look blocked where they were not, or visible through a missing wall. Do not use the plan as line-of-sight evidence.
- **Next check:** compare the Oregon basement and Bank 2F with labelled footage, then correct the strokes.

## Two public downloads cannot be used (2026-12-16)

- **Expected:** every Ubisoft league download unpacks and decodes.
- **Observed:** all 12 rounds of [8539](https://www.ubisoft.com/en-us/esports/rainbow-six/siege/match/8539) crash the parser (`PlayerStats`, index out of range), so its map is unconfirmed; it was picked as Fortress. [8734](https://www.ubisoft.com/en-us/esports/rainbow-six/siege/match/8734) holds the same 11 files in two folders, one named for the Lab and one for Bank, and the collection tool refuses repeated round names.
- **Impact:** both are left out of the catalogue and of every map result.
- **Next check:** guard the empty list in the parser's `stats.go`. Let the tool skip a repeated round when its content is identical, then see which map those 11 rounds are.

## Legacy outcomes can be unknown when the preceding round is unavailable (2026-12-14)

- **Expected:** Each decoded round names the team that gained the point.
- **Observed:** The [nine legacy public fixtures](research/PARSER_RELIABILITY.md#legacy-round-scores) have placeholder starting scores. Match Review and native payloads now resolve an outcome from a unique adjacent header in the decoded scope, covered by synthetic tests. The four later public rounds have no adjacent file and remain unknown. Live Review checks each file independently, and eight legacy fixtures fail its container-completeness check.
- **Impact:** A later legacy round viewed on its own can show an unknown result even when it has a cumulative score. Live Review may retry on older formats.
- **Next check:** Obtain consecutive saved pre-Y9S4 rounds to verify recovery end to end. Before extending Live Review to those formats, verify a container-completeness rule on full and deliberately truncated copies.

## Weapon identity and ammunition field semantics are not decoded

- **Expected:** An ammo line names the weapon and the exact magazine value the HUD shows.
- **Observed:** Build `10050079` records a per-weapon magazine-style counter (`0xDE96CA77` property records and the matching ammo packet). One decrement is one recorded shot, an upward jump is a reload or pickup, and a multi-field drop with an unchanged running total is a reserve transfer. The weapon identity is not decoded and the field's exact meaning (magazine vs. loaded magazine + chamber vs. reserve) is open. Reload-packet hash labels are inconsistent on this build. Weapon ownership is inferred from unique prefix refs at `-20`/`-27`; conflicting candidates stay unowned. On the 2026-12-12 standard corpus 349/408 eliminations (85.5%) are packet-timed, 250 (61.3%) have any killer-side evidence, 244 (59.8%) have a fresh killer magazine, and 82.7% of timed weapons (940/1137) have an inferred owner. The non-standard respawn round's feed clocks do not map to a usable elapsed time and are excluded from the standard statistic. It remains open whether a property reading and a packet-TLV-only reading can ever diverge; the old TLV fallback was removed because it added zero standard-corpus rows.
- **Impact:** Aim markers and death lines are recorded counter changes, not a HUD reading or a per-bullet shot log; a decrement does not prove a hit or aim at the victim, packets can aggregate a burst, and a post-death drop is never counted. A weapon without a unique prefix ref, a stale counter, or a missing packet-timed elimination keeps null kill fields and a reason. Coaching's `low_ammo_death` fires only with a packet-timed elimination, an unambiguous owner and a fresh non-transfer counter; a reserve-transfer reading is shown as "reload in progress (counter moved to reserve)" and is never a low-ammo death. Live Review publishes the verified feed while ammo is still `pending`, so a timeout does not hide the round.
- **Next check:** One annotated Custom capture with the HUD ammo count visible and two named players: one fires three single shots, the other a ten-round burst, then both reload and one kills the other or a bot. Annotate the fire, reload and kill times. That confirms the field name, magazine size, reload jump, source-byte transition order and the killer-weapon owner join. See [ammo research](research/AMMO.md) and [the capture checklist](CUSTOM_MATCH_CAPTURE.md).

## Revive and DBNO events are not decoded

- **Expected:** A saved round names who downed, revived or finished a player, and the exact down/revive timing.
- **Observed:** The replay health track records HP snapshots but no down, revive or reviver identity. Team Recap and Coaching infer **Downed (inferred)** from a 0 HP reading with no trusted elimination and **Revived (inferred)** from a later above-0 reading. The health track only samples changes, so the revive time is the first recorded above-0 reading, not the exact revive tick. Saved Coastline R6 (match `9dd756bb7b9bef72`) is the current fixture: noSleep_rb6 reads 0 HP at 151.28, 20 HP at 163.186, then 0 at 191.094.
- **Impact:** Downed and revived are inferred, never official. No reviver is named and DBNO never increments a kill or death count. A 0 HP reading held across a sparse gap can lag the real state change.
- **Next check:** Find a replay or labelled footage that decodes a revive actor and the down/revive ticks, then replace the inference or label it beside the observed event. See [Team Recap](ROUND_RECAP.md) and [the decision](DECISIONS.md#2026-12-12--infer-dbno-and-revive-from-the-health-track).

## Gadget ownership, gadget kind and the trigger actor are not decoded

- **Expected:** A posthumous kill names the device, its owner and who triggered it (for example a Kapkan trap).
- **Observed.** In [Coastline R6](research/GADGET_DISCOVERY.md#playback-and-map-checks), Kapkan received posthumous kill credit at 0:34 after elimination at 1:19 on the feed. A nearby EDD candidate has an end tag 0.265 s before the kill. The event supplies no weapon, device or trigger field.
- **Impact:** Coaching marks such a death `killer_already_eliminated` with source **device or other (weapon not decoded)** and never states which device or who triggered it. A packet-timed elimination gets the firm wording; a terminal 0 HP run is hedged as a possible posthumous or device kill. The `caught_together` spacing cue is a heuristic from near-simultaneous HP loss (two ±0.25 s windows, so readings can be up to ~0.5 s apart) and proximity, not decoded utility state.
- **Next check:** Decode gadget class, ownership and trigger events, then replace the "device or other" wording with the observed source. See [Coaching](COACHING.md#posthumous-kills-and-caught-together-2026-12-12) and [recording coverage](RECORDING_COVERAGE.md). The [2026-12-14 entity probe](research/ENTITY_WORLD_STATE.md#ownership) found one weak owner signal and no independent cross-check; it verified no class or owner. The [2026-12-17 type, ownership and lifecycle probes](research/GADGET_DISCOVERY.md#gadget-type-ownership-and-lifecycle-probes-2026-12-17) added consistency counts and terminal-tag coverage but did not change this.

## Live Review does not attribute off-roster victims to a team

- **Expected:** A guest teammate who dies appears in the recorder's **Deaths this round** list.
- **Observed:** The team filter uses the roster's `teamIndex`. A feed name that is absent from the roster (for example a Quick Match guest) has no team, so it is shown only when the recorder's team is unknown. Its operator and team are marked unknown and it is never guessed onto a side. A guest killer is shown by name on a roster victim's row.
- **Impact:** A team death by a guest victim can be absent from the filtered list even though it is in the decoded feed. The row still appears in the **Team unknown** view, and an off-roster killer is visible on the victim's row.
- **Next check:** Find a saved round where a guest teammate dies and confirm the feed carries any stable team field; then join on it rather than the roster. See [Live Review](LIVE_REVIEW.md#deaths-this-round) and [the decision](DECISIONS.md#2026-12-12--deaths-are-feed-first-and-aim-facts-need-an-existing-index).

## The Windows binaries are unsigned

- **Expected:** A downloaded installer and app run without a SmartScreen or antivirus warning.
- **Observed:** Neither `SiegeReplayLab-Setup-<version>.exe` nor the bundled executable is code-signed. Windows may show **Windows protected your PC** and some antivirus products may quarantine a newly published unsigned executable. The release publishes `SHA256SUMS.txt` from the same release, which detects a corrupt or truncated download but not a compromised GitHub account or a malicious release.
- **Impact:** Friends need the **More info → Run anyway** step, or a false-positive report to their antivirus vendor. A hostile release publisher could replace both the installer and its checksum.
- **Next check:** Confirm a clean Windows 10 and Windows 11 install from the published release, then add Authenticode signing (and publisher pinning in the updater) when a certificate is available. See [install](INSTALL.md#2-run-it-past-smartscreen) and the updater [security boundary](DISTRIBUTION.md#in-app-updates-from-github-releases).
- **Unverified here:** No signed build, no clean-machine install from an actual GitHub Release, and no antivirus scan were performed in this change.

## First-run asset downloads depend on Ubisoft's CDN and archive layout

- **Expected:** Clicking **Download** fetches all 27 map archives and 78 operator badges, so the installed app can show official sheets and icons.
- **Observed:** The installer reuses the research scripts' fixed archive table and page scraping (`ubistatic-a.ubisoft.com`, `staticctf.ubisoft.com`) and normalises every sheet with Pillow. Automated tests use injected downloaders and a local fake archive only. The fetchers now cap uncompressed archive data at 200 MB and 12 sheets per map, reject Pillow decompression bombs, verify every output image (including the 1600x900 fast path) and limit icons to 1024x1024 PNGs; redirects are checked hop by hop. A complete live run of all 181 files was not performed on this checkout, and Ubisoft may rename an archive, change the roster page markup, move the operator image host or block requests.
- **Impact:** A changed CDN can leave `partial` or `error` with a readable message while the rest of the app still works; missing files fall back to the "not installed" text and operator initials. The known operator manifest can lag a new operator release.
- **Next check:** Run one real first-install on a clean machine, compare the `have`/`expected` counts with the downloaded folders, and repeat after a Ubisoft site change. Update the archive table or roster manifest when an item fails; see [Distribution](DISTRIBUTION.md#first-run-ubisoft-assets).

## Review overlays can cover Team Recap controls

- **Expected:** The download and camera reset buttons remain clickable when scrolled into view.
- **Observed:** In Edge on saved Lair R4 (`5a6ff235289aeb6e`), the open review rail intercepted the reel download button at 390×844, and the missing-assets notice intercepted Reset camera at 1440×900.
- **Fixed for the artwork offer, 2026-12-17.** The [offer](DISTRIBUTION.md#first-run-ubisoft-assets) now occupies space above the workspace. In saved Villa R1 its collapsed and expanded bounds cleared Team Recap at 1440×900, 390×844 and 360×640.
- **Drawer close and keyboard, 2026-12-17.** On saved Villa R1 in headless Edge at 390×844 and 360×640, the narrow drawer's 44×85 px close button was inside the screen and hit-tested as itself. Focus stayed in the drawer for 40 Tabs, a tap closed it, and focus returned to the toggle. The drawer now yields Tab and Escape to another open dialog.
- **Remaining impact and next check.** The open rail can block pointer activation. Repeat the Lair case with the rail open and collapsed, verify the close control and focus return, then check the reel button with pointer and keyboard.

## Rewind the setup paths not checked in a browser (2026-12-17)

- **Checked 2026-12-30:** the [setup paths browser check](research/REPLAY_SCENES.md#browser-check-of-the-setup-paths) was adapted to the Replay-only workspace and passed 21 of 21 in headless Edge on saved matches: the 3D cut and Back, the WebGL 2 fallback, cross-match and Notes cues, the Focus trap and reel lock, reduced motion, finding **Rewind the setup**, on-demand panels and the Live links (republish simulated). No app defect was found. The fixes it covers were ported on 2026-12-29.
- **Resolved 2026-12-18:** packet 6's **Save cue** now sits in the Replay rail's Coaching panel (Findings → finding detail); Team Recap's setup review (`SetupCue.tsx`) saves setup-pair cues through the same store; the Coaching workspace no longer exists.
- **Expected:** Each [Rewind the setup](research/REPLAY_SCENES.md#rewind-the-setup-2026-12-17) path behaves as described in a real desktop browser. Phone and touch are best effort ([decision](DECISIONS.md#2026-12-17---desktop-first-phone-layout-is-best-effort)).
- **Still not checked:** a real second save arriving on Live; the message shown when a lazy chunk fails to load; choosing among several placements and legacy or co-located saved cues (unit tests only); the canvas cursor; the recorded reel file; phone stage height on Team Recap and Aim; a real touch device; any map other than the one the run picked. The Coastline Kapkan case is a synthetic distance fixture, and no saved-round audit measured how often the list fills to three.
- **Impact:** Low. The unchecked paths may regress unnoticed, and the script is run by hand, not in CI.
- **Next check:** run packet 8 of [Review 6](reviews/review-6.md#8--independent-acceptance) with an independent tester, and watch a real save arrive on Live.

## A figure with unknown yaw keeps an earlier facing

- **Expected:** A figure with no recorded yaw shows no facing.
- **Observed:** The humanoid model always has a front. Team Recap, Aim and Custom hide the arrow or cone, but before a figure's first known yaw it is drawn at the default 0° (east) orientation, and afterwards it keeps the last drawn facing, so after a seek it can face a direction recorded at another moment. A Team Recap reel export, and a reel preview started from the beginning, start from the default orientation. Held yaws (up to 1.5 s old) are not flagged on screen.
- **Impact:** Read facing from the visible heading cue. The top-down reel pass has heading arrows for chapter participants with available heading. Room context uses the 3D look cue for those participants. When the cue disappears, heading is unknown.
- **Next check:** Decide on a facing-free figure for this state. See [the decision](DECISIONS.md#2026-12-12--unknown-yaw-keeps-the-last-facing-and-0-0-is-not-a-result).

## Candidate stance is not verified footage

- **Expected:** A stance readout that can be trusted at a playhead or event time.
- **Observed:** Build `10050079` exposes two exact `3806`/`3808` extension layouts for standing, crouched and prone. Raw snapshot ticks are kept for every classified pawn; elapsed rows are exposed only when a conservative phase-aware clock check passes, and the check now also requires distinct monotonic anchors, a clear prep-to-full-action reset and per-transition bracketing. Oregon's capture returns the expected eleven raw ticks but fails the timed gate, and its prep value near `0:30` disagrees with the report. The two unlabeled 10-pawn exercise files keep raw only. Conflicting, unsupported and coverage-break samples become explicit unknown boundaries rather than being silently bridged.
- **Impact:** A displayed stance is a labelled candidate. It can be the recorded state before a change (shown as `held`/inferred) or after the last recorded change; initial stance is unknown, an unknown boundary stops the hold, and no stance is current at or after death. Native naming requires a unique direct roster-owner vote with no tie, duplicate or fallback, so an ambiguous pawn keeps raw stance by handle in Custom rather than a guessed name. The field supplies no eye height. The figure shapes and label/health anchors are visual, while recorded position, heading, floor and death precedence still win. Timing, coverage and rendered pose are not independently validated, and annotations without their own stance stay unknown.
- **Next check:** Validate timing, initial stance and coverage against synchronized HUD footage with repeated stance changes and standing/crouched movement, then compare eye height and the rendered pose. See [stance in saved replays](research/STANCE.md#implementation-and-verification-2026-12-10) and the [capture checklist](CUSTOM_MATCH_CAPTURE.md).


## Aim shows recorded headings, not shots

- **Expected:** Users want to see where they were *shooting* relative to the enemy's body, separate from where they were *looking*.
- **Observed:** Aim shows the recorded heading and observed pitch at first contact and at the elimination anchor, plus the kill feed's headshot flag. Shot, fire, hit and impact data are unavailable in Aim. The extractor's `pawn_heading` can fall back to view rotation for body-layout records such as `b803`. The full-rate track keeps the record name and drops the rotation field used. View-layout records include `b801` and `38xx`. Camera agreement during lean, peek and turns is unverified.
- **Impact:** A marker is a heading, never a bullet position. The elimination marker is outcome time: kill-feed times can trail the actual shot by up to about a second, so the player may have turned since. The silhouette head outline assumes a standing target at equal eye height; stance, lean and the real eye offset are not decoded, so a crouched target's head would sit lower and the outline can mislead there. Left/right handedness is also unverified. When pitch is unrecorded the 3D ray is drawn dashed and level for drawing only.
- **Next check:** Carry the rotation field used through extraction into the stored track. Compare recorded heading and pitch with the visible crosshair in annotated stationary-target footage, including holds on the target and to either side and the stance and lean controls. See [the Custom capture checklist](CUSTOM_MATCH_CAPTURE.md#2-movement-pitch-and-drone--one-separate-round).

## Replay health coverage varies by build and timing

- **Expected:** A replay health readout needs verified current HP for the selected player at the playhead.
- **Observed:** Build `10050079` exposes snapshot-matched HP when the roster join and timer group are supported. Before the first timed sample or across an untimed update the viewer reports unavailable. The raw-tick inspector retains valid health in the sparsely anchored Custom captures. See [the health captures](research/AIM_PITCH_AND_HEALTH.md#player-health-property-confirmed-by-two-annotated-custom-rounds).
- **Impact:** A normal Replay clock with sparse anchors can disagree with the countdown stored beside the health update. The health bar still follows the snapshot playhead. The health tooltip retains the stored countdown, and Custom 3D has exact raw-tick jumps.
- **Next check:** Validate elapsed timing against synchronized HUD footage across phase changes and measure coverage on a second game build. See the [Custom capture checklist](CUSTOM_MATCH_CAPTURE.md#3-optional-later-rounds--only-if-you-want-to-collect-more).

## Target-paper plot coverage needs a same-anchor vertical pair

- **Expected:** Every indexed duel can be placed on the projected-aim target paper.
- **Observed:** The additive overview `plot` includes only duels with finite `horizontalErrorHead` and `plotVerticalErrorHead` from the same contact-time yaw tick and no paired position gap. Older indexes without the additive block, missing pitch, or a separately sampled vertical estimate are excluded and counted under `missingHorizontal` / `missingPaired`.
- **Impact:** The plot is a coverage-limited subset, not all fights or shots. Detected contacts and fallback anchors are separate source instants; the UI does not silently mix them. The overview response needs a re-import for older stores to include the additive block.
- **Next check:** Re-import an older match and confirm the coverage denominator changes while excluded fights remain in the context tables. Compare a pitch-present and pitch-missing fight at the same anchor.
- **Saved-match check:** The read-only `tierA/6` index contained 678/1,220 duel perspectives with a vertical contact estimate and 466/1,220 with a same-tick two-axis pair. The same Lair R4 produced zero pitch columns at 5 Hz and 11,969 pitch-bearing full-rate rows. See the [pitch investigation](research/AIM_PITCH_AND_HEALTH.md#vertical-aim-drops-out-at-several-points).

## Practice cue comparison is limited to the loaded match

- **Expected:** A saved cue can be revisited against compatible later evidence from another session.
- **Observed:** A cue keeps its exact match/round/event/time, player, map, site and side, and the app lists compatible decoded findings only for the match currently loaded. Saved cues from other matches appear in the list, but opening them requires loading that match first. The app does not load every saved match at once.
- **Impact:** Cross-session comparison is available when the later match is opened, not as a global query. Missing comparisons are labelled unavailable rather than guessed.
- **Next check:** Load a match with a saved cue, open **Notes & evidence**, and verify both the same-match compatible finding and the other-session cue listing at phone and desktop widths.

## Native actor and pose coverage is uneven

- **Observed:** On build `10050079`, 14/86 rounds missed at least one validation gate. Full-rate yaw and pitch are present on 68.80% and 43.91% of emitted rows, respectively. This is row coverage, not time or shot coverage. See [the audit](archive/RECORDING_COVERAGE_2026-12-06.md#coverage-inside-the-current-full-rate-output) for denominators and reproduction.
- **Impact:** Do not fill missing angles or bridge unsupported paths. The one exception is [a silence whose two ends match](research/STILL_POSITIONS.md), in 5 Hz tracks only. 3D & Aim still splits a standoff at such silences, which inflates its contact count. An excluded round can still have usable feed evidence.
- **Next check:** Compare stationary, stair and pitch samples with independent footage; measure what is supported by source and build.

## Floor geometry remains schematic

Single-floor vectors no longer redraw lower-floor walls, and an isolated upper 3D floor shows only the incoming flight's high treads. Official sheet artwork can itself show rooms below; scans may also have extracted those strokes into the selected floor (the Coastline 2F deck is one reviewed example). Window candidates can still be misclassified or missing, and wall endpoints and the stair silhouette can disagree around landings. For remaining leaks or incorrect openings, compare the same floor in the [vector/official gallery](research/MAP_SVG_PLAN.md#local-comparison-gallery) and the 3D view, then mark the specific sheet strokes or landing for review.

Registered plans approximate elevations. The display clears the fitted slab in the reported Clubhouse 2356 and Coastline 2058 cases. The lift applies only near a fitted surface, so another local elevation mismatch can still clip a figure. Stair flights are mined from saved climbs on the fitted maps with cached tracks: 13 supported maps have sidecars including [Outback](research/REPLAY_SCENES.md). The earlier 12-map `stairs.py --check` reported 11 current against **Kanal stale** (35 flights/109 climbs in the sidecar; the current cache mines 30 flights/117 climbs after its refit). Kanal was not re-mined in this change; that is pending a reviewed remine. Climb identity is per source cache file and round ordinal, because cached rounds carry a null decoded round; this keeps the same player's climbs in different rounds separate. Evidence is part of the current check, so a sidecar whose counts predate that identity is stale. Stadium Alpha is `approximate` and has no cached tracks. The 13 unregistered maps have no fitted geometry. A stair no one climbed in a saved replay is still missing, and flight outlines are blocky corridors, not surveyed steps. Oregon's 3F has no elevation band, so no flight may be labelled 2F→Roof across it; the 18 climbs previously stored on seven such `2→4` fragments are rejected, and Oregon now publishes 15 flights/95 climbs. Broader coverage needs paired floor plans, saved climbs, and footage for local geometry checks. See [map research](research/MAP3D.md#2026-12-13--stair-flights-mined-from-saved-climbs).

On saved Coastline R4 at 95.79 s, the recorder projects about 0.6 m past the printed 1F corridor edge; the low sill is an estimate. Outback R1's stair silhouettes and 2F guard are also schematic even after removing display intersections. On [Nighthaven 1F Kitchen](research/REPLAY_SCENES.md#nighthaven-kitchen-wall-conflict), two disputed spans now appear as dashed guides to avoid occluding replay movement. Their correct structure and the accuracy of the surrounding fit remain unverified. Use the [saved comparison points](research/REPLAY_SCENES.md#coordinate-and-geometry-follow-up) and capture labelled landings, the guard, the corridor edge and the Kitchen wall before asserting exact geometry.

The [Nighthaven Lab stair](research/map-detail/nighthaven.md#lab-stair-display-review-2026-12-14) conflict is resolved (2026-12-16): the plan was drawn at the wrong scale, and at the corrected scale the saved climbs land on the printed L. The hand-made 24 px display shift was removed, so the visible stair and the recorded support agree again.

## Camera, gadget and world state are incomplete

- **Observed:** Non-pawn tracks are candidates; class, ownership, lifecycle and spectator identity are unverified. Blueprint walls and props have no decoded damage state. Reconstructed cameras use assumptions; pitch is build-gated, and stance/eye-height, exact shot timing and visibility are unverified. See [recording coverage](archive/RECORDING_COVERAGE_2026-12-06.md#whats-in-the-recording-but-unused-or-only-partly-understood) and [wall research](WALL_STATE_RESEARCH.md).
- In [3D Team Recap](ROUND_RECAP.md#rotations-and-destruction), inspect the automatic estimates on Lair round 2 from Dec 5 at 23:11. Two suggestions appear. Actual destruction should follow the instant and shape of a breach. Estimates can appear late, miss unused openings or cut a misaligned wall. Unstable or truncated landings now leave hatches covered. A confirmed drop cannot establish whether a hatch was originally open. The [solid-wall diagnostic](WALL_STATE_RESEARCH.md#passage-estimates-and-reviewer-marks) still found 219 apparent crossings in 138 rounds when testing the same rules against solid labels. Nearby parallel faces may share a count. In the [prep comparison](WALL_STATE_RESEARCH.md#preparation-activity-and-passage-confirmation), the same 81 rounds yielded 75 full-rate passages and 78 at 5 Hz, with unequal totals in three rounds. After checking the exit margin and cue radius, both rates agreed on the 12 violet cues and which five were followed by a qualifying crossing. Review the remaining differences against independently timed footage. Unused holes and openings away from eligible panels remain unknown. Compare against independently timed footage and intact controls before using them as evidence of damage.

- **Saved-match check:** [Chalet R6 engagement 2607](WALL_STATE_RESEARCH.md#chalet-r6-engagement-2607) has a strong Azami barrier candidate in the native snapshots. Aim omits the deployed shape, and its state at elimination remains unresolved. The nearby panels have candidate interaction records, with no decoded R6 cutout.
- **Impact:** Static plans and tracked player positions cannot establish what someone saw or when a wall changed.
- **Next check:** Time-align the [received wall and gadget controls](CUSTOM_MATCH_CAPTURE.md) against labeled observations. The [drone control](research/LAIR_MOVEMENT_CONTROL.md#follow-up-drone-and-operator-separation) supports separate pawn and gadget motion in one recording; class and ownership still need independent verification. The [entity probe](research/ENTITY_WORLD_STATE.md) lists the [captures that would settle each question](CUSTOM_MATCH_CAPTURE.md#4-entity-and-world-state-controls-wanted-2026-12-14).

## Recap dense labels and cross-floor picking need broader coverage

- **Expected:** Interactive names stay readable and pivots come from visible map surfaces.
- **Observed:** [The camera follow-up](reviews/review-5.md#camera-and-label-follow-up) closed the camera-jump issue in the sampled Lair views. Three player labels were present without overlap. It did not cover a packed ten-player elimination or a visible floor directly behind a fully faded one.
- **Impact and next check:** In crowded views some names may be hidden when no slot fits. Check a ten-player elimination and repeat pivot picking on overlapping floors and a sparse reference at desktop and phone widths.

## Defuser plant start and carrier are undecoded

- **Expected:** Show who carried and planted the defuser, and the planting duration.
- **Observed:** Build `10050079` decodes `DefuserPlantComplete` (20/20) but never `DefuserPlantStart` (0). The older parser's planter was always a defender because it [defaulted to the first roster entry](research/PARSER_RELIABILITY.md#what-was-wrong); the patched parser leaves the name empty. No carrier field exists in the native payload. Match Review therefore shows **Defuser carrier: not decoded**, draws no carrier icon, and does not position anyone at the reported plant position. The timeline's planting band is an explicit `7 s` game-rule assumption, not observed evidence.
- **Impact:** Carrier-specific coaching and a verified planting start remain unavailable. The separate [estimated floor marker](research/ENTITY_WORLD_STATE.md#planted-defuser-position) is shown only after completion.
- **Next check:** Capture completed and canceled plants in [Custom match capture](CUSTOM_MATCH_CAPTURE.md), including who is carrying, when the prompt appears, and where the case stays. Measure the actual planting duration on labelled footage.

## Objective attribution and elapsed-time accuracy need controls

- **Observed:** Objective actors can be missing or unreliable, and countdown resets cannot by themselves locate the event on the elapsed clock. Packet-joined kill/death events can also be outside the fit's anchors. See [timing coverage](archive/RECORDING_COVERAGE_2026-12-06.md#what-the-app-has-and-uses).
- **Impact:** Carrier-specific coaching and exact event placement may be unavailable. Bracketed feed time does not certify the time of the shot.
- **Next check:** Capture prep/action and plant/defuse clocks with extra anchors, hold one out per usable segment and report residuals and unmatched events.

## Extended Custom countdowns cannot be aligned for playback

- **Observed:** The frame-start bug is fixed on the [three Lair controls](research/LAIR_MOVEMENT_CONTROL.md#decoder-follow-up). The 30-minute Custom countdown still lacks a reliable snapshot-to-HUD mapping.
- **Impact:** A recognized extended countdown blocks the match-wide native payload and new Aim imports. A failed reimport can leave previous Aim index rows readable. Feed review and [Custom 3D raw-tick inspection](CUSTOM_3D.md) are available.
- **Next check:** Verify a Custom clock join against independently labeled, held-out anchors before enabling timed playback.

## Live Review and clip export depend on the local environment

- **Observed:** A round appears only after Siege writes a readable replay. Unknown container formats can stay in retry. The header now distinguishes waiting from a displayed round whose source file was removed or changed after it was read, disables links for that source, and binds each readable link to the server's file revision so a changed file is rejected rather than opened. A fresh in-game save was not available for the 2026-12-07 fixture pass. Clip download or sharing still requires compatible browser capabilities, but the chapter-selection summary now probes the browser's actual H.264 encoder support and falls back to MediaRecorder or "Unavailable" before promising a container. See [Live Review](LIVE_REVIEW.md) and [Team Recap](ROUND_RECAP.md).
- **Impact:** The last readable review can remain on screen after a round finishes; its stale/removed source is named, but the new-save transition is not independently observed. Export/share behavior can vary by browser.
- **Next check:** Verify a fresh save and exact-round link, then check uninterrupted browser playback and the OS Downloads/Discord handoff. The [Lair subset export](reviews/review-5.md#production-recap-export-playback-and-labels) already played at the beginning and after a seek near the end in Edge, and sampled encoded frames identified both selected chapters.

## Guided encounter authoring and map catalogue need a browser pass

- **Expected:** Author a manifest from a selected event, validate it, import it through the service, and browse every bundled map sheet with correct floor labels and source links.
- **Observed:** Unit tests cover manifest structure, rejection of unsafe/ambiguous values, route round-tripping and the 27-map catalogue. The browser flow, downloaded `siege-event-evidence/1` file and plan-texture rendering were built but not checked in a browser; authoring was exercised with the synthetic fixture only, not independently labeled footage.
- **Impact:** The flow may still have layout or focus issues on phone/desktop, and manual coordinates remain author assertions rather than verified positions.
- **Next check:** In **Replay → Tracks**, author from one real selected event, import it, then verify citations and POV mapping. Browse Bank, Stadium and an unavailable map; toggle **Plan texture** and confirm sheet naming. Continue with independently labeled footage before promoting the authoring claims.

## End-to-end review usability has not been re-scored

- **Observed:** [Independent review 4](reviews/review-4.md) rated team/opponent review 8/10 and the other categories 7/10, before subsequent fixes. Helper tests cover some of the fixes, but do not measure browser paint latency or certify keyboard focus and narrow-layout behavior.
- **Impact:** The old scores are useful for choosing regressions to retest, not for judging the current build.
- **Next check:** Repeat the [scorecard](SCORECARD.md) on desktop and phone widths, including timeline clusters, focus after an event jump, and input-to-painted-map scrub latency.

## Map auto-build is unavailable in the installed app

- **Expected:** A new map with no bundled geometry could be fitted from imported replays, as it is in a source checkout.
- **Observed:** The installed (frozen) launcher constructs `MapAutoBuilder` with `available=False` and never spawns `sys.executable` build scripts. Imported tracks are still cached under the user data folder, bundled `research/map3d` geometry is read, and the API reports `{"state": "unavailable"}` with a clear reason instead of queuing a build.
- **Impact:** Maps without bundled or previously published geometry stay on the schematic/unregistered fallback in the installed app, and a second match cannot trigger a re-fit. Development behaviour is unchanged. No PyInstaller bundle or installer was exercised in this step.
- **Next check:** Package the build scripts as a frozen helper or ship prebuilt geometry for every supported map, then run an import on a map with no bundled registration to confirm the build path and status copy.

## Hereford roof legend produces geometry

- **Expected:** Printed map keys contribute no wall spans or hatch symbols to the building.
- Project the Hereford Roof wall endpoints and hatch center with `map3d.world_to_pixel`. All six solid spans, one breakable span and the hatch fall inside the printed key. All five Hereford sheets, Fortress 2F and Roof, and Nighthaven Roof now have [display masks](BLUEPRINT_PROPS.md#display-only-suppression-and-rails). The published source still includes these records.
- **Impact:** The unregistered standalone drawing has false roof geometry away from the building in the published data; the viewer no longer draws it. No fitted replay effect was established.
- Run [pilot X1](research/MAP_DETAIL_PLAN.md#x1--hereford-printed-key) before changing extraction. Compare registration and nearby genuine features on all eight sheets, keeping Close Quarter as an unmasked control.

## Mined stairs were not re-checked against the new plans

- **Expected:** stair treads stay clear of solid walls after a plan moves.
- **Observed:** Border and Fortress flights were mined with the new plans, and on 2026-12-16 evening also Bank, Chalet, Consulate, Kafe, Lair, Nighthaven, Oregon, Outback and Villa. Clubhouse, Coastline and Kanal keep earlier flights, which are stored in game coordinates and did not move with the walls. An older Lair trial overlapped its 1F-to-2F flight near `(41.75, 14.75)`; Lair was mined again in the evening pass (28 flights) and that spot was not re-checked. No map's treads were counted against its walls. `stairs.py --check` reports Clubhouse (46 flights/368 climbs stored, 48/377 mined) and Kanal stale.
- **Impact:** a flight can touch a wall on screen.
- **Next check:** count tread overlaps per map with the published plans, then compare that Lair flight with footage.

## Chalet balcony wall placement is unverified

- **Expected:** On the Chalet 2F balcony nook, the schematic wall should separate the same walkable areas as the in-game wall.
- **Observed:** In `Match-2026-12-12_20-09-36-72232` (first cached round, roughly 84 to 96 s elapsed), `noSleep_rb6` travels close to the emitted slanted wall. The [track audit](research/MAP3D.md#alignment-audit-2026-12-13) does not measure the offset from the real wall.
- **Impact:** The rendered wall is insufficient evidence of contact, visibility or shot clearance.
- **Next check:** Compare synchronized footage or trustworthy collision geometry for the nook.

## Kafe windows are not detected

- **Expected:** Window symbols on Kafe's 1F/2F/3F sheets become `windows[]` cutouts with a sill and lintel, as on Clubhouse.
- **Observed:** Kafe publishes 0 / 1 / 0 windows. Its window strokes are dark gold/amber, and `windows.py` only recognises a neutral (chroma ≤ 28) dark stripe enclosed by bright ink. The wall geometry is unaffected; only the openings are missing. Since 2026-12-19 the display marks some of them from [the sheet review](research/MAP_SVG_PLAN.md#official-sheet-review-2026-12-19), mostly as `opening` of unknown type; the published counts are unchanged.
- **Impact:** The 3D plan shows solid wall runs where the game has windows. No track or registration metric depends on windows.
- **Next check:** Crop a labelled Kafe window symbol, add a gold-stripe variant to `_has_window_ink` and `_embedded_runs`, and require the window span to remain inside a single solid wall before publishing. Do not loosen the neutral test globally without a Clubhouse regression.

## Red LOS walls are not extracted

- **Expected:** If the red dashed marks on some sheets are the legend's line-of-sight symbols, they would render as low red-tinted walls (`kind: "los"`) with a separate solid filter in `MapModel.tsx`.
- **Observed:** Red ink (R − B large, G low) exists on several sheets, including Kafe, but this work could not confirm that the red dashes are the LOS legend style rather than spawn, camera or hazard annotations. No red mask or `los` kind was added; `map3d/1` still allows only `solid` and `breakable`.
- **Impact:** LOS-only walls stay absent rather than guessed. Breakable and solid geometry is unaffected.
- **Next check:** Compare a legend crop with labelled in-game footage, then add `kind: "los"`, schema/type/test updates and a ~1.0 m red render. Keep it out of the solid-wall registration metric.

## In-app update has not been exercised across two real releases

- **Expected:** A user on an older installed build sees the new release, installs it, the app restarts and reports the new version.
- **Observed:** The updater, checksum path, launcher contract and shutdown are covered by unit tests and one offline smoke with a fake `file://` feed and a dry-run launcher. The release workflow now builds and publishes in separate jobs, the installer waits for the app's mutex during a silent `/SRLRELAUNCH=1` upgrade, and the app holds that mutex until its process ends. The production GitHub check (a GET with a keyword timeout) is covered by a mocked-transport unit test; an earlier build sent the timeout as a request body, which turned the check into a failing POST. The updater binds asset URLs to the exact repository/tag/name, re-validates cached metadata, checks every redirect hop and re-hashes the signed-off file immediately before launch. No real GitHub API check, Inno-built installer, or upgrade from one published release to the next was run on a clean Windows profile in this step.
- **Impact:** Asset naming, the silent-switch contract, the relaunch flag and the health reconnect loop can still disagree on a real release. The UI also cannot show a real release's notes/HTML URL until a published release exists.
- **Next check:** Publish two real tagged releases, install the first, update to the second on a clean Windows user profile, confirm the installer runs silently, the app relaunches and `/api/app/update` reports the new version.

## Inverted rappel orientation is not decoded

- **Expected:** A rappelling body is drawn in the orientation the game used, including upside-down if that is what happened.
- **Observed:** The replay exposes position and heading only. The Kafe R2 death (`c25e0ad46ef73e60`, `noSleep_rb6`, t=124.182) records a slow 0.97 m vertical descent at 7.6/7.18 m, 2.5-3.5 m above the 3F base, but no rappel, rope or inverted-pawn flag. The app labels it **Rappelling (inferred)** and draws an upright body at the recorded position with a rope cue.
- **Impact:** The label is a motion classification, not a decoded pose; an inverted or rope-specific orientation would be missed. The reel HUD and the stage both say inferred, so the gap is visible rather than fabricated.
- **Next check:** Probe the native stream around this death for a rappel/inverted pawn flag (movement mode, gadget or animation state) and compare against labeled footage. If a flag exists, replace the heuristic in `ui/src/roundRecap/rappel.ts` and record it in [RAPPEL.md](research/RAPPEL.md).

## Some build 10079330 rounds still fail validation

- **Expected:** A saved round passes the track validation gate, so it counts in Aim statistics.
- **Observed (2026-12-29, `native_tracks/39`; counts measured on `/38`):** 142 of 165 rounds pass. On the 155 rounds also decoded before the fix, passes rose from 105 to 134. The death-stop failures that remain are feed times extrapolated past the clock anchors (4), downed players finished or credited later (3), one unexplained silent pawn and two respawn-mode rounds. Unmapped pawns: the two respawn-mode rounds, one 1.77 s recording and two idle players. Heading (7 rounds) is unexplained. See [validation failures](research/VALIDATION_FAILURES.md).
- **Impact:** Failed rounds are left out of validated Aim statistics. A still victim's kill can pass validation and still have no distance or heading, because no position was observed at the death. A track missing a stretch in which its victim did not move more than 1 m still passes the death check. At a Skopos shell switch, coaching and the replay map's trail and speed use the round's `shellSwitches` to measure nothing across it; the player marker, the Aim engine and the recap's highlight reel still judge gaps by time only, and the reel can interpolate across a cut shorter than 1.5 s ([cuts](research/VALIDATION_FAILURES.md#skopos)).
- **Next check:** Time feed events past the last clock anchor, using the death record as a comparison; then look for a down state, and record a labelled gadget or melee kill and a down-and-finish.
