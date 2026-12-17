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


def supports(field, build):
    return str(build) in VALIDATED[field]


def unsupported_fields(build):
    """Fields that stay empty because nobody has checked them on ``build``."""
    return sorted(field for field, builds in VALIDATED.items() if str(build) not in builds)
