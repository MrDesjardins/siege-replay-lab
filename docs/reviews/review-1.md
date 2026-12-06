# Review 1 — independent UI/UX scoring (GPT-6.2 Sol, read-only)

The reviewer could not view images directly. It used pixel sampling, OCR, the source code, and findings recomputed from `out/native/*.json`.

## Scores
| Category | Score | Why |
|---|---:|---|
| Visual clarity | 5 | The map competes with the evidence column. The 2F footprint fills only about 9.7% of the canvas. Labels have no collision handling. The clock is 12 px and nearby text is smaller (NativeReplay.css:38). |
| Navigation | 5 | The phone finding jump lands on 1F for a 2F death that has a roof teammate. The jump handler keeps no selected explanation (App.tsx:673). |
| Map / playback | 5 | Interpolation and trails bridge gaps (nativeTracks.ts:97). Cross-floor kill lines disappear (NativeReplay.tsx:292). The HUD clock ignores the plant reset (nativeTracks.ts:56). |
| Coaching | 4 | Cards omit structured evidence, per-finding limits and round labels (NativeCoaching.tsx:25), and real findings contain material errors. |
| Team / opponent | 5 | Analysis reports next picks rather than trades. Native spacing and role coverage sit outside the comparison. |
| Evidence / trust | 4 | The header uses the legacy feed coverage, so it says "Positions unavailable" beside a "Validated" badge (App.tsx:779). The badge shows no checks or provenance. |
| Accessibility / polish | 4 | Map inspection is mouse-only (NativeReplay.tsx:511). Coaching text goes down to 8.5 px (NativeCoaching.css:111). Light `--faint` on white measures 3.0:1. In light theme the top bar, shared panels and canvas stay dark (styles.css:117, 273, 2983). |

## Prioritized fixes
- **Visual (P1):**
  - Show the match result, round and replay clock in one compact strip above a map-first layout. On phones, collapse match setup after decode and move event evidence into a secondary pane or disclosure.
  - Fit the map to stable bounds per floor, with a "Fit all" control and a metre scale.
  - Avoid label collisions: give priority to focused and event players, and move overflow labels to a roster or callout.
  - Use tabular figures, and keep text at least 12 CSS px after scaling.
  - Pass: result, round and clock are readable within 3 s at both target sizes, and R2 labels do not overlap.
- **Navigation (P1):**
  - Persist the selected finding and its event and floor context (App.tsx:354, 673; NativeCoaching.tsx:25).
  - On a jump, bring the map and explanation into view together, keep the card selected, and list off-floor players by name with floor switches.
  - Put shortcut help next to playback, and scope playback keys to the visible Native view (App.tsx:567).
  - Pass: activate the R4 1:39 finding by keyboard and by touch, and see the 2F death, the roof teammate, the killer and the explanation together.
- **Map / playback (P0):**
  - Preserve gaps before the 5 Hz resampling (extract.py:347), and share one documented gap rule across sampling, trails and coaching.
  - Break trails on floor changes. Distinguish observed, interpolated and unavailable heading.
  - (P1) Drive the HUD and markers from one phase-aware clock (R1 plant resets to 0:45).
  - (P1) Show both endpoints of cross-floor kills with floor labels. Make clustered markers individually selectable.
  - (P1) Pre-clean tracks once per payload, and do not redraw the hidden map while Coaching is shown (App.tsx:1100).
  - Pass: an injected 10 s gap produces no bridge, and scrubbing stays under 50 ms p95.
- **Coaching (P0/P1):**
  - Fix the bugs listed below.
  - Replace the long stack with a short ranked list, with the selected finding's detail next to playback. Move spacing, heatmaps, lineup coverage and the round list into reachable subsections.
  - Replace the silent top-ten cut with "Show all (N)".
  - Each finding's detail shows round, phase and clock, evidence numbers and thresholds, why it matters, a specific limit, and the method or source.
  - Show missing measurements as "Unavailable", never 0 and never a negative verdict.
  - Pass: at 1440×900 the map and the first finding are visible together, and all 18 R2 findings are reachable.
- **Team / opponent (P1):**
  - Add a site × side comparison in TeamBriefing.tsx:29, joining native team stats, spacing and roles (coaching.py:1359). Show both lineups, role coverage, spacing, opening conversion, and trade counts with denominators.
  - Pass: on Hookah/Billiards, compare attacking rounds for both teams with sample sizes and clickable rounds. When none exist, show "No comparable rounds".
- **Evidence / trust (P0):**
  - Use native validation in the header, and label the event feed separately (App.tsx:779, CoverageBadges.tsx:11).
  - Replace the footer (App.tsx:1201) with a compact native evidence disclosure: per-round checks, source and build, and caveats (native_tracks.py:483).
  - Pass: the header shows "Native tracks validated · 10/10", the disclosure shows all 6 rounds, and "Visibility not recorded" stays distinct.
- **Accessibility (P1):**
  - Theme the top bar, panels, selected controls and canvas for light mode.
  - Fix muted-text contrast so it reaches 4.5:1 in both palettes.
  - Add a focusable player list with the same details as map hover.
  - Tell teams apart by shape or line pattern in the map, legend and spacing chart.
  - Pass: no overflow, clipping or jitter at 390 px in any mode.

## Coaching correctness bugs
1. **P0 isolation** (coaching.py:773):
   - Dead teammates are counted. In R2 at 1:27, `shootusbootus`, dead 1.6 s earlier, counts as nearest at 4.41 m; the nearest living teammate was 20.66 m away.
   - A missing victim position is treated as isolation. In R6 at 1:59, the card says "isolated (no teammate sample)".
   - Fix: track the nearest living same-floor teammate and the nearest living teammate overall separately, and keep "unknown" separate from "isolated".
2. **P0 the 3.27 m finding:**
   - In R4 at 1:39, noSleep was on 2F and PnutdaSqrl was on the Roof, 3.27 m away horizontally. The nearest living same-floor teammate was 26.81 m away. The title drops the floor (coaching.py:1215), and the explanation calls the death "untradeable" (coaching.py:110), which geometry cannot prove.
   - Fix: show both distances with their floors, plus the separate feed fact "no trade within 5 s".
   - Reword roam and rotation copy as "distance from the inferred setup centroid" (coaching.py:114), and exclude dead defenders from rotation checks (coaching.py:984).
3. **P0 man advantage:**
   - R2 Defense shows "converted 3v0" at 1:29, but the count at that time was 4v3. The simulation overwrites `at` (coaching.py:633).
   - Fix: store the first, peak and final states, each with its own timestamp.
4. **P0 tempo:**
   - Tempo uses the current round's prep cells (coaching.py:863), but the docs specify the footprint from all rounds. With the documented footprint, R3 `shootusbootus` enters at 104.15 s (2:01, on pace).
   - Fix: use one footprint everywhere. Separate "no coverage" from "missed checkpoint". When no entry is found, a jump must not seek an unrelated midpoint (App.tsx:673).
5. **P0 post-plant:**
   - The R1 plant is at 0:45 (t=158.99), but the tempo card shows 1:06 (coaching.py:869).
   - Post-plant findings are labelled "action" (coaching.py:1100).
   - KOST credits plants to defenders (coaching.py:675). Fix: mark objective credit as unverified.
6. **P1 trades and clutches:**
   - In `D→A, D→B, C→D`, one avenging kill is counted as two trade kills (coaching.py:488).
   - Ties are sorted by name, which reverses feed order (coaching.py:448).
   - Unknown clutch outcomes are treated as high-severity losses (coaching.py:1178); they should be neutral.
