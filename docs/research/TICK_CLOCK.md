# Candidate tick clock: interface and clock comparison

2026-12-14 · handoff assignment D · builds `10050079` and, for match types 1, 2, 7 and 22, `10079330` ([check](GAME_BUILDS.md#header-clock-and-scoreboard-readers-on-10079330-checked-2026-12-29), 2026-12-29). The tables below are the `10050079` comparison. [`research/native/tick_clock.py`](../../research/native/tick_clock.py) joins the header tick table to the millisecond timer groups. It is a **candidate** beside the playback clock. Production timing is unchanged, Custom playback is not promoted, and no result here has been compared with video.

## Three times that must stay separate

| Name | Meaning | Source |
|---|---|---|
| `tableS` | Seconds from the start of the file at a raw tick | header table |
| `originTableS` | Table second at which one countdown segment reaches zero: median of `tableS + countdownMs/1000` | header and timer groups |
| Label elapsed | `45` or `225` minus the displayed whole second. This is what the current fit is built on | sparse clock packets |

Label elapsed runs about **981 ms later** than millisecond elapsed (median of 2,217 held-out preparation and action packets, maximum 1,076 ms). A displayed second changes near the top of its interval. Never add this offset to `roundElapsedS`, and never compare `roundElapsedS` with a production `t` without allowing for it.

The file start is not the round start. In the standard rounds, prep begins between -0.50 and +0.07 table seconds (103 segments, median -0.02).

## Interface

~~~python
from research.native import extract, tick_clock

info, clock = tick_clock.open_clock(path)      # header and stream in one call
info, table = tick_clock.read_header(path)     # header only
info = tick_clock.read_metadata(path)          # header only, tick table untouched
clock = tick_clock.build_clock(stream, table, build=info['build'], frames=frames,
                               match_type=info['metadata']['matchType'])
clock.at_tick(tick)
clock.at_offset(offset, length)                # a packet in the decompressed stream
clock.table_seconds(tick)
clock.bracket(offset, length)                  # (tick before, tick after), file order only
clock.to_json()
~~~

Nothing raises for bad replay data. Every result is JSON-serialisable and uses the `ok` / `unknown` status words from [`clock_sync.py`](../../clock_sync.py).

### `read_header`

Returns `(info, table)`. `table` is None when `info['status']` is `unknown`.

- `info`: `version`, `status`, `reason`, `build`, `rows`, `durationS`, `metadata`, `fields`.
- `info['fields']`: allowlisted `[key, value]` text pairs in file order, **repeats included**. Player names, profile IDs, player IDs, operator and role entries and team names are dropped.
- `info['metadata']`: `matchId`, `datetime` (local wall text, no conversion), `gameVersion`, `matchType`, `roundNumberRaw`, `roundNumber` (raw + 1), `roundsPerMatch`, `roundsPerMatchOvertime`, `overtimeRoundNumber`, `matchResult`, `maxPlayersPerTeam`, `startingTeamScore0/1`, `teamScore0/1`, `startTimeMs`, `endTimeMs`, `gameModeId`, `worldId`, `playlistCategory`, `perspectiveKey`, `gmSettings`, `additionalTags`, `conflicts`, `invalid`.
- `gmSettings`, `matchResult` and `maxPlayersPerTeam` have their own gates: on `10079330` they are null and their pairs are left out of `fields`.
- A missing value is null. A single-valued key with two different values is null and listed in `conflicts`. A non-integer is null and listed in `invalid`.
- `matchId` and `perspectiveKey` (a truncated SHA-256 of the recording profile ID) identify a match and a recorder. Keep them out of logs and tracked files. The key supports equality checks only and is not anonymisation.
- Rejection reasons: `unreadable`, `bad_signature`, `truncated_header`, `field_count`, `token_too_large`, `header_too_large`, `bad_text`, `unsupported_build`, `row_count`, `truncated_table`, `row_order`, `table_bounds`. `unsupported_build` follows the `header` gate in [`builds.py`](../../research/native/builds.py).

Bounds: 4,096 fields, 64 KiB per token, 1 MiB for all key and value tokens together, 2,000,000 table rows, and the table must fit in the remaining file before it is read. A round is rejected past 256 segments (the saved library has at most three). `open_clock` also refuses files over 256 MiB. It decompresses the whole file through `extract.load_stream`, which has **no output limit**; `build_clock` rejects a stream over 512 MiB only after it exists. **F must not call `open_clock` on a request path.**

### `read_metadata`

Returns `info` only. It applies the same allowlist, build check, row count and table-length bound as `read_header`, but reads just the first table row and never the rest. `info['rows']` is the header's row count and `info['durationS']` is null. A missing first row, or one that is not tick 0 with a finite seconds value, is rejected as `table_bounds`. Later rows are not read, so later `row_order` damage and the last table second are not established; use `read_header` when a consumer needs them. All other rejection reasons are the same. The library scan uses this so a normal match list does not read 3.28 million table rows.

### `at_tick` and `at_offset`

~~~json
{"status": "ok", "reason": null, "basis": "tick", "tick": 902, "tableS": 45.1,
 "countdownMs": null, "segment": 1, "phase": "action", "remainingS": 179.8,
 "phaseElapsedS": 0.2, "roundElapsedS": 45.2, "roundElapsedReason": null}
~~~

- `tick` and `tableS` are filled for any tick inside the table, even when the clock is unknown.
- `countdownMs` is **observed** and present only when a timer group declares that exact tick. `remainingS` is **derived** from the segment origin.
- `phaseElapsedS` is null for `custom_extended`, whose starting length is not established.
- `roundElapsedS` is returned only for `prep` and `action`. For `prep` it is the prep countdown's elapsed time. For `action` it is a **nominal** 45 s plus the action countdown's elapsed time, not a measurement from this file's prep origin: the two origins were 179.98 to 180.07 s apart (102 files), so it can differ from time since prep began by about 70 ms. Round elapsed is offered only for match types **1, 2, 7 and 22**, the ones with calibrated prep and action rounds in the tables below. `roundElapsedReason` is `unanchored_phase` (the restarted 45 s countdown), `custom_unvalidated` (match types 3 and 4), `unknown_match_type` (no `match_type` given) or `unverified_match_type` (any other type, including 13).
- For `prep`, `action` and `reset`, `remainingS` and `phaseElapsedS` are clamped to the phase length, so neither goes below zero when the median origin sits slightly off a phase boundary.
- `at_offset` answers only when one timer group holds the whole packet, with `basis` `containing_group`. There is no nearest-group or interpolated fallback.
- `reason`: `invalid_tick`, `invalid_offset`, `unmatched_packet`, `outside_groups`, `between_segments`, `group_gap` (more than 1.5 s without a group), `countdown_zero`, a segment reason, or the clock reason.

### Segments, phases and rejection

A segment is a run of groups with one origin. A group further than 0.5 s from it starts a new segment, so missing groups stay in the same segment while a reset or pause does not. Zero countdown readings are never used for calibration.

`startReason` is `start`, `countdown_jump` or `countdown_drift`. `phase` comes from a segment's first countdown: `prep` (44–45 s), `action` (179–180 s), `reset` (44–45 s after action; the cause is not decoded, so this is not a plant claim) and `custom_extended` (1,700–1,800 s).

A 44–45 s window with no earlier `action` is `prep` only with positive support: no earlier segment of 30 or more groups (whatever its phase or status), and a phase start (`originTableS − 45`) within 1.0 s of table zero. Otherwise it is unknown with `unanchored_prep_window`, so a defuser reset in a late or partly unclassified recording gets no round elapsed. On 2026-12-14 all 103 calibrated preps in the saved library had no earlier segment and started between -0.496 and +0.066 s; segment and phase counts were unchanged by the rule.

Segment reasons: `too_few_groups` (under 30), `countdown_drift`, `short_segment` (starts at 1.5 s or less), `unknown_phase`, `unanchored_prep_window`, `ambiguous_phase` (two actions).

A pause shorter than 0.5 s, and the first 0.5 s of a longer one, stays inside the preceding segment. `countdownMs` then disagrees with `remainingS` by up to that much.

Clock reasons: `unsupported_build`, `unverified_match_type` (on `10079330`, any header match type but 1, 2, 7 and 22), `table_unavailable`, `stream_too_large`, `file_too_large`, `stream_unreadable`, `no_snapshot_frames`, `malformed_stream`, `no_timer_groups`, `ambiguous_timer` (more than one timer object), `overlapping_groups`, `invalid_group_tick`, `non_monotonic_groups`, `too_many_segments`, `no_calibrated_segment`. A group whose tick has no snapshot at that tick or the next one is not read at all.

## Proposed use by E and F

E landed without it. F landed as [decode diagnostics](../DECODE_DIAGNOSTICS.md), and the [packaging spec](../../packaging/siege-replay-lab.spec) now lists `research.native.tick_clock` and `clock_sync`.

**E (orientation-only rows).** Landed 2026-12-14 as [`rotationOnly`](../AIM_API.md#10-rotation-only-rows-rotation-only1). It does **not** call this reader: rows use the same fit as `tracks` and keep the raw tick. A consumer that wants `tableS`, `phase` or `roundElapsedS` can call `at_tick(tick)` and keep them in fields of their own, never on the `t` axis (the two are about a second apart, with a long tail).

**F (diagnostics).** Landed. It places a record that lies inside a timer group with `at_offset` and leaves others untimed, showing the groups around them from `bracket`. Walking the whole tail group chain to time other packets was not tried. No saved fourth-counter change sits inside a timer group.

**G (metadata).** Landed 2026-12-14 as [match metadata](MATCH_METADATA.md). It uses `read_metadata`, hashes a file only when the same match, round and perspective appears more than once, and never merges or deletes a recording.

## Comparison on saved rounds

Method: [`research/replay_tick_clock.py`](../../research/replay_tick_clock.py). Build `10050079`; 112 files attempted, 112 headers read, 110 clocks built, 2 rejected (`no_calibrated_segment`, both match type 13, first countdown 449 s). Parser: the source-tree executable, SHA-256 starting `98f0e4da29f3fa92`, with 109 successful parses and 3 failures (the two type-13 files and one type-1 file, the same three as the [original baseline](REPLAY_FOLLOWUP.md#import-and-roster-findings)). Unlike the earlier study's sparse and dense tables, which report the test bucket, **every table here pools all files**. Timer groups: 526,069, of which 502,113 fall in calibrated segments. No file had a second timer object, out-of-order or overlapping groups, or a `countdown_drift` split, so **pause handling is covered by synthetic fixtures only**. The largest within-segment residual was 304 ms.

Held-out rows are sparse clock packets with index % 5 == 2: 2,268 in the 110 built files (1,690 action, 527 prep, 37 reset, 2 custom, 12 outside any calibrated segment). Fits and phase offsets use the other four fifths of the same file.

### Held packets are not inside timer groups

**0 of 2,268** held packets lie inside a timer group. Across all 12,060 sparse packets, 12,013 start exactly 43 bytes after a timer group ends, inside a following group whose header tick is the packet's own tick (12,013 of 12,013). That enclosing group therefore cannot be scored against the packet: it is the source of the truth value. The "dense" method below is instead the **adjacent** preceding timer group. The other 47 packets get no dense value.

### Packet time, offset to table seconds

Error against the table time of the packet's own tick. Median / p95 / maximum in ms, on packets where both methods answer.

| Phase | n | Current offset interpolation | Adjacent timer group |
|---|---:|---:|---:|
| Preparation | 527 | 107 / 712 / 3,369 | 36 / 41 / 68 |
| Action | 1,689 | 97 / 378 / 2,857 | 36 / 40 / 68 |
| Reset | 36 | 88 / 655 / 1,823 | 35 / 67 / 67 |
| Custom extended | 2 | 2,738 / 5,439 / 5,439 | 34 / 34 / 34 |
| Outside segments | 2 | 441 / 451 / 451 | 33 / 34 / 34 |

The adjacent group is a few ticks earlier by construction, so its error is a near-constant lag, not noise.

Retained by match type and phase (n, then interpolation median / p95 / max, then adjacent):

| Type | Phase | n | Interpolation | Adjacent |
|---|---|---:|---:|---:|
| 1 (quick) | prep / action | 28 / 74 | 72 / 614 / 1,088 ; 70 / 344 / 585 | 35 / 38 / 38 ; 36 / 41 / 67 |
| 2 (ranked) | prep / action / reset | 406 / 1,320 / 21 | 115 / 730 / 3,369 ; 100 / 384 / 2,857 ; 96 / 361 / 1,823 | 36 / 41 / 67 ; 36 / 40 / 68 ; 36 / 40 / 67 |
| 3 (Custom local) | prep / action / extended | 1 / 1 / 2 | 15 ; 1,983 ; 2,738 (max 5,439) | 34 ; 34 ; 34 |
| 7 | prep / action / reset | 65 / 222 / 13 | 94 / 630 / 923 ; 92 / 346 / 920 ; 45 / 283 / 283 | 36 / 67 / 68 ; 36 / 40 / 67 ; 34 / 67 / 67 |
| 22 | prep / action / reset | 27 / 72 / 2 | 88 / 430 / 1,910 ; 80 / 363 / 714 ; 353 / 655 / 655 | 36 / 41 / 45 ; 37 / 40 / 41 ; 38 / 40 / 40 |

### Elapsed labels, current fit against dense mapping

Residual against the displayed label, on the same held packets. "Current" is `tick_at_offset` then `clock_fit` refitted on the retained packets. "Dense" is the adjacent group's table time plus the phase's median label offset from retained packets. Both use the label origin, so the 981 ms convention does not enter. Custom is excluded: production rejects its extended clock.

| Type | Phase | n | Current | Dense |
|---|---|---:|---:|---:|
| all standard | prep | 526 | 1,337 / 10,468 / 27,238 | 9 / 23 / 95 |
| all standard | action | 1,688 | 1,038 / 8,198 / 47,786 | 9 / 22 / 66 |
| 1 | prep / action | 28 / 74 | 2,612 / 12,453 / 17,437 ; 2,259 / 12,770 / 22,682 | 9 / 26 / 28 ; 8 / 25 / 61 |
| 2 | prep / action | 406 / 1,320 | 1,327 / 9,705 / 24,430 ; 989 / 8,408 / 47,786 | 10 / 23 / 95 ; 9 / 22 / 66 |
| 7 | prep / action | 65 / 222 | 1,193 / 18,246 / 27,238 ; 1,191 / 8,014 / 9,272 | 7 / 22 / 41 ; 9 / 22 / 48 |
| 22 | prep / action | 27 / 72 | 1,348 / 3,828 / 8,187 ; 1,383 / 3,180 / 26,829 | 8 / 20 / 20 ; 8 / 22 / 23 |

The reset phase has no label comparison here.

### Later millisecond readings

Origin from the first third of each segment, tested on the later two thirds. The current column is the full sparse fit against the same readings and includes the label convention.

| Phase | n | Table | Current fit |
|---|---:|---:|---:|
| Preparation | 81,398 | 4 / 13 / 274 | 1,305 / 7,127 / 20,328 (n 79,380) |
| Action | 240,765 | 6 / 15 / 231 | 1,265 / 9,017 / 53,042 (n 237,374) |
| Reset | 7,245 | 3 / 9 / 104 | not fitted |
| Custom extended | 5,413 | 2 / 4 / 144 | not fitted |

### Kill feed packets

109 of the 110 files with a clock had parser JSON. 742 kills, 738 matched a packet, 685 inside a timer group, 639 bracketed by sparse packets, 610 both. All 685 group countdowns floor to the feed second. For the 610, interpolation differs from the containing group by 85 / 428 / 2,269 ms (action, n 591) and 78 / 621 / 621 ms (reset, n 19). This is disagreement between two methods, not shot-timing error. These counts reproduce the [follow-up study](REPLAY_FOLLOWUP.md#feed-packets).

### Named cases

| Case | Observed |
|---|---|
| 36067 | Prep origin 44.50 and action origin 224.49 table s; first group at table 0.10, so prep began about 0.5 s before the file. Header duration `(endtime − starttime)/1000` is 228.075 s against a last table row of 227.538 s, a 0.537 s excess close to that 0.496 s lead. |
| 34013 | Prep, action and reset segments with origins 45.02, 225.02 and 187.07. Action stops at 82.913 s; reset starts at 44.760 s. |
| 6517 | One sparse packet, so offset interpolation has no answer (`tick_at_offset` returns None). Dense groups give a 25-group unknown lead-in and a calibrated `custom_extended` segment. |
| 10233 | Same shape, with seven sparse packets. Lead-in of 8 groups stays unknown. |
| 17737 | Custom with prep and action. Three sparse packets leave `clock_fit` on its placeholder rate. Dense segments are calibrated phase-locally; round elapsed stays null. |

### Header duration and prep start

On 112 files the header duration exceeds the last table row by a median of 0.013 s (-0.026 to 0.537). Only two files exceed 0.1 s: 36067, and one with a 0.109 s excess whose prep starts at table +0.019. Across the 103 files with a calibrated prep segment, the excess and the prep lead differ by 0.066 / 0.164 / 0.208 s (median / p95 / maximum). The 36067 match is one observation. It does not show that header `starttime` marks prep start.

### Rerun of the earlier study

On the same day, `research.replay_followup --deep` and `research.replay_timing` were rerun on the current 112 files with the parser above. Test-bucket results match the published figures:

| Measure | Rerun | Published |
|---|---|---|
| Later millisecond readings against the table, prep (n 34,102) | 4.43 / 14.31 / 172.92 | 4.43 / 14.31 / 172.92 |
| Same, action (n 97,827) | 5.80 / 14.33 / 153.93 | 5.80 / 14.33 / 153.93 |
| Median label offset, prep / action | 984.8 / 984.9 | about 985 |
| Table plus phase offset, prep (n 227) / action (n 689) | 9 / 23 / 48 and 9 / 21 / 48 | same |
| Current fit refitted, prep / action | 1,445 / 9,712 / 16,792 and 1,037 / 10,089 / 47,736 | same |
| Full sparse fit against action readings (median) | 1,292 | 1,292 |
| Custom later readings (n 2,794 / 8,029) | 1.53 / 3.73 / 5.97 and 1.96 / 4.47 / 143.52 | same |
| Feed disagreement (n 610) | 85 / 431 / 2,269 | 85 / 431 / 2,270 |

Counts also match: 572,344 snapshots, 12,060 sparse packets, 526,069 timer groups, 109 parses, 742 kills with 738 / 639 / 685 matched, bracketed and inside a group.

## Limits

- Nothing was compared with video, a visible HUD or a labeled pause. Which of the two elapsed axes matches the screen is not established.
- Residuals use values from the same file. They show internal consistency and method disagreement.
- One game build and one local library. Match types 1 and 22 have five rounds each; Custom has two usable prep or action rows per comparison.
- Phase windows were chosen from this library. A recording that starts mid-phase gets `unknown_phase`, and a 45 s window that follows it gets `unanchored_prep_window`. A recording that begins within about a second of a defuser reset would still be labelled `prep`; no saved file shows this.

## Reproduce

~~~powershell
python -m unittest test_tick_clock
python -m research.replay_cases
python -m research.replay_tick_clock
python -m research.replay_tick_clock --case 36067 --case 34013 --case 6517 --case 10233 --case 17737
python -m research.replay_followup --deep --workers 3 > out/tick_clock/followup-repro.jsonl
python -m research.replay_timing out/tick_clock/followup-repro.jsonl
~~~

The full run writes `out/tick_clock/compare.jsonl` (no paths, names or IDs) and prints milliseconds in median, p95 and maximum order. p95 is nearest rank. `--parser` selects the executable used for feed packets.
