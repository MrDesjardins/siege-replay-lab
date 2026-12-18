# Finding gadget use in saved rounds

## Implementation plan · 2026-12-16

Goal: let a viewer locate a possible deployment or throw in time and space across registered maps. An operator pick gives an opportunity. A roster-linked position gives an observation. The gadget name, owner, outcome and duration each need separate evidence.

1. **Inventory every file.** Enumerate the [league root](PUBLIC_REPLAYS.md#where-the-league-files-live) and the player's game directory separately. Exclude the known parser crash before invocation, hash for duplicate files, record failures, and count by source, map ID, build and recording folder. Keep artifacts in ignored `out/`. Do not assume a complete roster, match or clock. Use parser operator names from the same round, never carry a selection across rounds. Flag conflicts with initial role labels, repicks, unknowns and duplicate IDs.
2. **Read the object history.** Walk declared frame envelopes including alternate tags, group within one round by handle, and inspect the initial off-map object record, subtype bytes, first positioned roster reference, motion, follow-ups and terminal tags. Check fixed offsets against unique nonzero roster IDs. Test shifted offsets as accidental-match controls. Reject sentinel positions, conflicting references and malformed lengths. Keep raw ticks. Derive seconds on the replay time base only with usable anchors. Do not convert feed labels into placement times.
3. **Measure associations before naming anything.** Tabulate every observed operator against each layout and subtype. Count distinct rounds with the operator present, with a matching object, with the signature but the operator absent, and with another linked operator. Separate build and map strata, never treat repeated packets as independent trials. Discover on league files, check the same patterns on local matches and report exceptions. Inspect near misses and compare similar devices. A single-operator pattern may still be a secondary gadget. Shared codes need controls even if one operator dominates. Missing records are unknown use.
4. **Locate the event.** Compare the linked point to recent player samples where available. For static objects compare with repeated scene coordinates on the same map, including the Villa 1F window. For moving objects inspect the first and later positions separately. A thrown object can be held, intercepted or picked up. Report the record time, never backdate it to the first inventory placeholder. Check whether terminal tags also occur for unrelated objects. Keep placement, endpoint, detonation and kill as distinct hypotheses.
5. **Display evidence conservatively.** Pass only supported, observed candidate points to the ordinary replay activity layer, with a short labelled highlight and [dim placement history](REPLAY_SCENES.md#reading-activity). Use the same XYZ and floor projection across maps. Avoid connecting sparse points, assigning unobserved lifetimes, filling gaps or changing existing drone, manual mark and coaching behavior. Rebuild affected caches. Unsupported builds and old payloads should work with zero new marks.
6. **Validate and extend.** Run synthetic envelope, ambiguity, controls, timing, rendering and cache tests, then replay saved cases. Report per-build coverage and limitations here. Before promoting any unqualified label, independently annotate use and non-use on held-out matches, measure wrong-type and missed-event counts by build and map, and check time/XYZ error against footage. Recheck on every new build.

## Experiments and acceptance criteria

| Family | Positive evidence to seek | Matched negative or confounder |
| --- | --- | --- |
| Claymore and other placements | Linked static point, repeated deployments by one attacker, terminal tag near a labelled event | Same operator with another secondary, pickup, shield, fixed interaction point, ordinary death |
| Ace S.E.L.M.A. | Ace-linked throw, wall endpoint and subsequent records | Ace's secondary throws, other hard breach, failed attachment and interception |
| Kapkan EDD and other traps | Repeated defender-linked placements at different heights near openings | Barricading, nearby defenders, untriggered traps, removal after owner's death |
| Wamai Mag-NET | Wamai-linked throw and later separate activity near a thrown projectile | Jäger, missed interception, destruction, unused disk |
| Flash, smoke, frags and impact | Shared subtype across operators, observed flight and independently timed effect | Same operator with alternative loadout, cook/cancel, catch, bounce, smoke from another source |
| Fire, gas and area effects | Compare operators such as Capitão, Tachanka, Goyo and Smoke with a separate labelled start/end | Unused canister, premature destruction and overlapping effects. A source point cannot establish radius, sight, damage or duration. |
| Other operators | Retain every operator in the opportunity table, including zero hits. Inspect new layouts and repeated multi-object groups. | Unknown operators, role changes, drones, passive abilities and teammate actions |

For each new rule retain the build, layout, exact discriminator, eligible denominator, conflicting cases and a reproducible negative test. Reconsider if a matched control produces the same signature or the decoded position conflicts with the labelled action. Keep uncertain hypotheses in the research report. [Capture protocol](../CUSTOM_MATCH_CAPTURE.md#4-entity-and-world-state-controls-wanted-2026-12-14).

## Saved-file findings · 2026-12-16

**Note (2026-12-17):** the counts below predate the header-role override. See [Header role against parser operator](#header-role-against-parser-operator-2026-12-17) for the updated activity totals and the type, ownership and lifecycle probes.

[Probe](../../research/native/gadget_probe.py) and [candidate rules](../../research/native/gadget_evidence.py). The scan read 795 league and 150 local files, all distinct by SHA-256, across 15 map IDs. Twelve files from source 8539 were excluded before parsing. All 945 parsed. Five rosters had nine entries and one had twelve. There were 78 operator labels, including two unresolved numeric labels. A negative roster check can miss a repick or missing player.

- **Layout.** On 9598646, 9625601, 9714772, 9769907 and 9785623, the short throw field ends in `02 | id64`. On 9867974, 9879602, 9883691, 9901603, 9918362, 9950954, 10050079 and 10079330 the longer form ends in `0e | id64 | four bytes | 01`. Omitting the short form initially missed early throws. Static examples have `02` at offset 38 followed by the little-endian roster ID. Check position at offset 6 in the same record. The preceding inventory record at (0, 0, −100) carries a two-byte discriminator. Keep record types **and lengths** with it. A bare code can recur in unrelated layouts.
- **Control.** 22,389 of 23,350 candidate fields matched a unique nonzero roster ID, compared with 24 matches one byte earlier. The shifted offset is a diagnostic only. The detector skips unknown, repeated and conflicting references and never assigns the nearest operator. The exploratory scan includes layouts outside the display rules.
- **Repicks.** Across the 945 files, 2,206 roster entries had different normalized header role and parser operator labels. These can reflect operator swaps and naming differences. The Ace layout appeared on 184 objects with an unambiguous roster link, including 39 rounds with no parser Ace. Removing conflicting entries left 115 links, all to Ace. Keep that exclusion even when it loses true events. The absence of a second label provides no independent check.
- **Spatial control.** The 20 hypotheses below cover 7,166 objects in 896 files before clock gating. Of 5,734 with a direct pawn link and a recorded pose in the preceding 0.5 s, 5,731 were within 3 m. With at least one other recent player, the linked pawn was closer than all alternatives in 5,700 of 5,717 comparisons (distances rounded to cm). This tests the roster link. It cannot distinguish equipment types or prove effective use. Static and thrown fields can both appear near the user.
- **Time.** Show only the roster-linked XYZ at its fitted elapsed time, between first and last anchors with both prep and action phases. A two-second highlight is a reading aid. For example, Villa R1 has Ace observations at 89.49, 92.03 and 106.27 s. The first handle already has movement at 70.44 s and another tag at 89.53 s. No single timestamp establishes the release, attachment, breach or removal. A terminal `63 73 85 fe` also occurs on unrelated handles. The app leaves drone persistence alone.

### Cross-check by family

Each file counts once per hypothesis in the two middle columns. Object counts include multiple uses per file. These are exploratory associations on the same data used to select patterns. The league and local columns show replication across sources. Neither is a blind validation set. For shared equipment the display accepts only operator and layout pairings observed without a role conflict in this scan. Other combinations remain available in the probe's signature tables. This deliberately misses some valid loadouts.

| Candidate | League files | Local files | Objects |
| --- | ---: | ---: | ---: |
| Claymore | 41 | 31 | 118 |
| Kapkan EDD | 4 | 27 | 152 |
| Goyo Volcán | 268 | 10 | 986 |
| Mute jammer | 262 | 37 | 745 |
| Bandit battery | 54 | 34 | 283 |
| Jäger ADS | 63 | 13 | 194 |
| Ace SELMA | 41 | 23 | 115 |
| Wamai Mag-NET | 134 | 30 | 596 |
| Azami Kiba | 161 | 29 | 497 |
| Thorn Razorbloom | 194 | 36 | 551 |
| Ela Grzmot | 96 | 33 | 239 |
| Lesion Gu | 12 | 25 | 114 |
| Kaid Electroclaw | 46 | 22 | 126 |
| Fenrir mine | 67 | 18 | 219 |
| Melusi Banshee | 85 | 24 | 409 |
| Smoke gas | 222 | 14 | 484 |
| Fragmentation | 146 | 45 | 343 |
| Flash | 122 | 36 | 247 |
| Smoke grenade | 85 | 25 | 165 |
| Nitro | 338 | 69 | 583 |

**Independent absence check.** Count a placeholder, exact subtype and lengths, positioned reference and build-specific suffix before looking up the roster ID or filtering roles. Each handle counts once per layout per file, even if the reference cannot be resolved. Compare those files with every parser roster, including files with no displayed candidates.

| Layout | Handles | Files with layout and pick / all with pick | Files with layout and no pick / all without pick |
| --- | ---: | ---: | ---: |
| Kapkan `c01f.46.d300` | 157 | 32 / 32 | 0 / 913 |
| Wamai `e01f.66.8400` | 601 | 165 / 235 | 0 / 710 |
| Goyo `c01f.46.e600` | 986 | 278 / 280 | 0 / 665 |
| Ace `e01f.84.1702` | 208 | 84 / 315 | 42 / 630 |

Clearing pending placeholders at terminal and creation tags prevented a synthetic cross-lifetime match. An unsupported flagged creation or terminal tag blocks playback joins on that handle and clears its pending placeholder. All 945 files retained the same layout counts on rescan. The Ace exception includes three more files without a pick than the unique-link sample. Keep ambiguous links out of playback. A pick alone never generates a marker. The high frequency of `e01f.50.cf00` across defenders makes it a poor discriminator. Omit it. Also omit shared `7400` with unexpected attacker links and the old `c003.47` throw variant with ambiguous timing.

**Names remain hypotheses.** Compare the observed cohorts with Ubisoft's published loadouts. [Ace](https://www.ubisoft.com/en-us/game/rainbow-six/siege/game-info/operators/ace) and [Hibana](https://www.ubisoft.com/en-us/game/rainbow-six/siege/game-info/operators/hibana) share two candidate codes. The single-position `cc00` matches the [Villa report](ENTITY_WORLD_STATE.md#a-still-deployable-one-labelled-claymore-death). The throw-like `6500` also appears on [Thermite](https://www.ubisoft.com/en-us/game/rainbow-six/siege/game-info/operators/thermite), who shares `6600` with [Blitz](https://www.ubisoft.com/en-us/game/rainbow-six/siege/game-info/operators/blitz). This suggests stun and smoke respectively. Compare `6400` with [Deimos](https://www.ubisoft.com/en-us/game/rainbow-six/siege/game-info/operators/deimos). [Goyo](https://www.ubisoft.com/en-us/game/rainbow-six/siege/game-info/operators/goyo) and [Smoke](https://www.ubisoft.com/en-us/game/rainbow-six/siege/game-info/operators/smoke) show source candidates for fire and gas. These pages give possible equipment, with no assurance for older patches. Only the replay supplies the points. No footage checked, no automatic smoke cloud, flash blindness, fire spread, gas volume, kill credit or lifetime.

## Header role against parser operator (2026-12-17)

The parser operator and the header role differ often on attacker slots. An earlier scan found the header role named the layout's operator far more often than the parser operator on differing links, including 69 of 69 differing exclusive-layout links and 179 of 179 differing claymore-layout links (87 of 179 parser) against a recalled loadout list (not fetched or build-checked; [`gadget_loadouts.json`](../../research/native/gadget_loadouts.json)). Those associations are consistency, not accuracy, and they are not uniform across builds or layouts.

`native_tracks/25` gates header-role substitutions per build and layout with an independently enumerated calibration in `gadget_evidence.HEADER_ROLE_CALIBRATION` (counts only, no names or paths). The table was enumerated from 945 unique saved rounds (795 public league + 150 local, 0 errors): for placeholder hits where the normalised parser operator and header role differ, each build/layout entry records differing links, role-only expected matches and parser-only expected matches against the layout's required operator or observed cohort. A substitution is allowed only when the entry has at least 5 differing links and the header role uniquely matches more often than the parser operator; 50 of 62 entries qualify across five layouts (`c01f.46.cc00`, `c01f.45.6400`, `c01f.45.6500`, `c01f.45.6600` and Ace `e01f.84.1702`). Every other build/layout pair, including all uncalibrated exclusive layouts and low-coverage entries, keeps the conservative parser rule: a differing role is a conflict with no marker and a missing parser operator is not filled.

Equivalent spellings are canonicalised without a basis. Missing parser labels remain unresolved. The calibration compares two observed labels. An allowed differing role is resolved to its canonical operator and marked `basis: "header role"`; an allowed differing role that no rule knows yields no operator. The UI shows `*` on those list rows with an explanatory title, and `typical_setups` retains `basis` and joins side with the same parser/header-role namespace. Before excluding missing parser labels, a marker scan with the gate on the 945 unique files has 5,739 points in 640 files (4,532 in 525 of 795 public files; 1,207 in 115 of 150 local files); 711 points carry `basis: "header role"` (660 public, 51 local). The public aggregate counts 552 usable-clock rounds after `ge.usable_fit` and the extended Custom exclusion. The earlier unconditional 5,715-point/733-basis counts are superseded. No footage check and no accuracy claim; an annotated capture could contradict the calibrated role override.

## Gadget type, ownership and lifecycle probes (2026-12-17)

These probes are research only and do not change playback. Outputs stay in ignored `out/gadgets/` JSONL/JSON; the repository keeps the scripts and the synthetic tests in [`test_gadget_probes.py`](../../test_gadget_probes.py). All read existing saved rounds only.

### Type (`setup_scan` + `gadget_kinds`)

The 940-file scan (795 league + 145 local after SHA dedupe, 0 errors) found 43,081 inventory-adjacent handles, 42,323 with the inventory placeholder and 22,239 linked placeholder handles; 11,816 moving or stationary tracks (10+ samples), of which 588 were stationary (range < 1.5 m), 18 had a descriptor owner and 3 an owned track within 1.5 m of a pawn. The single-role leads in `newLayouts` remain hypotheses: the largest were `c01f.46.ce00` (701 league files, 1,994 links, top header role smoke at 29.8%), `e01f.50.cf00` (672 files, 6,919 links, azami at 10.5%), `c01f.45.7400` (378 files, 536 links, goyo at 30.8%) and `f01f.68.c900` (312 files, 388 links, denari at 22.9%); 28 unlisted layouts had at least one league link. They are not named or added to display rules. Static devices still do not resolve through the moving-drone rule, and every label remains a hypothesis.

### Ownership (`ownership_probe`)

The 945-file probe (795 league + 150 local; 0 errors) compared four candidate owner signals on 43,274 objects with an inventory placeholder and a positioned record: roster link inside the positioned record, nearest recent pawn pose (within 0.5 s and 3 m), descriptor vote and handle order. Unique links existed on 22,362 objects; a recent near pawn on 31,072 (unique within 1 m of the runner-up on 30,302). Where both unique link and near existed, they agreed on 19,106 of 19,314 (98.9%; league 16,527/16,679, local 2,579/2,635); when near was unique, 18,724 of 18,891 (99.1%; league 16,209/16,330, local 2,515/2,561). A descriptor vote existed on 748 objects and never co-occurred with a unique link in this sample; where both near and vote existed they agreed on 741 of 743. Handle order agreed with unique link on only 2,872 of 22,316 (12.9%; league 2,456/18,912, local 416/3,404) and is not an ownership signal. Agreement is consistency between signals, not proof of ownership: none is checked against footage.

### Lifecycle (`drone_destroy_probe` and terminal tags)

Terminal tags are common and are not a destruction record. In the 945-file drone probe (6,855 moving, descriptor-owned `e003`/`c001` tracks), 4,173 had a terminal tag and 2,682 did not; every tag came at or after the last recorded position (0 before), 4,166 of 4,173 before the last second of the round (7 at the end), and the median tag-to-last-position gap was 2.28 s. Tagged tracks were near an enemy pawn (<= 5 m) at their last position in 2,324 cases versus 631 untagged; only 228 tagged tracks had the recording player on the opposing side, all in the 150 local files, and 87 of those had a recorded shot within 2.5 s before the tag. The 795 league recordings had the recorder on the drone's side, so enemy-shot evidence is missing there. 6,237 tracks had records after their last position. That fits removal, destruction, pickup, stationary tails or handle cleanup; no capture says which, and the UI continues to hold a likely drone at its last position.

Terminal tags also occur on inventory handles beyond moving drone tracks. In the 795-file league scan, 20,101 of 36,860 placeholder handles (54.5%) had a terminal tag, all after their first position. These lifecycle counts are ungated by usable clock, operator/header-role resolution or display eligibility: they count layout-matched placeholder hits in the scan, not only points that reach playback. On those hits, 2,514 placement observations had a terminal tag in 1,032 cases (41.1%; Claymore 23/234, Jammer 191/647, Volcan 566/956, ADS 64/160, Banshee 130/320, Battery 51/178, EDD 7/19), and 4,313 throw observations in 3,611 (83.7%; Frag 667/669, Flash 449/450, Smoke 356/356, Nitro 469/485, Kiba 410/413, SELMA 135/136). Of 4,643 tagged layout-matched hits, 4,626 ended before the last second of the round (17 at the round end). This does not establish removal or destruction for placements or throws, and the dim placement history and drone hold stay unchanged. Terminal tags on unrelated handles were already observed in the 2026-12-16 scan.

## Typical setups heat view

The public-league heat view pools these tentative observations by map, site, side, floor and phase with build scope and coverage. See [Typical setups](TYPICAL_SETUPS.md). It reads only public league rounds, never local matches, and keeps the same identity and lifecycle limits.

## Playback and map checks

**After the calibrated header-role gate (2026-12-17):** the league-only scan has 4,532 points in 525 of 795 files and the local scan 1,207 in 115 of 150 files (5,739 total in 640 of 945 unique files, 711 with `basis: "header role"`); the per-map table below predates the override and is kept for the 2026-12-16 record.

**Icon check, 2026-12-17.** The [icon set](../../ui/src/lib/gadgetIcons.ts) covers all 20 current labels. Seven types associated with `c003` or `e003` placement records retain a dim history marker. The 13 throw types use only the bright interval. Applying the UI model to the 945-file scan yielded 2,034 placement observations and 2,994 throws. Checked before, at and two seconds after each observation and on rewind using a synthetic long playback window. In the Villa window case both Hibana points appear dim at 138.597 s elapsed. This history does not interpret terminal tags, owner death or destruction.

The final scan passed **5,028 points in 625 files** through the playback checks (3,872 in 510 league files and 1,156 in 115 local files). All 13 builds contributed points. The first 40-ticks/s minimum excluded entire league recordings. Six sampled build-9625601 files ran near 29.4 ticks/s with phase median errors of 0.01–0.02 s. Use 20–600 ticks/s and strictly increasing ticks in phase order. Require two distinct decreasing countdown readings per phase before any reset. Bound the median absolute error at 3 s for both these readings and each complete phase assigned by the native fit. Retaining the latter check excluded 12 points on one build-9950954 Kafe file with a 3.2 s action median. No extrapolation outside the anchor span. Stop action support at a timer reset, including a rising action countdown. After that, require two adjacent readings in the same phase, a descending timer in 0 to 45 s and a fitted interval within 3 s of the countdown difference. Keep only points between those readings. This removed 17 previously timed points in 12 files and retained 41 with local support after resets. A contradictory synthetic 45 to 44 countdown spanning 90 fitted seconds now yields no mark between those anchors. This is a screen for coarse playback estimates. It cannot guarantee the error of a particular point. The 320 files with no points can include unused equipment, unrecognized records, conflicts and rejected timing.

Applied `map3d.floor_for_z`, each published `floor_matrix` and `world_to_pixel` to the timed XYZ. Of 5,028 points, 4,999 had a registered band and projected within the 1600 × 900 sheet. Stadium Alpha uses an approximate fit. The [29 exceptions](../KNOWN_ISSUES.md#gadget-points-outside-the-published-plan-2026-12-16) retain their XYZ. Sheet containment cannot validate a room, throw endpoint, floor choice at stairs or an operator's view.

| Map | Files with timed points / scanned | Points | Inside sheet |
| --- | ---: | ---: | ---: |
| Bank | 51 / 70 | 356 | 356 |
| Border | 45 / 75 | 255 | 255 |
| Chalet | 78 / 134 | 611 | 611 |
| Clubhouse | 66 / 110 | 675 | 656 |
| Coastline | 20 / 24 | 181 | 181 |
| Consulate | 24 / 34 | 199 | 199 |
| Fortress | 45 / 77 | 278 | 278 |
| Kafe | 77 / 109 | 675 | 673 |
| Kanal | 3 / 5 | 37 | 37 |
| Lair | 85 / 113 | 820 | 817 |
| Nighthaven | 48 / 88 | 290 | 290 |
| Oregon | 12 / 16 | 105 | 100 |
| Outback | 15 / 20 | 128 | 128 |
| Stadium Alpha | 3 / 5 | 32 | 32 |
| Villa | 53 / 65 | 386 | 386 |

On 2026-12-17 the playback check took the file with the most timed points on each map (first file on ties). The 15 samples had 263 points. Both native rates and cache reloads matched the probe, and all points fell within their round durations. The UI activity model passed floor selection, centering, rewind and expiry checks. The centering test used a synthetic viewport outside the player footprint. The viewer keeps extra duration precision if rounding down would hide the last observation. A synthetic test covers a final frame at 0.245 s. [Review 6](../reviews/review-6.md#verification-and-reproduction) subsequently checked native playback in Edge on Villa R1 only. Rendering across all 15 maps remains unchecked.

For the Villa window case, round 1, `native_tracks.build_payload` at both rates and a cached read produced 19 observations and four moving tracks. The two Hibana markers project to 1F near (930, 394) and (928, 520) in sheet pixels. No map-specific offsets were used. Maps outside these 15 lack saved-file coverage here.

**Kapkan follow-up.** Coastline trap case, round 6, build 10050079. The patched parser and `process_round` report Kapkan's death at 1:19 (144.344 s elapsed) and a posthumous kill at 0:34 (191.286 s). Five `d300` points link to Kapkan. The one observed at 60.417 s has a `63` tag at 191.021 s, 0.265 s before the kill. Its position is 2.94 m from the victim's death pose. The other four have earlier tags or none. This is a useful second timing example after Villa, with no independent cause or trigger label. The viewer keeps the observation at 60.417 s.

## Reproduce locally

Use Python 3.12 with the project requirements for the scan. On Python 3.10.21 the probe can run separately with `zstandard==0.25.0`. The project's `0.26.0` pin requires Python 3.11 or newer. On 3.10.21 the 17 focused tests passed, chunked SHA-256 identified the same 945 inputs and Villa R1 decoded at both rates with the same 19 observations.

From the repo root after [rebuilding the parser](../../README.md#rebuild-the-parser), omit `--local` for the public collection alone. The original scan used the patched copy at `--parser out/parser-fix/r6d.exe`.

```powershell
python -m research.native.gadget_probe --parser ./r6d.exe --jobs 9 --local "C:\Program Files (x86)\Ubisoft\Ubisoft Game Launcher\games\Tom Clancy's Rainbow Six Siege X\MatchReplay"
python -m research.native.gadget_probe --summarize
python -m unittest test_gadget_evidence
```

The second command rebuilds tables from the existing scan. Each scan begins with a `gadget-audit/1` header and the expected number of unique files. The probe writes a temporary file and replaces the previous scan only after all expected rows arrive. Empty, truncated or older scans require a fresh scan without `--summarize`. Parse failures remain explicit rows and cause a nonzero exit even when all inputs were attempted. A simulated interruption preserved the prior scan. Rebuilding the summary from the final 945 rows gave the same SHA-256 as the original summary. Rescan after changing record parsing. Ignored `out/gadget-audit/rounds.jsonl` keeps recording group ordinals, operators, slots, ticks, estimates and points. `summary.json` groups by source/build/map and includes the two source totals and overall totals. In `layouts`, use `rounds − present[O]` to count files with an exact candidate layout and no operator O before ID, role or time checks. In `signatures`, the `other:` prefix separates records without the inventory placeholder and `@8` or `@13` distinguishes throw suffixes. For operator O and signature S use `picked[O]` as the opportunity count, S's `linked[O]` for files with a matching reference after the role check, and S's `rounds − present[O]` for files showing S when O was absent. Missing keys mean zero. Use `hypotheses` for distinct files across multiple accepted layouts. `conflicts` counts objects excluded by role mismatch. Always inspect failures, unsupported clocks and roster gaps before interpreting zeroes.

The 2026-12-17 type, ownership and lifecycle probes read the same saved rounds. `setup_scan` records terminal handle ends and `roundEnd`; scans made before that fix have null handle ends. Each probe writes a schema and expected-row header; the summarizers require a complete header and retain explicit error rows in their counts. In the ownership probe, a handle with only unmatched references is reported as `rawRef` with no link, not as several (`many`) links.

```powershell
python -m research.native.setup_scan --parser out/gadgets/r6d.exe --league C:/code/siege-replay-lab/out/public-replays/MatchReplay --local "<game MatchReplay folder>" --jobs 10 --out out/gadgets/scan3.jsonl
python -m research.native.gadget_kinds out/gadgets/scan3.jsonl
python -m research.native.ownership_probe --parser out/gadgets/r6d.exe --league C:/code/siege-replay-lab/out/public-replays/MatchReplay --local "<game MatchReplay folder>" --jobs 6 --out out/gadgets/ownership.jsonl
python -m research.native.ownership_probe --summarize out/gadgets/ownership.jsonl
python -m research.native.drone_destroy_probe --parser out/gadgets/r6d.exe --league C:/code/siege-replay-lab/out/public-replays/MatchReplay --local "<game MatchReplay folder>" --jobs 6 --out out/gadgets/drone-end.jsonl
python -m research.native.drone_destroy_probe --summarize out/gadgets/drone-end.jsonl
python -m unittest test_gadget_probes
```

The probe outputs contain counts and points only, no paths or names; keep them in ignored `out/gadgets/`. `gadget_loadouts.json` is a recalled list, not a fetched or build-checked source. The [typical setups heat view](TYPICAL_SETUPS.md) reads a separate public-only cache built with `python typical_setups.py build`.
