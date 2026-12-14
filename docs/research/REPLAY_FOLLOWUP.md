# Replay evidence follow-up

2026-12-14 · Y11S4_Alpha05 · build 10050079 · same 112 saved rounds in 30 folders as the [field inventory](REPLAY_INVENTORY.md). This supersedes the initial timing assessment. Production behavior is unchanged.

**Recommended order** — fix parser reliability, add attack spawn groups, then build a diagnostic view for the scoreboard and a parallel playback clock for comparison. Keep the current review time axis until offsets are validated. The strongest new findings are a player-linked assist counter, a possible plant counter, and a clock that follows variable tick spacing.

## Scope and method

All 112 raw files supplied table and timer evidence, including three that failed JSON parsing. Only the 109 successes from the original executable contribute roster and scoreboard comparisons. No current game state, footage, new player annotations or independent scoreboard labels were available. A same-file match between two encodings is internal consistency. It does not establish what a player saw.

Split by the first SHA-256 byte of the native match ID modulo three. Bucket zero held 12 matches (48 files), the other buckets 18 (64 files). The 48 include 38 ranked, five type 22 and five local Custom. This was an exploratory analysis of an already inventoried corpus. The split prevents sharing match-specific fits across buckets, but new captures are still needed for blind validation. The timing tests also withheld observations within each round.

## Recovered scoreboard fields

The pinned parser reads score and assist tags using fixed skips to find a player. All 1,000 parsed rows lack a positive score or assist, even though the corresponding values change in the saved stream. The following alternative preserves a separate player link.

1. Use the existing HP prefix blocks and their unique roster profile joins. Require one complete scoreboard baseline in each block. It begins with 23 hex, a four-byte reference, four zero bytes and five ordered fields separated by 22 hex. Each field has a four-byte tag, width 04 and little-endian uint32. Follow only explicit tail records carrying the same reference and tag. Do not assume neighboring references are consecutive. Only 918/1,000 pass that shortcut.
2. Compare last value minus baseline with feed counts. Compare last value with the next numbered round's baseline for the same match and profile. There were 80 consecutive round pairs and 798 player links, including 360 in the test bucket. All 1,000 player-rounds joined. Unmatched references and chained fields remain outside this calculation.
3. The table gives the byte tags in wire order. Carry means exact agreement with the next observed baseline. The updates are explicit writes, which can repeat a value.

| Candidate | Tag | Joined writes | Carry | Independent check still required |
|---|---|---:|---:|---|
| Kills | 1cd2b19d | 750 | 798/798 | 973/1,000 player deltas equal credited feed kills. Of 478 positive deltas, 454 agree. Check attribution before replacing any feed credit. |
| Deaths | cd9c5d72 | 742 | 798/798 | All 1,000 deltas agree with feed deaths, including all 742 positives. Check respawns separately. |
| Assists | 4d737f9e | 266 | 798/798 | Every write increased by one. 238 player-rounds changed. All 191 changed values with a following baseline persisted, including 98/98 in test. Compare a visible scoreboard across a known assist and a no-assist control. |
| Possible objective count | 31a3d4d2 | 23 | 796/798 | Every change was +1 on an attacker. Two additional next-round increases were absent from the explicit writes. See the reset test below. |
| Score | ecda4f80 | 8,523 | 793/798 | 55 downward writes and five next-round gaps of +110, +120, +175, +200 and +300. Preserve signed changes and separate end bonuses. |

The parser's all-zero output should stay unavailable. A future API should carry baseline, last observed value, signed delta, source reference, coverage and discrepancy separately. Do not assume a zero delta proves complete observation. Of 266 assist writes, 236 fall inside a bounded timer group. Group membership cannot identify the victim or prove which event earned credit. Do not derive KOST or causal links yet. Unjoined writes included 99 score and three kill records. The remaining 27 kill mismatches include 20 in rounds without a recognized team kill or missing feed name, so roster churn alone does not explain them.

**Nighthaven Labs R05** had ten baseline joins, eight kill and eight death increments matching the feed, one assist increment and 94 joined score writes. One attacker objective increment occurred between the last 82.913 s action reading and the first 44.760 s reset reading. This is a candidate interval, not exact elapsed time.

**Superseded in part, 2026-12-14.** The counts above come from record heads only. The [scoreboard reader](SCOREBOARD_READER.md) also follows chained fields: score then carries 798/798, explaining all five gaps. The unjoined score writes match team scores. The fourth-field gaps remain unexplained.

### Wrong-profile control

On December 14 the [scoreboard probe](../../research/replay_scoreboard.py) retested the same 112 files (109 parses) against a negative control. For every field changed since baseline, compare its final value with the next round's starting value for the same profile, then with every other profile shared across the same two rounds. Skip pairs without an alternative profile in both arms. Profiles that joined or left between rounds do not enter either arm. Rows sharing a match are correlated. These are descriptive counts, not independent trials.

| Field | Correct profile matches | Wrong profile coincidences |
|---|---:|---:|
| Score | 793/798 | 24/7,166 |
| Assists | 191/191 | 380/1,713 |
| Kills | 386/386 | 519/3,464 |
| Deaths | 595/595 | 2,588/5,343 |
| Fourth field | 21/21 | 6/189 |

For assists the test bucket alone yielded 98/98 correct and 204/882 wrong matches. Score is much more discriminating than deaths. This supports tracking counters by profile across rounds. It cannot prove the meaning of the tags or justify joining identities by matching values. Both unexplained +1 fourth-field gaps belonged to attackers in rounds without a feed disable. None occurred in the four adjacent pairs with a disable. The two gaps compare unchanged last writes to higher subsequent baselines, so they are outside the changed-value table. Investigate missing updates before assuming a zero change.

The [case locator](../../research/replay_cases.py) found one candidate for each of 15 documented cases on this same library. Run `python -m research.replay_cases` before relying on local files. Build, mode, round number and table length narrow the search without identifying a file uniquely. See the [handoff](../REPLAY_HANDOFF.md) for the assignments and case numbers.

## Plant and disable attribution

The original feed reports 18 completed plants, all on defenders, and four completed disables. The sparse fit's reset flag appears in ten of those 18 plant rounds and another 14 parsed standard rounds without a plant label. It can misclassify an end-of-round zero. The feed itself can miss events.

A different probe used the first timer reading between 44 and 45 s after a jump larger than one second, later than table second 50. There were 21 such rounds. Each had exactly one fourth-counter increment, with the reset as the very next timer group and a bracket at most one second wide. Twelve were in development and nine in test. They cover all 18 feed plants and three extra rounds (table lengths 32,498, 17,222 and 22,548). The 17,222-row case is Chalet R4. The four disable rounds had only the one attacker increment each. No defender-equivalent disable signal was established.

Two further increments occurred after the last timer group, in Kafe R3 (19,090 rows) and map 434715462383 R2 (40,916 rows). Neither had a later countdown to confirm or reject the hypothesis. The other 86 parsed rounds had no increment or qualifying reset. The bracket is based on file order around the write, even when the write sits outside a group. Validate the named actor, completed vs canceled action, immediate round end and a defender disable using [synchronized captures](../CUSTOM_MATCH_CAPTURE.md). Keep carrier, start, duration and ownership unknown.

## Clock calibration

**Superseded in part, 2026-12-14.** The [tick clock comparison](TICK_CLOCK.md) reran this study and adds a reader, held-out packet timing and results by match type and phase.

The 112 files contained 572,344 snapshots, 12,060 sparse anchors and 526,069 bounded millisecond timer groups via the existing health probe. Of those groups, 45,860 directly match a snapshot tick and the rest match at tick + 1. Use the original group tick for the table lookup. Split when countdown values jump by over one second or ticks stop increasing. This can split gaps as well as real resets. It does not label the cause.

### Sparse anchor test

Use prep and action timer blocks to bound evaluation. Omit sparse anchors with zero-based index modulo five equal to two before calling the existing clock fit. For each phase, take the median of target minus table seconds on retained anchors. Targets are 45 or 225 minus the displayed countdown. A separate linear fit by phase controls for the advantage of splitting. These are label residuals in milliseconds, pooled across the 43 standard test rounds. Each cell gives median / p95 / maximum absolute error.

| Phase | Withheld labels | Current fit refitted | Separate linear fits | Table plus phase offset |
|---|---:|---:|---:|---:|
| Preparation | 227 | 1,445 / 9,712 / 16,792 | 281 / 5,763 / 7,500 | 9 / 23 / 48 |
| Action | 689 | 1,037 / 10,089 / 47,736 | 611 / 10,163 / 30,676 | 9 / 21 / 48 |

The table reduced median error in both phases in all 43 test rounds and all 57 development rounds with standard phase structure. These comparisons include poor fits that stricter production consumers can reject. They do not measure on-screen playback drift.

### Millisecond and Custom tests

Whole-second labels produce an offset about **985 ms** away from the dense timer origin (median across 43 test rounds, both phases). A label can change near the top of its one-second interval. Do not transfer its phase offset to elapsed playback.

Use the first third of each timer segment with at least 30 groups to estimate the median table origin from remaining milliseconds. Test later groups. On 34,102 prep observations the table's median / p95 / maximum residuals were 4.43 / 14.31 / 172.92 ms. On 97,827 action observations they were 5.80 / 14.33 / 153.93 ms. The existing full sparse fit against the same action readings gave 1,292 / 14,089 / 53,042 ms. This last comparison includes the different origin conventions. The 537 ms header-duration outlier (36,067 rows) has timer endpoints near table seconds 44.50 and 224.49. File start and prep origin must remain separate.

All ten local Custom files had dense groups. Seven show a short initial countdown followed by about 1,800 s, two show a standard transition and one ends in prep. Five test files supplied 2,794 later observations with median / p95 / max 1.53 / 3.73 / 5.97 ms. The other five supplied 8,029 with 1.96 / 4.47 / 143.52 ms. Short initial segments are underrepresented. Pauses, exact phase boundaries, drift against video, other builds and selection bias from missing groups remain untested. Keep Custom on raw ticks.

### Feed packets

The [tick clock comparison](TICK_CLOCK.md#kill-feed-packets) splits these counts by phase.

Of 742 kills, 738 matched a feed packet, 639 were bracketed by sparse anchors, and 685 matched inside a timer group. All 685 group countdowns floored to the JSON feed second. For the 610 with both methods, mapping byte-interpolated ticks through the table differed from the enclosing group time by 85 ms median, 431 ms p95 and 2.27 s maximum. This estimates disagreement, not shot timing. A future decoder should preserve packet time, last observed pose, feed label and elapsed estimate independently. Keep a missing group unknown.

## Import and roster findings

**Superseded in part, 2026-12-14.** [Parser reliability](PARSER_RELIABILITY.md) fixes the crashes, the unchecked lookups and the winner conflicts below, and shows that the plant and disable actors were a default first-roster entry.

- The installed source-tree executable matched the older local build by SHA-256. Its pinned source at e6c2ca80f7f895e320ca0f8ded0f30136888ffac had role fixes but lacked the roster guards in [parser.patch](../../parser.patch). All three failures reached roundEnd at time.go line 68 with an unknown victim index of -1. A separate Go 1.23.4 build using the full patch recovered 8 and 49 events for the 32,761 and 74,450 row files, each with a non-roster name. On the 68,985 row file the next crash was PlayerStats at stats.go line 90 with 12 roster entries and ten scoreboard slots. A diagnostic build returning nil stats when lengths differ emitted 55 events with two non-roster names. This is partial recovery. Test a permanent guard and null handling before replacing the parser.
- The pinned PlayerStats uses unchecked Go map lookups, which can assign unknown names to player zero. Both parsed rounds with strangers had a player stat discrepancy (31,731 and 17,088 rows). Fourteen of 34 parser 1vX rows occur with both winner flags true. The code sets a winner from scores and then sets another from an objective actor without clearing the first. All 16 contradictions correspond to 13 plant and three disable condition conflicts. Preserve the existing score-based winner checks.
- Attack spawn text is present for 498/498 attack rows. Of 102 rounds with labels, 88 have multiple groups and 99 have a shared group. Defense labels equal the site in 481/482 cases because the pinned player.go substitutes it for recognized defenders. Ignore all defender spawn text. Show attacker text alongside the first supported track without inventing coordinates. [Spawn groups landed 2026-12-14](../MATCH_REVIEW.md#attacker-spawn-groups) as labels only; the link to a first track position has not.
- The header parser can still be in player mode when gmsetting arrives, losing the repeated list. Preserve ordered tokens. The ten Custom files have two settings sequences. Every other observed match type has one sequence within that type. No option names are established.
- Header roleName differs from the operator after case and punctuation normalization in 95/394 attack and 29/501 defense rows. All 990 unique prefix operator values checked match JSON. A mismatched string does not establish a repick. The parser emitted no swap event despite 1,310 signature hits. Keep these as raw diagnostics.
- No duplicate match IDs across the 30 folders. A copied-folder or changed-revision test remains necessary before offering deduplication. Never auto-merge perspectives.

## Native coverage and remaining work

- The [structural audit](../RECORDING_COVERAGE.md) method found 17,528,108 candidate envelopes across 646 types covering 5,653,762,523 of 5,671,271,585 snapshot payload bytes without overlaps. Largest families by bytes were b803, b001, 3006 and b801. Of 6,597,969,800 decompressed bytes, 897,220,581 followed the snapshot chains. A non-overlapping tail pattern scan found 2,002,620 possible four-byte fields across 194 tags. Prioritize 5c8373d3, 55d0e554 and 77ca96de after the familiar anchor and millisecond tags. Envelope coverage says nothing about semantic completeness.
- Unique direct owner votes covered 879 pawn-rounds, with at least one candidate stance on 149. Only one parsed round passed the conservative stance clock test before transition checks. Do not relax it to improve counts.
- In the 100 parsed rounds with both fitted phases and no extended Custom clock, 876 uniquely joined pawn-rounds contributed nonnegative fitted samples. The full-rate position requirement omitted 247,074/1,087,986 pitch and 289,771/1,627,637 yaw observations across all 100 rounds. A separate rotation track should retain raw tick and provenance, leaving XYZ null through gaps. These counts include weak fits and samples outside position bounds.
- In that same cohort 6,766/6,769 tail HP properties had owners and 6,424 also joined a snapshot. Of 2,069 ammunition counter entities, 1,690 had inferred owners. Neither check validates HUD agreement, attribution or individual impacts.
- Across 109 parses, 2,001 non-pawn handles had candidate positions and 908 had at least ten rows with a horizontal range of at least 1.5 m on either axis. This loose screen precedes ownership, quality and downsampling gates. It is not a device count. [World-state controls](../WALL_STATE_RESEARCH.md), camera identity, visibility, exact lean, audio and utility effects still need independent labels.

## Rotation-only rows

2026-12-14, handoff E. Build `10050079`, the source-tree parser (SHA-256 starting `98f0e4da29f3fa92`), 112 files attempted and 109 parsed. The cohort above was rebuilt with the same definition and gave the same 876 pawn-rounds in 100 rounds, the same totals and the same omissions. An omitted sample is a yaw or pitch tick at fitted `t >= 0`, on a uniquely joined pawn, that has no full-rate row. Pitch is read ungated here (all 100 rounds are on the supported build). It counts as covered when the production [`rotationOnly`](../AIM_API.md#10-rotation-only-rows-rotation-only1) rows for that player and tick hold the value.

| Field | Observed | Omitted from `tracks` | Now in `rotationOnly` | Left out by the death rule |
|---|---:|---:|---:|---:|
| Pitch | 1,087,986 | 247,074 | 246,857 | 217 |
| Yaw | 1,627,637 | 289,771 | 289,377 | 394 |

Across all 102 rounds that production could decode (21 matches), there are 301,824 rows for 953 player-rounds, all with yaw and 256,683 with pitch: 298,268 `pose_gap`, 1,970 `before_first_pose` and 1,586 `after_last_pose`. None had an empty position track, so that case and the untimed death are covered by synthetic tests only. The death rule left out 440 rows on 60 player-rounds, and all 715 listed victims had the same cutoff as Aim's anchor.

Compared with the previous commit on the same parser output, every 5 Hz payload, every full-rate payload apart from `rotationOnly` (964 tracks, 2,121,209 rows) and every Aim build (11,384 engagements) were identical after removing the cache key and build time. Full-rate cache files grew from 120.6 to 136.8 MB (13.4%). Seven files with an extended Custom countdown and three parse failures were not decoded. This says nothing about whether a direction matches what the player saw.

## Reproduce

Run from the repo root in Windows PowerShell. Keep the derived JSON lines under ignored out/. Use the original local executable for comparable denominators.

~~~powershell
python -m research.replay_inventory
python -m research.replay_followup --deep --workers 3 > out/inventory-final.jsonl
python -m research.replay_timing out/inventory-final.jsonl
python -m research.replay_scoreboard
python -m unittest test_replay_probes
~~~

The timing summary prints milliseconds in median, p95 and maximum order. Both scanning tools accept --parser and --root. The diagnostic parser builds were temporary and did not replace the source-tree executable. No raw captures, player names or account identifiers are included here.

Verification on December 14 included the full scans above, three synthetic probe tests, Python discovery (731 tests, six skips), and 353 local Markdown link and heading checks. No application build, browser playback, live save or synchronized video comparison was performed.
