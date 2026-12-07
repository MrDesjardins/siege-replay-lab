# 3D Team Recap and shareable clips

Open **Match Review**, select a saved round, and switch to **Team Recap**. From Live Review, **Open Round N in Match Review** takes you to the round first. Team Recap uses the saved round's roster, event feed, and native positions; it does not require an Aim index for either team.

## What to look for

- **Use the whole team feed.** The timeline includes recorded kills and standalone deaths, including events that cannot be located. Start with a chronological highlight pass, or jump directly to a moment. Score, map, round, game clock, actors, and team context help orient each moment.
- **Read positions as replay evidence.** The 3D scene uses registered floor plans when available and falls back to replay tracks where it cannot align the map. If a player's location is not supported, the feed item remains visible without assigning a location. Any connector represents positions, not bullet travel, visibility, or a reconstructed shot.
- **Navigate the map.** The wheel zooms around the pointer, drag pans, and right-drag or Shift-drag orbits. During interactive playback, walls on visible floors stay visible when scrubbing away from a selected event. Choose **All floors** to keep every floor in the scene, or select a single floor to show only its geometry and tracked players. Exported camera cutaways are separate.
- **Download a team coaching reel.** The reel selects a kill and a death per teammate when present, and sorts the selected events by round time. Each chapter gives room context, then replays the lead-in from the killer and victim perspectives separately when heading is available. These cameras use recorded yaw, a level pitch and assumed standing eye height. X/Y and range show replay measurements when available; the bottom timeline marks events on the round clock. Yellow text gives a practice takeaway. The export is 720p; compatible browsers encode at a fixed 30 frames per second in MP4. Nothing is uploaded by the app.
- **Share from Live Review.** Use **Share team recap** on the latest saved round, then download the reel. **Share for Discord** tries to copy the video or open the system share sheet when the browser permits it. Otherwise drag the downloaded file from Downloads into Discord.

## Verification checklist

1. Open a saved round with kills on both sides. Play the recap and check that the feed and active event change in chronological order. Choose a cross-floor event and an event with insufficient pose coverage.
2. Check a registered map and a map without geometry. The fallback must retain the same event list and timing.
3. Record a clip and open the downloaded file. Check it contains the moving scene, readable map and round labels, and the first and final event. Cancel a second recording and confirm the interactive view still works.
