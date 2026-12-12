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


if __name__ == "__main__":
    unittest.main()
