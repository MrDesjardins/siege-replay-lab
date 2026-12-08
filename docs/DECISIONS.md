# Decision log

Record consequential choices with a date, rationale, and what would change the decision. Update the topic page when a decision changes behavior; keep the old record for context.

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
