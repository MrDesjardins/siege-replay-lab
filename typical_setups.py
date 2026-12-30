"""Typical setups: where gadget records were seen, per map, in the saved replays.

``GET /api/setups`` pools the roster-linked gadget observations of the replay
library (``gadgetCandidates`` in the native payload, rules in
``research/native/gadget_evidence.py``) by map. The library walk is the one the
Patterns tab uses (``death_pattern_service``): one small record per match under
``<cache>/typical-setups``, real matches and rounds counted once across folders
and copies, unidentified and mixed folders left out, passing failures retried,
and nothing written once the app is closing.

Every number is a count of rounds in which a record was read, not of gadgets
used and not a recommended setup. Labels are tentative (``Claymore?``), a point
is the first position read for one roster-linked object, and a round that could
not be read is reported apart from a round with nothing seen.
"""

from __future__ import annotations

import math
from collections import defaultdict
from typing import Any, Mapping, Sequence

import death_patterns as dp
import map3d
import native_tracks
from death_pattern_service import DeathPatternService
from research.native import extract, gadget_evidence as ge

SCHEMA = "typical-setups/1"
ALGORITHM = f"typical-setups/2+markers{ge.MARKER_VERSION}"
SHEET = (1600, 900)
# Registrations good enough to draw a world position on a plan.
PLACEABLE = frozenset({"fitted", "approximate"})

READ = "read"
UNSUPPORTED_BUILD = "unsupportedBuild"
UNREADABLE = "unreadable"  # no usable clock, or records the reader does not recognise

# Said by the page and the docs, so it lives with the numbers.
LIMITS = [
    "A label names a roster-linked object layout, not a verified gadget kind.",
    "A point is the first position read for an object, at an estimated time. It does not show that the "
    "device stayed there, worked or was seen. For thrown items it may be the thrower's hand.",
    "Only the replays in your replay folder, both teams pooled. It is not what players should do.",
    "Only some layouts have a rule, so whole operators are missing and counts are lower bounds. A round "
    "with no point can have unused equipment, an unknown layout or a role conflict.",
    "Real matches are identified on the builds the header reader knows. Other recordings are listed as "
    "unidentified and counted nowhere, because copies of one round could not be told apart.",
]


def _finite(value: Any) -> bool:
    return isinstance(value, (int, float)) and not isinstance(value, bool) and math.isfinite(value)


# -- per round -------------------------------------------------------------


def side_lookup(raw: Mapping[str, Any]) -> dict[str, dict[str, str | None]]:
    """Side by normalised operator name, apart for parser labels and header roles.

    A marker's ``basis`` says which of the two its operator came from. A name on
    both sides has no side.
    """
    teams = raw.get("teams") or []
    found: dict[str, dict[str, set]] = {"parser": defaultdict(set), "role": defaultdict(set)}
    for player in raw.get("players") or []:
        index = player.get("teamIndex")
        role = (teams[index].get("role") or "") if isinstance(index, int) and 0 <= index < len(teams) else ""
        side = {"a": "attack", "d": "defense"}.get(role[:1].lower())
        for source, name in (("parser", (player.get("operator") or {}).get("name")),
                             ("role", player.get("roleName"))):
            if isinstance(name, str) and name.strip():
                found[source][ge.normalized(name)].add(side)
    return {source: {name: next(iter(sides)) if len(sides) == 1 else None for name, sides in names.items()}
            for source, names in found.items()}


def round_row(raw: Mapping[str, Any], native_round: Mapping[str, Any]) -> dict[str, Any]:
    """What one decoded round says about gadget records.

    ``breachObjects`` is written exactly when the build is supported and the
    clock and records were usable, which is also when ``gadgetCandidates`` can be
    read. Its absence therefore means "not read", never "nothing placed".
    """
    build = raw.get("codeVersion")
    candidates = native_round.get("gadgetCandidates") or []
    if "breachObjects" in native_round or candidates:
        state = READ
    else:
        state = UNSUPPORTED_BUILD if build not in ge.BUILDS else UNREADABLE
    sides = side_lookup(raw)
    points = []
    for item in candidates:
        label, operator = item.get("label"), item.get("operator")
        if not (isinstance(label, str) and isinstance(operator, str)
                and all(_finite(item.get(key)) for key in ("time", "x", "y", "z"))):
            continue
        source = "role" if item.get("basis") == ge.HEADER_ROLE else "parser"
        points.append({"label": label, "operator": operator,
                       "side": sides[source].get(ge.normalized(operator)),
                       # Decided on the time as read: rounding would move 44.96 s out of preparation.
                       "phase": "prep" if item["time"] < extract.PREP_SECONDS else "action",
                       "t": round(item["time"], 1), "x": round(item["x"], 2), "y": round(item["y"], 2),
                       "z": round(item["z"], 2),
                       **({"basis": item["basis"]} if item.get("basis") else {})})
    return {"number": native_round.get("number"), "build": str(build) if build is not None else None,
            "site": raw.get("site") or None, "state": state, "points": points}


# -- plan positions --------------------------------------------------------


def project(slug: str, points: Sequence[Mapping[str, Any]]) -> tuple[list[str], str | None, list[dict]]:
    """Floor and sheet pixel of each point from the current map registration.

    Done per request, so a map re-fit applies without analysing again. A point
    with no floor band, outside the sheet, or on an unregistered map keeps
    ``floor``, ``u`` and ``v`` null.
    """
    try:
        geometry = map3d.load_map(slug)
    except (OSError, ValueError):
        geometry = None
    status = ((geometry or {}).get("registration") or {}).get("status")
    if status not in PLACEABLE:
        geometry = status = None
    floors = [f["name"] for f in (geometry or {}).get("floors", []) if f.get("zBand")]
    out = []
    for point in points:
        floor = map3d.floor_for_z(geometry, point["z"]) if geometry else None
        name = u = v = None
        if floor:
            try:
                matrix = map3d.floor_matrix(geometry, floor)
                pu, pv = map3d.world_to_pixel(matrix, point["x"], point["y"])
            except (KeyError, TypeError, ValueError, ZeroDivisionError):
                pu = pv = None
            if pu is not None and 0 <= pu <= SHEET[0] and 0 <= pv <= SHEET[1]:
                name, u, v = floor["name"], round(pu, 1), round(pv, 1)
        out.append({**point, "floor": name, "u": u, "v": v})
    return floors, status, out


class TypicalSetupsService(DeathPatternService):
    """The Patterns library walk, keeping each round's gadget records instead of deaths."""

    algorithm = ALGORITHM
    folder = "typical-setups"
    thread_name = "typical-setups"
    subject = "typical setups"

    def geometry_stamp(self, slug: str | None) -> str:
        return "unprojected"  # records hold world positions; a re-fit changes nothing stored

    def _round_slug(self, raw: Mapping[str, Any]) -> str | None:
        """The map of one round's own header, so no other file in the folder can place it."""
        label = native_tracks._map_label([raw])
        return self.library._coaching_map_slug(
            {"match": {"map": label, "map_guess": native_tracks._map_guess([raw])}})

    def _extract(self, payload: dict, items, keys, raws) -> dict:
        rounds = payload.get("rounds") or []
        if len(rounds) != len(items):
            raise self.ApiError(500, "the native payload and replay files disagree on the round count")
        rows = [self._row(item, key, raw, native_round)
                for item, key, raw, native_round in zip(items, keys, raws, rounds, strict=True)]
        # Sources are the rounds that were read, so an unread copy never stands for its round in coverage.
        sources = [{"file": row["file"], "revision": self.revision_of(item), "round": row["number"],
                    "realMatch": row["realMatch"], "realRound": row["realRound"]}
                   for item, row in zip(items, rows, strict=True) if row["state"] == READ]
        return {"map": {"slug": None}, "rounds": rows, "_sources": sources}

    def _row(self, item, identity: Mapping, raw: Mapping, native_round: Mapping) -> dict:
        return {"file": item.name, "realMatch": identity.get("realMatch"), "realRound": identity.get("realRound"),
                "slug": self._round_slug(raw), **round_row(raw, native_round)}

    def _usable(self, record: dict, file_name: str) -> bool:
        return any(row["file"] == file_name and row["state"] == READ for row in (record or {}).get("rounds") or [])

    def _unread_record(self, item, identity: Mapping, raw: Mapping) -> dict:
        number = raw.get("roundNumber")
        row = self._row(item, identity, raw, {"number": number + 1 if isinstance(number, int) else None})
        return {"map": {"slug": None}, "rounds": [row], "_sources": []}

    @staticmethod
    def _merge(records: Sequence[dict]) -> dict | None:
        if not records:
            return None
        return {"map": {"slug": None},
                "rounds": [row for record in records for row in record["rounds"]],
                "_sources": [source for record in records for source in record.get("_sources") or []]}

    # -- results -----------------------------------------------------------

    @staticmethod
    def _best(entries: Sequence[dict]) -> dict[str, tuple[str, dict]]:
        """The (match, row) counted for each identified real round: a read copy first."""
        chosen: dict[str, tuple[tuple, str, dict]] = {}
        for entry in entries:
            for row in entry["record"].get("rounds") or []:
                if row.get("realMatch") is None:
                    continue  # it may be a copy of another round, so it is listed and not counted
                rank = (row["state"] != READ, entry.get("playedAt") or "", entry["matchId"], row["file"])
                if row["realRound"] not in chosen or rank < chosen[row["realRound"]][0]:
                    chosen[row["realRound"]] = (rank, entry["matchId"], row)
        return {key: (match_id, row) for key, (_, match_id, row) in chosen.items()}

    @staticmethod
    def _copies(record: Mapping) -> Sequence[Mapping]:
        return record.get("rounds") or []

    def _canonical_sources(self, entries: Sequence[dict]) -> dict[str, tuple[str, str]]:
        return {key: (match_id, row["file"]) for key, (match_id, row) in self._best(entries).items()}

    def _collect(self) -> dict:
        """One row per real round, from a copy that was read if any was."""
        snapshot = self._inventory_for_results()
        entries, excluded_files, folder_records = self._stored(snapshot)
        coverage = self._coverage(snapshot, entries, folder_records)
        chosen = self._best(entries)
        rows = [chosen[key][1] for key in sorted(chosen)]
        return {"rows": rows, "coverage": coverage, "excludedFiles": excluded_files}

    @staticmethod
    def _counts(rows: Sequence[Mapping[str, Any]]) -> dict[str, int]:
        states = [row["state"] for row in rows]
        return {"rounds": len(rows), "readRounds": states.count(READ),
                "unsupportedBuild": states.count(UNSUPPORTED_BUILD), "unreadable": states.count(UNREADABLE),
                "matches": len({row["realMatch"] for row in rows if row["state"] == READ})}

    def overview(self) -> dict:
        found = self._collect()
        rows, coverage = found["rows"], found["coverage"]
        by_map: dict[str, list] = defaultdict(list)
        for row in rows:
            if row["slug"] in map3d.MAPS:
                by_map[row["slug"]].append(row)
        maps = []
        for slug, mine in by_map.items():
            points = [point for row in mine for point in row["points"]]
            maps.append({"slug": slug, "title": map3d.MAPS[slug]["title"], **self._counts(mine),
                         "points": len(points),
                         "placements": sum(point["label"] in dp.PLACEMENT_LABELS for point in points)})
        maps.sort(key=lambda item: (-item["placements"], -item["readRounds"], item["title"]))
        return {
            "schema": SCHEMA, "job": self.status(), "limits": LIMITS, "maps": maps,
            "matches": {"total": coverage["total"], "analysed": coverage["analysed"],
                        "pending": coverage["pending"], "excluded": coverage["excludedMatches"]},
            "rounds": {**self._counts(rows), "unmapped": sum(row["slug"] not in map3d.MAPS for row in rows)},
            "unidentified": coverage["unidentified"],
            "excludedFiles": found["excludedFiles"],
        }

    def map_view(self, slug: str) -> dict | None:
        """One map's rounds and points, or ``None`` when no counted round is on it."""
        rows = [row for row in self._collect()["rows"] if row["slug"] == slug]
        if not rows or slug not in map3d.MAPS:
            return None
        match_index: dict[str, int] = {}
        points = []
        sites: dict[str, int] = defaultdict(int)
        builds: dict[str, dict[str, int]] = {}
        for index, row in enumerate(rows):
            build = builds.setdefault(str(row["build"]), {"rounds": 0, "readRounds": 0, "points": 0})
            build["rounds"] += 1
            if row["state"] != READ:
                continue
            build["readRounds"] += 1
            build["points"] += len(row["points"])
            if row["site"]:
                sites[row["site"]] += 1
            # Response-local numbers: the private match key never leaves the server.
            match = match_index.setdefault(row["realMatch"], len(match_index))
            points.extend({**point, "round": index, "match": match, "site": row["site"]}
                          for point in row["points"])
        floors, registration, points = project(slug, points)
        return {"schema": SCHEMA, "slug": slug, "title": map3d.MAPS[slug]["title"], "limits": LIMITS,
                **self._counts(rows), "sites": dict(sorted(sites.items())), "builds": dict(sorted(builds.items())),
                "registration": registration, "floors": floors, "sheet": list(SHEET), "points": points}
