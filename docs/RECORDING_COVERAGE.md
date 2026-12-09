# Rainbow Six Siege X recording coverage

**Structural ledger follow-up:** `python -m research.recording_coverage <replay-root> --json` emits reconciled aggregate counters and family sizes without replay names. The expanded local scan (23 matches, 93 files including seven local Custom controls) found 473,298 snapshot frames and no missing frame chain. It accounted for 5,494,966,851 decompressed bytes, including 751,456,905 bytes after snapshot chains and 13,804,895 snapshot payload bytes outside candidate record envelopes. These are structural spans, not semantic classifications; the following 86-round baseline retains its original scope.

**Audit date:** 2026-12-06 · **Scope:** 16 local matches, 86 `.rec` round files, all build `10050079` (`Y11S4_Alpha05`).

**Bottom line:** Across 86 rounds, **85.63% of the decompressed stream** falls inside recognizable snapshot record spans. We map pawns to **99.07% of nominal roster slots**, but only **68.80% of emitted full-rate track rows have yaw** and **43.91% have pitch**. There is no defensible overall percentage for fields decoded or used: a record boundary tells us where to look, but most layouts have no complete field map and the tail has no complete event grammar.

## What the byte percentages mean

- **Six-round container audit:** 850/850 zstd frames validated (100%), zero unmatched zstd magic markers, and all **408,906,499 decompressed bytes** matched the flat r6-dissect dumps exactly. The frames occupy **46,871,130 / 50,128,211 original bytes (93.50%)**. The remaining **3,257,081 bytes (6.50%)** are outside the frames: the large `dissect` prefix, descriptors, inter-frame fields and a section block. r6-dissect reads selected header fields from the original `.rec`; the flat dump does not preserve those bytes, or the original frame boundaries. See the [independent container audit](research/native_audit.md).
- **86-round stream audit:** 696,464,548 on-disk bytes yielded **5,481,937,596 decompressed bytes** through the current native loader. A snapshot chain was found in every file: **4,714,267,989 bytes (86.00%)**, across 464,652 snapshot frames. The decompressed prefix was **17,569,110 bytes (0.32%)**, and the post-snapshot tail was **750,100,497 bytes (13.68%)**. The decompressed prefix here is separate from the uncompressed `dissect` prefix above. The loader can silently skip bad zstd chunks; this corpus scan does not independently verify container completeness outside the six-round audit.
- **Inside the 86-round snapshot chains:** 14,184,390 candidate record spans cover **4,694,012,821 bytes (85.63% of the stream; 99.71% of snapshot payload excluding frame headers)**. No candidate spans overlapped. **13,750,040 bytes (0.29% of snapshot payload)** are outside those spans. There were **615 candidate type codes**. Three types with no verified exported pose layout (`4004`, `2004`, `3001`) account for **57.67% of candidates by count**, but only **11.17% by span bytes**. By byte volume, the largest leads are `b803` (**31.30%**, some pose fields known), `b001` (**11.96%**, position known), and `3006` (**8.61%**, root position and yaw unverified). A type's span includes its envelope and both interpreted and uninterpreted fields.

### How to read these numbers

Compressed file bytes, decompressed bytes, record spans, and track rows use different denominators. Frame recovery measures whether bytes are accessible. Snapshot and record-span coverage measure whether the parser can find their boundaries. Neither establishes what the fields mean. Track-row coverage is measured after extraction, filtering, and deduplication; it says nothing about unknown or dropped updates and is not a percentage of match time.

## What the app has and uses

- **Metadata and feedback:** r6-dissect provides build, map and match IDs, rosters, teams, operators, sites, scores, and feed events (including kills, deaths and headshot flags when present). Review uses feed order and score deltas rather than trusting round winner flags. The [older 56-round corpus audit](research/CORPUS.md) documents unmapped maps and unreliable winner flags and plant attribution; its negative position probe predates the native snapshot decoder. The [native format notes](research/NATIVE_FORMAT_SPEC.md#5-events) also record an unmapped operator ID and unreliable assist counts.
- **Native movement and heading:** Replay and Coaching use the `native/1` tracks, usually resampled at 5 Hz, for movement, floor bands, heading wedges, trails, spacing, tempo and other derived findings. Aim uses the full-rate tracks with observed position, yaw and build-gated pitch; missing rotations stay null. On rotation-only rows, XYZ can be interpolated inside a supported pose span. The optional 3D encounter and map footprint use track-derived geometry or external reference assets; they do not reconstruct game collision geometry from the recording.
- **Timing:** Tick anchors and countdown fields produce an elapsed-time fit. We joined **620/620 kill/death feed rows** to a packet time in this corpus; **532/620 (85.81%)** fell inside the span of the round's clock anchors. This flag does not guarantee a maximum gap or a particular timing accuracy. Packet time is feed timing; it can lag the actual shot. Clock labels, phase detection, and plant times can be inferred or fall back to parser values.
- **Aim:** Known rotations and pawn XYZ support horizontal aim and estimated vertical offset/3D separation. Vertical aim uses the recorded pitch and a simplified eye-height model. Body yaw can take precedence over tagged view yaw. Derived contact, facing, and shot-window metrics are not verified POV, sight lines, hitboxes, or bullet trajectories.

### Coverage inside the current full-rate output

These counts use fresh `native_tracks/6` full-rate payloads for all 16 matches. A previous matching cache entry did not contain `packetBracketed`, so the audit regenerated output in a temporary cache. Rows can contain more than one observed field, so the row percentages do not add up.

- **Roster and pawn mapping:** 857/860 (99.65%) nominal roster slots were listed by r6-dissect. 852/860 (99.07%) had a mapped track, or 852/857 (99.42%) of listed players. A consistent short team can represent a real player departure; an unmapped player is a separate case.
- **Validation gate:** 72/86 rounds (83.72%) passed; 14/86 (16.28%) failed. The failed checks were death-stop alignment in nine rounds, pawn mapping in three, and fresh-heading agreement in two. Eight of 16 matches passed every round. Failing this gate is not a total decode failure; the Aim index retains the exclusions and omits them from validated stats.
- **Observed XYZ:** 1,908,863 / 1,956,590 rows (97.56%); 47,727 rows (2.44%) were emitted with interpolated XYZ.
- **Observed yaw:** 1,346,103 / 1,956,590 rows (68.80%); 610,487 (31.20%) were null. The [separate kill-facing probe](research/NATIVE_FORMAT_SPEC.md#3-entities-poses-identity) found yaw within 150 ms at **584/620 feed kills (94.19%)**, versus **513/620 (82.74%)** using `b803` alone. Availability near a feed event is different from whole-track coverage, and the feed is not exact shot timing.
- **Observed pitch:** 859,135 / 1,956,590 rows (43.91%); 1,097,455 (56.09%) were null. The [pitch probe](../research/native/pitch_probe.py) validates the axis and sign using elevated kills with the exact `02 00 00 00` mask; eye-height calibration and other masks remain open. No other game build was tested.

## What's in the recording but unused or only partly understood

1. **Snapshot payload fields and unknown record families.** On identified pawns, selected records yield root XYZ, body yaw or tagged view angles, and player-ID evidence. Even a known type may contain hundreds of additional uninterpreted bytes. `b001` supplies XYZ but no verified heading; `3006` has no verified root position or yaw. Other tagged view masks are deliberately left untreated for pitch. The [native format spec](research/NATIVE_FORMAT_SPEC.md) records the tested variants and failed probes.
2. **Non-pawn entity tracks and relationships.** The extractor emits 507 candidate gadget/drone tracks across 86 rounds based on moving `e003`/`c001` records and owner-ID heuristics. They reach the native payload but have no current UI or coaching consumer. They do not establish exact class, utility used, lifecycle, targets, or camera identity. Descriptor fields and the broader entity graph still lack a reliable semantic join.
3. **Tail/event region.** We use selected clock and kill-feed anchors and join r6-dissect feedback; we do not enumerate every event/property record or decode all fields. The separate research audit identified a ~27 Hz millisecond clock on object `1c0e07f0`; production uses snapshot ticks plus fitted countdown anchors, not this millisecond field as a verified time base. Scoreboard/event fields beyond the parser's emitted subset, precise timing, and positive plant/defuse attribution still need evidence.
   A later audit found 12,565 candidate health properties in 90 of 93 build `10050079` rounds, all outside the clock-anchor span in file order. The [health investigation](research/AIM_PITCH_AND_HEALTH.md#health-candidate-exists-in-the-tail) documents the unresolved ownership and timing joins.
4. **Container prefix and indexes.** Header semantics are partial. The audit verifies frame sizes and reads one section's offset and length, but other descriptor fields and section meanings are unresolved. The app does not use those structures to reconstruct an entity baseline or index the stream by section meaning.
5. **No verified fields yet:** exact camera/POV or spectator state, stance/lean and eye height, equipped weapon and ADS/scope state, firing/reload/recoil, ammo, damage source or precise hit location, projectiles, named gadget and utility events, destruction/doors/barricades/smoke state, audio, teammate communications, and what a player actually saw. Some may be recoverable from replay records or external evidence. Player HP is a separate build-gated decoded field with partial timing coverage. See [the two Custom health captures](research/AIM_PITCH_AND_HEALTH.md#player-health-property-confirmed-by-two-annotated-custom-rounds).

### Data already available to surface

The native payload carries pawn handles and the fitted round tick rate, but Replay does not display them. Its per-kill distance and heading checks feed validation; Aim computes separate engagement metrics. Aim also computes peak yaw speed and overshoot and records yaw-source counts for encounter actors, none of which the current UI presents. These are opportunities to expose existing evidence, independent of decoding more bytes.

## Next work, in order

The later [Lair Custom controls](research/LAIR_MOVEMENT_CONTROL.md#decoder-follow-up) exercised frame recovery, view pitch and drone separation outside the standard-match audit. The corpus totals above predate those changes.

1. **Make a byte ledger and event catalog.** Track original container spans and decompressed field spans separately, linked by zstd frame. Record ranges as structural, field-verified, or opaque, with overlaps removed and build-specific evidence. Start with the largest remaining snapshot types and classify tail records by clock, feed and other properties. This gives us a defensible semantic-byte numerator.
2. **Use controlled recordings to improve pose and time coverage.** Capture timestamped fixed-yaw and pitch sweeps, stance and ADS changes, a drone/spectator switch, single shots/reloads, and a plant/defuse. Compare the same pawn before and after each action; validate on a second match. Target `b001`, `3006`, non-exact view masks, and the millisecond clock. Publish coverage gain and held-out error, including nulls.
3. **Promote gadget and world-state evidence only after validation.** Use a still operator plus one moving known gadget to verify class, ownership, timing, and lifecycle before adding markers. Compare matched wall/door/smoke changes against a no-action control before showing any visibility claim. Follow the existing [controlled capture protocol](CUSTOM_MATCH_CAPTURE.md).

## Reproduce and scope

Run from the repository root with `zstandard` installed and the local `r6d.exe` available. The six-round `review.py --probe` step generates the r6-dissect raw dumps and metadata for the container audit. The full-library [structural audit script](../research/recording_coverage.py) reads the original `.rec` files directly. Replace `$root` with the location of the saved replays on your machine.

```powershell
$root = "C:\Program Files (x86)\Ubisoft\Ubisoft Game Launcher\games\Tom Clancy's Rainbow Six Siege X\MatchReplay"
python review.py "$root\Match-2026-12-01_19-28-07-25504" --probe
python research/native_audit.py --rec-dir "$root\Match-2026-12-01_19-28-07-25504"
python -m research.recording_coverage "$root"
python -m unittest test_native_tracks test_aim_engine test_round_lab test_server_aim
```

Use `ReplayLibrary.parse_match` and `native_tracks.build_payload(..., rate="full", round_pairs=..., cache_dir=<fresh directory>)` to produce the per-match data used above. Count `validation.rounds[*].pass`, sum `rounds[*].validation` roster fields, and count full-rate row indices `6` (observed XYZ), `4` (non-null yaw) and `7` (non-null pitch). For kill/death packet coverage, compare `timestampSource == "packet"` and `packetBracketed is True` to all kill/death rows in `rounds[*].events`. This uses local recordings and does not require publishing them.

Git had one registered worktree, with local and remote `main` at `57868cb`. This audit includes the live, uncommitted native Replay, Coaching, Aim, 3D and format research. T3 historical checkpoints were checked for added source/research files absent from the live tree; the newest checkpoint checked matched the live native extractor, format spec and Aim engine. The counts apply to this checkout and corpus, not other seasons or unavailable checkouts.
