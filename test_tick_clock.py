"""Synthetic byte controls for research/native/tick_clock.py. No saved replays."""
import json
from pathlib import Path
import struct
import tempfile
import unittest
from unittest.mock import patch

from research.native import extract, player_health as hp, tick_clock


BUILD = "10050079"
TICKS_PER_SECOND = 20


def token(value):
    value = value.encode() if isinstance(value, str) else value
    return struct.pack("<Q", len(value)) + value


def table_bytes(seconds):
    return struct.pack("<I", len(seconds)) + b"".join(
        struct.pack("<Id", tick, value) for tick, value in enumerate(seconds))


def header(pairs, seconds, *, count=None):
    body = b"".join(token(key) + token(value) for key, value in pairs)
    return (tick_clock.SIGNATURE + bytes(27) + struct.pack("<Q", len(pairs) if count is None else count)
            + body + bytes(8) + table_bytes(seconds))


PAIRS = [("code", BUILD), ("matchtype", "2"), ("roundnumber", "4"), ("id", "synthetic-match")]


def field(ref, tag, value):
    return b"\x23" + struct.pack("<I", ref) + bytes(4) + tag + struct.pack("<I", value)


def group(tick, millis, *, ref=7, extra=b""):
    """A tail group with the header bytes timer_groups checks, then its timer field."""
    body = bytearray(22)
    body[0] = 4
    body[5] = 0x18
    body[14:18] = hp.GROUP_TIMER_PREFIX
    body += field(ref, hp.MILLISECONDS_TAG, millis) + extra
    return struct.pack("<III", tick, len(body), 0) + bytes(body)


def countdown(ref, seconds):
    """The whole-second record that makes ``ref`` a known timer object."""
    return (field(ref, extract.CLOCK_MAGIC, seconds) + b"\x22" + hp.MILLISECONDS_TAG
            + struct.pack("<I", seconds * 1000))


def build(groups, rows=6000, *, match_type=2, seconds=None, pairs=(7,), **kwargs):
    """Groups are (tick, ms) tuples or raw bytes. Frames cover every tick."""
    seconds = seconds or [tick / TICKS_PER_SECOND for tick in range(rows)]
    stream = b"".join(countdown(ref, 1) for ref in pairs)
    stream += b"".join(g if isinstance(g, bytes) else group(*g) for g in groups)
    frames = [(0, tick, 0) for tick in range(rows)]
    with patch.object(extract, "frame_end", return_value=0):
        clock = tick_clock.build_clock(stream, seconds, build=kwargs.pop("build", BUILD),
                                       frames=frames, match_type=match_type, **kwargs)
    return clock, stream


def run(first_tick, first_ms, count, step=4):
    """Consistent countdown: one group every ``step`` ticks."""
    return [(first_tick + i * step, first_ms - i * step * 1000 // TICKS_PER_SECOND) for i in range(count)]


# Prep from table 0.5 s (44.5 s left), action at 45 s, a reset at 140 s.
PREP = run(10, 44_500, 100)
ACTION = run(900, 179_900, 200)
RESET = run(1800, 44_800, 60)


class HeaderTests(unittest.TestCase):
    def read(self, data):
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "test.rec"
            path.write_bytes(data)
            return tick_clock.read_header(path)

    def test_metadata_is_ordered_repeated_and_redacted(self):
        pairs = PAIRS + [("playername", "SecretName"), ("gmsetting", "9"), ("playerid", "123"),
                         ("gmsetting", "9"), ("recordingprofileid", "secret-profile"),
                         ("roundspermatch", "9"), ("gmsetting", "4"), ("teamscore0", "x")]
        info, table = self.read(header(pairs, [0, .05, .1]))
        self.assertEqual((info["status"], info["reason"], info["rows"]), ("ok", None, 3))
        self.assertEqual(table, [0, .05, .1])
        meta = info["metadata"]
        self.assertEqual(meta["gmSettings"], ["9", "9", "4"])
        self.assertEqual((meta["matchType"], meta["roundNumber"], meta["roundsPerMatch"]), (2, 5, 9))
        self.assertIsNone(meta["teamScore0"])
        self.assertEqual(meta["invalid"], ["teamscore0"])
        self.assertIsNone(meta["roundsPerMatchOvertime"])
        self.assertEqual(len(meta["perspectiveKey"]), 16)
        self.assertEqual([key for key, _ in info["fields"]].count("gmsetting"), 3)
        text = json.dumps(info)
        for private in ("SecretName", "secret-profile", "playerid", "playername"):
            self.assertNotIn(private, text)

    def test_conflicting_single_value_is_unknown(self):
        info, _ = self.read(header(PAIRS + [("matchtype", "3")], [0, 1]))
        self.assertIsNone(info["metadata"]["matchType"])
        self.assertEqual(info["metadata"]["conflicts"], ["matchtype"])

    def read_metadata(self, data):
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "test.rec"
            path.write_bytes(data)
            return tick_clock.read_metadata(path)

    def test_rejections(self):
        good = header(PAIRS, [0, .05])
        nan = good[:-8] + struct.pack("<d", float("nan"))
        cases = {
            "bad_signature": b"x" + good[1:],
            "truncated_header": good[:40],
            "truncated_table": good[:-1],
            "unsupported_build": header([("code", "10050080")], [0, 1]),
            "field_count": header(PAIRS, [0, 1], count=tick_clock.MAX_FIELDS + 1),
            "token_too_large": good[:43] + struct.pack("<Q", tick_clock.MAX_TOKEN_BYTES + 1),
            "header_too_large": header(PAIRS + [("x", bytes(60_000))] * 20, [0, 1]),
            "bad_text": header(PAIRS + [("x", b"\xff")], [0, 1]),
            "row_count": header(PAIRS, [0]),
            "row_order": nan,
            "table_bounds": header(PAIRS, [1, 2]),
        }
        for reason, data in cases.items():
            with self.subTest(reason):
                info, table = self.read(data)
                self.assertEqual((info["status"], info["reason"], table), ("unknown", reason, None))
        self.assertEqual(self.read(good[:-8] + bytes(8))[0]["reason"], "row_order")
        huge = good[:-28] + struct.pack("<I", tick_clock.MAX_ROWS) + good[-24:]
        self.assertEqual(self.read(huge)[0]["reason"], "truncated_table")

    def test_bracket_is_file_order_around_a_record(self):
        clock, stream = build([(10, 44_500), (14, 44_300), (18, 44_100)])
        starts = [row[0] for row in clock._groups]
        end = clock._groups[-1][1]
        self.assertEqual(clock.bracket(0), (None, 10))
        self.assertEqual(clock.bracket(starts[1], 1), (10, 18))  # held by the second group
        self.assertEqual(clock.bracket(starts[1] - 1, 4), (None, 18))  # overlaps two groups
        self.assertEqual(clock.bracket(end), (18, None))
        for bad in ((-1, 1), (0, 0), ("0", 1)):
            self.assertEqual(clock.bracket(*bad), (None, None))
        self.assertEqual(tick_clock.RoundClock().bracket(5), (None, None))

    def test_missing_file_and_open_clock(self):
        info, clock = tick_clock.open_clock(Path("does-not-exist.rec"))
        self.assertEqual((info["reason"], clock.status, clock.reason), ("unreadable", "unknown", "unreadable"))
        self.assertEqual(clock.at_tick(0)["status"], "unknown")
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "test.rec"
            path.write_bytes(header(PAIRS, [0, .05]))
            info, clock = tick_clock.open_clock(path)
        self.assertEqual((info["status"], clock.status), ("ok", "unknown"))
        self.assertEqual(clock.reason, "no_snapshot_frames")
        self.assertEqual(clock.at_tick(1)["tableS"], .05)


class NewBuildTests(unittest.TestCase):
    """Build 10079330 shares the layout but checks fewer match types."""

    NEW = [("code", "10079330"), *PAIRS[1:]]

    def read(self, data, reader=tick_clock.read_header):
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "test.rec"
            path.write_bytes(data)
            found = reader(path)
        return found[0] if isinstance(found, tuple) else found

    def test_header_and_metadata_are_read(self):
        for reader in (tick_clock.read_header, tick_clock.read_metadata):
            info = self.read(header(self.NEW, [0, .05]), reader)
            self.assertEqual((info["status"], info["build"], info["metadata"]["matchType"]),
                             ("ok", "10079330", 2))

    def test_values_without_a_check_are_withheld(self):
        extra = [("gmsetting", "9"), ("matchresult", "1"), ("maxnbplayersperteam", "5")]
        for reader in (tick_clock.read_header, tick_clock.read_metadata):
            new = self.read(header(self.NEW + extra, [0, .05]), reader)
            old = self.read(header(PAIRS + extra, [0, .05]), reader)
            for name in ("gmSettings", "matchResult", "maxPlayersPerTeam"):
                self.assertIsNone(new["metadata"][name], name)
            self.assertEqual([key for key, _ in new["fields"]],
                             [key for key, _ in self.NEW if key in tick_clock.METADATA_KEYS])
            self.assertEqual((old["metadata"]["gmSettings"], old["metadata"]["matchResult"],
                              old["metadata"]["maxPlayersPerTeam"]), (["9"], 1, 5))
        # A damaged value that is not read is not reported either.
        bad = self.read(header(self.NEW + [("matchresult", "x")], [0, .05]))
        self.assertEqual((bad["status"], bad["metadata"]["invalid"]), ("ok", []))

    def test_malformed_headers_are_still_rejected(self):
        good = header(self.NEW, [0, .05])
        cases = {
            "truncated_header": good[:40],
            "truncated_table": good[:-1],
            "row_order": good[:-8] + struct.pack("<d", float("nan")),
            "table_bounds": header(self.NEW, [1, 2]),
            "field_count": header(self.NEW, [0, 1], count=tick_clock.MAX_FIELDS + 1),
            "bad_text": header(self.NEW + [("x", b"\xff")], [0, 1]),
            "unsupported_build": header(self.NEW + [("code", "10079330")], [0, 1]),
        }
        for reason, data in cases.items():
            with self.subTest(reason):
                self.assertEqual(self.read(data)["reason"], reason)

    def test_clock_only_for_checked_match_types(self):
        for match_type in (1, 2, 7, 22):
            clock = build(PREP + ACTION, build="10079330", match_type=match_type)[0]
            self.assertEqual(clock.status, "ok")
            self.assertEqual(clock.at_tick(900)["roundElapsedReason"], None)
        for match_type in (None, 3, 4, 13):
            clock = build(PREP + ACTION, build="10079330", match_type=match_type)[0]
            self.assertEqual((clock.status, clock.reason, clock.segments),
                             ("unknown", "unverified_match_type", []))
        # The older build keeps its Custom candidate.
        self.assertEqual(build(PREP + ACTION, match_type=3)[0].status, "ok")


class MetadataReadTests(unittest.TestCase):
    """read_metadata has the header's checks but skips the tick table."""

    def read(self, data):
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "test.rec"
            path.write_bytes(data)
            return tick_clock.read_header(path)

    def read_metadata(self, data):
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "test.rec"
            path.write_bytes(data)
            return tick_clock.read_metadata(path)

    def test_metadata_matches_header_without_duration(self):
        pairs = PAIRS + [("gmsetting", "9"), ("gmsetting", "4"),
                         ("roundspermatch", "6"), ("roundspermatchovertime", "3"),
                         ("recordingprofileid", "secret-profile")]
        data = header(pairs, [0, .05, .1])
        meta = self.read_metadata(data)
        full, _ = self.read(data)
        self.assertEqual((meta["status"], meta["reason"], meta["rows"], meta["durationS"]),
                         ("ok", None, 3, None))
        self.assertEqual(meta["metadata"], full["metadata"])
        self.assertEqual(meta["fields"], full["fields"])
        self.assertEqual(meta["metadata"]["gmSettings"], ["9", "4"])
        self.assertIsNone(meta["metadata"]["startTimeMs"])

    def test_rejections_match_header(self):
        good = header(PAIRS, [0, .05])
        cases = {
            "bad_signature": b"x" + good[1:],
            "truncated_header": good[:40],
            "truncated_table": good[:-1],
            "unsupported_build": header([("code", "10050080")], [0, 1]),
            "field_count": header(PAIRS, [0, 1], count=tick_clock.MAX_FIELDS + 1),
            "bad_text": header(PAIRS + [("x", b"\xff")], [0, 1]),
            "row_count": header(PAIRS, [0]),
            "table_bounds": header(PAIRS, [1, 2]),
        }
        for reason, data in cases.items():
            with self.subTest(reason):
                info = self.read_metadata(data)
                self.assertEqual((info["status"], info["reason"], info["rows"], info["durationS"]),
                                 ("unknown", reason, 0, None))

    def test_first_row_is_checked_but_later_rows_are_not(self):
        self.assertEqual(self.read_metadata(header(PAIRS, [.05, .1]))["reason"], "table_bounds")
        self.assertEqual(self.read(header(PAIRS, [.05, .1]))[0]["reason"], "table_bounds")
        self.assertEqual(self.read_metadata(header(PAIRS, [0, float("nan")]))["status"], "ok")
        self.assertEqual(self.read(header(PAIRS, [0, float("nan")]))[0]["reason"], "row_order")

    def test_missing_file(self):
        info = tick_clock.read_metadata(Path("does-not-exist.rec"))
        self.assertEqual((info["status"], info["reason"], info["durationS"]), ("unknown", "unreadable", None))


class ClockTests(unittest.TestCase):
    def test_phases_origins_and_elapsed(self):
        clock, _ = build(PREP + ACTION + RESET)
        self.assertEqual((clock.status, clock.reason), ("ok", None))
        self.assertEqual([s["phase"] for s in clock.segments], ["prep", "action", "reset"])
        prep, action, reset = clock.segments
        # File start and prep start stay separate: prep began before the file.
        self.assertAlmostEqual(prep["originTableS"], 45.0)
        self.assertAlmostEqual(prep["phaseStartTableS"], 0.0)
        self.assertAlmostEqual(action["originTableS"], 45 + 179.9)
        at = clock.at_tick(10)
        self.assertEqual((at["status"], at["phase"], at["countdownMs"]), ("ok", "prep", 44_500))
        self.assertAlmostEqual(at["roundElapsedS"], 0.5)
        between = clock.at_tick(902)
        self.assertIsNone(between["countdownMs"])
        self.assertAlmostEqual(between["remainingS"], 179.8)
        self.assertAlmostEqual(between["roundElapsedS"], 45.2)
        late = clock.at_tick(1800)
        self.assertEqual((late["phase"], late["roundElapsedS"], late["roundElapsedReason"]),
                         ("reset", None, "unanchored_phase"))
        self.assertAlmostEqual(late["phaseElapsedS"], 0.2)
        json.dumps([clock.to_json(), at])
        self.assertNotIn("ticks", clock.to_json()["segments"][0])

    def test_tick_reasons(self):
        clock, _ = build(PREP + ACTION)
        for tick in (-1, 6000, 1.5, True, None):
            self.assertEqual(clock.at_tick(tick)["reason"], "invalid_tick", tick)
        self.assertEqual(clock.at_tick(0)["reason"], "outside_groups")
        self.assertEqual(clock.at_tick(5000)["reason"], "outside_groups")
        self.assertEqual(clock.at_tick(700)["reason"], "between_segments")
        self.assertEqual(clock.table_seconds(700), 35.0)

    def test_missing_groups_keep_one_segment_but_leave_the_hole_unknown(self):
        clock, _ = build(PREP[:40] + PREP[60:] + ACTION)
        self.assertEqual([s["phase"] for s in clock.segments], ["prep", "action"])
        hole = clock.at_tick(PREP[45][0])
        self.assertEqual((hole["status"], hole["reason"], hole["remainingS"]), ("unknown", "group_gap", None))
        self.assertEqual(clock.at_tick(PREP[60][0])["status"], "ok")

    def test_pause_is_not_calibrated(self):
        # Custom extended has a 100 s window, so the resumed countdown is still inside
        # it and only the drift guard can reject it.
        before = run(10, 1_799_900, 97)
        frozen = [(400 + i * 4, before[-1][1]) for i in range(80)]  # countdown flat for 16 s
        resumed = run(720, before[-1][1] - 200, 60)
        clock, _ = build(before + frozen + resumed, match_type=3)
        first, *rest = clock.segments
        self.assertEqual((first["phase"], first["status"]), ("custom_extended", "ok"))
        self.assertTrue(rest)
        self.assertTrue(all(s["status"] == "unknown" for s in rest))
        self.assertEqual({s["startReason"] for s in rest}, {"countdown_drift"})
        self.assertEqual(rest[-1]["reason"], "countdown_drift")
        self.assertGreaterEqual(rest[-1]["groups"], tick_clock.MIN_SEGMENT_GROUPS)
        low, high = tick_clock.CUSTOM_START_MS
        self.assertTrue(low <= rest[-1]["countdownStartMs"] <= high)
        self.assertEqual(clock.at_tick(frozen[50][0])["status"], "unknown")
        self.assertEqual(clock.at_tick(resumed[30][0])["status"], "unknown")

    def test_prep_needs_positive_support(self):
        # A late recording: the action countdown is first seen mid-phase, then resets.
        late_action = run(10, 120_000, 200)
        clock, _ = build(late_action + run(900, 44_800, 60))
        self.assertEqual([s["reason"] for s in clock.segments],
                         ["unknown_phase", "unanchored_prep_window"])
        self.assertEqual((clock.status, clock.reason), ("unknown", "no_calibrated_segment"))
        at = clock.at_tick(900)
        self.assertEqual((at["status"], at["reason"], at["phase"], at["roundElapsedS"]),
                         ("unknown", "unanchored_prep_window", None, None))
        # A lone 45 s window far from the table start is not prep either.
        alone, _ = build(run(1800, 44_800, 60))
        self.assertEqual([s["reason"] for s in alone.segments], ["unanchored_prep_window"])
        # An earlier segment with countdown evidence blocks prep even near the start.
        early, _ = build(run(0, 120_000, 30, step=1) + run(30, 44_000, 60, step=1))
        self.assertEqual([s["reason"] for s in early.segments],
                         ["unknown_phase", "unanchored_prep_window"])
        # A lead-in too small to be evidence does not.
        short, _ = build(run(0, 900, 4, step=1) + run(10, 44_500, 100))
        self.assertEqual([s["phase"] for s in short.segments], [None, "prep"])
        # The tolerance around the table start.
        for millis, phase in ((44_990, "prep"), (44_100, "prep")):
            self.assertEqual(build(run(10, millis, 60))[0].segments[0]["phase"], phase, millis)
        self.assertIsNone(build(run(40, 45_000, 60))[0].segments[0]["phase"])

    def test_elapsed_stays_inside_the_phase(self):
        # A countdown that reads past the window leaves the origin after the table start.
        early, _ = build([(0, 45_000)] + run(4, 45_000, 60))
        at = early.at_tick(0)
        self.assertEqual((at["status"], at["remainingS"], at["phaseElapsedS"], at["roundElapsedS"]),
                         ("ok", 45.0, 0.0, 0.0))
        over, _ = build(PREP + ACTION + [(1900, 44_800)] + run(1904, 44_800, 60))
        action = over.segments[1]
        action["originTableS"] += 1.0  # as if the median origin sat late
        first = over.at_tick(action["firstTick"])
        self.assertEqual((first["remainingS"], first["phaseElapsedS"], first["roundElapsedS"]),
                         (180.0, 0.0, 45.0))

    def test_round_elapsed_only_for_verified_match_types(self):
        for match_type in (1, 2, 7, 22):
            at = build(PREP, match_type=match_type)[0].at_tick(10)
            self.assertIsNotNone(at["roundElapsedS"], match_type)
        for match_type in (0, 8, 13):
            at = build(PREP, match_type=match_type)[0].at_tick(10)
            self.assertEqual((at["status"], at["roundElapsedS"], at["roundElapsedReason"]),
                             ("ok", None, "unverified_match_type"), match_type)
            self.assertIsNotNone(at["phaseElapsedS"])

    def test_segment_count_is_capped(self):
        jumps = [(10 + i * 4, 10_000 + (i % 2) * 5_000) for i in range(40)]
        with patch.object(tick_clock, "MAX_SEGMENTS", 8):
            clock, _ = build(jumps)
        self.assertEqual((clock.status, clock.reason, clock.segments), ("unknown", "too_many_segments", []))
        at = clock.at_tick(10)
        self.assertEqual((at["status"], at["reason"], at["tableS"]), ("unknown", "too_many_segments", .5))
        self.assertEqual(clock.at_offset(0)["reason"], "too_many_segments")
        with patch.object(tick_clock, "MAX_SEGMENTS", 40):
            self.assertEqual(build(jumps)[0].reason, "no_calibrated_segment")

    def test_origin_reference_freezes_after_the_window(self):
        # The origin creeps 20 ms per group. A frozen reference catches it, a running one lags.
        creeping = [(10 + i * 4, 44_500 - i * 180) for i in range(100)]
        frozen, _ = build(creeping)
        self.assertEqual(frozen.segments[0]["groups"], 40)
        self.assertEqual(frozen.segments[1]["startReason"], "countdown_drift")
        with patch.object(tick_clock, "ORIGIN_WINDOW", 10_000):
            running, _ = build(creeping)
        self.assertGreater(running.segments[0]["groups"], 45)

    def test_overlapping_groups_are_rejected(self):
        outer = group(10, 44_500, extra=group(14, 44_300))
        clock, _ = build([outer] + run(18, 44_100, 40))
        self.assertEqual((clock.status, clock.reason), ("unknown", "overlapping_groups"))
        self.assertEqual(clock.at_tick(10)["reason"], "overlapping_groups")

    def test_size_guards(self):
        with patch.object(tick_clock, "MAX_STREAM_BYTES", 10):
            clock, _ = build(PREP)
        self.assertEqual((clock.status, clock.reason), ("unknown", "stream_too_large"))
        self.assertEqual(clock.at_tick(10)["tableS"], .5)
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "test.rec"
            path.write_bytes(header(PAIRS, [0, .05]))
            with patch.object(tick_clock, "MAX_FILE_BYTES", 10), \
                    patch.object(extract, "load_stream") as load:
                info, clock = tick_clock.open_clock(path)
            load.assert_not_called()
        self.assertEqual((info["status"], clock.status, clock.reason), ("ok", "unknown", "file_too_large"))
        self.assertEqual(clock.at_tick(1)["tableS"], .05)

    def test_repeated_labels_stay_in_one_segment(self):
        repeated = [(tick, ms // 100 * 100) for tick, ms in run(10, 44_500, 200, step=1)]
        clock, _ = build(repeated)
        self.assertEqual([s["phase"] for s in clock.segments], ["prep"])
        self.assertLessEqual(clock.segments[0]["residualMs"]["max"], 100)

    def test_reset_to_zero_is_excluded_from_calibration(self):
        zeros = [(500 + i * 4, 0) for i in range(50)]
        clock, _ = build(PREP + zeros + ACTION)
        self.assertEqual([s["phase"] for s in clock.segments], ["prep", "action"])
        self.assertEqual(clock.coverage["zeroGroups"], 50)
        at = clock.at_tick(zeros[10][0])
        self.assertEqual((at["status"], at["reason"], at["countdownMs"]), ("unknown", "countdown_zero", 0))

    def test_short_unknown_small_and_duplicate_segments(self):
        short = run(0, 900, 4, step=1)
        custom = run(100, 1_799_900, 100)
        clock, _ = build(short + custom, match_type=3)
        self.assertEqual([s["reason"] for s in clock.segments], ["too_few_groups", None])
        at = clock.at_tick(100)
        self.assertEqual((at["status"], at["phase"], at["phaseElapsedS"], at["roundElapsedS"]),
                         ("ok", "custom_extended", None, None))
        self.assertEqual(at["roundElapsedReason"], "custom_unvalidated")
        long_short, _ = build(run(0, 1_499, 30, step=1) + custom, match_type=3)
        self.assertEqual(long_short.segments[0]["reason"], "short_segment")
        odd, _ = build(run(10, 449_000, 100))
        self.assertEqual((odd.status, odd.reason), ("unknown", "no_calibrated_segment"))
        self.assertEqual(odd.at_tick(10)["reason"], "unknown_phase")
        twice, _ = build(run(10, 179_900, 100) + run(900, 179_900, 100))
        self.assertEqual({s["reason"] for s in twice.segments}, {"ambiguous_phase"})
        # A second 45 s window without an action is neither prep nor reset.
        again, _ = build(run(10, 44_500, 100) + run(900, 44_500, 100))
        self.assertEqual([s["reason"] for s in again.segments], [None, "unanchored_prep_window"])

    def test_custom_and_unknown_modes_get_no_round_elapsed(self):
        for match_type, reason in [(3, "custom_unvalidated"), (4, "custom_unvalidated"),
                                   (None, "unknown_match_type")]:
            clock, _ = build(PREP, match_type=match_type)
            at = clock.at_tick(10)
            self.assertEqual((at["status"], at["roundElapsedS"], at["roundElapsedReason"]), ("ok", None, reason))

    def test_packet_needs_a_whole_containing_group(self):
        marker = b"PACKET"
        held = group(402, 24_900, extra=marker)
        clock, stream = build([*PREP[:98], held, b"LOOSE", *ACTION])
        offset = stream.index(marker)
        at = clock.at_offset(offset, len(marker))
        self.assertEqual((at["status"], at["basis"], at["tick"], at["countdownMs"]),
                         ("ok", "containing_group", 402, 24_900))
        self.assertEqual(clock.at_offset(offset, len(marker) + 1)["reason"], "unmatched_packet")
        self.assertEqual(clock.at_offset(stream.index(b"LOOSE"))["reason"], "unmatched_packet")
        self.assertEqual(clock.at_offset(0)["reason"], "unmatched_packet")
        for bad in ((-1, 1), (offset, 0), (1.0, 1)):
            self.assertEqual(clock.at_offset(*bad)["reason"], "invalid_offset")

    def test_structural_rejections_keep_table_lookup(self):
        cases = {
            "non_monotonic_groups": (PREP[:50] + PREP[10:20], {}),
            "ambiguous_timer": (PREP + [group(900, 179_900, ref=8)], {"pairs": (7, 8)}),
            "no_timer_groups": ([], {}),
        }
        for reason, (groups, kwargs) in cases.items():
            with self.subTest(reason):
                clock, _ = build(groups, **kwargs)
                self.assertEqual((clock.status, clock.reason), ("unknown", reason))
                at = clock.at_tick(10)
                self.assertEqual((at["status"], at["reason"], at["tableS"]), ("unknown", reason, .5))
                self.assertEqual(clock.at_offset(0)["reason"], reason)
        short = [tick / TICKS_PER_SECOND for tick in range(300)]  # later groups point past it
        self.assertEqual(build(PREP, seconds=short)[0].reason, "invalid_group_tick")
        # A group whose tick has no snapshot is not read at all.
        self.assertEqual(build(PREP + [(6000, 1000)])[0].coverage["groups"], len(PREP))
        self.assertEqual(build(PREP, build="10050080")[0].reason, "unsupported_build")
        self.assertEqual(build(PREP, seconds=[0.0, 2.0, 1.0])[0].reason, "table_unavailable")

    def test_truncated_tail_drops_only_the_cut_group(self):
        whole, stream = build(PREP)
        frames = [(0, tick, 0) for tick in range(6000)]
        seconds = [tick / TICKS_PER_SECOND for tick in range(6000)]
        with patch.object(extract, "frame_end", return_value=0):
            cut = tick_clock.build_clock(stream[:-1], seconds, build=BUILD, frames=frames, match_type=2)
        self.assertEqual(cut.coverage["groups"], whole.coverage["groups"] - 1)
        self.assertEqual(cut.at_tick(PREP[-1][0])["reason"], "outside_groups")

    def test_frames_without_a_chain_are_rejected(self):
        clock = tick_clock.build_clock(b"noise", [0.0, 1.0], build=BUILD)
        self.assertEqual(clock.reason, "no_snapshot_frames")


if __name__ == "__main__":
    unittest.main()
