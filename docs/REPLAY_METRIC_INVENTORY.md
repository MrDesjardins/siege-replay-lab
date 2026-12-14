# Replay data and metric inventory

Use this to plan features around the evidence actually available. **Observed** means decoded replay or feed evidence; **derived** means computed from it; **reference** means a blueprint, model, or user-supplied annotation. Missing values are unknown, not zero.

The [saved scoreboard and timing study](research/REPLAY_FOLLOWUP.md) adds research-only candidates for assist and score changes, objective participation and dense countdown timing. These are not production metrics.

## Match, round, and event data

- **Match:** replay folder ID and recording date/time, game build, map name/ID (sometimes inferred from sites), recording player, roster and player/profile IDs, teams, final score, match outcome, and validation status.
- **Round:** round number, mode/site, attack or defense, lineup and operators, team scores and winner when supported, preparation/action/post-plant phase, elapsed time and game clock, fitted replay tick rate, and track/roster validation results. Winner is inferred from score progression when appropriate.
- **Feed:** event order/index, raw kind, displayed clock, actor and target, kill/death and headshot flag, plant/disable/locate or other events when present. Timing carries the available source: bracketed or extrapolated packet, feed clock, clock reset, or unknown. Elimination/last observed victim pose is distinct from the displayed feed time. Objective attribution is unreliable on some builds.
- **Native actors:** position in metres (XY horizontal, Z up), floor band, body or tagged view yaw, build-gated view pitch, track coverage, yaw record type, and observed vs resampled XYZ on full-rate rows. For available elimination events: victim and killer positions, separation, heading error and death/track cutoffs. Candidate non-pawn tracks exist but exact kind, lifecycle and ownership are unverified.
- **Native ammunition:** a build-gated per-weapon magazine-style counter (one decrement per shot; upward jump = reload or pickup; multi-field unchanged-total drop = reserve transfer) with inferred owner, elapsed time and timing basis, plus derived shots/reloads/transfers. Transitions are derived in source byte order; a non-monotonic projected time keeps the value change but flags `timeUnknown`. The per-elimination summary uses a shared packet-bracketed time (or stays null with `no packet-timed elimination`), counter drops strictly before the kill in 3 s on the resolved killer weapon whose previous reading is also inside that window, a fresh non-transfer (at most 3 s) magazine at the kill/death, and possible mid-reload only when a low fresh counter has a later upward jump; absence stays unknown. `killerReloadedAfter` is `false` only when timed readings cover the whole 5 s window (a reading within 1 s of the end and no gap over 2 s). A transfer reading carries `transferState` and is not a magazine value; an invalid or untimed reading resets the delta baseline; an ambiguous owner offset keeps the weapon unowned; elapsed times outside `[0, 285]` (225 s prep + action, plus the 45 s defuse phase and 15 s margin) are unknown. Live Review publishes the verified feed before ammo finishes and retries enrichment from the cached parse with `ammoState: pending`. Weapon identity, the exact field (magazine vs. chamber), HUD agreement and about 17% of owner joins are unverified; packets can aggregate rounds. See [ammo research](research/AMMO.md).
- **Map reference:** official per-floor images, registration fit and its validation metrics, XY transform, floor elevations and bands, extracted walls/breakable walls/windows/hatches, and footprint. Three Lair basement interior outlines are UI-only traces of marks on the official sheet. These are simplified static references, not replayed room state. The prep occupancy footprint is a separate data-derived overlay.
- **Imported evidence:** user-provided actor tracks/floors, landmark calibration, explicit clock anchors and converted timestamps, notes/tags, bookmarks and local POV clips. These have separate provenance from native data.

## Aim and encounter metrics

- **Identity and context:** player/opponent and operators; won, lost, traded or close contact; opening duel; detected or fallback contact; event class (duel, proximity, team kill, self-kill, posthumous, unknown killer); exclusions and reasons.
- **Placement:** signed left/right angular offset at contact and near elimination, absolute horizontal error, best horizontal error in the last two seconds, horizontal head-width equivalent, pre-aim mean error, observed pitch, estimated signed high/low error and head-width equivalent, and same-tick paired placement. Vertical offset assumes equal eye offsets from tracked feet.
- **Aim movement:** time to align, peak yaw speed, overshoot flag and internal overshoot magnitude, facing the opponent half a second before death, yaw coverage and longest gap. These describe view/heading movement, not recoil.
- **Movement and position:** 3D distance and its sample offset/source, legacy planar distance, distance band, relative elevation, movement state, speed, and inferred peeker/holder/both-moving/both-static role.
- **Playback and comparison:** actor samples and yaw sources, time series for horizontal/vertical error, distance and speed, aligned reference encounters and parallel fighter readouts. Held or missing heading, sparse pitch, interpolated XYZ and invalid rounds have separate treatments.
- **Aggregates:** raw and eligible kills/deaths, duel win rate, headshot rate with known/total coverage, facing-at-death rate, median absolute horizontal error, time to align, opening duel win rate, horizontal and estimated vertical bias with sample counts and intervals; per-match and rolling trends; context groups by distance, relative elevation, motion, role, map, side and opponent operator. Small samples can be suppressed.

## Coaching, movement, and team metrics

- **Round story and outcomes:** first pick/death, number equalizers, last opponent, team-count transitions, win/loss, opening-pick conversion, first/peak/final advantage states and conversion/loss, multikills, clutch attempts/outcomes, trades and untraded deaths, and KOST (with unverified objective contribution shown separately).
- **Player movement:** distance in 2D/3D, stationary and covered seconds, average speed and movement by phase, floor changes/time on each floor, occupancy heatmaps and dwell estimates.
- **Team positioning:** centroid and horizontal spread, closest pairs, same-floor grouping, tracked coverage, widest complete sampled spread, nearest tracked teammate on the same floor, spacing at deaths, isolated deaths, and defender prep cells occupied at the playhead. Plant context can show tracked attackers at the plant time.
- **Tempo and lineup:** tracked entry into a defender-derived footprint, entry/plant timing and coverage, roam indicators, pick counts and signature-gadget role coverage, attack/defense results and splits by site, roster/stack, and opponent operators. Picks indicate possible capability, not recorded gadget use.

## Useful data not yet fully surfaced

- Detailed yaw-source mix and replay cadence per actor/round; paired pitch availability by context; turn-rate and overshoot details; packet timing coverage and confidence; richer comparisons on position and floor occupancy. These can inform review without decoding new channels.
- Candidate gadget/drone-like tracks, alternate quaternion layouts and a secondary millisecond clock are research leads. They need controlled validation before being used to draw new events or assign ownership.
- The raw parser header also carries playlist/mode, overtime numbering, win condition, roster extras and spawn labels where present. Its raw scoreboard records can contain score, kills, deaths, headshots and clutch counters. They are not a verified replacement for event-derived match stats: assist counts and some winner/operator/map fields are unreliable in the audited build.

### Aim field quick reference

- **Placement:** `horizontalErrorDeg`, `horizontalErrorHead`, `horizontalErrorKillDeg`, `minAbsError2sDeg`, `preAimMeanAbsDeg`, `pitchDeg`, `pitchKillDeg`, `verticalErrorDeg`, `verticalErrorHead`, `plotVerticalErrorHead`, `verticalErrorKillDeg`, `verticalModel`.
- **View movement and coverage:** `timeToAlignMs`, `peakYawSpeedDegS`, `overshoot`, `facingKiller`, `facingKillerErrorDeg`, `yawCoverage`, `maxYawGapMs`, actor `yawSources`.
- **Context:** `distanceM`, `distanceKind`, `distanceSource`, `distanceSampleOffsetMs`, `elevationRel`, `role`, `motion`, `eventClass`, `opening`, `contactSource`, `excluded`, `reasons`.
- **Live series:** `yawError`, `verticalError`, `distance`, `speed`. **Trends:** `duel_win`, `headshot_rate`, `facing_at_death`, `abs_horizontal_error_deg`, `time_to_align_ms`, `opening_duel_win`.
- **Ammunition:** native round `ammo.weapons[].{entity,owner,ownerBasis,samples,shots,reloads,transfers}` and `ammo.kills[]` (with `timeBasis`/`tick`, counter-drop counts, fresh magazine and possible mid-reload); Aim actor `ammo.{entity,ownerBasis,samples,shots,reloads}`; Live death `ammo.{timeBasis,killerRoundsBefore,killerMagAtKill,killerReloadedAfter,victimMagAtDeath,victimMidReload}` and round `ammoState` (`pending`/`ready`/`unavailable`). The counter is recorded; owner is inferred, not a HUD reading; absence of a reload jump is unknown, and a transfer reading is not a magazine.

### Other feature leads already computed

- Match stats: late kills in won rounds, deaths by number of teammates still alive, last-opponent finishes, side/operator/site splits and per-round pivotal moments.
- Coaching: trade differential, conversion/lost advantages, multikill counts, roam deaths, phase speed, floor runs, KOST with/without unverified objective credit, prioritized recorder coaching findings.
- Imported-track metrics: measured path length, net displacement, stopped intervals, observed floor transitions, same-floor teammate separation, and explicit reasons when calibration or clock coverage prevents a measurement.

## Not established by the replay

Actual view visibility, aim input, stance/lean or true eye height, exact POV and ADS, weapon identity and the ammunition field's exact meaning (magazine vs. chamber vs. reserve), HUD agreement of the counter, individual hits/damage, bullet paths or recoil, current furniture/destruction, door/barricade/smoke state, exact gadget usage, reliable defuser carrier/handoff, audio, communications, and intent. The recorded counter does decrement per shot and jump on reload, but it is not a per-bullet shot log.

Attacker pawn routes are also absent during preparation on the audited build; prep spacing cannot substitute for those missing tracks.

## Where to find the data

- `/api/matches` lists source replays; `/api/matches/<id>/decode` decodes selected replay files; `/api/matches/<id>/native?round=<n>` supplies the round, actor tracks and feed events; `/api/matches/<id>/coaching` supplies movement, spacing and coaching findings.
- `/api/aim/status` reports index and file coverage; `/api/aim/overview?player=&since=&map=` supplies filterable trends and sample denominators; `/api/aim/matches/<id>?player=` lists round engagements; `/api/aim/engagements/<id>` contains the replay window, actors, events, and series; `/api/aim/map3d/<slug>` supplies the static map reference.

For field-level detail, see [Aim API](AIM_API.md), [Coaching metrics](COACHING.md), [recording coverage](RECORDING_COVERAGE.md), [native format](research/NATIVE_FORMAT_SPEC.md), and [imported evidence](ENCOUNTER_IMPORT.md).
