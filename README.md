# Siege Replay Lab

A local replay workbench for Rainbow Six Siege X. Open saved `.rec` rounds, replay the tracked action across floors, and follow a coaching finding back to the moment that produced it. Review a single fight in 3D, compare patterns across matches, or export selected round highlights as a clip.

[Run locally](#run-the-local-analysis-service) · [Documentation](docs/README.md) · [Current status](docs/STATUS.md)

**Install the Windows app:** download the latest Setup `.exe` from [GitHub Releases](https://github.com/MrDesjardins/siege-replay-lab/releases/latest) and follow the [install guide](docs/INSTALL.md).

## Screenshots

### See the whole fight

This saved **Clubhouse** round shows two fighters on opposite sides of an exterior wall, with other tracked players around the building. The Three.js theater combines textured floor plans, extruded walls, openings, and breakable partitions with replay tracks. Scrub from contact to elimination and watch the distance, elevation, heading, and available health update alongside the scene. [Walk through an encounter](docs/AIM_REVIEW.md).

![Clubhouse replay at contact with detailed 3D rooms, solid and breakable walls, tracked players, a health label, and a synchronized evidence panel](docs/screenshots/encounter-review.png)

### See what each camera reveals

Pull back in **Orbit** to follow supporting players, flatten the scene in **Tactical** to read the floor plan, or switch to **Your view** for a reconstructed eye-level perspective. This view uses an assumed eye height and the available replay pose. The map geometry is approximate, and the heading overlays can pass through walls.

![Wide Clubhouse Orbit view showing the room layout and supporting player tracks](docs/screenshots/clubhouse-orbit.png)

<p>
  <img src="docs/screenshots/encounter-tactical.png" alt="Tactical view of the Clubhouse encounter with heading overlays and player positions" width="49%">
  <img src="docs/screenshots/encounter-your-view.png" alt="Reconstructed eye-level Clubhouse view through a window just before elimination" width="49%">
</p>

### Turn a match library into a practice plan

One saved library produced **99 duels from 25 matches**. The trend view shows how results changed over time, and the practice cards link back to the individual fights behind each pattern. [Explore Aim trends and practice cues](docs/AIM_REVIEW.md).

![Aim Overview showing 99 duels across 25 saved matches, a rolling win-rate chart, and practice cues linked to example fights](docs/screenshots/saved-match-trends.png)

### Compare contact, elimination, and shared matches

The placement plot shows where recorded heading pointed at contact and near elimination, relative to a modeled target. Kill-feed headshots have a separate ring. Use **Compare** to line up two players on the exact saved matches they share and see time-to-align estimates with their sample counts. [Measurement rules](docs/AIM_API.md#6a-looking-at-contact-vs-heading-at-elimination-tiera7) · [Aim Compare](docs/AIM_REVIEW.md#compare-time-to-align).

<details>
<summary>See the saved-match placement plot and two-player comparison</summary>

![Placement plot with recorded contact and elimination observations and summaries by distance](docs/screenshots/heading-placement.png)

![Aim Compare showing two players, a time-to-align chart, and sample counts across shared saved matches](docs/screenshots/player-comparison.png)

</details>

## From a saved round to a review

1. **Decode the rounds you want.** Select specific replay files in **Decode Maps** and open **Match Review**. The inventory distinguishes rounds that are ready to review from rounds that still need decoding. [Match Review walkthrough](docs/MATCH_REVIEW.md).
2. **Follow the round across views.** Switch among native playback, registered blueprints, coaching, and Team Recap with a shared elapsed playhead. Inspect floor transitions, tracks, health when available, and gaps in coverage. [Recording coverage](docs/RECORDING_COVERAGE.md).
3. **Investigate a turning point.** Open a finding about an opening pick, untraded death, spacing, or rotation and seek to its supporting evidence. Save a practice cue with its round and event context. [Coaching metrics and formulas](docs/COACHING.md).
4. **Compare repeat patterns.** Index saved matches in **Aim** to see trends and compare recorded time to align across players. **Compare** starts with exact matches shared by the selected players. [Aim Compare](docs/AIM_REVIEW.md#compare-time-to-align). **Setups** shows where tentative gadget records were first read on each map across your replay folder. [Typical setups](docs/TYPICAL_SETUPS.md).
5. **Create a recap.** Use **3D Team Recap** to preview chapters and export a local clip of selected moments. **Live Review** can follow newly readable saved rounds between games. [Team Recap and clips](docs/ROUND_RECAP.md) · [Live Review](docs/LIVE_REVIEW.md).

## Run the local analysis service

On Windows, install Python 3.10 or newer (3.12 is what CI and the installer build use; `requirements.txt` pins older `zstandard` and Pillow releases on 3.10, [why](docs/DECISIONS.md#2026-12-17---keep-python-310-with-version-marked-pins)), Node.js and npm. On a clean clone, [build the local parser](#rebuild-the-parser) first.

```powershell
python -m pip install -r requirements.txt
npm.cmd --prefix ui ci
npm.cmd --prefix ui run build
```

Optional map sheets and operator icons come from Ubisoft and are not in the
public release. The installed app offers a **Download (~60 MB from Ubisoft)**
notice that fetches them into its data folder on request. In a source checkout
you can run the same installers yourself (Pillow handles the 1600x900 resize;
ffmpeg is no longer needed). If you install them into `ui/public` after
building, run the UI build again.

```powershell
python research/fetch_blueprints.py
python research/fetch_operator_icons.py
```

For a local session with automatic crash recovery, run `python run_local.py` and open [Siege Replay Lab](http://127.0.0.1:8765/). Keep the launcher window open. Ctrl+C stops it. The launcher retries unexpected exits on the same port, stops after five consecutive short failures and logs exits to `out/local-launcher.log`. Restart the launcher after signing out or closing its window.

For a direct launch with an explicit replay folder:

```powershell
python server.py --root "C:\Program Files (x86)\Ubisoft\Ubisoft Game Launcher\games\Tom Clancy's Rainbow Six Siege X\MatchReplay"
```

`--root` is optional. Without it the app checks `R6_REPLAY_ROOT`, then a saved
`replay_root` in `config.json`, then the usual Ubisoft and Steam install
folders. When no folder is configured, the first-run screen lets you pick a
detected folder or paste a path, and **Replay folder** in the header changes it
later.

Launcher flags: `--no-browser` prevents opening a browser (the installed app
opens one by default), `--open-browser` opts a source checkout in, and
`--log-file PATH` writes startup/error logs. The installed app stores data under
`%LOCALAPPDATA%\SiegeReplayLab` and logs to `logs\server.log`. See
[distribution and the launcher](docs/DISTRIBUTION.md).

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
- `match.json`: full parser output. Match results in the watchlist use changes in the score rather than the parser's winner flags. The patched parser does not name a planter or disabler on build 10050079.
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

The patch skips role inference for operators the upstream list doesn't recognize, survives missing feed names and short scoreboards, and leaves unsupported winners, actors and stats empty. See [parser reliability](docs/research/PARSER_RELIABILITY.md). Run `go test ./dissect` inside `upstream` to check its regressions. Before applying a newer patch to an existing clone, run `git -C upstream checkout -f e6c2ca80f7f895e320ca0f8ded0f30136888ffac` and `git -C upstream clean -fd`. The parser is distributed under its upstream license in `upstream/LICENSE` when cloned.
