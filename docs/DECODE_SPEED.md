# Decode speed plan · 2026-12-17

**2026-12-29:** round decoding and `r6d.exe` now run in parallel and the decoder
repeats less work. [Decode performance](research/DECODE_PERFORMANCE.md) has the
measurements and what of this plan is still open: per-round feed persistence,
the 20-match baseline and the Rust gate.

Measure **time until the newest map opens** first, then total library time and
responsiveness while decoding. A ready feed still needs native tracks for
playback. Aim indexing is a separate operation. The [historical timings](archive/NEXT.md)
of 2.43–3.15 s for six rounds excluded HTTP and tracks; they cannot establish
today's bottleneck. The following numbers are targets, not observed results.

**Smoke check (2026-12-17):** after listing 84 saved league matches, one
`ReplayLibrary.start_decode_job` call through queue completion took 1.86 s
for match `73659a1705462542` with the local `r6d.exe`. Inventory showed all
six files decoded. Game build not recorded. This single run excludes HTTP,
tracks and rendering and does not establish a speedup.

1. **Baseline on Windows.** Build a repeatable harness under `research/` with
   20 fixed saved matches (include Custom, standard, large streams, multiple
   builds and a six-round subset). Keep recordings and per-file logs local.
   Record hardware, app/parser revisions and corpus hashes. Run five times
   each with fresh app data, same-process cache hits and a restarted process
   retaining data. Separate OS cache effects. Time directory scan, queue wait,
   `r6d` subprocesses, JSON parsing, publication, native decompression, frame
   walk, extraction, cache I/O and first rendered frame. Report median, p95,
   maximum, peak process-tree memory, failures and cache hits. Compare review
   latency with the queue idle and busy. Proposed p95 budgets: cached feed
   250 ms, cold single round 1.5 s, six rounds 4 s, first native 5 Hz load 2 s.
2. **Avoid repeat work.** Persist successful per-round feeds across restarts
   with file identity, parser and schema versions, atomic replacement and a
   size cap. Test changed files, moved roots and interrupted writes. Compare
   one vs two parser workers within the newest map, keeping round order and
   reserving capacity for playback. Reject changes that worsen review p95 by
   more than 10% or lose evidence. If process launch dominates, benchmark a
   batch mode in the existing Go parser before changing languages.
3. **Rust decision.** After step 2, prototype only if a CPU stage accounts for
   at least half of slow-request time and at least 20% of cases exceed their
   budget by 25%. If that stage is the Python native frame walk, expose a
   bounded Rust reader behind the existing extractor interface. Compare both
   paths on the same corpus, truncated files and unsupported builds. Require
   identical canonical results, timing, gaps and error codes, at least 2×
   stage p95 improvement, better end-to-end p95 and no peak memory increase.
   Validate Windows packaging and upgrade with a Python fallback switch;
   drop the prototype if it misses these gates.
