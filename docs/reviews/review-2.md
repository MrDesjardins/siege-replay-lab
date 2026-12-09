# Review 2 — independent UI/UX scoring (GPT-6.2 Sol, read-only)

Scores: visual clarity 7, navigation 6, map/playback 5, coaching 6, team/opponent 7, evidence/trust 7, accessibility/polish 6.

## Prioritized fixes and acceptance checks
- **Visual clarity (P1):**
  - On phones, move the Replay event detail into a secondary disclosure and trim the chrome above the map. In replay-r2-phone-light.png the canvas header starts around y=542.
  - Collision-check the fallback badges and cross-floor labels along with the names; the badges are currently 11 px (NativeReplay.tsx:511, :154).
  - Pass: score, round and clock are readable within 3 s at both sizes. R2 labels and badges stay inside the canvas without overlapping. Every label is at least 12 CSS px.
- **Navigation (P1):**
  - Jump using the finding's event ID and the victim's floor, with no fallback to another player (App.tsx:666, coaching.py:1431).
  - On phones, keep a compact summary of the selected finding beside or right under the map, ahead of the roster.
  - Add named floor switches for the victim, the killer and both relevant teammates. The roof teammate is missing from the highlight list.
  - Scope the shortcuts and transport to the visible Native map; they still intercept keys on Blueprint and Tracks.
  - Pass: Enter or tap on R4 1:39 at 390 px shows the 2F death, the killer and the explanation together. PnutdaSqrl is one named Roof action away. An untimed finding leaves the playhead where it is.
- **Map / playback (P0):**
  - Heading arrows are mirrored. Project heading through the same XY transform as positions; the y-flip is the likely cause (NativeReplay.tsx:100).
    - *Resolved 2026-12-08:* the root cause was the projection, which drew world +y downward and mirrored the whole map and blueprint. 2D views now draw +y up; see [Decisions](../DECISIONS.md#2026-12-08--draw-2d-maps-with-world-y-up-like-the-ubisoft-blueprints).
  - Break a trail when the player leaves the floor, even for a return within 1.5 s (nativeTracks.ts:252). Do not bridge short floor excursions.
  - Distinguish observed, interpolated, held and unavailable heading and position.
  - Use one event reference and one clock for markers, cards and jumps. The R1 post-plant death card says 0:38 while the HUD lands on 0:36.
  - (P1) Reuse the cleaned tracks throughout; the hot-path helpers re-clean them (nativeTracks.ts:146).
  - (P1) Make timeline event markers individually selectable and focusable; they are `aria-hidden` spans today.
  - Pass: the R4 1:39 killer arrow points along the kill bearing. A 1F→2F→1F trip and a 10 s gap draw no bridge. The R4 0:42 cross-floor kill shows both endpoints. The R1 plant reads 0:45 everywhere. Scrub p95 is under 50 ms.
- **Coaching (P1, after the P0 bugs below):**
  - Show explicit "Unavailable" values and the age of held samples.
  - Deduplicate evidence and threshold rows; "Trade window" is shown twice (NativeCoaching.tsx:300, findingsFormat.ts:138).
  - Make the player scope honest: "Findings for noSleep" lists all round findings. Use "For you" and "Whole round" tabs, or retitle.
  - Missing tracks must never produce "0 m travelled" or a negative verdict.
- **Team / opponent (P1):**
  - Show per-round lineups or pick frequencies; only the first lineup in each cohort appears today (NativeTeamComparison.tsx:32).
  - Show named role coverage.
  - Show opening conversion with its own denominator (wins after an opening pick, out of rounds with an opening pick).
  - Show traded deaths out of eligible deaths.
  - Compare spacing only over the same phases and coverage.
  - Pass: Hookah Attack shows enemy 1/2 wins after an opening pick, your team with no opening picks, both enemy lineups, and "No comparable rounds" for an empty cohort.
- **Evidence / trust (P1):**
  - Show expected versus mapped pawns, not a hard-coded /10 (EvidenceBadges.tsx:5).
  - Show eligible sample counts, skipped checks, and held versus observed data.
  - Pass: Coastline shows 10/10 and 6 rounds. A 9-player round shows 9/9. A round with no eligible yaw reads "not assessed".
- **Accessibility (P1):**
  - Remove the row-wide opacity on dead players; it drops contrast to 2.3:1 in light and 3.0:1 in dark (NativeReplay.css:286).
  - Derive the spacing-chart strokes and legend from one mapping; the solid/dashed teams are reversed when the recorder is team 0 (NativeCoaching.tsx:187).
  - Honour reduced motion in the jump scroll, which forces smooth scrolling today (App.tsx:704).
  - Expose the roster's speed and nearest-teammate details to assistive tech.
  - Pass: text contrast is at least 4.5:1, there is no animated jump under reduced motion, and nothing clips at 390 px.

## Coaching correctness bugs
1. **P0 KOST:**
   - Unverified plant credit still counts. R1 credits defender PnutdaSqrl and R6 credits defender seqzro with the plant, so both show 5/6 instead of 4/6 confirmed (coaching.py:762).
   - Fix: keep the reported actor as provenance, and leave it out of confirmed KOST (or show confirmed and "with unverified objective" separately).
2. **P0 site geometry:**
   - Keep the match-wide footprint for building entry, but use round- or site-specific setup geometry for pressure and roam (coaching.py:1558, :1839). Kitchen rounds R3 and R6 currently use the 2F centroid.
   - In R3 this changes first pressure from shootusbootus at 2:00 to WamaiAssSweat at 2:33. It also changes noSleep's death distance from 21.66 m to 14.15 m, which removes the >15 m roam flag.
   - Setup centroid: defender positions during the round's own prep, on the floor of the round's site.
3. **P0 alive counts** (coaching.py:685):
   - Update both teams after every elimination. R5's final lead stays 3v1 at 0:32 after a kill makes it 2v1.
   - A post-plant 1v0 is not a playable man advantage while the defuse is pending (R6).
   - Teamkills must remove the victim from their own team (Bank R6: RandomGamezs killed noSleep).
4. **P1 isolation precision:**
   - Use the pose anchored to the event where available. Expose held poses and their ages: at R4 1:39 the victim pose is 2.77 s old and the roof pose 1.51 s old (coaching.py:275, :862).
5. **P1 clocks and missing data:**
   - A synthetic first kill after the plant still produces an `action` opening card.
   - A no-entry round that ends at 2:11 is told it missed the 1:00 checkpoint it never reached. Fix: "checkpoint not reached".
   - Empty tracks return zero movement, and a 10 s gap lowers average speed. Use covered time for measured movement (coaching.py:1069, :424).
   - The late-rotation copy should describe where the defender was at the checkpoint, without claiming they arrived.
