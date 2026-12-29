# Detailed 3D art direction and implementation guide

**Next production pass** - Follow the [Chalet basement rebuild](CHALET_BASEMENT_REBUILD.md) first. The two generic prop variants and color experiments below describe the initial pilot. They do not meet the new acceptance criteria.

The [Chalet pilot report](research/RENDERING_PILOT.md) records the implemented finishes and revisions after image review. The experiments below remain the review plan.

Companion to the [rendering plan](RENDERING_QUALITY.md). Proposed experiments for Match Review, December 2026. The code observations below come from source inspection. No visual defect, performance gain or match accuracy has been measured here.

## What the first scene should look like

Aim for a scale architectural model under soft studio light. Keep large planes quiet, give each room one memorable shape, and put the sharpest contrast on players, openings and current events. Start with the [Wine Cellar R9 fixture](WALL_STATE_RESEARCH.md#chalet-wine-cellar-round-9). Treat the following colors and measurements as art tests. They assert nothing about the actual finishes in Chalet.

| Locked shot | Desired read | Reject the pass if |
|---|---|---|
| Overhead, 116 s elapsed | Within a second, find the warm cellar beside the cool garage. Continuous narrow wall caps describe the route. The charge sits on an intact panel. | A material boundary resembles a wall, tiny grain competes with the charge, or a prop covers the approach. |
| Oblique, 122 s | The near wall fades, both jambs catch light and the floor continues through the estimated gap. A single reviewed landmark identifies the room with labels off. | A lintel, baked shadow or trim closes the cut. A hidden upper floor darkens the room. |
| Side, 137.47 s | Separate helmet, shoulders and forearms against the jamb. Read heading and team in silhouette with a small team accent. | Gear appears to lead the recorded player through the wall, the camera clips through a face, or a floating contact patch implies a floor. |

Repeat the sequence backwards. Record a slow orbit and a fast scrub in addition to stills. Look for shimmering stripes, crawling shadows, late texture swaps and a one-frame stale gap. A beautiful paused frame cannot pass the motion check alone.

## Baseline and experiments

[Theater3D](../ui/src/aim/theater/Theater3D.tsx) already requests antialiasing, demand rendering and DPR 1–1.5, with hemisphere light, two directional lights, fog and a player contact plane. [MapModel](../ui/src/aim/theater/MapModel.tsx) already loads sRGB plan textures with anisotropy, colors wall caps and footings in a shader, and instances wall segments. Preserve these as the control. Compare at the same viewport, camera, exposure, floor state and pixel ratio. Wait for assets and shader compilation before capture. The ready timeout alone does not establish either.

1. **Clay pass.** Temporarily use matte gray on all architectural faces. Keep cut markings and actors. Inspect doorway proportions, floor thickness, furniture scale, normals and contact points. File any geometry disagreement with its coordinates and reference. Never shift a wall or actor to make a shot compose better.
2. **Material pass.** Test muted cellar brown (#80695A), garage slate (#64717A) and pale warm wall caps (#B7B4A9) under the existing lights. Use a shared metric XY origin for floor UVs, with explicit rotation per reviewed region. For walls, derive horizontal distance along the original span and vertical distance from floor Z. Splitting a wall must preserve UV phase on both surviving pieces. Clip finishes with the actual floor mesh, including stair voids and hatch cuts. Use a neutral surface for unmapped areas.
3. **Surface response.** Start with roughness 0.8 for plaster and 0.55 for sealed wood. Reserve metalness for exposed metal. Load color maps as sRGB and normal, roughness and mask maps as data. Try one 1K tile per finish, mipmaps and the existing anisotropy cap. Compare under grazing light and in motion. Fade grain at distance and filter the procedural hazard stripe using its screen-space footprint before adding resolution. Retain a broad hazard band when individual stripes become subpixel.
4. **Light pass.** Return to clay. Aim a broad key consistently across the map, then reduce fill until adjacent faces separate while shaded players remain readable. Compare fog on and off at the same overhead framing. Add a short, soft contact gradient from active wall bases and reviewed prop footprints on the receiving floor. Rebuild only changed spans on cuts, seek and floor changes. Compare against the current footing shader to avoid double darkening. Try one bounded shadow map only if contacts still fail at the side angle. Never bake a removable wall into an immutable floor texture.
5. **Landmark pass.** Pick two well-supported objects from [furnitureParts](../ui/src/aim/theater/details/build.ts) and their reviewed source outlines. Preserve footprint, facing and height. First add gaps between supports and the top, then test a 5–15 mm edge bevel within the outline. Retain detail only if it changes silhouette or catches useful light. Instance repeated parts per floor. Decorative meshes must opt out of picking and analytical geometry. If the object identity is uncertain, keep its generic profile.
6. **Actor and overlay pass.** Fit close-range shells to the existing [joint hierarchy](../ui/src/three/humanoid.ts). Test graded armor panels, matte cloth and a small high-contrast shoulder marking. Start switching to the detailed mesh above 100 projected standing-height pixels and back below 80, using a fixed reference height so crouching cannot toggle detail. Keep one transform and pose for both meshes. Test standing, crouched, prone and unknown states. Never invent a weapon direction or movement cycle. Keep team shape cues readable in grayscale.
7. **Combine and subtract.** Compare control, material alone, light alone, detail alone and combined. Remove each expensive effect in turn. Keep it only if reviewers can point to a visible improvement at normal playback size and the combined scene passes the parent plan's timing targets. Leave bloom, depth of field, film grain and motion blur off during review.

## Integration checks

- Keep new resources scoped to Detailed. Invalidate the demand-rendered canvas on asset readiness, preset change and seek. Cancel stale loads, dispose owned GPU resources on replacement and restore the neutral fallback on load failure. Verify a paused view updates without dragging the camera.
- Validate ordinary depth testing and any through-wall overlay separately. [Shared layer helpers](../ui/src/three/layers.ts) can clear depth between passes. If used, compute contact effects before that clear and exclude labels and x-ray bodies from scene shading. Never interpret visible overlays as a line of sight.
- At fixed exposure compare ceiling-free cutaway, isolated floor, ghost floor and all floors. Inspect both ends of each opening and a neutral unmapped room. Verify unchanged hit targets by clicking identical screen points before and after decoration.
- Attach a contact sheet and motion clip under ignored out/ with shot ID, elapsed time, camera transform, renderer settings, source revision and cost per variant. Include a rejected variant and explain the tradeoff. Report missing evidence explicitly. Do not commit local captures.
