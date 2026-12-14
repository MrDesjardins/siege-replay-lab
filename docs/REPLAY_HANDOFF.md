# Replay work handoff

**Status 2026-12-14:** A–H landed in this branch and I completed the local integration and release review. The table below stays as the original assignment record; do not hand out these IDs again without a new decision. See [current status](STATUS.md) for what shipped and what remains diagnostic.

Pick **one ID per model**. Start A, B, C and D independently. With one model, start A. With two, start A and B. These were assignments to give out, not work already in progress.

## Copy this prompt

~~~text
Take assignment A from docs/REPLAY_HANDOFF.md in Siege Replay Lab. Read AGENTS.md, docs/README.md and docs/STATUS.md first. Confirm this checkout contains the handoff and research scripts. Read the shared rules and your assignment, then implement it through tests and documentation. Work only on that assignment. Use saved replay evidence and keep missing data unknown. If local captures are absent, run synthetic controls and explicitly name the checks you could not run. Return the changed files, evidence and denominators, exact checks and skips, remaining uncertainties, and any contract the next model needs. Do not publish, push or start other agents.
~~~

Replace A in the first sentence with the ID you want. Start new checkouts from the local commit containing this page, not an older remote branch. Confirm with `git log -1 --oneline -- docs/REPLAY_HANDOFF.md`. Later assignments also need their prerequisite changes. Raw matches, generated results, the local parser executable and UI dependencies may be absent in another checkout.

| ID | Deliverable | Start after | Primary files |
|---|---|---|---|
| A | Parser crash and attribution fixes | Now | [parser.patch](../parser.patch), parser tests |
| B | Attacker spawn groups in Match Review | Now | [round_lab.py](../round_lab.py), [RoundLab](../ui/src/components/RoundLab.tsx) |
| C | Pure scoreboard reader and discrepancy report | Now | New research/native/scoreboard.py and dedicated tests |
| D | Candidate clock and packet timing comparison | Now | New research/native/tick_clock.py and dedicated tests |
| E | Optional orientation-only data | D for clock interface | [extractor](../research/native/extract.py), [native tracks](../native_tracks.py) |
| F | Scoreboard and objective diagnostics | A, C, D | [server](../server.py), Decode diagnostics |
| G | Format, settings and duplicate warnings | B, D, F | Header reader, server, library UI |
| H | Entity and world-state controls | Independent research | New probe and [world-state research](WALL_STATE_RESEARCH.md) |
| I | Integration and release decision | After selected changes | Cache revisions, end-to-end checks, status |

## Shared starting point

- [Evidence and limitations](research/REPLAY_FOLLOWUP.md) contains the measurements. [Field list](research/REPLAY_INVENTORY.md) covers the original inventory. [Controlled captures](CUSTOM_MATCH_CAPTURE.md) lists missing external evidence. Only research and tests landed in this handoff. No feature in the table should be assumed shipped.
- Use independent checkouts for parallel changes when available. Coordinate shared files before editing. Give each task its own tests and topic documentation. Add a short, uniquely labeled entry to [status](STATUS.md) and have the integrator reconcile overlapping entries. Keep ignored out/ artifacts under distinct names. Do not edit the nested health-reference repository. Follow AGENTS.md for worktree cleanup.
- No direct access to the running game. Separate feed order, displayed countdown, raw tick, table seconds, elapsed round time and supplied video. Preserve provenance, missing reasons and build gates. No inferred player position from a text label. Never use display-name fallback for ambiguous identities.
- Run from the repo root. Python changes require `python -m unittest discover`. UI changes require `npm.cmd --prefix ui test` and `npm.cmd --prefix ui run build`. Run focused tests first, check touched Markdown links, then record actual results. Include synthetic cases so missing private files never turn into an apparent pass.
- Use `python -m unittest test_replay_probes` and `python -m research.replay_cases` for preflight. Use `python -m research.replay_cases --case 34013 --paths` locally for one path. Add `--root "path to MatchReplay"` if needed. Paths are private. The locator matches build, table length, mode and round number. Verify content before use. Never silently select an ambiguous result. Missing cases indicate coverage gaps.
- The saved corpus rotates. Record parser revision, build, files attempted, successful parses and rejected cases on every rerun. Original baseline was 112 raw files, 109 successful JSON parses, 1,000 player-rounds on 10050079. Do not bake these numbers into general production tests.

## A — Parser reliability

**Implement** in the tracked patch against pinned upstream e6c2ca80f7f895e320ca0f8ded0f30136888ffac. Follow [build instructions](../README.md) and [release build](../scripts/build-release.ps1). Build a separate test executable under ignored out/. The older local executable lacks the existing patch's unknown-victim guards. Rebuilding alone still leaves a short-scoreboard crash.

1. Test missing kill victim, killer, standalone death and objective actor lookups. Preserve feed events. Never index -1, default an unknown name to slot zero, or assume scoreboard length and roster order match. Suppress unsupported stats while preserving valid feed data.
2. Reconcile winner flags with a unique supported score gain. An objective actor cannot override it. Leave ambiguous outcomes unresolved in the app and suppress unsupported win reasons. Check existing consumers of won, stats and 1vX.
3. Add patch-level Go regressions and Python consumer tests. Verify a clean patch apply and compile. Exercise 32761, 74450 and 68985. Earlier diagnostic builds returned 8, 49 and 55 feed records respectively. Check 31731 and 17088 for miscredited stats and 34013 for contradictory winners. Compare unchanged files against the original parser and report differences. Pass partial-data behavior to F. No binary in Git.

**Landed 2026-12-14.** F should follow the [partial-data contract](research/PARSER_RELIABILITY.md#contract-for-consumers-f) and needs a rebuilt parser. No win condition or objective actor is available on build 10050079.

## B — Attacker spawn groups

**Implement** an optional nullable attack spawn label per Round Lab player. Read the existing [review](../review.py) extraction, extend [types](../ui/src/types.ts) and render compact groups in RoundLab with existing player-focus behavior. A known Attack role and nonempty text are required. The parser substitutes site for defenders. Keep unknowns visible and avoid location markers or fabricated jumps. Leave the other server roster projection alone unless needed.

**Check** multiple players sharing a label, multiple groups, unknown side, missing labels, old payloads and a side swap. Verify narrow and desktop layout when possible. In the original set 498/498 attack rows had text, 88/102 labeled rounds had multiple groups. Confirm R05 case 34013. Document in [Match Review](MATCH_REVIEW.md).

**Landed 2026-12-14.** See [attacker spawn groups](MATCH_REVIEW.md#attacker-spawn-groups) for the field, the checks and what remains.

## C — Scoreboard reader

**Implement** a pure build-gated reader using [the probe](../research/replay_scoreboard.py) and [prefix identity logic](../research/native/player_health.py). Return per-player per-field baseline, last observed value, signed change, explicit writes in file order, coverage and rejection reasons. Keep identity keys internal. Reject duplicate references, ambiguous names/profiles, truncated blocks, missing baseline and unsupported builds. Do not derive a reference by subtracting one. Preserve decreases and unknown writes. No app wiring yet.

**Check** the five ordered tags and explicit updates, repeated values, lost updates, mismatched IDs and same-match adjacent profile controls. Run `python -m research.replay_scoreboard`. Investigate the five score gaps, two fourth-field gaps and 27 feed kill disagreements. Compare against deliberately wrong profiles as described in the [control study](research/REPLAY_FOLLOWUP.md#wrong-profile-control). Hand F a tested interface. Keep assists, score and the fourth field labeled as candidates.

**Landed 2026-12-14.** F should call the functions documented in [the scoreboard reader page](research/SCOREBOARD_READER.md#interface).

## D — Clock and packet comparison

**Implement** a bounded build-specific reader using [inspect_header](../research/replay_inventory.py), [timer groups](../research/native/player_health.py) and the [timing study](../research/replay_timing.py). Expose raw tick lookup, phase-local origins, validity and missing reasons. Compare dense group containment with the current offset interpolation. Separate the nearly one-second label offset from elapsed calibration. Reject malformed counts, invalid ticks, ambiguous phases, unmatched packets and non-monotonic data. Keep production timing unchanged.

**Check** the [reproduction commands](research/REPLAY_FOLLOWUP.md#reproduce). Report median, p95, maximum and retained counts by mode and phase against the same held-out anchors. Test 36067, 34013, 6517, 10233 and 17737. Include repeated labels, resets to zero, missing groups, pauses and truncation. Return a proposed interface to E and F. No Custom playback promotion without synchronized validation.

**Landed 2026-12-14.** E and F should start from the [proposed use](research/TICK_CLOCK.md#proposed-use-by-e-and-f); G can use [`read_header`](research/TICK_CLOCK.md#read_header). Production timing is unchanged.

## E — Orientation independence

Add optional raw rotation rows for observed yaw/pitch outside position support. Retain tick, field, sampling basis and gaps. Do not extend a position track, shift a death cutoff or invent an eye location. Preserve existing full-rate rows. Check empty XYZ, large gaps, turns past a position endpoint and legacy payloads. Recount omitted samples against the recorded cohort of 876 pawn-rounds. Coordinate extractor versioning with I. Keep Aim metrics unchanged unless separately validated.

**Landed 2026-12-14.** Full-rate rounds carry [`rotationOnly`](AIM_API.md#10-rotation-only-rows-rotation-only1); [counts](research/REPLAY_FOLLOWUP.md#rotation-only-rows). `EXTRACTOR` is unchanged: the schema name is in the full-rate cache key only ([decision](DECISIONS.md#2026-12-14---keep-rotation-without-a-position-outside-tracks)).

## F — Evidence diagnostics

Integrate C and D behind optional local Decode diagnostics with A's partial roster handling. Display disagreements and missing reasons. Separate a possible objective counter change from the next timer reset. Check 32498, 17222 and 22548 without a feed plant, 19090 and 40916 without a later group, and 34013 with conflicting actors. Test no subsequent group, interruption and disable controls. Do not assert planter, carrier, start, assist victim or KOST. No new coaching or Live dependencies. Verify old cached payloads and private-ID redaction. Flag or suppress counter/feed comparisons on [match type 13](research/SCOREBOARD_READER.md#patched-parser-rerun), and never call [`open_clock`](research/TICK_CLOCK.md#read_header) on a request path.

**Landed 2026-12-14.** See [Decode diagnostics](DECODE_DIAGNOSTICS.md). G can reuse `read_header` there; I should read the [open items](KNOWN_ISSUES.md#decode-diagnostics-limits-2026-12-14).

## G — Match metadata

Use D's bounded header access. Preserve repeated settings in order, display round format and overtime context and flag possible duplicates by native match, round, perspective and file revision. Preserve distinct perspectives and never merge or delete automatically. Test copied folders, renamed files, changed bytes, missing IDs, DST and local time conflicts. Do not apply a fixed eight-hour adjustment or infer roster size from capacity.

**Landed 2026-12-14.** See [match metadata](research/MATCH_METADATA.md). Library scans use `read_metadata`; `context` carries format, overtime, ordered settings, inferred offset and a folder-time conflict; `duplicates` flags a repeated match, round and perspective. Nothing is merged or deleted. I should keep capacity out of roster counts and read the [metadata limits](KNOWN_ISSUES.md#library-metadata-is-header-evidence-only-2026-12-14).

## H — Native research

Start with [recording coverage](RECORDING_COVERAGE.md), [Custom inspection](CUSTOM_3D.md) and the existing structure probe. Inventory stationary and moving candidates separately. Compare labeled controls against no-action cases and report ownership ambiguity, false positives, misses and timing coverage. Separate static reference geometry from observed changes. Deliver a reproducible probe and evidence report. Leave unsupported fields unknown when independent captures are missing.

**Landed 2026-12-14.** See [the evidence report](research/ENTITY_WORLD_STATE.md). Nothing is ready to wire: no class, owner or wall state is verified, and the [plant marker](research/ENTITY_WORLD_STATE.md#post-hoc-plant-marker) needs a labelled capture.

## I — Integration

Merge in dependency order. Check native extractor cache keys, Aim metric/index revisions and old links before changing any published time or sample basis. Run Python and UI suites, production build and local Markdown checks. Verify Decode, Review, Aim, Live and Recap use a consistent elapsed axis on supported saved rounds, and check empty, partial and Custom cases. Reconcile status, known issues, decisions and capture checklist. Report what shipped, what remains diagnostic, missing footage and exact checks. Publishing is a separate decision.
