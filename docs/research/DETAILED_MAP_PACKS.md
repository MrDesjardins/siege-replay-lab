# Detailed map packs

How to author, register, test and capture a map for the **Detailed** rendering quality. A pack is data plus prop builders for one map. It is decoration only: nothing in it is cover, sightline or collision evidence, and Tactical, 2D, replay positions and ray tests do not read it.

The contract is [pack.ts](../../ui/src/aim/theater/quality/pack.ts). The renderer is the rest of [quality/](../../ui/src/aim/theater/quality/).

## Which maps the app offers

A folder under `quality/maps/<slug>/` is not enough. The app offers Detailed for a map only when its slug is also in `READY_PACKS` in [ready.ts](../../ui/src/aim/theater/quality/maps/ready.ts). All fifteen packs (Bank, Border, Calypso, Chalet, Clubhouse, Coastline, Consulate, Fortress, Kafe, Kanal, Lair, Nighthaven, Oregon, Outback, Villa) are listed since 2026-12-29. An unlisted map shows the published view and no Detailed choice.

Add a slug only after looking at the map in the capture tool below, floor by floor. `previewPack` opens an unlisted pack for captures and tests; the app never calls it.

## Author a pack

1. Create `quality/maps/<slug>/index.ts` that default-exports a `ScenePack`: `map`, `builders` and `floors`.
2. For each floor, copy the published `floor`, `sheet`, `image` and `size` into `source`, with the sheet's SHA-256. If any of the first four differ at runtime, or the loaded image is another size, the floor stays published. The hash is checked by the tests only.
3. Trace everything in pixels of that sheet. Sheet up is world +Y.
4. Give every room and corridor a polygon in `rooms` (inner wall faces). `regions` set the floor finish and `walls` the wall finish, by room id.
5. Add `props`. A `kind` is either a [common kind](maps/COMMON_PROPS.md) or a key of the pack's own `builders`; a builder key must not repeat a common kind. `replaces` hides published furniture once the model is built. `height` is metres above the floor, or the mounting height for wall and ceiling items.
6. Add `textiles`, `stains`, `lights` (metres for `radius`) and `stairwells` (see [stairs.ts](../../ui/src/aim/theater/quality/surfaces/stairs.ts)).
7. Mark `confidence` honestly: `traced` for outline and identity, `inferred` when the identity is a reading, `low` when both are doubtful.

### Corrections a pack can declare

All are Detailed only and visual only. Published geometry, occlusion, sightlines and Tactical keep their values.

| Field | Use | Scaled by `floorScale` |
| --- | --- | --- |
| `floorScale` | Sheets are perspective views registered on wall tops. Floor props, textiles, light pools and stains move outward about the sheet centre by this factor and stop before leaving their room or crossing a displayed wall. See [the fit](FLOOR_SCALE_FIT.md). | — |
| `suppress` | Published furniture ids hidden with no model. | no |
| `phantomWalls` | Published wall segments that cross a model and are not on the sheet. Not painted. | no |
| `phantomStairs` | Mined stair cells that are not stairs on the sheet. Not painted. | no |
| `modelledStairs` | Mined cells a prop draws (a curved flight). Hidden only while props are on and the scene built, so the published boards come back without props. | no |
| `voids` | Where the floor is open. No floor is painted, and published slabs above a dressed floor are cut there, so the floor below shows when it is drawn. | no |
| `extraFloor` | Floor the published footprint leaves out. Painted like the rest; a region must cover it to give it a finish. Every traced room must end up painted (tested). | no |
| `unscaled: true` on a prop or textile | A floor record that stays at its traced pixels. Either the sheet already draws it where it stands (pillars cut at wall height at Bank, lab islands that would lie across used aisles at Lair), or the fit would push it into a column or over a hatch (three Bank records). The displayed-wall test still covers it. | no |

`floorScale` stops at room outlines and displayed walls, not at floor hatches or passages. After choosing a factor, check where the records land.

`PropRecord.color` is passed to the builder. A builder that does not read it (no common builder does today) gets its largest paint, wood or matte colour replaced after it builds.

### What the renderer leaves out or draws quietly

Display only. Ray meshes keep their geometry and material flags.

- **Hung lamps** (`hangingLamp`, `chandelier`, and `ceilingLamp` other than strip fittings, `variant % 3 === 1`) are not drawn. A test pins the ceiling kinds still drawn: strips, curved stairs, exosuit pods and the cargo arm. There is no ceiling, so they read as floating discs. Their light pool stays.
- **Stairs** on a dressed floor are neutral stone, not Tactical blue. A flight that does not lead into the floor (less than half of its cells at that level are on or within 0.5 m of the footprint or `extraFloor`) keeps only the cells inside those outlines.
- **Other floors on stage** draw their walls, sills, rails and stairs as thin grey copies. Their furniture, labels of uncertainty, hatch markers, opening frames and footprint outlines are hidden, and their slabs above the dressed floor are not painted. A pack's `phantomStairs` still apply to the floor they describe; `modelledStairs` cells show there, since the prop that replaces them is not drawn.
- While a floor is dressed the Detailed light rig is used, with no fog or ground grid.

### Heights and light

Every floor is drawn flat at its published base. Where saved tracks say a room is sunken, it still draws level; see [Known issues](../KNOWN_ISSUES.md). Light is baked, shadowless pools plus one fill. If a room reads too dark in a capture, raise the pool intensities in the pack.

## Register

The [registry](../../ui/src/aim/theater/quality/maps/registry.ts) finds `maps/*/index.ts` itself. Each pack is a separate chunk. Hovering over or focusing **Detailed** starts the pack, common builders and candidate active-floor sheet in parallel. If the browser saved a Detailed choice, these start as soon as the fitted map is available in 3D Match Review. A pack that throws while loading makes only its own map unavailable. A syntax or type error in any pack still fails the build for all of them.

## Fail-closed, per floor

A wrong sheet, a failed texture, a prop builder that throws, or a finish, stair or plinth that cannot be built returns the whole floor to the published view. This also applies after a step has already been shown. The chip reports a load after 250 ms, and reports when the floor is unavailable.

One floor is dressed at a time: the isolated one, otherwise the lowest floor on stage that the pack covers. Other floors draw quietly, as above. Tactical is unchanged.

The [floor loader](../../ui/src/aim/theater/quality/loader.ts) works in slices with an 8 ms budget between indivisible build operations. Surface pixels are generated in workers where supported. The floor on stage comes first. Slab, wall finishes, lights and stairs arrive together, with any models that stand in for a wall or stair. Large pieces follow, then small pieces and textiles. Records that replace the same published object appear together.

While Detailed is selected, idle slices build the other pack floors, prioritizing floors on stage and then nearby floors. A floor switch can take over an idle build or cancel it. The cache is bounded by the current pack and holds at most one furnished and one bare scene per floor, with a shared sheet and finish set per floor. Offstage floor textures and geometry release their GPU buffers and upload again when shown. When the map closes, the floor cache is disposed. The contact shade for each prop set is reused between cutaway and full-height cameras. When the Detailed rig first appears, the canvas briefly holds its last frame while Three.js compiles the rig's shaders, then returns to demand rendering.

## Test

```sh
npm.cmd --prefix ui test
```

While writing one pack, `PACK=<slug> node --experimental-strip-types --test scripts/test-detailed-packs.mjs` (from `ui/`) checks that pack alone and prints the rows to pin. Only the full run counts for a commit.

[test-detailed-packs.mjs](../../ui/scripts/test-detailed-packs.mjs) runs over every pack folder: records are consistent, no solid floor prop crosses a displayed wall at its drawn position, every traced room is painted, every floor builds, props do not take reference rays, and disposal is complete. It also covers a synthetic pack, the `color` fallback and the ready list. A pack may add `ui/scripts/test-pack-<slug>.mjs`; list it in the `test` script in `ui/package.json`.

[test-detailed-loading.mjs](../../ui/scripts/test-detailed-loading.mjs) checks step order, stand-ins, priority, takeover, cancellation, late failure, disposal and equivalence to the one-shot build on a three-floor synthetic pack.

It also checks, for every pack folder:

- `floorScale`, `voids`, `phantomStairs`, `phantomWalls` and `modelledStairs` match a pinned list per floor. A deliberate change updates the pin in the same commit.
- Every mined flight that leads up from a dressed floor and that the app draws is either redrawn by a stairwell, or has at least 90% of its cells hidden: by a phantom or modelled list, or because it is a stray flight (above) and they lie outside the floor. Up to 10% of its cells may still be painted, so look at the capture.
- Every authored stairwell stands in for a mined flight that the app draws.

**What the tests do not catch.** Each pack's anchor test holds a few landmark props at traced pixels that the pack's author read from the sheet. It does not check where the other records stand, whether the reading of the sheet was right, or where `floorScale` draws them. Only the wall, painted-floor and pack-specific clearance checks cover drawn positions. A pin shows that a list changed, not that it is correct.

The sheets under `ui/public/blueprints/` are local downloads that Git ignores. Without them, as in a clean checkout and CI, the sheet hash and size checks are reported as skipped, with the files named; the other assertions run.

Keep assertions on booleans, counts and short lists. Comparing whole meshes or masks has exhausted memory.

## Capture

The local service must be running on loopback; it supplies the maps and sheet images.

```sh
cd ui
node --experimental-strip-types scripts/render-pack.mjs kafe            # every floor
node --experimental-strip-types scripts/render-pack.mjs clubhouse:1F+2F # as follow mode draws two floors
node --experimental-strip-types scripts/render-pack.mjs lair:B,1F,2F,1F+2F
```

With no floor list, only single floors are captured; name `1F+2F` to see a pair.

[render-pack.mjs](../../ui/scripts/render-pack.mjs) builds a small [harness page](../../ui/scripts/pack-harness/main.tsx) that mounts the real 3D viewer in Clean view. It writes a clean-view cutaway, a top view, close-ups of the four largest rooms and one shot per void to `out/render-quality/packs/<slug>/`. Figures are players from the saved tracks at the moment with most of them on the floor.

Captures take turns through `out/render-quality/capture.lock`, so several authors can start them at once.

| Variable | Effect |
| --- | --- |
| `RENDER_HARDWARE=1` | Use the GPU instead of SwiftShader. |
| `RENDER_ROOMS=a,b` | Choose the close-up rooms. |
| `RENDER_BARE=1` | Blueprint props off. |
| `RENDER_GATED=1` | Leave the pack unlisted, as in the app, to check the published view. |
| `RENDER_URL` | Another service. It must be a numerical loopback origin (`http://127.0.0.1:<port>` or `http://[::1]:<port>`); `localhost` is refused. Both capture scripts apply this. |

`RENDER_PACK=<map[:floors]> node ui/scripts/render-quality.cjs [outDir]` does the same through the main capture script. The script refuses to start a browser while Rainbow Six runs or with less than 6 GB free.

The harness is not the app shell. It does not show the engagement panels, the quality chip or a decoded replay. The full app flow (cuts, rewind, keyboard, fallback) is covered for Chalet only, by [render-quality.cjs](../../ui/scripts/render-quality.cjs). On 2026-12-29 each of the twelve maps was also opened in the app on one saved match: every dressed floor was selected, with no page errors. [Loading times](#detailed-loading-measurements) are measured below; coming back to Detailed takes under 20 ms. Playing a saved duel with the frame cap off (RTX 5080, headless Edge, 1920 x 1080 page, Siege closed), the interval between drawn frames was 1.8 to 2.0 ms median and 2.1 to 2.5 ms at p95 in Detailed on Chalet B, Clubhouse 1F and Bank 1F, against 1.5 to 1.8 and 1.8 to 2.4 ms in Tactical. That is one machine; it does not cover slower GPUs or playing Siege at the same time.

## Detailed loading measurements

On 2026-12-29, a local Playwright harness opened a saved engagement on Chalet, Clubhouse, Bank and Lair in headless Edge at 1920 × 1080, with an RTX 5080 and Siege closed. The old and new UI bundles were served separately against the same local data service. Each run used a fresh browser and clicked Detailed without hovering over it first. The frame-gap probe sampled `requestAnimationFrame`, the long-task probe used `PerformanceObserver`, and the picture probe required the dressed plinth and a running canvas. Full completion also required the floor's ready chip. The second switch followed a six-second idle period.

The original browser CPU profile sampled roughly 950 ms in shader setup and linking at cold entry, with about 600 ms of main-thread texture synthesis and two placements of the same furniture records. A Node probe separated finish generation, light baking and scene assembly. In the staged renderer, the worker handles finish pixels, the loader places each floor once, and the viewer starts its rig shaders before the first dress draw. Driver work for first use and texture upload can still occupy a frame.

Medians of three runs, milliseconds. "Picture" is the first frame with furnishings, "complete" the ready chip, "freeze" the longest frame gap on the first choice, "switch" the longest frame gap on a floor change after the idle wait.

| Map | Picture before / after | Complete before / after | Freeze before / after | Switch before / after |
| --- | --- | --- | --- | --- |
| Clubhouse | 2583 / 925 | 2586 / 1648 | 1154 / 228 | 556 / 85 |
| Bank | 2885 / 1051 | 2887 / 1945 | 1327 / 232 | 474 / 161 |
| Lair | 2608 / 1031 | 2610 / 1725 | 1131 / 335 | 681 / 155 |
| Chalet | not comparable / 871 | not comparable / 1284 | not comparable / 221 | not comparable / 183 |

Chalet's saved engagement opens on an upper floor, which the old build did not dress. Typical cold-entry gaps were 0.22 to 0.34 s and most switch gaps were 0.15 to 0.18 s, above the 100 ms target. Finished Clubhouse, Bank and Lair pictures scored above 0.9997 SSIM against the old build. In a separate single run of each map, choosing **All** floors still paused for up to 0.8 s the first time.

A second probe explicitly selected the same entry floor in both builds and waited for the canvas to resume before counting the first dressed frame. These medians are in milliseconds. The entry sample was three runs per build, except for two staged Lair runs. The basement-to-upper-floor switches on Chalet are staged-only measurements because the old build did not dress the upper floors.

| Map and entry floor | Longest entry frame gap | Longest entry task | First dressed frame | Complete | First switch to dressed frame | After-idle switch to dressed frame |
| --- | --- | --- | --- | --- | --- | --- |
| Chalet B | 837 → 199 | 835 → 193 | 1851 → 688 | 1853 → 1121 | 202 staged only | 127 staged only |
| Clubhouse 1F | 968 → 196 | 961 → 195 | 2237 → 876 | 2237 → 1295 | 479 → 72 | 679 → 106 |
| Bank 1F | 1210 → 185 | 1201 → 184 | 2531 → 922 | 2533 → 1612 | 872 → 97 | 657 → 165 |
| Lair 1F | 1092 → 320 | 1087 → 318 | 2281 → 1153 | 2282 → 1704 | 832 → 138 | 788 → 117 |

In this probe, the longest staged entry task was 331 ms. The Chalet cold-entry profile sampled WebGL program first use (`getProgramInfoLog` during uniform lookup), light-bake preparation and prop/contact work. A Bank floor-switch profile also sampled texture uploads. In the matched Chalet B canvas captures, 233 of 1,101,338 pixels differed and the mean absolute RGB channel error was 0.0023 on a 0–255 scale. The capture artifacts and timing logs are local under `out/render-quality/`.

## Limits

- Every shape and height is a reading of one overhead sheet. No pack has been compared with game footage.
- Wall fittings stay in place when a breakable wall segment is opened in the viewer.
- The common builders ignore `color`; the fallback above recolours one material only.
- A newly selected floor may still show the published view while its Detailed scene is prepared. See the [loading measurements](#detailed-loading-measurements).
- On an upper floor, a flight arriving from below is drawn from its mined cells and looks jagged over an opening (Bank 2F main stair and lobby stair). Only flights starting on the floor are redrawn.
- Upper floors have no roof or exterior. Outside the footprint is empty, and only the lowest floor has a solid plinth.
