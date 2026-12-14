# Unused replay data and delivery plan

2026-12-14 · Siege X Y11S4_Alpha05 · code 10050079

**Follow-up.** See [scoreboard, objective, parser and clock validation](REPLAY_FOLLOWUP.md) for the completed saved-file tests and remaining release gates. The original JSON stats below omit changes recoverable from native records.

**Start with attacker spawn groups and round settings. Investigate the time table in parallel.** Spawn labels already reach the parser. The time table could improve every playback surface, but its origin relative to preparation, pauses and the HUD is unresolved.

## Scope and reproduction

No individual file was specified. I selected the newest saved file by modification time (Dec 13, Nighthaven Labs, ranked Bomb, R05, B Assembly / B Tank) and checked all 112 files in 30 local match folders. Run [the read-only probe](../../research/replay_inventory.py) from the repo root with `python -m research.replay_inventory` or append a file or directory path. It reads the raw header independently, runs the local parser per file, then checks snapshot and countdown ticks for successful parses. Output is aggregate except for the newest map and structural summary. The folder rotates. Keep captures private.

All 112 headers passed. The parser returned 109 JSON rounds, 1,000 roster rows, 1,000 stat rows and 764 events. Direct retries reproduced an index -1 panic on two type 13 files and one type 1 file. Those three contribute only to header counts. Presence counts include zero and false. This is an inventory of every observed header and JSON field family plus known native research leads. Opaque bytes cannot be assigned an exhaustive list of meanings. No new footage, independent labels or live process observations were used.

## A candidate time for every tick

After the 8-byte signature and fixed prefix, byte offset 35 holds a little-endian uint64 pair count. Keys and values each have uint64 byte lengths. After the last pair, skip eight unresolved bytes, then read a uint32 count followed by packed little-endian uint32 index and float64 value pairs. This build yielded **3,283,104 rows** across 112 files. Every sequence starts at (0, 0), with consecutive indices and strictly increasing finite values. Treat seconds as a hypothesis supported by these tests.

- R05 has 34,013 rows ending at 180.966255, versus 180.984 s from header end minus start. All 5,136 snapshots through tick 34,011 and all 109 countdown anchors fit. Of 60,632,680 decompressed bytes, 14,224,986 follow the snapshot chain. Some tail bytes already supply known signals.
- Across 112 files, absolute end discrepancy was 15.5 ms median, 42.7 ms p95 and 537.3 ms maximum. Across 109 parsed files all 538,395 snapshot ticks and 11,191 anchor ticks were in bounds. In-bounds lookup alone proves neither alignment nor event accuracy.
- For adjacent anchors with increasing ticks and a displayed drop of exactly one second, measure the absolute difference between table interval and 1 s. Ranked had 5,982 pairs (11.8 ms median, 30.0 ms p95, 166.5 ms maximum). Types 22 and 7 had 337 and 1,030 pairs, Quick Match 247, each with p95 below 32 ms. Local Custom had **two pairs**. This selection omits gaps, repeated labels and resets. It cannot calibrate Custom or establish improvement over the fitted clock.
- Interpreting header start as Unix milliseconds and the zone-free datetime as UTC produced a rounded +480 minute difference in all 112. R05's displayed date and time match local wall time to the second while JSON adds Z. Verify another zone and daylight-saving boundary before changing dates. Never add a fixed eight hours or use file duration as round elapsed time.

## Field inventory

Usage was checked against [server](../../server.py), [review](../../review.py), [native tracks](../../native_tracks.py), [match stats](../../match_stats.py), [coaching](../../coaching.py), [extractor](../../research/native/extract.py) and UI consumers. See the [metric inventory](../REPLAY_METRIC_INVENTORY.md) for existing calculations.

| Source and observed fields | Current use and opportunity | Constraint |
|---|---|---|
| version/gameVersion, code/codeVersion, datetime/timestamp, starttime, endtime | Build gates and dates exist. Add recording bounds, duration and date conflict diagnostics. | Preserve original values and save time separately. |
| id/matchID, roundNumber, recordingPlayerID, recordingProfileID, playerid/id, profileID, playername/username, team/teamIndex | Roster, recorder and Live keys exist. 30 distinct match IDs each mapped to one folder. Detect duplicate imports and missing rounds across copies. | No duplicate positive control here. Include revision and perspective, never merge by display name or expose IDs in shares. |
| matchType, worldid/map, gamemodeid/gamemode (IDs and names), site | Existing filters and context. Surface unresolved mode IDs and missing sites (7/109) in Decode. | Preserve aliases and unknown values. |
| roundsPerMatch, roundsPerMatchOvertime, overtimeRoundNumber, maxnbplayersperteam | OT number reaches match stats. Two regulation and two OT setting values. Capacity was 5 throughout. Add format and OT context. | Capacity says nothing about actual attendance. No inferred missing players or target score. |
| gmsetting/gmSettings, playlistCategory, additionalTags | Repeated settings in 112 headers, 62 distinct tokens, only 3 nonempty JSON arrays. Playlist present in 102 headers, four parsed categories. One parsed tag value. Add raw settings comparison in Decode. | Preserve repeats and order. Do not name rules without controlled changes. |
| teams name, role, startingScore, score, won, winCondition, raw matchresult | Keep score progression. 99 rounds with one gaining team, only 83 exact winner agreements. Both teams marked won in 16. R05 ended 1–4 with DefusedBomb on the non-gaining side. 20 headers have result, 18 parsed rounds have a condition. Both result codes occur with either gaining side. | No direct winner or cause from these flags. Separate round and match outcomes. |
| players.spawn | Recorder attack spawn already in review. 498 attack and 482 defense labels, 20 missing. Add all-attacker groupings and link to first supported track. | R05 defender label equals site. Never place a marker from text alone. |
| operator name/id, heroName, roleName, roleImage, rolePortrait, alliance | Operator already used. Four role/hero fields populated on 895 rows each, 77 role names. Alliance has three values. Cross-check missing operators and label conflicts. | Numeric IDs are opaque. No party inference, asset fetching or silent remapping. |
| stats username, kills, died, headshots, headshotPercentage, 1vX, score, assists | Compare redundant parser summaries to feed-derived stats and coaching clutches. 34 rows carry 1vX. No positive score or assist in 1,000 rows. | Check definitions and denominators. Do not publish assist, score or KOST from placeholders. |
| matchFeedback type, username, target, headshot, time, timeInSeconds | Already consumed. 742 kills, 18 plant completions, 4 disable completions. Add attribution conflict and timing coverage per event. | No start, carrier or individual damage event here. Keep feed order, clock text and elapsed basis distinct. |

## Native data beyond the parser

These leads include earlier saved experiments. Counts from those studies have their own denominators. They were not remeasured here.

| Area | What remains to add or verify |
|---|---|
| Container and snapshots | Map section descriptors, offsets, baseline, compressed chunks, frame counts, unknown record types and unused bytes within known types. Report structural and semantic coverage separately using the [byte ledger](../RECORDING_COVERAGE.md). |
| Time and tail | Compare the table, fitted ticks, countdown transitions and millisecond candidate. Catalog property changes, scoreboard and objective records by handle and phase. Verify plant start, carrier, interruption and completion separately. |
| Pose | Export orientation-only samples separately from XYZ, source counts, handle and fit diagnostics. Test b001 heading, 3006 and 3009-family gaps, extended view masks, lean, eye height, [stance](STANCE.md) timing and [rappel](RAPPEL.md) boundaries. Peak turn and overshoot already display. |
| Health and equipment | [HP](AIM_PITCH_AND_HEALTH.md) and [ammo](AMMO.md) already have gated channels. Check initial values, owner changes, timing, down/revive, damage attribution, loadout identity and HUD correspondence. Counter changes alone cannot establish individual impacts. |
| Entities | Extend [Custom inspection](../CUSTOM_3D.md) with validated stationary and moving candidates, descriptor links, spawn/despawn, owner changes and camera switches. Require independent class and lifecycle labels before normal playback. |
| Environment | [Prep cues and crossings](../WALL_STATE_RESEARCH.md) are estimates. Separate intact, damaged and open panels, hatches, doors, barricades and temporary effects with matched unchanged controls. |
| Unestablished | Exact POV, spectator target, zoom/ADS, recoil, projectile paths, hit location, visibility, audio and communications have no validated channel here. Keep supplied POV and annotations separate. |

## Implementation sequence and release checks

1. **Protect imports.** Add bounded, build-gated header reading and nullable diagnostics to Decode in server.py. Preserve parser failure and isolate bad files. Test truncated tokens, excessive counts, bad table order, unsupported builds and the three failing cases. A header-only file must never qualify for coaching or timed playback.
2. **Ship match context.** Extend round_lab.py and match_stats.py with optional format, spawn groups and source labels. Add a Match Review lineup grouping and a jump only when an elapsed sample exists. Test R05, missing spawns, swapped sides, incomplete rosters, old payloads and mobile layout. Compare copied folders and changed revisions before offering duplicate warnings. The spawn lineup grouping [landed 2026-12-14](../MATCH_REVIEW.md#attacker-spawn-groups); format, source labels, the jump and duplicate warnings have not.
3. **Evaluate time independently.** The saved comparison now covers held-out labels, the 537 ms outlier and resets. Next check pauses and synchronized Custom footage. Require better held-out error without coverage regression per supported mode. Keep raw ticks on failure. Version track caches and Aim indexes before changing the time basis and check seeks across Review, Aim, Live and Recap.
4. **Add evidence diagnostics.** Compare stats and outcome discrepancies, expose clock and orientation gaps, and add a separate rotation series without interpolating positions. Test untimed events, no-track intervals and stale caches. Show missing reasons and counts. Keep contradictory outcomes unknown.
5. **Promote one native channel at a time.** Follow the [capture checklist](../CUSTOM_MATCH_CAPTURE.md). Start with objective timing and HP, then pose, entity ownership and world state. Require paired controls, a second held-out match, false positives and missed detections by build, and an unavailable state before enabling a channel. Keep unsupported candidates in research.

Only the inventory probe and documentation landed here. No production clock, parser, index or UI behavior changed.

## Verification

The full probe ran against 112 saved files. A separate synthetic smoke check accepted a two-row table and rejected truncation, a different build, a skipped index, NaN, repeated time and an oversized token. Python unittest discovery on rerun completed 728 tests with six skips. Checked 290 local Markdown targets including heading anchors. No UI suite, browser, live save or footage comparison was run for this research-only change.
