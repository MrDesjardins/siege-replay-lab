# Match metadata and duplicate flags

2026-12-14 — handoff G — builds `10050079` and `10079330` ([check](GAME_BUILDS.md#header-clock-and-scoreboard-readers-on-10079330-checked-2026-12-29), 2026-12-29: 162 headers against the parser, 30 folders with no conflict or duplicate). Library scans read each replay header only, through the bounded [`tick_clock.read_metadata`](TICK_CLOCK.md#read_metadata). Nothing here changes decode, playback, timing or stored files.

## What ships

- [`research/native/match_metadata.py`](../../research/native/match_metadata.py) maps one header to per-file facts, one folder to a match context, and the library to possible duplicate groups.
- [`server.py`](../../server.py) adds `context` and `duplicates` to every match entry from `ReplayLibrary.list_matches`. Header metadata is cached by `(path, size, mtime_ns)` and content hashes by the same fingerprint, each an LRU of 4,096 entries cleared when the replay root changes. These caches have their own lock, so listing does not wait for a decode, and a failed open (`unreadable`) is not cached.
- Match gallery cards show up to five short facts in order: the round format, `Includes overtime`, `N perspectives`, `Folder time disagrees`, and `Possible duplicate copy` ([`matchLibrary.ts`](../../ui/src/lib/matchLibrary.ts)). The same facts are in the card tooltip. The line wraps and the card grows past square when needed, so the copy warning is not cut off. There are no new filters or detail panels, and nothing is merged, moved or deleted.
- `playedAt` prefers the earliest header start time. When no header start is readable it falls back to the existing folder/mtime logic. Before a match is decoded, `mode` falls back to `custom` for match types 3 and 4 and `standard` otherwise; a decoded mode still wins.

The card says only that a copy is possible. The full group, perspective and revision details are in the API response.

**Private keys stay in the server.** `file_info` records hold `matchKey` and `perspectiveKey`, unsalted hashes of the native match and recording profile IDs. `match_context` and `duplicates` drop both. Instead, files and perspectives carry `perspective` labels (`P1`, `P2`) and duplicate groups carry `group` labels (`D1`). The labels mean something within one response only and can change on the next one. Never return a `file_info` record to a client.

## Per-file facts

`file_info(path)` is a server-side record. It holds no path, raw native match ID, raw profile ID, player name or team name. Header integers below zero or above 2^53 − 1 are null:

| Field | Meaning |
|---|---|
| `status`, `reason`, `build` | Header read result and build gate from `read_metadata` |
| `matchKey` | `sha256("native-match:" + matchId)[:16]`, or null when the ID is missing. Server only |
| `matchType`, `mode` | Header match type; `custom` only for 3 and 4, `standard` otherwise, null when unreadable |
| `round`, `overtimeRound` | `roundNumber` (raw + 1) and `overtimeRoundNumber` |
| `roundsPerMatch`, `overtimeRounds` | Header `roundsPerMatch` and `roundsPerMatchOvertime`, repeated verbatim |
| `roundLabel` | `Round r of total` when `r` is between 1 and the sum of the two header counts; otherwise `Round r` |
| `formatLabel` | For example `6 rounds + 3 overtime`; the overtime part is omitted when the header count is zero |
| `startedAt` | UTC ISO time from `startTimeMs`, or null |
| `headerDateTime` | Raw zone-free wall text from the header, never converted |
| `utcOffsetMinutes` | Inferred `round((wall_as_utc - startTime) / 60 s)`, the local wall offset from UTC. It is null outside −12:00 to +14:00, and is reported for comparison only and never applied |
| `perspectiveKey` | Hashed recording key from `tick_clock`; equality only. Server only |
| `gmSettings`, `additionalTags` | Allowlisted text tokens in file order, repeats included. `gmSettings` is null on `10079330`, where the parser lists none to compare with. The header reader also nulls `matchResult` and `maxPlayersPerTeam` there; neither is returned here |
| `metadataConflicts`, `metadataInvalid` | Keys whose single value disagreed, or whose integer was invalid, in the header |

Capacity (`maxPlayersPerTeam`) is not returned and is never treated as attendance or roster size. Round format and overtime are read from the header fields as written: no phase rule is inferred, and `overtimeRound` is shown as its own number. Repeated settings stay in order; the 112 saved files include 10 with repeated `gmSettings` values (up to 56 entries).

## Match context

`match_context(records, folder=..., labels=...)` summarises one match folder and is safe to return. `labels` comes from `perspective_labels` over the whole library, so folders agree with each other and with `duplicates`:

- `status` is `ok` when every file header is readable, `partial` when some are, and `unknown` when none are.
- `reasons` lists `some_files_unreadable` for a partial read; the shared header reason for an unreadable folder; and `match_id`, `match_type` or `round_format` when readable files disagree on an identity or format field. Disagreed values are null rather than picked.
- `rounds` is the number of distinct round numbers, `overtimeRoundsSeen` counts files with an overtime round above zero, `perspectives` counts distinct perspective keys, and `overtime` is true when any overtime round was seen.
- `playedAt` is the earliest `startedAt`; `utcOffsets` is the sorted distinct offset list. A daylight-saving change keeps both offsets (the synthetic test uses UTC+1 then UTC+2) and no fixed eight-hour shift is applied.
- `timeConflict` compares the **round 1** header wall time with the folder name's creation wall time, parsed from `Match-YYYY-MM-DD_HH-MM-SS-...`. A gap above 120 s sets `folder_time`. The first saved round began 23–73 s after folder creation on all 30 folders of `10050079`, and 52–110 s on 30 folders of `10079330` (2026-12-29), so only round 1 is compared: a folder without a readable round 1 (joined late, or early rounds deleted) is not checked. The slowest measured round 1 in folders that start there was 72 s. Both are zone-free wall times, so a match created within about a minute of a daylight-saving change would also be flagged. A renamed or copied folder can therefore still look consistent if it keeps the original time, and a folder name without that pattern is not compared.
- `files` keeps each file's per-file facts plus its `name`, with `perspective` in place of the two private keys.

`TICK_CLOCK.md` describes the metadata-only header read: it checks the signature, build, field count, table-length bound and the first table row, but does not read the rest of the table. `rows` is the header count and `durationS` stays null; a damaged later row does not make a metadata read fail, and the last tick time is not established. Use `read_header` for that.

## Possible duplicates

`duplicates(records, hasher=content_hash)` works across the whole library:

1. Files that are not `ok`, or lack a `matchKey`, `round` or `perspectiveKey`, are counted in `unidentified` and are never grouped.
2. The rest are grouped by `(matchKey, round)`, then by `perspectiveKey`.
3. A `(matchKey, round)` group is returned only when at least one perspective has two or more files. Two people recording the same round are separate evidence and are not duplicates; single-copy perspectives are neither flagged nor hashed.
4. For a repeated perspective, the full file is hashed with SHA-256 (`content_hash`, 1 MiB chunks). Equal digests for every copy mean copied or renamed identical files (`identical`). Two different digests mean `changed`. When a copy has no digest and the known ones agree, both are false: the bytes were not compared. One match list reads at most 256 MiB of not yet cached copies, so a library with many duplicates is compared over several lists; a file that cannot be opened stays not compared. Nothing is resolved automatically. Each file carries `revision` as the first 16 digest characters, or null when unknown.
5. A group reports its `group` label, `round`, `duplicatePerspectives`, every perspective with `duplicate`, `identical`, `changed` and its files, and `matches` (all folders in the group). `suspected` is true when any group exists.

`for_match(result, match)` returns only the groups and files that touch that folder through a duplicated perspective; a distinct-perspective folder in the same group is not flagged. This is what a match entry's `duplicates` field contains. The flag can mean identical copies or changed bytes for the same perspective; it never asserts which file is authoritative.

## Saved-file check

All 112 files in 30 local match folders (build `10050079`, patched parser not needed) were read with `file_info`, `match_context` and `duplicates`:

- 112/112 headers `ok`; 30/30 contexts `ok`, with no reasons, conflicts or invalid metadata and no folder-time conflict. The local folder rotates and only aggregate counts are kept here.
- Per-file formats: `6 rounds + 3 overtime` 105, `4 rounds + 1 overtime` 5, `1 round` 2. Per-folder formats: 27, 1 and 2. Overtime round numbers are 0 on 108 files, 1 on 3 and 2 on 1; three folders see an overtime round.
- Match types: 2 on 78 files, 7 on 12, 3 on 10, 1 on 5, 22 on 5 and 13 on 2. Modes: standard 102, custom 10. All 112 files had one perspective key and 30 distinct match keys across the library.
- Every file inferred `utcOffsetMinutes` `-480` (local wall is UTC−8 on this machine during the saves). That value is reported as inferred, not hard-coded: synthetic tests cover a positive offset, a negative offset and a DST change.
- `duplicates` reported no suspected group and no unidentified file. Two identical copies, renamed files, changed bytes, missing identity and unknown bytes are covered by synthetic fixtures instead.

## Audit follow-up

2026-12-14, after integration. Five defects in the first version were reproduced with synthetic probes and fixed:

- Both header hashes were in the `/api/matches` response.
- A header with a 400-digit start time or a 4,300-digit round number made the whole list request raise.
- Listing waited on the decode lock.
- A duplicate with one unreadable copy was reported `identical`.
- A transient open failure stayed cached for that file revision.

The gallery's one-line facts row also cut off the copy warning at 1440 and 390 px. `research.native.match_metadata` is now listed in the packaging `hiddenimports`.

The second pass added the 256 MiB limit, because hashing was unbounded. On a synthetic library of 240 files of 7.2 MiB (the local median), every one duplicated, the first list took 2.3 s and repeats 0.14 s before the limit. With it, the first took 1.1–1.2 s, the next ones 0.2–0.4 s, and all copies were compared by the seventh. The first list took 1.0–1.1 s with hashing switched off too, so most of it is the first open of freshly written files.

`list_matches` on the local library (112 files, 30 folders, two runs each of seven new library objects and 21 repeat calls; the OS file cache was warm): before handoff G (`1991c6f`) 51–52 ms median; with G and these fixes 70–71 ms for a new library and 54–55 ms on repeat. The response grew from 24 KiB to 107 KiB. A disk-cold first scan was not measured. The rerun on the same files found 112 headers `ok`, no null offset, no duplicate and no folder-time conflict.

Headless Edge, synthetic library of five folders, 1440 and 390 px, with the current payload and with `context` and `duplicates` removed: no page error or horizontal overflow, no cut-off facts or link, and cards without facts stayed square. No screenshot used real replays.

## Checks

- After the audit: Python discovery ran 871 tests with six skips and no failures, 325 UI tests passed and the production build passed.
- At first delivery: Python discovery: 862 tests, six skips, no failures. `test_tick_clock` and `test_match_metadata` ran 43 tests together, including 15 metadata tests and 4 metadata-read tests; `test_server.NativeMetadataTest` added 3.
- UI: 325 tests passed (`npm.cmd --prefix ui test`) and the production build passed (`npm.cmd --prefix ui run build`) with the existing large-chunk warning.
- Not checked: an installed/frozen build, live capture or footage comparison. The metadata and duplicate flags are header/library facts, not gameplay evidence; the 120 s folder-time tolerance and the 4,096-entry caches are implementation limits.
