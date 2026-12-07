# Replay reconstruction and aim comparison

## Evidence audit

Start with [recording coverage](RECORDING_COVERAGE.md), the [native format notes](research/NATIVE_FORMAT_SPEC.md), [Aim's API contract](AIM_API.md), the [imported encounter contract](ENCOUNTER_IMPORT.md), and the [earlier Aim roadmap](archive/AIM_ANALYSIS_PLAN.md). They describe different evidence sources: native replay records, decoded feed, inferred measurements, and optional imported POV/tracks.

- **Available now:** continuous round time; pawn position and elevation; recorded body/tagged heading; build-gated view pitch; kill/death identities and headshot result; separate position anchor and feed timestamp; coarse objective/other feed timing. The existing audit found yaw on 68.80% of full-rate rows and pitch on 43.91%. Those are sample-row rates, not percentages of time or shots.
- **Available but underused:** both fighters' tracks and yaw-source counts, signed placement series, speed and separation, existing overshoot/peak turn-rate calculations, unbracketed-versus-bracketed feed timing, and other events in the same encounter window. Prioritize these for review, with explicit denominators and source labels.
- **Research candidates:** candidate non-pawn tracks are already emitted but neither kind, lifecycle nor ownership is independently established; keep them out of the event reconstruction. Unknown `4004`/`2004`/`3001` families dominate candidate counts; `b803`/`b001`/`3006` are larger byte-volume leads. Other tagged view masks, a secondary millisecond clock, and objective packet attribution need independent controls and held-out checks before changing production playback.
- **Unavailable:** verified shot, impact, ammo, damage, recoil, equipped weapon, stance, true POV, destruction, and visibility. A kill-feed record establishes an outcome; it cannot time the shot or reconstruct a miss. View movement is not recoil. Vertical placement uses equal eye offsets from tracked feet, and the horizontal sign follows the current world convention.

Two checks on the local archive reproduced the structural coverage (86 rounds, 85.63% under candidate record envelopes) and checked fresh full-rate output for the six-round Coastline reference: 97,026 of 140,360 rows carry yaw and 60,413 carry both yaw and pitch. This is whole-track coverage, before requiring a supported target pose. Of 45 native kill rows, 40 have packet times bracketed by clock anchors and five are unbracketed. Two plant rows have inferred elapsed times without a packet timing-source label. There are 36 candidate non-pawn tracks in those six rounds.

## Implemented in Aim

1. **Shared playhead.** Both views use elapsed round time and distinguish contact (including fallback), elimination anchor, and feed time. Playback respects death cutoffs and supported pose spans; a resampled or held pose is labeled as such.
2. **Placement.** Signed left/right and low/high angles use a zero-centered plot. An axis can be unavailable independently, and paired axes use the same sampled moment. Sample histories show how placement changed over time.
3. **Comparison.** Compare both players at the same moment on identical scales, or align an engagement by elimination or contact, including across matches. The reference shows when its data is out of range and links to its own encounter.
4. **Event navigation.** The seekable list labels event provenance. Top-down tracks and Three.js share elapsed time and only show spatial evidence supported by the available tracks. Top-down tracks are available without WebGL.

The automated tests cover signed angles, zero versus missing values, sparse yaw/pitch, alignment and death cutoffs. Use [the walkthrough below](#how-to-test) for manual review and [current status](STATUS.md) for verification already run.

## Decoder follow-up

For new raw signals, use the [controlled capture protocol](CUSTOM_MATCH_CAPTURE.md). Start with contrasting single in-game actions (idle/walk, player still while a gadget moves, known view tilt, single shot versus reload, and plant versus defuse); match candidate fields by actor and elapsed time. Verify on a second independent recording and report nulls, false positives and timing residuals. Until those checks pass, keep candidates out of Aim and label the respective evidence as unavailable.

Use these acceptance checks before broadening the decoder:

1. **Clock and event grammar:** catalog candidate tail event spans separately from snapshots. Compare both sides of prep/action and post-plant resets against captured event order. Use the unused millisecond counter as an independent cross-check of the fitted time base. The heuristic two-name join does not establish a standalone death packet grammar: check adjacent packet boundaries and verify victim-only records against an independent capture before promoting them from feed-clock timing. For each event family, report timestamp coverage, timing residuals, and unmatched events; never use an extrapolated clock as an exact frame.
2. **Pose and view:** compare candidate rotations with known stationary views and independent view changes, including while the pawn is stationary. Report paired yaw/pitch coverage and held-out error by layout and build, and keep body heading and view pitch distinct.
3. **Firing and hits:** the existing `0x22`/`0x23` walker in [scan_positions.py](../research/scan_positions.py) counts record lengths; the next useful research step is a per-property, per-handle trace. Correlate candidate in-game ammo/fire changes with counted shots and reloads in the reference video, then verify on another match. A shot count alone cannot distinguish a hit from a miss. Add recoil metrics only when weapon state, timing and the measured view response are independently supported.
4. **Entities and world state:** require a player-still/drone-moving control before naming entities or attaching them to a player. Only introduce spatial anchors for objective or world-state events when the event's own location or an independently verified actor/location join is available.

## How to test

From the repo root, run `npm.cmd --prefix ui ci` once, then `npm.cmd --prefix ui run dev`. Open [the synthetic Coastline engagement](http://localhost:5173/?aimFixtures=1#aim/engagement/1?player=demo-comet&match=synthetic-01). It needs no API, replay directory, or local reference map assets. `?aimFixtures=1` is available only in the development server.

1. Pause on an early moment, step forward and back, and read the horizontal and vertical offsets for each player. Confirm that a missing axis is marked unavailable, a zero is shown as zero, and the scale doesn't change when switching players or moments.
2. Choose **MossLantern → Bank (Synthetic sparse aim review) → Round 1 vs CopperComet** as the reference. Try elimination alignment; past +0.2 s the reference should be outside its window. Switch to contact alignment to see the fallback-contact label. Open the reference link and check its match and player.
3. Select the SilverWren/VioletMoth cross-floor elimination at 75.700 s, its extrapolated feed time at 75.760 s, and the reviewed elimination at 76.000 s (bracketed feed: 76.260 s). Toggle **3D encounter** and **Top-down tracks** at the same playback time. Check that actors marked eliminated do not continue to emit aim telemetry, and that a seekable objective or locate event without a supported spatial sample does not acquire a map location.
4. For a real replay, follow [local service setup](../README.md#native-replay-and-coaching), import a match in **Aim** (use **Update matches** if it is already indexed), and repeat. Include a two-floor encounter, a replay with incomplete pitch, and a round with an objective clock reset. Check that the timeline follows elapsed round time through the reset. Packet, feed-clock, and position-anchor markers should retain their evidence labels. Older indexed windows still open, but may lack the new position and event provenance.

Automated checks: `npm.cmd --prefix ui test`, `npm.cmd --prefix ui run build`, `python -m unittest discover`. The structural scan can be repeated with `python -m research.recording_coverage "$root"`, where `$root` is the game replay directory; treat its byte counts as structural coverage, not new decoded fields.
