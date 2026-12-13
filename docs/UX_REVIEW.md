# Replay workbench UX audit

Heuristic review of the existing app, using the decoded-round and encounter screens. These are product judgments, not user-study scores.

## Visual system (2026-12-12)

The review surfaces use one flat system. Tokens live in `ui/src/styles.css :root`; light mode overrides the palette and the accent contrast token. The aim was not a full rewrite: the token pass normalised the font-size, radius and shadow declarations across `ui/src/**/*.css`, and the visible review components were rebuilt around the tokens below.

| Role | Tokens |
| --- | --- |
| Spacing | `--space-1..6` = 4 / 8 / 12 / 16 / 24 / 32 px |
| Type | `--text-xs..2xl` = 12 / 13 / 14 / 16 / 20 / 24 px; UI font for labels, monospace (`--mono`) only for clocks, times, floors, scores and coordinates |
| Radius | `--radius-sm` 6 px, `--radius-md` 10 px, circles 50% |
| Surfaces | `--surface` flat page/panel, `--surface-raised` for controls, 1 px `--border`, no decorative shadow |
| Colour | `--accent` for primary/selected, `--accent-contrast` for ink on accent, `--danger`, `--ok`, `--text`, `--text-muted` |

Rules:

- One app bar (45 px) carries brand, mode tabs and an overflow menu; the review header owns match identity and review controls. The app bar stays visible and the review header sticks below it.
- Primary controls are 32–36 px tall. **Review as** and **Floor** always show the selected value; the floor's selected band is a filled accent segment, and the site chip/player floor are a muted caption.
- One raised surface, one accent. Buttons are solid; no gradients, glass blur or heavy shadows on surfaces. Data marks (team trail dashes, gap/held hatches, map-scene backgrounds) keep their encoding and are the only remaining gradients.
- Every workspace has one **Evidence & limits** disclosure in the rail. Repeated method text is a **Method note** disclosure or a short caption with the full wording in its tooltip; no caveat was deleted.
- Rail section titles are one line; the roster's duplicate eyebrow is gone. The Native legend starts collapsed. Unicode glyph icons were replaced with `Icons.tsx` SVGs or plain words.

Verification and numbers: `node ui/scripts/review-style-audit.cjs --base http://127.0.0.1:8822 --out out/phaseC/iter-2` uses headless Edge (1440×900 plus a 390×844 pass), screenshots every workspace and counts the visible DOM's computed styles. Before → after on Replay: 17 → 6 distinct font sizes, 4 → 2 families, 14 → 4 radii (0/6/10/50%), 6 → 0 shadows, 1 → 0 backdrop filters, 89 → 80 px review header, 137 px combined chrome and a 151 px Replay stage; the 3D & Aim stage top is 157 px. On the phone the document no longer overflows (1066 → 390 px) and the app bar is 45 px. See [current status](STATUS.md) for the test counts and [the decision](DECISIONS.md#2026-12-12--one-flat-visual-system-for-review-surfaces).

| Criterion | Finding | Change or next check |
| --- | --- | --- |
| First useful action | Match analysis and team metrics pushed round playback below the fold. | Default to Replay with timeline and floor plan; move match-level work into Analysis. |
| Visual hierarchy | A floor-plan-shaped placeholder occupied the position of the most valuable visual. | Make official map references the dominant visual, even when tracks are absent. |
| Task flow | Opening a cited fight could require scrolling past multiple unrelated panels. | Switch back to Replay and focus the timeline when jumping from analysis or notes. |
| Recognition over recall | Bomb-site names had no visual context. | Display site, map identity and Ubisoft blueprint sheets together; keep source attribution visible. |
| Progressive disclosure | Import details, citations, and notebook controls competed with replay navigation. | Separate Replay, Analysis, and Notes & evidence; keep selected round and cue across views. |
| User control | Floor selector was unusable without decoded movement. | Add independent sheet selection, fit/zoom, and full-size opening for the reference plan. |
| Trust | Grid paths could be mistaken for paths registered on a real map. | Native is the single 2D map; the Plan control labels registered, sheet or off, and the rail keeps source credit and calibration separate. |
| Error recovery | Missing assets and unknown map IDs could look like a dead end. | Show install and official download paths, and distinguish inferred map identity. |
| Keyboard and screen readers | More panels required more tab stops; activating a source link did not move focus to the evidence. | Use native buttons and labelled controls and focus the evidence on cross-view jumps. Verify keyboard navigation and focus order in-browser. |
| Responsive readability | Dense data appeared before round evidence; a zoomed plan needs a contained viewport. | Map and event panels stack on narrow screens; keep plan scrolling inside its viewer. |
| Feedback and latency | Match loading is explicit; map assets can fail independently. | Keep replay functional without maps; load only the active sheet, and show fallback if missing. |
| Remaining UX work | Team analytics lack deeper comparison graphics, and synchronized POV has not been validated against real footage. | Test with a player reviewing one loss and one win; measure time to first useful finding, keyboard completion and mobile legibility before tuning visuals further. |

## Replay analysis usability rules

- **Explain the picture where it appears.** Put units on axes, name lines and markers in a nearby legend, and state in one sentence what a player can learn from the chart. Use labels or shapes alongside color; don't make a tooltip the only explanation.
- **Explain gaps at the playhead.** Name the missing input and the affected participant. Keep recorded events separate from sampled positions and headings, and show the coverage and denominator behind any aggregate. Missing samples are neither zeroes nor evidence that a player disappeared in the game.
- **Keep the player's place.** Changing a filter should not scroll the page or move its controls. Selecting a replay event sets the playhead; playback starts there. Keep the camera steady through short tracking gaps rather than repeatedly reframing.
- **Give browsing and analysis separate surfaces.** Put match discovery next to the active filters, keep its selection explicit, and organize analysis around the questions a player is trying to answer. Keep provenance available, with a short summary and meaningful details on demand.
- **Name the action, not the evidence blob.** Use short, consistent actions for opening a moment or round. Keep finding text, evidence labels, and share controls distinct. Verify that long names and narrow viewports still leave a readable action and a clear focus order.

## 2026-12-12 phase A — review information architecture

The user reported that Replay > Blueprint/Tracks had no value over Native, everything under 3D & Aim scrolled too far, Team analysis showed nothing in the roster, Review-as and Floor were hard to see, and a saved match opened with only R6. The overhaul answers each directly:

- **Sticky two-row header.** Match · map · time · score, all inventory round tabs, plant chip, Review-as, floor control and workspace tabs stay visible. Measured 89 px at 1440×900; it remains at `top: 0` after scrolling 2000 px. At 390 px it wraps to a 200 px multi-row form.
- **Round tabs from files.** Six tabs render from `match.files` even when one file was linked; an undecoded tab decodes on demand and a pinned `file=` link switches to the match scope. The R6-only repro now shows R1–R6 and moves between them.
- **Review-as** is a labelled, always-visible player switch with operator icons and team grouping; it is the single `player=` value for every workspace.
- **Floor** shows Follow and every band, the round's `Site:` chip, and the player's current floor. `F` cycles from anywhere. The floor came from the rail into the header because it is a primary, often-changed control.
- **Rail over scrolling.** Replay, Coaching, Team Recap and Team analysis put secondary panels in a 320 px collapsible rail (40 px strip, persisted; drawer at ≤900 px). 3D & Aim moves the encounter selector, stage controls and every below-stage panel into that rail; the stage starts 204 px from the top and its transport is visible without scrolling.
- **One 2D map.** Blueprint and Tracks are removed as views. Plan mode, sheet catalogue, source credit, calibration, annotations and imported encounters remain in rail disclosures.

Measured: header 89 px; 3D & Aim stage top 204 px at 1440×900; document heights Replay 3292, Team Recap 1122, Coaching 1400, Team analysis 906, 3D & Aim 1053 (Kanal R1). Page errors: none (one transient console 404 in an early run; a repeat produced none). The requested saved match `9dd756bb7b9bef72` had a stale Aim index after the data copy, so its 3D & Aim surface showed the honest **needs an Aim index update** reason; the active stage measurement used current match `f5c36e8056ba3265`.

## December 8 baseline — issues to verify after fixes

The team inspected the `0e95066` local build at desktop and phone widths using saved Lair match `5a6ff235289aeb6e`. These are baseline findings, not post-fix results.

- **Aim encounter 4053:** The nearby team kill was labeled as an ordinary elimination. The position, heading and pitch strips did not explain which player was missing data at the cursor. Echotbh's last decoded position was 1.46 s before the elimination; the feed names the killer but the pose gap prevents reconstructing the shot. Check that the event, pose gap and unknown cause read clearly without hovering.
- **Aim analysis:** Distance categories were ordered by count, and known map names appeared as “Unlisted map.” Time filters changed the layout, and browsing matches scrolled away from the analysis. Check that tabs and filters keep their place, and that projected alignment has clear direction, units and sample counts.
- **Live Review:** Turning Point actions wrapped to four lines beside score-change chips; cue rows used long bordered links and default bullets; the primary action touched the match ID. Check stable action placement, wrapping, and button/link treatment at 390 px and desktop widths.
- **Match Review:** Lair R4's Coaching Follow showed only Roof even though the registered replay showed 2F. The unlabeled squares were prep footprint cells, not rooms. Spacing lacked drag and a series legend; Heatmap lacked plan context. Check registered floor selection, a readable grid fallback, scrubber keyboard/pointer behavior and a legend that explains empty cells.
- **Team Recap:** On the saved Lair round, chapter controls overlapped the event list. Selecting an event at HUD 0:46 and playing jumped to the first highlight at HUD 2:08. See the follow-ups below for layout, selection-to-play continuity, and the separate **Show moment** repro.
- **Decode Maps:** Text and date inputs measured 21 px versus 36 px selects, offsetting the labels. Check shared control heights and focus order as the row wraps.

## December 8 follow-up — Aim

- **Verified in Edge:** At 320 px, arrow and End keys activate the analysis tabs, Browse fits, and Escape returns focus to the trigger. Back/Forward restores player selection, and a simulated filter-request failure leaves Browse disabled with a clear explanation that the visible results are from the previous selection.
- **Verified on saved Lair 4053:** The event names ECHOTBH’s team kill of LUCK1_0AT. At desktop width, both fighters’ Position, Heading and Pitch lanes are visible, and the elimination cutoff uses the lane’s time scale. The feed establishes the later elimination of `noSleep_rb6`; ECHOTBH’s position gap still prevents paired reconstruction at that event.
- **Independent recheck fixes:** Reuse previous results only for the same requested player identity, even when different profiles share a display name. The breakdown selector uses ordinary pressed buttons. Missing-position notes distinguish confirmed observations from other rows. A follow-up Edge check confirmed the scrubber and evidence lanes share the same left and right time coordinates on Lair 4053.
- **Automated:** The [Aim API](AIM_API.md) keeps the chart’s paired sample time, angle and context separate from the elimination anchor. Older indexes leave unavailable paired metadata empty. Source and chart counts are separate, and resampled/unknown rows cannot become observed jump targets. Edge used the rebuilt frontend against the running local service; the new paired API context was checked in Python, not by re-indexing the saved library.

## December 8 follow-up — saved replay workflows

- **Live Review and Decode Maps:** Edge verified no page overflow on Live and 36 px search/date controls in Decode at 1440 and 390 px. Live was checked against the existing saved inventory; no fresh round save was tested.
- **Coaching:** With the rebuilt backend, saved Lair R4 defaulted to the registered 2F heatmap and served its sheet. Pointer drag and the range input’s arrow key both moved the Spacing playhead at 390 px. These checks establish UI behavior and plan selection, not room labels or independent geometry validation.
- **Team Recap:** On saved Calypso R4, export chapters and feed events occupied separate regions, and highlights played and paused at 1440 and 390 px with no uncaught browser exceptions. The worker separately verified starting from a mid-feed selection. No new clip export or pixel-by-pixel comparison was checked.
- **Regression review follow-up:** Starting highlights after another playback mode now uses the current moment; a paused highlight pass retains its cursor. Camera holds use highlight playback time and clear on pause or selection. Coaching and Live cues share registered floor bands, and out-of-band heatmap samples remain visible on their own grid. The Coaching endpoint gap fixture and validation disclosure tests cover retained samples and failed checks without measurements. Spacing permits vertical touch scrolling; a fresh touch-device check is pending.
- **Correctness review follow-up:** A synthetic Oregon-style gap (5.6–9 m) suppresses a negative entry verdict even with a continuously tracked attacker and a known footprint. Synthetic Lair-like clusters retain the elevated floors after adding a stray low pose, and a 1 mm span retains both endpoints; neither fixture labels actual rooms. On a fresh local backend, Edge checked saved Lair R4's registered 2F heatmap and its grid fallback with the image request blocked. Saved Calypso R4 exercised full round → highlights, preview → highlights, highlight pause/resume, and chapter edits while previewing and paused at 790 px. Pausing or editing the preview clears the old cinematic label. Changing the usable chapter sequence resets preview to its first chapter; a bare playhead inside a highlight lead-in keeps its elapsed position.

## December 8 follow-up — Deterministic Coaching layout

_Pre-merge observations: these checks predate merging the two coaching workspaces into one **Coaching** view (see the merge follow-up below)._

- **Saved Lair R4:** The rebuilt frontend selected Deterministic Coaching from its exact workspace link. The replay header's evidence badges and the workspace buttons wrap; the page had no horizontal overflow at 1280 or 390 px. At 390 px the then-existing `workspace=coaching` link selected Player coaching and also fit the viewport.
- **Heatmap controls:** At 390 px the registered sheet and 73 occupied cells shared one transform. Zoom in reached 125%; Arrow Right and mouse drag panned that group; Zoom out and Fit each returned it to 100%. In Edge mobile emulation, a vertical swipe starting on the zoomed chart scrolled the page without panning the chart. Blocking the sheet request left a zoomable grid. No physical touch device was used.
- **Shared playhead:** A saved Lair R4 finding's **Show on map** action stayed in Deterministic Coaching and set the replay and Spacing cursors to the same 146.6 s elapsed. Arrow Right on Spacing advanced both to 146.7 s. The finding's 1:18 feed label remained distinct from elapsed time.
- **Life-state wording:** At 390 px, saved Lair R4 Match Replay and 3D & aim and saved Calypso R4 Team Recap showed that HP is unavailable in decoded replay. This checks the rendered copy; it does not independently establish an elimination cutoff or a health field.
- **Aim Orbit and routing:** Saved Lair R1 at 390 px opened a real WebGL Orbit canvas in Edge with software rendering. A selected contact survived All events, refresh, and in-app return; Lost fights chose a visible fallback. Intercepted synthetic Aim responses on the production bundle additionally verified alias-preserving Next and return links, All events card scope, exact-round controls receiving focus below the wrapped header, rejection of a mismatched contact ID, and a fresh load of a legacy ID-only URL.
- **Estimated elimination:** An intercepted Aim response with a stored `null` death time and an unbracketed packet rendered a recorded elimination with unknown replay time and HP unavailable. Automated Native Replay and Recap checks cover unlocated estimated markers and prevent countdown labels from reinstating rejected cutoffs. The synthetic case checks presentation and timing rules, not whether a saved replay's elimination occurred at a particular frame.

## December 8 follow-up — Team Recap cue playback

- **Repro on saved Lair R4, build `10050079`:** From Deterministic Coaching, open **3D Team Recap**, then press **Show moment** followed by **Play highlights**. In Edge at 1440 px, the first two cues (146.61 s / HUD 1:18 and 195.48 s / HUD 0:30) immediately changed the orthographic view height from 304 to 11 replay units with no change in elapsed time. The third cue (119.80 s / HUD 1:45) also skipped forward to the next highlight's lead-in around 145 s / HUD 1:20. These measurements are from the app's rendered camera and playhead, not in-game footage.
- **After the first fix (superseded, see the camera follow-up below):** Edge/WebGL checks at 1440 and 390 px confirmed that all three cues started at the same elapsed time and rendered camera scale. That check treated the full-map scale (304) after **Show moment** as expected, which the user then reported as the bug. The first two passed through intermediate camera scales before reaching the event framing; the third advanced from 119.80 s at normal speed. Pause and resume held the camera mid-zoom and retained the playhead during the gap. An automated fixture covers the gap-to-lead-in handoff.
- **Review follow-up:** At both widths, the rendered scene kept its room surfaces at playback start and bystander labels faded with the zoom. Seeking just before the next lead-in, then pausing and resuming with Space, continued in highlight mode into that lead-in. An explicit seek to 1 s also started there instead of skipping to the first highlight.
- **Additional checks:** A synthetic fixture verifies that an unlocated chapter does not consume the camera transition before the first located event. In Edge at both widths, choosing **None** while previewing a selected reel cleared the reel state, and Space then started full-round playback. Native-data arrival resets the Recap via its existing component key; this was checked in code, without forcing a delayed response in Edge.

## December 8 follow-up — Team Recap camera framing

- **Reported:** After the first cue fix, **Show moment** still zoomed out to the full map until **Play**, then zoomed back in, and playing on after an event sometimes zoomed in too far.
- **Cause:** The camera was recomputed from scratch each frame. Any frame without a located event (a seek, a cue, a highlight gap, a pause after `releaseCinematic`) fell back to the full-map view; a located event jumped to a frame as tight as 11 m. The short 1.6 s hold only applied to frames that still had an event.
- **Fix:** One persistent camera eased with a critically damped spring toward a target: event anchors, else the followed players' live poses, else their last points, else the map view. Cues frame their players. Only **Map overview** and **Reset camera** go wide. Minimum automatic frame 22 m. Floors, labels and emphasis follow the camera height. Rules and tests live in `ui/src/roundRecap/camera.ts` and `ui/scripts/test-recap-camera.mjs`. See [Round Recap](ROUND_RECAP.md).
- **Verified on saved Lair R4 (Edge, software WebGL, 1440 and 390 px):** `node out/recap-zoom-smoke.cjs` starts from **Map overview** (≈302 m view height), then for each cue records the camera every frame through **Show moment**, 1.5 s idle, 4.5 s of **Play highlights** and pause. Cue 1 eased from 302 m to ≈27 m around the cue with no further zoom-out; cues 2 and 3 stayed between 22 and 26 m through playback; no frame went below 22 m; peak zoom rate ≈2.8 ln/s over 100 ms windows; playback started at the cue time and pause held the playhead. The earlier `out/recap-cue-smoke.cjs` encodes the superseded wide-start expectation. Physical GPU and footage comparison were not checked.
- **Review follow-up:** A read-only review found that a paused camera move could stop after one step (React Three Fiber's manual `advance()` consumed the queued `invalidate()`), that **Reset camera** re-adopted the same event, that a cue could drop its death anchor once a teammate had a live pose or fall to the map in a tracking gap, that an explicit floor framed players it hid, and that recording could overwrite the interactive follow state. Fixed: the stage schedules its own next frame; Reset dismisses the current event or cue until another is selected and eases the yaw back; cue anchors stay in frame for 2 s alongside live poses and the last shot holds through gaps; an explicit floor frames only its players; recording and the reel never change the follow state; **Map overview** clears manual pan and zoom. Rerun at 1440 and 390 px passed, including **Reset camera** easing monotonically from ≈22 m back to ≈304 m. Not changed: label emphasis still switches in one frame between chapters, and pausing a selected reel still cuts from the cinematic shot to the orthographic view.
- **Second review:** No high-severity findings. Fixed: ending or cancelling a recording no longer makes the last exported event the followed subject; a tracking gap well after an elimination holds the last shot (and its floor fades) instead of pulling back to the death site; **Map overview** and **Reset camera** are disabled while a selected reel plays; an orbit drag right after Reset takes over immediately. Left as is: on a very small mapless round the map view itself can be under 22 m tall, so the automatic frame matches the map view. Reran the UI suite (138 passed), build and the per-frame trace at 1440 and 390 px.

## December 8 follow-up — Heatmap wheel zoom

- **Reported:** The Deterministic Coaching heatmap could not be zoomed with the mouse wheel. It was never wired; only the Zoom buttons, `+`/`-` and drag pan existed.
- **Fix:** A non-passive wheel listener zooms around the pointer (`zoomHeatmapViewAt` in `ui/src/lib/heatmapView.ts`, unit-tested in `ui/scripts/test-aim-review.mjs`) within the existing 1–4× bounds. At a zoom limit the wheel is left to the page, so scrolling past the chart still works. Trackpad pinch (Ctrl+wheel) zooms faster.
- **Verified on saved Lair R4 at 1280 px in Edge:** `node out/heatmap-wheel-smoke.cjs` zoomed to 2.23× with four wheel steps without scrolling the page; a single step at the chart center gave the transform expected for a center anchor; wheeling back returned to Fit, after which the page scrolled. No physical trackpad was used.

## December 8 follow-up — One full-width Coaching workspace (2026-12-08)

- **Reported:** Match Review offered both **Deterministic Coaching** (full-width stacked map) and **Player coaching** (compact map with a right-side panel), and both rendered the same `NativeReplay` and `NativeCoaching` components. The user asked for one workspace with the map in the middle and the panel in tabs below.
- **Change:** **Deterministic Coaching** and **Player coaching** are merged into a single **Coaching** workspace that always uses the stacked full-width layout: the native map spans the workspace and the Findings, Rounds, Spacing, Heatmap and Picks tabs sit below it. Both `workspace=coaching` and the legacy `workspace=deterministic` open it; emitted links use `workspace=coaching`.
- **Evidence:** Code and parser tests cover the acceptance shape; this entry records the merge and the routing contract. A fresh browser layout pass at desktop and 390 px and a saved-match run were not performed for this change, so the stacked layout at those widths is asserted from the shared CSS, not observed.
- **Review follow-ups:** The link parser and builder now normalize `deterministic` to `coaching`, so a re-shared legacy link also says `coaching` (round-trip test in `ui/scripts/test-review-link.mjs`). **Show on map** scrolls to and focuses the map at every width instead of the match strip on desktop. Selecting a round in Team analysis' comparison moves focus to the Coaching map, since the clicked button unmounts. The panel eyebrow reads **Coaching**. These are code changes checked by tests and typecheck, not in a browser.
