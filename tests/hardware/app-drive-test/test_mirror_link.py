"""mirror_link.py: the virtual desk's pose changes become the right bench commands (directions measured on the
Pi's dry run 2026-12-09)."""
import math
import unittest

import mirror_link as m


def pose(x, y, deg):
    return {'x': x, 'y': y, 'theta': math.radians(deg)}


class TestDirections(unittest.TestCase):
    def test_measured_moves(self):
        # at heading 0: stick up moved dy -0.38 in 1.5 s -> forward; stick right moved dx +0.41 -> right (= -left)
        f, l, w = m.chassis_from_poses(pose(5, 5, 0), pose(5, 4.62, 0), 1.5)
        self.assertGreater(f, 0.2); self.assertAlmostEqual(l, 0, 6); self.assertAlmostEqual(w, 0, 6)
        f, l, w = m.chassis_from_poses(pose(5, 5, 0), pose(5.41, 5, 0), 1.5)
        self.assertAlmostEqual(f, 0, 6); self.assertLess(l, -0.2)
        # at heading ~90: stick down (back) moved dx -0.39 -> backward
        f, l, w = m.chassis_from_poses(pose(5, 5, 88.7), pose(4.61, 5.01, 88.7), 1.5)
        self.assertLess(f, -0.2); self.assertLess(abs(l), 0.02)

    def test_turn_right_is_clockwise(self):
        # 'turn right' grew theta by 89 deg in 1.5 s -> negative counter-clockwise rate
        f, l, w = m.chassis_from_poses(pose(5, 5, 0), pose(5, 5, 88.9), 1.5)
        self.assertLess(w, -0.9)
        f, l, w = m.chassis_from_poses(pose(5, 5, 350), pose(5, 5, 10), 1.0)   # through 0: +20 deg, not -340
        self.assertAlmostEqual(w, -math.radians(20), 6)

    def test_command_scaling_clamp_and_deadband(self):
        self.assertEqual(m.command(0.4, 0, 0), (0.5, 0.0, 0.0))
        self.assertEqual(m.command(5, -5, 9), (1.0, -1.0, 1.0))
        self.assertEqual(m.command(0.01, 0, 0.01), (0.0, 0.0, 0.0))
        self.assertEqual(m.chassis_from_poses(pose(0, 0, 0), pose(1, 1, 0), 0), (0.0, 0.0, 0.0))


class TestMirror(unittest.TestCase):
    def run_mirror(self, post_every, reads=40, speed=0.4):
        """Virtual desk going forward at `speed`; the Pi posts a new state every `post_every` reads (20 Hz reads)."""
        mr, out, t_virt = m.Mirror(), [], 0.0
        for i in range(reads):
            wall = i * 0.05
            if i % post_every == 0:
                t_virt = wall
            out.append(mr.update(wall, t_virt, pose(5, 5 - speed * t_virt, 0)))
        return out

    def test_reads_without_a_new_state_repeat_the_command_no_stop(self):
        out = self.run_mirror(post_every=3)[10:]
        self.assertTrue(all(o is not None for o in out), 'never Stop between posts')
        xs = [o[0] for o in out]
        self.assertGreater(min(xs), 0.4); self.assertLess(max(xs) - min(xs), 0.05, 'steady, no go-stop-go')

    def test_stops_when_the_pi_goes_quiet(self):
        mr = m.Mirror()
        for i in range(10):
            mr.update(i * 0.05, i * 0.05, pose(5, 5 - 0.02 * i, 0))
        self.assertIsNotNone(mr.update(0.45 + 0.2, 0.45, pose(5, 4.82, 0)))   # 0.2 s gap: still holding
        self.assertIsNone(mr.update(0.45 + 0.3, 0.45, pose(5, 4.82, 0)))      # 0.3 s: Stop

    def test_follows_again_after_the_virtual_desk_restarts(self):
        mr = m.Mirror()
        for i in range(10):
            mr.update(i * 0.05, 300 + i * 0.05, pose(5, 5 - 0.02 * i, 0))
        out = None
        for i in range(10):   # the Pi restarted: its clock starts again near 0, desk driving forward
            out = mr.update(1 + i * 0.05, 0.1 + i * 0.05, pose(2, 2 - 0.02 * i, 0))
        self.assertIsNotNone(out)
        self.assertGreater(out[0], 0.3)

    def test_no_flicker_when_nearly_still(self):
        mr, outs = m.Mirror(), []
        for i in range(40):   # creeping at 0.03 m/s with 1 mm jitter: stays at zero
            outs.append(mr.update(i * 0.05, i * 0.05, pose(5 + (0.001 if i % 2 else 0), 5 - 0.0015 * i, 0)))
        self.assertTrue(all(o[0] == 0 and o[1] == 0 for o in outs if o))


class TestBattery(unittest.TestCase):
    def test_battery_body(self):
        self.assertEqual(m.battery_body([12.456, 3.21]), {'volts': 12.46, 'amps': 3.2, 'source': 'roboRIO'})
        self.assertEqual(m.battery_body([12.4, float('nan')])['amps'], None)
        self.assertIsNone(m.battery_body([]))
        self.assertIsNone(m.battery_body([0.0, 1.0]))   # roboRIO not reading yet


class TestWheels(unittest.TestCase):
    def test_wheels_body(self):
        b = m.wheels_body(['FL', 'FR'], [10.0, 0.5, 3.0, 1.0, 31.0, 0, 1, 1] + [0.0, 0.0, 0.0, 0.0, 30.0, 0, 0, 0])
        fl, fr = b['wheels']
        self.assertEqual((fl['name'], fl['angleDeg'], fl['driveMps'], fl['faults'], fl['present']),
                         ('FL', 10.0, 0.5, ['steering jammed'], True))
        self.assertEqual((fr['present'], fr['faults']), (False, []))
        self.assertIsNone(m.wheels_body(['FL'], [1.0, 2.0]))


if __name__ == '__main__':
    unittest.main()
