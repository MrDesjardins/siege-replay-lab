# Supported game builds

A game update can change the replay format. Shots and ammo, HP, view pitch and stance are read only on builds where that field was checked. The lists are in [`research/native/builds.py`](../../research/native/builds.py).

| Build | First seen here | Shots and ammo | HP | View pitch | Stance |
|---|---|---|---|---|---|
| `10050079` | 2026-12-01 | Yes | Yes | Yes | Yes (candidate) |
| `10079330` | 2026-12-15 | Yes | Yes | Yes | No |

On an unchecked build, Match Review names the missing fields above the replay. When only stance is missing, the note is in **Activity** instead. Positions, facing and the kill feed have no build list.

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
- **Not checked:** the [tick clock, header details](TICK_CLOCK.md), scoreboard candidates and decode diagnostics still accept only `10050079`.

### Build 10079330 stance follow-up, 2026-12-17

Kafe R6 (`eca59340d997dd74`, revision `213aa069?`) was rechecked after the late-plant clock fix (completion 200.298 s). The exact stance extension still has no accepted value for the reporting player `noSleep_rb6` after the plant; its only post-plant prone evidence is record type `3005` at `206.159-207.848`, `217.770-218.081` and `228.684-229.365 s`. The extension values remain too sparse and miss the reported case, so stance stays **No** for `10079330`. See [the R6 check](STANCE.md#build-10079330-and-kafe-r6-2026-12-17).
