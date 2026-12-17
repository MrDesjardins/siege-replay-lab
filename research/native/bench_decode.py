"""Reproducible decode benchmark and output-equivalence check.

Everything is read-only against the replay folders; all artifacts go under
``out/perf/`` (ignored by Git). Subcommands::

    python -m research.native.bench_decode r6d        # run r6d.exe once per file, cache the JSON
    python -m research.native.bench_decode ref        # capture reference outputs with the CURRENT code
    python -m research.native.bench_decode check      # re-decode and compare with the reference
    python -m research.native.bench_decode bench      # cold/warm per-stage timings on a fixed sample
    python -m research.native.bench_decode match      # whole-match timings: r6d threads, process pool, JSON

``ref`` must be run on the code you want to stay equivalent to (the baseline
commit). ``check`` then recomputes the same units and compares canonical JSON
(sorted keys) by SHA-256, reporting the first differing path on a mismatch.

Units
-----
* ``round``: ``extract.process_round`` for one ``.rec`` in the 5 Hz and the
  full-rate mode. An exception is part of the reference (type and message).
* ``match``: ``native_tracks.build_payload`` (5 Hz) for a whole match folder,
  with the wall-clock ``builtAt`` and the ``cached`` flag removed.

The decode input is the r6d.exe JSON per file, cached once in
``out/perf/r6d`` so that the Python decoder is the only thing that changes
between ``ref`` and ``check``. Match keys are never printed.
"""

from __future__ import annotations

import argparse
import cProfile
import concurrent.futures as futures
import gzip
import hashlib
import io
import json
import os
import platform
import pstats
import re
import statistics
import subprocess
import sys
import tempfile
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

OUT = ROOT / "out" / "perf"
MAIN_CHECKOUT = Path(r"C:\code\siege-replay-lab")
LOCAL_ROOT = Path(os.environ.get(
    "SRL_BENCH_LOCAL_ROOT",
    r"C:\Program Files (x86)\Ubisoft\Ubisoft Game Launcher\games\Tom Clancy's Rainbow Six Siege X\MatchReplay"))
PUBLIC_ROOT = Path(os.environ.get(
    "SRL_BENCH_PUBLIC_ROOT", str(MAIN_CHECKOUT / "out" / "public-replays" / "MatchReplay")))
PARSER = Path(os.environ.get("SRL_BENCH_PARSER", str(MAIN_CHECKOUT / "r6d.exe")))
# Rejected download that crashes the parser (docs/KNOWN_ISSUES.md).
PUBLIC_EXCLUDE = {"Match-2026-06-21_16-36-16-29796"}
PUBLIC_PER_MATCH = 1  # rounds taken from each public folder (the second, else the first) for the reference set


# ---------------------------------------------------------------- inventory


def _round_files(match_dir: Path) -> list[Path]:
    return sorted(match_dir.glob("*.rec"))


def inventory() -> dict:
    """``{"local": {match: [rec,...]}, "public": {...}}`` (paths, no hashing)."""
    out = {"local": {}, "public": {}}
    for kind, root in (("local", LOCAL_ROOT), ("public", PUBLIC_ROOT)):
        if not root.is_dir():
            continue
        for directory in sorted(root.glob("Match-*")):
            if directory.name in PUBLIC_EXCLUDE and kind == "public":
                continue
            recs = _round_files(directory)
            if recs:
                out[kind][directory.name] = recs
    return out


def unit_id(kind: str, path: Path) -> str:
    return f"{kind[0]}-{path.parent.name}-{path.stem}".replace(" ", "_")


def r6d_cache_path(kind: str, path: Path) -> Path:
    return OUT / "r6d" / f"{unit_id(kind, path)}.json"


def r6d_json(kind: str, path: Path) -> dict | None:
    cache = r6d_cache_path(kind, path)
    try:
        return json.loads(cache.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None


def run_r6d(path: Path) -> tuple[bytes | None, float, str]:
    start = time.perf_counter()
    try:
        process = subprocess.run([str(PARSER), str(path)], stdin=subprocess.DEVNULL,
                                 stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=120,
                                 creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
    except (OSError, subprocess.TimeoutExpired) as exc:
        return None, time.perf_counter() - start, type(exc).__name__
    elapsed = time.perf_counter() - start
    if process.returncode != 0:
        return None, elapsed, f"exit {process.returncode}"
    try:
        json.loads(process.stdout)
    except ValueError:
        return None, elapsed, "invalid json"
    return process.stdout, elapsed, ""


def cmd_r6d(args) -> int:
    inv = inventory()
    jobs = [(kind, p) for kind in ("local", "public") for recs in inv[kind].values() for p in recs]
    (OUT / "r6d").mkdir(parents=True, exist_ok=True)
    todo = [(k, p) for k, p in jobs if args.force or not r6d_cache_path(k, p).is_file()
            and not r6d_cache_path(k, p).with_suffix(".fail").is_file()]
    print(f"{len(jobs)} files, {len(todo)} to parse with {PARSER.name}")
    failures = 0

    def work(job):
        kind, path = job
        body, elapsed, error = run_r6d(path)
        target = r6d_cache_path(kind, path)
        if body is None:
            target.with_suffix(".fail").write_text(error, encoding="utf-8")
        else:
            target.write_bytes(body)
        return elapsed, bool(error)

    with futures.ThreadPoolExecutor(args.workers) as pool:
        for _elapsed, failed in pool.map(work, todo):
            failures += failed
    print(f"done, {failures} parser failures (kept as .fail markers)")
    return 0


# ---------------------------------------------------------------- canonical form


def canonical(value) -> bytes:
    return json.dumps(value, sort_keys=True, separators=(",", ":"), ensure_ascii=False,
                      default=str).encode("utf-8")


def first_difference(a, b, path="$"):
    if type(a) is not type(b):
        return f"{path}: type {type(a).__name__} != {type(b).__name__}"
    if isinstance(a, dict):
        for key in sorted(set(a) | set(b), key=str):
            if key not in a or key not in b:
                return f"{path}.{key}: present in only one"
            found = first_difference(a[key], b[key], f"{path}.{key}")
            if found:
                return found
        return None
    if isinstance(a, list):
        if len(a) != len(b):
            return f"{path}: length {len(a)} != {len(b)}"
        for i, (x, y) in enumerate(zip(a, b)):
            found = first_difference(x, y, f"{path}[{i}]")
            if found:
                return found
        return None
    return None if a == b or (a != a and b != b) else f"{path}: {a!r} != {b!r}"


# ---------------------------------------------------------------- units


def _round_number(raw, path, fallback):
    import native_tracks
    return native_tracks.round_number(raw, path, fallback)


def decode_round_unit(kind: str, rec: str, mode: str) -> dict:
    """Run one process_round and return ``{"ok": record}`` or ``{"error": ...}``."""
    import native_tracks
    from research.native import extract
    raw = r6d_json(kind, Path(rec))
    if raw is None:
        return {"skip": "no parser output"}
    number = _round_number(raw, Path(rec), 1)
    try:
        record = extract.process_round(rec, raw, number, native_tracks._caveats(), full=(mode == "full"))
    except Exception as exc:  # noqa: BLE001 - failures are part of the reference
        return {"error": f"{type(exc).__name__}: {exc}"}
    return {"ok": record}


def decode_match_unit(kind: str, directory: str) -> dict:
    import native_tracks
    recs = _round_files(Path(directory))
    raws = [r6d_json(kind, rec) for rec in recs]
    if any(raw is None for raw in raws):
        return {"skip": "no parser output"}
    with tempfile.TemporaryDirectory(prefix="srl-bench-") as cache:
        try:
            payload = native_tracks.build_payload(directory, raws, cache_dir=cache, match_id="bench",
                                                  round_pairs=list(zip(recs, raws)))
        except Exception as exc:  # noqa: BLE001
            return {"error": f"{type(exc).__name__}: {exc}"}
    payload = json.loads(json.dumps(payload, default=str))
    payload.get("provenance", {}).pop("builtAt", None)
    payload.pop("cached", None)
    return {"ok": payload}


def _worker(task):
    unit, kind, target, mode = task
    start = time.perf_counter()
    if unit == "round":
        result = decode_round_unit(kind, target, mode)
    else:
        result = decode_match_unit(kind, target)
    body = canonical(result)
    return (task, hashlib.sha256(body).hexdigest(), len(body), gzip.compress(body, 3),
            time.perf_counter() - start, result.get("error") or result.get("skip"))


# ---------------------------------------------------------------- reference set


def reference_tasks() -> list[tuple]:
    inv = inventory()
    tasks = []
    for name, recs in inv["local"].items():
        for rec in recs:
            for mode in ("5hz", "full"):
                tasks.append(("round", "local", str(rec), mode))
        tasks.append(("match", "local", str(recs[0].parent), "5hz"))
    # Public: one round from every folder that has parser output, which spreads
    # the reference over every map and build in the league collection.
    for name, recs in inv["public"].items():
        usable = [rec for rec in recs if r6d_json("public", rec) is not None]
        if not usable:
            continue
        picks = (usable[1:] or usable)[:PUBLIC_PER_MATCH]
        for rec in picks:
            for mode in ("5hz", "full"):
                tasks.append(("round", "public", str(rec), mode))
    return tasks


def task_key(task) -> str:
    unit, kind, target, mode = task
    path = Path(target)
    base = unit_id(kind, path) if unit == "round" else f"{kind[0]}-{path.name}"
    return f"{unit}.{base}.{mode}"


def run_tasks(tasks, workers, ref_dir: Path | None):
    results = {}
    started = time.perf_counter()
    with futures.ProcessPoolExecutor(workers) as pool:
        for n, (task, digest, size, blob, elapsed, error) in enumerate(pool.map(_worker, tasks, chunksize=1), 1):
            key = task_key(task)
            results[key] = {"sha256": digest, "bytes": size, "seconds": round(elapsed, 3), "error": error}
            if ref_dir is not None:
                (ref_dir / f"{key}.json.gz").write_bytes(blob)
            if n % 25 == 0:
                print(f"  {n}/{len(tasks)} units, {time.perf_counter() - started:.0f}s", flush=True)
    return results


def cmd_ref(args) -> int:
    ref_dir = OUT / "ref"
    ref_dir.mkdir(parents=True, exist_ok=True)
    tasks = reference_tasks()
    if args.limit:
        tasks = tasks[:args.limit]
    print(f"capturing {len(tasks)} reference units with {args.workers} workers")
    results = run_tasks(tasks, args.workers, ref_dir)
    manifest = {"git": _git_head(), "python": platform.python_version(), "units": results}
    (ref_dir / "manifest.json").write_text(json.dumps(manifest, indent=1, sort_keys=True), encoding="utf-8")
    rounds = [k for k in results if k.startswith("round.") and k.endswith(".5hz")]
    errors = [k for k, v in results.items() if v["error"]]
    print(f"{len(results)} units ({len(rounds)} rounds in 5hz mode), {len(errors)} reference errors")
    return 0


def cmd_check(args) -> int:
    ref_dir = OUT / "ref"
    manifest = json.loads((ref_dir / "manifest.json").read_text(encoding="utf-8"))
    reference = manifest["units"]
    wanted = set(reference)
    tasks = [t for t in reference_tasks() if task_key(t) in wanted
             and (args.units == "all" or t[0] == args.units)]
    if args.limit:
        tasks = tasks[:args.limit]
    print(f"checking {len(tasks)} units against reference from {manifest['git'][:10]}")
    results = {}
    started = time.perf_counter()
    mismatches = []

    def consume(items):
        for task, digest, size, blob, elapsed, _error in items:
            key = task_key(task)
            results[key] = elapsed
            if digest != reference[key]["sha256"]:
                old = json.loads(gzip.decompress((ref_dir / f"{key}.json.gz").read_bytes()))
                new = json.loads(gzip.decompress(blob))
                mismatches.append((key, first_difference(old, new)))
            if len(results) % 25 == 0:
                print(f"  {len(results)}/{len(tasks)} units, {time.perf_counter() - started:.0f}s", flush=True)

    sequential = [t for t in tasks if t[0] == "match"] if args.decode_workers > 1 else []
    pooled = [t for t in tasks if t not in sequential]
    if pooled:
        with futures.ProcessPoolExecutor(args.workers) as pool:
            consume(pool.map(_worker, pooled, chunksize=1))
    for task in sequential:
        consume([_worker(task)])
    rounds = sum(1 for k in results if k.startswith("round.") and k.endswith(".5hz"))
    local = sum(1 for k in results if k.startswith("round.l-") and k.endswith(".5hz"))
    public = rounds - local
    matches = sum(1 for k in results if k.startswith("match."))
    print(f"compared {len(results)} units: {local} local and {public} public rounds (each in 5hz and full mode), "
          f"{matches} match payloads")
    if mismatches:
        print(f"{len(mismatches)} MISMATCHES")
        for key, where in mismatches[:20]:
            print(f"  {key}: {where}")
        return 1
    print("all outputs identical (canonical JSON, sorted keys, SHA-256 per unit)")
    return 0


def _git_head() -> str:
    try:
        return subprocess.run(["git", "rev-parse", "HEAD"], cwd=ROOT, capture_output=True, text=True).stdout.strip()
    except OSError:
        return "unknown"


# ---------------------------------------------------------------- benchmark


def bench_sample() -> list[tuple[str, Path]]:
    """Fixed sample: ~10 local rounds over several maps/builds + 5 public rounds.

    Chosen deterministically from the parser output: one round per distinct
    (map site, build) pair in name order until 10 local rounds are taken, then
    5 public rounds from distinct folders.
    """
    inv = inventory()
    sample, seen = [], set()
    for kind, limit in (("local", 10), ("public", 5)):
        taken = 0
        for name, recs in inv[kind].items():
            for rec in recs[1:2] or recs[:1]:
                raw = r6d_json(kind, rec)
                if raw is None:
                    continue
                site = (raw.get("site") or "").split(",")[0]
                sig = ((kind, (raw.get("map") or {}).get("id"), raw.get("codeVersion"), site) if kind == "local"
                       else (kind, raw.get("codeVersion")))
                if sig in seen:
                    continue
                seen.add(sig)
                sample.append((kind, rec))
                taken += 1
                break
            if taken >= limit:
                break
    return sample


EXTRACT_STAGES = ("load_stream", "parse_anchors", "has_extended_custom_clock", "find_frames", "clock_fit",
                  "scan_records", "downsample", "full_rate", "parse_feed")
# (module name inside research.native, function) timed as "module.function"
SIDE_STAGES = (("gadget_evidence", "timed_candidates"), ("player_health", "tracks"),
               ("weapon_ammo", "tracks"), ("weapon_ammo", "packet_elimination_times"),
               ("weapon_ammo", "kill_summaries"))


class StageTimer:
    """Wrap decoder functions to accumulate wall time without altering results.

    None of the timed functions call each other, so ``other`` (total minus their
    sum) is the track building, event assembly and validation inside process_round.
    """

    def __init__(self):
        from research.native import extract
        import importlib
        self.targets = [(extract, name, name) for name in EXTRACT_STAGES if hasattr(extract, name)]
        for module, name in SIDE_STAGES:
            mod = importlib.import_module(f"research.native.{module}")
            if hasattr(mod, name):
                self.targets.append((mod, name, f"{module}.{name}"))
        self.totals: dict[str, float] = {}
        self.originals = []

    def __enter__(self):
        for module, name, label in self.targets:
            original = getattr(module, name)
            self.originals.append((module, name, original))

            def make(label, original):
                def wrapper(*a, **k):
                    start = time.perf_counter()
                    try:
                        return original(*a, **k)
                    finally:
                        self.totals[label] = self.totals.get(label, 0.0) + time.perf_counter() - start
                return wrapper
            setattr(module, name, make(label, original))
        return self

    def __exit__(self, *exc):
        for module, name, original in self.originals:
            setattr(module, name, original)


def _median(values):
    return statistics.median(values) if values else float("nan")


def cmd_bench(args) -> int:
    import native_tracks
    from research.native import extract
    sample = bench_sample()
    if not sample:
        print("no sample (run the r6d subcommand first)")
        return 1
    machine = {"cpu": platform.processor(), "python": platform.python_version(), "os": platform.platform(),
               "cpus": os.cpu_count(), "git": _git_head()[:10]}
    try:
        import zstandard
        machine["zstandard"] = zstandard.__version__
    except ImportError:
        pass
    print("machine:", json.dumps(machine))
    report = {"machine": machine, "rounds": []}
    stage_sums: dict[str, list[float]] = {}
    for kind, rec in sample:
        raw = r6d_json(kind, rec)
        size = rec.stat().st_size
        number = _round_number(raw, rec, 1)
        row = {"unit": unit_id(kind, rec)[:6] + str(len(report["rounds"])), "kind": kind, "bytes": size,
               "build": raw.get("codeVersion")}
        # r6d.exe (external parser, one process per file in the app)
        times = []
        for _ in range(args.repeat):
            _, elapsed, _err = run_r6d(rec)
            times.append(elapsed)
        row["r6d"] = _median(times)
        # Floor: read + zstd decompress only (what load_stream cannot beat in Python)
        for mode in ("5hz", "full"):
            best = None
            for _ in range(args.repeat):
                with StageTimer() as timer:
                    start = time.perf_counter()
                    try:
                        extract.process_round(str(rec), json.loads(json.dumps(raw)), number,
                                              native_tracks._caveats(), full=(mode == "full"))
                    except Exception as exc:  # noqa: BLE001
                        row[f"{mode}_error"] = f"{type(exc).__name__}"
                        break
                    total = time.perf_counter() - start
                if best is None or total < best[0]:
                    best = (total, dict(timer.totals))
            if best:
                row[mode] = {"total": best[0], **best[1],
                             "other": best[0] - sum(best[1].values())}
                for key, value in row[mode].items():
                    stage_sums.setdefault(f"{mode}.{key}", []).append(value)
        # End to end through build_payload on this single round: cold (empty cache) then warm
        with tempfile.TemporaryDirectory(prefix="srl-bench-") as cache:
            cold = warm = None
            for phase in ("cold", "warm", "warm"):
                start = time.perf_counter()
                payload = native_tracks.build_payload(rec.parent, [raw], cache_dir=cache, match_id="bench",
                                                      round_pairs=[(rec, raw)])
                elapsed = time.perf_counter() - start
                if phase == "cold":
                    cold = elapsed
                else:
                    warm = elapsed if warm is None else min(warm, elapsed)
            start = time.perf_counter()
            body = json.dumps(native_tracks.split_payload(payload, number), ensure_ascii=False,
                              separators=(",", ":")).encode("utf-8")
            row["http_json"] = time.perf_counter() - start
            row["response_bytes"] = len(body)
            row["cold"], row["warm"] = cold, warm
        report["rounds"].append(row)
        print(f"{row['unit']:10s} {size / 1e6:6.1f} MB  r6d {row['r6d']:.3f}s  "
              f"5hz {row.get('5hz', {}).get('total', float('nan')):.3f}s  "
              f"full {row.get('full', {}).get('total', float('nan')):.3f}s  "
              f"cold {cold:.3f}s  warm {warm:.3f}s  json {row['http_json']:.3f}s", flush=True)
    summary = {k: _median(v) for k, v in stage_sums.items()}
    summary["r6d"] = _median([r["r6d"] for r in report["rounds"]])
    for key in ("cold", "warm", "http_json"):
        summary[key] = _median([r[key] for r in report["rounds"]])
    summary["total_cold_sum"] = sum(r["cold"] for r in report["rounds"])
    report["median"] = summary
    print("\nmedian per round (seconds):")
    for key in sorted(summary):
        print(f"  {key:28s} {summary[key]:.4f}")
    if args.out:
        Path(args.out).parent.mkdir(parents=True, exist_ok=True)
        Path(args.out).write_text(json.dumps(report, indent=1), encoding="utf-8")
    if args.profile:
        kind, rec = sample[0]
        raw = r6d_json(kind, rec)
        profiler = cProfile.Profile()
        profiler.enable()
        extract.process_round(str(rec), raw, _round_number(raw, rec, 1), native_tracks._caveats())
        profiler.disable()
        stream = io.StringIO()
        pstats.Stats(profiler, stream=stream).sort_stats("tottime").print_stats(18)
        print(stream.getvalue())
    return 0


def match_sample() -> list[tuple[str, Path]]:
    """3 local matches of different length plus 1 public folder (by name order)."""
    inv = inventory()
    local = [(name, recs) for name, recs in inv["local"].items()
             if all(r6d_json("local", r) is not None for r in recs)]
    picks = []
    by_len = sorted(local, key=lambda item: len(item[1]))
    for name, recs in (by_len[0], by_len[len(by_len) // 2], by_len[-1]):
        picks.append(("local", recs[0].parent))
    for name, recs in inv["public"].items():
        if len(recs) >= 6 and all(r6d_json("public", r) is not None for r in recs):
            picks.append(("public", recs[0].parent))
            break
    return picks


def cmd_match(args) -> int:
    """Whole-match timings: r6d threads, process pool, cold/warm, response JSON."""
    import native_tracks
    threads = args.parser_threads
    report = []
    for kind, directory in match_sample():
        recs = _round_files(directory)
        raws = [r6d_json(kind, r) for r in recs]
        size = sum(r.stat().st_size for r in recs)
        row = {"kind": kind, "rounds": len(recs), "mb": round(size / 1e6, 1)}
        start = time.perf_counter()
        for rec in recs:
            run_r6d(rec)
        row["r6d_seq"] = time.perf_counter() - start
        start = time.perf_counter()
        with futures.ThreadPoolExecutor(threads) as pool:
            list(pool.map(run_r6d, recs))
        row["r6d_threads"] = time.perf_counter() - start
        for rate in ("5hz", "full"):
            for label, workers in (("seq", "1"), ("pool", str(args.decode_workers))):
                # the first pooled run of the process includes starting the workers
                for phase in (("first", "again") if label == "pool" else ("only",)):
                    os.environ["SRL_DECODE_WORKERS"] = workers
                    with tempfile.TemporaryDirectory(prefix="srl-bench-") as cache:
                        pairs = list(zip(recs, raws))
                        start = time.perf_counter()
                        payload = native_tracks.build_payload(directory, raws, cache_dir=cache, match_id="bench",
                                                              round_pairs=pairs, rate=rate)
                        row[f"{rate}_cold_{label}" + ("" if phase == "only" else f"_{phase}")] = time.perf_counter() - start
                        if label == "seq":
                            start = time.perf_counter()
                            native_tracks.build_payload(directory, raws, cache_dir=cache, match_id="bench",
                                                        round_pairs=pairs, rate=rate)
                            row[f"{rate}_warm"] = time.perf_counter() - start
                            start = time.perf_counter()
                            body = json.dumps(native_tracks.split_payload(payload, 1), ensure_ascii=False,
                                              separators=(",", ":")).encode("utf-8")
                            row[f"{rate}_response"] = time.perf_counter() - start
                            row[f"{rate}_response_mb"] = round(len(body) / 1e6, 1)
        report.append(row)
        print(json.dumps({k: (round(v, 3) if isinstance(v, float) else v) for k, v in row.items()}), flush=True)
    if args.out:
        Path(args.out).parent.mkdir(parents=True, exist_ok=True)
        Path(args.out).write_text(json.dumps(report, indent=1), encoding="utf-8")
    return 0


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = parser.add_subparsers(dest="command", required=True)
    p = sub.add_parser("r6d")
    p.add_argument("--workers", type=int, default=8)
    p.add_argument("--force", action="store_true")
    p.set_defaults(func=cmd_r6d)
    for name, func in (("ref", cmd_ref), ("check", cmd_check)):
        p = sub.add_parser(name)
        p.add_argument("--workers", type=int, default=8)
        p.add_argument("--limit", type=int, default=0, help="only the first N units (smoke test)")
        p.add_argument("--units", choices=("all", "round", "match"), default="all",
                       help="check only these units (check only)")
        p.add_argument("--decode-workers", type=int, default=1,
                       help="SRL_DECODE_WORKERS for the match units (1 = sequential; >1 exercises the process pool)")
        p.set_defaults(func=func)
    p = sub.add_parser("match")
    p.add_argument("--parser-threads", type=int, default=4)
    p.add_argument("--decode-workers", type=int, default=4)
    p.add_argument("--out")
    p.set_defaults(func=cmd_match)
    p = sub.add_parser("bench")
    p.add_argument("--repeat", type=int, default=3)
    p.add_argument("--out", help="write the JSON report here")
    p.add_argument("--profile", action="store_true", help="cProfile one 5 Hz round")
    p.set_defaults(func=cmd_bench)
    args = parser.parse_args(argv)
    if getattr(args, "decode_workers", None) is not None:
        os.environ["SRL_DECODE_WORKERS"] = str(args.decode_workers)
    return args.func(args)


if __name__ == "__main__":
    raise SystemExit(main())
