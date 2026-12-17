"""Clip handoff: save exported reels, copy them as files, reveal them in Explorer."""

from __future__ import annotations

import tempfile
import unittest
from pathlib import Path

import clip_share
from test_server import ServerTestBase


class ClipShareUnitTest(unittest.TestCase):
    def setUp(self):
        self._tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self._tmp.cleanup)
        self.folder = Path(self._tmp.name) / "clips"
        self.copied: list[Path] = []
        self.revealed: list[Path] = []
        self.share = clip_share.ClipShare(
            self.folder,
            copy=lambda path: self.copied.append(path) is None,
            reveal=lambda path: self.revealed.append(path) is None,
        )

    def test_stem_is_a_safe_slug(self):
        self.assertEqual(clip_share.clip_stem("Siege Chalet R1 / team recap"), "siege-chalet-r1-team-recap")
        self.assertEqual(clip_share.clip_stem("..\\..\\Windows\\evil"), "windows-evil")
        self.assertEqual(clip_share.clip_stem(None), "siege-clip")
        self.assertEqual(clip_share.clip_stem("!!!"), "siege-clip")
        self.assertLessEqual(len(clip_share.clip_stem("a" * 500)), 80)

    def test_save_copies_reveals_and_never_overwrites(self):
        first = self.share.save(b"video-1", "siege-lair-r4-enemy-2d", "mp4")
        second = self.share.save(b"video-2", "siege-lair-r4-enemy-2d", "MP4")
        self.assertEqual(first["name"], "siege-lair-r4-enemy-2d.mp4")
        self.assertEqual(second["name"], "siege-lair-r4-enemy-2d-2.mp4")
        self.assertEqual((self.folder / first["name"]).read_bytes(), b"video-1")
        self.assertTrue(first["copied"] and first["revealed"])
        self.assertEqual([p.name for p in self.copied], [first["name"], second["name"]])
        self.assertEqual(first["folder"], str(self.folder))

    def test_rejects_other_types_and_empty_clips(self):
        with self.assertRaises(clip_share.ClipError):
            self.share.save(b"x", "a", "exe")
        with self.assertRaises(clip_share.ClipError):
            self.share.save(b"", "a", "mp4")

    def test_copy_and_reveal_only_find_saved_clip_names(self):
        saved = self.share.save(b"v", "clip", "webm", reveal=False)
        self.assertEqual(self.revealed, [])
        self.assertTrue(self.share.copy(saved["name"])["copied"])
        self.assertTrue(self.share.reveal(saved["name"])["revealed"])
        for bad in ("../clip.webm", "clip", "CLIP.webm", "clip.exe", None):
            with self.assertRaises(clip_share.ClipError):
                self.share.copy(bad)
        with self.assertRaises(FileNotFoundError):
            self.share.reveal("missing.mp4")


class ClipShareApiTest(ServerTestBase):
    def setUp(self):
        super().setUp()
        self.folder = self.temp / "clips"
        self.calls: list[tuple[str, str]] = []
        self.srv.clips = clip_share.ClipShare(
            self.folder,
            copy=lambda path: self.calls.append(("copy", path.name)) is None,
            reveal=lambda path: self.calls.append(("reveal", path.name)) is None,
        )
        self.token = self.srv.app_token

    def _post_clip(self, data: bytes, kind="video/mp4", token=True, name="siege-lair-r4-enemy-2d"):
        headers = {"Content-Type": kind, "X-SRL-Clip-Name": name}
        if token:
            headers["X-SRL-Token"] = self.token
        return self._json("POST", "/api/app/clips", data, headers)

    def test_post_saves_copies_and_reveals(self):
        status, _, body = self._post_clip(b"\x00\x00\x00\x18ftypmp42")
        self.assertEqual(status, 200, body)
        self.assertEqual(body["name"], "siege-lair-r4-enemy-2d.mp4")
        self.assertTrue(body["copied"] and body["revealed"])
        self.assertEqual((self.folder / body["name"]).read_bytes(), b"\x00\x00\x00\x18ftypmp42")
        self.assertEqual(self.calls, [("copy", body["name"]), ("reveal", body["name"])])

        status, _, again = self._json("POST", "/api/app/clips/copy", {"name": body["name"]},
                                      {"X-SRL-Token": self.token})
        self.assertEqual(status, 200)
        self.assertTrue(again["copied"])
        status, _, shown = self._json("POST", "/api/app/clips/reveal", {"name": body["name"]},
                                      {"X-SRL-Token": self.token})
        self.assertEqual(status, 200)
        self.assertTrue(shown["revealed"])

    def test_requires_the_session_token(self):
        status, _, body = self._post_clip(b"video", token=False)
        self.assertEqual(status, 403)
        self.assertEqual(body["code"], "token_required")
        self.assertFalse(self.folder.exists())

    def test_rejects_other_media_types_and_unknown_names(self):
        status, _, _ = self._post_clip(b"MZ", kind="application/octet-stream")
        self.assertEqual(status, 415)
        status, _, _ = self._json("POST", "/api/app/clips/reveal", {"name": "../server.py"},
                                  {"X-SRL-Token": self.token})
        self.assertEqual(status, 400)
        status, _, _ = self._json("POST", "/api/app/clips/copy", {"name": "missing.mp4"},
                                  {"X-SRL-Token": self.token})
        self.assertEqual(status, 404)
        self.assertEqual(self.calls, [])


if __name__ == "__main__":
    unittest.main()
