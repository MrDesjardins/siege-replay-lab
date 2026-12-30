# Why saved rounds fail track validation (build 10079330)

**2026-12-29. Saved replays only.** Nothing here was compared with gameplay footage or a HUD. The fixes are in `native_tracks/37`. The header ids, Skopos shells, Iana rule and death record apply to build `10079330` only; other builds keep the parser's ids and the old death rule. Joining split frames and not using a shared id as a key apply to every build.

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

The library changes while the game is in use. The first scan had 163 rounds (110 passed) and the second 165 (142 passed, 86.1%). Between them one match of 8 rounds left, another still being recorded gained 5, and one of 5 arrived, so 155 rounds are in both. Previously failing rounds are matched by file path; the passing rounds are the other files of the same matches that existed at the first scan. A later change that keeps a gap at a quick Skopos shell switch was rechecked on the 11 Skopos rounds that failed the first scan, not on other Skopos rounds; their check results did not change.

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

Her two shells are separate entities whose records set other type bits: `dc03`, `d803`, `d801` and `dc01` decode like `b803`, `b803`, `b801` and `b001` (the body quaternion at offset 16 was valid on every one of 2,754 `dc03` records in three rounds). Each shell ends one record with her id; the second shell's can be 157 bytes, under the 200-byte pawn vote rule. Only the shell being played writes positions: in the rounds checked the two shared at most a few ticks. They are merged into one track. When she switches to a shell standing elsewhere in under 1.5 s (1 of 17 switches in 11 rounds, 11.9 m in 1.31 s), the first incoming poses are left out so no path is drawn between the bodies.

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

A pawn writes `9801` records (a shell writes `cc01`) from the moment its player dies, for a few seconds, with positions that move by up to a few metres. In the saved failing rounds 269 of 282 feed victims had one and 3 of 122 players not in the feed did (all three in one round's last three seconds). Relative to the feed death the first record came at a median of +0.33 s (2nd to 98th percentile −1.6 to +1.1 s). The four beyond 2 s all had an extrapolated feed time.

The check now passes a pawn that stopped more than 2 s before the feed death only when its own death record is within 2 s of it. A pawn still moving more than 2 s after the death fails whatever records it has. The record's position is the corpse and is not added to any track, so a still victim's kill can still have no distance or heading. `validation.deathsByRecord` counts the victims passed this way (20 in the second scan: 19 in compared rounds, all of which failed before, and 1 in a round the first scan did not have).

A wrongly mapped pawn would have to belong to a player who stopped moving before this death and died within 2 s of it. The previous rule had the same ambiguity between near-simultaneous deaths.

## Snapshot chain cut short (1 of 50 saved failing rounds)

The zstd magic occurred by chance inside one compressed frame. `load_stream` split there, kept the first part and dropped the rest, losing about 1.5 s of snapshots and, because the chain stopped at the break, 1,563 later frames. Frames left unfinished at a magic are now fed the following bytes; `decode_diagnostics.load_bounded` does the same and matched byte for byte on that file.

## Still unexplained

- **Heading (7 rounds, 10 kills off by 30° or more).** Each round has only 3–8 samples, so one or two bad ones fail it. The victim's death record agrees with the feed time within 0.6 s in all of them. A lead, not a finding: across nine rounds that failed this check before the fixes, 4 of 10 bad samples whose killer had a decoded weapon showed no counter drop from 1 s before to 0.5 s after the kill, against 1 of 31 good ones, which would fit gadget or melee kills. The feed carries no weapon, and the check is unchanged.
- **Distance (1 round).** A 52.1 m Kali headshot with a bracketed time, HP and death record agreeing. It is probably a real long-range kill; no heading was available to confirm the positions, and the 45 m limit is unchanged.

## Reproduce

```
python -m research.validation_probe <replay root> --parser <r6d.exe> --out out/validation.json
python -m unittest test_validation_decoding
```

The probe decodes one round at a time and writes no player names or paths. It keys rounds by replay file hash, so two runs over the same files can be compared.
