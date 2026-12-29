# Entity and world-state candidates

2026-12-14 · handoff H · `Y11S4_Alpha05` build `10050079` · research only, no app wiring and no production change.

**Short answer**

- **No entity class, gadget kind, owner or wall state is verified.** Position spans and record families do not identify objects.
- **Kills:** a new `8003` position appears within 1.5 m of the victim in 579 of 692 timed kills, against 4 of 685 windows 15 s earlier. It is unidentified.
- **Plant start:** a one-off `c003` position beside an attacker precedes the timer reset by 6.93–6.97 s in 10 of 18 feed plants. The family was picked after seeing the data, and the same record type appears in rounds without a plant. A lead for a capture, not a decoded field.
- **Plant completion and disable:** no signal.
- **Walls:** the earlier negative result stands. No positioned candidate separates the opening captures from the intact one.

## Method

[`research/native/entity_probe.py`](../../research/native/entity_probe.py) walks the declared snapshot envelopes of each round and keeps one entry per handle. Handles are local to a round, so every count below is **handle-rounds**, not objects. Handles that pass the existing pawn screen (over 50 pose records) are excluded. A position is three floats at byte 6 of the record, read only for `e003`, `c001`, `8003`, `e007`, `c003`, `c00b`, `c01f` and the pawn layouts. Near-zero triples are ignored.

| Class | Rule |
|---|---|
| Moving | 10 or more positions and at least 1.5 m horizontal range |
| Stationary | 2 or more positions, range under 0.1 m on every axis |
| Single observation | Exactly 1 position |
| Other positioned | Any other positioned handle |
| Unpositioned, changing or constant | No readable position |

"Inside the play area" means all positions lie within the box of observed pawn positions plus 10 m horizontally and 3 m vertically. Time is the header tick table. A countdown phase comes from the [candidate tick clock](TICK_CLOCK.md). Feed events come from the [patched parser](PARSER_RELIABILITY.md) (SHA-256 prefix `109902167f64a869`). Plant completion is the start of the 45 s reset segment; a kill is the timer group holding its feed packet.

**Run.** All 112 saved files parsed, 110 clocks calibrated (two type-13 files did not), 26–27 s with three workers. 100 standard rounds (types 1, 2, 7 and 22), 10 local Custom, 2 type 13. The walk covered 17,710,005 envelopes in 572,344 snapshots, skipping 181,897 with another tag, nonzero flags or under 18 bytes.

## Inventory

43,991 non-pawn handle-rounds and 1,253 pawn handle-rounds.

| Class | Handle-rounds | Inside play area | Calibrated first time | First record after 5 s |
|---|---:|---:|---:|---:|
| Moving | 2,172 | 1,640 | 1,554 | 1,248 |
| Stationary | 88 | 66 | 53 | 46 |
| Single observation | 13,832 | 5,142 | 9,407 | 9,262 |
| Other positioned | 4,299 | 3,005 | 2,526 | 2,690 |
| Unpositioned, changing | 4,833 | — | 3,115 | 2,590 |
| Unpositioned, constant | 18,767 | — | 11,663 | 10,815 |

- Every handle has a table time. A first record is not a spawn and a last record is not a removal: 1,919 of 2,172 moving handles write nothing in the last snapshot.
- 1,152 moving handles carry `e003` or `c001`, the only families the current gadget export reads, and 9 carry pawn layouts. This screen is wider than the one behind the earlier count of 908, so the two are not comparable.
- A single position outside the play area is common (8,690 handle-rounds). Some are probably misread bytes.

## Ownership

Two weak signals: a roster ID inside the descriptor records, and a roster ID in the last 8 bytes of records of 200 bytes or more.

| Inside play area | Handle-rounds | One descriptor owner | No descriptor owner |
|---|---:|---:|---:|
| Moving | 1,640 | 567 | 1,073 |
| Stationary | 66 | 16 | 50 |
| Single observation | 5,142 | 17 | 5,125 |
| Other positioned | 3,005 | 7 | 2,998 |

- No ties or split votes occurred. That is not proof of correctness.
- **There is no independent cross-check.** The suffix signal named an owner for 11 of these 9,853 handles, and never gave a comparable pair.
- 100 moving handles stay within 1.5 m of one pawn for 80% of their positions (carried or attached, not a separate device). None had a descriptor owner.
- Of 613 moving handles whose motion starts in prep, 326 name an attacker, 0 a defender and 287 nobody. That fits attacker drones; it is not a label.

## Known events against no-event windows

Windows were fixed before the first run: plant completion −2 to +2 s, plant start −9 to −5 s, disable −2 to +2 s, kill −0.5 to +2 s. "Shifted" is the same window in the same round, 20 s earlier (15 s for kills). "No plant" applies the same action-phase offset to every round with neither a feed plant nor a reset; those trials reuse rounds and are correlated. "Beside" means within 1.5 m horizontally and 2 m vertically of a named player's recorded position.

| Measure | Event | Shifted | No plant |
|---|---:|---:|---:|
| Kill: new position beside the victim | 579/692 | 14/685 | — |
| Kill: the same, `8003` only | 579/692 | 4/685 | — |
| Kill: new position beside another player only | 183/692 | 174/685 | — |
| Kill: moving candidate beside the victim | 29/692 | 8/685 | — |
| Plant completion: new position beside an attacker | 6/18 | 5/18 | 117/778 |
| Plant start: new position beside an attacker | 13/18 | 3/18 | 158/884 |
| Plant start: single observation beside an attacker | 12/18 | 0/18 | 11/884 |
| Plant start: `c003`-only position beside an attacker | 10/18 | 0/18 | 6/884 |
| Disable: new position beside a defender | 2/4 | 1/4 | — |

**Kill candidate.** The first qualifying record is a median 0.04 s after the packet's timer group (range −0.45 to +0.78 s). 113 timed kills have none, and 58 of 750 feed kills could not be timed. The handles often exist before the window (only 114 kills have any new handle) but get their first position at the death. A body, dropped item or marker would all fit; no capture says which.

**Plant completion.** Nothing here stands out from the controls, so no planted-defuser entity is identified. Four disables are too few to say anything.

### Post-hoc plant marker

After the first run the `c003` family stood out in the plant-start window, so the probe now counts it everywhere in standard rounds. **These counts chose their own hypothesis and do not test it.** A marker is a single-observation handle whose only position is `c003`, inside the play area and beside an attacker.

| Rounds | Rounds | With a marker in the window | With a marker at any time |
|---|---:|---:|---:|
| Feed plant with a reset | 18 | 10 | 11 |
| Reset without a feed plant | 3 | 1 | 1 |
| Neither | 79 | no anchor | 14 (22 markers) |

- The 10 feed-plant offsets run from −6.97 to −6.93 s (median −6.955). The nominal plant takes 7 s, a game rule that no capture here has checked.
- Without the attacker requirement, 12 of 18 plants have a new `c003`-only position in the window, against 12 of 884 no-plant windows. Six have none, so this would miss a third of plants even if the reading is right.
- A second post-hoc split: all 11 in-window markers also write `e001`; of 24 outside the window, 5 do and 19 do not. Canceled plants, which the feed does not report, would look like those 5. So would an unrelated interaction.

Nothing establishes planter, carrier, canceled attempts or duration. Do not show a planting start from this.

## Planted defuser position

On the reported Consulate R2 (Dec 16, build `10079330`), the native clock fit puts the `0:45` reset at **157.86 s elapsed**. A single-position `c003` record on a non-pawn handle appears at **151.038 s**, at approximately **(-17.162, 5.956, 7.800)** on 2F, beside the reporting attacker's recorded pose. That same handle has earlier `e01f`/`e001` writes and a separate transition 0.93 s after the reset. The old feed actor is a different player, already dead. His pose is not a usable position for the defuser.

A read-only screen of the latest 75 local round files found 24 native resets. Four additional Dec 14–15 rounds had the same 47-byte `c003` layout, earlier handle writes, and a separate transition 0.94–1.01 s after reset; their position observations preceded the reset by 6.49–6.85 s. Six of 51 rounds without a reset had the weaker signature (single-position `c003` plus `e01f`/`e001` on the handle), so that signature alone cannot mark a completed plant. This is incomplete coverage, and selecting the signature after seeing these matches does not independently validate it. The UI identifies the point as an estimated location and shows it only **after completion**. The earlier observation's timestamp does not establish a planting prompt, the carrier, or a canceled plant. Synchronized footage is still needed.

A separate handle-first check of 71 Dec 14–16 files on builds `10050079` and `10079330` found exactly one non-pawn handle with a 34-byte `e001` record in each round. Of 20 feed plants, 15 had a usable reset. In those 15, the handle's last position before reset was 4.27–6.85 s earlier (`c003` length 47 in 11 rounds; `8003` length 38 in four), and the same handle wrote a `8014`/`a014`/`e014` record 0.90–1.05 s after reset. One Border round had an earlier position as well, 12.1 s before reset; using the first position would place its marker incorrectly. This cohort overlaps the 75-file screen.

[`native_tracks/25`](../../native_tracks.py) exports `plantedDefuser: {x, y, z, observedAt, source: "plant_snapshot"}` in both native track rates when the checked build, feed completion, clock reset, latest position and activation agree on one continuous handle. The decoder requires the latest valid point 3.5–8 s before reset and activation 0.5–1.5 s after it. The reported round returned the same point in both rates. The initial implementation qualified all 15 feed-plus-reset cases and emitted no point in the other 56 saved rounds; subsequent review added tests for rejecting conflicting later positions and handle reuse. There is no carrier or removal field.

## Labelled controls

Player labels from saved Lair captures; no footage.

| Capture | Label | Moving candidates | Result |
|---|---|---:|---|
| Drone | Drone driven while the operator stayed | 1 | **Hit.** 11.14 m horizontal range, moving 18.23–21.89 s, inside the operator's 18.33 s position gap |
| Movement | Walking and stairs | 0 | Matches: no device reported |
| Pitch | Standing view sweeps | 1 | **Unexplained.** 2.16 m at 1.25–4.21 s with no device reported |
| Wall, intact | No action | 1 | **Likely false positive:** pawn layouts, and no handle passed the pawn screen |
| Wall, opening | One shotgun opening | 1 | **Likely false positive**, as above |
| Wall and floor hatch | Three shots | 0 | No candidate to compare |
| Hard wall and paper | Three shots, no break | 0 | No candidate to compare |

- The drone is **outside the play-area box**: one pawn does not cover where it drove. The box does not change the classes, but it gates the ownership counts, follows-pawn and prep-owner checks, event windows, marker counts and place recurrence. It can drop real objects from all of them.
- The motion interval is the middle 90% of path length. That rule replaced a distance-from-endpoint rule after the first smoke run, where a 0.13 m settle at spawn stretched the drone's start to 0.18 s.
- **Walls.** The only record family new against the intact capture in both opening captures is `3801`, which the hard-wall capture also has. This repeats the [earlier control](../WALL_STATE_RESEARCH.md#hard-wall-and-paper-control--record-presence-is-not-destruction). The comparison is asymmetric: the intact and opening captures count the player's own records as non-pawn and the other two screen them out, so a family the player writes (such as `3806` or `3807`) can drop from the shared list for that reason alone.
- **Chalet Azami barrier: not run.** The source round has rotated out of the local library. Across the library, the 36-point shape layout occurs on 64 handle-rounds, none classed moving or stationary (63 have one position). A position-span screen does not see this kind of object.

## Drone endings: no destruction record found

2026-12-14, [`drone_end_probe.py`](../../research/native/drone_end_probe.py), every 8th saved file (13 rounds, build `10050079`). It follows the moving `e003`/`c001` handles with one descriptor owner, and counts records of three payload bytes or fewer against each handle's last position.

- **Likely drones.** All 61 tracks belong to attackers, one or two per attacker (22 and 17 attackers). That fits drones but does not label them.
- **The last position is not the end.** 31 of 61 handles still write records more than 1 s later, so most diamonds vanished because the drone stopped moving.
- **No record marks an end.** The best candidate, `2020` = `00`, comes before the last position 27 times, within 1 s after it 29 times and later 15 times. With `2020` = `01` (31 before, 0 within 1 s, 7 later) it looks like an on/off flag, perhaps someone using the drone. `8008` alternates between two values before and after.

This does not establish destruction, pickup or drone type. The app therefore holds each diamond at its last recorded position until the round ends. A [labelled capture](../CUSTOM_MATCH_CAPTURE.md#4-entity-and-world-state-controls-wanted-2026-12-14) with one drone shot and one left parked would test `2020`.

```powershell
python -m research.native.drone_end_probe --parser out/parser-fix/r6d.exe --every 8
```

## Drone terminal timing follow-up

The [945-file drone probe](GADGET_DISCOVERY.md#gadget-type-ownership-and-lifecycle-probes-2026-12-17)
found a terminal tag on 4,173 of 6,855 moving tracks. The median delay after
the last position was 2.28 s. An exploratory follow-up by the original
research worker found a recording-player shot 1.6–2.4 s before 65 of 228 tags
in 72 defender-view rounds on builds `10050079` and `10079330` (28.5%,
versus 5.7–9.2% in shifted windows). Those windows were not independently
rerun. A nearby shot is evidence of timing proximity. It may target another
object or miss.

The Villa round 1 case was selected because a drone track ended near the
reported 2:14 HUD reading. The local recording date disagreed with the
original brief. The worker reported a tag at 92.507 s elapsed about two
seconds after the volley, and two other drones in the same round also had
tags about two seconds after their last positions. The player reported
shooting a drone. Which drone was hit and whether it was destroyed remain
unknown. The app still holds the marker at its last observed position.
The [capture checklist](../CUSTOM_MATCH_CAPTURE.md#4-entity-and-world-state-controls-wanted-2026-12-14)
separates a confirmed destruction, a parked drone and pickup.

## A still deployable: one labelled claymore death

2026-12-16, build `10079330`, Villa window case, round 1. **Player label:** the recording player (defender) vaulted out a first-floor window and died to an attacker's claymore. The feed has the kill at 1:29, not a headshot. The killer was an attacker on Hibana. The feed has no weapon field. Method: read-only scratch probes built on `extract.process_round` and `scene_probe.snapshot_records`. They list the attacker's own handles, and every positioned handle within 4–5 m of the death spot.

- **Corrected after the [operator cross-check](GADGET_DISCOVERY.md).** The original descriptor search missed a direct roster reference and two alternate tags. A `61` tag at 44.74 s precedes the off-map `c01f` record at 44.91 s. The `c003` position at 59.703 s is 1.2 m from the death spot. Its final eight bytes match Hibana's roster ID. The linked player was 0.4 m away. A `c004` follows at 60.74 s. A four-byte `63` tag appears at 138.597 s, about 0.7 s before the estimated death. A second Hibana-linked object of this subtype appears at 68.738 s elsewhere and has no such end tag.
- **Repeat control.** No other `c003` within 5 cm in 65 Villa files, including 16 local and 49 league files on builds 9883691, 9918362, 9950954, 10050079 and 10079330. This weakens the fixed-point explanation. It cannot exclude changes to scene coordinates between builds.
- **The pattern is not specific.** Handles with one `c003` and one `c004` appear 1–9 times in all ten rounds of the Villa window case. Some come during prep, and one spot repeats across rounds. The pattern looks like "something was set down", not "claymore".
- **Rejected lead.** The attacker's handles include two groups of six with identical start points, at 134.9 s and 137.3 s. Five of each group fly straight through 3.5–7.5 m within 0.2 s. One fell 5 m under gravity from the attacker's floor, bounced and settled 1.6 m from the player at the moment of death. Firing six objects together is consistent with Hibana's X‑KAIROS pellets, not a claymore. The match also fits poorly: these handles appear 2 s before the death, and the player says the claymore was already there.

The roster ID, subtype `cc00`, player report and XYZ support a **Claymore?** marker at the record time. The ID's exact role, object identity, trigger, removal and kill attribution still need independent controls.

## Static reference against observed change

The probe reads no floor plan, mesh or other reference geometry, and reports **no geometry change**. It only asks whether a resting position repeats, to 5 cm, in another round on the same map.

| Single observation | Within 5 s: repeats | Later: repeats |
|---|---:|---:|
| `c01f` | 434/1,304 | 677/2,203 |
| `c003` | 34/209 | 490/733 |
| `e003` | 4/196 | 0/66 |
| `8003` | 0/105 | 0/129 |

Repeating `c01f` and `c003` places are consistent with fixed scene or interaction points (the [Chalet probe](../WALL_STATE_RESEARCH.md#the-adjacent-wall-and-the-possible-rotate) saw the same handles and positions across rounds). `8003` places never repeat, so they behave like round-specific observations. Stationary `8003` handles repeated 0 of 40 times. Repeats can only be found on maps played more than once, so these are lower bounds. None of this says what changed, when, or what a player saw.

## Not established

Entity class or gadget kind; ownership; spawn, removal or destruction; wall, hatch, barricade or smoke state; planter, carrier, plant start, canceled plants or disable progress; anything visible on screen; other builds. The corpus had already been inventoried, so this is exploratory. The [capture list](../CUSTOM_MATCH_CAPTURE.md#4-entity-and-world-state-controls-wanted-2026-12-14) names what would settle each question.

## Reproduce

Run from the repo root in PowerShell. Build the [patched parser](../../README.md#rebuild-the-parser) under ignored `out/` first. The control list is optional: a JSON object in ignored `out/` that maps any of `lair_wall_intact`, `lair_wall_open`, `lair_wall_hatch`, `lair_hardwall_paper`, `lair_movement`, `lair_pitch`, `lair_drone` and `chalet_barrier` to a local `.rec` path. Other labels are rejected, and output holds no paths, names, IDs or handles.

```powershell
python -m research.native.entity_probe --parser out/parser-fix/r6d.exe --controls out/h-controls.json > out/h-entity.json
python -m unittest test_entity_probe
```

Verification on 2026-12-14: the full scan above with seven of eight controls, and eight synthetic tests. No app build, live save or footage check.
