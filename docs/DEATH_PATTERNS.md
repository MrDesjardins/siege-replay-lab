# Death patterns across matches

Status (2026-12-29): **implemented, automated-tested and observed on 30 saved
match folders** (one player) through the current UI. Not checked against
independently labelled footage. Nothing here says what killed anyone.

**Match Review → Replay → Coaching → Patterns** (the Coaching section of the
side rail) groups one player's eligible deaths across every analysed match in
the library. It is an observation view: a row says a death was *near an earlier
placement* or *near a printed room name*, never that a gadget, trap or room
caused it. It reads only saved replays through the existing native
payload/extractor (`native_tracks.EXTRACTOR`, with its `<cache>/native` cache)
and registered map geometry. No new decoder, map fit or training run is
involved. The tab needs a decoded match and player, which pick whose deaths are
grouped.

## What the tab shows

- **Coverage line.** How many distinct real matches are analysed, how many
  include the player, how many eligible deaths have a timed position on a
  registered floor, and what was left out (`noTimedPosition`,
  `noSupportedFloor`, `onUnregisteredMaps`). Pending matches offer **Analyse**;
  a running walk shows progress and keeps results for next time. **Left out**
  lists excluded matches and files. Transient analysis failures are counted
  separately and leave their matches pending. An unresolved profile can still
  start analysis; pattern results require a verified identity.
- **Near an earlier placement.** Deaths grouped by map, floor and side where
  at least three deaths in at least two distinct real matches each had an
  earlier stationary placement within 5 m horizontally on the same floor.
- **Where deaths cluster.** Area patterns (map, floor, side) and room patterns
  (within 4 m of a printed room label's centre). Each shows deaths, matches and
  how many deaths were also near an earlier placement.
- Each card expands to the individual deaths with date, round, HUD clock,
  operator, the nearest earlier placement and its distance and age. A `*` after
  a gadget label means the same as in Rewind the setup: its operator comes from
  the header role because the parser label differs.
- **Open** goes to that round, file, revision, feed event and elapsed time on
  the replay map, where **Rewind the setup** applies, and keeps the Patterns tab
  selected. A death in the current decode reuses it. Any other row uses the
  revision-bound review link, which decodes **only that round's file** and
  refuses a replay that changed since it was analysed. A row with no feed event
  opens with `event=none` instead of selecting a default event.

The wording is checked by `ui/scripts/test-death-patterns.mjs`: pattern text
does not say killed, caused, because or trapped.

## Rules

These mirror [Rewind the setup](research/REPLAY_SCENES.md#rewind-the-setup-2026-12-17)
and [setupReview.ts](../ui/src/lib/setupReview.ts) rule for rule. Both
implementations are tested against the same shared fixture,
[`fixtures/setup_review_cases.json`](../fixtures/setup_review_cases.json).

- A death is eligible only when it is a `kill` or `death` event with a packet
  time inside the round, an observed victim position on a supported floor and
  an anchor within the 1.5 s gap rule. Held or stale poses are rejected, and a
  victim is never inferred from the nearest pawn.
- One death per victim per round is counted. Multiple `kill`/`death` events for
  the same victim are deduplicated, preferring a trustworthy packet-timed
  positioned named `kill`, otherwise a supported `death`. An event naming a
  victim whose display name belongs to more than one roster entry in that round
  is omitted rather than assigned to one account.
- An earlier placement must be one of the seven `placement: true` labels in
  [`gadgetIcons.ts`](../ui/src/lib/gadgetIcons.ts), with finite coordinates and
  time, `0 <= time < death time`, on the same floor, whose operator appears in
  the round roster. A candidate with `basis: "header role"` only needs an
  operator and a non-empty roster, as in Rewind the setup. Throws and effects
  are not placements. Distance is horizontal proximity only: not blast radius, line of sight, wall penetration
  or cause. Up to three are kept per death, ordered by distance, then recency,
  then source order.
- Printed room names come from RainbowReplays labels in
  [`research/map3d/rooms/room_labels.json`](../research/map3d/rooms/room_labels.json).
  They are points on a sheet, not room outlines, so a room row means "within
  4 m of the label's centre". Room labels are used only when the map
  registration is `fitted`; maps with only an `approximate` registration can
  still have registered floor bands and area/setup patterns but never room
  names. Unregistered maps are never grouped across matches.
- A pattern needs at least 3 deaths across at least 2 different real matches.
  Map, floor, side and area never mix across groups. A death can appear in an
  area, a room and a setup pattern; counts are per pattern.

## Identity and revision isolation

- The requested player is matched by profile id where the roster has one,
  falling back to the display name only when no profile id is known for that
  display name. A renamed account with the same profile id is followed across
  matches and each death row keeps the verified display name it had in that
  match, so **Open** links name a player that exists in that round.
- If two accounts with the same display name have different profile ids, the
  query fails closed with a clear message instead of unioning them. The
  tab shows no rows in that state. It sends the header profile id of the
  selected player in the current round (when exactly one player there has that
  name), which narrows the query to that account; local API callers can do the
  same with `?profile=...`. A supplied profile that no analysed roster has, and
  that no other account with the name contradicts, is ignored. Once a profile is
  resolved, name-only roster, death and skipped rows are not mixed in. A match
  where the name appears without that account is left out with its own reason,
  not reported as a match without the player.
- One stored record per match folder is keyed by the replay root,
  `death-patterns/3`, the current `native_tracks.EXTRACTOR`, every file's
  revision fingerprint and the duplicate preference set. The record also
  stores a geometry stamp of the map and room labels; a map re-fit or changed
  room labels rebuilds it. A changed replay file, extractor or replay root
  invalidates only the affected records.
- Each death row carries `matchId`, `file`, `revision`, `round`, `eventIndex`,
  `feedIndex` (when present), `t` and the verified `player` display name. Deep
  links bind match, round, player, file, revision, feed event and time through
  [`reviewLink.ts`](../ui/src/live/reviewLink.ts).
- Real match and round identity comes from the library's private header
  `matchKey` on the server. Replay perspectives and duplicate copies of one
  real match/round are counted once; pattern `matches`, considered matches and
  service totals count distinct real matches. A readable match counts even
  when another recording of it is pending. Pattern results omit private match
  keys, profile ids and raw source fields.
- Copies are preferred by played time, match and file name, but a readable copy
  wins over an unreadable or unsupported one: a parser failure, unsupported
  round clock or missing preferred copy never suppresses evidence from another
  readable perspective or copy. Duplicate copies that are readable but not
  selected are listed as counted once. The duplicate inventory is recomputed
  when match membership, file names or file revisions change, so removing the
  preferred copy makes the remaining copy current.
- The walk can run while the game is being played. It parses one file at a time
  inside the library's parser slots, extracts in the service process instead of
  in the [decode workers](research/DECODE_PERFORMANCE.md), reuses rounds the
  app already holds, and when the app closes it stops without recording
  anything against the unfinished match.
- Files the parser cannot read and rounds whose clock the extractor does not
  support are listed with a reason. Other files or copies of the same real
  match still count; a real match with no readable file is excluded and not
  retried. Parser failures (exit error/invalid JSON) are deterministic and
  cached as exclusions; transient failures (parser timeout, missing parser or
  native dependency, unexpected native failure) are not cached. Per-match
  transient failures appear in the job's `errors` and leave the match pending
  for a later run; a missing parser makes `POST .../analyse` fail with `503`
  before a job starts.
- A replay-root change advances the service generation: cached inventory and
  job state reset, and a running walk from the old generation stops without
  publishing records. Slow inventory scans and per-match analysis run outside
  the service and library locks.

## API

- `GET /api/coaching/death-patterns?player=NAME[&profile=ID]` returns `schema`,
  `player`, `identity` (`profile`, `name` or `ambiguous`, with a message when
  ambiguous), `job`, `thresholds`, `matches` (total, analysed, pending,
  considered, excluded), `excludedFiles`, `deaths` (eligible, noTimedPosition,
  noSupportedFloor, onUnregisteredMaps, total) and `patterns`. Pattern rows
  contain the observation fields above, including the verified display
  `player`; no profile ids, private match keys or raw data are included.
- `POST /api/coaching/death-patterns/analyse` requires the local session token
  (`X-SRL-Token`, like other local mutations), starts the background walk over
  matches without a current record and returns `202` with the job status.
  Results are cached under `<cache>/death-patterns/`. The walk never calls
  `ReplayLibrary.decode` and never holds the library lock across a match, so it
  cannot change the open Review match's file scope.

## Saved evidence check

2026-12-29, current main, extractor `native_tracks/39`, a copy of the local
library (30 match folders, 167 files, 29 distinct real matches), the built UI
and a second local service in headless Edge:

- The walk finished 30 of 30 folders with no job errors and no excluded file or
  match. The first run took 139 s with a mostly cold native cache (only 5 of the
  match ids had an earlier 5 Hz payload to copy); a second run over the payloads
  it wrote took 51 s. A fully cold time was not measured.
- On a second copy of 3 folders with an empty cache, pressing **Analyse** in the
  tab showed the running count, reached 3 of 3 in 15 s without a reload and
  removed the job line.
- For the recording account: 111 deaths, 97 eligible, 14 without a timed
  position, 0 without a supported floor, 0 on unregistered maps. **13 area
  patterns.** No `setup` pattern reached the threshold (11 deaths had a
  placement within 5 m, too spread out) and no `room` pattern did (44 deaths
  were within 4 m of a printed name). Both sections showed their empty state.
- All 97 eligible deaths were opened by link. In each, the Rewind panel agreed
  with the stored row: distance, age, label and operator for 8 single
  placements, the count for 3 with several, and no placement for the other 86.
  No page errors. None of the listed placements was a header-role one, so that
  rule rests on the shared fixture.
- [`check-death-patterns.cjs`](../ui/scripts/check-death-patterns.cjs) passed at
  1440×900 and 390×844: 13 cards, every death behind the first card's count
  listed, no cause wording, no sideways scroll, and **Open** reached a moment in
  the same match and in another with the Patterns tab still selected.

To repeat it on Windows PowerShell, after **Analyse** has finished:

```powershell
$env:NODE_PATH = "ui/node_modules"; node ui/scripts/check-death-patterns.cjs <base url> <match id> <player> [screenshot dir]
```

Keep screenshots, match ids and player names under ignored `out/`.

### Earlier checks (2026-12-17, historical)

On the unmerged branches this was ported from, extractor `native_tracks/24`
found 101 eligible deaths and 14 area patterns for one account in a 30-match
library, again with no setup or room pattern. The counts above replace those;
death records and positions have changed since.

## Limits

- No comparison with independently labelled in-game footage; this does not
  establish gadget effects, triggers, damage, visibility or cause.
- Room proximity is a 4 m radius around a printed label's centre, not a room
  polygon. A death in a large room can be far from the label and stay unnamed.
  Maps with approximate registration get no room names at all, and registered
  floor bands can themselves be approximate.
- Setup and room cards were exercised by unit tests only; the saved library
  never filled one.
- Opening a death from another match decodes one round, so the other round tabs
  stay undecoded until the match is opened again. The rail may need scrolling
  back to the card, which is closed again. On phone widths the rail stays over
  the map until **Collapse** is tapped.
- Parser failures and unsupported round clocks remain excluded with their
  reasons; the walk does not invent records for them.
- Ambiguous same-name accounts with profile ids fail closed until a verified
  profile narrows the query. Without any profile ids, only the exact display
  name matches; two such accounts cannot be separated.
- Large-library cost is unbenchmarked beyond the 30-folder saved check. The
  walk analyses one match at a time and keeps one JSON record per match; each
  `GET` scans current membership, reads every stored record and aggregates in
  memory with no pagination. Library duplicate inventory hashes at most 256 MiB
  of new duplicate copies per list, as elsewhere in the app. Revisit pagination
  or an index only if a measured large library makes these calls slow.
- If a file disappears during inventory verification, its folder may need a
  retry. Header metadata that becomes readable without a file revision change
  can retain an older grouping until the inventory refreshes.
