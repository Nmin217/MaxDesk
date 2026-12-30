"""robot/pi/lidar_rplidar.py: the RPLIDAR reader (standard SCAN protocol), on byte streams and a pretend serial port."""
import json
import os
import subprocess
import sys
import time
import unittest

REPO = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
sys.path.insert(0, os.path.join(REPO, "robot", "pi"))
import lidar_rplidar as lr  # noqa: E402


def node(angle_deg, dist_m, start=False, quality=15):
    """One 5-byte measurement node, as the LiDAR sends it."""
    q6 = int(round(angle_deg * 64)) & 0x7FFF
    d4 = int(round(dist_m * 1000 * 4)) & 0xFFFF
    s = 1 if start else 0
    return bytes([(quality << 2) | ((s ^ 1) << 1) | s, ((q6 & 0x7F) << 1) | 1, q6 >> 7, d4 & 0xFF, d4 >> 8])


def revolution(dist_of=lambda a: 2.0, step=0.5):
    out = bytearray()
    a = 0.0
    first = True
    while a < 360:
        out += node(a, dist_of(a), start=first)
        first = False
        a += step
    return bytes(out)


class TestDecode(unittest.TestCase):
    def test_node_round_trip(self):
        start, q, a, d = lr.decode_node(node(123.45, 3.21, start=True, quality=40))
        self.assertEqual((start, q), (1, 40))
        self.assertAlmostEqual(a, 123.45, places=1)
        self.assertAlmostEqual(d, 3.21, places=3)

    def test_bad_check_bits_are_refused(self):
        b = bytearray(node(10, 1))
        b[1] &= 0xFE                     # check bit cleared
        self.assertIsNone(lr.decode_node(bytes(b)))
        b = bytearray(node(10, 1))
        b[0] |= 0x03                     # S and not-S both set
        self.assertIsNone(lr.decode_node(bytes(b)))


class TestAssembler(unittest.TestCase):
    def test_a_revolution_is_handed_over_when_the_next_one_starts(self):
        asm = lr.ScanAssembler()
        self.assertEqual(asm.feed(revolution()), [])          # still collecting
        done = asm.feed(node(0, 2.0, start=True))
        self.assertEqual(len(done), 1)
        raw, pts = done[0]
        self.assertEqual(raw, 720)
        self.assertEqual(len(pts), 360)                       # thinned to one per degree
        self.assertTrue(all(abs(d - 2.0) < 1e-3 for _, d in pts))

    def test_c1_flags_the_new_turn_just_before_zero_and_turns_are_not_split(self):
        # The real C1 sets the start flag at ~358 degrees, a few points before the angle wraps to 0 (2026-12-11).
        def c1_turn(step=0.72):
            out, a = bytearray(), 358.0
            out += node(a, 2.0, start=True)
            for k in range(1, 500):
                out += node((a + k * step) % 360, 2.0)
            return bytes(out)
        asm = lr.ScanAssembler()
        done = asm.feed(c1_turn() + c1_turn() + c1_turn() + node(358.0, 2.0, start=True))
        self.assertEqual([raw for raw, _ in done], [500, 500, 500])

    def test_a_lost_start_flag_is_covered_by_the_angle_wrap(self):
        asm = lr.ScanAssembler()
        second = bytearray(revolution())
        second[:5] = node(0, 2.0, start=False)                # its start flag corrupted away
        done = asm.feed(revolution() + bytes(second) + node(0, 2.0, start=True))
        self.assertEqual([raw for raw, _ in done], [720, 720])

    def test_the_partial_turn_before_the_first_start_flag_is_dropped(self):
        asm = lr.ScanAssembler()
        partial = b''.join(node(a, 1.0) for a in range(200, 360))
        done = asm.feed(partial + revolution() + node(0, 2.0, start=True))
        self.assertEqual(len(done), 1)
        self.assertTrue(all(abs(d - 2.0) < 1e-3 for _, d in done[0][1]))

    def test_junk_bytes_and_split_reads_resync(self):
        asm = lr.ScanAssembler()
        stream = b'\x00\xff\x13' + revolution() + b'\x42' + revolution() + node(0, 2.0, start=True)
        done = []
        for i in range(0, len(stream), 7):                    # arrives in odd-sized pieces
            done += asm.feed(stream[i:i + 7])
        self.assertGreaterEqual(len(done), 2)
        self.assertGreater(len(done[-1][1]), 350)

    def test_no_reading_and_nearest_per_degree(self):
        asm = lr.ScanAssembler()
        body = node(0, 2.0, start=True) + node(10.2, 0.0) + node(20.1, 3.0, quality=0) + node(30.1, 4.0) + node(30.7, 1.5)
        done = asm.feed(body + node(0, 2.0, start=True))
        pts = done[0][1]
        self.assertEqual([int(a) for a, _ in pts], [0, 30])  # no distance / no quality dropped
        self.assertAlmostEqual(pts[1][1], 1.5)                 # nearest in the 30-31 degree slot


class TestSerialPort(unittest.TestCase):
    def test_unit_on_a_pretend_port_sends_stop_and_scan_then_reads_scans(self):
        master, slave = os.openpty()
        path = os.ttyname(slave)
        u = lr.Unit('low_fl', path, 115200)
        self.assertIsNone(u.start(time.monotonic()))
        time.sleep(0.05)
        sent = os.read(master, 64)
        self.assertEqual(sent, lr.CMD_STOP + lr.CMD_SCAN)
        os.write(master, b'\x01\x02' + lr.SCAN_DESCRIPTOR + revolution() + node(0, 2.0, start=True))
        time.sleep(0.05)
        scans = []
        for _ in range(20):
            got, err = u.read(time.monotonic())
            self.assertIsNone(err)
            scans += got
            if scans:
                break
            time.sleep(0.01)
        self.assertEqual(len(scans), 1)
        self.assertEqual(len(scans[0][1]), 360)
        u.close(); os.close(master); os.close(slave)

    def test_port_gone_closes_and_reopens_instead_of_spinning(self):
        # 2026-12-23, Pi 5: the USB hub re-connected, the LiDAR's ttyUSB0 vanished and reads returned b'' forever:
        # the reader spun at 90 % CPU and never reopened. End of file must close the unit and schedule a reopen.
        r, w = os.pipe()
        os.close(w)                       # the other end is gone: reads give b''
        u = lr.Unit('low_fl', '/dev/whatever', 460800)
        u.fd = r
        now = time.monotonic()
        scans, err = u.read(now)
        self.assertEqual(scans, [])
        self.assertIn('reopening', err)
        self.assertIsNone(u.fd, 'closed')
        self.assertGreater(u.retry_at, now)

    def test_port_that_vanishes_while_being_opened_is_tried_again(self):
        # 2026-12-30: the hub dropped out in the middle of start(); termios.error (not an OSError) ended the reader.
        from unittest import mock
        for call in ('tcgetattr', 'tcflush'):
            master, slave = os.openpty()
            path = os.ttyname(slave)
            before = len(os.listdir('/proc/self/fd'))
            u = lr.Unit('x', path, 460800)
            with mock.patch.object(lr.termios, call, side_effect=lr.termios.error(5, 'Input/output error')):
                self.assertIn('cannot open', u.start(10.0))
            self.assertIsNone(u.fd)
            self.assertEqual(len(os.listdir('/proc/self/fd')), before, 'the port is not left open')
            self.assertEqual(u.retry_at, 11.0)
            self.assertIsNone(u.start(11.0), 'the next try works')
            u.close(); os.close(master); os.close(slave)

    def test_missing_port_reports_a_plain_error(self):
        u = lr.Unit('low_br', '/dev/does-not-exist', 460800)
        err = u.start(time.monotonic())
        self.assertIn('cannot open /dev/does-not-exist', err)


class TestProcess(unittest.TestCase):
    def test_sim_mode_prints_scans_and_exits_when_stdin_closes(self):
        p = subprocess.Popen([sys.executable, '-B', os.path.join(REPO, 'robot', 'pi', 'lidar_rplidar.py'), '--sim',
                              '--unit', 'low_fl=', '--unit', 'low_br='], stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True)
        ready = json.loads(p.stdout.readline())
        self.assertEqual(ready['units'], ['low_fl', 'low_br'])
        names = {json.loads(p.stdout.readline())['unit'] for _ in range(4)}
        self.assertEqual(names, {'low_fl', 'low_br'})
        p.stdin.close()
        self.assertEqual(p.wait(timeout=5), 0)
        p.stdout.close()


if __name__ == '__main__':
    unittest.main()
