# Live Review on a second monitor

Open [Live Review](http://localhost:8765/#live) beside the game. Keep Match Replay enabled and point the local service at the game's `MatchReplay` directory. Live Review checks about every four seconds and updates the dashboard in place. It does not read live game state or analyze a round as it is being played. The saved round’s score, key events, and player feedback are separate from the Aim index.

The saved archive contains one replay file per round. In the Dec 5 Lair example, the four files had distinct write times several minutes apart. Live Review waits at least five seconds after the file's last write, so a healthy save typically appears about five to ten seconds after Siege finishes writing it, plus any retry time. The watcher prefers the newest match by its start time and the highest decoded round number within that match; touching an older file does not make it the current round. The container check was verified against the local archive's replay build. Other formats may stay in a retry state if their completeness cannot be verified.

The watcher separates “waiting for a new save” from a displayed round whose source is no longer usable. The header says **source was removed** when the match folder or replay file disappeared, and **file changed on disk** when the saved file no longer matches the read that        produced the shown round. In both cases the last readable  round stays visible with its original context, but the     reason is explicit rather than reported as waiting and its links are disabled. Each turning point and the personal finding link to `#review` with the exact file, its server file revision, and the stable feed `event_index`; when the feed has a countdown that converts to round elapsed time, the link also carries that `t` so Match Review seeks native playback to the same moment. Untimed findings omit `t` instead of inventing a time, and a changed source revision is rejected (409) rather than opening a different recording. This is still after-save review; a new save was not available for the 2026-12-07 fixture pass.

## How to verify

Turning points show actor and victim health when the saved file has both a supported HP observation and a packet-bracketed event time. This uses the completed file and exact source revision, with no Aim index dependency. A feed-only result remains usable if health or timing is missing.

1. Open **Live Review** and confirm that the latest readable saved round appears, with its match and round context.
2. Click **Pause**, then **Check now** to run a single check. Resume to continue automatically.
3. Finish a round with replay recording enabled. Wait for the game to save it. Confirm that the page updates without reloading. If a newer file is still being written or cannot be read, the last good review should remain visible.
4. Click **Open Round N** to load the displayed match and jump to that exact round. Use the **Live Review** tab to resume watching for new saves.
5. If the game waits until later to save your replay, Live Review will update only then.
6. Rename or delete a previously shown replay file and check that the header reports the missing or changed source and disables its links. With a current source, **Open** on a turning point opens the exact feed event and its native playhead when timed. **Open cue** seeks to the cue’s elapsed time, which can mark a spacing change between feed events.
7. At 390 px and desktop widths, the hero identity and its two actions stay on their own rows, the actions have no underline, spatial cues show narrative text with a separate short action and no bullets or dividers, and each turning point keeps its clock, detail, score change and **Open** action from wrapping into one narrow column.
