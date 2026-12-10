# Siege Replay Lab

A local replay workbench for Rainbow Six Siege X. Open saved `.rec` rounds, replay the tracked action across floors, and follow a coaching finding back to the moment that produced it. Review a single fight in 3D, compare patterns across matches, or export selected round highlights as a clip.

[Run locally](#run-the-local-analysis-service) · [Documentation](docs/README.md) · [Current status](docs/STATUS.md)

## Screenshots

### Reconstruct a fight in 3D

Scrub from contact to elimination and switch among orbit, tactical, reconstructed player views, and chase. The evidence panel connects heading samples, floor differences, and nearby teammate positions to replay time. [Explore the encounter workflow](docs/AIM_REVIEW.md).

![3D encounter on Coastline showing six tracked players, extruded walls and partitions, heading overlays, and an evidence panel](docs/screenshots/encounter-review.png)

### Switch cameras at the same replay moment

The Three.js theater renders the same contact from eye level, overhead, and behind the tracked player. The floor plan, player poses, and heading overlays stay tied to the replay moment. **Your view** uses reconstructed pose and an assumed eye height.

**Your view** shows where the opponent sits relative to the player’s recorded heading and observed pitch.

![Reconstructed player-eye view with an opponent avatar, textured floor plan, and heading and pitch readout](docs/screenshots/encounter-your-view.png)

**Tactical** shows all six tracked players at contact. Solid walls and striped breakable partitions frame the scene, and the four players outside the selected encounter are dimmed. **Chase** shows the same setup from behind the player.

<p>
  <img src="docs/screenshots/encounter-tactical.png" alt="Tactical overhead view of six tracked players inside solid walls and striped breakable partitions" width="49%">
  <img src="docs/screenshots/encounter-chase.png" alt="Chase camera behind the tracked player, looking toward the opponent" width="49%">
</p>

### Compare contact and elimination headings

Filter by side, operator, distance, or movement. Hollow markers show recorded heading at contact, filled markers show heading at the elimination, and rings identify headshots reported by the kill feed. The silhouette uses an equal-eye-height model. The replay provides no bullet-impact coordinates. [Read the measurement and coverage rules](docs/AIM_API.md#6a-looking-at-contact-vs-heading-at-elimination-tiera7).

![Heading placement chart showing paired contact and elimination markers around a scaled silhouette](docs/screenshots/heading-placement.png)

### Compare players across shared matches

Compare players on the exact saved matches they share, or switch to all histories. This demo shows how the comparison reports missing timing data while keeping the shared matches visible. [Explore Aim Compare](docs/AIM_REVIEW.md#compare-time-to-align).

![Aim Compare with two fictional players, the Shared matches filter, and explicit unavailable timing values](docs/screenshots/player-comparison.png)

### Find a round worth reviewing

Start with player stats and review prompts, then open the event that prompted the question. Use the round timeline to switch between personal, teammate, and objective events while preserving source order. [Explore Match Review](docs/MATCH_REVIEW.md).

![Match briefing with player stats and clickable prompts for a death while ahead and an opening pick](docs/screenshots/match-briefing.png)

![Round timeline with event markers and personal, teammate, and objective filters](docs/screenshots/round-timeline.png)

### Review team openings and opponent picks

Filter by side, site, or stack members to see how often your team converted an opening pick and which operators opponents brought.

![Team and opponent review showing opening-pick conversion, stack filters, and opponent operator picks](docs/screenshots/team-opponent-review.png)

The gallery uses fictional players and synthetic replay data. The 3D demo uses schematic walls over a Coastline floor plan. The Match Review panels are from an earlier layout.

## From a saved round to a review

1. **Decode the rounds you want.** Select specific replay files in **Decode Maps** and open **Match Review**. The inventory distinguishes rounds that are ready to review from rounds that still need decoding. [Match Review walkthrough](docs/MATCH_REVIEW.md).
2. **Follow the round across views.** Switch among native playback, registered blueprints, coaching, and Team Recap with a shared elapsed playhead. Inspect floor transitions, tracks, health when available, and gaps in coverage. [Recording coverage](docs/RECORDING_COVERAGE.md).
3. **Investigate a turning point.** Open a finding about an opening pick, untraded death, spacing, or rotation and seek to its supporting evidence. Save a practice cue with its round and event context. [Coaching metrics and formulas](docs/COACHING.md).
4. **Compare repeat patterns.** Index saved matches in **Aim** to see trends and compare recorded time to align across players. **Compare** starts with exact matches shared by the selected players. [Aim Compare](docs/AIM_REVIEW.md#compare-time-to-align).
5. **Create a recap.** Use **3D Team Recap** to preview chapters and export a local clip of selected moments. **Live Review** can follow newly readable saved rounds between games. [Team Recap and clips](docs/ROUND_RECAP.md) · [Live Review](docs/LIVE_REVIEW.md).

## Run the local analysis service

On Windows, install Python 3.10+, Node.js and npm. On a clean clone, [build the local parser](#rebuild-the-parser) first.

```powershell
python -m pip install -r requirements.txt
npm.cmd --prefix ui ci
npm.cmd --prefix ui run build
```

Optional map sheets and operator icons come from the local asset installers. If you install them after building, run the build again.

```powershell
python research/fetch_blueprints.py
python research/fetch_operator_icons.py
```

Point the service at the folder containing your saved match folders.

```powershell
python server.py --root "C:\Program Files (x86)\Ubisoft\Ubisoft Game Launcher\games\Tom Clancy's Rainbow Six Siege X\MatchReplay"
```

Open `http://127.0.0.1:8765`. To try the synthetic 3D encounter without a replay library, use the [Aim fixture walkthrough](docs/AIM_REVIEW.md#how-to-test).

## Native replay and coaching

Replay tracks, kill-feed reports, and derived metrics carry different kinds of evidence. The replay keeps elapsed round time separate from the displayed countdown and leaves gaps where track coverage is missing. Registered floor plans provide spatial context. Exact first-person visibility and shot trajectories remain unknown.

The [recording coverage audit](docs/RECORDING_COVERAGE.md) documents the saved-match checks. The [metric inventory](docs/REPLAY_METRIC_INVENTORY.md) lists decoded signals and derived measurements, and [known issues](docs/KNOWN_ISSUES.md) tracks open limitations.

```powershell
curl.exe "http://127.0.0.1:8765/api/matches/<id>/native?round=2"
curl.exe "http://127.0.0.1:8765/api/matches/<id>/coaching"
python smoke_api.py "<match-folder-name>" --expect-rounds 6 --expect-players 10
```

## Review a match

Use the same local `r6d.exe` built above. Open PowerShell here:

```powershell
python review.py 'C:\path\to\Match-folder'
python review.py 'C:\path\to\Match-folder' --probe
```

The default player is the recording player. Use `--player 'ExactUsername'` to change it and `--out 'C:\path\to\output'` to choose where results go.

- `review.md`: a POV watchlist with round clocks, sites, operators, attack spawns, opening picks, and the live player counts inferred from the kill feed. Open the match in Siege, switch to your POV, and start roughly 15–20 seconds before the cue. For deaths, note your route, last confirmed intel, cover, and who could see the same fight. Use a free camera or teammate POV to check spacing.
- `review.json`: the same underlying personal event and round context for future tooling.
- `match.json`: full parser output. Match results in the watchlist use changes in the score rather than the parser's winner flags. Defuser attribution is unreliable in the sample build.
- `probe.json` and `raw/` (`--probe`): raw byte-pattern evidence, including roster IDs, candidate vector offsets and counts. This option writes one decompressed binary per round (390 MiB total for the sample match).

## Movement research

The encounter panel supports [importing calibrated annotations and explicit clock anchors](docs/ENCOUNTER_IMPORT.md) for a selected fight. You can also attach local POV footage for anchored seeking. The footage stays in your browser; imported annotations are separate from native replay positions.

The native decoder mapped all ten players in each round of a six-round Coastline match. That saved-match check does not establish frame-level accuracy against footage. See [recording coverage](docs/RECORDING_COVERAGE.md) for broader validation and gaps, or [the original movement findings](docs/archive/MOVEMENT.md) for the earlier candidate-byte research.

The [three Lair Custom controls](docs/research/LAIR_MOVEMENT_CONTROL.md) exposed false snapshot starts. The player annotated a floor transition, a pitch sweep and separate drone movement. For local inspection without a playback clock, run:

```powershell
python -m research.native.pose_probe "C:\path\to\round.rec" --build 10050079
```

The probe reports raw ticks, pawn elevation ranges, observed pitch and separate gadget candidates. Recognized extended Custom countdowns are unavailable for native playback and new Aim imports; feed review remains available. An older Aim index can retain results from a previous import attempt. Gadget class, ownership and exact switch times remain unverified.

For a visual inspection, decode the saved Custom match and open **Match Review → Custom 3D**. Scrub positions and observed pitch by tick, toggle the separate gadget paths, and mark a wall or hatch as a manual annotation. See [Custom 3D](docs/CUSTOM_3D.md) for what each Lair capture can demonstrate.

## Rebuild the parser

With Git and Go 1.23+ installed, run from this folder:

```powershell
git clone https://github.com/redraskal/r6-dissect.git upstream
git -C upstream checkout e6c2ca80f7f895e320ca0f8ded0f30136888ffac
git -C upstream apply ../parser.patch
Push-Location upstream
try { go build -o ../r6d.exe . } finally { Pop-Location }
```

The patch skips role inference for operators the upstream list doesn't recognize. The parser is distributed under its upstream license in `upstream/LICENSE` when cloned.
