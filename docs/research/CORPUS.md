# Saved replay library audit

Run `python research/corpus_audit.py '<MatchReplay root>' --probe` from the project. The report goes to `out/corpus_audit.json` by default; it contains player-specific information and stays local. The raw probe decompresses each round into a temporary file and discards the dump after scanning.

## Sample findings

- Decoded all 56 rounds from 10 match folders. All were `Y11S4_Alpha05` (`10050079`): broader map and situation coverage, not cross-build validation. Three map keys were unknown to the current parser. Two rounds had fewer than ten decoded players.
- Starting and ending scores provided an unambiguous one-point change for every round. Eleven rounds had ambiguous winner flags. The parser attributed all 12 `DefuserPlantComplete` events to defenders; retain objective presence as decoded evidence, but do not credit players with those plants.
- The overtime counter is redundant for display numbering on this build. The zero-based `roundNumber` already advances through overtime; adding both counters previously labeled some files R09 and R11 instead of R08 and R09.
- The recorder's original tail-vector pattern appeared in 35 of 56 rounds. Its raw `1.0f | roster ID` signature appeared in zero intervals between the first post-header clock signature and the final clock signature. This is a byte-pattern check, not a proof that all native position encodings are absent. It strengthens the case against turning those tail candidates into player routes.

## Product implications

- Use score deltas for match statistics and phase-independent event IDs for bookmarks. Track missing roster and site coverage separately from metrics.
- Display attack and defense separately with denominators. A good briefing can link an opening death to a comparable opening pick or survived round without assuming the cause was aim, intel, or positioning.
- Hold back player-attributed plant statistics on this build. Add map aliases only when corroborated and keep the original decoder ID available for calibration.
- Use varied saved rounds for regression and performance checks; use the independent controlled capture to validate the native operator, drone, floor, and POV hypotheses.
