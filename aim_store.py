"""SQLite persistence for engagements and their full-rate samples.

See ``docs/AIM_ANALYSIS_PLAN.md`` WP4.1.  The store is deliberately small and
version-keyed:

* every match row records the game/extractor build and whether the extractor
  passed its gate (``extractor_unverified``);
* each engagement keeps every computed metric inside ``metrics_json``, so a new
  metric needs no migration;
* the 27 Hz window is stored gzipped in ``engagement_samples`` so metrics can be
  recomputed without re-decoding a replay.

Imports atomically refresh a match. Stable source keys retain engagement IDs.

Thread safety: the connection is opened with ``check_same_thread=False`` and
every public method holds one re-entrant lock, so the HTTP server's request
threads and the background import thread can share one store.  File databases
use WAL journaling.

Later additions are additive and migrate in place (no ``SCHEMA_VERSION`` bump):
``matches`` gains ``name``, ``map_name``, ``fingerprint`` and ``meta_json``
(score, rounds, ... as JSON), and ``round_players`` keeps every player's team,
side and operator per round so any player can be analysed, not just the
recording player.
"""

from __future__ import annotations

import gzip
import json
import os
import sqlite3
import threading
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Callable, Iterable

__all__ = ["AimStore", "SCHEMA_VERSION", "ENGAGEMENT_COLUMNS"]

SCHEMA_VERSION = 1

# Engagement columns exactly as in WP4.1 (``id`` first).  ``metrics_json`` and
# the sample blob are handled separately.
ENGAGEMENT_COLUMNS: tuple[str, ...] = (
    "id",
    "match_id",
    "round_no",
    "player",
    "enemy",
    "t_start",
    "t_end",
    "outcome",
    "confidence",
    "role",
    "distance_m",
    "elevation_rel",
    "player_op",
    "enemy_op",
    "player_weapon",
    "enemy_weapon",
    "player_stance",
    "enemy_stance",
    "phase",
    "headshot",
    "extractor_version",
    "metric_version",
)

_SCHEMA = """
CREATE TABLE IF NOT EXISTS schema_version (
    version INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS matches (
    match_id TEXT PRIMARY KEY,
    played_at TEXT,
    map TEXT,
    game_version TEXT,
    recording_player TEXT,
    imported_at TEXT,
    extractor_unverified INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS rounds (
    match_id TEXT NOT NULL,
    round_no INTEGER,
    side_of_player TEXT,
    site TEXT,
    won INTEGER,
    PRIMARY KEY (match_id, round_no)
);

CREATE TABLE IF NOT EXISTS engagements (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    match_id TEXT,
    round_no INTEGER,
    player TEXT,
    enemy TEXT,
    t_start REAL,
    t_end REAL,
    outcome TEXT,
    confidence TEXT,
    role TEXT,
    distance_m REAL,
    elevation_rel TEXT,
    player_op TEXT,
    enemy_op TEXT,
    player_weapon TEXT,
    enemy_weapon TEXT,
    player_stance TEXT,
    enemy_stance TEXT,
    phase TEXT,
    headshot INTEGER,
    extractor_version TEXT,
    metric_version TEXT,
    metrics_json TEXT
);

CREATE TABLE IF NOT EXISTS engagement_samples (
    engagement_id INTEGER PRIMARY KEY,
    samples_blob BLOB
);

CREATE TABLE IF NOT EXISTS round_players (
    match_id TEXT NOT NULL,
    round_no INTEGER NOT NULL,
    player TEXT NOT NULL,
    team INTEGER,
    side TEXT,
    operator TEXT,
    won INTEGER,
    PRIMARY KEY (match_id, round_no, player)
);

CREATE INDEX IF NOT EXISTS engagements_player ON engagements (player, match_id);
CREATE TABLE IF NOT EXISTS import_errors (
    match_id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    error TEXT NOT NULL
);
"""

# Columns added to ``matches`` after v1; created on open when missing.
_MATCH_EXTRA_COLUMNS: tuple[tuple[str, str], ...] = (
    ("name", "TEXT"),
    ("map_name", "TEXT"),
    ("fingerprint", "TEXT"),
    ("meta_json", "TEXT"),
    # Per-file name/size/mtime stamps of the files this index was built from.
    # Older rows have NULL; they never "cover" a scope (see server._covers).
    ("files_json", "TEXT"),
)

_ROW_COLUMNS = frozenset(ENGAGEMENT_COLUMNS)


def _now() -> str:
    return datetime.now(timezone.utc).isoformat()


def _json(value: Any) -> str:
    return json.dumps(value, ensure_ascii=False)


class AimStore:
    """Open (or create) the aim SQLite database at ``path``."""

    def __init__(self, path: str | os.PathLike[str]) -> None:
        self.path = str(path)
        if self.path != ":memory:":
            parent = Path(self.path).parent
            if str(parent) not in ("", "."):
                parent.mkdir(parents=True, exist_ok=True)
        self._lock = threading.RLock()
        self.conn = sqlite3.connect(self.path, check_same_thread=False, timeout=30)
        self.conn.row_factory = sqlite3.Row
        if self.path != ":memory:":
            try:
                self.conn.execute("PRAGMA journal_mode=WAL")
            except sqlite3.DatabaseError:
                pass
        self._create_schema()

    # -- schema ------------------------------------------------------------

    def _create_schema(self) -> None:
        with self.conn:
            self.conn.executescript(_SCHEMA)
            self.conn.execute("BEGIN IMMEDIATE")
            row = self.conn.execute("SELECT COUNT(*) FROM schema_version").fetchone()
            if row is not None and row[0] == 0:
                self.conn.execute(
                    "INSERT INTO schema_version (version) VALUES (?)",
                    (SCHEMA_VERSION,),
                )
            for table, columns in (
                ("matches", _MATCH_EXTRA_COLUMNS),
                ("rounds", (("validated", "INTEGER"), ("validation_reasons", "TEXT"))),
                ("round_players", (("profile_id", "TEXT"),)),
                ("engagements", (("stable_key", "TEXT"), ("player_profile_id", "TEXT"))),
            ):
                present = {r[1] for r in self.conn.execute(f"PRAGMA table_info({table})")}
                for column, kind in columns:
                    if column not in present:
                        self.conn.execute(f"ALTER TABLE {table} ADD COLUMN {column} {kind}")
            self.conn.execute("CREATE UNIQUE INDEX IF NOT EXISTS engagements_stable ON engagements(match_id, stable_key)")
            self.conn.execute("CREATE INDEX IF NOT EXISTS engagements_profile ON engagements(player_profile_id, match_id)")

    @property
    def schema_version(self) -> int:
        row = self.conn.execute(
            "SELECT version FROM schema_version LIMIT 1"
        ).fetchone()
        return int(row[0]) if row is not None else 0

    # -- lifecycle ---------------------------------------------------------

    def close(self) -> None:
        with self._lock:
            self.conn.close()

    def __enter__(self) -> "AimStore":
        return self

    def __exit__(self, exc_type, exc, traceback) -> None:
        self.close()

    # -- import ------------------------------------------------------------

    def import_match(
        self,
        match: dict[str, Any],
        rounds: Iterable[dict[str, Any]] | None = None,
        engagements: Iterable[dict[str, Any]] | None = None,
        round_players: Iterable[dict[str, Any]] | None = None,
    ) -> str:
        """Replace and rewrite one match atomically.  Returns its ``match_id``.

        Optional match keys: ``name``, ``map_name``, ``fingerprint``, ``meta``
        (any JSON-able dict) and ``files`` (a list of ``{name, size, mtime_ns}``
        stamps the index was built from).  ``round_players`` rows carry
        ``round_no``, ``player``, ``team``, ``side``, ``operator`` and ``won``.
        """
        with self._lock:
            return self._import_match(match, rounds, engagements, round_players)

    def _import_match(self, match, rounds, engagements, round_players) -> str:
        round_players = list(round_players or [])

        match = dict(match or {})
        rounds = list(rounds or [])
        engagements = list(engagements or [])

        match_id = match.get("match_id", match.get("id"))
        if not match_id:
            raise ValueError("match must carry a match_id")
        match_id = str(match_id)

        with self.conn:
            # Discard legacy rows with no source key and replace keyed rows in
            # place. The write lock precedes the stale-key read across processes.
            self.conn.execute(
                "DELETE FROM engagement_samples WHERE engagement_id IN "
                "(SELECT id FROM engagements WHERE match_id = ? AND stable_key IS NULL)", (match_id,)
            )
            self.conn.execute("DELETE FROM engagements WHERE match_id = ? AND stable_key IS NULL", (match_id,))
            stale_ids = {row[0] for row in self.conn.execute(
                "SELECT id FROM engagements WHERE match_id = ?", (match_id,))}
            self.conn.execute("DELETE FROM rounds WHERE match_id = ?", (match_id,))
            self.conn.execute("DELETE FROM round_players WHERE match_id = ?", (match_id,))

            self.conn.execute(
                """
                INSERT OR REPLACE INTO matches
                    (match_id, played_at, map, game_version, recording_player,
                     imported_at, extractor_unverified, name, map_name,
                     fingerprint, meta_json, files_json)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    match_id,
                    match.get("played_at"),
                    match.get("map"),
                    match.get("game_version"),
                    match.get("recording_player"),
                    match.get("imported_at") or _now(),
                    int(bool(match.get("extractor_unverified", False))),
                    match.get("name"),
                    match.get("map_name"),
                    match.get("fingerprint"),
                    _json(match.get("meta") or {}),
                    _json(match["files"]) if match.get("files") is not None else None,
                ),
            )

            for item in round_players:
                self.conn.execute(
                    """
                    INSERT OR REPLACE INTO round_players
                        (match_id, round_no, player, team, side, operator, won, profile_id)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        match_id,
                        item.get("round_no"),
                        item.get("player"),
                        _as_int_or_none(item.get("team")),
                        item.get("side"),
                        item.get("operator"),
                        _as_int_or_none(item.get("won")),
                        item.get("profile_id"),
                    ),
                )

            for item in rounds:
                item = dict(item or {})
                self.conn.execute(
                    """
                    INSERT OR REPLACE INTO rounds
                        (match_id, round_no, side_of_player, site, won, validated, validation_reasons)
                    VALUES (?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        match_id,
                        item.get("round_no"),
                        item.get("side_of_player"),
                        item.get("site"),
                        _as_int_or_none(item.get("won")),
                        _as_int_or_none(item.get("validated")),
                        _json(item.get("validation_reasons") or []),
                    ),
                )

            for item in engagements:
                item = dict(item or {})
                item["match_id"] = match_id
                samples = item.pop("samples", None)
                metrics = item.pop("metrics", None)
                engagement_id = self._insert_engagement(item, metrics)
                stale_ids.discard(engagement_id)
                if samples is not None:
                    self._insert_samples(engagement_id, samples)
                else:
                    self.conn.execute("DELETE FROM engagement_samples WHERE engagement_id = ?", (engagement_id,))
            self.conn.executemany("DELETE FROM engagement_samples WHERE engagement_id = ?", ((i,) for i in stale_ids))
            self.conn.executemany("DELETE FROM engagements WHERE id = ?", ((i,) for i in stale_ids))
            self.conn.execute("DELETE FROM import_errors WHERE match_id = ?", (match_id,))

        return match_id

    def _insert_engagement(self, item: dict[str, Any], metrics: Any) -> int:
        metrics_json = "{}" if metrics is None else _json(metrics)
        has_id = item.get("id") is not None
        columns = [column for column in ENGAGEMENT_COLUMNS if column != "id"]
        columns.extend(("stable_key", "player_profile_id"))
        if has_id:
            columns = ["id"] + columns
        values: list[Any] = []
        for column in columns:
            value = item.get(column)
            if column == "headshot":
                value = _as_int_or_none(value)
            values.append(value)
        columns.append("metrics_json")
        values.append(metrics_json)

        placeholders = ",".join("?" for _ in columns)
        update = ", ".join(f"{c} = excluded.{c}" for c in columns if c not in ("id", "stable_key", "match_id"))
        cursor = self.conn.execute(
            f"INSERT INTO engagements ({', '.join(columns)}) VALUES ({placeholders}) "
            f"ON CONFLICT(match_id, stable_key) DO UPDATE SET {update} RETURNING id",
            values,
        )
        return int(cursor.fetchone()[0])

    def _insert_samples(self, engagement_id: int, samples: Any) -> None:
        payload = gzip.compress(_json(samples).encode("utf-8"))
        self.conn.execute(
            "INSERT OR REPLACE INTO engagement_samples (engagement_id, samples_blob) "
            "VALUES (?, ?)",
            (engagement_id, sqlite3.Binary(payload)),
        )

    # -- query -------------------------------------------------------------

    def query_engagements(
        self,
        player: str | None,
        since: str | None = None,
        match_id: str | None = None,
        where: dict[str, Any] | None = None,
        include_unverified: bool = False,
        *,
        profile_id: str | None = None,
    ) -> list[dict[str, Any]]:
        """Return engagement rows with ``metrics`` parsed back out of JSON."""
        with self._lock:
            return self._query_engagements(player, since, match_id, where, include_unverified, profile_id)

    def _query_engagements(self, player, since, match_id, where, include_unverified, profile_id):

        column_filters: dict[str, Any] = {}
        metric_filters: dict[str, Any] = {}
        for key, value in (where or {}).items():
            if key in _ROW_COLUMNS:
                column_filters[key] = value
            else:
                metric_filters[key] = value

        clauses: list[str] = []
        params: list[Any] = []
        if profile_id:
            clauses.append("e.player_profile_id = ?")
            params.append(profile_id)
        elif player is not None:
            clauses.append("e.player = ?")
            params.append(player)
        if match_id is not None:
            clauses.append("e.match_id = ?")
            params.append(match_id)
        if since is not None:
            clauses.append("m.played_at >= ?")
            params.append(since)
        if not include_unverified:
            clauses.append("COALESCE(m.extractor_unverified, 0) = 0")
        for key, value in column_filters.items():
            clauses.append(f"e.{key} = ?")
            params.append(value)

        sql = "SELECT e.*, m.extractor_unverified, r.validated, r.validation_reasons FROM engagements e JOIN matches m ON m.match_id = e.match_id " \
              "LEFT JOIN rounds r ON r.match_id = e.match_id AND r.round_no = e.round_no"
        if not include_unverified:
            clauses.append("COALESCE(r.validated, 1) = 1")
        if clauses:
            sql += " WHERE " + " AND ".join(clauses)
        sql += " ORDER BY e.t_start, e.id"

        rows = self.conn.execute(sql, params).fetchall()
        result: list[dict[str, Any]] = []
        for row in rows:
            item = dict(row)
            try:
                item["metrics"] = json.loads(item.get("metrics_json") or "{}")
            except (TypeError, ValueError):
                item["metrics"] = {}
            if metric_filters and not _matches_metrics(
                item.get("metrics") or {}, metric_filters
            ):
                continue
            result.append(item)
        return result

    # -- samples -----------------------------------------------------------

    def get_samples(self, engagement_id: int) -> Any:
        """Return the decoded sample blob (dict/list) for one engagement."""
        with self._lock:
            return self._get_samples(engagement_id)

    def _get_samples(self, engagement_id: int) -> Any:

        row = self.conn.execute(
            "SELECT samples_blob FROM engagement_samples WHERE engagement_id = ?",
            (engagement_id,),
        ).fetchone()
        if row is None or row[0] is None:
            return None
        raw = bytes(row[0])
        return json.loads(gzip.decompress(raw).decode("utf-8"))

    # -- rebuild -----------------------------------------------------------

    def rebuild(
        self,
        metric_version: str,
        compute: Callable[[Any, dict[str, Any]], dict[str, Any]],
    ) -> int:
        """Recompute every engagement's metrics from its stored samples.

        ``compute(samples, engagement_row)`` returns the new metrics dict.  The
        engagement row is a plain dict (metrics parsed into ``metrics``) and the
        samples are the original dict/list.  Returns the number of rows updated.
        """
        with self._lock:
            return self._rebuild(metric_version, compute)

    def _rebuild(self, metric_version, compute) -> int:

        rows = self.conn.execute("SELECT * FROM engagements ORDER BY id").fetchall()
        updated = 0
        with self.conn:
            for row in rows:
                item = dict(row)
                try:
                    item["metrics"] = json.loads(item.pop("metrics_json") or "{}")
                except (TypeError, ValueError):
                    item["metrics"] = {}
                samples = self._get_samples(item["id"])
                metrics = compute(samples, item) or {}
                self.conn.execute(
                    "UPDATE engagements SET metrics_json = ?, metric_version = ? "
                    "WHERE id = ?",
                    (_json(metrics), metric_version, item["id"]),
                )
                updated += 1
        return updated


    # -- match catalogue (aim hub API) ------------------------------------

    @staticmethod
    def _match_row(row: sqlite3.Row) -> dict[str, Any]:
        item = dict(row)
        try:
            item["meta"] = json.loads(item.pop("meta_json", None) or "{}")
        except (TypeError, ValueError):
            item["meta"] = {}
        if not item.get("map"):
            from map3d import MAPS, slug_for_native

            slug = slug_for_native(item["meta"].get("rawMap"))
            if slug:
                item["map"] = slug
                item["map_name"] = MAPS[slug]["title"]
        return item

    def list_matches(self) -> list[dict[str, Any]]:
        """Every stored match (``meta`` parsed), oldest ``played_at`` first."""
        with self._lock:
            rows = self.conn.execute(
                "SELECT * FROM matches ORDER BY played_at IS NULL, played_at, match_id"
            ).fetchall()
            return [self._match_row(row) for row in rows]

    def get_match(self, match_id: str) -> dict[str, Any] | None:
        with self._lock:
            row = self.conn.execute(
                "SELECT * FROM matches WHERE match_id = ?", (match_id,)
            ).fetchone()
            return self._match_row(row) if row is not None else None

    def fingerprint(self, match_id: str) -> str | None:
        """The import fingerprint stored for a match (``None`` if absent)."""
        with self._lock:
            row = self.conn.execute(
                "SELECT fingerprint FROM matches WHERE match_id = ?", (match_id,)
            ).fetchone()
            return row[0] if row is not None else None

    def file_stamps(self, match_id: str) -> dict[str, tuple[int, int]] | None:
        """Per-file ``name -> (size, mtime_ns)`` stamps of a stored index.

        Returns ``None`` for a missing match or an index written before stamps
        were recorded, so callers treat it as not covering any scope.
        """
        with self._lock:
            row = self.conn.execute(
                "SELECT files_json FROM matches WHERE match_id = ?", (match_id,)
            ).fetchone()
        if row is None or not row[0]:
            return None
        try:
            items = json.loads(row[0])
        except (TypeError, ValueError):
            return None
        if not isinstance(items, list):
            return None
        stamps: dict[str, tuple[int, int]] = {}
        for item in items:
            if not isinstance(item, dict) or not isinstance(item.get("name"), str):
                return None
            size, mtime = item.get("size"), item.get("mtime_ns")
            if type(size) is not int or type(mtime) is not int:
                return None
            stamps[item["name"]] = (size, mtime)
        return stamps or None

    def round_players(self, match_id: str | None, player: str | None = None, *,
                      profile_id: str | None = None) -> list[dict[str, Any]]:
        with self._lock:
            sql = "SELECT * FROM round_players WHERE 1 = 1"
            params: list[Any] = []
            if match_id is not None:
                sql += " AND match_id = ?"
                params.append(match_id)
            if profile_id:
                sql += " AND profile_id = ?"
                params.append(profile_id)
            elif player is not None:
                sql += " AND player = ?"
                params.append(player)
            sql += " ORDER BY round_no, player"
            return [dict(row) for row in self.conn.execute(sql, params).fetchall()]

    def rounds(self, match_id: str) -> list[dict[str, Any]]:
        with self._lock:
            return [
                dict(row, validation_reasons=json.loads(row["validation_reasons"] or "[]"))
                for row in self.conn.execute(
                    "SELECT * FROM rounds WHERE match_id = ? ORDER BY round_no", (match_id,)
                ).fetchall()
            ]

    def players(self) -> list[dict[str, Any]]:
        """Distinct players with the number of stored matches they appear in.

        ``recorder_matches`` counts the matches they recorded.
        """
        with self._lock:
            rows = self.conn.execute("""
                SELECT rp.player, rp.profile_id, rp.match_id, m.recording_player, m.meta_json
                FROM round_players rp JOIN matches m ON m.match_id = rp.match_id
                ORDER BY m.played_at, rp.match_id, rp.round_no, rp.player
            """)
            groups = {}
            for name, profile, match, recorder, meta in rows:
                key = ("profile", profile) if profile else ("name", name)
                g = groups.setdefault(key, {"matches": set(), "recorders": set(), "aliases": set()})
                g["name"] = name
                g["profileId"] = profile
                g["matches"].add(match)
                g["aliases"].add(name)
                recorder_profile = json.loads(meta or "{}").get("recordingProfileId")
                if (profile == recorder_profile if recorder_profile else name == recorder):
                    g["recorders"].add(match)
            result = [{"name": g["name"], "profileId": g["profileId"],
                       "aliases": sorted(g["aliases"] - {g["name"]}),
                       "matches": len(g["matches"]), "recorder_matches": len(g["recorders"])}
                      for g in groups.values()]
            return sorted(result, key=lambda g: (-g["recorder_matches"], -g["matches"], g["name"]))

    def record_import_error(self, match_id: str, name: str, error: str) -> None:
        with self._lock, self.conn:
            self.conn.execute("INSERT OR REPLACE INTO import_errors VALUES (?, ?, ?)", (match_id, name, error))

    def last_errors(self) -> list[dict[str, Any]]:
        with self._lock:
            return [dict(row) for row in self.conn.execute(
                "SELECT match_id AS matchId, name, error FROM import_errors ORDER BY name, match_id")]

    def engagement_snapshot(self, engagement_id: int):
        """A single SQLite statement uses one snapshot even across connections."""
        if not 0 < engagement_id <= 2**63 - 1:
            return None
        with self._lock:
            found = self.conn.execute("""
                SELECT e.*, m.extractor_unverified, r.validated, r.validation_reasons,
                       s.samples_blob, m.map, m.map_name, m.meta_json
                FROM engagements e JOIN matches m ON m.match_id = e.match_id
                LEFT JOIN engagement_samples s ON s.engagement_id = e.id
                LEFT JOIN rounds r ON r.match_id = e.match_id AND r.round_no = e.round_no
                WHERE e.id = ?
            """, (engagement_id,)).fetchone()
        if found is None:
            return None
        row = dict(found)
        raw = row.pop("samples_blob")
        row["metrics"] = json.loads(row.get("metrics_json") or "{}")
        return row, json.loads(gzip.decompress(raw)) if raw is not None else {}, self._match_row(found)

    def get_engagement(self, engagement_id: int) -> dict[str, Any] | None:
        with self._lock:
            row = self.conn.execute(
                "SELECT * FROM engagements WHERE id = ?", (engagement_id,)
            ).fetchone()
            if row is None:
                return None
            item = dict(row)
            try:
                item["metrics"] = json.loads(item.get("metrics_json") or "{}")
            except (TypeError, ValueError):
                item["metrics"] = {}
            return item

    def delete_match(self, match_id: str) -> None:
        with self._lock, self.conn:
            ids = [r[0] for r in self.conn.execute(
                "SELECT id FROM engagements WHERE match_id = ?", (match_id,))]
            if ids:
                self.conn.execute(
                    f"DELETE FROM engagement_samples WHERE engagement_id IN ({','.join('?' * len(ids))})",
                    ids,
                )
            for table in ("engagements", "rounds", "round_players", "matches"):
                self.conn.execute(f"DELETE FROM {table} WHERE match_id = ?", (match_id,))

    def purge_metric_versions(self, keep_prefix: str) -> list[str]:
        """Delete every match that holds an engagement whose ``metric_version``
        does not start with ``keep_prefix`` (e.g. legacy prototype rows), plus
        matches with no ``fingerprint`` (not written by the importer).  Returns
        the deleted match ids."""
        with self._lock:
            stale = {
                r[0]
                for r in self.conn.execute(
                    "SELECT DISTINCT match_id FROM engagements "
                    "WHERE metric_version IS NULL OR metric_version NOT LIKE ?",
                    (keep_prefix + "%",),
                )
            }
            stale |= {
                r[0] for r in self.conn.execute(
                    "SELECT match_id FROM matches WHERE fingerprint IS NULL")
            }
            for match_id in sorted(stale):
                self.delete_match(match_id)
            return sorted(stale)


def _as_int_or_none(value: Any) -> int | None:
    if value is None:
        return None
    if isinstance(value, bool):
        return int(value)
    try:
        return int(value)
    except (TypeError, ValueError):
        return None


def _matches_metrics(metrics: dict[str, Any], filters: dict[str, Any]) -> bool:
    for key, expected in filters.items():
        if metrics.get(key) != expected:
            return False
    return True
