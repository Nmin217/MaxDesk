"""tools/lidar_one.py: direction sectors and a short run against the pretend unit."""
import os
import subprocess
import sys
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..', '..', 'tools'))
import lidar_one  # noqa: E402


class LidarOne(unittest.TestCase):
    def test_sectors(self):
        pts = [[0.5, 2.0], [355.0, 1.5], [91.0, 0.3], [185.0, 3.0], [270.0, 0.8], [45.0, 0.1], [0.0, 0.0]]
        near = lidar_one.nearest_by_direction(pts)
        self.assertEqual(near['ahead'], 1.5)       # 355 deg counts as ahead; 45 deg is outside every sector
        self.assertEqual(near['right'], 0.3)
        self.assertEqual(near['behind'], 3.0)
        self.assertEqual(near['left'], 0.8)        # 0 m readings ignored

    def test_nothing_seen(self):
        self.assertIsNone(lidar_one.nearest_by_direction([[90.0, 1.0]])['ahead'])
        self.assertIn('ahead   -  ', lidar_one.summary_line(10, 400, {'ahead': None, 'right': 1, 'behind': 1,
                                                                        'left': 1}))

    def test_sim_run(self):
        tool = os.path.join(os.path.dirname(__file__), '..', '..', 'tools', 'lidar_one.py')
        r = subprocess.run([sys.executable, tool, '--sim', '--seconds', '2.5'], capture_output=True, text=True,
                           timeout=30)
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        self.assertIn('turns/s', r.stdout)


if __name__ == '__main__':
    unittest.main()
