# Turn an incoming replay into a regression case

1. Copy the complete match folder to ignored `out/intake/MatchReplay/`. Keep the `.rec` filenames and order intact; adjacent rounds can be needed to recover scores. Keep footage and private notes under `out/intake/` outside `MatchReplay`. Record the game build, map, decoded round, selected player or role, where to seek, expected behavior and what actually happened. Record elapsed round time and the displayed countdown separately. If the round number differs from the file slot, record both.
2. Build and open the saved match on this machine. From the repository root, with the [source prerequisites](../../README.md) installed:

   ```powershell
   npm.cmd --prefix ui run build
   python -m research.replay_cases --root out/intake/MatchReplay
   python server.py --root out/intake/MatchReplay --cache-dir out/intake/app-cache --port 8791 --no-browser
   ```

   Open `http://127.0.0.1:8791/`. `replay_cases` only identifies the known header cases; a missing candidate does not imply a bad file. Check Match Review and the affected view. For a full, readable match, run `python smoke_api.py "<exact folder name>" --url http://127.0.0.1:8791` in a second terminal; supply `--expect-players` if needed. For partial rounds, record decode output, missing fields and any fallback instead of requiring a full roster.
3. For a geometry report, isolate the new track cache and audit the published map against it:

   ```powershell
   python research/map3d/audit_alignment.py --decode --parser r6d.exe --replays out/intake/MatchReplay --cache out/intake/tracks --slug nighthaven --out out/intake/audit
   ```

   Substitute the map slug. Read the Markdown and JSON reports together, check `Fitted on` and provenance before calling a folder independent, and keep a held-out match out of the training inputs. Treat a crossing as a disagreement with the sheet, not proof of an in-game opening. For validation of a landmark or dynamic state, use independent in-game footage following the [capture checklist](../CUSTOM_MATCH_CAPTURE.md).
4. Reduce the observed failure to a small synthetic regression in the relevant Python or UI suite. Document the original build, source class, counts, expected outcome and remaining unknowns on the topic page. If a pinned public recording reproduces it, cite the [collection source, round and case tag](PUBLIC_REPLAYS.md#coverage-and-useful-cases). The public index is for catalogued downloads; do not add private recordings or manifests with identifying fields. Run the relevant suites and record separately what passed automatically, what was observed on the saved replay, and what footage confirmed.
