# Chalet 1F and 2F Detailed placement

2026-12-29. The [Chalet pack](../../../ui/src/aim/theater/quality/maps/chalet/index.ts) includes the two upper floors. The accepted basement has its own [placement record](../CHALET_BASEMENT_PLACEMENT.md). The upper floors are implemented and tested against saved fixtures. The pack harness uses saved positions to place figures for visual review. Match Review playback and comparison with independently labeled in-game footage remain pending for these floors.

## Sources and method

- Local Chalet sheets 2 and 3 (`ui/public/blueprints/chalet-2.jpg` and `chalet-3.jpg`), 1600 × 900. The [pack test](../../../ui/scripts/test-pack-chalet.mjs) checks the dimensions and the hashes declared in the [1F](../../../ui/src/aim/theater/quality/maps/chalet/floor-1f.ts) and [2F](../../../ui/src/aim/theater/quality/maps/chalet/floor-2f.ts) data.
- [Published map fit](../../../research/map3d/chalet.json), [mined stairs](../../../research/map3d/stairs/chalet.json), and the [Chalet room notes](../map-detail/chalet.md). Wall comparisons use the displayed plan, including its existing opening and furniture masks.
- Six saved Chalet track sets. The basement pilot identifies its R9 fixture as ChaletY10 build 10079330. The compressed track sets and the sheets do not establish a build for every source.

Rooms were read one at a time from enlarged sheet crops, with pixel grids and overlays of walls, doors, windows, hatches and prop footprints. Red diagonal hatching is a sheet marking. Finishes below it use exposed cues where available. Heights and finishes are estimates. **Traced** identifies a visible shape and readable object, **inferred** identifies a modeled interpretation of a visible outline, and **low** flags an uncertain shape or identification. These fixtures provide no dynamic geometry or visibility evidence.

## Coverage

| Floor | Pack room polygons | Props (traced / inferred / low) | Textiles | Prop triangles |
| --- | --- | --- | --- | --- |
| 1F | 14, including Bar, Gaming, Dining, Kitchen, Trophy, Mudroom, Fireplace, Bar Stock, halls and stairs | 104 (45 / 32 / 27) | 4 traced | 221,546 |
| 2F | 12, including Master Bedroom, closet, Bathroom, Piano, Office, Library, Library Hall and entry, mezzanine, stair room, chimney and east balcony | 78 (44 / 23 / 11) | 3 traced | 142,392 |

- **1F.** The kitchen island, dining setting, pool table, bar and stone hearth establish the major rooms. The stone breast continues into the bar and up into the 2F mezzanine. The pool lights contribute light pools. Eight published furniture shapes are replaced by the corresponding models, including the dining set. The small cabinets, trophy mounts, mudroom objects and some stock items carry uncertain identities.
- **2F.** The main set pieces are the bed and rug, corner bath, grand piano, office seating and desk, and the library cases and reading stands. The closet gets finishes only. The east balcony has a traced floor extension. The stair aperture and the opening over Fireplace Room are cut from the 2F slab. The published `double-seat` is suppressed on 2F because the source shows the 1F seating through that opening. The library globe and dark screen unit, office hearth, piano wall art and red balcony container are low-confidence readings. Roof coverage is outside this pass.
- **Plan discrepancies.** Fifteen short 1F spans and five 2F spans cross furnishing rather than a visible wall on the sheets. Each span is paired with the relevant built prop for Detailed painting. The library, trophy and south flights start on 1F. Timber treads cover 344/352, 412/412 and 301/314 cells respectively. Two exterior stair masks remove mined cells over the stock-room or snow-roof area. Some stair edges still show the shape of the mined cells, particularly from 2F, and the cutaway can expose treads outside the wall line. Compare those edges with footage before revising the flight paths.

## Saved-track overlap

[Floor scale sweep](../FLOOR_SCALE_FIT.md) sampled floor-height positions against rectangular footprints eroded by 0.2 m. Counts are sample–prop overlaps and repeated samples can come from a single passage. The sweep excludes low-confidence, raised, walkable and unscaled pieces.

| Floor | Floor-height samples | Counted props | Overlaps at 1.00 | Selected scale and overlaps | Minimum |
| --- | --- | --- | --- | --- | --- |
| 1F | 31,074 | 64 | 203 | 1.02, 225 | 203 at 1.00 |
| 2F | 73,902 | 52 | 375 | 1.05, 291 | 291 at 1.05 |

The 1F near-minimum spans 0.99–1.02. Keep the established Chalet 1.02 within that weak fit unless new evidence favors another scale. Its largest contributors are the dining-hall planter (137) and trophy plinth (65). On 2F, 1.04–1.05 is the near-minimum, with 460 overlaps at the initial 1.02. At 1.05 the corridor planter drops from 149 to 10 overlaps, while the south piano planter (116), corner tub (72) and long Library Hall planter (35) still dominate. The top-view overlay also shows the expected outward movement of the library stands and balcony chairs. Residual overlaps can reflect an imprecise prop footprint, a height estimate or the registration. They are unresolved without trajectory-specific review and footage.

## Verification

From the repository root, the focused Chalet, unchanged basement and generic Chalet suites passed 47 tests, with the generic ready-list assertion intentionally skipped in single-pack mode. Both sheet files were present. The focused suite checks replacements, the upper-floor openings, wall associations, drawn clearances, facing, footprint and height bounds, three flights, triangle budgets and 26 independent landmark anchors. Each floor's anchor suite rejects a one-metre shift in every cardinal direction and a mirror on either axis.

```powershell
$env:PACK = 'chalet'
node --max-old-space-size=2000 --experimental-strip-types --test ui/scripts/test-detailed-packs.mjs ui/scripts/test-pack-chalet.mjs ui/scripts/test-chalet-props.mjs
node --max-old-space-size=2000 --experimental-strip-types research/rendering/floor_scale_sweep.mjs chalet
```

TypeScript reported no Chalet diagnostics. Its repository-wide invocation reported unused imports in the Oregon and Villa work in progress. The parent owns shared test registration and the generic pin rows.

Three GPU capture rounds covered the initial 1F, both isolated floors, and both isolated floors plus a combined 1F+2F view. The first round prompted a darker stone breast and a visible fire. The second showed mined walls painted through both office seats and the library cases. The final close-ups show those obstructions removed. Top views were compared with both sheets and the placement overlays. The final capture contains 31 PNGs and reported zero failed props, with 102 rendered on 1F and 78 on 2F. Isolated cutaways reported 460,652 and 296,114 scene triangles respectively, including surfaces and figures. The 1F+2F view shows the 1F hearth and sofas through the upper opening. The isolated 2F opening shows the empty surround below. The exposed upper stair edges and plain snowy balcony edge remain visually sparse.

The local captures are in `out/render-quality/maps/chalet/final/` with room close-ups, void views, and `chalet-1F-2F-1F+2F.json`. The prop overlays and review contact sheets are one directory up. The capture used an RTX 5080 and printed Vite's chunk-size warning and Three.js/ANGLE warnings.
