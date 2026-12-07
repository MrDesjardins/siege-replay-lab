import struct
import unittest
from unittest.mock import patch

from research.native import extract


def clock_packet(seconds, handle=b"\x01\x02\x03\x04"):
    return b"\x23" + handle + bytes(4) + extract.CLOCK_MAGIC + struct.pack("<I", seconds)


class CustomClockTests(unittest.TestCase):
    custom = {"matchType": {"name": "CustomGameLocal"}}

    def test_extended_countdown_blocks_standard_round_decode_without_tick_anchors(self):
        for stream in (clock_packet(1799) + clock_packet(1798),
                       clock_packet(1799) + clock_packet(1797),
                       clock_packet(226) + clock_packet(225),
                       clock_packet(1799) + bytes.fromhex("221837466c04") + bytes(4)):
            with self.subTest(stream=stream):
                self.assertEqual(extract.parse_anchors(stream), [])
                with patch.object(extract, "load_stream", return_value=stream):
                    with self.assertRaisesRegex(extract.UnsupportedRoundClock, "not calibrated"):
                        extract.process_round("unused.rec", self.custom, 1, [], full=True)

    def test_requires_same_object_successive_long_values_and_custom_metadata(self):
        self.assertFalse(extract.has_extended_custom_clock(clock_packet(180) + clock_packet(179), self.custom))
        self.assertFalse(extract.has_extended_custom_clock(clock_packet(1799), self.custom))
        self.assertFalse(extract.has_extended_custom_clock(clock_packet(1799) + clock_packet(1798, bytes(4)), self.custom))
        self.assertFalse(extract.has_extended_custom_clock(clock_packet(1799) + clock_packet(1798), {}))
        self.assertFalse(extract.has_extended_custom_clock(clock_packet(1799) + clock_packet(1798)[:-1], self.custom))

    def test_truncated_clock_tag_cannot_break_pose_inspection(self):
        self.assertEqual(extract.parse_anchors(extract.ANCHOR_MAGIC + bytes(59) + extract.CLOCK_MAGIC), [])

    def test_single_long_anchored_countdown_blocks_standard_fit(self):
        stream = extract.ANCHOR_MAGIC + bytes(59) + extract.CLOCK_MAGIC + struct.pack("<I", 1799)
        self.assertEqual(len(extract.parse_anchors(stream)), 1)
        with patch.object(extract, "load_stream", return_value=stream):
            with self.assertRaisesRegex(extract.UnsupportedRoundClock, "Round 1"):
                extract.process_round("unused.rec", self.custom, 1, [])
