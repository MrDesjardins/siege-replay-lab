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
| villa | fitted | 2 | 2 | sheets | 30.95 | FLAG: crossings |

Unresolved map labels (not audited):

- `Match-2026-12-12_18-50-35-72232`: `None`
- `Match-2026-12-12_19-00-07-72232`: `None`

## Per match

| Map | Match | Fitted on | Samples | Steps | Crossings/1000 | Prep inside | Spawn outside | Band coverage |
|---|---|---|---:|---:|---:|---:|---:|---:|
| villa | Match-2026-12-12_21-37-47-72232 | yes | 24386 | 21191 | 27.04 | 0.9992 | 1.0000 | 1.0000 |
| villa | Match-2026-12-15_20-12-50-15556 | yes | 16547 | 14345 | 34.86 | 0.9846 | 1.0000 | 1.0000 |

## Flags

- **villa** `Match-2026-12-12_21-37-47-72232` crossings: 27.04 > 25.0 crossings/1000
- **villa** `Match-2026-12-15_20-12-50-15556` crossings: 34.86 > 25.0 crossings/1000

## Candidate comparison

FAIL
- Match-2026-12-15_20-12-50-15556: crossings rose by more than 0.5/1000
- Match-2026-12-15_20-12-50-15556: prep containment fell by more than 0.002
- mean crossings did not fall on the comparable cohort
- candidate fit inputs do not match the audited replay revisions
- baseline fit inputs do not match the audited replay revisions
- baseline needs the same measured training-only holdout
- current replay cache coverage is unverified or incomplete
