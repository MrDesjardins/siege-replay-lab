# R6 Siege X `.rec` (dissect) — verified format notes (Y11S4, code 10050079)

The original format was verified by hand on the 6 rounds of
`C:\Program Files (x86)\Ubisoft\Ubisoft Game Launcher\games\Tom Clancy's Rainbow Six Siege X\MatchReplay\Match-2026-12-01_19-28-07-25504\*-R0N.rec`.
Prototype probes live in `research/*.py` (read them: they are working reference code).
Python with `zstandard` is available as plain `python` (3.12). Read the `.rec` files read-only; never write into the game folder.

## 1. Container
- File starts with ASCII `dissect` + a plain header of key/value strings (players, map id, version...).
  `tools/r6d.exe <match folder> -o out.json` already decodes the header + kill feed; its output for this match is
  `data/r6dissect_match.json` (rounds[], each with players[{id(u64), username, teamIndex, operator{name,id}}], teams, site, matchFeedback[]).
  Use it for names/operators/teams/sites/kill-feed semantics.
- Body = many zstd frames (magic `28 B5 2F FD`); each preceded by a small chunk header containing ASCII `200VRPMC`.
  Decompress every frame in file order and concatenate -> the "stream" (~60–80 MB per round).
  `zstandard.ZstdDecompressor().decompressobj().decompress(bytes_from_magic_to_next_magic)` works per frame, except that
  the magic can occur by chance inside compressed data. A frame not at its end at the next magic takes the following bytes too,
  unless that magic has `200VRPMC` 16 bytes before it (every real frame did in 50 files of build 10079330).

## 2. Two regions in the stream
A. **Snapshot region** (first ~85–90% of the stream): a chain of **frames**.
   - Frame header (little endian): `u32 tick, u32 size, u32 zero(=0), u16 recordCount`; next frame starts at `frame_offset + 12 + size`.
   - First frame: search backwards ≤300 bytes from the first occurrence of `60 73 85 FE` for an offset where
     `zero==0`, `tick<50`, `14<size<200000`, and the next header also has zero==0 and tick>=this tick. Then chain until zero!=0.
   - R01: 4966 frames, ticks 1..36948. Tick deltas are mostly 8 (≈ 27 snapshots/s).
   - Records inside frames: `u32 handle, u32 zero, u32 len, payload[len]`; payload starts with hash `60 73 85 FE` then a 2-byte type.
     (~94% of records chain back-to-back; just regex-scan each frame for `60 73 85 FE` and read the 12 bytes before it.)
B. **Event region** (after the frames): property-tagged events: clock packets, kill feed, scoreboard, etc.

## 3. Entities, poses, identity
- Discover pawn handles from recurring `b803`, `b001`, `b801` records (≈1.1–1.3 KB). Other layouts below are interpreted only on these known handles.
- Offsets below are relative to the first byte **after** the hash and two-byte type. Fields are little endian.
  - `b803`, `b003`, `b807`, `bc03`: XYZ float32 at bytes 0–11 (metres), body quaternion `(qx,qy,qz,qw)` at bytes 16–31. In `b001` and `b801` the XYZ prefix is the same, but there is no body quaternion there.
  - `b802`, `b002`: body quaternion at bytes 0–15, **no XYZ prefix**. For all body rotations, require `qx=qy=0` (either sign of zero) and `|hypot(qz,qw)−1|≤0.01`, then `heading = 2*atan2(qz,qw) + pi/2`.
  - Some `b801` and `38xx` pawn records omit body rotation but carry a tagged view quaternion. Locate the last byte sequence `01 A5 F3 B2 A5 01 00 00 00` in the record. At tag+13 the first mask byte must have bit `0x02` set. At tag+17 read four float32 values `(x,y,z,w)` with norm within 0.01 of one. Yaw is `atan2(2*(w*z+x*y), 1−2*(y*y+z*z)) + pi/2`. A valid body quaternion wins for yaw when both fields are present.
  - **View pitch**, full rate on game code `10050079` only: require the full mask at tag+13 to be `02 00 00 00`, including when the same pawn/tick also has a body yaw. Normalize the tagged quaternion and rotate the local **+Y** axis: `fx = 2*(x*y − w*z)`, `fy = 1 − 2*(x*x + z*z)`, `fz = 2*(y*z + w*x)`. Pitch is `atan2(fz, hypot(fx, fy))` in degrees, positive up. Other masks can carry additional fields and lack independent verification for absolute pitch; do not treat them as zero, compose deltas, or hold a previously observed rotation.
  - `3006` occurs on pawn handles but has neither verified root position nor verified yaw. Its leading float groups include unit quaternions that do not match facing. `b001` did not yield a reliable heading either. An all-byte float32/unit-pair sweep found no stable `b001` field (best fixed quaternion offset: 23 of 715 samples within 5°). Float32/float16 degrees, radians, turns and unit pairs, packed 8/10/12/14/16-bit scalar angles, and two index layouts of the 32-bit smallest-three representation at all bit alignments yielded no reliable `b001` match on 132 paired observations. `3006` furnished only 17 tightly bracketed samples for that packed sweep; this is insufficient to rule out other encodings.
- Yaw evidence (Coastline, Bank and Nighthaven Labs, rounds 1 and 2 each, 60 round/pawn tracks): use the same pawn's two `b803` samples spanning less than 100 ms, interpolate by shortest arc, and compare the held-out record. At 5° tolerance: `b801` tagged 1,148/1,161 (median 0.09°), `b802` body 115/124 (0.22°), `b003` body 153/154 (0.06°), `bc03` body 10/11 (0.54°), `b807` body 3/3 (0.06°), `b002` body 2/2 (2.46°), `3806`/`3808` tagged 9/9 (≤0.19° median each). The tagged quaternion in the first rounds of the same matches also matched **same-tick** `b803` body yaw within 5° on 24,691/24,925 records using the unextended mask `02 00 00 00`.
- Corpus kill-facing check (16 matches, 620 feed kills): closest observed yaw within 150 ms of the **feed time**, no yaw extrapolation. `b803` only: 423/513 candidates within 5° (median 1.67°); expanded decoder: 477/584 (1.63°). When the nearest yaw came from a newly decoded record type: 108/128 (1.30°). Feed times can lag the shot; kills not facing their victim are retained.
- Pitch evidence (`python -m research.native.pitch_probe`, all 16 matches): 72 kills had a geometric elevation difference of at least 8°. With `--exact-mask`, 55 had a tagged sample within ±150 ms, and 49 had +Y yaw within 10° of the target bearing (24 target above, 25 below). Median absolute elevation residual was **2.65°** using +Y pitch, vs **19.66°** assuming level and **36.61°** for inverted +Y pitch. The broader mask probe found 61 +Y candidates with a **2.65°** residual vs **15.73°** level and **29.30°** inverted; +X had **16.16°** vs **16.12°** level on its own 60 eligible candidates. These checks establish the axis and sign, not exact eye height or shot-angle calibration.
- Full-rate track rows are `[t, x, y, z, yawDeg|null, yawRecordType|null, observedPosition, pitchDeg|null]`. In the combined time series, rotation-only ticks interpolate XYZ inside the observed position span; `observedPosition` is false on those rows. Both rotations come from actual records. Missing rotations stay null. The aim engine uses observed position ticks to anchor deaths and keeps the 150 ms yaw-gap limit for timing metrics.
- **Identity**: in any `60 73 85 FE` record with len>=200 whose type is one of b803/b001/b801/fc1f/3c06/bc02,
  the **last 8 bytes of the payload are the player's u64 id** (= `players[].id` in r6dissect json). Gives 9/10 players per round;
  assign the remaining pawn handle to the remaining player by elimination, and cross-check with death time (below).
  r6dissect's `players[].id` is wrong for some players. Each player's block before the first snapshot holds the right one
  as `22 ee d4 45 c8 08` + u64, after the profile id. Skopos's shells (`dc03`, `d803`, `d801`, `dc01`) and Iana's hologram
  need their own rules; see [validation failures](VALIDATION_FAILURES.md).
- **Death record (build 10079330):** a pawn writes `9801` (a Skopos shell `cc01`) from the time its player dies. Its
  position is the corpse, at most 0.96 m from the pawn's last recorded pose in 321 deaths.
- Other entities with owner ids (same last-8-bytes rule) exist, e.g. extra handles owned by the Twitch player in R02 (likely drones).
  Records of type `e0 03` / `c0 01` are small moving entities (likely drones/gadgets) with xyz at the same offset and yaw at f6,f7.
- Sentinel position `(0,0,-100)` = parked/inactive entity. Ignore |coord|>1000 or NaN.

## 4. Time
- Clock packets live in the event region: pattern `1F 07 EF C9 04` followed by u32 = displayed seconds.
  Sequence: prep countdown 45->0, then action countdown 180->0 (after a plant the displayed timer becomes the defuse timer).
- **Tick anchor**: for each clock packet at offset o, find the last occurrence q of `B6 F4 74 A3 04` before o; if `o-q==64`,
  `u32 at q+21` is the snapshot tick at that moment. ~90–170 anchors per round, monotonic; ≈220 ticks per second (p10–p90 190–232).
- Event tick: any event-region offset -> tick by linear interpolation between neighbouring anchors (by stream offset).
- Use a per-round linear fit tick->elapsed seconds over prep+action anchors (before any plant) to put everything on one
  continuous "elapsed seconds since prep start" axis; also emit the in-game clock string (prep m:ss / action m:ss).

## 5. Events
- Kill feed packets: `59 34 E5 8B 04` in the event region; the following ~120 bytes contain `"`-terminated ASCII names
  (killer then victim). Some packets are locate/plant/other events; join with r6dissect `matchFeedback` (same order, same names)
  to get type/headshot. Event tick = interpolated tick of the packet offset.
- Verified: victim pawn tracks stop within ~0.1–0.8 s after the victim's kill tick (R01: 6/7 within 0.5 s).
- Known r6dissect defects on this version (surface them, do not silently "fix"): plant attributed to the wrong player,
  map id 436375283234 unknown (bomb sites match Coastline), one operator id 444310693746 unknown, `won` flags unreliable
  (use running team score: R1 enemy 1-0, R2 1-1, R3 us 2-1, R4 2-2, R5 enemy 3-2, R6 enemy 4-2), assists always 0.

## 6. Acceptance checks for any extractor
1. 10 pawn tracks per round, each mapped to a unique username.
2. Every victim's track ends (or stops moving) within 2 s after their kill tick. A track that stopped earlier (a still
   player writes nothing) passes only if the pawn's death record is within 2 s of the kill and 1 m of that last position.
3. Killer–victim distance at kill time < 45 m for all kills; killer heading within 30° of the bearing to victim for ≥80% of kills where yaw is valid.
4. z values cluster into floor bands; defenders start inside the building, attackers outside.
