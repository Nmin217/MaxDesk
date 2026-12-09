"""tools/battery_log.py: decodes battery volts / amps from real captured SPARK frames into CSV rows (listen only)."""
import datetime
import os
import sys
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', '..', 'tools'))
import battery_log  # noqa: E402

FIXTURE = os.path.join(HERE, 'fixtures', 'fw25_selftest_FL.log')


class TestBatteryLog(unittest.TestCase):
    def frames(self):
        with open(FIXTURE) as f:
            for line in f:
                if line.startswith('#'):
                    continue
                cid, data = line.split()[2].split('#')
                yield int(cid, 16), bytes.fromhex(data)

    def test_captured_frames_give_the_battery_voltage(self):
        decode, win = battery_log.decoder(25), battery_log.Window()
        for cid, data in self.frames():
            r = decode(cid, data)
            if r:
                win.add(*r)
        row = dict(zip(battery_log.Window.HEADER, win.row(datetime.datetime(2026, 11, 25, tzinfo=datetime.timezone.utc), 5)))
        self.assertEqual(row['sparks_heard'], 2, 'FL drive + turn are in the fixture')
        self.assertTrue(12.5 < row['volts_avg'] < 13.5, row)          # the capture read 13.1 V
        self.assertLessEqual(row['volts_min'], row['volts_avg'])
        self.assertLessEqual(row['volts_avg'], row['volts_max'])
        self.assertGreater(row['frames'], 100)
        self.assertGreaterEqual(row['amps_total'], 0)
        self.assertLessEqual(row['battery_amps_est'], row['amps_total'] + 1e-9, 'battery current <= motor current')

    def test_battery_current_is_motor_current_times_duty(self):
        win = battery_log.Window()
        win.add(1, {'volts': 12.0, 'amps': 20.0, 'duty': 0.5, 'temp': 30})
        win.add(2, {'volts': 12.0, 'amps': 10.0, 'duty': -1.0, 'temp': 31})
        row = dict(zip(battery_log.Window.HEADER, win.row(datetime.datetime.now(datetime.timezone.utc), 1, 0.25)))
        self.assertEqual(row['amps_total'], 30.0)
        self.assertEqual(row['battery_amps_est'], 20.0)      # 20 x 0.5 + 10 x 1.0
        self.assertEqual(row['watts_est'], 240.0)
        self.assertEqual(row['wh_used_est'], 0.25)
        self.assertEqual(row['temp_max_c'], 31)

    def test_other_frames_are_ignored_and_an_empty_window_is_blank(self):
        decode = battery_log.decoder(25)
        self.assertIsNone(decode(0x01011840, bytes(8)))                     # roboRIO heartbeat
        self.assertIsNone(decode(0x02050000 | (46 << 10) | (2 << 6) | 1, bytes(8)))   # encoder status
        row = battery_log.Window().row(datetime.datetime.now(datetime.timezone.utc), 10)
        self.assertEqual(row[3], 0)
        self.assertEqual(row[4], '')


if __name__ == '__main__':
    unittest.main()
