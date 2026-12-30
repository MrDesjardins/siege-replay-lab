# Kanal Detailed-mode placement handoff

2026-12-29. The existing [Kanal pack](../../../ui/src/aim/theater/quality/maps/kanal/index.ts) covers four floors. Kanal is absent from the [production ready list](../../../ui/src/aim/theater/quality/maps/ready.ts). This record describes the local evidence and verification status. The pack is decorative and carries no collision, cover, or sightline evidence.
**Floor names.** Sheets 2 to 4 were renamed from 1F, 2F, 3F to B1, 1F, 2F when this branch was merged with
`main` (2026-12-29). The pack follows the new names. The text below uses the old ones.


## Sources and coverage

The pack points to the four local 1600 × 900 sheets `ui/public/blueprints/kanal-1.jpg` through `kanal-4.jpg`, in basement-to-3F order. The previous pass used enlarged crops, hand-read sheet anchors, the [published map fixture](../../../research/map3d/kanal.json), the [mined stairs fixture](../../../research/map3d/stairs/kanal.json), and the [Kanal inspection notes](../map-detail/kanal.md). The saved track library has two matching files, with 11 rounds and 51,882 position samples before floor-height filtering. Their game builds are unknown. Position overlays can show where saved samples conflict with a proposed footprint. Furniture identity, furniture height, and dynamic game state remain uncertain.

| Floor | Room polygons | Props (traced / inferred / low) | Floor scale | Prop triangles from earlier test output |
| --- | ---: | ---: | ---: | ---: |
| B | 1 | 0 / 5 / 2 | 1.03 | 14,964 |
| 1F | 14 | 14 / 20 / 18 | 1.02 | 127,980 |
| 2F | 20 | 19 / 28 / 27 | 1.03 | 189,604 |
| 3F | 14 | 17 / 11 / 12 | 1.02 | 158,922 |

Counts and scales were read from the current pack. A completed scale sweep and a quantified set of track conflicts were unavailable in the handoff. Treat the scale values as provisional. Roof has no pack entry.

## Verification

- The sheet identity, JPEG dimensions, SHA-256, and record consistency checks in the [focused suite](../../../ui/scripts/test-pack-kanal.mjs) passed on the current workspace. Both selected tests passed with zero skips. The previous run reported 10 focused tests and 19 Kanal-filtered generic tests passing. Its generic rows were `[1.03,"-","-","-","-"]` for B and 2F, and `[1.02,"-","-","-","-"]` for 1F and 3F.
- The shared UI typecheck reported an unused `Prop` import in [Villa's collection builders](../../../ui/src/aim/theater/quality/maps/villa/builders-collection.ts). It reported no Kanal diagnostics.
- Existing local captures in `out/render-quality/packs/kanal/` include a top view and cutaway on each floor, plus 34 close-ups. All four top views predate the last recorded edits to their source files. Existing sheet overlays for all floors are in `out/render-quality/maps/kanal/`. Final visual agreement, recognition without labels, and track conflicts remain unverified.
- The previous pass found a locker row obstructing a doorway, furniture over hatches, unsupported wall fittings, and objects outside plausible size ranges. The historical automated results followed those adjustments. An annotated in-game comparison and a live app check remain pending.
