"""Background analysis behind ``/api/coaching/death-patterns``.

``death_patterns`` holds the rules; this module walks the replay library once,
keeps one small JSON record per match under ``<cache>/death-patterns``, and
answers a player's patterns from those records. Design constraints:

* The walk never calls ``ReplayLibrary.decode``, so it cannot change which
  files the open Review match is scoped to, and it never holds the library
  lock across a match: parsing and native extraction run outside it, like the
  Aim import.
* A record is keyed by the replay root, the file revisions it was built from,
  their header identity, the parser binary, the extractor and the algorithm;
  its map geometry stamp is checked on read. A changed replay, parser,
  extractor or map re-fit rebuilds what it affects.
* Real matches and rounds are identified with the library's private match key
  so perspectives and copies are counted once. That key never leaves the
  server and is stripped from every response row. A file whose header does not
  give both the match and the round is *unidentified*: it is never guessed from
  its folder, and its deaths are left out of patterns.
* Each copy fails on its own, and another readable copy can still supply the
  round. Only an unsupported round clock is recorded as a lasting exclusion.
  Parser and decode failures may be passing (a locked file, a timeout), so the
  file is kept as "retry" and its match is analysed again on the next run.
  A missing parser or native dependency is global and records nothing.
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

REASON_PARSER = "The replay parser could not read this file."
REASON_TIMEOUT = "The replay parser timed out on this file."
REASON_DECODE = "This recording could not be decoded."
REASON_CLOCK = "The round clock is not supported for this recording."
REASON_DUPLICATE = "Possible duplicate recording; counted once."
REASON_MIXED = "This folder holds more than one match, so its map is not known."
RETRY_NOTE = " It will be retried on the next analysis."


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
    """Also the library walk itself: ``typical_setups`` subclasses it and replaces what a record holds."""

    algorithm = dp.ALGORITHM
    folder = "death-patterns"
    thread_name = "death-patterns"
    subject = "death patterns"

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
        self._inventory_identities: dict[str, dict[str, dict]] = {}
        self._job: dict[str, Any] = {"state": "idle", "done": 0, "total": 0, "errors": [], "errorCount": 0,
                                    "startedAt": None, "finishedAt": None}

    # -- cache ---------------------------------------------------------------

    @property
    def directory(self) -> Path:
        return Path(self.library.cache_dir) / self.folder

    def _parser_identity(self) -> list:
        """Which parser binary produced a record, without its location."""
        parser = getattr(self.library, "parser", None)
        if parser is None:
            return []
        try:
            stat = Path(parser).stat()
        except OSError:
            return ["missing"]
        return [Path(parser).name, stat.st_size, stat.st_mtime_ns]

    def _key(self, match, skip: set[str], identities: Mapping[str, Mapping]) -> str:
        root = getattr(self.library, "root", None)
        parts = [self.algorithm, native_tracks.EXTRACTOR, str(root) if root is not None else "",
                 sorted((item.name, self.revision_of(item)) for item in match.files), sorted(skip),
                 self._parser_identity(),
                 sorted((name, value["realMatch"], value["realRound"]) for name, value in identities.items())]
        return hashlib.sha1(json.dumps(parts).encode()).hexdigest()[:20]

    def _path(self, match, skip: set[str], identities: Mapping[str, Mapping]) -> Path:
        return self.directory / f"{match.id}-{self._key(match, skip, identities)}.json"

    def _read(self, match, skip: set[str], identities: Mapping[str, Mapping]) -> dict | None:
        try:
            stored = json.loads(self._path(match, skip, identities).read_text(encoding="utf-8"))
        except (OSError, ValueError):
            return None
        if not isinstance(stored, dict) or stored.get("algorithm") != self.algorithm:
            return None
        record = stored.get("record")
        if record is not None and stored.get("geometry") != self.geometry_stamp((record.get("map") or {}).get("slug")):
            return None
        return stored

    def geometry_stamp(self, slug: str | None) -> str:
        """Fingerprint of the map files a stored record was built against."""
        return dp.geometry_stamp(slug)

    def _write(self, match, skip: set[str], identities: Mapping[str, Mapping], stored: dict) -> None:
        self.directory.mkdir(parents=True, exist_ok=True)
        target = self._path(match, skip, identities)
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
            self._inventory_identities = {}
            self._job = {"state": "idle", "done": 0, "total": 0, "errors": [], "errorCount": 0,
                         "startedAt": None, "finishedAt": None}

    def _scan_matches(self):
        self.library._require_root()
        return self.library._scan()

    def _signature(self, matches) -> tuple:
        return tuple((match.id, tuple((item.name, self.revision_of(item)) for item in match.files))
                     for match in matches)

    def _identity_for(self, match, item) -> dict[str, Any]:
        """Real match and round from the header, or an unidentified file.

        Without an accepted header giving both, ``realMatch`` is None and ``realRound`` names only this
        file, so it is never merged with, or counted as, another recording.
        """
        info: Mapping[str, Any] = {}
        unreadable = False
        getter = getattr(self.library, "_file_metadata", None)
        if callable(getter):
            try:
                value = getter(item)
            except (OSError, ValueError, KeyError, TypeError):
                value, unreadable = None, True
            if isinstance(value, Mapping):
                info = value
        match_key = info.get("matchKey")
        round_number = info.get("round")
        # A rejected header can still carry both, so its status decides first, as
        # it does for duplicate detection.
        known = (info.get("status") == "ok" and isinstance(match_key, str) and bool(match_key)
                 and isinstance(round_number, int) and not isinstance(round_number, bool))
        return {"realMatch": match_key if known else None,
                "realRound": f"{match_key}#r{round_number}" if known else f"file:{match.id}/{item.name}",
                "unreadable": unreadable or info.get("reason") == "unreadable"}

    def _identities(self, match) -> dict[str, dict]:
        return {item.name: self._identity_for(match, item) for item in match.files}

    def _current_generation(self) -> int:
        with self._lock:
            return self._generation

    def _inventory_snapshot(self, matches, generation: int, *, force: bool = False) -> dict:
        signature = self._signature(matches)
        with self._lock:
            if (not force and generation == self._generation
                    and self._inventory_signature == signature and self._skips is not None):
                return {"matches": matches, "skips": self._skips, "inventory": self._inventory,
                        "identities": self._inventory_identities, "signature": signature,
                        "generation": generation}
        entries = self.library.list_matches()
        skips = duplicate_skips(entries)
        inventory = {entry["id"]: {"playedAt": entry.get("playedAt")} for entry in entries}
        identities = {match.id: self._identities(match) for match in matches}
        # A header that could not be opened may open next time with the same
        # size and time, so such a scan is not reused.
        unreadable = any(value["unreadable"] for found in identities.values() for value in found.values())
        with self._lock:
            if generation == self._generation:
                self._skips = skips
                self._inventory = inventory
                self._inventory_signature = None if unreadable else signature
                self._inventory_identities = identities
        return {"matches": matches, "skips": skips, "inventory": inventory, "identities": identities,
                "signature": signature, "generation": generation}

    def _inventory_for_results(self) -> dict:
        for _ in range(3):
            generation = self._current_generation()
            matches = self._scan_matches()
            snapshot = self._inventory_snapshot(matches, generation)
            if self._current_generation() == generation:
                return snapshot
        raise self.ApiError(409, f"the replay folder changed while loading {self.subject}; try again")

    # -- analysis -------------------------------------------------------------

    def _stops_the_match(self, exc: BaseException) -> bool:
        """Failures that are about the app, not about one recording."""
        return self._app_closing() or (isinstance(exc, self.ApiError) and exc.status == 503)

    def analyse_match(self, match, skip: set[str], identities: Mapping[str, Mapping] | None = None) -> dict:
        """Build the stored record for one match, outside the library lock."""
        library, ApiError = self.library, self.ApiError
        excluded: dict[str, str] = {}  # lasting, kept with the record
        retry: dict[str, str] = {}  # may pass next time, so the match stays due

        identities = identities or self._identities(match)
        # One map is read per folder, so a second match would be placed on the wrong one.
        if len({identity["realMatch"] for identity in identities.values()} - {None}) > 1:
            return {"algorithm": self.algorithm,
                    "files": {"used": [], "retry": [],
                              "excluded": [{"file": item.name, "reason": REASON_MIXED} for item in match.files]},
                    "geometry": None, "record": None}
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
                if exc.status not in (502, 504) or self._app_closing():
                    raise  # a missing parser or app exit is not about this file
                retry.setdefault(item.name, REASON_TIMEOUT if exc.status == 504 else REASON_PARSER)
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

        def decode(items, raws):
            return self._extract(self._payload(match, items, raws), items,
                                 [identities[item.name] for item in items], raws)

        used_for_record: list = []
        record = None
        unread_files: set[str] = set()  # named for their clock, though nothing of theirs was decoded
        if chosen_groups:
            used = [group["chosen"] for group in chosen_groups]
            try:
                record = decode(used, [group["raw"] for group in chosen_groups])
                used_for_record = used
                # Another copy of a round may hold what the chosen one does not.
                if any(len(group["candidates"]) > 1 and not self._usable(record, group["chosen"].name)
                       for group in chosen_groups):
                    record, used_for_record = None, []
            except Exception as exc:  # noqa: BLE001 - retried one file at a time below
                if self._stops_the_match(exc):
                    raise
        if record is None:
            records = []
            for group in chosen_groups:
                fallback = unread = None  # a decoded copy that is not usable; a copy with no clock
                for _, original in group["candidates"]:
                    item = sealed_by_name[original.name]
                    if item.name in excluded or item.name in retry:
                        continue
                    raw = group["raw"] if item.name == group["chosen"].name else raw_for(item)
                    if raw is None:
                        continue
                    try:
                        single = decode([item], [raw])
                    except native_tracks.UnsupportedRoundClock:
                        excluded[item.name] = REASON_CLOCK
                        unread = unread or (item.name, self._unread_record(item, identities[item.name], raw))
                        continue
                    except Exception as exc:  # noqa: BLE001 - one recording must not hide the rest
                        if self._stops_the_match(exc):
                            raise
                        traceback.print_exc()
                        retry[item.name] = REASON_DECODE
                        continue
                    if self._usable(single, item.name):
                        fallback = (item, single)
                        break
                    fallback = fallback or (item, single)
                if fallback is not None:
                    used_for_record.append(fallback[0])
                    records.append(fallback[1])
                elif unread is not None and unread[1] is not None:
                    unread_files.add(unread[0])
                    records.append(unread[1])
            record = self._merge(records)

        # A round another copy supplied needs no retry; other copies of it count once.
        used_names = {item.name for item in used_for_record}
        supplied = {identities[name]["realRound"] for name in used_names if self._usable(record, name)}
        counted = {identities[name]["realRound"] for name in used_names | unread_files}
        for real_round in counted:
            for _, original in groups[real_round]:
                if original.name in retry:
                    if real_round in supplied:
                        excluded[original.name] = retry.pop(original.name)
                elif original.name not in used_names:
                    excluded.setdefault(original.name, REASON_DUPLICATE)

        slug = ((record or {}).get("map") or {}).get("slug")
        listed = lambda found: [{"file": name, "reason": reason} for name, reason in found.items()]  # noqa: E731
        return {"algorithm": self.algorithm,
                "files": {"used": [item.name for item in used_for_record],
                          "excluded": listed(excluded), "retry": listed(retry)},
                "geometry": self.geometry_stamp(slug) if record else None, "record": record}

    def _usable(self, record: dict, file_name: str) -> bool:
        """Whether a decoded copy gives what this walk is after; if not, another copy is tried."""
        return True

    def _unread_record(self, item, identity: Mapping, raw: Mapping) -> dict | None:
        """What to keep for a round when no copy of it has a supported clock."""
        return None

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

    def _extract(self, payload: dict, items, keys, raws) -> dict:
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
        """Analyse every match without a complete record, one at a time."""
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
            identities = snapshot["identities"][match.id]
            stored = self._read(match, skip, identities)
            if stored is None or stored["files"]["retry"]:
                pending.append((match, skip, identities))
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
                                          name=self.thread_name, daemon=True)
                self._thread = thread
                self._thread_generation = generation
                thread.start()
            else:
                self._thread = None
                self._thread_generation = None
            return self.status()

    def _add_error(self, match, reason: str) -> None:
        """Count a match that is still due after this run. Call with the lock held."""
        self._job["errorCount"] += 1
        if len(self._job["errors"]) < ERROR_LIMIT:
            self._job["errors"].append({"matchId": match.id, "name": match.name, "reason": reason})

    def _run(self, pending: Sequence, generation: int) -> None:
        for match, skip, identities in pending:
            with self._lock:
                if generation != self._generation:
                    return
            if self._app_closing():
                return
            try:
                with native_tracks.sequential_decode():
                    stored = self.analyse_match(match, skip, identities)
                with self._lock:
                    # Closing may have begun while this match was decoding.
                    if generation != self._generation or self._app_closing():
                        return
                    self._write(match, skip, identities, stored)
                    if stored["files"]["retry"]:
                        first = stored["files"]["retry"][0]
                        self._add_error(match, f"{first['file']}: {first['reason']}")
            except Exception as exc:  # noqa: BLE001 - one match must not stop the walk
                if self._app_closing():
                    return  # stopped by app exit: nothing to record against the replay
                if not isinstance(exc, self.ApiError):
                    traceback.print_exc()
                reason = getattr(exc, "message", None) or "analysis failed"
                with self._lock:
                    if generation != self._generation:
                        return
                    self._add_error(match, reason)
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

    def _stored(self, snapshot: Mapping) -> tuple[list[dict], list[dict], dict]:
        """Records of the current inventory, the files they left out, and each folder's record."""
        entries, excluded_files, folder_records = [], [], {}
        for match in snapshot["matches"]:
            skip = set(snapshot["skips"].get(match.id, ()))
            stored = self._read(match, skip, snapshot["identities"][match.id])
            folder_records[match.id] = stored
            if stored is None:
                continue
            for note, items in (("", stored["files"]["excluded"]), (RETRY_NOTE, stored["files"]["retry"])):
                for item in items:
                    excluded_files.append({"matchId": match.id, "name": match.name, "file": item["file"],
                                           "reason": item["reason"] + note})
            if stored["record"] is None:
                continue
            entries.append({"matchId": match.id, "name": match.name,
                            "playedAt": (snapshot["inventory"].get(match.id) or {}).get("playedAt"),
                            "record": stored["record"]})
        canonical = self._canonical_sources(entries)
        named = {(item["matchId"], item["file"]) for item in excluded_files}
        for entry in entries:
            for source in self._copies(entry["record"]):
                real_round, file_name = source.get("realRound"), source.get("file")
                if (isinstance(real_round, str) and isinstance(file_name, str)
                        and real_round in canonical
                        and canonical[real_round] != (entry["matchId"], file_name)
                        and (entry["matchId"], file_name) not in named):
                    excluded_files.append({"matchId": entry["matchId"], "name": entry["name"],
                                           "file": file_name, "reason": REASON_DUPLICATE})
        return entries, excluded_files, folder_records

    @staticmethod
    def _copies(record: Mapping) -> Sequence[Mapping]:
        """The copies a record holds, each with its ``realRound`` and ``file``."""
        return record.get("_sources") or []

    def _canonical_sources(self, entries: Sequence[dict]) -> dict[str, tuple[str, str]]:
        """The one (match, file) counted for each real round across folders."""
        return dp.canonical_sources(entries)

    def _coverage(self, snapshot: Mapping, entries: Sequence[dict], folder_records: Mapping) -> dict:
        """How many real matches are read, pending or left out, and which files are unidentified."""
        matches, identities = snapshot["matches"], snapshot["identities"]
        # Coverage is per real round: a round counts as read only when that same
        # round was read in some copy. Unidentified files are listed separately.
        read_rounds: set[str] = set()
        read_matches: set[str] = set()
        for entry in entries:
            for source in entry["record"].get("_sources") or []:
                if source.get("realMatch"):
                    read_rounds.add(source["realRound"])
                    read_matches.add(source["realMatch"])
        all_real: set[str] = set()
        pending_real: set[str] = set()
        unidentified: list[dict] = []
        unidentified_pending = 0
        for match in matches:
            stored = folder_records[match.id]
            retried = {item["file"] for item in stored["files"]["retry"]} if stored else set()
            for name, identity in identities[match.id].items():
                due = stored is None or name in retried
                if identity["realMatch"] is None:
                    unidentified.append({"matchId": match.id, "name": match.name, "file": name})
                    unidentified_pending += due
                    continue
                all_real.add(identity["realMatch"])
                if due and identity["realRound"] not in read_rounds:
                    pending_real.add(identity["realMatch"])
        excluded_matches = []
        excluded_real_seen: set[frozenset[str]] = set()
        for match in matches:
            stored = folder_records.get(match.id)
            if stored is None or stored.get("record") is not None or stored["files"]["retry"]:
                continue
            real = frozenset(value["realMatch"] for value in identities[match.id].values() if value["realMatch"])
            if real:
                if real & read_matches or real & pending_real or real in excluded_real_seen:
                    continue
                excluded_real_seen.add(real)
            excluded_matches.append({"matchId": match.id, "name": match.name,
                                     "reason": "No round in this match could be analysed."})
        return {"total": len(all_real), "analysed": len(all_real - pending_real), "pending": len(pending_real),
                "excludedMatches": excluded_matches,
                "unidentified": {"files": unidentified, "pending": unidentified_pending}}

    def results(self, player: str, profile: str | None = None) -> dict:
        snapshot = self._inventory_for_results()
        entries, excluded_files, folder_records = self._stored(snapshot)
        result = dp.aggregate(entries, player, profile=profile)
        coverage = self._coverage(snapshot, entries, folder_records)
        result["excludedMatches"] = coverage["excludedMatches"] + result["excludedMatches"]
        return {
            "schema": dp.SCHEMA, "player": result["player"], "identity": result["identity"],
            "job": self.status(),
            "thresholds": {"minDeaths": dp.MIN_DEATHS, "minMatches": dp.MIN_MATCHES,
                           "setupRadiusM": dp.SETUP_RADIUS, "roomRadiusM": dp.ROOM_RADIUS},
            "matches": {"total": coverage["total"], "analysed": coverage["analysed"],
                        "pending": coverage["pending"],
                        "considered": result["matchesConsidered"], "excluded": result["excludedMatches"]},
            "excludedFiles": excluded_files,
            "unidentified": coverage["unidentified"],
            "deaths": result["deaths"],
            "patterns": result["patterns"],
        }
