> **Historical:** superseded by [the current status](../STATUS.md).

# Siege Replay Lab — product and engineering plan

## Target

A local Windows workbench for selecting saved `.rec` files, reviewing any recorded player, and understanding each round from that player's point of view. The target experience is a synchronized timeline, ten-player paths and positions by floor, encounter review, and coaching backed by replay evidence.

## Architecture

- **Decoder:** Keep the Go `r6-dissect` adapter for existing event extraction. Investigate raw position extraction separately, with explicit build and entity coverage. Preserve source provenance and independent raw evidence.
- **Analysis:** Python standard library for the current local data service and evidence rules. Separate extraction, normalization and decision evidence. Move hot decode loops to Go as needed; measure on real replays before replacing ordinary orchestration code.
- **UI:** TypeScript + React and Vite, behind the local service; SVG for an accessible, interactive first timeline, with Canvas/WebGL for high-density spatial rendering when validated tracks exist. No raw replay parsing in the browser. Serve compiled UI and API from one loopback origin.
- **Spatial contract (later):** versioned round-local time, actor key, coordinates, floor, sample source and validity; separate camera orientation and independently verified visibility. Distinguish omniscient map overlays from perspective evidence. Preserve gaps; never bridge unexplained teleports, deaths, spectator transitions or floor ambiguity.

## Build order and gates

1. **Inventory and usable review:** Discover selectable matches under a configured Siege replay root. Parse an explicit selection; reject paths outside the root. Select any decoded player, navigate rounds, scrub events, show elimination context and grounded review questions. Verify on the supplied six rounds, every roster member and missing/unsupported data. Display the exact coverage available for each replay.
2. **Position ground truth:** Decode actor identity, round clock and repeated coordinates for ten operators. Validate on a stationary control, known route/floor change, drone separation, and a real 5v5. Require per-actor coverage and drift/dropout reporting before calling it a movement track.
3. **What the player knew:** Correlate view orientation, cover and line of sight with map/build geometry, plus observed intel channels as available (pings, cameras, audio, team comms). If a channel is not recorded or validated, report it unknown. Map-level proximity alone cannot establish visibility, tradeability or player knowledge.
4. **Premium encounter review:** Compare positions, floor and angles at selectable encounters; show a synchronized before/after with evidence-linked coaching and alternatives. Benchmark decoding and playback, verify keyboard interaction, and validate that changes in supported input change the conclusions correctly.

Gate 1 can ship independently; gates 2–4 remain required for the full objective.

## Phase-one handoff contract

The local service exposes `GET /api/matches` → `{matches: [{id, name, files: string[]}]}` and `POST /api/matches/{id}/decode` with `{files?: string[]}` → `{id, name, players: string[], recordingPlayer: string|null, rounds: [{number, site, players: [{name, side, operator}], events: [{kind, clock, seconds, actor, target}], score: {own?: number, enemy?: number}, ...}], coverage: {positions: boolean, visibility: boolean}}`. `GET /api/matches/{id}/review?player=<name>` → `{player, rounds: [...]}` following the field names in `review.py` (`round`, `side`, `operator`, `won`, `personal` and so on). Each round review includes `insights[]` with `{code, label, fact, review_question, event_index, clock, source}`. `event_index` is the zero-based index in the source round's `matchFeedback`; retain order and use it for linking when the API publishes the full event stream. The review applies to the latest successful decode of that match. Errors use `{error: string}`. The timeline uses event order; countdowns can reset during a round and are labels, not a globally monotonic axis.
