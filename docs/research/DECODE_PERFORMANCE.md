# Decode performance and equivalence

What makes native decoding faster, how identical output was checked, and the
measured times. It follows the [decode speed plan](../DECODE_SPEED.md). Raw
replays, parser JSON, reference blobs and benchmark reports stay in ignored local
output (`out/perf/` or `SRL_BENCH_OUT`); treat that folder as private.

## What changed (2026-12-29)

Ported from the 2026-12-17 work onto the current decoder (`native_tracks/39`).
`EXTRACTOR` and the cache format are unchanged, so no cache is rebuilt.
The [shutdown](#shutdown) changes came after the timings and memory figures
below, which were not measured again.

- **Rounds of one match decode in parallel.** A spawn process pool, used for the
  default decoder with more than one round and at least 4 MiB of replay data.
  `SRL_DECODE_WORKERS` sets the size (default `min(4, logical_cpus // 2)`, `1`
  turns it off). Results keep file order and the earliest failing round keeps its
  error. If the pool cannot start or breaks, the rounds decode in-process and
  one `native decode: process pool unavailable (...)` line goes to stderr (the
  log file in the installed app). `build_payload(stats=...)` reports which path
  ran. Workers exit when their parent process is gone (without that watcher,
  both workers of a test pool stayed alive after their parent was killed).
- **Nothing is left running when the app releases the mutex** the update
  installer waits on; see [shutdown](#shutdown).
- **`r6d.exe` runs up to `SRL_PARSER_THREADS` at once** (same default) for
  whole-match decodes and manual Aim imports, under one process-wide limit. Live
  Review never waits on that limit. Automatic Aim imports, which can run during
  a match, and the background decode queue stay one at a time.
- **Less repeated work in the decoder:** one `memoryview` over the `.rec`;
  records scanned in place; time lists built once per track instead of once per
  sample; the clock anchor checked at its fixed offset; the kill feed parsed once;
  health and ammo share their property, countdown and timer-group scans; owner
  refs found with `bytes.find`.
- **The native cache is written with one `json.dumps`** call, not the streaming
  encoder.

Dropped from the old branch:

- Its `load_stream` rewrite. It predates the joining of split zstd frames and
  would have lost it. Only the `memoryview` slices and the single join were kept.
- Its decode-path parser change, which assumed parsing inside the library lock.
  The current path shares parser runs through `_raw_for`; the threads go over it.
- Its inlined interpolation in `downsample`; passing the time list to
  `interp_pos` does the same.

## Equivalence

`research/native/bench_decode.py` captures a reference from unmodified code and
compares a later decode with it: strict JSON, sorted keys, SHA-256 per unit. It
refuses to compare if replay files, parser output, the parser binary or the
harness changed. Match units drop only `builtAt` and `cached`.

Reference: captured at `dc5b1ea` on 2026-12-29 from a copy of the saved matches.

| Set | Coverage |
| --- | --- |
| Local, build 10079330 | 30 matches, 167 rounds, 5 Hz and full; 30 match payloads |
| Public collection, 11 older builds | 83 rounds (one per folder), 5 Hz and full |
| Total | 530 units, all decoded, no errors |
| Second reference, build 10050079 | 2 rounds, 5 Hz and full; 2 match payloads |

The reference rounds include (5 Hz units): 7 with Skopos shell switches, 13 with
Skopos, 7 with Iana, 22 with a planted defuser, 7 with `possibleProne`, 198 with
breach objects, 166 with health and ammo, and 1 with a split zstd frame.

Results on 2026-12-29, both `check` runs on the final code (`d239611`):

- `check`: 530 of 530 units identical; 30 of 30 match payloads identical again
  when reloaded from the cache.
- `check --units match --decode-workers 4`: 30 of 30 identical; the pool ran for
  27 of 27 eligible matches (164 of 164 rounds, no fallback). The other three
  are single-round matches.
- Native cache files of four sample matches at 5 Hz and full rate (before the
  shutdown changes): same names and
  same bytes as `dc5b1ea` apart from `builtAt` (8 of 8, 66 MB).

Randomized comparisons with the `dc5b1ea` functions also matched for
`scan_records` (with shell extras, pitch and stance flags), `parse_anchors`,
`fill_facing`, `row_tag`, `downsample`, `shot_positions` with and without shell
cuts, and `load_stream` with split, truncated and junk chunks. The random record
data did not reach the stance branch.

Stance is decoded only on build 10050079, which the 530-unit reference does not
contain, so it was checked separately:

- The second reference (two saved rounds, its own output folder): 6 of 6 units
  identical; both rounds have stance at 5 Hz and full rate.
- Six saved decompressed streams of one 10050079 match with their round metadata,
  decoded by the old and new code at both rates with `load_stream` replaced by a
  plain read: identical, with stance in all 12 results and `possibleProne` in 4.
- 1,500 synthetic stance streams (741 known values, 1,123 unknown boundaries):
  identical `scan_records` output.

Not covered: no saved round raises the extended-clock error (the synthetic clock
tests cover it), and most public files are not in the reference.

## Shutdown

The update installer waits only on the app's mutex, then replaces the folder
holding the Python runtime and `r6d.exe`. Before releasing it, `main()`:

1. Closes both gates, so no parser, pool or pool job starts after this point.
2. Cancels queued parses and kills running parsers (up to 5 s to be gone).
3. Cancels queued rounds, gives running ones 5 s, then kills their workers.

A decode stopped this way answers 503 or fails with "closing"; it does not fall
back to decoding in-process, and a stopped Aim import records no error against
the match. A process that survives the waits is logged.

Review found two gaps in the first version of this branch: queued parses still
started after the release, and a build arriving during shutdown created a new
pool. Checked on 2026-12-29 after the fix:

- Tests with work in flight: `main()` returns with two slow fake parsers running,
  three files queued and two busy spawn workers, and none is alive at the mutex
  release; a second build during shutdown is refused. Each fix was also removed
  in turn (10 cases), and a test failed every time.
- Source checkout, real `r6d.exe` and saved matches, leaving `main()` at four
  points of a decode. Just before exit, one run had four parsers running, one had
  four workers and two had neither; no run had both. None was alive at the
  release and no parser started after it. The mutex is frozen-build only, so its
  release was observed at the call.

Not covered: a frozen build, the installer and an update. The app's other child
processes are not stopped here: the clip clipboard helper (system PowerShell, at
most 15 s) and Explorer, neither run from the app folder, and the update
installer itself. Map auto-build is off in the installed app.

## Timings

2026-12-29, game closed, one run of `bench_decode match` per tree on the same files
(`dc5b1ea` against this code). Cold decode of a whole match, in seconds:

| Match (rounds, size) | 5 Hz old | 5 Hz new, 1 process | 5 Hz new, 4 workers | Full old | Full new, 1 process | Full new, 4 workers |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Local (1, 21 MB) | 2.25 | 1.19 | - | 2.33 | 1.18 | - |
| Local (6, 47 MB) | 7.38 | 3.27 | 1.55 | 6.36 | 4.05 | 2.05 |
| Local (9, 70 MB) | 11.14 | 5.09 | 1.83 | 9.46 | 6.02 | 2.40 |
| Public (9, 70 MB) | 10.77 | 3.87 | 1.42 | 7.50 | 4.79 | 1.91 |

The 4-worker times include starting the pool. `r6d` parsing is separate and unchanged in one
process (about 2.1 s for 9 rounds); running it in threads takes about 0.7 s. One run each, so treat
small differences as noise.

## Memory

Largest local match (9 rounds), peak working set on this PC:

| Run | Parent | Each worker, peak | Each worker, idle after |
| --- | ---: | ---: | ---: |
| `dc5b1ea`, full rate / 5 Hz | 310 / 238 MB | - | - |
| New, sequential | 307 / 241 MB | - | - |
| New, 4 workers | 206 / 99 MB | 180-212 MB | 50-56 MB |

Workers stay alive until the app exits, about 220 MB for four.

## Reproduce

```powershell
$env:SRL_BENCH_LOCAL_ROOT = "$PWD\out\replays\local"   # a copy of MatchReplay
$env:SRL_BENCH_PUBLIC_ROOT = "<checkout with the public collection>\out\public-replays\MatchReplay"
$env:SRL_BENCH_PARSER = "$PWD\r6d.exe"
$env:SRL_BENCH_OUT = "$PWD\out\perf"

# Baseline tree: the old code with today's harness copied in.
New-Item -ItemType Directory -Force out\baseline | Out-Null
git archive dc5b1ea -o out\baseline.tar; tar -xf out\baseline.tar -C out\baseline
Copy-Item research\native\bench_decode.py out\baseline\research\native\

python -m research.native.bench_decode r6d
Push-Location out\baseline; python -m research.native.bench_decode ref; Pop-Location
python -m research.native.bench_decode coverage
python -m research.native.bench_decode check
python -m research.native.bench_decode check --units match --decode-workers 4
python -m research.native.bench_decode bench --out out\perf\bench.json    # also from out\baseline
python -m research.native.bench_decode match --out out\perf\match.json
```

Without `SRL_BENCH_LOCAL_ROOT` the harness reads the folder the app would use.
The game saves and rotates matches there, which makes `check` fail on a changed
inventory, so copy them first. Run `bench` and `match` with the game closed.

## Not done

- The installer and the release spec were not built. A one-folder PyInstaller
  6.22.3 build of `server.py` alone (no UI or artwork) decoded a 9-round match on
  2026-12-29: one server, four decode workers, one listening port, and no process
  left 4 s after the server was force-killed. It did not exercise an update.
- No 2-4 core machine was timed.
- Scripts that call `build_payload` need an `if __name__ == "__main__":` guard,
  or set `SRL_DECODE_WORKERS=1`: spawned workers import the main script.
- `gadget_evidence` and `plant_evidence` still walk the snapshot records several
  times per round. Sharing one walk is the next candidate.
- Rust was not prototyped; the [decision rules](../DECODE_SPEED.md) still apply.
