# Why saved rounds fail track validation (build 10079330)

**2026-12-29. Saved replays only.** Nothing here was compared with gameplay footage or a HUD. The fixes are in `native_tracks/39`: `/37` plus two rounds of review corrections (`/38`: the death record must be near the last pose, shell switches are cuts, no join across a chunk header; `/39`: switch times in the round payload, and two further cases below that do not affect validation).

What applies where:

- **Every build:** joining a zstd frame cut by a chance magic; not using an id that several players share as a key, in the round decoder (pawns and gadget owners) and in the pose inspector (`research/native/pose_probe.py`; other probes under `research/native/` were not audited); elimination counting every listed player, so it places a pawn only when exactly one player is left (before, a player hidden behind a shared id was not counted).
- **Build `10079330` only:** header ids, Skopos shells and their switches, the Iana rule and the death record. Other builds keep the parser's ids and the old death rule. No other build's files were decoded.

## Result

The same 155 rounds, decoded before and after at full rate:

| Failed check, in rounds (a round can fail several) | Before | After |
|---|---:|---:|
| Victim's pawn does not stop with the feed death | 27 | 10 |
| Not every listed pawn is mapped | 19 | 5 |
| Under 80% of fresh headings within 30° | 9 | 7 |
| Kill at 45 m or more | 1 | 1 |
| Roster incomplete | 1 | 0 |
| **Rounds passing** | **105 (67.7%)** | **134 (86.5%)** |

29 rounds went from fail to pass and none from pass to fail. All 1,577 handle-to-player assignments the previous extractor made across the library are unchanged.

The library changes while the game is in use. The first scan had 163 rounds (110 passed) and the second 165 (142 passed, 86.1%). Between them one match of 8 rounds left, another still being recorded gained 5, and one of 5 arrived, so 155 rounds are in both. Previously failing rounds are matched by file path; the passing rounds are the other files of the same matches that existed at the first scan.

For `native_tracks/38` the 50 saved failing rounds were decoded again, and 10 more: the later rounds and the one outside the 155 that passed by death record. No round's failed checks or `deathsByRecord` changed, so the table and the 142 of 165 still hold. The other rounds were not decoded again; their results carry over from `/37`, as does the handle assignment count above. The 11 Skopos rounds were decoded again with `/39`, with identical failed checks, counts and `deathsByRecord`. `/39` changes no validation input when every player's shells merge, so the other rounds' results carry over.

## Causes of unmapped pawns (19 rounds)

| Cause | Rounds | Class | Outcome |
|---|---:|---|---|
| Skopos's shells were never read, and another player in the round had a wrong parser id | 8 | decoder gap | fixed |
| Skopos's shells alone | 3 | decoder gap | fixed |
| Iana's hologram carries her id, so both handles were dropped | 2 | decoder gap | fixed |
| Wrong parser ids on several players | 1 | decoder gap | fixed |
| Respawn mode (`GameMode(32905809967)`): many pawns per player | 2 | unsupported mode | open |
| 1.77 s recording with no pawns | 1 | unusable recording | open |
| A player's pawn sends no movement: not in the feed, at most one position record | 2 | likely real (idle player) | open |

### The parser's player id is wrong for some players

r6dissect gives `0x5859b42200000000` as the id of one or more players in 49 of the 50 saved failing rounds. It is the same value for 34 different profiles, so it names nobody. One such player is placed by elimination; two or more, or one plus any other gap, leave all of them unmapped.

Each player's block before the first snapshot holds the id their pawn records end with, as property `22 ee d4 45 c8 08`, 157 bytes after the profile id. On the 50 saved failing rounds it equalled the parser's id for all 445 players the parser read correctly, resolved 52 of 54 placeholder entries, and equalled `recordingPlayerID` in the 10 rounds where the recorder's parser id differed from it. Players without one keep the parser id. The whole result is discarded if a block yields another player's id.

### Skopos

Her two shells are separate entities whose records set other type bits: `dc03`, `d803`, `d801` and `dc01` decode like `b803`, `b803`, `b801` and `b001` (the body quaternion at offset 16 was valid on every one of 2,754 `dc03` records in three rounds). Each shell ends one record with her id; the second shell's can be 157 bytes, under the 200-byte pawn vote rule. Only the shell being played writes positions: in the 11 rounds the two shared at most one tick. A player's shells are merged only if there are at most two and one of them has a `dc03` record. Otherwise, including when no shell of hers was found, she is left unmapped on this build: neither an id vote nor elimination may give her an ordinary pawn, and a pawn whose winning vote is hers is not given to anyone else. All 20 shells with positions had `dc03` records.

**A change of shell is a cut.** The 11 rounds had 17 switches, 13 after the round clock starts, one of those under 1.5 s (11.9 m in 1.31 s). Both shells' poses are kept. Nothing is filled or interpolated between the last pose of one and the first of the next, kill, victim and plant positions are null there and shot positions are left out. Yaw and pitch, including a shot's and a kill's heading, are taken only from the shell being played. A tick both shells write stays with the one already playing.

- Full rate has no rows in the cut; observed yaw inside it goes to `rotationOnly` as `pose_gap`.
- 5 Hz keeps the old shell's position as `held` rows up to, but not including, the new shell's first pose. Without them a cut under 1.5 s would look like movement to readers that judge gaps by time.
- On the 11 rounds at both rates, no full-rate row fell inside a cut and every 5 Hz row inside one was the old shell's position.

The 5 Hz payload still has a short step from the old shell's held row to the new shell's first row: at most 0.30 s on these rounds (one is 16.76 m in 0.07 s). The round carries `shellSwitches`, the time of each incoming shell's first row per player, and readers must not treat a step into one as movement. Coaching leaves such steps out of distance, speed, floor changes and floor time and gives no position inside one; the replay map's trail and speed do the same. Coaching's distance totals on these rounds did not change, because it already drops `held` rows and the steps left were all longer than the 1 s it measures across.

Limits: the replay map's player marker, the Aim engine and the recap's highlight reel judge gaps by time only. The marker shows the held old shell through the step. The Aim engine breaks after 0.5 s, shorter than every cut seen. The reel drops `held` rows and interpolates across a cut shorter than 1.5 s (one of the 13).

### Iana

The body appears at action start, has the most poses and alone writes a death record; the hologram appears later (two rounds checked). The hologram is dropped only when one handle is both first and largest.

## Causes of death-stop failures (27 rounds)

One of the three downed cases also has an extrapolated feed time: HP reached 0 49 s before it and the pawn kept writing non-position records until after it.

| Cause | Rounds | Class | Outcome |
|---|---:|---|---|
| Victim stood still before dying, so their pawn wrote nothing | 16 | real behaviour the check mishandled | fixed |
| Snapshot chain cut short (below) | 1 | decoder bug | fixed |
| Feed time extrapolated past the clock anchors (`packetBracketed` false), 2.0–2.4 s from the pawn or its death record | 4 | likely event timing | open |
| HP reached 0 five or more seconds before the feed death | 3 | likely downed, then finished or credited late | open |
| HP reached 0 at the feed time, pawn silent for 5.7 s, no death record | 1 | unknown | open |
| Respawn mode | 2 | unsupported mode | open |

### Death record

A pawn writes `9801` records (a shell writes `cc01`) from the moment its player dies, for a few seconds, with positions that move by up to a few metres. In the saved failing rounds 269 of 282 feed victims had one and 3 of 122 players not in the feed did (all three in one round's last three seconds; counted before the mapping fixes). Relative to the feed death the first record came at a median of +0.33 s (2nd to 98th percentile −1.6 to +1.1 s). The four beyond 2 s all had an extrapolated feed time.

The check passes a pawn that stopped more than 2 s before the feed death only when its own first death record is within 2 s of the death **and within 1.0 m of the pawn's last recorded pose**. A pawn still moving more than 2 s after the death fails whatever records it has. The record's position is not added to any track, so a still victim's kill can still have no distance or heading. `validation.deathsByRecord` counts the victims passed this way (20 in the second scan: 19 in compared rounds, all of which failed before, and 1 in a round the first scan did not have).

**Why the distance.** Without it, a track that had lost its ending passed: review removed victims' last 30 s of poses and all deaths still passed. Across 321 feed victims with a record in the 50 saved failing rounds, the first record was a median 0.11 m and at most 0.96 m from the last recorded pose (8 `cc01` records: 0.01–0.08 m; the 19 rescued: 0.01–0.84 m). 1.0 m is just above that maximum. On three rounds that pass, removing one moving victim's last 30 s before decoding now fails that death (stopped 30–39 s early).

| Recorded poses removed before the feed death | Victims whose last remaining pose is still within 1.0 m of the record |
|---|---:|
| last 5 s | 57 of 321 |
| last 10 s | 27 of 321 |
| last 30 s | 13 of 314 |

So the rule catches lost movement, not a lost stretch in which the victim stayed put: that looks the same as standing still.

**Skopos.** Only the record of the shell she played last is used. In the 11 rounds, `cc01` records were only ever on that shell; an idle shell never had one. Eight of those rounds have a feed death for her. A ninth has a record 1.2 s after her last pose and 5 s before the recording ends, with no feed event naming her: unexplained. Whether an idle shell can be destroyed, and write one, before she dies is unknown; the rule does not depend on it.

A wrongly mapped pawn would have to belong to a player who stopped moving before this death, within 1 m of where the record lies, and died within 2 s of it.

## Snapshot chain cut short (1 of 50 saved failing rounds)

The zstd magic occurred by chance inside one compressed frame. `load_stream` split there, kept the first part and dropped the rest, losing about 1.5 s of snapshots and, because the chain stopped at the break, 1,563 later frames. Frames left unfinished at a magic are now fed the following bytes; `decode_diagnostics.load_bounded` does the same and matched byte for byte on that file.

A join stops at a magic that has the container's chunk header, `200VRPMC`, 16 bytes before it, so a truncated frame cannot take the next one as its own bytes (a synthetic case did). Of 6,898 magics in the 50 saved failing rounds, 6,897 had the header there; the one without was this chance magic. Only `10079330` files were checked for the header. Where it is absent, frames are joined as far as the next tagged magic or the end.

## Still unexplained

- **Heading (7 rounds, 10 kills off by 30° or more).** Each round has only 3–8 samples, so one or two bad ones fail it. The victim's death record agrees with the feed time within 0.6 s in all of them. A lead, not a finding: across nine rounds that failed this check before the fixes, 4 of 10 bad samples whose killer had a decoded weapon showed no counter drop from 1 s before to 0.5 s after the kill, against 1 of 31 good ones, which would fit gadget or melee kills. The feed carries no weapon, and the check is unchanged.
- **Distance (1 round).** A 52.1 m Kali headshot with a bracketed time, HP and death record agreeing. It is probably a real long-range kill; no heading was available to confirm the positions, and the 45 m limit is unchanged.

## Reproduce

```
python -m research.validation_probe <replay root> --parser <r6d.exe> --out out/validation.json
python -m unittest test_validation_decoding
```

The probe decodes one round at a time and writes no player names or paths. It keys rounds by replay file hash, so two runs over the same files can be compared.
