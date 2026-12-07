> **Historical:** superseded by [the current status](../STATUS.md).

# Spatial review, synchronized replay, and coaching

The current app is an event-review workbench. The missing product capability is reliable spatial and perspective evidence synchronized to encounters. Keep the project on the configured GitHub origin. Native replay research and a useful review session backed by user-supplied observer footage or annotations should progress independently; a partial observation source cannot pass the native ten-operator gate.

## Native gate status (met 2026-12-06)

The ten-operator gate is met for `Match-2026-12-01_19-28-07-25504` (Coastline,
six rounds). `native_tracks.build_payload` now produces a versioned
`native/1` source: ten unique usernames per round, 5 Hz tracks in metres with
optional heading, kill/plant events on a round-local clock, clustered floor
bands, a data-derived defender-preparation footprint, file-hash provenance and
per-round validation. On this match every round reports 10/10 pawns mapped,
victims stop within 2 s for 100 % of kills, all kills are under 45 m, and killer
heading is within 30° for 83–100 % of valid kills. The match-level status is
`validated`.

The native channel is promoted to first-class for replay and coaching; imported
or annotated tracks remain a separate alternate channel with their own
provenance. `python -m pytest -q` includes a real-match smoke test that skips
when the game folder is absent. The UI now ships a native replay canvas and a
coaching workspace; both read the same backend contract, and the Ubisoft
blueprint is an optional manual two-point overlay stored under
`out/calibrations/`, never a silent auto-alignment.

## Architecture and authority

1. **Sources:** immutable inputs identified by hashes: saved `.rec`, optional operator POV or tactical observer footage, and optional floor calibration/annotations. Decode offline only. Never ingest live game process state. Preserve game build and source identity; only include source code, synthetic fixtures and aggregate findings in public Git.
2. **Clock:** canonical `t` is elapsed seconds from the start of the round including preparation. Keep phase-local countdown as a label; preserve event order and source index. Clock changes, repeated timestamps and timer resets are not elapsed-time jumps. Use explicit phase/clock and video anchors with interpolation only within valid, ordered segments. Unknown absolute time stays unknown; no stretching a round to fit the event feed. Report anchor residuals and uncertainty; no nearest-event guesses presented as matches.
3. **Tracks:** use stable round actor IDs distinct from operator labels. Retain observed samples, coordinate system, source, floor/confidence status, gaps and timestamp uncertainty. Never interpolate across gaps, floors, death/spectator switches, or clock segments. Calibrated coordinates must declare units and map/build. Import one trajectory without implying the other nine are covered. Keep candidate byte hits outside the production track API.
4. **Presentation:** React/TypeScript consumes a versioned backend contract. One playback controller synchronizes event selection, video, tracks and encounter details. Keep ordinal fallback for untimed events. Ship smooth scrub and keyboard interaction first, then benchmark SVG vs Canvas for spatial rendering; do not ship GPU or compiled decoder complexity before profiling.
5. **Analysis:** compute deterministic, explainable metrics. A finding links to the observed evidence and describes coverage. Distinguish observed, inferred and unavailable. Omniscient camera/map evidence does not tell us what the player knew. Geometry without door/destruction/smoke state cannot establish line of sight. Position proximity without sight lines and time-to-react cannot establish a trade opportunity.

## Workstreams and sequencing

**A. Native decoder feasibility.** Audit frame boundaries and decompressed byte coverage independently of the original heuristic scan. Rank compact/quantized scalar candidates and entity-handle joins; compare the selected round against the other five. Use the [capture protocol](../CUSTOM_MATCH_CAPTURE.md) for stationary, walk–pause, floor transition, two moving operators, stationary-operator/drone, death, and spectator controls. Publish negative results and stop promoting a candidate if it cannot be falsified by a control. Do not conclude that all movement data is absent based on one byte signature.

**B. Synchronization core.** Build a pure Python module mapping sources to elapsed round time from explicit anchors. Require strict anchor order, named independent segments, no extrapolation, and explicit unknown results for gaps/ambiguity. Return provenance and a stated anchor uncertainty; use conservative bounds or label them as estimates. Unit-test skipped clocks, prep/action/post-plant resets, inconsistent anchors, duplicate clock labels, large gaps, out-of-range requests and deterministic round trips. No server or UI modifications in this workstream.

**C. Spatial coaching core.** Build a pure Python module for independently tested path/encounter evidence (covered time, measured distance, displacement, stops, floor transitions observed, observed same-floor spacing at encounter). Require declared metric calibration for distances and reject unsupported coordinate systems. Handle uncertain time/group alignment, gaps and low-sample windows, and avoid implying causality. Return structured observation codes, source references, omitted-metric reasons and coaching questions; no server or UI wiring yet.

**D. Integration after those land.** Add source adapters and API contract tests. First useful spatial delivery: explicit import of synchronized observer or annotated tracks with provenance, optional local POV video, and a coverage-aware encounter page. Native decode is now integrated (the gate passed; see the status above) and remains a separate channel from imported annotations. Compare encounter readouts against manually labeled review clips before exposing derived advice. User can filter main vs alternate evidence channels without losing the synchronized moment.

### Synchronization integration gate

- Keep source time and canonical time as separate fields. A clock label alone never identifies a phase or a unique event. Retain the event's ordinal link even when canonical time is unknown.
- Attach the segment name, source anchor references, and uncertainty to successful mappings; show an explicit unavailable state for the module's `inactive`, `ambiguous`, `out_of_range`, or inconsistent results. Do not seek the player to zero on an unavailable mapping.
- Distinguish reported anchor residuals and numerical round trips from real-world accuracy. Hold out a third identifiable frame or event in each segment, map it using the remaining anchors, then compare to its independently annotated time. Record source frame/tick resolution, validation error, and the proportion of events mapped.
- A video cut, a scoreboard transition, or a spectator swap opens a new segment when continuity cannot be verified. Never interpolate across the cut. The review remains readable via the ordinal timeline even without video or valid anchors.

### Spatial evidence integration gate

- A metric calibration must identify the map, build and coordinate frame. Pixel annotations remain drawable observations, but do not yield metric distances without calibration. Include coordinate uncertainty where the source supports it.
- An uncertainty interval that makes two samples *possibly* contemporaneous is not proof that they were simultaneous. Show those comparisons as possible alignments with both time bounds; reserve precise spacing claims for samples whose maximum plausible separation in time meets the configured threshold.
- Use observed path length across supported same-floor segments, with coverage and omissions alongside it. Label floors, stops and route changes as observations of sampled data. No cross-gap speed estimates or causal coaching from these observations alone.

## Definition of done

- **Native:** all available actors of a full 5v5 have independently correct identities, positions and floors. Repeated stationary points stay within a documented tolerance; known floor change is classified correctly; drone and spectator observations are never joined to operator tracks. Publish actor coverage, longest gap and timestamp error against annotated anchors. No sample-only or synthetic pass substitutes for a controlled capture and a real match.
- **Synchronization:** phase boundaries and replay seeks line up with annotated ground truth; report measured error and coverage separately. Initial target for position/event review: at most one source tick at the 95th percentile, with finer claims barred when the source cannot support them. Scrub at desktop and mobile widths with all ten tracks visible when available; profile dropped frames and p95 responsiveness using a repeatable fixture.
- **POV and coaching:** clearly distinguish omniscient vs POV mode. Show source-backed observations before, during and after the encounter. Map a suggestion back to a timestamp and explain why it might matter, with uncertainty and alternatives. Validate against blinded labels for supported metrics; unknown sight, audio, communication, destruction or gadget intel must remain unknown.

## Local performance baseline

Measured against the six-round, ten-player sample on the Windows development machine at baseline `d03b95f`, using `ReplayLibrary` directly (no HTTP, browser, media, or tracks). A fresh library instance was used for each cold decode; the OS disk cache was not cleared.

- Discover seven saved matches: 64 ms (one run).
- Decode a single round: 458 ms (one run).
- Decode six rounds: 2.43–3.15 s (three runs).
- Repeat the same cached decode: 76 ms median (ten calls).
- Switch player review: 70 ms median (ten players).

For encounter integration, measure first import separately from cached player switches and browser scrubbing. Playback should use already-loaded evidence; don't rerun the parser or rescan the library per scrub tick. Evaluate browser latency with representative ten-player tracks and actual footage before choosing a different renderer.
