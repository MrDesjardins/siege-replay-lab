# Rendering quality plan · 2026-12-28

**Current direction** - The [Chalet basement rebuild](CHALET_BASEMENT_REBUILD.md) supersedes the original one-room and material-first sequence below. The pilot failed visual review. Require three recognizable furnished rooms before further shader tuning. Keep the performance and accuracy gates.

The opt-in Chalet B pilot is implemented. See the [pilot results](research/RENDERING_PILOT.md) for browser captures, saved-round checks and open release gates.

**Proposed first release** — An optional Detailed preset for 3D Match Review. Keep the current simplified Tactical preset as default and preserve 2D. A reviewer should recognize the room with labels hidden, find the selected player immediately and see an estimated opening from above and at shoulder height. Start with one room before committing to map-wide asset work.

## Start here

| Goal | Working document | First result |
|---|---|---|
| Improve the image | [Visual guide](RENDERING_VISUALS.md) | A matched contact sheet showing what changes contrast, scale and depth |
| Check fidelity to Siege | [Accuracy protocol](RENDERING_ACCURACY.md) | Separate scores for data placement, map fit and independent footage |
| Assign work | [Parallel handoff](RENDERING_HANDOFF.md) | Launch R00 integration, R01 baseline and R02 calibration together |

## Reference review

- [Saethus](https://x.com/Saethus/status/2137290261289972174) explicitly credits replay files in the original post. Reviewed ten samples about six seconds apart from the 57.7 s clip at 720p. Around 6–12 s, the bench, tools, character pose and local light give scale to a frozen close-up. At 18–24 s the tiled and wood areas remain distinct as overlays disappear. At 36 s the clip shows five views together. At 42–48 s cutaways retain exterior context and pools of light. The build, asset sources, renderer and accuracy of individual effects are unknown. Replies were not verified. This is a visual reference, not independent ground truth for our matches.
- [R6TV Lair round 11](https://r6tv.online/watch/9115/3/11) groups rooms and HP with rosters and exposes floor, FOV, layout and hide-interface controls. [Spawnpeeks](https://r6tv.online/spawnpeeks) offers time windows and separates indoor kills from runouts. Reviewed the public interface on both pages, without testing paid features or validating their classifications. Borrow the idea of keeping details off the map and use an indoor-to-outdoor angle as a stress test.

## What to improve first

The strongest lesson from the clip is that the map remains legible as the camera changes scale. Aim for an architectural model at a distance, a recognizable room at mid-range and a readable pose near the player. Keep the same proportions and landmarks across those views. Reserve saturated color for tactical information. Let material, light and silhouette carry the environment.

| Observation or risk | First experiment | Decision |
|---|---|---|
| The [canvas](../ui/src/aim/theater/Theater3D.tsx) starts about 64 m from the scene centre. Fog starts at 18 m. Camera controls can immediately change that distance. | Log actual depth at the selected room. Compare fog on/off at overhead, oblique and side angles with identical exposure. | If distant wall edges recover, test camera-relative fog beyond the active floor. If the room still looks flat, inspect key/fill separation on gray geometry. |
| Thin stripes or borders may break up during an orbit despite antialiasing. | Compare the same slow pan at fixed DPR with filtered stripes, then a higher-resolution diagnostic render downsampled to the same display size. | If resolution helps only the stripes, fix filtering locally. Consider a higher DPR option only for a measurable broader gain within budget. |
| Richer materials could emphasize a misplaced prop or player. | Overlay source outlines, sampled roots and displayed feet on an untextured scene. Inspect residuals before adding bevels or contact shading. | Route discrepancies to calibration. Never compensate through camera offsets or decorative transforms. |
| A figure may look convincing but imply more precision than the replay supports. | Freeze a turn, a stance change and a stair transition. Compare recorded position, visual floor correction, body orientation and camera origin separately. | Keep supported cues. Mark estimated camera and pose clearly. Leave unsupported information unknown. |

These are testable hypotheses from source inspection. No current image defect or improvement has been measured.

## Three review rounds

1. **Geometry and image formation.** Lock [Chalet R9](WALL_STATE_RESEARCH.md#chalet-wine-cellar-round-9), match 8230d3118d69f230, build 10079330, at 5 Hz and full rate. Freeze cameras and the 116, 122 and 137.47 s elapsed shots before tuning. Capture the original, a neutral gray version and the fog control. Record every mismatch with its coordinate space. Finish when a second capture reproduces the first and unexplained differences are listed.
2. **Art and motion.** Review individual material, landmark, light and actor changes before combining them. Inspect at normal playback size and in motion. Repeat from the same camera with labels off. Keep hazard and uncertainty cues. Return a rejected variant with its cost and reason. If only close shots benefit, restrict the effect to close zoom.
3. **Transfer and release.** Repeat on a Clubhouse exterior angle and stacked floors, then an untouched map. Track authoring hours, unique assets, reuse and missing evidence per room. Keep existing 2D, Recap, Blueprint and Custom behavior under regression tests. Expand to another map only after the transfer case passes. Multi-POV playback and smoke simulation remain separate projects.

## Release scorecard

Proposed targets for an opt-in pilot. Record pass, fail or unavailable per row with a link to evidence. Unavailable evidence never counts as a pass.

| Gate | Required result |
|---|---|
| Visual preference | Five reviewers familiar with the map see randomized, unnamed A/B pairs. At least four prefer Detailed for room recognition and depth. Record why, including distracting detail. |
| Tactical usability | On separate counterbalanced shots, at least four of five correctly name the room and selected team. Median time to locate the opening must be no slower than Tactical. Score errors separately. This small panel guides the pilot only. |
| Placement | Pass the [automated invariants](RENDERING_ACCURACY.md#pilot-cases-and-promotion) and disclose unresolved alignment. No new blocked lanes, false continuity through gaps or change to inferred events. |
| Independent accuracy | Publish claim-specific results by build only where held-out evidence supports them. Without footage the pilot can ship as an illustrative reconstruction. It cannot claim verified POV, breach shape, player visibility or real-world precision. |
| Performance | At 1920 x 1080 CSS pixels and fixed device ratio 1 on a named machine, median of three 30 s active-run p95 frame intervals below 33 ms in Detailed. Tactical regression at most 5% against the pre-change baseline. Report higher-density screens separately. |
| Resilience | Pass C1-C4 in the [handoff](RENDERING_HANDOFF.md), including failed assets and rewind. Verify no accumulating resources after warm-up. Test quality switches while paused and playing. |

Run npm.cmd --prefix ui test and npm.cmd --prefix ui run build from the root for implementation. Include [timed opening tests](../ui/scripts/test-vector-plan.mjs) and browser evidence. Run python -m unittest discover for Python changes. Keep raw evidence under ignored out/.

**Planning review, 2026-12-28.** Inspected reference samples, public interfaces, renderer paths, tests and saved-case notes. Reviewed the plan for visual quality, accuracy and integration conflicts. Checked local documentation links. No renderer changes, new captures, game comparisons, reviewer scores or benchmarks yet.
