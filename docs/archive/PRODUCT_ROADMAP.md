> **Historical:** superseded by [the current status](../STATUS.md).

# Product roadmap: from replay to deliberate practice

The product should answer three questions quickly: **What changed the round? What can I actually verify? What should I practice next?** Build around a loop: choose a match → find a pivotal moment → inspect evidence → save a practice cue → see whether the pattern repeats.

## P0 — Findings worth reviewing from every saved match

- **Match briefing:** results and data coverage by round, plus two or three contrasting moments: an opening death, a death while ahead, a late-round conversion or an opening pick. Rank by transparent criteria, preserve round/event links, and allow reviewing all moments. A high-priority moment is not a mistake diagnosis.
- **Player and team stats:** rounds recorded, enemy kills and deaths, round wins, opening kills/deaths, opening-pick conversion, deaths while ahead/tied/behind, last-opponent finishes, and headshots per eligible enemy kill. Split by attack/defense, operator and site. Show counts with rate denominators, handle zero opportunities as unavailable, and keep unknown outcomes separate. Treat equal displayed seconds as coarse timing, and avoid treating later revenge kills as verified trades. No KOST, utility success, assists, or clutch claims until the underlying evidence can support them.
- **Replay timeline:** filters for personal, teammate, all-player and objective events; mark observed phase changes and ambiguous clocks; next/previous relevant event; reconnect selection when filters change. Use source order when elapsed time is unavailable. Pin a cue to a specific round and source event.
- **Practice notebook:** local bookmarks, short notes, tags (intel, cover, route, timing, support), and export. Tag a decision hypothesis or practice action rather than judging intent from a kill feed. Preserve notes across reloads and separate unrelated replay identities.

## P1 — Evidence-rich encounter lab

- **Evidence onboarding:** help users author and validate an encounter manifest instead of hand-editing JSON. Pick the source event, mark clips and anchors, show residuals and uncovered periods, and preserve sources separately. Compare before/at/after frames on one playhead; render missing or discontinuous tracks as gaps.
- **Movement:** by-floor routes with a coverage lane per actor. Compare exposure changes, teammate spacing, stops, floor transitions and detours only where their required inputs are observed. Add floor-plan registration for calibrated overlays; record map/build, unit, transform and uncertainty. Use observed versus interpolated encoding and hide metric labels when calibration is absent.
- **Perspective:** independent tabs for POV footage, overhead tracks and evidence notes. To evaluate an angle, visibility, or a trade window, require appropriately synchronized evidence; static geometry alone does not capture destruction, smoke or intel. Start with footage-backed clips: first visible cue, cover at contact, and follow-up. Report missing data explicitly.
- **Capture gate:** follow `docs/CUSTOM_MATCH_CAPTURE.md`; validate a held-out visual anchor, known movement and a floor transition, and operator/drone separation. Validate native actor identities and coverage on a second full 5v5 before enabling native movement badges.

## P2 — Longitudinal improvement

- **Match library and trends:** incremental local index; deduplicate by stable replay identity; compare compatible builds and segments only. Show counts and uncertainty for small groups, handle operator changes and incomplete rounds, and avoid causal rankings such as “this operator makes you worse.”
- **Habits and comparisons:** e.g. opening deaths per eligible attack round or deaths while ahead divided by eligible advantage rounds, not a raw death count. Surface examples behind each trend. Pair a repeated problem with a successful comparable round on the same side or site; explain selection criteria.
- **Practice loop:** let the player mark a cue as a priority, set a measurable short-term target, and review examples from later sessions. Compare against the player’s own baseline before considering community benchmarks. Retain the opportunity to correct an annotation or dismiss a suggestion.

## Release gates and sequencing

1. **This batch:** implement and test the stats engine, timeline navigation/filtering, and local practice notes in parallel. All three must work without footage or additional player input. Keep the current import feature intact.
2. **Integrate:** connect match summaries to the existing local API/UI, add a Match Briefing using the same statistics (no duplicate formulas), and verify one-file selection, a full match, all player choices, and source-linked navigation. Publish a cohesive change only after review and required checks.
3. **Validate on capture:** check synchronized seeking against an independently marked frame, then verify movement reports and native candidates. A synthetic fixture can verify plumbing; it cannot certify a real seek or actor track.
4. **Measure usability:** benchmark first decode, cached player switches, and scrub frame timing separately; no per-tick parser or API calls. Check keyboard operation, empty and partial states, and responsive layout. Keep raw match and footage private on disk.
