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
| border | fitted | 1 | 1 | sheets | 24.22 | OK |

Unresolved map labels (not audited):

- `Match-2026-12-12_18-50-35-72232`: `None`
- `Match-2026-12-12_19-00-07-72232`: `None`

## Per match

| Map | Match | Fitted on | Samples | Steps | Crossings/1000 | Prep inside | Spawn outside | Band coverage |
|---|---|---|---:|---:|---:|---:|---:|---:|
| border | Match-2026-12-15_20-33-20-15556 | yes | 27886 | 24068 | 24.22 | 0.9439 | 1.0000 | 1.0000 |

## Flags

- No threshold violations measured; see verdicts for evidence coverage.

## Candidate comparison

FAIL
- Match-2026-12-15_20-33-20-15556: incomplete evidence
- mean crossings did not fall on the comparable cohort
- at least one previously banded floor lost its band
- candidate fit inputs do not match the audited replay revisions
- current replay cache coverage is unverified or incomplete
