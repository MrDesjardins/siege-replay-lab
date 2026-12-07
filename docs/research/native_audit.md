# Native decode audit: container framing and dump completeness

Match: `out/Match-2026-12-01_19-28-07-25504` (Y11S4_Alpha05, code `10050079`),
rounds R01–R06. Offline only: the original `.rec` containers and the existing
`raw/*.bin` dumps. No live game or process access.

Reproduce (writes a Git-ignored `out/native_audit.json`):

```powershell
python -m pip install zstandard      # one-time
python research/native_audit.py
```

The script does **not** trust `r6d.exe -p`. It parses each `.rec` container,
validates every zstd frame independently, concatenates the payloads, and
compares the result byte-for-byte with the r6-dissect dump. It also audits the
clock region, compact scalar sequences and direct player/handle equality.

## Result in one line

For all six rounds the dump is **byte-identical to the concatenation of every
validated zstd frame** (850 frames, 408.9 MB / 390 MiB), so the dump loses **no
decompressed payload byte**. It is **not** a lossless copy of the `.rec`: it
omits the uncompressed container prefix (448–586 KB per round), per-frame
descriptors and a section block (about 6–7% of each `.rec`). Those omissions are
counted below. This is a payload-completeness result, not proof that operator
transforms are present or absent.

## Container vs dump

| Round | `.rec` bytes | dump bytes | zstd frames | container prefix (est.) | container overhead | dump == concat | gameplay clock rows | gameplay frames | direct handle hits |
|---|---:|---:|---:|---:|---:|---|---:|---|---|
| R01 | 7,392,076 | 58,964,838 | 125 | 448,623 | 450,727 | yes | 169 | 111–112 | `d65b07f0` (1) |
| R02 | 8,638,904 | 70,312,337 | 146 | 572,441 | 574,877 | yes | 215 | 130–132 | none |
| R03 | 7,539,556 | 58,595,034 | 123 | 477,676 | 479,744 | yes | 178 | 109–110 | `d65b07f0` (1) |
| R04 | 9,345,906 | 78,840,668 | 162 | 585,706 | 588,398 | yes | 225 | 160–161 | `d65b07f0` (1) |
| R05 | 9,294,445 | 76,734,041 | 158 | 583,452 | 586,080 | yes | 225 | 156–157 | `d65b07f0` (2) |
| R06 | 7,917,324 | 65,459,581 | 136 | 574,979 | 577,255 | yes | 228 | 134–135 | `d65b07f0`, `fb5b07f0` (1 each) |

Evidence details:

- `zstd_magic_occurrences` equals the validated frame count in every round;
  `unframed_zstd_magic` is **0** across all six containers.
- Reconstructed and dump SHA-256 are equal in every round, e.g. R01
  `9cded3640a1cfdf5e891bcd48f3d8c4bcf08213bf4d2b9a992d2ce5bafe4698c`.
- There are nine or ten 4-byte inter-frame gaps (R01 has ten; the others nine)
  — a field not consumed by zstd — then one 60-byte block, and later boundaries
  are contiguous `200VRPMC` descriptors. In R01 the 60-byte block declares the
  next section offset and length (offset 461,502, length 6,930,574). The dump
  contains neither the 4-byte fields nor the section block.
- The 448–586 KB uncompressed prefix is the `dissect` metadata/header. The dump
  starts at the first decompressed frame, not at the prefix (`dissect` is absent
  from the dump).

What this means:

- **Kept:** every byte produced by every zstd frame, including the dense
  gameplay and tail regions.
- **Lost:** container header, per-frame descriptor/type fields, section
  directory, and frame boundaries. The flat dump cannot be re-segmented into
  the original sections without the `.rec`.
- The audit therefore supports "no payload loss", not "no information loss".

## Clock coverage and segmentation

The dense clock run is not a clean 1 Hz monotone stream. It contains a prep
countdown, an action countdown truncated by the round outcome, and in R01/R06 a
second 44→0 countdown consistent with the post-plant timer. Repeated labels and
resets are phase/segment boundaries, not elapsed-time jumps.

| Round | prep segment | action segment | extra tail segment | repeated labels | ms-clock resets | tick records on `1c0e07f0` |
|---|---|---|---:|---:|---:|---:|
| R01 | 44→0 (45) | 179→65 (115) | 44→0 (9, with duplicate 44) | 9 | 1 | 4,513 (~26.7 Hz) |
| R02 | 44→0 (45) | 179→11 (169) | 0 | 35 | 1 | 5,775 (~26.9 Hz) |
| R03 | 44→0 (45) | 179→48 (132) | 0 | 1 | 1 | 4,806 (~27.0 Hz) |
| R04 | 44→0 (45) | 179→0 (180) | — | 45 | 1 | 6,055 (~26.9 Hz) |
| R05 | 44→0 (45) | 179→0 (180) | — | 45 | 1 | 6,052 (~26.9 Hz) |
| R06 | 44→0 (45) | 179→44 (136), repeated 44, then 44→2 | 0 | 48 | 1 | 5,995 (~26.3 Hz) |

Positive finding for time: the same object handle `1c0e07f0` appears in all six
rounds and carries the `1837466c` millisecond key at ~27 Hz as well as the
`1f07efc9` seconds key at 1 Hz. The global `1837466c` record is only the 1 Hz
summary. A ~27 Hz within-phase time axis is therefore present in the lossless
dump. The 1 Hz clock should be treated as a label source and phase boundary
detector, not the finest time base.

The gameplay clock run lies inside two frames in most rounds (R02 spans three:
130–132). The run starts and ends mid-frame, so the existing byte-region split
is not frame-aligned. That is expected for a flat dump; do not infer frame
timing from byte offsets.

## Candidate scalar and handle audit

Gameplay parsing found 388–505 object handles per round. The dominant sequences
are clocks, countdowns and normalized 0–1 ramps, not world coordinates:

- `1837466c` on `1c0e07f0`: 27 Hz millisecond tick, median step 35 ms.
- `1f07efc9` on `1c0e07f0`: 1 Hz seconds clock.
- `400ac829` / `77ca96de`: integer countdowns.
- `e9a37feb`, `5c8373d3`, `c84cf4b5`, `55d0e554`: smooth ramps with
  `range ≈ 1`, typically increasing/decreasing; consistent with timers or
  animations, not map coordinates.
- No 12- or 16-byte float vector and no verified set of three co-moving scalar
  components was identified by this scan in the gameplay dump. This is negative
  evidence for the dump, not an absence claim.

Handle join:

- The player DissectIDs are `0xf0075bXX` (e.g. `275b07f0`). Gameplay object
  handles are mostly `0xf00706XX`, `0xf0070eXX`, etc.
- `d65b07f0` appears as one `0x23`-prefixed record in four rounds (two in R05),
  and `fb5b07f0` as one record in R06. Each has **≤2 records**, all under the
  same key `4acd2d46`, and no repeated update series, so they are metadata/ID
  occurrences, not a usable player track.
- This refines the earlier "0–2 hits" observation: the hits are isolated and
  not per-tick. It does not establish that no join exists; the baseline entity
  graph has not been decoded.

## Historical experiments proposed after this audit

These were the priorities at the time. See [recording coverage](../RECORDING_COVERAGE.md) for the current decoder and the [Custom Match checklist](../CUSTOM_MATCH_CAPTURE.md) for the active capture request.

1. **Control capture, then re-run the audit.** Highest priority. Use the
   checklist below. A candidate must pass stationary, walk, stairs, drone and
   death/spectator controls before it is promoted. Publish failures.
2. **Audit the excluded container prefix and section directory.** The dump
   omits 448–586 KB of header and the 60-byte section block. Decode whether
   those contain section types, timestamps or transforms before making any
   "positions are absent" statement.
3. **Use the 27 Hz tick clock as the time base.** Build within-phase time from
   `1c0e07f0` + `1837466c`, with the 1 Hz seconds and the 44→0 post-plant
   countdown as labels. Validate against control video anchors.
4. **Decode the baseline handle/owner graph.** Map `0x23` handles to player
   records via the baseline (`33d83d4f23`, `22 07 94 9b dc`, owner/entity
   blocks). Test whether `0xf00706XX`/`0xf0070eXX` handles are world entities
   and which one belongs to each operator.
5. **Tick-indexed compact-number scan.** Re-rank candidate sequences at tick
   rate rather than byte order; require three co-moving components; test Q15 /
   int16 and delta encodings. Reject normalized unit-range ramps as timers.
6. **Second build/map.** Repeat the container audit on another build/replay to
   see whether the descriptor layout and tick handle are stable before
   generalising.

## Historical control-capture checklist

This is the operator-side capture protocol. It is not something this audit
performs. Keep the original `.rec`, the same-match video and player notes under
ignored `out/`.

**Before the match**

- [ ] Record match folder name, map, site, build/code version, exact player
      names, and the round file names.
- [ ] Keep the original `.rec`; do not edit, recompress or rename it.
- [ ] Record a screen capture that includes the HUD clock and recognizable
      landmarks. Add tactical-observer footage if available.
- [ ] Hash the `.rec` and video files.

**Round 1: movement and floor change**

- [ ] Stand at a landmark, no gadgets, hold still for at least five seconds in
      the action phase. Note HUD clock and video timestamp.
- [ ] Walk a short straight path to a second landmark, hold still for at least
      five seconds. Note both endpoints, clock and video time.
- [ ] Walk up a known staircase, hold at the landing for at least five seconds.
      Note floor before/after, clock and video time.
- [ ] If a second operator is available: first operator stands still while the
      second walks, then swap roles.

**Round 2: not-your-operator**

- [ ] Operator holds still at a landmark. Move a drone away and stop it; keep
      the operator still. Note operator and drone positions, clock, video time.
- [ ] Exit drone view, walk a short distance, stand still again.
- [ ] Record one death and the transition to a different player's spectator
      view. Note both player names and the clock.

**Every segment**

- [ ] At least two distinctive events are visible so the clock can be anchored.
- [ ] Note: round, phase, HUD clock, video timestamp, player, action
      (still/walk/stairs/drone/death/spectator), landmark or floor.

**After capture: accept/reject**

- [ ] Run `python research/native_audit.py --match <control match> --rec-dir <dir>`.
- [ ] Stationary control: a position candidate must not move (beyond a stated
      tolerance). If it moves, reject it.
- [ ] Walk control: the candidate must change smoothly in the direction of
      travel and stop at the endpoints.
- [ ] Stair control: the floor/`z` indicator must change. A horizontal-only
      candidate fails.
- [ ] Drone control: the drone handle may move while the operator stays still.
      If the candidate follows the drone, reject it as operator position.
- [ ] Death/spectator control: tracks must not join. If the candidate switches
      identity at death, reject it.
- [ ] Capture a no-movement negative control so timer ramps and noise can be
      separated from position.
- [ ] Record which candidate failed which control; stop promoting a candidate
      after it fails a control.

## Files

- `research/native_audit.py` — runnable independent audit (container parse,
  frame validation, dump comparison, clock coverage, candidate/handle scan).
- `out/native_audit.json` — generated per-round evidence (Git-ignored).
- `docs/CUSTOM_MATCH_CAPTURE.md` — original control-capture protocol.
- `docs/research/FINDINGS.md` — prior dump-only position scan; this audit refines its
  scope (payload completeness, container loss, isolated handle hits).
