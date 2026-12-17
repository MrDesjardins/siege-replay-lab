# Standing still in saved replays

Checked 2026-12-16 on saved matches from 2026-12-12 to 2026-12-15, builds `10050079` and `10079330`. No footage was used.

Siege writes a position record when a player moves and a facing record when they turn. A silence between two records at the same spot is a player standing still, not missing data. Every view used to treat it as missing, which hid players and shots.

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

In [`extract.py`](../../research/native/extract.py), since `native_tracks/23`:

- **Standing still.** A position silence over 0.15 s whose two ends are within 0.5 m, horizontally and vertically, is filled. Used at 5 Hz and at full rate. Full-rate rows carry `"still"`, and so do 5 Hz rows inside a gap that would otherwise exceed 1.5 s.
- **Steady facing.** A facing silence whose two ends agree within 2° repeats the earlier facing. Full-rate rows carry the record type `"steady"`.
- **Last known pose.** At 5 Hz, any other silence over 1.5 s keeps the last position, tagged `"held"`, until the next record, the player's death or the round's end. A player whose death has no time is not held. Full-rate tracks never carry it, because Aim measures from them.
- A hole in the recording itself is never standing still or steady facing. Nothing is added before a player's first record.
- `shot_positions` does not limit the age or clock source of the previous counter reading. The drop itself still needs its own snapshot-group time, an inferred owner and a supported position.

## What each view does with it

| View | Still and steady rows | Held rows |
|---|---|---|
| Match Review, Team Recap | Drawn and used as recorded | Drawn dimmed, with the age of the last record |
| 3D & Aim | Drawn and measured; recorded facings are preferred | Drawn as last known; never measured |
| Coaching | Count as covered and stationary time | Skipped, so they stay a gap |
| Exported reel | Used as recorded | Skipped for the plan, cameras and captions |
| Floor bands, defender footprint, map fitting | Skipped (`native_tracks.recorded_rows`), because these count rows | Skipped |

3D & Aim also keeps drawing the last known position and facing where a track has no supporting row. Live first-person cameras keep the last pitch instead of levelling out. Pitch is not written only on change, so a held pitch moves the camera but is never shown as a reading.

## Effect

24 matches, 127 rounds, `native_tracks/22` compared with version 21:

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

## 3D & Aim (2026-12-16)

The player agreed to re-measured aim statistics, so `aim_engine/9` and `tierA/9` use standing still and steady facing. The same 24 matches, recorder's encounters:

| | `tierA/8` | `tierA/9` |
|---|---|---|
| Contacts | 1,288 | 811 |
| Kills with a contact heading error | 1,274 | 1,633 |
| Kills with a heading at elimination | 1,221 | 1,438 |
| Kills on the paired target plot | 307 | 366 |
| Encounters with a known role | 864 | 1,648 |
| Encounters with a time to align | 409 | 856 |

- Fewer contacts is expected: silences used to split one standoff into several.
- The recorder's median heading error at their own kills went from 2.03° to 1.82°. The 41 kills that depend on a filled facing have a median of 1.12°.
- Shots shown at 5 Hz are 33,832, and 831 of 942 kills have both players placed.
- Old indexes are not comparable. Saved matches need a new import.
- Held positions are rare: 156 of 40,257 rows in one six-round Border match. Counting them in Coaching would have added 31 s to 8,009 s of covered time and changed none of its 120 findings.

## Not established

- A player who leaves and returns to the same spot without a single position record would look still. No evidence of this was found, but footage has not ruled it out.
- About 13% of ammo drops (5,493 of 43,720) still have no known owner and are not shown.
- A counter drop is a likely shot, not a confirmed one.
