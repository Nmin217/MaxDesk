#!/usr/bin/env python3
"""Battery log, LISTEN ONLY: the 12 V battery voltage and current as the SPARK MAXes report them, every few seconds,
into a CSV file. For battery tests (how long the desk can stay on, how fast a drive drains it). Never sends anything.

  python3 tools/battery_log.py                        can0, a line every 10 s, ~/battery_<date>_<time>.csv
  python3 tools/battery_log.py --interval 5 --out ~/batt.csv --firmware 24
  setsid nohup python3 tools/battery_log.py > ~/battery_log.out 2>&1 < /dev/null &      keeps running after logout

Each line: time (UTC and local), seconds since start, how many SPARKs were heard, the bus voltage they report
(average / lowest / highest, volts, 1/128 V steps), their total current (A, sum of the 8), the hottest one (C), and
how many status frames came in. SPARK firmware 25 status 46/0 (docs/captures/capture-fw25-2026-11-25-NOTES.md), or
firmware 24 status 1 with --firmware 24. What draws from the battery depends on what's on: say so in the notes.
"""
import argparse
import csv
import datetime
import os
import socket
import struct
import sys
import time

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'robot', 'pi'))
import spark_can  # noqa: E402  (decoders only; this tool opens its own listen-only socket)

FRAME = struct.Struct('=IB3x8s')
EFF_MASK = 0x1FFFFFFF


def decoder(firmware):
    """(can_id, data) -> (dev, {'volts', 'amps', 'temp'}) for the status frame that carries them, else None."""
    def fw25(can_id, data):
        r = spark_can.decode_status25(can_id, data)
        return (r[0], r[2]) if r and r[1] == 0 else None

    def fw24(can_id, data):
        r = spark_can.decode_status(can_id, data)
        return (r[0], r[2]) if r and 'volts' in r[2] else None
    return fw25 if int(firmware) == 25 else fw24


class Window:
    """Collects one interval of readings and turns it into a CSV row."""
    HEADER = ['utc', 'local', 'elapsed_s', 'sparks_heard', 'volts_avg', 'volts_min', 'volts_max', 'amps_total',
              'temp_max_c', 'frames']

    def __init__(self):
        self.volts = {}   # dev -> [readings]
        self.amps = {}    # dev -> [readings]
        self.temp = {}
        self.frames = 0

    def add(self, dev, f):
        self.frames += 1
        if f.get('volts'):
            self.volts.setdefault(dev, []).append(f['volts'])
        if f.get('amps') is not None:
            self.amps.setdefault(dev, []).append(f['amps'])
        if f.get('temp') is not None:
            self.temp[dev] = max(self.temp.get(dev, 0), f['temp'])

    def row(self, now_utc, elapsed):
        per = [sum(v) / len(v) for v in self.volts.values()]
        amps = sum(sum(a) / len(a) for a in self.amps.values())
        r = lambda x, n=3: round(x, n) if x is not None else ''
        return [now_utc.strftime('%Y-%m-%d %H:%M:%S'), now_utc.astimezone().strftime('%H:%M:%S'), round(elapsed),
                len(self.volts), r(sum(per) / len(per) if per else None), r(min(per) if per else None),
                r(max(per) if per else None), r(amps, 2), max(self.temp.values()) if self.temp else '', self.frames]


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__.split('\n')[0])
    ap.add_argument('--iface', default='can0')
    ap.add_argument('--interval', type=float, default=10.0, help='seconds per line (default 10)')
    ap.add_argument('--firmware', type=int, choices=(24, 25), default=25)
    ap.add_argument('--out', default=None, help='CSV file (default ~/battery_<date>_<time>.csv)')
    a = ap.parse_args(argv)
    out = os.path.expanduser(a.out or datetime.datetime.now().strftime('~/battery_%Y-%m-%d_%H%M.csv'))
    decode = decoder(a.firmware)
    try:
        sock = socket.socket(socket.AF_CAN, socket.SOCK_RAW, socket.CAN_RAW)
        sock.bind((a.iface,))
    except OSError as e:
        print(f'cannot open {a.iface}: {e}. Is the CAN adapter plugged in and up?', file=sys.stderr)
        return 2
    sock.settimeout(0.5)
    new = not os.path.exists(out)
    f = open(out, 'a', newline='')
    w = csv.writer(f)
    if new:
        w.writerow(Window.HEADER)
    print(f'Battery log on {a.iface} (listen only), a line every {a.interval:g} s -> {out}. Ctrl+C to stop.', flush=True)
    start = time.monotonic()
    win, next_out = Window(), start + a.interval
    try:
        while True:
            try:
                can_id, _, data = FRAME.unpack(sock.recv(16))
                r = decode(can_id & EFF_MASK, data)
                if r:
                    win.add(*r)
            except socket.timeout:
                pass
            now = time.monotonic()
            if now >= next_out:
                row = win.row(datetime.datetime.now(datetime.timezone.utc), now - start)
                w.writerow(row)
                f.flush()
                os.fsync(f.fileno())
                print(' '.join(str(x) for x in row), flush=True)
                win, next_out = Window(), next_out + a.interval
    except KeyboardInterrupt:
        pass
    finally:
        f.close()
    return 0


if __name__ == '__main__':
    sys.exit(main())
