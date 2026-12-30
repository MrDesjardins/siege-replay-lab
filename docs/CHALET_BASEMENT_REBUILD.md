# Chalet basement rebuild | Art and implementation brief

**Priority 1.** Replace the empty-room pilot with a furnished cutaway that reads without labels. The first milestone is a gray snowmobile, car and wine-storage scene visible inside Match Review. Do not start another lighting pass until the silhouettes work. The [first pilot](research/RENDERING_PILOT.md) remains the engineering baseline. Its tests establish replay behavior, not visual acceptance.

## Status (2026-12-28)

Props and scene are implemented and observed in screenshots: [placement](research/CHALET_BASEMENT_PLACEMENT.md), [scene rebuild](research/RENDERING_PILOT.md#scene-rebuild-2026-12-28). Checkpoints A and B still need the user's review and the five-person recognition check; no result is claimed. Checkpoint C is covered for the cut, rewind and clean view by the browser flow. Checkpoint D has measured render cost (before the later review fixes) but has not shown 60 fps pacing. The brief below is the original plan.

## What failed the comparison

On 2026-12-28 we rechecked the [Saethus clip](https://x.com/Saethus/status/2137290261289972174) at 24 s, the local Detailed oblique capture at 122 s and the Chalet B sheet. The reference frame has a tiled working area, freestanding equipment with open space beneath it, shelving against walls, an adjoining furnished room, patterned textile and localized light. The objects tell you how each space is used. The pilot has a large empty brown plane, text identifying Wine Cellar, bright outlines and two boxes where a vehicle should read. Its finish shader, since replaced, blended color around label positions. A label is a poor substitute for a material boundary.

This compares art direction across different scenes. The clip does not establish Chalet geometry or how the author sourced assets. Our saved case is ChaletY10, build 10079330, match 8230d3118d69f230 R9. One sheet and one pilot camera are insufficient to certify object heights, current map version or cover. No new game footage was available.

## Placement ledger for the first blockout

Open the 1600 x 900 chalet-1.jpg sheet at native size. Coordinates below are approximate **inspection boxes** in pixels from top left, x0 y0 to x1 y1, read from the sheet. They include margins. Trace outlines and oriented axes inside each box. Never use the box as a collider, measured footprint or room polygon. Compare the [earlier Chalet review](research/map-detail/chalet.md) and project via [sheetProjector](../ui/src/aim/theater/details/projection.ts). Record source image hash and dimensions before tracing. Reject stale traces when either changes.

| ID and area | Inspect | Model and placement decision |
|---|---|---|
| C1 Car Garage | 862 137 to 951 177 | Trace the entire near-horizontal vehicle, including dark ends. Replace the existing white-unit detail inside this outline in Detailed only. Keep the separate dark case. Exclude the blue patch. Check which end is the hood before asserting facing. |
| C2 Garage perimeter | 872 54 to 1019 275 | Trace the cyan work surface on the east edge, narrow wall storage and separate floor case. Preserve open floor between car and bench. Flat blue areas stay flat. |
| S1 Snowmobile Garage | 814 744 to 879 790 | The user identifies the snowmobile. The sheet shows a small diagonal machine on blue. Align its long axis southwest to northeast on the page. Trace the machine separately from the mat. Confirm the ski end in a side reference. |
| S2 West wall of snowmobile room | 734 617 to 770 710 | Long tapered boat-like outline. Check orientation, support and height in a second view. Block out a shallow hull for review only until confirmed. Keep the passage beside it clear. |
| W1 Wine Cellar | 859 458 to 1007 638 | Inspect the west-wall runs, short central return and freestanding dark top. Identify rack vs counter from room footage. Use the confirmed storage runs for wine racks and a worktop. Never invent a central barrel pile to fill the empty floor. |
| W2 Cellar and adjoining return | 868 634 to 957 681 and 1007 459 to 1055 545 | Two patterned red textiles with different axes. Trace as floor decals. Check the room boundary and clip each to its own floor. They are useful overhead landmarks even at low detail. |
| H1 Connecting hall and landings | 914 278 to 991 456 and 559 524 to 862 614 | Inspect the east-side shelving or stacked items, runner, stair edges and direction changes. Use actual stair geometry. A narrow corridor should stay narrow and navigable. |
| U1 Small rooms | 1000 54 to 1074 151 and 900 690 to 981 803 | Inspect the desk-like surface and lower room storage separately. Resolve room name and object identity against another view. Leave uncertain items off the published layer. |

Before calling B complete, enumerate every room, landing and exterior threshold from the actual floor data. Give each a row with a source crop, identifying feature, unresolved items and two camera IDs. Include intentional empty spaces. The table above seeds that inventory. It does not certify full coverage.

## Asset briefs and visual tests

Build original, reusable meshes with authored normals, shallow bevels and separate material slots. Author in real units, local +Z up after import, origin at floor contact, forward axis documented. Export glTF/GLB or procedural geometry. Inspect a turntable at eight angles and in the actual room. Save a neutral clay render before surfacing. No baked overhead photographs or billboard vehicles.

- **Snowmobile first.** Separate curved twin skis with visible air under their raised tips, steering arms, a tapered engine cowl, tilted windscreen, handlebars, stepped saddle, rear tunnel and rubber track. Leave negative space between skis and chassis. At overhead distance retain the twin tips, narrow seat and track. At side height show suspension and tread. The mat must remain visible between skis. Reject a wedge with a seat painted on top.
- **Car.** Model wheel arches around four recessed tires, distinct hood, cabin and rear mass, windshield slope, roof pillars and bumpers. Use dark opaque glazing with a subtle reflected gradient, inset seams and low-gloss rubber. Keep wheels grounded and give the underside a soft contact shadow. Overhead must read as a car even in gray. Confirm body type before specifying details such as a roof rack.
- **Wine storage.** Build modular timber uprights, shelves with visible depth, dividers and recessed bottle rows. Instance bottle bodies and necks at close range. Collapse rows to recessed dark bays with sparse highlights at distance. Vary fullness within a deterministic pattern. Keep a readable top edge when the front wall cuts away. Add crates, casks or a tasting table only where references support them. A verified rack run is required for recognition.
- **Architecture.** Give wall ends a top cap and a distinct inside face, recess door frames, add skirting that stops at jambs, and emphasize the break between stair treads and landings. Preserve material phase on both sides of every timed cut. Resolve signs, conduits, handles and tools last. Small details should reinforce the room's use.

### Surface, light and camera pass

1. Trace reviewed floor regions and use metric UVs clipped to the existing slab and voids. Retire radial color fields in authored regions. Separate the sheet's analytical symbols from the beauty surface. Remove the flat sheet vehicle under its model so it cannot appear twice. Preserve breakable cues in the analysis layer.
2. Use poured concrete with restrained aggregate and wear under the garages, timber grain aligned along cellar shelving, actual weave borders on rugs and contrasting metal door tracks. Treat proposed finishes as illustrative until matched. Use base color, normal and roughness at consistent physical scale. Inspect at grazing angles and downsample to 720p to catch shimmer.
3. Make props sit in the room. Start with broad neutral fill, localized warm cellar pools and cooler garage light. Bake only static, floor-local indirect shading. Add narrow contact under tires, skis, rack feet and benches, leaving air gaps light. Never bake the shadow of a removable wall or hidden upper floor. Compare against the unlit clay pass for visibility loss.
4. Add a clean presentation switch for the whole stage. Hide the toolbar, room text, mode chips, history, cyan cages and rays together. Keep an obvious way back and preserve time, selection and camera. Omit uncertain effects when their explanation is hidden. Keep the normal analysis view available with all evidence cues. Use the same camera and exposure for comparisons.
5. Review the actor beside the car and rack for scale. Keep the sampled root, stance and heading. Improve hands, helmet, vest silhouette and contact after the world reads correctly. Never stretch a player to fit a prop.

## Work packages and integration order

Use the [handoff](RENDERING_HANDOFF.md) for ownership, evidence and resource rules. These packages replace the pilot's generic prop brief. One integrator owns shared component edits.

| Owner | Independent output | Acceptance before merge |
|---|---|---|
| B0 integration | Freeze pilot images, camera transforms, room inventory and placement schema. Own MapModel, Theater3D and stage controls. | Toggle each asset family without moving the camera. Missing assets fall back once. No duplicate white-unit or new ray targets. |
| B1 calibration | Source traces and orientation checks for C1 through U1, under research/map3d with a source ledger. | Overlay every projected outline on the native sheet. Check two end points and a non-collinear landmark. Report saved-track intersections and suspected variant mismatches. |
| B2 vehicle artist | S1 first, then S2 in a separate snowmobile asset folder. | Clay overhead and low side images at normal review size. Verify ski separation, saddle and track before textures. |
| B3 vehicle artist | C1 in a car asset folder, then C2 garage fixtures. | Gray car readable from above and side. Four tire contacts and no oversized mat footprint. |
| B4 interiors | W1 modular rack kit, W2 textiles, H1 and U1 fixtures in separate interiors folder. | Distinct wine storage without text. No shelf crosses an opening. Every item has a source and confidence. |
| B5 materials and light | Room masks, finish library, floor-local lights and contacts in separate modules. | Begin with material swatches. Integrate only after gray geometry review. Show static and rewound cuts. |
| B6 evaluation | Independent capture cases, anonymized comparisons, performance and accuracy report. | Same camera pairs, visible asset counts, coverage gaps, actual measured cost and failed variants. |

B0 and B1 start immediately. B2 through B4 build in asset-local coordinates in parallel after the schema is frozen. B1 signs off placement before scene promotion. B5 and B6 can prepare tests in parallel. Each asset record needs ID, room, source revision, outline, local pivot, axis, dimensions with per-axis evidence, confidence, model path, license, replacement IDs, LOD bounds and draw cost. No surveyed height means estimated height. Only B0 wires approved records into the viewer. Keep decorative objects outside picking, collision, passage and sightline calculations.

## Definition of done

- **Checkpoint A, gray geometry.** Submit six in-app shots, overhead and shoulder-height for each of S1, C1 and W1. Center on the actual footprint, never on the breach by default. No labels, color coding or captions. Ask five people familiar with Chalet to name the object and room. Require four of five correct for each room individually. If the car reads but the cellar fails, redo the cellar.
- **Checkpoint B, finished environment.** Repeat all six cameras with the pilot and finished scene. Add a whole-basement cutaway and one continuous garage-to-cellar orbit. Randomize order and strip mode cues from images and filenames. Compare at the same display size. Record preference, reason and time to identify the route. No promotion based on unit tests alone.
- **Checkpoint C, replay trust.** Run the [accuracy protocol](RENDERING_ACCURACY.md). Include 116 s, either side of 120.968464 s, 122 s and rewind. Use full-round data for 137.47 s outside the indexed encounter. Test an actor behind each prop, floor isolation, missing models, seek and stale loading. Separate visual overlap from claims of cover or visibility.
- **Checkpoint D, cost.** Use the [scorecard](RENDERING_QUALITY.md#release-scorecard). Log triangles, calls, texture memory estimates and active frame times per room. Instance repeating racks and bottles, use distance variants and unload hidden floors. Measure on hardware. The first pilot's software renderer missed budget. Do not call this real-time ready without measurements.

**Next handoff:** Show the six gray in-app frames and the annotated placement review before expanding beyond the basement. No new assets or recognition results are claimed in this brief.
