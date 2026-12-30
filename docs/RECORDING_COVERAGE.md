# Rainbow Six Siege X recording coverage

**Audit date:** 2026-12-29. **Scope:** the current local library, 30 matches and 163 `.rec` round files, all on build `10079330`. No `10050079` files are in this library; the earlier 2026-12-06 16-match / 86-round `10050079` baseline is superseded and was not re-measured. All counts below come from fresh full-rate decode of saved replays; nothing was compared with independent gameplay footage.

## Have and missing by build

The current library holds only build `10079330` (30 matches, 163 rounds). Percentages say whether a field is present in the current extractor output. They are not accuracy, or a share of match time.

| Field | Have | Missing | Count behind "have" |
|---|---:|---:|---|
| Roster slots listed | 99.51% | 0.49% | 1,623 / 1,631 expected slots |
| Roster slots with a movement track | 95.46% | 4.54% | 1,557 / 1,631 expected slots |
| Rounds passing validation | 66.87% | 33.13% | 109 / 163 rounds (before `native_tracks/37`; see below) |
| Position directly observed | 67.12% | 32.88% | 3,382,415 / 5,039,391 rows. Every row has a position; the rest is standing-still fill (28.25%) or interpolated (4.63%) |
| Yaw | 66.97% | 33.03% | 3,374,836 / 5,039,391 rows; 16.15% of these are steady fill |
| Pitch | 34.71% | 65.29% | 1,749,284 / 5,039,391 rows |
| Kill/death feed rows with packet time | 96.84% | 3.16% | 1,195 / 1,234 rows (1,224 kills, 10 deaths without a killer) |
| Kill/death time inside clock anchors | 83.06% | 16.94% | 1,025 / 1,234 events |
| Health, per tracked player | 89.66% | 10.34% | 1,396 / 1,557 tracked players. 44 more players have health but no track |
| Ammo counter with an inferred owner | 80.78% | 19.22% | 2,648 / 3,278 weapons |
| Killer ammo evidence | 55.67% | 44.33% | 687 / 1,234 feed rows; victim-side evidence 447 |
| Counter drops with a shot position | 81.12% | 18.88% | 40,974 / 50,510 drops; not a bullet log |
| Heading on a positioned shot | 99.94% | 0.06% | 40,951 / 40,974 |
| Pitch on a positioned shot | 69.44% | 30.56% | 28,454 / 40,974 |
| Stance | 0% | 100% | 0 / 163 rounds; disabled on this build |
| Planted-defuser position, per plant round | 60.00% | 40.00% | 15 / 25 rounds with a feed plant; 23 had an elapsed time (22 from a clock reset) |
| Native replay header details | 100% | 0% | 162 / 162 rounds (2026-12-29 reader check). `gmSettings` is not read |
| Candidate dense clock | 98.15% | 1.85% | 159 / 162 rounds. The others: two match type 13, one 394-row recording |
| Candidate scoreboard: kills, deaths, fourth | 98.63% | 1.37% | 1,587 / 1,609 listed player rows. Match types 1, 2, 7 and 22 only; assists and score are not read |

Failed validation checks, by number of rounds (a round can fail several): a victim's pawn has no stop time, or stops more than 2 s before or after the feed death (29); not every listed pawn is mapped (21); under 80% of eligible fresh headings are within 30° (9); roster incomplete (2); kill at 45 m or more (1). Failed rounds are left out of validated Aim statistics.

**Update, `native_tracks/37` and `/38`:** the causes and fixes are in [validation failures](research/VALIDATION_FAILURES.md). On 155 rounds decoded before and after, passes rose from 105 (67.7%) to 134 (86.5%); the library as it stood afterwards passed 142 of 165. The other counts on this page are from the earlier audit and were not re-measured.

The [archived `10050079` audit](archive/RECORDING_COVERAGE_2026-12-06.md) passed 72 of 86 rounds (83.72%) on different matches and an older extractor, so the two rates are not a controlled comparison.

### Present in some rounds (no known total)

A round without one of these may simply have nothing to report, so these are not have/missing rates.

| Output | Rounds with any | Amount |
|---|---:|---|
| Health samples | 162 / 163 | 8,573 samples over 1,440 players |
| Ammo counter | 162 / 163 | 62,937 samples; 50,510 drops, 5,879 reload or pickup candidates, 3,146 transfers |
| Shot positions | 160 / 163 | 40,974 rows |
| Moving gadget or drone tracks | 161 / 163 | 834 tracks |
| Roster-linked gadget candidates | 129 / 163 | 1,367 points |
| Breach objects | 130 / 163 | 1,392 objects. The other 33 rounds have no decoded block, which is not the same as no breach |
| Rotation-only side channel | 143 / 163 | 4,739 rows |
| Possible-prone hypothesis | 7 / 163 | 8 players, 18 intervals |

**Build gates:** on `10079330`, stance is disabled by [the build gate](research/GAME_BUILDS.md). The header, dense-clock and scoreboard readers were [opened for this build](research/GAME_BUILDS.md#header-clock-and-scoreboard-readers-on-10079330-checked-2026-12-29) after the audit above; `gmSettings`, `matchResult`, `maxPlayersPerTeam`, the assists and score counters, and counters and clocks on any match type but 1, 2, 7 and 22 stay gated. Those three rows come from [`research/probe_build_readers.py`](../research/probe_build_readers.py) on 162 rounds, not from the 163-round audit. No `10050079` files are in the current library.

## Decoded but not used by the app

- **Rotation-only rows:** 4,739 rows in 143 rounds, all with yaw and 3,794 with pitch. Neither playback nor Aim reads them ([Aim API](AIM_API.md)).
- **Other examples:** pawn handles, the fitted ticks per second, and the parser's operator image and portrait ids.

## No verified direct decode

There is no verified direct decode of camera/POV or spectator state, lean, eye height, weapon identity, ADS/scope state, projectile paths, damage source or hit location, named gadget/utility events or effects, destruction/door/barricade/smoke state as a world field, audio, voice communications, or what a player actually saw. The app does read selected object layouts and derives labelled cues. Stance is a labelled candidate only on `10050079`, with unverified timing and no eye height. Ammunition is a recorded per-weapon counter with inferred owners; a decrement is treated as a shot, not verified against the HUD or a bullet log. Gadget candidates, breach-object lifecycles, planted-defuser positions and possible-prone intervals are observations or hypotheses, not verified device classes, triggers, timelines or poses. Wall-passage and charge estimates are inferred from tracks and records, not a decoded collision or destruction field. See [ammo](research/AMMO.md), [health](research/AIM_PITCH_AND_HEALTH.md), [stance](research/STANCE.md), [gadget discovery](research/GADGET_DISCOVERY.md) and the [native format spec](research/NATIVE_FORMAT_SPEC.md).

### Built but not on main

Two unmerged branches contain extra work that this audit did not port or measure:

- `t3/calibrate-operator-roles` (archived on GitHub as `archive/2026-12-29/t3/calibrate-operator-roles`) - gadget header-role calibration (`research/native/gadget_kinds.py` and changes to gadget evidence/report).
- `t3/fix-footage-harness-replay-audits` (archived as `archive/2026-12-29/t3/fix-footage-harness-replay-audits`) - footage-check harness (`research/footage_check.py`) and replay audit changes.

## Next work, in order

1. **Work through the [remaining validation failures](research/VALIDATION_FAILURES.md#still-unexplained).** Start with feed times extrapolated past the clock anchors.
2. **Close the reader gates left on `10079330`.** A Custom round for the clock and counters; a visible scoreboard for assists and score, which the parser reports as 0 on this build.
3. **Use controlled recordings for pose and time accuracy.** Capture fixed-yaw and pitch sweeps, stance and ADS changes, single shots/reloads, and plant/defuse controls on `10079330`; compare before/after the same pawn and validate on a second match. This is needed before enabling stance on the current build or calibrating candidate boundaries.
4. **Build the semantic byte ledger and event catalog.** Track container spans and decompressed field spans separately, linked by zstd frame, with build-specific evidence. Start with the largest remaining snapshot families (`b803`, `b001`, `3006`, `b801`, `4004`, `3001`) and classify tail records by clock, feed and other properties. Structural envelope coverage is not semantic decoding and yields no overall "percent decoded".
5. **Promote gadget, breach and prone evidence only after validation.** Use a still operator plus a known moving gadget and matched wall/door/smoke controls before turning candidate markers into named devices or state claims. Follow the [Custom match checklist](CUSTOM_MATCH_CAPTURE.md).

## Structural byte coverage (separate from semantic decoding)

The structural audit reads the original `.rec` files with no decode cache and finds record envelopes by heuristic boundaries. These are byte-space numbers, not field semantics:

- **30 matches, 163 rounds, build `10079330`:** 1,304,727,349 on-disk bytes decompress to 10,140,960,301 bytes; every round has a snapshot chain (0 rounds without a chain, 0 empty streams).
- **Stream:** snapshot chain 8,777,702,129 bytes (86.56%) across 857,491 frames, including 12,004,874 snapshot-header bytes (0.12%); prefix 31,767,121 (0.31%); tail 1,331,491,051 (13.13%).
- **Inside snapshot payload (8,765,697,255 bytes):** 26,120,616 candidate record spans cover 8,739,056,898 bytes (99.70% of payload; 86.18% of stream) with 184 overlapping bytes excluded; 26,640,357 bytes (0.30% of payload) are outside candidate envelopes.
- **Candidate families:** 742 distinct type codes. Largest by envelope bytes before overlap removal: `b803` 2,764,674,995; `b001` 1,068,249,493; `3006` 707,870,239; `b801` 538,352,591; `4004` 426,986,171; `3001` 425,077,644; `b802` 396,871,811; `3008` 379,154,255. Largest by count: `4004` 9,656,515; `3001` 2,960,217; `2004` 2,731,749; `b803` 2,216,263.

The loader can silently skip bad zstd chunks, and record envelopes are not semantically classified bytes; this audit does not verify container or decompression completeness. See the earlier [container audit](research/native_audit.md) and [inventory](research/REPLAY_INVENTORY.md).

## Reproduce and scope

Run from the repository root with `zstandard` installed and an `r6d.exe` (ignored by Git; point `--parser` at it). Replace `$root` with the local replay folder:

```powershell
$root = "C:\Program Files (x86)\Ubisoft\Ubisoft Game Launcher\games\Tom Clancy's Rainbow Six Siege X\MatchReplay"
python -m research.recording_coverage "$root" --json
python -m research.field_coverage "$root" --parser .\r6d.exe --json
python -m unittest test_recording_coverage
```

[`research/recording_coverage.py`](../research/recording_coverage.py) reads the single `code` field at a layout checked on these two builds (`unknown` if absent, duplicated or malformed; it matched r6d on all 163 files) and reports byte totals and record families overall and per build. [`research/field_coverage.py`](../research/field_coverage.py) reads matches through `ReplayLibrary.parse_match`, decodes each match at full rate with `native_tracks.build_payload(..., rate="full", round_pairs=..., cache_dir=<fresh temporary directory>)`, and groups counts by the parser's `codeVersion` (`unknown` if missing or malformed). Full-rate rows currently have columns `[t, x, y, z, yaw, yawType, observedOrFill, pitch]`: column 6 is `True` for observed XYZ, `False` for interpolated XYZ, or `"still"` for standing-still fill; column 4 is yaw; column 7 is pitch. Header details and diagnostics are measured with their current build support. No caches are reused. The field audit walks the app's replay library (nested folders included); the structural audit reads immediate match subfolders.

## Not verified against footage

Every percentage above is a decoded-field presence count, not a verified accuracy or gameplay result. None of the 2026-12-29 counts was checked against independently labelled in-game footage. In particular, the shot/ammo counter meaning, health timing, pitch sign and eye-height model, stance/pose boundaries, possible-prone runs, gadget labels and ownership, breach-object causes, and planted-defuser positions remain unverified; the structural scan also does not establish what any snapshot or tail record means. See [Decisions](DECISIONS.md) and [Known issues](KNOWN_ISSUES.md) for active limits.
