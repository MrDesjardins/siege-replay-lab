import sys
import unittest
from pathlib import Path

from PIL import Image, ImageDraw

sys.path.insert(0, str(Path(__file__).resolve().parent / "research" / "map3d"))
import scale_audit  # noqa: E402

YELLOW, BLACK = (255, 205, 0), (10, 6, 0)


def checker(draw, x, y, width, height, cell=4):
    for row in range(height // cell):
        for column in range(width // cell):
            left, top = x + column * cell, y + row * cell
            draw.rectangle([left, top, left + cell - 1, top + cell - 1], fill=YELLOW if (row + column) % 2 else BLACK)


class HatchDetectorTests(unittest.TestCase):
    def test_finds_the_checker_square_and_ignores_other_yellow(self):
        image = Image.new("RGB", (1600, 900), (70, 60, 50))
        draw = ImageDraw.Draw(image)
        checker(draw, 200, 200, 32, 32)
        checker(draw, 400, 200, 200, 12)  # breakable wall: long and thin
        draw.rectangle([700, 200, 731, 231], fill=YELLOW)  # solid yellow furniture
        checker(draw, 1300, 800, 32, 32)  # the printed legend sample
        found = scale_audit.find_hatches(image)
        self.assertEqual(len(found), 1, found)
        u, v, width, height = found[0]
        self.assertLessEqual(max(abs(u - 216), abs(v - 216)), 2)
        self.assertLessEqual(max(abs(width - 32), abs(height - 32)), 4)

    def test_keeps_one_hatch_size_per_map(self):
        found = {"a:1": [[1, 1, 32, 32], [2, 2, 12, 12]], "a:2": [[3, 3, 33, 31]]}
        self.assertEqual(scale_audit.same_size(found), {"a:1": [[1, 1, 32, 32]], "a:2": [[3, 3, 33, 31]]})

    def test_scale_needs_the_hatch_and_doorway_cues_to_agree(self):
        cues = {"hatch": {"referenceMetres": 2.0}, "gap": {"referenceMetres": 1.8}}
        row = lambda name, status, hatch, gap: {"map": name, "status": status, "hatchPx": hatch, "gapPx": gap}
        rows = [row("agrees", "unregistered", 20, 18), row("differs", "unregistered", 20, 9),
                row("fitted", "fitted", 20, 18), row("no-hatch", "unregistered", None, 18)]
        self.assertEqual(scale_audit.approximate_scales(rows, cues), {"agrees": 0.1})



if __name__ == "__main__":
    unittest.main()
