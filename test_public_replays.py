"""Offline checks of the public corpus tools using synthetic inputs."""
import hashlib
from io import BytesIO
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch
import zipfile

from research import public_replays as public


class PublicReplayTests(unittest.TestCase):
    name = "Match-2026-09-13_14-22-08-20216-R01.rec"

    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        self.archive = self.root / "123.zip"

    def write_zip(self, *names):
        with zipfile.ZipFile(self.archive, "w") as out:
            for name in names:
                out.writestr(name, b"recording")

    def test_extracts_only_round_basenames_and_preserves_existing_files(self):
        self.write_zip("../../outer/" + self.name, "../readme.txt")
        path, = public.install_archive(self.archive, self.root / "library")
        self.assertEqual(path, self.root / "library" / self.name[:-8] / self.name)
        self.assertEqual(path.read_bytes(), b"recording")
        self.assertFalse((self.root / "readme.txt").exists())
        path.write_bytes(b"changed")
        with self.assertRaises(ValueError):
            public.install_archive(self.archive, self.root / "library")
        self.assertEqual(path.read_bytes(), b"changed")

    def test_rejects_name_collisions_and_invalid_rounds(self):
        for names in [("foo/" + self.name, "bar/" + self.name), ("bad.rec",), ("readme",)]:
            self.write_zip(*names)
            with self.assertRaises(ValueError):
                public.install_archive(self.archive, self.root / "library")

    def test_only_verified_downloads_are_kept_and_reused(self):
        item = dict(id="123", bytes=3, sha256=hashlib.sha256(b"abc").hexdigest(),
                    url="https://example.invalid/a.zip", kind="league")
        for content in (b"a", b"abcd", b"abc"):
            with patch.object(public.urllib.request, "urlopen", return_value=BytesIO(content)) as get:
                if content != b"abc":
                    with self.assertRaises(ValueError):
                        public.download(item, self.root)
                    self.assertFalse(self.archive.exists())
                else:
                    self.assertEqual(public.download(item, self.root), self.archive)
                    public.download(item, self.root)
                    get.assert_called_once()
        self.archive.write_bytes(b"bad")
        with self.assertRaises(ValueError):
            public.download(item, self.root)

    def test_digest_reads_across_a_chunk_boundary(self):
        data = b"a" * (1024 * 1024) + b"bc"
        path = self.root / "chunk.bin"
        path.write_bytes(data)
        self.assertEqual(public.digest(path), hashlib.sha256(data).hexdigest())

    def test_cases_keep_file_number_separate_from_header(self):
        raw = dict(roundNumber=12, roundsPerMatch=12, site="2\u5c42")
        record = dict(tracks={"one": [[1], [2.51]]}, gadgets=[{}],
                      events=[dict(type="kill", timestampSource="packet", killerPos=None),
                              dict(type="plant")])
        self.assertEqual(set(public.case_tags(raw, record, 1)),
                         {"under-ten-tracks", "round-offset", "overtime", "localized-site",
                          "missing-anchor", "track-gap", "plant", "untimed-plant", "gadget-candidate"})

    def test_catalog_and_regression_guards(self):
        items = json.loads(public.CATALOG.read_text(encoding="utf-8"))
        self.assertEqual(len(set(item["id"] for item in items)), len(items))
        for item in items:
            self.assertRegex(item["sha256"], r"^[a-f0-9]{64}$")
            self.assertTrue(item["url"].startswith("https://"))
        item = dict(id="1", kind="league", maps={"lair": 1}, build=123)
        row = dict(source="1", map="lair", build=123, status="positioned")
        self.assertFalse(list(public.regressions([item], [row])))
        for change in (dict(map="bank"), dict(build=456), dict(status="no-tracks")):
            self.assertTrue(list(public.regressions([item], [{**row, **change}])))
        self.assertTrue(list(public.regressions([item], [])))
