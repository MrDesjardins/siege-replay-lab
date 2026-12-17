# Standing still in saved replays

Checked 2026-12-16 on saved matches from 2026-12-12 to 2026-12-15, builds `10050079` and `10079330`. No footage was used.

Siege writes a position record when a player moves and a facing record when they turn. A silence between two records at the same spot is a player standing still, not missing data. Match Review, Team Recap and Coaching used to treat it as missing, which hid players and shots.

## Evidence

**Position.** 23,341 silences over 0.32 s (about 859 minutes) lie between two records of the same player.

- More than 99% end within 0.1 m of where they began. None moved 1 m or more.
- No break of more than 1 s in the recording falls inside one. Facing records continue inside 80–90% of them.
- Independent check: at a kill, the killer's recorded facing should point at the victim. With the victim inside such a silence the median error was 1.1° and 91% were within 15° (n = 23). With a fresh victim position it was 1.9° and 95% (n = 548). Controls put 10–14% within 15°.

**Facing.** After a silence of 2–10 s the median change is 0.17–0.29°, and 86–92% changed by 2° or less. Ordinary records up to 0.15 s apart change by 0.8° (median, player moving).

| Killer's facing at the kill | Kills | Median error to victim | Within 15° | Same test on other players |
|---|---|---|---|---|
| Fresh record | 636 | 2.0° | 91% | 13% |
| Held, last record 0.25 s old or less | 62 | 1.9° | 87% | 16% |
| Held, last record older than 0.25 s | 54 | 1.3° | 96% | 19% |

**Ammo counter.** It is also written on change: 47,210 changed readings against 391 repeats. The age of the previous reading therefore does not make a drop's time uncertain. The old 0.8 s limit removed the first shot after every pause. Drops after a pause fall near 393 of 601 kills (65%) on `10050079` and 140 of 220 (64%) on `10079330`, against 5–9% when the kill time is shifted by 5 s.

## Rule

In [`extract.py`](../../research/native/extract.py), 5 Hz payloads only:

- `fill_still` fills a position silence over 0.15 s when both ends are within 0.5 m horizontally and vertically.
- `fill_facing` repeats the earlier facing when both ends agree within 2°.
- Both leave a silence open when the recording has a hole inside it. Nothing is added before the first record or after the last one.
- `shot_positions` no longer limits the age or clock source of the previous reading. The drop itself still needs its own snapshot-group time, an inferred owner and a supported position.

`stillRows` lists, per player, the index ranges of rows that exist only because of this rule. Floor bands, the defender footprint and map fitting skip them (`native_tracks.recorded_rows`), because those count rows.

## Effect

24 matches, 127 rounds, compared with the previous version:

| | Before | After |
|---|---|---|
| Position rows | 517,743 | 724,556 |
| Shots shown | 21,247 | 33,790 |
| Kills with both players placed | 721 of 942 | 828 of 942 |
| Coaching: covered player time | 101,666 s | 144,671 s |
| Coaching: distance travelled | 223,938 m | 225,544 m |
| Coaching: time standing still | 19,473 s | 61,486 s |

- Distance grew by 0.7% while covered time grew by 42%, as expected if the silences were standing still.
- Floor bands and the defender footprint are unchanged in all 24 matches. One round that had failed validation now passes, because more of its kills can be checked.
- Coaching findings changed in three categories: late rotation 36 to 45, isolated death 312 to 314, roam death 96 to 94.
- **Rappelling (inferred)** covers more time, because its rule looks for a player holding still high on a wall. On nine matches with published geometry it went from 80 to 116 runs, and no elimination label changed. None were compared with footage.

## 3D & Aim is unchanged

Full-rate tracks, and so every aim measurement, still use recorded rows only. A trial that filled positions there cut the recorder's encounters from 1,467 to 1,027 across these matches: silences had been splitting one standoff into several contacts. It also left more contacts without a heading, because facing was not held in that trial. Adopting both would rewrite past aim statistics, so it needs its own metric version and the player's agreement.

## Not established

- A player who leaves and returns to the same spot without a single position record would look still. No evidence of this was found, but footage has not ruled it out.
- About 13% of ammo drops (5,493 of 43,720) still have no known owner and are not shown.
- A counter drop is a likely shot, not a confirmed one.
