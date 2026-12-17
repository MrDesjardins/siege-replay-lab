"""Each build-gated field follows its own list of checked builds."""

import unittest

from research.native import builds


class BuildTests(unittest.TestCase):
    def test_accepts_numbers_and_text_per_field(self):
        for build in (10079330, "10079330"):
            self.assertTrue(builds.supports("ammo", build))
            self.assertFalse(builds.supports("stance", build))
        self.assertEqual(builds.unsupported_fields("10050079"), [])
        self.assertEqual(builds.unsupported_fields(10079330), ["stance"])

    def test_unknown_builds_decode_nothing(self):
        for build in (None, "", "None", 10050080):
            self.assertEqual(builds.unsupported_fields(build), ["ammo", "health", "pitch", "stance"])


if __name__ == "__main__":
    unittest.main()
