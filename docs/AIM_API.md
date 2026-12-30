# Aim hub contract (v1)

Engagement detail can include `defensiveSetup: {x,y,z,floor,source,roamDistanceM}` after an index update. It is the preparation centroid from Coaching, not the bomb position. The fight brief compares the defender’s horizontal distance to this estimate and identifies their closest tracked teammate half a second before the replay anchor. The heading highlight uses the largest recorded victim offset in the final 550 ms and links to that sample; it does not identify the shot moment or prove visibility.

This contract is shared by the Aim backend and frontend. Update its examples when changing the API or the evidence it describes.

- **Map3D**: `map3d.py`, `research/map3d/`, `test_map3d.py`. Builds the 3D map geometry and fits it to native coordinates.
- **Engine**: `aim_engine.py`, `aim_store.py`, `server.py`, `native_tracks.py`, `research/native/extract.py`, `test_aim_engine.py`, `test_server_aim.py`. Covers ingestion, engagements, metrics and the HTTP API.
- **UI**: everything under `ui/`. Covers the Aim hub and the 3D theater.

General rules:

- All coordinates are **native replay metres**: x and y are horizontal, z is up, and z is ground-snapped foot height. Times are **seconds since prep start**, matching `native_tracks` tracks.
- Every value that may be unknown is `null`, with a reason in a sibling `reasons` map. Nothing is guessed.
- Recording player = the user, and is the default `player`.

---

## 1. Map geometry: `GET /api/aim/map3d/<slug>`

`slug` is a map key from `MAPS` in `map3d.py` (for example, `coastline`, `lair`, or `calypso`). The API serves `map3d.load_map(slug)`, which returns this dict, or a 404 when no geometry exists. A geometry response without a usable registration does not align with replay coordinates.

```jsonc
{
  "schema": "map3d/1",
  "map": "coastline",
  "registration": {
    "status": "fitted" | "approximate" | "unregistered",
    "method": "string",                // e.g. "track-occupancy fit, 2 matches"
    "matches": ["Match-..."],          // matches whose tracks were used
    "metrics": { "insideRatio": 0.97, "wallHitRatio": 0.01, "heldOutInsideRatio": 0.95 },
    "pixelToWorld": [[a, b, c], [d, e, f]]   // world = A · [u, v, 1], u/v in sheet pixels
  },
  "floors": [
    {
      "name": "1F",              // label used in the UI
      "sheet": 1,                // blueprint sheet number -> /blueprints/<map>-<sheet>.jpg
      "image": "/blueprints/coastline-1.jpg",
      "zBase": 2.9,              // world z of this floor's walking surface (m)
      "height": 3.4,             // wall height up to the next floor (m)
      "zBand": [2.08, 5.58],     // native z band whose samples belong to this floor
      "imageCorners": [[x, y], [x, y], [x, y], [x, y]],  // world positions of sheet TL, TR, BR, BL
      "walls": [                 // world-space boxes, axis-aligned in sheet space then transformed
        { "a": [x1, y1], "b": [x2, y2], "thickness": 0.25, "kind": "solid" | "breakable" }
      ],
      "windows": [ { "a": [x1, y1], "b": [x2, y2], "thickness": 0.25 } ],  // optional blueprint window spans
      "hatches": [ { "center": [x, y], "size": [w, d] } ],   // breakable floor traps
      "footprint": [[x, y], ...]                              // building outline polygon (world), may be empty
    }
  ],
  "outside": { "zBase": -0.3 },   // ground plane level
  "caveats": ["string"],
  // Optional, display only: stair flights mined from saved climbs (research/map3d/stairs.py sidecar).
  "stairs": { "schema": "map3d-stairs/1", "cell": 0.25, "method": "string", "sources": ["match"],
              "caveats": ["string"],
              "flights": [{ "from": 0, "to": 1, "floors": ["B", "1F"], "zRange": [-3.7, 0.0],
                            "cells": [[x, y, treadZ]],
                            "evidence": { "climbs": 13, "players": 9, "rounds": 8, "matches": 2 },
                            "confidence": "observed" }] }  // or "single-climb"
}
```

An `unregistered` map can still be drawn standalone (pixel scale 0.08 m/px), but the UI must not overlay player tracks on it. Instead it shows a "map not aligned to this replay" chip and falls back to floor grids.

Optional `registration.passages.spans` entries store the source wall endpoints `a` and `b`, a `floor` name, and the open interval in metres from `a`. A span with `reviewedDoor: true` supplies doorway trim for the static gap already cut into the published wall geometry. The span also lets a future wall retrace carry the gap forward.

## 2. Engine endpoints

All responses are JSON. Errors come back as `{"error": "..."}` with an HTTP status.

### `GET /api/aim/status`
```jsonc
{ "matchesInRoot": 16, "matchesStored": 14, "importing": false,
  "progress": { "done": 14, "total": 16, "current": "Match-...", "errors": [{"match": "...", "error": "..."}] },
  "players": [ { "name": "noSleep_rb6", "matches": 14, "isRecorder": true } ],
  "defaultPlayer": "noSleep_rb6",
  "pending": [],
  "failed": [ { "matchId": "...", "name": "...", "reason": "...", "fingerprint": "...",
                "files": ["...-R01.rec"] } ] }
```
`failed` is in memory for this service run and carries the verified file scope a
manual retry can repeat; `lastErrors` is the durable copy (without a scope).

### `POST /api/aim/import`  body `{ "matches": ["<match id>"] }`, `{ "all": true }`, optional `"force": true`, `"auto": true` and `"files": ["<name>", ...]`
Starts a background import (decode → native tracks → engagements → store) and returns `202` with the status payload. Already-stored matches whose files are unchanged are skipped unless `"force": true`. `"files"` scopes a manual import to a single match (for example, the failed job's scope from `status.failed`); omitting it keeps the full-match behaviour. An automatic client sends `"auto": true`; the server then imports only files Live Review has verified as readable. Automatic imports fail closed:

- `409 {"code": "aim_auto_unverified", ...}` when no readable file has been verified yet (transient: wait for the next Live poll; it never falls back to the whole inventory).
- `409 {"code": "aim_busy", ...}` when another import holds the slot (transient).
- `409 {"code": "aim_auto_failed", ...}` when that exact fingerprint already failed (terminal for the revision; an explicit retry without `auto` still runs).

A stored index records each source file's size and mtime stamp. Readiness and
automatic scheduling use file coverage: a wider stored index covers a narrower
verified Live scope only when every target file is present at the same stamp.
An automatic job is dropped without publishing if a verified stamp changes at
parse time or immediately before publish, and a narrower automatic job never
replaces a wider index whose files are all still current.

### `GET /api/aim/overview?player=&since=&map=`
```jsonc
{
  "player": "noSleep_rb6",
  "totals": { "matches": 14, "rounds": 98, "engagements": 160, "kills": 70, "deaths": 90 },
  "kpis": [
    { "key": "duel_win", "label": "Duel win rate", "unit": "%", "value": 0.44, "lo": 0.38, "hi": 0.50, "n": 160,
      "trend": [ { "matchId": "...", "playedAt": "2026-12-01T19:28:07", "mapName": "Coastline", "value": 0.33, "n": 7 } ] },
    // keys: duel_win, headshot_rate, facing_at_death, abs_horizontal_error_deg (median, deg), time_to_align_ms (median), opening_duel_win
  ],
  "bias": { "horizontal": { "verdict": "left|right|none|insufficient", "median": -0.3, "lo": -0.6, "hi": 0.1, "n": 40, "reason": "..." } },
  "breakdowns": [   // context tables, each row has n plus interval stats
    { "key": "distance_band", "label": "Distance", "rows": [ { "value": "0-5 m", "n": 20, "duelWin": {..rate_interval..}, "headshot": {...}, "medianAbsErrorDeg": 3.1 } ] },
    // keys: distance_band, elevation_rel, motion, role, map, side, enemy_op
  ],
  "focus": [ { "title": "Fights from below", "detail": "...", "group": {"elevation_rel": "below"}, "n": 12, "engagementIds": [1,2] } ],
  "recent": [ { "matchId": "...", "name": "Match-...", "playedAt": "...", "map": "coastline", "mapName": "Coastline", "score": {"us": 2, "them": 4},
               "won": false, "rounds": 6, "engagements": 7, "kills": 2, "deaths": 5, "duelWin": 0.29, "headshots": 2,
               "headline": "Heading more than 30° off the killer half a second before 2 of 4 measured deaths (rounds 1, 3)" } ],
   "locked": [ { "tier": "C", "label": "Stance matchups (stand / crouch / prone)", "reason": "..." } ],
   "plot": {
     "points": [ { "engagementId": 12, "matchId": "...", "round": 1, "clock": "1:58", "t": 82.9,
                   "outcome": "won", "playerOp": "Doc", "enemyOp": "Rauora", "side": "Defense",
                   "distanceM": 12.8, "distanceBand": "10-20 m", "motion": "moving", "role": "holder",
                   "contactSource": "detected", "horizontalErrorHead": -1.2, "verticalErrorHead": 0.3,
                   "horizontalErrorDeg": -5.1, "verticalErrorDeg": 1.3 } ],
     "coverage": { "total": 160, "plotted": 88, "missingHorizontal": 44, "missingPaired": 28 }
   }
}
```

Added 2026-12-17: each KPI carries `eligible`, the number of rows in its pool before measurement, so a client can show measured of eligible. The top-level `playableExample` is `{ "matchId", "engagementId" }` for the most recent duel in the same scope (player, `since`, `map`, exclusions) that has a playable window, or `null`. Rows indexed before `metrics.playable` existed are checked against their stored samples with the same gate; an explicit `false` stays unavailable. Aim Home uses it for **Watch one duel**.

`score` is `null` when the replays record no result (0-0 or a missing team score) or the player's team is unknown. `won` is `null` then, and also when the scores are equal; a client must not render `null` as a loss.

### `GET /api/aim/matches/<matchId>?player=&fingerprint=`
```jsonc
{
  "match": { "matchId": "...", "name": "...", "playedAt": "...", "map": "coastline", "mapName": "Coastline", "score": {...}, "won": false, "version": "..." },
  "fingerprint": "<sha256 of the stored index generation>",
  "player": "noSleep_rb6",
  "roster": [{ "name": "noSleep_rb6", "profileId": "..." }],  // participants in this match, independent of selected player
  "rounds": [ { "round": 1, "side": "Defense", "site": "...", "won": false, "operator": "Doc",
                "engagements": [ EngagementSummary ] } ],
  "summary": { "kills": 2, "deaths": 5, "duelWin": {...}, "headshot": {...}, "medianAbsErrorDeg": 0.2 },
  "feedback": [ { "tone": "good|warn|info", "text": "...", "engagementIds": [12] } ]
}
```

The response names the index generation the rows belong to. When the optional
`fingerprint` query matches Live Review's expected generation it must equal the
stored one; a mismatch returns `409 {"code": "aim_stale_index"}` so a client can
discard the read and refetch on a later poll.

`EngagementSummary`:
```jsonc
{ "id": 12, "matchId": "...", "round": 1, "clock": "1:58", "t": 82.9,
  "enemy": "shootusbootus", "enemyOp": "Rauora", "playerOp": "Doc",
  "outcome": "won|lost|traded|none", "confidence": "kill_anchored|proximity_only",
   "distanceM": 12.8, "distanceKind": "3d", "distanceSource": "anchor", "distanceSampleOffsetMs": 0,
   "elevationRel": "same floor|above|below|null", "role": "peeker|holder|both_moving|both_static|null",
  "headshot": true, "motion": "moving|slow|planted|null",
   "horizontalErrorDeg": -25.4, "horizontalErrorHead": -24.4, "minAbsError2sDeg": 25.4,
   "pitchDeg": 5.1, "pitchKillDeg": 3.5, "verticalErrorDeg": 4.1, "verticalErrorHead": 3.7,
   "verticalErrorKillDeg": 2.6, "verticalModel": "equal_eye_height", "plotVerticalErrorHead": 3.7,
  "timeToAlignMs": 310, "facingKiller": true, "maxYawGapMs": 72,
  "playable": true,
  "reasons": { "timeToAlignMs": "yaw gap 420 ms > 150 ms" } }
```

`playable` is the Replay3D playback gate computed at import time: a finite
playback window and at least one player/enemy track with two consecutive
observed positions inside it at most 0.5 s apart. It is `null` on indexes written
before this field; Live Review only enables **Open in 3D** on `true`.

### `GET /api/aim/engagements/<id>`
```jsonc
{
  "engagement": EngagementSummary,
  "map": "coastline",
  "mapName": "Coastline",
  "window": { "t0": 78.9, "t1": 83.5, "contactT": 80.1, "killT": 82.9 },
  "actors": [
    { "name": "noSleep_rb6", "team": 1, "side": "Defense", "operator": "Doc", "role": "player",
      "track": [[t, x, y, z, yawDeg|null, pitchDeg|null], ...] },  // full native rate (~27 Hz) for player and enemy
    { "name": "...", "role": "enemy", ... },
    { "name": "...", "role": "teammate|opponent", "track": [...] }   // other 8 actors, 5 Hz, same window
  ],
  "events": [ { "t": 82.9, "type": "kill", "killer": "...", "victim": "...", "headshot": true } ],
  "series": { "yawError": [[t, deg|null], ...], "verticalError": [[t, deg|null], ...],
              "distance": [[t, m|null], ...], "speed": [[t, mps|null], ...] }   // player vs enemy, ~27 Hz
}
```

Yaw convention: degrees, math convention in the x/y plane (0° = +x, counter-clockwise), as in `native_tracks`.

**Sign convention (binding for engine and UI):**
- `horizontalErrorDeg`, `horizontalErrorHead` and every `series.yawError` value are positive when the **recorded heading is to the RIGHT of the target**, and negative when it is to the left. The heading is not a decoded crosshair (see [section 6a](#6a-looking-at-contact-vs-heading-at-elimination-tiera7)).
- They are computed as `wrap(bearing_to_target − yaw)`, assuming a right-handed frame with z up. Handedness is unverified, so left/right *bias* verdicts carry that caveat.
- UI labels must use this sign everywhere: "R" for positive, "L" for negative.
- `pitchDeg` is the observed view tilt, with positive values looking above level. `verticalErrorDeg`, `verticalErrorHead`, `verticalErrorKillDeg` and `series.verticalError` are positive for aim **above the equal-eye-height target**, negative for below.

---

## 3. Contract v1.1 additions (review round 1)

These are additive. Older fields keep their meaning.

- **Validation, per match and per round.** Match objects (in `recent[]` and `matches/<id>.match`) carry:
  - `validation: { status: "validated"|"partial"|"unvalidated", excludedRounds: [n], reasons: { "<round>": ["pawn mapping 9/10", ...] } }`
  - Roster completeness is a separate check (v1.2). In a 5v5 mode (Bomb, Secure Area, Hostage) a round expects 10 players, however many the round header lists. A shorter header fails with a reason that starts with `roster-incomplete: 9/10 players in the round header`, unless the replay stream agrees with it. The stream agrees when it holds exactly as many pawn entities as listed players and the kill feed names no one outside the roster; that is a genuine short team, for example after a disconnect.
  - Each round in `matches/<id>.rounds[]` carries `validated: bool` and `validationReasons: []`.
  - Engagements from failed rounds are still stored and viewable, and carry `excluded: true` with `excludedReason`. They never enter overview KPIs, breakdowns, focus, bias or trends.
- **Event class.** `EngagementSummary.eventClass` is one of `"duel"|"team_kill"|"suicide"|"posthumous"|"unknown_killer"|"contact"`. Only `duel` (and `contact`, for contact-only stats) feeds aim KPIs. `unknown_killer` means the feed named no killer; missing pose data leaves the affected metrics null without erasing a known identity. An answering kill against the original killer by the victim's teammate within 3 s marks the original duel as `traded`. Reciprocal enemy kills with feed timestamps within 3 s also both show `traded`: preserve both victim anchors, classify the later anchored event as `posthumous` (feed order breaks an anchor tie), and compute any supported pre-death telemetry without extending dead actors' tracks. The `posthumous` row still stays out of duel aggregates.
- **Death time.** `EngagementSummary.playerDeathT` and `enemyDeathT` give the authoritative death times (seconds), or `null` if the player survived. The theater stops live POV and aim telemetry for an actor at its death time.
- **Headshots.** Headshot statistics count only known flags. Every headshot stat carries `known: n`, the count of kills with a decoded flag.
- **KPIs.** Each `kpis[]` item adds `rolling: [{ index, playedAt, value, n }]`, an engagement-level rolling window of 20 (WP4.2), plus `minN`. The overview adds `thresholds: { kpiMinN, groupMinN, focusMinN, biasMinN }`, so the UI never hard-codes them.
- **Pending imports.** `/api/aim/status` adds:
  - `pending: [{ matchId, name, reason: "new"|"changed" }]`, derived from current inventory IDs, the engine version and per-file stamps. A match whose stored index covers the verified Live scope (every target file present at the identical stamp) is not pending, even when the index is wider.
  - `failed: [{ matchId, name, reason, fingerprint, files }]`, the in-memory failed jobs and the verified scope a manual retry can repeat.
  - `lastErrors: [{ matchId, name, error }]`, which persists after an import finishes.
- **Stable IDs.** Engagement `id`s are stable across re-imports of an unchanged match. They are keyed on match, round, player profile ID and source event or contact identity. A replaced or missing ID returns `404 {"error": "engagement not found"}`, and the samples are read in one consistent transaction with the row.
- **Players.** `players[]` in status adds `profileId` and `aliases: []`, so history follows renames. `?player=` accepts a name or profile ID.
- **Angles.** All signed angles use the interval (−180, 180]. An exactly opposite bearing is +180.
- **Position gaps.** Aim does not interpolate between observed positions more than 0.5 s apart. An actor track can include `[t, null, null, null, null, null]` to mark a break; its corresponding `yawSources` entry is `null`. A series may use `[t, null]` for an unavailable value or to break its line.
- **Event timing.** A timed feed event carries `timestampSource: "packet"|"feed_clock"`; an exact (killer, victim) packet match is required to use `"packet"`, and so are two clock anchors at distinct stream offsets. `packetBracketed` is true when the packet lies within those clock offsets, false for extrapolated packet timing, and null when unavailable. Without two anchors the event falls back to the feed clock, or keeps `t: null` with `timestampSource: "unknown"`. `events[].t` uses the victim's own pre-packet death anchor where available, and `events[].packetT` preserves the source time. Standalone `death` events have no killer.
- **Raw results.** `rawKills` and `rawDeaths` in overview totals, recent matches and match summaries count decoded feed results across represented rounds, including results not eligible for aim metrics. Since v1.2 they come from reconciled kill-feed results, not engagement rows, so a decoded kill without timing still counts. There is one result per victim; a named kill beats a standalone `death` of the same victim, whatever their feed order. A team kill counts as a raw kill, and a suicide as a death only. `kills` and `deaths` count eligible duels. Match trends for rates include `successes` and `n`; recent items also expose `duelWins`, `duelTotal` and headshot coverage.
- **Contact source (v1.2).** `EngagementSummary.contactSource` is `"detected" | "fallback" | null`.
  - `"detected"`: `contactT` is a proximity/facing contact start, found by the contact detector within 3 s before the kill anchor. Proximity-only contacts are always `"detected"`.
  - `"fallback"`: no contact was detected, so the window starts 2 s before the kill anchor. Contact-time metrics (`horizontalErrorDeg`, `timeToAlignMs`, pre-aim, overshoot) are then measured from that assumed start, not from a seen contact.
  - `null`: a non-duel (team kill, suicide, unknown killer, or a posthumous row without a reciprocal timed kill) shown at its feed time with no contact window.
  - The store keeps it as `metrics.contact_source`. Rows stored before v1.2 say `"contact"`, which the API reports as `"detected"`.
- **Observed span (v1.2).** Placement, timing, and `series` use positions only inside each actor's observed span, from the first to the last observed pose. A target is never extended backward before its first sample or forward past its last, so time to align cannot start before the target has a position. The separately labeled fight-distance estimate below never supplies positions to those metrics.
- **Compatibility guarantees (v1.1):**
  - `EngagementSummary` keeps the legacy booleans `playerKilled` and `playerDied`, and adds `player` (name) and `playerProfileId`.
  - Headshot stats are `{ ...rate_interval, n: <known flags>, known: <known flags>, total: <kills> }`.
  - `kpis[].rolling[]` points carry `matchId` and `engagementId` of the last engagement in the window.

## 4. Observed view pitch and 3D fight distance (`tierA/5`)

- **Pitch coverage.** Only [checked builds](research/GAME_BUILDS.md) and verified tagged view rotations yield pitch. Full native track rows append `pitchDeg|null` at index 7, after `yawRecordType|null` and `observedPosition`; the native 5 Hz rows are unchanged. Engagement track rows append it at index 5 (the downsampled bystanders have `null`). Pitch is never synthesized from body yaw, interpolated, or held through gaps. A new import is needed to expose this evidence for existing matches.
- **Vertical placement estimate.** `pitchDeg` and `pitchKillDeg` are raw view tilt near contact and the engagement measurement end, respectively. The nearest observed pitch within 100 ms can be selected, capped at the measurement end; it is not assumed to describe the exact event time. `verticalErrorDeg` (contact) and `verticalErrorKillDeg` (end) subtract `atan2(targetZ − playerZ, horizontalDistance)` from that observed pitch using positions at the rotation sample. The model assumes **equal offsets from tracked feet to eye height**: stance, actual eye/head heights, shot timing, and line of sight are unknown. These are geometric estimates, not measured misses or proof of visibility. `verticalErrorHead` is the contact estimate in 0.25 m units perpendicular to the target sightline (`tan(error) × 3D range / 0.25 m`); it is null for absolute errors of 80° or more. To plot a two-axis estimate with `horizontalErrorHead`, use `plotVerticalErrorHead`: it requires an observed pitch at the actual tick used for the horizontal value. `series.verticalError` is populated only at observed pitch ticks with paired positions.
- **Fight distance.** On new imports, `distanceM` and `series.distance` are Euclidean **3D distances between tracked pawn positions**. Horizontal placement, head-widths and speed keep their planar math. `distanceSource` is `"anchor"` when valid paired positions exist at the decisive timestamp. For an opposing duel with a kill packet bracketed by clock anchors, fallback may use `"nearby_shared"` (a time at most 250 ms before the anchor with both positions), or `"nearby_killer_pose"` (the victim's observed anchor pose paired with the closest actually observed live killer pose within ±150 ms; the samples may have different timestamps). The fallback must be within 1 s before the packet or within 150 ms after it, does not bridge a track gap, and does not alter the aim samples. A simultaneous pair wins when equally close. `distanceSampleOffsetMs` is the selected sample's signed offset from the anchor, zero for `"anchor"`. `reasons.distanceM` describes the estimate or why it stays null. Old imports report `distanceSource: "legacy_planar"`, `distanceKind: "planar"` until re-imported and their planar distances stay out of the overview distance breakdown and focus groups. Current known distances use `distanceKind: "3d"`.
- **Vertical bias.** The overview's `bias.vertical` uses `plotVerticalErrorHead` on eligible duels with detected contact and horizontal error within the bias gate (`BIAS_MAX_ABS_DEG`). It has `verdict` (`high|low|none|insufficient`), `median`, `lo`, `hi`, `n` (paired samples), `eligible` (before requiring paired samples), and `reason`, using the existing bias sample and effect thresholds. This is a subset of the horizontal bias sample. It measures estimated placement relative to an equal-eye-height target, not shot accuracy.

## 5. Playback evidence (`tierA/6`)

- Engagement track rows can include `observedPosition` at index 6: `true` is observed XYZ, `false` is resampled XYZ (including native rotation-only ticks), and `null` or a missing flag means the source is unknown. The player and opponent keep full-rate flags; thinned bystander tracks also retain the gated position row at the observed death endpoint, even off the 5 Hz grid. The endpoint can mark the event but never acts as a live pose at or after death.
- Timed eliminations are reconciled to one result per victim. `t` is the replay anchor; `anchorMethod` is `"victim_last_sample"` or `"kill_packet"` (using the feed time when a recent observed victim pose is unavailable). `packetT`, `timestampSource`, and `packetBracketed` describe the timing entry, which may be a standalone death even when a named kill supplies the result. A plant can report `timestampSource: "clock_reset"|"feed_clock"`; this describes timing only.
- Older engagement snapshots can omit the explicit death anchors. When that happens the theater uses only a stored legacy event time or a `packet` time that is not marked extrapolated (`packetBracketed` not `false`); a feed-clock, extrapolated-packet, or untimed report stays an elimination with an unknown replay time. The end of an actor's track is never substituted for a death time, so no live pose is inferred from it. The availability copy names that state separately from a placed elimination.
- Existing matches appear as pending (`changed`) and remain playable with whatever evidence is stored. Re-import to refresh event and XYZ evidence and apply the paired-contact gap gate to stored placement metrics.

## 6. Frontend-derived evidence (`tierA/6` UI)

These readings are computed in the Aim UI from the already-stored `samples` payload. They add no fields to the JSON contract and need no re-import; older indexes that lack the source series show an explicit unavailable state instead.

- **Fight-brief samples.** Up to four observed victim heading rows inside the window, deduplicated within 50 ms. Each carries the row timestamp, `secondsBeforeAnchor`, the signed horizontal error, paired tracked height difference, nearest live tracked teammate (name, 3D range, elevation, tracked/eligible counts), and the victim’s planar distance from `defensiveSetup` when the victim is on Defense. Position provenance is labeled separately and can be observed, resampled, interpolated, or unknown.
- **Coverage strip.** Per fighter over the shared window: supported position spans split into observed rows (`observedPosition: true` at both ends) and interpolated spans (≤ 0.5 s between rows), explicit position gaps, `series`-independent yaw live/held/unknown spans, observed pitch ticks where a supported position exists, and the authoritative death cutoff. Blank means unverified. Standalone rotation rows without a supported position remain outside the payload and are not inferred.
- **Sample-level aim evidence.** The UI searches the stored signed `series.yawError` in `[max(window.t0, anchor − 2 s), anchor)` where both poses are live and supported. The seek point is the best in that subset; the engine summary can use different gates. The stored peak turn and nullable overshoot are displayed as returned, with reasons when unavailable. Heading overshoot is view response, never recoil or a missed shot.
- **Like-for-like references.** `classifyReference` compares the current fight with a candidate on side, map, elevation relation, distance band (and 3D versus legacy planar kind), and contact type (`duel`/`contact`) plus provenance (`detected`/`fallback`). It also notes whether one fight is excluded from stats. The picker exposes filters, per-criterion and all-criteria denominators for the selected reference match, and marks the chosen reference as compatible or names the differences. Missing side, distance or provenance is labeled unavailable rather than guessed.

## 6a. Looking at contact vs heading at elimination (`tierA/7`)

Aim uses recorded heading and observed view pitch under the equal-eye-height model. Shot, fire, hit and impact data are unavailable. Body-layout records (`b803`, `b003`, `b807`, `bc03`, `b802`, `b002`) can hold a view-rotation fallback. View-layout records (`b801`, `38xx`) hold view rotation. The stored track identifies the layout. Camera agreement remains unverified.

- **Looking at contact.** Both fighters need supported tracked positions at the contact anchor and the selected yaw tick. The existing paired point uses `horizontalErrorHead`, `plotVerticalErrorHead`, `plotVerticalErrorDeg`, `plotT` and `plotYawSource` in the summary and the plot-point fields below.
- **Heading at elimination.** The horizontal summary selects the latest recorded yaw at or before the actual elimination anchor (`endT`), up to and including 100 ms earlier. When no recorded yaw falls in that window, it uses a [steady facing](research/STILL_POSITIONS.md) row in the window instead, and `killYawSource` and `plotKillYawSource` are `"steady"`. A steady facing repeats a heading between two matching records; it is not a record at that tick. Both fighters need supported tracked positions at the anchor and at the selected yaw tick. The plotted point also requires an exact pitch observation at that tick and continuous position coverage on both tracks between the tick and the anchor. An earlier death can still cap the live measurement window for a reciprocal kill. The later outcome retains its own anchor and its elimination readings are unavailable when the position or yaw checks fail. Summary fields are `killPlotComputed`, `plotKillT`, `plotKillHorizontalErrorHead`, `plotKillHorizontalErrorDeg`, `plotKillVerticalErrorHead`, `plotKillVerticalErrorDeg` and `plotKillYawSource`. Missing points have `reasons.plotKillVerticalErrorHead`, including proximity-only contacts and older index versions. The standalone `verticalErrorKillDeg` and `verticalErrorDeg` detail readings may use nearby pitch within 100 ms of their anchors. `killYawSource` and `yawSource` identify the horizontal sample's record independently of pitch. The elimination anchor measures outcome time and can trail the shot by about a second.
- **Headshot.** `headshot` is the kill feed's boolean for the player's kill (`true`/`false`, `null` when unknown or the player did not get the kill). It is an outcome flag, never a hit location.

Each overview `plot.points[]` entry includes `headshot` and `kill`. A paired elimination is represented by `kill: { t, horizontalErrorHead, verticalErrorHead, horizontalErrorDeg, verticalErrorDeg, yawSource }`. Either phase can be present independently. Elimination-only entries return null contact offsets, and entries without a paired elimination return `kill: null`. `plot.coverage.plotted` counts contact pairs, `killPlotted` counts elimination pairs, and `killNotComputed` counts duels without a stored elimination-pairing check. Both charts count range limits by phase and draw connectors only where both marks are drawn. Right and up are positive. Left/right handedness remains unverified.

**Re-import.** This channel was introduced in `tierA/7`; the current `METRIC_VERSION` is `tierA/9` (section 8). Existing `tierA/6` rows retain their contact data, and the overview and dartboard report uncomputed elimination points with a re-import message. The metric version changes the engine fingerprint, so older matches show as pending. Re-import from the Aim hub (**Index all saved matches**), the **Advanced picker** (`#decode`), or `POST /api/aim/import` with `{ "all": true }`.

The UI draws the head outline centred on the target (the enemy's eye/head level under the equal-eye-height model), one head-width wide and scaled with the range selector. It assumes a standing target: stance and lean are not in the replay data, so a crouched target's head would sit lower. The torso is decorative.

## 7. Additive plot and availability fields (v1.3)

These fields are additive; older indexes stay readable and show explicit unavailable states.

- **Overview `plot`.** Contact markers require finite `horizontalErrorHead` and `plotVerticalErrorHead` and a true `paired_contact_gap_checked` flag. New indexes record the paired tick’s elapsed `t`, signed `verticalErrorDeg`, `yawSource`, distance and movement. Earlier compatible rows retain their offsets and return `null` for missing paired-tick context. `role` describes movement before the contact anchor. `coverage` counts eligible duels, contact pairs, missing horizontal projections and missing vertical pairs after a horizontal projection is available. The UI distinguishes filter matches from marks inside the plot bound and summarizes detected and fallback contact points separately. See [elimination pairing](#6a-looking-at-contact-vs-heading-at-elimination-tiera7).
- **Map labels.** Clients must resolve either a slug (`coastline`) plus `mapName`, or a payload that carries the human label in `map` (for example `Nighthaven Labs`). The Aim UI keys thumbnails and context rows through both forms and does not show a known human label as "Unlisted map".
- **Distance order.** `breakdowns[distance_band].rows` are returned near-to-far (`0-5 m`, `5-10 m`, `10-20 m`, `20-40 m`, `40+ m`) rather than by row count. Unknown bands sort last without being dropped.
- **Actor availability.** New engagement snapshots add `nextSampleT` and `nextObservedT` to each actor: the first stored row and first observed position after the playback window, or `null`. They explain a gap in text only; no pose is drawn or extrapolated from them, and older snapshots simply omit the fields.
- **Team kills.** The API still reports feed results as stored. The UI labels "team-killed" only when both names are present in the engagement actor roster with equal numeric `team` values; a missing or unmatched team stays generic "eliminated".
- **Player health.** `native/1` rounds may include `health`, keyed by roster name, and Aim actors may include the corresponding track sliced to the encounter plus the latest earlier observation. A track is `{scale, samples}` with rows `[elapsedSeconds, hp, countdownMs, onlyAt]`. Custom 3D uses the same row shape with raw snapshot ticks in the first column. `scale` sets the bar range from recorded capacity evidence or an explicit fallback. `onlyAt` is true when an untimed change follows, so the preceding value is valid only at its exact row. Aim cards can also carry `healthAtAnchor.player` and `.enemy` as `{hp, scale, countdownMs}`. The UI reports numeric zero only if the replay recorded it. These additive fields require a fresh native decode and Aim import for older caches. See [field and timing evidence](research/AIM_PITCH_AND_HEALTH.md#player-health-property-confirmed-by-two-annotated-custom-rounds).

## 8. Candidate stance (`tierA/8`)

- **Native payload.** A `native/1` round may include `stance`, keyed by roster name: `{raw, timed, clockValidated, source, valueScale, uncertainty}`. `raw` rows are `[snapshotTick, 0|1|2|null]` and are independent of position samples. `timed` rows are `[elapsedSeconds, 0|1|2|null]` only when the round clock passed a conservative phase-aware check; otherwise it is `null`. `0`, `1` and `2` mean standing, crouched and prone as a candidate mapping; a `null` value is an explicit unknown boundary (conflict, unsupported sample or assessable coverage break). No initial stance is invented and a decoded track with `clockValidated: false` is never used.
- **Aim actors.** Engagement actors may include `stance` (timed transitions clipped to the window plus the last row before it), `stanceTimebase: "elapsed"` and `stanceUncertainty`. Engagement summaries add `playerStance` and `enemyStance` labels at contact time. The labels are candidate text such as `standing (candidate)`, never verified facts. A label is stored only when the contact time is a detected contact or the explicitly supported kill fallback; feed-only reports get no fabricated label. Lookups and published transitions share millisecond-normalised bounds. Resolvers reject malformed bool/string/fractional values and treat a `null` boundary as unknown.
- **Re-import.** Stance came with `tierA/8` and `aim_engine/8`. `tierA/9` and `aim_engine/9` measure across [standing still and steady facing](research/STILL_POSITIONS.md#3d--aim-2026-12-16), so encounter counts and averages are not comparable with older indexes. Older indexes keep their existing fields and show stance as unknown; re-import from the Aim hub or `POST /api/aim/import` with `{"all": true}` to expose the new channel. The stance matchup breakdown remains locked because initial stance and labeled coverage are still unverified. See [stance research](research/STANCE.md#implementation-and-verification-2026-12-10).

## 9. Weapon ammunition (`native_tracks/17`)

- **Native payload.** A `native/1` round may include `ammo: {weapons, kills, coverage}`. Each weapon is `{entity, owner, ownerBasis, ownerRefDistance, samples, unsupported, shots, reloads, transfers, shotCount, reloadCount, transferCount}` with `samples[i] = {t, tick, value, timeBasis, offset, transferState?}` and `timeBasis` `"group_tick"` (snapshot-timer join, the whole 18-byte record inside the group) or `"clock_anchor"` (only inside the anchor span). `owner` is a roster name or `null`; a non-null owner always carries `ownerBasis: "prefix-ref inferred"` and a positive `ownerRefDistance` of `20` or `27`, the observed byte offsets before the init block. If any supported offset implicates more than one roster player, the union across offsets keeps the weapon unowned. A shot is a recorded decrement (`{t, fromT, rounds, timeBasis, timeUnknown}`), a reload is an upward jump (`{t, from, to}`) labelled reload or pickup, and a transfer is a multi-field magazine/reserve move; the reading it produces carries `transferState: true` until a later non-transfer reading and is not a magazine value. Transitions are derived in source byte order; `t` is `null` with `timeUnknown: true` when the projected time was non-monotonic. An invalid or untimed reading resets the delta baseline, so a drop is never chained across a gap. Counter values above 250 are unsupported. Elapsed times outside `[0, 285]` (225 s prep + action, plus the 45 s defuse phase and 15 s margin) are not used. `coverage` counts timed entities, owned entities, samples, shots, reloads and transfers.
- **Per-kill summaries.** `ammo.kills[]` carries one row per feed kill: `{feedIndex, killer, victim, t, timeBasis, tick, killerWeapon, killerOwnerBasis, killerShotsBefore, killerRoundsBefore, killerMagAtKill, killerMagAgeS, killerReloadedAfter, killerKnown, victimWeapon, victimOwnerBasis, victimMagAtDeath, victimMagAgeS, victimMidReload, victimKnown, killerReason, victimReason, known, reason}`. `t` is present only with `timeBasis: "packet_bracketed"`; otherwise the ammo fields are null with reason `no packet-timed elimination`. `killerRoundsBefore` sums counter drops **strictly before** the kill within 3 s on the single resolved killer weapon, and only when the previous reading (`fromT`) is also inside that window: a drop whose interval straddles the window start is excluded. It is a counter drop, not a round-fired count. The magazine requires a fresh reading (`≤3 s`) with no intervening untimed observation; a reading produced by a reserve transfer is not a magazine value and yields reason `reload in progress (counter moved to reserve)`. `victimMidReload` is `true` only when a fresh low counter (`≤3`) has an upward jump within 2.5 s after death; absence of a jump is `null` (unknown), never `false`. `killerReloadedAfter` is `false` only when timed readings cover the whole 5 s window with no upward jump: a reading within 1 s of the window end and no gap over 2 s. An uncovered window is `null`. A side without a resolved owner or fresh counter keeps null fields and a reason.
- **Aim actors.** The followed player and enemy actor may include `ammo: {entity, ownerBasis, samples: [[t, value]], shots: [t], reloads: [t]}` clipped to the encounter window. The Aim charts and scrubber draw counter-drop and possible reload/pickup markers with unique ids, and the fight brief reports one line per actor: the last recorded counter, the elapsed time, the drop count and the possible-reload count. An actor with no recorded counter says **counter unknown** instead of being omitted. These are recorded counter changes, not decoded per-bullet shots.
- **Live deaths.** A Live Review death may include the matching `ammo` row. Live and native use the same packet-bracketed elimination time keyed by feed index. The UI names the subject, e.g. `Killer's counter dropped by 9 in the 3 s before · 12 left (inferred owner)` or `Your counter at death: 3 (inferred owner) · reload or pickup unknown`; the inferred-owner qualifier is visible without hover. The round carries `ammoState`: `pending` while ammo is retried after the verified feed is published, `ready` when ammo was joined, and `unavailable` for a definitive empty decode. It never claims the HUD value.
- **Preparation evidence in version 18.** A 5 Hz native round may include `prepPoses`, a mapping from player name to rows of `[elapsedSeconds, x, y, z, headingDegrees]`. Each row pairs a recorded position and heading at the same source time within 150 ms before or at a timed prep update. Full-rate consumers recover these from the original track using its observed-position flag. Omitted rows carry no directional evidence. See [preparation activity](WALL_STATE_RESEARCH.md#preparation-activity-and-passage-confirmation).
- **Re-import.** `EXTRACTOR` is now `native_tracks/23` and changes the native cache key and Aim import fingerprint. Re-index saved matches to use the new evidence. Version 19 added [legacy score recovery](research/PARSER_RELIABILITY.md#legacy-round-scores); version 17 added the counter semantics. See [ammo research](research/AMMO.md).

In `native/1`, version 20 adds per-round `shotPositions` (`owner`, elapsed `time`, `x`, `y`, `z`), gadget `observedTrack` rows, and `victimPosT` (elapsed pose time, when a victim anchor has support). Shot support comes from accepted pawn records before resampling; device candidates use accepted observations. Older payloads without the new fields do not show these Activity cues. See [Replay Activity](research/REPLAY_SCENES.md#reading-activity) and [Coaching spacing](COACHING.md#team-position-and-spacing).

`native_tracks/24` adds optional round-level `gadgetCandidates` to both rates. Each item has `time` (estimated elapsed seconds), `x`, `y`, `z` (observed world metres), `operator` (parser label for a linked roster entry) and `label` (a [tentative type](research/GADGET_DISCOVERY.md) ending in a question mark). From `native_tracks/36`, an item may also carry `basis: "header role"` when a calibrated header role replaced a differing parser operator; old payloads and other items omit the field. The UI marks such an operator with `*` wherever it is named. These are discrete observations, ordered by time. There is no life interval, target, effect or owner claim. An absent field means there are no eligible observations. Existing `gadgets` and annotation data remain separate. Re-index saved matches to refresh cached native and Aim data.

Version 21 accepts build `10079330` for ammo, HP and pitch. Each `shotPositions` row gains `heading` (recorded facing in degrees at the shot, or null). Each round gains `build` and `unsupportedFields`, a list drawn from `ammo`, `health`, `pitch` and `stance`.

Version 22 holds a still player's position and a steady facing in 5 Hz tracks, and `shotPositions` includes the first shot after a pause. Version 23 extends both rules to full rate and replaces version 22's `stillRows` with a tag on the row itself. A 5 Hz row may have a sixth value: `"still"` between two records at the same spot, or `"held"` for a last known position. At full rate, `observedPosition` (index 6) may be `"still"` and `yawRecordType` (index 5) `"steady"`. Engagement tracks may start with one `"held"` row for drawing. Never measure from a held row. See [the evidence](research/STILL_POSITIONS.md).

Version 32 (`native_tracks/32`) adds `pitch` to every `shotPositions` row: observed view pitch in degrees (positive up), or null when the build is unchecked or no pitch record lies within 0.25 s before or 0.1 s after the shot. Full rate and 5 Hz both carry it, because the pitch scan now also runs at 5 Hz. The 5 Hz per-sample pitch column does not exist, so `coverage.pitch` stays `false` there; the new `coverage.shotPitch` is `true` when any `shotPositions` row in the payload has a non-null pitch, at either rate. Only the upward sign is verified, and only against kills with the victim clearly above the shooter; see [shot pitch](research/REPLAY_SCENES.md#shot-pitch-and-the-3d-shot-cue-2026-12-18) and its rerunnable `research/native/shot_pitch_check.py`. Re-index saved matches to populate it.

Version 33 (`native_tracks/33`) adds an optional per-round `breachObjects: { schema: "breach-objects/1", objects: [...] }` at both rates. Each object has:
- `kind`: one of `selma`, `charge`, `battery`, `claw`, `reinforcement?`, and from version 34 `thermite` or `wall-charge`.
- `layout`, and `owner`/`operator`. These are null without a unique roster link, or when the role conflicts with the operator.
- `observedAt`, and `restAt`, the first observation at the final position.
- The final position `x/y/z` and the first position `fromX/fromY/fromZ`.
- `endAt`: when the record's terminal tag appears, or null. It is never a cause.

Times use the fitted elapsed clock, inside supported anchor intervals only. Points come only from the six record kinds that carried world positions, and a reused handle never joins two lifetimes. `charge` and `reinforcement?` are unnamed layouts identified by association, per the [breach lifecycle check](research/GADGET_DISCOVERY.md#breach-lifecycle-check--2026-12-19). The bump changes the cache key, so saved matches rebuild on first open.

Version 34 (`native_tracks/34`) adds two `breachObjects` kinds from the [wall passage cause scan](research/GADGET_DISCOVERY.md#wall-passage-cause-scan--2026-12-19): `thermite` (layout `c01f.46.cd00`; every linked owner was Thermite) and `wall-charge` (layout `c01f.46.e500`; owner shared by Striker, Zofia, Zero, Fuze, Grim and Ying, so no gadget is named). Both are layout hypotheses, `endAt` is a record end and never a detonation or cause. These objects carry their owner from the `c003` length-55 record whose type byte is 6 and whose roster id sits at offset 39. The shared `reference_offset` is unchanged, so `gadgetCandidates` and every other evidence path read exactly what they did. `breachObjects` owners now also skip the placeholder roster id `6366317606386794496`, which 56 usernames share: that object keeps its position and has `owner: null`. On the 18 saved matches with a `/33` cache, 790 non-device objects matched on kind, observation time, x, y and owner on `/34`. Version 35 invalidates a handle generation if its layout changes without a new creation record. Both rates of the rebuilt Clubhouse match preserved all breach objects. The bump changes the cache key, so saved matches rebuild on first open (the Aim index needs **Update matches** to pick it up).

Version 36 (`native_tracks/36`) gates [header-role operator substitution](research/GADGET_DISCOVERY.md#header-role-against-parser-operator-2026-12-17) per build and layout and adds the optional `basis: "header role"` field to `gadgetCandidates`. Equivalent spellings are canonicalised without a basis, uncalibrated conflicts still drop the marker, and missing parser labels stay unresolved. Breach-object owners are unchanged. The bump changes the cache key, so saved matches rebuild on first open (the Aim index needs **Update matches** to pick it up).

## 10. Rotation-only rows (`rotation-only/1`)

Added 2026-12-14 (handoff E). This is part of the **full-rate native payload** from `native_tracks.build_payload(..., rate="full")`, not an HTTP response: `/native` serves 5 Hz and Aim stores none of it. No consumer reads it yet.

`tracks` rows need a position, so a yaw or pitch record outside position support is not in them. Each full-rate round now also carries `rotationOnly`:

```json
{"schema": "rotation-only/1",
 "columns": ["tick", "t", "yaw", "yawType", "yawField", "pitch", "reason"],
 "timeBasis": "same tick-to-elapsed fit as tracks",
 "samplingBasis": "observed record ticks; no hold, interpolation or position",
 "recordingGapTicks": [123],
 "players": {"name": {"rows": [[4100, 68.2, -91.25, "b803", "body", 3.4, "pose_gap"]],
                      "poseTicks": [200, 9000], "poseGapTicks": [[4000, 4400]],
                      "deathCutoffT": null, "omittedAfterDeath": 0}}}
```

- **Rows** are every tick at `t >= 0` with an observed yaw or pitch for which `tracks` has no row. `t` is rounded to milliseconds, on the same axis as `tracks`. It is **not** the [dense clock's](research/TICK_CLOCK.md) elapsed time; keep `tick` to derive that. `yaw` is degrees on the track convention, `yawType` the record type and `yawField` `body` or `view`. `pitch` is null off build `10050079`.
- **`reason`** is `before_first_pose`, `after_last_pose`, `pose_gap` (the surrounding poses are more than 0.5 s apart) or `no_pose_track`. There is no position or eye location. Do not merge these rows into `tracks` with null XYZ: Aim reads that as a position gap.
- **Gaps.** `poseGapTicks` lists the position gaps that hold rows. `recordingGapTicks` gives the first missing tick of each large break in snapshot coverage. Do not interpolate or hold a direction across either, or across a jump in `tick`.
- **Death rule.** No row is later than the victim's `deathCutoffT`: the last observed pose at or before the feed death, up to 2.0 s earlier, else the death time. This is the anchor Aim clips `tracks` at. For a death with no time, rows that have no later pose are left out. `omittedAfterDeath` counts both. `tracks` is not clipped by the extractor, so it can run past this limit on a lingering body. A respawned player is cut at the first death.
- **Absent versus empty.** A player is listed only if a row was kept or counted. An empty `players` means nothing was left out. A payload or round without `rotationOnly` (5 Hz, or older) says nothing either way.
- Pawns that are not mapped to a player are not included.

**Caching.** The rotation schema name is part of the full-rate cache key only. Its addition did not change `EXTRACTOR` by itself. See the [decision](DECISIONS.md#2026-12-14---keep-rotation-without-a-position-outside-tracks) and [saved-file counts](research/REPLAY_FOLLOWUP.md#rotation-only-rows).
