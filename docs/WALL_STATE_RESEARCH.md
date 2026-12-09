# Siege wall-state extraction

Aim and Team Recap render a registered static floor plan. Scheme-drawn furniture and fixed windows are visual references. The native decoder does not yet identify the final wall geometry, live reinforcement, or the time of a player-made opening. The in-game replay's ability to render a destroyed wall is a useful lead: it may replay a damage/action stream or load a stored state, and these approaches do not imply the same data layout.

## First binary comparison

`python -m research.native.structure_probe <round-a.rec> <round-b.rec>` reads the local recordings without writing or changing them. It inventories snapshot records after excluding recognized pawn handles. Handles are local to a round, so compare family layouts and when payloads change before trying to join any object across captures. The tool also reports the unclassified tail size; it does not parse tail events or assert what a changed record means.

- Lair R2: 6,060 snapshot frames, 10 pawn handles excluded, and 7,958,143 bytes after the snapshot chain; changing non-pawn families include `8003` (45 changed handles), `2004` (20), `c003` (18), `3001` (17), and `3801` (16).
- Calypso Casino R4: 4,146 frames, 10 pawn handles excluded, and 7,388,514 tail bytes; `8003`, `2004`, `3001`, and `3801` also change here. Presence in both maps does not identify destruction. `c001` is already a candidate for small moving entities, not a verified wall channel.

## First matched Custom pair — Lair 2F, R6 Room

**2026-12-06 · build `10050079` (`Y11S4_Alpha05`) · two local Custom Bomb R01 files.** The player labeled one round as a single in-game shotgun opening and the other as looking at the same wall with no opening. `r6d.exe --info` confirmed the build, map and match mode for both; the wall labels are player annotations. No footage or shot time was supplied with the files.

- **Opening:** 836 snapshot frames, 23 candidate families, 102,925 post-snapshot bytes. **Intact:** 821 frames, 20 families, 85,582 post-snapshot bytes. Different frame counts and play traces mean the 17,343-byte tail difference is not a destruction measure.
- **Important failed lead:** `structure_probe` excluded zero pawn handles in both Custom rounds. Grouping by round-local handle shows that the action-only `3806` and `3807` records share a handle with `b803`, `b001` and other pose-like records. Treat these as potentially pawn/action-related, not wall geometry. A separate `3001` handle changed 14 times in the opening run versus zero changes for that family in the intact run; its meaning is still unknown.
- **Timing:** `parse_anchors` returned one candidate in the opening round and none in the intact round. Neither supports a fitted HUD clock. The action-only `3806`/`3807` records span raw ticks 3,648–4,399; the span is not a verified shot window. Do not convert fallback-rate times into a shot timestamp.

**Next check:** Get the opening's HUD clock and phase, preferably from a short clip with the panel visible before and after the action. Use that to narrow the snapshot and tail comparison. A second panel and a same-shot/no-opening control would help distinguish wall effects from the weapon/pawn animation if the first candidate survives.

## Second action capture — R6 wall and floor hatch

**2026-12-06 · build `10050079` (`Y11S4_Alpha05`) · Lair 2F, local Custom Bomb R01, capture ending `19-36-41-55884`.** Player labels: `29:50`, shot at the R6 Room wall; around `29:40`, two shots at the same floor hatch. The player reported that the first hatch shot did minor damage without opening it, and the second opened it. The shots do not have separate player-labeled HUD times or independently checked footage. `r6d.exe --info` verified build, map and mode. Comparison used `structure_probe` plus a per-handle trace of the candidate record headers, payload changes, and adjacent tail tags; coverage is one new action round compared with the first two rounds above.

- **828 snapshot frames, 178,267 tail bytes, one pawn handle excluded.** After exclusion, `3801` and `3001` were the only changing families. They share one separate handle in the new round. `3801` appeared once in the original opening round, zero times in the intact control, and three times in the new round (raw ticks 1,643, 3,962 and 4,425). The first new record and the original opening record have length 262; the two later new records have length 230. In the new round, each `3801` record shares a tick with a `3806` record on the pawn handle, and `3001` starts changing on the next snapshot.
- **Clock cross-check:** The production matcher finds only two anchors (`29:55` at tick 423 and `29:48` at tick 2,046), not enough for the standard fit. In a separate byte-order check, nearby tail tick tags fall between countdown packets `29:50`–`29:49`, `29:40`–`29:39`, and `29:38`–`29:37`, respectively. That is consistent with the wall shot and then two hatch shots, but the tag proximity is not a verified per-shot clock or a measurement of the player's HUD.
- **Interpretation:** `3801` is a repeatable **shot-associated candidate in these samples**. Both likely hatch-shot records have the same type and length (230), despite the different reported outcomes. Type and length alone cannot distinguish minor damage from a full opening; the payloads were not identical, but no differing field has been tied to the hatch state. The same handle emitting all three records is not a decoded panel identity. No wall or hatch state is verified for rendering.

**Next discriminator:** Compare a single shot into a known solid surface that stays intact with one opening shot in a fresh recording, noting both HUD times and outcomes. Use the existing minor-damage versus open pair to test whether a candidate payload field distinguishes those states. If the record appears even without damage, its presence alone is not destruction evidence.

## Hard-wall and paper control — record presence is not destruction

**2026-12-06 · build `10050079` (`Y11S4_Alpha05`) · Lair, local Custom Bomb R01, capture ending `19-40-46-55884`.** Player labels, in countdown order: `29:55` and `29:50`, two different hard walls with no visible break; `29:45`, papers flew away but the object behind them stayed intact. The paper reaction is a separate outcome, not a no-effect control. The header confirms map, build and mode; the outcomes are player annotations, not footage checks.

- `structure_probe` found 551 snapshot frames, 132,098 tail bytes and one excluded pawn. The separate `3801` handle emitted three records at ticks 1,218, 2,338 and 3,527, with lengths **262, 230, 230**—the same sequence as the wall/hatch round. The stock clock matcher found only two exact anchors. Tail order places the three nearby tick tags in the `29:55`–`29:54`, `29:50`–`29:49` and `29:45`–`29:44` intervals respectively; this is approximate association, not a validated clock fit.
- The nearby `3001` family changed 42 times in each three-shot round, in three bursts of 14. Neither the repeated `3801` lengths nor the `3001` burst count distinguishes structural damage. The four equal-length cross-run comparisons between the two likely hatch records and the last two control records differed by 40–41 payload bytes each. A raw difference count does not identify a state field.
- **Negative result:** A hard-wall shot with no reported break produced the same `3801` type and length as the wall-opening shot, and another hard-wall shot produced the same type and length as the hatch-opening shot. Do not use presence, length or the adjacent burst count to mark destruction. The next decoder step is to align payload fields and investigate independent tail/world-state candidates across the four existing captures. No new capture is needed for that pass.

### Equal-length payload and tail comparison

Compared `3801` payload bytes after the six-byte record tag/type in all four build `10050079` controls above. The two likely hatch records and the latter two hard-wall/paper records have 224-byte payloads: 182 offsets are identical across all four; 11 are constant within each capture group but differ between groups. That pattern could be capture or target context and **does not separate minor hatch damage from an opening**. The 256-byte group has two reported openings and only one hard-wall reference; its six group-constant offsets are not independently replicated. The intact run has no `3801` sample of either length. This comparison does not identify a destruction-state field.

There were no snapshot record magic occurrences in the post-snapshot regions in these four files. They still contain separate tail encodings: the structural scan found 29, 29, 28 and 18 countdown tag candidates respectively (opening, intact, wall/hatch, hard-wall/paper). Counts are not a complete tail catalog or evidence that the tail lacks world state.

## Chalet R6, engagement 2607

**2026-12-08 · build `10050079` (`Y11S4_Alpha05`) · Chalet basement, Wine Cellar / Snowmobile Garage.** The source was `Match-2026-12-01_21-46-12-25504-R06.rec` (SHA-256 `f0161c675c26e1e961962aa8e41ef9ed633629d69c5e4d769c9c4e253f6cef01`). The header and feed came from `r6d.exe`. The read-only [scene probe](../research/native/scene_probe.py) walked all 174,032 record envelopes in 6,223 snapshots, including alternate snapshot tags. It also checked three basement rounds from the same match (R3, R5 and R9). R6 has 8,138,976 bytes after the snapshots and 141 clock anchors. The tail lacks the four snapshot tags but uses separate encodings. There was no independently labeled in-game footage for this check.

### The Azami barrier candidate

- At contact (`173.350 s` estimated elapsed), the nearest shared observed position/pitch sample is at `173.360 s`. Azami's XYZ is `(17.605, -9.827, -3.700)` m. At the elimination anchor (`174.921 s`) it is `(17.619, -9.729, -3.700)` m. The feed packet is later (`175.513 s`) and is labeled `0:50`.
- An `e007` record on `f02811d6` contains Azami's header player ID at byte 60 at tick `33482` (`164.734 s` estimated elapsed). The nearby `8003`, `e007`, `c003` and `c001` XYZ samples trace a moving object that settles near `(17.910, -7.365, -2.848)` m. On a second handle, `f0281191`, `c00b` shows `(17.910, -7.259, -2.848)` m at tick `33546` (`165.026 s`), about 10 cm from that settling point. The owner match is on the moving object. The link to the second handle is inferred from proximity and sequence.
- On `f0281191`, the 1,490-byte `9004` at tick `33654` (`165.519 s`) has 36 transforms with XYZ starting at byte 17 of the tagged record and repeating every 41 bytes. The decoded points have `x = 16.699…18.100 m`, `y ≈ -7.259 m`, and `z = -3.701…-1.720 m`. This places the plane roughly 2.5 m in front of Azami at contact, from floor level to about 2 m above the floor. Another 37 records of type `1001` repeat the transforms with a per-point scalar rising to `1.0`. A short `1000` follows at `166.811 s`. The projectile owner, position, planar shape and expansion together make this a strong Kiba Barrier candidate. The shape layout yielded five candidates each in R5 and R6 and three in R9 (Azami played all three), and zero in R3 (no Azami).
- The last snapshot record on this shape handle is `0801` with bytes `04 00` at tick `35682` (`174.775 s`), 146 ms before the app's elimination anchor. Other shape handles show `04 00`, `04 01`, `04 02`, then `8004 00`; the meaning of that sequence and the duel barrier's remaining shape are unresolved. `04 00` alone does not establish removal, an exact shot time, or a sightline.
- The native moving-gadget export accepts `e003` and `c001` poses, filters for sustained movement and owner attribution, and emits none for Azami in this round. The Aim API sends actor tracks and the static map reference separately. The 3D view has no data path for these deployed shape records, so the barrier is absent even when reviewing the earlier contact.

### The adjacent wall and the possible rotate

- The fitted basement plan draws the west-side breakable strip from `(15.55, -8.00)` to `(15.61, -11.74)` as one continuous segment. The app also draws the east-side wall at about `x = 18.6 m` there. Neither is updated from replay state. The kill-anchor segment between the two tracked player positions passes east of the west-side strip and stays west of the east-side strip, so the kill itself cannot identify an opening in either adjacent wall.
- The `.rec` contains two panel-aligned, player-linked `c003` → `c006` sequences near the west-side strip. Azami's at `(15.102, -9.100, -3.700)` m spans ticks `12619`–`13511` (`69.512`–`73.583 s`). Goyo's at `(15.102, -10.951, -3.700)` m spans ticks `13671`–`14599` (`74.313`–`78.549 s`). The `c006` payloads match the same positions in the other basement rounds when other defenders interact with them, consistent with panel interactions such as reinforcement. Their presence does not decode a rotate.
- The same four nearby scene-object handles (`e4630250`, `e4630916`, `e462fae4`, `e462fae5`) recur at matching positions in R3 and R9 with `c01f` and subsequent records. They were absent from the R6 snapshot envelopes. This makes them candidates for comparing panel changes across rounds. The distinction does not establish whether or when the R6 wall had an opening. No supported wall-cutout geometry was identified for R6.
- The saved tracks do show Thermite passing through the fitted east-side wall line near `(18.44, -1.7)` m shortly before contact. Similar crossings are present in all four basement rounds, far ahead of Azami's position. That is a repeatable blueprint/track mismatch. A registered static segment there cannot distinguish a missing feature of the plan, registration error or openings repeated across rounds.

**Verify next:** Compare the existing R6 Siege Match Replay around `1:00` to `0:50` with the barrier candidate and the nearby panels in frame. Compare the same panels in R3 and R9 before using their scene-object records as wall-state evidence. Keep the barrier candidate and panel records in research until the object lifecycle and the visible shape or opening can be checked independently.

To reproduce the snapshot inventory, set `$root` to the local `MatchReplay` folder and write the report under ignored `out/`.

```powershell
$match = 'Match-2026-12-01_21-46-12-25504'
$files = 3,5,6,9 | ForEach-Object { Join-Path $root ("$match\$match-R{0:00}.rec" -f $_) }
python -m research.native.scene_probe @files --handle f02811d6 --handle f0281191 --handle f0281718 --handle f0281583 --handle e4630250 --handle e4630916 --handle e462fae4 --handle e462fae5 > out/chalet-scene-probe.json
```

## Ground truth needed to promote a candidate

**First pair received; no wall signal verified yet.** Use the [player-facing wall control and action checklist](CUSTOM_MATCH_CAPTURE.md#1-wall-control-and-action--do-this-first) for follow-up. Keep the original `.rec` files, live HUD footage and in-game replay footage distinguishable.

1. Compare the matched control and action runs using the marked panel, event clocks and independent footage. Record game build, site, source files and which actions are visible in each source.
2. Compare snapshot payload changes and tail records immediately before and after that known action; confirm that the candidate corresponds to the wall, not the player, weapon, gadget, or another entity. Check the final observation against the in-game replay’s final wall view.
3. Repeat with a second wall or opening location and an unchanged reference. Validate that the decoded location and shape move with the reference and that false positives stay low. Until timing is independently verified, a validated final-state observation belongs at **round end** and must not be shown earlier on the timeline.
4. Only then emit supported wall states in the native payload and consume them in the shared map renderer. Preserve missing evidence; ship static reference geometry when a round cannot be decoded.
