# Siege Replay Lab

A local project for understanding decisions and movement in Rainbow Six Siege X match replays. It reads saved `.rec` files with `r6-dissect` and writes everything under `out/` by default.

Start with the [documentation index](docs/README.md) for workflows and research, the [current status](docs/STATUS.md) for what is done, or the [Siege Custom Match checklist](docs/CUSTOM_MATCH_CAPTURE.md) to collect the next test recordings.

## Screenshots

These screenshots use a synthetic match with fictional players. The movement view uses imported sample coordinates.

### Match briefing

See the selected player’s stats and jump directly to an encounter worth reviewing.

![Match briefing with round wins, opening picks and deaths, and clickable review moments](docs/screenshots/match-briefing.png)

### Team and opponent review

Compare first-pick conversion, filter rounds by stack members, and inspect opponent picks by site.

![Team and opponent review with side, site, stack, and opponent operator filters](docs/screenshots/team-opponent-review.png)

### Round timeline

Filter decoded events while preserving their source order. Select a marker to inspect the evidence or save a practice note.

![Event-order timeline with personal, teammate, and objective filters](docs/screenshots/round-timeline.png)

### Annotated movement

Inspect imported movement samples for a selected fight. The annotations do not claim native replay positions or visibility.

![Spatial view showing two annotated player tracks on a single floor](docs/screenshots/annotated-encounter.png)

## Run the local analysis service

Requires Python 3.10+ and the local parser executable. On a clean clone, first [build the parser](#rebuild-the-parser).

Install native replay support:

```powershell
python -m pip install -r requirements.txt
```

Build the frontend once (Node.js and npm required):

```powershell
python research/fetch_blueprints.py
python research/fetch_operator_icons.py
npm.cmd --prefix ui ci
npm.cmd --prefix ui run build
```

The optional blueprint installer downloads Ubisoft’s official reference sheets. The assets stay local. **Replay** shows native tracks when available and reports coverage and consistency checks. Use **Coaching** for the recorder’s do-well/fix list, tempo cards, spacing and heatmaps, **Analysis** for player and team metrics, **Notes & evidence** for bookmarks, and **Tracks** inside Replay for imported paths and POV clips. A [landmark registration](docs/ENCOUNTER_IMPORT.md#place-imported-tracks-on-the-official-blueprint) can project imported paths onto the corresponding blueprint. See the [UX audit](docs/UX_REVIEW.md) for the design rationale.

Every decoded round includes a turning-point list and selectable feedback for both rosters. Opening picks, equalizers, objective events, and last-opponent eliminations link back to the feed. **Play tracks** animates an imported encounter window; the marker disappears outside supported samples, and dashed markers indicate interpolation.

## Native replay and coaching

See the [recording coverage audit](docs/RECORDING_COVERAGE.md) for what the decoder reads, what the app uses, and what remains unknown.
The [replay data and metric inventory](docs/REPLAY_METRIC_INVENTORY.md) lists available signals, derived metrics, and feature ideas the current data can support.
See the [Aim walkthrough](docs/AIM_REVIEW.md) for the signal inventory and synthetic or saved-replay checks.

After a decode, the service validates the snapshot stream and reports how many
player tracks it mapped. **Replay → Native** animates those tracks on a
data-derived floor footprint with play/pause, 0.5/1/2/4× speed, a scrubber with kill/plant markers, a
floor selector that follows the selected player, heading wedges, team colours,
attacker triangles / defender circles, death X marks, killer→victim flashes and
5 s trails. Hover or tap a player for operator, floor, speed and nearest
teammate. **Native** and **Blueprint** use an available registered floor plan;
without one they show a grid. **Tracks** stays on a grid. The optional manual
two-point overlay in **Coaching** is separate and saves to `out/calibrations/`.

**Coaching** shows the same map beside deterministic findings, so a click on an
item seeks the replay and highlights the players without leaving the view. It
covers KOST, opening picks, trades and untraded deaths, multikills, 1vX clutches,
man-advantage conversion, individual distance/stationary/heatmaps, team spacing,
isolated deaths, attacker tempo and defender roam. Every finding carries its
round, clock, players and evidence; [docs/COACHING.md](docs/COACHING.md) gives
the exact formula and the limits (no line of sight, no utility state, proximity
is not tradeability).

Keyboard while a native round is active: `Space` play/pause, `←`/`→` scrub 1 s
(`Shift` 5 s), `1`–`6` select a round, `F` cycle floor. On mobile the layout is
single-column and never scrolls horizontally.

```powershell
# One round of native tracks, validation status included
curl.exe "http://127.0.0.1:8765/api/matches/<id>/native?round=2"
# Coaching for any roster player (defaults to the recorder)
curl.exe "http://127.0.0.1:8765/api/matches/<id>/coaching"
```

The six-round Coastline replay mapped 10/10 pawns in each round and produced
27,894 position samples at the default playback rate. All 45 eligible victim
tracks stopped within 2 s, 33/33 eligible kill distances were under 45 m, and
30/32 eligible killer headings were within 30° of the bearing to the victim.
The tracks have 510 intervals longer than 1.5 s, with a maximum of 62 s.
Playback leaves the path broken across those intervals.
A real-match smoke test runs in `python -m unittest test_native_tracks`
and skips when the game folder is absent. Playwright captures from real matches
stay local. Git ignores the native screenshot folder and the curated Aim
captures.

From this folder, point the service at the directory containing the saved match folders:

```powershell
python server.py --root "C:\Program Files (x86)\Ubisoft\Ubisoft Game Launcher\games\Tom Clancy's Rainbow Six Siege X\MatchReplay"
```

Open `http://127.0.0.1:8765`, pick a match and its round files, then select a player. The timeline follows event order, since the countdown can reset. Select a fight marker to see the underlying evidence and a POV review question. The spatial panel indicates when a real track is unavailable. To check real replay ingestion and every selectable player against the running service:

```powershell
python smoke_api.py "<match-folder-name>" --expect-rounds 6 --expect-players 10
```

Use **Replay → Native** for full-round playback. **Blueprint** shows the floor plan, **Tracks** focuses on the available track evidence, and **3D & aim** opens an indexed encounter for the selected round and player. Use **Team analysis** to compare openings, trades, and round conversion, then jump back to the replay evidence. **Live Review** follows readable saved rounds, and **Team Recap** has a local clip export. See [Live Review](docs/LIVE_REVIEW.md) and [Team Recap](docs/ROUND_RECAP.md).

To review a loss, open **Aim → Browse matches → Lost fights**. The encounter starts with aim offset, separation and elevation, facing before death, and nearest teammate evidence when covered. The aim plot uses head-widths (about 25 cm at the opponent's distance); the vertical estimate assumes equal eye heights. After upgrading from a horizontal-only build, use **Update matches** in Aim to index the newly decoded pitch and 3D range.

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
