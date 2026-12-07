# Match Review workflow and verification

The main job of Match Review is to answer what happened in the selected round, why it is worth reviewing, and where to click to see it. Aim is the dedicated place for comparing placement within a round, across matches, and over time.

See [current status](STATUS.md) for what is implemented and which checks are still open. The acceptance checks below describe expected behavior.

## Round story and coaching

- Lead with three or fewer meaningful moments where available: a plain-language event title, named actors, clock, and before/after player count. An explicit action seeks replay evidence. Give the player-count chart labelled axes and team names; keep the full feed and roster available as secondary detail.
- Present operator pick coverage as counts, grouped roles, and short gaps with relevant operators. Explain that a pick indicates a possible capability, not which gadget was equipped or used.
- Turn positional coaching into seekable moments: widest team spread with sample coverage; isolated player or nearest same-floor teammate; areas with no tracked teammates only where there is a defined footprint and sufficiently complete samples. Distinguish occupancy from vision or control. For defuser support, require known carrier identity; otherwise show that carrier-specific support is unavailable and, where supported, inspect attacker spacing around the plant time without attributing the plant to a player.

## Match context and views

- The replay library groups matches by the browser’s local day, newest first. Start times come from Siege’s match folder timestamp interpreted in the replay host’s timezone. Indexed replay metadata supplies map names; unknown dates and maps stay labeled. Select a match to expand its round file controls.
- On desktop, the day-grouped match list scrolls independently beside the selected match’s round files and **Decode** button. On narrow screens, the selected match controls appear first. **Index all saved matches** builds the Aim index across all dates in the configured replay folder, reports progress, and skips unchanged matches. It does not change the selected Match Review round files. Use **Open Aim analysis** for the resulting across-match trends.
- **Decode Maps** is the replay library. A round marked **Review ready** belongs to the local service’s current decode snapshot and has not changed; opening an unchanged round reuses its parsed data. **Aim ready** is the separate persistent index used for trends. After preparing a match, the app opens **Match Review**. Library indexing reports completed matches and the next destination; single-match preparation uses an indeterminate indicator because the parser does not report percent complete.
- **Match Review** opens a newest-first gallery with one square card per saved match. Each card shows a blueprint banner, map name, local time, and round count. Even a single-round save can be a separate match (for example a custom capture with a distinct Siege match ID). Click anywhere on a card to open the match and use the round rail there. Round-file selection and bulk indexing live in **Decode Maps**. Missing artwork uses a simple banner.

- In Match Review, expose **3D & aim** beside round replay views. Use the selected round, timeline event, and player to choose an indexed encounter, and play it inline while keeping the round rail and match context. Link to filtered Aim for the match/round and give an obvious path to longer-term Aim trends.
- Keep the view selector and main viewport stable when switching between native replay, blueprint and tracks. Preserve playhead, player and known floor. Align actual floor plans only with usable registration; explain the plan/track fallback and avoid presenting an occupancy or navigation grid as rooms.
- Playback controls sit immediately below the map in **Replay**, **Player coaching**, **3D & aim**, and **3D Team Recap**. Native, Blueprint, and Tracks keep the same round playhead and focused player when switching. The 3D encounter controls apply to the encounter window; Team Recap can play either the full round or highlights. **Custom 3D** also puts its raw-tick controls below the scene, on a separate timebase.
- **Player coaching** exposes Findings, Rounds, Spacing, Heatmap, and Picks as tabs. Both charts use the analysis panel width. The spacing chart shows the playhead and can seek directly; the round slider provides keyboard access to the same playhead. Selecting a heatmap player highlights them and returns the map to automatic floor follow, including supported held poses.
- **Replay** exposes Timeline, Event detail, and POV watchlist as separate evidence views beside the map. Selecting a timeline event opens its detail.
- **Team analysis** separates Openings, Trades & spacing, and Round comparison; common side/site filters stay above those views.
- Open [**Custom 3D**](CUSTOM_3D.md) for a decoded Custom round to inspect raw replay ticks, separate gadget candidates, or pin a manual wall/hatch note.
- **Tracks** draws its longer movement trails over a dim registered blueprint when available; a grid is used for unregistered or missing floor plans. In Aim’s Orbit and Tactical views, fighter markers and recorded direction guides can draw over walls for review; this is not the reconstructed first-person view or evidence of visibility.
- Check Three.js body, badge, ground-ring and camera framing scales against native metres and floor height. Keep operator identity readable independently of the size of the physical marker. Compare map with and without registered geometry, first-person and tactical camera modes, and an event on a different floor.

## Acceptance

- Read a turning point without decoding two chart traces, then seek directly to it. Operator coverage answers what the picks could bring at a glance.
- Seek to a team spacing observation and see the corresponding clock and coverage. Unknown positions, room coverage and carrier identity remain unknown.
- Switch among replay views while watching the same round, then open a 3D encounter without leaving Match Review. Opening dedicated Aim retains match/round context where appropriate.
- Check a narrow and a desktop layout, a map with registered sheets and an unavailable/unregistered map, and a match requiring an Aim index update. Run frontend tests/build and Python tests if backend analysis changes.

## Try it with a saved match

1. Follow the [local replay setup](../README.md#native-replay-and-coaching). Make sure the match is indexed in **Aim**, then open **Match review** and select it. Use **Update matches** if the index is stale.
2. Open a round and select an elimination in the timeline. Switch between **Native**, **Blueprint**, and **Tracks**: the round clock and selected player should stay put. The transport sits under all three views; verify ±5 s and speed remain available on a phone. With an aligned blueprint installed, check that the pawn markers stay in the same location; without one, expect a labeled grid.
3. In the same round, open **3D & aim**. Check the selected encounter, switch to Tactical and a reconstructed player view, and compare the placement panel against the replay. The focused Aim link opens that encounter; the main Aim tab opens the current round, with a separate path to trends.
4. Open **Coaching → Player & team positions** and jump to the widest observed spread or an isolated death if available. Check the highlighted players and clock. Open **Operator pick coverage** to compare role counts and picks. At a timed plant, inspect attackers if at least two tracks are supported; carrier-specific help remains unknown.
