# Position-record research — six decompressed rounds

Match: `out/Match-2026-12-01_19-28-07-25504` (Y11S4_Alpha05, code 10050079),
rounds R01–R06. All work is offline on the saved `raw/*.bin` files plus
`match.json` / `probe.json`.

Reproduce:

```powershell
python research/scan_positions.py
```

Reads the decompressed replay files without modifying them and writes a local,
Git-ignored `research/scan_output.json`. It does not decode a route.

## Result in one line

**No verified time-indexed operator position stream was found.** The
`<x,y,z,1.0,playerID>` records are real, but they occur in the pre-round
baseline and the post-round tail, not in the 1 Hz clock-indexed gameplay
stream. They must not be connected into a route.

## Verified: the round splits into three different regions

The clock field is `1f 07 ef c9 04 <uint32 seconds>` (`0x1f` + key
`07efc9`, 4-byte payload). Each round has one isolated header hit (seconds 0),
then a dense run of real updates. This is the clock-indexed region identified by these signatures:

- prep phase: seconds `44,43,…,0`
- action phase: seconds `179,178,…,0`

A second field in the same packet, `22 18 37 46 6c 04 <uint32 ms>`
(key `1837466c`), tracks the same clock in milliseconds (`44839` at the start,
`~2000` near the end). It is non-increasing in all six rounds. This validates
that the region follows the live round clock. The scan does not establish the clock or ordering of every other region.

| Round | baseline bytes | gameplay bytes | tail bytes | gameplay sec-clocks | gameplay ms-clocks |
|---|---|---|---|---|---|
| R01 | 52,007,994 | 644,678 | 6,312,166 | 170 | 168 |
| R02 | 62,805,241 | 722,197 | 6,784,899 | 216 | 214 |
| R03 | 51,502,938 | 654,870 | 6,437,226 | 179 | 177 |
| R04 | 78,015,898 | 744,264 | 80,506 | 226 | 224 |
| R05 | 75,887,455 | 760,966 | 85,620 | 226 | 224 |
| R06 | 64,685,669 | 711,938 | 61,974 | 229 | 227 |

The 51–78 MB baseline is an initial world/entity dump (entropy ≈3.5,
hundreds of thousands of float transforms, the ten `22 07 94 9b dc` player
records). The 0.6–0.8 MB gameplay region is a 1 Hz property-delta stream.
The tail is an end-of-round/summary blob (80 KB in R04–R06, 6–7 MB in R01–R03).

## Verified: actor keys and where they occur

Actor table from `match.json` (8-byte Ubisoft `id`) and the ten
`33 d8 3d 4f 23` records in the baseline (4-byte in-replay `DissectID`, all in
the `0xf0075bXX` namespace).

- 8-byte player IDs: ~530–2070 hits each in the baseline, **0 in gameplay**;
  the few gameplay hits are player-metadata records (a profile/name block near
  round end), not per-tick updates. R06 has one such metadata record.
- 4-byte `DissectID`: exactly 2 hits per player in the baseline, **0–2 hits in
  the whole gameplay stream**, 0 in the tail. Too sparse to be a per-tick key.
- The `1b <4-byte handle>` blocks in gameplay use handles in the same
  `0xf0075bXX` space, but they are not the ten player actor IDs (top handles are
  `3c5b07f0`, `3b5b07f0`, …, `d75b07f0`; no player `DissectID` is a frequent
  gameplay handle).

## Verified: the probe's tail-vector pattern

Pattern P1 = `<3 × float32> <1.0f> <u64 playerID>`.

| Round | P1 in baseline | P1 in gameplay | P1 in tail |
|---|---|---|---|
| R01 | 1 | **0** | 4 |
| R02 | 0 | **0** | 21 |
| R03 | 0 | **0** | 10 |
| R04 | 0 | **0** | 37 |
| R05 | 0 | **0** | 6 |
| R06 | 1 | **0** | 8 |

Tail P1 is not a uniform snapshot either: R02 has 1–4 records for eight players;
R04 is dominated by three players (16, 12 and 7 records), with 0 for several
others. That is consistent with per-entity or
kill-cam/end-of-round transforms, not a round-wide per-second track.

Also verified: **zero** `<3 × float32><1.0f>` records in the gameplay region of
all six rounds, even though the raw bytes `00 00 80 3f` do occur there 32–43
times. In gameplay those `1.0f` values are scalar property payloads such as
`22 08 bf 9d fb 04 00 00 80 3f`, not the fourth component of a position vector.

## Verified: property schema in the gameplay stream

Walking the `0x22` (global) and `0x23 <handle> <4 zero bytes> (per-object)`
property records in the gameplay region gives payload lengths dominated by
1, 4 and 8 bytes, e.g. R01 `0x22` = {4: 2814, 1: 2292, 8: 375, 5: 189, 0: 84},
`0x23` = {4: 17904, 1: 2104, 8: 230}. Length-12/16 blobs exist but decode to a
plausible float triple 0–1 times per round (incidental integer bytes), not to
map positions. The float32 values that do occur in gameplay are normalised
0–1 ramps (e.g. key `5c8373d3` and `55d0e554`) that reset, consistent with
timers/interpolation, not world coordinates.

## Unverified / hypotheses (do not use as facts)

1. The `<x,y,z,1.0,playerID>` records look like an entity transform with an
   owner ID (a spawn/end-of-round transform), but entity type, axes and whether
   the position is the operator or an owned gadget are unconfirmed.
2. The baseline almost certainly contains the world transforms needed to build
   an entity-handle → player map, but the handle/owner join was not decoded.
3. Gameplay positions may exist in a compact encoding we did not identify
   (e.g. quantised int16/int32 components split across separate scalar keys).
   The schema scan shows no float32 vector; it does not rule out integers.

## Historical follow-up proposed at the time

This scan predates the native snapshot tracks. See [recording coverage](../RECORDING_COVERAGE.md) for what now decodes and the [Custom Match checklist](../CUSTOM_MATCH_CAPTURE.md) for the current independent controls.

Follow the control design already in `docs/archive/MOVEMENT.md`: a stationary player through
two clock seconds, a known walk and floor change, and a gadget/drone placed away
from the player. Run `research/scan_positions.py` on the controls first. If a
candidate series exists, it must show zero displacement during the pause, match
the horizontal walk and floor change, and not follow the gadget. Until such a
control passes, there is no operator track to review.

## Files

- `research/scan_positions.py` — region split, actor table, P1/P2/P3 counts,
  clock and millisecond controls, gameplay property-schema histogram.
- `research/scan_output.json` — full per-round/per-region/per-actor output.
