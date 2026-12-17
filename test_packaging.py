"""Tests for the release version stamping helper."""

import importlib.util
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


class PythonSupportTest(unittest.TestCase):
    """Python 3.10 stays supported only while these guards hold (2026-12-17)."""

    # Stdlib names that need Python 3.11+.
    NEWER_THAN_310 = ("hashlib.file_digest", "tomllib", "datetime.UTC", "StrEnum",
                      "typing.Self", "ExceptionGroup", "asyncio.TaskGroup",
                      "itertools.batched")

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
        import ast
        skip = {"out", "node_modules", ".git", "dist", "__pycache__"}
        for path in sorted(REPO.rglob("*.py")):
            relative = path.relative_to(REPO)
            if skip & set(relative.parts):
                continue
            text = path.read_text(encoding="utf-8")
            with self.subTest(path=str(relative)):
                ast.parse(text, feature_version=(3, 10))
                if relative.name == "test_packaging.py":
                    continue
                for needle in self.NEWER_THAN_310:
                    if needle in text:
                        self.fail(f"{relative} uses {needle} (Python 3.11+)")


if __name__ == "__main__":
    unittest.main()
