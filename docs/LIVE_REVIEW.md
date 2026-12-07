# Live Review on a second monitor

Open [Live Review](http://localhost:8765/#live) beside the game. Keep Match Replay enabled and point the local service at the game's `MatchReplay` directory. Live Review checks about every four seconds and updates the dashboard in place. It does not read live game state or analyze a round as it is being played. The saved round’s score, key events, and player feedback are separate from the Aim index.

The saved archive contains one replay file per round. In the Dec 5 Lair example, the four files had distinct write times several minutes apart. Live Review waits at least five seconds after the file's last write, so a healthy save typically appears about five to ten seconds after Siege finishes writing it, plus any retry time. The watcher prefers the newest match by its start time and the highest decoded round number within that match; touching an older file does not make it the current round. The container check was verified against the local archive's replay build. Other formats may stay in a retry state if their completeness cannot be verified.

## How to verify

1. Open **Live Review** and confirm that the latest readable saved round appears, with its match and round context.
2. Click **Pause**, then **Check now** to run a single check. Resume to continue automatically.
3. Finish a round with replay recording enabled. Wait for the game to save it. Confirm that the page updates without reloading. If a newer file is still being written or cannot be read, the last good review should remain visible.
4. Click **Open Round N in Match Review** to load the displayed match and jump to that exact round. Use the **Live Review** tab to resume watching for new saves.
5. If the game waits until later to save your replay, Live Review will update only then.
