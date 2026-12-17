# Vector 2D floor plans

Status: **the vector plan is now the default on all 27 maps** in 2D where plan geometry is available. Nighthaven and Chalet were the original pilot maps. The implementation was checked in the running app on one saved Nighthaven match and has not been checked against in-game footage.

## What the user sees

| View | Control |
|---|---|
| Match Review → Replay map | **Plan → Vector**, beside Registered plan / Sheet / Off |
| Match Review → Plan reference | **Vector plan / Official sheet**, with **Download SVG** |
| 3D & Aim → Top-down tracks | **Vector plan** button |

The choice is remembered per map in the viewer's browser. Previously saved **Official sheet** choices still apply, and views fall back to their existing sheet or grid when vector geometry is unavailable. The 3D view still uses the official sheet.

## How it is built

The plan is generated in the UI at run time by [`vectorPlan.ts`](../../ui/src/lib/vectorPlan.ts), not by an offline Python generator with committed SVG files as first proposed. The wall corrections, legend masks, Nighthaven Lab stair override and interior traces already live in TypeScript. Building there keeps one copy of each, and a rebuilt map JSON cannot leave a stale SVG behind.

- **Walls, windows and the footprint** come from the selected floor in `research/map3d/<slug>.json` after the same display corrections the 3D view applies. The vector no longer draws the lower floor's walls through it. Walls are drawn 0.25 m (solid) and 0.15 m (breakable). Those are drawing choices, not measurements. Breakable walls are solid amber, as in 3D. Dashed amber means uncertain geometry. Reviewed doorways have mint jambs and an open threshold; extracted window candidates have a blue double line. Unreviewed gaps are not assigned a type by this change.
- **Hatches** come from the checker symbol on the official sheet, at its printed position and size ([`planSheetData.ts`](../../ui/src/lib/planSheetData.ts)), not from the published `floor.hatches` ([why](../KNOWN_ISSUES.md#published-hatches-include-furniture)).
- **Stairs** are drawn only where saved climbs exist. Incoming flights show the upper landing approach, not the full lower flight. Tread lines follow the registered sheet axes, including on rotated fits; the footprint and centerline still come from saved climb cells. The symbol is not a measured tread layout.
- **Objective diamonds** appear only for the round's decoded site. Nighthaven's positions come from the sheet.
- **Unregistered maps** draw strokes and a greyed scale bar from the estimate below. Where the two cues disagree the plan says **Scale unknown**.
- **Room names** and bomb spots on maps other than Nighthaven come from [RainbowReplays](ROOM_LABELS.md).
- **Roofs show the official sheet.** Their sheets print almost no walls, so a traced roof was stray fragments, and Kanal, Lair, Oregon and Villa had no roof walls at all. The vector roof draws only when the picture is not installed, and the Vector toggle is hidden there.
- Not built: a north arrow. The official image is still what the 3D view textures its floor with, and what the match gallery banners show.

## Local comparison gallery

Export every plan to the ignored `out/plans/` folder and a browsable gallery at `out/plans/index.html` for side-by-side review:

```powershell
cd ui
node --experimental-strip-types scripts/export-vector-plans.mjs
```

The gallery pairs each generated SVG with the official sheet for the same floor, resolving the repo-local JPGs under `ui/public/blueprints/` relative to the page. Nighthaven Labs and Chalet come first, then the rest in catalogue order. A map jump list and a direct SVG link on every floor speed navigation. Images load lazily, and a floor with no local official JPG shows a placeholder instead of a broken image.

Pass one or more slugs to write the selected view only: those maps' SVGs and an `index.html` restricted to them.

```powershell
node --experimental-strip-types scripts/export-vector-plans.mjs nighthaven chalet
```

Run with no arguments again to regenerate the full gallery. Unknown slugs are skipped with a warning; if no known slug is given nothing is written.

## Scale audit (Phase 0)

Regenerate with `python research/map3d/scale_audit.py --write`. It needs the local official sheets.

**Source.** The local official sheets fetched by `fetch_blueprints.py` into `ui/public/blueprints/`. Their revision is not tied to a game build, and all hatch positions read from them are sheet-level, not observed in a match.

**Method.** For each cue, take its median size in sheet pixels per map. On fitted maps, multiply by the fitted metres per pixel to get a real size. To test a cue, predict each fitted map's scale from the median real size on the *other* fitted maps.

| Cue | Real size across fitted maps | Median error | Worst error | Verdict |
|---|---|---|---|---|
| Printed hatch checker | 2.11 m | 7% | 27% (Lair) | Usable as a rough estimate |
| Window width | 1.63 m | 20% | 36% (Clubhouse) | Too weak on its own |
| Doorway gap between wall ends | 1.77 m | 25% | 60% (Nighthaven) | Second opinion only |

The 7% is not a held-out figure: the detector's thresholds and same-size filter were tuned while watching these sheets. Treat the worst case, about ±25%, as the uncertainty. Two cues from the first proposal were not used: stair run length and track reach both depend on the fit they would be checking.

**Correction to the first proposal.** It said the hatch symbol was a fixed-size icon reading 0.98 m to 3.91 m. That was wrong. The spread came from the extractor counting rugs, sofas and planters as hatches. The printed symbol itself scales with the sheet.

**What this says about the fitted maps.** Most sheets are roughly to scale. **Lair, Nighthaven and Bank** read their hatches 15% to 35% larger than the other maps do (2.84 m, 2.76 m and 2.46 m). Either those sheets draw a bigger symbol or those fitted scales are too high. Their fits pass the wall-crossing audit, so nothing was refit then. The 2026-12-16 refit brought Bank to 2.35 m and kept Lair. See [Known issues](../KNOWN_ISSUES.md#some-hatch-symbols-measure-larger-than-others).

**Unregistered maps.** Nine get an estimate because the hatch and doorway cues agree within 25%: Emerald Plains, Favela, Hereford, House, Plane, Skyscraper, Stadium Bravo, Theme Park and Tower. Hereford and Plane come out near 0.2 m/px, so their 0.08 placeholder was about 2.5 times too small. Border, Close Quarter, Fortress and Yacht stay **Scale unknown**. Emerald Plains rests on a single hatch.

### Per map

| Map | Status | Fitted or placeholder m/px | Hatch px (n) | m/px from hatch | from window | from doorway gap |
|---|---|---|---|---|---|---|
| bank | fitted | 0.08486 | 29.0 (7) | 0.0727 | 0.0684 | 0.0708 |
| border | unregistered | 0.08 | 34.5 (4) | 0.0611 | 0.1089 | 0.0931 |
| calypso | fitted | 0.12613 | 15.75 (2) | 0.1338 | 0.1485 | 0.0842 |
| chalet | fitted | 0.06123 | 32.5 (5) | 0.0649 | 0.0605 | 0.0737 |
| closequarter | unregistered | 0.08 | 32.5 (7) | 0.0649 | 0.0641 | 0.0885 |
| clubhouse | fitted | 0.06348 | 36.5 (4) | 0.0578 | 0.0855 | 0.0926 |
| coastline | fitted | 0.07995 | 26.0 (5) | 0.0811 | 0.0961 | 0.0907 |
| consulate | fitted | 0.14724 | 13.75 (2) | 0.1533 | 0.1816 | 0.1751 |
| emeraldplains | unregistered | 0.08 | 34.5 (1) | 0.0611 | 0.0654 | 0.0708 |
| favela | unregistered | 0.08 | 38.75 (4) | 0.0544 | 0.0584 | 0.0694 |
| fortress | unregistered | 0.08 | - (0) | - | - | 0.1106 |
| hereford | unregistered | 0.08 | 10.5 (5) | 0.2008 | - | 0.2081 |
| house | unregistered | 0.08 | 34.0 (5) | 0.0620 | 0.0710 | 0.0737 |
| kafe | fitted | 0.1674 | 12.0 (4) | 0.1757 | 0.2042 | 0.2527 |
| kanal | fitted | 0.15435 | 13.0 (3) | 0.1622 | 0.1257 | 0.1415 |
| lair | fitted | 0.21004 | 13.5 (5) | 0.1561 | 0.1634 | 0.1179 |
| nighthaven | fitted | 0.19029 | 14.5 (3) | 0.1454 | 0.1634 | 0.0804 |
| oregon | fitted | 0.0855 | 25.0 (5) | 0.0843 | 0.1021 | 0.1041 |
| outback | fitted | 0.0983 | 22.5 (3) | 0.0937 | 0.0913 | 0.0983 |
| plane | unregistered | 0.08 | 10.75 (4) | 0.1961 | - | 0.1769 |
| skyscraper | unregistered | 0.08 | 27.0 (2) | 0.0781 | 0.1257 | 0.1041 |
| stadiumalpha | approximate | 0.12545 | 15.5 (3) | 0.1360 | 0.1421 | 0.1361 |
| stadiumbravo | unregistered | 0.08 | 13.5 (3) | 0.1561 | 0.1257 | 0.1264 |
| themepark | unregistered | 0.08 | 21.5 (4) | 0.0980 | 0.0990 | 0.1041 |
| tower | unregistered | 0.08 | 25.0 (6) | 0.0843 | - | 0.1041 |
| villa | fitted | 0.17197 | 12.5 (1) | 0.1686 | 0.1720 | 0.1608 |
| yacht | unregistered | 0.08 | 15.5 (7) | 0.1360 | 0.1307 | 0.0931 |

The status column says what the m/px column is: a fit, or the 0.08 placeholder. A dash means the cue was not found.

## Checks

- **Default rollout (2026-12-18):** production build passed with the existing chunk-size warning; UI suite passed 355 of 356, with the existing Nighthaven furniture clearance failure. The regenerated gallery contains 103 SVGs and 103 local sheets across 27 maps. No browser or footage checks were repeated for the rollout.
- `ui/scripts/test-vector-plan.mjs` (7 tests): stair override position, hatch source and placement, legend masks, site-gated objectives, scale estimates and badges, finite and deterministic output for every floor of all 27 maps, sheet-pixel alignment and cropping.
- `test_scale_audit.py` (3 tests): the detector on a synthetic image (so it needs no sheets), the same-size filter and the two-cue rule.
- Integration runs: all 356 UI tests passed; Python ran 884 tests with 6 skipped and no failures. The [Nighthaven furniture and registration follow-up](map-detail/nighthaven.md#2f-furniture-clearance) resolved the earlier failures. The production build passed with the existing chunk-size warning.
- Headless Edge on the saved Dec 13 8:13 PM Nighthaven match: the replay map in dark and light themes, and the Plan reference viewer, with no page errors. The top-down tracks view was type-checked but not opened in a browser. Phone widths were not checked.
- Detector output was inspected by eye on montages of the detections. Misses were not counted systematically.

## Still open

**Scale.** Capture one known distance on Nighthaven or Lair to check the disagreement above ([checklist](../CUSTOM_MATCH_CAPTURE.md)). The 2D rollout does not change any fitted scale.
