"""Review packet checks. Published geometry is sufficient without local artwork."""
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

import map3d
from research.map3d import detail_packets as packets


class DetailPacketsTest(unittest.TestCase):
    def test_catalogue_coverage(self):
        for slug, entry in map3d.MAPS.items():
            with self.subTest(map=slug):
                rows = packets.tasks(slug)
                self.assertEqual(len(rows), 2 * len(entry["sheets"]))
                model = map3d.load_map(slug)
                for floor in model["floors"]:
                    for letter in "AB":
                        row = rows[str(floor["sheet"]) + letter]
                        self.assertEqual(row["floor"], floor["name"])
                        local = packets.geometry(model, floor, row["box"])
                        for flight in local["flights"].values():
                            self.assertIn(floor["name"], flight["levels"])
                            self.assertTrue(flight["cellsPxZ"])

    def test_line_contacts(self):
        box = (10, 10, 20, 20)
        for a, b, expected in [
            ((0, 20), (60, 20), True), ((10, 10), (10, 10), True),
            ((30, 0), (30, 60), True), ((0, 0), (1, 1), False),
            ((0, 16), (16, 0), False), ((31, 10), (31, 40), False),
        ]:
            self.assertEqual(packets.crosses(a, b, box), expected)
            self.assertEqual(packets.crosses(b, a, box), expected)

    def test_rotated_mapping_and_other_floor(self):
        model = {"registration": {"pixelToWorld": [[0, 1, 5], [1, 0, 10]]},
                 "stairs": {"flights": [
                     {"floors": ["B", "1F"], "cells": [[8, 12, 0], [8, 16, 1]],
                      "evidence": {"climbs": 2}},
                     {"floors": ["2F", "Roof"]},
                 ]}}
        floor = {"name": "B", "walls": [{"kind": "solid", "a": [8, 9], "b": [8, 19],
                                          "thickness": 0.2}],
                 "hatches": [{"center": [6, 11], "size": [2, 2]}]}
        result = packets.geometry(model, floor, (0, 0, 6, 6))
        self.assertEqual(result["spans"]["W0"]["a"], (-1, 3))
        self.assertEqual(result["hatches"]["H0"][0], (0, 0))
        self.assertEqual(list(result["flights"]), ["F0"])
        self.assertEqual(result["flights"]["F0"]["cellsPxZ"], [[2, 3, 0]])
        self.assertEqual(result["flights"]["F0"]["zRange"], [0, 0])

    def test_stair_ramp(self):
        self.assertEqual(packets.stair_color(0, 0, 1), "#3b6bff")
        self.assertEqual(packets.stair_color(1, 0, 1), "#ff543b")
        self.assertEqual(packets.stair_color(2, 1, 1), packets.stair_color(1, 1, 1))
        self.assertEqual(packets.stair_color(0.5, 0, 1), "#77d678")

    def test_single_task_and_packet_size(self):
        try:
            from PIL import Image
        except ImportError:
            self.skipTest("Pillow unavailable")
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            Image.new("RGB", packets.SIZE).save(root / "bank-3.jpg")
            with patch.object(packets, "SHEETS", root), patch.object(packets, "OUT", root / "out"):
                packets.prepare("bank", "3A")
                with self.assertRaises(ValueError):
                    packets.prepare("bank", "99A")
            folder = root / "out/bank/3A"
            self.assertEqual(list(folder.parent.iterdir()), [folder])
            packet = json.loads((folder / "packet.json").read_text(encoding="utf8"))
            self.assertEqual(packet["floor"], "B")
            for name in ["clean.png", "overlay.png"]:
                with Image.open(folder / name) as image:
                    self.assertEqual(image.size, tuple(v * 4 for v in packet["box"][2:]))
