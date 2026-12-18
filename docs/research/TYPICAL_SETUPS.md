# Typical setups heat view

## What it shows

**Typical setups** (`#setups`, or `#setups?map=<slug>`) pools roster-linked gadget observations from the verified public league replay collection by map, bomb site, side, floor and phase. It is a heat view of the first positioned record whose roster reference resolved to one player in pro-league round files, not a recommendation and not a verified gadget type. The [gadget discovery](GADGET_DISCOVERY.md) rules supply the tentative labels, build scope and calibrated header-role gate; this view only aggregates them.

The page is read from one offline-built cache file and never scans replays or the user's match library on request. It uses public league files only, so local or personal matches never appear in the cache, the API or the page. The map plan comes from the published `map3d` geometry at request time, so a map re-fit applies without rebuilding the aggregate.

## Trusted public corpus and build

The committed [`research/public_rounds.json`](../../research/public_rounds.json) manifest pins the SHA-256 of every `.rec` member in the 46 catalogue-pinned public league archives (795 files) plus the 12 public rounds from rejected source 8539 that are excluded before parsing. It also carries the SHA-256 of [`research/public_replays.json`](../../research/public_replays.json), so the manifest is tied to the current catalogue. `python typical_setups.py build` verifies every `.rec` under the root against this manifest before reading any replay:

- A missing, unreadable, wrong-schema or catalogue-mismatched manifest fails closed. So does any `.rec` whose content hash is not in the manifest, including a local or private recording. Checking the directory name is not enough. A relocated public corpus works because membership is by content hash.
- Files whose hashes match the manifest's rejected list are skipped before parsing, even when renamed or moved. The cache holds no replay paths, file hashes, player names, usernames or match keys.
- The negative fixture in [`test_typical_setups.py`](../../test_typical_setups.py) writes a local `.rec` into a temporary corpus and confirms the builder refuses it without writing a cache.

```powershell
python typical_setups.py build --root C:/code/siege-replay-lab/out/public-replays/MatchReplay --jobs 10
```

`--root` defaults to `out/public-replays/MatchReplay` (`SRL_PUBLIC_REPLAYS` overrides it), `--parser` defaults to the app parser (`r6d.exe`; pass a patched path when needed) and `--cache-dir` defaults to the app cache directory (`out/` in a source checkout, `%LOCALAPPDATA%\SiegeReplayLab` in an installed build), which is where the server reads it. Do not point `--cache-dir` at a folder the server does not read. The file is `<cache-dir>/typical-setups/typical-setups-2.json`; writes are atomic and a failed scan or verification leaves the previous file in place. Rebuild caches produced before rejected rounds were excluded by content hash.

The cache stores `schema` (`typical-setups/2`), `aggregate`, `manifest` (the manifest file digest), `rules`, `builtAt`, per-map round/build/site/side coverage and compact points. `rules` changes with the label rules, cohorts, builds, `MARKER_VERSION`, the calibrated header-role table and coverage floor, aggregate/side/phase/filter versions and fields, `PREP_SECONDS`, cell and sheet constants, limits and the public corpus manifest. A missing, unreadable, older-schema or malformed file is an explicit `unavailable` state (`not_built`, `unreadable`, `wrong_schema`, `malformed`); a file without the manifest marker is `unverified`; a missing or mismatched manifest is `manifest_unavailable`; a file built with older rules, aggregate/filter settings or corpus manifest is `stale` with a rebuild reason. Caches built before this verification are invalidated by the schema change and manifest requirement.

## Counting, side and points

Each round file counts once by SHA-256. Every map records successful round files read, including files whose build is outside the supported set or that have no usable clock; those still count in the map denominator but contribute no point. Failed files stay in the collection totals (`attempted`, `rounds` successful, `failed`, `duplicate`, `points`) and in `failures` by error type, but are never assigned to a map. `attempted` is unique non-duplicate files attempted and equals successful plus failed; the index and CLI report attempted against successful.

A round counts as timed only when `ge.usable_fit(fit)` accepts the clock fit and `extract.has_extended_custom_clock` excludes an extended Custom countdown. It is not enough for the fit to have a non-empty phase list.

Points carry the first positioned record whose reference resolved to one roster slot, estimated elapsed seconds, tentative label, canonical operator, side, bomb site and phase (`prep` for the first 45 s, otherwise `action`). A point with a header-role substitution keeps `basis: "header role"`; equivalent spellings are canonicalised without a basis. Side comes from the team role of the roster slot, joined with the same resolved operator and basis as the marker: parser-label markers join parser names and header-role markers join header-role names. Missing or conflicting labels stay `unknown`. Site labels are the parser's strings and can appear in different languages on different builds; they are not normalised into one site.

## API

- `GET /api/setups` returns `typical-setups/2` with `status` (`ready`, `stale` or `unavailable`), `code`/`reason` for an unavailable state, `limits`, `totals` (`attempted`, `rounds`, `failed`, `duplicate`, `points`), `failures`, `manifest`, `rules` and the per-map list with `rounds`, `timedRounds`, `roundsWithPoints` and observation counts.
- `GET /api/setups/<slug>` returns one map with the same header fields plus `rounds`, `timedRounds`, `roundsWithPoints`, `sites` (round files per site), `sides` (observations per side), `builds` (per-build `rounds`, `timedRounds`, `roundsWithPoints`, `points`), `floors`, `sheet` (`[1600, 900]`) and `points` with projected `floor`, `u` and `v` from the current published geometry. Points with no floor band, no usable map geometry or outside the sheet keep their world `x`, `y`, `z` and get `floor`, `u`, `v` as `null`; the UI treats all of them as **Off plan**.
- A stale cache returns `status: "stale"` and a reason on both the index and a map that exists in it. An unavailable cache returns the explicit empty state for known map slugs and 404 for an unknown slug; a malformed or unverified cache is `unavailable` rather than a crash. Other methods return 405. See the [API tests](../../test_typical_setups.py).

## Grouping, filters and coverage

The page selects a map and opens on the busiest registered floor that has observations, or on **Off plan** when the map has no placed points (including an all-off-plan map or a map with no registered geometry). It filters by tentative kind, side, phase, bomb site parser label and floor. Kind chips keep the tentative `?` and their counts follow the other filters including the effective floor. The **Off plan** tab holds points with no registered floor band, points outside the sheet and points from a map without usable geometry instead of dropping them; it lists all off-plan spots regardless of the round threshold. The threshold applies only to spots drawn on a placed floor, and the dots toggle is shown only there.

Spots group visible points into 2 m cells per floor and rank them by distinct round files; circle size follows that count and the icon is the most common tentative label in the cell. The threshold starts at two round files. **Every observation** shows the individual projected points. Selecting a spot shows its labels, operators, sides, bomb sites, time range and file count. Its time text names the first roster-linked position; the position is the first positioned record whose roster reference resolved to one player, not the object's first record and not proof that a device stayed, worked or was seen.

The **Scope & coverage** panel reports observation counts by side and bomb site and, for each build in scope, round files read, timed files, files with at least one observation and observation count. The plan line names both the filtered sample and the whole map against every successful round file read for that map. The bomb-site filter keeps observations carrying the selected parser string; its option counts are round files, while the coverage panel counts observations. Round files are not independent matches: a restart or a second recording of one match still counts as a file.

## Saved-corpus check (2026-12-17)

The final rebuild used the documented 795 public league round files across 10 maps and 11 builds: 795 attempted, 795 successful, 0 failed, 0 duplicates; 552 timed by `ge.usable_fit` with the extended Custom exclusion; 4,532 observations in 525 files. 660 observations carry `basis: "header role"` under the build/layout calibration gate; the earlier unconditional 4,554-point/682-basis build is superseded. After the basis-aware side join, all 4,532 points have a side (1,178 attack, 3,354 defense) and none are unknown.

| Map | Round files | Usable clock | With observations | Observations | Attack / defense | Sites | Builds |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| Lair | 107 | 83 | 81 | 889 | 240 / 649 | 6 | 9714772, 9785623, 9867974, 9883691, 9901603, 9950954 |
| Clubhouse | 110 | 72 | 68 | 765 | 166 / 599 | 3 | 9785623, 9883691, 9901603, 9918362, 9950954 |
| Kafe Dostoyevsky | 93 | 61 | 61 | 611 | 199 / 412 | 4 | 9785623, 9879602, 9901603, 9950954 |
| Chalet | 112 | 70 | 68 | 564 | 184 / 380 | 8 | 9625601, 9714772, 9785623, 9867974, 9879602, 9883691, 9901603, 9918362, 9950954 |
| Bank | 70 | 57 | 53 | 403 | 101 / 302 | 4 | 9769907, 9785623, 9879602, 9883691, 9901603 |
| Fortress | 77 | 49 | 46 | 328 | 79 / 249 | 7 | 9883691, 9901603, 9950954 |
| Villa | 49 | 43 | 41 | 268 | 47 / 221 | 4 | 9883691, 9918362, 9950954 |
| Nighthaven Labs | 78 | 47 | 42 | 251 | 48 / 203 | 7 | 9625601, 9769907, 9785623, 9879602, 9883691, 9901603 |
| Border | 69 | 48 | 43 | 247 | 65 / 182 | 4 | 9879602, 9883691, 9901603, 9918362, 9950954 |
| Consulate | 30 | 22 | 22 | 206 | 49 / 157 | 6 | 9598646, 9785623 |

The ten maps are the maps present in the public league collection; the five local-only maps are not in this heat view. The cache was rebuilt with the command above using the documented corpus and verified manifest. `python -m unittest test_typical_setups test_gadget_evidence test_gadget_probes`, the focused UI test and the production build were run after the manifest, calibration, Off plan and cache-state fixes; the full-suite counts are in [Current status](../STATUS.md). The earlier headless Edge check of the ready page at 1440×900 dark/light and 390×844 dark, a kind filter, a spot detail, a map switch and the unavailable state was made before the manifest/Off plan/cache-schema changes and was not rerun in this pass. No browser, installer, live save or footage check was made for this change.

## Evidence limits

- Every label is tentative. Type identity, ownership, placement permanence and removal remain unverified by independent footage; see the [type, ownership and lifecycle probes](GADGET_DISCOVERY.md#gadget-type-ownership-and-lifecycle-probes-2026-12-17). A point is the first positioned roster-linked record, not proof that a device stayed, worked, triggered or was seen. A canister icon gives no evidence of fire.
- Missing points are unknown use. A file with no point can have unused equipment, unrecognised layouts, a role conflict, an unsupported build or an unusable clock. Counts are lower bounds. Lifecycle tag counts in the probe report are not gated by usable clock, operator resolution or display eligibility.
- Site strings come from the parser and may be localised or combined; the site filter matches the exact parser string on observations while option counts are round files, and the coverage panel counts observations.
- This is pro-league play from a local public collection, not the user's matches and not a recommendation. A fresh installed app has no public replay corpus and no build button: the heat view is available only when a cache built in a source checkout (or otherwise placed at the app cache location) is present. The installer bundles the manifest and catalogue only so it can validate a cache; it does not bundle public replay files. No independent footage, live save or physical-device check was made.

The final cache passed the headless Edge check in both desktop themes and
the compact dark viewport. It preserved the earlier totals of 552 usable
clock rounds and 4,532 observations, including 660 header-role matches.
