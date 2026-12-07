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
