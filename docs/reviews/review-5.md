# Review 5 — workflow audit and improvement plan

**Baseline:** commit `1a92051`, local service `8765`, December 9, 2026. The library had 25 saved matches / 95 round files. Primary cases: Kanal `f5c36e8056ba3265` R1, Aim engagement `2862`, live-card Lair `5a6ff235289aeb6e` R4, and raw-tick capture `47229acfe9f96288` R1. Browser geometry and accessible controls were inspected at 1440×900 and 390×844 with both color schemes sampled. This is a task-based inspection, not a user study. Screenshot visual inspection, a full contrast scan, physical touch, live capture with Siege running, and footage validation were outside this pass.

## Coverage and observations

- **Decode Maps:** On desktop the match list was a 520 px scroll area with 1,189 px of content; three day lists inside were capped at 250 px. On the narrow layout, the title, bulk Aim job and filters precede the match actions. The existing “Continue to Match Review” can appear after navigating back from a match; the page intro still tells returning users to decode. The Aim index badge alone says nothing about whether the review decode is ready.
- **Match Review gallery:** The first two match cards fit within the initial 390 px viewport after the filter area. Cards are links with map, time and round count. Unknown metadata is visible; “Review match” is ambiguous for cards that still need decoding.
- **Replay: Native, Blueprint, Tracks, 3D & aim:** All four controls were exercised in the same match. Native, Blueprint and Tracks kept the `111.5 s` round cursor. Team Recap opened at `78.28 s` when entered from `111.5 s`. The encounter view uses a bounded window, so a timestamp outside that window needs an explicit handoff state. Blueprint availability, decoded tracks and encounter coverage are different kinds of evidence; the mode selector is the first place to signal the distinction.
- **3D Team Recap:** Round elapsed scrubber, highlight/reel/full-round controls and the event feed are separately named. The mobile stage started near y=1199 px in the sampled state; export and spatial cues precede it. Player-name visibility during action framing and download discovery are key workflows to recheck against the implementation.
- **Coaching:** The map and Findings, Rounds, Spacing, Heatmap and Picks share a workspace. The sampled mobile map started near y=794 px. Findings need to open playback at the cited evidence with an explicit current time and scope; the user should not have to remember which clock they read.
- **Team analysis and Practice notes:** Both opened from workspace buttons. The first useful headings appeared at about y=659 px and y=694 px on mobile. Team analysis exposes an opening-pick question with round links. On saved Kanal, the advanced comparison showed one round per team for each of the three sites on both sides. A missing-cohort case is still unchecked. Notes has a notebook and saved-cue comparison; empty onboarding and returning to source need separate checks.
- **Custom 3D:** Opened on a real raw-tick capture at tick 1. The first canvas was near y=1175 px on mobile. The label explicitly says no HUD or elapsed-time alignment, and the landmark controls explain that annotations do not establish geometry or sightlines. Keep that boundary during cross-workspace handoff.
- **Aim home, Projected aim and Context:** The home uses one player, map and date range; it showed 99 duels for `noSleep_rb6`, with 31 measured time-to-align results. Three candidate comparison profiles had 31, 18 and 6 measured samples. Those denominators and unmatched match histories matter. The Overview measured 385 px of document width in a 380 px document viewport at the 390 px preset; the offending element was the trend metric toggle. Projected aim and Context fit the document width; Context's 923 px table has a 310 px internal scroller. All three tabs opened and updated their route, ArrowRight moved selection and focus from the Overview tab to Projected aim, and the 25-match browse dialog returned focus to its trigger after Close. Small-sample states still need focused checks.
- **Aim match and engagement:** Round selection and return paths are visible. The engagement route opened both participants and the 3D/2D controls; the mobile stage began around y=749 px. Aim Orbit is the reference interaction for the other 3D stages. Review with a supported contact, a missing-pose case and a request outside the clip; stable layout alone does not validate alignment evidence.
- **Live Review:** The last readable Lair R4 showed Open Round, Share recap, cues and personal feedback. Opening Round 4 carried the exact match/round/file revision. That checks a saved-round handoff only; save-to-appearance latency and stale-source behavior need a fresh save test.

## Independent baseline scores

The independent reviewer (Crowbot GPT-6.2 Sol) read the baseline source and the saved-match browser observations. Only Team / opponent review reached the [rubric's 8/10 target](../SCORECARD.md). These are baseline scores; they do not grade subsequent changes.

- **Visual clarity — 6.5/10** (medium confidence, provisional). Gallery cards give useful context, but narrow screens put playback below secondary controls and some Aim text measures 9–11 px. The three-second result/round/clock test and label overlap were not verified visually.
- **Navigation — 6/10** (high confidence). Round, floor and workspace controls show active state, and Live links to the exact replay revision. Nested Decode scrolls and the loss of the round cursor are the clearest failures. Back/Forward, cross-round findings and returning from a saved note need end-to-end checks.
- **Map / playback — 7/10** (medium confidence). Native has metres, floor context, heading, event markers, deaths and kill lines; gaps and held poses are differentiated. Recap action framing can fade names. Measure scrub-to-painted-frame latency and inspect all ten players, sparse tracks and cross-floor cases.
- **Coaching — 7.5/10** (medium confidence). The five panels cover position, tempo, roles, trades and KOST, with evidence and method limits. Untimed findings may still offer **Show on map** without moving the cursor. Test timed, untimed and cross-round findings plus save → reload → reopen for practice cues.
- **Team / opponent review — 8/10** (medium confidence). Both rosters have lineup, role, spacing and outcome comparisons, with same-site/same-side cohorts and denominators. Comparable rounds were found for both teams on saved Kanal; check a case where only one team qualifies.
- **Evidence / trust — 7/10** (high confidence in the source finding). Timing, track and geometry caveats are mostly clear. The reviewer flagged the elimination heading's pitch as a possible contact/elimination mix-up; the reviewed checkout's row and separate fact both use `verticalErrorKillDeg`. Confirm the displayed values on fresh saved examples with different contact and elimination estimates and with missing elimination pitch. Independent footage validation remains open.
- **Accessibility / polish — 6.5/10** (medium confidence, provisional). The Aim match dialog returned focus as expected, but the Aim home overflowed horizontally, Recap teams share a marker shape and the event timeline requests smooth scrolling under reduced motion. Contrast, complete keyboard traversal, physical touch and clustered labels need checks.

## Improvement plan and acceptance checks

1. **P0 · Make the next action obvious.** Put selected round readiness and the primary Open Match Review/Decode action together; separate the library-wide Aim job from the replay task. One scroll region for the inventory, with day headings in its flow. Test fresh, partial, changed and failed selections at both widths. A returning user should reach the correct match in one primary action with no needless decode.
2. **P0 · Preserve the round moment.** Test a known elapsed seek across Native, Blueprint, Tracks, Coaching, Recap and a bounded encounter. Verify two-way transfer, round/file isolation, a clip miss, an untimed feed event, Custom raw ticks, and Back/Forward. Keep view naming and the current moment in a consistent place. Target: elapsed time unchanged to the nearest 0.1 s when both views support it.
3. **P1 · Make the stage easier to reach and read.** Compact the match shell on mobile; put primary playback before export and secondary analysis where possible. Target: round context, mode and first playback/inspection control visible at 390×844 without an initial scroll. Make 3D names usable when players cluster; check at ten players, on an active elimination, and on a narrow canvas. Exercise left-drag orbit, right/Shift pan, wheel anchor, top/fit and re-pivot across stages.
4. **P1 · Compare with denominators.** Use a shared axis and shared map/date filters, identify each profile and show per-player measured counts. Distinguish low sample size and unavailable metrics from a zero reading. Verify add/remove and reload, filter changes during requests, three contrasting coverage profiles, keyboard access to the data and narrow rendering.
5. **P1 · Keyboard, visual and evidence pass.** Test traversal, visible focus, focus return on closing dialogs and switching tabs, reduced motion, semantic headings, both themes at 4.5:1 for body/control labels, color-independent series and team identity, and zero document overflow at 390 px. Check sparse/timed/untimed examples; test a real Downloads → Show in folder handoff and a fresh Live save. Have an independent reviewer repeat the seven [scorecard](../SCORECARD.md) categories before claiming the 8/10 target.

## Decode and playhead follow-up

On December 9 the rebuilt UI and restarted local service were checked against saved Kanal `f5c36e8056ba3265` and Custom `47229acfe9f96288`, at a 1280×800 browser viewport:

- The service reused an exact cached two-file decode with the correct target revision, returned HTTP 409 for a mismatched revision, and rejected that two-file scope as no longer ready after reopening just one file. The browser opened a link containing exactly R1 and R2, kept both files when switching rounds and going Back/Forward, and restored R1 at `111.50 s`. A stale revision on the already-open match showed **Open Decode Maps** instead of displaying the prior round as the link target.
- At `111.50 s`, switching Replay into Blueprint and then Team Recap preserved the elapsed cursor. Seeking Recap to `115.25 s` returned to Replay at `115.25 s`. Embedded Aim identified `115.25 s` as outside its initially selected encounter. At `111.50 s`, encounter `2849` opened `1.76 s` into its `109.738–113.188 s` window; seeking to its end returned Replay to `113.20 s` on the quantized slider (within `0.02 s`).
- Custom R1 opened at raw tick `80` when the link specified both `tick=80` and elapsed `t=111.5`; the view explicitly said the raw ticks had no HUD or elapsed-time alignment.

The production build was also checked in Edge with two independent Kanal clients (R1 and R1+R2). The R1 client preserved its exact filename, revision, and `111.50 s` after the other client decoded the larger scope and the first client changed players. A separate run paused Recap on switching to Coaching, restored the expected positions on Back/Forward, returned from Aim to `121.27 s`, rejected `t=86400` as a shared seek, and preserved Custom raw tick `93` across navigation and reload.

The [December 10 follow-up](#recorded-evidence-browser-validation-2026-12-10) covers Tracks, the two Aim misses, an untimed finding and parts of the Decode matrix. Visual, touch and footage checks remain open. These observations do not update the baseline scores.

## Camera and label follow-up

Edge WebGL automation on the production build at 1440×900 and 390×844 checked saved Lair R4 (`5a6ff235289aeb6e`) on 2F and Custom R1 (`8ad02c655760766f`). A double-click registered a surface hit without changing the camera position or orientation within the test tolerances. Rotate, wheel zoom and reset still responded; in Custom, a manual pivot released operator follow, and the Follow control could be enabled again. Recap rendered three non-overlapping labels in the sampled stage state at both widths. The phone pass also caught and verified the fix for an off-screen rotate button. A ten-player elimination, overlapping-floor picking, contrast, physical touch and a visual re-review remain pending.

## Aim comparison feasibility check

On December 9, five unfiltered requests to the local [Aim overview endpoint](../AIM_API.md) were joined by exact saved match ID. The four candidate profiles shared 10, 10, 8 and 7 matches respectively with `noSleep_rb6`. Both players had a measured time-to-align median in 9, 7, 4 and 4 of those pairwise matches respectively. No match was shared by all five profiles. These are stored-index observations; no replay was re-imported or independently labeled for this check.

The [Compare tab](../AIM_REVIEW.md#compare-time-to-align) uses those per-match trends, retains unmeasured matches as gaps, and separates the full-history KPI from the chart cohort. The KPI mixes detected and fallback contact anchors; it measures recorded heading alignment and cannot establish reaction time or like-for-like performance.

An Edge automation pass at 1440×900 and 390×844 used the same saved index. Searching and adding `Nuclear.Fridge` yielded 10 shared rows, including anecdotal and untimed samples. Full filtered history showed 452 ms (31 timed duels across 25 matches) for `noSleep_rb6` and 518 ms (31 across 10) for `Nuclear.Fridge`. The five-player link showed no shared matches; switching to All histories showed 25 match rows and five history summaries. At 390 px the page did not overflow; the chart and both tables scrolled within their own regions. A simulated HTTP 503 for one comparison player blocked the shared result, kept the remaining series available in All histories, and recovered on retry. This pass measured DOM layout and interaction, not visual contrast, physical touch, independent footage or a new UX score.

## Recorded-evidence browser validation (2026-12-10)

**Scope and method.** Edge automation used `ui/node_modules/playwright-core` against the existing production UI at `127.0.0.1:8876`; the checkout was not rebuilt. The primary fixtures were build `10050079` Kanal R1 (`f5c36e8056ba3265`, folder `Match-2026-12-05_19-45-53-48640`) and Lair R4 (`5a6ff235289aeb6e`, folder `Match-2026-12-05_23-11-40-48640`). The fresh inventory check used a separate Lair match; the isolated API fixture used copies of two Custom captures. The browser scripts need the local replay library, the existing Kanal Aim index, and current R1-only Kanal and R4-only Lair decode scopes for the ready paths. Scripts and results are local artifacts under ignored `out/`. The original Ubisoft files were not modified. No new live capture, independent footage or UX score was produced.

### Exact revision and shared cursor

The opened route was produced through the inventory: **Decode Maps** → Kanal → **None** → **Round 1** → **Open Match Review · 1 of 6 files**. The initial route check verified `file=Match-2026-12-05_19-45-53-48640-R01.rec`, `revision=3f06c22b03076d459f7c4c4e7a331d7bbabbdea3caca1cfa13f9d28322757dbc`, round 1 and `noSleep_rb6`. At both 1440×900 and 390×844 it opened at `111.5 s`. Native → Blueprint → Tracks → Coaching → 3D Team Recap kept the cursor within 0.1 s at every step; Blueprint quantized the URL seed to `111.52` while the slider stayed `111.5`. The four Back stops logged Coaching → Tracks → Blueprint → Native, with the cursor checked at each stop. Four Forward steps landed on Recap, where the cursor was checked again. This sampled one elapsed moment and verified exact file and revision on the initial open. No page errors were recorded.

- Script: `node out/replay-evidence-validation.cjs`; results: `out/replay-evidence-results.json` (both widths PASS).

### Aim window boundaries at `111.5 s`

The saved index gave `2848` a window of `105.588–108.138` (detected contact `107.088`), `2849` a window of `109.738–113.188` (contact `111.238`), and `2862` a window of `217.488–220.550` (contact `218.988`, kill `220.05`). At both widths:

- Selecting `2848` or `2862` in **3D & aim** produced the explicit note `The Match Review moment 111.5 s is outside this encounter’s 105.6–108.1 s window` (and `217.5–220.6` for `2862`). The route `encounter` value and the **Open encounter in Aim** link path included the selected ID. The link was not opened and the embedded stage clock was not sampled for either miss.
- The `2849` positive control showed no outside note. Its engagement clock opened at `1.78 s` from the `109.738 s` window start, or `111.518 s` on the shared clock (displayed as `111.5 s`).
- Returning to **Native** after either miss showed the round slider at `111.5 s`; after `2862` the route seed was also checked (`t=111.52`).

These observations verify the outside-window message and the returned round time. They do not test aiming accuracy.

- Script: `node out/replay-evidence-validation.cjs`; results: `out/replay-evidence-results.json`.

### Decode readiness and fail-closed paths

Observed inventory states at both widths:

- **Fresh:** `Lair · 8:33 PM` showed `4 of 4 replay files selected · 4 not decoded`, all four file rows **Not decoded**, and the primary action **Decode 4 of 4 files**.
- **Partial:** Kanal showed one **Review ready** file and five **Not decoded** files (`6 of 6 replay files selected · 5 not decoded`, primary action **Decode 6 of 6 files**). The exact number of ready files depends on the last decode snapshot; this pass left Kanal at its R1-only snapshot.
- **Ready:** LairY10 R4 with only Round 4 selected showed `1 of 4 replay files selected · ready in this decode` and **Open Match Review · 1 of 4 files**.

Fail-closed checks, separating synthetic inputs from real on-disk changes:

- **Synthetic revision and filename, real service/UI outcomes.** A browser link with R1 and a fabricated all-zero revision showed the gallery alert `the replay file changed since this link was created; reopen the round` and **Open Decode Maps**, with no replay slider. A link naming `NoSuch-R01.rec` showed `unknown or unavailable replay file(s): 'NoSuch-R01.rec'` and no replay slider. Direct requests returned `409` for the stale revision and `400` for the missing name. A `currentOnly` request for R2 returned `409` (`no longer review ready`); for R1 it returned `200` with `cached: true` and the R1-only file list. The revision came from the inventory.
- **On-disk changes, isolated API fixture.** `python out/decode-fixture-validation.py` recreates `out/fixture-root` and `out/fixture-cache` on each run and starts a separate service on port `8892`. It copies R01 from each of `Match-2026-12-06_19-40-46-55884` and `Match-2026-12-06_19-24-32-55884` (`138,489` and `149,259` bytes). After decoding both copies, appending one byte to R01 made the inventory report `decodedFiles: [R02]` and `changedFiles: [R01]`. Re-decoding both copies returned HTTP `502` (`unexpected EOF`). Restoring R01 and decoding both cleared `changedFiles`. Removing R02 left only R01 in the inventory response's `files` and `decodedFiles`, with `changedFiles: []`. Removing R01 removed the match from the inventory. The fixture did not check the internal snapshot after deletion, reopen a previously valid link, or test the browser's **Changed** and parser-failure states.

- Scripts: `node out/decode-readiness-validation.cjs` (`out/decode-readiness-results.json`), `python out/decode-fixture-validation.py` (`out/decode-fixture-results.json`).

### Untimed Coaching finding

On Kanal R1, **Coaching → Findings → Whole round** showed 17 findings and 2 `operator_gap` findings with `t: null`, `clock: null` and the card labels `Your team (attack) has no listed pick for Electronic intel` and `Enemy (defense) has no listed pick for Information`. At both widths, selecting the first of those cards left the native cursor at `111.5 s`, and the detail rendered **Show on map** with no clock suffix. Clicking it also kept the cursor at `111.5 s` (route `t=111.52`) and produced no linked-elapsed-time warning.

- Script: `node out/recap-findings-validation.cjs`; results: `out/recap-findings-results.json` (both widths PASS).

### Production recap export, playback, and labels

Export and preview ran at 1440×900 on LairY10 R4 with only Round 4 selected. The export plan showed `6 of 6 usable chapters · 72s · MP4 · 6/6 timed · 6/6 located · floors 1F, 2F`, plus an untimed chapter (`The.Haliban → bibifootmassage`, no verified replay time or position anchor). Selecting **None**, then the first and last usable chapters (`ECHOTBH → joecho4a` and `bibifootmassage → Glxar`), gave `2 of 6 usable chapters · 24s · MP4`.

The UI downloaded `siege-lairy10-r4-team-recap.mp4` at `5,875,364` bytes. `ffprobe` reported H.264, `1280×720`, `24.000 s`, `720` frames; the independent review decoded the whole file with `ffmpeg -v error -xerror -i <file> -f null -`. In a 1280×720 Edge tab, the local MP4 played from the start to `1.2185 s`; after a seek to `23.6 s` it reached `24.0 s` with `ended: true`. **Preview selected** showed `SELECTED REEL 1 / 2` with `ECHOTBH eliminated joecho4a`, then `SELECTED REEL 2 / 2` with `bibifootmassage eliminated Glxar`. Independent OCR of the encoded frames at `0.5 s` and `23.5 s` identified the matching highlight numbers and names, with minor character substitutions on `joecho4a`. This checked the two sampled moments; uninterrupted browser playback and the OS Downloads/Discord handoff remain open.

The label probe used the stage's `buildRecapRound`/`recapPoses` model in checkout source. Lair R4 had 10 of 10 players eligible for a label at `62.5 s`; the nine modelled elimination chapters (eight timed, one untimed) had 3, 7, 5, 3, 4, 3, 2, 2 and 0 eligible poses respectively. A 1440×900 stage screenshot was taken after requesting `62.5 s`, without reading back the stage clock. Visible labels after packing and culling were not counted. Run the label probe last or on a separate service: its all-files Lair decode can replace the R4-only snapshot.

- Scripts: `node out/recap-video-validation.cjs` (`out/recap-video-results.json`, `out/recap-evidence/`), `node out/recap-preview-chapters.cjs` (`out/recap-preview-results.json`), and `node --experimental-strip-types out/recap-label-count.mjs` (`out/recap-label-count.json`).

### Results, unrun cases, and blockers

All final script assertions passed. Next checks include visible dense labels, independent footage, a fresh in-game Live save, physical touch, contrast, and an independent UX score. These observations do not update the [baseline scores](#independent-baseline-scores).
