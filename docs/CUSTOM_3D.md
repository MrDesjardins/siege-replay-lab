# Custom 3D inspection

Open the saved capture from **Match Review**, or select its files in **Decode Maps** and press **Decode**. In Match Review, select the round and click **Custom 3D**. The tab is available for decoded Custom rounds. It uses snapshot ticks directly, so it can inspect the Lair captures even though their Custom HUD clock is not calibrated for timed native playback or Aim.

## What to check in the Lair captures

1. **Movement:** Scrub the route from the basement to 1F. Compare the two elevation bands on the static map reference. Gaps are part of the evidence; the view does not synthesize an operator pose during a long gap.
2. **Pitch:** Scrub the recorded level → up → level → down changes. Pitch is shown independently of position, so you can inspect an observed angle even if the pawn has no position sample at that tick. It does not certify the exact camera pose, heading, or hold duration.
3. **Drone:** Switch to the drone capture and click **Jump to movement** on the gadget candidate. Step through the raw samples to see the separate track moving in the basement while the 1F operator track has a sampling gap. This is consistent with the reported drone motion. The jump denotes an observed movement burst, not a verified switch or HUD-clock phase.
4. **Wall or hatch:** Under **Manual landmarks**, choose wall or hatch and enter a description. Optionally select a single reference floor, then click **Pick point in 3D** and click a reference surface; you can also enter native XYZ. Save at the selected tick. Notes are browser-local and tied to the decoded replay-file revision so they do not carry onto a replacement recording. The original wall/control pair can still show the static reference with no actor samples. An annotation does not cut a hole in the 3D scene or establish a sightline. The hard-wall controls showed why the app cannot automatically place openings from the current record fields.

See the [three Lair controls](research/LAIR_MOVEMENT_CONTROL.md) and [wall-state comparison](WALL_STATE_RESEARCH.md) for evidence and remaining limits.

## Developer reference

`GET /api/matches/{id}/custom-inspect?round=N&revision=REV` reads the indicated decoded Custom round. Pass the round's opaque `inspectionRevision` from Decode; the service rejects an older revision rather than returning another file's data. Its timebase is `raw_ticks`; positions are native metres and pitch samples are build-gated degrees. Operator and gadget handles are round-local candidates classified by recognized record patterns; the gadget class and owner are unverified. An empty actor list still allows inspection of the reference. The API caps response rows and actors after decoding; it does not impose a decompression limit. Keep the raw tick stream separate from elapsed or HUD time. Static registered map geometry is visual reference; the UI uses a grid if alignment is unavailable and keeps numeric observations and notes usable without WebGL.
