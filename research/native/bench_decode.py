"""Reproducible decode benchmark and output-equivalence check.

Everything is read-only against the replay folders; all artifacts go under
``out/perf/`` (ignored by Git) or ``SRL_BENCH_OUT``. Subcommands::

    python -m research.native.bench_decode r6d        # run r6d.exe once per file, cache the JSON
    python -m research.native.bench_decode ref        # capture reference outputs with the CURRENT code
    python -m research.native.bench_decode check      # re-decode and compare with the reference
    python -m research.native.bench_decode coverage   # which decoder paths the reference set exercises
    python -m research.native.bench_decode bench      # cold/warm per-stage timings on a fixed sample
    python -m research.native.bench_decode match      # whole-match timings: r6d threads, process pool, JSON

Paths come from ``SRL_BENCH_LOCAL_ROOT``, ``SRL_BENCH_PUBLIC_ROOT``,
``SRL_BENCH_PARSER`` and ``SRL_BENCH_OUT``. Without ``SRL_BENCH_LOCAL_ROOT``
the replay folder the app would use is read (``app_paths.resolve_replay_root``);
copy a fixed set of match folders elsewhere and point the variable at it when
the game may save new matches between ``ref`` and ``check``.

``ref`` must be run on the code you want to stay equivalent to (the baseline
commit, with this harness file copied into that tree). It persists an exact
unit inventory keyed by opaque IDs, replay/parser-output hashes, the parser
binary hash, code-module hashes and the harness version/hash. ``check`` then
recomputes the same units, fails on missing/extra units or changed inputs, and
compares strict JSON-visible canonical output (sorted keys, no ``default=str``)
by SHA-256. Mismatches report structural positions and hashes only, never raw
private scalars, keys or paths.

Units
-----
* ``round``: ``extract.process_round`` for one ``.rec`` in the 5 Hz and the
  full-rate mode. An exception is part of the reference (type and message).
* ``match``: ``native_tracks.build_payload`` (5 Hz) for a whole match folder,
  with the wall-clock ``builtAt`` and the ``cached`` flag removed.

The decode input is the r6d.exe JSON per file, cached once in
``out/perf/r6d`` so that the Python decoder is the only thing that changes
between ``ref`` and ``check``. Match keys and file paths are never printed.
All files under the output directory are private local artifacts.
"""

from __future__ import annotations

import argparse
import collections
import concurrent.futures as futures
from contextlib import contextmanager
import cProfile
import gzip
import hashlib
import inspect
import io
import json
import os
import platform
import pstats
import statistics
import subprocess
import sys
import tempfile
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

OUT = Path(os.environ.get("SRL_BENCH_OUT", str(ROOT / "out" / "perf")))


def _local_root() -> Path:
    override = os.environ.get("SRL_BENCH_LOCAL_ROOT")
    if override:
        return Path(override)
    import app_paths
    found, _source = app_paths.resolve_replay_root()
    return found if found is not None else ROOT / "out" / "replays"


LOCAL_ROOT = _local_root()
PUBLIC_ROOT = Path(os.environ.get(
    "SRL_BENCH_PUBLIC_ROOT", str(ROOT / "out" / "public-replays" / "MatchReplay")))
PARSER = Path(os.environ.get("SRL_BENCH_PARSER", str(ROOT / "r6d.exe")))
# Rejected download that crashes the parser (docs/KNOWN_ISSUES.md).
PUBLIC_EXCLUDE = {"Match-2026-06-21_16-36-16-29796"}
PUBLIC_PER_MATCH = 1  # rounds taken from each public folder for the reference set
HARNESS_VERSION = "bench_decode/3"
DECODER_FILES = (
    "native_tracks.py",
    "server.py",
    "round_outcome.py",
    "research/native/extract.py",
    "research/native/plant_evidence.py",
    "research/native/gadget_evidence.py",
    "research/native/player_health.py",
    "research/native/weapon_ammo.py",
    "research/native/scene_probe.py",
    "research/native/builds.py",
)


# ---------------------------------------------------------------- hashing / metadata


def _sha256_bytes(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def _sha256_file(path: Path, cache: dict | None = None) -> str:
    key = None
    if cache is not None:
        stat = path.stat()
        key = (str(path), stat.st_size, stat.st_mtime_ns)
        if key in cache:
            return cache[key]
    digest = hashlib.sha256()
    with open(path, "rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(chunk)
    value = digest.hexdigest()
    if cache is not None and key is not None:
        cache[key] = value
    return value


def _harness_meta() -> dict:
    return {"version": HARNESS_VERSION, "sha256": _sha256_file(Path(__file__).resolve())}


def _parser_meta() -> dict:
    if not PARSER.is_file():
        return {"name": PARSER.name, "missing": True}
    return {"name": PARSER.name, "bytes": PARSER.stat().st_size, "sha256": _sha256_file(PARSER)}


def _code_meta() -> dict:
    out = {}
    for rel in DECODER_FILES:
        path = ROOT / rel
        if path.is_file():
            out[rel] = _sha256_file(path)
    return out


def _machine_meta() -> dict:
    machine = {
        "cpu": platform.processor(), "python": platform.python_version(),
        "os": platform.platform(), "cpus": os.cpu_count(),
        "git": _git_head()[:10],
        "harness": _harness_meta(), "code": _code_meta(),
        "disk_cache": "OS page cache was not cleared; file_read_first/repeat are in-process reads",
    }
    try:
        import zstandard
        machine["zstandard"] = zstandard.__version__
    except ImportError:
        pass
    return machine


def _git_head() -> str:
    try:
        return subprocess.run(["git", "rev-parse", "HEAD"], cwd=ROOT, capture_output=True, text=True).stdout.strip()
    except OSError:
        return "unknown"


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
            if not directory.is_dir():
                continue
            if directory.name in PUBLIC_EXCLUDE and kind == "public":
                continue
            recs = _round_files(directory)
            if recs:
                out[kind][directory.name] = recs
    return out


def _relpath(path: Path, kind: str) -> str:
    root = (LOCAL_ROOT if kind == "local" else PUBLIC_ROOT).resolve()
    try:
        return path.resolve().relative_to(root).as_posix()
    except ValueError:
        return path.name


def _opaque_id(parts) -> str:
    return hashlib.sha256("\x1f".join(str(part) for part in parts).encode("utf-8")).hexdigest()[:32]


def unit_id(kind: str, path: Path) -> str:
    """Opaque round-file ID (used for the r6d cache name and fixture)."""
    return f"round-{_opaque_id(['round', kind, _relpath(path, kind), ''])}"


def task_key(task) -> str:
    unit, kind, target, mode = task
    rel = _relpath(Path(target), kind)
    return f"{unit}-{_opaque_id([unit, kind, rel, mode])}"


def r6d_cache_path(kind: str, path: Path) -> Path:
    return OUT / "r6d" / f"{unit_id(kind, path)}.json"


def r6d_json(kind: str, path: Path) -> dict | None:
    cache = r6d_cache_path(kind, path)
    if cache.with_suffix(".fail").is_file():
        return None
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
        body, _elapsed, error = run_r6d(path)
        target = r6d_cache_path(kind, path)
        failure = target.with_suffix(".fail")
        if body is None:
            failure.write_text(error, encoding="utf-8")
            target.unlink(missing_ok=True)
        else:
            target.write_bytes(body)
            failure.unlink(missing_ok=True)
        return bool(error)

    with futures.ThreadPoolExecutor(args.workers) as pool:
        for failed in pool.map(work, todo):
            failures += failed
    print(f"done, {failures} parser failures (kept as .fail markers)")
    return 0


# ---------------------------------------------------------------- canonical form


def strict_json(value):
    """Round-trip through strict JSON: no ``default=str`` and no NaN/Infinity."""
    text = json.dumps(value, ensure_ascii=False, allow_nan=False, separators=(",", ":"))
    return json.loads(text)


def canonical(value) -> bytes:
    return json.dumps(strict_json(value), sort_keys=True, separators=(",", ":"),
                      ensure_ascii=False, allow_nan=False).encode("utf-8")


def _key_hash(key) -> str:
    return hashlib.sha256(str(key).encode("utf-8", "replace")).hexdigest()[:8]


def _scalar_hash(value) -> str:
    try:
        text = json.dumps(value, ensure_ascii=False, allow_nan=False, sort_keys=True,
                          separators=(",", ":"))
    except (TypeError, ValueError):
        text = type(value).__name__
    return hashlib.sha256(text.encode("utf-8", "replace")).hexdigest()[:12]


def first_difference(a, b, path="$"):
    """Return a structural position and hashes; never raw keys, scalars or paths."""
    if type(a) is not type(b):
        return f"{path}: type {type(a).__name__} != {type(b).__name__}"
    if isinstance(a, dict):
        keys = sorted(set(a) | set(b), key=lambda key: (_key_hash(key), type(key).__name__))
        for key in keys:
            tag = f"{path}[k:{_key_hash(key)}]"
            if key not in a or key not in b:
                return f"{tag}: present in only one"
            found = first_difference(a[key], b[key], tag)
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
    if a == b or (a != a and b != b):
        return None
    return (f"{path}: scalar {type(a).__name__} "
            f"sha256:{_scalar_hash(a)} != sha256:{_scalar_hash(b)}")


# ---------------------------------------------------------------- units


def _round_number(raw, path, fallback):
    import native_tracks
    return native_tracks.round_number(raw, path, fallback)


def _json_copy(value):
    return json.loads(json.dumps(value, ensure_ascii=False))


def _build_payload(directory, raws, *, cache_dir, match_id, round_pairs, rate, stats=None):
    import native_tracks
    kwargs = dict(cache_dir=cache_dir, match_id=match_id, round_pairs=round_pairs, rate=rate)
    if stats is not None:
        try:
            supports_stats = "stats" in inspect.signature(native_tracks.build_payload).parameters
        except (TypeError, ValueError):
            supports_stats = False
        if supports_stats:
            kwargs["stats"] = stats
    return native_tracks.build_payload(directory, raws, **kwargs)


def _wire_match_payload(payload: dict) -> dict:
    wire = strict_json(payload)
    provenance = wire.get("provenance")
    if isinstance(provenance, dict):
        provenance.pop("builtAt", None)
    wire.pop("cached", None)
    return wire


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
        record = strict_json(record)
    except Exception as exc:  # noqa: BLE001 - failures are part of the reference
        return {"error": f"{type(exc).__name__}: {exc}"}
    return {"ok": record}


def decode_match_unit(kind: str, directory: str, meta: dict | None = None) -> dict:
    import native_tracks
    recs = _round_files(Path(directory))
    raws = [r6d_json(kind, rec) for rec in recs]
    if meta is not None:
        meta.update({"rounds": len(recs), "mode": "skip", "guard": "no_parser_output",
                     "pool_entered": False, "cache_parity": None})
    if any(raw is None for raw in raws):
        return {"skip": "no parser output"}
    with tempfile.TemporaryDirectory(prefix="srl-bench-") as cache:
        stats: dict = {}
        try:
            copies = _json_copy(raws)
            payload = _build_payload(
                directory, copies, cache_dir=cache, match_id="bench",
                round_pairs=list(zip(recs, copies)), rate="5hz", stats=stats)
            wire = _wire_match_payload(payload)
            if meta is not None:
                meta["pool"] = dict(stats)
                meta["mode"] = stats.get("mode")
                meta["guard"] = stats.get("guard")
                meta["pool_entered"] = bool(stats.get("pool_entered"))
                try:
                    copies2 = _json_copy(raws)
                    reload_stats: dict = {}
                    payload2 = _build_payload(
                        directory, copies2, cache_dir=cache, match_id="bench",
                        round_pairs=list(zip(recs, copies2)), rate="5hz", stats=reload_stats)
                    wire2 = _wire_match_payload(payload2)
                    meta["cache_parity"] = canonical(wire) == canonical(wire2)
                    meta["cache_reload_mode"] = reload_stats.get("mode")
                except Exception as exc:  # noqa: BLE001 - parity failure is reported, not hidden
                    meta["cache_parity"] = False
                    meta["cache_parity_error"] = type(exc).__name__
            return {"ok": wire}
        except Exception as exc:  # noqa: BLE001
            return {"error": f"{type(exc).__name__}: {exc}"}


def _worker(task):
    unit, kind, target, mode = task
    start = time.perf_counter()
    meta = {} if unit == "match" else None
    if unit == "round":
        result = decode_round_unit(kind, target, mode)
    else:
        result = decode_match_unit(kind, target, meta=meta)
    body = canonical(result)
    digest = hashlib.sha256(body).hexdigest()
    elapsed = time.perf_counter() - start
    if "ok" in result:
        status, error_type, skip_reason = "ok", None, None
    elif "skip" in result:
        status, error_type, skip_reason = "skip", None, result["skip"]
    else:
        status = "error"
        error_type = result["error"].split(":", 1)[0]
        skip_reason = None
    return {"task": task, "key": task_key(task), "digest": digest, "bytes": len(body),
            "blob": gzip.compress(body, 3), "elapsed": elapsed, "status": status,
            "error_type": error_type, "skip_reason": skip_reason, "meta": meta}


# ---------------------------------------------------------------- reference set


def selection_meta(limit: int = 0) -> dict:
    inv = inventory()
    local_rounds = sum(len(recs) for recs in inv["local"].values())
    public_files = sum(len(recs) for recs in inv["public"].values())
    public_rounds_selected = sum(
        len((recs[1:] or recs)[:PUBLIC_PER_MATCH]) for recs in inv["public"].values())
    return {
        "public_per_match": PUBLIC_PER_MATCH,
        "limit": limit or 0,
        "public_exclude_count": len(PUBLIC_EXCLUDE),
        "public_exclude_sha256": _opaque_id(sorted(PUBLIC_EXCLUDE)),
        "local_matches": len(inv["local"]),
        "local_rounds": local_rounds,
        "public_folders": len(inv["public"]),
        "public_files": public_files,
        "public_rounds_selected": public_rounds_selected,
        "match_units": len(inv["local"]),
        "order": "local rounds (5hz,full), local match; then public selected rounds (5hz,full)",
    }


def reference_tasks(limit: int = 0) -> list[tuple]:
    inv = inventory()
    tasks = []
    for _name, recs in inv["local"].items():
        for rec in recs:
            for mode in ("5hz", "full"):
                tasks.append(("round", "local", str(rec), mode))
        tasks.append(("match", "local", str(recs[0].parent), "5hz"))
    for _name, recs in inv["public"].items():
        picks = (recs[1:] or recs)[:PUBLIC_PER_MATCH]
        for rec in picks:
            for mode in ("5hz", "full"):
                tasks.append(("round", "public", str(rec), mode))
    if limit and limit > 0:
        tasks = tasks[:limit]
    return tasks


def _task_inputs(task, file_cache=None, parser_cache=None) -> tuple[list, list]:
    unit, kind, target, _mode = task
    paths = [Path(target)] if unit == "round" else _round_files(Path(target))
    replays = [{"sha256": _sha256_file(path, file_cache), "bytes": path.stat().st_size}
               for path in paths]
    parser_outputs = []
    for path in paths:
        cache = r6d_cache_path(kind, path)
        if cache.is_file() and not cache.with_suffix(".fail").is_file():
            parser_outputs.append({"sha256": _sha256_file(cache, parser_cache),
                                   "bytes": cache.stat().st_size})
        else:
            parser_outputs.append(None)
    return replays, parser_outputs


def _input_mismatch(expected: dict, replays: list, parser_outputs: list) -> str | None:
    old_replays = expected.get("replays") or []
    if old_replays != replays:
        if len(old_replays) != len(replays):
            return f"replays length {len(old_replays)} != {len(replays)}"
        for i, (a, b) in enumerate(zip(old_replays, replays)):
            if a != b:
                return (f"replays[{i}] sha256 {str(a.get('sha256'))[:12]} != "
                        f"{str(b.get('sha256'))[:12]}")
    old_parser = expected.get("parser_outputs") or []
    if old_parser != parser_outputs:
        if len(old_parser) != len(parser_outputs):
            return f"parser_outputs length {len(old_parser)} != {len(parser_outputs)}"
        for i, (a, b) in enumerate(zip(old_parser, parser_outputs)):
            if a != b:
                ah = (a or {}).get("sha256", "missing")
                bh = (b or {}).get("sha256", "missing")
                return f"parser_outputs[{i}] sha256 {ah[:12]} != {bh[:12]}"
    return None


def _run_tasks(tasks, workers, ref_dir: Path | None = None):
    results = {}
    started = time.perf_counter()
    if workers <= 1:
        iterator = map(_worker, tasks)
        pool = None
    else:
        pool = futures.ProcessPoolExecutor(workers)
        iterator = pool.map(_worker, tasks, chunksize=1)
    try:
        for n, item in enumerate(iterator, 1):
            key = item["key"]
            results[key] = item
            if ref_dir is not None:
                (ref_dir / f"{key}.json.gz").write_bytes(item["blob"])
            if n % 25 == 0:
                print(f"  {n}/{len(tasks)} units, {time.perf_counter() - started:.0f}s", flush=True)
    finally:
        if pool is not None:
            pool.shutdown(wait=True)
    return results


def _unit_manifest(item: dict, replays: list, parser_outputs: list) -> dict:
    task = item["task"]
    unit, kind, _target, mode = task
    record = {
        "unit": unit, "kind": kind, "mode": mode, "status": item["status"],
        "sha256": item["digest"], "bytes": item["bytes"],
        "replays": replays, "parser_outputs": parser_outputs,
    }
    if item["status"] == "skip":
        record["skip_reason"] = item["skip_reason"]
    elif item["status"] == "error":
        record["error_type"] = item["error_type"]
    return record


def cmd_ref(args) -> int:
    # Match units are decoded in-process here; ``check`` is what exercises the pool.
    os.environ["SRL_DECODE_WORKERS"] = "1"
    ref_dir = OUT / "ref"
    ref_dir.mkdir(parents=True, exist_ok=True)
    for old in ref_dir.glob("*.json.gz"):
        old.unlink()
    limit = args.limit or 0
    tasks = reference_tasks(limit)
    selection = selection_meta(limit)
    print(f"capturing {len(tasks)} reference units with {args.workers} workers")
    results = _run_tasks(tasks, args.workers, ref_dir)
    file_cache: dict = {}
    parser_cache: dict = {}
    units = {}
    for task in tasks:
        key = task_key(task)
        replays, parser_outputs = _task_inputs(task, file_cache, parser_cache)
        units[key] = _unit_manifest(results[key], replays, parser_outputs)
    counts = {
        "units": len(units),
        "decoded": sum(1 for item in units.values() if item["status"] == "ok"),
        "skips": sum(1 for item in units.values() if item["status"] == "skip"),
        "errors": sum(1 for item in units.values() if item["status"] == "error"),
    }
    manifest = {
        "harness": _harness_meta(), "parser": _parser_meta(), "code": _code_meta(),
        "python": platform.python_version(), "selection": selection,
        "counts": counts, "units": units,
    }
    (ref_dir / "manifest.json").write_text(json.dumps(manifest, indent=1, sort_keys=True),
                                           encoding="utf-8")
    print(f"{counts['units']} units: {counts['decoded']} decoded, {counts['skips']} skips, "
          f"{counts['errors']} errors; harness {HARNESS_VERSION}")
    return 0


def _inventory_differences(expected_ids, current_ids) -> tuple[list, list]:
    return sorted(set(expected_ids) - set(current_ids)), sorted(set(current_ids) - set(expected_ids))


def _validate_reference_header(manifest: dict) -> str | None:
    harness = manifest.get("harness") or {}
    current_harness = _harness_meta()
    if harness.get("version") != current_harness["version"]:
        return (f"harness version {harness.get('version')!r} != {current_harness['version']!r}")
    if harness.get("sha256") != current_harness["sha256"]:
        return (f"harness hash {str(harness.get('sha256'))[:12]} != "
                f"{current_harness['sha256'][:12]}")
    parser = manifest.get("parser") or {}
    current_parser = _parser_meta()
    if parser.get("missing") or current_parser.get("missing"):
        return "parser binary missing"
    if parser.get("sha256") != current_parser.get("sha256"):
        return (f"parser hash {str(parser.get('sha256'))[:12]} != "
                f"{current_parser.get('sha256', '')[:12]}")
    selection = manifest.get("selection") or {}
    current_selection = selection_meta(selection.get("limit", 0))
    for key in ("public_per_match", "limit", "public_exclude_count", "public_exclude_sha256"):
        if selection.get(key) != current_selection.get(key):
            return f"selection {key} differs from the reference manifest"
    return None


def cmd_check(args) -> int:
    ref_dir = OUT / "ref"
    try:
        manifest = json.loads((ref_dir / "manifest.json").read_text(encoding="utf-8"))
    except (OSError, ValueError) as exc:
        print(f"reference manifest unavailable: {type(exc).__name__}")
        return 1
    problem = _validate_reference_header(manifest)
    if problem:
        print(f"reference check failed: {problem}")
        return 1
    reference = manifest["units"]
    limit = (manifest.get("selection") or {}).get("limit", 0)
    all_tasks = reference_tasks(limit)
    current_ids = {task_key(task) for task in all_tasks}
    missing, extra = _inventory_differences(reference, current_ids)
    if missing or extra:
        print(f"inventory mismatch: {len(missing)} missing, {len(extra)} extra units")
        for key in missing[:20]:
            print(f"  missing {key}")
        for key in extra[:20]:
            print(f"  extra {key}")
        return 1
    for task in all_tasks:
        key = task_key(task)
        expected = reference[key]
        unit, kind, _target, mode = task
        if (expected.get("unit"), expected.get("kind"), expected.get("mode")) != (unit, kind, mode):
            print(f"unit descriptor mismatch for {key}")
            return 1
    file_cache: dict = {}
    parser_cache: dict = {}
    input_mismatches = []
    for task in all_tasks:
        key = task_key(task)
        replays, parser_outputs = _task_inputs(task, file_cache, parser_cache)
        where = _input_mismatch(reference[key], replays, parser_outputs)
        if where:
            input_mismatches.append((key, where))
    if input_mismatches:
        print(f"input mismatch on {len(input_mismatches)} units (replay or parser-output hashes changed)")
        for key, where in input_mismatches[:20]:
            print(f"  {key}: {where}")
        return 1
    print(f"inventory verified: {len(all_tasks)} units and their input hashes match the reference")

    selected = [task for task in all_tasks
                if args.units == "all" or task[0] == args.units]
    if args.limit:
        selected = selected[:args.limit]
    print(f"selected: {len(selected)} of {len(all_tasks)} reference units "
          f"(kind={args.units}, limit={args.limit or 0})")
    results = {}
    meta_by_key = {}
    started = time.perf_counter()
    mismatches = []

    def consume(items):
        for item in items:
            key = item["key"]
            results[key] = item
            if item["meta"] is not None:
                meta_by_key[key] = item["meta"]
            if item["digest"] != reference[key]["sha256"]:
                old_path = ref_dir / f"{key}.json.gz"
                try:
                    old = json.loads(gzip.decompress(old_path.read_bytes()))
                    new = json.loads(gzip.decompress(item["blob"]))
                    where = first_difference(old, new)
                except (OSError, ValueError, TypeError):
                    where = "reference blob unavailable or unreadable"
                mismatches.append((key, where))
            if len(results) % 25 == 0:
                print(f"  {len(results)}/{len(selected)} units, "
                      f"{time.perf_counter() - started:.0f}s", flush=True)

    sequential = [task for task in selected if task[0] == "match"] if args.decode_workers > 1 else []
    pooled = [task for task in selected if not (args.decode_workers > 1 and task[0] == "match")]
    if pooled:
        pool = futures.ProcessPoolExecutor(args.workers)
        try:
            consume(pool.map(_worker, pooled, chunksize=1))
        finally:
            pool.shutdown(wait=True)
    for task in sequential:
        consume([_worker(task)])

    matched_status = collections.Counter()
    skip_reasons = collections.Counter()
    for task in selected:
        key = task_key(task)
        if results.get(key, {}).get("digest") == reference[key]["sha256"]:
            status = reference[key]["status"]
            matched_status[status] += 1
            if status == "skip":
                skip_reasons[reference[key].get("skip_reason", "unknown")] += 1
    decoded = matched_status["ok"]
    skips = matched_status["skip"]
    errors = matched_status["error"]
    print(f"decoded identical: {decoded} units")
    print(f"matching skips: {skips} units"
          + (f" ({', '.join(f'{k}={v}' for k, v in sorted(skip_reasons.items()))})" if skip_reasons else ""))
    print(f"matching errors: {errors} units")
    if mismatches:
        print(f"{len(mismatches)} MISMATCHES")
        for key, where in mismatches[:20]:
            print(f"  {key}: {where}")
        return 1

    ok_matches = [task for task in selected
                  if task[0] == "match" and task_key(task) in results
                  and reference[task_key(task)]["status"] == "ok"]
    parity_ok = 0
    parity_failed = []
    for task in ok_matches:
        meta = meta_by_key.get(task_key(task)) or {}
        if meta.get("cache_parity") is True and meta.get("cache_reload_mode") == "cache":
            parity_ok += 1
        else:
            parity_failed.append(task_key(task))
    if ok_matches:
        print(f"cache reload parity: {parity_ok}/{len(ok_matches)} match payloads identical")
        if parity_failed:
            for key in parity_failed[:20]:
                print(f"  cache parity failed: {key}")
            return 1

    if args.decode_workers > 1:
        import native_tracks
        threshold = getattr(native_tracks, "PARALLEL_MIN_BYTES", 4 * 1024 * 1024)
        eligible = []
        guards = collections.Counter()
        for task in ok_matches:
            key = task_key(task)
            meta = meta_by_key.get(key) or {}
            stats = meta.get("pool") or {}
            recs = _round_files(Path(task[2]))
            size = sum(rec.stat().st_size for rec in recs)
            if len(recs) <= 1:
                guards["single_round"] += 1
                continue
            if size < threshold:
                guards["below_min_bytes"] += 1
                continue
            eligible.append((key, stats, len(recs)))
        if not ok_matches:
            print("pool: not exercised (no decoded match units selected)")
        elif not eligible:
            guard_text = ", ".join(f"{k}={v}" for k, v in sorted(guards.items())) or "none"
            print(f"pool: not entered (no eligible match units; guards: {guard_text})")
        else:
            entered = 0
            fallbacks = 0
            launches = 0
            reuses = 0
            submitted = 0
            completed = 0
            failed = []
            for key, stats, rounds in eligible:
                submitted += stats.get("jobs_submitted", 0)
                completed += stats.get("jobs_completed", 0)
                launches += 1 if stats.get("pool_launch") else 0
                reuses += 1 if stats.get("pool_reused") else 0
                if stats.get("pool_fallback"):
                    fallbacks += 1
                if (stats.get("mode") == "pool" and stats.get("pool_entered")
                        and stats.get("jobs_completed") == rounds and not stats.get("pool_fallback")):
                    entered += 1
                else:
                    failed.append(key)
            guard_text = ", ".join(f"{k}={v}" for k, v in sorted(guards.items())) or "none"
            print(f"pool: {entered}/{len(eligible)} eligible match units entered "
                  f"(launch={launches}, reuse={reuses}, jobs={completed}/{submitted} completed, "
                  f"fallbacks={fallbacks}); guards: {guard_text}")
            if failed or fallbacks:
                for key in failed[:20]:
                    print(f"  pool not entered: {key}")
                return 1
    else:
        print("decode-workers=1: match payloads decoded sequentially; process pool not requested")

    partial = len(selected) != len(all_tasks) or limit
    if partial:
        print("all selected outputs identical (canonical strict JSON wire, SHA-256 per unit); "
              "unselected units were not compared")
    else:
        print("all outputs identical (canonical strict JSON wire, SHA-256 per unit)")
    return 0


# ---------------------------------------------------------------- coverage


def _round_features(record: dict) -> list[str]:
    """Names of the optional decoder paths a decoded round went through."""
    found = [name for name in ("shellSwitches", "plantedDefuser", "possibleProne", "breachObjects",
                               "gadgetCandidates", "health", "ammo", "shotPositions", "prepPoses",
                               "stance", "gadgets", "rotationOnly") if record.get(name)]
    operators = {player.get("operator") for player in record.get("players") or []}
    found += [f"operator {name}" for name in ("Skopos", "Iana") if name in operators]
    return found


def split_frame_joins(path: Path) -> int:
    """zstd chunks in a ``.rec`` that do not end on their own (``load_stream`` joins these)."""
    from research.native import extract
    data = path.read_bytes()
    offsets = extract.find_all(data, extract.ZSTD_MAGIC)
    ends = [*offsets[1:], len(data)]
    decompressor = extract.zstandard.ZstdDecompressor()
    joins = 0
    for start, end in zip(offsets, ends):
        chunk = decompressor.decompressobj()
        try:
            chunk.decompress(data[start:end])
        except Exception:  # noqa: BLE001 - a false magic is not a frame
            continue
        joins += not chunk.eof
    return joins


def cmd_coverage(args) -> int:
    """Count what the captured reference exercises; prints counts only."""
    ref_dir = OUT / "ref"
    manifest = json.loads((ref_dir / "manifest.json").read_text(encoding="utf-8"))
    builds_seen: dict[str, collections.Counter] = collections.defaultdict(collections.Counter)
    errors = collections.Counter()
    features = collections.Counter()
    for key, unit in manifest["units"].items():
        if unit["unit"] != "round":
            continue
        if unit["status"] == "error":
            errors[f"{unit['kind']} {unit['mode']} {unit.get('error_type')}"] += 1
            continue
        if unit["status"] != "ok":
            continue
        record = json.loads(gzip.decompress((ref_dir / f"{key}.json.gz").read_bytes()))["ok"]
        builds_seen[unit["kind"]][str(record.get("build"))] += unit["mode"] == "5hz"
        for name in _round_features(record):
            features[f"{name} ({unit['mode']})"] += 1
    joined = collections.Counter()
    selected = {(task[1], task[2]) for task in reference_tasks((manifest.get("selection") or {}).get("limit", 0))
                if task[0] == "round"}
    for kind, path in sorted(selected):
        joins = split_frame_joins(Path(path))
        joined[f"{kind} rounds with a split frame"] += joins > 0
        joined[f"{kind} rounds checked"] += 1
    for kind, counts in sorted(builds_seen.items()):
        print(f"{kind} builds (rounds): " + ", ".join(f"{k}={v}" for k, v in sorted(counts.items())))
    for title, counts in (("features (round units)", features), ("errors", errors), ("split frames", joined)):
        print(f"{title}:")
        for name, count in sorted(counts.items()):
            print(f"  {name}: {count}")
    return 0


# ---------------------------------------------------------------- benchmark


def bench_sample() -> list[tuple[str, Path]]:
    """Fixed sample: up to 10 local rounds over several maps/builds + 5 public rounds."""
    inv = inventory()
    sample, seen = [], set()
    for kind, limit in (("local", 10), ("public", 5)):
        taken = 0
        for _name, recs in inv[kind].items():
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
                  "with_header_ids", "scan_records", "downsample", "full_rate", "parse_feed", "shot_positions",
                  "possible_prone_runs")
# (module name inside research.native, function) timed as "module.function"
SIDE_STAGES = (("gadget_evidence", "timed_candidates"), ("gadget_evidence", "breach_objects"),
               ("plant_evidence", "planted_defuser"), ("player_health", "tracks"),
               ("weapon_ammo", "tracks"), ("weapon_ammo", "packet_elimination_times"),
               ("weapon_ammo", "kill_summaries"))


class StageTimer:
    """Wrap decoder functions to accumulate wall time without altering results.

    Each stage is charged its own time only: time spent in another timed
    function it calls goes to that function. ``other`` (total minus the sum) is
    the track building, event assembly and validation inside process_round.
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
        self._children: list[float] = []  # time spent in timed callees, one slot per open call

    def __enter__(self):
        for module, name, label in self.targets:
            original = getattr(module, name)
            self.originals.append((module, name, original))

            def make(label, original):
                def wrapper(*a, **k):
                    self._children.append(0.0)
                    start = time.perf_counter()
                    try:
                        return original(*a, **k)
                    finally:
                        elapsed = time.perf_counter() - start
                        own = elapsed - self._children.pop()
                        if self._children:
                            self._children[-1] += elapsed
                        self.totals[label] = self.totals.get(label, 0.0) + own
                return wrapper
            setattr(module, name, make(label, original))
        return self

    def __exit__(self, *exc):
        for module, name, original in self.originals:
            setattr(module, name, original)


def _median(values):
    return statistics.median(values) if values else float("nan")


@contextmanager
def _env(name, value):
    old = os.environ.get(name)
    os.environ[name] = value
    try:
        yield
    finally:
        if old is None:
            os.environ.pop(name, None)
        else:
            os.environ[name] = old


def _fixture_entry(kind: str, rec: Path, file_cache=None) -> dict:
    return {"unit": unit_id(kind, rec), "kind": kind, "bytes": rec.stat().st_size,
            "replay_sha256": _sha256_file(rec, file_cache)}


def cmd_bench(args) -> int:
    import native_tracks
    from research.native import extract
    sample = bench_sample()
    if not sample:
        print("no sample (run the r6d subcommand first)")
        return 1
    machine = _machine_meta()
    print("machine:", json.dumps(machine))
    report = {"harness": _harness_meta(), "code": _code_meta(), "machine": machine,
              "rounds": [], "fixture": [], "fixture_digest": None}
    stage_sums: dict[str, list[float]] = collections.defaultdict(list)
    file_cache: dict = {}
    for kind, rec in sample:
        raw = r6d_json(kind, rec)
        if raw is None:
            print("sample unit lost its parser cache; rerun r6d")
            return 1
        size = rec.stat().st_size
        number = _round_number(raw, rec, 1)
        fixture = _fixture_entry(kind, rec, file_cache)
        report["fixture"].append(fixture)
        row = {"unit": fixture["unit"], "kind": kind, "bytes": size,
               "build": raw.get("codeVersion"), "replay_sha256": fixture["replay_sha256"]}
        # Disk reads: OS page cache is not cleared, so this is first vs repeat read in-process.
        start = time.perf_counter()
        rec.read_bytes()
        row["file_read_first"] = time.perf_counter() - start
        start = time.perf_counter()
        rec.read_bytes()
        row["file_read_repeat"] = time.perf_counter() - start
        # r6d.exe (external parser, one process per file in the app)
        times = []
        for _ in range(args.repeat):
            _, elapsed, _err = run_r6d(rec)
            times.append(elapsed)
        row["r6d"] = _median(times)
        for mode in ("5hz", "full"):
            totals = []
            stage_values: dict[str, list[float]] = collections.defaultdict(list)
            others = []
            error = None
            for _ in range(args.repeat):
                raw_copy = _json_copy(raw)  # JSON copy is outside the timer
                with StageTimer() as timer:
                    start = time.perf_counter()
                    try:
                        extract.process_round(str(rec), raw_copy, number,
                                              native_tracks._caveats(), full=(mode == "full"))
                    except Exception as exc:  # noqa: BLE001
                        error = type(exc).__name__
                        break
                    total = time.perf_counter() - start
                totals.append(total)
                for label, value in timer.totals.items():
                    stage_values[label].append(value)
                others.append(total - sum(timer.totals.values()))
            if error:
                row[f"{mode}_error"] = error
            elif totals:
                entry = {"total": _median(totals), "other": _median(others)}
                for label, values in stage_values.items():
                    entry[label] = _median(values)
                row[mode] = entry
                for key, value in entry.items():
                    stage_sums[f"{mode}.{key}"].append(value)
        # End to end through build_payload: fresh cache for every cold repeat, then warm reload.
        cold_times = []
        warm_times = []
        json_times = []
        payload_for_json = None
        for _ in range(args.repeat):
            with tempfile.TemporaryDirectory(prefix="srl-bench-") as cache:
                copies = _json_copy([raw])
                start = time.perf_counter()
                try:
                    payload = _build_payload(
                        rec.parent, copies, cache_dir=cache, match_id="bench",
                        round_pairs=[(rec, copies[0])], rate="5hz")
                except Exception as exc:  # noqa: BLE001
                    row["cold_error"] = type(exc).__name__
                    break
                cold_times.append(time.perf_counter() - start)
                copies2 = _json_copy([raw])
                start = time.perf_counter()
                try:
                    _build_payload(
                        rec.parent, copies2, cache_dir=cache, match_id="bench",
                        round_pairs=[(rec, copies2[0])], rate="5hz")
                except Exception as exc:  # noqa: BLE001
                    row["warm_error"] = type(exc).__name__
                    break
                warm_times.append(time.perf_counter() - start)
                if payload_for_json is None:
                    payload_for_json = payload
        if cold_times:
            row["cold"] = _median(cold_times)
        if warm_times:
            row["warm"] = _median(warm_times)
        if payload_for_json is not None:
            for _ in range(args.repeat):
                start = time.perf_counter()
                body = json.dumps(native_tracks.split_payload(payload_for_json, number),
                                  ensure_ascii=False, separators=(",", ":")).encode("utf-8")
                json_times.append(time.perf_counter() - start)
            row["http_json"] = _median(json_times)
            row["response_bytes"] = len(body)
        report["rounds"].append(row)
        print(f"{row['unit'][:14]:14s} {size / 1e6:6.1f} MB  r6d {row['r6d']:.3f}s  "
              f"5hz {row.get('5hz', {}).get('total', float('nan')):.3f}s  "
              f"full {row.get('full', {}).get('total', float('nan')):.3f}s  "
              f"cold {row.get('cold', float('nan')):.3f}s  warm {row.get('warm', float('nan')):.3f}s  "
              f"json {row.get('http_json', float('nan')):.3f}s", flush=True)
    report["fixture_digest"] = hashlib.sha256(canonical(report["fixture"])).hexdigest()
    summary = {k: _median(v) for k, v in stage_sums.items()}
    for key in ("r6d", "cold", "warm", "http_json", "file_read_first", "file_read_repeat"):
        values = [row[key] for row in report["rounds"] if key in row]
        summary[key] = _median(values)
    report["median"] = summary
    print("\nfixture digest:", report["fixture_digest"])
    print("median per round (seconds):")
    for key in sorted(summary):
        print(f"  {key:28s} {summary[key]:.4f}")
    if args.out:
        Path(args.out).parent.mkdir(parents=True, exist_ok=True)
        Path(args.out).write_text(json.dumps(report, indent=1), encoding="utf-8")
    if args.profile:
        kind, rec = sample[0]
        raw = _json_copy(r6d_json(kind, rec))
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
    for _name, recs in (by_len[0], by_len[len(by_len) // 2], by_len[-1]):
        picks.append(("local", recs[0].parent))
    for _name, recs in inv["public"].items():
        if len(recs) >= 6 and all(r6d_json("public", r) is not None for r in recs):
            picks.append(("public", recs[0].parent))
            break
    return picks


def cmd_match(args) -> int:
    """Whole-match timings: r6d threads, process pool, cold/warm, response JSON."""
    import native_tracks
    threads = args.parser_threads
    pool_supported = hasattr(native_tracks, "_decode_in_pool") and hasattr(native_tracks, "_shutdown_pool")
    threshold = getattr(native_tracks, "PARALLEL_MIN_BYTES", 4 * 1024 * 1024)
    rows = []
    fixture = []
    file_cache: dict = {}
    for kind, directory in match_sample():
        recs = _round_files(directory)
        raws = [r6d_json(kind, r) for r in recs]
        size = sum(r.stat().st_size for r in recs)
        match_unit = f"match-{_opaque_id(['match', kind, _relpath(Path(directory), kind), '5hz'])}"
        fixture.append({"unit": match_unit, "kind": kind, "rounds": len(recs),
                        "mb": round(size / 1e6, 1),
                        "replays": [{"sha256": _sha256_file(r, file_cache), "bytes": r.stat().st_size}
                                    for r in recs]})
        row = {"unit": match_unit, "kind": kind, "rounds": len(recs), "mb": round(size / 1e6, 1)}
        start = time.perf_counter()
        for rec in recs:
            run_r6d(rec)
        row["r6d_seq"] = time.perf_counter() - start
        start = time.perf_counter()
        with futures.ThreadPoolExecutor(threads) as pool:
            list(pool.map(run_r6d, recs))
        row["r6d_threads"] = time.perf_counter() - start
        for rate in ("5hz", "full"):
            with _env("SRL_DECODE_WORKERS", "1"):
                with tempfile.TemporaryDirectory(prefix="srl-bench-") as cache:
                    copies = _json_copy(raws)  # JSON copy is outside the timer
                    stats: dict = {}
                    start = time.perf_counter()
                    payload = _build_payload(
                        directory, copies, cache_dir=cache, match_id="bench",
                        round_pairs=list(zip(recs, copies)), rate=rate, stats=stats)
                    row[f"{rate}_cold_seq"] = time.perf_counter() - start
                    row[f"{rate}_cold_seq_mode"] = stats.get("mode") or "sequential"
                    row[f"{rate}_cold_seq_guard"] = stats.get("guard")
                    copies_warm = _json_copy(raws)
                    warm_stats: dict = {}
                    start = time.perf_counter()
                    _build_payload(
                        directory, copies_warm, cache_dir=cache, match_id="bench",
                        round_pairs=list(zip(recs, copies_warm)), rate=rate, stats=warm_stats)
                    row[f"{rate}_warm"] = time.perf_counter() - start
                    row[f"{rate}_warm_mode"] = warm_stats.get("mode")
                    start = time.perf_counter()
                    body = json.dumps(native_tracks.split_payload(payload, 1), ensure_ascii=False,
                                      separators=(",", ":")).encode("utf-8")
                    row[f"{rate}_response"] = time.perf_counter() - start
                    row[f"{rate}_response_mb"] = round(len(body) / 1e6, 1)
            eligible = len(recs) > 1 and size >= threshold
            if not pool_supported:
                row[f"{rate}_pool_guard"] = "pool_unsupported"
                continue
            if not eligible:
                row[f"{rate}_pool_guard"] = "single_round" if len(recs) <= 1 else "below_min_bytes"
                continue
            with _env("SRL_DECODE_WORKERS", str(args.decode_workers)):
                for phase in ("first", "again"):
                    if phase == "first":
                        # Force a fresh pool so "first" measures spawn launch and "again" reuse.
                        native_tracks._shutdown_pool(wait=True)
                    with tempfile.TemporaryDirectory(prefix="srl-bench-") as cache:
                        copies = _json_copy(raws)
                        stats: dict = {}
                        start = time.perf_counter()
                        _build_payload(
                            directory, copies, cache_dir=cache, match_id="bench",
                            round_pairs=list(zip(recs, copies)), rate=rate, stats=stats)
                        elapsed = time.perf_counter() - start
                        suffix = "" if phase == "first" else "_again"
                        row[f"{rate}_cold_pool{suffix}"] = elapsed
                        row[f"{rate}_cold_pool{suffix}_mode"] = stats.get("mode")
                        row[f"{rate}_cold_pool{suffix}_guard"] = stats.get("guard")
                        row[f"{rate}_cold_pool{suffix}_pool_entered"] = bool(stats.get("pool_entered"))
                        row[f"{rate}_cold_pool{suffix}_pool_launch"] = bool(stats.get("pool_launch"))
                        row[f"{rate}_cold_pool{suffix}_pool_reused"] = bool(stats.get("pool_reused"))
                        row[f"{rate}_cold_pool{suffix}_workers"] = stats.get("workers_configured")
                        row[f"{rate}_cold_pool{suffix}_jobs"] = stats.get("jobs_completed")
        rows.append(row)
        print(json.dumps({k: (round(v, 3) if isinstance(v, float) else v) for k, v in row.items()}),
              flush=True)
    if pool_supported:
        native_tracks._shutdown_pool(wait=True)
    fixture_digest = hashlib.sha256(canonical(fixture)).hexdigest()
    report = {"harness": _harness_meta(), "code": _code_meta(), "machine": _machine_meta(),
              "fixture": fixture, "fixture_digest": fixture_digest, "matches": rows}
    print("fixture digest:", fixture_digest)
    if args.out:
        Path(args.out).parent.mkdir(parents=True, exist_ok=True)
        Path(args.out).write_text(json.dumps(report, indent=1), encoding="utf-8")
    return 0


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = parser.add_subparsers(dest="command", required=True)
    p = sub.add_parser("r6d")
    p.add_argument("--workers", type=int, default=4)
    p.add_argument("--force", action="store_true")
    p.set_defaults(func=cmd_r6d)
    p = sub.add_parser("ref")
    p.add_argument("--workers", type=int, default=4)
    p.add_argument("--limit", type=int, default=0, help="only the first N units (explicit partial reference)")
    p.set_defaults(func=cmd_ref)
    p = sub.add_parser("check")
    p.add_argument("--workers", type=int, default=4)
    p.add_argument("--limit", type=int, default=0, help="compare only the first N selected units")
    p.add_argument("--units", choices=("all", "round", "match"), default="all",
                   help="compare only these units (inventory and inputs are still verified)")
    p.add_argument("--decode-workers", type=int, default=1,
                   help="SRL_DECODE_WORKERS for the match units (1 = sequential; >1 verifies the process pool)")
    p.set_defaults(func=cmd_check)
    p = sub.add_parser("coverage")
    p.set_defaults(func=cmd_coverage)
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
