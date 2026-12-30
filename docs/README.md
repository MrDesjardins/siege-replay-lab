# Siege Replay Lab documentation

- **Current rendering priority** - [Chalet basement rebuild](CHALET_BASEMENT_REBUILD.md) with landmark traces, asset briefs and visual review gates.

- [Detailed map packs](research/DETAILED_MAP_PACKS.md) (authoring, registering, testing, capturing), [common props](research/maps/COMMON_PROPS.md) and the [floor-scale fit](research/FLOOR_SCALE_FIT.md), and the [mutation checks](research/RENDERING_MUTATIONS.md) on the rendering tests. Placement notes: [Bank](research/maps/BANK_PLACEMENT.md), [Border](research/maps/BORDER_PLACEMENT.md), [Calypso](research/maps/CALYPSO_PLACEMENT.md), [Fortress](research/maps/FORTRESS_PLACEMENT.md), [Outback](research/maps/OUTBACK_PLACEMENT.md), [Chalet upper floors](research/maps/CHALET_PLACEMENT.md), [Kanal](research/maps/KANAL_PLACEMENT.md), [Oregon](research/maps/OREGON_PLACEMENT.md), [Villa](research/maps/VILLA_PLACEMENT.md), [Clubhouse](research/maps/CLUBHOUSE_PLACEMENT.md), [Coastline](research/maps/COASTLINE_PLACEMENT.md), [Consulate](research/maps/CONSULATE_PLACEMENT.md), [Kafe](research/maps/KAFE_PLACEMENT.md), [Lair](research/maps/LAIR_PLACEMENT.md), [Nighthaven](research/maps/NIGHTHAVEN_PLACEMENT.md)

- [Chalet Detailed 3D pilot results](research/RENDERING_PILOT.md) and [basement prop placement](research/CHALET_BASEMENT_PLACEMENT.md)

- [3D rendering quality plan](RENDERING_QUALITY.md) / [Visual guide](RENDERING_VISUALS.md) / [Accuracy protocol](RENDERING_ACCURACY.md) / [Parallel assignments](RENDERING_HANDOFF.md)

## Start here

- [Decode speed plan and Rust decision criteria](DECODE_SPEED.md) and [measured decode performance and equivalence](research/DECODE_PERFORMANCE.md)

- [Replay activity, smoke marks, room labels and map checks](research/REPLAY_SCENES.md)
- [Gadget discovery plan, operator controls and results](research/GADGET_DISCOVERY.md) — how possible uses are located and which effects remain unknown
- [Supported game builds](research/GAME_BUILDS.md) - what is read on each build, and how to check a new one after a game update
- [Public league replay collection](research/PUBLIC_REPLAYS.md) — `out/public-replays/MatchReplay/` holds 795 catalogued round files plus local exceptions. The original case index covers only the first batch.
- [Incoming replay triage](research/REPLAY_INTAKE.md) — reproduce a report with saved files and turn it into a regression case

- **[Delegate replay work](REPLAY_HANDOFF.md)** ? copy-ready prompt, independent assignments, regression cases and release checks
- [Install the Windows app](INSTALL.md) - download, SmartScreen, first launch, updates, data folders and troubleshooting
- [Run the app and rebuild the parser](../README.md)
- [Releasing](RELEASING.md) - tag-driven GitHub Actions build, local builds, and update testing
- [Distribution, data folders and the launcher](DISTRIBUTION.md) — installed vs. source paths, replay-folder detection, token guard and launcher flags
- [Current status and priorities](STATUS.md) — what exists, what has been checked, and what still needs evidence
- [Siege Custom Match checklist](CUSTOM_MATCH_CAPTURE.md) — exactly what to capture and send back
- [Decisions](DECISIONS.md) and [known issues](KNOWN_ISSUES.md) — rationale, limitations, and reopen criteria

## Use and verify the app

- [Match Review walkthrough](MATCH_REVIEW.md), [coaching formulas](COACHING.md), [cross-match death patterns](DEATH_PATTERNS.md), [typical setups](TYPICAL_SETUPS.md), and [review scorecard](SCORECARD.md)
- [Aim reconstruction and test walkthrough](AIM_REVIEW.md), [Aim API](AIM_API.md), and [Lair encounter example](LAIR_ENCOUNTER_REVIEW.md)
- [Decode diagnostics](DECODE_DIAGNOSTICS.md) — optional scoreboard, clock and parser evidence for one decoded round
- [Live Review](LIVE_REVIEW.md) and [3D Team Recap and clips](ROUND_RECAP.md)
- [Custom 3D inspection](CUSTOM_3D.md) — raw-tick movement, pitch, gadget candidates, and manual annotations
- [Import annotated encounters and anchored POV](ENCOUNTER_IMPORT.md)
- [Review 6 · Rewind the setup, UI audit and team plan](reviews/review-6.md) and [previous review](reviews/review-5.md)

## Research and reference

- [Scoreboard, clock and parser validation](research/REPLAY_FOLLOWUP.md)
- [Scoreboard reader: interface, joined fields and unexplained disagreements](research/SCOREBOARD_READER.md)
- [Parser reliability: partial rounds, winners, objective actors and the consumer contract](research/PARSER_RELIABILITY.md)
- [Candidate tick clock: interface and comparison with the current clock](research/TICK_CLOCK.md)
- [Match metadata and duplicate flags: header facts, inferred time and copy candidates](research/MATCH_METADATA.md)
- [Entity and world-state candidates: inventory, event windows, labelled controls and what is not established](research/ENTITY_WORLD_STATE.md)
- [Unused replay fields, tick table investigation and implementation plan](research/REPLAY_INVENTORY.md)
- [Standing still in saved replays](research/STILL_POSITIONS.md) — why silences are not missing data, and what uses that
- [Why saved rounds fail track validation](research/VALIDATION_FAILURES.md) — causes by count, the fixes, and what is still open
- [Recording coverage](RECORDING_COVERAGE.md), [replay metric inventory](REPLAY_METRIC_INVENTORY.md), [native format](research/NATIVE_FORMAT_SPEC.md)
- [Vertical aim and health investigation](research/AIM_PITCH_AND_HEALTH.md) — pitch coverage in match review and candidate health properties in saved rounds
- [Stance in saved replays](research/STANCE.md) — Oregon control, the candidate standing/crouched/prone field, and the labelled gated display
- [Rappel and vertical descent](research/RAPPEL.md) — the Kafe descent, the inferred-rappel rule, and what is not decoded
- [Replay improvement backlog](REPLAY_OPPORTUNITIES.md) — what can be built from existing evidence, and what still needs validation
- [Container audit](research/native_audit.md), [earlier raw-byte findings](research/FINDINGS.md), and [earlier corpus audit](research/CORPUS.md)
- [3D detail implementation plan](research/MAP_DETAIL_PLAN.md), [floor queue](research/MAP_DETAIL_QUEUE.md) and [206 inspection tasks for all 27 maps](research/map-detail/README.md)
- [Room names, bomb spots and the wall comparison](research/ROOM_LABELS.md)
- [Vector 2D floor plans and the sheet scale audit](research/MAP_SVG_PLAN.md)
- [3D map generation](research/MAP3D.md), [blueprint prop evidence](BLUEPRINT_PROPS.md), and [wall-state experiments](WALL_STATE_RESEARCH.md)

## Historical context

- Original [engineering plan](archive/PLAN.md), [product roadmap](archive/PRODUCT_ROADMAP.md), [spatial integration plan](archive/NEXT.md), and [movement probe notes](archive/MOVEMENT.md)
- [Earlier Aim plan and probe log](archive/AIM_ANALYSIS_PLAN.md)
- [UX audit](UX_REVIEW.md) and review notes [1](reviews/review-1.md), [2](reviews/review-2.md), [3](reviews/review-3.md), [4](reviews/review-4.md)

Update the linked topic page first when a finding or behavior changes, then summarize the status in the ledger. See [project instructions](../AGENTS.md).
