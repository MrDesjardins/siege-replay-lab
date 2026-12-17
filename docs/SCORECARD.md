# UI/UX scorecard

Target: every category at least **8/10**. Scores come from an independent reviewer who sees screenshots of the real match (desktop 1440×900 and phone 390×844, light and dark) and reads the UI source. The builder does not score their own work.

| Category | What earns an 8 |
|---|---|
| Visual clarity | One focal point per view (the map in Replay). Match result, round and clock are readable in 3 seconds. Clear type scale, numbers use tabular figures, nothing smaller than 12 px. |
| Navigation | Round, floor and view switching are obvious and the current state is always visible. Jumping from a finding keeps the map, the players involved and the explanation together. Keyboard shortcuts are discoverable. |
| Map / playback | All 10 native tracks play smoothly with heading, floors, deaths and kill lines. Scrubbing is instant and the timeline shows event markers. There are no unsupported bridges across gaps, and units (metres) are stated. |
| Coaching | Covers individual position, team position, tempo ("too slow / rushed"), operator gaps, trades and KOST, using analyst concepts with sources. Every finding has a timestamp, evidence numbers, why it matters, and its limits. |
| Team / opponent review | Lineups, roles, spacing and opening and trade outcomes are compared for both teams on equivalent sides and sites. |
| Evidence / trust | Provenance, validation results and decoder caveats are visible but unobtrusive. Observed, inferred and unavailable data are clearly separated. Nothing is invented. |
| Accessibility / polish | Contrast is at least 4.5:1, teams are told apart by shape as well as colour, focus rings are visible, the app works from the keyboard, it respects reduced motion, and it has no horizontal scroll at 390 px. There are no overlaps or jitter. |

## History
- Baseline (previous heuristic pass, imported sample tracks): visual clarity 7.5, navigation 7, map/playback 6, coaching 7, team/opponent 7.5, evidence/trust 8, accessibility/polish 6.5.
- Review 1 (GPT-6.2 Sol, native tracks build): visual clarity 5, navigation 5, map/playback 5, coaching 4, team/opponent 5, evidence/trust 4, accessibility/polish 4. Details: docs/reviews/review-1.md.
- Review 2 (GPT-6.2 Sol, after fix round 1 + polish): visual clarity 7, navigation 6, map/playback 5, coaching 6, team/opponent 7, evidence/trust 7, accessibility/polish 6. Details: docs/reviews/review-2.md.
- Review 3 (GPT-6.2 Sol, after fix round 2): visual clarity 7, navigation 7, map/playback 7, coaching 7, team/opponent 8, evidence/trust 7, accessibility/polish 7. Details: docs/reviews/review-3.md.
- Review 4 (GPT-6.2 Sol): visual clarity 7 (provisional), navigation 7, map/playback 7, coaching 7, team/opponent 8, evidence/trust 7, accessibility/polish 7. Details: [review-4](reviews/review-4.md).
- Review 5 (Crowbot GPT-6.2 Sol, baseline `1a92051`): visual clarity 6.5 (provisional), navigation 6, map/playback 7, coaching 7.5, team/opponent 8, evidence/trust 7, accessibility/polish 6.5 (provisional). Only team/opponent met the target. The reviewer used source and saved-match browser observations without direct screenshot inspection. See the [all-page audit and improvement plan](reviews/review-5.md).
- [Review 6](reviews/review-6.md) records the builder's audit and acceptance checks. Independent scoring remains open.
