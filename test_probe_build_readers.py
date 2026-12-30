"""What a rerun of research.probe_build_readers measures. No replays or parser."""
import json
import os
from pathlib import Path
import tempfile
from types import SimpleNamespace
import unittest

from research import probe_build_readers as probe


class RerunTests(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.folder = Path(folder.name)
        self.root = self.folder / "replays"
        self.manifest = self.folder / "manifest.json"

    def replay(self, name, age=probe.SETTLE_S + 60):
        path = self.root / "match" / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(b"x")
        os.utime(path, (1_000_000 - age, 1_000_000 - age))
        return path

    def scan(self):
        return probe.scan(self.root, self.manifest, now=1_000_000)

    def test_later_runs_add_new_files_and_keep_known_ones(self):
        first = self.replay("a-R01.rec")
        self.replay("a-R02.rec", age=0)  # may still be in play
        self.assertEqual(self.scan(), [first])
        second = self.replay("a-R02.rec")
        first.unlink()
        self.assertEqual(self.scan(), [first, second])
        self.assertEqual(json.loads(self.manifest.read_text(encoding="utf-8")), [str(first), str(second)])
        # A file that rotated out stays listed but cannot be measured.
        self.assertEqual(probe.pending([first, second], {}), [second])

    def test_failed_rounds_are_tried_again(self):
        good, bad = self.replay("a-R01.rec"), self.replay("a-R02.rec")
        name = {path: probe.digest(path.parent.name, path.name) for path in (good, bad)}
        rows = self.folder / "rows.jsonl"
        rows.write_text("".join(json.dumps({"file": name[path], "parser": state}) + "\n"
                                for path, state in ((good, "ok"), (bad, "failed"))), encoding="utf-8")
        self.assertEqual(probe.pending([good, bad], probe.read_rows(rows)), [bad])
        with rows.open("a", encoding="utf-8") as sink:
            sink.write(json.dumps({"file": name[bad], "parser": "ok"}) + "\n")
        found = probe.read_rows(rows)
        self.assertEqual((len(found), found[name[bad]]["parser"]), (2, "ok"))
        self.assertEqual(probe.pending([good, bad], found), [])

    def test_another_parser_gets_its_own_cache(self):
        parser = self.folder / "r6d.exe"
        parser.write_bytes(b"one")
        args = SimpleNamespace(out=self.folder, build="10079330")
        first = probe.parser_key(parser)
        parser.write_bytes(b"two")
        second = probe.parser_key(parser)
        self.assertNotEqual(first, second)
        self.assertNotEqual(probe.rows_path(args, first), probe.rows_path(args, second))
        with self.assertRaises(SystemExit):
            probe.parser_key(self.folder / "missing.exe")


if __name__ == "__main__":
    unittest.main()
