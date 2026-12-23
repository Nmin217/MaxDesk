"""robot/pi/spark_can.py --firmware 25: against frames from the 2026-11-25 capture and the pretend SPARKs.

What the capture proves: the status layouts and units, and what the roboRIO sends (FRC heartbeat, duty cycle).
What it can't prove: that the SPARKs move for the Pi. That needs the supervised bench test in robot/pi/README.md.
"""
import datetime
import json
import math
import os
import struct
import subprocess
import sys
import unittest

REPO = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
sys.path.insert(0, os.path.join(REPO, "robot", "pi"))
import spark_can as sc  # noqa: E402

FIXTURE = os.path.join(os.path.dirname(__file__), "fixtures", "fw25_selftest_FL.log")


def status_id(n, dev):
    return 0x02050000 | (46 << 10) | (n << 6) | dev


class Rig:
    def __init__(self, ids=(1, 2), **sim_kw):
        self.sim = sc.SimBus(ids=ids, firmware=25, **sim_kw)
        self.lines = []
        self.h = sc.Helper(self.sim.send, self.lines.append, lambda: self.sim.t, firmware=25)

    def cfg(self, dev, kind, **kw):
        self.h.command({'op': 'config', 'id': dev, 'kind': kind, **kw})

    def run(self, seconds, every=None):
        for _ in range(int(round(seconds / sc.TICK_S))):
            if every:
                every()
            self.sim.step(sc.TICK_S)
            for can_id, data in self.sim.read_all():
                self.h.frame(can_id, data)
            self.h.tick()


class TestCapturedFrames(unittest.TestCase):
    """Single frames copied from the capture, decoded by hand in docs/captures/...-NOTES.md."""

    def test_status0_turn_spark_pushing_hard(self):
        # SPARK 2 at 335.37 s: steering mid-move
        dev, n, f = sc.decode_status25(status_id(0, 2), bytes.fromhex('e130e2f523182000'))
        self.assertEqual((dev, n), (2, 0))
        self.assertAlmostEqual(f['duty'], 0.382, places=3)
        self.assertAlmostEqual(f['volts'], 11.77, places=2)   # battery sagging under the push
        self.assertAlmostEqual(f['amps'], 17.97, places=2)
        self.assertEqual(f['temp'], 24)

    def test_status0_reverse_duty(self):
        _, _, f = sc.decode_status25(status_id(0, 1), bytes.fromhex('54f3820600182000'))
        self.assertAlmostEqual(f['duty'], -0.099, places=3)    # the self test's drive -10 %
        self.assertAlmostEqual(f['volts'], 13.02, places=2)

    def test_absolute_encoder_radians_to_rotations(self):
        r = Rig(ids=())
        r.cfg(2, 'turn')
        r.h.frame(status_id(5, 2), bytes.fromhex('f5a92ab85981c83f'))   # 1.5664 rad, steered to 90 deg
        self.assertAlmostEqual(r.h.devs[2].fields['abs'], 1.5664 / (2 * math.pi), places=4)

    def test_drive_metres_to_motor_rotations(self):
        r = Rig(ids=())
        r.cfg(1, 'drive')
        r.h.frame(status_id(2, 1), bytes.fromhex('33badc3e4b554a3e'))   # 0.4311 m/s, 0.1976 m
        f = r.h.devs[1].fields
        self.assertAlmostEqual(f['pos'], 0.1976 / sc.MAXSWERVE_DRIVE_M_PER_ROT, places=2)
        self.assertAlmostEqual(f['vel'], 0.4311 / sc.MAXSWERVE_DRIVE_M_PER_ROT * 60, delta=1)
        self.assertAlmostEqual(sc.MAXSWERVE_DRIVE_M_PER_ROT, 0.04715, places=5)

    def test_not_a_status_frame(self):
        self.assertIsNone(sc.decode_status25(0x02050082, bytes(8)))            # a duty command, class 0
        self.assertIsNone(sc.decode_status25(sc.arb_id(sc.API_STATUS[5], 2), bytes(8)))   # firmware 24 layout
        self.assertIsNone(sc.decode_status25(0x08051808, bytes(8)))            # the PDH

    def test_heartbeat_matches_the_roborio_enabled_byte(self):
        self.assertEqual(sc.FRC_HEARTBEAT_ID, 0x01011840)
        self.assertEqual(sc.FRC_HEARTBEAT_FLAGS_ENABLED[0], 0x13)   # captured: 0x13 enabled, 0x01 disabled

    def test_heartbeat_time_of_day_matches_the_roborio(self):
        # Captured roboRIO heartbeats (2026-11-25, 18:43-18:44 EST = 23:43-23:44 UTC): bytes 0-3 are the UTC time.
        utc = datetime.timezone.utc
        for when, hexed in ((datetime.datetime(2026, 11, 25, 23, 43, 57, tzinfo=utc), 'BD7CE6BE010000FF'),
                            (datetime.datetime(2026, 11, 25, 23, 44, 0, tzinfo=utc), 'BD8066BE010000FF'),
                            (datetime.datetime(2026, 11, 25, 23, 44, 4, tzinfo=utc), 'BD8266BE010000FF')):
            self.assertEqual(sc.frc_time_of_day(when), bytes.fromhex(hexed)[:4], when)
        self.assertEqual(sc.frc_heartbeat_enabled(datetime.datetime(2026, 11, 25, 23, 43, 57, tzinfo=utc)),
                         bytes.fromhex('BD7CE6BE130000FF'))


class TestReplay(unittest.TestCase):
    """Five seconds of the real self test (FL module) fed through the helper on the capture's own clock."""

    def setUp(self):
        self.frames = []
        with open(FIXTURE) as f:
            for line in f:
                if line.startswith('#'):
                    continue
                p = line.split()
                cid, data = p[2].split('#')
                self.frames.append((float(p[0].strip('()')), int(cid, 16), bytes.fromhex(data)))
        self.t = 0.0
        self.sent, self.lines = [], []
        self.h = sc.Helper(lambda i, d: self.sent.append((i, d)), self.lines.append, lambda: self.t, firmware=25)
        self.h.command({'op': 'config', 'id': 1, 'kind': 'drive'})
        self.h.command({'op': 'config', 'id': 2, 'kind': 'turn'})

    def play(self, until=None, each=None):
        t0 = self.frames[0][0]
        for t, i, d in self.frames:
            if until is not None and t - t0 > until:
                break
            self.t = t - t0
            if (i >> 16) == 0x0205 and ((i >> 10) & 63) == 0:
                continue   # commands the roboRIO sent: not for the helper
            self.h.frame(i, d)
            if each:
                each(self.t, i, d)

    def test_steering_follows_the_roborio_targets(self):
        t0 = self.frames[0][0]
        targets = []   # (time, target rotations) from the roboRIO's position commands to SPARK 2 (class 0 idx 4)
        for t, i, d in self.frames:
            if i == 0x02050102:
                targets.append((t - t0, struct.unpack_from('<f', d, 0)[0] / (2 * math.pi)))
        self.assertTrue(targets)
        self.play()
        last_t, last_target = targets[-1]
        err = (self.h.devs[2].fields['abs'] - last_target + 0.5) % 1.0 - 0.5
        self.assertLess(abs(err) * 360, 2.0, 'the absolute encoder ends where the roboRIO pointed it')

    def test_drive_turns_like_the_roborio_saw(self):
        pos = []
        self.play(each=lambda t, i, d: pos.append(self.h.devs[1].fields.get('pos', 0.0)) if i == status_id(2, 1) else None)
        moved = max(pos) - min(pos)
        # The roboRIO console said "drive +10%: encoder moved +0.868 m" = 18.4 motor rotations.
        self.assertGreater(moved, 0.8 / sc.MAXSWERVE_DRIVE_M_PER_ROT)
        self.assertLess(moved, 1.0 / sc.MAXSWERVE_DRIVE_M_PER_ROT)
        volts = self.h.devs[1].fields['volts']
        self.assertTrue(12.0 < volts < 13.8, volts)

    def test_refuses_to_enable_with_the_roborio_on_the_bus(self):
        self.play(until=0.5)
        self.h.command({'op': 'hb', 'on': True})
        self.h.command({'op': 'duty', 'id': 1, 'v': 0.1})
        self.h.tick()
        self.assertFalse(any(i == sc.FRC_HEARTBEAT_ID for i, _ in self.sent))
        self.assertTrue(any('roboRIO' in m.get('error', '') for m in self.lines))
        self.assertEqual(self.sent, [], 'not even a duty command while the roboRIO drives')


class TestStatusesEnabled25(unittest.TestCase):
    """2026-12-23 bench: after a power-up with no roboRIO the steering SPARKs don't send status 5 (absolute encoder)
    until asked with Set Statuses Enabled (class 1 index 0: u16 mask, u16 on bits; REV-Specs spark-frames-2.1.0)."""

    def test_frame_layout_matches_the_bench(self):
        # the frame sent by hand on the bench that switched SPARK 2's absolute encoder on was 02050402#20002000
        # (mask 0x20 = status 5); the helper sends the whole set it reads
        cid, data = sc.enc_statuses_enabled(2, (5,))
        self.assertEqual((cid, data.hex()), (0x02050402, '20002000'))
        self.assertEqual(sc.enc_statuses_enabled(2, sc.FW25_STATUSES['turn'])[1].hex(), '27002700')
        self.assertEqual(sc.enc_statuses_enabled(1, sc.FW25_STATUSES['drive'])[1].hex(), '07000700')

    def test_fresh_power_up_gets_its_angles(self):
        r = Rig(ids=(1, 2), fresh_power_up=True)
        r.cfg(1, 'drive')
        r.cfg(2, 'turn')
        r.run(0.9)
        self.assertNotIn('abs', r.h.devs[2].fields, 'no status 5 yet (bench behaviour)')
        self.assertEqual(r.sim.sent, [], 'nothing sent in the first second: still listening for a roboRIO')
        r.run(1.0)
        self.assertIn('abs', r.h.devs[2].fields, 'asked for status 5 and got it')
        self.assertIn('pos', r.h.devs[1].fields, 'drive encoder (status 2) too')
        asks = [i for _, i, _ in r.sim.sent if i in (sc.arb_id(sc.API_SET_STATUSES_ENABLED, 1),
                                                       sc.arb_id(sc.API_SET_STATUSES_ENABLED, 2))]
        self.assertEqual(len(asks), 2, 'asked once each, then quiet once the frames come')

    def test_never_asks_while_a_roborio_is_heard(self):
        r = Rig(ids=(1, 2), fresh_power_up=True)
        r.cfg(1, 'drive')
        r.cfg(2, 'turn')
        r.run(3.0, every=lambda: r.h.frame(sc.FRC_HEARTBEAT_ID, bytes(8)))
        self.assertEqual(r.sim.sent, [], 'a roboRIO owns these SPARKs: hands off')

    def test_asks_again_if_a_spark_reboots(self):
        r = Rig(ids=(2,), fresh_power_up=True)
        r.cfg(2, 'turn')
        r.run(2.0)
        self.assertIn('abs', r.h.devs[2].fields)
        r.sim.devs[2]['on'] = {0, 1, 2}          # it rebooted: status 5 off again
        n = len(r.sim.sent)
        r.run(1.5)
        self.assertGreater(len(r.sim.sent), n, 'noticed status 5 stopped and asked again')
        self.assertTrue(5 in r.sim.devs[2]['on'])


class TestSafety25(unittest.TestCase):
    def test_only_heartbeat_and_duty_ever_go_out(self):
        r = Rig()
        r.cfg(1, 'drive', currentLimitA=20)
        r.cfg(2, 'turn')
        r.run(0.3)
        self.assertEqual(r.sim.sent, [], 'disabled and configured: nothing at all on the bus (no parameter writes)')
        r.run(0.5, every=lambda: (r.h.command({'op': 'hb', 'on': True}), r.h.command({'op': 'vel', 'id': 1, 'v': 500}),
                                  r.h.command({'op': 'pos', 'id': 2, 'v': 0.25})))
        ids = {i for _, i, _ in r.sim.sent}
        self.assertEqual(ids, {sc.FRC_HEARTBEAT_ID, sc.arb_id(sc.API_DUTY_CYCLE, 1), sc.arb_id(sc.API_DUTY_CYCLE, 2)})
        hb = [d for _, i, d in r.sim.sent if i == sc.FRC_HEARTBEAT_ID]
        self.assertTrue(all(d[4:] == sc.FRC_HEARTBEAT_FLAGS_ENABLED for d in hb))
        now = sc.frc_time_of_day()
        self.assertTrue(all(abs(int.from_bytes(d[:4], 'big') - int.from_bytes(now, 'big')) < (1 << 12) for d in hb),
                        'bytes 0-3 carry the current time of day')
        self.assertNotIn(sc.HEARTBEAT_ID, ids, 'the firmware-24 heartbeat is never sent in firmware-25 mode')

    def test_sends_the_adapter_refuses_are_counted_in_the_status(self):
        # 2026-12-09, CANivore on Linux: its 10-frame queue filled in 50 ms and stayed full, so only 6 heartbeats
        # reached the bus while the helper said "enabled". The status now says how many sends were refused.
        r = Rig()
        r.cfg(1, 'drive')
        real, n = r.sim.send, [0]

        def jammed(i, d):
            n[0] += 1
            return real(i, d) if n[0] <= 6 else False
        r.h._send = jammed
        r.run(1.0, every=lambda: r.h.command({'op': 'hb', 'on': True}))
        last = [m for m in r.lines if 'tx' in m][-1]
        self.assertEqual(last['tx']['ok'], 6)
        self.assertGreater(last['tx']['fail'], 50)
        ok = Rig()
        ok.cfg(1, 'drive')
        ok.run(0.5, every=lambda: ok.h.command({'op': 'hb', 'on': True}))
        self.assertEqual([m for m in ok.lines if 'tx' in m][-1]['tx']['fail'], 0, 'a working bus refuses nothing')

    def test_heartbeat_stops_when_node_stops(self):
        r = Rig()
        r.cfg(1, 'drive')
        r.run(0.5, every=lambda: (r.h.command({'op': 'hb', 'on': True}), r.h.command({'op': 'vel', 'id': 1, 'v': 2000})))
        self.assertGreater(r.sim.devs[1]['rpm'], 1000)
        t_stop = r.sim.t + sc.ENABLE_FRESH_S + 0.02
        r.run(0.5)
        self.assertEqual([f for f in r.sim.sent if f[0] >= t_stop and f[1] == sc.FRC_HEARTBEAT_ID], [])
        self.assertLess(abs(r.sim.devs[1]['rpm']), 50)


class TestLoops25(unittest.TestCase):
    def test_steering_settles_the_short_way(self):
        r = Rig(ids=(2,), angles={2: math.radians(350)})
        r.cfg(2, 'turn')
        r.run(1.0, every=lambda: (r.h.command({'op': 'hb', 'on': True}), r.h.command({'op': 'pos', 'id': 2, 'v': 20 / 360})))
        self.assertLess(abs((math.degrees(r.sim.devs[2]['angle']) - 20 + 180) % 360 - 180), 2.0)
        self.assertIsNone(r.h.devs[2].fault)

    def test_drive_tracks_rpm_through_the_metre_units(self):
        r = Rig(ids=(1,))
        r.cfg(1, 'drive')
        r.run(1.0, every=lambda: (r.h.command({'op': 'hb', 'on': True}), r.h.command({'op': 'vel', 'id': 1, 'v': 2000})))
        self.assertAlmostEqual(r.sim.devs[1]['rpm'], 2000, delta=150)
        self.assertAlmostEqual(r.lines[-1]['dev']['1']['vel'], 2000, delta=150)

    def test_backwards_encoder_still_trips_the_guard(self):
        r = Rig(ids=(2,), angles={2: math.radians(60)}, backwards=(2,))
        r.cfg(2, 'turn')
        r.run(2.0, every=lambda: (r.h.command({'op': 'hb', 'on': True}), r.h.command({'op': 'pos', 'id': 2, 'v': 0.0})))
        self.assertIsNotNone(r.h.devs[2].fault)
        self.assertEqual(r.sim.devs[2]['duty'], 0.0)


class TestProcess25(unittest.TestCase):
    def test_sim_process_firmware_25(self):
        p = subprocess.Popen([sys.executable, '-B', os.path.join(REPO, 'robot', 'pi', 'spark_can.py'), '--sim',
                              '--sim-ids', '1,2', '--firmware', '25'],
                             stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True)
        first = json.loads(p.stdout.readline())
        self.assertTrue(first['ready'])
        self.assertEqual(first['firmware'], 25)
        p.stdin.write(json.dumps({'op': 'config', 'id': 2, 'kind': 'turn'}) + '\n')
        p.stdin.flush()
        for _ in range(20):   # first lines may come before the first status frame
            line = json.loads(p.stdout.readline())
            if line.get('dev', {}).get('2', {}).get('abs') is not None:
                break
        self.assertIsNotNone(line['dev']['2']['abs'])
        p.stdin.close()
        self.assertEqual(p.wait(timeout=5), 0)
        p.stdout.close()


if __name__ == '__main__':
    unittest.main()
