"""Background analysis behind ``/api/coaching/death-patterns``.

``death_patterns`` holds the rules; this module walks the replay library once,
keeps one small JSON record per match under ``<cache>/death-patterns``, and
answers a player's patterns from those records. Design constraints:

* The walk never calls ``ReplayLibrary.decode``, so it cannot change which
  files the open Review match is scoped to, and it never holds the library
  lock across a match: parsing and native extraction run outside it, like the
  Aim import.
* A record is keyed by the replay root, the file revisions it was built from,
  the extractor and the algorithm; its map geometry stamp is checked on read.
  A changed replay, extractor or map re-fit rebuilds that match only.
* Real matches and rounds are identified with the library's private match key
  so perspectives and copies are counted once. That key never leaves the
  server and is stripped from every response row.
* Each copy fails on its own. A file the parser cannot read or whose clock is
  unsupported is listed with its reason and another readable copy can still
  supply the round. Transient failures (timeouts, missing parser/dependency)
  are reported but not cached, so a retry can succeed.
* A replay-root change advances a generation that drops the inventory and job;
  work from an older generation is never published.
* The walk can run while the game is being played: it parses one file at a time
  inside the library's parser slots, extracts in this process instead of in the
  decode workers, and stops without recording anything when the app closes.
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
from typing import Any, Callable, Mapping, Sequence

import death_patterns as dp
import native_tracks

ERROR_LIMIT = 20


def duplicate_skips(entries: Sequence[dict]) -> dict[str, set[str]]:
    """Files to leave out so one recording is never counted twice.

    ``entries`` are ``list_matches`` rows. In every duplicate group the first
    copy (by played time, match, file name) is kept; the others are skipped.
    The flag can mean identical copies or changed bytes for one perspective, so
    this errs towards counting a recording once. The service treats these as a
    preference hint: another readable copy still supplies evidence if the
    preferred copy fails.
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
        self._lock = threading.RLock()
        self._generation = 0
        self._thread: threading.Thread | None = None
        self._thread_generation: int | None = None
        self._skips: dict[str, set[str]] | None = None
        self._inventory: dict[str, dict] = {}
        self._inventory_signature: tuple | None = None
        self._inventory_real_matches: dict[str, set[str]] = {}
        self._job: dict[str, Any] = {"state": "idle", "done": 0, "total": 0, "errors": [], "errorCount": 0,
                                    "startedAt": None, "finishedAt": None}

    # -- cache ---------------------------------------------------------------

    @property
    def directory(self) -> Path:
        return Path(self.library.cache_dir) / "death-patterns"

    def _key(self, match, skip: set[str]) -> str:
        root = getattr(self.library, "root", None)
        parts = [dp.ALGORITHM, native_tracks.EXTRACTOR, str(root) if root is not None else "",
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

    def _app_closing(self) -> bool:
        return getattr(self.library, "closing", False) or native_tracks.is_closing()

    def reset(self) -> None:
        """Drop inventory and job state when the library root changes."""
        with self._lock:
            self._generation += 1
            self._thread = None
            self._thread_generation = None
            self._skips = None
            self._inventory = {}
            self._inventory_signature = None
            self._inventory_real_matches = {}
            self._job = {"state": "idle", "done": 0, "total": 0, "errors": [], "errorCount": 0,
                         "startedAt": None, "finishedAt": None}

    def _scan_matches(self):
        self.library._require_root()
        return self.library._scan()

    def _signature(self, matches) -> tuple:
        return tuple((match.id, tuple((item.name, self.revision_of(item)) for item in match.files))
                     for match in matches)

    def _identity_for(self, match, item) -> dict[str, str]:
        info: Mapping[str, Any] = {}
        getter = getattr(self.library, "_file_metadata", None)
        if callable(getter):
            try:
                value = getter(item)
            except (OSError, ValueError, KeyError, TypeError):
                value = None
            if isinstance(value, Mapping):
                info = value
        match_key = info.get("matchKey")
        match_key = match_key if isinstance(match_key, str) and match_key else None
        round_number = info.get("round")
        if not isinstance(round_number, int) or isinstance(round_number, bool):
            round_number = None
        real_match = match_key or f"folder:{match.id}"
        real_round = (f"{real_match}#r{round_number}" if round_number is not None
                      else f"{real_match}#f:{item.name}")
        return {"realMatch": real_match, "realRound": real_round}

    def _real_matches(self, match) -> set[str]:
        return {self._identity_for(match, item)["realMatch"] for item in match.files} or {f"folder:{match.id}"}

    def _current_generation(self) -> int:
        with self._lock:
            return self._generation

    def _inventory_snapshot(self, matches, generation: int, *, force: bool = False) -> dict:
        signature = self._signature(matches)
        with self._lock:
            if (not force and generation == self._generation
                    and self._inventory_signature == signature and self._skips is not None):
                return {"matches": matches, "skips": self._skips, "inventory": self._inventory,
                        "real": self._inventory_real_matches, "signature": signature,
                        "generation": generation}
        entries = self.library.list_matches()
        skips = duplicate_skips(entries)
        inventory = {entry["id"]: {"playedAt": entry.get("playedAt")} for entry in entries}
        real = {match.id: self._real_matches(match) for match in matches}
        with self._lock:
            if generation == self._generation:
                self._skips = skips
                self._inventory = inventory
                self._inventory_signature = signature
                self._inventory_real_matches = real
        return {"matches": matches, "skips": skips, "inventory": inventory, "real": real,
                "signature": signature, "generation": generation}

    def _inventory_for_results(self) -> dict:
        for _ in range(3):
            generation = self._current_generation()
            matches = self._scan_matches()
            snapshot = self._inventory_snapshot(matches, generation)
            if self._current_generation() == generation:
                return snapshot
        raise self.ApiError(409, "the replay folder changed while loading death patterns; try again")

    # -- analysis -------------------------------------------------------------

    def analyse_match(self, match, skip: set[str]) -> dict:
        """Build the stored record for one match, outside the library lock."""
        library, ApiError = self.library, self.ApiError
        excluded: dict[str, str] = {}

        def exclude(file_name: str, reason: str) -> None:
            excluded.setdefault(file_name, reason)

        identities = {item.name: self._identity_for(match, item) for item in match.files}
        groups: dict[str, list[tuple[int, Any]]] = {}
        for order, item in enumerate(match.files):
            groups.setdefault(identities[item.name]["realRound"], []).append((order, item))
        for candidates in groups.values():
            candidates.sort(key=lambda pair: (0 if pair[1].name not in skip else 1, pair[0], pair[1].name))

        sealed = library._seal(match, [item for _, item in sorted(
            (pair for candidates in groups.values() for pair in candidates), key=lambda pair: pair[0])])
        sealed_by_name = {item.name: item for item in sealed}
        with library._lock:
            reusable = library._snapshot_raws_locked(match.id)

        def raw_for(item):
            raw = reusable.get(item.fingerprint())
            if raw is not None:
                return raw
            try:
                return library._parse_in_slot(item)
            except ApiError as exc:
                if exc.status != 502:
                    raise  # a timeout or a missing parser may pass on a retry
                exclude(item.name, "The replay parser could not read this file.")
                return None

        chosen_groups = []
        for real_round, candidates in groups.items():
            chosen = None
            for _, original in candidates:
                item = sealed_by_name[original.name]
                raw = raw_for(item)
                if raw is None:
                    continue
                chosen = (item, raw)
                break
            if chosen is not None:
                chosen_groups.append({"realRound": real_round, "candidates": candidates,
                                      "chosen": chosen[0], "raw": chosen[1]})
        used = [group["chosen"] for group in chosen_groups]
        raws = [group["raw"] for group in chosen_groups]
        payload = None
        if used:
            try:
                payload = self._payload(match, used, raws)
            except native_tracks.UnsupportedRoundClock:
                payload = None
        if payload is not None:
            record = self._extract(payload, used, [identities[item.name] for item in used])
            used_for_record = used
            for group in chosen_groups:
                for _, original in group["candidates"]:
                    if original.name != group["chosen"].name:
                        exclude(original.name, "Possible duplicate recording; counted once.")
        else:
            records = []
            extracted = []
            for group in chosen_groups:
                group_used = None
                for _, original in group["candidates"]:
                    item = sealed_by_name[original.name]
                    if item.name in excluded:
                        continue
                    if item.name == group["chosen"].name:
                        raw = group["raw"]
                    else:
                        raw = raw_for(item)
                        if raw is None:
                            continue
                    try:
                        single = self._payload(match, [item], [raw])
                    except native_tracks.UnsupportedRoundClock:
                        exclude(item.name, "The round clock is not supported for this recording.")
                        continue
                    records.append(self._extract(single, [item], [identities[item.name]]))
                    extracted.append(item)
                    group_used = item
                    break
                if group_used is not None:
                    for _, original in group["candidates"]:
                        if original.name != group_used.name and original.name not in excluded:
                            exclude(original.name, "Possible duplicate recording; counted once.")
            record = self._merge(records)
            used_for_record = extracted if record else []
        slug = ((record or {}).get("map") or {}).get("slug")
        return {"algorithm": dp.ALGORITHM, "files": {"used": [item.name for item in used_for_record],
                                                   "excluded": [{"file": name, "reason": reason}
                                                                for name, reason in excluded.items()]},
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

    def _extract(self, payload: dict, items, keys) -> dict:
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
                                  floors, slug=slug, registered=registered, keys=keys)
        guess = ((payload.get("match") or {}).get("map_guess") or {}).get("name")
        record["map"]["name"] = guess
        return record

    @staticmethod
    def _merge(records: Sequence[dict]) -> dict | None:
        """Per-file records of one match, when only some files could be decoded."""
        if not records:
            return None
        merged = {**records[0], "roster": [], "roundsPlayed": {}, "counts": {}, "skipped": [], "deaths": [],
                  "rounds": 0, "_sources": []}
        seen = {}
        for record in records:
            merged["rounds"] += record["rounds"]
            for entry in record["roster"]:
                seen.setdefault((entry.get("name"), entry.get("profileId")), entry)
            for name, count in record["roundsPlayed"].items():
                merged["roundsPlayed"][name] = merged["roundsPlayed"].get(name, 0) + count
            for key, count in record["counts"].items():
                merged["counts"][key] = merged["counts"].get(key, 0) + count
            merged["skipped"] += record["skipped"]
            merged["deaths"] += record["deaths"]
            merged["_sources"] += record.get("_sources") or []
        merged["roster"] = list(seen.values())
        return merged

    # -- job ------------------------------------------------------------------

    def start(self) -> dict:
        """Analyse every match without a current record, one at a time."""
        self.library._require_parser()
        if self._app_closing():
            raise self.ApiError(503, "Siege Replay Lab is closing")
        with self._lock:
            if (self._thread is not None and self._thread.is_alive()
                    and self._thread_generation == self._generation):
                return self.status()
        snapshot = self._inventory_for_results()
        matches = snapshot["matches"]
        skips = snapshot["skips"]
        pending = []
        for match in matches:
            skip = set(skips.get(match.id, ()))
            if self._read(match, skip) is None:
                pending.append((match, skip))
        with self._lock:
            if snapshot["generation"] != self._generation:
                return self.status()
            if (self._thread is not None and self._thread.is_alive()
                    and self._thread_generation == self._generation):
                return self.status()
            self._job = {"state": "running" if pending else "done", "done": 0, "total": len(pending),
                         "errors": [], "errorCount": 0, "startedAt": time.time(),
                         "finishedAt": None if pending else time.time()}
            if pending:
                generation = self._generation
                thread = threading.Thread(target=self._run, args=(pending, generation),
                                          name="death-patterns", daemon=True)
                self._thread = thread
                self._thread_generation = generation
                thread.start()
            else:
                self._thread = None
                self._thread_generation = None
            return self.status()

    def _run(self, pending: Sequence, generation: int) -> None:
        for match, skip in pending:
            with self._lock:
                if generation != self._generation:
                    return
            if self._app_closing():
                return
            try:
                with native_tracks.sequential_decode():
                    stored = self.analyse_match(match, skip)
                with self._lock:
                    if generation != self._generation:
                        return
                    self._write(match, skip, stored)
            except Exception as exc:  # noqa: BLE001 - one match must not stop the walk
                if self._app_closing():
                    return  # stopped by app exit: nothing to record against the replay
                if not isinstance(exc, self.ApiError):
                    traceback.print_exc()
                reason = getattr(exc, "message", None) or "analysis failed"
                with self._lock:
                    if generation != self._generation:
                        return
                    self._job["errorCount"] += 1
                    if len(self._job["errors"]) < ERROR_LIMIT:
                        self._job["errors"].append({"matchId": match.id, "name": match.name, "reason": reason})
            with self._lock:
                if generation != self._generation:
                    return
                self._job["done"] += 1
        with self._lock:
            if generation != self._generation:
                return
            self._job["state"] = "done"
            self._job["finishedAt"] = time.time()

    def status(self) -> dict:
        with self._lock:
            job = dict(self._job)
            job["errors"] = list(job["errors"])
            return job

    def wait(self, timeout: float | None = None) -> None:
        with self._lock:
            thread = self._thread
        if thread is not None:
            thread.join(timeout)

    # -- results --------------------------------------------------------------

    def results(self, player: str, profile: str | None = None) -> dict:
        snapshot = self._inventory_for_results()
        matches = snapshot["matches"]
        skips = snapshot["skips"]
        inventory = snapshot["inventory"]
        real_map = snapshot["real"]
        entries, pending_ids, excluded_files, folder_records = [], set(), [], {}
        for match in matches:
            skip = set(skips.get(match.id, ()))
            stored = self._read(match, skip)
            folder_records[match.id] = stored
            if stored is None:
                pending_ids.add(match.id)
                continue
            for item in stored["files"]["excluded"]:
                excluded_files.append({"matchId": match.id, "name": match.name, **item})
            if stored["record"] is None:
                continue
            entries.append({"matchId": match.id, "name": match.name,
                            "playedAt": (inventory.get(match.id) or {}).get("playedAt"),
                            "record": stored["record"]})
        result = dp.aggregate(entries, player, profile=profile)
        canonical = dp.canonical_sources(entries)
        for entry in entries:
            for source in entry["record"].get("_sources") or []:
                real_round, file_name = source.get("realRound"), source.get("file")
                if (isinstance(real_round, str) and isinstance(file_name, str)
                        and real_round in canonical
                        and canonical[real_round] != (entry["matchId"], file_name)):
                    excluded_files.append({"matchId": entry["matchId"], "name": entry["name"],
                                           "file": file_name,
                                           "reason": "Possible duplicate recording; counted once."})
        all_real: set[str] = set()
        pending_real: set[str] = set()
        readable_real: set[str] = set()
        for match in matches:
            real = set(real_map.get(match.id) or {f"folder:{match.id}"})
            all_real |= real
            if match.id in pending_ids:
                pending_real |= real
            stored = folder_records.get(match.id)
            if stored is not None and stored.get("record") is not None:
                sources = stored["record"].get("_sources") or []
                readable_real.update(source["realMatch"] for source in sources if source.get("realMatch"))
                if not sources:
                    readable_real |= real
        pending_real -= readable_real
        excluded_matches = []
        excluded_real_seen: set[frozenset[str]] = set()
        for match in matches:
            stored = folder_records.get(match.id)
            if stored is None or stored.get("record") is not None:
                continue
            real = set(real_map.get(match.id) or {f"folder:{match.id}"})
            if real & readable_real or real & pending_real:
                continue
            key = frozenset(real)
            if key in excluded_real_seen:
                continue
            excluded_real_seen.add(key)
            excluded_matches.append({"matchId": match.id, "name": match.name,
                                     "reason": "No round in this match could be analysed."})
        result["excludedMatches"] = excluded_matches + result["excludedMatches"]
        return {
            "schema": dp.SCHEMA, "player": result["player"], "identity": result["identity"],
            "job": self.status(),
            "thresholds": {"minDeaths": dp.MIN_DEATHS, "minMatches": dp.MIN_MATCHES,
                           "setupRadiusM": dp.SETUP_RADIUS, "roomRadiusM": dp.ROOM_RADIUS},
            "matches": {"total": len(all_real), "analysed": len(all_real - pending_real),
                        "pending": len(pending_real),
                        "considered": result["matchesConsidered"], "excluded": result["excludedMatches"]},
            "excludedFiles": excluded_files,
            "deaths": result["deaths"],
            "patterns": result["patterns"],
        }
