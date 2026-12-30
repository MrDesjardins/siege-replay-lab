# Supported game builds

A game update can change the replay format. Shots and ammo, HP, view pitch and stance are read only on builds where that field was checked. The lists are in [`research/native/builds.py`](../../research/native/builds.py).

| Build | First seen here | Shots and ammo | HP | View pitch | Stance |
|---|---|---|---|---|---|
| `10050079` | 2026-12-01 | Yes | Yes | Yes | Yes (candidate) |
| `10079330` | 2026-12-15 | Yes | Yes | Yes | No |

On an unchecked build, Match Review names the missing fields above the replay. When only stance is missing, the note is in **Activity** instead. Positions, facing and the kill feed have no build list.

The header, candidate clock and candidate scoreboard readers have their own gates (`READERS`, `CLOCK_MATCH_TYPES`, `SCOREBOARD_MATCH_TYPES`), which never feed that note:

| Reader | `10050079` | `10079330` |
|---|---|---|
| Header details (match cards, duplicate flags) | Yes | Yes, except `gmSettings`, `matchResult` and `maxPlayersPerTeam` (null) |
| Candidate clock | All match types | Match types 1, 2, 7 and 22 |
| Scoreboard: kills, deaths, fourth | All match types | Match types 1, 2, 7 and 22 |
| Scoreboard: assists, score | Yes (candidate) | No |

The separate [gadget candidate gate](GADGET_DISCOVERY.md#saved-file-findings--2026-12-16) checks two groups of builds and exact record layouts. Empty data can also mean missing clock anchors or ambiguous roster evidence. To evaluate another build, run the linked probe and compare its field offsets, operator controls, timing and positions before enabling its layouts. This gate does not enable any of the other fields above.

## Check a new build

```powershell
python -m research.native.build_check "<match folder on an accepted build>" "<match folder on the new build>"
```

Pass several matches of each. The check opens the lists in memory and changes nothing. Each field is compared with a control that should score low. If the new build matches the accepted one, add it to that field's list, then bump `EXTRACTOR` in `native_tracks.py` so cached rounds are decoded again.

## Build 10079330, checked 2026-12-16

Full-rate decode of 45 saved rounds on `10050079` (seven matches, 2026-12-12 and 2026-12-14; one further file failed in the parser) and all 35 rounds of the six 2026-12-15 matches on `10079330`.

| Check | `10050079` | `10079330` |
|---|---|---|
| Killer's own counter drops around the kill | 241/251 (96.0%) | 173/188 (92.0%) |
| Control: same player 20 s earlier | 53/245 (21.6%) | 26/186 (14.0%) |
| Control: another living player at the kill | 50/248 (20.2%) | 44/188 (23.4%) |
| Victim reaches 0 HP around the death | 209/283 (73.9%) | 162/213 (76.1%) |
| Control: another living player | 4/278 (1.4%) | 2/211 (0.9%) |
| Median pitch error on kills at least 8° up or down | 5.03° (n=15) | 0.75° (n=9) |
| Control: assume a level view | 21.38° | 21.76° |
| Prone record within 2 s of a prone value | 5/11 | 2/6 |
| Control: standing or crouched values | 4/63 | 3/82 |

- **Accepted:** ammo, HP and view pitch. The pitch sample is small, but the gap to the control is wide.
- **Held back:** stance. Six prone values are too few to confirm the layout. Little is lost: the clock check would have shown timed stance in one of the 35 rounds.
- **Not established:** agreement with the in-game HUD. No footage was used.
- **Header details, tick clock and scoreboard:** checked later, [below](#header-clock-and-scoreboard-readers-on-10079330-checked-2026-12-29).

## Header, clock and scoreboard readers on 10079330, checked 2026-12-29

All 162 saved rounds (30 match folders; match types 2: 118, 22: 31, 7: 6, 1: 5, 13: 2; no Custom) that had not been written in the previous ten minutes. Parser: patched `r6d.exe`, SHA-256 prefix `109902167f64`. The record layouts are those of `10050079`; no offset or tag differs. Command (aggregates only, gates opened in memory):

```powershell
python -m research.probe_build_readers --parser .\r6d.exe --build 10079330
```

No `10050079` file is in the library, so the comparison figures for that build are the published ones. The local replay folder rotates, so a rerun covers different rounds. Nothing was compared with a visible HUD or footage. Acceptance thresholds were not fixed before the full run.

### Header: accepted

| Check | Result | Independent of this reader? |
|---|---|---|
| Match ID, build, game version, match type, game mode, map ID, round number, regulation and overtime rounds, overtime number, playlist category, recorder, additional tags, both starting and final scores, date and time | 162/162 each equal the parser | Separate implementation reading the same header bytes |
| Full tick table reads; `endtime − starttime` minus the last table second | 162/162; -0.019 / 0.018 / 0.755 s (min / median / max) | Two header sources against each other |
| Next round's starting scores equal this round's scores | 132/132 consecutive pairs | A different file |
| `R##` in the file name equals the header round | 158/162 | The four are one folder numbered 01–04 holding rounds 3–6; the parser agrees with the header |
| Folder time to first saved round | 52 / 64 / 110 s over 30 folders, under the 120 s tolerance | File system |
| Library pass: match context and duplicate flags | 30/30 `ok`, no folder-time conflict, no duplicate, nothing unidentified | — |

`gmSettings`, `matchResult` and `maxPlayersPerTeam` are **held back** (null from `read_header` and `read_metadata`, and dropped from `fields`): the header holds 484 `gmsetting` tokens while the parser lists none, and the parser outputs neither of the other two. `startTimeMs` and `endTimeMs` have only the duration and date checks above.

### Candidate clock: accepted for match types 1, 2, 7 and 22

159 clocks built. Two type 13 rounds have no calibrated segment (first countdown 449 s) and one 394-row recording has no timer groups.

Acceptance rests on the two **independent** rows: the header tick table and the millisecond countdown are separate records, and the action length is known. The kill-feed and sparse-packet rows are **consistency checks** only. Both read the whole-second tag `1f07efc9` of the same timer (the parser's `timeInSeconds` is that value).

| Check | Result | Independence |
|---|---|---|
| Later millisecond readings against the header tick table, origin from each segment's first third | median 3.2–6.7 ms per phase, max 370 | Independent: header table against the tail countdown |
| Action origin minus prep origin, on the table axis | 179.983 / 179.991 / 180.054 s (min / median / max) over 158 rounds | Independent: the known 180 s action length |
| Prep start in table seconds | -0.156 / 0.019 / 0.052 | Consistency: the prep rule already requires it within 1 s |
| Kill-feed second equals the floor of the containing group's countdown | 1,020/1,020 of the 1,091 feed kills that lie inside a group (action 964, reset 56; type 1: 30, 2: 744, 7: 39, 22: 207); 68 lie outside one and 3 have no packet | Consistency: same timer, tag `1f07efc9` |
| Sparse clock packets (the current playback clock's source) against the adjacent group, table time | median 35–36 ms per phase, p95 under 40, max 67.6 | Consistency: same tag `1f07efc9` |

Phases: prep 158, action 159, reset 23. Clock resets were seen only on match types 2 (16) and 22 (7), so types 1 and 7 have no checked reset. One type 2 round has a `countdown_drift` segment (the first on either build), so its prep is unknown. Custom rounds (types 3 and 4) are **held back**: none is saved on this build.

### Scoreboard: kills, deaths and fourth accepted for match types 1, 2, 7 and 22

Assists and score are held back on every match type. Kills, deaths and fourth are also held back on type 13, where the counters disagree with the feed, and on Custom rounds, where none is saved on this build: players are joined and every counter reads **not read**.

161 rounds `ok` and one `partial`; 1,607 of 1,609 listed player rows joined, 1,587 of them on types 1, 2, 7 and 22; no tail tag bytes left unaccounted. Comparisons with the kill feed leave out the two type 13 rounds, which disagree widely as on `10050079` (19 kill and 19 death rows of 20).

| Field | Independent check | Result |
|---|---|---|
| Kills | Counter delta against kill-feed count per player | 1,533/1,587 equal; 698/752 where either side is nonzero |
| Deaths | Counter delta against feed deaths | 1,564/1,587 equal (1,089/1,112 where either is nonzero); all 23 others are counter 1, feed 0 |
| — those 23 | Health records, a third source | HP reached 0 for 19/23, against 24/27 players the feed lists in the same rounds and 2/16 with health rows that neither lists |
| Fourth | Feed plants and clock resets (resets on types 2 and 22 only) | An attacker +1 in 23/23 rounds with a feed plant, 23/23 with a reset and 4/4 with a disable; no defender change. One of 26 changes has neither plant nor reset |
| Assists | None. The parser reports 0 for all 1,597 players it lists stats for | Only a bound: at most teammates' enemy kills in 1,601/1,607 rows |
| Score | None. The parser reports 0 for every player | Team records with this tag: 159/159 rounds with one gaining team (of 162) hold one equal to its new score, and it is 159 of the 168 nonzero unjoined score writes in those rounds (463 in all 162, 295 of them on type 13). That says nothing about player values |

In 26 of 31 rounds with a feed difference, the net kill difference equals the extra deaths less the team kills, which fits kills missing from the feed. 20 of the 23 extra deaths are in rounds where the parser names no winner. Which teammate the game credits is still unexplained, as on `10050079`.

By match type, counter against feed, player rows equal (rows where either side is nonzero in brackets):

| Match type | Rounds | Kills | Deaths | Feed plant / clock reset / disable rounds, each with an attacker change |
|---|---:|---|---|---|
| 1 | 5 | 50/50 (24/24) | 50/50 (35/35) | none |
| 2 | 118 | 1,134/1,174 (516/556) | 1,156/1,174 (795/813) | 18/18, 16/16, 2/2 |
| 7 | 6 | 58/60 (25/27) | 55/60 (42/47) | none |
| 22 | 31 | 291/303 (133/145) | 303/303 (217/217) | 5/5, 7/7, 2/2 |

The fourth counter has **no positive example on types 1 and 7**: they stay enabled because kills and deaths agree there and the record layout is the same.

**Rerun on the merged code.** The figures above were measured before the decoder fixes in `native_tracks/38` were merged in (they change the extractor and the chunk loader). The probe was rerun on the merged code the same day: 163 rounds, of which 156 are shared with the first run and gave identical rows. The other 7 (types 2 and 22, no Custom) agree with the parser on every header field, have no kill or death difference in 70 player rows, and 47/47 feed kills inside a timer group match the second. The 6 type 7 rounds had rotated out of the replay folder by then, so type 7 was not remeasured.

Next-round baselines repeat the last value (1,304 links): kills, deaths and assists 1,304/1,304, fourth 1,302/1,304, score 1,303/1,304, with far lower wrong-profile rates. This shows the layout and the join, but it is the same counter, so it was not used to accept assists or score.

### Build 10079330 stance follow-up, 2026-12-17

Kafe R6 (`eca59340d997dd74`, revision `213aa069?`) was rechecked after the late-plant clock fix (completion 200.298 s). The exact stance extension still has no accepted value for the reporting player `noSleep_rb6` after the plant; its only post-plant prone evidence is record type `3005` at `206.159-207.848`, `217.770-218.081` and `228.684-229.365 s`. The extension values remain too sparse and miss the reported case, so stance stays **No** for `10079330`. See [the R6 check](STANCE.md#build-10079330-and-kafe-r6-2026-12-17).
