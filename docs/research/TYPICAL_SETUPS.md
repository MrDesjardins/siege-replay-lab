# Typical setups heat view

## What it shows

**Typical setups** (`#setups`, or `#setups?map=<slug>`) pools roster-linked gadget observations from the local public league replay collection by map, bomb site, side, floor and phase. It is a heat view of where an object record first carried a position in pro-league round files, not a recommendation and not a verified gadget type. The [gadget discovery](GADGET_DISCOVERY.md) rules supply the tentative labels and the build scope; this view only aggregates them.

The page is read from one offline-built cache file and never scans replays or the user's match library on request. It uses public league files only, so local or personal matches never appear in the cache, the API or the page. The map plan comes from the published `map3d` geometry at request time, so a map re-fit applies without rebuilding the aggregate.

## Build and cache

```powershell
python typical_setups.py build --root C:/code/siege-replay-lab/out/public-replays/MatchReplay --parser out/gadgets/r6d.exe --cache-dir out/gadgets/cache --jobs 10
```

`--root` defaults to `out/public-replays/MatchReplay` (`SRL_PUBLIC_REPLAYS` overrides it), `--parser` defaults to the app parser and `--cache-dir` defaults to the app cache directory. The file is `<cache-dir>/typical-setups/typical-setups-1.json`; writes are atomic and a failed scan leaves the previous file in place. The cache stores `rules` (a digest of the [gadget rules and marker resolution](GADGET_DISCOVERY.md), including `MARKER_VERSION`), `builtAt`, per-map round/build/site/side coverage and compact points. It holds no replay paths, file hashes, player names, usernames or match keys. A missing, unreadable or older-schema file is an explicit `unavailable` state; a file built with older rules is `stale` with a rebuild reason.

Each round file counts once by SHA-256. Every map records every round file read, including files whose build is outside the supported set or that have no usable clock; those still count in the denominator but contribute no point. Points carry the first recorded position, estimated elapsed seconds, tentative label, operator, side, bomb site and phase (`prep` for the first 45 s, otherwise `action`). Side comes from the team role of the roster slot, joined by normalised operator or header role so a marker whose operator was taken from the [header role](GADGET_DISCOVERY.md#header-role-against-parser-operator-2026-12-17) still finds its team; missing or conflicting labels stay `unknown`. Site labels are the parser's strings and can appear in different languages on different builds; they are not normalised into one site.

## API

- `GET /api/setups` returns `typical-setups/1` with `status` (`ready`, `stale` or `unavailable`), `code`/`reason` for an unavailable state, `limits`, `totals`, `failures` and the per-map list with `rounds`, `timedRounds`, `roundsWithPoints` and observation counts.
- `GET /api/setups/<slug>` returns one map with `rounds`, `timedRounds`, `roundsWithPoints`, `sites` (round files per site), `sides` (observations per side), `builds` (per-build `rounds`, `timedRounds`, `roundsWithPoints`, `points`), `floors`, `sheet` (`[1600, 900]`) and `points` with projected `floor`, `u` and `v` from the current published geometry. Points with no floor band or outside the sheet keep their world `x`, `y`, `z` and get `floor`, `u`, `v` as `null`.
- An unavailable cache returns the explicit empty state for known map slugs and 404 for an unknown slug. Other methods return 405. See the [API tests](../../test_typical_setups.py).

## Grouping, filters and coverage

The page selects a map and opens on the floor with the most observations. It filters by tentative kind, side, phase, bomb site (round files) and floor, and shows an **Off plan** tab for points with no registered floor band instead of dropping them. Spots group visible points into 2 m cells per floor and rank them by distinct round files; circle size follows that count and the icon is the most common tentative label in the cell. The threshold starts at two round files. **Every observation** shows the individual projected points. Selecting a spot shows its labels, operators, sides, bomb sites, time range and file count.

The **Scope & coverage** panel reports observation counts by side and bomb site and, for each build in scope, round files read, timed files, files with at least one observation and observation count. The plan line names both the filtered sample and the whole map against every round file read. Round files are not independent matches: a restart or a second recording of one match still counts as a file.

## Saved-corpus check (2026-12-17)

Built from 795 public league round files across 10 maps and 11 builds: 0 failures, 4,554 observations in 527 files. After the normalised side join, all 4,554 points have a side (1,200 attack, 3,354 defense) instead of 575 unknown. The earlier 3,872-point build is stale against the current rules digest and must be rebuilt.

| Map | Round files | Timed | With observations | Observations | Attack / defense | Sites | Builds |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| Lair | 107 | 107 | 81 | 890 | 241 / 649 | 6 | 9714772, 9785623, 9867974, 9883691, 9901603, 9950954 |
| Clubhouse | 110 | 110 | 68 | 765 | 166 / 599 | 3 | 9785623, 9883691, 9901603, 9918362, 9950954 |
| Kafe Dostoyevsky | 93 | 93 | 61 | 613 | 201 / 412 | 4 | 9785623, 9879602, 9901603, 9950954 |
| Chalet | 112 | 112 | 69 | 574 | 194 / 380 | 8 | 9625601, 9714772, 9785623, 9867974, 9879602, 9883691, 9901603, 9918362, 9950954 |
| Bank | 70 | 70 | 53 | 406 | 104 / 302 | 4 | 9769907, 9785623, 9879602, 9883691, 9901603 |
| Fortress | 77 | 77 | 46 | 328 | 79 / 249 | 7 | 9883691, 9901603, 9950954 |
| Villa | 49 | 49 | 41 | 268 | 47 / 221 | 4 | 9883691, 9918362, 9950954 |
| Nighthaven Labs | 78 | 78 | 43 | 257 | 54 / 203 | 7 | 9625601, 9769907, 9785623, 9879602, 9883691, 9901603 |
| Border | 69 | 69 | 43 | 247 | 65 / 182 | 4 | 9879602, 9883691, 9901603, 9918362, 9950954 |
| Consulate | 30 | 30 | 22 | 206 | 49 / 157 | 6 | 9598646, 9785623 |

The ten maps are the maps present in the public league collection; the five local-only maps are not in this heat view. `python -m unittest discover` ran 959 tests with 8 skips, `npm.cmd --prefix ui test` passed 417 tests (including `test-typical-setups.mjs`) and `npm.cmd --prefix ui run build` passed (existing chunk-size warning). Headless Edge with [`check-typical-setups.cjs`](../../ui/scripts/check-typical-setups.cjs) checked the ready page at 1440×900 dark and light and 390×844 dark, a kind filter, a spot detail, a map switch, and the unavailable empty state against a server without the cache file.

## Evidence limits

- Every label is tentative. Type identity, ownership, placement permanence and removal remain unverified by independent footage; see the [type, ownership and lifecycle probes](GADGET_DISCOVERY.md#gadget-type-ownership-and-lifecycle-probes-2026-12-17). A point is the first recorded position, not proof that a device stayed, worked, triggered or was seen. A canister icon gives no evidence of fire.
- Missing points are unknown use. A file with no point can have unused equipment, unrecognised layouts, a role conflict, an unsupported build or an unusable clock. Counts are lower bounds.
- Site strings come from the parser and may be localised or combined; the site filter counts round files while the coverage panel counts observations.
- This is pro-league play from a local public collection, not the user's matches and not a recommendation. No independent footage, live save or physical-device check was made.
