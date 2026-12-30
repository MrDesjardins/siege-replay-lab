"""Game builds each gated decoder has been checked on.

A build joins a field's list only after ``python -m research.native.build_check``
shows the same signal on it as on an accepted build. Any other build leaves the
field empty. See docs/research/GAME_BUILDS.md.
"""

VALIDATED = {
    "ammo": frozenset({"10050079", "10079330"}),
    "health": frozenset({"10050079", "10079330"}),
    "pitch": frozenset({"10050079", "10079330"}),
    # 10079330: only 6 prone samples in 35 rounds, too few to confirm the layout.
    "stance": frozenset({"10050079"}),
}


# Header, candidate clock and candidate scoreboard readers, gated one by one.
# Kept apart from VALIDATED: these never feed Match Review's missing-field note.
# research/probe_build_readers.py holds the checks; see docs/research/GAME_BUILDS.md.
_BOTH = frozenset({"10050079", "10079330"})
_OLD = frozenset({"10050079"})
READERS = {
    "header": _BOTH, "clock": _BOTH, "kills": _BOTH, "deaths": _BOTH, "fourth": _BOTH,
    # 10079330: the parser reports 0 for every player's score and assists, lists no
    # gmSettings and outputs no matchResult or maxPlayersPerTeam, so there is
    # nothing independent to compare these values with.
    "assists": _OLD, "score": _OLD, "gmSettings": _OLD, "matchResult": _OLD,
    "maxPlayersPerTeam": _OLD,
}
# A build listed here builds a candidate clock only for these header match types.
# 10079330 has no saved Custom round, whose countdown differs; 13 never calibrates.
CLOCK_MATCH_TYPES = {"10079330": frozenset({1, 2, 7, 22})}
# A build listed here reads scoreboard counters only for these header match types.
# On 10079330 type 13 disagrees with the kill feed (19 of 20 rows) and no Custom
# round is saved.
SCOREBOARD_MATCH_TYPES = {"10079330": frozenset({1, 2, 7, 22})}
# Match types whose candidate round elapsed was checked, per build (TICK_CLOCK.md).
ROUND_ELAPSED_MATCH_TYPES = {"10050079": frozenset({1, 2, 7, 22}), "10079330": frozenset({1, 2, 7, 22})}


def reads(reader, build):
    return str(build) in READERS[reader]


def supports(field, build):
    return str(build) in VALIDATED[field]


def unsupported_fields(build):
    """Fields that stay empty because nobody has checked them on ``build``."""
    return sorted(field for field, builds in VALIDATED.items() if str(build) not in builds)
