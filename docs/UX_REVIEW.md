# Replay workbench UX audit

Heuristic review of the existing app, using the decoded-round and encounter screens. These are product judgments, not user-study scores.

| Criterion | Finding | Change or next check |
| --- | --- | --- |
| First useful action | Match analysis and team metrics pushed round playback below the fold. | Default to Replay with timeline and floor plan; move match-level work into Analysis. |
| Visual hierarchy | A floor-plan-shaped placeholder occupied the position of the most valuable visual. | Make official map references the dominant visual, even when tracks are absent. |
| Task flow | Opening a cited fight could require scrolling past multiple unrelated panels. | Switch back to Replay and focus the timeline when jumping from analysis or notes. |
| Recognition over recall | Bomb-site names had no visual context. | Display site, map identity and Ubisoft blueprint sheets together; keep source attribution visible. |
| Progressive disclosure | Import details, citations, and notebook controls competed with replay navigation. | Separate Replay, Analysis, and Notes & evidence; keep selected round and cue across views. |
| User control | Floor selector was unusable without decoded movement. | Add independent sheet selection, fit/zoom, and full-size opening for the reference plan. |
| Trust | Grid paths could be mistaken for paths registered on a real map. | Separate Blueprint and Tracks views; do not overlay until map/build-specific registration is verified. |
| Error recovery | Missing assets and unknown map IDs could look like a dead end. | Show install and official download paths, and distinguish inferred map identity. |
| Keyboard and screen readers | More panels required more tab stops; activating a source link did not move focus to the evidence. | Use native buttons and labelled controls and focus the evidence on cross-view jumps. Verify keyboard navigation and focus order in-browser. |
| Responsive readability | Dense data appeared before round evidence; a zoomed plan needs a contained viewport. | Map and event panels stack on narrow screens; keep plan scrolling inside its viewer. |
| Feedback and latency | Match loading is explicit; map assets can fail independently. | Keep replay functional without maps; load only the active sheet, and show fallback if missing. |
| Remaining UX work | Team analytics lack deeper comparison graphics, and synchronized POV has not been validated against real footage. | Test with a player reviewing one loss and one win; measure time to first useful finding, keyboard completion and mobile legibility before tuning visuals further. |
