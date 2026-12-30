# Decode diagnostics

2026-12-14 · handoff assignment F · builds `10050079` and `10079330`. An optional panel that shows, for one decoded round, the [scoreboard candidates](research/SCOREBOARD_READER.md), the [candidate clock](research/TICK_CLOCK.md) and the [parser's partial reasons](research/PARSER_RELIABILITY.md#contract-for-consumers-f). Nothing in it has been compared with a visible scoreboard or footage.

On `10079330` the scoreboard shows kills, deaths and the fourth counter; assists and score read **not read**. On any match type but 1, 2, 7 and 22, or when the header and parser name different types, all five read **not read**, the feed comparison is suppressed and the counter changes are unavailable. The clock is built only for those four match types ([check](research/GAME_BUILDS.md#header-clock-and-scoreboard-readers-on-10079330-checked-2026-12-29)). Checked 2026-12-29 with the shipped gates on 162 saved rounds: 161 scoreboards `ok` and 1 `partial`, 159 clocks `ok`, 2 `unverified_match_type`, 1 `no_timer_groups`, 26 fourth-counter changes, no private value in a payload, slowest run 1.6 s. Rerun after the match-type limit on counters and the merge of the `native_tracks/38` decoder fixes, on 163 rounds (types 1: 5, 2: 121, 13: 2, 22: 35): 162 scoreboards `ok` and 1 `partial`, 160 clocks `ok`, the same 2 and 1 unknown, all five counters unread on the two type 13 rounds, 29 changes, no private value, slowest run 1.7 s. Types 3, 4 and 7 had no file in that run; synthetic tests cover 3 and 4. The panel was not opened in a browser for this change.

## Use it

1. Open **Match Review → Advanced picker** (`#decode`) and decode a match. The app moves to Match Review.
2. Return to **Advanced picker** (`#decode`). **Decode diagnostics** appears under the match list.
3. Choose a round and press **Run diagnostics**. **Turn off** clears the result.

Nothing is read until the button is pressed. Decode, Match Review, coaching, Live Review and Aim import never run it, and none of them reads its output. Start the service with `--no-diagnostics` to remove the panel and refuse the endpoint.

The panel shows:

| Section | Content |
|---|---|
| Parser | `partial` codes, a warning when both teams are marked winners, and any win condition labelled as unverified. Without `partial` it says that older output looks the same as a clean round |
| Scoreboard candidates | Start and last written value of all five counters per listed player, or why the player was not joined |
| Disagreements with the kill feed | Kill and death rows that differ. Not shown on match type 13, or when the match type is unknown or the header and parser disagree |
| Possible objective counter change | Each change of the fourth counter, its own time if it has one, and the timer groups around it in file order |
| Timer resets | Calibrated 44–45 s countdowns after action, listed separately. A short or unreadable window after action is shown as not counted |
| Objective events in the feed | Kind and feed clock. The actor's name is never shown, only whether one was reported and whether that side could do it |

The two objective sections are separate observations. A counter change does not name a planter or carrier or say when a plant started, and a reset does not say why the timer restarted. There is no assist victim or KOST.

## Endpoint

`POST /api/matches/{id}/diagnostics` with `{"file": "...", "revision": "..."}`, where both come from the last decode (`files[i]` and `rounds[i].fileRevision`). It needs the [session token](DISTRIBUTION.md#app-api-and-session-token). The parser is not run again: the service uses the decode's parser JSON and reads the replay once.

| Status | Meaning |
|---|---|
| 200 | Result. `cached` is true when it came from the in-memory cache for that revision (16 rounds) |
| 400, 404 | Missing fields, or a file that is not in the last decode |
| 403 | No valid session token, Host or Origin |
| 409 | Not decoded, the file or revision changed (before or during the run), or `code: diagnostics_disabled` |
| 429 | `code: diagnostics_busy`. One run at a time |

`GET /api/app/status` reports `diagnosticsEnabled`.

A 200 payload has `version` 2, `evidence` `"candidate"`, `round`, `fileRevision`, `build`, `matchType` and:

| Key | Content |
|---|---|
| `parser` | `partialReported`, `partial` (known codes, `unrecognized` otherwise, `offRosterNames`), `winnerFlags`, `winConditions` |
| `stream` | `status` `ok`/`partial`/`unavailable`/`not_read`, `reason`, `skippedChunks` |
| `scoreboard` | `status`, `reason`, `players[]` (`playerIndex`, `name`, `side`, `status`, `reason`, `fields.<name>` with `baseline`, `last`, `delta`, `writeCount`, `decreases`, `chainedWrites`), `gatedFields` (counters not read for this build and match type), `rosterPlayers`, `joinedPlayers`, `unjoinedWrites`, `uncapturedTagHits` |
| `feedComparison` | `status` `compared`/`suppressed`/`unavailable`, `reason`, player counts, `unrosteredFeedKills`, `differences[]` |
| `clock` | `status`, `reason`, `segments[]`, `coverage` |
| `objective.counter` | `status`, `reason`, `changes[]`, `changesTotal`, `rejectedPlayers`, `unjoined[]` (nonzero writes of no listed player), `unjoinedTotal` |
| `objective` | `timerResets[]`, `unclassifiedWindows[]`, `feedEvents[]` |

Each `changes[]` row has `from`, `to`, `chained`, `write` (its own time, usually `unmatched_packet`), `previousGroup`, `nextGroup`, `nextResetSegment` and `nextResetReason` (`no_subsequent_group`, `no_later_reset` or `clock_unavailable`). Every section fails with a reason code, never an error message.

`playerIndex` counts the parser's player objects. Player names are included. Paths, file names, profile IDs, entity references, byte offsets, header text and native match IDs are not.

## Limits on damaged or hostile files

[`decode_diagnostics.py`](../decode_diagnostics.py) does not use `extract.load_stream`, which has no output limit. Its loader splits and skips the same way, so offsets match the other readers.

| Bound | Value | Reason code |
|---|---|---|
| File size | 256 MiB | `file_too_large` |
| zstd magics | 4,096 | `too_many_chunks` |
| Decompressed bytes | 384 MiB | `stream_too_large` |
| Hits of any player, timer or scoreboard tag | 200,000 | `too_many_records` |
| Snapshot record tags (saved maximum 940,894) | 4,000,000 | `too_many_records` |
| Time, checked between steps and inside the frame walk | 60 s | `time_budget_exceeded` |

The run happens in the server process without the library lock. Apart from the frame walk, a step cannot be interrupted; the byte and tag limits keep those linear. The walk can go over one long chain again from every start point, so `extract.find_frames` takes an optional `check` that diagnostics uses as its deadline. Other callers are unchanged.

Synthetic hostile files, each measured in its own process on the development machine (idle Python with the modules loaded: 33 MiB):

| File | On disk | Result | Time | Peak memory |
|---|---:|---|---:|---:|
| 1 GiB of zeros | 0.1 MB | `stream_too_large` | 2.0 s | 739 MiB |
| One valid chain just under the record-tag limit | 5.2 MB | completes | 2.8 s | 914 MiB |
| Player, timer and scoreboard tags near their limit | 0.3 MB | completes | 0.5 s | 290 MiB |
| 2,000 start points into one chain that fails | 5.7 MB | `time_budget_exceeded` | 60.1 s | 796 MiB |

## Evidence

2026-12-14, [`research/replay_diagnostics.py`](../research/replay_diagnostics.py) on 112 saved files. Patched parser SHA-256 prefix `109902167f64`; older source-tree `r6d.exe` prefix `98f0e4da29f3`.

| Measure | Patched | Older |
|---|---:|---:|
| Parsed / parser failures | 112 / 0 | 109 / 3 |
| Loader output equal to `load_stream` | 112/112 | 112/112 |
| Scoreboard `ok` / `partial` | 111 / 1 | 109 / 0 |
| Clock `ok` / `unknown` | 110 / 2 | 109 / 0 |
| Feed compared / suppressed (type 13) | 110 / 2 | 109 / 0 |
| Fourth-counter changes (all attackers, all +1) | 23 | 23 |
| followed by a timer reset / by no timer group | 21 / 2 | 21 / 2 |
| with a time of their own | 0 | 0 |
| Private values found in payloads | 0 | 0 |
| Rounds with a disable in the feed: one attacker change and one reset, no defender change | 4/4 | 4/4 |

The largest stream was 196 MB and the slowest run 1.5 s (earlier runs 1.3 s). One file has one chunk that does not decompress, which `load_stream` also dropped then; the preceding chunk is cut short, so a chance magic inside compressed bytes is the likely cause. Both loaders now [join such a frame](research/VALIDATION_FAILURES.md#snapshot-chain-cut-short-1-of-50-saved-failing-rounds); stopping at a frame with its own chunk header; these counts were not rerun. The nonzero counter changes and resets repeat the [earlier study](research/REPLAY_FOLLOWUP.md#plant-and-disable-attribution); they are not new evidence of what the counter means.

| Case | Observed |
|---|---|
| 32498, 17222, 22548 | One attacker change, then a reset in the next timer group. No plant in the feed |
| 19090, 40916 | One attacker change after the last timer group: `no_subsequent_group` |
| 34013 | One attacker change between action 82.913 s and a reset at table 142.31 s. Patched parser: actor unknown, no win condition. Older parser: both teams winners and a defender named for the plant, both shown as conflicts |
| 74450, 68985 | Type 13: comparison suppressed, clock `no_calibrated_segment`; 68985 has two players without an identity record. The older parser cannot read them |

The panel was run in headless Edge on 34013 with both parsers: no request before the button, one per press, no console errors and no page overflow at 1440 or 390 px. With `--no-diagnostics` the panel was absent. A hit test at 390×844 found the panel's first heading uncovered once scrolled into view; a stitched element screenshot shows the sticky app bar over it.

Synthetic controls in [`test_decode_diagnostics.py`](../test_decode_diagnostics.py) cover a reset without a change, a change with no later group, a short window after action (interruption), an action countdown that only continues, a disable event with no defender counter change, match types, legacy and partial parser output, damaged input, limits, token, revision, concurrency and the off switch.

## Not verified

Counter meanings against a visible scoreboard, what resets the timer, who planted or disabled, and pauses on saved rounds. A canceled plant or disable has no labelled example, so the interruption and disable controls show only that nothing is claimed. The installer build was not run. The panel was not tried through the Vite dev server, which serves no session token, so the request should get 403 there like the other token-guarded actions.
