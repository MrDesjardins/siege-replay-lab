# Death patterns across matches

**Coaching -> Patterns** groups one player's eligible deaths across every
analysed match in the library. It is an observation view: a row says a death
was *near an earlier placement* or *near a printed room name*, never that a
gadget, trap or room caused it. It reads only saved replays through the
existing native payload and registered map geometry. No decoder, map fit,
training run or cache migration is involved.

## What the tab shows

- **Coverage line.** How many matches are analysed, how many include the
  player, how many eligible deaths have a timed position on a registered floor,
  and what was left out (`noTimedPosition`, `noSupportedFloor`,
  `onUnregisteredMaps`). Pending matches offer **Analyse**; a running walk shows
  progress and keeps results for next time. Failed matches and files are listed
  under **Left out**.
- **Near an earlier placement.** Deaths grouped by map, floor and side where
  at least three deaths in at least two matches each had an earlier
  stationary placement within 5 m horizontally on the same floor.
- **Where deaths cluster.** Area patterns (map, floor, side) and room patterns
  (within 4 m of a printed room label's centre). Each shows deaths, matches and
  how many deaths were also near an earlier placement.
- Each card expands to the individual deaths with date, round, HUD clock,
  operator, the nearest earlier placement and its distance and age. **Open**
  goes to that exact round, file, revision, feed event and elapsed time in
  Replay, where **Rewind the setup** is available. Same-match opens reuse the
  current decode only when the file and revision match; other rows use the
  normal revision-bound review link.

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
- An earlier placement must be one of the seven `placement: true` labels in
  [`gadgetIcons.ts`](../ui/src/lib/gadgetIcons.ts), with finite coordinates and
  time, `0 <= time < death time`, on the same floor, whose operator appears in
  the round roster. Throws and effects are not placements. Distance is
  horizontal proximity only: not blast radius, line of sight, wall penetration
  or cause. Up to three are kept per death, ordered by distance, then recency,
  then source order.
- Printed room names come from RainbowReplays labels in
  [`research/map3d/rooms/room_labels.json`](../research/map3d/rooms/room_labels.json).
  They are points on a fitted sheet, not room outlines, so a room row means
  "within 4 m of the label's centre". Unregistered maps never name a room and
  are never grouped across matches.
- A pattern needs at least 3 deaths across at least 2 different matches.
  Map, floor, side and area never mix across groups. A death can appear in an
  area, a room and a setup pattern; counts are per pattern.

## Identity and revision isolation

- The requested player is matched by profile id where the roster has one,
  falling back to the display name. A renamed account with the same profile id
  is followed across matches; a match without the player in its roster is
  listed as excluded. `profileId` is removed from pattern rows and responses.
- One stored record per match is keyed by `death-patterns/1`, the current
  `native_tracks.EXTRACTOR`, every file's revision fingerprint and the skipped
  duplicate files. The record also stores a geometry stamp of the fitted map
  and room labels; a map re-fit or changed room labels rebuilds it. A changed
  replay file or extractor rebuilds only that match.
- Each death row carries `matchId`, `file`, `revision`, `round`, `eventIndex`,
  `feedIndex` (when present) and `t`. Deep links bind match, round, player,
  file, revision, feed event and time through
  [`reviewLink.ts`](../ui/src/live/reviewLink.ts).
- Duplicate copies of one perspective are counted once; the first copy by
  played time, match and file name is kept and the others are skipped and
  listed.
- Files the parser cannot read, and rounds whose clock the extractor does not
  support, are listed with a reason. Other files in the same match still count;
  a match with no readable file is excluded and not retried. Transient
  failures (timeouts, missing parser) are reported but not cached, so a later
  run can retry them.

## API

- `GET /api/coaching/death-patterns?player=NAME` returns
  `schema`, `player`, `job`, `thresholds`, `matches` (total, analysed, pending,
  considered, excluded), `excludedFiles`, `deaths` (eligible, noTimedPosition,
  noSupportedFloor, onUnregisteredMaps, total) and `patterns`. Pattern rows
  contain the observation fields above; no profile ids.
- `POST /api/coaching/death-patterns/analyse` starts the background walk over
  matches without a current record and returns `202` with the job status.
  Results are cached under `<cache>/death-patterns/`. The walk never calls
  `ReplayLibrary.decode` and never holds the library lock across a match, so it
  cannot change the open Review match's file scope.

## Saved evidence check

Checked on 2026-12-17 against the local saved library (30 match folders,
`r6d.exe` from `C:\code\siege-replay-lab`) with the built UI in headless Edge:

- The background walk finished 30 of 30 matches with no job errors. 28 matches
  include the local test player; 2 matches with no readable round are excluded
  and 3 individual files are listed as parser failures.
- 101 eligible deaths on registered floors, 9 deaths without a timed position,
  0 without a supported floor and 0 on unregistered maps; 14 area patterns, 8
  deaths near an earlier placement. No setup or room pattern reached 3 deaths
  across 2 matches for this player, so those two sections rendered their empty
  state while their rules were covered by unit tests and the shared fixture.
- `ui/scripts/check-death-patterns.cjs` passed at 1440x900 and 390x844: 14
  pattern cards, each card listed every death behind its count, the summary
  reported 30 of 30 analysed and 28 including the player, no cause wording was
  present, the page did not scroll sideways, **Open** reached a round and
  elapsed moment in Replay, and there were no page errors.

Local screenshots, the analysis response and the browser harness live under
ignored `out/patterns/`; the player name, match ids and replay files are not
committed.

## Limits

- No comparison with independently labelled in-game footage; this does not
  establish gadget effects, triggers, damage, visibility or cause.
- Room proximity is a 4 m radius around a printed label's centre, not a room
  polygon. A death in a large room can be far from the label and stay unnamed.
- Only the local saved library above was observed. Setup and room patterns
  were exercised by unit tests, not observed as populated cards on saved
  evidence. The browser check used headless Edge, not a physical touch device
  or the installed desktop shell.
- Parser failures and unsupported round clocks remain excluded with their
  reasons; the walk does not invent records for them.
- When two different accounts share a display name and both carry profile ids,
  both ids join the requested name. Renamed accounts are followed by profile
  id; without profile ids only the exact display name matches.
