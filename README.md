# Siege Replay Lab

A local project for understanding decisions and movement in Rainbow Six Siege X match replays. It reads saved `.rec` files with `r6-dissect` and writes everything under `out/` by default.

## Run the local analysis service

Requires Python 3.10+ and the local parser executable. On a clean clone, first [build the parser](#rebuild-the-parser).

Build the frontend once (Node.js and npm required):

```powershell
npm.cmd --prefix ui ci
npm.cmd --prefix ui run build
```

From this folder, point the service at the directory containing the saved match folders:

```powershell
python server.py --root "C:\Program Files (x86)\Ubisoft\Ubisoft Game Launcher\games\Tom Clancy's Rainbow Six Siege X\MatchReplay"
```

Open `http://127.0.0.1:8765`, pick a match and its round files, then select a player. The timeline follows event order, since the countdown can reset. Select a fight marker to see the underlying evidence and a POV review question. The spatial panel indicates when a real track is unavailable. To check real replay ingestion and every selectable player against the running service:

```powershell
python smoke_api.py Match-2026-12-01_19-28-07-25504 --expect-rounds 6 --expect-players 10
```

Use **Team & opponent review** to compare win conversion and follow-up picks after first contact. Filter the cohort by side, bomb site, or selected stack members. Click an opponent operator pick to isolate its rounds, inspect both rosters, and jump to the opener or next recorded opposing-team elimination.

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

The project does not yet decode a player route. See [Movement findings](MOVEMENT.md) for the candidate structure, what was checked, and how to validate it. The immediate goal is a reliable series of **player → clock → position** samples that can be checked against POV before using them to judge decisions.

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
