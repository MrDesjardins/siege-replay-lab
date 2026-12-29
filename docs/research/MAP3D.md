# Map3D: blueprint geometry registered to native replay coordinates

`research/map3d/<slug>.json` holds stylized per-floor wall geometry (schema `map3d/1`, contract in
`docs/AIM_API.md` §1). It is traced from Ubisoft's official 2D blueprint sheets
(`ui/public/blueprints/<slug>-<n>.jpg`) and fitted to native replay coordinates using real player
positions. At runtime `map3d.load_map(slug)` reads the JSON with the stdlib only; ffmpeg is a build-time
dependency.

## Official-sheet display review (2026-12-19)

Scenery, false breakable strokes, doorways and windows are now corrected for display only; see [the vector plan](MAP_SVG_PLAN.md#official-sheet-review-2026-12-19). The published JSON is unchanged, so a rebuild or retrace does not carry these corrections into the data.

Printed walls that the tracing missed or flattened are added the same way ([method and refusals](MAP_SVG_PLAN.md#walls-the-first-tracing-missed-2026-12-20)). Saved crossings can refuse a printed solid wall but never a breakable panel, since panels are opened during rounds. Nothing was checked against in-game footage. A [second review](MAP_SVG_PLAN.md#second-review-2026-12-21) removed false walls and openings and added printed hazard walls. Added breakable walls raise the replay detector's estimated breaches (144 to 191 on one saved sample).

Stairs the sheets print are drawn in the 2D plan only ([method](MAP_SVG_PLAN.md#printed-stairs-2026-12-20)). The sheets give no height or climb direction, so they make no 3D flight, slab hole or player support, and `stairs.py` sidecars are unchanged.

This revises one reading below. Coastline 2F at y = 63.93 (x 53.29–54.89) was recorded as a continuous white wall. The sheet prints a dark slot there, without jamb ticks, so the plan now marks an `opening` of unknown type. Oregon B at y = -24.35 is cut the same way, at a printed door slot.

## Doorway corrections from saved traversal (2026-12-19)

The [wall cause scan](GADGET_DISCOVERY.md#wall-passage-cause-scan--2026-12-19) found recurring same-floor paths through four spans where the official sheet shows a gap or a dark slot. The RainbowReplays plan cached December 14 shows a break at each location. We compared the fitted sheet coordinates and the saved crossings, including paths early in preparation. The gaps now appear from the start of the round. The map retains the adjacent partitions and draws the same doorway frames in the 2D vector plan and the 3D scene.

| Floor | Open section in official sheet pixels | Traversals | Rounds / matches |
| --- | --- | ---: | ---: |
| Oregon 2F | x = 963.5, y = 585–600 | 17 | 7 / 3 |
| Kafe 1F | x = 959.5, y = 464.5–479.5 | 33 | 12 / 4 |
| Kafe 2F | x = 1028, y = 484.5–499.5 | 42 | 15 / 4 |
| Oregon 1F | y = 571, x = 817–832 | 5 | 3 / 3 |

The Oregon 1F gap was added later the same day, after the [parser rebuild](GADGET_DISCOVERY.md#parser-rebuild-and-solid-span-plan-review--2026-12-19) let the scan include two previously unparsable 2026-12-18 rounds. Its solid wall from (-9.76, -39.91) to (-8.02, -39.91) printed a dark doorway slot at sheet x = 817–832 inside the white band y = 569–573; the alternate plan breaks at x ≈ 819.5–833.1. The published opening is metres [0.1747, 1.4772] along the wall (1.30 m), with the two short wall stubs kept; `rewall.carry_openings` now retains published stubs shorter than 0.4 m so a retrace cannot widen the doorway. Its five traversals span three rounds and three matches: clean crossings at 74.82, 118.93 and 139.50 s, a 41.62 s crossing during preparation, and an edge-tier crossing at 49.37 s.

The recheck used 5 Hz saved positions from the scan on builds `10050079` and `10079330`. An opening width reflects the two drawings and the registered tracks. No footage established the door type or any round-specific barricade. Kafe's separate run of gold ink at y ≈ 481.5 stayed in place because the positions are spread across several locations and the plans disagree on the opening. Coastline's most frequent raw solid-wall crossings include a span the shared scene already hides under the 2F balcony. The nearby visible span needs another replay source and a separate check of the deck footprint before an edit.

The [wall gate](../../research/map3d/rewall_gate.py) found no newly blocked probes in 30 previously published spans. Crossings per 1,000 cached steps fell from 2.44 to 2.04 on Oregon and stayed at 0.22 on Kafe. Thin ink coverage was unchanged. All four gaps now have a published opening span so a future retrace carries them forward. The [plan tests](../../ui/scripts/test-vector-plan.mjs) verify clear points along each lane, solid walls on either side, and the vector doorway symbols.

Rerunning the same analysis on the corrected plans reduced solid-wall lanes from 44 to 37 and unexplained soft-wall lanes from 268 to 226. These 49 lanes were attributed to three static passages, which account for the 92 removed wall-crossing observations. Of the 32 previous shot-cluster leads before an unexplained crossing, four no longer intersect a wall on the corrected plans. After the parser rebuild, the Oregon 1F doorway and the 1.2 s run tolerance, the 166-round rescan has 298 soft-wall lanes (226 unexplained) and 37 solid-drawn lanes, with 798 passages in 335 lanes.

Five solid-drawn spans with two clean crossers remain: Coastline 2F at x = 24.91 (y 43.35–60.77), Coastline 1F at x = 55.57, Coastline 2F at y = 63.93 (x 53.29–54.89), Calypso 2F at x ≈ -1.1 and Calypso 1F at x ≈ -17.4. Each draws a continuous white wall on the official sheet at every crossing; the alternate plan instead shows a gap, a recess or an omitted wall there. They stay solid pending another replay source and footage, as recorded in the [plan review](GADGET_DISCOVERY.md#parser-rebuild-and-solid-span-plan-review--2026-12-19).

## Cross-checking individual partitions (2026-12-18)

Against `2954ee6`, [partition_review.py](../../research/map3d/partition_review.py) compared the RainbowReplays plans cached December 14, their per-floor fits, the official sheets and the saved wall-contact tracks. Run `python research/map3d/partition_review.py` from the repo root with those caches present. Optional map slugs restrict the scan. Reports go to `out/map3d/partitions/`. The script never publishes. On a revised plan it only reports remaining candidates.

The 13 fitted maps with both sources and at least two cached matches were Bank, Border, Chalet, Clubhouse, Coastline, Consulate, Fortress, Kafe, Lair, Nighthaven, Oregon, Outback and Villa. The 112 matches contained 936 rounds and 4,274,731 eligible same-floor movement steps across builds `9598646`, `9625601`, `9714772`, `9769907`, `9785623`, `9867974`, `9879602`, `9883691`, `9901603`, `9918362`, `9950954`, `10050079` and `10079330`.

The scan pairs alternate solid and soft spans with near-axis white and dashed gold ink at least 1.4 m long on the official sheet. Filtering existing wall faces, footprints, windows and previously opened spans reduced 68 initial suggestions to 45. A saved step within 0.25 m vetoed 33, including possible breached panels. Each remaining floor had coverage from at least two matches. An unused route alone cannot establish that a wall exists. After sheet and furniture review, nine additions survived the display filters and left crossing rates unchanged on their maps.

| Map | Reviewed changes |
| --- | --- |
| Kafe | 1F breakable beside VIP and 2F solid partition |
| Fortress | Two 2F solid partitions |
| Oregon and Consulate | One 1F breakable each |
| Villa | Two 1F breakables and one 2F breakable |

The repeat scan found the same 33 vetoes and three withheld segments. The 1F Kafe Cooking display already covers one. The 3F Kafe segment near (1079, 505) may be a railing. The short Fortress 2F stroke near (862, 402) lacks enough surrounding structure. The 0.24 m wall thickness is schematic.

Separately, [passages.py](../../research/map3d/passages.py) found repeated crossings of three recently traced solid strokes with no corresponding alternate partition. Two 2F Clubhouse strokes near (702, 384) and (1141, 556) had five player-rounds across five matches and two across two. The Nighthaven 2F stroke near (982, 365) had four across three. Sheet review indicated decoration. Removing these reduced crossings per 1,000 steps from 2.33 to 1.95 and 1.32 to 1.28 respectively. These two manual exceptions failed the automatic ink test because it counts those strokes. White-line coverage fell from 68.4% to 67.6% and 80.7% to 78.7%. The automatic threshold stays in place.

Across the seven edited maps, [rewall_gate.py](../../research/map3d/rewall_gate.py) found no newly blocked quarter, midpoint or three-quarter probes on 249 published spans. Only interior wall arrays changed. [Display regressions](../../ui/scripts/test-replay-activity.mjs) check the twelve locations after furniture suppression and plan overrides. Both plans may share errors, and saved movement cannot establish the initial state of destructible surfaces. Independent footage review is pending.

## Thin partitions and replay opening checks (2026-12-18)

The extractor's brightness and component-area thresholds discarded thin, anti-aliased partitions. Missing solid walls could then leave adjacent breakables looking isolated to the cleanup pass. Crossing scores alone rewarded missing walls because a path cannot cross a wall that was omitted. The revised extractor looks for local contrast inside the building footprint and bridges one- or two-pixel dropouts along solid runs. The Nighthaven 2F appliance edge is a known look-alike and is excluded from the added ink.

Build candidates in an ignored trial folder. Use [rewall.py](../../research/map3d/rewall.py) for camera-placed maps, then [passages.py](../../research/map3d/passages.py) and `rewall.py --carry` to carry forward the published opening spans. For other maps use `build_map3d.py --keep-registration --trial`. Run [rewall_gate.py](../../research/map3d/rewall_gate.py) with `--candidates <dir> --json <report>`. The gate compares [thin-line coverage](../../research/map3d/wall_recall.py), crossings per 1,000 eligible steps, and clearances at the quarter points and midpoint of published replay opening spans. It requires at least two cached matches, disallows newly blocked probes, and allows up to 0.5 additional crossings per 1,000 steps. Publication copies interior walls onto the existing plan in the same sheet frame. Run the UI suite as a separate check for display rules and props.

Candidates were generated for all 27 maps from the official sheets. Six updates passed the replay and UI checks. The saved wall-contact fixtures for those six contain 480 rounds across builds `9598646`, `9625601`, `9769907`, `9785623`, `9879602`, `9883691`, `9901603`, `9918362`, `9950954`, `10050079` and `10079330`. None of the 219 previously published replay opening spans on those maps had a newly blocked probe.

| Map | Thin-line coverage | Crossings per 1,000 steps | Saved matches |
| --- | ---: | ---: | ---: |
| Border | 62.3% → 72.2% | 0.97 → 1.05 | 8 |
| Clubhouse | 61.3% → 68.4% | 1.95 → 2.33 | 9 |
| Consulate | 92.5% → 96.2% | 1.43 → 1.77 | 6 |
| Kafe | 79.5% → 89.4% | 0.21 → 0.22 | 13 |
| Nighthaven | 79.1% → 80.7% | 0.88 → 1.32 | 11 |
| Villa | 88.2% → 92.8% | 0.87 → 0.90 | 8 |

For Kafe, the full retrace filled the existing gap near sheet pixel (968, 496) on 3F. The update adds seven sheet-reviewed segments to the existing walls. Two are along the VIP west wall at x≈1104 on 1F, with the printed doorway retained between them. Five restore Cigar-side and adjoining partitions on 3F. Using the existing per-floor fit of the RainbowReplays SVG cached on December 14, each added segment's midpoint was within 1.4 sheet pixels of an alternate solid line. A 3F candidate near (1058, 457) was 22 pixels from the nearest alternate solid line and was withheld. The alternate plan draws across the gap near (968, 496), where the existing replay-fitted geometry has priority. The [UI regression](../../ui/scripts/test-replay-activity.mjs) pins the openings and earlier Kitchen Cooking routes. The Kafe percentage measures 341 classified pixels on 2F and 3F. The filter detected no qualifying ink on 1F, so both drawings and explicit wall and doorway probes provided the VIP check. [RainbowReplays Kafe plan](https://rainbowreplays.com/maps/kafe-dostoyevsky/).

Bank and Oregon lost measured coverage. Coastline and Kanal exceeded the crossing tolerance. Lair blocked a published opening probe. Chalet, Fortress and Outback failed existing furniture or scene checks. Stadium Alpha had only one cached match and 12 other maps lacked wall-contact fixtures. The metric can count furniture edges and misses thick walls. Replay tracks constrain some routes but cannot establish empty-space coverage or confirm wall appearance. The first alternate-plan review covered Kafe only. See the [follow-up across thirteen maps](#cross-checking-individual-partitions-2026-12-18).

## Rebuild

```
python research/map3d/build_map3d.py coastline --trial out/map3d/trials/coastline
python research/map3d/build_map3d.py bank kanal lair oregon --no-scan --trial out/map3d/trials/cached
python research/map3d/build_map3d.py --no-scan --keep-registration  # re-extract walls only, keep every registration
python research/map3d/validate_softwalls.py        # coverage / length / crossing report + overlays
python research/map3d/stairs.py --check --json out/map3d/stairs-coverage.json  # all-map stair audit, no writes
python -m unittest test_map3d test_softwalls -v
```

`validate_softwalls.py` reports against a pre-change baseline at
`out/softwalls/baseline_geometry/<slug>.json` (`--baseline` changes it). That directory is under the
ignored `out/` tree and is empty in a fresh checkout, so copy the published artifacts you are replacing
there (one JSON per map) before the rebuild, or point `--baseline` at another copy. Without a baseline
file the script stops for that map. Each artifact's walls are projected with **its own** registration:
a baseline that is an older, unregistered drawing keeps its own metres-per-pixel instead of being drawn
with the new fit's transform.

`--keep-registration` re-runs sheet extraction (walls, breakables, hatches, windows) and reuses the
published `pixelToWorld`, `zLevels`, floor `zBase`/`height`/`zBand`, image corners and footprint. It
asserts the registration object is byte-identical, so a soft-wall correction can be published for every
map without a local replay cache and without moving any geometry. Without that flag the builder needs
tracks; a map with no cached track becomes `unregistered`. Kafe was unregistered in the previous
artifact and a cached five-round match now registers it; re-running `--keep-registration` from an
unregistered Kafe artifact would preserve that unregistered status, so use the full build (or keep the
fitted artifact) when its registration is wanted.

Requirements: `ffmpeg`/`ffprobe` on PATH, and for matches that are not cached yet, `r6d.exe` plus the
replay folder (`--replays`, read-only). `research/map3d/collect_tracks.py` caches decoded positions in
`out/map3d/tracks/<match>.json`. The build also writes pixel-space overlays to
`out/map3d/overlay_<slug>-<sheet>.png`: native samples drawn on the blueprint (cyan = defenders during
preparation, red = attackers, green = defenders after preparation). Use them to check alignment by eye.
The local `preview_<slug>.svg` shows the same in world space: the emitted walls (white = solid,
amber = breakable), hatches, the footprint, and up to 2,500 samples per floor. These previews
are ignored by Git because they contain individual replay samples.

## Files

| File | Role |
|---|---|
| `../../map3d.py` | Runtime: `MAPS`, `load_map`, `pixel_to_world` / `world_to_pixel`, `floor_for_z`, `slug_for_native` |
| `research/map3d/build_map3d.py` | Build: floor bands, registration, metrics, JSON + previews |
| `research/map3d/extract.py` | Sheet → wall boxes, diagonal segments, breakable chains, hatches, footprint |
| `research/map3d/validate_softwalls.py` | Coverage, length-sanity and player-crossing report; overlay PNGs |
| `research/map3d/imaging.py` | Stdlib raster ops (ffmpeg decode, big-integer morphology, run-based components) |
| `research/map3d/collect_tracks.py` | Decodes every local replay through `native_tracks.build_payload`, then caches the positions |
| `research/map3d/stairs.py` | Mines stair flights into `research/map3d/stairs/<slug>.json`; `--check` audits every map without writing (merged by `load_map`) |

## Method

### 1. Sheet extraction (`research/map3d/extract.py`)

Each sheet is decoded to RGB planes with ffmpeg. All mask operations run on 0/1 byte strings: thresholds use
`bytes.translate`, boolean and morphology operations use Python big integers, and components are labelled
from `re` runs. That keeps a sheet at about 1 s with no numpy.

- **Wall ink**: pixels with all three channels at 205 or above. White regions that contain a 13×13
  square are removed (snow, vehicles, signs), so only line-like ink stays. The legend box and a 4 px frame
  are excluded.
- **Breakable walls**: bright hazard yellow (R ≥ 150, G ≥ 120, B ≤ 75) that lies within 3 px of
  near-black, plus a dark-gold/amber gate for pale sheets (R ≥ 60, G ≥ 30, B ≤ 90, R−B ≥ 45,
  G−B ≥ 15, R−G ≥ 3, chroma ≥ 35, max ≤ 252). The dark-gold path deliberately omits the
  dark-adjacency test: on Kafe almost every pixel borders near-black, so that test erased the real
  dashes. Pure red LOS ink fails the green/blue terms. Small marks are linked into dot chains (see
  below); continuous thin strokes go through the bar decomposer. One wall is never emitted twice:
  pieces within 2 px of an already accepted breakable piece are dropped.
- **Hatches**: dark-gold components that are compact two-dimensional blobs (area ≥ 100 px, both
  bounding-box sides 12–60 px, fill 0.40–0.68) are floor traps, not walls. Bright-yellow checkers that
  survive a 15×15 opening are kept as well. Each one is emitted as its bounding box.
- **Footprint**: all substantial ink is closed with r = 16 px, which seals door and window gaps. Holes
  are then filled. Every filled blob of at least 12 % of the largest one's area is kept, which covers
  Kanal's two buildings. `footprint` is the largest part's outline (4 px lattice, Douglas–Peucker);
  `footprintParts` lists every part.
- **Walls**: ink components outside the footprint (dilated by 4 px) are dropped, as are specks under
  40 px² (door-jamb ticks, furniture glints). The rest is split into horizontal and vertical bars
  (1-D opening, length 13 px). Each bar becomes a straight box: consecutive columns or rows with a
  consistent cross-section are grouped. Leftover ink, mostly diagonal walls, becomes PCA segments.
  Walls come out as boxes in sheet space, emitted as `{a, b, thickness}` centre lines after the
  transform. The extractor checks gaps between aligned wall ends and dark stripes enclosed by bright
  ink inside continuous wall strokes. Detected spans are emitted in `windows`. The builder cuts
  those spans out of the rendered walls so the theater can add a sill and lintel around the opening.
- **Rendering cleanup** on Bank, Kanal, Lair and Oregon: cap wall strokes to the nominal sheet width
  (4, 5, 2 and 4 px respectively, about 0.34–0.42 m at the fitted scales). Merge collinear spans
  only if they touch or overlap and discard fragments shorter than about 0.3 m. Footprints still come
  from the original ink. The Kanal basement/roof and Oregon 3F/roof traces use tighter bounds to keep
  repeated exterior artwork out of the geometry. The PNG overlays use the original uncropped sheets.

#### Breakable dot-chain fitter (2026-12-13)

Kafe 2F was the reported failure: the breakable ink is dark gold (median RGB around `(109,69,22)`
and `(146,132,17)`; many dashes reach `(60,40,0)`), so the old bright-hazard gate kept only about
17 % of it and the 3D floor showed amber dots with no wall. The new path:

1. Threshold the gold gates above on the sheet (legend and frame excluded).
2. Remove hatch blobs so checkered floor traps cannot become a wall grid.
3. Take components with area 1–40 px and both sides ≤ 6 px as dots. Link them to an unused neighbour
   within 12 px of the centre (perpendicular tolerance 2.5 px, so the alternating sides of a dashed
   line merge). Try horizontal, vertical and nearby directions and keep the longest chain. A chain
   needs at least 3 dots and 0.6 m (scale from the published `metersPerPixel`).
4. Split on any gap over 12 px and never bridge more than 16 px, so a door is left open. Merge
   collinear chains whose ends are within 14 px. Thickness is the median dot width, clamped to 2–4 px.
5. Emit chains as boxes (axis-aligned) or PCA segments (diagonal). Self-check: every fit is kept only
   if 60 % of its pixels lie inside the footprint dilated by 4 px.

`research/map3d/validate_softwalls.py` reports, per map and floor:

- **gold-ink coverage**: the share of line-like gold/amber ink inside the footprint (dashes and dots,
  excluding hatch blobs; isolated specks need a neighbour within 12 px) that lies within 1.5 px of an
  emitted breakable wall. This is a lower bound on missing walls, not an independent ground truth; the
  mask still contains some floor decoration.
- **length sanity**: emitted breakable metres versus `ink area / median stroke width`. The estimate
  assumes a continuous stroke and undercounts long thin double dashes; see the caveat below.
- **track crossings**: consecutive cached native samples (≤ 0.3 s, ≤ 1.5 m) that cross a breakable or
  solid wall raster, compared with the solid baseline. Cached tracks and z bands are required, so
  unregistered maps report none.

**Before → after coverage** (published geometry, `--keep-registration`):

| Map | Before | After | New breakable m | Length ratio |
|---|---:|---:|---:|---:|
| Coastline | 50.5 % | 61.4 % | 147.9 | 1.53 |
| Bank | 18.7 % | 34.2 % | 208.9 | 0.52 |
| Clubhouse | 5.2 % | 63.4 % | 184.3 | 1.38 |
| Chalet | 26.2 % | 51.6 % | 207.4 | 1.08 |
| Kanal | 0.4 % | 59.6 % | 151.5 | 1.25 |
| Oregon | 19.1 % | 41.6 % | 195.8 | 0.87 |
| Lair | 50.7 % | 69.8 % | 106.7 | 1.37 |
| Consulate | 2.4 % | 52.1 % | 185.7 | 1.27 |
| Nighthaven | 37.5 % | 54.0 % | 183.4 | 1.57 |
| Calypso | 9.7 % | 54.0 % | 115.8 | 0.55 |
| Border | 20.4 % | 61.2 % | 322.6 | 1.47 |
| Close Quarter | 19.5 % | 32.7 % | 199.8 | 0.87 |
| Emerald Plains | 13.6 % | 61.1 % | 166.9 | 1.48 |
| Favela | 7.5 % | 21.9 % | 222.9 | 0.76 |
| Fortress | 5.9 % | 48.5 % | 43.6 | 0.72 |
| Hereford | 5.0 % | 56.7 % | 57.4 | 0.90 |
| House | 14.2 % | 51.3 % | 268.1 | 1.06 |
| **Kafe** | **2.7 %** | **59.0 %** | **163.7** | **1.00** |
| Outback | 11.4 % | 58.1 % | 154.4 | 1.52 |
| Plane | 30.8 % | 81.7 % | 24.1 | 3.13 |
| Skyscraper | 24.4 % | 54.9 % | 315.6 | 1.41 |
| Stadium Alpha | 0.0 % | 73.2 % | 101.4 | 1.18 |
| Stadium Bravo | 24.8 % | 59.5 % | 73.0 | 0.85 |
| Theme Park | 25.3 % | 63.9 % | 406.2 | 1.45 |
| Tower | 32.6 % | 72.1 % | 237.3 | 2.09 |
| Villa | 4.2 % | 56.6 % | 127.2 | 1.50 |
| Yacht | 77.4 % | 93.4 % | 106.3 | 3.40 |

Track crossings (breakable / solid): Chalet 1.5 % / 3.2 %, Kanal 2.4 % / 2.8 %, Oregon 1.4 % / 7.5 % —
breakable crossings stay below the solid-wall baseline. Kafe, previously unregistered, now has z bands
and reports 3.0 % / 2.0 %: a small excess consistent with walls opened during the round. The other
unregistered maps have no z bands, so crossings are not applicable.

Kafe is the one registration change in this pass. It had no published registration, and its cached
2026-12-12 five-round match initially fit at insideRatio 0.9991 and wallHitRatio 0.0113 (0.1851 m/px, one match,
no held-out). The baseline is the previous unregistered artifact, drawn at its own 0.08 m/px scale while
the new artifact uses the fit; projecting each with its own transform leaves the old-style bright-only
breakables at 2.7 % coverage and the new ones at 59.0 %. The 163.7 m total is the same pixel geometry
that reads 70.8 m on the old standalone 0.08 m/px drawing.

Coverage improves on every map, but many remain below 90 %. The denominator includes line-like floor
decoration and hatch edges that are deliberately not emitted, and the fitter is conservative (0.6 m
minimum, footprint check). Kafe's remaining uncovered pieces are small 2–5 px × 9–20 px marks near
hatch edges and room labels; they are not continuous wall runs. Yacht is the best case (93.4 %).

The length ratio exceeds 1.5 on Coastline, Nighthaven, Plane, Tower and Yacht. Those sheets draw
breakables as long, thin double dashes: the area/median-stroke estimate omits the inter-dash gaps and
the second row, so it undercounts the centreline. The new totals are not an inflation of the old
artifact on those maps (Yacht 106.2 → 106.3 m; Tower's new 237.3 m is the total recovered from gold
ink that the old gate missed). Treat the ratio as a guard against metre-thick blobs, not as a
calibrated length measurement.

### 2. Floor bands

Native z is ground-snapped, so floors show up as sharp peaks in the histogram. Peaks holding at least 3 %
of the samples are kept. Peaks within 2 m of a stronger one are merged into it (for example a basement
at −5.2 m and −3.8 m). Band edges sit at the density valleys. A band's level is its strongest raw bin.
Bands map to sheets in elevation order. Which band lands on which sheet (the offset) is searched jointly
with the transform rather than hard-coded. Sheets with no observed band get a level extrapolated at the
observed floor spacing (3.5 m when unknown) and `zBand: null` with a reason.

Some maps use an audited sheet assignment rather than optimizing the offset:

- **Bank:** blueprint numbering is B/1F/2F/Roof = 3/1/2/4. The density valley at 0.7 m incorrectly put
  lobby mezzanine paths on 2F; the revised boundary is 2.0 m.
- **Kanal:** the basement walking peak near −3.2 m is too sparse for the 3% peak filter. Keep it on
  sheet 1, keep the 5.6 m landings with the 2F bridge sheet, and route high traffic (≥9.7 m) to the
  roof. The 1F footprint has two parts. On 3F, 372 of 2,844 preparation samples around 7.4 m still
  fall beyond the traced footprint, concentrated around pixel (1050–1060, 520–530).
- **Lair:** the original four levels are retained; the errors were primarily in XY and stroke width.
- **Calypso Casino:** defenders prepare at z≈35.6 in every Cigar Room / Pool round. That band maps to
  2F. The lower band maps to 1F, and the basement has no confirmed walking peak in the available replay.
- **Nighthaven Labs:** Assembly / Tank preparation confirms the basement band at z≈27.9, and
  Command Center / Servers confirms the 2F band at z≈36.7.
- **Oregon:** the 4.6 m attic split level stays on 2F, whose band ends at 5.6 m. Roof traffic at ≥9 m
  is separate. This replay contains 143 samples in the gap, but no confirmed 3F walking peak; the
  3F tower drawing is shown at an interpolated elevation with a null band. Those samples have no
  sheet assignment.

### 3. Registration (`research/map3d/build_map3d.py`)

Eleven maps now use the [overhead camera fit](#overhead-camera-fit-2026-12-16) instead. This section describes the rest.

The sheets of one map are pixel-aligned, so a single similarity transform per map is fitted:
`pixel = s·R(θ)·diag(1, f)·world + t`. It is reported inverted as `pixelToWorld`. A full affine is
deliberately avoided, because it would absorb error as shear. The objective has four terms:

- **inside**: the fraction of defender samples during preparation (t ≤ 45 s) that fall inside the
  footprint of their band's sheet. Samples on a band with no sheet count as misses.
- **outside**: the fraction of attacker spawn samples (the first 6 s of each attacker track) that fall
  outside the union of footprints. This term is two-sided, so the fit cannot shrink the tracks into a
  corner.
- **coverage**: the mean fraction of each indoor footprint (10 px cells) reached by a sample within
  about one cell. This stops the scale from collapsing.
- **crossings** (refinement only, weight 2): the fraction of consecutive 5 Hz steps on one floor
  (under 0.3 s apart and under 1.5 m) that cross an emitted solid wall. A step through a wall gives a
  much sharper sub-metre signal than a point near one.

The legacy search used on Coastline, Clubhouse and Chalet runs in two stages:

1. A coarse scale and translation grid for each floor offset. The default orientation is mirrored Y
   with 0° rotation; `--search-orientations` tries eight orientations instead. Chalet uses the
   eight-orientation search by default: its zero-rotation rebuild had a 0.0665 wall-hit ratio,
   while the rotation-capable search reproduced 0.0342.
2. The best candidates per offset get a pattern search with crossings included. Under the orientation
   audit the refinement also adjusts rotation.

On Bank, Calypso Casino, Kanal, Lair, Nighthaven Labs and Oregon, the revised scorer uses defender preparation containment plus a
weaker attacker-spawn term, and directly penalizes samples on solid wall strokes. Confirmed early
attacker-spawn samples don't contribute to that wall penalty. The grid retains up to eight diverse
starts around each orientation's seed, then refines those starts and the seed with rotation and a
movement-crossing penalty. This avoids treating the choice of a bounding-box fit as evidence for a
particular scale or translation. The reporting populations below are unchanged.

### Metrics

| Metric | Population |
|---|---|
| `insideRatio` | Defender samples during preparation on non-roof bands. A sample on an unassigned band counts as outside. |
| `wallHitRatio` | Every sample (all players, all times) on a non-roof band that lies inside the footprint, landing on a pixel of the solid wall traces used for registration, before the window cutouts are applied. |
| `heldOutInsideRatio` | Maps with more than one match only. For the revised scorer, derive the bands and run a fresh fit from the training matches only, then score the last match. Legacy builds report the lower of two training refits (initializing from the published orientation/offset/transform, then from a fresh grid). The published transform uses all matches. |
| `details.climbOutsideRatio` | Kafe only: share of candidate attacker rappel samples outside their assigned non-roof footprint, after trimming the lowest and highest 0.5 m of each run. A fit diagnostic, not a fitted-status gate. |

A map is `fitted` when `insideRatio ≥ 0.90`, `wallHitRatio ≤ 0.05`, and `heldOutInsideRatio ≥ 0.85`
when available. Otherwise it is `approximate`, with a caveat. A map with no local replay is
`unregistered`: it is drawn standalone at 0.08 m/px with
x to the right, y up and the origin at the sheet's top-left corner, and the UI must not overlay tracks
on it.

## Results

Earlier fits, kept for context. Current numbers are in the [overhead camera fit](#overhead-camera-fit-2026-12-16).

Before values are from the registered JSON at the start of this analysis. The three previously
fitted artifacts were retained as published. An em dash means there was only one local match.

| Map | Inside before → after | Wall hits before → after | Held-out inside before → after | Now | JSON bytes |
|---|---:|---:|---:|---|---:|
| Bank | 0.9034 → 0.9939 | 0.1134 → 0.0336 | — | fitted | 25,766 |
| Kanal | 0.7513 → 0.9414 | 0.0721 → 0.0302 | — | fitted | 15,466 |
| Lair | 0.8736 → 1.0000 | 0.1820 → 0.0454 | 0.6660 → 1.0000 | fitted | 29,938 |
| Oregon | 0.7085 → 0.9897 | 0.1641 → 0.0427 | — | fitted | 19,979 |
| Coastline | 0.9977 → 0.9977 | 0.0251 → 0.0251 | 0.9962 → 0.9962 | fitted | 15,231 |
| Clubhouse | 0.9669 → 0.9669 | 0.0327 → 0.0327 | 0.9735 → 0.9735 | fitted | 28,677 |
| Chalet | 0.9382 → 0.9382 | 0.0342 → 0.0342 | — | fitted | 21,173 |

Villa (2026-12-12) is **fitted** after a re-fit on all four rounds of the same match: inside 0.9991, wall hits 0.0426, bands B 2.18–8.3 m, 1F 8.3–12.1 m, 2F 12.1–25.57 m (roof samples too few for their own band), one match and no hold-out. The first fit used only round 1 of one match on build `Y11S4_Alpha05` (map id `Map(409325881472)`, identified from the Villa-only site "Aviator Room") gave inside 0.9695 and wall hits 0.0639 with bands 1F 5.08–11.3 m, 2F 11.3–16.5 m and Roof 16.5–19.01 m (no basement samples), and nothing to hold out. A re-fit runs automatically on the second Villa match.

Outback now has a [fitted three-band registration and five stair flights](REPLAY_SCENES.md). The initial fit (2026-12-12) was **approximate**: two rounds of one match on build `Y11S4_Alpha05` (map id `Map(441825219764)`, named by the recording player; its bomb-site names agree) gave inside 0.9534 and wall hits 0.1177, with a single 1F band 31.9–38.09 m and no 2F or roof band, and nothing to hold out. The Dec 14 refit supersedes that assignment.

Stadium Alpha (2026-12-12) is **approximate**: one Quick Match on build `Y11S4_Alpha05` (map id `Map(447445273533)`, named by the recording player; Quick Match names no bomb site) gave inside 0.9255 and wall hits 0.0683 with floor bands 1F 30.21–35.30 m and 2F 35.30–62.51 m, and nothing to hold out. It misses the fitted thresholds, so treat its floor placement as a guide; a second Stadium Alpha match would allow a held-out check.

Keeping the new transforms and floor bands but restoring the raw wall widths gave wall-hit ratios
of 0.0732 (Bank), 0.0305 (Kanal), 0.0949 (Lair) and 0.0759 (Oregon). Thus Kanal's improvement is
primarily registration; the other three also rely on rendering thinner wall strokes. This metric
measures alignment to the emitted stylized walls, not error against the game collision mesh.

## 2026-12-10 — Display surfaces and Clubhouse east stairs

On build `10050079` the indexed Clubhouse engagement 2356 places StonedLadd on 1F at about −0.50 m and J4zzyUkulele on 2F at 3.54 m. Their reference slabs are at 0.5 m and 4.3 m. In Coastline engagement 1957 both fighters stay at 6.4 m in the 2F band. Coastline 2058 puts noSleep_rb6 at about 2.28 m during the lead-in, below the fitted 1F slab at 3.1 m. The display raises the feet to 2.5 cm above the reference surface when they land inside its footprint and at most 1.25 m below it. Floor assignments, sampled tracks and measurement coordinates use the recorded heights.

The Clubhouse east stair profile follows the 1F and 2F blueprint sheets, from approximately (1175, 420) to (1175, 351) in the 1600 × 900 plan. StonedLadd's saved Round 7 track rises from about 0.31 m to 3.04 m near that run between 86.4 and 87.4 s. The 3D reference adds a schematic flight and a slab opening. The trace supports the stair location and direction. Step count, height, collision and visibility remain unverified in game.

## 2026-12-11 — Coastline 2F west balcony

In build `10050079`, the saved Coastline Round 2 engagement 1957 has 60 positioned WamaiAssSweat samples at 6.4 m. At the anchor the recorded XY is (20.125, 54.977), around pixel (473, 342) on the registered 1600 × 900 plans. The user's balcony identification agrees with the roof sheet, which shows the exterior deck there. The 1F and 2F sheets show the same underlying rooms at that location. The 2F extractor turned their outlines into full-height walls, window frames and breakable partitions around the fighter.

In the shared 3D map, the west 2F patch uses the roof sheet for the deck surface. It removes the underlying room outlines in that patch and traces low exterior rails. The neighboring interior wall and the rest of the 2F reference use the original sheet. Both actors retain their recorded tracks and 2F assignment. The rails and deck boundaries are schematic, with the location checked against this saved engagement and the supplied balcony identification.

## 2026-12-13 — Kafe rappel alignment

In the saved five-round Kafe match `c25e0ad46ef73e60` (build `10050079`), the player reported
`snoopy4853` rappelling outside during the R4 countdown from 2:38 to 2:09 (about 67–96 s
elapsed). In that window, 63 cached samples hold native x within 0.05 m of `-25.10` in the 2F
or 3F elevation bands. A point-in-polygon check against each emitted footprint places all 63
inside on the previous fitted map and all 63 outside on the rebuild (20 on 2F, 43 on 3F). This
checks the west-facade portions of the reported window; it does not establish a continuous rappel interval.

`python research/map3d/build_map3d.py kafe --no-scan` refits 19,187 samples from the five rounds.
It keeps cached rounds separate even when their round labels are null, and adds a secondary score
for possible attacker rappels: one horizontal coordinate held to within 0.05 m, at least 1.5 s
and 1.5 m of vertical range, no sample gap above 0.5 s, and at least as much vertical travel as
along-wall travel. It trims the ledge ends before scoring. The scale changed from `0.1851` to
`0.1674 m/px`; defender prep containment changed from `0.9991` to `0.9919`, and solid-wall hits
from `0.0113` to `0.0199`. Both still pass the existing fit thresholds. The new transform places
287 of 290 trimmed climb candidates outside; floor assignments and wall counts are unchanged
relative to the previous fitted map.

Early fits that pooled null-labelled rounds reported 19/19 (both axes held) and 72/72 (one held
axis) outside, but mixed samples from different rounds. A probe of the loose heuristic against 11
maps' previous transforms also found candidate samples entirely inside on Lair and Nighthaven.
An indoor ladder can match the detector, so the fit signal stays Kafe-only. There is no held-out
Kafe match or independently labelled footage. The replay does not establish rope pose, collision
geometry, or alignment accuracy elsewhere on the map.

## 2026-12-13 — Stair flights mined from saved climbs

**Report.** In the saved Chalet match `2026-12-12_20-09-36` (build `10050079`), Round 6, joecho4a (Defense, Kapkan) appeared to be rappelling at 158.4 s. The 5 Hz track shows a stair climb between B (fitted slab −3.7 m) and 1F (0.1 m): from (−3.90, −23.72, −3.02) at 153.2 s to (−0.44, −26.02, −1.03) at 156.2 s, a pause, and a step back to (−1.79, −25.41, −1.96) at 161.0 s. Near 158.4 s he is at z ≈ −1.16 m, about 2.5 m above B and 1.26 m below the 1F slab. That is just outside the 1.25 m display lift, and Chalet had no stair geometry. The body was drawn in mid-air beside the south wall. The separate [rappel heuristic](RAPPEL.md#chalet-stair-control-2026-12-13) now checks for stair support before suggesting a rappel.

**Method.** `research/map3d/stairs.py` reads every cached track (`out/map3d/tracks`, 5 Hz) for a fitted map. It splits a track at gaps over 0.5 s, steps over 2 m or height jumps over 0.45 m. A one-second window is stair-like when the height changes monotonically, horizontal travel is at least 0.5 m, and |dz| / path is between 0.3 and 1.3. Rappels, ladders and hatch drops are near-vertical. Floors and gentle ramps are near-flat. Each stair-like step between two adjacent floor levels paints a ±0.55 m corridor into 0.25 m cells, and each cell keeps its median height. Connected cells of one floor pair form a flight if they rise at least 0.6 m and cover at least six cells. A pair must be adjacent storeys (`to == from + 1`): a climb may never be labelled 2F→Roof across an unbanded 3F. A flight is kept if at least half its cells lie inside the two floor footprints, or if its median distance to a blueprint wall is at most 1.5 m. Open outdoor slopes are snow and terrain, so they are dropped. Each flight records its climbs, players, rounds and matches; a climb's identity is the source cache filename plus the round ordinal plus the player, because cached rounds carry no decoded round number. Flights with a single climb are marked `single-climb`. Each flight also stores its two floor names, and `load_map` drops a flight whose names no longer match its floor indices, for example after a refit.

**Coverage (2026-12-13 corrected audit).** 27 maps are registered in `map3d.MAPS`. Twelve are supported by a fitted registration, cached 5 Hz tracks and a sidecar: Bank 20 flights/66 climbs, Calypso 5/19, Chalet 13/117, Clubhouse 46/368, Coastline 26/142, Consulate 19/40, Kafe 15/39, Lair 25/56, Nighthaven 7/32, Oregon 15/95, Villa 12/31, and Kanal 35/109. Eleven sidecars match the current cache. **Kanal is stale and deliberately not regenerated:** after the provided Kanal refit its sidecar still has 35 flights/109 climbs while the current cache mines 30 flights/117 climbs, so the next Kanal stair remine is pending review rather than claimed current. Kafe 15/39, Villa 12/31 and Oregon 15/95 were regenerated from their existing cached matches. Oregon's previous 23/86 included seven `2→4` fragments; the adjacent-band rule rejects those 18 climbs, so its published total is 15 flights/95 climbs.

At the time of this audit, fifteen maps were blocked. The [Outback follow-up](REPLAY_SCENES.md) leaves fourteen. At that time, 13 maps lacked fitted geometry and had `unregistered` status. Outback had just one approximate elevation band and Stadium Alpha had two approximate bands without cached tracks. That cache pass yielded 233 flights and 1,122 climbs.

Command and audit behavior:

```powershell
python research/map3d/stairs.py --check --json out/map3d/stairs-coverage.json
python research/map3d/stairs.py --check --strict        # also fails stale supported sidecars
python research/map3d/stairs.py kafe villa oregon      # regenerate selected maps
```

`--check` never writes or removes a sidecar. The report lists every map with a `current`, `missing`, `stale` or `blocked` class and reason, validates the schema, cell scale, floor names, finite cells and numeric evidence that the runtime loader needs, reports how many flights the runtime would load, and compares the raw sidecar with the current mine (flights, climbs, cells and per-floor-pair summaries). Evidence is part of the comparison, so an unchanged cell set with stale counts is still stale. It fails by default on a missing supported sidecar. `--strict` also fails stale supported sidecars, so this checkout returns 1 only for Kanal. `--cache DIR` selects another cached-track directory and `--geometry PATH` mines an exact geometry file. A normal development map publish stages stairs in its build temp directory, mines the geometry it just published, validates the schema and flights, and only then replaces the sidecar atomically; an empty mine or any exception leaves the old sidecar and the published geometry intact. Running `research/map3d/build_map3d.py` directly is the build-time path and does not re-mine stairs; after a direct refit, re-run `stairs.py` for that slug (or publish through the auto-builder). `map3d.load_stairs` resolves the sidecar beside whichever geometry `map_path` selected, so a local writable geometry and its stairs stay together.

**Checks.**
- The Chalet B→1F flight covers joecho4a's climb, and 13 climbs support it. Blueprint overlays of Chalet B/1F/2F, Clubhouse 1F/2F and Oregon 1F place the flights in stairwells. Before the footprint/wall filter, Chalet also had eight outdoor terrain blobs 3–27 m from any wall. The filter removed them and kept the garage stair, whose median distance to a wall is 0.9 m.
- The Clubhouse east stair, previously traced by hand at sheet (1175, 420)→(1175, 351), is rediscovered as a 1F→2F flight with 26 climbs, and its treads rise toward 2F. The hand trace was removed.
- The point Clubhouse 2356 used for StonedLadd (−0.50 m) lies on the top tread of a B→1F flight with 23 climbs, so the display now rests the feet on that tread. Before, they were lifted 1 m onto the fitted 1F slab.
- In a browser (Recap, Chalet R6 at 2:38 elapsed, floor B), joecho4a stands on stepped treads in the south-west corner of the basement room.
- Oregon's former `2F→Roof` (`from` 2, `to` 4) fragments spanned an unbanded 3F. The adjacent-storey rule rejects them; the published sidecar is 15 flights/95 climbs and contains no flight across a skipped floor. A climb whose z lies wholly inside 2F (for example 4.05–4.81 m) is no longer mislabelled as a 2F→Roof stair.

**Rendering update (2026-12-18).** A short jump near the upper slab used to create columns extending down an entire storey. Two short climbs at opposite heights could also share one XY cluster. The vector plan and 3D model now require measured tread heights at two thirds of the expected step levels, with no gap greater than a quarter of the storey including either end. Only qualifying flights can cut upper slabs. Display blocks extend down at most one rise (about 0.2 m). Incoming flights show the high treads at the landing. Outback keeps its obstruction trimming.

The [geometry tests](../../ui/scripts/test-map-details.mjs) exercised all 340 clusters on 15 saved sidecars, including 40,567 positive-height cells. 93 clusters qualified to draw, including six each on Kafe and Clubhouse. The sidecars and support lookups for all 340 remain available to foot placement and rappel checks. The feet rest on the tread when the recorded height is within 0.4 m above or 1.25 m below it. A genuine partial flight can lose its visible steps while still supporting a figure. Check both landings against footage before adjusting the thresholds. The [Nighthaven Lab stair](map-detail/nighthaven.md#lab-stair-display-review-2026-12-14) uses its refitted coordinates since December 16.

**What this does not establish.** The cells show where saved players climbed. They are not a survey of the stair. Width is the painted corridor, so outlines are blocky, and the step count is schematic. Stairs nobody climbed in a saved replay are missing. A narrow, steep outdoor stair near a wall cannot be told apart from terrain near a wall. Nothing was checked against independent footage.

Before promoting a registration refit, re-mine any stair sidecar against the candidate geometry and
check the treads and openings. The cells are in world coordinates, and the runtime's floor-name
check cannot detect a horizontal registration shift when the names stay the same.

## Alignment audit (2026-12-13)

`audit_alignment.py` tests a published artifact or trial against cached native tracks. It reports
proper solid-wall centerline crossings per 1,000 same-floor player steps (gap at most 0.5 s,
horizontal motion at least 2 cm), defender prep containment through 45 s, attacker spawn outside,
and coverage of registered elevation bands. It flags any match above 25 crossings/1,000, an unseen
match above both 15 and 1.5× the fitted-match mean, prep inside below 0.90, over 5% unbanded,
or registration status other than `fitted`. A step counts once; polygon-only audits are provisional.
These are schematic checks against stylized plans, not measurements of the game's collision geometry.

```powershell
python research/map3d/audit_alignment.py --decode --cache out/map3d/audit-tracks
python research/map3d/build_map3d.py villa --no-scan --cache out/map3d/audit-tracks --seed-published --trial out/map3d/trials/villa
python research/map3d/audit_alignment.py --decode --cache out/map3d/audit-tracks --slug villa --baseline-dir research/map3d --geometry-dir out/map3d/trials/villa --out out/map3d/audit-villa
```

Use the same `--replays` and `--parser` for both audit calls when the defaults do not match the
corpus. `--decode` checks per-file replay SHA-256, parser SHA-256 and the native extractor version
and records each round outcome; readable siblings of failed rounds still count. Cache-only history
is not current coverage. The builder CLI requires `--trial` to refit a published registration.
Trial comparisons need comparable inputs, sheet masks, measured coverage and no meaningful
regressions; multi-match comparisons also need equivalent fit-input provenance and a named
training-only holdout (`--hold-out NAME`, prep inside at least 0.85). Holdout fitting learns its
transform and bands on training rows only, even when the all-data trial uses a published seed.
The development import auto-builder never publishes; see [saved candidates](#saved-re-fit-candidates).

**Saved-match evidence.** On the audit worktree, `r6d-fixed.exe` and `native_tracks/17` yielded
99 positioned rounds from 108 `.rec` files across 30 folders; the Dec 12 standard replays were
build `10050079` (`Y11S4_Alpha05`). Seven Lair Custom rounds failed the extended countdown guard,
one Lair round had no positions, and one match's sole replay hit a parser `PlayerStats` panic,
leaving its map unknown. Seven historical caches lacked source replays. On the refreshed Chalet
match, the published artifact yielded 12.42 crossings/1,000 and 0.9057 prep containment with sheets
(0.8934 with provisional polygons). This does not resolve the balcony-nook discrepancy. Nighthaven
Labs (28.95), unseen Oregon (33.87), and Stadium Alpha (38.52) exceeded the crossing gate.

**Trial disposition.** The Lair candidate reproduced 1.0 training-only prep containment and lowered
crossings on the two measured full matches (22.21 to 15.92 and 27.39 to 15.12), but its wall alignment
regressed against an existing stair flight. A Villa follow-up worsened its baseline from 27.28 to
27.32 crossings/1,000. The fresh Outback trial reduced crossings from 773 to 321 over the same
18,273 eligible steps and raised overall band coverage from 68.95% to 100% on one match; it remained
`approximate`. On `main`, the Outback comparison reproduced 18.38 crossings/1,000 for the trial,
but rejected it because fit provenance and current replay coverage could not be verified from the
available cache. The full audit against `main` timed out. All three published artifacts were retained.
The separate `local/test-build` experimental fits remain in Git; they regress expected Kafe, Kanal
and Oregon fit metrics, and changing Kanal or Oregon requires rechecking the stair sidecars.

## Overhead camera fit (2026-12-16)

Eleven maps are now placed by [`plan_camera.py`](../../research/map3d/plan_camera.py) instead of the registration in
section 3: Bank, Border, Chalet, Clubhouse, Consulate, Fortress, Kafe, Kanal, Lair, Oregon and Villa. The other maps
keep their earlier plan.

### What was found

1. **Game walls are parallel to the axes.** When players slide along a wall, their direction peaks at exactly 0° and 90°.
   A plan is therefore never rotated.
2. **The sheets are photographs from above, not flat drawings.** Fitting each floor by itself gave a scale that shrinks
   with floor height on 10 of 11 maps (0.4 to 0.9% per metre on most). A free search for the centre came back to the middle
   of the image, about (800, 450), on Kafe, Villa, Lair, Chalet and Consulate. One transform for all floors could not
   fit both the basement and the top floor.

So each map has one camera and each floor its own transform:

```
m(z) = m0 · (1 − slope · (z − z0))      metres per sheet pixel at floor height z
world = (X + m · (u − 800),  Y − m · (v − 450))
```

Clubhouse, Oregon and Bank needed a camera axis away from the image centre (`--free-centre`), which also held on the
matches left out.

### Method

| Step | Command | What it does |
|---|---|---|
| Contacts | `wall_contacts.py collect --replays <folder>` | Finds runs where a player slides along a wall, and 5 Hz tracks |
| Fit | `plan_camera.py fit <slug> [--global-search] [--free-centre] [--seed M X Y] [--keep-doors]` | Minimises solid-wall crossings; rewards walls 0.46 m from slide lines, prep positions indoors, and a plan no larger than play supports |
| Place | `plan_camera.py apply <slug>` | Moves walls, windows, hatches and outlines; makes walls within 4° of an axis straight |
| Open | `passages.py <slug> --geometry <file> [--base <plan>]` | Opens a solid wall where at least 3 matches and 6 player-rounds walk clearly through, or a printed door slot one player walked through; drops strokes in the legend and roof terrain |

- The size term matters: a plan drawn far too large also has few crossings, because everyone fits in one room.
- Traced thickness is capped at 0.45 m. One pen stroke on Fortress's zoomed-out sheet covered up to 5.4 m. Indoor samples
  standing inside a drawn wall fell from 2.5% to 0.5% there.
- `extract.py` now closes rooms behind windows up to 1.6 m wide. This fixed holes in the Chalet 2F floor.

### Results

Crossings per 1,000 steps on matches the fit did not use. Matches were split in two groups, fitted on one and scored on
the other, both ways. Lower is better; the audit flags 25.

| Map | Matches | Before | Placed | Placed and opened |
|---|---:|---:|---:|---:|
| Bank | 6 | 27.9 / 26.2 | 15.9 / 14.9 | 4.6 / 3.1 |
| Border | 8 | unregistered | 8.4 / 12.8 | 1.2 / 8.4 |
| Chalet | 17 | 13.3 / 12.8 | 6.6 / 6.4 | 1.2 / 3.6 |
| Clubhouse | 9 | 16.8 / 16.3 | 4.5 / 8.4 | 1.8 / 3.3 |
| Consulate | 5 | 10.6 / 9.7 | 4.1 / 3.9 | 2.4 / 2.7 |
| Fortress | 8 | unregistered | 22.2 / 22.4 | 2.0 / 2.6 |
| Kafe | 12 | 10.1 / 11.2 | 0.5 / 1.5 | 0.1 / 1.5 |
| Lair | 12 | 24.7 / 30.7 | 8.9 / 11.0 | 0.7 / 9.3 |
| Oregon | 5 | 33.2 / 27.9 | 16.9 / 9.0 | 16.9 / 7.8 |
| Villa | 7 | 29.6 / 33.1 | 11.1 / 10.9 | 1.1 / 6.7 |

- Kanal has one match. Holding out rounds gave 2.6 and 8.7 placed, then 1.2 and 1.1 after tidying.
- The weaker number is often the side trained on few matches; Lair's 9.3 comes from a fit on one match.
- Defenders' prep positions are indoors at least 97.5% of the time on held-out matches, and at least 99% on most maps.
- The unchanged [alignment audit](#alignment-audit-2026-12-13) over every collected match passes all eleven maps at 0.2 to
  3.4. It was rerun on the final files, and no crossing figure moved after thickness was capped and roof terrain dropped. It flagged the earlier Bank, Kafe, Lair, Oregon and Villa plans. These published fits use those matches, so the
  table above is the fair test.
- Archived matches whose replays are gone were in the earlier fits and not in these. They still improved: Chalet 10.9 to 0.6,
  Clubhouse 15.2 to 2.1, Kanal 13.5 to 1.5, Lair 22.0 and 27.9 to 1.2 and 0.6, Bank 24.1 to 2.4, Consulate 7.4 to 1.4,
  Oregon 30.3 to 12.1.

### Is the scale right

Two checks that the results table does not cover:

- **Change the scale and refit the position.** Crossings rise on both sides of the fitted value.

| Scale | Bank | Border | Fortress | Lair |
|---|---:|---:|---:|---:|
| 5% smaller | 23.1 | 8.7 | 8.9 | 19.0 |
| As fitted | 13.7 | 1.3 | 1.1 | 10.4 |
| 5% larger | 20.9 | 12.3 | 6.8 | 21.3 |

Bank and Lair used the plan before openings, Border and Fortress the published one.

- **Printed hatches.** No fit used them. Their median size is 1.9 to 2.35 m on nine maps, and Border moved from 2.76 to
  2.11 m. Lair reads 2.71 m; see [known issues](../KNOWN_ISSUES.md#some-hatch-symbols-measure-larger-than-others).

### What was published

Geometry, fit, and both audits for each map are in `research/map3d/candidates/<slug>/20261216T185307-*`. Border and Fortress
also gained mined stairs (3 and 9 flights, at least 20 climbs each). Five maps were
[held back](../KNOWN_ISSUES.md#some-maps-were-not-improved-by-the-new-placement-2026-12-16). `map_autobuild.py` skips maps
placed this way, and `build_map3d.py` refuses to re-trace them in place.

This shows that the plans agree with where players walk. It does not show exact wall positions, window heights or what a
player could see. Nothing was compared with footage.

### Second pass: roofs, printed doors and two more maps (2026-12-16, evening)

Two of the maps held back above are now placed, and seven of the eleven were placed again from their original tracing.
Sources: every collected match of build `9625601` to `10079330`, including the Kafe and Nighthaven matches played that
evening (6 and 5 rounds).

**Starting point read by eye.** On Nighthaven, Outback and Coastline every wide search drifted to an oversized plan. The
walked area of one floor was drawn beside the sheet and a room matched by hand: the Nighthaven stair hall is 143 px on the
2F sheet and 20.7 m walked, so about 0.145 m/px instead of the published 0.190. `plan_camera.py fit <slug> --seed M_PER_PX X Y`
starts the local search there.

**Roofs get their own level.** Where the roof sheet had no height band, the top storey's band ran up through the roof, and
players running on the roof counted as walking through the walls below: Nighthaven 2F had whole walls opened, 8 to 16 m
long. `split_roof` now ends the top storey 3.2 m above its floor when at least 200 samples lie higher, at the roof's most
common height (Nighthaven 41.3 m, Villa 20.1 m, Border 9.6 m); a pitched roof with no single height keeps its estimate
(Chalet). This changed Nighthaven, Chalet, Villa and Border.

**Printed doors.** Outback, Oregon, Bank and Nighthaven print some doors as a thin dark slot inside the white wall, which
the tracer closes (26, 32, 27 and 9 slots). `passages.door_slots` finds a slot by white wall on both sides of a dark
centre, 0.8 to 3.2 m long. One clear pass of any match opens exactly that slot, because the print and the replay agree
independently; other openings still need 3 matches and 6 player-rounds. Fits now cut the printed doors before scoring,
except Outback (`--keep-doors`), whose held-out numbers were worse with the cut (12.5 against 8.3 on one half).

**Results.** Crossings per 1,000 steps on the matches left out, after placing and opening, compared with the published plan
before this pass. Each map is split both ways.

| Map | Matches | Published plan | New, placed | New, placed and opened |
|---|---:|---:|---:|---:|
| Nighthaven | 11 | 21.9 / 22.1 | 11.6 / 14.6 | **0.8 / 7.0** |
| Coastline (not published) | 4 | 4.9 / 4.3 | 4.9 / 6.1 | 3.3 / 5.1 |
| Outback | 5 | 18.8 / 17.3 | 16.3 / 16.1 | 11.6 / 8.3 |
| Oregon | 5 | 16.9 / 7.8 | 11.4 / 9.4 | **3.3 / 2.3** |
| Bank | 6 | 4.6 / 3.1 | 15.8 / 15.6 | 2.8 / 3.2 |
| Chalet | 17 | 1.2 / 3.6 | 6.0 / 4.8 | 0.9 / 1.9 |
| Villa | 7 | 1.1 / 6.7 | 10.4 / 10.1 | 1.4 / 5.8 |
| Lair | 12 | 0.7 / 9.3 | 8.8 / 10.9 | 0.5 / 5.6 |
| Border | 8 | 1.2 / 8.4 | 8.9 / 12.5 | 1.5 / 8.1 |
| Kafe | 13 | 0.1 / 1.5 | 0.3 / 0.6 | 0.1 / 0.5 |

For the first three maps the published column is the plan before the overhead camera; for the rest it is the
afternoon's opened plan. Rule: publish when crossings on all matches fall and no held-out half gets worse by more than
about 0.5 per 1,000. Nine maps passed. Villa (1.1 to 1.4), Border (1.2 to 1.5) and Bank (3.1 to 3.2) got slightly worse
on one half and better on the other. Coastline failed: crossings on all matches rose from 4.7 to 5.7 and one half from
4.3 to 5.1, even though its overlay looks better (below), so it keeps its earlier plan. Clubhouse (8.4 to 12.2 placed) and
Consulate (3.9 to 5.9) failed on one half, and Fortress and Kanal barely moved; all four keep the afternoon plan.

**Checks that no fit used.**

- **Matches played after the fit.** Kafe's evening match crossed 0.04 times per 1,000 steps on the afternoon plan (other
  matches 0.21; the plan before the camera fit about 11). The new Kafe plan includes that match, so it has no unseen-match
  test. Two matches played after this pass: Villa (5 rounds) 1.02 on the new plan, slightly worse than the 0.83 of the
  afternoon plan it replaces (31.3 before the camera fit); Consulate (4 rounds) 2.67 on its unchanged plan, against 7.07
  before.
- **Second source.** RainbowReplays draws Nighthaven at 0.139 m/px; the new fit gives 0.136 at 1F, against 0.190 before
  ([room labels](ROOM_LABELS.md#what-it-says-about-our-walls)). Outback 0.100 against 0.1017. The Coastline candidate
  (0.0784) is further from the source's 0.0811 than its published plan (0.0799).
- **Printed hatch size.** The earlier Nighthaven median of 2.76 m scales to about 1.98 m at the new scale, inside the 1.9 to
  2.35 m of the other maps.
- **The reported Lab stair.** On 2026-12-14 the player marked the Nighthaven Lab stair as drawn east of the printed L, and
  the display moved it 24 px by hand. With the new scale the saved climbs land on the printed L, so that override was
  removed ([review](map-detail/nighthaven.md#lab-stair-display-review-2026-12-14)).
- **Overlays.** Player paths drawn on the sheets pass through the printed doorways and around the printed tables on
  Nighthaven 2F and the Coastline 2F candidate; on the published Coastline plan they cut the 2F hatches and door frames by
  up to about 0.8 m. This is why the Coastline candidate is worth another look with more matches.

Three display patches keyed to old wall endpoints were updated: the Nighthaven 1F R3 guides now match what is left of those two walls, the Outback 2F exterior guard is two low rails either side of its printed door, and the Outback 2F backing stroke is opened by the data itself.

Stairs were mined again for the nine maps, and for Villa and Consulate once their evening matches were cached. Candidates,
Coastline's included, are in `research/map3d/candidates/<slug>/20261216T2047*` to `T2053*`. Coastline, Stadium Alpha (one
match) and Calypso (no match) are still not placed by camera. Nothing was compared with footage.

## Kanal floor names (2026-12-17)

Build `10050079`, one saved match (`Match-2026-12-12_21-13-50-72232`, five rounds), plus a third-party drawing. **Observed on a saved match; no footage.**

**Method.** [`floor_names_probe.py`](../../research/map3d/floor_names_probe.py) parses each round with `r6d.exe`, builds the 5 Hz native tracks and takes every recorded defender sample inside the 45 s preparation (added still and held rows are excluded through `native_tracks.recorded_rows`; an unreadable file or extractor failure is reported and skipped per file). It prints the header site and the most common 0.5 m height. The site text names a floor in the game's own words, so it does not depend on our sheet order.

| Round | Header site | Defender prep samples | Median z | Mode (0.5 m bins) | Published band before |
|---:|---|---:|---:|---|---|
| 1 | 2F Server Room, 2F Radar Room | 785 | 7.4 m | 7.5 m (742) | 3F |
| 2 | 2F Server Room, 2F Radar Room | 689 | 7.4 m | 7.5 m (439) | 3F |
| 3 | B1 Kayaks, B1 Supply Room | 816 | 0.6 m | 0.5 m (728) | 1F |
| 4 | 2F Server Room, 2F Radar Room | 502 | 7.4 m | 7.5 m (435) | 3F |
| 5 | B1 Kayaks, B1 Supply Room | 751 | 0.6 m | 0.5 m (518) | 1F |

A round whose site is on the game's 2F therefore stood on our **3F** (sheet 4), and one on the game's B1 stood on our **1F** (sheet 2). This agrees with the wall comparison in [Room names](ROOM_LABELS.md#what-it-says-about-our-walls): RainbowReplays' Basement, 1F and 2F drawings match our sheets 2, 3 and 4 (wall match 0.70, 0.71, 0.56), and its site names carry the same B1, 1F and 2F prefixes. The old names put the round's site chip on the wrong floor: the app opened a "2F Server Room" round on our 2F, one level too low.

**Change.** `map3d.MAPS["kanal"]` and the published `kanal.json` and `stairs/kanal.json` now name sheets 2, 3 and 4 **B1, 1F and 2F** (sheet 5 stays Roof). The bands, walls, matrices and every stair cell are untouched, and the stair sidecar kept its 35 flights. The registration object's name-keyed held-out floors follow the new names (`B`, `B1`, `1F`, `2F`, `Roof`) and records `referenceSheet: 2`; a future `plan_camera.py` refit now preserves that explicit reference sheet instead of selecting a floor by the name `1F`, and `validate_softwalls.py` includes `B1` in its overlays. The UI sheet table and the detail data (`floors.ts`, `rooms.ts`, `furnished.ts`) were renamed by sheet number, not by find-and-replace on names. Room labels and bomb spots are keyed by sheet, so they did not move. The tracked sheet-review crossing keys (`research/map3d/review/crossings.json`, consumed by `sheet_review.py` by floor name) follow the new names so saved lanes still match, and the generated inputs stamp in `sheetReviewData.ts` was refreshed. The [Kanal detail assignments](map-detail/kanal.md) inspection rows were updated to the new names; their historical stair table keeps the old ones. Tests: `test_map3d.KanalFloorNameTests`, a Kanal case in the audited-elevation test, Kanal site chips in `test-review-ux.mjs`, and `test_detail_packets` reads the updated task rows. A rerun of the probe on 2026-12-17 with recorded rows only gave the rows above.

**Sheet 1.** The near-empty L-shaped sheet keeps the name **B**, which is provisional: it matches no game site and no RainbowReplays floor. Its band (-3.73 to -1.6 m) holds 393 of 51,882 samples (0.8%) across the two saved Kanal matches, clustered at -3 to -2 m. What those samples are, and whether the sheet is a floor, is not established.

**Limits.** One match, one build and five rounds, so one B1 and one 2F site. The 1F site was not played. The saved prep heights are medians of the app's own track extraction, and the band edges come from the 2026-12-16 camera fit. Old Aim indexes and coaching caches store z and booleans, not names (not re-checked in a browser); the saved candidate under `research/map3d/candidates/kanal/` keeps the old names. [Stadium](../KNOWN_ISSUES.md#stadium-floor-names-and-stacking-look-wrong) is a different case and stays open: its only local Alpha match has no decoded site on four readable rounds, so the probe cannot name its floors.

Reproduce (read-only, needs the local replay folder and `r6d.exe`): `python research/map3d/floor_names_probe.py Match-2026-12-12_21-13-50-72232 --parser r6d.exe`.

## Auto-built re-fits held back (2026-12-15)

Importing saved matches in a source checkout let `map_autobuild.py` overwrite the tracked Border,
Chalet and Villa artifacts and their stair sidecars. `audit_alignment.py --decode` compared them with
the published files on the local replays (30 folders, 134 files; four files failed to parse or extract).
All three comparisons returned FAIL, so none was committed.

| Map | Matches audited | Mean crossings/1,000, published to re-fit | Result |
|---|---:|---|---|
| Chalet | 4 | 13.30 to 8.84 | Better on crossings, but prep containment is 0.8796 (gate 0.90) on the one match outside the fit; fit provenance is unverified |
| Villa | 2 | 29.89 to 30.95 | Worse, and over the 25 gate |
| Border | 1 | no baseline to 24.22 | Single-match fit with no holdout |

With the re-fits in place, two UI tests and three Python tests fail: the Chalet rappel check, the Border
scale check, and the pinned Chalet metrics, Villa flight count and Border status. A clean export of
`main` passed all 367 UI tests and `test_map3d` (32 tests, two skipped). Chalet is the candidate worth
a provenance-checked trial. This compares schematic plans and does not verify in-game geometry.

The published files were restored on 2026-12-16. The re-fits and their audits are kept as candidates.

## Saved re-fit candidates

Since 2026-12-16, `map_autobuild.py` only saves. Each build goes into a new folder,
`research/map3d/candidates/<slug>/<time>-<hash>/`, with the geometry, its stair sidecar, preview and build log.
No candidate is overwritten or deleted, and published geometry changes only through a reviewed commit.
A match already in the newest candidate does not trigger another build. Candidates are tracked in Git
as a backup: commit new folders when they appear in `git status`. Build logs stay local, and the app
and installer never load this folder.

Audit a candidate from the repo root, writing the report beside it:

```powershell
$c = "research/map3d/candidates/chalet/<folder>"
python research/map3d/audit_alignment.py --decode --cache out/map3d/audit-tracks --slug chalet --baseline-dir research/map3d --geometry-dir $c --out "$c/audit"
```

To publish one, copy its geometry and stair sidecar together, update the pinned tests, and commit the
audit result with them. Git keeps the replaced version.

**Comparing fits made from different matches.** Two fits on the same match list still need one shared
training-only holdout. When the lists differ, the mean is scored only on matches neither fit used, with
at least two of them. A regression on any comparable match still fails, and the candidate's own inputs
must match the audited replay revisions. An undecodable match with no rounds is listed but no longer
blocks every map.

**Replay revisions.** An import stores the name, size and SHA-256 of each replay file it parsed, with the
parser hash and extractor version. The gate compares those, not the parser path or sampling label. A
match whose replay the game has deleted still counts if its revision was recorded. A match imported
while it was being played triggers a new build once it has more rounds.

## Track archive

The game deletes old replays, so every import also writes its positions and player nicknames to
`research/map3d/tracks/<match>.json.gz`, tracked in Git. A copy is replaced only by one with more
positioned rounds, or with the same rounds and newly recorded revisions or more samples. On 2026-12-16 it
held 45 matches (6.3 MB): 18 have no replay left in the game folder and no revision. Matches without positions are
not archived. Commit new files when they appear in `git status`.

```powershell
python map_autobuild.py archive   # add local caches, for example after an audit --decode
python map_autobuild.py restore   # recreate missing caches in out/map3d/tracks
```

**Check.** A real import of Chalet `Match-2026-12-15_21-03-17-15556` in a temporary data folder built and saved
a candidate, with a seeded build in place of the default full search. It archived 5 rounds, and the
recorded revision equalled a direct decode's.

## Chalet trials (2026-12-16)

Tracks came from `native_tracks/20` at 5 Hz. The plan, fixed before scoring, fitted Dec 12 and Dec 15
19:49 and scored Dec 15 21:03 and 21:26. The first build rated `approximate` on its own data, so the
seeded build was added before any audit ran. The three-match builds were added after seeing those scores.

| Trial | Builder status | Crossings/1,000 on unseen matches, published to trial | Gate |
|---|---|---|---|
| 2 matches, full search | approximate | 14.06 to 37.49 | FAIL, much worse |
| 2 matches, `--seed-published` | approximate (held-out 0.8353, needs 0.85) | 14.06 to 12.52 | FAIL on status only |
| 3 matches, full search | approximate | 13.46 to 47.22 (one match) | FAIL, much worse |
| 3 matches, `--seed-published` | fitted | 13.46 to 11.27 (one match) | FAIL, containment fell 0.0021 and 0.0035 (limit 0.002) and one unseen match |

Nothing was published. A full search on two or three matches can settle on a wrong alignment, so seed from the
published fit when one exists. Both seeded trials are saved as candidates. The [overhead camera fit](#overhead-camera-fit-2026-12-16) later replaced the Chalet plan.

## Sheet scale cues and vector plans (2026-12-14)

`scale_audit.py` measures three cues on the official sheets (local copies from `fetch_blueprints.py`, not tied to a game build, so every result here is sheet-level) and predicts each fitted map's scale from the other fitted maps. The printed hatch checker was the only usable one: 7% median and 27% worst error, tuned on these sheets. Window width (20% median) and doorway gap (25% median, 60% worst) are a **failed probe** as scale sources; the gap cue is kept only to confirm a hatch estimate. None of this changes a registration or a published map. It feeds the [vector 2D plans](MAP_SVG_PLAN.md), where the per-map table lives.

The same pass showed that the extractor's `hatches` [include furniture](../KNOWN_ISSUES.md#published-hatches-include-furniture).

## Detail inventory (2026-12-13)

The [map assignments and packet helper](map-detail/README.md) originally indexed 206 areas and 238 stair fragments. [Outback](map-detail/outback.md) adds five more flights. The [floor queue](MAP_DETAIL_QUEUE.md) records source counts before filtering. The [second display review](../BLUEPRINT_PROPS.md#display-only-suppression-and-rails) found repeated key graphics on five Hereford sheets, two Fortress sheets and Nighthaven Roof by inverse projection and local JPEG comparison. The viewer hides 70 spans and eight hatch samples from the keys, plus eight false Chalet dining spans. These are sheet-level findings with no associated build. The [published extraction issue](../KNOWN_ISSUES.md#hereford-roof-legend-produces-geometry) remains open. The [implementation plan](MAP_DETAIL_PLAN.md) records remaining work.

## Known caveats

- The walls are a stylized plan traced from the blueprint. Window detection covers recognizable
  symbols on axis-aligned walls, and window heights are approximate. Stairs come only from saved
  climbs (see the 2026-12-13 section); the base extractor does not generate ramps, props or half-walls. The UI adds [selected props](../BLUEPRINT_PROPS.md) and a low Coastline deck edge separately.
- Breakable and solid walls come from blueprint colours. Players walking through opened breakable walls
  or hatches are expected and are not counted as wall hits; only solid walls count.
- Gold line ink also appears in floor decoration and roof markings. The dot-chain and hatch rules
  remove most of it, and the 0.6 m/footprint checks bound the rest, but a roof sheet with repeated
  gold motifs can now gain breakable walls the old bright-only gate missed (Clubhouse Roof is the
  clearest example). Those pieces are visible in `out/softwalls/softwall_<slug>-<sheet>.png`.
- Kafe has essentially no detected windows: the 1F/2F/3F sheets draw window symbols with dark
  gold/amber stripes that the neutral-stripe window test does not recognise. The wall geometry is
  still correct; window cutouts are missing there. See [known issues](../KNOWN_ISSUES.md#kafe-windows-are-not-detected).
- Red dashed LOS symbols are present on some sheets but are not emitted. The schema has no `los`
  kind, and this work did not confirm the red legend style against labelled footage, so it is
  deferred rather than guessed. See [known issues](../KNOWN_ISSUES.md#red-los-walls-are-not-extracted).
- The gold-ink coverage denominator is not ground truth: it counts line-like gold decoration and
  hatch edges, so a map can legitimately score below 90 % while its breakable walls are complete.
- Rotation is only weakly determined. On Coastline, the default 0° and the orientation audit's −1°
  score within about 0.01; each artifact reports the orientation actually used in `method`.
- r6-dissect does not name some maps. Coastline (`Map(436375283234)`), Kanal (`Map(441408792952)`)
  Oregon (`Map(434715462383)`) and Calypso Casino (`Map(419965653950)`) were identified from their
  bomb-site names. Fortress (`Map(398899676157)`) was identified from public league rounds; see
  [public replays](PUBLIC_REPLAYS.md).
- Native floor bands mix indoor and outdoor samples at the same height (for example Coastline's
  terraces at 2.0–2.8 m merge into the 1F band). That is why `insideRatio` uses only defender
  preparation samples.
