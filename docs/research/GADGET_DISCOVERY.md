# Finding gadget use in saved rounds

## Goyo icon lookup (2026-12-19)

The viewer uses the exact label `Volcán?` for the flame icon. In the saved Clubhouse R3 match `f38a8bd2bfc59ec2` on build 10079330, all four Goyo candidates in each of the 5 Hz and full-rate `native_tracks/35` caches had a double-encoded accent. The extractor now emits the expected label. Cache reads repair only that specific spelling for Goyo in memory, preserving the source files, times, positions and Aim import keys. A synthetic placement and cache-hit test checks both paths. This correction identifies the icon and supplies no evidence of ignition.

## Implementation plan · 2026-12-16

Goal: let a viewer locate a possible deployment or throw in time and space across registered maps. An operator pick gives an opportunity. A roster-linked position gives an observation. The gadget name, owner, outcome and duration each need separate evidence.

1. **Inventory every file.** Enumerate the [league root](PUBLIC_REPLAYS.md#where-the-league-files-live) and the player's game directory separately. Exclude the known parser crash before invocation, hash for duplicate files, record failures, and count by source, map ID, build and recording folder. Keep artifacts in ignored `out/`. Do not assume a complete roster, match or clock. Use parser operator names from the same round, never carry a selection across rounds. Flag conflicts with initial role labels, repicks, unknowns and duplicate IDs.
2. **Read the object history.** Walk declared frame envelopes including alternate tags, group within one round by handle, and inspect the initial off-map object record, subtype bytes, first positioned roster reference, motion, follow-ups and terminal tags. Check fixed offsets against unique nonzero roster IDs. Test shifted offsets as accidental-match controls. Reject sentinel positions, conflicting references and malformed lengths. Keep raw ticks. Derive seconds on the replay time base only with usable anchors. Do not convert feed labels into placement times.
3. **Measure associations before naming anything.** Tabulate every observed operator against each layout and subtype. Count distinct rounds with the operator present, with a matching object, with the signature but the operator absent, and with another linked operator. Separate build and map strata, never treat repeated packets as independent trials. Discover on league files, check the same patterns on local matches and report exceptions. Inspect near misses and compare similar devices. A single-operator pattern may still be a secondary gadget. Shared codes need controls even if one operator dominates. Missing records are unknown use.
4. **Locate the event.** Compare the linked point to recent player samples where available. For static objects compare with repeated scene coordinates on the same map, including the Villa 1F window. For moving objects inspect the first and later positions separately. A thrown object can be held, intercepted or picked up. Report the record time, never backdate it to the first inventory placeholder. Check whether terminal tags also occur for unrelated objects. Keep placement, endpoint, detonation and kill as distinct hypotheses.
5. **Display evidence conservatively.** Pass only supported, observed candidate points to the ordinary replay activity layer, with a short labelled highlight and [dim observation history](REPLAY_SCENES.md#reading-activity). Use the same XYZ and floor projection across maps. Avoid connecting sparse points, assigning unobserved lifetimes, filling gaps or changing existing drone, manual mark and coaching behavior. Rebuild affected caches. Unsupported builds and old payloads should work with zero new marks.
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

`native_tracks/36` gates header-role substitutions per build and layout with an independently enumerated calibration in `gadget_evidence.HEADER_ROLE_CALIBRATION` (counts only, no names or paths). The table was enumerated from 945 unique saved rounds (795 public league + 150 local, 0 errors): for placeholder hits where the normalised parser operator and header role differ, each build/layout entry records differing links, role-only expected matches and parser-only expected matches against the layout's required operator or observed cohort. Candidate links exclude the shared placeholder roster id `6366317606386794496`, the same exclusion as breach ownership. A substitution is allowed only when the entry has at least 5 differing links and the header role uniquely matches more often than the parser operator; 50 of 62 entries qualify across five layouts (`c01f.46.cc00`, `c01f.45.6400`, `c01f.45.6500`, `c01f.45.6600` and Ace `e01f.84.1702`). The floor and majority test can qualify narrow splits (for example 5 differing links with 3 role-only and 2 parser-only matches) and measures cohort consistency, not per-round correctness. Every other build/layout pair, including all uncalibrated exclusive layouts and low-coverage entries, keeps the conservative parser rule: a differing role is a conflict with no marker and a missing parser operator is not filled.

The calibration takes effect on all 13 supported builds, not on every layout of each build. The four shared layouts qualify on most builds, and Ace `e01f.84.1702` qualifies only on 9785623, 9883691, 9901603, 9918362 and 9950954. Build 10079330 is covered by its own enumerated counts on the four shared layouts (6400, 6500, 6600 and cc00) but not on Ace (one differing link, below the floor); the same is true on 10050079.

Equivalent spellings are canonicalised without a basis. Missing parser labels remain unresolved. The calibration compares two observed labels. An allowed differing role is resolved to its canonical operator and marked `basis: "header role"`; an allowed differing role that no rule knows yields no operator. Everywhere the operator is named (Activity, the 3D index and picker, map labels and setup review), the UI shows `*` with an explanatory title and the Activity hint explains it. Setup review keeps a header-role placement even when no parser slot carries that label, and owner-dependent early-opening inference skips header-role observations because the roster keeps parser labels and carries no reliable round-local player reference. Before excluding missing parser labels, a marker scan with the gate on the 945 unique files has 5,739 points in 640 files (4,532 in 525 of 795 public files; 1,207 in 115 of 150 local files); 711 points carry `basis: "header role"` (660 public, 51 local). The earlier unconditional 5,715-point/733-basis counts are superseded. No footage check and no accuracy claim; an annotated capture could contradict the calibrated role override.

## Gadget type, ownership and lifecycle probes (2026-12-17)

These probes are research only and do not change playback. Outputs stay in ignored `out/gadgets/` JSONL/JSON; the repository keeps the scripts and the synthetic tests in [`test_gadget_probes.py`](../../test_gadget_probes.py). All read existing saved rounds only.

### Type (`setup_scan` + `gadget_kinds`)

The 940-file scan (795 league + 145 local after SHA dedupe, 0 errors) found 43,081 inventory-adjacent handles, 42,323 with the inventory placeholder and 22,239 linked placeholder handles; 11,816 moving or stationary tracks (10+ samples), of which 588 were stationary (range < 1.5 m), 18 had a descriptor owner and 3 an owned track within 1.5 m of a pawn. The single-role leads in `newLayouts` remain hypotheses: the largest were `c01f.46.ce00` (701 league files, 1,994 links, top header role smoke at 29.8%), `e01f.50.cf00` (672 files, 6,919 links, azami at 10.5%), `c01f.45.7400` (378 files, 536 links, goyo at 30.8%) and `f01f.68.c900` (312 files, 388 links, denari at 22.9%); 28 unlisted layouts had at least one league link. They are not named or added to display rules. Static devices still do not resolve through the moving-drone rule, and every label remains a hypothesis.

### Ownership (`ownership_probe`)

The 945-file probe (795 league + 150 local; 0 errors) compared four candidate owner signals on 43,274 non-pawn objects that had an initial `c01f`/`e01f`/`f01f` record of at least 45 bytes (the inventory layout, without checking its origin position) and a valid `c003`/`e003`/`c007`/`e007` position (collected independently, so not necessarily after the initial record): a roster id inside the positioned record (which may be absent, unmatched or conflicting), nearest recent pawn pose (within 0.5 s and 3 m), descriptor vote and handle order. Unique links existed on 22,362 objects; a recent near pawn on 31,072 (unique within 1 m of the runner-up on 30,302). Where both unique link and near existed, they agreed on 19,106 of 19,314 (98.9%; league 16,527/16,679, local 2,579/2,635); when near was unique, 18,724 of 18,891 (99.1%; league 16,209/16,330, local 2,515/2,561). A descriptor vote existed on 748 objects and never co-occurred with a unique link in this sample; where both near and vote existed they agreed on 741 of 743. Handle order agreed with unique link on only 2,872 of 22,316 (12.9%; league 2,456/18,912, local 416/3,404) and is not an ownership signal. Agreement is consistency between signals, not proof of ownership: none is checked against footage.

### Lifecycle (`drone_destroy_probe` and terminal tags)

Terminal tags are common and are not a destruction record. In the 945-file drone probe (6,855 moving, descriptor-owned `e003`/`c001` tracks), 4,173 had a terminal tag and 2,682 did not; every tag came at or after the last recorded position (0 before), 4,166 of 4,173 before the last second of the round (7 at the end), and the median tag-to-last-position gap was 2.28 s. Tagged tracks were near an enemy pawn (<= 5 m) at their last position in 2,324 cases versus 631 untagged; only 228 tagged tracks had the recording player on the opposing side, all in the 150 local files, and 87 of those had a recorded shot within 2.5 s before the tag. The 795 league recordings had the recorder on the drone's side, so enemy-shot evidence is missing there. 6,237 tracks had records after their last position. That fits removal, destruction, pickup, stationary tails or handle cleanup; no capture says which, and the UI continues to hold a likely drone at its last position.

Terminal tags also occur on inventory handles beyond moving drone tracks. In the 795-file league scan, 20,101 of 36,860 placeholder handles (54.5%) had a terminal tag, all after their first position. These lifecycle counts are ungated by usable clock, operator/header-role resolution or display eligibility: they count layout-matched placeholder hits in the scan, not only points that reach playback. On those hits, 2,514 placement observations had a terminal tag in 1,032 cases (41.1%; Claymore 23/234, Jammer 191/647, Volcan 566/956, ADS 64/160, Banshee 130/320, Battery 51/178, EDD 7/19), and 4,313 throw observations in 3,611 (83.7%; Frag 667/669, Flash 449/450, Smoke 356/356, Nitro 469/485, Kiba 410/413, SELMA 135/136). Of 4,643 tagged layout-matched hits, 4,626 ended before the last second of the round (17 at the round end). This does not establish removal or destruction for placements or throws, and the dim placement history and drone hold stay unchanged. Terminal tags on unrelated handles were already observed in the 2026-12-16 scan.

## Playback and map checks

**After the calibrated header-role gate (2026-12-17):** the league-only scan has 4,532 points in 525 of 795 files and the local scan 1,207 in 115 of 150 files (5,739 total in 640 of 945 unique files, 711 with `basis: "header role"`); the per-map table below predates the override and is kept for the 2026-12-16 record.

**Icon check, 2026-12-17 (updated 2026-12-19).** The [icon set](../../ui/src/lib/gadgetIcons.ts) covers all 20 current labels. Every observation now retains a dim dashed history marker after the two-second highlight (2,034 placement observations and 2,994 throws in the 945-file scan). For a throw the marker stays at the recorded observation point, which can be the thrower's hand; it is not a landing and claims no effect, trigger or duration. Checked before, at and two seconds after each observation and on rewind using a synthetic long playback window. In the Villa window case both Hibana points appear dim at 138.597 s elapsed. This history does not interpret terminal tags, owner death or destruction.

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

## Breach lifecycle check · 2026-12-19

**Question.** In Clubhouse R1, does the replay show where Ace's SELMA struck the wall, the Bandit batteries it faced, and the Thatcher EMP the player remembers?

**Source and method.** Local match `Match-2026-12-17_18-52-29-56024` (build 10079330). The cross-check used every local round with Ace, Bandit, Kaid or Thatcher on the roster: 62 rounds, of which 48 had a usable clock fit. The first pass used an exploratory version of [breach_lifecycle.py](../../research/native/breach_lifecycle.py). For each object handle it followed the initial inventory layout, then every decoded position, the terminal tag and the linked roster owner. The probe now calls the shipped `gadget_evidence.breach_objects` and applies the same world-position and lifetime rules. Wall distances use the published `research/map3d/<slug>.json` walls on the matching floor band. Ignored output is in `out/breach-life/rounds.jsonl`. Times are fitted elapsed seconds.

**Clubhouse R1 (one round, observed records).**

| Elapsed s | Record | Position (x, y, z) |
| --- | --- | --- |
| 4.75, 11.56 | VelocityIQ (Bandit) `e01f.50.cf00` | (−50.90, 82.45, 4.30), (−50.90, 80.35, 4.30), on the 2F wall at x = −50.82 |
| 71.53 → 75.28 | noSleep_rb6 (Ace) SELMA handle `f002a6ef` | flies from (−44.70, 80.90) and stops at (−50.91, 82.48, 4.98) |
| 73.53 → 75.76 | noSleep_rb6 (Ace) SELMA handle `f002a68c` | stops at (−50.69, 80.18, 5.01), 6 cm from the later walk-through lane |
| 73.87, 76.51 | VelocityIQ battery `c01f.46.d100` | (−51.34, 81.53, 4.30), (−51.35, 80.42, 4.30), about 0.5 m behind the wall; both terminal tags at 78.92 |
| 73.90–78.57 | unlinked `e01f.93.1802` | (−50.90, 82.48, 5.51); no successor |
| 75.09–78.64, then 78.63–81.62 | unlinked `e01f.93.1802` | (−50.69, 80.18, z 5.54, then 5.01) |
| 89.44 | VelocityIQ battery | (−51.35, 82.66, 4.30); no terminal tag in the round |
| 110.74 → 122.03 | unlinked SELMA handle | stops at (−50.69, 80.48); stages at z 5.21 (113.87–117.57) and 4.68 (117.55–121.02) |

opschop (Thatcher) stayed on 1F near (−49, 63–70) from 69 to 80 s, about 14 m from the batteries and one floor below. His only linked objects there are the shared `cc00` layout ("Claymore?") at his own position at 69.13 and 76.68 s. No object with a positioned initial layout appeared within 40 m of the wall between 74 and 80 s, other than those listed.

**Across rounds.** First measured with the probe on 48 local rounds with a usable clock. That probe had the two pitfalls described under *Implemented* below. The figures here are recomputed from the rebuilt `native_tracks/33` 5 Hz payloads: 18 local matches, 98 rounds, 79 with `breachObjects`.
- **`e01f.93.1802` behaves like SELMA charge stages.** All 54 objects sit within 0.6 m of a SELMA resting point, in rounds with an Ace-layout handle. One of those is a Consulate round where the parser names the owner Thermite. 23 stages end on the tick the next stage starts at the same spot, and the next one is lower every time (about 0.53 m). This fits sequential detonations working down a wall. It does not establish damage, hole size or when the hole became passable. A stage without a successor may have detonated or been destroyed.
- **SELMA resting points meet the fitted walls.** Of 33 SELMA objects on fitted maps, 23 rest within 0.35 m of a published wall: 21 breakable and 2 solid. Of all 35, 31 have a charge record end at their resting point.
- **`e01f.50.cf00` fits the reinforcement hypothesis but is unconfirmed.** Of 610 objects, 487 are first seen in prep. All linked owners are defenders. Linked counts per team and round are mostly 4–10 (range 1–17). The median distance to a published wall is 0.18 m (90th percentile 2.31 m, n = 533 on fitted maps), and 346 are within 0.35 m. Barricades or other deployables could share the layout.
- **Shared battery terminal tags are not EMP evidence.** Two batteries or Electroclaws ended on the same tick in six rounds. Five of those had neither Thatcher nor Ace.
- **No EMP layout was found.** In the 9 local rounds with Thatcher, the only Thatcher-linked layouts are shared equipment (`cc00`, `6400`, `6500`, `6600`, one `e01f.64.7b00`). The 945-file audit likewise linked only `cc00` to Thatcher three or more times. The EMP may use an unlinked, unpositioned or unrecognised record. The replay therefore neither confirms nor rules out the EMP. The player infers the EMP from the three batteries and the SELMA landing, without having seen it. That inference stays a separate, user-supplied hypothesis. The player also raised Zofia shooting the batteries from 1F. She was about 56 m away at ground level, with no recorded shot positions between 70 and 80 s.

**What this changes.** The [action-timed breach](../WALL_STATE_RESEARCH.md#action-timed-breach-estimates-2026-12-19) start of 74.175517 s was the SELMA object's throw observation. The handle reached the wall at about 75.1 s, and the first stage in that lane ended at 78.64 s.

**Implemented (`native_tracks/33`).** `gadget_evidence.breach_objects` now emits these lifecycles in the native cache as `breachObjects` ([API](../AIM_API.md)), and the breach detector starts the cut at 78.64 s. Building the cache showed two pitfalls that the probe above shared:
- On reinforcement and SELMA handles, other record kinds (`2001`, `4004`, `c006`, `a008`) carry local or unrelated values up to 760 m from the referenced position. Positions now come only from `c003`, `e003`, `c007`, `e007`, `c001` and `8003`. This dropped two spurious Clubhouse R1 reinforcement points.
- A creation tag can reuse a handle after positions. It now starts a new lifetime rather than voiding the handle, which recovered the reinforcement at (−50.90, 80.35).

**Rebuilt-cache sweep.** `/33` 5 Hz payloads were built for the 18 local matches that have saved round headers (98 rounds, of which 83 are on maps with published geometry, and 35 SELMA objects). The 12 matches from 2026-12-18 have no local headers in `out/raw_local` and were not rebuilt. The breach detector ran with and without `breachObjects` on the published maps. The only action-timed cut stayed Clubhouse R1, moving from 74.18 s to 78.64 s. Movement-only openings were unchanged, and no other SELMA met all the gates: a charge end, an eligible unobstructed panel and two later independent crossings. Rejection reasons were not tallied per SELMA. This bounds new false holes on these saved matches. It does not measure missed breaches. Synthetic tests cover the extractor (`test_gadget_evidence.BreachLifecycleTests`) and the detector (`ui/scripts/test-map-details.mjs`).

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
python -m research.native.setup_scan --parser out/gadgets/r6d.exe --league out/public-replays/MatchReplay --local "<game MatchReplay folder>" --jobs 10 --out out/gadgets/scan3.jsonl
python -m research.native.gadget_kinds out/gadgets/scan3.jsonl
python -m research.native.ownership_probe --parser out/gadgets/r6d.exe --league out/public-replays/MatchReplay --local "<game MatchReplay folder>" --jobs 6 --out out/gadgets/ownership.jsonl
python -m research.native.ownership_probe --summarize out/gadgets/ownership.jsonl
python -m research.native.drone_destroy_probe --parser out/gadgets/r6d.exe --league out/public-replays/MatchReplay --local "<game MatchReplay folder>" --jobs 6 --out out/gadgets/drone-end.jsonl
python -m research.native.drone_destroy_probe --summarize out/gadgets/drone-end.jsonl
python -m unittest test_gadget_probes
```

The probe outputs contain no paths or names, but are not all counts: keep them in ignored `out/gadgets/`. `gadget_loadouts.json` is a recalled list, not a fetched or build-checked source. `drone_destroy_probe` writes the first 24 bytes of small follow-up record payloads as hex in its `after` rows, so its JSONL output can contain raw replay data; do not commit or share it.

## Wall passage cause scan · 2026-12-19

**Question.** A player cannot walk through a soft wall, or fire through one, until something opened it. For every saved local round, find where a player passed through a drawn wall panel (or aimed at one), and list the objects seen at that wall beforehand. Aggregate by object layout, owner operator and map, so unnamed breach devices show up. List passages with no observed cause.

**Source and build.** The 30 local matches (2026-12-14 to 2026-12-18, 164 decodable rounds). Builds 10079330 (150 rounds) and 10050079 (14). Times are fitted elapsed seconds from `process_round` (5 Hz tracks, kill-feed deaths). Tool: [breach_causes.py](../../research/native/breach_causes.py), tests `python -m unittest test_breach_causes` (27 tests). Ignored output is in `out/breach-causes/` (`scans/`, `passages.jsonl`, `clusters.jsonl`, `unexplained.json`, `summary.json`, `acceptance.json`).

**Method.**
1. `scan`: one `process_round` per round, plus every object lifetime of any `c01f/e01f/f01f` layout. Lifetimes follow `gadget_evidence.breach_lifecycles` (creation tag after data starts a new lifetime; world positions only from `WORLD_POINT_KINDS`; origin placeholders dropped). Every offset at which a roster u64 appears in a position record is tallied, so owner fields are found, not assumed.
2. `analyze`: on each fitted map, floors except Roof, every `breakable` panel >= 1.5 m (solid panels separately). A **passage** mirrors `crossingEstimates` (gaps <= 0.32 s, <= 1.2 s run, <= 6.5 m/s, same floor, `held` rows excluded, perpendicular sign change beyond half thickness + 0.18 m, path stays in the strip). `tier = clean` means >= 0.65 m from the panel ends, the UI's rule. `tier = edge` (>= 0.25 m) is reported apart because a jamb turn can imitate it. A **lane** is a (round, panel, ±0.55 m) group; the cause is attributed to the lane's first passage and later ones inherit it. A **shot cluster** is >= 3 shots by one owner within 0.9 s whose heading ray hits one breakable panel within 4 m.
3. A **candidate** is an object lifetime with a timed point within 1.5 m (plan) of the crossing point, within 0.5 m of the panel line, between floor `zBase` - 0.3 and + 2.6 m, and seen before the run began. Known non-breach families (`RULES` minus `BREACH_LAYOUTS`) and reinforcement `e01f.50.cf00` stay listed but are not ranked as a cause.
4. Controls: up to four attempts to sample never-crossed breakable points at the same time (256 control points across 338 lanes) give a base rate, so `enrichment` = share of lanes with the layout / share of control points with it. A forward test starts from objects resting on a panel and asks whether a passage followed.

**Coverage.** 164 of 166 rounds scanned. Skipped: 2 rounds (2026-12-18 R08 of 18-32-29 and R06 of 19-35-14) where the local `r6d.exe` panics, so no header exists. The 12 matches of 2026-12-18 had no header in `out/raw_local`; 66 of their 68 rounds were generated with the shipped `r6d.exe` into `out/breach-causes/headers/` (the same binary reproduced one existing header byte for byte). 32 rounds have no usable clock fit and are excluded from passages. **132 rounds analysed**, 14 fitted maps: kafe 21, chalet 15, oregon 15, clubhouse 14, kanal 12, nighthaven 12, border 10, villa 7, consulate 7, coastline 7, bank 5, fortress 3, calypso 3, outback 1 (rounds with a clock; no `breakable` panel on calypso passed). Not run: the league corpus (`out/public-replays/MatchReplay`, 84 match folders exist on disk). It needs a header per file from `r6d.exe` first, and the `c003.55` type-6 owner field is verified only on builds 10050079 and 10079330, so older league builds would need that check before their layout tables could be compared.

**Deviations from the UI.** Python reads raw `breakable` panels. It does not apply `wallPlan` suppression masks, `reviewedPlan` or the Coastline balcony filter. Check: `crossingEstimates` (run unmodified from a scratch node script, not saved) on all 132 rounds gave 104 opening walls, in the initial comparison. The revised scan also excludes paths whose exit sample lies outside the inner margin. Tracks end at death through kill-feed times, and `held` rows are dropped. Shot clusters use a bare heading ray with no pitch, height, incidence or ±3° side-ray gates (`actionTarget`), so they over-select compared with the recap's cues.

### Acceptance case (Clubhouse R1, build 10079330)

| Item | Value |
| --- | --- |
| Passage | JustBad- (Striker, Attack), floor 1F, panel (−62.77, 74.24)-(−62.77, 70.95), thickness 0.26, kind breakable. Centre line crossed at **135.62 s**, point (−62.77, 73.87), run 135.26-135.86 s |
| Tier | **edge**: 0.37 m from the panel end, so the recap's 0.65 m rule would reject it. The passage is only visible in the edge tier |
| Candidate 1 | handle `f002ab7f`, layout `c01f.46.e500`, record `c003.55`, first seen 106.09 s at (−62.89, 73.69, 1.26), 0.22 m from the crossing, 0.12 m off the wall line, terminal tag 111.14 s. Owner **JustBad- (Striker)** |
| Candidate 2 | handle `f002ab2e`, `c01f.45.8500`, moving 102.42-103.16 s from (−64.43, 73.84) to (−63.21, 73.91). No owner field; Striker is the player nearby |
| Flags | Reinforcement `e01f.50.cf00` on the panel before the crossing (0.6 m and 2.6 m): reinforced panel passed. Known breach layouts within 3 m: only the two `cf00` objects |

The record end (111.14 s) comes 5.05 s after first sight; the passage is 24.5 s after the end. Neither is a detonation time.

### Owner resolution

- `c003.55` holds the owner's roster id at offset **39** after a type byte of **6** (the throw forms use 2, `c003.48` uses 10). The acceptance handle links to JustBad-. The audit's `reference_offset` only accepted byte 2 at offset 38, which is why the league audit never linked this form. The rule now in `breach_causes.owner_key_ok` accepts `c003/e003` len 47-100 with type byte 2, 6, 10 or 14 at offset 39 and `c007/e007` forms ending in `0e` or `02`, plus offset 40 after 6 or 10.
- Controls over 166 rounds: the rule applied to 4,810 position records, 4,580 matched a roster id (95.2%), 0 matched at offset − 1 (the shifted control; expected near zero for an 8-byte field, so it is not the evidence). As in the shipped `breach_objects`, an owner is dropped when the header `roleName` disagrees with the parser operator, and a roster id that belongs to several usernames in the corpus is never linked: `6366317606386794496` (little-endian `00000000 22b45958`) is the id of 56 different usernames, so it is a placeholder (it links no `e500` handle after the exclusion). Spatial control (the linked owner is the closest alive player within 0.5 s of the first point): `e500` 27 of 27, median 0.53 m; `cd00` 33 of 33, 0.53 m; `e01f.84.1702` 37 of 37, 0.22 m; `e01f.93.1802` 25 of 63, median 6.99 m (charge stages sit away from the thrower).
- Role control: of 50 `e500` handles, 30 link to an attacker with a consistent role, 10 are dropped on a role conflict (the operator pickers Ace, Finka, Ash, Ram) and 10 hold a u64 that is not on the roster (one checked by hand, 2026-12-14 R03 `f0082ecb`, matches neither a player nor the recording player). `cd00`: 42 linked, 5 dropped on conflict, 17 unlinked.
- **`c01f.46.e500` owners (n = 30 after the checks): Striker 8, Zofia 7, Zero 6, Fuze 5, Grim 3, Ying 1.** This is still a shared attacker record, not Striker-only. [Ubisoft's Striker page](https://www.ubisoft.com/en-us/game/rainbow-six/siege/game-info/operators/striker) lists the Hard Breach Charge in her gadget pool, and [PCGamesN](https://www.pcgamesn.com/rainbow-six-siege/hard-breach-charge) lists who got it at launch. Older third-party lists put Fuze, Zero, Finka, Ying, Montagne and Capitao on it and Zofia and Ash on the standard breach charge ([Red Bull](https://www.redbull.com/gb-en/sam-zero-fisher-rainbow-six-siege-operator-guide) describes Zero's Argus cameras piercing reinforced walls, another candidate for a shared wall record). None of these is a current-build check, so `e500` is a wall charge: Hard Breach Charge, standard Breach Charge or another device cannot be told apart here. All 3 breakable lanes with an `e500` candidate had a reinforcement on the panel (a fourth passage, Villa R2 B floor, is through a panel drawn solid with an `e500` 0.14 m away whose owner link was dropped on a role conflict). This points to a reinforced-capable charge.
- League audit consistency (`out/gadget-audit/summary.json`, 945 files): `c01f.46.e500/c003.47` links Montagne 3 and Zofia 3 in 12 rounds; `c01f.45.8500/c007.53@13` links Striker 6 and Capitao 3 in 48 rounds. These are other record forms (`c003.47`, `c007.53`), no contradiction, and `c003.55` could not link there.

### Candidate layouts after the crossing review

The revised scan found 338 breakable lanes (236 clean, 102 edge) and 44 solid-drawn lanes. It uses the same endpoint and face margins as the recap and requires the exit sample to clear the inside edge. The scan found 885 traversals in total. Of the solid-drawn lanes, 17 were on Coastline and 15 on Oregon. Seven were inside a published open span. Check the plan or registration before inferring destruction from a solid-wall crossing.

| Layout | Candidate lanes | Ranked first | Edge lanes | Earlier reinforcement |
| --- | ---: | ---: | ---: | ---: |
| `c01f.45.7400` | 30 | 30 | 12 | 0 |
| `c01f.46.cd00` | 19 | 15 | 1 | 13 |
| `e01f.84.1702` | 5 | 5 | 1 | 4 |
| `e01f.68.4002` | 3 | 3 | 3 | 0 |
| `c01f.46.e500` | 3 | 3 | 3 | 3 |
| `e01f.77.?` | 4 | 2 | 2 | 2 |
| `c01f.57.?` | 3 | 2 | 0 | 0 |
| `c01f.49.?` | 2 | 2 | 0 | 0 |
| `e01f.65.8100` | 3 | 1 | 0 | 3 |
| `e01f.88.?` | 2 | 1 | 1 | 2 |
| `e01f.50.cf00` | 29 | 0 | 10 | 25 |
| `c01f.45.6500` | 5 | 0 | 2 | 3 |
| `e01f.93.1802` | 4 | 0 | 1 | 4 |
| `c01f.45.6800` | 3 | 0 | 0 | 1 |
| `c01f.45.8500` | 2 | 0 | 2 | 2 |
| `c01f.46.d300` | 2 | 0 | 0 | 0 |

The broad research owner rule gives 42 role-consistent Thermite links and 30 wall-charge links across Striker, Zofia, Zero, Fuze, Grim and Ying. Every accepted owner link on these two layouts uses type byte 6. The `c003.55` form had 311 roster matches in 865 records across the corpus, with zero shifted matches in the broader control. Unowned devices retain their placement and record end.

The forward test checks whether a device rested on a breakable panel and a passage followed within 1.5 m.

| Layout | Objects | On a panel | Followed by a passage | Attacker-owned on panel / followed |
| --- | ---: | ---: | ---: | ---: |
| `c01f.46.cd00` | 53 | 32 | 16 | 22 / 9 |
| `e01f.93.1802` | 77 | 55 | 12 | 44 / 12 |
| `e01f.84.1702` | 51 | 32 | 6 | 22 / 4 |
| `c01f.46.e500` | 44 | 19 | 3 | 13 / 3 |
| `c01f.45.7400` | 120 | 46 | 29 | 0 / 0 |
| `e01f.50.cf00` | 978 | 557 | 32 | 0 / 0 |

### Unexplained passages

268 of 338 breakable lanes had no ranked object candidate. Of those, 151 were recurrent, 86 were walked through once, 28 had nearby shots or the crossing player paused at the wall, and three were inside an opening in the map file. A pause could also describe waiting in a doorway. Operator counts describe the players who crossed, with Doc the most frequent among the 28. On attack, 48 lanes were walked through without either signal.

The scan found 320 shot clusters. Of the 51 followed by a nearby passage within 90 s, 32 had no object candidate. The scan locates directions of fire and crossings. It cannot identify an impact, weapon, operator ability or initial wall state from those signals alone. No synchronized gameplay footage was checked.

**Implemented (`native_tracks/34`, 2026-12-19).** `c01f.46.cd00` ships as `thermite` and `c01f.46.e500` as the generic `wall-charge` in `breachObjects` (the label "Wall charge?" does not name Hard Breach Charge). `gadget_evidence.breach_lifecycles` resolves the `c003` length-55 owner (type byte 6, roster id at offset 39) through a breach-only `breach_owner_offset`, and never links the placeholder roster id `6366317606386794496`; `reference_offset` and the `gadgetCandidates` path are untouched, and the role-conflict drop stays. The recap opens a wall from such an object at its record end when one later crossing passes through the cut ([rules, acceptance and cross-map sweep](../WALL_STATE_RESEARCH.md#decoded-wall-charges-and-thermite-native_tracks34)). The acceptance case above now draws a cut from 111.14 s with JustBad-'s crossing inside it. Still not shipped: `7400`, `cf00` as a cause, `8500` and the other layouts in the table.

**Reproduce.** From the repo root with `PYTHONPATH=.`:

```powershell
python -m research.native.breach_causes scan      # out/breach-causes/scans (headers: out/raw_local, out/breach-causes/headers)
python -m research.native.breach_causes analyze   # passages.jsonl, clusters.jsonl, unexplained.json, summary.json
python -m unittest test_breach_causes
```

Missing headers come from `r6d.exe <rec> > out/breach-causes/headers/<stem>.json`. `analyze` is deterministic (fixed control seed).

### Drawn wall audit · 2026-12-19

The [audit](../../research/map3d/audit_breach_passages.mjs) reads the existing scan and `native_tracks/34` or newer caches. It checks the fitted floor, actor's sample coverage, and aligned panel at the recorded lane. It applies the same detail suppression, reviewed plan and Coastline deck filter as the 3D viewer. It then uses the wall splitter to find when the same lane first loses its blocking panel at floor level. The report keeps the raw map's passage and window flags alongside the drawn result. Shot clusters use saved passage endpoints where available, then check the saved panel index against the cluster's XY and distance along the raw panel.

The 5 Hz run covered 885 crossings in 382 round lanes and 320 heading clusters across 14 fitted maps on builds 10050079 and 10079330. The 30 caches supplied 164 rounds, with all 123 rounds represented in the crossing and heading rows matching the cache by replay provenance and source file; a cache whose header reports another round number joins by its file.

| Drawn state at the lane's first crossing | Lanes | Raw soft lanes without a ranked candidate |
| --- | ---: | ---: |
| Cut drawn by the reported crossing time | 25 | 2 |
| Matching cut drawn later | 97 | 81 |
| Published or reviewed opening or window | 49 | 42 |
| Filtered or no matching panel | 6 | 0 |
| Soft panel with no matching cut | 174 | 143 |
| Solid panel still drawn across the lane | 31 | 0 |
| Unresolved fixture | 0 | 0 |

Of the 85 candidate-free lanes outside raw openings and windows with two distinct clean crossers, 73 receive a later cut and 12 fall in reviewed openings. Six raw solid lanes use a single Coastline 2F span hidden by the deck filter. Seven still-solid lanes have two clean crossers, across five spans on Coastline, Calypso and Oregon. The JSON ranks those first for plan review and carries the match, floor, operator, elapsed time and panel for each case. The Outback R01 cache (header round 6) now joins by its source file, so those two lanes are soft panels with no matching cut and the three shot-cluster rows resolve. Two shot-cluster rows still lack adequate actor coverage.

The 32 candidate-free heading clusters followed by a passage remain review leads. Twenty had a clean later passage and the 32 clusters cover 24 round-specific panels. Fifteen have a cut drawn after the cluster, four are at existing openings, twelve have a matching soft panel without a cut, and one has unresolved coverage. The saved heading and movement support a review of the lane. Opening time and cause still need a decoded wall state, impact evidence or synchronized footage.

From the repo root, send the JSON report to ignored storage. The frozen 382-lane report uses the preserved `out/breach-followup/pre166` scan and writes to a separate file; current map revisions can change the published-opening and solid counts. The optional `--raw-maps` directory supplies pre-review panel indices for shot rows when the plan has changed. It can be a partial snapshot. Repeat `--cache` to select other cache directories and use `--rate full` for full-rate caches.

```powershell
node --experimental-strip-types --test research/map3d/test_audit_breach_passages.mjs
cmd /d /c "node --experimental-strip-types research/map3d/audit_breach_passages.mjs --scan out/breach-followup/pre166 --raw-maps out/breach-followup/base/research/map3d > out/breach-followup/audit-frozen.json"
```

## Parser rebuild and solid-span plan review · 2026-12-19

**Parser rebuild.** The two 2026-12-18 rounds in the earlier audit failed in `dissect.(*Reader).roundEnd` only because the source checkout kept the stale `r6d.exe` (2026-12-05, SHA-256 prefix `98f0e4da29f3`). Rebuilding from the pinned r6-dissect commit `e6c2ca8` plus [parser.patch](../../parser.patch) (SHA-256 prefix `109902167f64`; `go test ./dissect` passed) parses both `Match-2026-12-18_18-32-29-26812-R08` and `Match-2026-12-18_19-35-14-26812-R06` (exit 0; JSON headers in ignored `out/breach-causes/headers/`). With those headers `python -m research.native.breach_causes scan` covered **166 of 166** local rounds (0 skipped; was 164 of 166) and **134** rounds had a usable clock fit (was 132). The two matches' `native_tracks/35` 5 Hz caches were rebuilt with all rounds. The audit then read 30 cached matches and 166 rounds; 123 observed rounds appear in the walking rows and all 123 match the cache by provenance and source file (the audit joins a cache round by its source replay file when the header's round number differs). The newly parsed round added three solid-drawn passages on Calypso 1F.

**Solid-span plan review.** The full-round audit first listed eight solid-drawn lanes with two clean crossers across six spans. For each span the official sheet was inspected at the crossing for a printed gap or dark slot, and the RainbowReplays alternate-plan segments were projected into the same sheet pixels. Crossings come from the saved 5 Hz tracks.

| Span | Official sheet at the crossings | Alternate plan | Traversals | Outcome |
| --- | --- | --- | --- | --- |
| Oregon 1F, (-9.76, -39.91)-(-8.02, -39.91) | dark doorway slot x = 817–832 inside the white band y = 569–573 | break at x ≈ 819.5–833.1 | 5 (3 rounds, 3 matches) | restored as a 1.30 m reviewed doorway, see [doorway evidence](MAP3D.md#doorway-corrections-from-saved-traversal-2026-12-19) |
| Coastline 2F, x = 24.91, y 43.35–60.77 | 5 px white wall continuous (ink 0.995) | wall recessed right for y ≈ 341.3–353.7 at the crossing | 5 (1 match) | left solid |
| Coastline 1F, x = 55.57, y 56.94–63.97 | 6–7 px white band continuous (ink 1.0) | wall absent above y ≈ 308 | 8, seven during prep (1 match, R6) | left solid |
| Coastline 2F, y = 63.93, x 53.29–54.89 | 2 px white band continuous (ink 1.0) | recess to y = 234.8 over x 892.4–904.7 | 5 (1 match, R6) | left solid |
| Calypso 2F, x ≈ -1.1, y -7.83 to -15.78 | 1 px white line continuous (ink 1.0) | gap y 498.4–517 | 4, two during prep (1 match, 2 rounds) | left solid |
| Calypso 1F, x ≈ -17.4, y 14.78–17.81 | 2 px white line continuous (ink 0.96) | gap y 270–279.4 | 2 (1 match, R6) | left solid |

Only the Oregon 1F span agrees across both plans. The other five show a continuous drawn wall on the official sheet, so the plan keeps them solid; an alternate-plan gap or recess is not enough without another replay source and synchronized footage. The cached public league corpus (`out/public-replays/index.json`: 179 rounds, builds 9883691, 9879602 and 9901603) contains no Coastline or Calypso rounds, so it cannot supply that extra source.

After the Oregon 1F doorway and the 1.2 s run tolerance the rescan has 798 passages in 335 lanes, 298 soft-wall lanes (226 unexplained: 113 walked straight through repeatedly, 85 once, 25 with aim or dwell evidence, 3 inside a map-file open span) and 37 solid-drawn lanes. The drawn-wall audit on this scan has 31 solid-blocking lanes over 16 spans: 26 lanes have a cut drawn by the reported crossing time, 97 receive one later, 175 soft lanes have no matching cut, 6 are filtered or have no matching panel, and none are unresolved. Seven of the solid-blocking lanes have two clean crossers, across the five spans listed above. The cluster rows are 17 cut at observation, 17 cut later, 274 soft without a matching cut and 2 unresolved (310 clusters). The span tolerance (`1.2 + 1e-6` in `destruction.ts` and `breach_causes.py`) recovers seven passages across three lanes, including the Nighthaven R7 Thermite cut and the Clubhouse R2 5 Hz crossing at 172.76 s. Review follow-up: the audit joins cache rounds by source-file identity when the header round differs (recovering the Outback R01 rows), blocks a cut through a solid backing wall by rendered footprint, compares crossings against the interpolated cache time instead of the rounded scan time, and marks a cache missing a referenced actor or a track ending before the far face unresolved; `rewall.carry_openings` keeps a published short jamb stub below 0.4 m. To repeat, use the rebuilt parser, rerun `analyze`, and add `--cache out/breach-life/v35all` to the audit command above.
