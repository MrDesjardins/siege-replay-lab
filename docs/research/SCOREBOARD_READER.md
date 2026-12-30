# Scoreboard reader and discrepancy report

2026-12-14 · handoff assignment C · builds `10050079` (all fields) and `10079330` (kills, deaths, fourth on match types 1, 2, 7 and 22; [check](GAME_BUILDS.md#header-clock-and-scoreboard-readers-on-10079330-checked-2026-12-29), 2026-12-29). The evidence below is from `10050079`. [research/native/scoreboard.py](../../research/native/scoreboard.py) is implemented and tested on synthetic bytes and saved files. Only the optional [decode diagnostics](../DECODE_DIAGNOSTICS.md) calls it. All five fields (kills, deaths, assists, fourth, score) stay **candidates**: no value has been compared with a visible scoreboard.

It extends the probe in the [follow-up](REPLAY_FOLLOWUP.md#recovered-scoreboard-fields), which read only the first field of each tail record. Its counts still reproduce unchanged.

## Interface

~~~python
from research.native import extract, scoreboard

stream = extract.load_stream(path)
result = scoreboard.read_scoreboard(stream, raw['players'], build=raw['codeVersion'],
                                    match_type=2)  # header match type; frames= optional
feed = scoreboard.feed_differences(result, raw)
gaps = scoreboard.adjacent_gaps(result, raw, next_result, next_raw)
~~~

`raw` is the parser JSON for the same file. The three functions are pure and their results are JSON-serialisable. Rows are keyed by `playerIndex`, the position in the `players` list passed in. No profile ID, username or entity reference is returned. Byte `offset` values locate records in the decompressed stream.

### `read_scoreboard`

| Key | Meaning |
|---|---|
| `version`, `build`, `evidence` | `2`, the supplied build, always `"candidate"` |
| `gatedFields`, `gatedReason` | Fields not read here. They are absent from every row, from `unjoinedWrites` and from `coverage.unjoinedWrites`; the baseline block is still read whole. `directWrites`, `chainedWrites` and `uncapturedTagHits` still count the writes of gated fields. `gatedReason` is `unverified_match_type` when `match_type` is not one checked on the build (on `10079330`: none, 3, 4, 13 and any other but 1, 2, 7, 22), and then all five are listed |
| `status`, `reason` | `ok` (every listed player joined), `partial`, or `rejected` with a reason |
| `players[]` | One row per listed player: `playerIndex`, `status`, `reason`, `baselineOffset`, `fields` (null when rejected) |
| `fields.<name>` | `baseline`, `last`, `delta`, `writeCount`, `chainedWrites`, `decreases`, `writes[]` of `{offset, value, chained}` in file order, `writesTruncated` |
| `unjoinedWrites[]` | Writes on references with no joined player: `{group, field, offset, value, chained}`. `group` is a round-local ordinal |
| `coverage` | `rosterPlayers`, `joinedPlayers`, `baselineBlocks`, `unjoinedBaselineBlocks`, `directWrites`, `chainedWrites`, `unjoinedWrites` per field, `unjoinedWritesTruncated`, `uncapturedTagHits` |

A row with `writeCount` 0 means no write was seen. It does not prove the value stayed the same. `uncapturedTagHits` above zero means tail tag bytes did not fit a known record shape, so writes may be missing.

Round reasons, with no player rows: `unsupported_build`, `stream_too_large` (over 512 MiB), `empty_roster`, `no_snapshot_frames`. `no_joined_players` keeps the rows and their reasons. A missing zstandard dependency still raises from `extract.load_stream`, and the reader does not catch errors from malformed parser JSON.

Player reasons: `no_profile` (missing, empty or not a string), `ambiguous_profile`, `ambiguous_name`, `no_identity_block` (no unique HP prefix join), `missing_baseline`, `incomplete_baseline`, `multiple_baselines`, `duplicate_reference`. A player with a profile but an empty name can still join. The roster may be shorter than the match. Records belonging to unlisted players then stay unjoined.

Stored writes are capped at 4,096 per player and field and unjoined writes at 512 per round. Counts and last values stay exact beyond the caps.

### Comparisons

`feed_differences` returns `comparedPlayers`, `uncomparedPlayers`, `unrosteredFeedKills` and `differences[]` of `{playerIndex, field, scoreboard, feed, teamKills}` for kills and deaths. Pass the same player list the reader received. A difference is a disagreement, not an error verdict.

`adjacent_gaps` links two results by profile internally and returns `linkedPlayers` and `gaps[]` of `{playerIndex, nextPlayerIndex, field, last, nextBaseline, gap}`. It returns `not_adjacent` unless the rounds share a native match ID and are numbered consecutively, and `rejected_round` when either result was rejected. It does not check for two copies of the same round.

## Record shapes

A baseline is `23`, a four-byte reference, four zero bytes, then the five fields separated by `22`, each a four-byte tag, width `04` and a little-endian uint32. A tail write is `23`, reference, zeros and one field. **Further fields of the same record follow `22`.** The reader follows these chains and marks them `chained`. It never infers a reference from a neighbouring one.

On the 109 files the older parser read, the tail held 10,406 head writes and 73 chained writes, with no scoreboard tag bytes left over. Of the chained writes, 21 changed a score. The rest repeat the current value, including ten joined players' full five-field blocks re-emitted in the tail.

## Evidence

The report was run with two parsers, because the reader takes its roster and feed from parser JSON. The table and the case sections below use the older parser. [The patched rerun](#patched-parser-rerun) adds the three files it could not read.

Older parser: source-tree `r6d.exe`, SHA-256 `98f0e4da29f3fa9268b64e123ffdf8add1fe817709390b14ce4f215208e1b1cb`. 112 files attempted, 109 parsed, 3 parser failures (not read). All 109 rounds returned `ok`: 1,000/1,000 listed player rows joined, none rejected. 80 consecutive round pairs gave 798 player links.

| Field | Equals next baseline | Wrong profile coincidences |
|---|---:|---:|
| Score | 798/798 | 24/7,166 |
| Assists | 798/798 (191/191 changed) | 380/1,713 |
| Kills | 798/798 (386/386 changed) | 519/3,464 |
| Deaths | 798/798 (595/595 changed) | 2,588/5,343 |
| Fourth | 796/798 (21/21 changed) | 6/189 |

The changed-value and wrong-profile columns use the [control method](REPLAY_FOLLOWUP.md#wrong-profile-control). These 109 rounds have no partial roster, duplicate reference or incomplete block. The patched rerun has one partial result; duplicate references and incomplete blocks are covered by synthetic tests only.

### Patched parser rerun

2026-12-14. Parser: the pin plus [parser.patch](../../parser.patch), built with Go 1.23.4, SHA-256 `109902167f64a86960633e3ceb1c69a958493ca4912f9c016374104e53619f86`. Command: `python -m research.replay_scoreboard_gaps --parser <that r6d.exe>`.

| Measure | Older parser | Patched parser |
|---|---:|---:|
| Files parsed / rejected | 109 / 3 | 112 / 0 |
| Rounds `ok` / `partial` | 109 / 0 | 111 / 1 |
| Player rows joined | 1,000 of 1,000 | 1,030 of 1,032 |
| Head / chained writes | 10,406 / 73 | 11,602 / 148 |
| Round pairs / player links | 80 / 798 | 82 / 817 |
| Score, assists, kills, deaths equal next baseline | 798/798 each | 817/817 each |
| Fourth equals next baseline | 796/798 | 815/817 |
| Wrong profile: score / assists | 24/7,166 ; 380/1,713 | 24/7,328 ; 393/1,748 |
| Wrong profile: kills / deaths / fourth | 519/3,464 ; 2,588/5,343 ; 6/189 | 526/3,534 ; 2,618/5,431 ; 6/189 |
| Kill / death rows that disagree with the feed | 27 / 0 | 46 / 20 |
| Unjoined nonzero score writes / equal to the gaining team | 99 / 99 | 358 / 100 |
| Largest decompressed stream | 86 MB | 196 MB |

The partial round lists 12 players. Ten join and two are rejected with `no_identity_block`. No scoreboard tag bytes are left uncaptured, the two fourth-field gaps and the five chained score gaps are unchanged, and the 109 files both parsers read also give 27 kill rows and 1,000 joined rows with the patched one.

**Do not compare counters with the feed on match type 13 rounds.** The two recovered type-13 files hold 19 of the 19 new kill rows and 19 of the 20 death rows. Their counters rise by 226 kills and 219 deaths while the feed lists 102 kills. Of those 102, the actor's counter moved for 49, a teammate's for 34, an opponent's for 3, an opponent's under an unlisted actor name for 1, and 15 have no paired death write. Why the two sources differ there is not known. Assignment F must flag or suppress counter and feed comparisons for match type 13. The other new death row is in the recovered type-1 file. The three recovered files hold 259 unjoined nonzero score writes, 258 of them in the type-13 files; what they record is not identified.

### Five score gaps: explained by the bytes

The +110, +120, +175, +200 and +300 gaps were all chained writes that the head-only probe skipped. Including them, all five equal the next baseline. What earned the points is not identified.

### Two fourth-field gaps: unexplained

In both, a player's next baseline is one higher, and neither file holds a fourth-field write for that player in head or chained form. No fourth-tag bytes occur before the tail outside the baseline blocks. Both players were attackers on the gaining team in rounds with no plant or disable event in the feed. Neither round has the 44–45 s timer reset that the [follow-up](REPLAY_FOLLOWUP.md#plant-and-disable-attribution) associated with plants. The bytes do not show when or why the increment happened.

### 27 kill disagreements: which counter moved is visible, why is not

These are the older parser's 109 files. Deaths agree with the feed for all 1,000 rows. For each feed kill, the script pairs the victim's death write with the nearest unused kill write within 5,000 bytes. This is file adjacency, not a recorded link between the two.

| Feed kills (742) | Count |
|---|---:|
| Kill counter of the feed's actor moved | 724 |
| A teammate of the actor moved instead | 12 |
| Actor name not in the roster; an opponent of the victim moved | 4 |
| Team kill; no kill counter moved | 2 |

The last three lines are 18 events, and they account for all 27 player rows:

| Player rows | Events behind the row | How far the bytes explain it |
|---:|---|---|
| 23 | A teammate credited, nothing else | Which counter moved. **Why is unexplained** |
| 1 | One team kill | Feed counts it; no counter moved |
| 1 | One team kill and one teammate credit | Team kill part only; the rest is unexplained |
| 2 | Kills under a name that is not in the roster (4 events) | An opponent's counter moved, which points at the name join. Assignment A covers the parser side |

The 23 are 20 rows in ten rounds that net to zero within a team, two rows in a round that also has an unrostered name, and the teammate on the other side of the team-kill-plus-credit row. A teammate credit changes two rows. A down-versus-finish credit rule would produce this, but down events are not decoded. All 22 disagreeing rows that have a next round carry the counter value into its baseline, so these are not lost writes.

The pairing window matters little: 11 teammate credits at 500 or 2,000 bytes, 12 at 5,000 or 20,000. At 500 bytes, 18 enemy kills have no paired write.

### Other observations

- 99 unjoined score writes each equal the new score of the parser's one gaining team. They look like team score records that share the score tag. Three more unjoined score writes are zeros from full blocks on two unlisted references in one round.
- All 55 downward writes are score. Keep the sign.
- The slowest read, including frame discovery, took 0.06 s. The largest decompressed stream was 86 MB.

## Reproduce

~~~powershell
python -m research.replay_scoreboard_gaps   # reader, gaps and controls; aggregate output only
python -m research.replay_scoreboard_gaps --parser out\parser\r6d.exe   # a rebuilt, patched parser
python -m research.replay_scoreboard        # the original head-only probe
python -m unittest test_scoreboard test_replay_probes
~~~

Both scripts accept `--root` and `--parser`. The credit pairing lives in the gap script, not in the reader. A parser call over 90 s is counted as `parserTimeouts` without its path; neither run had one. The match-type breakdown above came from an untracked local script.

## Not verified

Field meanings against a visible scoreboard; who the game credits after a down; the fourth field as an objective counter; record shapes on other builds or in match types absent from this corpus. Partial rosters have one saved example, the 12-player round above.
