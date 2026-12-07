# 3D aim analysis plan

> **Historical:** the original work packages and probe log are retained here. See [current status](../STATUS.md), [Aim walkthrough](../AIM_REVIEW.md), and [the current capture checklist](../CUSTOM_MATCH_CAPTURE.md).

Goal: use the native 3D data inside `.rec` files to measure **how the user aims**, both for each round and match and across every match the user loads. Example questions:

- Does the user hold the crosshair too high or too low?
- Too far left or right?
- Is that different standing vs. standing, standing vs. crouched, standing vs. prone, from above or below, near or far?
- Which guns or operators give the user the most trouble?
- Is it improving over time?

Visualize it in 2D charts and an interactive three.js scene.

This plan builds on the native decoding work in the *Rainbow Six Siege Replay Analysis* thread. The prototype was originally developed outside the repo (`FORMAT_SPEC.md`, `tools/extract.py`, `tools/validate.py`). Bringing it into the repo is work package WP1.1.

---

## 0. Principles

1. **Decoded vs. hypothesis vs. unknown is explicit everywhere.** This covers code, data and UI. A metric is computed only from fields that have passed their acceptance check. The UI shows a locked card ("needs pitch decoding") instead of a guess.
2. **Crosshair placement ≠ shot accuracy.** Until fire, hit and damage events are decoded, we measure *where the view pointed* around a fight, not where bullets went. Names and copy say so.
3. **No survivorship bias.** We analyse every engagement the user was in: kills, **deaths**, and contacts nobody died in. Measuring aim only at the user's kills would make them look perfect.
4. **No line of sight.** We have no map geometry. An "engagement" means mutual proximity and facing, not visibility. Copy never says "you could see".
5. **Small-sample honesty.**
   - A match yields a handful of the user's engagements, so per-match views show **individual engagements**, not rates.
   - Rates and biases appear only in the cross-match view, with intervals and a minimum *n*.
6. **Build-keyed.** Offsets are verified on build Y11S4 (code 10050079). Every stored row carries game version, extractor version and metric version, so a patch that moves fields can't silently corrupt history.

---

## 1. Evidence ledger (as of 2026-12-06)

| Signal | Status | Source / note |
|---|---|---|
| Player x, y, z (m), ~27 Hz | **Verified** | `b803`/`b001`/`b801` pawn records, f0–f2. Victim tracks end ≤0.8 s after the kill feed. |
| Yaw (heading) | **Verified** (b803 only), **irregular rate** | `2·atan2(f6,f7)+π/2`. The killer faces the victim within about 1° at most kills, and the validator reports 100% within 30°. b001/b801 carry no yaw. Measured R01 gaps between yaw samples per player: p50 36 ms (~27 Hz), p90 68–141 ms, p99 0.5–2.9 s, with multi-second gaps. Position arrives every 36 ms at p90. It is unknown whether a gap means "unchanged" (delta-compressed) or "not sent"; WP0.2 must settle this with the control (still view vs. turning). |
| Tick → seconds | **Verified** | ~220 ticks/s, anchored to clock packets (100–170 anchors/round). |
| Pawn → player identity | **Verified** | The last 8 bytes of large records hold the u64 player id. 9/10 are direct, the last by elimination. |
| Kill feed: killer, victim, headshot flag | **Verified** | r6-dissect `matchFeedback` joined to packet ticks. The packet can trail the shot by ≤1 s. |
| Floor (from z bands) | **Verified, coarse** | z is **ground-snapped**: same-floor kills show dz = 0.00. z is foot/floor height, **not** eye height. |
| Drones / gadgets with owner | Hypothesis | `e003`/`c001` entities; kind not confirmed. |
| **Pitch (vertical aim)** | **Observed where the absolute view tag is present** | Supported on game code `10050079`; see the [native format evidence](../research/NATIVE_FORMAT_SPEC.md#3-entities-poses-identity). The original fixed-offset quaternion candidate in §9 did not resolve pitch. |
| **Stance** (stand/crouch/prone) | **Unknown** | Candidate 0/1 flags at b803 offsets 142, 162, 204, 208, 232, 236, 258–274 and 296. Untested. |
| **Equipped weapon** | **Unknown** | The kill feed carries no weapon. Operator is the only proxy (each operator has 2–3 primaries). |
| **Shots fired / hits / damage** | **Unknown** | Candidate: a per-object integer property (ammo count) that drops by one per shot. Untested. |
| ADS, lean | **Unknown** | Untested. |
| Map geometry / line of sight | **Not in replay (assumed)** | Use official blueprints as floor textures only. |

**Consequence:** the plan delivers in tiers. Tier A needs only verified signals and can ship now. Each later tier unlocks when its field passes the Phase 0 gate.

| Tier | Needs | Answers |
|---|---|---|
| A | position, yaw, kill feed | Horizontal crosshair placement before and at contact, "was I facing my killer", flick size and time-to-align, moving vs. planted when fighting, headshot rate by distance, elevation, operator, side and phase |
| B | + pitch | **Too high / too low**, vertical error by elevation relation and distance |
| C | + stance (both players) | Stance-pair matrix (stand/crouch/prone × stand/crouch/prone), head-height-correct vertical error |
| D | + equipped weapon | Per-gun difficulty |
| E | + fire/hit/damage | First-shot timing, shots-to-kill, accuracy, recoil-control drift |

---

## 2. Architecture

```
.rec ──► native extractor (native_track.py)
           pose stream: t, x, y, z, yaw, [pitch], [stance], [weapon], [fire]   ← per field: verified|null
           kill feed + clock (existing r6-dissect join)
       ──► engagement builder (engagements.py)
           pairs of enemies, contact start → end, kill/death/none outcome, 27 Hz samples in window
       ──► aim metrics (aim_metrics.py)        pure functions, tier-gated, versioned
       ──► aim store (aim_store.py, SQLite out/aim.sqlite)   one row per engagement + per-sample blobs
       ──► aim stats (aim_stats.py)            per-match lists, cross-match aggregates with intervals, trends
       ──► server.py endpoints  /api/aim/round, /api/aim/match, /api/aim/overall
       ──► UI: Aim tab (2D) + three.js 3D round/engagement viewer
```

Python stays standard-library only, as today (SQLite is in the standard library). The frontend adds only three.js packages (§6).

---

## 3. Phase 0: field discovery gate (Opus + user; not delegated)

Cheap models do the coding, but byte-level discovery needs judgment. This phase is the critical path for Tiers B–E.

### WP0.1 Aim and stance control recording (user, ~10 minutes)
Extend `docs/CUSTOM_MATCH_CAPTURE.md` with **Round 3: aim and stance**. Use a custom match on the current build, recording screen video with the HUD clock visible. Hold each step ≥3 s and note the displayed clock for each.

1. Stand still facing a wall. Look **straight up**, then **level**, then **straight down**, then level.
2. Look at a fixed point 45° up, then 45° down. Pick something with known geometry, such as a ceiling light directly above a floor mark.
3. Stand → crouch → prone → crouch → stand, without moving the view.
4. Lean left, then right (all three stances if possible).
5. Swap primary → secondary → primary. Equip a gadget, then the primary again.
6. ADS on, ADS off.
7. Fire exactly 5 single shots into a wall, pause, then empty the magazine. Reload.
8. Second player if possible: they crouch and prone at a known spot while the user aims at their head from 10 m, then their chest.

### WP0.2 Field-discovery tool: `research/pose_fields.py`
- Dump the full time series of every 2-byte-aligned float, u8, u16 and u32 offset in pawn records (`b803`, `b001`, `b801`, `3006`, `b802`), per handle and per tick.
- Do the same for `0x23 <handle>` per-object properties in the event region, keyed by property hash.
- Given a notes file (`clock → action`), rank fields by how well they change **only** at the annotated moments:
  - Monotone ramps → pitch.
  - 3-level steps → stance.
  - Small-integer decrements → ammo.
  - Categorical switches → weapon slot.
- Rerun the residual-quaternion test from §9 on every unit quaternion found. The pitch candidate must be a rotation about one constant local axis relative to the yaw quaternion, or a scalar angle.

### WP0.3–0.7 Acceptance checks per field
| Field | Accept when |
|---|---|
| Pitch | On the control: straight up/down read within ±5° of ±(game max, about 75–90°), and level reads 0 ± 3°. The ±45° marks read within ±5°. On real matches: at headshot kills from the same floor (<25 m), the predicted aim point lands within ±0.4 m of the victim's head height. |
| Stance | Three distinct states match the control timeline with ≥95% sample agreement, and dwell times are plausible. Cross-check: at prone kills, killer pitch toward the victim is negative. |
| Weapon slot | Matches every annotated swap within 0.5 s. The weapon id is stable within a round and differs between primary and secondary. Map ids to names with r6-dissect's operator/weapon tables or a manually curated table. |
| Fire / ammo | The 5 single shots give exactly 5 decrements, the magazine empty gives a magazine-size run, and reload restores it. On real matches, ≥1 fire event precedes ≥95% of the user's gun kills by ≤1.5 s. |
| ADS / lean | Matches the control timeline at ≥95% sample agreement. |

Every accepted field gets a `FORMAT_SPEC.md` entry with its offset, type, convention and verifying evidence, plus a regression fixture (§8). **A field that fails stays `null` in the output; never fill it with a guess.**

---

## 4. Phase 1: native extractor in the repo

### WP1.1 Port `extract.py` and `validate.py` → `native_track.py`, `test_native_track.py` (DeepSeek)
- Wait for the running DeepSeek extractor task to finish, and don't edit its scratch files meanwhile.
- The API takes a `.rec` path (or decompressed bytes) and returns:
  - `{players, tracks: {name: PoseSeries}, events, anchors, validation}`.
  - `PoseSeries` holds column arrays `t, x, y, z, yaw, pitch, stance, weapon, ammo` at **full ~27 Hz**. Fields not yet verified are `None`.
  - A `fields: {name: "verified"|"absent"}` manifest.
- Downsampling (5 Hz for map playback) is a separate helper, so aim analysis keeps the full rate.
- Cache the decoded output per round file under `out/<match>/native/RNN.json.gz`, keyed by file size, mtime and extractor version.
- Acceptance: the FORMAT_SPEC §6 checks pass on all 6 sample rounds, and tests use a trimmed fixture (two frames plus one clock anchor plus one kill packet, a few KB) committed under `fixtures/`.

### WP1.2 Retire the stale claims (Opus)
`docs/research/FINDINGS.md` and `docs/archive/MOVEMENT.md` still say no position stream exists. Add a dated "superseded by native decoding" header and link `FORMAT_SPEC.md`. Move `FORMAT_SPEC.md` into `research/`.

### WP1.3 Native-coordinate blueprint registration (DeepSeek, Opus review)
The existing `blueprintRegistration.ts` fits imported pixel tracks. Add a registration from native metres to blueprint pixels per floor, using 3+ landmark pairs and a least-squares similarity transform. Acceptance: residual ≤0.75 m on held-out landmarks, and defender spawns land inside the building.

---

## 5. Phases 2–4: engagements, metrics and statistics

### WP2.1 Engagement builder: `engagements.py` (DeepSeek)
An engagement is between player A (the user or any selected player) and enemy B.

- **Contact start**:
  - The first tick where distance ≤ 40 m, the floor band is the same or adjacent, and either player's yaw is within 25° of the bearing to the other.
  - Hysteresis of 0.5 s.
  - Kill-anchored engagements are always created: start = the latest contact start ≤3 s before the kill tick, or kill tick − 2 s if none exists.
- **End**: a death, separation for >1.5 s, or the round end.
- **Outcome**: `A_killed_B | B_killed_A | traded | none`.
- **Role**:
  - `peeker` if A's speed > 1.5 m/s in the 0.5 s before contact and B's is lower.
  - `holder` in the reverse case.
  - Otherwise `both_moving` or `both_static`.
- Record full-rate samples for both players from start − 1.5 s to end.
- Engagements are **candidates**, so carry `confidence: kill_anchored | proximity_only`. The UI separates them.
- Acceptance:
  - Every kill in the 6 sample rounds maps to exactly one engagement.
  - No engagement crosses a death.
  - Synthetic tests cover hysteresis, floor gating and traded kills.

### WP3.1 Tier A metrics: `aim_metrics.py` (DeepSeek)
All functions are pure: engagement in, `{metric: value | None, reason}` out.

**Yaw-gap gate:**
- Timing metrics return `None` with reason `yaw_gap` when the largest yaw gap inside their window exceeds **150 ms**, because yaw is irregular (§1). These are time-to-align, flick velocity, overshoot and pre-aim.
- Placement errors taken at an instant use the nearest yaw sample only if it is ≤100 ms away.
- Every engagement stores `max_yaw_gap_ms` and `yaw_coverage`, the share of 36 ms slots that have yaw.
- If WP0.2 proves gaps mean "unchanged", relax the gate to hold-last-value and bump `metric_version`.

- **Horizontal placement error at contact**: signed yaw minus bearing to the enemy, in degrees and in *head-widths* at that distance (head ≈ 0.25 m wide, configurable). Positive means the crosshair sits right of the target.
- **Pre-aim quality**: mean |yaw error| over the 1 s before contact. This measures holding an angle versus looking elsewhere.
- **Time-to-align**: from contact until |yaw error| < max(2°, half a head-width) for ≥100 ms. `None` if never reached.
- **Flick**: peak yaw angular velocity, and overshoot (does the yaw error change sign before settling?).
- **Facing at death** (for the user's deaths): yaw error toward the killer at the death tick minus 0.5 s, plus whether the user ever aligned before dying. *This is the most valuable Tier A metric.*
- **Own motion at the kill or death**: speed over the 0.3 s before (moving > 1.5 m/s, slow, planted).
- **Context tags** on every engagement:
  - distance band (0–5, 5–10, 10–20, 20–40 m)
  - elevation relation (same floor / above / below, from z bands)
  - side and phase (prep, action, post-plant)
  - both operators
  - role (peeker or holder)
  - round state (man advantage, from the live count)

### WP3.2 Tier B–E metrics (DeepSeek, after each gate)
- **B (pitch)**:
   - Current implementation: vertical error = observed pitch − elevation angle to an equal-eye-height target computed from the tracked pawns. This cancels eye offsets only if both are equal; actual stance, eye/head height, and line of sight are unknown. See the [API contract](../AIM_API.md#4-observed-view-pitch-and-3d-fight-distance-tiera5).
  - Report in degrees and head-heights.
  - **Too high or too low** is the signed mean of this error at contact and at the first fire event.
  - Split by elevation relation, because aiming down stairs is the classic error.
- **C (stance)**:
  - Use per-stance eye and head heights, calibrated from the WP0.1 control (camera height per stance).
  - Report a stance-pair matrix of user stance × enemy stance for vertical error, headshot rate and win rate.
- **D (weapon)**: per-weapon groups. Until D unlocks, show per-*operator* groups labelled "operator (weapon unknown)".
- **E (fire)**:
  - time from contact to first shot
  - shots per kill
  - first-shot alignment error
  - recoil drift (pitch and yaw change over a burst)
  - Accuracy needs hit events; if only ammo decrements are found, report shots and not hits.

### WP4.1 Aim store: `aim_store.py` (DeepSeek; can start now on synthetic data)
SQLite at `out/aim.sqlite`, created on first use. Schema:

```sql
matches(match_id PK, played_at, map, game_version, recording_player, imported_at)
rounds(match_id, round_no, side_of_player, site, won, PRIMARY KEY(match_id, round_no))
engagements(id PK, match_id, round_no, player, enemy, t_start, t_end, outcome, confidence, role,
            distance_m, elevation_rel, player_op, enemy_op, player_weapon, enemy_weapon,
            player_stance, enemy_stance, phase, headshot, extractor_version, metric_version,
            metrics_json)            -- every metric value + None reasons, so new metrics need no migration
engagement_samples(engagement_id PK, samples_blob)  -- gzip JSON of the 27 Hz window, for re-computation and 3D replay
```

- Imports are idempotent: re-importing a match replaces its rows.
- `rebuild(metric_version)` recomputes `metrics_json` from the stored samples without re-decoding replays.

### WP4.2 Statistics: `aim_stats.py` (DeepSeek)
- **Per round and match**: an ordered list of engagements with metrics, plus a single-line "strongest signal" only when one engagement is extreme, e.g. "time-to-align 900 ms vs. your 300 ms median".
- **Overall**:
  - **Rates** (headshot, engagement win): Beta(1,1) posterior mean and 90% credible interval.
  - **Angle errors**: median and bootstrap 90% CI (seeded, 2000 resamples).
  - **Bias verdict** ("you aim low"): only when n ≥ 15 engagements in the group *and* the CI excludes 0 *and* |median| ≥ 0.25 head-heights. Otherwise report "not enough evidence (n = 7)".
  - **Group comparisons** (e.g. standing vs. prone enemy): difference with CI, shown only when both groups have n ≥ 10.
  - **Trends**: rolling window of the last 20 engagements per metric, plotted against match date, plus a "first half vs. last half" comparison with CI.
  - **Weakness ranking**: for each context group with n ≥ 10, the shrunken (partially pooled) engagement-win rate and median time-to-align. The worst 3 are reported as "practice focus", each linked to its engagements.
- Acceptance: unit tests on synthetic engagements with known bias, which must detect it at n = 30, must *not* claim it at n = 8, and must not produce false verdicts on zero-bias data in ≥95% of 200 seeded trials. A pre-check simulation (sd 0.6, n = 30, 500 resamples) gave 98% "none" on null data and 98% detection of a −0.5 bias. The margin is thin, so don't tighten `level` or `min_effect` without re-running it.

---

## 6. Phase 5–6: API and UI

### WP5.1 Endpoints (DeepSeek)
- `GET /api/aim/round?match=&round=&player=`: engagements, metrics, samples.
- `GET /api/aim/match?match=&player=`
- `GET /api/aim/overall?player=&since=&group_by=`
- `POST /api/aim/import?match=`: decode → engagements → store.

All responses include `fields` (the decoded-field manifest) and `tiers_available`.

### WP6.1 Aim tab, 2D (DeepSeek, Opus review)
- **Engagement list** per round: outcome icon, distance, elevation, role, time-to-align, and horizontal (later vertical) error. Click to seek the shared timeline and open the 3D view.
- **Target diagram**: a dartboard scatter of placement error in head-units (x = horizontal; y = vertical once Tier B ships). Overlay a head and chest silhouette at the right scale. Small multiples by stance pair, elevation relation and distance band.
- **Context table**: rows are context groups and columns are n, win rate [CI], headshot rate [CI], median time-to-align [CI] and bias. Groups with too few samples are greyed out.
- **Trend panel**: per-metric sparklines over matches.
- **Locked tier cards**: stance, equipped weapon, and shots/hits/recoil need further decoding.
- Follow the repo's existing UI conventions (components plus a CSS file, `types.ts`, `api.ts`). Load the `dataviz` skill before charting.

### WP6.2 three.js 3D viewer (DeepSeek, Opus review)
Target exact pins for React 18: `three@0.187.0`, `@types/three@0.187.0`, `@react-three/fiber@8.18.0` (the latest 8.x) and `@react-three/drei@9.122.0` (the latest 9.x). Fiber 9 and drei 10 target React 19. Acceptance:
- `npm view @react-three/fiber@8.18.0 peerDependencies` and the drei equivalent accept React 18 and three 0.187.
- `npm.cmd --prefix ui run build` passes after install, with no peer warnings.

- **Round scene**:
  - One translucent slab per floor band, textured with the registered blueprint (WP1.3) or a grid if none.
  - A capsule per player (team colour plus operator badge sprite). Capsule height follows stance once Tier C ships.
  - Yaw view cones and a dead-player marker.
  - Drone and gadget dots, labelled as inferred.
  - The same scrubber and clock as the existing timeline, with play, pause and 0.25×–4× speed.
- **Engagement mode**:
  - Camera presets: overhead, side elevation and **shooter's eye**.
  - Aim ray from the eye along yaw (and pitch once verified). The ray is dashed for interpolated samples.
  - The target's head and chest boxes are shown at the correct heights.
  - The "crosshair trail" is the ray's intersection with the target's plane over the last 1 s, so too-high, too-low and overshoot are visible.
- **Overall mode**:
  - A 3D heatmap of where the user fought, coloured by engagement win rate.
  - Click-through to engagements.
- **Performance**: instanced meshes, data at 27 Hz interpolated per frame, and ≤ 4 ms per frame for 10 players plus 5 drones on the dev laptop.
- **Accessibility**: every 3D fact must also be in the 2D panels, which use keyboard-accessible controls, and the WebGL fallback message says so.

---

## 7. Delegation plan

| WP | Model | Why |
|---|---|---|
| 0.1–0.7 discovery, gates | Opus (this session) + user recording | Byte-level judgment; avoids false positives |
| 1.1, 1.3, 2.1, 3.1, 3.2, 4.1, 4.2, 5.1, 6.1, 6.2 | **DeepSeek V4.1 Flash via Crowbot (OpenCode)** | Well-specified, test-driven coding |
| Review of each delivered WP | Opus or an independent reviewer delegate | Check the acceptance checks actually ran |

Brief template for each delegate: the WP section verbatim, files it may create or edit (new modules only, unless stated), commands to run (`python -m pytest test_<module>.py -q`, `npm.cmd --prefix ui run build`), the acceptance list, "no git, no edits outside listed files", and "reply with files written, test output and open issues". Run delegates in the shared checkout, because worktrees would miss the large uncommitted change set. Never run two delegates on the same files.

**Order:**
- **Now, in parallel**: WP4.1 + WP4.2 (synthetic data), WP0.1 (the user records the control), WP0.2.
- **When the scratch extractor finishes**: WP1.1 → WP2.1 → WP3.1 → WP5.1 → WP6.1. This ships **Tier A end to end**.
- **Alongside**: WP1.3, then WP6.2.
- **Per gate**: WP3.2 B/C/D/E as each field is verified.

---

## 8. Validation and regression

- Trimmed binary fixtures for each verified field: a few frames covering the control action.
- The FORMAT_SPEC §6 checks run on every new replay import. A new game version that fails them marks the match `extractor_unverified` and excludes it from overall stats, never mixing it in.
- Golden test: the 6-round sample produces a stable engagement count and Tier A metric snapshot (`test_aim_golden.py`).
- UI smoke test: extend `smoke_api.py` to hit the `/api/aim/*` endpoints for every player.

---

## 9. Probe log (2026-12-06, R01 sample, `out/Match-2026-12-01_19-28-07-25504/raw/`)

- Pawn record type counts in R01: `b803` 12,849, `b001` 5,076, `b801` 2,777, `3006` 4,950, `b802` 2,015 and `e003` 1,951. The `b803` payload is mostly 1,144–1,217 bytes.
- Varying float fields in `b803` (offsets from payload + 6):
  - 0, 4, 8: x, y, z.
  - 24, 28: yaw quaternion (qz, qw).
  - 42, 46, 50 (+54 = 1.0): a vector, |v| ≈ 1.01–1.08 (not unit).
  - **58–70: a unit quaternion** (|q| = 1.000).
  - 130–158: small floats with about 225 unique values.
  - **0/1 flags** at 142, 162, 204, 208, 232, 236, 258–274 and 296.
- z has only about 129 unique values per track, and same-floor kills show dz = 0.00, so it is a ground-snapped position.
- Kill-time permutation search over the 58–70 quaternion: the best convention differed between R1, R2 and R4. That's overfitting on 3–8 kills, so it's inconclusive.
- Residual test (inverse yaw quaternion × candidate quaternion, all 24 component orders, 4 longest tracks):
  - The residual axis is not constant: mean-axis consistency is 0.59–0.81, and median residual angle is about 110°.
  - **Offset 58 is not yaw + pitch.** It may be a bone, weapon or animation rotation.
- Next candidates for pitch:
  - offsets 130–158
  - the 42–54 vector
  - fields in `3006` / `b802` records (possibly a separate camera or controller entity)
  - per-object `0x23` scalar properties

  The WP0.1 control recording will settle it.

---

## 10. Risks

| Risk | Mitigation |
|---|---|
| Pitch or stance is not replicated in replays | Tier A still ships. The UI keeps the tiers locked with an explanation. Consider a pitch estimate from the killcam or POV video only if the user later supplies clips (out of scope here). |
| A game patch moves offsets | Version-keyed rows, gate checks on import, fixtures per build |
| Engagement definition without line of sight overcounts contacts | Kill-anchored vs. proximity-only confidence; overall stats default to kill-anchored |
| Too few samples for conclusions | Minimum-n gates, intervals, "not enough evidence" copy, and engagements always visible |
| Cheap-model code drifts from spec | Acceptance tests in every brief, an Opus review per WP, and pure functions with synthetic tests |
