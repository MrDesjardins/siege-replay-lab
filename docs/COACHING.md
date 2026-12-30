# Native tracks and deterministic coaching

The native channel decodes the saved replay into ten player tracks, kill/plant
events and floor bands. Coaching is then a pure Python pass over that evidence:
every finding names the round, round-local time, HUD clock, involved players and
the numeric evidence behind it. Nothing here reads a screenshot, a stream or the
live game process.

## Where the concepts come from

- SiegeGG's player-rating model and its explanation of KOST, opening picks,
  trade differential, survival, clutches and multikills:
  [rating rebalance](https://siege.gg/blog/946-player-rating-rebalance),
  [support value](https://siege.gg/news/support-value-in-siege-explained-with-the-new-rating-model).
- Broadcast/analyst commentary on man advantage, trading, vertical and map
  control in the 2:00–1:00 mid-round window, anchor vs roamer roles, defaults vs
  executes and droning before committing:
  [Red Bull pro tactics](https://www.redbull.com/gb-en/rainbow-six-siege-pro-tactics),
  [SiegeGG attack guide](https://siege.gg/news/how-to-attack-in-rainbow-six-siege),
  [competitive strategy](https://simplykalaa.com/rainbow-six-siege-competitive-strategy-how-pro-teams-actually-win-rounds/).

Those sources describe *what good teams do*. The implementation below is a
literal reading of the decoded tracks, not a model of intent. Where the replay
cannot observe something (line of sight, utility, comms), the metric is omitted
or qualified rather than inferred.

## Source contract

`native_tracks.build_payload` emits `native/1`:

- `players[]`: name, team index, side, operator.
- `tracks{name: [[t, x, y, z, heading|null], ...]}`: metres, seconds since
  preparation started, 5 Hz. `heading` exists only where the verified yaw
  quaternion exists.
- `shellSwitches{name: [t, ...]}` (only when a player changes body, as Skopos
  does): the time of the first row from each new body. No distance, speed,
  floor change or position is derived from a step into one.
- `events[]`: `t`, HUD `clock`, `phase`, `type` (`kill`/`plant`/`other`),
  killer/victim, positions at the event and, for kills, the killer heading error.
- `validation`: `pawnsMapped`, `deathsWithin2s`, `deathsByRecord`, `killsUnder45m`,
  `headingWithin30Pct`.
- Match level: `bounds` (x/y extent and clustered floor bands), `footprint`
  (2 m defender-preparation cells across all rounds), `validation.status`
  (`validated` only when every round meets every threshold) and provenance
  (file hashes + round-metadata hash). Results are cached under
  `out/native/` keyed by those hashes.
- Clustered floor bands are a fallback, not room truth. When a registered
  map3d plan exists, the coaching endpoint rebuilds floors and the preparation
  footprint from that plan's audited z bands, so Lair's 27–41 m range resolves
  to B/1F/2F/Roof instead of collapsing to one "Roof" band. The response's
  `heatmapRegistration` names the registration that produced the cells, or is
  null for decoded bands. Unmatched samples stay on a world-coordinate grid;
  missing sheet images also fall back to a grid. Unclassified attacker samples
  through the checkpoint cannot support a slow-entry finding. The native cache
  key includes `EXTRACTOR` (`native_tracks/12`); existing cache files remain on disk.

The acceptance gate from [NATIVE_FORMAT_SPEC.md](research/NATIVE_FORMAT_SPEC.md)
is met for `Match-2026-12-01_19-28-07-25504`: all six rounds report 10/10 pawns
mapped. For eligible events, 45/45 victims stop within 2 s, 33/33 kill distances
are under 45 m, and 30/32 killer headings are within 30° of the bearing to the
victim. These are replay consistency checks. `python -m unittest test_native_tracks`
includes a real-match smoke test that skips when the folder is absent.

## Metric definitions (exact)

All times are round-local seconds, with preparation starting at `t = 0`. The
HUD clock is `225 − t` in the action phase (`225 = 45 prep + 180 action`).

### KOST and the kill feed

For each player and round:

- **K** — at least one `kill` event where the player is the killer and the
  teams differ.
- **O** — the player is the reported actor on a plant/defuse event. Plant
  attribution is unreliable on this build, so objective credit is surfaced as
  found, never corrected silently.
- **S** — the player is never the victim of a kill event.
- **T** — at least one of the player's deaths was traded (below).
- **KOST** — any of K/O/S/T. Match aggregate `kostRate = KOST rounds / rounds`.

**Confirmed KOST** is the stricter UI badge: K/S/T count only when the decoded
feed or track proves them. On this build objective attribution is never
verified, so O is surfaced as a reported fact but never adds confirmed KOST by
itself. The payload covers both counts (`kostRounds`,
`kostRoundsWithUnverifiedObjective`) so the UI can say how many rounds depend on
the unverified objective report.

### Opening pick and trade

- **Opening kill/death** — the first enemy kill in the feed. A player gets
  `openingKill` as killer, `openingDeath` as victim.
- **Traded death** — for a death at `t`, scan later kills in feed order. The
  death is traded when a teammate of the victim kills the original killer with
  `0 < Δt ≤ 5.0 s`. The first such kill wins. One avenging kill can trade one
  death; later deaths are untraded rather than counting the same kill twice. A
  **trade kill** is a kill that avenged a teammate's death inside the window.
  Team differential sums those two counts.

### Posthumous kills and caught together (2026-12-12)

The replay health track records HP but not down, revive or gadget events. Two
findings use it without pretending to know more:

- **`killer_already_eliminated`** - when the credited killer's trusted
  elimination time (a kill/death event with a packet time, or a 0 HP reading with
  no later above-0 reading) is earlier than the kill. The firm wording
  (**a posthumous kill, not a gunfight**) needs both times packet-timed: the
  elimination and the credited kill, with the elimination strictly first. A
  feed-clock kill time or a terminal 0 HP run is hedged
  (**a possible posthumous or device kill**) because one side is not decoded
  evidence. The card says the damage source is not decoded and never names the
  device or trigger actor; an HP-only run's source row says
  **damage source not decoded** rather than **device or other**. Only the firm
  variant suppresses `untraded_death`, because only then is no gunfight possible;
  a hedged claim leaves the death eligible as an untraded duel. Packet death
  evidence is preferred over an earlier zero-HP run. In [Coastline R6](research/GADGET_DISCOVERY.md#playback-and-map-checks),
  Kapkan received kill credit 46.9 s after elimination. The two feed labels
  are 1:19 and 0:34. The elapsed-time display estimates 1:21 at elimination.
  A nearby candidate object leaves the coaching verdict unchanged.
- **`caught_together`** - a spacing heuristic, not decoded utility state. When a
  teammate's death tick is within `0.25 s` of another teammate losing at least
  `25 HP` within `5 m` on the same floor, the coach emits one cue for both
  players. The two windows can join readings up to about `0.5 s` apart, so the
  cue says **within ~0.5 s** unless the recorded timestamps are equal. The HP
  loss is measured from the previous recorded health reading, because the track
  only samples changes. The teammate must be alive at the kill; geometry uses
  the victim's supported pose time (`spacingSampleT`) for both players on the
  same floor. The HP join stays on the elimination and health clocks.

Both thresholds are named constants (`CAUGHT_TOGETHER_HP_LOSS`,
`CAUGHT_TOGETHER_DISTANCE_M`, `CAUGHT_TOGETHER_WINDOW_S`) and both findings state
their method and limit. A cue with an empty subject is visible for either
involved player, so reviewing as either teammate shows it.

### Multikill, clutch, man advantage

- **Multikill** — cluster one player's enemy kills while each kill is within
  `10 s` of the previous one. A cluster of 2+ is a 2k/3k/4k/5k.
- **Clutch (1vX)** — after a kill leaves a team with exactly one living player
  and the other team with at least one, a clutch starts for that survivor. It
  ends when the survivor dies (lost), or at round end (won iff their team won).
  `killsDuring` counts kills by the survivor inside the interval. X is the
  enemy alive count at the start.
- **Man advantage** — after each kill, if the killer's team has more alive
  players, record three separate states, each with its own timestamp: the first
  advantage, the peak advantage and the final advantage state. The team
  `converted` the advantage if it won the round and `lost` it otherwise. This is
  an alive-count fact, not a claim about map control.

Alive counts start from the decoded roster per team (normally five). A kill is
ignored for the simulation when killer or victim is not on the roster, or they
are teammates; a team kill still removes the victim from **their own** team and
does not create an advantage for the shooter's team. Advantages are only formed
from living players at the kill tick. A post-plant `1v0` is a defuse race, so it
is not recorded as a playable man advantage and cannot count as conversion or
loss; `aliveAtEnd` still reports the final counts. Each of first, peak and final
advantage keeps its own timestamp and clock rather than reusing the round clock.

### Individual position

From each track (5 Hz, cleaned to strictly increasing finite samples):

- **Distance travelled** — sum of 3D step distance for consecutive samples with
  `0 < Δt ≤ 1 s`. Longer gaps are not bridged. A track with fewer than two
  usable intervals reports `distanceM = null` ("unavailable"), never `0 m`.
- **Time stationary** — sum of `Δt` where horizontal speed `< 0.5 m/s` and
  `Δt ≤ 0.5 s`.
- **Average speed by phase** — distance and time classified by the segment
  midpoint into prep (`t < 45`), action (`45 ≤ t < plant`) and post-plant, and
  divided by the covered seconds only. A single sample has no speed.
- **Floor timeline** — observed runs per floor band; a gap over 1.5 s or a
  floor change closes a run.
- **Heatmap** — 2 m cells per floor. `dwellS` is the sum of the sample-to-sample
  intervals, an estimate from 5 Hz sampling. The cells are a layer on the
  Replay map, painted below the trails and player markers, so they use
  that canvas's world→screen projection and its pan, zoom and Fit. The playhead
  markers stay at the current pose; the heat covers the chosen phase of the
  whole round. A decode with no per-phase cells says so rather than drawing an
  empty floor, and team heat sums only the members the decode tracks. Empty
  cells mean no supported sample, never an unsecured room. The coaching map
  hides preparation-footprint squares because those cells are unlabelled
  occupancy, not rooms.

The decoder resamples to a 5 Hz grid, so a sample between two packets is an
interpolated pose, not an observed one. Downstream code treats samples inside a
gap longer than `1.5 s` as missing and never draws across the gap. At a death
tick, an event-anchored pose is used when the packet carries one; otherwise the
last track pose may be held for up to `3 s`. The finding evidence labels the
source of the pose used separately from the last playback sample's age.

### Team position and spacing

Sampled once per second while any member has a sample:

- **Centroid** — mean x/y of living members with a sample at that second.
- **Spread** — mean horizontal distance from the centroid.
- **Same-floor** — largest count of members on one floor (and that floor).
- **Roster coverage** — `rosterCount` living members, `trackedCount` with a
  supported sample, and `coverage = trackedCount / rosterCount`. Missing names
  are listed in `untracked`; the gap is never filled from another player.
- **Floor groups** — per-floor names and counts at that second.
- **Nearest pair** — `minPair` over all supported pairs. `sameFloorMinPair` and
  `crossFloorMinPair` are separate, so a close horizontal pair on different
  floors is never presented as a same-floor distance. `crossFloorPairs` gives the
  denominator.

The spacing chart draws one line per team and **breaks** the line wherever that
team has no sampled position; it never connects two samples across a missing
interval (for example Coastline R4's 208.1 s → 227.1 s gap). A break means "no
measurement", not "spread was constant". The chart has elapsed-time ticks on x,
metre ticks on y, a legend for both team lines, death and isolated-death marks,
and the playhead. Drag the chart or use its slider (keyboard-accessible) to move
the shared playhead; a click or drag seeks native playback.

At each death, the victim's **nearest living teammate overall** and the
**nearest living teammate on the victim's floor** are computed separately at the
victim's supported pose time. Teammates already eliminated at that time are excluded. A death is **isolated** only when the
nearest living same-floor teammate is over `12 m` away. A different-floor
teammate can look close in horizontal metres and still have no trade angle. If
the victim position is unavailable, the result is **unknown**, never isolated.
This is a geometry flag, not proof that the death was untradeable: the feed
separately records whether a trade happened inside 5 s.

The **event anchor** `victimPos` carries `victimPosT`, its own elapsed time. Its
age at the elimination is reported separately from the playback track's sample
age. An explicit null anchor leaves location unknown. An omitted legacy anchor
can use a supported playback sample at that sample's time; a legacy anchor with
coordinates but no time can mark a location but cannot support a spacing verdict.

### Team occupancy and route bins

- **Occupancy** (`occupancy`) groups supported dwell by phase and floor, per
  team and per player. `trackedSeconds` sums covered intervals (`dt ≤ 1 s`)
  whose right sample carries the floor. The team `denominatorS` is phase seconds
  times roster size: the maximum if every member were tracked for the whole
  phase. It is not an expected-position model, and a low number is not proof
  that a room was empty.
- **Route bins** (`routes`) sample each player at `15 s` elapsed intervals. A bin
  exists only when interpolation is strictly inside one observed segment, so a
  gap stays missing. Attacker bins before the action phase are absent because
  those pawns are not replicated. Route comparison uses only bins present in
  both rounds and does not fill the attacker's preparation.

### Response windows

Two named rules are kept separate and must not be mixed:

- **Coaching trade** — a teammate kills the killer within `5.0 s`, counted only
  from the kill feed. This is `RESPONSE_RULES.coaching`.
- **Aim duel trade** — a mutual reply inside `3.0 s`, reconciled by Aim.
  This is `RESPONSE_RULES.aim`.

A reply between 3 and 5 seconds is a Coaching trade but not an Aim trade. A
death that is untimed in the feed is counted in feed order (`feed.untimed`) and
never assigned an elapsed time, so it cannot enter either window. Proximity
never creates a trade.

### Round story

`story` ranks at most three supported spatial observations for a round: isolated,
roam or late-rotation deaths, documented trades, other spatial findings, and
measured spread changes of at least `4 m` between consecutive one-second
samples. A spread change is a review cue, not proof that a player was exposed.
The full feed, including untimed results, stays available separately.

### Attacker tempo

- **Building footprint** — 2 m cells occupied by defenders during preparation
  (`t ≤ 45`), across all rounds, excluding the `Outside` band. It is the only
  honest "inside the building" base because the replay has no building mesh.
- **Objective** — centroid of all defender preparation positions on the site
  floor (the floor with the most defender preparation samples across the match).
- **First entry** — earliest attacker sample whose 2 m cell is in the footprint
  and whose floor is not `Outside`.
- **First site pressure** — earliest attacker sample within `10 m` (3D) of the
  objective centroid.
- **Plant** — first `plant` event time. The HUD display resets to the `0:45`
  defuse countdown at that instant.
- **Checkpoint** — the 1:00 action clock (`165 s` elapsed), or the effective end
  of the round if the round ends or the plant completes earlier. A round that
  ends before the checkpoint gets `checkpoint not reached`, never `slow`.
- **Coverage through the checkpoint** — the longest continuously observed
  attacker window in `[45 s, checkpoint]`, using only intervals `≤ 1.5 s`. It is
  usable when the best window covers at least 75 % of that span and its last
  sample reaches the checkpoint. A track that stops early or gaps out is
  missing evidence, not proof of a slow entry.
- **Verdict** — `slow` when an entry is found after the checkpoint, or when no
  entry is found but attacker coverage through the checkpoint is usable;
  `rushed` when entry is before elapsed `75 s` (action clock 2:30); otherwise
  `on pace`. `coverage unavailable` means attacker samples exist but do not
  cover the checkpoint, `no footprint` means no defender-preparation footprint
  exists to test entry against, and `no coverage` means no attacker samples
  exist after preparation. These are missing-measurement states, not slow
  entries. Intel use is not observable, so `rushed` never claims that nobody
  droned.

### Defender roam

Distance from the **inferred setup centroid** over time. A death is a **roam
death** when it happens more than `15 m` horizontally from that centroid; the
finding states the victim's floor when it differs from the centroid's floor, so
a cross-floor distance is never presented as same-floor site presence. A **late
rotation** is a *living* defender more than `15 m` from the centroid at the
first on-site defender death, or at the plant when no on-site defender died
first. Dead defenders are excluded from late-rotation checks. `setup_geometry`
only resolves the site floor from the round's own label; when it cannot, the
match-wide objective is suppressed instead of coaching against another floor.

### Operator pick coverage

The same signature-gadget list the UI used (hard breach, denial clear,
electronic intel, soft destruction, flank control; breach denial, information,
area denial, projectile interception). A role is a **gap** when no lineup
operator appears in its list. Secondary gadgets, bans and actual utility use are
not decoded, so a gap is a lineup question, not a verdict.

### Recorder focus

Findings carry a `subject` (the player the finding is about) or are team-level
(`subject = ""`). The recorder's *do well* list is positive findings where the
recorder is the subject; the *fix* list is negative findings where the recorder
is the subject, or team findings they were part of. Items are ranked by an
impact score, then round and time. Every item carries a `jump` object with the
round, `t`, clock and players, so the UI can seek and highlight.

## Explicit limits

1. **No line of sight.** Positions do not prove that a teammate could see or
   shoot the killer. Proximity is not a tradeability proof; the trade count
   comes only from the kill feed.
2. **No utility, destruction, smoke or drone-intel state.** Entry timing is a
   timing observation, not proof of what was scouted.
3. **Plant/defuse attribution is unreliable** on this build. Objective credit in
   KOST is reported as found.
4. **Attacker pawns are not replicated during preparation.** Attacker routes
   before the action phase are absent, so tempo only sees the action phase.
5. **Heading is partial.** Only verified yaw quaternions produce a heading; the
   rest are `null` and the UI draws no wedge.
6. **Floors are registered bands when a map is registered**, otherwise clustered
   elevation bands — never a navmesh or a room name. A high-z map such as Lair
   gets B/1F/2F/Roof from its registered plan; uncapped clustering still keeps
   its range visible when no plan is available.
7. **5 Hz sampling and interpolated event times.** Speeds and dwell are
   estimates; death packets can trail the shot by about a second. A gap longer
   than `1.5 s` between observed poses is kept as a gap by resampling,
   interpolation, trails and coaching, and is never drawn as a straight line.
   A gap whose ends are [at the same spot](research/STILL_POSITIONS.md) is filled
   as standing still, so it counts as covered and stationary time. Rows that
   only hold a last known position are skipped and stay a gap. At
   a death tick the last observed pose may be held for up to `3 s` and is marked
   as held, not interpolated.
8. **Tempo checkpoints are review targets**, not pro benchmarks. Contact can
   begin before the first kill.
9. **Occupancy denominators are maxima.** Team coverage divides by phase seconds
   times roster size; deaths and missing tracks lower the observed dwell rather
   than proving an area was empty. A floor group is only the current supported
   sample set.
10. **Route bins are sampled comparisons.** They use supported 15 s bins only;
    missing bins and the attacker's unreplicated preparation are never filled.
11. **The round story is a shortlist.** It ranks supported spatial findings and
    measured spread changes; it does not replace the full feed or rank intent.

## Review surfaces

- **Coaching is a panel in Replay, not a workspace (2026-12-18).** The Replay rail has
  a **Coaching** section (open by default) with Findings (the finding detail and
  the finding's **Save cue** action; Team Recap's setup review (`SetupCue.tsx`)
  saves setup-pair cues separately), Rounds, Spacing, Heatmap, Picks,
  [Patterns](DEATH_PATTERNS.md), KOST, positions and
  limits, sharing the native playhead, round and player with the map. The Replay
  rail no longer repeats a separate Round story or What to review list: the
  Findings tab is that shortlist. `workspace=coaching` and the legacy
  `workspace=deterministic` still resolve (to Replay); `coach=heatmap` switches the
  map layer on, other `coach=` values open the matching tab, and Replay links keep
  `coach`. `/api/matches/<id>/coaching` is unchanged.
- A finding about a timed kill or death has **Rewind the setup** in its detail. It selects that event on the Replay map above and starts the [setup comparison](research/REPLAY_SCENES.md#rewind-the-setup-2026-12-17) from the nearest earlier placement within 5 m. **Save cue** inside the comparison stores a `setup_review` practice cue through the same store as Replay. The finding's own **Save practice cue** is unchanged, and the button is absent for findings without a timed feed elimination.
- The heatmap is a layer on the Replay map, not a second chart. The
  map's **Heatmap** button and the on-map legend turn it on, choose **Player**
  or **Team** and **Prep**, **Action**, **Post-plant** or **Whole round**, and
  list floors with tracked time. The cells use the replay canvas's own
  projection, so they pan, zoom and Fit with the registered sheet and the same
   painted rectangles answer hover hit testing. Hover clears when the view or
   data changes. Colour uses estimated dwell relative to the longest dwell in
   a cell on the current floor. The legend shows the floor and cell dwell, and
   selecting a floor there moves the map. The heat summarises the selected
   phase of the whole round; Team counts only members with cells in that phase.
   Empty cells mean no supported occupancy in the selected phase. If the map
   and Coaching use different floor registrations, or a visible plan sheet
   does not match the replay floor, the legend explains why the layer is hidden.

## API

- `GET /api/matches/<id>/native?round=N&file=R01.rec&file=R02.rec` — full native
  payload (all rounds stay present for the all-round footprint) plus
  `activeRound`/`active`. The repeated `file=` names the replay-file scope of the
  decode the browser holds; the service answers from the fresh decode with
  exactly that file set (the active one, the verified full one or a cached
  earlier one) or returns 409 so the client reopens it, and `fileRevisions`
  lists exactly those files. Without `file=` the active (last) decode answers;
  a `round=` alone may also use the verified full decode when the active one
  lacks that round.
- `GET /api/matches/<id>/review?file=...` — the same `file=` scope for the
  Team analysis review payload.
- `GET /api/matches/<id>/coaching?player=NAME&round=N&file=...` — same `file=`
  scope; all round reports,
  player/team aggregates, the recorder focus lists, named response rules, and
  the per-round `feed`, `occupancy`, `routes`, `spacingChanges` and `story`
  fields. The full feed stays present.
- `GET|POST /api/matches/<id>/calibration?map=coastline&build=...&sheet=1` —
  read or save a manual two-point blueprint calibration under
  `out/calibrations/`. The overlay is never auto-aligned; it is drawn only from
  a saved calibration.

Both native and coaching require a successful decode first and re-check the
replay file fingerprints, so a changed file cannot be served as stale evidence.

The round reports do not depend on `player`; only `player` and the recorder
focus lists do. The service builds them once per match
(`coaching.build_coaching_rounds`) and keeps the last four matches, keyed by the
decoded file revisions, the floor registration and the floor bands. A new
decode, a changed file or a map re-fit rebuilds them. On saved 9-round match
`b92015c9d0c0ab2e` the first request took about 1.0 s and each further player
about 0.1 s (measured in-process, 2026-12-16).

Cross-match death patterns have their own endpoints,
`GET /api/coaching/death-patterns?player=NAME[&profile=ID]` and the
session-token-guarded `POST /api/coaching/death-patterns/analyse`, shown in the
rail's **Patterns** tab. See [Death patterns](DEATH_PATTERNS.md).

While another player's coaching loads, the map heatmap keeps drawing from the
last coaching result for the same decode, because its per-round cells cover
every player. The Coaching panel itself still waits for the new player.
