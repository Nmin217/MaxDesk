#!/usr/bin/env python3
"""Bench test for ONE RPLIDAR (C1), before it is on the desk: is it spinning and sending, and does it see the right
distances in the right directions?

    python3 tools/lidar_one.py                  # finds the unit on /dev/ttyUSB* by itself
    python3 tools/lidar_one.py --port /dev/ttyUSB0
    python3 tools/lidar_one.py --sim            # pretend unit (no hardware)

Once a second it prints: turns per second, points per turn, and the NEAREST thing in four directions measured from
the LiDAR's own 0-degree mark (the little arrow / notch on its housing):
    ahead  = straight out from the 0-degree mark          right = 90 deg clockwise (seen from above)
    behind = opposite the mark                            left  = 90 deg anticlockwise
Check: put the LiDAR on a table, hold a book about 30 cm away on each side in turn, and see that side's number
drop to about 0.3 m. Ctrl+C to stop.

Uses robot/pi/lidar_rplidar.py (the desk's own reader), so a good result here means the desk program can read it.
"""
import argparse
import glob
import json
import os
import subprocess
import sys
import time

READER = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'robot', 'pi', 'lidar_rplidar.py')
SECTORS = (('ahead', 0.0), ('right', 90.0), ('behind', 180.0), ('left', 270.0))
HALF_WIDTH = 20.0   # degrees each side of a direction


def nearest_by_direction(pts):
    """pts = [[deg clockwise from the 0 mark, metres], ...] -> {'ahead': m or None, ...} (nearest within +-20 deg)."""
    out = {}
    for name, centre in SECTORS:
        best = None
        for deg, m in pts:
            d = abs((deg - centre + 180.0) % 360.0 - 180.0)
            if d <= HALF_WIDTH and m > 0 and (best is None or m < best):
                best = m
        out[name] = best
    return out


def summary_line(turns_per_s, pts_per_turn, near):
    fmt = lambda v: '  -  ' if v is None else f'{v:4.2f}m'
    return (f'{turns_per_s:4.1f} turns/s  {pts_per_turn:4.0f} points/turn   nearest: '
            + '  '.join(f'{name} {fmt(near[name])}' for name, _ in SECTORS))


def find_port():
    ports = sorted(glob.glob('/dev/lidar_*')) + sorted(glob.glob('/dev/ttyUSB*'))
    return ports[0] if ports else None


def main(argv=None):
    ap = argparse.ArgumentParser(description='Bench test for one RPLIDAR')
    ap.add_argument('--port')
    ap.add_argument('--baud', type=int, default=460800)
    ap.add_argument('--sim', action='store_true')
    ap.add_argument('--seconds', type=float, default=0, help='stop after this long (0 = until Ctrl+C)')
    a = ap.parse_args(argv)
    port = '' if a.sim else (a.port or find_port())
    if port is None:
        print('No LiDAR found on /dev/ttyUSB*. Is it plugged in (through its little USB adapter board)? '
              'Try: ls /dev/ttyUSB*   and   dmesg | tail')
        return 1
    print(f'Reading {"a pretend unit" if a.sim else port} at {a.baud} baud. Ctrl+C to stop.')
    cmd = [sys.executable, READER, '--unit', f'one={port}', '--baud', str(a.baud)] + (['--sim'] if a.sim else [])
    p = subprocess.Popen(cmd, stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True)
    t0 = last = time.monotonic()
    turns, npts, latest, ok = 0, 0, [], False
    try:
        for line in p.stdout:
            msg = json.loads(line)
            if 'error' in msg:
                print('LiDAR says:', msg['error'])
                continue
            if 'pts' in msg:
                turns += 1
                npts += msg['n']
                latest = msg['pts']
            now = time.monotonic()
            if now - last >= 1.0 and turns:
                print(summary_line(turns / (now - last), npts / turns, nearest_by_direction(latest)))
                ok = True
                last, turns, npts = now, 0, 0
            if a.seconds and now - t0 >= a.seconds:
                break
    except KeyboardInterrupt:
        pass
    finally:
        p.stdin.close()
        p.terminate()
    if not ok:
        print('No full turns came in. Check the cable, that the LiDAR spins, and the baud (C1 = 460800).')
    return 0 if ok else 1


if __name__ == '__main__':
    sys.exit(main())
