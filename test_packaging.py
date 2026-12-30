"""Tests for the release version stamping helper."""

import ast
import importlib.util
import subprocess
import tempfile
import unittest
from pathlib import Path

REPO = Path(__file__).resolve().parent
_SPEC = importlib.util.spec_from_file_location(
    "stamp_version", REPO / "scripts" / "stamp_version.py"
)
stamp_version = importlib.util.module_from_spec(_SPEC)
_SPEC.loader.exec_module(stamp_version)


class NormalizeVersionTest(unittest.TestCase):
    def test_accepts_a_bare_version(self):
        self.assertEqual(stamp_version.normalize_version("0.2.0"), "0.2.0")

    def test_strips_one_leading_v(self):
        self.assertEqual(stamp_version.normalize_version("v1.10.3"), "1.10.3")
        self.assertEqual(stamp_version.normalize_version(" v2.0.0-rc.1 "), "2.0.0-rc.1")

    def test_rejects_non_semver(self):
        for value in ("", "latest", "0.2", "v", "1.2.3.4", "V1.2.3", "01.2.3", "-1.2.3"):
            with self.subTest(value=value), self.assertRaises(ValueError):
                stamp_version.normalize_version(value)


class WriteVersionFileTest(unittest.TestCase):
    def test_writes_an_importable_version_module(self):
        with tempfile.TemporaryDirectory() as tmp:
            target = Path(tmp) / "version.py"
            stamped = stamp_version.write_version_file(target, "v0.2.0")
            self.assertEqual(stamped, "0.2.0")
            namespace = {}
            exec(target.read_text(encoding="utf-8"), namespace)
            self.assertEqual(namespace["__version__"], "0.2.0")

    def test_main_rejects_a_bad_version(self):
        self.assertEqual(stamp_version.main(["not-a-version"]), 2)
        self.assertEqual(stamp_version.main([]), 2)

    def test_repository_version_is_not_stamped_by_the_tests(self):
        original = (REPO / "version.py").read_text(encoding="utf-8")
        self.assertIn('__version__ = "0.0.0-dev"', original)


FORBIDDEN_PY_311_MODULES = {"tomllib"}
FORBIDDEN_PY_311_ATTRS = {
    "hashlib.file_digest", "datetime.UTC", "typing.Self", "typing.Never",
    "asyncio.TaskGroup", "asyncio.timeout", "itertools.batched", "math.cbrt",
    "enum.StrEnum",
}
FORBIDDEN_PY_311_NAMES = {"ExceptionGroup", "BaseExceptionGroup"}
GENERATED_DIRS = {".git", "out", "node_modules", "dist", "build", "venv", ".venv",
                  "__pycache__", ".pytest_cache", ".mypy_cache"}


def source_python_files(repo):
    """Tracked Python source, or a skipped-directory walk when git is unavailable."""
    try:
        listed = subprocess.run(["git", "-C", str(repo), "ls-files", "-z", "--", "*.py"],
                                capture_output=True, check=True)
    except (OSError, subprocess.SubprocessError):
        listed = None
    if listed is not None:
        names = [name for name in listed.stdout.decode("utf-8", "replace").split("\0") if name]
        if names:
            return [repo / name for name in names]
    return [path for path in sorted(repo.rglob("*.py"))
            if not (GENERATED_DIRS & set(path.relative_to(repo).parts))]


def newer_python_uses(tree):
    """``(line, name)`` for Python 3.11+ standard-library APIs in an AST."""
    aliases = {}
    found = set()
    for node in ast.walk(tree):
        if isinstance(node, ast.Import):
            for alias in node.names:
                root = alias.name.split(".")[0]
                if alias.name in FORBIDDEN_PY_311_MODULES or root in FORBIDDEN_PY_311_MODULES:
                    found.add((node.lineno, alias.name))
                aliases[alias.asname or root] = root
    for node in ast.walk(tree):
        if isinstance(node, ast.ImportFrom):
            module = node.module or ""
            if module.split(".")[0] in FORBIDDEN_PY_311_MODULES:
                found.add((node.lineno, module))
            for alias in node.names:
                full = f"{module}.{alias.name}" if module else alias.name
                if full in FORBIDDEN_PY_311_ATTRS or alias.name in FORBIDDEN_PY_311_NAMES:
                    found.add((node.lineno, full))
        elif isinstance(node, ast.Attribute):
            parts = []
            current = node
            while isinstance(current, ast.Attribute):
                parts.append(current.attr)
                current = current.value
            if isinstance(current, ast.Name):
                parts.append(current.id)
                parts.reverse()
                root = aliases.get(parts[0], parts[0])
                full = ".".join([root, *parts[1:]])
                if full in FORBIDDEN_PY_311_ATTRS:
                    found.add((node.lineno, full))
        elif isinstance(node, ast.Name) and node.id in FORBIDDEN_PY_311_NAMES:
            found.add((node.lineno, node.id))
    return sorted(found)


class BundledDataTest(unittest.TestCase):
    def test_the_bundle_ships_the_printed_room_names(self):
        import death_patterns
        self.assertTrue(death_patterns.ROOM_LABELS_PATH.is_file())
        spec = (REPO / "packaging" / "siege-replay-lab.spec").read_text(encoding="utf-8")
        self.assertIn('"research" / "map3d" / "rooms" / "room_labels.json"', spec)


class PythonSupportTest(unittest.TestCase):
    """Python 3.10 stays supported only while these guards hold (2026-12-17)."""

    def _requirements(self):
        rows = {}
        for line in (REPO / "requirements.txt").read_text(encoding="utf-8").splitlines():
            line = line.split("#", 1)[0].strip()
            if not line:
                continue
            spec, _, marker = line.partition(";")
            name, _, version = spec.partition("==")
            self.assertTrue(version.strip(), f"unpinned requirement: {line}")
            rows.setdefault(name.strip().lower(), []).append((version.strip(), marker.strip()))
        return rows

    def test_every_runtime_pin_has_a_python_310_branch_when_it_needs_one(self):
        # A package that is pinned per Python version needs exactly one pin for
        # 3.10 and one for 3.11+, so no interpreter falls through.
        for name, pins in self._requirements().items():
            if len(pins) == 1 and not pins[0][1]:
                continue
            markers = sorted(marker for _, marker in pins)
            self.assertEqual(markers, ['python_version < "3.11"', 'python_version >= "3.11"'], name)

    def test_source_parses_as_python_310_and_avoids_newer_standard_library(self):
        for path in source_python_files(REPO):
            relative = path.relative_to(REPO)
            text = path.read_text(encoding="utf-8-sig")
            with self.subTest(path=str(relative)):
                tree = ast.parse(text, feature_version=(3, 10))
                if relative.name == "test_packaging.py":
                    continue
                for line, name in newer_python_uses(tree):
                    self.fail(f"{relative}:{line} uses {name} (Python 3.11+)")

    def test_guard_detects_import_forms_and_aliases(self):
        snippets = [
            "from datetime import UTC\n",
            "from hashlib import file_digest\n",
            "from typing import Self\n",
            "from enum import StrEnum\n",
            "from asyncio import TaskGroup, timeout\n",
            "from itertools import batched\n",
            "from math import cbrt\n",
            "import tomllib\n",
            "import tomllib as toml\n",
            "from tomllib import loads\n",
            "from builtins import ExceptionGroup\n",
            "try:\n    pass\nexcept ExceptionGroup:\n    pass\n",
            "import datetime as dt\ndt.UTC\n",
            "import hashlib as h\nh.file_digest\n",
            "import asyncio\nasyncio.timeout\n",
            "import math\nmath.cbrt\n",
        ]
        for source in snippets:
            with self.subTest(source=source):
                self.assertTrue(newer_python_uses(ast.parse(source)))
        safe = ("from datetime import datetime, timezone\n",
                "from typing import Any, Mapping\n",
                "def file_digest(path):\n    return path\n",
                "import math\nmath.sqrt(4)\n")
        for source in safe:
            with self.subTest(source=source):
                self.assertEqual(newer_python_uses(ast.parse(source)), [])

    def test_source_scope_skips_generated_environment(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            (root / "pkg").mkdir()
            (root / "pkg" / "mod.py").write_text("x = 1\n", encoding="utf-8")
            for relative in ("build/venv/site.py", ".venv/lib/site.py", "out/cache.py",
                             "node_modules/pkg/site.py", "__pycache__/mod.py"):
                path = root / relative
                path.parent.mkdir(parents=True, exist_ok=True)
                path.write_text("from datetime import UTC\n", encoding="utf-8")
            self.assertEqual(source_python_files(root), [root / "pkg" / "mod.py"])
        tracked = source_python_files(REPO)
        self.assertIn(REPO / "native_tracks.py", tracked)
        self.assertFalse(any(GENERATED_DIRS & set(path.relative_to(REPO).parts) for path in tracked))


if __name__ == "__main__":
    unittest.main()
