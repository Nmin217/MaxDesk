"""tools/lidar_room.py: the room snapshot's map (2026-12-23)."""
import os
import sys
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'tools'))
import lidar_room as lr  # noqa: E402


def wall_turn(extra=()):
    # a square room: walls 2 m ahead, 1.5 m right, 1 m behind, 3 m left (one point per degree)
    import math
    pts = []
    for deg in range(360):
        a = math.radians(deg)
        s, c = math.sin(a), math.cos(a)
        ds = [d for d in (2.0 / c if c > 1e-6 else None, -1.0 / c if c < -1e-6 else None,
                          1.5 / s if s > 1e-6 else None, -3.0 / s if s < -1e-6 else None) if d]
        pts.append([deg, min(ds)])
    return pts + list(extra)


class TestRoomMap(unittest.TestCase):
    def test_steady_walls_and_a_passer_by(self):
        turns = [wall_turn() for _ in range(10)]
        turns[3] = wall_turn([[45.0, 0.8]])                  # someone walking past, seen in 1 turn of 10
        steady, other, n = lr.build_map(turns)
        self.assertEqual(n, 10)
        x, y = lr.xy(45.0, 0.8)
        cell = (round(x / lr.CELL_M), round(y / lr.CELL_M))
        self.assertIn(cell, other)
        self.assertNotIn(cell, steady)
        d = lr.wall_distances(steady)
        self.assertAlmostEqual(d['ahead (0 mark)'], 2.0, delta=0.05)
        self.assertAlmostEqual(d['right'], 1.5, delta=0.05)
        self.assertAlmostEqual(d['behind'], 1.0, delta=0.05)
        self.assertAlmostEqual(d['left'], 3.0, delta=0.05)

    def test_too_close_and_no_reading_are_ignored(self):
        steady, other, _ = lr.build_map([[[0, 0.05], [10, 0], [20, 1.0]]] * 3)
        self.assertEqual(len(steady), 1)
        self.assertEqual(other, {})

    def test_picture_is_an_svg(self):
        steady, other, n = lr.build_map([wall_turn()] * 4)
        s = lr.svg(steady, other, n)
        self.assertTrue(s.startswith('<svg') and s.endswith('</svg>'))
        self.assertIn('0° mark', s)

    def test_turned_picture_has_the_labels(self):
        steady, other, n = lr.build_map([wall_turn()] * 4)
        s = lr.svg(steady, other, n, up_deg=270, labels=[(0, 1.5, 'tool chest')])
        self.assertIn('tool chest', s)
        self.assertIn('match the photo', s)


if __name__ == '__main__':
    unittest.main()
