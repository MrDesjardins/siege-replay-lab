# Decode performance and equivalence

This page records the 2026-12-17 rate-limited decode work: what changed, how it
was checked, the local timings, and why the decoder stays in Python for now.
Only aggregate results are written here; raw replays, parser JSON caches and
benchmark reports stay in ignored `out/perf/`.

## Scope and sources

- Local saved replays under the normal game `MatchReplay` folder: 30 match
  folders, 150 round files across 12 maps and two builds (`10050079` and
  `10079330`). Three local files have no parser output and stay as expected
  `no parser output` reference units.
- Public league corpus at `C:/code/siege-replay-lab/out/public-replays/MatchReplay`:
  83 folders and 795 catalogued round files across 10 maps and 11 builds. The
  equivalence reference takes one round from every folder: 83 public rounds.
- The equivalence check compares canonical JSON (sorted keys) by SHA-256 per
  unit. A round unit is one `.rec` in 5 Hz and full-rate mode; a match unit is
  `native_tracks.build_payload` at 5 Hz with wall-clock fields removed.
- Timings were measured on the local Windows development machine: 24 logical
  CPUs (Intel64 Family 6 Model 198), Windows 11 10.0.26300, Python 3.12.10 and
  zstandard 0.26.0. These are local wall times, not browser or installer timings.

## What changed

Committed on the work branch in addition to the earlier partial work:

- Round decoding can fan out to a spawn `ProcessPoolExecutor`
  (`SRL_DECODE_WORKERS`; default `min(4, logical_cpus // 2)`). It is used only
  for the default decoder, more than one round, and at least 4 MiB of replay
  data. Results keep file order, the earliest failing round in file order keeps
  its exception, and an unusable pool falls back to in-process decoding. Each
  worker holds one decompressed stream, so memory grows with the worker count.
- `server.py` runs up to `SRL_PARSER_THREADS` `r6d.exe` processes at once
  (default `min(4, logical_cpus // 2)`), keeping file order and the earliest
  error. `multiprocessing.freeze_support()` is called in the entry point so a
  frozen build does not start another server in each child.
- The earlier partial work already changed zstd frame reads to a `memoryview`,
  scanned snapshot records in place, reused time lists in `downsample` and shot
  positions, and wrote the native cache with one `json.dumps` call.
- This pass:
  - Reuses the parsed kill feed for `weapon_ammo.packet_elimination_times`
    instead of scanning the stream a second time.
  - Starts the feed scan at the end of the snapshot chain.
  - Checks the clock packet's 64-byte anchor directly instead of scanning the
    stream for every anchor offset.
  - Starts countdown and timer-group scans after the snapshot boundary where
    earlier packets can never qualify.
  - Shares property, countdown and timer-group scans between player health and
    weapon ammo.
  - Finds candidate weapon owner refs with `bytes.find` instead of unpacking a
    u32 at every byte of each prefix block.
  - Uses record-type integer sets, stream-offset heading and tagged-view reads,
    one tagged-view lookup for both heading and pitch, a cached view in full
    rate, and a gap check before angle work in `fill_facing`.
  - Removes per-row set and slice allocation in `row_tag`, reuses the
    interpolation index in `downsample`, and normalizes pitch without a
    generator expression.
  - Tries direct zstd frame decompression first and keeps the decompression
    object as fallback.
  - Runs match units in the checking process when `--decode-workers > 1`, so a
    worker of the outer check pool never has to spawn children.
- No gadget behaviour or `gadget_evidence.py` code was changed. Gadget
  candidates are part of the canonical output and stayed identical in every
  checked unit. The shared `scene_probe.snapshot_records` walker only gained
  local bindings.

## Per-round timings

Fixed sample of 10 local and 5 public rounds chosen by map/build/site diversity;
median of three repeats per round. Baseline is the code at `d8c7187` (benchmark
report `out/perf/bench-baseline.json`). The final clean run was measured at
`0ac7c4e` (`out/perf/bench-final.json`). A later repeat while another local job
used ten worker processes measured higher absolute times (5 Hz total 0.4382 s,
full 0.5242 s, cold 0.5331 s); stage order was unchanged.

| Stage (seconds, median per round) | Baseline 5 Hz | Final 5 Hz | Baseline full | Final full |
| --- | ---: | ---: | ---: | ---: |
| Total `process_round` | 1.2288 | 0.3621 | 0.9057 | 0.4401 |
| `load_stream` | 0.1763 | 0.0473 | 0.1505 | 0.0509 |
| `parse_anchors` | 0.0307 | 0.0113 | 0.0280 | 0.0119 |
| `scan_records` | 0.1950 | 0.1184 | 0.2156 | 0.1255 |
| `downsample` | 0.4337 | 0.0171 | 0.0024 | 0.0005 |
| `full_rate` | - | - | 0.0945 | 0.0721 |
| `parse_feed` | 0.0288 | 0.0020 | 0.0283 | 0.0020 |
| `other` (tracks, events, validation, side stages) | 0.2743 | 0.0570 | 0.2730 | 0.0633 |
| `gadget_evidence.timed_candidates` | in `other` | 0.0804 | in `other` | 0.0776 |
| `player_health.tracks` | in `other` | 0.0172 | in `other` | 0.0147 |
| `weapon_ammo.tracks` | in `other` | 0.0240 | in `other` | 0.0209 |
| `build_payload` cold / warm | 1.3035 / 0.0212 | 0.4162 / 0.0166 | - | - |
| Response JSON | 0.0295 | 0.0274 | - | - |
| `r6d.exe` (unchanged, parser timing) | 0.3306 | 0.2699 | - | - |

The 5 Hz per-round median is about 3.4x faster than baseline and full rate about
2.1x faster. The earlier partial work (`04e30be`) measured 0.4833 s at 5 Hz and
0.5342 s at full rate; the remaining reduction came from the duplicate scans,
shared side-stage work and per-record loop changes above. `r6d.exe` time varies
with disk cache and machine load and is not a decoder change.

## Whole-match timings

`python -m research.native.bench_decode match` on three local matches of
different lengths (5, 9 and 9 rounds; 38.0-69.9 MB) plus one public 9-round
folder (69.9 MB). Values below are medians over the three multi-round matches
with ranges; the single-round match is called out separately.

| Measure (seconds) | Median | Range |
| --- | ---: | ---: |
| `r6d.exe` sequential | 1.895 | 1.225-4.913 |
| `r6d.exe` with 4 threads | 0.660 | 0.488-1.650 |
| 5 Hz cold, sequential decode | 3.134 | 1.989-5.653 |
| 5 Hz cold, process pool first / again | 1.061 / 1.048 | 0.913-1.743 / 0.728-1.739 |
| 5 Hz warm cache | 0.127 | 0.087-0.266 |
| 5 Hz response JSON | 0.134 (4.6-7.8 MB) | 0.090-0.229 |
| Full-rate cold, sequential decode | 4.053 | 2.712-7.531 |
| Full-rate cold, process pool first / again | 1.574 / 1.936 | 1.087-2.601 / 1.111-2.597 |
| Full-rate warm cache | 0.222 | 0.147-0.548 |
| Full-rate response JSON | 0.256 (10.9-18.5 MB) | 0.180-0.393 |

On the single-round match the pool does not pay for its worker start-up: 5 Hz
cold is 0.389 s sequential against 0.395 s first pooled and 0.379 s again. The
4 MiB and more-than-one-round guards keep that case sequential. On multi-round
matches the pool cuts cold 5 Hz decode by roughly 2.7-3.3x and full-rate by
roughly 2.1-2.9x. Parser threads cut `r6d.exe` wall time by about 2.5-3x on
multi-round folders. The pool default of at most four workers leaves cores for
the rest of the app, at the cost of one decompressed stream per worker.

## Profile and Rust tradeoff

A cProfile run of one 5 Hz sample round (1,493,455 calls, 0.606 s profiled)
shows the remaining Python work, in internal-time order:

- `extract.scan_records` 0.151 s (0.169 s in the loaded repeat)
- `gadget_evidence.observations` 0.066 s
- `scene_probe.snapshot_records` 0.056 s (110,261 envelope yields and slices)
- `bytes.find` 0.037 s (0.070 s loaded) for whole-stream magic scans
- `_struct.unpack_from` 0.036 s
- zstd `decompress` 0.021 s (0.041 s loaded)
- `downsample`, `merge_poses`, `_body_heading_at`, `dict.get`, `round` follow

cProfile inflates Python call costs; the stage medians above are the real
timings. The shape is still clear: decompression is already C and about 13% of
the 5 Hz median, while the Python record loop (`scan_records`), the separate
gadget object loop (`observations` plus its envelope walker), and whole-stream
byte scans make up most of the rest. `full_rate` adds about 0.072 s at full
rate, and the health/ammo projections add about 0.041 s together.

A Rust extension or a Rust decoder could target the two record/object loops and
the byte scans, and potentially replace the external Go `r6d.exe` parser. It is
not taken now because:

- There is no Rust crate or Cargo build in this repository, packaging or CI.
  `cargo` and `rustc` happen to be installed on this machine, but the Windows
  PyInstaller bundle, Inno installer, release workflow and other platforms
  would need prebuilt wheels or a new toolchain step.
- The parser is already a separate Go binary; the Python side owns the native
  record model and side decoders. A Rust module would need a stable FFI/data
  boundary, copied buffers or a full rewrite of the record, track, event,
  health, ammo and gadget decoders, plus a second implementation to keep in
  lockstep with the Python research probes.
- The process pool and the Python changes already give about 3x on whole-match
  cold decode and 3.4x per 5 Hz round, with the canonical check as a guard. The
  remaining interactive cost is dominated by Python loops that are simple to
  profile and can still be trimmed; a new build toolchain is a larger
  maintenance and release risk than the current gain justifies.

Revisit the Rust question if a single-round cold 5 Hz decode remains above about
1 s on target hardware after the Python work, if the app needs to decode many
rounds on a low-core machine where the pool cannot help, or if `r6d.exe` is
rewritten or replaced. Then start with a small Rust extension for the record
scan and gadget object walk, measured against the same canonical check and
profile, rather than moving the whole decoder at once.

## Verification and coverage

Commands run from the repository root:

- `python -m research.native.bench_decode ref` on baseline `d8c7187` captured
  496 reference units in `out/perf/ref/` (233 rounds in 5 Hz and full mode:
  150 local and 83 public, plus 30 local match payloads).
- `python -m research.native.bench_decode check --workers 8` compared all 496
  units: 150 local and 83 public rounds each in 5 Hz and full mode, and 30 match
  payloads. All outputs were identical. Nine units are expected
  `no parser output` skips (three local files without parser output in both
  modes and their three match payloads); they matched the reference too.
- `python -m research.native.bench_decode check --units match --workers 8
  --decode-workers 4` compared all 30 match payloads through the process pool:
  all identical.
- `python -m research.native.bench_decode bench --out
  out/perf/bench-final.json --profile` and `... match --out
  out/perf/match-final.json` produced the timings above.
- `python -m unittest discover` ran 952 tests with 11 skips, OK.

Missing coverage: the equivalence reference takes one round from each of the 83
public folders, not all 795 public files (712 public files are not
equivalence-checked). Local files include three without parser output. No UI or
browser timing, live save, installer/frozen build run, OS disk-cache clearing,
physical device or independent footage check was performed for this pass. The
benchmark sample is fixed but small (15 rounds for per-round timings; four
matches for whole-match timings), and timings vary with other local CPU load.
