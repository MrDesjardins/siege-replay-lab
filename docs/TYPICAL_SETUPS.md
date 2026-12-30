# Typical setups

The **Setups** tab (`#setups`) shows, per map, where gadget records were first read across the saved replays in the replay folder. It reports what was seen. It does not say a device was that kind of gadget, that it stayed there, that it worked, or that a team should put one there.

## Using it

1. Open **Setups**. Press **Analyse** to read the replay folder in the background. Counts grow as each match folder finishes, and another run reads only what is new, changed or failed.
2. Choose a map and a floor. Circles group points in the same 2 m cell; their size is the number of distinct real rounds with any record there. A cell holding several labels reads **Mixed**, and gives the rounds of its top label separately. **Off plan** lists points outside every registered floor band or the map sheet. A note counts spots that fall outside the drawn building; they are still listed.
3. Filter by tentative kind, side, prep or action, and the parser's bomb-site text. Thrown items are off until **Include thrown items** is ticked, because their first position may be the thrower's hand.
4. Select a spot to see its rounds, matches, labels, operators, sides and first-read times. `*` marks an operator taken from the header role because the parser's label differs.

**Match Review → Plan reference → Typical setups on this map** opens the same page on that map.

## What is counted

- **Source.** The same native `gadgetCandidates` Custom 3D shows ([gadget discovery](research/GADGET_DISCOVERY.md)). Nothing new is decoded and no rule or calibration changed. Which labels count as placements is `placement` in `ui/src/lib/gadgetIcons.ts`.
- **One real round once.** Identity is the header match key and round, as for [death patterns](DEATH_PATTERNS.md). Split folders join; copies count once. When the first copy of a round is not read (it fails the gadget clock gate, has an unsupported build or has an unsupported round clock), the other copies are tried, in the same folder or another, and a read one is counted. The file list names the copies left out, never a copy counted as read.
- **Read rounds are the denominator.** A round is *read* when its build has gadget rules, its clock passes the gadget gate and its records parse. A round with no read copy is one round not read, including one whose round clock is not supported at all. Read rounds with no point still count. With a site filter, the denominator is that site's read rounds.
- **Gaps are listed, not zeroed:** matches not analysed, rounds on an unsupported build, unreadable rounds, unrecognised maps, unidentified recordings, folders holding two matches (no known map) and files left out. Failed reads are named with their reason. Parser, timeout and decode failures are retried by the next **Analyse**; an unsupported round clock, an unsupported build or a clock-gate failure is not, until the file, parser or extractor changes.
- **Map.** Each round's own header decides it. Points are projected when the page is read, so a map re-fit needs no new walk. An `approximate` registration is flagged.

Both teams are pooled. There are no player names, profile ids or match keys in the responses; match ids, folder names and file names appear only in the gap lists.

## Interface

`typical_setups.py` subclasses the death-pattern walk (`death_pattern_service.py`), so it shares identity, duplicate handling, retries, folder switching and shutdown. It runs one parser at a time, decodes in process without worker processes, and writes nothing once the app is closing. Records are stored in `<cache>/typical-setups/`.

| Route | Result |
| --- | --- |
| `GET /api/setups` | job state, maps with counts, coverage and gaps |
| `POST /api/setups/analyse` | starts the walk (session token required) |
| `GET /api/setups/<map slug>` | points, floors, read rounds per site and per build; `404` when the map has no analysed round |

## Evidence

**Automated.** `test_typical_setups.py` (synthetic names) covers copied, split and mixed folders, unidentified files, unread states, the choice between copies of a round, retries, closing and folder switches during a walk, the preparation boundary, projection and routes. `ui/scripts/test-typical-setups.mjs` covers filters, floors, spots, denominators, gap text, the one-request-at-a-time polling helper and that the browser check refuses to run without a server address.

**Saved matches, 2026-12-30.** Nine saved matches (build `10079330`) copied into ignored `out/`, plus two files of one older public recording and a folder with copies from two matches. Of 45 identified rounds, 33 were read and 12 were not:

| Map | Read rounds | Placement-label points |
| --- | ---: | ---: |
| Clubhouse | 11 | 51 |
| Kanal | 10 | 43 |
| Oregon | 7 | 34 |
| Chalet | 3 | 17 |
| Bank | 2 | 8 |

The older files were listed as unidentified and the mixed folder was left out. A truncated copy added afterwards was named with its parser failure and left pending. `ui/scripts/check-typical-setups.cjs <server URL>` passed in headless Edge at 1440×900 (dark and light) and 390×844: **Analyse**, the running state, every floor tab of the five maps at 1440 (Kanal B, B1, 1F, 2F, Roof) with thrown items and single-round spots shown, spots inside the plan, all four header links visible, spot details and no horizontal page scroll. The Plan reference link and **Back to Match Review** were followed once.

Review fixes to copy selection, unread counting, the preparation boundary and polling came after this run and are covered by automated tests only; no saved match with two recordings of one round was run.

**Not established.** No point, label or spot was compared with in-game footage. The installed app, a fully cold walk of a large library and a replay-folder change or app exit during a real walk were not run.

## Limits

- **Unread rounds are common.** Of the 12 above, 10 had prep and action clock readings but failed the existing gadget clock gate, one had only prep readings and one (1.8 s long) had none. See [known issues](KNOWN_ISSUES.md).
- Real matches are identified on builds `10050079` and `10079330` only. Other recordings are listed and counted nowhere, including most older public recordings.
- Only some layouts have rules, so whole operators are missing and every count is a lower bound.
- The 2 m grid is a reading aid: one spot on a cell edge can show as two.
