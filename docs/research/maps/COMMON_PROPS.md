# Generic furniture library (`CommonKind`)

Procedural models every Detailed map may use by name. Code: `ui/src/aim/theater/quality/props/common/`.
Decoration only: nothing here is cover, sightline or collision evidence. Status: all 60 kinds are implemented and
automated-tested, and checked on isolated contact sheets. They have not been checked inside a map or against game
footage.

The archive-box shelving variant has folded steel shelf lips and cartons with separate lids and handholds. These are
generic decorative details, not evidence of exact in-game contents. The change is covered by geometry and budget tests;
a fresh Border 2F Archives capture showed the racks flanking the clear window. Independent footage comparison remains pending.

## Read this before placing a prop

- **L is depth (back to front), W is width.** `from -> to` is the depth axis. A sofa is about L .95 x W 2.1, a bookshelf
  L .35 x W 1.2, a painting L .06 x W 1.0. Do not swap them. A bed, bathtub, pool table, piano and vehicles use L as their length.
- **+X (toward `to`) is the front.** The back that goes against a wall is at `from`.
- **Floor items: H is the whole envelope.** Nothing pokes above it. Tables, desks and counters keep their top at a normal
  height (`min(standard, H)`) and only draw things on top when H leaves room, so `desk` H .76 is bare and H 1.2 is dressed.
  Give rooms the extra headroom.
- **Wall and ceiling items: H is where it hangs, not how big it is.** The back is at `from`. The per-kind rule is in the table.
- **The builder never sees `mount`**, so wall versus floor is chosen by the variant (`tv` 1, `cabinet` 3).
- `variant` wraps: `variant % count`. Same record, same model, every time.
- **No common builder reads `color` yet.** `Size` carries it; the renderer recolours one material after the build.
- Footprints inside the range below are tested. Outside it a model still builds but may look wrong.

## Kinds

<!-- kinds:start -->
| Kind | Variants | Typical L x W x H | Range | H and facing |
| --- | --- | --- | --- | --- |
| `table` | **0** wood plank, **1** steel workshop, **2** dining with cloth, **3** dark conference | 1.4 x .85 x .76 | .6 x .6 x .65 to 2.6 x 1.3 x 1.1 | Top at min(.76, H). Set H .9 or more to get things on the table. |
| `roundTable` | **0** wood pedestal, **1** cafe metal, **2** dining with cloth | 1 x 1 x .9 | .6 x .6 x .65 to 1.8 x 1.8 x 1.1 | Top at min(.76, H); H .9 or more dresses it. |
| `coffeeTable` | **0** wood with shelf, **1** dark metal frame, **2** rustic trunk | .6 x 1.1 x .55 | .4 x .6 x .3 to .9 x 1.6 x .7 | Top at min(.45, H); H .52 or more dresses it. |
| `desk` | **0** office with laptop, **1** wood executive, **2** steel field desk | .75 x 1.5 x 1.2 | .55 x .9 x .68 to 1 x 2.2 x 1.3 | Sitter side is +X. Top at min(.76, H); H .76 = bare, 1.2 = lamp, screen and papers. |
| `monitorDesk` | **0** office dual screens, **1** gaming rig, **2** security console | .8 x 1.6 x 1.3 | .6 x 1 x 1.1 to 1.1 x 2.6 x 1.6 | Sitter side is +X, screens face +X. H is the top of the screens. |
| `chair` | **0** wood ladder-back, **1** plastic stacking, **2** leather dining, **3** steel folding | .5 x .5 x .92 | .4 x .4 x .8 to .65 x .65 x 1.1 | Sitter faces +X, backrest at -X. H is the backrest top. |
| `officeChair` | **0** black mesh task, **1** leather executive, **2** grey fabric no arms | .65 x .65 x 1.1 | .5 x .5 x .9 to .75 x .75 x 1.35 | Sitter faces +X. H is the backrest top. |
| `stool` | **0** padded bar stool, **1** wood, **2** steel industrial | .4 x .4 x .7 | .3 x .3 x .4 to .55 x .55 x .85 | H is the seat top. |
| `sofa` | **0** grey fabric, **1** brown tufted leather, **2** teal velvet, **3** red rustic | .95 x 2.1 x .85 | .75 x 1.2 x .7 to 1.2 x 3.2 x 1.1 | L is the depth (~.95), W the length. Seats face +X, back at -X. |
| `armchair` | **0** leather club, **1** fabric wingback, **2** mustard modern | .9 x .9 x .95 | .7 x .65 x .75 to 1.1 x 1.2 x 1.2 | Faces +X. |
| `bench` | **0** wood slats, **1** locker-room steel, **2** upholstered | .5 x 1.6 x .85 | .35 x .8 x .4 to .7 x 3 x 1 | W is the length. Seat at min(.45, H); a backrest at -X appears when H is .7 or more. |
| `bed` | **0** hotel double, **1** rustic quilt, **2** steel cot, **3** bunk | 2.05 x 1.5 x 1.1 | 1.8 x .8 x .5 to 2.3 x 2.1 x 1.8 | L is the length, headboard at -X, foot at +X. H is the headboard top; bunk needs H 1.5 (below that variant 3 is an olive army cot). |
| `nightstand` | **0** wood, **1** white, **2** dark two-drawer | .45 x .5 x .95 | .35 x .35 x .45 to .6 x .7 x 1.1 | Faces +X. Top at min(.55, H); H .9 adds a lamp. |
| `wardrobe` | **0** wood panel doors, **1** white sliding mirror, **2** antique armoire | .6 x 1.5 x 2.1 | .45 x .8 x 1.7 to .75 x 3 x 2.5 | Doors face +X. |
| `dresser` | **0** wood, **1** white, **2** dark with mirror | .5 x 1.2 x 1.3 | .4 x .8 x .7 to .65 x 2 x 1.6 | Drawers face +X. Top at min(.85, H); headroom gets ornaments, and H 1.25 or more gives variant 2 its mirror. |
| `bookshelf` | **0** wood, **1** white with ornaments, **2** dark library, **3** office binders | .35 x 1.2 x 2 | .25 x .6 x .9 to .6 x 3 x 2.6 | L is the depth (~.35), W the length. Open side faces +X. |
| `openShelving` | **0** steel warehouse, **1** wood pantry, **2** archive boxes, **3** pots and pans | .5 x 1.5 x 2 | .35 x .8 x 1 to .9 x 3.5 x 2.6 | L is the depth, W the length. Stock is inside H. |
| `filingCabinet` | **0** grey, **1** beige, **2** olive | .65 x .5 x 1.32 | .5 x .35 x .7 to .75 x 1.6 x 1.8 | Drawers face +X. Wide footprints become a row. |
| `locker` | **0** blue, **1** grey, **2** red | .5 x 1.2 x 1.9 | .4 x .35 x 1.5 to .6 x 3 x 2.2 | Doors face +X; W sets the door count. |
| `cabinet` | **0** wood sideboard, **1** steel storage, **2** open dish hutch, **3** wall cupboard | .5 x 1.1 x .9 | .3 x .5 x .7 to .65 x 2.4 x 2.1 | Faces +X. Variants 0-2 stand on the floor, H overall. Variant 3 hangs on the wall: H is its centre. |
| `counter` | **0** reception, **1** painted shop, **2** steel lab, **3** stone-top wood | .7 x 2 x 1.35 | .5 x .8 x .85 to 1 x 5 x 1.6 | Customer side +X, staff side -X. Top at min(1.05, H); headroom gets till, screen and papers. |
| `kitchenCounter` | **0** white modern, **1** wood rustic, **2** stainless commercial, **3** green shaker | .65 x 2.4 x 1.25 | .55 x .6 x .85 to .8 x 5 x 1.5 | Doors face +X. Worktop at min(.92, H); H 1.25 adds kettle, jars, boards. |
| `kitchenSink` | **0** stainless double, **1** white farmhouse, **2** commercial deep | .65 x 1.2 x 1.2 | .55 x .6 x .85 to .8 x 2.4 x 1.5 | Faces +X, tap at -X. H is the tap top; the rim is at min(.92, H - .07). |
| `stove` | **0** stainless range, **1** black cast iron, **2** commercial with hood | .65 x .75 x 1.1 | .55 x .5 x .85 to .8 x 1.6 x 2.3 | Oven door faces +X. Hob at min(.92, H - .03); pots need H 1.1, the hood H 1.8. |
| `fridge` | **0** stainless, **1** white, **2** drinks cooler | .7 x .75 x 1.85 | .55 x .55 x 1.4 to .85 x 1.8 x 2.1 | Door faces +X. Wide footprints become a row. |
| `barCounter` | **0** dark wood brass rail, **1** padded leather, **2** industrial steel | .75 x 3 x 1.45 | .5 x 1.2 x 1 to 1.1 x 6 x 1.8 | Customer side +X. Top at min(1.1, H); H 1.4 adds taps, bottles and glasses. |
| `displayCase` | **0** museum case, **1** shop jewellery, **2** trophy case | .6 x 1.4 x 1.2 | .35 x .6 x .9 to .9 x 3 x 2.2 | Front +X. Framed with no panes, so the contents show. |
| `toilet` | **0** porcelain, **1** steel | .7 x .42 x .8 | .6 x .35 x .65 to .8 x .6 x 1.2 | Tank at -X, bowl toward +X. |
| `washbasin` | **0** vanity with mirror, **1** pedestal, **2** steel trough | .5 x .7 x 1.9 | .4 x .45 x .85 to .65 x 2 x 2 | Tap at -X. Rim at min(.85, H - .07); H 1.6 or more adds the mirror. Wide vanities get two bowls. |
| `bathtub` | **0** built-in, **1** clawfoot, **2** wooden tub | 1.7 x .8 x .85 | 1.4 x .7 x .5 to 2 x 1.1 x 1.2 | L is the bath length, taps at the -X end. |
| `shower` | **0** curtain, **1** framed screen, **2** industrial open | .9 x .9 x 2.1 | .75 x .75 x 1.8 to 1.6 x 1.6 x 2.4 | Plumbing on the -X wall, entry at +X. |
| `urinal` | **0** porcelain, **1** steel | .38 x .45 x 1.2 | .3 x .35 x 1 to .45 x 2.4 x 1.5 | Back at -X. Wide footprints become a row; steel with W .9 or more is a trough. |
| `tv` | **0** flat on stand, **1** wall mounted, **2** CRT on stand, **3** big screen with speakers | .35 x 1.3 x 1.4 | .08 x .6 x .8 to .6 x 2.2 x 1.9 | Screen faces +X. Variants 0, 2, 3 stand on the floor, H overall. Variant 1 is on the wall: H is the screen centre. |
| `serverRack` | **0** black front door, **1** grey open frame, **2** network with cables | .9 x .6 x 2 | .6 x .55 x 1.2 to 1.2 x 2.4 x 2.3 | Front +X. Wide footprints become a row of racks. |
| `arcade` | **0** red cabinet, **1** blue cabinet, **2** pinball | .8 x .7 x 1.8 | .6 x .55 x 1.5 to .95 x 2.4 x 2 | Player side +X. Wide footprints become a row. |
| `piano` | **0** black upright, **1** wood upright, **2** black grand | 1 x 1.5 x 1.2 | .55 x 1.3 x .9 to 2.4 x 1.7 x 1.35 | Player at +X. Upright with L .95 or more includes the stool; variant 2 is a grand only with L 1.5 or more, otherwise an upright. |
| `poolTable` | **0** green felt, **1** red felt, **2** blue felt | 2.5 x 1.4 x .9 | 1.8 x 1 x .8 to 3 x 1.7 x 1.3 | L is the long axis. H includes balls and cues lying on the cloth. |
| `fireplace` | **0** stone, **1** brick, **2** white mantel | .6 x 1.6 x 1.3 | .35 x .9 x .9 to .9 x 2.6 x 2.8 | Opening faces +X. H 1.8 or more adds the chimney breast. |
| `radiator` | **0** cast iron, **1** white panel | .14 x 1 x .7 | .08 x .4 x .4 to .25 x 2 x 1 | Front +X, back to the wall. Stands on the floor, H is its top. |
| `crate` | **0** plank, **1** military olive, **2** flight case | .8 x .8 x .7 | .4 x .4 x .3 to 1.5 x 1.5 x 1.5 | Single crate filling the footprint. |
| `crateStack` | **0** wooden, **1** military, **2** flight cases, **3** open crates | 1 x 1.4 x 1.5 | .6 x .6 x .8 to 2 x 3 x 2.4 | Several crates, tallest reaching H. |
| `boxStack` | **0** cardboard, **1** archive boxes, **2** shrink-wrapped pallet | .8 x 1.2 x 1.2 | .4 x .4 x .4 to 1.5 x 3 x 2.2 | Several cartons, tallest reaching H. |
| `barrel` | **0** blue drum, **1** wooden cask, **2** red drum, **3** rusty drum | .65 x .65 x .95 | .4 x .4 x .6 to 1.6 x 1.6 x 1.3 | A footprint about twice a barrel becomes a cluster. |
| `pallet` | **0** bare stack, **1** boxes, **2** sacks | 1.2 x .8 x .7 | .8 x .6 x .12 to 1.5 x 2.4 x 1.6 | H is the top of the load; loads need H .34, lower is a bare pallet. |
| `toolChest` | **0** red rolling, **1** black rolling, **2** blue with top box | .5 x .8 x 1.1 | .4 x .5 x .7 to .65 x 1.8 x 1.7 | Drawers face +X. Variant 2 has its top box only with H 1.25 or more. |
| `workbench` | **0** wood with pegboard, **1** steel with vise, **2** electronics | .75 x 2 x 1.9 | .55 x 1 x .85 to 1 x 4 x 2.2 | Worker side +X, pegboard at -X. Top at min(.9, H); H 1.5 or more adds the pegboard. |
| `trashBin` | **0** steel can, **1** wheelie bin, **2** office basket | .45 x .45 x .7 | .25 x .25 x .35 to 1.2 x 1.6 x 1.4 | Wide footprints of variant 1 become a row. |
| `generator` | **0** yellow portable, **1** diesel set, **2** boiler | 1.2 x .8 x 1 | .7 x .5 x .6 to 2.4 x 1.2 x 1.8 | Control panel faces +X. |
| `plant` | **0** leafy, **1** palm, **2** fig tree, **3** snake plant | .5 x .5 x 1.2 | .25 x .25 x .35 to 1.2 x 1.2 x 2.4 | H overall, pot included. |
| `floorLamp` | **0** drum shade, **1** tripod, **2** torchiere | .45 x .45 x 1.6 | .3 x .3 x 1.2 to .7 x .7 x 2 | H overall. |
| `tableLamp` | **0** fabric shade, **1** green banker, **2** task lamp | .35 x .35 x 1.2 | .2 x .2 x .35 to .5 x .5 x 1.5 | H is the top of the shade above the floor; the lamp itself is at most .5 tall, so H 1.2 sits on a table. |
| `ceilingLamp` | **0** pendant dome, **1** fluorescent fitting, **2** chandelier | .5 x .5 x 2.5 | .25 x .25 x 2 to 1.4 x 1.4 x 3 | Ceiling item: H is the middle of the lamp. A fluorescent runs along the longer side. |
| `wallLamp` | **0** sconce, **1** caged lantern, **2** red tube light, **3** emergency light | .25 x .35 x 1.9 | .1 x .15 x 1.4 to .35 x .8 x 2.4 | Wall item: back at -X, H is the lamp centre. |
| `painting` | **0** landscape, **1** portrait, **2** abstract, **3** pinboard with map | .06 x 1 x 1.6 | .02 x .3 x 1.2 to .1 x 2.4 x 2 | Wall item: back at -X, W is the width, H is the centre. |
| `pipeRun` | **0** two wall pipes, **1** pipes with risers, **2** square duct | .25 x 2.5 x 2.3 | .12 x .8 x .3 to .4 x 8 x 2.8 | Runs along the longer of L and W. H is the axis of the top run; variant 1 drops risers to the floor. |
| `column` | **0** square concrete, **1** round stone, **2** timber post | .4 x .4 x 2.8 | .2 x .2 x 2 to 1 x 1 x 3.5 | Floor to H. |
| `railing` | **0** wood balusters, **1** steel tube, **2** cable rail | .1 x 2 x 1.05 | .05 x .6 x .8 to .2 x 6 x 1.2 | Runs along the longer of L and W. H is the handrail top. |
| `car` | **0** grey estate SUV, **1** red SUV, **2** blue sedan, **3** white pickup | 4.6 x 1.95 x 1.8 | 3.8 x 1.7 x 1.35 to 5.4 x 2.2 x 2.1 | Nose at +X. |
| `van` | **0** white delivery, **1** blue camper, **2** black tactical | 5 x 2.1 x 2.3 | 4.2 x 1.9 x 1.9 to 6.2 x 2.4 x 2.8 | Nose at +X. |
| `motorcycle` | **0** red sport, **1** black cruiser, **2** orange dirt bike | 2.1 x .8 x 1.2 | 1.7 x .6 x 1 to 2.4 x 1 x 1.4 | Front wheel at +X. |
<!-- kinds:end -->

## Triangles

Largest variant of each kind, instanced repeats counted once per copy. The budget (in `spec.ts`, tested) applies to
minimum and typical sizes; a large size may use up to twice the budget, or 12,000 if that is more. `car` is over the
12k hero guideline because it reuses the existing estate model.

<!-- tris:start -->
| Kind | Minimum | Typical | Large | Budget |
| --- | ---: | ---: | ---: | ---: |
| `table` | 656 | 692 | 4,448 | 6,000 |
| `roundTable` | 2,000 | 3,176 | 4,200 | 6,000 |
| `coffeeTable` | 1,880 | 3,016 | 3,616 | 4,000 |
| `desk` | 1,528 | 2,412 | 2,668 | 6,000 |
| `monitorDesk` | 3,468 | 3,852 | 4,044 | 6,000 |
| `chair` | 2,280 | 2,448 | 2,592 | 4,000 |
| `officeChair` | 4,316 | 4,516 | 4,748 | 6,000 |
| `stool` | 1,392 | 1,452 | 1,548 | 4,000 |
| `sofa` | 7,496 | 11,752 | 13,664 | 12,000 |
| `armchair` | 4,720 | 4,720 | 4,720 | 6,000 |
| `bench` | 1,148 | 3,076 | 6,000 | 4,000 |
| `bed` | 4,000 | 6,352 | 9,704 | 12,000 |
| `nightstand` | 640 | 960 | 960 | 4,000 |
| `wardrobe` | 2,352 | 3,116 | 4,716 | 4,000 |
| `dresser` | 1,020 | 3,064 | 4,248 | 5,000 |
| `bookshelf` | 768 | 3,096 | 10,480 | 8,000 |
| `openShelving` | 1,416 | 5,728 | 15,300 | 8,000 |
| `filingCabinet` | 308 | 516 | 1,860 | 4,000 |
| `locker` | 452 | 3,396 | 4,324 | 4,000 |
| `cabinet` | 988 | 1,920 | 8,368 | 5,000 |
| `counter` | 556 | 1,228 | 2,488 | 5,000 |
| `kitchenCounter` | 572 | 3,712 | 8,528 | 6,000 |
| `kitchenSink` | 1,224 | 2,168 | 3,072 | 5,000 |
| `stove` | 1,700 | 2,740 | 5,968 | 5,000 |
| `fridge` | 2,476 | 4,440 | 10,160 | 5,000 |
| `barCounter` | 2,880 | 9,408 | 17,064 | 12,000 |
| `displayCase` | 1,960 | 4,130 | 9,528 | 5,000 |
| `toilet` | 2,836 | 2,884 | 3,096 | 4,000 |
| `washbasin` | 1,256 | 1,708 | 3,940 | 5,000 |
| `bathtub` | 4,848 | 5,232 | 5,232 | 6,000 |
| `shower` | 3,240 | 3,364 | 3,540 | 5,000 |
| `urinal` | 2,272 | 2,272 | 6,640 | 4,000 |
| `tv` | 1,592 | 1,592 | 1,592 | 5,000 |
| `serverRack` | 2,388 | 3,940 | 15,644 | 8,000 |
| `arcade` | 2,636 | 2,756 | 8,568 | 12,000 |
| `piano` | 1,628 | 2,232 | 3,500 | 12,000 |
| `poolTable` | 9,576 | 9,576 | 9,576 | 12,000 |
| `fireplace` | 2,350 | 3,566 | 12,114 | 8,000 |
| `radiator` | 904 | 1,352 | 2,080 | 6,000 |
| `crate` | 684 | 780 | 948 | 4,000 |
| `crateStack` | 852 | 2,988 | 15,096 | 8,000 |
| `boxStack` | 452 | 2,764 | 14,804 | 8,000 |
| `barrel` | 2,232 | 2,232 | 8,928 | 6,000 |
| `pallet` | 228 | 3,252 | 10,752 | 6,000 |
| `toolChest` | 1,192 | 1,480 | 2,328 | 5,000 |
| `workbench` | 396 | 5,374 | 7,314 | 6,000 |
| `trashBin` | 3,628 | 3,808 | 3,892 | 4,000 |
| `generator` | 3,372 | 4,460 | 5,800 | 6,000 |
| `plant` | 3,578 | 4,408 | 5,218 | 5,000 |
| `floorLamp` | 2,394 | 2,584 | 2,864 | 4,000 |
| `tableLamp` | 784 | 864 | 864 | 4,000 |
| `ceilingLamp` | 1,480 | 3,416 | 6,916 | 4,000 |
| `wallLamp` | 1,694 | 1,694 | 1,694 | 4,000 |
| `painting` | 484 | 484 | 484 | 4,000 |
| `pipeRun` | 3,080 | 5,132 | 7,692 | 6,000 |
| `column` | 1,188 | 1,188 | 1,188 | 4,000 |
| `railing` | 640 | 1,172 | 2,800 | 5,000 |
| `car` | 21,620 | 22,356 | 23,140 | 24,000 |
| `van` | 9,708 | 10,100 | 10,868 | 12,000 |
| `motorcycle` | 10,572 | 10,980 | 11,412 | 12,000 |
<!-- tris:end -->

## Checks

`node --experimental-strip-types --test ui/scripts/test-common-props.mjs` from the repo root (11 tests; also part of
`npm test`). They cover: every `CommonKind` has a builder; bounds from real vertices, instances included, at minimum,
typical, large and mixed sizes; footprint use; finite positions and unit normals; triangle budgets; determinism; +X
facing for asymmetric items; wall items against their back; pipes and railings along the longer side; bare tops without
headroom; no NaN outside the range.

Contact sheets are local only, in `out/render-quality/maps/common/` (git-ignored): `final-*.png` (colour),
`final-gray-*.png`, `r3-eye-heroes.png` (eye level), `r3-dressed*.png`. `r1` to `r3` are the review rounds. The harness
is in `preview/` there (`node run.cjs out.png "kinds=sofa,bed&mode=gray"`); it mirrors the materials in
`props/build.ts` but is not the app renderer.

## Weak models

- Tall storage (`bookshelf`, `wardrobe`, `fridge`, `locker`, `filingCabinet`) is a plain rectangle from straight above.
- `car` 2 and 3 and `van` are blockier than the estate (`car` 0 and 1, the reused `car.ts` model) and have large
  windscreens.
- `car` 0 and 1 cost about 22k triangles each, far more than the others.
- `piano` 2 looks like variant 0 unless L is 1.5 or more; `bed` 3 is a single cot unless H is 1.5 or more.
- `motorcycle` is very thin from above. `generator` 2 (boiler) is a single small tank at typical size.
- `fridge` 0, `tv` 1 and `filingCabinet` are very simple.
- In gray, `painting` artwork does not show (it is flat colour only), so a painting reads as a framed panel.
  `toolChest` 1 and 2 look the same in gray unless H is 1.25 or more.

## Record colours

`Size.color` now receives `PropRecord.color`. No common builder reads it; `props/build.ts` replaces the largest paint,
wood or matte colour instead. Each builder could use it for its main body colour.
