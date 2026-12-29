# Parallel implementation handoff for Detailed 3D

**Active assignments** - Dispatch B0 through B6 from the [Chalet basement rebuild](CHALET_BASEMENT_REBUILD.md). Use its asset briefs and review order. R00 through R07 below are the original pilot reference for integration and testing only.

R00–R06 have an integrated [Chalet pilot and implementation report](research/RENDERING_PILOT.md). The full C1–C4 matrix and R07 release review remain open.

The following backlog records the original scope. Start at the [quality plan](RENDERING_QUALITY.md). Use the [art direction](RENDERING_VISUALS.md) and [accuracy protocol](RENDERING_ACCURACY.md) as acceptance criteria.

## Copy one assignment per agent

~~~text
Take ticket R00 in docs/RENDERING_HANDOFF.md. Read AGENTS.md, docs/README.md and docs/STATUS.md first. Confirm the ticket prerequisites exist in this checkout. Implement only the assigned scope with tests. Keep Tactical and 2D stable. Use saved evidence only. Document findings in the ticket note, including missing evidence and failed experiments. Return the change, checks, comparison results, uncertainty and exact integration request. Do not publish, push, spawn agents or change another ticket's files.
~~~

Replace R00 with one ID. Use a shared base containing these pages and the prerequisite changes. In a shared checkout, stage only owned files. In separate checkouts, return a commit or patch including new files. Check for local UI dependencies, caches and the parser before promising replay results. Run synthetic controls when private assets are missing. Never copy private evidence into Git.

## Dispatch order

With three workers, launch R00, R01 and R02 together. R00 stays integration owner throughout. After the contract lands, R03–R06 can develop independently with synthetic inputs. With fewer workers, do R00 and R01 first. No visual ticket needs to wait for new footage to start. Evidence gaps limit claims and precision.

| Ticket | Exclusive ownership | Deliverable and rejection test |
|---|---|---|
| R00 · integration | Match Review controls, EngagementView, Theater3D, MapModel, Activity3D, shared types for presentation, test registration and shared docs | Trace actual render paths. Add a separate quality switch, stable test hooks and disabled-by-default feature flags. Demonstrate parity with flags off, including switching back mid-seek. Reject if changing quality moves camera, cursor, floor, actor or selected encounter. |
| R01 · capture | New ui/scripts/render-quality.cjs and capture fixtures | First capture the unchanged app. Export deterministic shots and performance logs below. Repeat a control twice to measure noise. Reject partial loads, wrong rounds and silent substitution of synthetic data. |
| R02 · calibration | New research/rendering/ checks and tests, docs/research/RENDERING_CALIBRATION.md | Audit map, track and camera alignment against the accuracy protocol. Return residuals, holdouts and a discrepancy list. Do not refit production geometry here. Include a deliberately shifted or reflected control and a missing-label control. |
| R03 · surfaces | New aim/theater/quality/surfaces/ under ui/src and its assets | Resolve reviewed floor regions and existing finish inputs to materials. Show a neutral fallback and a cut opening. Reject texture drift while orbiting, wall markings baked into floors or changes to plan geometry. |
| R04 · landmarks | New aim/theater/quality/landmarks/ under ui/src and its assets | Build two identifiable prop variants using existing projected footprints. Return bounds and provenance. Test rotated footprints, ghost floors and distant simplification. Reject any new picking target or implied unverified cover. |
| R05 · light and output | New aim/theater/quality/lighting/ under ui/src | Supply a switchable light rig and contact treatment. Compare neutral, lit and lit with contact. Test isolated floors and cut rewind. Reject stale shadows or any second owner of the frame loop. |
| R06 · figures | New ui/src/three/quality/ and figure assets | Provide an optional figure using current rig inputs. Show distance transitions and supported poses from front, side and overhead. Reject any movement of the replay anchor, aim origin or hit proxy. Test unknown stance and gaps. |
| R07 · release review | R01 owner after integration, docs/research/RENDERING_REVIEW.md and ignored results | Run blind comparisons, performance, adverse cases and second-map checks. Report regressions by feature flag. R00 publishes the decision and reconciles shared docs. |

Use unique test files such as ui/scripts/test-render-r03.mjs. For example, run `node --experimental-strip-types --test ui/scripts/test-render-r03.mjs` from the root. R00 alone edits the package test list. Each worker writes docs/research/rendering/Rxx.md unless an explicit report path is listed. R00 consolidates decisions, known issues, capture needs, status and index. If a fix needs another owner's file, send a minimal call-site example and failing case to that owner.

## Contract to freeze before integration

These names are proposed. R00 publishes the actual types and a tiny synthetic story before fan-out. Use existing domain types by reference. Avoid a second map, clock or actor model.

- **View** holds quality (tactical or detailed), independent camera preset, effective floor state, cutaway, selected actor, elapsed round seconds, cache rate and debug feature switches. Use renderQuality for the new setting. Keep the existing preset field for cameras and the existing tactical flag for camera-dependent visibility. A clean HUD is independent of quality and depth mode.
- **Scene inputs** are read-only resolved transforms, floor identifiers, active openings and sampled actor state. R00 converts coordinates once at the existing boundary. Children consume parent-local geometry or explicit world transforms with units stated. A floor-local child must not add the floor elevation twice.
- **Outputs** are optional visual subtrees or material descriptors plus bounds, asset identifiers and a reason when unavailable. R00 replaces the corresponding visual once. Never stack two coplanar floors or draw both figures. Preserve original pick proxies, noReferenceRaycast and recapProp semantics. Test identical cursor pivots and DOM badge occlusion before and after decoration. R03–R06 each supply a standalone preview fixture and a cleanup function for resources they own.
- **Lifetime** keys include map revision, floor and relevant changing state. Invalidate on seek, rewind, floor switch, quality change and async completion. Discard stale loads after navigation. Dispose unique resources on replacement and release shared ones only after their last user. A failed asset reverts locally without losing replay context.

## Capture contract for R01 and R07

Start from the browser setup in [aim-shots](../ui/scripts/aim-shots.cjs). The [review checker](../ui/scripts/review-visual-check.cjs) covers UI contrast and layout. Neither is proof of 3D accuracy. Write under ignored out/render-quality/<revision>/<ticket>/<case>/. Keep a manifest beside each PNG and a CSV of frame times.

| Case | Procedure | Evidence |
|---|---|---|
| C1 · Chalet | Three locked cameras × three elapsed times × two cache rates × two quality modes | 36 matched frames per revision. Compare like rates and cameras. Add a rewind from 137.47 to 116 and compare against cold 116. |
| C2 · isolation | Repeat the 122 s oblique shot with only surfaces, landmarks, lighting or figure enabled, then all together | Identify the change responsible for each gain or regression. For figure shots, ensure the selected actor is actually in frame. |
| C3 · stress | Orbit slowly across a thin edge, cross a distance threshold twice, toggle isolated/all floors, hide HUD, seek across a gap, remove one asset | Short recording, event log and stills at each fault. Check shimmer, popping, x-ray cues, restored state and missing-data behavior. |
| C4 · transfer | Pick a documented Clubhouse interior/exterior pair and a map with no new assets. Freeze their IDs, builds and cameras before tuning. | Verify fallback, exterior scale and floor separation. Record unsupported cases instead of substituting another scene silently. |

Manifest fields include revision, browser and GPU, viewport in CSS pixels, device ratio and actual drawing-buffer size, build, source ID, cache version/rate, elapsed seconds, feed label, floor, selected actor, camera position/quaternion/projection and target, feature flags, loaded assets and missing fields. Save projection after controls settle. Wait for expected map, clock, textures, fonts and stable rendered frames, explicitly invalidating demand frames as needed. A fixed delay alone cannot establish readiness.

Measure active playback separately from paused idle. Warm up shaders once, use the same scripted path and alternate preset order. Sum draw calls across all passes per displayed frame. Log CPU frame intervals separately from GPU timer results, marking unavailable GPU queries unknown. Report each run, median p95, worst hitch, cold load, and resource counts after ten switches. Counts are not GPU bytes. Do not compare software rendering to hardware runs.

## Merge and rollback

R00 first lands the inert switch and capture hooks. R01 repeats Tactical before enabling anything. Integrate R03, R04, R05 and R06 one at a time, rerunning C2 and the affected tests after each. Run full C1–C4 on the combined result. Keep the offending feature disabled if it fails. A map alignment failure goes to a separate evidence-backed correction with its own 2D and passage audits. Do not hide it by nudging decoration.

Each handoff must name the base revision, files, new dependencies and rights, commands and skips, fixture IDs and sample counts, before/after results, known failures, fallback and the next owner's action. A screenshot alone cannot close a ticket.
