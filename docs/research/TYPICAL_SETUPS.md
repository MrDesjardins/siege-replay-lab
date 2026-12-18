# Typical setups

*Added 2026-12-17 (stream `gadgets`, C8).* A per-map view of where gadget placements were **observed** in the public league collection ([`PUBLIC_REPLAYS.md`](PUBLIC_REPLAYS.md): 795 round files). It answers "where did roster-linked objects first appear on this map, and how often?" It does not say what to do, and it is not a recommended setup.

## What is shown

- Evidence is the roster-linked gadget observation reader ([`gadget_evidence.py`](../../research/native/gadget_evidence.py), [GADGET_DISCOVERY](GADGET_DISCOVERY.md)): a record layout that only one operator's gear has, tied to a roster slot, with a position and a clock-fit time. Labels are **tentative** (`Claymore?`, `Frag?`, `Smoke?`). A header-role fallback adds some observations, and the view carries the same basis note ([Header role against parser operator](GADGET_DISCOVERY.md#header-role-against-parser-operator-2026-12-17)).
- A point is the **first recorded position** of an object. Attacker and defender are read from the operator's team role. An operator found on both teams has no side and is counted only without a side filter.
- The page draws the map's vector floor plan ([MAP_SVG_PLAN](MAP_SVG_PLAN.md)) with a floor tab, heat circles on 2 m cells (counts are **distinct round files**, not placements), icons per kind, and a list of the most repeated spots. Filters: kind, side, prep/action phase (prep means observed before 45 s elapsed), site, and a minimum repeat count. Every view shows its sample size (round files, files with timing, files with a point) and a limits box. Floors and pixel positions are projected per request from the current map geometry. Points outside every floor band or the sheet are counted but not drawn.
- It is reachable from the **Typical setups** header tab (`#setups`, `#setups?map=<slug>`) and from the blueprint view's map entry ("Typical setups on this map").

## Build and cache

The scan takes minutes, so it never runs on a request:

```powershell
python typical_setups.py build                      # out/public-replays/MatchReplay (or SRL_PUBLIC_REPLAYS), with the app's own parser
python typical_setups.py build --root <folder of Match-*/*.rec> --parser <r6d.exe> --cache-dir <dir> --jobs 4
```

It writes `<cache dir>/typical-setups/typical-setups-1.json` atomically. The cache dir is the app's own (`app_paths`), outside Git. Schema `typical-setups/1`. The file holds counts and points `{round, label, operator, side, site, phase, t, x, y, z}` with a per-build tally. It holds no replay paths, file hashes, player names or match keys (a test checks this). Duplicate files are dropped by SHA-256 before counting. The folder the public-collection notes mark as crashing the parser is skipped. A file the parser or reader fails on is counted under `failures`, not hidden.

Result with the 2026-12-17 rules (`native_tracks/25`): **795 round files, 4,554 points** (the old rules gave 3,872). The largest maps are Lair, Clubhouse, Kafe, Chalet and Bank. The rules digest in the file marks it **stale** when the label rules, cohorts or supported builds change, and the page then says so and still shows the older numbers.

## API

| Request | Result |
| --- | --- |
| `GET /api/setups` | `{status, schema, limits, totals, maps[{slug, title, rounds, timedRounds, roundsWithPoints, points}]}` |
| `GET /api/setups/{slug}` | the map's points (with floor and sheet position), floors and filters data |
| either, when no usable cache exists | `status: "unavailable"` with a code (`not_built`, `unreadable`, `wrong_schema`) and the build command; HTTP 200 for a known map slug |
| unknown slug | 404 |

Only GET and HEAD. The server reads the cache file and nothing else. It does not touch the replay library.

## Without the public set

The collection is local and optional. With no cache file the page shows an explicit **Unavailable** panel with the build command instead of an empty plan. The Python test `test_typical_setups` checks the empty API state and that the endpoint reads only the cache, and the browser check has an `--empty` mode.

## Checks run (2026-12-17)

- `python -m unittest test_typical_setups` (10 tests: side and unknown-map rules, dedupe, phase, no paths or names in the file, cache states, the Villa claymore projecting onto 1F inside the sheet, off-band point, API empty state).
- `npm.cmd --prefix ui test` includes `scripts/test-typical-setups.mjs` (6 tests: filters, spot grouping, counts, hash routing).
- `ui/scripts/check-typical-setups.cjs` in desktop Edge at 1440×900 dark and light and 390×844: the spots lie inside the plan, no horizontal scroll, limits text present.

## Not established

- **Not verified against footage.** Labels are tentative. Only one claymore is independently labelled.
- **Not a count of use.** A file with no point can mean unused gear, an unrecognised layout, a role the rules do not know, or an unusable clock. Only layouts with a rule appear, so whole operators are missing ([other layouts](GADGET_DISCOVERY.md#other-layouts-with-a-single-operator-not-enabled)).
- **Public pro-league play**, mostly one season of map pools. Not casual play, not your matches, not what is good.
- **First position, not final position.** A thrown or dropped object can move afterwards.
- No in-app build button yet (CLI only), and the phone layout (390 px) was checked only for overflow.
