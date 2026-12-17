# Public replay test collection

Collected 2026-12-14, extended 2026-12-16, from Ubisoft league match downloads and the [r6-dissect fixture tree](https://github.com/redraskal/r6-dissect/tree/e6c2ca80f7f895e320ca0f8ded0f30136888ffac/dissect/test/data/replays). The [source catalog](../../research/public_replays.json) pins each public page, download URL, byte length, SHA-256, input class and expected map counts. The [collection tool](../../research/public_replays.py) keeps the downloaded files, names, per-file hashes and derived cases under ignored `out/`. No existing game folder or app configuration needs to change.

## Where the league files live

The extracted league root is `out/public-replays/MatchReplay/` relative to the checkout. On this machine it is `C:\code\siege-replay-lab\out\public-replays\MatchReplay`. Read `Match-*/*.rec` there. The game's own Ubisoft `MatchReplay` directory is a second, separate source. The parent `out/public-replays/` contains ZIPs, 11 parser fixtures and the original case index. The compressed map tracks lack the entity records needed for gadget research.

On 2026-12-16 the 46 catalogued league archives account for 795 round files in 83 folders (168 + 627). A disk inventory found 807 files in 84 folders. Matching filenames to ZIP members identified the extra 12 as `Match-2026-06-21_16-36-16-29796` from [rejected source 8539](../KNOWN_ISSUES.md#two-public-downloads-cannot-be-used-2026-12-16). Exclude that folder before parsing. A folder may be a restart. Count distinct file hashes separately from completed matches. The old 179-file index includes the fixtures and misses the extension.

The [operator study](GADGET_DISCOVERY.md) read all 795 league files directly, including 49 Villa files (9 original and 40 added). Its scan leaves the case index unchanged.

## Use the collection

From the repository root on a fresh machine, fetch all sources once. They total 6,659,857,050 bytes before extraction; allow about twice that once expanded. To try one download first, use `python -m research.public_replays fetch --source 8600`.

```powershell
python -m research.public_replays fetch
python -m research.public_replays index
python -m research.public_replays list --map lair --case missing-anchor
python -m research.public_replays list --case timed-plant
python -m research.public_replays list --source 8721
```

- **Fetch** reuses matching downloads. It checks sizes and hashes before opening ZIPs, keeps canonical round filenames and rejects conflicting copies. A changed upstream file needs a separate review of the source and checksum.
- **Index** works offline with the entire catalog and the local parser. It checks unique recording hashes, decoder outcome, map counts, round counts and builds. A nonzero exit indicates a mismatch. Read `out/public-replays/index.csv` for filtering and `index.json` for the full case records. Paths are relative to `out/public-replays/`. A source ID joins each row to the catalog. The JSON records elapsed time separately from the feed clock and leaves unsupported times null.
- **Review** uses only `out/public-replays/MatchReplay` as a replay root. A separate source-checkout session can use `python server.py --root out/public-replays/MatchReplay --cache-dir out/public-replays/app-cache --port 8766 --no-browser`. Keep legacy parser fixtures and invalid inputs outside that directory. The older league builds have no supported header metadata in this app. Open the match to decode it.
- **Check maps** using the separate track cache below. The alignment audit uses local blueprint JPEGs. Do not mix archive tracks into the default fit cache or count a restarted folder as an independent match.

```powershell
python research/map3d/audit_alignment.py --decode --parser r6d.exe --replays out/public-replays/MatchReplay --cache out/public-replays/tracks --out out/public-replays/audit
python research/map3d/doorway_crossings.py lair --cache out/public-replays/tracks
```

## Added on 2026-12-16

The player approved more downloads to improve the maps. The catalogue gained 32 league sources from April to October 2026: 66 folders and 627 round files on 11 builds from `9598646` to `9950954`. They fed the [overhead camera fit](MAP3D.md#overhead-camera-fit-2026-12-16), which registered Border and Fortress for the first time.

| Map | Files | Ubisoft match sources |
|---|---:|---|
| Chalet | 104 | [8301](https://www.ubisoft.com/en-us/esports/rainbow-six/siege/match/8301), [8380](https://www.ubisoft.com/en-us/esports/rainbow-six/siege/match/8380), [8490](https://www.ubisoft.com/en-us/esports/rainbow-six/siege/match/8490), [8691](https://www.ubisoft.com/en-us/esports/rainbow-six/siege/match/8691), [8712](https://www.ubisoft.com/en-us/esports/rainbow-six/siege/match/8712), [8736](https://www.ubisoft.com/en-us/esports/rainbow-six/siege/match/8736), [8810](https://www.ubisoft.com/en-us/esports/rainbow-six/siege/match/8810), [8811](https://www.ubisoft.com/en-us/esports/rainbow-six/siege/match/8811), [8829](https://www.ubisoft.com/en-us/esports/rainbow-six/siege/match/8829), [8839](https://www.ubisoft.com/en-us/esports/rainbow-six/siege/match/8839) |
| Clubhouse | 95 | [8342](https://www.ubisoft.com/en-us/esports/rainbow-six/siege/match/8342), [8364](https://www.ubisoft.com/en-us/esports/rainbow-six/siege/match/8364), [8365](https://www.ubisoft.com/en-us/esports/rainbow-six/siege/match/8365), [8380](https://www.ubisoft.com/en-us/esports/rainbow-six/siege/match/8380), [8626](https://www.ubisoft.com/en-us/esports/rainbow-six/siege/match/8626), [8827](https://www.ubisoft.com/en-us/esports/rainbow-six/siege/match/8827), [8829](https://www.ubisoft.com/en-us/esports/rainbow-six/siege/match/8829), [8839](https://www.ubisoft.com/en-us/esports/rainbow-six/siege/match/8839) |
| Kafe Dostoyevsky | 83 | [8184](https://www.ubisoft.com/en-us/esports/rainbow-six/siege/match/8184), [8329](https://www.ubisoft.com/en-us/esports/rainbow-six/siege/match/8329), [8356](https://www.ubisoft.com/en-us/esports/rainbow-six/siege/match/8356), [8364](https://www.ubisoft.com/en-us/esports/rainbow-six/siege/match/8364), [8365](https://www.ubisoft.com/en-us/esports/rainbow-six/siege/match/8365), [8827](https://www.ubisoft.com/en-us/esports/rainbow-six/siege/match/8827), [8835](https://www.ubisoft.com/en-us/esports/rainbow-six/siege/match/8835) |
| Lair | 74 | [8201](https://www.ubisoft.com/en-us/esports/rainbow-six/siege/match/8201), [8342](https://www.ubisoft.com/en-us/esports/rainbow-six/siege/match/8342), [8356](https://www.ubisoft.com/en-us/esports/rainbow-six/siege/match/8356), [8691](https://www.ubisoft.com/en-us/esports/rainbow-six/siege/match/8691), [8712](https://www.ubisoft.com/en-us/esports/rainbow-six/siege/match/8712), [8736](https://www.ubisoft.com/en-us/esports/rainbow-six/siege/match/8736), [8833](https://www.ubisoft.com/en-us/esports/rainbow-six/siege/match/8833) |
| Bank | 60 | [8246](https://www.ubisoft.com/en-us/esports/rainbow-six/siege/match/8246), [8342](https://www.ubisoft.com/en-us/esports/rainbow-six/siege/match/8342), [8807](https://www.ubisoft.com/en-us/esports/rainbow-six/siege/match/8807), [8810](https://www.ubisoft.com/en-us/esports/rainbow-six/siege/match/8810), [8827](https://www.ubisoft.com/en-us/esports/rainbow-six/siege/match/8827) |
| Nighthaven Labs | 53 | [8199](https://www.ubisoft.com/en-us/esports/rainbow-six/siege/match/8199), [8329](https://www.ubisoft.com/en-us/esports/rainbow-six/siege/match/8329), [8490](https://www.ubisoft.com/en-us/esports/rainbow-six/siege/match/8490), [8807](https://www.ubisoft.com/en-us/esports/rainbow-six/siege/match/8807), [8811](https://www.ubisoft.com/en-us/esports/rainbow-six/siege/match/8811) |
| Fortress | 45 | [8249](https://www.ubisoft.com/en-us/esports/rainbow-six/siege/match/8249), [8364](https://www.ubisoft.com/en-us/esports/rainbow-six/siege/match/8364), [8614](https://www.ubisoft.com/en-us/esports/rainbow-six/siege/match/8614), [8833](https://www.ubisoft.com/en-us/esports/rainbow-six/siege/match/8833) |
| Border | 43 | [8356](https://www.ubisoft.com/en-us/esports/rainbow-six/siege/match/8356), [8380](https://www.ubisoft.com/en-us/esports/rainbow-six/siege/match/8380), [8598](https://www.ubisoft.com/en-us/esports/rainbow-six/siege/match/8598), [8618](https://www.ubisoft.com/en-us/esports/rainbow-six/siege/match/8618) |
| Villa | 40 | [8159](https://www.ubisoft.com/en-us/esports/rainbow-six/siege/match/8159), [8169](https://www.ubisoft.com/en-us/esports/rainbow-six/siege/match/8169), [8626](https://www.ubisoft.com/en-us/esports/rainbow-six/siege/match/8626), [8835](https://www.ubisoft.com/en-us/esports/rainbow-six/siege/match/8835) |
| Consulate | 30 | [8654](https://www.ubisoft.com/en-us/esports/rainbow-six/siege/match/8654), [8656](https://www.ubisoft.com/en-us/esports/rainbow-six/siege/match/8656), [8811](https://www.ubisoft.com/en-us/esports/rainbow-six/siege/match/8811) |

- All 627 files decoded to positions. The `index` and `list` commands were not rerun on them, so the case counts below cover the first collection only.
- Two further downloads [cannot be used](../KNOWN_ISSUES.md#two-public-downloads-cannot-be-used-2026-12-16): 8539 crashes the parser and 8734 repeats 11 files in two folders, which the tool refuses.
- None of these builds is checked for shots, HP, pitch or stance.

## Coverage and useful cases

The 14 September 2026 downloads contained 17 folders and **168 distinct round files**. They include interrupted rounds. They are not 168 guaranteed completed rounds. Build `9879602` contributed 55 files, `9883691` 80 and `9901603` 33. The parser reported 146 online Custom and 22 local Custom files. The same 5 Hz extractor used by the app (`native_tracks/18`) yielded 936,573 player samples and 1,178 events. All had positions, 166 had ten tracked players and two had eight.

| Map | Files | Ubisoft match sources | Published plan check |
|---|---:|---|---|
| Lair | 33 | [8269](https://www.ubisoft.com/en-us/esports/rainbow-six/siege/match/8269), [8596](https://www.ubisoft.com/en-us/esports/rainbow-six/siege/match/8596), [8600](https://www.ubisoft.com/en-us/esports/rainbow-six/siege/match/8600) | Flagged, 30.83 |
| Fortress | 32 | [8590](https://www.ubisoft.com/en-us/esports/rainbow-six/siege/match/8590), [8599](https://www.ubisoft.com/en-us/esports/rainbow-six/siege/match/8599), [8721](https://www.ubisoft.com/en-us/esports/rainbow-six/siege/match/8721) | Unregistered |
| Border | 26 | [8587](https://www.ubisoft.com/en-us/esports/rainbow-six/siege/match/8587), [8588](https://www.ubisoft.com/en-us/esports/rainbow-six/siege/match/8588) | Unregistered |
| Nighthaven Labs | 25 | [8589](https://www.ubisoft.com/en-us/esports/rainbow-six/siege/match/8589), [8721](https://www.ubisoft.com/en-us/esports/rainbow-six/siege/match/8721) | Flagged, 34.74 |
| Clubhouse | 15 | [8601](https://www.ubisoft.com/en-us/esports/rainbow-six/siege/match/8601) | Passed, 16.17 |
| Bank | 10 | [8594](https://www.ubisoft.com/en-us/esports/rainbow-six/siege/match/8594) | Passed, 24.76 |
| Kafe Dostoyevsky | 10 | [8585](https://www.ubisoft.com/en-us/esports/rainbow-six/siege/match/8585) | Passed, 11.18 |
| Villa | 9 | [8602](https://www.ubisoft.com/en-us/esports/rainbow-six/siege/match/8602) | Flagged, 34.94 |
| Chalet | 8 | [8584](https://www.ubisoft.com/en-us/esports/rainbow-six/siege/match/8584) | Passed, 11.65 |

Values are mean solid-wall crossings per 1,000 eligible steps across recording folders, before UI corrections. The [alignment audit](MAP3D.md#alignment-audit-2026-12-13) flags individual folders above 25. The scores are for the plans published on 2026-12-14; eight of these nine maps have since been [placed again](MAP3D.md#results-1). Passing establishes consistency with these tracks only. Different builds, plan revisions and incomplete tracks can affect these checks.

| Filter for `list --case` | Files | Regression example |
|---|---:|---|
| `round-offset` | 12 | 8596 includes two distinct R6 recordings of 73.23 and 215.41 s. The resumed folder starts at file R01 and decoded R6. Preserve both. |
| `under-ten-tracks` | 2 | 8600 Lair R5 and 8601 Clubhouse R7 have eight player tracks. |
| `missing-anchor` | 98 | 8600 R5 contains kills with a missing endpoint at 190.268 and 212.93 s elapsed. Never supply a stale endpoint. |
| `overtime` | 7 | 8601 Clubhouse reaches R15. |
| `plant` | 20 | Seven `timed-plant` cases use a clock reset, including 8600 R6 at 158.64 s. Thirteen `untimed-plant` cases include 8601 R13 with a 0:12 feed label and no elapsed anchor. |
| `localized-site` | 22 | 8721 has Chinese site labels, two Fortress folders and a Nighthaven folder. Use the numeric map ID when available. |
| `gadget-candidate` and `track-gap` | 168 each | 1,291 candidate tracks in total. Every file has at least one player sample interval over 1.5 s. Avoid bridging gaps. |

The remaining **11 upstream controls** include nine successful parser-only fixtures from Y8S1, Y8S2 and Y9S1 (House, Bank, Chalet, Oregon and Clubhouse) and two negative inputs rejected by the local parser. No native compatibility is claimed for those fixtures. The public collection adds no Coastline or Outback matches. No direct replay download was visible on the [Osaka final page](https://www.ubisoft.com/en-us/esports/rainbow-six/siege/match/9115) during this check.

## What changed and what remains open

- **Fortress identity.** The two single-map Ubisoft downloads and the Fortress section of 8721 report `Map(398899676157)`. The English sites include Bathroom / Commander's Office and Hammam / Sitting Room. Added that ID to the Python and UI map tables. The raw label remains available.
- **Lair doorway check.** All 12 prior display corrections had repeated near-level crossings in these independent files. At the additional 2F window centered near (1010,551), 12 names yielded 32 level crossings across all three sources. The display now leaves that opening clear. Three further candidates at (876,551.5), (821,476.5) and (919.5,581.5) lack repeated multi-player support across sources. Keep them pending. See [method](REPLAY_SCENES.md#doorway-review-and-verification).
- **Border trials.** Used both September 6 folders (146,032 positions) with the builder's default settings, then tried four-pixel calibrated strokes in both axes. The wall crossing mean fell from 28.48 to 23.78 and training-only holdout containment rose from 0.9204 to 0.9270. The relative comparison passed but source 8588 still scored 25.31. The first trial yielded 21 stair candidates including small rises. No geometry or steps promoted.
- **Fortress trials.** Trained on 8590 and 8599 (140,903 positions), leaving the 8721 folders independent. The same calibration improved prep containment from 0.4229 to 0.9448 but raised the mean crossing rate across all four folders from 30.41 to 44.08. The comparison failed. Review sheet version, orientation and footprint before a refit. The trials used `build_map3d.py --trial` with the isolated track cache and a process-local `CALIBRATED_STROKES[slug] = (4, 4)` for the second run. The published geometry is unchanged.
- **Evidence limits.** All 168 league headers report `unsupported_build` in the build-specific metadata reader. No ammunition channel was emitted. Do not relax those gates or infer automatic smoke, device classes, line of sight, or exact geometry from the collection. No independently labelled footage was checked.

Verified the local library listed 17 folders. Decoded five through the application library, including both partial-track cases, a resumed Lair folder and English and Chinese Fortress folders. The [offline tests](../../test_public_replays.py) use synthetic files and do not download data.

## Held-out alignment follow-up

> **Superseded 2026-12-16; checked again 2026-12-17.** The trials below are the 2026-12-14 attempt. The [overhead camera fit](MAP3D.md#overhead-camera-fit-2026-12-16) used 66 more public folders and published both maps. Their committed `registration.details.heldOut` (read from `research/map3d/border.json` and `fortress.json` on 2026-12-17; audit not re-run) give held-out crossings per 1,000 steps before opening passages of **Border 9.15 and 12.85** (24,042 and 317,684 steps; trained on public and tested on local, then the reverse) and **Fortress 22.71 and 23.13** (211,120 and 178,909 steps; even and odd matches of the eight used). With the published openings (`registration.passages.heldOut`), those same halves read **Border 1.54 and 8.14** and **Fortress 2.04 and 2.64**. Both aggregate pairs are under the 25 limit, so no refit was attempted. Caveats: the pre-opening Fortress halves have only 1.9-2.3 below the limit, and per floor its held-out 2F reads 29.6 in both directions and Border's 1F reads 26.5 in one, each above 25 on its own. The aggregate gate was met; per-floor agreement was not. A new fit is worth trying only if it lowers those floors on matches neither fit saw. The two trials below stay as the record of what failed.

Built four-pixel stroke trials with `--no-scan --match <training folder> --trial <scratch dir>` against the isolated track cache, then audited each artifact over all folders for its map. `--hold-out` alone reports a separate containment estimate; the resulting artifact still uses every input. The audit's `Fitted on` column confirms which folders were excluded.

- **Border:** Training on 8587 (80,129 positions) gave 25.11 crossings per 1,000 steps on held-out 8588 (58,193 eligible steps, 92.70% prep containment). Swapping the folders gave 26.19 on held-out 8587 (71,275 steps, 96.39% containment). Both exceed the limit of 25.
- **Fortress:** With `--search-orientations` and training on 8590 and 8599, the independent 8721 folders gave 50.23 and 44.50 crossings per 1,000 steps (5,753 and 32,875 steps). Prep containment was 78.21% and 86.12%. The broader search did not validate the sheet; confirm corresponding landmarks and the footprint before another fit.

No Border or Fortress geometry was promoted. Local reports are under `out/public-replays/strict-*`. For the older fixtures' score and Live container checks, see [parser reliability](PARSER_RELIABILITY.md#legacy-round-scores).

### Sheet and stroke diagnostics

Separate in-memory `fit_calibrated` probes used the same cached folders and the three shipped blueprint sheets per map. These are diagnostics, not new published artifacts; in particular, convention-only fits are separate from the builder CLI trials above.

- **Fortress** (training build `9883691`, held-out build `9901603`): The default mirrored orientation beat both a 180° turn and an unmirrored alternative in crossings across the four folders. At the fitted scale, four pixels are roughly a metre. A one-pixel refit brought the near-wall sample ratio down to 0.0308 (limit 0.05), but independent crossings were still 25.73 and 30.08 per 1,000. The printed key on 2F and Roof lies outside the extractor's default mask (`x1200–1268`, `y764–856`). Masking it in memory removed spurious footprint area and walls without changing the measured fit: tracks do not land there. The Roof extraction also omitted the main building footprint where most roof tracks project; the bright-white ink threshold misses the pale roof plan. Check roof ink and main-floor solid walls and openings against a matching sheet before another fit. The mask defect alone does not explain the crossing failures.
- **Border** (both folders build `9879602`): On the combined fit, 1F prep containment was 82.3–84.1% and crossings were 32.5–33.9 per 1,000, versus nearly 100% and 17.4–21.5 on 2F. The convention-only single-folder probes found smaller scale optima and failed both ways (34.39 and 29.25 held out); narrowing the strokes also did not improve the combined fit. Check whether the 1F sheet or its footprint aligns to recognizable landmarks before trying another whole-map transform. The floor split suggests where to look; it does not establish a sheet revision mismatch.
