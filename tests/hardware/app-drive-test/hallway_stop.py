#!/usr/bin/env python3
"""Hallway stop test: the real wheels (ON BLOCKS) drive "forward down a straight hallway" and the real LiDAR stops
them before they reach your hand. A dumbed-down bench test of the LiDAR stopping the desk, before the CAN HAT.

    Pi: tools/lidar_view.py (reads the LiDAR, serves /scan on :8790)  --Wi-Fi-->  laptop: this script
        --USB-->  roboRIO: firmware/module-test, mode "Phone app", Enable  -->  real wheels, MODULES ON BLOCKS

Pretend the desk is driving forward at --speed. Only things IN ITS PATH count: points ahead of the LiDAR and
within HALF_W of its centre line (the hallway; walls to the sides are ignored). The desk slows as it gets close and
stops STOP_AT metres from the nearest one, then waits; take your hand away and after CLEAR_S it drives on.
If the LiDAR goes quiet (no new scan for STALE_S) it stops too.

  py -3.13 hallway_stop.py                 drive (the mirror must be stopped: only one program may drive)
  py -3.13 hallway_stop.py --print         print what it would do; nothing goes to the roboRIO
  py -3.13 hallway_stop.py --facing 90     the desk's front is at the LiDAR's 90 degree mark (default 0)
"""
import argparse
import json
import math
import sys
import time
import urllib.request

HZ = 20
VMAX = 0.8        # virtual speed that is full stick (same as mirror_link.py): the bench program caps the real wheels
HALF_W = 0.35     # the hallway half-width that counts as "in the way", metres either side of the LiDAR's centre line
STOP_AT = 0.30    # stop this far from the nearest thing ahead (the desk's front edge plus a margin)
DECEL = 0.6       # m/s/s: slow down as if braking this hard, so it comes to rest at STOP_AT
ACCEL = 0.4       # m/s/s: speed up this gently
CLEAR_S = 1.5     # the way must be clear this long before it drives on
STALE_S = 0.4     # no new LiDAR scan for this long -> stop
MIN_M = 0.06      # ignore readings closer than this (the C1's own blind spot)


def ahead_distance(pts, facing_deg=0.0, half_w=HALF_W):
    """pts = [[deg clockwise from the LiDAR's 0 mark, metres], ...] -> the distance ahead to the nearest thing in the
    hallway, or None. Uses the 2nd-nearest point so one stray reading can't stop the desk."""
    ahead = []
    for deg, m in pts:
        if not m or m < MIN_M:
            continue
        a = math.radians(deg - facing_deg)
        fwd, side = m * math.cos(a), m * math.sin(a)
        if fwd > 0 and abs(side) <= half_w:
            ahead.append(fwd)
    if len(ahead) < 2:
        return None
    ahead.sort()
    return ahead[1]


class Hallway:
    """Distance ahead in, virtual forward speed out."""

    def __init__(self, speed):
        self.top, self.v, self.clear_since, self.state = speed, 0.0, None, 'starting'

    def step(self, now, dist, dt):
        if dist is not None and dist - STOP_AT < 0.6:   # something close in the way
            self.clear_since = None
        elif self.clear_since is None:
            self.clear_since = now
        room = None if dist is None else dist - STOP_AT
        if room is not None and room <= 0.01:
            want, self.state = 0.0, 'STOPPED'
        elif self.v == 0.0 and self.state == 'STOPPED' and (self.clear_since is None or now - self.clear_since < CLEAR_S):
            want = 0.0   # stay stopped until the way has been clear a moment
        else:
            want = self.top if room is None else min(self.top, math.sqrt(2 * DECEL * room))
            self.state = 'driving' if want >= self.top - 1e-6 else 'slowing'
        if want < self.v:
            self.v = want   # slowing is immediate: never later than the LiDAR says
        else:
            self.v = min(want, self.v + ACCEL * dt)
        return self.v


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__.split('\n')[0])
    ap.add_argument('--lidar', default='http://10.3.12.134:8790', help='the Pi LiDAR view (tools/lidar_view.py)')
    ap.add_argument('--rio', default='172.22.11.2', help='roboRIO address (default: USB)')
    ap.add_argument('--speed', type=float, default=0.4, help='pretend driving speed, m/s (default 0.4)')
    ap.add_argument('--facing', type=float, default=0.0, help="the LiDAR angle that is the desk's front (default 0)")
    ap.add_argument('--print', action='store_true', help="don't connect to the roboRIO")
    a = ap.parse_args(argv)
    from app_link import only_one_sender
    _lock = only_one_sender()
    nt = None
    if not a.print:
        from app_link import NtLink
        nt = NtLink(a.rio)
    hall, seq, last_print, last_scan_at, last_t = Hallway(min(a.speed, VMAX)), 0, 0.0, None, time.time()
    print(f'Hallway stop test: driving forward at {a.speed} m/s (pretend), stopping {STOP_AT} m from your hand. '
          'Bench program: mode "Phone app", Enable. Ctrl+C to stop.', flush=True)
    try:
        while True:
            t = time.time()
            dist, why = None, ''
            try:
                s = json.load(urllib.request.urlopen(a.lidar.rstrip('/') + '/scan', timeout=0.5))
                if s.get('error'):
                    why = s['error']
                elif s.get('age_s', 99) > STALE_S:
                    why = 'LiDAR scan is old'
                else:
                    last_scan_at = t
                    dist = ahead_distance(s.get('pts') or [], a.facing)
            except Exception as e:
                why = f'Pi LiDAR view not answering ({e.__class__.__name__})'
            ok = last_scan_at is not None and t - last_scan_at <= STALE_S
            v = hall.step(t, dist, t - last_t) if ok else 0.0
            if not ok:
                hall.v, hall.state = 0.0, 'STOPPED'
            last_t = t
            x = v / VMAX
            seq += 1
            if nt:
                nt.send([float(seq), x, 0.0, -1.0, 0.0])
            if t - last_print > 0.5:
                ahead = 'clear ahead' if dist is None else f'nearest ahead {dist:4.2f} m'
                link = '' if not nt else ('  roboRIO ok' if nt.connected() else '  roboRIO NOT connected')
                status = hall.state if ok else 'STOPPED: ' + (why or 'no LiDAR')
                print(f'{status:<9} speed {v:4.2f} m/s   {ahead}{link}', flush=True)
                last_print = t
            time.sleep(max(0.0, 1.0 / HZ - (time.time() - t)))
    except KeyboardInterrupt:
        pass
    finally:
        if nt:
            nt.send([float(seq + 1), 0.0, 0.0, -1.0, 0.0])
    return 0


if __name__ == '__main__':
    sys.exit(main())
