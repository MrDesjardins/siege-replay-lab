# Death patterns across matches

Status (2026-12-17): **implemented and automated-tested; observed on the 30 saved local matches** (one player, one game build). Not checked against independently labelled footage. Nothing here says what killed anyone.

[Rewind the setup](research/REPLAY_SCENES.md#rewind-the-setup-2026-12-17) lists up to three earlier placements within 5 m of one death. **Coaching → Patterns** is the cross-match version: it groups one player's deaths across every saved match and lists the deaths behind each count, each one a link to its round and moment. The wording stays "near an earlier placement" and "near a printed room name". See [Decisions](DECISIONS.md#2026-12-17---death-patterns-group-by-floor-side-and-nearby-printed-name-across-matches-and-never-name-a-cause).

## Using it

1. Open **Match Review → Coaching → Patterns** with a player selected. The tab shows how many matches are analysed.
2. If some are not, press **Analyse**. A background job on the local service walks the library one match at a time (about 4 s per match once the native decode is cached, about 20 s cold). Results are kept per match, so the next visit is instant and only changed matches are redone.
3. Open a pattern, then **Open** on a death. The replay opens at that death with the event selected, in the same match or another, and **Rewind the setup** is one click away.

## Method

- **Per death**, for every player of a match: [`death_patterns.find_setups`](../death_patterns.py) mirrors `findSetups` and `observedVictimPoint` in [`setupReview.ts`](../ui/src/lib/setupReview.ts) rule for rule. Both run against one shared fixture, [`fixtures/setup_review_cases.json`](../fixtures/setup_review_cases.json) (40 cases), in `test_death_patterns.py` and `ui/scripts/test-setup-review.mjs`. Python tests also read `gadgetIcons.ts` and `setupReview.ts`/`nativeTracks.ts` so the placement labels, the 5 m radius and the 1.5 s gap rule cannot drift.
- **Eligible death:** a `kill`/`death` with a packet-bracketed time inside the round, an event position with an observed (not held) victim row within 1.5 s before `victimPosT`, on a supported floor band. Others are counted by reason (no timed position, no supported floor) and never placed.
- **Floors:** the registered map's bands, the same ones the replay map uses (bounds inclusive, highest band first, `Outside bands` rejected). Maps without a registered fit keep per-match decoded bands, which are not comparable across matches, so their deaths are counted but never grouped.
- **Setups:** up to three earlier placement-capable candidates (`Claymore?`, `EDD?`, `Volcán?`, `Jammer?`, `Battery?`, `ADS?`, `Banshee?`) on the same floor within 5 m horizontally, operator in the round. Throws are never offered.
- **Printed room name:** the nearest RainbowReplays label ([`room_labels.json`](research/ROOM_LABELS.md)) on the same floor of a *fitted* map, within **4 m** of the label's centre. Labels are points, not outlines, so this reads "near", never "in". Maps or floors without labels give no room.
- **Identity:** deaths follow the account (`profileId`) when the roster has one, else the name, so a renamed account stays one player.
- **Patterns** group by map, floor and side. Three kinds: `setup` (only deaths with a placement within 5 m), `room` (near the same printed name) and `area` (all deaths on that map, floor and side, with a count of those near a placement).
- **Threshold:** at least **3 deaths in at least 2 different matches**. Fewer is not shown as a pattern. The counts, the matches considered and everything left out (matches, files, deaths, with reasons) are shown in the panel.
- **Left out, with reasons:** a file the parser cannot read, a round clock the extractor does not support, a possible duplicate recording (only the first copy counts), a match without the player.

## Service and cache

`GET /api/coaching/death-patterns?player=NAME` returns the coverage, thresholds, `job` state and patterns; `POST /api/coaching/death-patterns/analyse` starts the walk. Code: [`death_pattern_service.py`](../death_pattern_service.py).

- It never calls `decode`, so the open Review match keeps its file scope, and it never holds the library lock across a match. It uses the same native disk cache as the app.
- One JSON record per match under `<cache>/death-patterns`, keyed by the file revisions, the extractor and the algorithm version; the map file and room-label stamps are checked on read. A changed replay, a new extractor or a map re-fit rebuilds only what it touches. Each record holds one row per eligible death with the exact round, file, revision and feed event index the links need.
- A parser failure is per file and cached as an exclusion; a timeout or missing parser is reported and retried.

## Observed on the saved matches (2026-12-17, build 10050079, extractor `native_tracks/24`)

Library of 30 matches (about 150 rounds). 28 contained the recording account; 2 single-file matches and 1 round of a third could not be parsed. For that account: 110 deaths, 101 eligible (9 without a timed position), none off a supported floor. **14 recurring floor/side patterns** appeared, for example Chalet 2F attack (6 deaths in 4 matches, 2 near an earlier placement) and Coastline 2F defence (5 deaths in 3 matches). **No `setup` pattern** reached the threshold: 17 of the 101 deaths had a placement within 5 m, spread across floors and sides (at most 2 per group). **No `room` pattern** reached it either: 39 of the 101 deaths were within 4 m of a printed name, spread across many names. The tab says so instead of lowering the bar.

**Checked in Edge at 1440×900** (and 390×844) against a local service: the tab lists every death behind each count and **Open** lands on that round and moment, in the same match and in another. All 101 eligible deaths of that account were opened by link (4 of them from a match with an unparseable round): in each, the Rewind panel agreed with the stored row, meaning the same operator, label and distance for a single placement, the same placement count for several, and "No earlier placements within 5 m" for none. This compares the Python rows with the UI's own selector on the same payloads. It is not a check against footage. Room-label positions agree with the UI's sheet projection to within 0.01 m on every fitted map. A death with no feed event index opens at its moment without selecting an event.

## What it does not establish

- A pattern is a count of nearby observations. A placement within 5 m, a floor, or a label within 4 m says nothing about line of sight, device state, who placed it for whom, or cause. Placement labels are tentative (`?`).
- Gadget candidates come from `round.gadgetCandidates` as extracted today; a change to extraction invalidates the records through the extractor version.
- Floor patterns are broad (a whole floor of one map). They show where deaths recur, not why.
- The 4 m label radius and the 3-death, 2-match threshold are review choices, not measured optima.
