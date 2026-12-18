# Decode performance and equivalence

This page records the 2026-12-17 rate-limited decode work: what changed, how it
was checked, the local timings, and why the decoder stays in Python for now.
Only aggregate results are written here. Raw replays, parser JSON caches,
reference blobs and benchmark reports stay in ignored local output (`out/perf/`
or `SRL_BENCH_OUT`); treat that directory as private and never publish it.

## Scope and sources

- Local saved replays under the normal game `MatchReplay` folder
  (`SRL_BENCH_LOCAL_ROOT`): 30 match folders, 150 round files across 12 maps and
  two builds (`10050079` and `10079330`). Three local files have no parser
  output and stay as expected `no parser output` skips.
- Public league corpus at
  `C:/code/siege-replay-lab/out/public-replays/MatchReplay`
  (`SRL_BENCH_PUBLIC_ROOT`): 83 folders and 795 catalogued round files across
  10 maps and 11 builds; one rejected folder is excluded. The equivalence
  reference takes one round from every folder (83 public rounds); the other
  712 public files are not equivalence-checked.
- The reference manifest records the exact unit inventory keyed by opaque IDs,
  replay hashes and cached parser-output hashes per unit, the parser binary
  hash, decoder code-module hashes and the harness version/hash
  (`bench_decode/2`). It also records the selected limits explicitly
  (`public_per_match=1`, `limit=0`, excluded-folder count/hash). `check` fails
  on missing or extra units, changed replay/parser hashes, a changed parser
  binary, changed harness version/hash or changed selection rules.
- Comparison is JSON-visible wire output, not Python object identity: each unit
  result is round-tripped through strict `json.dumps`/`loads` with
  `allow_nan=False` and no `default=str`, then canonicalized with sorted keys
  and hashed by SHA-256. Match units remove only the wall-clock `builtAt` and
  `cached` fields; round units compare the full `process_round` JSON-visible
  record. Only 5 Hz match payloads are in the reference, not full-rate match
  payloads. Mismatch output shows only opaque unit IDs, structural list
  positions and hashed dict keys, types/lengths and scalar hashes; raw scalars,
  keys and paths are never printed.
- Cache reload parity is checked for every decoded match unit: the payload is
  decoded again from the same native cache directory and its strict
  JSON-visible canonical output (minus `builtAt`/`cached`) must equal the first
  payload.
- Timings were measured on the local Windows development machine: 24 logical
  CPUs (Intel Core Ultra 9 285K, Intel64 Family 6 Model 198), Windows 11
  10.0.26300, Python 3.12.10 and zstandard 0.26.0. These are local wall times,
  not browser or installer timings.

## What changed

Committed on the work branch in addition to the earlier partial work:

- Round decoding can fan out to a long-lived spawn `ProcessPoolExecutor`
  (`SRL_DECODE_WORKERS`; default `min(4, logical_cpus // 2)`). It is used only
  for the default decoder, more than one round, and at least 4 MiB of replay
  data. The pool is sized by the fixed configured worker count, not by
  `min(workers, rounds)`, so overlapping `build_payload` calls share one pool
  instead of replacing it. Results keep file order, the earliest failing round
  in file order keeps its exception, and pool-creation/submission failures or
  `BrokenExecutor`/`CancelledError` during result retrieval fall back to
  in-process decoding. A late failure discards only the pool it used and never
  a newer global pool; normal worker-count replacement does not cancel pending
  futures; fallback cancels only its own pending futures. Other exceptions from
  `future.result()` are treated as decoder errors and propagate unchanged, not
  as pool fallback. Each worker holds one decompressed stream, so memory grows
  with the worker count. `build_payload(stats=...)` reports the actual path
  (`cache`, `sequential`, `pool` or `pool_fallback`), guard, pool launch/reuse,
  worker count and submitted/completed job counts.
- `server.py` runs up to `SRL_PARSER_THREADS` `r6d.exe` processes at once
  (`default min(4, logical_cpus // 2)`), keeping file order and the earliest
  error. The cap is per `_parse_many` call, not a global parser-process limit
  across concurrent requests. On the first error, pending files are cancelled
  and the call returns without waiting for already-running parser processes
  (they finish on their own timeout), so a caller holding the library lock is
  not held for later files up to the parser timeout. `multiprocessing.freeze_support()`
  is called in the entry point so a frozen build does not start another server
  in each child.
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
  - Clamps a directly supplied frame's declared end to the stream length in
    `scan_records`, matching the previous slice-based truncated-frame behavior.
  - Runs match units in the checking process when `--decode-workers > 1`, so a
    worker of the outer check pool never has to spawn children.
- No gadget behaviour or `gadget_evidence.py` code was changed. Gadget
  candidates are part of the canonical output and stayed identical in every
  checked unit. The shared `scene_probe.snapshot_records` walker only gained
  local bindings.

## Reference and equivalence results

Reference was captured on the baseline code at `d8c7187` using the same
harness file copied into an isolated extracted source tree (see
[reproducible baseline setup](#reproducible-baseline-setup)); the manifest
records the baseline code-module hashes and the harness hash.

- `python -m research.native.bench_decode ref --workers 8` captured 496 units:
  150 local rounds in 5 Hz and full mode, 83 public rounds in 5 Hz and full
  mode, and 30 local match payloads. Manifest counts: **487 decoded, 9 skips,
  0 errors**. The 9 skips are the three local files without parser output in
  both modes (6) and their three match payloads (3).
- `python -m research.native.bench_decode check --workers 8` verified the full
  inventory and input hashes, then reported **487 decoded units identical**,
  **9 matching skips** (`no parser output=9`), **0 matching errors**, **0
  mismatches** and **cache reload parity 27/27** decoded match payloads.
- `python -m research.native.bench_decode check --workers 1 --units match
  --decode-workers 4` checked the 30 match units: **27 decoded identical**, **3
  matching skips**, **cache reload parity 27/27**, and the pool actually ran
  for **24/24 eligible match units** (`launch=1`, `reuse=23`,
  `jobs=140/140 completed`, `fallbacks=0`). The remaining three decoded match
  units are single-round matches held on the sequential guard
  (`single_round=3`); the three skipped match units have no parser output.
  No single-round or skipped unit is claimed to have used the pool.

## Per-round timings

Fixed 15-round fixture (10 local and 5 public rounds chosen by map/build/site
diversity), same fixture digest
`0d691a0cd17bbb7d9a3e70cb28341e33abce7cf0b9fbd248896e43aa8877a59c` in every
run. Each run uses `--repeat 3`: the JSON copy for each decode is made outside
the timer, each round reports the median of its three repeats, and each stage
is the median across those repeats. Baseline and final runs were alternated
(`baseline-1`, `final-1`, `final-2`, `baseline-2`, `final-3`, `baseline-3`),
with no other benchmark running at the same time. The table gives the median
of the three run medians for each code and the range across runs.

| Stage (seconds, median per round) | Baseline 5 Hz (range) | Final 5 Hz (range) | Baseline full (range) | Final full (range) |
| --- | ---: | ---: | ---: | ---: |
| Total `process_round` | 1.1158 (1.0665-1.1380) | 0.4239 (0.3845-0.5428) | 0.6939 (0.6832-0.7469) | 0.4940 (0.4746-0.7103) |
| `load_stream` | 0.1619 (0.1532-0.1641) | 0.0505 (0.0492-0.0759) | 0.1550 (0.1368-0.1618) | 0.0524 (0.0488-0.0686) |
| `parse_anchors` | 0.0247 (0.0227-0.0251) | 0.0131 (0.0115-0.0205) | 0.0234 (0.0225-0.0247) | 0.0123 (0.0117-0.0190) |
| `scan_records` | 0.1876 (0.1770-0.1947) | 0.1391 (0.1155-0.1694) | 0.1982 (0.1771-0.2033) | 0.1436 (0.1380-0.1745) |
| `downsample` | 0.4217 (0.4048-0.4846) | 0.0200 (0.0178-0.0262) | 0.0023 (0.0023-0.0028) | 0.0005 (0.0005-0.0006) |
| `full_rate` | - | - | 0.0829 (0.0762-0.0850) | 0.0878 (0.0659-0.1267) |
| `parse_feed` | 0.0258 (0.0258-0.0262) | 0.0019 (0.0019-0.0026) | 0.0264 (0.0257-0.0265) | 0.0020 (0.0020-0.0027) |
| `other` (tracks, events, validation, side stages) | 0.0650 (0.0608-0.0706) | 0.0619 (0.0534-0.1014) | 0.0679 (0.0672-0.0737) | 0.0772 (0.0702-0.1355) |
| `gadget_evidence.timed_candidates` | 0.0853 (0.0819-0.0900) | 0.0936 (0.0760-0.1008) | 0.0835 (0.0804-0.0845) | 0.0896 (0.0770-0.0923) |
| `player_health.tracks` | 0.0315 (0.0306-0.0316) | 0.0183 (0.0163-0.0263) | 0.0315 (0.0302-0.0322) | 0.0165 (0.0163-0.0230) |
| `weapon_ammo.tracks` | 0.0601 (0.0569-0.0643) | 0.0249 (0.0239-0.0328) | 0.0630 (0.0620-0.0635) | 0.0257 (0.0237-0.0332) |
| `weapon_ammo.packet_elimination_times` | 0.0156 (0.0142-0.0156) | 0.0002 (0.0002-0.0002) | 0.0148 (0.0141-0.0150) | 0.0002 (0.0002-0.0002) |
| `build_payload` cold / warm | 1.1974 / 0.0237 | 0.4545 / 0.0237 | - | - |
| Response JSON | 0.0293 (0.0280-0.0310) | 0.0320 (0.0312-0.0371) | - | - |
| `r6d.exe` (external parser, unchanged) | 0.2595 (0.2454-0.2600) | 0.2849 (0.2437-0.3644) | - | - |
| `.rec` file read first / repeat | 0.0027 / 0.0026 | 0.0027 / 0.0028 | - | - |

The 5 Hz per-round median is about 2.6x faster than baseline and full rate
about 1.4x faster. One final run (`final-2`) was slower across all stages,
including `r6d.exe` (0.3644 s against 0.2437-0.2849 s); its totals were 0.5428 s
at 5 Hz and 0.7103 s at full rate. The per-run totals are baseline 5 Hz
1.0665/1.1158/1.1380 s and full 0.6939/0.6832/0.7469 s; final 5 Hz
0.3845/0.5428/0.4239 s and full 0.4746/0.7103/0.4940 s. Disk cache was not
cleared (the OS page cache was already warm; `r6d.exe` also reads each file);
first and repeat in-process reads are both about 0.0027 s, so these are not
cold-disk numbers. "Cold" and "warm" `build_payload` refer to the native cache:
a fresh temporary cache directory for every cold repeat versus reloading that
cache for the warm repeat.

## Whole-match timings

`python -m research.native.bench_decode match` on three local matches of
different lengths (5, 9 and 9 rounds; 38.0-69.9 MB) plus one public 9-round
folder (69.9 MB). Values below are medians over the three multi-round matches
with ranges; the single-round match is called out separately. The fixture
digest is
`164945b659484c873e99551af4d2609b7b89d8b914b922770ad8ed5c08b9a697`.
Every pooled call reported its actual mode and operations: for both rates on
all three multi-round matches, `pool_entered=true`, `jobs_completed` equals the
round count, the forced first call has `pool_launch=true`/`pool_reused=false`
and the repeat has `pool_launch=false`/`pool_reused=true`. The pool was sized
at four configured workers; "first" includes spawning that pool, "again" reuses
it.

| Measure (seconds) | Median | Range |
| --- | ---: | ---: |
| `r6d.exe` sequential | 2.203 | 1.349-2.235 |
| `r6d.exe` with 4 threads | 0.679 | 0.677-0.690 |
| 5 Hz cold, sequential decode | 3.086 | 2.183-4.202 |
| 5 Hz cold, process pool first / again | 1.215 / 1.075 | 0.972-1.483 / 0.823-1.511 |
| 5 Hz warm native cache | 0.130 | 0.087-0.158 |
| 5 Hz response JSON | 0.173 (4.6-7.8 MB) | 0.092-0.232 |
| Full-rate cold, sequential decode | 4.668 | 3.311-4.945 |
| Full-rate cold, process pool first / again | 1.765 / 1.683 | 1.288-1.921 / 1.221-1.813 |
| Full-rate warm native cache | 0.222 | 0.177-0.277 |
| Full-rate response JSON | 0.241 (10.9-18.5 MB) | 0.207-0.305 |

On the single-round match the pool is not entered (`5hz_pool_guard` and
`full_pool_guard` are `single_round`); only sequential timings exist: 5 Hz cold
0.380 s, full-rate cold 0.540 s, warm 0.019/0.031 s, response 0.026/0.053 s,
`r6d.exe` sequential 0.347 s versus 0.342 s with four threads (one file). The
more-than-one-round and 4 MiB guards keep that case sequential. On multi-round
matches the pool cuts cold 5 Hz decode by 2.25-2.83x (per-match ratios
2.25/2.54/2.83) and full-rate by 2.57-2.64x; parser threads cut `r6d.exe` wall
time by about 2.0-3.3x (per-match ratios 1.96/3.25/3.29). The pool default of
at most four workers leaves cores for the rest of the app, at the cost of one
decompressed stream per worker. The OS disk cache was not cleared for these
runs either; "cold/warm" refer to the native cache, not disk.

## Profile and Rust tradeoff

A fresh cProfile run of one 5 Hz sample round (1,503,715 calls, 0.628 s
profiled) shows the remaining Python work, in internal-time order:

- `extract.scan_records` 0.148 s
- `gadget_evidence.observations` 0.070 s
- `scene_probe.snapshot_records` 0.055 s (110,261 envelope yields and slices)
- `bytes.find` 0.041 s for whole-stream magic scans
- `_struct.unpack_from` 0.036 s
- zstd `decompress` 0.023 s
- `extract.downsample` 0.011 s, `extract.merge_poses` 0.009 s

cProfile inflates Python call costs; the stage medians above are the real
timings. The shape is still clear: decompression is already C and a small part
of the 5 Hz median, while the Python record loop (`scan_records`), the separate
gadget object loop (`observations` plus its envelope walker), and whole-stream
byte scans make up most of the rest. `full_rate` adds about 0.088 s at full
rate, and the health/ammo projections add about 0.042 s together.

A Rust extension or a Rust decoder could target the two record/object loops and
the byte scans, and potentially replace the external Go `r6d.exe` parser. It is
not taken now because:

- Local evidence is a 24-logical-CPU Windows machine with a warm disk cache: the
  final single-round cold 5 Hz decode is about 0.42-0.60 s and a 5-9 round
  multi-round cold 5 Hz decode is about 0.97-1.48 s with the process pool.
  The measured local bottleneck is Python loops, but the local evidence does not
  show the single-round cold decode staying above about 1 s, and frozen,
  low-core and installer timings were not measured.
- There is no Rust crate or Cargo build in this repository, packaging or CI.
  The Windows PyInstaller bundle, Inno installer, release workflow and other
  platforms would need prebuilt wheels or a new toolchain step. `multiprocessing.freeze_support()`
  is added, but a frozen build has not been run.
- The parser is already a separate Go binary; the Python side owns the native
  record model and side decoders. A Rust module would need a stable FFI/data
  boundary, copied buffers or a full rewrite of the record, track, event,
  health, ammo and gadget decoders, plus a second implementation to keep in
  lockstep with the Python research probes.
- The process pool and the Python changes already give about 2.6x per 5 Hz
  round, 1.4x per full-rate round and 2.25-2.83x on multi-round cold 5 Hz
  decode, with the strict canonical check as a guard. The remaining interactive
  cost is dominated by Python loops that are simple to profile and can still be
  trimmed; a new build toolchain is a larger maintenance and release risk than
  the current local gain justifies.

Revisit the Rust question if a single-round cold 5 Hz decode remains above
about 1 s on target hardware after the Python work, if the app needs to decode
many rounds on a low-core machine where the pool cannot help, or if `r6d.exe`
is rewritten or replaced. Then start with a small Rust extension for the record
scan and gadget object walk, measured against the same strict canonical check
and profile, rather than moving the whole decoder at once.

## Reproducible baseline setup

From a checkout of the final code, with the local replays kept in the usual
game folder and the public collection in `C:/code/siege-replay-lab/out`
(never publish raw data; all benchmark artifacts stay in ignored local output):

```powershell
$env:SRL_BENCH_LOCAL_ROOT = "C:\Program Files (x86)\Ubisoft\Ubisoft Game Launcher\games\Tom Clancy's Rainbow Six Siege X\MatchReplay"
$env:SRL_BENCH_PUBLIC_ROOT = "C:\code\siege-replay-lab\out\public-replays\MatchReplay"
$env:SRL_BENCH_PARSER = "C:\code\siege-replay-lab\r6d.exe"
$env:SRL_BENCH_OUT = (Join-Path (Get-Location) "out\perf")

New-Item -ItemType Directory -Force out\perf\baseline-src | Out-Null
git archive d8c7187 -o out\perf\baseline.tar
tar -xf out\perf\baseline.tar -C out\perf\baseline-src
Remove-Item out\perf\baseline.tar
Copy-Item research\native\bench_decode.py out\perf\baseline-src\research\native\bench_decode.py

python -m research.native.bench_decode r6d --workers 8
Push-Location out\perf\baseline-src
python -m research.native.bench_decode ref --workers 8
Pop-Location
python -m research.native.bench_decode check --workers 8
python -m research.native.bench_decode check --workers 1 --units match --decode-workers 4

# Alternate baseline and final runs; use a fresh output name per run.
Push-Location out\perf\baseline-src
python -m research.native.bench_decode bench --repeat 3 --out ..\bench-baseline-1.json
Pop-Location
python -m research.native.bench_decode bench --repeat 3 --out out\perf\bench-final-1.json
# ... repeat alternating final/baseline for at least three runs per code ...
python -m research.native.bench_decode match --out out\perf\match-final.json
```

The copied harness keeps the harness hash identical between baseline and final;
the reference manifest's `code` hashes identify the baseline decoder files and
the baseline report's `code` hashes identify the code measured. The extracted
baseline directory sits inside this checkout, so a report's `git` field
resolves to the enclosing checkout HEAD rather than `d8c7187`; the code hashes
and manifest are authoritative for the baseline. `r6d` must be run before `ref`
and `bench` so the cached parser JSON exists; the reference hashes those cached
parser outputs and fails if they change.

## Verification and coverage

Commands run from the repository root (environment variables as above):

- `python -m research.native.bench_decode r6d --workers 8`: parsed 945 files,
  3 parser failures kept as expected `.fail` markers (the three local files
  without parser output).
- `python -m research.native.bench_decode ref --workers 8` on the extracted
  `d8c7187` baseline: 496 units, 487 decoded, 9 skips, 0 errors.
- `python -m research.native.bench_decode check --workers 8`: inventory and
  input hashes verified; 487 decoded identical, 9 matching skips, 0 matching
  errors, 0 mismatches, cache reload parity 27/27.
- `python -m research.native.bench_decode check --workers 1 --units match
  --decode-workers 4`: 27 decoded identical, 3 matching skips, cache parity
  27/27, pool 24/24 eligible entered (launch 1, reuse 23, jobs 140/140),
  guards `single_round=3`, fallbacks 0.
- Alternating `bench --repeat 3` runs (six reports) and `match` produced the
  tables above; all six per-round reports had the same fixture digest.
- `python -m unittest discover`: 963 tests, 11 skipped, OK (including the new
  synthetic guards, the real Windows spawn overlap test, strict JSON/sanitized
  mismatch tests, truncated-frame parity and the bounded `_parse_many` error
  test).

Missing coverage and known limits:

- The equivalence reference covers one round from each of the 83 public
  folders; 712 public files are not equivalence-checked. Local files include
  three without parser output.
- Five local match folders are single-round (three of them decoded and checked);
  they stay on the sequential guard and do not exercise the pool. Only
  multi-round matches of at least 4 MiB enter the pool.
- No frozen/PyInstaller build or Inno installer run; `freeze_support()` is
  called in `server.py`'s entry point but frozen worker start-up and installer
  packaging were not verified. Hidden-import/packaging behavior for the
  process pool is unverified.
- No low-core machine timing was measured; the local machine has 24 logical
  CPUs and the default pool uses four workers. Worker-count clamping is
  unit-tested, not timed on 2-4 cores.
- `SRL_PARSER_THREADS` caps parser processes per `_parse_many` call, not
  globally across concurrent requests; on error, already-running parser
  processes are not killed and can finish in the background up to the parser
  timeout, although the library lock is no longer held waiting for them.
  Concurrent-request parser load and a global limit were not implemented or
  measured.
- Pool fallback covers pool creation/submission exceptions and
  `BrokenExecutor`/`CancelledError` during result retrieval; other exceptions
  from result retrieval propagate as decoder errors. Only the Windows spawn
  path on this machine was exercised; low-core, frozen and other-platform
  pool failures were not.
- OS disk cache was not cleared; no cold-disk measurement. No browser/UI
  timing, live save, physical device or independent footage check was
  performed. The benchmark sample is fixed but small (15 rounds; four matches).
