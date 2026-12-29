# Rendering accuracy protocol

The [pilot results](research/RENDERING_PILOT.md#placement-and-timing) cover saved Chalet R9 at both cache rates, with the indexed encounter window reported separately.

Part of the [rendering plan](RENDERING_QUALITY.md). This is a proposed test procedure. No new footage, accuracy measurements or decoder support are implied. A more convincing image makes an unsupported sightline or position easier to believe. Keep the evidence visible even in a clean view.

## Separate three questions

1. **Did we draw the data correctly?** Compare decoded samples, scene transforms and projected pixels at the same elapsed instant. This can be automated today.
2. **Does the static reconstruction fit saved matches?** Compare reviewed plan landmarks and held-out traversals. A reliable crossing can challenge an obstruction at that time. It cannot identify the shape of a hole or prove every unvisited wall is solid.
3. **Does the result match the game?** Compare independent game footage with the corresponding saved round. Record which features the footage can resolve. A first-person clip can establish the order of doorways passed without establishing absolute XYZ. Never turn a screenshot match into a claim about what an opponent saw.

Report each question separately as passed, failed, unresolved or unavailable, with counts. Agreement between two views sharing a transform only answers part of question 1.

## Shared evidence packet

Before tuning anything, freeze a case list. Keep raw clips, replays, labels, screenshots and diagnostic rows under ignored `out/render-accuracy/`. Only publish aggregate results and reproducible test logic. Each worker returns one row per case and instant with these fields, leaving unavailable values null.

| Group | Fields |
| --- | --- |
| Identity | Case ID, build, map revision, source-file hash, round, stable actor ID, extraction version, sample rate, commit |
| Time | Phase, elapsed seconds, source tick, HUD text, clip frame and presentation timestamp, alignment uncertainty |
| Scene | Raw and sampled XYZ, position evidence, floor ID, displayed foot Z, yaw and source, pitch and source, stance evidence, death state |
| View | Preset, floor mode, cutaway, camera transform, projection matrix, viewport in CSS and buffer pixels, pixel ratio |
| Comparison | Independent label and source, expected range, actual value, signed residual, outcome, exclusion reason |

Join on source identity and actor ID before time. Record the coordinate convention and units with every export. Keep calibration cases separate from evaluation by match, not adjacent frames. Label clips before showing the annotator predicted events. If two labels disagree, preserve both bounds and mark the interval ambiguous.

## R02 calibration work

The [handoff](RENDERING_HANDOFF.md) assigns these three analyses to R02. They can run independently on the same frozen cases. R02 owns the combined report.

### A. Map alignment and architecture

- Start from [map research](research/MAP3D.md), [reviewed plans](research/MAP_SVG_PLAN.md) and [displayed geometry](../ui/src/aim/theater/displayedPlan.ts). Trace one point from source sheet through map XY into both plan and scene. Test axis signs, units, floor index, rotation and inverse transform. A round trip alone can hide a mirrored plan, so check an asymmetric corner and a known direction.
- Per pilot floor, aim for at least eight widely spaced reviewed landmarks, including door jambs, stair landings and exterior corners. Reserve at least four unseen points for evaluation. Keep the existing transform as control. Only fit translation, rotation and uniform scale when the calibration points support it. Never warp a room to route a track around a wall.
- Report held-out horizontal distance in metres only where the reference has independent world coordinates. Otherwise use sheet pixels or image pixels and state the reference resolution. Plot signed XY offsets. A common offset suggests origin error, increasing error with distance suggests scale or rotation, and one cluster suggests local geometry. Check level heights separately at both ends of each stair.
- Re-run the existing crossing audit on the same matches and denominator. List new blocked lanes, wall types, repeated independent crossers and missing coverage. A new unexplained blockage stops promotion of that geometry. Decorative trim, furniture and shadow proxies must leave the analytical plan, movement and breach estimates unchanged.

### B. Player placement and motion

- Compare [sample evidence](../ui/src/aim/theater/sample.ts), [actor transforms](../ui/src/aim/theater/Theater3D.tsx) and [stance logic](../ui/src/lib/stance.ts). At an observed row inspect raw XYZ, sampled pose, rendered root and foot contact separately. The actor root uses sampled XY and visualFootZ. Log the Z correction instead of substituting it for recorded height.
- Test stationary turns, crossing a doorway, stairs, floor isolation, death, missing yaw, a track gap and a seek from either side. Check stable identity through overlaps. At equal times compare direct seek, forward play and rewind. Never smooth through a gap, silently snap XY to a room, or let an animation move the replay root.
- Compare supported heading using the shortest circular difference, including 359° to 1°. Score body heading and view direction separately. A retained visual orientation is not a measured heading. Check [build support](research/GAME_BUILDS.md) before scoring. Exclude unknown intervals from accuracy denominators and report their duration separately.
- For footage, score floor and room agreement at identifiable landmarks, crossing order, and stance confusion counts by independent hold. Report transition timing separately. Do not infer metric player error from a single uncalibrated view. A camera on a player's head does not label their foot position.

### C. Timing, camera and dynamic state

- Use [clock logic](../ui/src/aim/theater/clock.ts) and the [capture checklist](CUSTOM_MATCH_CAPTURE.md). Within each uninterrupted phase use two distinct, independently visible events to align clip time to replay elapsed time. Check a third unused event for drift. Split at edits, pauses and clock resets. Without adequate anchors, report order or a time interval only. Never use the event being scored to synchronize itself.
- Match viewport, aspect, crop and FOV convention before comparing pixels. For a pinhole camera convert horizontal FOV to vertical using twice the arctangent of the tangent of half the horizontal angle divided by aspect. Keep ADS, spectator and free-camera cases separate. If lens or camera origin is unknown, mark the view approximate.
- Project held-out visible corners through the captured view and projection matrices. Compare against manually marked image coordinates after accounting for letterboxing. Report median and worst pixel error and percentage of image height. Check near-wall clipping, off-screen labels and depth occlusion separately. The [current 1.6 m eye height](../ui/src/aim/theater/sample.ts) is assumed. Candidate crouch and prone poses do not calibrate the camera.
- Label intact, partial damage, visible gap and traversable passage separately. Bound change time between the last clear before-frame and first clear after-frame. An occluded interval remains unknown. Keep charge, estimated opening and later crossing separate on screen. A static ray test cannot verify player visibility.

## Pilot cases and promotion

| Case | Required comparison | Evidence limit |
| --- | --- | --- |
| [Chalet R9](WALL_STATE_RESEARCH.md#chalet-wine-cellar-round-9), build 10079330 | At both rates inspect 116 s, just before and after 120.968464 s, 122 s and 137.47 s. Seek back to 116 s. Verify both jambs, the crossing and cleared future state. | Charge end estimates an opening. The plant reset at 99.6 s makes the countdown unsuitable as a join key. |
| [Oregon R01](research/STANCE.md), build 10050079 | Replay the six action transitions and retain the conflicting prep label near 0:30 as a separate case. | Player-reported HUD labels only. Independent timing and eye height remain open. |
| [Lair controls](research/LAIR_MOVEMENT_CONTROL.md) | Separate looking up or down, movement and drone intervals. Check which entity supplies the pose. | A camera change does not establish pawn movement. |
| [Stair review](research/map-detail/nighthaven.md#lab-stair-display-review-2026-12-14) | Compare the southwest flight and both landings in plan, oblique and side views. | Sheet and track disagreement remains unresolved pending independent evidence. |

**Proposed automated tolerances** apply only to identical inputs and camera matrices. Require equal IDs, evidence classes, floor assignment and event order across presets, root XY within 1 mm of sampled XY, and projected anchor drift at most one CSS pixel. Compare before pose animation. Explicitly test unknowns. These are implementation checks, not estimates of game accuracy.

**Independent evaluation** reports sample counts, eligible duration, missing coverage, median and maximum residual by build, floor and motion class. Include p95 only for at least 20 independent cases. Set per-source tolerances from reference uncertainty before opening the held-out set. If uncertainty exceeds the intended claim, leave it unresolved. A prettier preset can pass rendering checks while its camera remains labeled approximate.

Run `npm.cmd --prefix ui test` and `npm.cmd --prefix ui run build` from the root for UI changes. Start with [camera](../ui/scripts/test-camera-nav.mjs), [stance](../ui/scripts/test-stance.mjs), [map details](../ui/scripts/test-map-details.mjs) and [timed plan](../ui/scripts/test-vector-plan.mjs) tests. Run `python -m unittest discover` for changes to extraction or map generation. Report skipped cases, unavailable assets and the exact checks run. Record new findings in the relevant research page and update the capture checklist only when evidence needs change.
