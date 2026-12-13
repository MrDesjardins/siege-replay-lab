# Blueprint props in replay scenes

Aim, Match Review’s 3D encounter, and the live and exported 3D Team Recap share the same optional prop layer. It uses selected silhouettes from Ubisoft’s local 1600 × 900 blueprint sheets. Colors follow the source cues; object identities and heights are estimates. The layer does not change track measurements, event visibility checks, wall state, or collision.

## Coverage in this pass

- **Calypso Casino 1F:** three adjoining purple-blue fixture sections. **2F:** a green billiards-like table, a low pale fixture with a blue return, and two flat outlines for ambiguous details. Basement and roof have no raised annotations. The pool/water surface, carpet patterns, and other floor colors remain in the sheet texture.
- **Lair basement:** two compact blue fixtures and the three existing flat marks. **1F:** one shallow green fixture. **2F:** two ambiguous pale marks, drawn flat. The roof has no annotations.
- **Other maps:** no furnished floors in this pass. The checkout contains 27 map geometry files with 103 modeled sheets. Ten maps (41 sheets) were registered at inspection time, including the two annotated maps. The other 17 had standalone geometry only; replay views use a grid until they have a usable registration.

## Two-dimensional reference catalogue and texture

The native map's **Plan** control chooses **Registered plan**, **Sheet** or **Off** with an opacity slider; the sheet catalogue and credit live in the rail's **Plan reference** disclosure (the old Blueprint view). It offers every bundled local map (27 catalogues, matching `map3d.MAPS`) rather than seven. Sheet buttons carry the catalogue floor name (`B`, `1F`, `2F`, `Roof`, …), including Bank and Stadium sheets that are not numbered bottom-up and archives whose blank sheet is omitted. **Plan texture** desaturates and raises contrast; **Sheet image** opens the exact local JPEG, and the credit links to Ubisoft's map page using the official page slug from `research/fetch_blueprints.py` (for example `calypso-casino`, `hereford-base` and `presidential-plane`, not the local short slug). These local sheets are the only artwork used. No map without a bundled sheet is offered, and no new prop geometry was added in this pass beyond the existing Lair and Calypso traces.

## How the annotations were checked

The traces in `ui/src/aim/theater/interiorReference.ts` are pinned to a map slug, sheet number, floor name, and source image. They use the same image-corner triangulation as the 3D slab. Each trace documents the distinguishing image cue. For example, the green rectangle on Calypso `calypso-3.jpg` has a straight contrasting rail around a distinct green inset. The much larger blue patch does not exhibit that outline and stays flat.

The local sheets were checked using decoded RGB samples, luminance and color grids, and edge patterns. The eight raised footprints contain no sampled near-white wall pixels and overlap none of the generated wall spans at their sampled pixel centers. A comparison with one cached Calypso match and two cached Lair matches found no position points within seven raised footprints, and six elevated points from one Calypso track crossing the billiards-like footprint. The latter were at z = 36.45–36.50 m against the 2F drawing level of 35.70 m; the proxy top is deliberately low. The three original Lair basement outlines contain 56, 130, and 11 track points and remain flat. These comparisons are sanity checks, not measurements of the engine geometry or proof of a furnishing.

To extend coverage: locate an isolated shape on the correct sheet, trace its footprint in image pixels, record the source cue, and leave potentially walkable or otherwise unresolved marks flat. Avoid translating entire color classes into solid geometry. If there is a plausible volume, choose a conservative profile and verify placement against the registered slab, wall traces, and any available track samples.
