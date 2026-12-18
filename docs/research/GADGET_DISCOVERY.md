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

[Probe](../../research/native/gadget_probe.py) and [candidate rules](../../research/native/gadget_evidence.py). The scan read 795 league and 150 local files, all distinct by SHA-256, across 15 map IDs. Twelve files from source 8539 were excluded before parsing. All 945 parsed. Five rosters had nine entries and one had twelve. There were 78 operator labels, including two unresolved numeric labels. A negative roster check can miss a repick or missing player.

- **Layout.** On 9598646, 9625601, 9714772, 9769907 and 9785623, the short throw field ends in `02 | id64`. On 9867974, 9879602, 9883691, 9901603, 9918362, 9950954, 10050079 and 10079330 the longer form ends in `0e | id64 | four bytes | 01`. Omitting the short form initially missed early throws. Static examples have `02` at offset 38 followed by the little-endian roster ID. Check position at offset 6 in the same record. The preceding inventory record at (0, 0, −100) carries a two-byte discriminator. Keep record types **and lengths** with it. A bare code can recur in unrelated layouts.
- **Control.** 22,389 of 23,350 candidate fields matched a unique nonzero roster ID, compared with 24 matches one byte earlier. The shifted offset is a diagnostic only. The detector skips unknown, repeated and conflicting references and never assigns the nearest operator. The exploratory scan includes layouts outside the display rules.
- **Repicks.** Across the 945 files, 2,206 roster entries had different normalized header role and parser operator labels. These can reflect operator swaps and naming differences. The Ace layout appeared on 184 objects with an unambiguous roster link, including 39 rounds with no parser Ace. Removing conflicting entries left 115 links, all to Ace. Keep that exclusion even when it loses true events. The absence of a second label provides no independent check. **Superseded 2026-12-17:** a second label exists as an independent check and favours the header role; see [header role against parser operator](#header-role-against-parser-operator-2026-12-17).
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

## Playback and map checks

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

## Kind signatures, header roles and stationary points · 2026-12-17

Stream `gadgets` (B4). Build coverage: the same 13 builds, 940 files (795 league, 145 local) from a second scan, [`setup_scan.py`](../../research/native/setup_scan.py). It keeps what `gadget_probe` drops: every placeholder handle (linked or not), the header role of each slot, side and site, and the app's drone tracks. **The Villa window case (five files) was left out of the scan and of every number below**, so it stays a held-out case. Statistics come from [`gadget_kinds.py`](../../research/native/gadget_kinds.py). Everything is consistency with other fields in the same files. Nothing was checked against footage except the one Villa case.

### Header role against parser operator (2026-12-17)

The parser's `operator` and the header's `roleName` disagree in **2,145 of 4,697 attacker slots (46%)** and 54 of 4,700 defender slots (1%). The old rule discarded every disagreeing slot. Which label names the player's operator when they differ? Two checks that do not use the cohort lists:

| Check (slots where the labels differ) | Parser operator | Header role |
| --- | ---: | ---: |
| Links to the Ace-only throw layout `e01f.84.1702` that equal Ace (69 links) | 0 / 69 | **69 / 69** |
| Links to the claymore layout `c01f.46.cc00` whose operator is in the external claymore list (179 links) | 87 / 179 (49%) | **179 / 179** |
| The same list among all 2,145 differing attacker slots (base rate) | 1,109 (52%) | 1,096 (51%) |

The parser operator matches the layout no better than the base rate, so in those slots it carries no information about this layout. The header role matches every time. Where the labels agree, 5,746 of 5,746 links to one-operator layouts name that operator under both labels, so this changes nothing for them. No one-operator layout other than Ace's has a differing-label link. **Not established:** why the parser label differs (a repick, a stale pick, or a naming difference), or that the header role is right for layouts that no rule names. The parser operator is therefore replaced by the header role only when the role names a known operator and the layout rule then accepts it.

**Change.** `gadget_evidence.resolved_operator` and `markers` now match rules on the header role when it differs from the parser label, and the item carries `basis: "header role"`. A role no rule knows gives no marker, as before. `native_tracks/25`. Old against new on the same 940 files (the old figures reproduce the 2026-12-16 scan less the Villa window case):

| | Old rule | New rule |
| --- | ---: | ---: |
| Timed observations | 4,982 | 5,715 |
| Files with at least one | 622 | 639 |
| Old observations missing or changed in the new output | | 0 |
| Added, all `basis: header role` | | 733 (682 league, 51 local) |
| Added by label | | Frag 249, Flash 175, Smoke 154, Claymore 111, SELMA 44 |

League-only typical-setups points rose from 3,872 to 4,554. On the Villa window case R1 gave the same 19 observations, including both Hibana claymores. Its parser label already agreed with the header role, so this case does not exercise the change and says nothing about its accuracy. R5 gains two observations.

### Claymore layout `c01f.46.cc00` against an external loadout list

[`gadget_loadouts.json`](../../research/native/gadget_loadouts.json) lists the operators that I believe carry a claymore. **It is recalled, not fetched or checked against the build** (provenance is in the file), so Lion, Osa, Sens and Zero in particular may be wrong. 294 roster-linked handles carry the layout, in 197 rounds (115 where the two labels agree, 179 more only through the header role).

- All 294 sit on an attacker. The header role of all 294 is on the list. **No role outside the list has any link.** 2,687 of the 4,697 attacker slots have a header role outside the list, so the absence is not a lack of such picks.
- Rounds with the layout against rounds with a listed operator on the attacking roster: 197 of 197 have one, but so do 740 of the 743 rounds without it. The roster condition therefore cannot separate anything. Only the linked operator carries information.
- Rounds with a link, by header role over rounds the role was picked: Thatcher 35/111, Zofia 28/253, Grim 21/219, Capitão 20/204, Ace 13/330, Kali 13/70, Hibana 13/177, Striker 9/175, Twitch 8/292, Ash 7/118, Brava 6/40, Flores 3/155, Maverick 1/39, Lion 1/176, Buck 1/76, **Sens 0/79, Osa 0/16, Zero 0/8**. The zeroes suggest those three do not carry it, or never choose it. The list is not shrunk to the data.
- This is consistent with a claymore. It does not exclude another secondary of the same operators (Thatcher and Ash also have breach options, for example), and it says nothing about the kill. The Villa case is the only labelled event. It was not used to pick the layout or the list, and the label it gets is the one the rule already gave.

### Other layouts with a single operator (not enabled)

Layouts without a rule were ranked by the operator who holds the linked slot (header role). The thresholds below were chosen after seeing this table, so they select; they do not test. Enabling needs, per layout, a second record layout for the other build family, an icon and a verified gadget name.

| Layout | League links (one role) | Local links (same role) | Operator | Meets 30 league and 10 local, 100% one role |
| --- | ---: | ---: | --- | --- |
| `e01f.68.4002` | 219 | 83 | Denari | yes, gadget name not known to me |
| `c01f.45.8300` | 348 | 55 | Gridlock | yes |
| `e01f.65.8300` | 87 | 19 | Gridlock | yes |
| `e01f.64.7b00` | 95 | 19 | Ying | yes |
| `e01f.76.3202` | 69 | 13 | Ram | yes |
| `c01f.45.7c00` | 294 | 0 | Ying | no local replication |
| `f01f.76.e400` | 133 | 0 | Aruni | no local replication |
| `c01f.45.7e00` | 78 | 0 | Echo | no local replication |
| `e01f.64.2a02` | 62 | 0 | Sens | no local replication |
| `e01f.65.3302` | 61 | 8 | Tubarao | local below 10 |
| `c01f.46.0a02` | 49 | 8 | Clash | local below 10 |
| `f01f.68.3802` | 22 | 10 | Skopos | league below 30 |
| `c01f.46.d700` | 3 | 15 | Frost | league below 30 |

The layouts with several operators and large counts (`ce00`, `cf00`, `7400`, `c900`) stay unlabelled. No new label is shown. The table is a candidate list for the next pass.

### Stationary deployables: keep the drone rule, keep the point rule

Two separate rules were conflated. The drone rule (`extract.py`) needs 10 samples of `e003`/`c001`, 1.5 m of horizontal range and a descriptor owner. The point rule (`gadget_evidence`) keeps every roster-linked position with no range requirement, so the Villa claymore already shows on the plan as **Claymore?** (59.70 s, 1F). Of 11,816 `e003`/`c001` tracks with ten samples, 588 move less than 1.5 m. Only **18 of them in 17 of 940 rounds** have a descriptor owner, and 3 of those start within 1.5 m of a pawn (carried, not set down). The other 570 have no owner. Keeping them would add about 0.02 marks per round and could not be told from a held item. **No change to extraction.** Raw positions are unchanged.

Positioned placeholder handles: 22,239 linked and 20,084 with no roster link. For labelled static layouts, 0 to 7% of positions repeat to 5 cm in another round on the same map (Claymore 19 of 271 distinct points, Goyo 49 of 920, Battery 15 of 258, Jammer 34 of 696, the thrown layouts 0), so these look like player choices more than fixed scene points. Unlinked single positions are not displayed because nothing names a roster entry.

## Reproduce locally

Use Python 3.12 with the project requirements for the scan. On Python 3.10.21 the probe can run separately with `zstandard==0.25.0`. The project's `0.26.0` pin requires Python 3.11 or newer. On 3.10.21 the 17 focused tests passed, chunked SHA-256 identified the same 945 inputs and Villa R1 decoded at both rates with the same 19 observations.

From the repo root after [rebuilding the parser](../../README.md#rebuild-the-parser), omit `--local` for the public collection alone. The original scan used the patched copy at `--parser out/parser-fix/r6d.exe`.

```powershell
python -m research.native.gadget_probe --parser ./r6d.exe --jobs 9 --local "C:\Program Files (x86)\Ubisoft\Ubisoft Game Launcher\games\Tom Clancy's Rainbow Six Siege X\MatchReplay"
python -m research.native.gadget_probe --summarize
python -m unittest test_gadget_evidence
```

The second command rebuilds tables from the existing scan. Each scan begins with a `gadget-audit/1` header and the expected number of unique files. The probe writes a temporary file and replaces the previous scan only after all expected rows arrive. Empty, truncated or older scans require a fresh scan without `--summarize`. Parse failures remain explicit rows and cause a nonzero exit even when all inputs were attempted. A simulated interruption preserved the prior scan. Rebuilding the summary from the final 945 rows gave the same SHA-256 as the original summary. Rescan after changing record parsing. Ignored `out/gadget-audit/rounds.jsonl` keeps recording group ordinals, operators, slots, ticks, estimates and points. `summary.json` groups by source/build/map and includes the two source totals and overall totals. In `layouts`, use `rounds − present[O]` to count files with an exact candidate layout and no operator O before ID, role or time checks. In `signatures`, the `other:` prefix separates records without the inventory placeholder and `@8` or `@13` distinguishes throw suffixes. For operator O and signature S use `picked[O]` as the opportunity count, S's `linked[O]` for files with a matching reference after the role check, and S's `rounds − present[O]` for files showing S when O was absent. Missing keys mean zero. Use `hypotheses` for distinct files across multiple accepted layouts. `conflicts` counts objects excluded by role mismatch. Always inspect failures, unsupported clocks and roster gaps before interpreting zeroes.

The second scan and its statistics (2026-12-17):

```powershell
python -m research.native.setup_scan --parser ./r6d.exe --jobs 4 --league out/public-replays/MatchReplay --local "<game MatchReplay>" --out out/gadgets/scan2.jsonl
python -m research.native.gadget_kinds out/gadgets/scan2.jsonl > out/gadgets/kinds.json
python typical_setups.py build   # the per-map aggregate: docs/research/TYPICAL_SETUPS.md
```
