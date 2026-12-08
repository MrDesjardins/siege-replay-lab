# Lair Custom movement control

**2026-12-06 · build `10050079` (`Y11S4_Alpha05`) · local Custom Bomb R01, capture ending `19-45-37-55884`.** The player reported these locations on the HUD countdown:

- **29:45–29:30:** Warehouse, basement.
- **29:20–29:10:** Barrels, basement.
- **28:50:** bottom of Yellow Stairs, basement.
- **28:35:** top of Yellow Stairs, 1F.

## What the replay contains

The existing `find_frames` accepts a two-header candidate at decompressed offset 26,876 and returns just two frames; neither yields a recognized pawn. A read-only diagnostic instead tried plausible headers immediately before a record envelope and checked strictly increasing ticks and contiguous frame lengths. One chain starts at offset 27,082 and contains 2,759 frames (ticks 2–10,229). Scanning its envelopes recovered 647 position records on one handle that passes the pawn classifier. This recovery is diagnostic only; the production decoder was not changed.

The recovered track moves horizontally in the basement and later climbs from **27.20 m to 31.20 m**. The existing Lair registration puts those elevations in **B** and **1F** respectively. The sequence agrees with the annotated floor change. It does not independently identify Warehouse or Barrels, prove the staircase identity from geometry, or measure drift during the reported windows.

## Clock limitation and next check

The usual anchor matcher yields seven packets. Adjacent pairs imply about 227–230 ticks per HUD second early, then about 66–108 later. A single fit is not reliable here, so keep the player labels separate from the recovered tick trace. No footage was used and no held-out timing error was measured. Next, validate a better frame-chain selector against other recordings and examine the Custom countdown packet layout before matching exact room or pause windows. Pitch and drone separation were not tested by this recording.

## Follow-up: stationary view-pitch sweep

**2026-12-06 · same build and map · local Custom Bomb R01, capture ending `19-48-26-55884`.** The player reported walking to a spot, then holding level, up, level, and down for about 10 seconds each, with roughly 3-second transitions. There was no final return to level before ending the match. No independent footage or angular target measurements were supplied.

- The stock scanner again stopped at a two-frame false start. The diagnostic scan recovered a later contiguous chain of **1,469 frames** (raw ticks 7–11,592) and one classified pawn. The existing strict-mask pitch decoder yielded **355 distinct pitch ticks** on that pawn; no mask rules were changed.
- The recorded updates follow the reported sequence: near level (within **−1.83° to +0.89°** in the early clusters); **−0.09° to +65.28°** at ticks 4,599–5,471; **+65.04° to +0.91°** at ticks 6,869–7,581; and **+0.79° to −67.05°** at ticks 9,251–10,027. This supports the positive-up sign and shows that the decoded pitch changes while the player reports staying in place.
- The same handle had **188 position records**, all before the main pitch sweeps. There were gaps between pitch update bursts and no observed pitch after tick 10,027. This is consistent with the reported holds, but does not demonstrate continuous pitch or constant XYZ during them. Two matched countdown anchors are insufficient for the standard fit; hold lengths, exact angle accuracy and changes in stance were not verified.

Use this recording as a frame-selection and pitch-sign regression reference.

## Follow-up: drone and operator separation

**2026-12-06 · same build and map · local Custom Bomb R01, capture ending `19-51-24-55884`.** The player reported walking, switching into drone view at `29:45` and driving the drone, then returning to the operator at `29:30` and walking again. The labels are player observations; no footage was supplied.

- Stock frame selection returned four frames. The read-only diagnostic recovered a contiguous chain of **1,382 frames** (raw ticks 7–10,961; 208,437 bytes after the chain). `scan_records` found **378 position rows** on one classified pawn and **137** on a separate gadget candidate (`c001`/`e003`).
- Pawn position updates stop between raw ticks **2,900 and 7,183**; the observed endpoints are less than 1 mm apart on **1F**. The gadget candidate moves **12.34 m** between ticks **4,114 and 5,153** on the **basement** elevation, wholly inside the pawn sampling gap. Pawn movement resumes afterward on 1F. The endpoints do not establish an unobserved continuous pawn pose inside the gap.
- This supports the drone interpretation and separate operator/gadget positions in **one controlled recording**. It does not establish a general drone-class or owner decoder, explicit camera switches, or exact mapping to `29:45` / `29:30`. Only three standard countdown anchors matched, fewer than required for the normal fit. No app behavior was changed.

Keep all three files as local regression references for frame selection. For wider gadget promotion, verify the class and identity/ownership join on independent footage or a second capture where multiple operators and drones are distinguishable.

## Decoder follow-up

The shared frame selector now checks the first record envelope, supports the observed alternate structural tags, and requires corroboration across multiple frames. It rejects the false starts in all three captures. The standard pose decoder and the [raw-tick probe](../../README.md#movement-research) use this selector. Local checks recovered the same **2,759 / 1,469 / 1,382** frames and reproduced the elevations, 355 pitch ticks, and separate 137-row gadget candidate above. In a read-only local comparison, the other 90 round files produced exactly the same frame tuples as before (467,688 frames); the saved Coastline smoke test passed.

All three raw headers identify a local Custom match. Each contains consecutive countdown values above standard round length on the same timer object. The native playback and Aim paths now report that an extended countdown is uncalibrated rather than fitting a standard clock. Feed review and local raw-tick inspection remain available. This is a guard, not a Custom clock decoder.

### Millisecond-clock held-out cross-check

`python -m research.native.clock_probe <round.rec> [...]` pairs adjacent seconds and millisecond countdown fields in the tail, restricted to values above the standard round timer, and checks that their integer seconds agree. Only byte-pattern matches for stored tick tags contribute to the fit; these values need not be frame ticks. The diagnostic does not establish timer ownership or validate another build. It is read-only and does not alter production timing.

In the build `10050079` movement, pitch, and drone controls, there were 102, 50, and 47 paired countdown records respectively, but only 7, 2, and 3 with byte-pattern tick anchors. Leave-one-out prediction against the stored movement countdown field gives **6.513 s** median absolute error and **17.519 s** maximum. The other controls have too few anchors. This is a same-stream check rather than independent footage or HUD validation. More robust associations across phases and independently labeled HUD anchors are still needed; Custom 3D remains on raw ticks.
