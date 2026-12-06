"""Tests for the SQLite aim store (WP4.1), all on synthetic engagements."""

from __future__ import annotations

import tempfile
import unittest
from pathlib import Path

from aim_store import ENGAGEMENT_COLUMNS, SCHEMA_VERSION, AimStore


def make_match(match_id: str = "m1", played_at: str = "2026-12-01T10:00:00+00:00", unverified: bool = False) -> dict:
    return {
        "match_id": match_id,
        "played_at": played_at,
        "map": "Bank",
        "game_version": "Y11S4",
        "recording_player": "Alice",
        "extractor_unverified": unverified,
    }


def make_rounds(match_id: str = "m1") -> list[dict]:
    return [
        {"match_id": match_id, "round_no": 1, "side_of_player": "Attack", "site": "A", "won": True},
        {"match_id": match_id, "round_no": 2, "side_of_player": "Defense", "site": "B", "won": False},
    ]


def make_engagement(
    round_no: int = 1,
    player: str = "Alice",
    outcome: str = "A_killed_B",
    metrics: dict | None = None,
    samples=None,
    **overrides,
) -> dict:
    engagement = {
        "player": player,
        "enemy": "Bob",
        "round_no": round_no,
        "t_start": float(round_no * 10),
        "t_end": float(round_no * 10 + 3),
        "outcome": outcome,
        "confidence": "kill_anchored",
        "role": "peeker",
        "distance_m": 8.5,
        "elevation_rel": "same",
        "player_op": "Ash",
        "enemy_op": "Mute",
        "player_weapon": None,
        "enemy_weapon": None,
        "player_stance": None,
        "enemy_stance": None,
        "phase": "action",
        "headshot": False,
        "extractor_version": "native-1",
        "metric_version": "tierA-1",
        "metrics": {"time_to_align_ms": 300, "horizontal_error_head": 0.2}
        if metrics is None
        else metrics,
        "samples": {"t": [0.0, 1.0], "yaw": [10.0, 12.0]}
        if samples is None
        else samples,
    }
    engagement.update(overrides)
    return engagement


def open_store(tmp_path) -> AimStore:
    return AimStore(tmp_path / "aim.sqlite")


def test_schema_and_version(tmp_path):
    store = open_store(tmp_path)
    try:
        tables = {
            row[0]
            for row in store.conn.execute(
                "SELECT name FROM sqlite_master WHERE type = 'table'"
            )
        }
        assert {
            "matches",
            "rounds",
            "engagements",
            "engagement_samples",
            "schema_version",
        } <= tables
        assert store.schema_version == SCHEMA_VERSION
        assert SCHEMA_VERSION == 1
        assert "id" in ENGAGEMENT_COLUMNS and "metric_version" in ENGAGEMENT_COLUMNS
    finally:
        store.close()


def test_import_and_query_round_trip(tmp_path):
    store = open_store(tmp_path)
    try:
        metrics_one = {"time_to_align_ms": 300, "horizontal_error_head": 0.2}
        metrics_two = {"time_to_align_ms": None, "horizontal_error_head": -0.4}
        store.import_match(
            make_match(),
            make_rounds(),
            [
                make_engagement(round_no=1, metrics=metrics_one),
                make_engagement(round_no=2, outcome="B_killed_A", metrics=metrics_two),
            ],
        )

        rows = store.query_engagements("Alice")
        assert len(rows) == 2
        first, second = rows
        assert first["metrics"] == metrics_one
        assert second["metrics"] == metrics_two
        assert first["match_id"] == "m1"
        assert first["player"] == "Alice"
        assert store.get_samples(first["id"]) == {"t": [0.0, 1.0], "yaw": [10.0, 12.0]}

        rounds = store.conn.execute("SELECT COUNT(*) FROM rounds").fetchone()[0]
        assert rounds == 2
    finally:
        store.close()


def test_samples_round_trip_for_lists_and_nested_values(tmp_path):
    store = open_store(tmp_path)
    try:
        samples = {
            "samples": [
                {"t": 0.0, "yaw": 1.5, "pitch": None},
                {"t": 0.033, "yaw": 2.5, "pitch": -0.1},
            ],
            "meta": {"rate_hz": 27},
        }
        store.import_match(
            make_match(),
            make_rounds(),
            [make_engagement(samples=samples)],
        )
        row = store.query_engagements("Alice")[0]
        assert store.get_samples(row["id"]) == samples
        assert store.get_samples(9999) is None
    finally:
        store.close()


def test_reimport_is_idempotent_and_replaces_rows(tmp_path):
    store = open_store(tmp_path)
    try:
        store.import_match(
            make_match(),
            make_rounds(),
            [make_engagement(round_no=1), make_engagement(round_no=2)],
        )
        assert len(store.query_engagements("Alice")) == 2

        new_metrics = {"time_to_align_ms": 999}
        new_samples = {"t": [5.0], "yaw": [0.0]}
        store.import_match(
            make_match(),
            make_rounds(),
            [
                make_engagement(round_no=1, metrics=new_metrics, samples=new_samples),
                make_engagement(round_no=2),
            ],
        )

        rows = store.query_engagements("Alice")
        assert len(rows) == 2
        assert rows[0]["metrics"] == new_metrics
        assert store.get_samples(rows[0]["id"]) == new_samples

        # No orphaned samples from the first import.
        engagement_count = store.conn.execute(
            "SELECT COUNT(*) FROM engagements"
        ).fetchone()[0]
        sample_count = store.conn.execute(
            "SELECT COUNT(*) FROM engagement_samples"
        ).fetchone()[0]
        assert engagement_count == 2
        assert sample_count == 2
    finally:
        store.close()


def test_reimport_with_explicit_ids_replaces_cleanly(tmp_path):
    store = open_store(tmp_path)
    try:
        store.import_match(
            make_match(),
            make_rounds(),
            [make_engagement(round_no=1, id=100, metrics={"time_to_align_ms": 100})],
        )
        store.import_match(
            make_match(),
            make_rounds(),
            [make_engagement(round_no=1, id=100, metrics={"time_to_align_ms": 200})],
        )
        rows = store.query_engagements("Alice")
        assert len(rows) == 1
        assert rows[0]["id"] == 100
        assert rows[0]["metrics"] == {"time_to_align_ms": 200}
    finally:
        store.close()


def test_query_filters(tmp_path):
    store = open_store(tmp_path)
    try:
        store.import_match(
            make_match("m1", "2026-12-01T10:00:00+00:00"),
            make_rounds("m1"),
            [
                make_engagement(
                    round_no=1,
                    metrics={"distance_band": "0-5", "time_to_align_ms": 300},
                    role="peeker",
                ),
                make_engagement(
                    round_no=2,
                    outcome="B_killed_A",
                    metrics={"distance_band": "20-40", "time_to_align_ms": 900},
                    role="holder",
                ),
            ],
        )
        store.import_match(
            make_match("m2", "2026-12-05T10:00:00+00:00"),
            make_rounds("m2"),
            [make_engagement(round_no=1, player="Alice", metrics={"distance_band": "0-5"})],
        )

        assert len(store.query_engagements("Alice")) == 3
        assert len(store.query_engagements("Alice", match_id="m1")) == 2
        assert len(store.query_engagements("Alice", since="2026-12-03")) == 1
        assert len(store.query_engagements("Alice", where={"outcome": "A_killed_B"})) == 2
        assert len(store.query_engagements("Alice", where={"role": "holder"})) == 1
        # Unknown keys filter on parsed metrics rather than raising.
        band = store.query_engagements("Alice", where={"distance_band": "0-5"})
        assert len(band) == 2
        combined = store.query_engagements(
            "Alice", match_id="m1", where={"outcome": "A_killed_B"}
        )
        assert len(combined) == 1
        assert store.query_engagements("Nobody") == []
    finally:
        store.close()


def test_unverified_matches_are_excluded_unless_requested(tmp_path):
    store = open_store(tmp_path)
    try:
        store.import_match(
            make_match("good", "2026-12-01T10:00:00+00:00"),
            make_rounds("good"),
            [make_engagement(round_no=1)],
        )
        store.import_match(
            make_match("bad", "2026-12-02T10:00:00+00:00", unverified=True),
            make_rounds("bad"),
            [make_engagement(round_no=1)],
        )

        default = store.query_engagements("Alice")
        assert [row["match_id"] for row in default] == ["good"]

        everything = store.query_engagements("Alice", include_unverified=True)
        assert {row["match_id"] for row in everything} == {"good", "bad"}

        flagged = store.query_engagements("Alice", include_unverified=True, match_id="bad")
        assert len(flagged) == 1
    finally:
        store.close()


def test_rebuild_recomputes_metrics_from_samples(tmp_path):
    store = open_store(tmp_path)
    try:
        store.import_match(
            make_match(),
            make_rounds(),
            [
                make_engagement(
                    round_no=1,
                    metrics={"time_to_align_ms": 300},
                    samples={"t": [0.0, 0.1, 0.2]},
                ),
                make_engagement(
                    round_no=2,
                    outcome="B_killed_A",
                    metrics={"time_to_align_ms": 700},
                    samples={"t": [0.0]},
                ),
            ],
        )

        seen = []

        def compute(samples, engagement_row):
            seen.append(engagement_row["id"])
            assert samples is not None
            assert "match_id" in engagement_row
            return {
                "sample_count": len(samples["t"]),
                "previous": engagement_row["metrics"].get("time_to_align_ms"),
            }

        updated = store.rebuild("tierA-2", compute)
        assert updated == 2
        assert len(seen) == 2

        rows = store.query_engagements("Alice")
        assert [row["metric_version"] for row in rows] == ["tierA-2", "tierA-2"]
        assert rows[0]["metrics"] == {"sample_count": 3, "previous": 300}
        assert rows[1]["metrics"] == {"sample_count": 1, "previous": 700}
    finally:
        store.close()


def test_empty_import_and_reopen(tmp_path):
    path = tmp_path / "aim.sqlite"
    store = AimStore(path)
    store.import_match(make_match(), [], [])
    assert store.query_engagements("Alice") == []
    store.close()

    reopened = AimStore(path)
    try:
        assert reopened.schema_version == SCHEMA_VERSION
        assert reopened.query_engagements("Alice") == []
    finally:
        reopened.close()


def test_import_requires_match_id(tmp_path):
    store = open_store(tmp_path)
    try:
        with unittest.TestCase().assertRaises(ValueError):
            store.import_match({"map": "Bank"}, [], [])
    finally:
        store.close()


def load_tests(loader, tests, pattern):
    def with_temp_dir(case):
        def run():
            with tempfile.TemporaryDirectory() as temp:
                case(Path(temp))
        run.__name__ = case.__name__
        return run

    return unittest.TestSuite(unittest.FunctionTestCase(with_temp_dir(case))
                              for name, case in globals().items() if name.startswith("test_"))


def test_stable_keys_refresh_samples_and_retire_replaced_ids(tmp_path):
    with open_store(tmp_path) as store:
        match = make_match()
        kept = make_engagement(stable_key="keep", samples={"revision": 1})
        removed = make_engagement(stable_key="remove", round_no=2)
        store.import_match(match, make_rounds(), [kept, removed])
        first, second = store.query_engagements("Alice")
        match["map"] = "Coastline"
        kept["samples"] = {"revision": 2}
        kept["metrics"] = {"revision": 2}
        with open_store(tmp_path) as reader:
            store.import_match(match, make_rounds(), [dict(removed, stable_key="replacement"), kept])
            row, samples, record = reader.engagement_snapshot(first["id"])
            assert row["metrics"] == samples == {"revision": 2}
            assert record["map"] == "Coastline"
            assert reader.engagement_snapshot(second["id"]) is None
            assert reader.get_samples(second["id"]) is None
