# Rendering mutation checks

Do the rendering tests notice a broken source? [mutate.mjs](../../research/rendering/mutate.mjs) changes one thing
at a time in a throwaway copy (`ui/.mutcopy/`) and runs the rendering test files until one fails.

```sh
cd ui
node ../research/rendering/mutate.mjs > ../out/render-quality/mutations.md   # a name filter may follow
```

It needs the downloaded sheets. A run takes several minutes and is not part of `npm test`.

## Run of 2026-12-29

All 55 mutations made a test fail; the unmutated copy passed. Each row names the failing tests of the first
failing file only, so another test may also catch the same change. The Nighthaven opening mutation is caught first by
the pinned lists; a run of `test-pack-nighthaven.mjs` alone also fails on it.

What this does not show: that the sources are right, or that a change the list does not try would be caught.

| Mutation | Failing tests |
| --- | --- |
| SUV moved 1 m | Built models stand on their printed sheet outlines; One-sided details sit where the sheet has them |
| snowmobile moved 1 m | Built models stand on their printed sheet outlines; One-sided details sit where the sheet has them |
| tasting table moved 1 m | Built models stand on their printed sheet outlines; One-sided details sit where the sheet has them; Floor props leave every wall gap and passage open |
| drawer pile moved 1 m | Built models stand on their printed sheet outlines; One-sided details sit where the sheet has them |
| rug moved 1 m | Rugs and tarps cover their printed corners |
| boat moved 1 m | Built models stand on their printed sheet outlines; One-sided details sit where the sheet has them |
| west stair moved 1 m | each drawn flight stands on its printed stair and climbs the printed way; flights follow the mined heights, and every mined column stays drawn |
| hall climb reversed | each drawn flight stands on its printed stair and climbs the printed way; flights follow the mined heights, and every mined column stays drawn |
| east climb reversed | each drawn flight stands on its printed stair and climbs the printed way; flights follow the mined heights, and every mined column stays drawn |
| workbench facing flipped | One-sided details sit where the sheet has them |
| wine rack facing flipped | One-sided details sit where the sheet has them |
| models mirrored along length | Traced hero props keep their scale and facing; One-sided details sit where the sheet has them |
| models mirrored across width | One-sided details sit where the sheet has them |
| snowmobile room cellar stone | each room takes its own finish and only the Wine Cellar takes stone walls |
| snowmobile room stone walls | each room takes its own finish and only the Wine Cellar takes stone walls |
| light pools moved 2 m | light pools sit on the printed lamps |
| light map not uploaded | the light map is uploaded again after a cut and after rewind |
| MapModel frames lose ray exclusion | decor meshes drawn by React stay out of ray tests |
| MapModel prop edge loses ray exclusion | decor meshes drawn by React stay out of ray tests |
| opening outlines lose ray exclusion | decor meshes drawn by React stay out of ray tests |
| room labels lose ray exclusion | decor meshes drawn by React stay out of ray tests |
| plinth loses ray exclusion | stair boards and the plinth never answer a ray |
| stair boards lose ray exclusion | stair boards and the plinth never answer a ray |
| prop meshes lose ray exclusion | No model or textile is a pick, sightline, pivot or collision target |
| radiator back in the passage | Built models stand on their printed sheet outlines |
| leftover mined cells not drawn | flights follow the mined heights, and every mined column stays drawn |
| image size not checked | Detailed is all or nothing |
| failed model tolerated | Detailed is all or nothing |
| floor scale ignored | Built models stand on their printed sheet outlines; One-sided details sit where the sheet has them; Rugs and tarps cover their printed corners; The floor scale moves floor things outward, and only as far as their room allows |
| push-back removed | The floor scale moves floor things outward, and only as far as their room allows; Footprints stay in their rooms and clear of walls, doors and stairs |
| ready list bypassed | A finished pack stays on the published view until ready.ts lists it |
| voids painted over | A void leaves the dressed floor open and cuts slabs above it; extra floor is painted |
| modelled stairs never hidden | Cells a prop draws are hidden while the props show, and only then |
| modelled stairs hidden without props | Cells a prop draws are hidden while the props show, and only then |
| record colour dropped | A record colour reaches the builder that draws it, common kinds included |
| stray margin kept visible | A flight that does not lead into the dressed floor keeps only its cells on the floor; Every mined flight leading up from a dressed floor is redrawn or left unpainted |
| stray flights drawn whole | A flight that does not lead into the dressed floor keeps only its cells on the floor |
| hung lamps drawn | chalet: every floor builds, takes no rays and is disposed; clubhouse: every floor builds, takes no rays and is disposed; coastline: every floor builds, takes no rays and is disposed; kafe: every floor builds, takes no rays and is disposed; Hung lamps are not drawn; strip fittings and the light pools stay |
| chandeliers drawn | No pack draws anything hung from a ceiling but strip lights, curved stairs, pods and the cargo arm |
| unscaled ignored | floor props stand clear of displayed walls, doors, hatches and stair flights; pillars cut at wall height are drawn at their traced pixels, not moved by floorScale |
| unscaled textiles ignored | the lab islands are stored at their sheet pixels and floorScale does not move them |
| garage floor unpainted | bank: every traced room is painted, by the footprint or extraFloor |
| other floors lose phantom stairs | Floors beside the dressed one still leave out the cells their pack marks as no stair |
| quiet walls take rays | decor meshes drawn by React stay out of ray tests |
| contact path closed per triangle | prop contact shade fills one open path per pass and is drawn once per prop set |
| grounding reused across floor heights | prop contact shade fills one open path per pass and is drawn once per prop set |
| Escape swallowed by checkboxes | Escape stays with a field being typed in, not with a switch or a slider |
| Clean view hides the death marker | Clean view hides the guides and keeps the death marker |
| quiet walls keep the old shader | the quiet wall copy is rebuilt for the camera kind its shader is written for |
| phantom stair cells painted | Hiding cells of a flight paints exactly the others and tests rays against the whole flight |
| bank floor scale changed | floorScale, openings and phantom lists are the reviewed ones on every floor |
| Nighthaven opening back at drawn pixels | floorScale, openings and phantom lists are the reviewed ones on every floor |
| undrawn tunnel stairwell authored | Every authored stairwell stands in for a mined flight the app draws |
| bank crate pushed into the column | floor props stand clear of displayed walls, doors, hatches and stair flights |
| captures accept localhost | Private fixture origin only accepts bare numerical loopback URLs; Both capture scripts refuse a named or remote RENDER_URL |
