# Decision log

## 2026-12-30 ? Keep inferred window frames in the 3D renderer

Elevated crossings and sheet marks support a visual sill but cannot establish actual sightlines. Apply the [reviewed spans](research/WINDOW_REVIEW.md) only to existing unclassified openings in 3D. Revisit on independently labelled footage or corrected sheets. Print no new bomb cases from site labels alone because label and case positions can differ.

## 2026-12-30 — The setup paths check picks its case from the server

[What it covers](research/REPLAY_SCENES.md#browser-check-of-the-setup-paths).

- **Choice.** Do not configure a match. The script reads the server's matches, applies the app's own selectors to find a death with an earlier placement, and confirms it in the page before using it. The server URL has no default.
- **Why.** The old script was tied to one saved Villa match and its times. The game rotates its replay folder, so a fixed match does not stay available, and match keys do not belong in a public repository. A default port could point the script at the server in daily use.
- **Cost.** Runs on different libraries test different rounds, and a selector fault that hides every candidate fails at discovery instead of in a named step.
- **Revisit** if a redistributable replay fixture becomes available.

## 2026-12-30 — Typical setups reads your replay folder, not a public corpus

[How it works and what was checked](TYPICAL_SETUPS.md).

- **Choice.** Port the page from the fuller of two unmerged takes (`t3/calibrate-operator-roles`: off-plan points, floor choice, spot grouping) over `team/gadgets`, and replace the data source of both. Each built one dataset offline from a public league corpus and showed "unavailable" for anyone without it. The page now walks the replay folder, on the death-pattern service.
- **Not ported.** The corpus builder and command line, the `research/public_rounds.json` hash manifest (hashes of accepted and rejected public files; no replay licence statement was found in [public replays](research/PUBLIC_REPLAYS.md)), its packaging entries, the research probe scripts and their notes, and the branches' older gadget-evidence changes (header-role calibration is already on main).
- **Placements first.** Thrown items are opt-in and described by their first recorded position. Labels stay tentative.
- **Counting.** One real round once, by header identity; unidentified recordings are counted nowhere; only read rounds are denominators.
- **Header.** With four workspaces, screens up to 640px show **Review** and **Live** as short labels.
- **Cost.** Recordings on builds the header reader does not cover, including most older public ones, are not counted.
- **Revisit** if a redistributable, checked corpus is wanted as a second, separately labelled source, if the header reader covers more builds, or if footage shows a label or first position is wrong often enough to mislead.

## 2026-12-29 — Cross-match death patterns: one design, observations only

[How it works and what was checked](DEATH_PATTERNS.md).

- **Choice.** Ship the hardened version of the two unmerged takes (`t3/deduplicate-death-matches`), which already names printed rooms and opens each death. From the other (`team/patterns`) take only the test that room-label positions agree with the UI's sheet projection; its identity (a shared name unions accounts), duplicate handling and unguarded analyse POST are dropped.
- **Rules.** At least 3 deaths in at least 2 distinct real matches; one death per victim and round; grouping by map, floor and side, plus printed room name and earlier placement within 5 m. Placement eligibility stays a Python mirror of Rewind the setup with a shared fixture. Never causal wording.
- **Background work stays light.** One parser at a time and in-process extraction, because it can run while the game is being played; nothing is recorded once the app is closing.
- **Open decodes one round** for a death outside the current decode, using the existing revision-bound link, so one unreadable file elsewhere in that match cannot block it.
- **No header identity, no pattern** (from review). A file without a header match and round is listed as unidentified and left out of patterns. The earlier fallback to the folder counted copies and second perspectives as different matches, which could invent a pattern. The cost: an unchecked build shows no patterns.
- **Retry what may pass** (from review). Only an unsupported round clock is a lasting exclusion. Parser and decode errors are retried on each run, because the service cannot tell a corrupt file from a locked one.
- **Name the grouping, keep it** (from review). Groups stay map, floor and side (or printed room name); the headings say so instead of "Where deaths cluster". No spatial clustering was added.
- **Revisit** if labelled captures establish gadget trigger or removal records, the thresholds or the 4 m radius miss or invent recurring situations, a large library makes the full scan slow, or decoding one round on Open proves confusing.

## 2026-12-29 — Parallel native decode, sequential for background imports

[Measurements and checks](research/DECODE_PERFORMANCE.md).

- **Choice.** Keep the decoder in Python and decode a match's rounds on a spawn pool of up to four workers; run up to four `r6d.exe` for whole-match decodes under one process-wide limit. Automatic Aim imports and the background decode queue stay sequential, because they can run while the game is being played; the queue also reports per file.
- **Identical output is the gate.** No `EXTRACTOR` bump: a bump would rebuild every cache and mark every Aim match for re-import. Any speed change must pass `bench_decode check` against a reference from the code it replaces.
- **App exit kills instead of draining.** The update installer waits only on the instance mutex, so parsers are killed at once and decode workers after 5 s; both only compute results that the closing app would discard. The gates are permanent for the process.
- **No idle shutdown of the pool.** Idle workers held 50-56 MB each; keeping them spares the next decode the process start-up.
- **Revisit** if decoding disturbs the game, memory reports come from smaller PCs, a frozen build cannot run the pool, or the [Rust gate](DECODE_SPEED.md) is met.

## 2026-12-29 · Detailed map packs

[How to author, register, test and capture a pack](research/DETAILED_MAP_PACKS.md).

- **A pack is offered only when listed.** `READY_PACKS` started with Chalet; the other seven packs were listed on 2026-12-29 after every dressed floor was opened in the app on a saved match. A built and tested folder is not a reviewed map. Add a slug after viewing every floor. Revisit if a review record replaces the hand list.
- **Floor things move outward by a fitted factor.** Sheets are registered on wall tops, so floor props, textiles, light pools and stains are scaled about the sheet centre and stopped at room outlines and the walls the viewer displays; records stay at drawn pixels. The factors are a [fit to saved tracks](research/FLOOR_SCALE_FIT.md), not footage verified. Tactical is unchanged. Revisit with footage or a corrected registration.
- **Corrections are Detailed-only fields.** `voids`, `extraFloor`, `phantomStairs`, `modelledStairs`, `phantomWalls` and `suppress` change what is painted, never published geometry, ray tests or analysis. `modelledStairs` hides mined boards only while the prop that replaces them is drawn. Revisit when the map pipeline can carry the same facts.
- **One floor is dressed at a time,** the isolated one or else the lowest covered floor on stage, to keep cost and lighting to one floor. Revisit if a stacked view must show two dressed floors.
- **Other floors step back.** While a floor is dressed the Detailed light rig is used and other floors draw as thin grey walls and stairs, after the first captures showed saturated blue walls and a hazy, dark dressed floor. This replaces the 2026-12-28 choice of the Tactical rig for stacked views. Tactical is unchanged. Revisit if reviewers lose the upper floors.
- **Cutaway clutter is not drawn.** Hung lamp bodies are left out (their light stays), and stair cells that lead nowhere on the dressed floor are not painted outside its outline. Both are visual only. Revisit if a ceiling or exterior is ever modelled.
- **`unscaled` opts one record out of the floor scale,** instead of a wall mount or offset coordinates, so data stays in sheet pixels and the wall test covers it. Revisit if most of a floor needs it, which would mean the factor is wrong.
- **Packs load separately.** A pack that throws while loading makes only its own map unavailable; a syntax or type error in any pack still breaks the shared build. Revisit if packs are built apart from the app.
- **The one visible change of the port to packs** is the Chalet Wine Cellar wall stone, which now takes its intended finish. Every other difference in the comparison shots follows from the 1.02 floor scale.
- **Build the floor on stage first and publish coherent steps.** The 2026-12-29 [loading measurements](research/DETAILED_MAP_PACKS.md#detailed-loading-measurements) show why the first display should not wait for the furniture. Prepare other floors in idle time. Retain CPU geometry for the current map pack and release offstage GPU buffers. Revisit the cache if a larger pack raises memory use or the first upload dominates floor switches.
- **Three Bank records are `unscaled`.** The floor scale pushed a crate into a column and two piles over hatches. Clearance tests now measure drawn positions for Bank and Kafe. Revisit if placement learns to stop at hatches.
- **No Clubhouse B tunnel stairwell.** Saved movement rises about 1 m there and the sheet draws a few steps, but that is under the share of a storey the app draws a flight for, so the authored well never appeared. Revisit if the app draws partial flights.
- **Clean view keeps death markers.** The marker is all that is left of a dead player. Escape leaves Clean view from a checkbox or slider, and stays with a text field or list.
- **Reviewed corrections are pinned by test.** `floorScale`, voids and the phantom and modelled lists change what is painted and no anchor covers them, so a change must update the pin. Revisit if the pins only ever get rubber-stamped.

## 2026-12-28 · Rebuild the Detailed basement scene without changing published geometry

- **Surfaces and light** are shader patches on the published slab and walls plus decoration that ignores rays. Light pools are baked on the floor plane against the standing walls, not runtime point lights, so nothing leaks and a cut can re-light. One shadow key, screen-space occlusion and ACES tone mapping run only for the isolated basement; Tactical keeps its renderer settings. Revisit if a stacked view needs floor-local light, or a weaker GPU shows occlusion artefacts.
- **Floor choice stays the viewer's.** Selecting Detailed does not switch floors. A partial or inactive view offers **Show Chalet B only**. Revisit if Follow during a basement fight should light it automatically.
- **Clean view is display only.** It hides overlays, keeps players and cut walls, and changes no setting or time, so hiding an estimated guide never presents the estimate as fact elsewhere. Revisit if reviewers need names in clean stills.
- **Stairs are redrawn as tidy treads** where a mined flight has a clear run; the stair data and floor openings are unchanged. Treads take the mined heights so saved figures stand on them, and any mined column without a tread stays drawn, even where it looks odd. Revisit with footage of the four flights.
- **Detailed is all or nothing** (2026-12-28 review). A missing or wrong-sized sheet, or any part that fails to build, keeps the whole published view and says so, rather than showing a partly dressed room. Revisit if a single failed prop should not hide the rest.
- **The bright bucket in the Wine Cellar is drawn as a hanging lamp** (inferred). It matches the wall lanterns on the sheet and sits in the brightest patch. Revisit with footage. **2026-12-29:** the body is no longer drawn (see Detailed map packs above); its light stays.

## 2026-12-28 / Require furnished geometry before surface tuning

The pilot passed software checks but failed user visual review. The [Chalet basement rebuild](CHALET_BASEMENT_REBUILD.md) prioritizes recognizable silhouettes in three rooms. Resume finish work when the six gray views pass recognition. Revisit specific models if independent references contradict the sheet or the tested build.

## 2026-12-28 · Keep Detailed scoped to the fitted Chalet basement

Apply the new materials and contacts to the registered slab and timed wall panels. Use soft fields around the printed room anchors to suggest finishes without committing to boundaries. Reuse reviewed traces and the existing actor rig. Promote another floor after its captures, picking checks and performance meet the [pilot gates](RENDERING_QUALITY.md#release-scorecard).

Use the Tactical scene light rig, fog and ground grid whenever other floors are stacked with the Detailed basement. Those controls affect every floor. Revisit this if a floor-local lighting treatment can preserve the upper-floor comparison. **Replaced 2026-12-29:** see Detailed map packs above.

## 2026-12-29 — Gate the header, clock and scoreboard readers one by one, per field and match type

[Evidence](research/GAME_BUILDS.md#header-clock-and-scoreboard-readers-on-10079330-checked-2026-12-29).

- **Why.** Build 10079330 keeps the old layouts, but not every value can be compared with something else. The parser reports 0 for every player's assists and score, lists no `gmSettings` and outputs no `matchResult` or `maxPlayersPerTeam`; no Custom round is saved on this build; type 13 counters disagree with the feed (19 of 20 rows).
- **Rule.** A value is read on a new build only when a source other than this reader agrees: the parser's reading of the header, the kill feed, health records, clock resets, round results, and for the clock the header tick table and the known action length. Counters and clock are read only on match types 1, 2, 7 and 22. Repeating into the next round's baseline shows the layout but is the same counter, so it is not enough. Left-out scoreboard fields are absent and named in `gatedFields`, never zero.
- **Kept apart.** `builds.READERS` does not feed Match Review's missing-field note, which `builds.VALIDATED` drives.
- **Would change if.** A visible scoreboard confirms assists and score (a parser that reports them would be reading the same records, so that alone is not enough), or Custom rounds pass the clock and counter checks.

## 2026-12-29 — A pawn that stopped early passes the death check only on its own death record

[Evidence](research/VALIDATION_FAILURES.md#death-record).

- **Why.** A still player writes no positions, so "stops within 2 s of the death" failed correct tracks (16 of 27 death-stop failures). The entity's first `9801` record (`cc01` for a Skopos shell) marks its death: 269 of 282 feed victims had one against 3 of 122 others, at a median of +0.33 s.
- **Rule.** It only rescues an early stop, only within 2 s of the feed death, and only when the record is within 1.0 m of the last recorded pose (at most 0.96 m over 321 deaths; time alone passed tracks that had lost their ending). A pawn moving more than 2 s after the death still fails. No existing threshold changed, and the record's position never enters a track. Build 10079330 only.
- **Skopos shell switches.** Every change of shell is a cut, not a dropped or interpolated stretch; 5 Hz holds the old shell up to the new one's first pose, as it holds any silent pawn. The round lists the times (`shellSwitches`) because a time gap alone cannot show them to readers.
- **Not changed.** The heading and 45 m checks, although some failures may be gadget kills or a real long shot.
- **Would change if.** Labelled footage shows the record starting at something other than death (a down, for example), or a build is checked where it differs.

## 2026-12-29 - Port exact setup cues, route-bound seeds and inert Live links

- **Choice.** A saved setup cue names the event, observation time, position, inferred label and linked operator, so co-located candidates stay distinct. Older cues with only time and position open only when they match one eligible choice; a co-located ambiguity is refused rather than guessed. The chooser still shows three, while saved-cue resolution and an active comparison search all eligible placements and match by value when registered floor bands recompute. A cue seed is tied to the history entry, perspective and file revision that opened it and consumed once when applied or refused; a manual seek, floor choice, setup choice or playback cancels it, so Back, a remount, a player change or a route change cannot replay it. While another match or an undecoded round is still loading, only the URL can cancel it. The saved 3D-cut view is bound to the Replay entry, the recap visit and the Review-as player, and is held while browser Back changes the URL and re-decodes. A cue-started comparison captures the original Follow or explicit floor, pan, zoom and fit for **Back to play**, **View in 3D** and browser Back; a Coaching finding whose event is a timed kill or death offers **Rewind the setup** from the nearest earlier placement. Invalid Live report and save links keep the same anchor mounted without an `href`, are inert to click, auxiliary click, Enter and Space, do not rebind while invalid, and follow the republished save only after the press that saw it change has had its click blocked (or ended without one). A press that begins while the link is inert is blocked the same way, and repeated Enter is always ignored.
- **Rationale.** Co-located observations with different labels or operators are not interchangeable, and a stale seed could reopen a cue after Back. Swapping a focused live link for a disabled button dropped focus without blur and could leave the pressed save bound until reload. The [2026-12-17 placement-history entry](#2026-12-17---keep-a-dim-history-of-observed-placements) still defines the proximity filter; this entry covers the review-of-the-setup fixes ported onto the Replay-only workspace.
- **Would change if.** Older saved cues need an explicit disambiguation UI, or a non-link element can preserve focus and semantics across invalidation without keeping an anchor mounted.

## 2026-12-29 - Load the remaining UI panels on demand and split React and Three

- **Choice.** Live, Coaching, Team analysis, the enemy reel, Native 2D replay, gallery, picker, timeline, event detail, playback, POV and Notes panels, plus plan reference, diagnostics, spatial/encounter and round lab, load with `React.lazy` on first use; the MP4 muxer loads only when a recording starts. [`vite.config.ts`](../ui/vite.config.ts) splits React (`react-vendor`) and Three (`three-core`, `three-module`). The main JavaScript chunk fell from 884.73 kB (291.09 kB gzip) to 210.19 kB (69.42 kB gzip), the main CSS from 150.95 to 93.13 kB, and the lazy Three stack is `three-core` 389.98 kB plus `three-module` 369.45 kB; the production build has no chunk-size warning. Opening Replay still mounts its map and rail panels, so those chunks load on first Replay open.
- **Rationale.** The shell and library do not need every workspace or the Three library up front. Route and panel components stay as they are, so delivery order changes without changing URLs. Closed disclosures mount their panel on first open and keep it mounted. An error boundary around each lazy panel keeps navigation when a chunk fails and offers a page reload (React caches a failed import, so an in-place retry cannot work). A change of match, round or file revision clears the boundary, which retries a render error but not a failed chunk. Splitting Three keeps each lazy 3D chunk under the warning limit while letting the React runtime stay cached across routes.
- **Would change if.** A lazy panel delays a primary action or causes a focus/route regression, or a new dependency pushes a chunk over the warning limit again.

## 2026-12-29 — Version persisted floor labels and keep footage and wall-proxy limits explicit

- **Floor schema.** Persisted review links and saved resume points carry floor schema version 2 (`floorSchema=2` or a saved field). Legacy links and points without it are schema 1; after the map is resolved, Kanal's old labels translate once (1F→B1, 2F→1F, 3F→2F), and other maps or current-schema labels are unchanged. Stored wall marks and effects migrate legacy Kanal records before validation; saves stamp the current schema, readers default missing markers to legacy and treat migrated records as stable, so migration is safe to run twice. The exact wall-span check stays unchanged. Other browser storage and server review/team-review outputs were checked and persist no floor labels.
- **Footage verdicts.** Plant agreement requires a decoded `clock_reset` plant time; a `feed_clock` plant value is shown only as a feed comparison with its difference and tolerance flag, never as agree/disagree. Video anchors must be distinct and chronologically consistent; offsets that spread beyond the 1 s HUD resolution keep residuals and held-out error, but video-based verdicts are withheld and HUD-only prep/action checks still run. The labels' round is the decoded header round number, not the `.rec` filename.
- **Wall lifecycle proxy.** The probe counts eligible level steps and reports unassessable rounds (no eligible steps or no breakable spans on the map) separately, excluding them from correlations. The published 147-round cohort was not rerun, so its figures remain the earlier run; rerun before treating them as final.
- **Would change if.** A stable sheet-id format replaces floor labels, a decoded plant has a verified non-reset timing source, or labelled footage shows that feed-clock comparisons or wider anchor offsets are trustworthy.

## 2026-12-21 — Second review of the sheet layer: reject by eye, keep the tool honest

[Method, numbers and limits](research/MAP_SVG_PLAN.md#second-review-2026-12-21).

- **Doors across open floor are rejected by hand.** Pixels did not separate a printed door slot from a bare gap between two wall ends (the two sets overlapped), and a rule that required a grey slot removed more than 100 real doors and windows. The tool still proposes a door when the second drawing has a cue; a reviewer rejects the false ones in `openings.json`. Only a pure-white thin line is read as wall, never as a gap.
- **Amber beside drawn solid wall is removed, not made solid.** Making it solid drew every such wall twice, 4–9 px apart.
- **More estimated breaches are accepted.** Added breakable walls raise the replay detector's estimates (144 → 191 on the saved 5 Hz sample, most on Bank, Clubhouse and Fortress). The panels are printed hazard walls, and a panel that players cross is never refused. A wrong panel shows as an extra estimate, a missing one as a missed breach. Revisit with labelled footage.
- **Regeneration cannot be quietly weaker.** It stops on missing hand files, sheets, contacts, unresolved archives or thin coverage, and on any hand entry that does nothing. Generated data carries a hash of its inputs so a test finds stale or hand-edited data on a clean checkout.
- **One plan for every view.** 2D, 3D and breach detection call `displayedPlan`, and a test fails if one stops.

Revisit if footage contradicts a rejected door or a kept panel, or when a way to read slots reliably at 1600x900 appears.

## 2026-12-20 — Require printed evidence and replay coverage before regenerating the plan

Automatic breakable additions require alternating hazard ink. Thin white partitions remain solid, and visually confirmed exceptions go in the hand readings. Regeneration requires the fitted-map replay coverage recorded in the generator baseline because missing tracks can let a candidate wall cover an observed route. Revisit the thresholds when newly labeled footage or a newer Ubisoft sheet contradicts a reading. [Review findings and replay checks](research/MAP_SVG_PLAN.md#review-corrections-2026-12-20).

## 2026-12-20 — Show printed stairs as flat tread marks in 2D only

[Method and numbers](research/MAP_SVG_PLAN.md#printed-stairs-2026-12-20). The official sheets show where stairs exist, including ones nobody climbed in saved matches.

- **Hand readings only.** All sheets were read by eye. Line periodicity was only probed on a few candidates.
- **No direction, height or step count.** The sheets print none of these, so there is no arrow and the tread spacing is a symbol.
- **A mined flight wins.** It has climb evidence; a printed run it covers is left out.
- **2D only.** A flat mark in 3D would read as paint on a solid floor beside flights that climb.
- **A separate data path.** Only the vector plan reads it, so walls, holes, breach detection and player positions cannot change.

Revisit if footage gives a flight's direction and height, or contradicts a reading.

## 2026-12-20 — Add missing walls only on the sheet's ink, and let saved tracks veto them

[Method and numbers](research/MAP_SVG_PLAN.md#walls-the-first-tracing-missed-2026-12-20). The walls go in the same display layer as the openings; published JSON is unchanged.

- **The sheet's ink decides.** The second drawing says where to look. It states no game build and simplifies some rooms, so its line adds a wall only where the sheet prints ink under it: white for solid, alternating hazard dashes for breakable. A yellowish tint is not hazard ink. A hand trace is its own confirmation.
- **A crossed solid wall is refused.** A wrong wall is worse than a missing one: it blocks a route players use.
- **A crossed hazard wall is always kept.** Panels are opened during rounds, so crossings do not show that the wall is absent. A first version refused routinely crossed panels and lost real site walls on Bank, Kafe, Fortress and Clubhouse. Only a hand review can reject one (two on Kafe 1F).
- **Use every saved match.** The veto reads the collected crossing files and the committed track archive. The first folder alone missed the newest matches and all of Calypso.

Revisit if footage shows a refused wall stands, or an added wall or panel is missing at round start.

## 2026-12-19 — Correct floor plans for display from the official sheets

[Method and numbers](research/MAP_SVG_PLAN.md#official-sheet-review-2026-12-19). Corrections are a display layer over the published JSON, so they can be changed or dropped without refitting. Choices that affect what is drawn as passable or breachable:

- **Never guess a type.** An exterior opening is `opening` unless two lines are printed. An automatic `door` rule for exterior walls was tried and marked doors on upper floors.
- **Cut solid walls on an eye-reviewed print.** 220 openings have no second-drawing cue. The alternative, marking only two-source openings, left most printed doorways as solid wall. Breakable panels are never cut.
- **Amber on a printed white wall is solid, not removed.** Removing it lost real walls. Breach detection no longer treats those 40 strokes as breakable.
- **Saved replay evidence wins.** An amber stroke near a saved crossing or destruction cluster stays.

Revisit if footage or a newer sheet contradicts an entry, or if published geometry gains its own openings.

## 2026-12-19 — Separate visible charge placement from the estimated opening

The [Chalet R9 check](WALL_STATE_RESEARCH.md#chalet-wine-cellar-round-9) showed that displaying only a small marker on an uninterrupted plan made a detected passage look blocked. Show the supported device from its resting time, split the 2D wall at the existing estimated breach time and hide the lintel in steep overhead 3D views. Preserve side-view geometry and the existing crossing requirement. Revisit timing if a direct destruction signal becomes available.

## 2026-12-19 — Keep a dim history marker for throw observations

[Replay activity](research/REPLAY_SCENES.md#reading-activity) keeps the two-second bright cue and now leaves every observation as a dim dashed icon through round end, including the 13 throw types that previously disappeared. The user asked to see when flashbangs, smoke and other equipment were used; hiding a throw after two seconds made a past use invisible. The marker stays at the recorded observation point, which can be the thrower's hand. The hint and legend state that it is not a landing and claim no effect, trigger, duration or persistence. Records with no decoded use still produce no marker. Revisit when landing, activation or effect records are decoded. This supersedes the throw exclusion in the [2026-12-17 placement-history entry](#2026-12-17---keep-a-dim-history-of-observed-placements).

## 2026-12-19 — Restore the printed Oregon 1F doorway; leave alternate-plan-only gaps solid

A rebuilt `r6d.exe` (pinned r6-dissect commit plus `parser.patch`) let the wall-passage scan include two previously unparsable 2026-12-18 rounds and re-check every solid-drawn span. Both plan sources agree on an opening at Oregon 1F between (-9.76, -39.91) and (-8.02, -39.91): the official sheet prints a dark doorway slot at sheet x = 817–832 inside the white band y = 569–573, and the RainbowReplays plan breaks at x ≈ 819.5–833.1. Publish the 1.30 m opening (metres [0.1747, 1.4772] along the wall) as a reviewed doorway and keep the two short wall stubs, so the 2D and 3D plans draw the doorway and a future retrace preserves it. Five remaining solid spans with two clean crossers — Coastline 2F (x = 24.91), Coastline 1F (x = 55.57), Coastline 2F (y = 63.93), Calypso 2F (x ≈ -1.1) and Calypso 1F (x ≈ -17.4) — keep a continuous white wall on the official sheet at every crossing; only the alternate plan shows a gap, recess or omitted wall there. Keep them solid. Revisit when another replay source or synchronized footage resolves whether the alternate plan is right and the trace missed a door, or a decoded cause explains the crossing. See the [doorway evidence](research/MAP3D.md#doorway-corrections-from-saved-traversal-2026-12-19) and [plan review](research/GADGET_DISCOVERY.md#parser-rebuild-and-solid-span-plan-review--2026-12-19).

## 2026-12-19 — Label movement-only cuts by the confirming clearance

Keep the current cut timing and show **Passage observed**, the approximate elapsed clearance time, **Opening time unknown** and **Cause unknown** in Team Recap and matched 3D & Aim. Movement establishes that the fitted lane was passable by the recorded traversal. The [drawn wall audit](research/GADGET_DISCOVERY.md#drawn-wall-audit--2026-12-19) found that 97 lanes receive a cut after the first observed crossing, including movement estimates that wait for a distinct second player. Heading clusters remain review leads. Revisit timing or attribution when decoded state or synchronized video identifies when an opening became passable and what caused it.

## 2026-12-19 — Open walls from decoded wall charges and Thermite with one later crossing

A player cannot walk through a soft wall that nothing opened, so a decoded wall device plus a passage is enough to draw the hole. For `native_tracks/34` caches, a `wall-charge` (`c01f.46.e500`) or `thermite` (`c01f.46.cd00`) object resting within half the panel thickness plus 0.35 m of a breakable panel starts an opening at its **record end** (the estimated start before a later crossing), if one later crossing by any player passes through the cut. SELMA keeps its two-crossing rule and heading cues keep theirs. The cut is centred on the placement projected onto the panel, 1.5 m wide for a wall charge and 2.0 m for Thermite, with the 2.05 m breach profile: display estimates, not measured hole sizes. Crossings 25-65 cm from a panel end count only inside that cut. The general detector keeps its 65 cm rule, because a jamb turn can imitate an edge crossing. Keep separate overlapping cuts if their supporting paths use different parts of the wall. Drop a duplicate only when earlier decoded cuts cover all of its supporting crossings. An earlier crossing within the cut, nearby prep evidence or a blocking surface vetoes the estimate. `e500` stays an unnamed "Wall charge?": its owners span six operators, so naming Hard Breach Charge would be a guess; `cd00` is "Thermite charge?" with all 41 linked owners being Thermite. The decision rests on saved replays only (the Clubhouse acceptance case plus a sweep of 30 saved matches, 18 new openings after the two 2026-12-18 rounds were parsed and the 1.2 s tolerance added, none without a later crossing), with no footage. The three generic wall-charge openings come from one 1F panel in Clubhouse R1, R2 and R4 of the same match. Each uses an edge-tier crossing. It would change if footage shows a device that never opened a wall (a crossing through a different, undecoded hole would then be mislabelled), if a layout is shown to be a different gadget, or if a decoded wall state or detonation record replaces the record-end estimate. See the [wall passage scan](research/GADGET_DISCOVERY.md#wall-passage-cause-scan--2026-12-19) and [action-timed breach estimates](WALL_STATE_RESEARCH.md#decoded-wall-charges-and-thermite-native_tracks34).

## 2026-12-19 — Time SELMA breaches from decoded charge records, not the throw

When the native cache carries `breachObjects`, start a SELMA cut at the first charge-stage record end at the object's decoded resting point on the panel. Never start it at the throw observation. Still require two later independent crossings. Treat repeated landings on one lane as one growing breach and keep the earliest. List nearby battery records with their record end and "end cause unknown", and possible reinforcements as a hypothesis. Name no EMP or other cause without a decoded record. This needed `native_tracks/33`, so every saved match rebuilds once. Revisit when footage shows when the hole became passable, or when the battery end cause or an EMP record is identified. See the [breach lifecycle check](research/GADGET_DISCOVERY.md#breach-lifecycle-check--2026-12-19).

## 2026-12-19 — Estimate breach starts from action and later traversal

Use two later tracks through a local lane before drawing a persistent cut at an earlier utility or aimed-shot observation. Match both crossings across any backing face and use movement timing when competing qualifying cues leave the cause ambiguous. Use a 2.05 m stepped profile for the SELMA lane to represent a walk-through estimate. Keep the rotation contour for other action cuts and preserve clearance when a passage widens. Revisit cue timing, shape and eligible utility when synchronized footage or a decoded wall state identifies the impact, creation time and resulting opening. See the [Clubhouse check](WALL_STATE_RESEARCH.md#action-timed-breach-estimates-2026-12-19).

## 2026-12-18 — Review individual wall strokes and separate stair evidence from display

Keep the automatic wall gate conservative. A repeated crossing in multiple matches, an absent alternate partition and visual review of the official sheet together justified three [manual removals](research/MAP3D.md#cross-checking-individual-partitions-2026-12-18) despite a lower ink score. Keep the twelve changed locations under display regression tests. Revisit when labelled imagery distinguishes structural lines from props.

Retain every saved climb for support checks. Require height coverage across the storey before drawing a flight or opening the slab. This avoids turning short vertical movements into tall structures. The two-thirds coverage and quarter-storey gap limits are display heuristics. Revisit with labelled partial flights, roof access and stair landings.

## 2026-12-18 — Preserve replay opening spans when retracing walls

Accept interior wall changes only after comparing sheet coverage, saved replay crossings, previously published opening probes and the scene regressions. Retain the published registration and floor metadata. Use a targeted addition if a full retrace closes a known gap, as on Kafe 3F. This protects earlier replay fitting while addressing missing lines that crossing scores alone cannot detect. Revisit the acceptance tolerances when independently labelled walls and doorways exist across several maps. See [thin partitions and replay opening checks](research/MAP3D.md#thin-partitions-and-replay-opening-checks-2026-12-18).

## 2026-12-18 — Serve native evidence for the decode scope the browser holds

- **Choice.** `GET /api/matches/<id>/native`, `/coaching` and `/review` take repeated `file=` names. The browser sends the replay files of its decode; the service answers from the fresh snapshot (active, verified full, or a cached earlier decode) whose file set is exactly that, or returns 409 so the client reopens the files. Without `file=` the active (last) decode answers as before, and `?round=` alone may still fall back to the verified full decode for scripts. Built native payloads are cached per match and per snapshot fingerprint (up to four per match).
- **Rationale.** Choosing a snapshot server-side by "most files" or by round (the first fix) still disagreed with the decode the browser had opened: after a full decode and a Live link to one round, `fileRevisions` covered the wrong files and the UI's exact-decode check refused Replay, Coaching and Team Recap. Only the client knows which decode it is reviewing. One payload per match also rebuilt (and SHA-256-hashed every `.rec`) on each alternation of scopes.
- **Would change if.** The service gains a decode identifier the client can echo instead of a file list, or several browsers reviewing different scopes of one match make four cached scopes too few.

## 2026-12-18 — Fold the Coaching workspace into Replay

- **Choice.** There is no Coaching workspace. Replay carries the heatmap as a map layer and a **Coaching** section in its side rail (Findings with the finding detail and its **Save cue** action, Rounds, Spacing, Heatmap, Picks, KOST, positions, limits). The Replay rail's separate **Round story** and **What to review** lists are removed because the Findings tab ranks the same moments. `workspace=coaching` and `workspace=deterministic` open Replay; new links never emit them; `coach=heatmap` turns the layer on, other `coach=` values open the matching tab, and Replay links keep `coach`. The Live toolbar and the Coaching jump target Replay. `/api/matches/<id>/coaching` is unchanged.
- **Rationale.** The Coaching tab repeated the Replay map and transport with a second copy of the same round, cursor and player, and the findings and cues were one tab away from the map they describe. One surface keeps the playhead, floor and heatmap in one place and removes duplicate lists.
- **Would change if.** Saved-round use shows the rail section is too cramped for the Spacing or Rounds charts at 1366 px or on a phone, or reviewers keep looking for a Coaching tab. Then give the panel a full-width mode inside Replay rather than a separate workspace. See [Match Review](MATCH_REVIEW.md) and [Coaching](COACHING.md#review-surfaces).

## 2026-12-18 — Keep local server recovery session-scoped

The source checkout's [launcher](../run_local.py) owns one child and restarts after unexpected exits on the same loopback port. Stop on clean exit, Ctrl+C or repeated short failures. This avoids fighting an intentional shutdown or silently occupying a new port. Revisit logon startup if requested; the launcher is not a Windows service.

## 2026-12-17 - Put Share 2D reel above the map and keep one rail roster on Replay

- **Choice.** **Share 2D reel** is the primary, share-icon action in a compact toolbar above the 2D map, with a short enemy/duration line, in-place cancel, a visible disabled reason and the existing Discord handoff. Replay keeps one left-rail roster: the name button remains the global player selection, the crosshair button is map-only focus, and round K/D, team result, floor switches, jump chips and expandable live map facts live in that same list. The player list below the map and the Round story round roster are removed; spawn groups, feedback and findings stay.
- **Rationale.** The player could not find the enemy reel when it sat below the map, and three player lists repeated the same names with different controls. Keeping map-only focus separate from global selection preserves map inspection without changing the reviewed player, while disclosure keeps live details available without cluttering the compact roster.
- **Would change if.** Saved-round use shows the map-focus button is confused with global selection (then rename or combine them), the details disclosure is too hidden to find, or the toolbar crowds the map on narrow screens. See [Match Review](MATCH_REVIEW.md) and [Enemy 2D reel](ROUND_RECAP.md#enemy-2d-reel-2026-12-16).

## 2026-12-17 — Keep the update origin and measure decode stages

Pass the bound port through silent setup so a tab on a fallback port can
reconnect. Compare a public random boot ID independent of the mutation token;
a temporary outage alone should not reset playback. Revisit if port conflicts
occur during handoff. Follow the [speed plan](DECODE_SPEED.md) before adding
a second compiled toolchain; feed parsing already runs in Go.

Record consequential choices with a date, rationale, and what would change the decision. Update the topic page when a decision changes behavior; keep the old record for context.

## 2026-12-17 - Decode saved matches in a background queue without holding the library lock

- **Choice.** Match Review is the single replay library; **Decode Maps** remains as the **Advanced picker** (`#decode` legacy links still open it). **Decode all maps** queues every match not fully review ready, regardless of filters, newest first; pending cards queue one full match and show per-file progress or retry. The service parses outside `ReplayLibrary._lock`, shares parsed rounds by file stamp, re-stamps files before publish, coalesces duplicate requests, skips ready matches, isolates failures, and keeps a background full-match snapshot separate from an active foreground review scope. Aim indexing stays separate and its picker action is primary-colored.
- **Rationale.** A long parse held `_lock` and blocked review, native and foreground requests; the old gallery made users find and decode each match or file subset by hand. Foreground precedence keeps an open review scope stable while a background snapshot still makes the card ready and seeds the cache, and shared parsing avoids a second parser run when that card is opened.
- **Would change if.** Real libraries show one match at a time is too slow (then add bounded workers with the same per-file dedup and memory limits), or the queue must survive a service restart (then persist entries and snapshots). Keep foreground scope precedence; removing it breaks an open review when the queue publishes.

## 2026-12-17 - Bind decode work to a root generation and keep full readiness separate

- **Choice.** `ReplayLibrary.set_root` bumps a generation and queue epoch while holding both the library and queue locks. Every foreground decode, raw parse, queue progress update and queue publication carries its original generation or epoch and is rejected after a switch, so two roots with the same folder name and match id cannot leak old work or parsed data into the new root. Verified full-match snapshots are stored separately from the active review scope and survive a narrow exact-round open and general-cache LRU eviction; decode responses expose `readyFiles`/`changedFiles` so the UI does not overwrite full readiness with the narrow scope. `POST /api/matches/decode-queue` uses the existing app mutation token while `GET` stays open. The UI retries a failed silent terminal inventory refresh with backoff and reconciles an uncertain enqueue response with a status GET instead of replaying the POST.
- **Rationale.** Root folders are identified by relative folder name, so a root switch can reuse the same match id while files on disk belong to another library. Opening one round after **Decode all maps** must not make a ready gallery card pending or force a later full reparse. Queue mutations need the same Host/Origin/token boundary as other app mutations, while status polling must keep working through the Vite proxy. A lost POST response may already have started work; a status GET is idempotent and avoids duplicate mutations.
- **Would change if.** Match ids start including the absolute root path (then root generation isolation is still useful for in-flight work but cross-root cache reuse could be considered), or the queue gains a durable operation id that makes an idempotent retried POST safe. Revisit the full-snapshot memory bound if a large library keeps many full snapshots resident.

## 2026-12-17 - Name Kanal floors from decoded sites and leave Stadium open

- **Choice.** Rename Kanal's sheets 2, 3 and 4 from 1F/2F/3F to **B1/1F/2F**, matching the game's site names. Keep sheet 1 as provisional **B**. Keep sheet 2 as the explicit registration `referenceSheet` for future refits and align the held-out floor keys with the new names. Do not change Stadium Alpha or Bravo's floor order or names until a site name or labelled footage settles them.
- **Rationale.** On one saved Kanal match, every `2F` site round had its defenders at a median height of 7.4 m and every `B1` site round at 0.6 m, which places them on our sheets 4 and 2. RainbowReplays' Basement, 1F and 2F drawings match those same sheets. Stadium's only local Alpha match is a Quick Match with no site name; its four readable rounds alternate between the two current bands, so the probe cannot tell which is the game's 1F or 2F. See [Kanal floor names](research/MAP3D.md#kanal-floor-names-2026-12-17) and [the Stadium issue](KNOWN_ISSUES.md#stadium-floor-names-and-stacking-look-wrong).
- **Would change if.** A Kanal site round on the 1F sheet or a standard/Custom Stadium round names a site that disagrees with these heights, or labelled footage shows the floor order.

## 2026-12-17 - Keep wall and hatch state out of production from handle lifecycle counts

- **Choice.** Do not emit wall or hatch state from snapshot non-pawn handle counts. Keep the [wall lifecycle probe](WALL_STATE_RESEARCH.md#record-lifecycle-against-crossed-panels-2026-12-17-negative) as research only.
- **Rationale.** On 147 local rounds, no non-pawn handle count correlated with the number of breakable panels crossed (all 23 correlations failed the multiple-comparison threshold; total handles ρ −0.02, born −0.02, gone −0.04). Pawn exclusion uses the same screen as the entity probe (`extract.pawn_handles`). The proxy is the app's own geometry and tracks, so a positive result would not have proved destruction, and the pooled negative result gives no basis to ship this count as wall state. It leaves within-map relationships open. Hatches were not tested because the published hatch list is known to include furniture.
- **Would change if.** A labelled intact/damaged panel pair shows a handle count or field that separates them, or a verified record-to-tick link exposes a wall or hatch state field.

## 2026-12-17 - Keep Python 3.10 with version-marked pins

- **Choice.** `requirements.txt` pins `zstandard==0.26.0` and `Pillow==13.0.0` for Python 3.11+, and `zstandard==0.25.0` and `Pillow==12.3.0` for 3.10 using `python_version` markers. `research/public_replays.py` reads files in chunks instead of `hashlib.file_digest` (3.11+). CI runs the unit tests on 3.10 and 3.12. The README keeps "3.10 or newer".
- **Evidence.** On CPython 3.10.21 (uv-managed), the old file failed to resolve (`zstandard==0.26.0` needs Python 3.11+, and so does `Pillow==13.0.0`, which the first error hid). With the markers, `python -m pip install -r requirements.txt` succeeds in fresh environments on 3.10.21 (`zstandard` 0.25.0, Pillow 12.3.0), 3.11.16, 3.12.10 and 3.13.5 (`zstandard` 0.26.0, Pillow 13.0.0). `requirements-build.txt` (`pyinstaller==6.22.3`) also installs on 3.10.21 and downloads with `pip download --python-version 3.10 --only-binary=:all:`. Before the footage and probe review fixes, `python -m unittest discover` ran 971 tests with 11 skips and no failures on 3.10.21, 3.12.10 and 3.13.5. The later full-suite run used 3.12.10. The 51 focused footage, floor, wall and packaging tests passed after the final fixes on 3.10.21, 3.12.10 and 3.13.5. Before the chunked digest change, the 3.10.21 run had 2 errors, both `hashlib.file_digest` in `test_public_replays`.
- **Port check (2026-12-29).** After porting onto current main, `python -m unittest discover` ran 1,137 tests with 15 skips and no failures on CPython 3.12.10, and the Python 3.10 source guard passes (it found and led to fixing a BOM and `hashlib.file_digest` in main's newer `research/native/prone_coverage.py`). Python 3.10 was not available locally for a rerun.
- **Limits.** Python 3.10 reached end of life in October 2026, so this is a courtesy, not a promise. The UI tests and the installer build were not run on 3.10, and the 3.10 pins are older releases than the ones CI and releases use on 3.12. The 3.10, 3.12 and 3.13 runs were made in a worktree with no local replay archive, blueprint pack or symlink permission, so all three skip the same 11 tests (7 in the usual checkout); those tests did not run on 3.10 here.
- **Would change if.** A 3.10-only failure appears that is not cheap to fix, `pip` can no longer resolve the older pins, or CI on 3.10 starts costing more than it saves. Then declare 3.11+ in the README, `RELEASING.md` and this file, and drop the markers.

## 2026-12-17 - Gate the header role per build and layout with enumerated calibration

- **Choice.** Canonicalise equivalent operator spellings, and substitute a differing header role for gadget candidate matching only where `gadget_evidence.HEADER_ROLE_CALIBRATION` has a build/layout entry with at least 5 differing links and more role-only than parser-only expected matches; mark those candidates `basis: "header role"`. Every other build/layout pair keeps the conservative parser rule: a differing role is a conflict with no marker and a missing parser operator is not filled. `native_tracks/36` carries the marker and the UI marks the operator name with `*` wherever it appears. Owner-dependent early-opening inference skips header-role observations because the roster keeps parser labels and there is no reliable round-local player reference. The [header-role evidence](research/GADGET_DISCOVERY.md#header-role-against-parser-operator-2026-12-17) enumerates the calibration from 945 unique saved rounds (50 of 62 entries allowed across five layouts, all 13 supported builds; build 10079330 qualifies on four shared layouts but not Ace).
- **Rationale.** On the saved corpus the parser operator differed often and the header role usually named the layout's operator, but an unconditional override was not supported for every build/layout and could fill an operator where no coverage existed. The explicit per-build/layout table keeps substitutions visible and falls back to the old conflict exclusion where coverage fails. The floor and majority test can qualify narrow splits (for example 5 differing links with 3 role-only and 2 parser-only matches); it measures cohort consistency with the layout's operator or observed cohort, not per-round correctness. The claymore list is a recollection, not an independently fetched or build-checked source.
- **Would change if.** Labelled capture or a verified loadout source contradicts the header role on a calibrated layout, a repick/swap makes the header role stale, or new builds need calibration. Then update the enumerated table and coverage floor or require a second independent signal.

## 2026-12-17 - Keep gadget identity, ownership and lifecycle claims unknown

- **Choice.** The [type, ownership and lifecycle probes](research/GADGET_DISCOVERY.md#gadget-type-ownership-and-lifecycle-probes-2026-12-17) are research only. Do not promote new layouts to named gadgets, do not use nearest-pawn or handle-order ownership as proof, and do not treat a terminal tag as destruction or removal. Keep the dim placement history and the held drone position unchanged.
- **Rationale.** Ownership signals agree strongly with the roster link where both exist (19,106/19,314, 98.9%) but handle order agrees only 12.9%, and no signal is checked against footage. Terminal tags are common on both moving drone tracks (4,173/6,855) and inventory placeholder handles (20,101/36,860) and almost always occur before round end, so they fit removal, destruction, pickup, stationary tails or cleanup equally. The recorded-player shot check exists on only 228 tagged tracks and only in local files.
- **Would change if.** An annotated or controlled capture labels placement, removal, destruction and pickup events, or a verified loadout source confirms a new layout. Then promote only the validated part and add the negative control.

## 2026-12-17 - Desktop first; phone layout is best effort

The app is used mostly on a computer. Desktop widths (1440×900 and similar) are the acceptance target for new work. Keep the phone fixes already landed and don't break narrow layouts knowingly, but phone and touch checks no longer block a packet or a release. Revisit if phone use becomes common or someone asks for a mobile review flow.

## 2026-12-17 - Rewind the setup suggests nearby placements, never a cause

- **Choice.** From a selected elimination, offer up to three earlier **placement** observations on the same floor within 5 m horizontally of the victim's position ([Rewind the setup](research/REPLAY_SCENES.md#rewind-the-setup-2026-12-17)). Require an observed victim row within 1.5 s at or before the anchor. A later held row does not disqualify it; a held fallback does. Exclude throws and effects. Bind saved cues and the resume cursor to match, file, file revision and event, and let a cue remind on any later review of the same map, side and player. Keep the review card local, with no names or metadata.
- **Rationale.** The Villa window case showed the useful question is "what was already here?", and the earlier point was 80 s away in time but 1.2 m in space. A radius filter is easy to state and test, and it makes no claim about damage, line of sight or trigger. Rejecting an observed anchor because the extractor holds the pose until death would hide the motivating case. Accepting a held fallback would measure from a position the replay does not support.
- **Would change if.** Labelled captures show trigger or removal records, which would rank by state instead of distance. Or an audit of saved rounds shows the list usually fills to three, or misses a known placement just outside 5 m. Change the radius from such an audit, never per map.

## 2026-12-17 - Keep the observation anchored and the first jump reversible

A player can cover an earlier placement at the exact moment someone is looking for it. In native 2D, reserve screen space around players and connect the displaced icon to the original projection. Never change XYZ or use the offset for a measurement. When no label fits, keep the icon and its list entry. Activity remembers the first time and floor in memory for that round revision so people can visit more than one point and return in one action. Back fits the map. Revisit view restoration when [comparing two moments](reviews/review-6.md) or if dense clusters still hide important markers.

## 2026-12-17 - Keep a dim history of observed placements

[Replay activity](research/REPLAY_SCENES.md#reading-activity) uses the same icon in the list, 2D and 3D. After two seconds the label disappears. A dim dashed icon preserves the position of each stationary placement so viewers can revisit an earlier deployment at a later encounter. A throw can first appear at the operator's hand, so its icon disappears with the label. Unknown types also expire. Revisit this distinction if we validate landing, pickup, removal or activation records. No decoder or cache change is needed.

## 2026-12-16 - Show roster-linked object observations with tentative labels

The [operator study](research/GADGET_DISCOVERY.md) found distinct layouts for stationary objects and short throws. Preserve their observed point and estimated replay time separately from drone tracks. A two-second display window keeps events readable without assuming persistence. Suppress conflicting roster labels, unknown layouts and unchecked builds. A roster pick alone never emits a marker. Revisit individual names and timing after held-out labelled use and non-use cases. Keep effects, trigger attribution, visibility and coaching outside these rules.

## 2026-12-16 - Hand reels to Discord through the local service, and follow the longest-lived enemy in the 2D reel

- **Choice.** The local service saves every exported reel to `Videos\Siege Replay Lab`, puts the file on the Windows clipboard, and opens Explorer with it selected. If that fails, the browser downloads the reel as before. The enemy 2D reel follows the enemy who stays alive longest: alive at round end first, then the latest elimination, then the most samples. It plays the whole round from prep start at 6×. "Enemy" means the team other than the recording player's.
- **Rationale.** The player asked for one quick way to get a video into Discord. A browser page cannot copy a video file or open Downloads, but the loopback service runs as the user. On this machine, `Set-Clipboard -LiteralPath` put the file on the clipboard as a file. Following the longest-lived enemy keeps the floor on the enemy side for most of the round, A fixed speed keeps the clock easy to read. The first version used 10× (a 225 s round in 22.5 s); the player found it too fast, so it is 6× (37.5 s). See [Enemy 2D reel](ROUND_RECAP.md#enemy-2d-reel-2026-12-16).
- **Would change if.** Discord stops accepting a pasted file, the player wants a different save folder or a choice of enemy, or a reel needs to stay under a smaller upload limit than 6× gives.

## 2026-12-16 - Give roofs their own level, open printed doors on one pass, and publish ten more fits

- **Choice.** When a roof sheet has no height band and at least 200 samples stand 3.2 m or more above the top storey, the roof gets its own band. A door printed as a dark slot in a white wall opens when one player walks clearly through it; other walls still need 3 matches and 6 player-rounds. Fits ignore printed doors, except Outback. Nighthaven and Outback are placed by camera from a starting point read by eye; Bank, Border, Chalet, Kafe, Lair, Oregon and Villa were placed again. A fit is published when crossings on all matches fall and no held-out half gets worse by more than about 0.5 per 1,000 steps. Coastline, Clubhouse and Consulate failed that; Fortress and Kanal barely moved. All five keep their plan, and their candidates are saved. The Nighthaven Lab stair display shift of 2026-12-14 is removed.
- **Rationale.** Roof runners were counted as walking through second-floor walls. A printed slot and a replay pass are independent evidence of the same door. Nighthaven's new scale agrees with a second source, its hatch size and the player's stair report. Coastline's candidate looks better on the overlays but crosses more walls, and crossings are the measure every other map was held to. See [the second pass](research/MAP3D.md#second-pass-roofs-printed-doors-and-two-more-maps-2026-12-16-evening).
- **Would change if.** A labelled view shows a slot that is not a door, a new match of one of these maps scores worse than the plan it replaced, or footage places the Lab stair elsewhere.

## 2026-12-16 - Place each map with one overhead camera and publish eleven maps

- **Choice.** A map has one camera: no rotation, and a scale that shrinks steadily with floor height. Each floor has its own `pixelToWorld`. Bank, Border, Chalet, Clubhouse, Consulate, Fortress, Kafe, Kanal, Lair, Oregon and Villa now ship this way. Walls within 4° of an axis are made exactly straight. A traced wall is opened where players of at least three matches walk through it.
- **Rationale.** Players slide along game walls at exactly 0° or 90°, and free fits of single floors showed the same shrinking scale on 10 of 11 maps. Crossings fell on matches the fit had not seen. See [the method and results](research/MAP3D.md#overhead-camera-fit-2026-12-16).
- **Scope.** Publishing was a reviewed step after the audit. Imports still only save candidates, and a map placed this way no longer triggers automatic re-fits.
- **Would change if.** A new match scores above 25 crossings per 1,000 steps, a distance measured in game disagrees, or Ubisoft redraws a sheet.

## 2026-12-16 - Draw the last known pose in every view, and never measure from it

- **Choice.** Where a replay has no data, views keep the last position and facing, marked as held. Standing still and steady facing count as data everywhere, aim measurements included. Coaching, aim metrics, map fitting and the exported reel skip held positions.
- **Rationale.** The player asked for both. The first is a drawing aid; the second has [evidence](research/STILL_POSITIONS.md). Mixing them would turn missing data into findings.
- **Would change if.** Footage shows a player moving inside a filled silence.

## 2026-12-16 - Treat a silence at one spot as standing still, except in aim measurements

**Superseded the same day** by the entry above: the player accepted re-measured aim statistics, and row tags replaced `stillRows`.

- **Choice.** 5 Hz tracks hold a position or facing across a silence whose two ends match, and list the added position rows in `stillRows`. Shots no longer depend on the age of the previous counter reading. Full-rate tracks stay as recorded.
- **Rationale.** These records are written on change, and [held values point at the victim as well as fresh ones](research/STILL_POSITIONS.md). Aim stays separate because the rule would cut its encounter count by 30% and rewrite past statistics.
- **Would change if.** Footage shows a player moving inside a held silence, or the player accepts re-measured aim statistics.

## 2026-12-16 - Accept game builds per field, after a check against controls

- **Choice.** Each build-gated field has its own list of accepted builds. Build `10079330` is accepted for ammo, HP and view pitch, and not for stance. The app names missing fields on an unchecked build.
- **Rationale.** The 2026-12-15 update silently removed shots, HP, pitch and stance. Three fields match the old build and clear their controls; stance has too few samples. See [the check](research/GAME_BUILDS.md).
- **Would change if.** Labelled footage disagrees with a field, or more prone samples confirm stance.

## 2026-12-16 - Show shots as a muzzle flash with a facing line

- **Choice.** Replace the gold ring with a flash and a short line that fades out, drawn through walls in 3D.
- **Rationale.** The player could not see the ring. Replays give no impact point, so the line shows recorded facing and the help text says so.
- **Would change if.** A decoded projectile or impact record gives the real path.

## 2026-12-16 - Archive match positions in Git

- **Choice.** Track compressed positions for every imported match, nicknames included, in the public repository. Accept a deleted replay as audit evidence when its file hashes were recorded at decode time.
- **Rationale.** The game had already deleted the replays behind 22 of 46 cached matches, and map fits cannot be reproduced without them. The player confirmed that public nicknames are fine.
- **Would change if.** The archive grows too large for the repository, or a player asks to be removed. See [the archive](research/MAP3D.md#track-archive).

## 2026-12-16 - Save map re-fits as candidates, never publish them automatically

- **Choice.** Imports save every re-fit in its own folder under `research/map3d/candidates` and leave the published files alone. Candidates are committed as a backup, an exception to keeping derived captures out of Git that the player approved. Build logs stay out. This replaces automatic publishing in a source checkout. A first import on an unaligned map therefore no longer aligns it on screen.
- **Rationale.** The player wants accuracy to improve over time without losing earlier research. The old path overwrote three researched maps, and Villa measured worse. See [the comparison](research/MAP3D.md#auto-built-re-fits-held-back-2026-12-15).
- **Would change if.** The audit runs on each new candidate by itself and has proved reliable. Then accepted candidates could be shown automatically.

## 2026-12-14 - Hold a likely drone at its last recorded position

- **Choice.** Label each mint diamond **OWNER · drone?** and keep it, dimmed, at its last recorded position until the round ends. This replaces the rule that hid it after a 0.6 s gap.
- **Rationale.** The player asked for drones to stay until destroyed. Half of the sampled tracks keep writing records after their last position, so the drone is usually parked, not gone. No record marks destruction, so the dimming says the position is old and the help text says why it stays.
- **Would change if.** A labelled capture identifies a destruction or pickup record. Then remove the diamond at that time. See [the probe](research/ENTITY_WORLD_STATE.md#drone-endings-no-destruction-record-found).

## 2026-12-14 - Print community callouts on every map

- **Choice.** Use r6calls' word for every room that does not hold a bomb. Bomb rooms keep the game's site name, and the player's own callouts come first. Positions stay RainbowReplays'.
- **Rationale.** The player asked for community callouts everywhere. This replaces the single-source slang rule below. Site names stay because the decoded site is written with them.
- **Would change if.** The player corrects a room, or r6calls objects to the use of its names. See [corrected names](research/ROOM_LABELS.md#corrected-names).

## 2026-12-14 - Correct room names by evidence, not by one site's slang

- **Choice.** Trust the player's callouts first, then the game's site names, then spelling fixes, then a name two references agree on. Leave single-source slang out.
- **Rationale.** The player reported a few wrong callouts. Copying one site wholesale would replace names that are right, including rooms the game itself names, such as Blackjack.
- **Would change if.** The player prefers community callouts throughout, or corrects a room. See [corrected names](research/ROOM_LABELS.md#corrected-names).

## 2026-12-14 - Show the official sheet on roofs

- **Choice.** In 2D, draw a roof as the official sheet even when the vector plan is chosen. Open on the round's site floor when the followed player's floor is unknown.
- **Rationale.** The player rejected the vector roof: it traced a few rails and vents and no outline. The sheet shows the whole roof in the same registered frame.
- **Would change if.** Roof outlines, hatches and edges are traced and reviewed.

## 2026-12-14 - Print RainbowReplays room names, and leave our geometry alone

- **Choice.** Print room names and the round's bomb spots from RainbowReplays in every 2D and 3D map view, stored as official-sheet pixels, with a linked credit wherever they show. Commit derived positions only. Report wall and scale differences without refitting.
- **Rationale.** The source covers 25 of 27 maps, and its terms allow reuse with credit and a link. Sheet pixels work on unregistered maps and survive a refit. Its drawings are third-party references of unstated build, so they do not override fits that pass the replay wall audit.
- **Would change if.** The source's terms change, or a measured in-game distance or labelled footage confirms its scale or floor order. See [method and findings](research/ROOM_LABELS.md).

## 2026-12-18 - Default to vector plans across the 2D views

- **Choice.** After the Nighthaven and Chalet pilot, default to vector plans on every map with supported 2D geometry. Keep the official sheet available and preserve existing per-map preferences.
- **Rationale.** The pilot renderer exports all 103 floors, so the same presentation can be used across the catalogue without changing any registration or estimated scale.
- **Would change if.** A map's vector coverage makes its floor harder to read than the official sheet. Use the [comparison gallery](research/MAP_SVG_PLAN.md#local-comparison-gallery) to identify the affected floor.

## 2026-12-14 - Draw vector 2D plans in the UI, with sheet hatches and no refit

- **Choice.** Build 2D plans at run time from the same display geometry as the 3D view. Keep the official sheet as a toggle and default to the vector plan on Nighthaven and Chalet until the player reviews it. Draw hatches from the sheet's checker symbol. Keep fitted maps in their registered frame. Use the hatch symbol only as a display scale for unregistered maps, and only where the doorway cue agrees within 25%.
- **Rationale.** One TypeScript path keeps the wall corrections and stair override in a single place. The published hatch list counts furniture as hatches. The checker symbol predicts fitted scales to within about 25% at worst, which is good enough for a labelled estimate and too weak to override a track fit.
- **Would change if.** The player prefers the official sheet, a measured in-game distance contradicts a fitted scale, or the extractor's hatches are fixed and verified. See [the plan record](research/MAP_SVG_PLAN.md).

## 2026-12-14 - Align the reported Nighthaven Lab stair to the print only

**Superseded 2026-12-16:** the conflict came from Nighthaven's scale; the shift was removed when the plan was re-fitted.

- **Choice.** Move the southwest 1F→2F flight's rendered columns and slab opening 24 source pixels west to the printed L. Keep its mined sidecar cells, support `treads`, replay XYZ and rappel exclusion unchanged.
- **Rationale.** The player marked the printed stair as the expected location and explicitly chose it after being told that 10 climbs by 8 players across 7 rounds and two matches support the original rendered position. The current fit passes the two-match wall audit, so neither a global refit nor rewriting the climb evidence is justified. The override is deliberately narrow and survives a sidecar remine by matching source bounds rather than a flight index. Visible treads can now differ from recorded support.
- **Would change if.** Labelled in-game footage or a surveyed landmark resolves the 4–4.5 m print/track disagreement, or a remine changes the source bounds enough that the override no longer identifies exactly one flight. See the [map review](research/map-detail/nighthaven.md#lab-stair-display-review-2026-12-14).

## 2026-12-14 - Use adjacent saved scores for legacy round outcomes

Pre-Y9S4 parser output has placeholder starting scores and may carry heuristic winner flags. For later rounds, use a unique immediately preceding header in the same decoded scope with the same match ID, build and ordered team names. Reject ambiguous gains. Modern rounds keep their recorded starting score, and Live Review keeps its single-file publication rule. This avoids manufacturing a win across a gap or from a different perspective. Revisit Live support when complete and truncated legacy containers can be distinguished and a contiguous saved match verifies the fallback. See [fixture results](research/PARSER_RELIABILITY.md#legacy-round-scores).

## 2026-12-14 - Keep public replays as a pinned, local-only test collection

- **Choice.** Track public replay sources in [`research/public_replays.json`](../research/public_replays.json) with page, download URL, byte length and SHA-256, and keep the downloaded recordings, index and derived tracks under ignored `out/public-replays/`. Map `Map(398899676157)` to Fortress. Use the collection to check map corrections, but do not promote the Border or Fortress trial geometry, and do not mix its tracks into the default fit cache.
- **Rationale.** The files are large (about 1.4 GB downloaded) and not ours to redistribute; hashes make every check reproducible without committing them. Two Ubisoft match pages and the recorded English site names identify the unnamed ID as Fortress. The Fortress trial improved prep containment but raised wall crossings on all four folders, and Border still had one folder over the 25/1000 gate. Lair evidence was independent of the fit and supported one more doorway.
- **Would change if.** An upstream file changes its hash, Ubisoft removes the downloads, a Fortress or Border refit passes the [alignment audit](research/MAP3D.md#alignment-audit-2026-12-13) on held-out folders, or r6-dissect names the map.

## 2026-12-14 - Separate replay observations, estimates and annotations

[Replay scenes](research/REPLAY_SCENES.md) show timed decreases and short moving tracks as uncertain cues. Smoke and stationary gadget marks require a user annotation because entity class, activation and lifetime are unverified. Revisit with matched, labelled captures and negative controls. Use display-only doorway and edge corrections where traversals contradict the printed wall. Keep saved XYZ intact. Outback replaces a single-band fit because both saved matches improve on containment, band coverage and crossings against the shipped map. A fresh legacy trial has higher prep containment but fails the wall criterion and merges roof with 2F. Reopen with independent room and landing labels or a better comparable fit.

Use accepted source records for Activity rather than 5 Hz playback rows: resampling can make unsupported gaps appear short. Compare coaching geometry on the victim-pose clock and keep the health comparison on the recorded HP clock. Shallow Outback treads and clearance are drawing choices; the mined path remains the input for movement inference. Revisit the timing limits with synchronized gameplay and the tread outline with labelled landings.

Where reviewed full-rate tracks repeatedly contradict a specific solid span, use a dashed, non-occluding guide if the wall's actual structure is unknown. This keeps the blueprint reference visible without presenting a confirmed wall or breach. The first case is [Nighthaven Kitchen](research/REPLAY_SCENES.md#nighthaven-kitchen-wall-conflict); restore or reshape the geometry once labelled landmarks and footage resolve the conflict.

## 2026-12-14 - Send response-local labels instead of header hashes

[Match metadata](research/MATCH_METADATA.md) keeps the hashed match ID and recording profile ID inside the server. Both hashes are unsalted, so anyone with a candidate ID can confirm it, and they are stable across sessions. The match list sends `P1` perspective labels and `D1` group labels that hold within one response. Metadata and hash caches use their own lock because the library lock is held for a whole decode. A list hashes at most 256 MiB of new duplicate copies and reports the rest as not compared, so a backup of the replay folder inside the root cannot make one request read everything. Revisit if a client needs to recognize a perspective across responses; that would need a per-install secret, not these hashes.

## 2026-12-14 - Keep Round Lab post-plant elapsed as a feed estimate

[Round Lab](../round_lab.py) runs on parser output alone, and the raw plant event on build `10050079` has only a feed label and `timeInSeconds`, not a duration or native tick. The native extractor's `clock_reset` plant time (`125.94 s` on the audited round) is not available at decode time; extended Custom rounds also reject native playback. The saved audit showed the feed estimate (`139 s`) propagates up to `36.16 s` into post-plant elapsed, so Round Lab now documents that `t` is an estimate while its displayed countdown label stays the observed feed value. Native tracks, Aim, Live enrichment and Recap keep the clock-reset axis, and evidence seek matches the native event and clamps to round duration. Revisit when a labelled plant capture calibrates the feed value, or when decode can pass native plant time without rejecting supported Custom rounds; then move the conversion into one shared function and compare post-plant moments again.

## 2026-12-14 - Read headers only for library metadata and hash only repeated perspectives

[Match metadata](research/MATCH_METADATA.md) uses `tick_clock.read_metadata` so a match list reads no tick table, and reports the inferred local offset without applying it. `playedAt` now prefers the earliest header start, with the folder/mtime fallback for unreadable headers; `mode` falls back to `custom` only for match types 3 and 4 before decode. Folder time is creation time, so only the earliest header is compared and the 120 s tolerance covers the observed 23–73 s gap. Duplicate detection groups by match, round and perspective and hashes content only for a perspective that appears more than once; different bytes are marked changed and nothing is merged or deleted. Header metadata and hashes are cached by size and modification time in 4,096-entry LRUs. This keeps a normal scan cheap and avoids treating two people's recordings, or a header capacity field, as one roster. Revisit the cache bound if the library grows, and the changed-bytes wording if a labelled copy shows what a revision means.

## 2026-12-14 - Keep decode diagnostics a separate, on-request endpoint

[Decode diagnostics](DECODE_DIAGNOSTICS.md) is its own token-guarded POST for one decoded file, not part of decode or review. It reads the replay again with its own bounded loader because `extract.load_stream` has no output limit, runs one at a time without the library lock, and returns reason codes. It runs in the server process: a child process would need a second entry point in the frozen app, byte and tag limits bound the linear steps, and `extract.find_frames` gained an optional `check` so a repeated frame walk can be stopped. Counter changes and timer resets are reported apart, with file order as the only relation between them. Feed comparisons are suppressed on match type 13 and whenever the type is unknown. The unused `profileId` was removed from decode-response players. Revisit the process boundary if a real file stalls a run past its time budget, and the separation when a labelled capture shows what the counter and reset mean.

## 2026-12-14 - Do not wire entity candidates or the plant marker into the app

The [entity probe](research/ENTITY_WORLD_STATE.md) verified no class, owner or wall state. Its `c003` marker before a plant was picked from the same data it is counted on, misses some feed plants and occurs in rounds with none, so it stays research and the planting band stays a labelled rule assumption. Revisit after labelled completed and canceled plants show the marker starting with the on-screen prompt.

## 2026-12-14 - Keep rotation without a position outside `tracks`

Full-rate rounds carry [`rotationOnly`](AIM_API.md#10-rotation-only-rows-rotation-only1) instead of null-position rows in `tracks`, which Aim would read as gaps. Rows use the playback fit of `tracks` and keep the raw tick; the dense clock is about a second earlier and is not mixed in. A victim's rows stop at the anchor Aim already clips at.

The rotation schema name is part of the full-rate cache key, and `EXTRACTOR` stays `native_tracks/18`. Bumping it would also rebuild every 5 Hz cache for identical output, leave the old 5 Hz files behind (they are never pruned) and mark every Aim-indexed match for re-import with identical metrics. On the development machine that was 122 other cache files (335 MB) and 37 indexed matches. The cost of this choice: an already indexed match gets the new rows only when it is next imported (or forced) or its full-rate payload is built directly, and `extractor` alone does not say whether rows exist. Revisit when Aim stores or measures anything from these rows, or when integration bumps `EXTRACTOR` for another change.

## 2026-12-14 - Require positive support for prep and for round elapsed

The [tick clock](research/TICK_CLOCK.md) calls a 45 s countdown prep only when it starts within 1.0 s of table zero and no earlier segment has 30 or more groups, and offers round elapsed only for match types checked on saved rounds (1, 2, 7, 22). Before, a defuser reset in a partly classified recording could receive a preparation round time. An unknown answer is preferable to that. Revisit the tolerance if a real prep is reported as `unanchored_prep_window`, and add a match type after its saved rounds are compared.

## 2026-12-14 - Leave parser outcomes and actors unresolved instead of defaulting

The [patched parser](research/PARSER_RELIABILITY.md) names a winner only when one team gained exactly one point, and a win condition only when a completed objective's actor is on that team with the matching role. An unknown name or actor is left empty rather than joined to the first roster entry, and stats are null when scoreboard slots do not match the roster by ID. This removes every win condition on build `10050079`, which is better than keeping values that rested on a default. Revisit the actor rule when a capture identifies the planter field, and the winner rule if a final screen disagrees with the score or match type 13 (which can gain two points) needs its own result.

## 2026-12-14 - Keep the dense clock beside the playback clock and calibrate it by segment

The [tick clock](research/TICK_CLOCK.md) takes each countdown segment's origin from millisecond readings and splits wherever a reading moves more than 0.5 s from it, so a reset or pause starts a new segment while a run of missing groups does not. Round elapsed is returned only for prep and action of non-Custom rounds. Packets outside a timer group stay untimed. The playback axis is not switched: it is label-fitted, about 981 ms later than millisecond elapsed, and neither has been checked on screen. Revisit after synchronized phase-boundary, pause and Custom checks.

## 2026-12-14 - Read chained scoreboard fields and key results by roster position

The [scoreboard reader](research/SCOREBOARD_READER.md) follows `22`-chained fields after a record head, because reading heads alone dropped five round-end score values that the next baseline confirms. Chained writes stay marked so the two counts remain comparable. Results identify players only by their index in the caller's list, so profile IDs and entity references never reach a diagnostic payload. Kill credit comparisons stay outside the decoded values, and feed credit is not replaced. All five fields remain candidates. Revisit after a visible scoreboard confirms them, or if a new build shows another record shape in `uncapturedTagHits`.

## 2026-12-14 - Preserve separate clock origins and candidate scoreboard values

The [saved-file comparison](research/REPLAY_FOLLOWUP.md) found a nearly one-second difference between countdown label and millisecond origins. Keep table seconds, feed labels and playback elapsed separate. Revisit the playback basis after synchronized phase and pause checks. Preserve scoreboard baselines and explicit writes separately from parser summaries. Require visible scoreboard and objective labels before reporting assists, score or a planter as verified. The research probes do not change production behavior.

## 2026-12-14 - Keep possible prep damage separate from rotation estimates

Repeated timed activity aimed toward a panel during preparation can precede a traversal by many seconds. A reversed-heading control still produced seven matches. Show a violet cue without removing any geometry and require a subsequent crossing to promote it. Keep original simultaneous pose samples because the 5 Hz display track can hold older headings. The [saved comparison](WALL_STATE_RESEARCH.md#preparation-activity-and-passage-confirmation) shows earlier estimates on Chalet. Limit the exit-margin exception to crossings with a cue within 40 cm. Extending it to all crossings increased solid-wall control triggers. Both rates agree on prep support, while overall passage counts still differ in three rounds. Revisit if synchronized intact and damaged panel labels reveal false matches, or a verified native surface-change record becomes available.

## 2026-12-13 - Require a sampled traversal and a settled landing

A center-line hit can be a turn near an edge, and the first sample close to a lower floor can still be falling. Check the path through the panel and confirm a stable landing before drawing the hatch cut. Count parallel faces together while keeping separate cut times. Revisit after comparing independently labeled turns, paired walls, drop-throughs and wide openings with the [replay audit](WALL_STATE_RESEARCH.md#passage-estimates-and-reviewer-marks).

Keep [sheet cues](BLUEPRINT_PROPS.md#current-coverage-by-map) for every floor, including the two where only a landing or a roof ridge could be identified. Raise those only when a source supports a volume. Recheck masks and projected clearances when the artwork, registration or stair sidecars change.

## 2026-12-13 - Show automatic passage estimates by default on fitted replays

The request for automatic detection supersedes the earlier opt-in default. Use the same full-round evidence for Team Recap and the matching embedded 3D encounter. Distinguish passage estimates with cyan and manual marks with pink. Keep the original geometry available with a switch. Require corroboration along a soft panel or a tracked descent between slabs inside a printed hatch. Do not infer an entire missing panel or damage time. The [saved check](WALL_STATE_RESEARCH.md#passage-estimates-and-reviewer-marks) tests rendering and trigger frequency. Revisit the thresholds after independently labeled positive and negative cases. A verified native damage event should supersede the estimate.

Expose unfitted furniture in a separate floor reference. Drawing coordinates are sufficient for orbiting a sheet. Replay overlays require registration and stay separate until a fit is available.

## 2026-12-13 - Keep 3D wall changes in a review layer

A fitted plan can disagree with player positions. A crossing gives no creation time or hole shape, and the [native comparison](WALL_STATE_RESEARCH.md) has no validated destruction field. Require two distinct continuous crossings for an opt-in suggestion and show it only after the second clearance. Distinguish it from a reviewer mark in color, labels and storage. Never feed the cuts into collision, visibility or coaching. Revisit automatic playback when independently timed damage and intact controls validate the same native field on held-out rounds.

Keep print corrections scoped to reviewed sheets. A repeated key on one set of sheets occupies the same coordinates as outdoor scenery on another. Require both endpoints inside a reviewed rectangular mask for walls and windows. Keep original geometry for research until the extraction and registration differences have been checked.

## 2026-12-13 - Pair a top-down plan with a 3D room view in the coaching reel

- **Decision.** Replay each moment twice, first from a fixed top-down plan and then from an angled 3D room view. Allocate eight seconds per view with a one-second hold on the recorded moment. Keep reconstructed heading as an opt-in for the second pass.
- **Why.** The original Villa R5 export compressed six moments into 40.43 seconds. Sampled heading-only frames showed walls and little usable room context. An overhead plan explains the approach and spacing, then the angled view gives the same moment depth.
- **Revisit when** saved exports across more maps show that sequential views make the two passes hard to correlate, or that viewers routinely need a shorter default. See [Team Recap](ROUND_RECAP.md#coaching-reel-pacing-and-camera-views-2026-12-13).

## 2026-12-13 — Give encounter analysis the main column

- **Decision.** Put one full-width **Target / Position / Charts / Measurements / Fight brief / Events & help** tab region directly below the replay dock in the regular 3D & Aim view. The rail keeps only encounter setup, stage controls and evidence limits. Focus view uses the same tabs on the right on wide screens and stacks them below 900 px. Standalone Aim keeps floor radios in Position; embedded Match Review uses the header floor.
- **Why.** The 320 px rail trapped charts and placement in a narrow column and hid analysis when collapsed, while the area below the map went unused. The charts share the replay clock with the scrubber, so placing all analysis directly below it gives both controls the same working area without duplication.
- **Review follow-up.** The tab strip is sticky below the dock; below 700 px it carries a compact sticky encounter line instead of duplicating the dock context. A named header floor survives camera changes, and `All` gets a visible header chip so `F`, the URL and the effective stage floor cannot disagree. Focus view moves focus into the dialog, traps Tab/Shift+Tab and restores the trigger after the rail portal moves it. Charts gained elapsed-time ticks and 160 px plots; empty placement uses a compact fixed-height status; availability names/HP render once; the fight brief uses a five-column wide grid; Measurements groups unavailable facts separately.
- **Revisit when** feedback shows that the dock, stage and analysis need to be visible together in the regular encounter view, or that the six-tab split hides a commonly paired reading. See [Aim Review](AIM_REVIEW.md) and [Match Review](MATCH_REVIEW.md).

## 2026-12-13 — Anchor Aim Theater mouse gestures to the visible map

- **Decision.** Resolve a map point under the pointer for free-view mouse orbit and wheel zoom. Double-click explicitly centers a map point by translating the camera and target together; in Aim this replaces the earlier position-preserving double-click pivot.
- **Why.** This keeps the inspected point stationary during mouse gestures in the Z-up Aim camera and avoids the focal offset left by `setOrbitPoint` when the user wants to center a point. See the [Aim browser check](AIM_REVIEW.md#how-to-test).
- **Revisit when** touch or cross-floor checks expose inconsistent surface picks, or camera controls can provide the same pointer anchoring and centering without a custom mouse path.

## 2026-12-13 — Mine display stairs from saved climbs instead of tracing them

- **Decision.** Stair flights for every fitted map come from `research/map3d/stairs.py`. It finds stair-like slopes in the cached 5 Hz tracks, paints them into 0.25 m cells and stores them in a `research/map3d/stairs/<slug>.json` sidecar, which `map3d.load_map` merges. The hand-traced Clubhouse flight was removed because the miner rediscovers it. A mined tread takes precedence over the slab lift when the recorded height is near it. Flights are drawn when either floor is shown.
- **Why.** Chalet R6 showed a defender on the basement stair hanging in mid-air, which looked like rappelling. Hand tracing does not scale across maps. The sidecar keeps the fitted registration files untouched.
- **Revisit when** independent footage or surveys show the corridors misplace treads, or when a stair that matters has no saved climb. See [the research](research/MAP3D.md#2026-12-13--stair-flights-mined-from-saved-climbs).
- **Coverage audit, identity and publish hook (2026-12-13).** A climb's identity is the source cache filename plus the round ordinal plus the player, because cached rounds have a null decoded round; this keeps the same player's climbs in different rounds separate without claiming a decoded round number. A stair pair must be adjacent storeys (`to == from + 1`), so a climb is never labelled across an unbanded intermediate floor; Oregon's former 2F→Roof fragments are rejected. `stairs.py --check` audits every map and fails a missing supported sidecar; `--strict` also fails stale ones. It writes no sidecars, validates the runtime contract (schema, cell, floor names, finite cells, numeric evidence), reports the runtime-loadable flight count, and compares raw sidecar cells and evidence with the current mine. A normal development map publish stages stairs in its build temp directory, mines the exact geometry it just published, validates schema/flights, and only then replaces the sidecar atomically; an empty mine or any exception leaves both the published geometry and the old sidecar intact. The loader resolves the sidecar beside the selected `map_path`, so local and bundled geometry keep their own stairs. Kanal's stale sidecar was deliberately left for a reviewed remine, and unsupported approximate/unregistered maps stay blocked rather than receiving invented stairs.
- **Rappel inference.** Exclude known defenders and motion runs whose midpoint agrees with a mined tread within 0.4 m. A stair pause can satisfy the height-and-speed heuristic; absent side metadata does not establish Defense. Revisit when a supported rappel state is decoded or labeled footage shows a missed rappel near a stair. See [the Chalet and Kafe controls](research/RAPPEL.md).

## 2026-12-13 — Drive the Team Recap camera with camera-controls

- **Decision.** Replace the Recap's hand-written spring and pixel-pan orbit with `camera-controls` on the existing orthographic camera. Set `truckSpeed` to 1 for a 1:1 grab and zoom toward the cursor. Orbit on the visible surface at screen center unless a double-click picked the next pivot. Automatic framing stops at the first manual drag or wheel step; an explicit framing command takes it back even for a repeated goal. Scripted preview and export render through separate cameras and leave the interactive pose, projection and pivot alone.
- **Why.** The user reported Recap navigation as awkward and the Aim tab as working well. Correcting the old pan math alone was not enough: automatic framing kept moving under the user, and orbit could swing around a point above or below the visible surface.
- **Revisit when** users want follow to continue through manual navigation, the orthographic view should become perspective, or the touch gestures prove awkward. See [saved-replay verification](ROUND_RECAP.md#camera-controls-verification-2026-12-13).

## 2026-12-13 - Review registration trials before promotion

- **Decision.** Use the [alignment audit](research/MAP3D.md#alignment-audit-2026-12-13) to compare a research CLI trial with the published geometry. Require replay provenance and comparable evidence, and check any mined stairs against the trial before replacing the artifact.
- **Why.** Changing floor bands can change which steps count, and a better track score can leave treads inside a wall. The Outback and Lair trials exposed both problems.
- **Revisit when** labeled footage or collision geometry can validate the placement and calibrate the crossing threshold.

Kafe's initial soft-wall registration metrics below are historical; the current artifact uses the [rappel fit](research/MAP3D.md#2026-12-13--kafe-rappel-alignment).

## 2026-12-10 — Ground figures on the fitted display surface

- **Decision.** Raise rendered feet when a supported position is within the reference footprint and at most 1.25 m below the fitted slab or the schematic stair tread. Keep floor classification, recorded tracks, camera aim measurements and evidence on the recorded coordinates.
- **Why.** Clubhouse 2356 and Coastline 2058 showed clipping where fitted slabs stood above otherwise plausible tracked elevations. Coastline 1957 had both tracks in 2F, so the Aim action-floor view now shows that floor without drawing unrelated floors underneath.
- **Revisit when** independent floor surveys or labeled game footage can resolve local height variations. See the [saved examples](research/MAP3D.md#2026-12-10--display-surfaces-and-clubhouse-east-stairs).

## 2026-12-13 — Draw the Coaching heatmap on the replay map

**Decision.** The Coaching heatmap is a canvas layer in `NativeReplay`, not a separate SVG chart. It merges per-player 2 m cells by scope and phase (`lib/heatmapCells.ts`) and paints them below the trails and player markers with the replay canvas's world→screen projection, so it pans, zooms and Fits with the registered sheet. The map's **Heatmap** button and an on-map legend own the toggle, Player/Team scope, phase and floor choice, and the same `heatCellRect`/`heatCellAt` mapping answers hover. The rail's Heatmap tab keeps the roster, scope picker and reading notes, and the old `heatmapView.ts` SVG zoom/pan code is removed.

**Why.** The separate SVG kept its own zoom and pan, so its transform did not match the replay map and the plan sheet and cells were maintained as a second coordinate system. The whole-phase occupancy read is most useful against the same map, registered plan and playhead as the rest of Coaching. One projection keeps the cells aligned with the registered sheet (including the upstream Sheet mode that draws through the map's registered corners) and makes paint and hit testing share one mapping.

**Floor and colour rules.** Hide the heat with an explanation when its registration disagrees with the replay map or the visible sheet is for a different floor. Shared floor names alone do not establish alignment. Colour represents estimated dwell relative to the current floor's longest-dwell cell, matching the seconds shown on hover.

**Would change it:** the map canvas cannot show cells at the needed density (for example a per-room table view is requested), or a plan mode renders the sheet through a transform the replay projection cannot express. In that case add an explicit shared transform rather than restoring a second chart.

## 2026-12-13 — Re-extract soft walls with the published registration

**Decision.** Breakable walls are re-extracted from the blueprint sheets with a dark-gold/amber gate, a dot-chain fitter, checker-to-hatch classification and thin residual segments, while every map reuses its published registration. `build_map3d.py --keep-registration` copies the existing `pixelToWorld`, `zLevels`, floor `zBase`/`height`/`zBand`, image corners and footprint, re-runs only sheet extraction, and asserts the registration object is byte-identical. Bright-yellow sheets keep the old dark-pair test; the dark-gold path omits it because on Kafe almost everything borders near-black. Kafe itself had no published registration, so it was fitted once from its cached five-round match; the other 26 maps kept theirs.

**Why.** The user reported Kafe 2F breakable walls as yellow floor dots with no extruded wall. The old gate (R ≥ 150, G ≥ 120) kept only about 17 % of Kafe's dark-gold ink; the dark-adjacency test erased most of the rest. Colour-only loosening produced 120–340 m of false breakables on a 36 × 24 m floor, so a shape-aware dot-chain and hatch classifier is mandatory. Most maps have no cached tracks in a checkout; re-extracting without keeping the published registration would turn them `unregistered`.

**Verified.** Twenty-six artifacts rebuilt with byte-identical registration. Kafe was the only unregistered artifact; its cached five-round match now fits at insideRatio 0.9991 and wallHitRatio 0.0113, so the 3D Team Recap can draw it. `test_softwalls` covers the gate, dotted lines, door gaps, decor blobs, checkered traps and keep-registration invariance, and `test_map3d` still passes its recorded metrics. Gold-ink coverage improved on every map (Kafe 2.7 → 59.0 %, Yacht 77.4 → 93.4 %); the validator projects each artifact with its own registration, so an unregistered baseline keeps its own metres-per-pixel rather than inheriting the new fit; track crossings stay below the solid-wall baseline (Chalet 1.5 % vs 3.2 %, Kanal 2.4 % vs 2.8 %, Oregon 1.4 % vs 7.5 %). Length-ratio exceptions are documented in [Map3D](research/MAP3D.md#breakable-dot-chain-fitter-2026-12-13).

**Would change it:** labelled in-game footage shows a roof/decor chain emitted as breakable, Kafe's remaining uncovered marks turn out to be real wall runs, or a registration actually needs to move (then rebuild that map from tracks instead of keeping it). LOS red walls stay deferred until the legend style is confirmed.

## 2026-12-12 — One flat visual system for review surfaces

**Decision.** Review surfaces use one flat visual system: a single 45 px app bar with a settings menu, one sticky review header, one flat surface plus one raised control surface, one accent colour for primary and selected states, no decorative shadow or backdrop blur, and a 12/13/14/16/20/24 px type scale. Monospace is reserved for clocks, times, floors, scores and coordinates; labels and status chips use the UI font. The floor is a labelled segmented control and **Review as** uses the same 32 px control weight. Evidence status and caveats live in one **Evidence & limits** rail section per workspace; repeated method text is a disclosure or a short caption whose tooltip keeps the full wording. Data encodings (team trail dashes, gap/held hatches, the 3D map background) keep their gradients; they are not decorative surfaces.

**Why.** The user said the UI looked like generic "AI slop" and asked for primary controls to be obvious and always visible with their selected value. The phase-A/B structure was sound but carried two stacked bars, frosted/gradient panels, many one-off radii, shadows and font sizes, a marketing-sized 3D Team Recap banner, and caveat paragraphs repeated under maps and charts.

**Verified.** `ui/scripts/review-style-audit.cjs` counts computed styles and screenshots each workspace in headless Edge. Replay before → after: 17 → 6 font sizes, 4 → 2 families, 14 → 4 radii (0/6/10/50%), 6 → 0 shadows, 1 → 0 backdrop filters, 89 → 80 px review header, 137 px combined chrome and a 151 px Replay stage; 3D & Aim stage top 157 px. The phone document no longer overflows (1066 → 390 px) and its app bar is 45 px. Tests, build and `git diff --check` pass; see [status](STATUS.md) for counts and [the UX system](UX_REVIEW.md#visual-system-2026-12-12).

**Would change it:** user testing shows the flat treatment makes selection or hierarchy hard to read, the 12 px floor makes dense evidence tables illegible, or a data view needs a distinct surface (add a named token, not a gradient).

## 2026-12-12 — One sticky review header, one 2D map, and a left rail

**Decision.** Match Review uses one sticky `ReviewHeader` instead of stacked scroll-away match, player and workspace rows. Its round tabs are built from `match.files`, so every saved round is reachable even when the opened link named one file; an undecoded tab decodes that round on demand, and a pinned `file=` link switches to the match scope when another round is chosen. `player=` is the single Review-as value for every workspace, and the floor control (`Follow`, bands, site chip, selected player floor, `F` cycle) is header state. **Blueprint** and **Tracks** are removed as replay views; **Native** is the only 2D map, with a **Plan** control (Registered plan · Sheet · Off plus opacity). The Blueprint sheet catalogue/credit and manual calibration move to the rail's **Plan reference**, and imported encounters/annotations to **Data & annotations**. Match Review body is a collapsible 320 px rail plus main stage; 3D & Aim portals its selector, stage controls and all below-stage panels into that rail.

**Why.** The user said Native was better than Blueprint and Tracks, that they added no value, that information under 3D & Aim scrolled too far, that the roster was empty in Team analysis, that Review-as and Floor were hard to find, and that a saved match opened with only R6. Inventory tabs fix the missing rounds; the header keeps primary state visible; the rail removes the long column; and one 2D map removes duplicate surfaces.

**Verified.** `ui/scripts/test-review-ux.mjs` covers inventory tabs, legacy `map=blueprint|tracks` links opening Native, floor/coach URL round-trips, band/site/`F` order, plant window and carrier gate, Live toolbar links and rail persistence. Browser pass at 1440×900: header 89 px (stays at `top: 0` after 2000 px), all six tabs, stage top 204 px, no page errors (one transient console 404 in an early run, not reproduced). At 390 px the header wraps and the rail is a closed drawer.

**Would change it:** user testing shows the two-row header is still too tall, a 2D mode needs to return (add it as a Plan option, not a separate workspace), or the rail hides content that users need without expanding it. Then prefer a compact control strip over another stacked panel.

## 2026-12-12 — Plant completion is observed; its elapsed placement is estimated, and the planting band and carrier are inferred or unknown

**Decision.** A `DefuserPlantComplete` event observed in the feed is shown as **Plant · m:ss elapsed (est.)** and can be sought. The elapsed placement is derived from the round clock reset, or estimated from the feed clock when no reset is usable (`timestampSource` on the native plant event); the chip labels it elapsed and estimated, and its tooltip names the basis, so the time is never called decoded. The timeline also draws a `[T−7 s, T]` **Planting…** band from `PLANT_SECONDS = 7`, a named game-rule assumption that is never stored as observed evidence. No per-player carrier icon is drawn. The round info says **Defuser carrier: not decoded**; only a `DefuserPlantStart` whose actor is on Attack may render **reported carrier (unverified)**, and none exists in current replays. The defender `DefuserPlantComplete` actor is never used as the carrier. Nothing is positioned at `plant.killerPos`.

**2026-12-17 follow-up.** A separate [objective snapshot candidate](research/ENTITY_WORLD_STATE.md#planted-defuser-position) can mark the estimated floor location from completion to round end. Missing or ambiguous candidates leave the location unknown. Controlled footage could promote or revise the candidate; it does not change the carrier or plant-start decisions.

**Why.** The feed reports the completion but carries no trustworthy elapsed stamp (r6dissect's plant time is unreliable on this build), so only the reset or feed-countdown placement is available. The decoded planter is always a defender (20/20 in the 110-round build `10050079` audit), and no carrier field or plant-start event is decoded, so using the reported planter would fabricate the carrier. A derived planting band communicates the inferred action without claiming an observed start.

**Verified.** `test-review-ux.mjs` covers the 7 s band, unknown → nothing, defender rejection and attack acceptance. `test-native-tracks.mjs` covers the three plant timestamp sources exposed by `plantReading`. The header renders the elapsed/estimated label and basis tooltip, but no DOM render test covers the chip; the live checks below observed the label only. Native and Team Recap banners use only a decoded completion. In-game footage is still needed for the real plant duration and start.

**Would change it:** a decoded plant-start time or carrier field, or labeled footage showing a different planting duration.

## 2026-12-12 — Infer DBNO and revive from the health track

**Decision.** A 0 HP reading with no trusted elimination is treated as **Downed (inferred)**, and a later above-0 reading as **Revived (inferred) at <elapsed>**, in Team Recap, the Native 2D roster and the Coaching health evidence. The inference never changes kill or death counts, never names a reviver, and never turns DBNO into an elimination. When a living player's 5 Hz track has a real gap, Team Recap draws the last observed pose as a dimmed ghost with a dashed ring and a **last seen N.N s ago** label; it never interpolates or bridges the gap. A ghost is interactive aid only: the scripted reel, export and camera framing ignore it.

**Why.** The user saw Alicia revive NoSleep_rb6 and both disappear from the Team Recap at about 164.4 s. The replay exposes HP but no down/revive events. Two real track gaps (noSleep 158.683-164.511 s, aliciadakilla 158.5-163.107 s) made `sampleAt` return null and the recap silently dropped both living players. The old death-only roster also had no way to say a 0 HP player was down rather than dead.

**Verified.** Synthetic Coastline R6 fixture in `ui/scripts/test-round-recap-revive.mjs`: at 160 s both players are ghosts, noSleep is **Downed (inferred)**; at 164.41348 s noSleep is a revived ghost (last seen 5.7 s ago) and aliciadakilla is live; the ghost point equals the last sample, not the bracketing one. Full UI suite 247/247 and typecheck passed on 2026-12-12.

**Would change it:** a decoded down/revive/reviver event, or footage showing HP 0 without a down state. Then use the observed event and keep the HP inference only as a fallback.

## 2026-12-12 — Posthumous kills are not gunfights, and near-simultaneous damage is a spacing cue

**Decision.** A kill whose credited killer already has an elimination time is reported as `killer_already_eliminated`. The firm claim (**a posthumous kill, not a gunfight**) needs **both** times packet-timed: the killer's elimination and the credited kill, with the elimination strictly before the kill. A feed-clock kill time makes the claim hedged even when the elimination is a packet death; a terminal 0 HP run with no later above-0 reading is not a decoded death, so that variant is hedged too (**a possible posthumous or device kill**) and its source says **damage source not decoded**, not **device**. Only the firm variant suppresses `untraded_death` and attaches a posthumous context to the spacing cue. Packet death evidence is preferred whenever it exists, so an earlier zero-HP run cannot mask a later packet death. HP-only spacing joins compare unrounded stamps; the cue says **within ~0.5 s** unless the recorded timestamps are equal. A teammate's death within two 0.25 s health windows of another teammate losing at least 25 HP within 5 m on the same floor adds a `caught_together` spacing cue; the two windows can be up to ~0.5 s apart, so the cue says **within ~0.5 s** unless the recorded timestamps are equal. Both thresholds are named constants and heuristics. The cue never states which device killed the player or who triggered it.

**Why.** On saved Coastline R6 the coach called noSleep_rb6's 0:34 death untraded to KRAKEN-ENT even though KRAKEN-ENT had been eliminated at 1:21 (46.9 s earlier). aliciadakilla lost 62 HP at the 191.094 s health tick, 4.0-4.4 m away on 2F. The user expects the coach to connect the posthumous kill to the pair's spacing, without inventing a device or trigger actor or upgrading a 0.19 s health join to a same tick.

**Verified.** `test_coaching.PosthumousAndSpacingTest` mirrors those numbers: the posthumous finding, no `untraded_death` for the packet-timed death, HP loss 62, distance about 4.05 m on 2F, the cue visible for both players, **within ~0.5 s** wording for the unequal stamps, same-recorded-tick wording for equal stamps, the hedged HP-only variant naming no source, and negative cases for a living killer, a teammate over 5 m away and no HP drop. `python -m unittest test_coaching` now also covers a feed-clock kill (hedged, untraded stays eligible), a packet death outranking an earlier zero-HP run, the HP-only source wording and an unrounded 0.19 s join; full `python -m unittest discover` is reported in [status](STATUS.md).

**Would change it:** decoded weapon/gadget ownership and trigger events, or player feedback that the 25 HP/5 m/0.25 s heuristic is noisy. Then use the decoded source and tune or remove the cue.

## 2026-12-12 — Live Review indexes the newest match automatically

**Decision.** After Live Review publishes a new readable round, the server schedules one background Aim import of that match when its stored fingerprint is stale or absent, reusing the existing Aim import thread and map auto-build hook. The fingerprint covers only the files Live Review has verified as complete and readable (the published round's file and earlier settled files); a settling or retrying sibling is never parsed. The live response carries `aim: {state, reason?, fingerprint}` with `indexed`, `importing`, `queued`, `failed` or `unavailable`, including on a concurrent poll. `GET /api/live-review` is not blocked: scheduling reads an in-memory fingerprint snapshot and only queues work, so the Aim store's write lock never delays the poll. While an import runs, later requests for other matches coalesce into one queue entry; each queued item is rechecked against the current inventory and store before it runs, so a stale snapshot cannot replace a newer index or record an error after the files returned to the indexed revision. A failed match is not retried until its file fingerprint changes, and an automatic request (`auto: true`) for a failed fingerprint is refused while an explicit retry still runs. The deaths panel re-reads Aim facts by index fingerprint when the state turns `indexed`, and the embedded **3D & aim** view and an Aim match page start the same automatic import themselves, keeping the button as a manual retry.

**Review fixes (same day).** The first implementation indexed every inventoried file, could let a queued one-round snapshot replace a newer two-round index, and let an automatic client retry a failed fingerprint after a remount. Automatic imports now use the verified file scope, revalidate queued work, and require the `auto` flag for the server's failure guard; clients send `auto: true` and refresh status on `409` instead of looping.

**Why.** The user asked to **"Do it automatically each round."** Opening **3D & aim** for a just-saved round showed **This match needs an Aim index update** and an **Index this match** button every round, because each saved file changes the match fingerprint. A 5-round match indexes in a few seconds, so indexing between rounds makes the 3D fights ready when they are opened.

**Supersedes** the 2026-12-12 decision below that the watcher must not import and the UI keeps only the Index button. **Revisit when** automatic indexing competes with the game (CPU or disk use while a round is being played) or a full match import stops taking only a few seconds; then throttle to idle gaps or index only the displayed round.

**Second review fixes (same day).** Automatic indexing now fails closed: an empty verified scope returns `409 aim_auto_unverified` instead of falling back to the whole inventory, and the distinction between a busy slot (`aim_busy`), an unverified scope (`aim_auto_unverified`) and an already-failed revision (`aim_auto_failed`) is part of the contract. The Aim store records each source file's size and mtime stamp, so one helper, `_covers(stored, target)`, decides whether a wider index already covers a narrower verified Live scope (readiness, and skipping already-indexed jobs). An automatic job whose verified stamps change at parse time or immediately before publish is dropped without publishing, and a narrower automatic job never replaces a wider index whose files are still current. Readiness for a displayed round with a narrower live scope is therefore `indexed`, not a pending import that loops as a skipped batch. A manual retry may carry the failed job's file scope, and a forced rebuild failure is reported as an error while the old index stays intact. The aim match read returns the index `fingerprint` (and rejects a mismatched expected one with `aim_stale_index`), and Live Review gates facts by the source revision plus fingerprint during render. Playability for **Open in 3D** is computed at import time with Replay3D's window + position-track predicate. **Why:** a zero-byte settling file could reach the parser, a narrower auto index could overwrite a wider one, and a full index made a narrower live scope look permanently pending. **Revisit when** the store can be queried without per-file stamps (for example a content-addressed file identity) or the Live scope always equals the full match.

## 2026-12-12 — Deaths are feed-first and Aim facts need an existing index

**Decision.** The Live Review deaths panel is built from every `Kill`/`Death` feed entry, not from tagged moments. A standalone Death and a later named Kill for the same victim are one row, using the Kill's feed index, killer and headshot whatever their order (the Aim reconciliation rule). Team scope comes from `recordingPlayer` and the roster, falls back to the selected review player, and otherwise shows every elimination with an explicit **Team unknown** note; a feed name outside the roster is shown but never attributed to a team. Elapsed order uses `t`, with untimed deaths last and marked **Time unverified**. The how line uses decoded facts only; a kill-feed reply is labelled **Feed-order reply** and **not a timed trade**, because no 3 s or 5 s window is applied, and it searches the full feed for the next entry whose victim is the original killer and whose killer is on the original victim's team. **Open in 3D** reuses the existing review link and Replay3D chooser; it is hidden for a team kill, and a matched row with no playback window disables the button. Aim facts (distance, heading relative to the killer half a second before death, time to align from detected contact or the 2 s fallback start, Aim `traded`) appear only when the source is current, the live aim state is `indexed`, and exactly one non-excluded, kill-anchored death row matches round, victim, enemy and feed clock.

**Why.** The user needs a fast between-round answer for the whole team, and ordinary deaths were missing because the live payload only kept tagged moments. A feed-first list is available immediately after a save and does not depend on an Aim import. Reusing the review link keeps one source for revision, event and elapsed time. Labelling feed order avoids implying a timed trade the data does not establish, and leaving off-roster victims unattributed avoids inventing a team.

**Revisit when** the parser exposes a stable team for guest names or a labelled trade window is verified.

**Superseded in part (2026-12-12).** The background index now runs automatically after a saved round; see the entry above. The feed-first death list, its labels and the exact-one-row Aim fact join are unchanged.

## 2026-12-12 — Bundle Ubisoft map sheets and operator icons in the installer

- **Decision.** Supersedes [Download Ubisoft artwork on first run](#2026-12-11--download-ubisoft-artwork-on-first-run-instead-of-bundling-it) and the "Ubisoft maps and operator icons stay out of the bundle" clause of the [installer decision](#2026-12-11---pyinstaller-onedir-plus-a-per-user-inno-setup-installer). The release build runs `asset_installer.py --fetch build\assets` and PyInstaller ships the 103 map sheets and 78 operator icons under `assets\` in the installed app (`app_paths.bundled_assets_dir`). The server serves a downloaded copy first, then the bundled one, then `ui/dist`; the asset status counts bundled files as installed, so the first-run notice does not appear. The download stays available for any file the bundle lacks.
- **Why.** The project owner found the first-run download too slow and chose to bundle the artwork, accepting that the public GitHub release now redistributes Ubisoft artwork without a license and could be taken down.
- **Revisit when** Ubisoft objects or a takedown happens (fall back to the download, which is still in place), the installer size becomes a problem, or Ubisoft's archive layout changes so the build-time fetch fails.

## 2026-12-12 — Unknown yaw keeps the last facing, and 0-0 is not a result

**Unknown yaw.** Team Recap, Aim and Custom turned a figure to 0° ("facing east") whenever its yaw was unknown. An unknown yaw now keeps the last drawn rotation and hides the heading arrow or cone. This is not a facing-free state: before a figure's first known yaw it is still drawn at the default 0° (east) orientation, and afterwards it depends on history, so after a seek it can show an earlier facing. Team Recap's reel export (and a preview from the start) resets that history, so the same chapters export with the same initial facings. An event marker holds the last recorded yaw for up to 1.5 s after the track ends, because saved victim tracks stop before the feed time; a held yaw is not flagged on screen. Coach captions state a heading as measured only when a yaw was sampled within 50 ms of that moment and otherwise word it as an estimate. Victim markers and captions ignore yaw recorded after the elimination.

**Would change it:** a neutral figure with no facing at all, or user feedback that the retained rotation reads as observed.

**Unrecorded scores.** Single custom or practice rounds report 0 for both teams. Siege awards every finished round to one team, so Aim treats 0-0, or a missing score, as unknown (`score: null`, `won: null`). Equal non-zero scores keep the score and leave the result unknown.

**Would change it:** a parser field that says whether a result was recorded.

## 2026-12-11 — One Play/Pause per stage, and seeking keeps playing

Team Recap had three play buttons: **Play highlights**, **Preview selected** and **Play full round**. Space resumed whichever ran last, and a timeline click paused everything. The user could not tell which button a timeline click and Space would continue. Each playback stage now has one Play/Pause button. Team Recap adds a **Full round** / **Highlights** mode switch, and the export-only reel preview sits with the export chapters. A seek during round playback (Replay timeline, ±5 s, Recap timeline) keeps playing. Highlights and the reel preview pause on a seek, because a seek leaves their sequence.

**Would change it:** user testing showing that people expect a seek to pause, or a need to play highlights and the full round side by side.

## 2026-12-11 - PyInstaller onedir plus a per-user Inno Setup installer

- **Decision.** Ship a PyInstaller onedir, windowed bundle and an Inno Setup installer with `PrivilegesRequired=lowest` under `%LOCALAPPDATA%\Programs\SiegeReplayLab`. The Git tag `v<semver>` is the single version source: the release workflow stamps `version.py` at build time and never commits the stamped value. The frozen app creates the named `SiegeReplayLabMutex` so a second launch and the installer's `[Code]` check can detect it. Ubisoft maps and operator icons stay out of the bundle (superseded on 2026-12-12: they are now bundled, see [the decision](#2026-12-12--bundle-ubisoft-map-sheets-and-operator-icons-in-the-installer)). The parser is built from the pinned r6-dissect commit plus `parser.patch` and its MIT license is shipped in `licenses/`.
- **Why.** A per-user install needs no administrator prompt, which matters for friends installing from GitHub Releases. Onedir avoids onefile's slow unpack on every launch and keeps the parser, UI and map JSON at the paths `app_paths` already expects. Stamping only in the build keeps the source tree honest and avoids a forgotten manual bump; the release tag, asset names and checksum file then line up with the updater contract. The mutex makes the installer's close-then-relaunch update flow reliable. Excluding Ubisoft artwork keeps the public release's licensing position unchanged.
- **Revisit when** code signing changes the distribution model, onedir size or startup cost becomes a problem, Inno Setup is replaced, or the updater needs a different installer contract. See [distribution](DISTRIBUTION.md#packaging-and-the-installer) and [releasing](RELEASING.md).

## 2026-12-11 — Download Ubisoft artwork on first run instead of bundling it

**Superseded 2026-12-12** by [bundling the artwork](#2026-12-12--bundle-ubisoft-map-sheets-and-operator-icons-in-the-installer); the download remains as a fallback.

- **Decision.** Keep map sheets and operator icons out of the public release. The installed app shows a dismissible notice and fetches them from Ubisoft only after an explicit **Download (~60 MB from Ubisoft)** click, into `<data>\assets\blueprints` and `<data>\assets\operators` (development: `out/assets`). The work runs in one background thread, stages files inside the assets root and atomically moves completed files into place. A strict filename pattern serves the installed copy first and falls back to `ui/dist`. The two research scripts became importable download/extract/normalise functions with an output directory and progress callback; Pillow replaces ffmpeg for the 1600x900 JPEG normalisation because it is a pinned Python dependency and the old filter was a plain stretch.
- **Why.** Ubisoft's sheets and badges are not ours to redistribute in a public GitHub release. Shipping them would make the download convenient but the release questionable; making the download explicit keeps consent, licensing and the download source visible. Pillow removes a system-tool dependency from a friend's first run and produces the same exact frame size the map tracer expects.
- **Revisit when** Ubisoft grants redistribution terms, the CDN or archive layout changes enough that first-run downloads break, or a stable package format makes a separately licensed optional asset pack practical. See [Distribution](DISTRIBUTION.md#first-run-ubisoft-assets).

## 2026-12-10 — Show stance as a labelled candidate, never a verified pose

- **Decision.** Decode only the two exact observed `3806`/`3808` payload extensions after their common-size boundaries, keep per-player raw snapshot-tick transitions independent of XYZ, and expose elapsed transitions only after a conservative phase-aware clock check. Display one shared resolver everywhere: Native Replay, Aim Theater and top-down tracks, Team Recap and export, Custom 3D, and Event detail/POV watchlist/Live Review at trusted event times. Annotation overlays show unknown unless the annotation carries its own stance. Candidate readings say `candidate`; a missing reading is an accessible `Stance unknown`. The figures change shape visually, but recorded positions, heading, floor, death precedence and the 1.6 m POV/eye-height assumption stay unchanged.
- **Why.** The field follows the Oregon action labels and the eleven expected raw ticks, but Oregon's four-anchor clock is not safe for timed playback, and independent footage has not verified timing, initial stance, coverage or rendered pose. A raw-only fallback preserves the evidence without mixing clocks or inventing an initial value.
- **Revisit when** labeled footage verifies the mapping and timing, another build exposes a different layout, or eye height and pose transitions can be calibrated. Then the gate and the candidate wording can be narrowed or removed.

## 2026-12-10 — Treat stance discontinuities, ambiguity and death as explicit unknowns

- **Decision.** Decode stance only on build `10050079`. A conflicting same-tick value, a known-length extension that is not an observed layout, and an assessable snapshot-coverage gap become an explicit `null` unknown boundary, not an overwrite or a hold. Native names require a unique direct roster-owner vote (no tie, duplicate or fallback); Custom keeps raw candidates by handle. Timed exposure additionally requires distinct monotonic prep and action anchors, a clear prep-to-full-action reset and per-transition bracketing. Aim contact labels require a detected contact or the supported kill fallback, use millisecond-normalised bounds, and reject `clockValidated: false`. A candidate is shown as `candidate`, marked `held` when inferred, and stops at death. Annotation stance is a separate optional source that is never interpolated.
- **Why.** The review reproduced silent holds across unsupported records, guessed names from loose handle votes, a gate that could pass with one phase or duplicate anchors, feed-only contact labels, and a Live join at an estimated time. These would present unsupported state as if it were observed.
- **Revisit when** more labeled rounds establish coverage and layouts, or a deterministic owner field replaces the last-8-byte vote.

## 2026-12-09 — Preserve the shot when choosing an orbit center

- **Decision.** Set the manual orbit center from a visible reference surface without changing the current shot. In Custom, a manual pivot turns off operator follow; re-enabling follow returns control to the operator track. Recap labels are packed on screen with event participants first and team codes alongside color.
- **Why.** A double-click selects the point for the next orbit, and should not interrupt inspection by reframing. Moving labels in screen space leaves the recorded poses untouched. See the [camera and label check](reviews/review-5.md#camera-and-label-follow-up).
- **Revisit when** dense or cross-floor scenes show ambiguous label placement or reference hits, or feedback calls for keeping follow active during manual orbit.

## 2026-12-09 — Keep the selected decode scope and exact elapsed moment

- **Decision.** The latest verified decode snapshot supplies Decode Maps readiness. Opening ready files reuses only that snapshot’s parsed files; the browser keeps its decode only when the latest scope and file revisions match. An exact review link binds its target file revision without narrowing a multi-file selection. A shared cursor belongs to the active decoded round; an encounter seeds from it only inside the clip window and publishes only on seek or playback. Custom 3D stays on raw ticks.
- **Why.** Identical filenames and round numbers recur across saved matches. Separate browser and service snapshots, or clamping a round time to an encounter, can make an unchanged-looking link show the wrong evidence. See [the Match Review walkthrough](MATCH_REVIEW.md#match-context-and-views).
- **Revisit when** the service can serve independent review snapshots per tab, or raw Custom ticks have a validated conversion to round-elapsed time.

## 2026-12-09 — Compare time to align by saved match

- **Decision.** [Aim Compare](AIM_REVIEW.md#compare-time-to-align) uses a common saved-match axis and defaults to matches shared by all selected players. An explicit all-histories mode shows unmatched games. Keep missing readings as gaps, label small samples, and report measured duel counts. Label full-history medians and intervals separately from the shared-match chart.
- **Why.** Matching by ID controls the saved match, but not the rounds, opponents, side, or distance of each measured duel. In the [five-profile feasibility check](reviews/review-5.md#aim-comparison-feasibility-check), every candidate shared matches with the primary player, but the five-way overlap was empty. A common axis and an explicit cohort choice make that distinction visible.
- **Revisit when** the data can separate detected from fallback anchors and support a matched duel cohort, or the existing overview requests become too slow for several profiles. Until then, the metric describes recorded heading alignment after a stored anchor; it does not establish reaction time.

## 2026-12-08 — Separate "looking at contact" from "heading at elimination"; centre the silhouette head on the target

- **Decision.** Aim plots heading and pitch paired at contact or at the elimination anchor under `tierA/7`. Hollow markers show contact, filled markers show elimination, and a ring shows the kill-feed headshot flag. Each phase has independent coverage and bounds. The elimination pairing selects the latest yaw tick up to 100 ms before the anchor so it can use the victim's track before its death cutoff. Labels give the heading record layout and acknowledge that body-layout records can hold view rotation. The silhouette centres a one-head-width ellipse on the target at the enemy's estimated eye level and scales with the selected range. Unknown pitch uses a dashed, dimmed 3D ray. Held yaw uses its own orange dashed ray. The target paper defaults to **Both** when it has an elimination marker and at most 80 drawable fights. The match dartboard starts at **Both**.
- **2026-12-09 follow-up.** Keep the published elimination anchor distinct from the live-track cutoff so reciprocal kills cannot inherit a reading from the earlier death. Require both fighters' tracked positions at the anchor. Keep pitch evidence independent of held yaw in the HUD. The recap export leaves Y unavailable unless vertical degrees come from the same tick as X. Revisit the anchor position rule if replay evidence establishes paired positions beyond the current observed track spans.
- **Why.** A heading at outcome time adds context about how the fighter turned after contact. Shot, fire, hit and impact samples are unavailable, and the elimination time can trail the shot by about a second. The previous silhouette placed a fixed-size head above the target and highlighted an outer guide ring, which misregistered the head zone.
- **Revisit when** extraction carries the rotation field used, footage verifies camera agreement, or fire, hit, impact, stance or lean evidence becomes available. Revisit the 80-fight default based on reviewer feedback.

## 2026-12-08 — Align health with snapshot playback

**Decision.** Publish build `10050079` health updates with the matched snapshot tick or its equivalent on the existing playback timebase. Preserve the enclosing countdown separately. Use a numeric bar for supported HP and leave unknown intervals blank. The display withholds positive carried values after a supported elimination.

**Why.** This keeps HP attached to the same replay moment as positions, even on Custom rounds with incomplete clock calibration. A prefix value can be inherited from a previous round. A later update with no matched tick makes the preceding state uncertain until a timed update follows. See [the capture and timing evidence](research/AIM_PITCH_AND_HEALTH.md#player-health-property-confirmed-by-two-annotated-custom-rounds).

**Revisit when** held-out footage establishes phase-aware elapsed time for the sparse Custom files or a second build validates a different layout.

## 2026-12-08 — Use the integer player-state property for health research

**Decision.** Use `0xC9762625` with a unique prefix roster-profile join for player HP on build `10050079`. Use enclosing timer-group observations for snapshot linkage. Keep the earlier float property as a separate research candidate.

**Why.** The integer field reproduced all three Tachanka readings and the approximate Azami reading. The float tag missed every labeled fire update. A prefix reading can predate the round, and zero HP alone cannot place an elimination. See [the Custom capture evidence](research/AIM_PITCH_AND_HEALTH.md#player-health-property-confirmed-by-two-annotated-custom-rounds).

**Revisit when** another build changes the field, prefix identity or timing structure, or synchronized footage shows a mismatch between a matched update and the HUD. Keep feed-derived life state and observed HP independent.

## 2026-12-08 — Keep candidate health values in replay research

**Decision.** Treat `0x4171D3C3` as a candidate tail property. Continue using elimination evidence for the match viewer's life state.

**Why.** The signature and plausible floats are reproducible across saved matches. The current clock anchors never bracket the occurrences, and proximity to a pawn reference fails as a general ownership rule. See [the saved-match audit](research/AIM_PITCH_AND_HEALTH.md#health-candidate-exists-in-the-tail).

**Revisit when** a build-specific owner and time join reproduces labeled non-lethal HP changes and elimination on a held-out round.

## 2026-12-08 — Keep the encounter stage and scrubber in a fixed dock

- **Decision:** In the Aim encounter view, both standalone and embedded in Match Review **3D & aim**, the view controls, the stage and the scrubber form one dock. The dock is pinned under the app bar when the viewport is at least 700 × 700 px. Nothing that changes with the playhead sits above or inside it. Secondary information goes in panels below that can be shown or hidden independently, so two can be open at once. Panels that change with the playhead keep fixed heights.
- **Why:** Scrubbing moved the map and the scrubber. The placement panel above the scrubber collapsed whenever paired positions were missing, and the floor cards above the stage changed height. The user needs the map and the scrubber visible at all times.
- **Revisit if:** small screens need the dock pinned too (it would need a shorter stage), or a panel needs to sit beside the stage. In that case, extend focus view rather than adding a third layout.

## 2026-12-08 — Draw 2D maps with world +y up, like the Ubisoft blueprints

**Decision:** Every 2D world-coordinate view puts world +y at the top of the screen. That covers the native replay canvas, the Spatial view, the Coaching heatmap, the Team positioning footprint and heading arrows. Headings project as (cos h, −sin h). The 3D views and the Aim encounter map already used this orientation.

**Why:** Siege has no in-game compass, so "correct" means the orientation of the published Ubisoft floor sheets players know. All 10 registered transforms (`research/map3d/*.json`) map sheet-down (pixel v) to world −y. The old projections mapped world +y downward, so those views mirrored the plan vertically, including the blueprint image drawn through `sheetTransform`. The 3D views and the Aim encounter map did not mirror, so the views disagreed with each other. The 2026-12 heading-arrow fix had flipped the arrows to match the mirrored projection instead of fixing the projection.

**Revisit if:** A registered sheet is fitted with an unmirrored transform (det > 0), or players prefer a per-map rotation that matches another reference (for example the in-game tactical map). In that case, add an explicit per-map display rotation rather than flipping one view.

## 2026-12-06 — Keep uncalibrated Custom clocks out of playback

**Decision:** Recover structurally supported snapshots and expose their raw ticks in the local pose probe. When an extended countdown is positively recognized in a Custom replay, report native playback and Aim indexing as unavailable; keep feed review available.

**Why:** The three Lair controls use a 30-minute HUD countdown. The existing fitter assumes standard phase lengths and cannot safely align these Custom samples; one file can produce negative elapsed times. Feed, snapshot tick, and video time have different provenance.

**Revisit if:** A format-specific clock join can demonstrate nonnegative elapsed time and measured error on held-out HUD/video anchors across the Custom settings being supported. See [the controls](research/LAIR_MOVEMENT_CONTROL.md).

## 2026-12-06 — Visualize Custom evidence on raw ticks

**Decision:** Make [Custom 3D](CUSTOM_3D.md) a separate inspection view with a raw-tick scrubber, separate gadget candidates, and manual wall/hatch landmarks. Keep reported view state, observed poses, and static geometry separate.

**Why:** The captures support spatial inspection without a reliable HUD alignment or a verified destruction decoder. Using a separate view makes the evidence visible without feeding uncertain timing to Aim or coaching.

**Revisit if:** Independent captures establish HUD alignment, gadget class/ownership, and dynamic panel location/state. Promote each field only when its own evidence supports it.

## 2026-12-06 — Keep one current status and one capture checklist

**Decision:** [Status](STATUS.md) owns current priorities. The [Custom Match checklist](CUSTOM_MATCH_CAPTURE.md) owns requests to the player. Keep old plans available for context; put discoveries and negative results on the relevant research page.

**Why:** Implementation, archived aspirations, and evidence requests had become interleaved across root Markdown and `research/`. One current entry point makes it clear when a feature is implemented but still needs a real-world check.

**Revisit if:** The project moves to a tracked backlog or research index that can preserve verification, provenance and links as effectively.

## 2026-12-06 — Keep evidence sources and clock domains separate

**Decision:** Use saved `.rec` files, attached POV and manual annotations as separate sources. Keep elapsed round time, displayed countdown and position anchors distinct. Native validation is a coverage and consistency gate; it does not promote estimated contact, interpolated poses or static plans to observed POV.

**Why:** Countdown labels repeat, feed events can lag, and geometry and camera state can be missing. Mixing these signals makes a plausible reconstruction look more certain than the inputs support.

**Revisit if:** Independent captures verify additional fields, identities or residual bounds. Promote only the capability and build actually validated. See [coverage](RECORDING_COVERAGE.md) and [Aim API](AIM_API.md).

**Current release posture:** The archived roadmap proposed blocking native badges until independent captures were available. The current UI already exposes native tracks with coverage and consistency results; keep those explicitly scoped. Independent movement, camera and clock accuracy remain open even when a round passes the decoder gate.

## 2026-12-06 — Start wall research with a matched control

**Decision:** Treat blueprint walls and props as static reference. Compare a no-action wall run with a single opening, then repeat on a different panel. If only final state is validated, display it at round end only.

**Why:** The [binary probe](WALL_STATE_RESEARCH.md) found changing non-pawn families on two maps. It did not establish wall identity, state or timing.

**Revisit if:** The candidate follows the changed panel on the repeat, stays quiet on unchanged references, and matches the independent replay footage. Timestamp claims require their own check.

## 2026-12-07 - Make review links explicit and live-source states truthful

**Decision:** The review hash carries match, round, player, exact `.rec` file, workspace, map view, stable feed `event_index`, and either elapsed seconds `t` or a separate Custom raw `tick`. Live Review opens that exact file and event. The live watcher reports a displayed round whose match/file was removed or whose file changed after it was read as a distinct source state; it is not shown as "waiting". The library filter treats missing map/mode/roster as unknown, never inferred from folder names.

**Why:** Array positions and “the newest file” are not stable evidence links. A stale or removed save can otherwise look like an ordinary wait, and filling an unknown map or roster from a name would fabricate match context. Separating `t` from Custom ticks keeps two timebases from being silently converted.

**Revisit if:** Native match identity can prove two folders are the same match without false merges, or every route view gains a stable identity that makes some fields redundant. Keep the source-state distinction even if the UI wording changes.

## 2026-12-07 - Keep the two reply windows and untimed results separate

**Decision:** Name the Coaching kill-feed rule as `5.0 s` and the Aim duel rule as `3.0 s` wherever a reply is shown. A 3-5 s reply is a Coaching trade and not an Aim trade. Feed results without a verified round time stay counted in feed order and never receive an elapsed time or enter a timed window. Practice cues store the exact match, round, source event or verified time, player, map, site and side, and compare only with decoded rounds the current match actually has.

**Why:** The two pipelines use different reconciliation windows. Mixing them would turn a valid Coaching trade into a false Aim claim, and assigning a time to an untimed feed result would fabricate an event placement. Cue comparison also has to distinguish "not loaded" from "not compatible".

**Revisit if:** Aim and Coaching share one verified timing source for a build, or the app can load and compare many saved matches with identity-safe match keys and measured coverage.

## 2026-12-07 - Bind live links to the file revision and preview the exported camera

**Decision:** A Live Review link adds the server's opaque revision for the exact replay file, and decode rejects a mismatch. A changed or removed source disables its links instead of opening whichever file now occupies the name. The link omits a seek time for an untimed feed moment. An internally generated review hash is marked as already opened so it does not trigger a second all-file decode, and a round-only link keeps the current file selection. Team Recap preview and export use one cinematic frame builder with separate highlight and selected-reel cursors. Aim index metadata fills the library only while its fingerprint is fresh, and the validated filter requires a validated status.

**Why:** A file name is not a stable identity across saves, a feed countdown is not an elapsed time, and previewing a different camera from the recorded reel makes the exported result unverifiable. Reusing a single frame builder and cursor rules keeps "what I saw" and "what was downloaded" aligned. Reusing an old Aim header after a file change would mislabel the current recording.

**Revisit if:** Native match identity can replace the file stamp/revision, or the encoder and preview share a rendered video pipeline that removes the canvas/camera duplication entirely.

## 2026-12-08 - Show life state and same-anchor aim, never invented health

**Decision:** When a saved replay lacks health or damage, the Aim theater shows the affected fighter's life state, last observed sample and next sample where present, and labels the gap. It does not substitute `alive=100` / `dead=0` or estimate HP. The target-paper overview plots only finite left/right and high/low offsets from the same observed contact-time yaw tick, keeps detected contacts and fallback anchors separately labeled, and reports coverage and plot bounds instead of pinning out-of-range points.

**Why:** Death times and track endpoints are observed evidence; health is not. Two separately sampled axes or two source instants can look like one measured point when mixed, and an edge-pinned marker implies data at the bound that was never measured.

**Revisit if:** A health, damage or hit-location field passes independent labeled validation, or the engine can provide a single calibrated two-axis sample for enough fights to change the plot's coverage story. Keep the source-instant and coverage labels even if the visual changes.

## 2026-12-08 - Use registered floor bands over decoded z clusters

**Decision:** When registered map3d geometry exists, the coaching endpoint derives floors and the preparation footprint from its audited z bands. The decoded clusters remain only a fallback. `cluster_floors` no longer caps z at 20 m, shifts its valley windows with elevated data, and labels an elevated lowest band `B` rather than `Outside`. `EXTRACTOR` is bumped to `native_tracks/11` so older cached payloads are not served; existing cache files are left on disk.

**2026-12-08 follow-up:** Heatmap alignment requires the API's actual registration slug and a loaded sheet. A floor-band gap is insufficient evidence for a negative entry verdict. The decoded fallback now keeps exact observed endpoints and ignores sparse detached low tails when locating valleys (`native_tracks/12`). Revisit the fallback if labeled captures show it misclassifying supported exterior or basement clusters.

**Why:** Lair observes players at roughly 27-41 m. The 20 m ceiling emptied the histogram, collapsed every sample into one `Roof` band, and let a single preparation footprint tag stand in for several floors. Coaching Follow then showed the wrong floor even when the replay map was registered.

**Revisit if:** A registered plan is absent or demonstrably worse than decoded clusters for a map, or cache invalidation can be tied to a finer per-field version without re-decoding all native tracks.

## 2026-12-08 - Keep the coaching route compatible and make its primary view full width

> Superseded the same day by [Merge the two coaching workspaces into one full-width Coaching view](#2026-12-08---merge-the-two-coaching-workspaces-into-one-full-width-coaching-view); the route-compatibility part still holds.

**Decision:** Add **Deterministic Coaching** as a primary review workspace with slug deterministic, stacking the native map and the full-width coaching panel while sharing the native playhead, round and player. Keep the existing workspace=coaching slug and compact **Player coaching** layout unchanged. The heatmap keeps one bounded group transform for the registered sheet and cells, with visible Zoom out/Zoom in/Fit controls, keyboard and pointer panning, and page-owned vertical touch scrolling; floor, map or round changes reset the view.

**Why:** The deterministic panel was laid out as a narrow side column (about 461 px at 1280) even though its findings and heatmap are the primary review surface. Re-slugging the existing coaching link would break saved and Live links, and a second transform for the sheet would let the image and cells drift apart. A bounded view also prevents a zoomed floor plan from taking over a 390 px page.

**Revisit if:** The two coaching workspaces prove redundant and a single layout can serve both without narrowing the panel, or the route contract gains a versioned migration that makes the old slug removable.

## 2026-12-08 - Merge the two coaching workspaces into one full-width Coaching view

**Decision:** Collapse **Deterministic Coaching** and **Player coaching** into a single workspace named **Coaching** that always uses the stacked full-width layout: the native map spans the middle and the coaching panel sits below it as Findings, Rounds, Spacing, Heatmap and Picks tabs. Both `workspace=coaching` and `workspace=deterministic` open it, and the legacy slug stays accepted by the parser; new links emit `workspace=coaching`.

**Why:** Two buttons opened the same `NativeReplay` and `NativeCoaching` components. The compact side-column layout made the map small even though the findings and heatmap are the primary review surface, and the user asked for the map in the middle with the panel in tabs below it. A single full-width layout removes the duplicate entry without changing the shared coaching API or seek/focus behavior.

**Revisit if:** A genuinely different coaching layout is needed for a different task (for example a map-first comparison mode), or the route contract gains a versioned migration that lets the legacy `deterministic` slug be dropped.

## 2026-12-08 - Ease one persistent Recap camera instead of framing each frame

- **Choice:** The interactive Team Recap camera keeps its framing (who it follows) across seek, pause, highlight gaps and unlocated events, and eases with a critically damped spring. Only Map overview and Reset camera return to the full map. Automatic framing stops at 22 m view height. **Superseded (2026-12-13):** the easing is now `camera-controls`; see [the camera-controls decision](#2026-12-13--drive-the-team-recap-camera-with-camera-controls).
- **Rationale:** Stateless framing sent every eventless frame to the full map and every located event to an 11 m close-up, which users experienced as repeated zoom-out/zoom-in and over-zoom. Following decoded poses keeps the camera on the action without inventing positions.
- **Would change if:** Reviewers prefer the camera to re-center on the whole team during round playback, or the minimum frame hides context on small maps.

## 2026-12-10 - Use one shared Aim humanoid for every 3D player body

- **Choice:** Standalone Aim, embedded Match Review, interactive and cinematic Team Recap (including the recorded export), and Custom 3D render one shared segmented humanoid built from the existing Aim suit, armour and trim geometry. Standing keeps the Aim placement; crouched bends hips and knees and lowers the waist; prone lies horizontal from the same grounded origin. Poses are deterministic functions of the gated stance.
- **Rationale:** The capsule markers and the separate cinematic rig represented players differently for the same recorded evidence. Splitting the existing design at the joints it already implied gives recognizable bodies without a new art pipeline, keeps team colour and stance evidence aligned across surfaces, and avoids whole-rig squash.
- **Would change if:** The articulated mesh costs too much on dense rounds, or labeled footage shows the crouch/prone proportions are misleading enough to need a different shared model.

## 2026-12-10 - Draw interactive player bodies on a camera overlay layer

- **Choice:** Custom 3D and interactive Team Recap keep the map on camera layer 0, draw the player bodies and their cues on layer 1, render the base pass, clear only the depth buffer, then render the overlay pass. Lights are enabled on both layers; the Color scene background is detached for the second pass and renderer/camera state is restored. Cinematic Team Recap and its recorded export stay one normal depth-tested pass, and the Aim Theater selection proxy follows the posed bounds.
- **Rationale:** The previous map-through figures used `depthTest: false`, which preserved over-map visibility but let the shared body's own limbs draw through the chest and each other. A depth-only clear keeps the earlier visibility while giving the articulated mesh correct internal occlusion. Keeping the map on layer 0 leaves pointer and pivot raycasts unchanged, and a single cinematic pass preserves exported occlusion against walls.
- **Would change if:** A platform cannot clear depth between passes reliably, the two-pass render doubles cost on dense rounds, or reviewers prefer players occluded by map geometry in interactive views.

## 2026-12-13 - Use possible rappels as a secondary fit signal for Kafe

- **Choice.** Add a Kafe-only bonus for candidate attacker climbs outside the assigned blueprint footprint, keeping the existing fitted-status thresholds.
- **Rationale.** The [reported Kafe R4 rappel](research/MAP3D.md#2026-12-13--kafe-rappel-alignment) exposes an exterior error the prep containment score missed. Similar movement on indoor ladders makes the signal unsuitable as a general rule.
- **Would change if.** Held-out Kafe matches or synchronized footage disagree with the new placement, or a decoded movement flag distinguishes rappels from indoor climbs reliably enough to use on more maps.

## 2026-12-11 - Installed builds write under LOCALAPPDATA and keep development in out/

- **Choice.** `app_paths.py` keeps every current source-checkout default (`out/`, `out/aim.sqlite`, `research/map3d` publishing, repo parser and `ui/dist`) and switches to bundled resources plus `%LOCALAPPDATA%\SiegeReplayLab` only when `sys.frozen` is set. `SRL_DATA_DIR` overrides the writable root for tests and portable runs. `config.json` holds `replay_root`, resolved after `--root` and `R6_REPLAY_ROOT`. Map auto-build is disabled in frozen builds because it spawns `sys.executable` build scripts that the bundle does not contain; bundled geometry is still read. The header uses a confirming **Quit** button that calls the token-guarded shutdown route instead of adding a tray icon.
- **Rationale.** A non-technical install cannot write next to a Program Files executable, and a per-user installer should not ship a Python source tree. Keeping the dev paths unchanged avoids invalidating existing caches and research artifacts. A Quit button inside the already-open page needs no new OS integration and works with the same session-token boundary planned for updates and shutdown.
- **Revisit when** the installed app needs writable map publishing, the bundle can ship a build runner, or a tray/autostart experience is requested; also revisit if `LOCALAPPDATA` is unavailable on a supported Windows configuration.

## 2026-12-11 - Update from GitHub Releases with a server-side, token-guarded install

- **Choice.** The app checks the public repository's latest GitHub Release with a plain HTTPS GET and caches the answer for six hours. A release is installable only when it contains the exact `SiegeReplayLab-Setup-<version>.exe` and `SHA256SUMS.txt` asset names. `POST /api/app/update/install` is token-guarded, takes no client-supplied URL or path, downloads into the user data folder under a 500 MB cap, verifies SHA-256 against the release's checksum file, then launches the installer detached with `/SILENT /SUPPRESSMSGBOXES /NORESTART /CLOSEAPPLICATIONS /SRLRELAUNCH=1` and shuts the server down. A `-dev` build is not offered updates unless `SRL_UPDATE_FORCE_CHECK=1`, and cannot install unless `SRL_UPDATE_ALLOW_DEV_INSTALL=1`. `SRL_UPDATE_FEED` provides an offline feed override for tests.
- **Rationale.** GitHub Releases needs no separate update server and keeps the public build free. Fetching and verifying on the server means the page never chooses what executable runs, the session-token and Host/Origin guard cover the install mutation, and the checksum catches a truncated download or wrong file. Caching avoids hitting the unauthenticated GitHub API on every launch.
- **Revisit when.** The installer is code-signed and the publisher can be pinned, GitHub rate limits or a private/other host becomes a problem, or a delta/background update is wanted. Updating the feed contract to a different asset naming scheme would also change this decision.

## 2026-12-11 - Require a loopback Host on every request and frame-deny the app

- **Choice.** The HTTP layer rejects any request whose Host is not 127.0.0.1, localhost or [::1] (any port) with a 421 JSON host_rejected response and closes the connection, before API, shell, static or asset routing. Token-guarded mutations keep the stricter exact-port Host and exact-Origin checks. HTML responses add X-Frame-Options: DENY and Content-Security-Policy: frame-ancestors 'none', token-bearing HTML uses Cache-Control: no-store, and Access-Control-Allow-Origin is emitted only for /api.
- **Rationale.** The previous Host check ran only on token-guarded POSTs, so a DNS-rebinding page could read /api responses and the token-bearing shell with any Host. Allowing any loopback port keeps the Vite proxy (whose Host stays 127.0.0.1:5173) and the production same-origin server working without a rebuild-time port list.
- **Revisit if.** The app gains a non-loopback deployment mode, a supported reverse proxy needs a configurable Host, or a browser feature requires embedding the UI in another page.

## 2026-12-11 - Let Inno Setup wait for the app mutex instead of using AppMutex

- **Choice.** Remove the AppMutex directive and check CheckForMutexes('SiegeReplayLabMutex') from InitializeSetup/InitializeUninstall. A silent /SRLRELAUNCH=1 update polls every 250 ms for up to 60 s and aborts with a log message only if the mutex never disappears; interactive setup and uninstall show a Retry/Cancel prompt. The app closes the mutex once on its shutdown path (including the updater's shutdown route).
- **Rationale.** The app launches Setup and then shuts itself down about a second later. Inno's built-in AppMutex prompt runs at startup, and with /SILENT /SUPPRESSMSGBOXES it defaults to cancel, so the upgrade could abort while the old app was still exiting. Waiting for the mutex makes the handoff explicit; closing it deterministically before process exit lets the installer proceed.
- **Revisit if.** Inno Setup changes the silent-message default, the app can guarantee the mutex is gone before launching Setup, or a different single-instance mechanism replaces the named mutex.
## 2026-12-12 - Rebuild the shareable reel around one evidence-chosen camera and a speed ramp

- **Choice.** The Team Recap reel is planned once (`ReelPlan`) and shared by preview and export. Each 6.4 s chapter uses one camera: killer POV when both fighters are on the same floor, every 5 Hz interval whose open span meets the shot has a finite yaw on both ends (only an exact sample uses its own yaw), the viewpoint is alive, and the raw yaw over those intervals never exceeds 240 deg/s; else victim POV under the same test (covering only up to the elimination, then frozen); else an orbit framed on a recorded actor/victim point. Replay rate is 1.0x on approach, eases to 0.35x from 1.5 s before the event, freezes on the event for 0.35 s, and returns to 1.0x for at least 1.5 s of post-roll. The subject floor is solid from frame 0, other floors are hidden, and cross-floor eliminations keep both with the non-subject at <=0.1 alpha and a `1F -> 2F` HUD label. The default selection is six moments plus a 0.8 s title card and 1.2 s outro; the reel pass is brighter (scene mean >=90/255) and the bitrate floor is 1.5 Mbps.
- **Rationale.** The old reel replayed the same 2.4 s three times, stopped POV before the kill, cut 17 times in 72 s, hid the kill behind unfaded floors, and rendered a dark single pass. One camera per chapter removes intra-chapter cuts, the speed ramp keeps the kill visible without a whip, and floor isolation makes bodies readable on multi-floor maps. A fixed selection keeps the shareable file under a minute while the operator can still include every moment.
- **Would change if.** Saved footage shows the 240 deg/s ceiling rejects usable POV, the 0.35x/freeze pacing feels too slow on real reels, or reviewers prefer all moments by default over a six-moment cap.

## 2026-12-12 - Label slow vertical descents as an inferred rappel, never as an inverted pose

- **Choice.** A recorded run of at least 1.5 s with horizontal speed <=0.3 m/s and either z >= floor base + 1.8 m or >=0.5 m of vertical travel (and within 1.0 m of a wall when geometry exists) is labelled **Rappelling (inferred)**. Team Recap, the reel and Aim telemetry draw the body upright at the recorded position with a rope cue; the label may follow the run by up to one 1.5 s decoding gap.
- **Rationale.** The Kafe R2 death (`c25e0ad46ef73e60`, `noSleep_rb6`, t=124.182) records a near-stationary 0.97 m descent 2.5-3.5 m above the 3F base. The decoder exposes no rappel or inverted-pawn flag, so an upright inferred pose plus an explicit label is honest; claiming upside-down would fabricate orientation.
- **Would change if.** The native stream exposes a rappel/inverted pawn flag or labelled footage shows the inferred upright pose misrepresents the body. Then replace the heuristic with the decoded flag and record the evidence in [RAPPEL.md](research/RAPPEL.md).

## 2026-12-12 - Name the follow-view fallback instead of letting POV appear broken

- **Choice.** When **Your view**, **Enemy view** or **Chase** has no live pose or no recorded yaw at the clock, the camera keeps its above shot but the stage shows a banner naming the actor, the track gap or missing heading, and the first usable time; it returns to first person automatically when samples resume. Opening a follow view on a gap seeks to the first covered sample in the window. The camera buttons and the Enemy view action report recorded seconds out of the window.
- **Rationale.** `Theater3D` already switched to an above shot on a gap or unknown yaw without any on-stage explanation, so the user reported "Enemy view is broken" at the Chalet kill even though the kill moment itself was first-person. The fallback is correct; the silence was not.
- **Would change if.** The decoder can interpolate a trustworthy heading across a gap (it cannot today) or the above fallback is replaced by a different evidence-backed view.

## 2026-12-13 - Ship the recorded magazine counter as an inferred-owner signal, never a HUD reading

- **Choice.** Decode the per-weapon `0xDE96CA77` property record (and the matching ammo packet) into `native/1` rounds, Aim actor markers, Live death lines and one conservative `low_ammo_death` coaching finding. A decrement is a recorded shot; an upward jump is labelled a reload or pickup. Owner comes from unique prefix refs and is always tagged `prefix-ref inferred`; a weapon with no unique ref stays owner-unknown and its per-kill fields stay null. Timing uses the HP timer-group join first, else clock anchors, and every sample records which. The per-kill summary is derived only from timed samples; a kill without a timed killer weapon is reported unknown rather than guessed. The review-round-1 entry below supersedes the byte-order, timing and freshness details; `EXTRACTOR` is now `native_tracks/16`.
- **Rationale.** The saved corpus shows a real counter that drops with the killer's burst around 86% of owner-known kills, versus ~16–20% null controls, and the same evidence already ships for HP. Weapon identity, the exact field (magazine vs. chamber) and the owner join are not independently validated, and packets can aggregate a burst, so the product presents a recorded counter with an explicit inferred-owner note and never claims the HUD value or a per-bullet shot log.
- **Would change if.** An annotated Custom capture confirms the field name, magazine size, reload jump and owner join, or labelled footage disagrees with the counter at the kill. Then remove the inferred label for the validated parts, or replace the packet-gated decode with the corrected field.

## 2026-12-13 - Ammo review round 1: byte order, packet-timed kills and fresh counters

- **Choice.** Derive ammo transitions in source byte order, not projected-time order. A projected time that runs backwards keeps the value change but sets `timeUnknown` / `t: null`; it cannot manufacture a reload. A drop in a multi-field update whose running total is unchanged is a magazine/reserve transfer, not fire. Live and native ammo summaries share one packet-bracketed elimination time keyed by feed index; without one, ammo-at-death fields are null with `no packet-timed elimination`. Ammo-at-death requires a counter reading within 3 s with no intervening untimed or invalid sample. Only the observed `-20`/`-27` owner layouts join; conflicting players make the weapon unowned. Counters above 250 are unknown. The separate TLV-only packet fallback is removed. Reported counts are "the counter dropped by N" strictly before the kill; the probe's `[-3,+0.5]` window survives only as `correlation_drops` research. `EXTRACTOR` is `native_tracks/16`.
- **Rationale.** Every confirmed review finding changes what the number means. Mixed timing bases produced 153 adjacent inversions (154 including the respawn round) and a fake `+2` reload on 21:37 R01. Live used the HUD countdown while native used a packet or extrapolated time, so the same feed index could differ by about 2 s (killer counter 6 vs 16 in the reported case). Reusing an arbitrarily old sample or a post-death drop overstates what the counter supports, and a multi-field reserve move is not a burst. Unknown stays unknown: absence of a reload jump is not evidence that no reload happened.
- **Would change if.** An annotated two-player capture (three single shots versus a ten-round burst, then reloads) establishes the field semantics and owner join, or a future build exposes a stable field name and packet timing that remove the byte-order/heuristic steps.

## 2026-12-13 - Ammo review round 2: conservative state, coverage and live publication

- **Choice.** Exclude a transfer reading from magazine coaching and from "N left at death" until a later non-transfer reading; show `reload in progress (counter moved to reserve)` instead. Reset the delta baseline after an invalid or untimed reading, and count a drop in the 3 s window only when its previous reading (`fromT`) is also inside it. A killer reload is `false` only when timed readings cover the whole 5 s window (a reading within 1 s of the end and no gap over 2 s); otherwise unknown. Any supported owner offset that implicates more than one roster player makes the weapon unowned. Elapsed times outside `[0, 285]` (225 s prep + action, plus the 45 s defuse phase and 15 s margin), and group-timed records not wholly inside `[group start, group end)`, are untimed. Live Review publishes the verified feed immediately and retries ammo enrichment from the cached parse with `ammoState: pending`; a transient stream error is pending, not a final no-ammo round. Aim renders an actor with no recorded counter as **counter unknown** instead of omitting it. `EXTRACTOR` is `native_tracks/17`.
- **Rationale.** Round-2 review reproduced a reserve transfer (`27 -> 1` at 105.384 s, death 105.864 s) coached as "died with 1 round left", an 18-round drop chained across an invalid reading, and a "not reloaded" claim from a sample 13 s after the kill. Each would misstate what the replay recorded. The live path also discarded a verified feed when ammo exceeded its budget, so a slow decode hid the whole round. The conservative rules keep the observation, publish the feed, and leave the unknown visible.
- **Would change if.** An annotated capture shows that a transfer reading is a real magazine value on this build, or that the delta/gap and coverage rules suppress evidence the field actually supports. A field name and stable timing would also remove the heuristic reload-coverage rule.
