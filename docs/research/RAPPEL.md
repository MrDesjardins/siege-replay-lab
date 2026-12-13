# Rappel and vertical-descent pose

The replay decodes position and heading but no rappel, rope, or inverted-pawn flag. This page records the only rappel evidence we have: one saved Kafe death where the recorded motion is a slow vertical descent against geometry. The 3D surfaces label that motion **Rappelling (inferred)**. They do not claim the body was upside down.

## Observation

Saved match `c25e0ad46ef73e60` (Kafe), round 2, player `noSleep_rb6`, eliminated at `t = 124.182 s` (headshot credited to `jay4900`, victim z 8.8). The victim track from 118.3 to 123.3 s holds:

| t (s) | x | y | z |
| --- | --- | --- | --- |
| 118.3 | 7.60 | ~7.18 | 12.40 |
| ~120.8 | 7.60 | ~7.18 | 11.43 |
| 123.3 | 7.60 | ~7.18 | 11.56 |

The shipped Kafe registration (`research/map3d/kafe.json`, fitted from the saved five-round match
`Match-2026-12-12_19-44-09-72232`) puts 3F at `zBase` 8.9 m with band 7.9-12.1 m and the roof at
`zBase` 12.7 m with band 12.1-14.11 m. Those bands come from the native z histogram in
`research/map3d/build_map3d.py`, not from this death. The body sits about 2.5-3.5 m above the 3F base,
moves under 0.3 m/s horizontally, and drops about 0.97 m. That is a descent, not a walk or a standing
pose.

Source: saved replay plus the Team Recap 3D stage; no independently labeled footage.

## Rule

`ui/src/roundRecap/rappel.ts` classifies a run from recorded samples only. A run qualifies when all of these hold:

- it lasts at least 1.5 s with no sample-to-sample gap over 1.5 s;
- horizontal speed stays at or below 0.3 m/s;
- and either z is at least 1.8 m above the floor base, or the run changes z by at least 0.5 m;
- when wall/footprint geometry is supplied, the run's midpoint is within 1.0 m of a wall edge.
- the round roster does not identify the player as Defense, and the midpoint is not within 0.4 m vertically of a mined tread at its x/y position.

The floor base comes from the registered map floor (`zBase`) when available, else the replay band's `zMin`. The label may follow the run by up to one decoding gap (1.5 s), which covers this death at 124.182 s after the last sample at 123.3 s. The synthetic unit fixture mirrors these numbers and includes negative cases: walking up stairs (horizontal speed), standing still on a floor (neither height nor vertical travel), and a descent far from any wall when geometry exists.

### Chalet stair control (2026-12-13)

On build `10050079`, saved match `301e7c0da5a7d3d1` R6 places defender `joecho4a` at about z = -1.16 m at 158.44 s on the [mined basement stair](MAP3D.md#2026-12-13--stair-flights-mined-from-saved-climbs). The 11 rounded 5 Hz samples used in the regression show a pause followed by movement down the stairs. The rounded pause is too short to trigger the old rule by itself. Extending it by one cache interval and withholding wall evidence shows that the old motion rule would accept a pause there, and that known Defense and a matching tread each independently suppress the cue. Unknown side alone does not suppress it. The Kafe attacker descent remains a positive automated control. Neither case establishes the in-game rope state from independent footage.

## What it does and does not establish

- Establishes: the recorded body was near-stationary horizontally, high above the floor base, and moved vertically for several seconds. A rappel is the best available explanation.
- Does not establish: a rope, a rappel animation, an inverted/upside-down orientation, or what the player saw. Those bytes are not decoded. Do not draw the body inverted or claim a verified pose.
- The 3D body stays upright at the recorded position with a rope cue and the **Rappelling (inferred)** label; the reel HUD and the Team Recap stage both name it as inferred.
