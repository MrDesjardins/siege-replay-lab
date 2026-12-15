# Parser reliability: partial rounds, winners and objective actors

2026-12-14 · handoff A · `Y11S4_Alpha05` build `10050079` · r6-dissect `e6c2ca80f7f895e320ca0f8ded0f30136888ffac` plus [parser.patch](../../parser.patch), built with Go 1.23.4.

The patched parser reads all 112 saved files, including the three that crashed. It no longer credits an unknown name or an unknown defuser actor to the first roster entry, and it names a winner only from the score. **The `r6d.exe` in a source checkout does not change until it is [rebuilt](../../README.md#rebuild-the-parser).** A release build compiles the patch itself.

## What was wrong

| Cause | Effect before |
|---|---|
| A kill or death name missing from `players` | Index -1 panic in `roundEnd`. The committed patch already guarded this, but the older local executable did not have it. |
| 12 roster entries and 10 scoreboard slots | Panic in `PlayerStats`; score and assist writes for a late player could index past the slots too. |
| Unchecked name lookups in `PlayerStats` | An unknown killer's kill or an unknown victim's death went to the first roster entry. |
| Defuser timer IDs that match nobody | The completion event named the first roster entry. |
| Score winner set first, then an objective actor sets another | Both teams `won: true`. |
| No score gain | Team 1 marked as the winner. |

**Every objective actor in this library was the default.** The pinned parser reported 18 plant and four disable completions, all naming the first roster entry, all on a defending team, with no `DefuserPlantStart` or `DefuserDisableStart` event. This explains the earlier finding that the reported planter is always a defender. The timer packet's player ID did not match any roster player, so planter and disabler are not decoded on this build.

## Behaviour now

- Feed events, players and teams are kept. Nothing is added or dropped.
- On Y9S4 and later, a team wins only when it gained exactly one point and the other gained none. Otherwise both `won` flags are false.
- `winCondition` is written only when that winner exists and a completed objective's actor is on the winning team with the matching role. Because no actor is decoded on build `10050079`, **no win condition is written for these files.**
- A completion whose actor is unknown keeps its event and omits `username`. The planter is not carried over to a later disable.
- Feed names missing from the roster are credited to nobody. 1vX is left out when a kill or death name is missing or there is no winner.
- `stats` is `null` when the scoreboard slots do not match the roster one for one by player ID.
- Before Y9S4 the upstream heuristics remain, except that a completed objective with no known actor leaves the round unresolved.
- Folder export: a round without stats adds nothing to a player's match totals, so `rounds` counts covered rounds. The Excel sheet leaves the winning team blank when there is none.

Not changed: `usernameFromScoreboard` in `roundEnd` is assigned to a copy of the event, so it never reattributes a kill. Making it work would change kill credit and needs its own evidence.

## Contract for consumers (F)

Read these from the raw parser JSON of each round. `server._build_rounds` does not copy `partial` or `stats` into app payloads; [decode diagnostics](../DECODE_DIAGNOSTICS.md) passes on the `partial` codes it shows. `partial` holds codes and a count, never names.

`partial` is omitted when none of its fields apply.

| Field | Values | Meaning |
|---|---|---|
| `partial.winner` | `no_unique_score_gain`, `unresolved` | Both `teams[].won` are false. The second value covers a round without a winner for any other reason, such as a read that stopped early. |
| `partial.winCondition` | `objective_actor_unknown`, `objective_actor_conflict`, `winner_unresolved` | A completed objective could not name a win condition. |
| `partial.stats` | `scoreboard_roster_mismatch` | `stats` is `null`. |
| `partial.oneVx` | `winner_unresolved`, `feed_name_off_roster` | No row carries `1vX`. A missing `1vX` is not zero. Not set when `stats` is null. |
| `partial.offRosterNames` | integer | Distinct kill and death feed names that `players` does not list. |

- A missing `teams[].winCondition` means unknown. On Y9S4 and later only `DefusedBomb` or `DisabledDefuser` can appear.
- A missing `matchFeedback[].username` on a `Defuser…Complete` event means the actor is unknown.
- `players` can hold more than ten entries with uneven teams, and can differ from the names in the feed.
- A missing `partial` is not a verification. Output from an older parser, including old cached payloads, has no `partial` and can carry both winners true and a default objective actor. There is no parser version field to tell them apart. The server keeps parser JSON in memory only and reuses it by file revision, so restart the app after rebuilding the parser. Stored copies such as the `match.json` written by `review.py` keep the old values. The native track cache is keyed on the parser JSON and follows the change. Aim rows are keyed by file revision, so a parser swap alone does not rebuild them.
- Scores and assists in `stats` are still zero on this build. Treat them as unavailable and see the [scoreboard reader](SCOREBOARD_READER.md). It takes a partial roster: on the 12-player round it joined ten players and returned `status: "partial"`, which is its own field, not the parser's `partial` object.

## Saved-file comparison

Three builds read the same 112 files: the checkout's older `r6d.exe` (SHA-256 prefix `98f0e4da29f3`), the pin with the previous committed patch, and the pin with this patch. Two runs of the new build gave identical output for every file.

| Parser | Parsed | Rejected |
|---|---:|---:|
| Older `r6d.exe` | 109 | 3 (index panic) |
| Previous patch | 111 | 1 (index panic) |
| This patch | 112 | 0 |

The older executable and the previous patch gave identical JSON on all 109 files they both read. Every difference below therefore comes from this change. Against the previous patch, 79 of 111 files are identical.

| Difference | Values | Files | Cause |
|---|---:|---:|---|
| Objective `username` removed | 22 | 18 | Default first-roster actor removed |
| `teams[].winCondition` removed | 18 | 18 | 14 `DefusedBomb` and four `DisabledDefuser` rested on that actor |
| `teams[].won` changed | 27 | 27 | 16 rounds had two winners; 11 with no unique gain had one |
| `partial` added | 32 | 32 | |
| `1vX` removed / added | 13 / 1 | 13 / 1 | No winner, a missing feed name, or the winner flags now follow the score |
| Kills / headshots and headshot percentage | 2 / 2 | 2 / 1 | Unknown killers no longer credited to the first player |

Across the 112 files, 12 rounds have no unique gain: ten empty local Custom rounds at 0–0 and two type-13 rounds whose scores are points (57–60 and 58–64). No round has two winners, and no resolved winner disagrees with the score. Folder export, JSON and Excel, succeeded for all 30 match folders (the older executable failed on three).

### Case rounds

[Case numbers](../REPLAY_HANDOFF.md) are candidate table lengths from `research.replay_cases`.

| Case | Before (older / previous patch) | Now |
|---|---|---|
| 32761 | crash / 8 events | 8 events, stats kept, `oneVx` withheld for one missing name |
| 74450 | crash / 49 events, team 0 marked winner | 49 events, no winner |
| 68985 | crash / crash | 55 events, 12 players, `stats: null`, two missing names, no winner |
| 31731 | one stat row disagreed with the feed | no row disagrees |
| 17088 | one stat row disagreed with the feed | no row disagrees |
| 34013 | both teams won, `DefusedBomb` | only the score winner, no win condition |

### App consumers

Round Lab, player review, match statistics, team briefing and the Decode round builder ran on all 112 outputs. For the 109 files the older parser also read, 91 give identical results and 18 differ only in the objective event's actor, now null. Native decode and Coaching also ran on one five-round match with a plant and one with plants and a disable, without errors or planter findings. The app already took winners from score gains. The one exception, the standalone `research/native/extract.py` command, gave a tie to team 1 and now leaves it null. Since no planter is named, Coaching's unverified objective flag no longer attaches to the first player.

## Checks

- `go test ./...` in a clean clone with the patch applied: package `dissect` (11 new tests) passed. In `dissect/test`, `Test_operatorsMissing` and `Test_operatorsRedundant` failed because they could not fetch Ubisoft's operator list, as they also do with the previous patch; the other tests there passed. `go vet ./dissect` passed.
- `git apply` succeeded on a fresh clone of the pin, again after `git checkout -f` plus `git clean -fd`, and with a `core.autocrlf=true` checkout of the patch. Without the new `eol=lf` attribute that checkout is CRLF and the apply fails.
- `python -m unittest discover`: 773 tests, six skips, no failures. [test_parser_partial.py](../../test_parser_partial.py) covers the consumers with synthetic rounds.
- Later on 2026-12-14, six more `dissect` tests (17 new in all) covered an off-roster victim, the scoreboard slot ID refresh, a missing headshot flag, the first named disabler, the win-condition gap reset and the Excel sheet without a winner. Each failed when its guard was removed. Parser behaviour is unchanged. [The release script](../../scripts/build-release.ps1) now runs `go test ./dissect` before building `r6d.exe` and stops on a failure; the script was parsed, not run.
- The standalone `research/native/extract.py` now also uses the previous round's score when the parser writes a 0–0 starting score after a scored round, as it does for builds before Y9S4.

## Not verified

No in-game final screen, scoreboard or footage was compared, so winners rest on the score header and kill attribution on the feed. The release installer build was not run. Pre-Y9S4 handling is covered by synthetic cases and the upstream Y8 fixtures only. The comparison used one build and one library. App-derived alive counts on rosters with missing names are a [known issue](../KNOWN_ISSUES.md).

## Legacy round scores

Reparsed all nine readable Y8S1–Y9S1 fixtures in the [public collection](PUBLIC_REPLAYS.md) with local `r6d.exe`. All carried `startingScore: 0` for both teams. Five first rounds had a unique one-point gain. The other four (R2, R5, R6 and R8) had no immediate predecessor. For example, build `7601998` ends R5 at 2–3, and build `7441957` ends R6 at 4–2. All four stayed unknown through the winner assignment and Round Lab functions the app uses. These were parser inputs, without a native track decode. As a modern control, all 168 league headers agreed with their recorded score deltas: 167 winners and one unresolved round.

Match Review, match statistics, the team briefing and native payloads now use the previous round's ending score for a later pre-Y9S4 round only when the decoded scope has a unique adjacent header from the same match and build, with matching team names in the same slots. A one-point gain determines the winner; gaps, duplicate predecessors and ambiguous gains remain unknown. The first legacy round uses 0–0. On Y9S4 and later, the recorded starting score governs even when it is 0–0. Synthetic coverage checks recovery across a side swap and the unknown cases. `native_tracks/19` invalidates the previous outcome cache and updates the Aim import fingerprint.

Live Review still needs to verify the saved container and resolve the outcome from that file alone. Eight legacy fixtures did not pass the current verifier; the Y9S1 Custom first round did. No consecutive legacy pair was available to check recovery on saved files or against footage.

## Reproduce

Follow the [rebuild steps](../../README.md#rebuild-the-parser) under `out/`, then run `go test ./...` in that tree. [parser_compare.py](../../research/parser_compare.py) prints parse counts, differences by JSON path, outcome counts and the case rounds for two executables, without names or paths:

```powershell
python -m research.parser_compare --baseline r6d.exe --candidate out\parser\r6d.exe
```

The determinism, folder export and app consumer checks above used local scripts that are not tracked.
