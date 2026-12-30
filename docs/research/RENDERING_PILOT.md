# Chalet Detailed 3D pilot

Implemented on base `36e5bbb73affb2e55678cd7b765e509a59fa4ace`. In Match Review, open **3D & Aim**, choose a playable Chalet encounter and select **Detailed** under **Rendering quality**. The camera toolbar still controls framing independently. The default is **Tactical**. Detailed applies to the active, opaque fitted basement and to eligible actors whose replay samples resolve to that floor. Stacked views retain Tactical lighting, fog and the ground grid. The stage reports partial coverage on the stack and inactive coverage on isolated upper floors. **Show room labels** starts on and can be turned off independently of quality, props and site markers.

**Current state (2026-12-28).** The first pilot's look was rejected. Props were rebuilt ([placement](CHALET_BASEMENT_PLACEMENT.md)) and then the scene around them: see [Scene rebuild](#scene-rebuild-2026-12-28). The table below describes the current code. The captures, pass counts and frame times in the sections between are dated records of the first pilot.

## What landed

| Work | Implementation |
| --- | --- |
| R00 · integration | The embedded and standalone encounter use the same quality state and the same Theater3D. The rendering switch preserves the shared round cursor and floor controls. Team Recap and Custom keep their existing MapModel defaults. |
| R01 · repeatable capture | [Browser capture](../../ui/scripts/render-quality.cjs) finds the real Match Review encounter, checks the fixture and open estimate, waits for the sheet and fonts, locks the camera and steps demand frames before taking PNGs. It can substitute either validated native round cache while leaving the indexed encounter intact. |
| R02 · saved-round evidence | [Round check](../../ui/scripts/render-quality-evidence.mjs) exercises the actual recap model and opening detector at 5 Hz and full rate. Calibration and independently aligned footage are separate work. |
| R03 · surfaces | Per-room floor regions traced on the sheet carry seeded poured concrete, stone block or tile with normals and roughness, plus grime and stains. Walls are plaster, stone block in the cellar, and boarded panels for breakable walls with hazard stripes on the cut cap. See [Scene rebuild](#scene-rebuild-2026-12-28). |
| R04 · props | 63 modelled props and 12 floor textiles. See [placement](CHALET_BASEMENT_PLACEMENT.md). |
| R05 · lighting | Isolated basement only: one shadow-casting key, sky/ground and fill lights, baked light pools, contact shading that follows timed cuts, screen-space occlusion and ACES tone mapping on capable GPUs. |
| R06 · figures | Close armor takes on darker panels on the existing animated rig, entering at 100 projected CSS pixels and leaving below 80. The asset uses the same body, stance, heading, ground origin, pick bounds and team markers. The basement player's captured pose still displays unknown stance. |

The textures are procedural or derived from the existing blueprint sheet. This work introduces no third-party model, texture pack or dependency. The finishes, bevels and armor panels are artistic choices. No static wall, fitted transform or decoder data was changed.

## Placement and timing

Match `8230d3118d69f230`, Chalet R9, build `10079330`, extractor `native_tracks/35`. The browser case uses the user's contact with the enemy on 2F (local index 50331). Its playable window is 114.563–129.063 elapsed. The basement player is in its indexed track through 123.785 s. The figure check uses them at 116 s, with the camera on the same side of the intact panel. The later duel of the player who crosses the opening ends at 132.897 s, so the 137.47 s crossing was verified in full-round data.

| Saved-round check | 5 Hz | Full rate |
| --- | --- | --- |
| Crossing player's track sample count | 458 | 2,207 |
| 116 s and 1 ms before the estimate | Charge pending, intact span | Charge pending, intact span |
| 1 ms after 120.968464 s and at 122 s | Gap, both jambs and side lintel | Gap, both jambs and side lintel |
| Estimated confirming crossing | 137.470323 s | 137.469613 s |
| Interpolated crossing XYZ at 137.47 s, in metres | 8.7615, −2.9490, −3.7000 | 8.7572, −2.9512, −3.7000 |
| Rewind from 137.47 to 116 s | Identical state and sampled point to first 116 s evaluation | Identical state and sampled point to first 116 s evaluation |

The feed label at 116 s is 0:29. The plant reset around 99.6 s keeps the displayed countdown separate from the elapsed cursor. The crossing locations differ by about 4.8 mm horizontally between caches at 137.47 s. That measures agreement between two samplings, without measuring game-world error. Physical gap shape and line of sight remain unverified.

## Captures and motion

The first capture pass is in ignored `out/render-quality/36e5bbb/R01/`. The pre-change build produced nine Tactical captures under `baseline`. The initial overhead setup was refitted once by the view, so use the locked oblique and side baseline images for direct comparison. The `5hz` and `full` folders each contain 22 post-change images and their manifests. Each rate covers two quality modes, three cameras at 116 and 122 s and rewind to 116 s, plus the Car Garage and selected-figure shots at 116 s. Across the 22 matched pairs, scene root positions and projected anchors agree within 1 mm and one CSS pixel. Opening guide counts also agree. The full-rate placement check found zero residual across 132 scene root observations. Of those, 80 projected within the image bounds. Neither count measures unobstructed visibility. Raw sampled height and displayed height are logged separately in `scene-evidence.json`. The two rates in the browser refer to the round evidence behind the estimates. The indexed actor tracks are shared.

The first art pass left hard dark patches in the floor sheet. Lifting the centre of the room finish gave the Wine Cellar a warmer continuous read and the Car Garage a cooler one. A close-angle probe put a wall in front of the basement player, so the final figure shot moves the observation camera to a clear angle while preserving their placement. The resulting comparison sheet is `full/comparison.png`. Rewind restored the recorded roots and opening guides. On full rate, the average absolute RGB change between first and rewind screenshots ranged from zero to 0.045 on the 0–255 channel scale. Some repeats differ around overlays and thin edges.

A second browser pass compared five surface rays per shot and checked badge visibility on the oblique views and the selected figure. The paused view stayed in place when quality changed. In ten toggles, the shader, geometry and texture counts settled without a rising trend. Tactical normally showed 55 geometries, 10 textures and 27 programs. Detailed normally showed 55, 11 and 29. A top-down switch unmounted the 3D canvas and controls. Blocking the Chalet sheet removed the Detailed slab finish while six actors and 16 opening guide instances remained at 122 s. See `parity/quality-switches.json` and `fallback/fallback.json`.

Three of the four locked oblique and side Tactical captures at 116 and 122 s were byte-identical to the original PNGs. The fourth had a mean absolute RGB delta of 0.008 on the 0–255 channel scale.

A short active-playback orbit used Edge 159 with SwiftShader on an Intel Core Ultra 9 285K. Browser viewport was 1920 × 1080 at DPR 1. The embedded drawing buffer was 1246 × 678 CSS pixels. The three four-second runs per mode logged browser CPU frame intervals. Median run p95 was 141.6 ms Tactical and 154.2 ms Detailed, with worst intervals of 162.5 ms and 183.3 ms. GPU timers were unavailable. The log is under `final/frame-times.csv`. These software runs exceed the 33 ms target and cannot qualify the hardware, full-duration gate. Baseline throughput was unavailable.

## Reproduce and release gates

Run a current production build against the saved-replay service, with the round decoded and Aim indexed. The capture harness uses the local server on port 8765 by default. `RENDER_URL` overrides it. With `RENDER_NATIVE_CACHE` set, use a trusted app at a bare numerical loopback origin such as `http://127.0.0.1:8765`. Injection allows only the main app frame at that origin and the exact match-native endpoint. The harness blocks service workers in cache mode and aborts redirects on the navigation, script and injection paths. `RENDER_SHOTS` selects the camera subset, `RENDER_STRESS=1` checks top-down and missing-sheet fallback, and `RENDER_BENCH_SECONDS` enables playback runs. Set `RENDER_HARDWARE=1` to let Edge choose its renderer and check the GPU string before comparing runs.

~~~powershell
npm.cmd --prefix ui test
npm.cmd --prefix ui run build
$sample = 'out/native/8230d3118d69f230-9b33a61ab240becffafe8005.json'
$full = 'out/native/8230d3118d69f230-full-d870d96bb648cc92a2a25314.json'
$env:RENDER_NATIVE_CACHE = $sample
node ui/scripts/render-quality.cjs out/render-quality/review2/5hz
$env:RENDER_NATIVE_CACHE = $full
node ui/scripts/render-quality.cjs out/render-quality/review2/full
node --experimental-strip-types ui/scripts/render-quality-evidence.mjs $sample $full
node --experimental-strip-types ui/scripts/render-quality-evidence.mjs $sample $full out/render-quality/e50331.json out/render-quality/review2/5hz
node --experimental-strip-types ui/scripts/render-quality-evidence.mjs $sample $full out/render-quality/e50331.json out/render-quality/review2/full
~~~

The UI suite passed 498 tests, including the new landmark bounds and close-range threshold tests, and the existing timed-opening, camera, stance, 2D and Recap tests. The production build passed with the existing chunk-size warning. Local Markdown link targets and Git diff whitespace checks passed. No Python files changed.

## Review corrections

The follow-up captures are under ignored `out/render-quality/review2/`. Edge 159 with SwiftShader played saved Chalet R9, build `10079330`, using the `native_tracks/35` 458-row and 2,207-row fixtures. Each rate has 30 regular stills, 15 matched mode pairs, and four labels-off PNGs. The indexed tracks supplied 180 scene roots per rate, with 112 anchors inside the camera frustum. The browser and saved-round checks use elapsed time.

| Check | Result |
| --- | --- |
| Floor coverage | The earlier saved encounter 50324 at 58.6 s supplies actors on B, 1F and 2F. All floors kept Tactical lights, fog and grid. Detailed drew basement armor and a Detailed slab while upper actors kept their Tactical material. With isolated 1F or 2F, the stage reported Detailed inactive and the close-range upper actors kept their Tactical material. |
| Private cache | Synthetic negative route tests covered foreign origins, pages and frames, redirect requests and responses, late navigation and failed responses. The browser accepted each expected local cache and used the exact endpoint. The negative tests used synthetic data without network calls. |
| Paused toggle | Both directions settled before any camera repositioning. Position, quaternion, projection and controls target stayed within `1e-6` in the logged comparisons. Floor, selected actor, elapsed cursor, preset and encounter window agreed. |
| Timed geometry and contact | At 120.967464 and 120.969464 s, rays through the live wall instances checked the gap and both jambs. The wall supports opened from x 7.39 to 9.39 m at y −2.95 m. The side view retained the lintel and the overhead view omitted it after the estimate. The actual shader contact mask cleared at gap centre and retained shading on the jambs. Rewind to 116 s restored the intact span and shading. Repeated contact readbacks varied by up to two alpha levels out of 255. |
| Independent labels | The room-labelled pass drew the label mesh by default. Two locked labels-off pairs use the same camera within each pair and save only the canvas using numbered filenames. Keep `room-recognition-key.json` separate when distributing the four images for scoring. |
| Window and door controls | The displayed basement window along x 12.40–14.18 m at y 22 m contributed contact shading at its base. The sampled doorway at (−1.80, −12.35) had zero mask alpha. |
| Wheel picking | The real wheel handler moved the camera around the untagged basement stair tread and each of the two jambs. Recovered pivots agreed within 1 mm with the corresponding rendered geometry and across modes at identical canvas pixels. |

The follow-up UI suite passed 501 tests. The production build passed with the existing chunk-size warning. Checked 623 local links across the ten touched Markdown files and ran `git diff --check`. A full-rate browser rerun with `RENDER_SHOTS=figure` and `RENDER_STRESS=1` confirmed that top-down mode unmounts the 3D canvas and that blocking the sheet leaves six scene roots and 16 guide instances at 122 s while the Detailed slab falls back. See `out/render-quality/review2/fallback/fallback.json`. The live geometry and texture checks establish rendered state in the indexed encounter. The later 137.47 s crossing remains a saved-round calculation.

The visual preference and tactical usability panel, feature-isolation matrix, full motion stress, hardware throughput, Clubhouse transfer and independent footage remain open. The saved-round check confirms the crossing estimate and rewind logic. Real breach geometry and camera-level player visibility remain unresolved.

## Final review follow-up

After the second independent review, global Detailed lighting now requires actual basement isolation. Follow without isolation retains Tactical lighting even when both fighters are downstairs. Recognition screenshots hide the mode chip. Use the replacement pairs in out/render-quality/final/{5hz,full}/room-recognition, as previous pairs exposed the preset. Manifests now name the estimated countdown modelDerivedFeedLabel. It is not a reading of the HUD. Tactical-only runs skip the new room-mesh assertion so the harness can target an older build. The original build was not rerun.

Private-cache substitution requires the exact file set, no extra query keys or repeated files, and matching response provenance hashes for every source. Synthetic negatives cover unexpected scope and stale hashes. Both saved-cache runs passed with RENDER_SHOTS=oblique, including Follow at 58.6 s, All, isolated upper floors, wheel pivots and labels-off captures. The first attempt timed out on a misencoded badge assertion, corrected before both reruns. All 501 UI tests and the production build passed with the existing chunk warning. The six focused tests passed again after the assertion correction. No further independent review followed these fixes.

## Scene rebuild (2026-12-28)

Since 2026-12-29 this scene is the Chalet [Detailed map pack](DETAILED_MAP_PACKS.md): the same renderer dresses any pack floor, the chip names the map and floor, and floor things are drawn moved outward by the [fitted floor scale](FLOOR_SCALE_FIT.md). The description and measurements below are of the Chalet-only build.

The orchestrating agent accepted the furnished props for the next stage; the user has not reviewed them. Flat floors, tan walls, no shadows and the analysis sheet outside the building still needed work. Everything below changes Detailed only. Published slab, wall and stair meshes keep their geometry, so picking, sightlines, openings and floor voids are what they were.

### Method

| Part | What it does | Code |
| --- | --- | --- |
| Floors | Room polygons in sheet pixels become a 4 cm region mask (finish, grime, indoors). A shader patch on the published slab samples seeded 512 px textures at world scale. Outside the footprint the sheet is discarded when the basement is isolated, leaving a plain dark void with a bevelled plinth. The printed furniture and rugs no longer show under the models. A needle-shaped spur in the published footprint, which painted as a bar floating north of the east stairs, is left out of the mask and plinth. | [regions.ts](../../ui/src/aim/theater/quality/surfaces/regions.ts), [textures.ts](../../ui/src/aim/theater/quality/surfaces/textures.ts), [shading.ts](../../ui/src/aim/theater/quality/surfaces/shading.ts), [plinth.ts](../../ui/src/aim/theater/quality/surfaces/plinth.ts) |
| Walls and frames | Plaster or cellar stone chosen by the room a face looks into, dark cut cap, skirting, damp gradient, boarded breakable panels. Door frames are dark timber and metal. | `shading.ts`, [MapModel](../../ui/src/aim/theater/MapModel.tsx) |
| Stairs | Four B to 1F flights are redrawn as treads fitted by hand to the mined cells: west U, snowmobile-room L, hall straight with its entry steps and landing, and east L. A redrawn flight's mined columns are not painted but are still ray tested. A mined column that no tread covers within 0.25 m stays drawn as a thin board or block, so no walkable cell disappears. Other mined flights keep their columns. | [stairs.ts](../../ui/src/aim/theater/quality/surfaces/stairs.ts) |
| Light | A floor-plane light map is baked on the CPU from 31 pools placed from the sheet, shadowed by the walls standing at the current time, so no light leaks and a cut re-bakes it. A directional key casts the only shadow map (4096 px, 1024 px on weak GPUs). A locally generated room environment feeds paint, glass and metal. | [bake.ts](../../ui/src/aim/theater/quality/lighting/bake.ts), [lights.ts](../../ui/src/aim/theater/quality/lighting/lights.ts), [SceneLighting.tsx](../../ui/src/aim/theater/quality/lighting/SceneLighting.tsx) |
| Grounding | Prop silhouettes and wall bases are drawn into a 1024 px contact texture that follows cuts and rewind. N8AO adds screen-space occlusion with 4x multisampling. | [contact.ts](../../ui/src/aim/theater/quality/lighting/contact.ts), [Occlusion.tsx](../../ui/src/aim/theater/quality/lighting/Occlusion.tsx) |
| Weak GPUs | A software renderer or a maximum texture under 8192 skips screen-space occlusion and uses the small shadow map. | [capability.ts](../../ui/src/aim/theater/quality/lighting/capability.ts) |
| Players | Lit figures that are not the focus go from 55% to 85% opaque with more team-colour glow, and close armour keeps more of its team colour. Tactical values return when the lit view ends. Position, stance and heading are unchanged. | [Theater3D](../../ui/src/aim/theater/Theater3D.tsx), [figure.ts](../../ui/src/three/quality/figure.ts) |
| Clean view | A button beside the rendering controls hides status chips, legend, room text, event badges, opening guides, aim rays, trails, glyphs, site markers and the navigation pad. Players and cut walls stay. **Exit clean view** or Esc returns. Time, camera, floor, selection and settings are untouched. | [EngagementView](../../ui/src/aim/EngagementView.tsx) |

The scene applies when Chalet B is the isolated floor. Otherwise the stage says **Detailed partial** or **inactive** and offers **Show Chalet B only**; it never changes the floor by itself.

The scene is all or nothing. It needs the expected sheet image, a loaded texture of the recorded size and every prop and surface built. While the sheet loads the chip says **Detailed loading…**. A missing or wrong-sized sheet, or a failed build, keeps the published slab, walls, stairs, furniture and lights and says **Detailed unavailable · published view** ([scene.ts](../../ui/src/aim/theater/quality/scene.ts)).

### Faults found while measuring, and fixed

- Every switch to Detailed left six textures on the GPU. Two causes: the occlusion composer is never disposed by its React wrapper, and prop materials kept the uniforms of the first finish. The composer is now disposed on unmount and the finish is built once per map.
- The frame containing a cut took 50 to 600 ms, mostly one blurred canvas stroke per wall. Strokes are now blurred in one pass at 1024 px; forced repeat cuts measured 8 to 14 ms. The first cut of a round also bakes new light layers (about 17 ms in a separate probe) and was not timed end to end after the fix.

### Checks

| Check | Result |
| --- | --- |
| `npm.cmd --prefix ui test` | 526 passed, 0 failed, 0 skipped. The [scene tests](../../ui/scripts/test-render-scene.mjs) and [prop tests](../../ui/scripts/test-chalet-props.mjs) check placement against sheet-pixel anchors written in the tests, stair coverage of mined columns, that decoration never answers rays (with a control ray that does hit), all-or-nothing fallback, and light-map upload on cut and rewind. |
| Deliberate breakage | 28 temporary faults in a throwaway copy each failed a named test: moved or flipped models and stairs, mirrored geometry, wrong room finish, moved light pools, a skipped texture upload and lost ray exclusions. |
| `npm.cmd --prefix ui run build` | Passed with the existing chunk-size warning. |
| Full GPU browser flow | Passed. Clean view hides 15 classes of overlay, each shown to be present first; Esc and the exit button return focus to the stage. |
| 6 s of playback | Software renderer: no framebuffer or renderbuffer created or deleted after warm-up, and no listeners added. Before the fix, 45 and 36 were created. |
| Missing, wrong-sized and slow floor sheet (`RENDER_STRESS=1`) | Passed. The visible scene, lights and renderer state equal Tactical; the published furniture is there and nothing claims Detailed. After the slow load completes, Detailed appears. The earlier check did not assert any of this. |
| Tactical pixels, software renderer, against the captures taken before the rebuild | 116 s and 122 s identical; rewind differs by 595 pixels of actor trails. |
| Tactical after a Detailed round trip, 116 s | The harness allows 0.5% of pixels above a delta of 8; the last RTX 5080 run had 0.07%. In the software renderer the edge pixels come from three.js sorting opaque meshes by material id, which changes which of two coplanar faces wins. The RTX legend-swatch difference is unexplained. |
| Ten quality switches | Geometry and texture counts flat: 75 and 33 in Detailed, 70 and 16 in Tactical. |
| Harness failures met and fixed | A badge assertion timed out when a coverage rule was briefly changed (rule reverted); uncapped runs compared identity badges before the frame loop placed them; canvas state was read before a new encounter's canvas mounted; a floor read ran before the canvas committed. Run logs were reused during the work, so the failing logs were mostly overwritten. Final logs are `w2/*-final.log`. |
| Not run | Python tests (no Python change), 2D pixel comparison (the 2D view's code is unchanged), a browser pass on a non-Chalet map, WebGL context loss or a display-scale change with the occlusion composer, any comparison with game footage, the five-person recognition check. |

### Measured cost

Measured before the review fixes (stairs, props, occlusion lifetime and prop matching changed since); not rerun, because this round of work excluded benchmarks.

RTX 5080, ANGLE Direct3D 11, 1920 x 1080 viewport, embedded stage 1246 x 679, headless Edge, three ten-second orbiting playback runs per mode. Rainbow Six was running on the machine during the runs.

| | Tactical | Detailed |
| --- | --- | --- |
| Forced frame with GPU readback: median / p95 / worst | 3.2-4.2 / 4.4-5.2 / 5.7-6.9 ms | 3.5-4.6 / 5.4-7.9 / 7.2-9.9 ms |
| `requestAnimationFrame` interval: median / p95 / worst | 21-25 / 25-33 / 54-58 ms | 21 / 25 / 29-42 ms |
| Draw calls, triangles (median frame) | 183, 7.8 k | 329, 408 k |

Frame intervals missed the 16.7 ms target in **both** modes, so this run does not show that playback holds 60 fps. An earlier headless run the same day measured a 16.7 ms median and 20.9 ms p95 in both, and a visible-window run 29 ms. The forced-frame cost says Detailed rendering fits the budget; what limits the interval is not identified.

### Captures and limits

Ignored `out/render-quality/rebuild/w3/`: `final/` holds 21 clean-view stills of the current code, `flow/` the assertion run and `stress/` the fallback run. The `w2/` folder, including `bench/`, predates the review fixes. Command:

```sh
RENDER_HARDWARE=1 RENDER_PROP_SHOTS=all RENDER_PROP_LOOKS=colour \
RENDER_NATIVE_CACHE=out/native/<full-rate cache of the pilot replay>.json \
node ui/scripts/render-quality.cjs out/render-quality/rebuild/w3/final
```

`RENDER_BENCH_SECONDS` runs the timing pass, `RENDER_HEADED=1` shows the window and `RENDER_UNCAPPED=1` lifts vsync (uncapped results were erratic and are not reported).

Finishes, colours, light positions, stair treads and every prop height are art direction or estimates from one overhead sheet. Nothing here says what a player could see or shoot through.
