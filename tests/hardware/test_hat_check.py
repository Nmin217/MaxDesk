"""Tests for tools/can/hat_check.py's plain helpers (no Pi or HAT needed): python tests/hardware/test_hat_check.py"""
import os
import sys
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..', '..', 'tools', 'can'))
import hat_check as h  # noqa: E402

LINK_UP = """3: can0: <NOARP,UP,LOWER_UP,ECHO> mtu 16 qdisc pfifo_fast state UP mode DEFAULT group default qlen 10
    link/can  promiscuity 0 minmtu 0 maxmtu 0
    can state ERROR-ACTIVE (berr-counter tx 0 rx 0) restart-ms 100
	  bitrate 1000000 sample-point 0.750
	  re-started bus-errors arbit-lost error-warn error-pass bus-off
	  0          3          0          0          0          0
"""
LINK_DOWN = """3: can0: <NOARP,ECHO> mtu 16 qdisc noop state DOWN mode DEFAULT group default qlen 10
    link/can  promiscuity 0 minmtu 0 maxmtu 0
    can state STOPPED restart-ms 0
"""


def spark(api, num):   # SPARK (type 2, REV = 5) frame ID
    return 2 << 24 | 5 << 16 | api << 6 | num


class HatCheck(unittest.TestCase):
    def test_overlay_found_and_commented_ignored(self):
        self.assertIsNone(h.find_overlay('#dtoverlay=mcp251xfd,spi0-0,interrupt=25\n'))
        self.assertEqual(h.find_overlay('dtparam=spi=on\ndtoverlay=mcp251xfd,spi0-0,oscillator=40000000,interrupt=25\n'),
                         'dtoverlay=mcp251xfd,spi0-0,oscillator=40000000,interrupt=25')
        self.assertTrue(h.spi_on('dtparam=spi=on'))
        self.assertFalse(h.spi_on('#dtparam=spi=on'))

    def test_interrupt_pin_clashes(self):
        self.assertEqual(h.overlay_int_gpio(h.overlay_line(24)), 24)
        self.assertIsNone(h.pin_clash(25))
        self.assertIn('e-stop', h.pin_clash(27))
        self.assertIn('SPI', h.pin_clash(8))

    def test_parse_link(self):
        up = h.parse_link(LINK_UP)
        self.assertTrue(up['up'])
        self.assertEqual((up['state'], up['bitrate'], up['fd']), ('ERROR-ACTIVE', 1000000, False))
        self.assertEqual(up['errors']['bus_errors'], 3)
        down = h.parse_link(LINK_DOWN)
        self.assertFalse(down['up'])
        self.assertIsNone(down['bitrate'])

    def test_all_eight_sparks_and_pdh(self):
        heard = h.classify({**{spark(0x60, i): 50 for i in range(1, 9)}, (8 << 24 | 5 << 16 | 1): 20})
        ok, lines = h.verdict(heard)
        self.assertTrue(ok)
        self.assertEqual(sum(l.startswith('  OK   SPARK') for l in lines), 8)

    def test_missing_spark_and_roborio(self):
        heard = h.classify({**{spark(0x60, i): 50 for i in (1, 2, 3, 4, 5, 6, 8)}, 0x01011840: 40})
        ok, lines = h.verdict(heard)
        self.assertFalse(ok)
        self.assertTrue(any('SPARK 7 (RR drive) not heard' in l for l in lines))
        self.assertTrue(any('roboRIO' in l for l in lines))


if __name__ == '__main__':
    unittest.main()
