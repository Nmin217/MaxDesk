"""tools/lidar_ports.py: USB port from a udev path, the rules file, clash checks."""
import os
import sys
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..', '..', 'tools'))
import lidar_ports as lp  # noqa: E402


class LidarPorts(unittest.TestCase):
    def test_port_from_path(self):
        p = '/devices/platform/axi/1000120000.pcie/1f00200000.usb/xhci-hcd.0/usb1/1-1/1-1.2/1-1.2:1.0/ttyUSB0/tty/ttyUSB0'
        self.assertEqual(lp.port_from_path(p), '1-1.2:1.0')
        self.assertEqual(lp.port_from_path('/devices/pci/usb3/3-1/3-1.4/3-1.4.2/3-1.4.2:1.0/ttyUSB1/tty/ttyUSB1'), '3-1.4.2:1.0')
        self.assertIsNone(lp.port_from_path('/devices/virtual/tty/ttyS0'))

    def test_rules(self):
        t = lp.rules_text([('low_fl', '1-1.2:1.0'), ('high_bl', '3-1:1.0')])
        self.assertIn('SUBSYSTEM=="tty", KERNELS=="1-1.2:1.0", SYMLINK+="lidar_low_fl"', t)
        self.assertIn('SYMLINK+="lidar_high_bl"', t)

    def test_clashes(self):
        self.assertEqual(lp.check_pairs([('a', '1-1:1.0'), ('b', '1-2:1.0')]), [])
        self.assertTrue(lp.check_pairs([('a', '1-1:1.0'), ('b', '1-1:1.0')]))
        self.assertTrue(lp.check_pairs([('a', None)]))


if __name__ == '__main__':
    unittest.main()
