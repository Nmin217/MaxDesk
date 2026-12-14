#!/usr/bin/env python3
"""The RPLIDAR C1 plugged straight into the laptop (Windows), for testing what it can and can't see without carrying
the desk around (2026-12-14). Uses the desk's own decoder (robot/pi/lidar_rplidar.py); needs pyserial.

    py -3.13 -m pip install pyserial
    py -3.13 lidar_laptop.py                 # finds the CP210x port by itself
    py -3.13 lidar_laptop.py --port COM5 --cone 15

Once a second it prints what is straight ahead (the LiDAR's 0-degree mark, +/- --cone degrees): the nearest distance,
the middle distance, and how many dots landed there out of how many it should have. Every full turn is also written
to latest_scan.json next to this file ([[angle_deg clockwise, distance_m], ...]). Ctrl+C to stop.
"""
import argparse
import json
import os
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', '..', '..', 'robot', 'pi'))
from lidar_rplidar import CMD_SCAN, CMD_STOP, SCAN_DESCRIPTOR, ScanAssembler  # noqa: E402


def find_port():
    from serial.tools import list_ports
    for p in list_ports.comports():
        if (p.vid, p.pid) == (0x10C4, 0xEA60) or 'CP210' in (p.description or ''):
            return p.device
    return None


def ahead(pts, cone):
    near = [d for a, d in pts if a <= cone or a >= 360 - cone]
    return near


def main(argv=None):
    import serial
    ap = argparse.ArgumentParser(description='RPLIDAR C1 on the laptop')
    ap.add_argument('--port')
    ap.add_argument('--baud', type=int, default=460800)
    ap.add_argument('--cone', type=float, default=10.0, help='degrees either side of straight ahead')
    ap.add_argument('--max', type=float, default=3.0, help='ignore anything farther than this (m)')
    a = ap.parse_args(argv)
    port = a.port or find_port()
    if not port:
        print('No CP210x (LiDAR adapter) found. Is it plugged into the laptop? Look in Device Manager > Ports.')
        return 1
    s = serial.Serial(port, a.baud, timeout=0.05)
    s.dtr = False
    s.write(CMD_STOP); time.sleep(0.05); s.reset_input_buffer(); s.write(CMD_SCAN)
    print(f'Reading the LiDAR on {port}. Straight ahead = its 0-degree mark, +/-{a.cone:g} deg. Ctrl+C to stop.', flush=True)
    header, asm, last, out = bytearray(), None, time.monotonic(), os.path.join(HERE, 'latest_scan.json')
    latest = None
    try:
        while True:
            data = s.read(4096)
            if not data:
                continue
            if asm is None:
                header += data
                k = header.find(SCAN_DESCRIPTOR)
                if k < 0:
                    continue
                asm, data = ScanAssembler(), bytes(header[k + len(SCAN_DESCRIPTOR):])
            for _, pts in asm.feed(data):
                latest = pts
                with open(out + '.tmp', 'w') as f:
                    json.dump(pts, f)
                try:
                    os.replace(out + '.tmp', out)
                except PermissionError:   # someone is reading it right now (Windows): skip this turn's copy
                    pass
            now = time.monotonic()
            if latest is not None and now - last >= 1.0:
                last = now
                d = sorted(x for x in ahead(latest, a.cone) if x <= a.max)
                want = int(2 * a.cone)   # about one dot per degree after thinning
                if d:
                    mid = d[len(d) // 2]
                    print(f'ahead: nearest {d[0] / 0.0254:5.1f} in, middle {mid / 0.0254:5.1f} in, '
                          f'{len(d)} of ~{want} dots', flush=True)
                else:
                    print(f'ahead: NOTHING within {a.max / 0.0254:.0f} in (0 of ~{want} dots)', flush=True)
    except KeyboardInterrupt:
        pass
    finally:
        try:
            s.write(CMD_STOP)
        finally:
            s.close()
    return 0


if __name__ == '__main__':
    sys.exit(main())
