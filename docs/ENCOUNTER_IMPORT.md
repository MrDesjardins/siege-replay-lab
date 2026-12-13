# Encounter import format (`siege-encounter/1`)

The encounter import is a small, versioned JSON manifest that ties a decoded
round's source event to explicit clock anchors and calibrated spatial
annotations. It is validation-first: the local service rejects malformed or
mismatched evidence instead of guessing, and it never opens a file named by the
manifest.

The browser reads the manifest and the optional video locally. The manifest is
sent to `POST /api/matches/{id}/encounters` as JSON. The video is never
uploaded; it stays in the browser as an object URL and is used only to seek the
selected encounter when a clip anchor segment covers its canonical time.

### Place imported tracks on the official blueprint

In Replay's left rail, open **Plan reference** (the former Blueprint browser) and choose **Register tracks to blueprint** with a local JSON file. `world` refers to the same XY coordinates and units used in the encounter; `uv` is the position in the exact blueprint image (top-left `[0,0]`, bottom-right `[1,1]`). The first three landmarks solve translation, rotation, scale and shear. The fourth must be independently measured and have normalized image error at most 0.02. Use different registrations for each floor/sheet; register only when the exact blueprint revision matches the landmarks you measured.

```json
{
  "format": "siege-blueprint/1",
  "map": "Coastline",
  "build": "your-exact-decoded-build",
  "floor": 2,
  "sheet": 1,
  "points": [
    {"world": [0, 0], "uv": [0.15, 0.20]},
    {"world": [10, 0], "uv": [0.65, 0.20]},
    {"world": [0, 10], "uv": [0.15, 0.70]},
    {"world": [6, 6], "uv": [0.45, 0.50]}
  ]
}
```

These numbers are examples, not actual Coastline calibration. Open Replay's rail → **Data & annotations** to import the encounter and scrub it; use **Plan reference** for the registered sheet and credit. Markers are shown only for matching map, sheet, floor, and supported sample times. The registration stays in memory and does not validate replay-derived positions or line of sight.

Example: [`fixtures/encounter.synthetic.json`](../fixtures/encounter.synthetic.json).
It is synthetic and media-free; no real capture is used by the tests.

### Author from a selected event

In Replay's rail → **Data & annotations**, select a decoded feed event, then open **Author from the selected event**. The form builds the manifest locally from that event's source index and provides:

- phase (`action`, `prep`, `post_plant`) and clock direction;
- at least two source → canonical anchor pairs with provenance and an explicit uncertainty (a blank uncertainty fails local validation);
- a required manual spatial sample (actor, X, Y, integer floor and window) — no coordinate is inferred from the replay;
- an optional local POV clip segment declared by non-negative, increasing clip and canonical times. The chosen video file is never uploaded or named in the manifest.

Raw decode labels resolve through the bundled blueprint catalogue (`CoastlineY10` → `Coastline`) so the manifest's map and the registration identity agree; the importer compares aliases the same way. Drafts reset when the source match, round, event, map or build changes, so anchors, coordinates and a declared clip never carry across identities.

**Validate draft** runs the same structural checks as the local builder. **Download validated manifest** writes the locally checked `siege-encounter/1` document; the service still revalidates it. **Import authored manifest** posts it to the normal endpoint. **Download event evidence** writes a compact `siege-event-evidence/1` JSON record of the event facts, anchors, manual annotation and caveats; it is not an encounter import. Annotations stay author-supplied and separate from native replay data, and the 2026-12-07 pass used fixtures rather than independently labeled footage.

## Requirements

- The match must already have a successful decode. The manifest applies to the
  most recent successful decode and is rejected with `409` when that decode is
  missing or stale.
- The manifest body is limited to **512 KiB**. Clock segments are limited to 32,
  anchors to 256 per segment, teammates to 10, and samples to 10,000 per actor.
- The manifest must use exactly the keys documented below. Unknown keys are
  rejected, including `path`, `file`, `url` and similar fields. The service
  never reads the host filesystem from the manifest.
- `match.build` must match the decoded build (`gameVersion`). `match.map` and
  `spatial.calibration.mapName` must agree. The decoder's opaque map label is
  reported back as `decodedMap`; a difference is surfaced as a qualification,
  not silently converted into a match.
- The decoded round must contain `event.sourceIndex`, and every actor in the
  subject and teammate tracks must be in that round's decoded roster. Declared
  side and operator must agree with the decode when present.
- Spatial samples must be `manual` or `synthetic`. `replay` samples are rejected
  because this build has not verified native position decoding. No visibility,
  camera or line-of-sight channel is imported.

## Top level

```json
{
  "format": "siege-encounter/1",
  "description": "optional free text, at most 500 characters",
  "match": { "id": "optional match id", "map": "Map name", "build": "Build label" },
  "round": 1,
  "event": { "sourceIndex": 0, "phase": "action" },
  "clock": { "segments": [] },
  "spatial": { "calibration": {}, "window": {}, "subject": {}, "teammates": [] },
  "video": { "segment": "pov-clip", "label": "optional", "mimeType": "video/mp4" }
}
```

`match.id`, `video` and `description` are optional. `match.id`, when present,
must equal the endpoint's match id.

## Event link

`round` is the decoded round number, not an array index. `event.sourceIndex` is
the zero-based index in the source round's `matchFeedback`, which the decode
retains as `event_index`. The ordinal link is kept even when canonical time is
unavailable.

`event.phase` is an explicit label (`action`, `prep`, `post_plant`, ...). A
clock label alone never identifies a phase; the manifest must declare the phase
and at least one `phase_clock` segment must declare the same phase.

## Clock segments

Each segment is independent. Anchors are explicit observations in both the
source axis and elapsed canonical seconds from the start of the round including
preparation. Mapping is linear inside the bracketed anchors only. There is no
extrapolation and no interpolation across a gap, phase reset or clip cut.

```json
{
  "name": "action-clock",
  "kind": "phase_clock",
  "phase": "action",
  "direction": "down",
  "source": "annotated action countdown",
  "anchors": [
    { "source": 120, "canonical": 45, "provenance": "annotator A 2:00", "uncertainty": 0.1 },
    { "source": 60, "canonical": 105, "provenance": "annotator A 1:00", "uncertainty": 0.1 }
  ]
}
```

- `kind` is `phase_clock` or `clip`.
- A `phase_clock` segment requires `phase` and `direction` (`down` for a
  countdown, `up` for elapsed-in-phase seconds).
- A `clip` segment uses seconds into an observer clip and must not declare a
  phase. `video.segment` must name a `clip` segment.
- Every anchor needs `source`, `canonical` and non-empty `provenance`.
  `uncertainty` defaults to `0` and `estimate` defaults to `false`.
- Anchors inside a segment must be strictly ordered in both source and
  canonical time. Duplicate phase labels or clip sources can make a mapping
  ambiguous.
- Inconsistent anchors are not a parse error. They produce an explicit unknown
  mapping with reason `inconsistent_anchors`, plus the reported residuals.

## Spatial annotations

```json
{
  "calibration": {
    "units": "m",
    "coordinateSystem": "map_xy",
    "mapName": "Map name",
    "build": "Build label"
  },
  "window": { "start": 44, "end": 49, "uncertainty": 0.15 },
  "subject": {
    "actor": "Alice",
    "side": "Attack",
    "operator": "Ash",
    "samples": [
      { "t": 44, "x": 0, "y": 0, "floor": 1, "source": "synthetic", "valid": true, "tUncertainty": 0.05 }
    ]
  },
  "teammates": []
}
```

- `units` must be metric (`m`, `cm`, `mm`, ...) and `coordinateSystem` must be
  `map_xy`. Pixel or screen-space annotations may be drawable elsewhere, but
  they do not produce metric distances here.
- `calibration.mapName`/`build` must match `match.map`/`build`. The decoder
  build is also validated.
- `window` is canonical seconds and must increase. Its `uncertainty` is a
  stated half-width.
- Sample `source` is `manual` or `synthetic`. `valid: false` marks a known gap;
  gaps are never bridged. `tUncertainty` is a stated half-width in seconds.
- A sample may carry an optional `stance` of `standing`, `crouched`, `prone` or
  `null`. It is the annotator's own observation, validated by a strict
  allowlist; anything else is rejected. The response keeps it on the sample and
  the UI labels it as an annotation source, separate from the decoded candidate
  channel. It is shown only at its own sample and is never interpolated;
  absent or `null` stays unknown. Manifests without `stance` behave as before.
- Metrics are deterministic and evidence-linked. A gap, floor change,
  non-increasing timestamp or invalid sample ends a measurable run.
- `tracks` in the response return the validated samples for rendering. The UI
  labels them as annotated coordinates, not native replay positions.

## Video

`video` declares a local observer clip segment only; it contains no URL or
path. The browser picks the actual video file and keeps it local.

```json
{ "segment": "pov-clip", "label": "Observer clip", "mimeType": "video/mp4" }
```

When the event maps to canonical time, the service maps that time back through
the named clip segment. If the clip segment does not cover the time, is
inactive, is inconsistent, or canonical time is unknown, `video.status` is
`unavailable` with a reason and the UI does not seek. A phase or clip anchor gap
therefore makes playback explicitly unavailable rather than guessing a frame.

## Response

The response is `siege-encounter/1` and includes:

- `id`: stable `matchId:r<round>:e<sourceIndex>` identifier.
- `event`: decoded event fields and a separate `canonical` mapping
  (`status`, `value`, `uncertainty`, `provenance`, `segment`, `reason`).
- `clock.segments`: reports with anchor residuals, rate, canonical range and
  consistency.
- `spatial`: the `spatial_analysis` report, validated `tracks`, coverage,
  observations, omissions and qualifications.
- `citations`: the decoded event plus each spatial observation, with source
  references.
- `omissions`: spatial omissions plus `canonical_time` and `video_playback`
  when unavailable.
- `coverage`: explicit `nativePositions: false`, `povVisibility: false`,
  `annotatedPositions: true` and notes.

`status` is `ok`, `partial` or `unavailable`. Unknown canonical time, ambiguous
or out-of-range mappings, missing clip coverage and sparse spatial coverage all
remain visible instead of being smoothed into a match.

## Verification

```powershell
python -m unittest -v test_encounter_import
```

The tests cover the synthetic fixture, explicit/ambiguous/inconsistent/out-of-
range anchors, unverified native samples, roster/build/map mismatches, gap and
window behavior, path/`url` key rejection, bounded input and the API's `409`
stale-decode path. No real capture or media file is required.
