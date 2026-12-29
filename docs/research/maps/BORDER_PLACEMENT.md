# Border Detailed placement

2026-12-29. The pack dresses Border 1F and 2F for the Detailed viewer. Sources are the two 1600 × 900 Ubisoft sheets, the fitted Border map and its mined stairs, and the published furniture records. The sheet revision and furnishing heights are unknown. The replay check used one six-round saved match (2026-12-15, build 10079330). [Pack](../../../ui/src/aim/theater/quality/maps/border/index.ts) · [Published map](../../../research/map3d/border.json) · [Mined stairs](../../../research/map3d/stairs/border.json) · [Build notes](../GAME_BUILDS.md#build-10079330-checked-2026-12-16)

## What was traced

| Floor | Coverage | Props (traced / inferred / low) | Prop triangles |
| --- | --- | --- | ---: |
| 1F | 24 areas. Ventilation, Server, Workshop, Bathroom, Ventilation Hall, Supply and its corridor, Detention, Main Stairs, lobby, Tellers and back room, Customs Inspections and desk, Passport Check, Waiting, East Stairs, north stairs and both porches, and four forecourt areas. | 132 (81 / 41 / 10) | 236,930 |
| 2F | 24 areas. Armory Lockers and adjacent rooms, Archives, north room, offices, blue and red halls, Fountain, Break Room, Kitchen, Security Room and nook, Waiting balcony, east and main stairs, and four exterior balconies. | 69 (37 / 22 / 10) | 178,260 |

Room-by-room crops at 3–6× show the sheet outlines. Green-channel crops recover some 2F shapes beneath the printed red sightline bands. Outline overlays of both sheets were compared with renderer top views. Confidence applies to identity and footprint. Models, finishes and light colours are interpretations.

- **1F checkpoint.** The long shadowed Customs silhouette reads as a baggage scanner with a conveyor. The separate small square reads as a detector arch with lower confidence. Search tables, queue barriers, luggage, the passport counter and waiting seats occupy discrete sheet shapes. The barred front at Detention, its bench, the ventilation unit and the Workshop truss use their drawn footprints. Three Workshop models replace existing furniture records.
- **1F forecourt.** Ten models follow vehicle silhouettes within the scoped forecourt. Vehicle subtype and paint are interpretations. Distant perimeter buildings, roadway terrain and vehicles beyond the modelled yard are omitted. Asphalt and porches extend the cutaway under the sheet-backed vehicle positions. Elevation steps and curb heights are unknown.
- **2F.** Lockers, shelving, a parts bench and the white security console carry the room identity. Two office desks replace the corresponding published records. The north and south exterior runs and the east walkway are rendered as stone. The west landing has a muted flat panel. The fountain has saved 2F crossings and keeps a floor. The Waiting area shows 1F furnishings through its opening. The L-shaped circulation along its south and east sides had 209 and 55 elevated samples, respectively, while the sampled centre had zero. The sheet and replay support the cutout, with the precise edge still estimated. Roof dressing was outside the two-floor assignment.
- **Stairs and walls.** The main, north exterior and east flights are authored on 1F with the mined run bounds and 0.25 m height slices. The 2F pack cuts openings for Main and East Stairs and Waiting. Sixteen short 1F segments and five 2F segments overlap furniture, cables or barriers where the crop shows those objects. Detailed omits these segments from the painted walls. The published geometry still serves ray tests. [Original detail packets](../map-detail/border.md)

## Saved-track check

The [floor-scale sweep](../../../research/rendering/floor_scale_sweep.mjs) used samples near each floor and tested 0.96–1.10. Each floor has weak evidence from one match and no held-out sample. The pack uses 1.02 on both floors as a common factor within both near-minimum bands.

| Floor | Near-floor samples | Solid props in sweep | Lowest overlap | Near minimum | At 1.02 |
| --- | ---: | ---: | --- | --- | ---: |
| 1F | 9,042 | 100 | 62 at 1.01 | 0.99–1.02 | 73 |
| 2F | 15,549 | 51 | 24 at 1.01 | 1.01–1.02 | 26 |

The failed first placement probe found 162 samples inside the two proposed upright Bathroom islands. The grey marks were kept flat, with the east-wall fixtures retained as inferred basins. After that correction an overlap audit at 1.02 still found samples more than 0.2 m inside the bounds of the armoured carrier (23), cell bench (12), Customs shelf (6), long seat row (6) and one south porch column group (6). Armory shelving (11), a security rack (10) and an inferred Armory chair (5) lead on 2F. The counts describe repeated samples and rectangular model bounds. Open vehicle underbodies, individual columns, pose height and inaccurate registration can all affect interpretation. The conflicts remain visual review leads. [Shared scale method](../FLOOR_SCALE_FIT.md)

Identity remains uncertain for the Bathroom slabs and wall fixtures, small cases and bundles around the East Stairs and Passport Check, and several dark units in the Armory, office rooms and Security nook. The Main Stairs turn is approximate. The forecourt is a deliberately simplified cutaway, with parking markings and furnishings inside its rendered area and no reconstructed terrain beyond it. Independent labelled footage and live-app playback remain pending.

## Verification

- Filtered generic and Border-specific UI tests ran with both local sheets present. 23 passed and the readiness test was skipped by the map filter. Checks include sheet SHA-256 and dimensions, painted floor coverage, displayed-wall intersections, landmark anchors (including metre shifts and mirrors), lane clearance, triangle budgets, stair coverage, fallback and disposal. A shared change temporarily required Node's type transformation flag during the run. [Border tests](../../../ui/scripts/test-pack-border.mjs) · [Generic tests](../../../ui/scripts/test-detailed-packs.mjs)
- TypeScript reported no errors in the Border pack. The workspace typecheck reported an unused import in Villa's collection builders during the concurrent map work.
- Local GPU captures and footprint overlays are in ignored out/render-quality/maps/border/. The first capture showed asphalt gaps next to the building, bright dense litter and over-ornate balcony runners. The pack extends the forecourt to the building edge, reduces litter density and uses plainer balcony finishes.
