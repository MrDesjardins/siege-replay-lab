# Review 6 · Rewind the setup

17 December 2026 · Follow-up to the [previous review](review-5.md). The baseline is `1710114` on main. The search, return, marker layout, contrast and artwork changes below landed in this pass. **The numbered work packages are proposals for the next team.**

**Status, 17 December 2026 (later).** Packets 1–7 are implemented and went through two Crowbot review rounds. The 2D Villa flow, the phone drawer and the seek behaviour were checked in headless Edge; see [Verification](#verification-and-reproduction). Later the same day a desktop browser pass covered the remaining paths and the Coaching entry (see [Browser checks](#browser-checks-of-the-setup-paths-2026-12-17)). Still open: the phone and touch items in [Known issues](../KNOWN_ISSUES.md#rewind-the-setup-what-the-desktop-browser-pass-did-not-cover-2026-12-17), and packet 8, independent acceptance.

## The moment worth building around

A defender vaults the Villa window. Instead of scrubbing through three minutes of play, they pause at the elimination and choose **Rewind the setup**. One line appears beside the map.

> **Hibana · Claymore?** &nbsp; 1F · 1.2 m from the death position<br>
> Seen at 59.7 s · about 80 s earlier · activation unknown<br>
> **See placement** &nbsp; **Replay approach** &nbsp; **Save a cue**

The camera stays on the window. Switch between the two moments to see the operator at the earlier observation and the defender's approach later. A thin line leads from the icon to its exact recorded location. The viewer writes “Check the ground outside before vaulting.” Next time they defend Villa, that line opens the example.

This example uses [saved Villa evidence and the player's account](../research/ENTITY_WORLD_STATE.md#a-still-deployable-one-labelled-claymore-death). The earlier XYZ is real. The gadget name is tentative. The second Hibana point is elsewhere. Neither distance nor an end tag proves what caused the death. **138.6 s** in the smoke test is a nearby review cursor, roughly 0.7 s before the estimated death. Keep the HUD countdown distinct from elapsed time.

Build this first. It turns a hard-to-find detail into something the player can try next round. A denser timeline alone would still require the player to know what to search for.

## What changed in this pass

- **Find it.** [Activity](../../ui/src/components/ReplayActivityMenu.tsx) puts the observations first. Search accepts several terms in any order, including `hibana clay 1F`, `magnet` and `volcan`. Counts, an empty state, a key and manual tools each have their own place. Escape restores focus. The list stays inside the stage on small screens.
- **See it.** The 2D [drawing code](../../ui/src/components/drawActivity.ts) reserves space around player markers and existing labels. A short amber line connects a displaced icon to the observation. Crowded views may omit text. Original XYZ, the 3D sprites, timing, drone tracks and export rules are unchanged.
- **Get back.** The first jump remembers elapsed time and floor for the current revision and round. Subsequent jumps retain this starting point. Back pauses there, fits the map and focuses the canvas. Custom pan and magnification are still lost.
- **Keep controls clear.** A missing-artwork offer that occupied about 184 px over a phone view now occupies 43 px in the page. Expand for counts and an explicit download. The active Decode row's dim text failed the sampled contrast check at 4.30. With the muted text color the lowest sampled dark Decode ratio was 5.40.

## Where the next minute of effort pays off

I inspected production views in headless Edge on an isolated five-round library, three folders, including Villa R1–3. The first sweep used 1440×900 dark and 390×844 light. The follow-up added 360×640 dark. Geometry below describes these saved cases. Sparse folders are deliberate. They do not measure the frequency of a product problem.

| Surface | What the player encounters | Next change and owner |
| --- | --- | --- |
| Replay | The desktop map was 1046×608. On phone it was 364×318. The old 19-item menu had 1,120 px of content in 320 px and the player could hide the icon. Search helps once you know the operator. | Suggest nearby earlier observations at the selected event, then compare at a useful scale. 1–3 |
| Team Recap | Coaching and export precede playback. With the new compact offer the stage starts at y=743 on 390×844 and y=797 on 360×640. Desktop starts at y=406. | Put the stage and transport first. Keep the selected moment visible when opening details. 4 |
| 3D & Aim | On phone the initial stage was only 150 px high at y=462. The legend and camera controls competed with the encounter. | Collapse the legend to the evidence in view and move camera presets below the canvas. 4 |
| Gallery and Decode | A fresh grid offered little reason to pick a match. Two single-round excerpts had unknown maps. The selection contained three of five files. | One resume action and honest file readiness. Make the other two files discoverable without re-decoding. 5 |
| Aim hub | One cold visit offered indexing in an otherwise empty area. The later indexed view had two duels with little measured coverage. | Lead with one playable example and show measured/eligible counts for each metric. 5 |
| Live | “Isn’t readable” and a readable saved R3 recap could coexist. The phone page was 3,027 px tall. | Separate the latest read attempt from the last finished round. Offer a single return to its evidence. 5 |
| Coaching, Team and Notes | A team question, round evidence, heatmaps and saved cues live in separate places. The empty notebook explains the workflow but gives no concrete starter. | Save the current example, revisit it and seek a second comparable round. 6 |
| Shell and access | On narrow screens a mode label truncated and the Details handle sat over the left edge. No document overflow or page errors surfaced in the sampled routes. | Give controls a reserved edge and test the actual hit targets, focus order and theme pairs. 4, 8 |

The first sweep used fresh and warmed states, not a controlled timing benchmark. Custom inspection, installer behavior, live saves, actual touch and physical GPU performance need separate checks. The [scorecard](../SCORECARD.md) requires an independent reviewer.

## Implementation packets

Each packet is a small assignment for a lower-cost model. The coordinator owns shared integration, resolves evidence questions and stops a packet when its acceptance test fails. Use the existing native payload and review links. No parser, map refit, training run, new service or cache migration is required for the first four packets.

### 1 · Find earlier placements near the selected event

**Owner A, first wave.** Add a pure selector and fixture tests beside [replayActivity](../../ui/src/lib/replayActivity.ts). Use the existing placement classification in [gadgetIcons](../../ui/src/lib/gadgetIcons.ts) and the checked [event position helpers](../../ui/src/lib/nativeTracks.ts). Return references to candidates, distance in metres and age in seconds, or a reason why comparison is unavailable.

1. Require one round revision, a timed selected event and a supported victim position at that event. Reject stale held poses, gaps outside the accepted bracket, raw ticks, cross-round points, unknown floor bands and non-finite coordinates. Do not infer a victim from the nearest pawn.
2. Use only earlier stationary observations on the same floor. Start with a **5 m horizontal search radius** as a review filter. State it on the control. This is unrelated to damage radius, line of sight or wall penetration. Order by distance, then recency, then source order. Show at most three with a link to all observations.
3. Keep throws in the searchable list. A Wamai or Ace record may be near the hand. It cannot establish where the object landed. Don't use a nearby smoke, flash or fire candidate to simulate an effect.
4. Distinguish “No earlier placements within 5 m” from “No timed position for this event”. Let people open Activity either way. Missing map artwork alone does not invalidate world distance.

**Pass** when the Villa window point ranks first, the second is treated by its own distance, and the [Coastline example](../research/GADGET_DISCOVERY.md) can surface the 2.94 m Kapkan point given a valid event position. Test ties, exact radius, a later point, vertical stacking, a missing roster, a stale revision and no samples. Audit how often the list fills to three before changing the radius. Never tune by hardcoding maps.

### 2 · Put the question next to the event

**Owner B, after the selector contract is agreed.** Work in [EventDetail](../../ui/src/components/EventDetail.tsx) and a new small component. The coordinator connects it to the current seek handler in [NativeReplay](../../ui/src/components/NativeReplay.tsx). Use a single amber gadget icon, elapsed time, distance and a plain-language explanation of uncertainty. Leave the primary map unobstructed. On phones use a row below the stage that expands in place.

- A selected, located elimination gets **Rewind the setup**. For one candidate, take the viewer directly to it. For several, present the ranked choices. A mouse or keyboard user should need at most two actions from the selected event. Preserve the existing global Show switch.
- Show only the selected observation and the event as paired ticks on the timeline. Provide text equivalents. Existing kill and plant markers keep their targets. A scrub should leave comparison deliberately, with Back still available.
- Verify that an untimed event does not seek to zero. Back restores the original event selection and exact time, including following a floor automatically. Test deep links, history navigation, round changes, keyboard focus and the hidden Activity state.

### 3 · Compare the same patch of floor at two times

**Coordinator with a camera specialist, after 1 and 2.** Own [NativeReplay](../../ui/src/components/NativeReplay.tsx), [Team Recap](../../ui/src/roundRecap/TeamRecap.tsx) and the relevant [3D activity layer](../../ui/src/three/Activity3D.tsx) serially. First ship 2D. Gate the 3D handoff separately.

- Frame both points plus a 3 m margin where the viewport permits. **Then** and **Approach** reuse the same world bounds, heading and scale. A thin selection outline and tabular elapsed times identify the current moment. A five-second approach replay stops at the event, clamped to valid round time. Never animate across the missing interval between the two moments.
- Save and restore pan, zoom, floor mode and selected event on exit. On resize preserve the world center. For off-sheet points show a neutral grid and distance, never shift the observation onto a room. Keep the [29 projection exceptions](../KNOWN_ISSUES.md#gadget-points-outside-the-published-plan-2026-12-16) in the checks.
- In 3D use a user-triggered cut to an overhead view on the same floor and elapsed time. Use the real marker anchor. Require current geometry and a compatible revision. If unavailable, keep 2D open with a reason. Do not treat a through-wall cue as a player's view.

**Pass** with the anchor stable within 2 CSS px during a fixed-size A/B flip, elapsed transfer within 0.1 s, and the original view restored after ten flips. Inspect a stair, exterior, overlapping players, held drone, expired throw, reduced motion and a missing track. Keep the current jump as the fallback.

### 4 · Make playback the first thing a phone can use

**Owner C, first wave.** Start with [TeamRecap](../../ui/src/roundRecap/TeamRecap.tsx) and [EngagementView](../../ui/src/aim/EngagementView.tsx) plus their scoped styles. The coordinator integrates header and rail changes. Do not edit the 3D camera during this packet.

- Use one compact context line for map, round, floor and elapsed time. Follow with the stage, play/scrub row, then one relevant question. Place the other cues, camera presets, export and full key in labelled disclosures. Keep desktop shortcuts discoverable. Ensure DOM and keyboard order follow the visible order.
- At 390×844 show at least 280 px of usable stage and the entire playback row before scrolling. At 360×640 show 220 px and the playback row. Check with the collapsed artwork offer as well as bundled artwork. Keep primary touch targets at least 44×44 px. In landscape provide a reachable focus mode.
- Measure the actual element at the center of each control. Confirm the drawer can close, Escape returns focus, and the stage cannot intercept a scroll in the list. Test the [open rail problem](../KNOWN_ISSUES.md#review-overlays-can-cover-team-recap-controls) before closing it. No duplicate controls hidden only by opacity.

### 5 · Help the player choose one useful next action

**Owner D, independent of the camera.** Split into three short changes. Each must work with an empty library.

1. [Gallery](../../ui/src/components/MatchGallery.tsx) and [picker](../../ui/src/components/MatchPicker.tsx) offer **Continue Villa · R1 · 138.6 s** only when a saved cursor still matches the file revision. Otherwise show the most recent readable round. Distinguish selected, decoded and missing counts. Use existing [review links](../../ui/src/live/reviewLink.ts) and local state. No automatic re-index.
2. [Live](../../ui/src/live/LiveReview.tsx) puts the last stable save and **Review last round** above the read attempt. A pending, changed or unreadable file gets its own status and retry. Never jump away from the round under review. Test an update arriving mid-seek.
3. [Aim](../../ui/src/aim/AimHome.tsx) offers **Watch one duel** when one is playable. Otherwise explain the missing input and the cost of indexing. Show measured counts per metric, shared filters and the reason for unavailable values. Test zero, two and many encounters plus a stale response after switching players.

**Pass** when one action reopens a valid moment, a changed revision cannot reuse it, and no empty state converts missing evidence into a zero score. Preserve [Custom inspection](../../ui/src/custom/CustomInspector.tsx) in raw ticks.

### 6 · Turn the discovery into a practice cue

**Owner B, after 2.** Reuse [practice cues](../../ui/src/components/PracticeCues.tsx) and the [notebook](../../ui/src/components/PracticeNotebook.tsx). Save one editable sentence and local source references to the round, revision, event and optional earlier observation. No automatic claims about a mistake. On the next same-map, same-side review show one dismissible cue with **Watch example**. Show a second example only if a comparable round exists. Team comparisons must show side, site and counts.

**Pass** when a saved cue survives reload, opens the correct moment, can be edited and removed, and remains readable if a replay disappears. Verify that a second profile or a different match with the same round number cannot inherit the wrong deep link. Offer the same action from Coaching without requiring duplicate entry.

### 7 · Optional local takeaway

**Owner D, only after 3 and 6.** Prototype a two-frame card on the user's machine. Use the same framing for the earlier observation and the approach. Include map, floor, both elapsed times, the tentative label and the user's cue. Review the result before saving. Omit names, match keys, absolute paths and other identifiers by default. User-authored text may contain names, so flag it for review. No automatic sharing, clipboard writes or changes to existing reels.

**Pass** with a deterministic synthetic fixture, a missing-frame refusal, a readable phone preview, a cancel path that writes nothing and an inspection of output pixels and metadata. Keep the option off if the export cannot preserve uncertainty or privacy.

### 8 · Independent acceptance

**Reviewer, read-only.** Run the checks below against the integrated revision. Start with the saved Villa case without telling the tester the operator. Ask them to find a plausible earlier observation, explain what remains unknown, return and save a cue. Target under 20 seconds to reach the observation from a selected death, and no mistaken claim of confirmed causation. Record action counts and failures. This is a proposed usability test, not a measured outcome.

Capture both themes at 1440×900 and 390×844 plus the compact phone, 200% zoom, keyboard-only, reduced motion and the unsupported state. Test at least one real touch device before claiming touch support. Compare ten-player scrub responsiveness and memory before and after on the same machine. Log slow frames and repeated allocations. Re-score all seven [categories](../SCORECARD.md) independently and attach reproduction steps for any score below eight.

## How to run the team

Use three inexpensive workers at a time and one integrator. Give each worker just its packet, linked files, synthetic cases and the project instructions. Reserve high-effort review for new evidence interpretation, projection discrepancies and camera math. Do not send private replays, local keys or screenshots to a model outside the work environment.

| Wave | Parallel assignments | Integration gate |
| --- | --- | --- |
| 1 | A builds 1, C builds 4, D starts 5 | Agree on selector inputs and fallback states. Land tests before wiring. Keep 4 independent of 3. |
| 2 | B builds 2, A exercises negatives, D finishes 5 | Coordinator alone changes App, NativeReplay, shared CSS, package scripts and routing. Demo the Villa round trip. |
| 3 | Coordinator builds 3 in two steps, B builds 6, C does phone checks | Accept locked 2D first. Require revision and camera tests before 3D. |
| 4 | D prototypes 7 only if approved, reviewer runs 8 on the integrated work | Hold optional export separately. Resolve blocking findings before a release. |

**Assignment text** — “Implement only packet N in your owned files. Preserve elapsed time, source identity, unknowns, existing drone behavior and export defaults. Add failing fixtures first. Return changed files, commands and results, one negative example, and what remains unverified. Stop and report if you need a shared file or a new decoder claim.”

Use one reversible commit per packet. If ranking is misleading, remove the recommendation and keep search. If camera comparisons fail, keep the single jump. If cue persistence fails, retain the current notebook. Each packet updates its topic page. The coordinator updates status, decisions and issues after integration.

## Verification and reproduction

- The gadget baseline ran 943 Python tests with seven skips, 382 UI tests and a production build. The [saved-file study](../research/GADGET_DISCOVERY.md) covers 945 files on 15 maps. Only the small isolated library was used for this UI audit.
- This pass ran `npm.cmd --prefix ui test` (384 passed) and `npm.cmd --prefix ui run build` (existing chunk warning). No Python changes. The [optional Edge check](../../ui/scripts/check-gadget-review.cjs) passed all three viewports. On Villa R1 it narrows 19 observations to two, visits 59.702779 s on 1F and 8.538348 s on 2F, then returns to 138.6 s on 1F with canvas focus. It also checks Mark, Key, Escape, width and panel bounds.
- With the production UI served by a local instance containing the Villa window case, set `SRL_VILLA_MATCH` privately to that local match key. Run `node ui/scripts/check-gadget-review.cjs http://127.0.0.1:8822` from the repo root, substituting your loopback port. Requires installed Edge and UI dependencies. The check never presses Download or writes screenshots. It is fixture-specific and separate from CI.
- **After packets 1–7 (2026-12-17).** `npm.cmd --prefix ui test` passed 410 tests, the production build passed with the existing chunk warning, and `python -m unittest discover` ran 945 tests with 7 skips. The extended Villa check passed at all three sizes. It covers **Rewind the setup**, ten Then/Death flips with the anchor within 2 px, cue save and reload, card determinism with no PNG text chunks at 1024×624, **Replay approach**, **Back to play** restoring zoom, and the gallery **Continue** link. Two ad hoc Edge probes, kept in ignored `out/`, checked the phone drawer, and checked a scrub during comparison and an ordinary scrub while playing. Review rounds: two Crowbot GPT-6.2 Sol reviewers per round; all confirmed findings were fixed. The card canvas uses a software context: Chromium's GPU canvas changed anti-aliasing between previews after a pixel read.
- The artwork offer and expanded details were measured separately on Team Recap at all three sizes. No sampled contrast failures or page-width overflow there. No actual artwork download, installer, Discord, independent gameplay footage, live capture, exhaustive floor survey or usability study was performed. Keep any local artifacts in ignored `out/`.

## Browser checks of the setup paths (2026-12-17)

**What ran.** [`ui/scripts/check-setup-paths.cjs`](../../ui/scripts/check-setup-paths.cjs), headless Edge at 1440×900 (1440×500 for Focus), `--use-angle=swiftshader` so WebGL 2 exists, a fresh browser context per step. Steps: 3D cut and return by browser Back and by the Replay tab (pan, zoom, time and floor compared through the map's debug view); the same flow with `getContext('webgl2')` stubbed to null (the button must be disabled with its reason on screen, and a forced click must not navigate); an event change during a comparison then **Back to play** (original event and time); a scrub during **Replay approach** (pauses and leaves the comparison) against a scrub during ordinary playback (keeps playing); **Watch example** from a cue saved in one match on a different match of the same map, side and player, and its refusals; **Open exact cue** from Notes; the Focus trap; Focus during a reel recording; Live under republish; reduced motion; the Coaching finding entry; deep links to the 3D and Aim chunks.

**Data.** The saved Villa window case, plus two other real Villa matches of the same recording player copied from the local library (round 4 of the 2026-12-15 match carries the cue's side). No second match was fabricated. Only one cue was edited by hand, to simulate a changed replay revision and a vanished source. Every round was decoded through the API first so a cold parse could not look like a UI failure.

**Result.** 16 of 16 steps pass on the final build. The first run passed 9 of 15 and found three bugs, since fixed:

1. **Browser Back from the 3D cut reset pan and zoom.** The saved return was cleared on the mode change, and the decoded round is a new object after navigation. It now waits for the same match, round number and file revision, then restores.
2. **A saved cue started its comparison and lost it.** From Notes, the route's floor was applied after the map mounted. On another match, the cue resolved on the coarse native floor bands before the registered map loaded and was then dropped. The cue now starts one task after mount, only once the map has settled, and stays until its comparison ends so a remount starts it again. A step in the same script now fails if this regresses.
3. **A Live save link bound by a press or focus stayed disabled after a republish.** It is released on the next pointer release or focus move.

**Contract confirmed.** A manual seek during a comparison or approach pauses playback and leaves the framing but keeps **Back to play**, which restores the event, time, floor and (after the fix) pan and zoom. An event change keeps the return point. Reduced motion: no autoplay, no transition on the panel, and **Replay approach** only on request, pausable, ending at the death. The 3D camera's instant move under reduced motion was not observed.

**Not covered.** Listed under [Known issues](../KNOWN_ISSUES.md#rewind-the-setup-what-the-desktop-browser-pass-did-not-cover-2026-12-17). The Live steps are simulated. The Focus recording step cancels immediately.

**How to run.** Build the UI, then serve it with `python server.py --port <port> --root <library> --ui ui/dist --cache-dir <scratch> --no-browser`, where the library holds the Villa window case and optionally a second Villa match. Set `SRL_VILLA_MATCH` (and `SRL_VILLA_MATCH_2`) privately, then `node ui/scripts/check-setup-paths.cjs http://127.0.0.1:<port>`. `ONLY="<text>"` runs the steps whose name contains it. Match keys are scrubbed from failures. Without the second key the cross-match steps report SKIPPED. It needs a server, so it is not in `npm test`.

## Pre-score by the implementing agent — NOT independent acceptance (packet 8 still open)

The [scorecard](../SCORECARD.md) says the builder does not score their own work. This is a desktop-only self-assessment of the Rewind flow to show where the evidence is thin; it replaces nothing. Basis: the Edge checks above on one saved Villa round and two other Villa matches, the source, and no screenshot review by anyone else.

| Category | Self-score | Why, and what would lower it |
| --- | --- | --- |
| Visual clarity | 7 | One panel under the map, same framing for both moments, elapsed times and distance as text. Not reviewed by eye in both themes this pass; the card and panel were not re-inspected after the fixes. |
| Navigation | 7.5 | Two actions from a selected death (and one from a Coaching finding); **Back to play**, the Replay tab and browser Back all return to the same time, floor, pan and zoom; Notes and the reminder reopen the exact example. Finding **Rewind the setup** is easy to miss next to the map's own button. |
| Map / playback | 7 | The anchor stayed within 2 px over ten flips and the approach stops at the death. Only one saved round has a known placement within 5 m; an off-sheet point and a stair were not exercised in the browser. |
| Coaching | 6.5 | The entry exists and saves a cue, but the cue holds a sentence and a candidate, with no judgement of whether the placement mattered. Cause stays unknown by design. |
| Team / opponent | not scored | Unchanged by this work; Review 5 stands. |
| Evidence / trust | 7.5 | Labels are tentative, placement only, revision-bound, and a changed file refuses. The gadget labels themselves have not been compared with footage. |
| Accessibility / polish | 6.5 | Keyboard trap, Escape and focus return, reduced motion and the disabled-with-reason fallback were exercised. Contrast, 200% zoom, screen reader and touch were not re-checked this pass, and the first run found a stale-disabled Live link. |

Where an independent reviewer should push: any score under 8 above, the unverified 3D camera under reduced motion, a round with several placements near a stair, and a real Live save.

## Bundle size (2026-12-17)

`npm run build`, Vite minified output. `Replay3D`, `AimHub`, `TeamRecap`, `CustomInspector` and the 3D map model were already lazy at `d8c7187`, so the three.js chunk was not the initial cost; the first chunk was.

| Chunk | Before | After |
| --- | --- | --- |
| `index` (first load) | 778.24 kB, 254.50 kB gzip | 580.03 kB, 194.51 kB gzip (−198 kB, −25%) |
| `index` CSS | 146.50 kB | 109.8 kB (per-screen CSS moved with its chunk) |
| `MapModel` (three.js, lazy) | 933.77 kB, 252.38 kB gzip | unchanged |

Now loaded on first use: Live Review (20 kB), Coaching (38 kB), Team analysis (17 kB), the enemy-reel recorder and MP4 muxer (36 kB, was reached statically through `EnemyReel`), encounter panel, spatial view, plan reference, round lab, diagnostics and the team comparison. The warning remains for the first chunk and for the lazy three.js chunk; the limit was not raised. `PracticeNotebook` stays in the first chunk because `EventDetail` imports its note editor. A direct link to the Team Recap 3D view and to `#aim` was loaded in Edge and fetched `TeamRecap`, `MapModel` and `AimHub` as expected. Load time was not measured.
