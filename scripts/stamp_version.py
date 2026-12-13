#!/usr/bin/env python3
"""Stamp ``version.py`` with a release version.

The release build calls this before packaging.  The stamped value is never
committed: ``scripts/build-release.ps1`` restores ``version.py`` afterwards and
the tag remains the only version source.

Usage::

    python scripts/stamp_version.py 0.2.0
    python scripts/stamp_version.py v0.2.0-rc.1
"""

from __future__ import annotations

import re
import sys
from pathlib import Path

_SEMVER = re.compile(
    r"^v?(?P<version>"
    r"(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)"
    r"(?:-[0-9A-Za-z.-]+)?"
    r"(?:\+[0-9A-Za-z.-]+)?"
    r")$"
)

_TEMPLATE = '''"""Application version.  The release build stamps this before packaging."""

__version__ = {version!r}
'''


def normalize_version(value: str) -> str:
    """Return the bare semver for ``value``; raise ``ValueError`` when invalid."""
    match = _SEMVER.match(value.strip())
    if match is None:
        raise ValueError(
            f"not a semver version (expected X.Y.Z or vX.Y.Z[-prerelease]): {value!r}"
        )
    return match.group("version")


def render_version_file(version: str) -> str:
    return _TEMPLATE.format(version=normalize_version(version))


def write_version_file(path: Path, version: str) -> str:
    target = Path(path)
    stamped = normalize_version(version)
    target.write_text(render_version_file(stamped), encoding="utf-8")
    return stamped


def main(argv: list[str] | None = None) -> int:
    args = list(sys.argv[1:] if argv is None else argv)
    if len(args) != 1:
        print("usage: python scripts/stamp_version.py <version>", file=sys.stderr)
        return 2
    try:
        stamped = normalize_version(args[0])
    except ValueError as exc:
        print(str(exc), file=sys.stderr)
        return 2
    target = Path(__file__).resolve().parents[1] / "version.py"
    write_version_file(target, stamped)
    print(stamped)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
