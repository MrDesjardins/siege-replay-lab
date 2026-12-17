"""Background analysis behind ``/api/coaching/death-patterns``.

``death_patterns`` holds the rules; this module walks the replay library once,
keeps one small JSON record per match under ``<cache>/death-patterns``, and
answers a player's patterns from those records. Design constraints:

* The walk never calls ``ReplayLibrary.decode``, so it cannot change which
  files the open Review match is scoped to, and it never holds the library
  lock across a match: parsing and native extraction run outside it, like the
  Aim import.
* A record is keyed by the file revisions it was built from, the extractor and
  the algorithm; its map geometry stamp is checked on read. A changed replay,
  extractor or map re-fit rebuilds that match only.
* Each file fails on its own. A file the parser cannot read is listed with its
  reason; the rest of the match still counts. Transient failures (timeouts,
  missing parser) are reported but not cached, so a retry can succeed.
"""

from __future__ import annotations

import hashlib
import json
import math
import os
import tempfile
import threading
import time
import traceback
from pathlib import Path
from typing import Any, Callable, Sequence

import death_patterns as dp
import native_tracks

ERROR_LIMIT = 20


def duplicate_skips(entries: Sequence[dict]) -> dict[str, set[str]]:
    """Files to leave out so one recording is never counted twice.

    ``entries`` are ``list_matches`` rows. In every duplicate group the first
    copy (by played time, match, file name) is kept; the others are skipped.
    The flag can mean identical copies or changed bytes for one perspective, so
    this errs towards counting a recording once.
    """
    played = {entry["id"]: entry.get("playedAt") or "" for entry in entries}
    skips: dict[str, set[str]] = {}
    seen: set[tuple[str, str]] = set()
    for entry in entries:
        for group in (entry.get("duplicates") or {}).get("groups") or []:
            for perspective in group.get("perspectives") or []:
                if not perspective.get("duplicate"):
                    continue
                files = sorted({(item["match"], item["file"]) for item in perspective.get("files") or []},
                               key=lambda pair: (played.get(pair[0], ""), pair[0], pair[1]))
                for pair in files[1:]:
                    if pair not in seen:
                        seen.add(pair)
                        skips.setdefault(pair[0], set()).add(pair[1])
    return skips


class DeathPatternService:
    def __init__(self, library, revision_of: Callable[[Any], str], api_error: type[Exception]):
        self.library = library
        self.revision_of = revision_of
        self.ApiError = api_error
        self._lock = threading.Lock()
        self._thread: threading.Thread | None = None
        self._skips: dict[str, set[str]] | None = None
        self._inventory: dict[str, dict] = {}
        self._job: dict[str, Any] = {"state": "idle", "done": 0, "total": 0, "errors": [],
                                    "startedAt": None, "finishedAt": None}

    # -- cache ---------------------------------------------------------------

    @property
    def directory(self) -> Path:
        return Path(self.library.cache_dir) / "death-patterns"

    def _key(self, match, skip: set[str]) -> str:
        parts = [dp.ALGORITHM, native_tracks.EXTRACTOR,
                 sorted((item.name, self.revision_of(item)) for item in match.files), sorted(skip)]
        return hashlib.sha1(json.dumps(parts).encode()).hexdigest()[:20]

    def _path(self, match, skip: set[str]) -> Path:
        return self.directory / f"{match.id}-{self._key(match, skip)}.json"

    def _read(self, match, skip: set[str]) -> dict | None:
        try:
            stored = json.loads(self._path(match, skip).read_text(encoding="utf-8"))
        except (OSError, ValueError):
            return None
        if not isinstance(stored, dict) or stored.get("algorithm") != dp.ALGORITHM:
            return None
        record = stored.get("record")
        if record is not None and stored.get("geometry") != dp.geometry_stamp((record.get("map") or {}).get("slug")):
            return None
        return stored

    def _write(self, match, skip: set[str], stored: dict) -> None:
        self.directory.mkdir(parents=True, exist_ok=True)
        target = self._path(match, skip)
        for old in self.directory.glob(f"{match.id}-*.json"):
            if old != target:
                try:
                    old.unlink()
                except OSError:
                    pass
        handle, name = tempfile.mkstemp(dir=self.directory, suffix=".tmp")
        try:
            with os.fdopen(handle, "w", encoding="utf-8") as stream:
                json.dump(stored, stream, separators=(",", ":"))
            os.replace(name, target)
        finally:
            if os.path.exists(name):
                os.unlink(name)

    # -- inventory ------------------------------------------------------------

    def reset(self) -> None:
        """Drop the cached inventory when the library root changes."""
        with self._lock:
            self._skips = None
            self._inventory = {}

    def _matches(self):
        self.library._require_root()
        return self.library._scan()

    def _ensure_inventory(self, refresh: bool = False) -> None:
        """Played time and duplicate flags, from the same listing the library view uses."""
        if self._skips is not None and not refresh:
            return
        entries = self.library.list_matches()
        self._skips = duplicate_skips(entries)
        self._inventory = {entry["id"]: {"playedAt": entry.get("playedAt")} for entry in entries}

    def _skip(self, match) -> set[str]:
        return set((self._skips or {}).get(match.id, ()))

    # -- analysis -------------------------------------------------------------

    def analyse_match(self, match, skip: set[str]) -> dict:
        """Build the stored record for one match, outside the library lock."""
        library, ApiError = self.library, self.ApiError
        excluded = [{"file": name, "reason": "Possible duplicate recording; counted once."}
                    for name in sorted(skip) if any(item.name == name for item in match.files)]
        files = [item for item in match.files if item.name not in skip]
        used, raws = [], []
        if files:
            sealed = library._seal(match, files)
            prior = library._last.get(match.id)
            reusable = {item.fingerprint(): raw for item, raw in
                        zip(prior.files, prior.raw_rounds, strict=True)} if prior else {}
            for item in sealed:
                raw = reusable.get(item.fingerprint())
                if raw is None:
                    try:
                        raw = library._parse(item)
                    except ApiError as exc:
                        if exc.status != 502:
                            raise  # a timeout or a missing parser may pass on a retry
                        excluded.append({"file": item.name, "reason": "The replay parser could not read this file."})
                        continue
                used.append(item)
                raws.append(raw)
        payload, rounds_used = None, used
        if used:
            try:
                payload = self._payload(match, used, raws)
            except native_tracks.UnsupportedRoundClock:
                payload = None
        if payload is None and len(used) > 1:
            # One unsupported file must not hide the rest: analyse each alone.
            records = []
            extracted = []
            for item, raw in zip(used, raws, strict=True):
                try:
                    single = self._payload(match, [item], [raw])
                except native_tracks.UnsupportedRoundClock:
                    excluded.append({"file": item.name, "reason": "The round clock is not supported for this recording."})
                    continue
                records.append(self._extract(single, [item]))
                extracted.append(item)
            record = self._merge(records)
            used_for_record = extracted if record else []
        elif payload is None:
            if used:
                excluded.append({"file": used[0].name, "reason": "The round clock is not supported for this recording."})
            record = None
            used_for_record = []
        else:
            record = self._extract(payload, rounds_used)
            used_for_record = used
        slug = ((record or {}).get("map") or {}).get("slug")
        return {"algorithm": dp.ALGORITHM, "files": {"used": [item.name for item in used_for_record],
                                                   "excluded": excluded},
                "geometry": dp.geometry_stamp(slug) if record else None, "record": record}

    def _payload(self, match, items, raws) -> dict:
        try:
            return native_tracks.build_payload(
                match.directory, raws, cache_dir=self.library.cache_dir / "native", match_id=match.id,
                match_name=match.name, round_pairs=list(zip((item.path for item in items), raws, strict=True)))
        except native_tracks.UnsupportedRoundClock:
            raise  # a deterministic, per-file outcome the caller reports
        except native_tracks.NativeDependencyError as exc:
            raise self.ApiError(503, str(exc)) from exc
        except (OSError, ValueError, RuntimeError) as exc:
            raise self.ApiError(500, f"native decode failed: {exc}") from exc

    def _extract(self, payload: dict, items) -> dict:
        library = self.library
        slug = library._coaching_map_slug(payload)
        bands = library._registered_floor_bands(payload)
        registered = bool(bands)
        floors = ([*bands, {"name": dp.OUTSIDE_BANDS, "zMin": -math.inf, "zMax": math.inf}] if registered
                  else list((payload.get("bounds") or {}).get("floors") or []))
        rounds = payload.get("rounds") or []
        if len(rounds) != len(items):
            raise self.ApiError(500, "the native payload and replay files disagree on the round count")
        record = dp.extract_match(payload, rounds, [(item.name, self.revision_of(item)) for item in items],
                                  floors, slug=slug, registered=registered)
        guess = ((payload.get("match") or {}).get("map_guess") or {}).get("name")
        record["map"]["name"] = guess
        return record

    @staticmethod
    def _merge(records: Sequence[dict]) -> dict | None:
        """Per-file records of one match, when only some files could be decoded."""
        if not records:
            return None
        merged = {**records[0], "roster": [], "roundsPlayed": {}, "counts": {}, "skipped": [], "deaths": [],
                  "rounds": 0}
        seen = {}
        for record in records:
            merged["rounds"] += record["rounds"]
            for entry in record["roster"]:
                seen.setdefault(entry["name"], entry)
            for name, count in record["roundsPlayed"].items():
                merged["roundsPlayed"][name] = merged["roundsPlayed"].get(name, 0) + count
            for key, count in record["counts"].items():
                merged["counts"][key] = merged["counts"].get(key, 0) + count
            merged["skipped"] += record["skipped"]
            merged["deaths"] += record["deaths"]
        merged["roster"] = list(seen.values())
        return merged

    # -- job ------------------------------------------------------------------

    def start(self) -> dict:
        """Analyse every match without a current record, one at a time."""
        with self._lock:
            if self._thread is not None and self._thread.is_alive():
                return self.status()
            self.library._require_parser()
            self._ensure_inventory(refresh=True)
            pending = [match for match in self._matches() if self._read(match, self._skip(match)) is None]
            self._job = {"state": "running" if pending else "done", "done": 0, "total": len(pending),
                         "errors": [], "startedAt": time.time(), "finishedAt": None if pending else time.time()}
            if pending:
                self._thread = threading.Thread(target=self._run, args=(pending,), name="death-patterns", daemon=True)
                self._thread.start()
            return self.status()

    def _run(self, pending: Sequence) -> None:
        for match in pending:
            skip = self._skip(match)
            try:
                stored = self.analyse_match(match, skip)
                self._write(match, skip, stored)
            except Exception as exc:  # noqa: BLE001 - one match must not stop the walk
                if not isinstance(exc, self.ApiError):
                    traceback.print_exc()
                reason = getattr(exc, "message", None) or "analysis failed"
                with self._lock:
                    if len(self._job["errors"]) < ERROR_LIMIT:
                        self._job["errors"].append({"matchId": match.id, "name": match.name, "reason": reason})
            with self._lock:
                self._job["done"] += 1
        with self._lock:
            self._job["state"] = "done"
            self._job["finishedAt"] = time.time()

    def status(self) -> dict:
        job = dict(self._job)
        job["errors"] = list(job["errors"])
        return job

    def wait(self, timeout: float | None = None) -> None:
        thread = self._thread
        if thread is not None:
            thread.join(timeout)

    # -- results --------------------------------------------------------------

    def results(self, player: str) -> dict:
        self._ensure_inventory()
        matches = self._matches()
        entries, pending, excluded_files, excluded_matches = [], 0, [], []
        for match in matches:
            skip = self._skip(match)
            stored = self._read(match, skip)
            if stored is None:
                pending += 1
                continue
            for item in stored["files"]["excluded"]:
                excluded_files.append({"matchId": match.id, "name": match.name, **item})
            if stored["record"] is None:
                excluded_matches.append({"matchId": match.id, "name": match.name,
                                         "reason": "No round in this match could be analysed."})
                continue
            entries.append({"matchId": match.id, "name": match.name,
                            "playedAt": (self._inventory.get(match.id) or {}).get("playedAt"),
                            "record": stored["record"]})
        result = dp.aggregate(entries, player)
        result["excludedMatches"] = excluded_matches + result["excludedMatches"]
        return {
            "schema": dp.SCHEMA, "player": result["player"], "job": self.status(),
            "thresholds": {"minDeaths": dp.MIN_DEATHS, "minMatches": dp.MIN_MATCHES,
                           "setupRadiusM": dp.SETUP_RADIUS, "roomRadiusM": dp.ROOM_RADIUS},
            "matches": {"total": len(matches), "analysed": len(entries) + len(excluded_matches), "pending": pending,
                        "considered": result["matchesConsidered"], "excluded": result["excludedMatches"]},
            "excludedFiles": excluded_files,
            "deaths": result["deaths"],
            "patterns": result["patterns"],
        }
