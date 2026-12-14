# Improving the 3D maps one floor at a time

**Implementation plan · 2026-12-13 · in progress.** Open the [27-map queue](MAP_DETAIL_QUEUE.md) for the floor assignments. Start with **Coastline 2F west deck**, **Clubhouse east stairs**, **Calypso 2F furniture** and **Hereford Roof**. Together they exercise a known low edge, a real climb, an existing table and a printed legend mistakenly turned into geometry. Prove each small change there before asking 27 agents to repeat it.

## Start a single assignment

The [map assignments](map-detail/README.md) include two inspection boxes per sheet and a lookup for every published stair fragment. The [research helper](../../research/map3d/detail_packets.py) produces clean and annotated local crops plus the matching geometry. A small agent can start with `python research/map3d/detail_packets.py coastline --task 2A`. The inspection tooling is available now. The first runtime reader and three of the four pilots (Coastline rails, Calypso furniture, Hereford suppression) are implemented under `ui/src/aim/theater/details/`; the [latest coverage table](../BLUEPRINT_PROPS.md#current-coverage-by-map) lists 311 raised sections on 101 sheets and nine flat marks. All 103 sheets have at least one detail. Extend sparse rooms first and keep the Kanal B landing and Hereford roof ridge flat until stronger evidence arrives. Equal-height stair cells are joined across the published set. Automatic object extraction and the [Clubhouse handrail](map-detail/clubhouse.md#stair-run-read-2026-12-13) remain open.

## What exists

At `ff8ec75`, [the catalogue and loader](../../map3d.py) give 103 floors, 6,685 solid and 1,955 breakable spans, 413 window records, 408 hatch records and 238 published stair fragments. These counts describe the artifacts, not the buildings. The [stair audit](MAP3D.md) reports 233 in a fresh cache pass because Kanal differs by five. Keep that discrepancy open. [Calypso and Lair](../BLUEPRINT_PROPS.md) supply nine raised traces and seven flat marks between them. Count adjoining sections individually.

- [MapModel](../../ui/src/aim/theater/MapModel.tsx) gives most walls the same capped height per view, cuts windows, draws hatch symbols and fills each mined tread cell down to the lower slab. A rail drawn on top of a tall wall still looks like a wall.
- [mapSurfaces](../../ui/src/aim/theater/mapSurfaces.ts) quantizes rises around 0.2 m, derives upper holes from high cells and handles the Coastline patch. Its stair data also supports foot placement and [rappel logic](../../ui/src/roundRecap/rappel.ts). Keep visual refinements downstream of those computations.
- [interiorReference](../../ui/src/aim/theater/interiorReference.ts) projects hand traces with the slab triangles and also accepts world-space API objects. Preserve both paths, the hint, ambiguous marks and the existing interior switch. [Aim](../../ui/src/aim/theater/Theater3D.tsx), [Recap](../../ui/src/roundRecap/Stage.tsx) and [Custom](../../ui/src/custom/CustomScene.tsx) consume scene geometry differently. A material change alone can affect picking or fading.

**Goal for each floor** — preserve the plan silhouette, reveal air where an open guard is supported, show the shape and support of substantial fixtures, and make the transitions between levels legible. Stop at the detail visible in the sources. Track unknowns explicitly. No new claims about destruction, collision, visibility, materials in play or exact heights. No live process data.

## Dispatch order

One integrator owns shared code and tests. Floor agents own one floor file each. One owner takes a whole connected stair or bridge, keyed to its lower or originating floor, and records the destination. The other floor references its ID. Do not have two agents implement opposite halves. All paths and commands below refer to the repository root. Names for new files and tools are proposals.

| Order | Owner and output | Dependency and exit test |
|---|---|---|
| 0 | Integrator freezes map, sheet and UI baselines. Save photos of the existing renders locally, plus map JSON hash, image hash and registration status. | All 103 sheet keys accounted for. Record missing assets. A second run on the same inputs yields identical counts. |
| 1 | Tool author extends the existing packet helper with the remaining overlays and candidate extraction below. The eight reviewed legend masks now provide positive examples. Use Close Quarter as a negative control. | Check both an unregistered and a rotated fitted sheet. Reviewers can toggle detected spans and read a pixel without estimating from a thumbnail. |
| 2 | Implemented the reader, projector and fallback. Keep Calypso and Lair migration tests passing when adding profiles. | Existing table vertices, marks, IDs, colors, API objects, counts and disabled view match the baseline. No new details yet. |
| 3 | Give separate small tasks to the rail, stair and furniture implementers. Integrator alone wires their pure output into MapModel. | Four pilots below pass. Freeze examples, validators and screenshot views before mass authoring. |
| 4 | Fitted wave A — Coastline, Clubhouse, Calypso, Lair, Chalet, Bank. Then wave B — Consulate, Kafe, Nighthaven, Oregon, Villa, Kanal. | First finish one focal area per map. Then finish every floor sweep. Hold disputed sections individually. Kanal stair changes wait for sidecar review. |
| 5 | Standalone wave A — Hereford, Close Quarter, Fortress, Plane, Skyscraper, Theme Park, Stadium Alpha and Bravo. Wave B — Border, Emerald Plains, Favela, House, Outback, Tower, Yacht. | Pixel inventories can start at order 0. Use a standalone preview only for new detail on these maps. Preserve existing replay fallbacks. Outback and Alpha are approximate, the other 13 unregistered. |
| 6 | Reviewer signs off per map, then integrator runs the cross-map audits. | Every floor has an inventory, review disposition, checks and remaining evidence needs. Report standalone, replay-reviewed and footage-confirmed totals separately. |

A new fit is a separate assignment following [registration and alignment checks](MAP3D.md). Revalidate scale, elevations, wall matches, sidecars and placements after a refit. Never run a global rebuild to add one furnishing.

## Build once for all agents

### A. Local inspection and candidate extraction

Extend the packet helper for arbitrary crops and candidate detection, or wrap it in `research/map3d/detail_audit.py` using [imaging](../../research/map3d/imaging.py), [existing extraction](../../research/map3d/extract.py) and `map3d.load_map`. Proposed invocation after implementation is `python research/map3d/detail_audit.py bank --sheet 2 --center 690 405 --radius 100`. With no center, cover the full sheet. Output only to `out/map-detail/<slug>/<sheet>/`.

1. Resolve floor by sheet number and check its name and image against MAPS. Validate 1600 × 900. Record SHA-256 of the image, geometry and optional stairs. A changed digest triggers review. Do not infer floor order from filenames. For missing artwork see [the fetcher](../../research/fetch_blueprints.py), e.g. `python research/fetch_blueprints.py bank` for a missing Bank set.
2. Save a clean crop, a 4× nearest-neighbor crop with original pixel ticks, a matching adjacent-floor crop where aligned and a switchable overlay. Never resample stored coordinates. Overlay solid and breakable spans with thickness, stable endpoint labels, window lengths, hatch bounds, footprints, existing props, stair heights, openings and balcony masks. Distinguish raw detections from UI-filtered geometry. Use inverse registration for diagnostics, slab projection for drawing. Check corners, diagonal seam and one interior landmark to within one source pixel.
3. Identify the legend by its repeated swatches and text, then confirm a per-sheet exclusion polygon. Mask symbols, hatch graphics, broad diagonal overlays and out-of-building scenery in the **candidate** pass. Keep excluded regions visible for human review of terraces and detached structures. Do not globally crop the bottom right. Hereford Roof should flag six solid spans, one breakable and one hatch. A real nearby building edge must survive. Route corrections to generated base data through a separate extraction review with baseline overlays.
4. Within each region, find closed contrasting contours, oriented rectangles, short repeated parallel lines and narrow lines alongside a void. Run separate passes for raised-object leads and edge leads. Merge duplicate boxes by overlap, preserve distinct adjoining sections and rank by closed outline, repeated shape, edge contrast and adjacent-level support. Penalize wall ink, continuing floor patterns and icon overlap. Emit a numbered contact sheet and JSON with bounds, cues and flags. Never turn a score directly into a mesh.
5. Label the four pilots manually before tuning. Include hard negatives such as pool water, red stripes, patterned rugs, trees, legend and shadow. Count found, missed and false leads by class on held-out Bank and House crops. Compare time spent reviewing to hand tracing. Disable noisy proposals while retaining manual entry. A helper that misses every chair cannot certify an empty room.
6. For fitted maps optionally join local saved samples by floor band and elapsed time. Report distinct rounds, tracks, vertical offsets, same-height crossings and missing coverage separately. Keep samples under ignored output. A crossing prompts inspection for a route, elevation difference, registration error or movable object. Absence of crossings proves nothing.

### B. Authoring contract

Add one small file per sheet, e.g. `ui/src/aim/theater/details/coastline/2.json`, and a single shared loader. Prefer a build-generated static registry compatible with Node tests and the UI bundle. Reject duplicate keys. Load only the active map’s geometry into Three. Keep source pixels in files and derived meters in memory. Do not extend the replay API for these visual annotations.

Example proposed record adapted from the existing Calypso trace. Use as a migration test, never add a second copy.

```json
{
  "version": 1, "map": "calypso", "sheet": 3, "floor": "2F",
  "image": "/blueprints/calypso-3.jpg", "size": [1600,900],
  "items": [{
    "id": "green-billiards-table", "profile": "table",
    "label": "Billiards-like table", "status": "inferred",
    "outline": [[1017,402],[1031,402],[1033,404],[1033,428],[1031,430],[1017,430],[1016,428],[1016,404]],
    "heightM": 0.72, "heightBasis": "schematic", "color": "#638b6b",
    "cue": "Green inset enclosed by contrasting trim on the warm floor"
  }]
}
```

- Key by slug, sheet and stable local ID. Match the exact image and floor. Record digests in a generated review manifest. For a line use `path` with ordered points instead of `outline`. A replacement also needs original kind, original projected endpoints, thickness, target subinterval and reviewed source fingerprint. A stair needs named adjacent floors, run endpoints, width, landing outline, exposed side and linked fragment evidence. Keep geometry evidence and height evidence distinct.
- Store ambiguous, rejected and deferred candidates with reasons in a small per-map ledger under `docs/research/map-detail/`. Ambiguous visible marks stay flat. Rejected and deferred records draw nothing. A reviewer may approve an inferred low proxy from a clear bounded outline. Require corroboration of an open edge before suppressing an existing wall, such as independently labeled imagery of that exact edge. Preserve hypothetical alternatives in local preview.
- Validate finite in-bounds points, positive area, winding, self-intersection, duplicate vertices, nonzero line runs, height bounds, color, floor pairing and matching hashes. Reject invalid records in tests. At runtime skip only unsafe detail and retain the original render. Share the triangular projector with interiorReference. Test both sides of the diagonal on a skewed quadrilateral. Avoid moving the existing Coastline patch during refactoring.
- Compile once per map and revision. Batch repeated feet, posts, treads and seats by floor and material with instancing. Share materials and release buffers on map change. Avoid per-frame tracing, new image downloads, per-object labels and cast shadows for small parts. Use muted sheet colors, visible gaps, subtle edge contrast and the existing fade conventions. Simplify distant shapes before losing actor legibility.

## Four pilot tickets

### R1 — Coastline west edge and partial walls

1. In `coastlineBalcony`, use the existing five deck segments as the trial path. Start with the current 0.85 m top as a visual estimate. Draw a slim continuous cap, end posts, shared corner posts and evenly spaced intermediate posts. Use a low filled base only where indicated. Leave an actual gap between posts. Do not close the polygon across entrances. Compare an open version and low solid version at eye level. The existing name “rails” alone cannot prove construction.
2. For other floors classify each candidate as full wall, low opaque parapet, open guard, sloped banister, glazing, trim or unknown. Distinguish a solid lower panel with open top from a fully open rail. Check both sides, the floor below, stair direction, rail termination and door gaps. Never shorten every thin wall. Treat unresolved glass as unknown.
3. Match a reviewed trace to exactly one original solid span in pixel space, accepting reversed endpoints. Start with ≤1 px endpoint drift and ≤1 px thickness difference. Reject multiple matches, changed source, crossing windows, breakables, adjacent protected openings or conflicting edits. Project cut endpoints onto the segment and sort parameters. For a synthetic 10 m wall with a 3–7 m guard, keep full spans 0–3 and 7–10, preserve thickness, and emit only one 4 m replacement. Test reversed, touching, overlapping and zero-length intervals.
4. Apply to a display copy after existing balcony exclusions and before WallSet batching. Never mutate map walls or remove a parent just because its midpoint is near the trace. Rebuild window associations only if verified unchanged. Keep structural changes independent of the furniture toggle. Supply a baseline switch for review.
5. Preserve original analytical inputs and point-pick surfaces. Separate query geometry from replacement visuals where needed. Check the actual Aim ray lists, Recap room-surface flags and Custom picks. Avoid invisible full-height occlusion of labels by tracing visual occlusion separately. If these consumers cannot be separated safely, keep the variant in preview. Verify both ends, no double wall and no posts bridging a doorway.

### S1 — Clubhouse east stair and landing

1. Use [the saved stair tests](../../ui/scripts/test-aim-review.mjs) and the queue coordinates. Plot cells by height on both sheets. Separate ascent, flat turn and next run. Treat single climbs, isolated roof fragments and conflicting elevations as review-only. Group spatially continuous fragments only with compatible direction and height. Do not bridge sample gaps.
2. Fit a centerline per straight run, project observed cells along it and check monotone tread order. Use supported side boundaries for width. Where the entire rise is supported, derive a step count from slab difference and existing rise, then space tops to land flush. For partial evidence retain original cells. Compare new tops against the original tread lookup at every covered cell. Reject any displacement over one existing rise or a new unsupported end.
3. Trial thin tread boxes, short risers, a separate level landing and sloping side supports. Leave the underside open only if supported. Follow the incline with the handrail, keep posts vertical, turn on the landing and stop before entrances. Never add a second rail against an enclosing wall by default.
4. Keep current holes first. If a convex hull cuts across a switchback, test one simple reviewed opening that preserves the inner island or separate disjoint polygons. Reject holes outside the slab, through hatches, intersecting the deck mask or overlapping another opening. Retain safe existing geometry on triangulation failure. Do not infer a hole from a dark rectangle.
5. Compare lower-only, upper-only, both, ghost and hidden states. Check ascent and descent from above, below and alongside. No floating last step, slab through the torso, sealed landing or duplicate columns. Assert unchanged `visualFootZ`, `stairTread`, floor selection and rappel results. Repeat on Chalet and the Lair overlap before generalizing.

### F1 — Calypso furniture kit

Use the example table and adjoining fixtures. Match extents before adding bevels. Keep orientation in the footprint, never replace a rotated polygon with its axis-aligned bounds. Suggested dimensions below are drawing defaults in meters for trials, never measured game dimensions. Retain existing heights first.

| Cue to verify | Geometry recipe | Reject or simplify when |
|---|---|---|
| Enclosed work surface or table | Thin top, inset supports, open knee space. Trial 0.72–0.80 high. | Pattern continues into floor, or legs would fall outside the outline. |
| Seat, sofa, bench or bed | Low pad around 0.45, separate back only on a supported side, group repeated seats. | Facing unknown, omit back. No bounded silhouette, keep flat. |
| Counter, island or bar | Split elbows into runs with a common top around 0.9 and recessed base. | A passage crosses the elbow, or the cue is merely a border. |
| Cabinet, rack, shelving or partition | Use a shallow plinth and visible shelves or simple panels. Require height evidence before tall forms. | A wall, window, bright stripe or dark shadow explains the shape. |
| Column, planter, tank, machinery, crate or vehicle | Use one oriented box or low-sided cylinder and one distinctive inset or ring. | A light pool, map symbol or background vehicle is the only cue. |
| Balcony, curb, duct, ramp, roof lip or awning | Trace a separate bounded patch, centerline or edge with supported ends. Check ownership on both sheets. | Pitch or underside uncertain, retain a flat outline. Never invent a connecting slope. |
| Door, window, hatch, arch or interior opening | Match existing span and gap first. Add jambs, sill or trim only with clearance. | No dynamic state evidence, leave closure unknown. Never infer a hole from a furnishing. |

Check the original six Calypso and three Lair raised traces, all seven ambiguous marks, the table crossing above slab height and the pool rejection. Use [the existing reference tests](../../ui/scripts/test-replay-3d.mjs). Interior off removes all new furniture. No new meshes in the event, camera or pick lists.

### X1 — Hereford printed key

Inverse-project all seven roof spans and the hatch. Compare to the key crop in the queue. Save a regression fixture of coordinates and expected classifications without embedding artwork. Demonstrate that a mask removes key candidates while preserving a genuine wall and hatch elsewhere. Compare other sheets with different legend positions and no legend. For any upstream correction use an isolated trial, compare span changes and registration, and review every affected sheet before publication. Never compensate with invented roof geometry.

## Repeatable task for a small agent

Copy this brief, filling in the map, sheet and one region. Use the existing detail registry for supported profiles. Return pixel traces and evidence for unsupported shapes.

> Read the project entry points, your map in the queue and the relevant pilot. Work on **[slug / sheet / region]** only. Open the clean crop and current overlay. Inspect one structural edge or one group of up to five related props. Trace at original resolution. Record the cue, alternative explanation, source, floor, ID, height basis and decision for each. Compare neighboring floors, existing spans, gaps, tracks if available and the current render. Use only approved profiles. Run the packet helper and focused tests. Use the proposed validator when available. Return the changed file, local comparison paths, counts, unresolved questions and next unreviewed region. Keep shared code, fits and generated geometry untouched. If blocked, document the evidence gap and continue the next independent candidate.

**Full sweep after the first crop**

1. Divide the 1600 × 900 sheet into eight columns and five rows of 200 × 180 pixels, numbered A–H left to right and 1–5 top to bottom. Review with 20 px overlap. Assign a feature to the tile containing its center, breaking ties toward the upper left. Record contiguous background ranges in one entry. Do not skip exterior decks or detached wings.
2. First walk boundaries clockwise, then every internal wall junction, opening, change of height, stair pair and landing. Compare the layer above and below. Check both sides of each apparent barrier. Next inspect large furniture, then repeated small fixtures, then roof or exterior features. End with a texture-only review for missed shapes. Include an explicit no-change reason for sparse floors.
3. Log one line per group using `tile | id | pixel bounds | class | source cue | conflicting evidence | decision | check | next action`. Track all 40 tiles, candidate dispositions and every published stair fragment by pair. Count repeated modules separately from the number of accepted groups. Avoid quotas for raised objects.
4. For disputed guards or stairs, state the exact missing view, map revision, floor, direction, nearby landmark and elapsed round interval if known. Follow the [capture checklist](../CUSTOM_MATCH_CAPTURE.md) for supplied controls. Keep source annotations, saved matches and independent footage distinct. A replay track does not establish the shape of a banister.

## Verification and release

Run from the root for the implementation changes that apply. The packet helper is available. The candidate detector and runtime annotation validators still need to be built.

```powershell
node --experimental-strip-types --test ui/scripts/test-aim-review.mjs ui/scripts/test-replay-3d.mjs
npm.cmd --prefix ui test
npm.cmd --prefix ui run build
python -m unittest discover
python research/map3d/stairs.py --check --json out/map3d/stairs-coverage.json
```

- **Per task** — deterministic validation plus a positive and negative fixture. Compare the same camera, floor, time, zoom and toggles before and after. Save plan overlay, oblique, low side and adjacent-level views under ignored output. Check for clipping, doubled edges, flicker, mirrored pieces, overbright props, occluded actors and false gaps. Annotate unmatched candidates.
- **Per map** — compare baseline hashes and semantic inputs, all floor states, interior off, cutaway, missing texture, invalid record and stale registration. Record count of reviewed tiles, proposed, accepted, flat, rejected and unresolved groups, plus stair fragments checked and remaining conflicts. A map may finish standalone review with replay validation still pending.
- **Integration** — exercise Aim and Match, Custom picking, Team Recap playback and a downloaded clip at matching elapsed times. Verify unchanged player coordinates, event times, surface picks and analytical results. Test a dense view and a sparse view for 30 seconds each at a fixed viewport after warm-up, three runs before and after. Record median and p95 frame time, draw calls, triangles and memory after repeated map swaps. Proposed review trigger is over 10% p95 regression or continuing resource growth. Batch, simplify or defer the expensive profile, then repeat.
- **Handoff** — update the map ledger, [prop evidence](../BLUEPRINT_PROPS.md), [geometry research](MAP3D.md), [issues](../KNOWN_ISSUES.md) and [status](../STATUS.md) as applicable. Separate automated checks, visual inspections, saved-match checks and independent confirmation. Revert a bad sheet by disabling its records and verifying the original view returns. No map is complete merely because its starter row was attempted.
