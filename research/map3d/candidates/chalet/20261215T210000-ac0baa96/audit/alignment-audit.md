# Map3D alignment audit

Generated 2026-12-16 against the selected geometry artifacts. Method and gates: [Map3D](../../docs/research/MAP3D.md#alignment-audit-2026-12-13).

Cache `out\map3d\audit-tracks`: 30 readable files across 11 maps.
- `Match-2026-12-06_19-51-24-55884-R01.rec`: extractor failed: Round 1: extended Custom Match countdown is not calibrated for native playback.
- `Match-2026-12-12_15-09-38-73672-R03.rec`: parser failed: exit 2; panic: runtime error: index out of range [-1]
- `Match-2026-12-12_18-50-35-72232-R01.rec`: parser failed: exit 2; panic: runtime error: index out of range [-1]
- `Match-2026-12-12_19-00-07-72232-R01.rec`: parser failed: exit 2; panic: runtime error: index out of range [-1]

Replay inventory: 30 folders, 134 files; 0 cache-only matches.

## Verdict per map

| Map | Status | Matches | Fitted on | Footprints | Mean crossings/1000 | Verdict |
|---|---|---:|---:|---|---:|---|
| chalet | fitted | 4 | 4 | sheets | 8.84 | FLAG: inside |

Unresolved map labels (not audited):

- `Match-2026-12-12_18-50-35-72232`: `None`
- `Match-2026-12-12_19-00-07-72232`: `None`

## Per match

| Map | Match | Fitted on | Samples | Steps | Crossings/1000 | Prep inside | Spawn outside | Band coverage |
|---|---|---|---:|---:|---:|---:|---:|---:|
| chalet | Match-2026-12-12_20-09-36-72232 | yes | 27130 | 22218 | 8.01 | 0.9044 | 1.0000 | 1.0000 |
| chalet | Match-2026-12-15_19-49-11-15556 | yes | 21251 | 18286 | 9.02 | 0.9904 | 1.0000 | 1.0000 |
| chalet | Match-2026-12-15_21-03-17-15556 | yes | 19532 | 16801 | 8.75 | 0.9475 | 1.0000 | 1.0000 |
| chalet | Match-2026-12-15_21-26-48-15556 | no | 27701 | 23694 | 9.58 | 0.8796 | 1.0000 | 1.0000 |

## Flags

- **chalet** `Match-2026-12-15_21-26-48-15556` inside: 0.8796 < 0.9

## Candidate comparison

FAIL
- candidate fit inputs do not match the audited replay revisions
- baseline fit inputs do not match the audited replay revisions
- baseline needs the same measured training-only holdout
- current replay cache coverage is unverified or incomplete
