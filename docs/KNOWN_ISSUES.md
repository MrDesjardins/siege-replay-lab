# Known issues and evidence limits

For new entries, include the expected and observed behavior, scope or reproduction, impact and next check. When resolved, record the verification in the relevant topic page and close the active entry.

## Native actor and pose coverage is uneven

- **Observed:** On build `10050079`, 14/86 rounds missed at least one validation gate. Full-rate yaw and pitch are present on 68.80% and 43.91% of emitted rows, respectively. This is row coverage, not time or shot coverage. See [the audit](RECORDING_COVERAGE.md#coverage-inside-the-current-full-rate-output) for denominators and reproduction.
- **Impact:** Do not fill missing angles or bridge unsupported paths. An excluded round can still have usable feed evidence.
- **Next check:** Compare stationary, stair and pitch samples with independent footage; measure what is supported by source and build.

## Camera, gadget and world state are incomplete

- **Observed:** Non-pawn tracks are candidates; class, ownership, lifecycle and spectator identity are unverified. Blueprint walls and props have no decoded damage state. Reconstructed cameras use assumptions; pitch is build-gated, and stance/eye-height, exact shot timing and visibility are unverified. See [recording coverage](RECORDING_COVERAGE.md#whats-in-the-recording-but-unused-or-only-partly-understood) and [wall research](WALL_STATE_RESEARCH.md).
- **Impact:** Static plans and tracked player positions cannot establish what someone saw or when a wall changed.
- **Next check:** Time-align the [received wall and gadget controls](CUSTOM_MATCH_CAPTURE.md) against labeled observations. The [drone control](research/LAIR_MOVEMENT_CONTROL.md#follow-up-drone-and-operator-separation) supports separate pawn and gadget motion in one recording; class and ownership still need independent verification.

## Objective attribution and elapsed-time accuracy need controls

- **Observed:** Objective actors can be missing or unreliable, and countdown resets cannot by themselves locate the event on the elapsed clock. Packet-joined kill/death events can also be outside the fit's anchors. See [timing coverage](RECORDING_COVERAGE.md#what-the-app-has-and-uses).
- **Impact:** Carrier-specific coaching and exact event placement may be unavailable. Bracketed feed time does not certify the time of the shot.
- **Next check:** Capture prep/action and plant/defuse clocks with extra anchors, hold one out per usable segment and report residuals and unmatched events.

## Extended Custom countdowns cannot be aligned for playback

- **Observed:** The frame-start bug is fixed on the [three Lair controls](research/LAIR_MOVEMENT_CONTROL.md#decoder-follow-up). The 30-minute Custom countdown still lacks a reliable snapshot-to-HUD mapping.
- **Impact:** A recognized extended countdown blocks the match-wide native payload and new Aim imports. A failed reimport can leave previous Aim index rows readable. Feed review and [Custom 3D raw-tick inspection](CUSTOM_3D.md) are available.
- **Next check:** Verify a Custom clock join against independently labeled, held-out anchors before enabling timed playback.

## Live Review and clip export depend on the local environment

- **Observed:** A round appears only after Siege writes a readable replay. Unknown container formats can stay in retry. Clip download or sharing requires compatible browser capabilities. See [Live Review](LIVE_REVIEW.md) and [Team Recap](ROUND_RECAP.md).
- **Impact:** The last readable review can remain on screen after a round finishes, and export/share behavior can vary by browser.
- **Next check:** Verify a fresh save and exact-round link, then open the downloaded clip and check the moving scene and first/final events.

## End-to-end review usability has not been re-scored

- **Observed:** [Independent review 4](reviews/review-4.md) rated team/opponent review 8/10 and the other categories 7/10, before subsequent fixes. Helper tests cover some of the fixes, but do not measure browser paint latency or certify keyboard focus and narrow-layout behavior.
- **Impact:** The old scores are useful for choosing regressions to retest, not for judging the current build.
- **Next check:** Repeat the [scorecard](SCORECARD.md) on desktop and phone widths, including timeline clusters, focus after an event jump, and input-to-painted-map scrub latency.
