# Match metadata and duplicate flags

2026-12-14 — handoff G — build `10050079`. Library scans read each replay header only, through the bounded [`tick_clock.read_metadata`](TICK_CLOCK.md#read_metadata). Nothing here changes decode, playback, timing or stored files.

## What ships

- [`research/native/match_metadata.py`](../../research/native/match_metadata.py) maps one header to per-file facts, one folder to a match context, and the library to possible duplicate groups.
- [`server.py`](../../server.py) adds `context` and `duplicates` to every match entry from `ReplayLibrary.list_matches`. Header metadata is cached by `(path, size, mtime_ns)` and content hashes by the same fingerprint, each an LRU of 4,096 entries cleared when the replay root changes.
- Match gallery cards show up to five short facts in order: the round format, `Includes overtime`, `N perspectives`, `Folder time disagrees`, and `Possible duplicate copy` ([`matchLibrary.ts`](../../ui/src/lib/matchLibrary.ts)). The same facts are in the card tooltip. There are no new filters or detail panels, and nothing is merged, moved or deleted.
- `playedAt` prefers the earliest header start time. When no header start is readable it falls back to the existing folder/mtime logic. Before a match is decoded, `mode` falls back to `custom` for match types 3 and 4 and `standard` otherwise; a decoded mode still wins.

The card says only that a copy is possible. The full group, perspective and revision details are in the API response.

## Per-file facts

`file_info(path)` returns no path, native match ID, recording profile ID, player name or team name:

| Field | Meaning |
|---|---|
| `status`, `reason`, `build` | Header read result and build gate from `read_metadata` |
| `matchKey` | `sha256("native-match:" + matchId)[:16]`, or null when the ID is missing |
| `matchType`, `mode` | Header match type; `custom` only for 3 and 4, `standard` otherwise, null when unreadable |
| `round`, `overtimeRound` | `roundNumber` (raw + 1) and `overtimeRoundNumber` |
| `roundsPerMatch`, `overtimeRounds` | Header `roundsPerMatch` and `roundsPerMatchOvertime`, repeated verbatim |
| `roundLabel` | `Round r of total` when `r` is between 1 and the sum of the two header counts; otherwise `Round r` |
| `formatLabel` | For example `6 rounds + 3 overtime`; the overtime part is omitted when the header count is zero |
| `startedAt` | UTC ISO time from `startTimeMs`, or null |
| `headerDateTime` | Raw zone-free wall text from the header, never converted |
| `utcOffsetMinutes` | Inferred `round((wall_as_utc - startTime) / 60 s)`, the local wall offset from UTC. It is reported for comparison only and never applied |
| `perspectiveKey` | Hashed recording key from `tick_clock`; equality only |
| `gmSettings`, `additionalTags` | Allowlisted text tokens in file order, repeats included |
| `metadataConflicts`, `metadataInvalid` | Keys whose single value disagreed, or whose integer was invalid, in the header |

Capacity (`maxPlayersPerTeam`) is not returned and is never treated as attendance or roster size. Round format and overtime are read from the header fields as written: no phase rule is inferred, and `overtimeRound` is shown as its own number. Repeated settings stay in order; the 112 saved files include 10 with repeated `gmSettings` values (up to 56 entries).

## Match context

`match_context(records, folder=...)` summarises one match folder:

- `status` is `ok` when every file header is readable, `partial` when some are, and `unknown` when none are.
- `reasons` lists `some_files_unreadable` for a partial read; the shared header reason for an unreadable folder; and `match_id`, `match_type` or `round_format` when readable files disagree on an identity or format field. Disagreed values are null rather than picked.
- `rounds` is the number of distinct round numbers, `overtimeRoundsSeen` counts files with an overtime round above zero, `perspectives` counts distinct perspective keys, and `overtime` is true when any overtime round was seen.
- `playedAt` is the earliest `startedAt`; `utcOffsets` is the sorted distinct offset list. A daylight-saving change keeps both offsets (the synthetic test uses UTC+1 then UTC+2) and no fixed eight-hour shift is applied.
- `timeConflict` compares the **earliest** header wall time with the folder name's creation wall time, parsed from `Match-YYYY-MM-DD_HH-MM-SS-...`. A gap above 120 s sets `folder_time`. The first saved round began 23–73 s after folder creation on all 30 folders, so later rounds are not compared with the folder time. A renamed or copied folder can therefore still look consistent if it keeps the original time, and a folder name without that pattern is not compared.
- `files` keeps each file's per-file facts plus its `name`.

`TICK_CLOCK.md` describes the metadata-only header read: it checks the signature, build, field count, table-length bound and the first table row, but does not read the rest of the table. `rows` is the header count and `durationS` stays null; a damaged later row does not make a metadata read fail, and the last tick time is not established. Use `read_header` for that.

## Possible duplicates

`duplicates(records, hasher=content_hash)` works across the whole library:

1. Files that are not `ok`, or lack a `matchKey`, `round` or `perspectiveKey`, are counted in `unidentified` and are never grouped.
2. The rest are grouped by `(matchKey, round)`, then by `perspectiveKey`.
3. A `(matchKey, round)` group is returned only when at least one perspective has two or more files. Two people recording the same round are separate evidence and are not duplicates; single-copy perspectives are neither flagged nor hashed.
4. For a repeated perspective, the full file is hashed with SHA-256 (`content_hash`, 1 MiB chunks). Equal digests mean copied or renamed identical files (`identical`). Different digests, or a hasher that raises `OSError` or returns no digest, mean `changed`: the bytes are not assumed equal and nothing is resolved automatically. Each file carries `revision` as the first 16 digest characters, or null when unknown.
5. A group reports `duplicatePerspectives`, every perspective with `duplicate`, `identical`, `changed` and its files, and `matches` (all folders in the group). `suspected` is true when any group exists.

`for_match(result, match)` returns only the groups and files that touch that folder through a duplicated perspective; a distinct-perspective folder in the same group is not flagged. This is what a match entry's `duplicates` field contains. The flag can mean identical copies or changed bytes for the same perspective; it never asserts which file is authoritative.

## Saved-file check

All 112 files in 30 local match folders (build `10050079`, patched parser not needed) were read with `file_info`, `match_context` and `duplicates`:

- 112/112 headers `ok`; 30/30 contexts `ok`, with no reasons, conflicts or invalid metadata and no folder-time conflict. The local folder rotates and only aggregate counts are kept here.
- Per-file formats: `6 rounds + 3 overtime` 105, `4 rounds + 1 overtime` 5, `1 round` 2. Per-folder formats: 27, 1 and 2. Overtime round numbers are 0 on 108 files, 1 on 3 and 2 on 1; three folders see an overtime round.
- Match types: 2 on 78 files, 7 on 12, 3 on 10, 1 on 5, 22 on 5 and 13 on 2. Modes: standard 102, custom 10. All 112 files had one perspective key and 30 distinct match keys across the library.
- Every file inferred `utcOffsetMinutes` `-480` (local wall is UTC−8 on this machine during the saves). That value is reported as inferred, not hard-coded: synthetic tests cover a positive offset, a negative offset and a DST change.
- `duplicates` reported no suspected group and no unidentified file. Two identical copies, renamed files, changed bytes, missing identity and unknown bytes are covered by synthetic fixtures instead.

## Checks

- Python discovery: 862 tests, six skips, no failures. `test_tick_clock` and `test_match_metadata` ran 43 tests together, including 15 metadata tests and 4 metadata-read tests; `test_server.NativeMetadataTest` added 3.
- UI: 325 tests passed (`npm.cmd --prefix ui test`) and the production build passed (`npm.cmd --prefix ui run build`) with the existing large-chunk warning.
- Not checked: an installed/frozen build, live capture or footage comparison. The metadata and duplicate flags are header/library facts, not gameplay evidence; the 120 s folder-time tolerance and the 4,096-entry caches are implementation limits.
