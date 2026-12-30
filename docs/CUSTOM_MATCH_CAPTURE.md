# Siege Custom Match: what to record

**Chalet basement look check (2026-12-28).** A slow walk with HUD in a Custom match on Chalet, noting the game build: circle the drawer pile in the storage room south of the Wine Cellar (drawn as low scattered fronts with a chest in one corner) and the crates in the East corridor (walk into each to show what blocks), show the red table, armchair and tool chest beside your standing operator for scale, pan across the Wine Cellar walls and floor, and climb the four basement stairs. These settle the [conflicts and estimated heights](research/CHALET_BASEMENT_PLACEMENT.md#saved-track-overlap). Still not received.

**Optional rendering calibration (2026-12-28).** For the [accuracy protocol](RENDERING_ACCURACY.md), keep a continuous HUD-visible clip and its matching saved round with build, map, floor, operator, recording resolution, FOV setting, aspect ratio and any crop. Walk through a recognizable doorway, pause beside a jamb, turn and traverse stairs with both landings visible. Include three distinct time anchors per uninterrupted phase, separate from the action being scored. Label landmarks and uncertain intervals before looking at the reconstruction. Keep gameplay, spectator and replay-camera footage distinct. A new match checks its own build and cannot verify the historical Chalet R9 breach. Store clips and labels under ignored out/. The [Chalet pilot](research/RENDERING_PILOT.md#placement-and-timing) has saved-replay checks at both cache rates. Paired footage is still pending.

## Footage checks to record first (2026-12-17)

Round time, aim pitch, health timing and stance can only be settled with footage you record and label yourself. Record one screen capture per round with the HUD clock in frame the whole time, and copy each round's `.rec` file out of the game's rotating `MatchReplay` folder as soon as the match is saved. Then fill in **one labels file** per round and run the comparison; you do not need to run anything else. In order of value:

| # | Check | What to record | Label rows (one per line) | Repeat | Compared by |
|---|---|---|---|---|---|
| 1 | **Round time** ([item 2](STATUS.md#do-next-in-order)) | A **standard-clock** round (Quick, Unranked or Ranked: match types 1, 2, 7 and 22 are the calibrated ones, with a 45 s prep and a 3:00 action), from prep start to round end, kill feed visible. Custom lobbies with the extended countdown cannot be compared this way. | `anchor`: the video time each time the HUD reads `0:30`, `0:15`, `0:05` in prep and `3:00`, `2:30`, `2:00`, `1:30`, `1:00`, `0:30` in action (at least 3 per phase; one is held out). `clock_event`: the HUD clock and phase when each kill appears and the victim's name; the plant completion time (action clock, or postplant `0:45` with `video_s`). | 2 rounds | `python -m research.footage_check` (production event time against the HUD) and [`research/replay_tick_clock.py`](../research/replay_tick_clock.py) for the [candidate clock](research/TICK_CLOCK.md) |
| 2 | **Health timing across the phase change** ([item 5](STATUS.md#do-next-in-order)) | A **standard-clock** round on build `10050079` or `10079330` with your own HP number and the clock visible (extended-countdown Custom rounds are not decoded by this comparison). Take one non-lethal hit in the last 10 s of prep and another within 10 s of action starting, then one more at least 5 s later. A fall or in-game damage works. | `hp`: your name, the HP number shown, and the HUD clock and phase, once per change and once at the start, between changes and at the end. | 2 rounds | `research.footage_check` against the [decoded health track](research/AIM_PITCH_AND_HEALTH.md#player-health-property-confirmed-by-two-annotated-custom-rounds); [`player_health_probe.py`](../research/native/player_health_probe.py) for the raw candidates |
| 3 | **Pitch** ([item 5](STATUS.md#do-next-in-order)) | In the same rounds, stand still in prep and hold **level, up (ceiling), level, down (floor), level** for 4 s each, twice, facing two directions. Do not walk. | `pitch`: your name, `level`, `up` or `down`, and the HUD clock once the view is steady, about 2 s into each hold. | 2 holds per direction | `research.footage_check` (reports the decoded median per label and whether up > level > down or reversed: the sign is not assumed; full-rate `tracks` and `rotationOnly` rows are both read; samples within the tolerance window, default 1 s, are used); [`pitch_probe.py`](../research/native/pitch_probe.py) for geometry at eliminations |
| 4 | **Stance** ([item 6](STATUS.md#do-next-in-order)) | A **standard-clock** round where you go **standing, crouched, prone** and back, 4 s each, at least 10 changes, with the stance icon and clock visible. **Stance is decoded only on build `10050079`**; for the current build follow [stance on build 10079330](#stance-on-build-10079330). Extended-countdown Custom rounds are not decoded by this comparison. | `stance`: your name, `standing`, `crouched` or `prone`, and the HUD clock about 1 s into each hold after the change. | 1 round per build | `research.footage_check` (timed transitions only), [Stance research](research/STANCE.md) |

### Stance on build 10079330

Still needed (2026-12-29). The saved files hold too few prone values (6 in 35 rounds) and nothing says when a player really changed stance, and on one reported round the extension [missed the prone](research/STANCE.md#build-10079330-and-kafe-r6-2026-12-17). The comparison script reports `no decoded value` while the build is gated; the recordings are for checking the layout first.

1. At least **three rounds**, the last kept aside as a check, with **two different operators**, on the current build. **At least one, preferably the check round, must be a standard match** (Quick, Unranked or Ranked: match types 1, 2, 7 and 22), because only those are relied on for timed comparison. Custom rounds with the default 45 s / 3:00 timers help check the layout by raw tick and timer group, but are likely to fail the timed stance gate: the earlier [Custom control](research/STANCE.md) had too few clock anchors. The extended countdown cannot be compared.
2. Screen-record with the HUD clock and your stance visible from prep start to round end. Copy the round's `.rec` out of `MatchReplay` right after.
3. Note your stance at the very start of prep.
4. **Still:** standing → crouched → prone → standing → prone → crouched → standing, 4 s each, once in prep and twice in action. That is about 9 prone entries a round with steps 5 and 6, so three rounds give the 20 or more to aim for.
5. **Moving:** crawl prone for 10 s, then crouch-walk slowly for 10 s, then walk for 10 s. Do this twice; the slow crouch-walk is the control for possible prone.
6. **After a plant:** go prone and stay at least 8 s, crawl, stand; then crouch and hold 8 s. In the same round have the video running through the plant.
7. Label every change as a `stance` row (your name, `standing`, `crouched` or `prone`, HUD clock about 1 s into the hold, `video_s`), plus `anchor` rows as above.

**Assists and score on build 10079330 (2026-12-29).** The parser reports both as 0 on this build, so only the screen can check them. In one Custom Match round with a teammate and an opponent (three players, needed for an assist), hold the scoreboard open before and after one assist and one kill, and again at the next round's start. With only two players, the kill and score check still works. Assists and score need that visible scoreboard. The same round would be the build's first Custom check of the counters and the [candidate clock](research/TICK_CLOCK.md): the app shows neither on a Custom round, and `research.probe_build_readers` opens them for the comparison.

**Labels file.** Copy [`research/footage_labels_template.csv`](../research/footage_labels_template.csv) to the ignored `out/` folder. Columns: `check` (`anchor`, `clock_event`, `hp`, `pitch`, `stance`), `round`, `video_s` (seconds into the footage), `hud_clock` (`m:ss` as shown), `phase` (`prep`, `action` or `postplant`), `player`, `value`, `note`. Labels that name a round must match the **decoded header round number** (not the `.rec` filename); kill rows need the victim's player name. Examples (the anchors give a constant 26.3 s video offset; `hud_clock` rows use the HUD, and the postplant row uses `video_s` and the anchors because its HUD is the 45 s defuse countdown, not round elapsed):

```csv
check,round,video_s,hud_clock,phase,player,value,note
anchor,3,41.2,0:30,prep,,,
anchor,3,56.3,0:15,prep,,,
anchor,3,71.4,0:00,prep,,,
clock_event,3,126.3,2:05,action,VictimName,kill,first kill
hp,3,36.3,0:35,prep,YourName,100,full HP
hp,3,48.3,0:23,prep,YourName,76,after the hit
pitch,3,33.3,0:38,prep,YourName,up,
stance,3,101.3,2:30,action,YourName,prone,
clock_event,3,176.3,0:30,postplant,VictimName,kill,after plant (video anchor)
```

Read the HUD clock **at the moment you label**, not afterwards. Anchors tie the video to the clock (two fit the offset, three or more also report a held-out error), must be distinct and chronologically consistent (video time and elapsed both rise), and keep their residuals; if their offsets disagree beyond the HUD's one-second resolution, video-based verdicts are withheld and HUD-only prep/action checks still run. Prep and action clock-event rows prefer the HUD reading. HP, pitch and stance prefer aligned video time when available. A stance change within one second of a HUD-only label leaves stance unknown for that label. An HP match within the tolerance window checks compatibility with the label timing. Use aligned video and a smaller tolerance to check sub-second HP timing. A postplant HUD reading alone has no round elapsed and is reported as `no decoded value`. Run `python -m research.footage_check out\labels.csv --rec <round.rec> --round 3`. It prints `agree`, `disagree`, `decoded` (pitch), `feed comparison` or `no decoded value` per row; a missing decode is never filled in, and an HP sample followed by an untimed change is not carried forward. The `--rec` path decodes into a temporary cache, so it does not touch production caches. Keep the footage, labels and `.rec` files out of Git. A result counts as checked against footage only when the labels were made from the footage, not from the app.

Not covered by the script: the candidate clock's millisecond countdown at an event tick and extended-countdown Custom rounds (refused with a clean message). The post-plant 45 s HUD clock has no decoded round elapsed, so a postplant row needs `video_s` and anchors. Elimination timing requires a packet timestamp with no explicit bracket failure. Plant verdicts require a decoded `clock_reset` plant time; a `feed_clock` plant value is reported only as a feed comparison, not an agree/disagree verdict. A HUD-derived feed time cannot independently verify a HUD label. The result's event type identifies the event that supplied the comparison time. Synthetic unit and CLI tests cover these checks. Real footage comparison remains open.

**Legacy archive check (2026-12-14).** If you already have a pre-Y9S4 match archive, keep at least two consecutive completed round files from the same recorder together, with the original build and scoreboard footage if available. The [public fixtures](research/PARSER_RELIABILITY.md#legacy-round-scores) have no consecutive pair. A new capture on the current build cannot exercise this fallback.

**Optional scene checks (2026-12-14).** For [corridor and stair validation](research/REPLAY_SCENES.md), pair a saved replay with a continuous clip of the Coastline 1F courtyard corridor or the Outback 2F exterior rail and adjoining stairs. The [Nighthaven Lab stair review](research/map-detail/nighthaven.md#lab-stair-display-review-2026-12-14) also needs the southwest 1F→2F flight, both landings and the adjoining wall to resolve its print/track disagreement. Include the HUD location, a recognizable landmark and both landings where applicable. Note elapsed time separately from the countdown. For the smoke comparison below, log the first visible cloud and when it clears. Viewer marks alone cannot verify either moment.

**2026-12-06 update:** The Lair wall pair, wall/hatch follow-up, and hard-wall/paper control have all been compared. The hard-wall shots ruled out the candidate record type and length as a destruction marker. No more wall captures are needed for the next analysis pass. See [the control results](WALL_STATE_RESEARCH.md#hard-wall-and-paper-control--record-presence-is-not-destruction).

**Movement, pitch and drone received:** The [three Lair controls](research/LAIR_MOVEMENT_CONTROL.md) are enough for the next decoder pass. No repeat capture is needed now.

**Stance control received, 2026-12-10:** The [Oregon round](research/STANCE.md) has a three-value transition field that follows all six action labels. A held-out round with HUD-visible video, repeated stance changes, and standing and crouched movement would check the mapping and timing. The prep label near `0:30` conflicts with the nearby recorded value. The raw-tick field and a labelled candidate display are now implemented; the held-out HUD-visible round is still the next check for timing, initial stance, coverage and eye height.

For new wall captures, follow the matched-run steps below. Add the movement, view and drone checks in a separate round if you have time. There is no need to recreate a full 5v5; invite one friend if Custom Match requires it or if you want to do the optional two-player checks.

**Preparation evidence, 2026-12-14.** The [saved comparison](WALL_STATE_RESEARCH.md#preparation-activity-and-passage-confirmation) found five prep-supported passages at full rate. Existing extended Custom rounds lack a calibrated prep clock for this test. For an independent check, prefer a standard-clock recording with the same panel visible before and after the suspected change. Label unchanged, partial damage and passable opening separately, with the phase and elapsed time of the first visible change and first traversal. Keep the footage labels separate from the replay-derived suggestions.

**Integration check, 2026-12-14.** The handoff integration added no footage or new captures, so the open requests above and below are unchanged. The post-plant elapsed estimate is now a [known issue](KNOWN_ISSUES.md#round-lab-post-plant-elapsed-uses-a-feed-estimate-2026-12-14); a completed plant with the HUD and a known action time is the capture that would calibrate it. The held-out stance round, synchronized prep/action boundaries and the scoreboard/objective labels are still missing.

For the [tick table check](research/REPLAY_INVENTORY.md), retain continuous video across the preparation/action transition and any countdown reset or pause. Mark video times and HUD labels separately on both sides. The table has only two eligible one-second Custom comparisons so far. The [candidate tick clock](research/TICK_CLOCK.md) needs the same capture: note the video time of each displayed second around prep start, action start and any pause, so the label and millisecond axes (about a second apart) can be told apart. Not received.

For the [scoreboard and objective probes](research/REPLAY_FOLLOWUP.md), include the same player?s visible scoreboard before and after a known assist, a no-assist round and the next round start. Mark who planted, who disabled, a canceled attempt and any round ending immediately after completion. Save both neighboring rounds and record the transition without cuts. The attacker counter is a hypothesis, so label the footage before comparing to the probe. The [scoreboard reader](research/SCOREBOARD_READER.md#27-kill-disagreements-which-counter-moved-is-visible-why-is-not) also needs one kill where one named player downs the target and a teammate finishes it, and one team kill, each with the scoreboard visible before and after. Neither capture has been received.

## Set up once

1. Enable **Match Replay** in Siege and use a Custom lobby that saves replay files. Check that Match A saved before investing time in Match B. Start a screen recording with the HUD clock visible before the relevant rounds. Use a map and bomb site you can select twice; **Lair** is useful because the app already has reference plans there, but any familiar map works.
2. Pick one clearly identifiable, destructible interior wall panel. Note the map, site, floor, both adjacent rooms or a nearby landmark, and which panel it is. Pick a second nearby panel to leave untouched in both matches as a reference.
3. Use the same map, site, attack/defense side, operator/loadout and approximate camera position for both wall runs. Ask anyone else in the match to stay still and avoid gadgets, shots or damage around the test wall. Start with both panels intact.

## 1. Wall control and action — do this first

1. **Match A — control.** During the action phase, stand at the landmark with the target panel in view for at least five seconds. At a clock time you can repeat (for example, `2:15` remaining), do nothing. Keep the wall in frame for another five seconds. Leave both panels intact for the rest of the round. Let the match finish and confirm the round is in Siege's Match Replay list.
2. **Match B — action.** Repeat the setup. Hold the intact panel in view for five seconds. At about the same countdown time, make **one obvious opening in the target panel** using an in-game action you can name. Stop, hold the opening in frame for five more seconds, and leave the reference panel untouched. Note the exact clock/video time of the action and what you used. Finish the round normally; keep other changes away from the test panels.
3. **In Siege's Match Replay**, reopen each saved round. Record or clip the target and reference panels before and after the noted time and as close to round end as the view allows. Use a free camera if available. This gives us Siege's own replay view to compare against the files. A screenshot marking the panel on the floor plan is useful; room/landmark notes are enough if you don't have one.
4. **If easy:** In a separate round or match, repeat the single action on a *different* panel and note its location. This is the independent check that a decoder candidate follows the changed wall rather than the original location or operator. Skip it if time is short; send the matched pair first.
5. **Keep the files:** Copy every round's `.rec` file out of the rotating `MatchReplay` folder before the next game session. The earlier labelled Lair and Chalet control files are no longer on this machine, so only their saved notes remain.

**Timing notes for both matches:** In each continuous HUD clip, note the video time of three distinct countdown changes around the target time, for example when `2:18`, `2:15`, and `2:12` first appear. Do this even when nothing happens in Match A. We'll align using the first and last and check the middle one independently. With only two anchors we can align the clip, but leave held-out error unmeasured. In Match B, also note the exact video time of the opening.

**What we'll check:** Can we distinguish the changed panel from the untouched one, and can we locate or time the change? A final-state match alone does not establish when it changed. See [wall-state research](WALL_STATE_RESEARCH.md).

## 2. Movement, pitch and drone — one separate round

Use an attacker with a drone; do these during the **action phase**, away from the wall control. Keep the HUD clock and landmarks visible. If time is short, do steps 1–3 and leave the optional checks for later.

1. **Movement:** Stand still for five seconds at a named landmark. Walk to a second landmark on the same floor and stop for five seconds. Walk up or down a named staircase and stop for five seconds on the next floor. Call out the landmarks and floors or note them after.
2. **View pitch:** With your feet fixed and facing one direction, look **level → up → level → down → level**, holding each view for at least three seconds. Repeat facing another direction if you can. Then keep a fixed landmark in view while switching **standing → crouched → prone**, three seconds each. Avoid walking during this step.
3. **Drone separation:** Deploy the drone and leave it parked for five seconds. Drive it away from the landmark while your operator stays still, then park it for five seconds. Exit drone view, walk your operator a short distance with the drone still parked, then stop for five seconds. Note when each started and stopped moving.
4. **Optional with a friend:** One of you walks while the other stands still, then swap. If the match allows spectating a teammate after death, record one switch and note both usernames and the switch time. Skip either check if your lobby can't do it.

5. **Optional: recorded heading placement and camera comparison.** Stand still facing a stationary bot or teammate about 10 m away with the crosshair visible. Hold the crosshair on its head, chest and feet for three seconds each, then on a point about a metre to its left and right. Repeat while crouched, then while leaning. Say each aim aloud or note the video times. This compares recorded heading and pitch with the footage and checks the estimated head position during stance changes.
6. **Optional: shot pitch below the shooter (wanted 2026-12-18).** [Shot pitch](research/REPLAY_SCENES.md#shot-pitch-and-the-3d-shot-cue-2026-12-18) was only checked against targets above the shooter. Stand at the top of a stair or hatch and fire several shots at a stationary bot or teammate clearly below you (at least 3 m lower), then fire at one clearly above you, with the crosshair on the target and video running. Note the video times and the floors. This confirms the sign for downward aim and compares the 3D cue's tilt with footage.

**What we'll check:** Track identity, stationary points and floor transition; view pitch versus stance/eye-height assumptions; and whether drone/spectator motion stays separate from the operator's track.

## 3. Optional later rounds — only if you want to collect more

The Azami and Tachanka damage rounds were received and checked. Their player-reported HP confirms the integer field on build `10050079`. A follow-up video, if available, can validate the playback clock and the treatment of elimination or revive. See [the capture results](research/AIM_PITCH_AND_HEALTH.md#player-health-property-confirmed-by-two-annotated-custom-rounds).

- **Ammunition counter and owner join (wanted 2026-12-13):** Keep the HUD ammo count visible in the same
  frame as the round clock. Use two named players with fixed loadouts whose magazine sizes you know. One player fires
  three deliberate single shots; the other fires a ten-round burst. Each pauses five seconds and reloads, ideally twice.
  Then one eliminates the other or a bot with a known weapon. Annotate the video time of every shot or burst, the reload
  prompt/end, and the kill, and note the HUD ammo count before and after each. This capture can confirm the per-shot
  decrement, the magazine size, the reload jump, the exact ammunition field, the source-byte transition order and that
  the killer's own weapon is the one that drops at the kill. Without it, the app labels the counter as recorded evidence
  with an inferred owner, not a HUD reading. A separate ADS toggle without firing or moving is still useful for field
  discovery, not for shot validation.
- **Plant start, carrier and duration (wanted 2026-12-12):** With one attacker and one defender, record the full plant from before the defuser is carried through the **Planting…** prompt and the completed plant, with the HUD clock and the carrier's name visible. Report the exact video time the planting prompt starts, the prompt disappears, and the plant completes, plus who carried and planted. The decoder currently has **no `DefuserPlantStart` and no carrier field**, and no planter name is decoded (the older parser's defender was a [default first-roster entry](research/PARSER_RELIABILITY.md#what-was-wrong)), so Match Review shows **Defuser carrier: not decoded** and derives a `7 s` planting band. This capture checks the real planting duration and whether a start/carrier field can be found. Also record the completed defuse and both HUD clock transitions; note both usernames and the site, and at least one other visible anchor within each phase you want checked up to the round end.
- **Health field validation:** Use normal prep and action countdowns. Record the affected player's POV with health and the round clock visible. Hold full HP for 10 seconds, then take two or more distinct non-lethal HP changes at least five seconds apart. In-game self-damage is fine if it leaves a clear HP change. With a second player, keep both still between changes. Include an elimination if possible and let the round finish so the file saves. Save the original replay and video, and note the affected player, the HUD clock and visible HP before and after each change. This is enough for a first pass. A separate no-damage round with the same operator and a second damage round make stronger controls. The [tail probe](research/AIM_PITCH_AND_HEALTH.md#health-candidate-exists-in-the-tail) uses these anchors to test ownership, time and HP scale.
- **Live Review smoke check:** If you have the app open on a second monitor, note whether the saved round appeared automatically and whether **Open Round N in Match Review** opened that exact round. Time it from the file save if you can see it; the game may delay the save. See [Live Review](LIVE_REVIEW.md) for expected behavior.

## 4. Entity and world-state controls (wanted 2026-12-14)

For the defuser floor check, keep the planted case and a nearby fixed landmark in frame after completion. If possible, walk away while keeping the case visible. This checks the [estimated floor point](research/ENTITY_WORLD_STATE.md#planted-defuser-position) separately from the planter's pose.

One player-reported [Villa claymore death](research/ENTITY_WORLD_STATE.md#a-still-deployable-one-labelled-claymore-death) is available. The paired controls are still missing. Use a standard-clock recording, keep the HUD clock in the video, and note the video time and map landmark of every action.

For the [operator cross-check](research/GADGET_DISCOVERY.md), capture the final loadout after repicks. Keep the same operator and spot in the comparison round. Separate actions by at least 10 s. Label equip, cancel, release or placement, impact, activation, pickup or destruction, and visible effect end separately. Include a no-use round and a different secondary on the same operator. Prioritize Hibana claymore vs stun, Ace SELMA vs stun, Kapkan triggered vs intact, Wamai interception vs idle, and Goyo canister vs ignition. For smoke and flash, keep a second POV where possible and note whether a visible effect occurred.

- **Plant start and cancel:** one completed plant, one plant released partway, and one round with no plant attempt where an attacker still interacts with things (rappel, breach, barricade). Note when **Planting…** appears and disappears and who planted. Repeat the completed and canceled pair for a defender disable. This tests the [plant marker](research/ENTITY_WORLD_STATE.md#post-hoc-plant-marker): the same record about 7 s before completion, also on a cancel, and never in the quiet round.
- **Death-time object:** one elimination with the body and anything it drops in view, one death without a killer (a fall), and one down followed by a revive. Say what appears on screen.
- **Static gadget and ownership** (also checks [Typical setups](TYPICAL_SETUPS.md) labels and positions)**:** two defenders each place a different named gadget at a named spot, at least 10 s apart, and one is destroyed later. Keep a matching round where nothing is placed.
- **Drones:** two attackers drive their own drones at different noted times while a defender does nothing. Then park both, have the defender shoot one and leave the other, and have its owner pick that one up later. Note each time. Keep the destroyed drone in frame through its visible disappearance. Record a quiet control with the parked drone and no defender nearby for the same interval. This tests the [terminal timing lead](research/ENTITY_WORLD_STATE.md#drone-terminal-timing-follow-up).
- **Default cameras:** Record a defender opening a named stock camera, switching to a second named camera, and exiting observation mode, with the HUD clock and viewer name visible. Then have the attacker destroy the first camera while the second stays intact. Save the `.rec` and footage from both sides if available, and note the camera names and HUD times. This provides independent labels for viewing, switching, destruction, and an intact control.
- **Deployed shape:** a Kiba barrier (or similar) thrown at a named spot and left until it ends. The earlier Chalet source round is no longer in the local library; if a copy exists, keeping the original file also works.
- **Smoke:** one named smoke deployed at a named spot and noted HUD time, held in view until it clears, plus a matching round with none.

Wall, hatch and barricade state still use [section 1](#1-wall-control-and-action--do-this-first), with an untouched reference panel. Other game builds need the same pairs recorded on that build.

## Validation controls (wanted 2026-12-29)

One short Custom round each on `10079330`, noting the HUD clock at each event. Details: [validation failures](research/VALIDATION_FAILURES.md).

- Stand still for ten seconds, then be killed.
- Be downed, stay down for several seconds, then be finished.
- Kill with a gadget and with melee while facing away from the victim.
- Play Skopos and switch shells several times, including just before dying; leave the idle shell where it can be destroyed and have it shot.

## Map scale check

One Custom round on **Nighthaven** (or Lair), recorded with video. Stand at one edge of a floor hatch, walk straight across it to the other edge, then walk the length of one long straight wall from corner to corner. Note which hatch and wall. The saved positions give both lengths in metres, to compare with the [sheet hatch and fitted scale](research/MAP_SVG_PLAN.md#scale-audit-phase-0).

## Send back

- The original `MatchReplay` **folder names or local paths** for both matches; leave the `.rec` files and filenames intact. Copy the original folders somewhere safe if they may rotate out. If available, include the game build and exact usernames. State which checks were skipped or are missing a replay file.
- The **local path(s)** to the HUD recording and in-game replay clips. Keep original files local (inside this repo, use ignored `out/`). If the app did not save the control and action as separate matches, report the actual folder/round mapping.
- A few timestamp notes. Format: `match | round | phase | HUD clock | video time | actor | action | landmark/floor`. For example: `B | R1 | action | 2:14 | 01:17.400 | Player A | opening made | panel beside north doorway, B`. Mark prep/action/post-plant explicitly. Capture at least two distinct visible anchors in each usable segment and a third where possible so one can be held out for checking alignment.

You don't need to run decoder commands. A clean wall pair with timestamp notes is enough for the first pass.
