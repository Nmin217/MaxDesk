#!/usr/bin/env python3
"""Cut a slice of a candump -L capture (some SPARK IDs + the roboRIO heartbeat) into a small file, e.g. a test
fixture. How tests/pi_python/fixtures/fw25_selftest_FL.log was made (capture-fw25.log 334.0 339.2 --ids 1,2).

  python3 tools/can/cut_capture.py capture.log out.log 334.0 339.2 --ids 1,2
"""
import argparse


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('src')
    ap.add_argument('dst')
    ap.add_argument('start', type=float, help='seconds from the start of the capture')
    ap.add_argument('end', type=float)
    ap.add_argument('--ids', default='1,2')
    ap.add_argument('--note', default='SPARK capture slice', help='first comment line of the output')
    a = ap.parse_args()
    ids = {int(x) for x in a.ids.split(',') if x}
    t0, keep = None, 0
    with open(a.src) as f, open(a.dst, 'w') as out:
        out.write(f'# {a.note}. candump -L format. Seconds {a.start}-{a.end}, SPARK ids {sorted(ids)} + roboRIO heartbeat.\n')
        for line in f:
            p = line.split()
            if len(p) < 3 or line.startswith('#'):
                continue
            t = float(p[0].strip('()'))
            t0 = t if t0 is None else t0
            if not (a.start <= t - t0 <= a.end):
                continue
            cid = int(p[2].split('#')[0], 16)
            spark = (cid >> 16) == 0x0205 and (cid & 63) in ids and ((cid >> 10) & 63) in (0, 46)
            if spark or cid == 0x01011840:
                out.write(line)
                keep += 1
    print(keep, 'frames written to', a.dst)


if __name__ == '__main__':
    main()
