"""Pure-helper tests for research/native/breach_causes.py (wall passage cause scan)."""
import struct
import unittest

from research.native import breach_causes as bc
from research.native import extract


FLOOR = dict(name="1F", zBase=.5, zBand=[-1.1, 1.3])
# A vertical 3.3 m panel at x = -62.77 from y 74.24 down to 70.95, as in Clubhouse 1F.
WALL = dict(a=[-62.77, 74.24], b=[-62.77, 70.95], thickness=.26, kind="breakable")
WALL["length"] = bc.wall_axis(WALL)[0]


def walk(y, x0=-64.0, x1=-61.5, t0=10.0, step=.2, speed=2.5, z=.4, flag=None):
    """Samples of a player moving in +x along row ``y`` at ``speed`` m/s."""
    rows, x, t = [], x0, t0
    while x <= x1:
        rows.append([round(t, 3), round(x, 3), y, z, 0.0] + ([flag] if flag else []))
        x += speed * step
        t += step
    return rows


class PassageTests(unittest.TestCase):
    def test_clean_crossing_through_the_middle(self):
        found = bc.passages_through(walk(72.6), WALL, FLOOR)
        self.assertEqual(len(found), 1)
        self.assertEqual(found[0]["tier"], "clean")
        self.assertAlmostEqual(found[0]["along"], 74.24 - 72.6, delta=.01)
        self.assertEqual(found[0]["direction"], 1)
        self.assertAlmostEqual(found[0]["x"], -62.77)

    def test_crossing_near_the_panel_end_is_edge_tier(self):
        # 0.37 m from the end: the recap's 0.65 m rule rejects it. Acceptance case geometry.
        found = bc.passages_through(walk(73.87), WALL, FLOOR)
        self.assertEqual([p["tier"] for p in found], ["edge"])
        self.assertAlmostEqual(found[0]["along"], .37, delta=.01)

    def test_edge_tier_rejects_a_pass_at_the_very_end(self):
        self.assertEqual(bc.passages_through(walk(74.15), WALL, FLOOR), [])

    def test_held_rows_are_not_evidence(self):
        self.assertEqual(bc.passages_through(walk(72.6, flag="held"), WALL, FLOOR), [])

    def test_gap_in_the_track_breaks_the_run(self):
        rows = walk(72.6)
        for row in rows[len(rows) // 2:]:
            row[0] += .5
        self.assertEqual(bc.passages_through(rows, WALL, FLOOR), [])

    def test_speed_limit(self):
        self.assertEqual(bc.passages_through(walk(72.6, speed=12, step=.1), WALL, FLOOR), [])

    def test_other_floor_is_ignored(self):
        self.assertEqual(bc.passages_through(walk(72.6, z=4.3), WALL, FLOOR), [])

    def test_dead_player_stops_the_run(self):
        self.assertEqual(bc.passages_through(walk(72.6), WALL, FLOOR, dead_at=10.5), [])

    def test_turning_back_before_the_far_face_is_not_a_passage(self):
        rows = walk(72.6, x1=-62.75)
        rows += [[rows[-1][0] + .2 * i, -62.75 - .5 * i, 72.6, .4, 0.0] for i in range(1, 6)]
        self.assertEqual(bc.passages_through(rows, WALL, FLOOR), [])

    def test_short_panels_are_skipped(self):
        wall = dict(WALL, b=[-62.77, 73.0])
        wall["length"] = bc.wall_axis(wall)[0]
        self.assertEqual(bc.passages_through(walk(73.6), wall, FLOOR), [])

    def test_run_of_exactly_one_point_two_seconds_is_accepted(self):
        # 114.42 -> 115.62 is 1.2 s, but the subtraction gives 1.2000000000000028.
        rows = [[round(114.42 + i * .2, 3), round(-63.27 + i * .15, 3), 72.6, .4, 0.0] for i in range(7)]
        found = bc.passages_through(rows, WALL, FLOOR)
        self.assertEqual(len(found), 1)
        self.assertEqual(found[0]["began"], 114.42)


class OwnerFieldTests(unittest.TestCase):
    @staticmethod
    def record(kind, length, offset, prev, ident=0x0102030405060708):
        r = bytearray(length)
        r[:4] = extract.REC_MAGIC
        r[4:6] = bytes.fromhex(kind)
        r[offset - 1] = prev
        r[offset:offset + 8] = struct.pack("<Q", ident)
        return bytes(r)

    def test_c003_throw_and_hard_breach_forms(self):
        for length, prev in ((47, 2), (55, 6), (48, 10)):
            r = self.record("c003", length, 39, prev)
            self.assertEqual(bc.owner_offset(r), 39, (length, prev))

    def test_unknown_type_byte_is_rejected(self):
        self.assertIsNone(bc.owner_offset(self.record("c003", 55, 39, 7)))

    def test_c007_forms(self):
        self.assertEqual(bc.owner_offset(self.record("c007", 53, 40, 14)), 40)   # len - 13, prev 14
        long_form = bytearray(self.record("c007", 70, 57, 14))
        long_form[-1] = 1
        self.assertEqual(bc.owner_offset(bytes(long_form)), 57)
        self.assertEqual(bc.owner_offset(self.record("c007", 49, 40, 10)), 40)

    def test_length_window(self):
        self.assertFalse(bc.owner_key_ok("c003", 46, 39, 2))
        self.assertFalse(bc.owner_key_ok("c003", 101, 39, 2))
        self.assertTrue(bc.owner_key_ok("c003", 100, 39, 2))

    def test_owner_key_ok_matches_tally_keys(self):
        self.assertTrue(bc.owner_key_ok("c003", 55, 39, 6))
        self.assertFalse(bc.owner_key_ok("c003", 55, 40, 6))
        self.assertFalse(bc.owner_key_ok("c001", 31, 23, 2))


class LifetimeTests(unittest.TestCase):
    ID = 0x1122334455667788  # synthetic, not a roster id

    def inventory(self, subtype=b"\xe5\x00", length=46):
        r = bytearray(length)
        r[:4] = extract.REC_MAGIC
        r[4:6] = b"\xc0\x1f"
        r[42] = 1
        r[43:45] = subtype
        return bytes(r)

    def position(self, x, y, z, owner=True, prev=6):
        r = bytearray(55)
        r[:4] = extract.REC_MAGIC
        r[4:6] = b"\xc0\x03"
        r[6:18] = struct.pack("<3f", x, y, z)
        if owner:
            r[38] = prev
            r[39:47] = struct.pack("<Q", self.ID)
        return bytes(r)

    def test_owner_and_layout_from_one_lifetime(self):
        players = [dict(id=1), dict(id=self.ID)]
        records = [(10, 5, 0, self.inventory()), (20, 5, 0, self.position(-62.89, 73.69, 1.26)),
                   (30, 5, 0, extract.FRAME_RECORD_TAGS[3])]
        life, invalid, tally, seen, ids = bc.object_lifetimes(records, players)
        item = life[(5, 0)]
        self.assertEqual(item["layout"], "c01f.46.e500")
        self.assertEqual(item["end"], 30)
        self.assertEqual(item["refs"]["c003.55@39/6"], {1})
        self.assertEqual(item["fields"]["match"], 1)
        self.assertEqual(tally[("c003", 55, 39, 6)], 1)
        self.assertFalse(invalid)

    def test_creation_tag_after_data_starts_a_new_lifetime(self):
        players = [dict(id=self.ID)]
        records = [(10, 5, 0, self.inventory()), (20, 5, 0, self.position(-60, 70, 1)),
                   (30, 5, 0, extract.FRAME_RECORD_TAGS[1] + bytes(10)), (31, 5, 0, self.inventory(b"\x68\x00", 45)),
                   (40, 5, 0, self.position(-50, 80, 1, owner=False))]
        life, _, _, _, _ = bc.object_lifetimes(records, players)
        self.assertEqual(life[(5, 0)]["points"][0][1][0], -60)
        self.assertEqual(life[(5, 1)]["layout"], "c01f.45.6800")
        self.assertEqual(len(life[(5, 1)]["points"]), 1)

    def test_origin_placeholder_and_unlayouted_handles_are_skipped(self):
        players = [dict(id=self.ID)]
        records = [(10, 7, 0, self.position(-60, 70, 1)),                       # no inventory layout
                   (10, 8, 0, self.inventory()), (11, 8, 0, self.position(.1, .1, 1))]  # placeholder
        life, _, _, _, _ = bc.object_lifetimes(records, players)
        self.assertFalse(life[(7, 0)]["points"])
        self.assertFalse(life[(8, 0)]["points"])

    def test_compress_points_keeps_moves_and_last(self):
        pts = [(i, (0.0, 0.0, 0.0)) for i in range(10)] + [(10, (1.0, 0.0, 0.0)), (11, (1.0, 0.0, 0.0))]
        kept = bc.compress_points(pts)
        self.assertEqual([p[0] for p in kept], [0, 10, 11])


class ShotClusterTests(unittest.TestCase):
    WALLS = {"1F": [dict(WALL, id="1F#0")]}
    FLOORS = [FLOOR]

    def shots(self, times, y=72.6, heading=0.0):
        return [dict(owner="a", time=t, x=-64.5, y=y, z=.4, heading=heading, pitch=0.0) for t in times]

    def test_three_shots_make_one_cluster_for_a_long_spray(self):
        clusters = bc.shot_clusters(self.shots([1, 1.1, 1.2, 1.3, 1.4, 1.5, 1.6]), self.WALLS, self.FLOORS, lambda n, t: True)
        self.assertEqual(len(clusters), 1)
        self.assertEqual(clusters[0]["owner"], "a")
        self.assertAlmostEqual(clusters[0]["along"], 74.24 - 72.6, delta=.01)

    def test_two_shots_are_not_a_cluster(self):
        self.assertEqual(bc.shot_clusters(self.shots([1, 1.1]), self.WALLS, self.FLOORS, lambda n, t: True), [])

    def test_slow_shots_are_not_a_cluster(self):
        self.assertEqual(bc.shot_clusters(self.shots([1, 2, 3, 4]), self.WALLS, self.FLOORS, lambda n, t: True), [])

    def test_dead_shooter_is_ignored(self):
        self.assertEqual(bc.shot_clusters(self.shots([1, 1.1, 1.2]), self.WALLS, self.FLOORS, lambda n, t: False), [])

    def test_solid_walls_do_not_count(self):
        walls = {"1F": [dict(WALL, id="1F#0", kind="solid")]}
        self.assertEqual(bc.shot_clusters(self.shots([1, 1.1, 1.2]), walls, self.FLOORS, lambda n, t: True), [])


class MapHelperTests(unittest.TestCase):
    def test_published_open_is_geometric(self):
        floor = dict(spans=[dict(a=[-70.0, 74.0], b=[-55.0, 74.0], open=[7.0, 8.0])])   # a long pre-partition trace
        self.assertTrue(bc.published_open(floor, -62.77, 74.1))
        self.assertFalse(bc.published_open(floor, -62.77, 75.0))     # too far off the line
        self.assertFalse(bc.published_open(floor, -66.0, 74.0))      # outside the open interval

    def test_owner_drops_shared_ids_and_role_conflicts(self):
        roster = [dict(name="a", operator="Striker", role="STRIKER", team=0, id=111),
                  dict(name="b", operator="Zofia", role="ZOFIA", team=0, id=222),
                  dict(name="c", operator="Ace", role="THATCHER", team=0, id=333),
                  dict(name="d", operator="Ash", role=None, team=0, id=444)]
        ref = lambda slot: dict(refs={"c003.55@39/6": [slot]})
        self.assertEqual(bc.owner_of(ref(0), roster)["name"], "a")
        self.assertIn("conflict", bc.owner_of(ref(2), roster))
        self.assertTrue(bc.owner_of(ref(3), roster)["noRole"])
        self.assertEqual(bc.owner_of(dict(refs={"c003.55@40/6": [0]}), roster), dict(unlinkedRefs=[0]))
        bc.WEAK_IDS = frozenset({222})
        try:
            self.assertEqual(bc.owner_of(ref(1), roster), dict(weak=[1]))
        finally:
            bc.WEAK_IDS = frozenset()

    def test_floor_at_uses_band_and_tolerance(self):
        floors = [FLOOR, dict(name="2F", zBase=4.3, zBand=[1.3, 6.3])]
        self.assertEqual(bc.floor_at(floors, .4)["name"], "1F")
        self.assertIsNone(bc.floor_at(floors, 1.4))   # in the 2F band but 2.9 m above its base


if __name__ == "__main__":
    unittest.main()
