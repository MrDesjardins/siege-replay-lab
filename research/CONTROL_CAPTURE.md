# Capture a movement ground-truth replay

Save the original Match Replay folder and a screen recording of the same custom match. Keep them local. The recording should include the HUD clock and enough of the scene to recognize the landmarks; capture a tactical observer view as well if available. Rename neither the round files nor the player between recordings.

## Round 1: movement and floor change

1. Pick a recognizable starting point. Hold still for at least five seconds into the action phase. Avoid gadget use.
2. Walk a short path on the same floor to a second recognizable point. Hold there for at least five seconds.
3. Walk up a known staircase and hold at the landing. If a second operator can join, have them walk separately while you remain still, then swap roles.

## Round 2: movement that isn't your operator

1. Hold still at a landmark, then move a drone far enough to leave the area and bring it to a stop. Keep the operator still throughout.
2. Exit the drone view, walk a short distance with the drone stationary, and hold still again.
3. If possible, record one death and the transition to a different player's spectator view. Note both player names to check that their tracks never get joined.

## What to note

- Match folder name, map, build if known, and exact player names.
- For each observation: round number, phase (prep/action/post-plant), displayed clock, video timestamp, player, action, and landmark or floor before/after.
- Leave at least two distinctive events visible in each recorded segment so we can anchor its clock. The repeated countdown itself doesn't identify which phase it came from.

Example observation: `R1 | action | 2:24 | video 01:17.400 | Player A | stopped | top of east stairs, 2F`. Keep raw replays, videos and player-specific notes under the ignored `out/` directory if storing them inside the project.

## Round 3: camera pitch and stance

Use a custom match with the HUD clock in frame. Keep the operator stationary and hold each step for at least three seconds: level → straight up → level → straight down → level. Repeat while facing a different direction, then use two landmarks at known angles above and below level if available. Note every transition and hold on the video timeline. Repeat one level-to-up movement while crouched and compare a fixed target from standing, crouched, and prone. This can distinguish recorded view pitch from a stance-dependent estimate of where the crosshair sat relative to another player.
