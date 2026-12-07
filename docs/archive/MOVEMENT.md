> **Historical:** superseded by [the current status](../STATUS.md).

# Movement findings — first Coastline replay

Source: one six-round sample, replay code `10050079` (`Y11S4_Alpha05`). The map name is inferred from its bomb sites.

## What the raw scan found

- The short handle from the roster record appears only **2–4 times per round** for the recording player. It does not give us a steady stream of position samples in its literal form.
- Near the ends of all six decompressed rounds, there are records matching `three plausible float32 values | float32 1.0 | little-endian roster ID`. The filter checks the last eighth of each file and does not assume a record type. It found **22 matches for the recording player**, including **16 in round 4** and at least one in every round.
- For example, the round 1 match at byte offset `58964190` has values approximately `(30.82, 38.36, 7.86)`. The 16 round 4 hits occur in a dense region covering about 2.3 KB. In all six rounds the candidates came after the last recognized countdown marker in file order. That does not tell us when the game state in those records occurred.

The floats could encode actor or object coordinates, including positions of gadgets or other entities associated with a player's ID. The byte order alone does not establish entity type, chronological order, or map axes. These values should not be connected into a route or used to infer rotations.

The [follow-up scan](../research/FINDINGS.md) separated the baseline, clocked gameplay, and trailing data. The candidate pattern was absent from the clocked gameplay region in all six rounds. This rules out that specific pattern as a live position stream on the sample build; it leaves compact encodings and other record types open.

The [independent container audit](../research/native_audit.md) reconstructed the existing dumps byte-for-byte from all 850 compressed frames. The dumps omit the surrounding container descriptors and prefix, so those remain research inputs. The audit also identified a separate approximately 27 Hz millisecond clock across all six rounds. This is a candidate for more precise timing within a phase after validation, not evidence that positions are encoded at that rate.

## Next experiment: a controlled replay

1. Record a custom match on the same build, with a stationary reference player if possible. From a recognizable spawn landmark, stand still through two distinct clock seconds, walk between two landmarks on the same floor, pause, then go up a floor. Do not deploy any gadgets in this pass. Note the clocks and landmarks or record your POV.
2. In another round, stay at one landmark while sending a drone or placing a gadget elsewhere. The player and gadget should move independently so we can tell which one a candidate field tracks.
3. Run `review.py --probe` on both. Compare candidate record counts, adjacent tags, and byte layout against the controls. If the tail records only represent snapshots, use their neighboring IDs as leads for locating update records in the gameplay stream.
4. Validate across both recordings: no displacement during both pauses, matching horizontal movement and floor change, no false tracking of the gadget or another player, and timing that matches the recorded clock. Only then use the series for routes, time in areas, and teammate spacing.
