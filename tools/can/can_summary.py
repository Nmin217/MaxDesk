#!/usr/bin/env python3
"""Summarise a candump -L capture: one row per (device type, manufacturer, API class, API index), with the rate
per device, which device IDs used it, and how many different payloads it carried. How the firmware-25 layout in
docs/captures/ was first mapped.

  python3 tools/can/can_summary.py capture.log
"""
import collections
import sys


def main(path):
    frames = []
    with open(path) as f:
        for line in f:
            p = line.split()
            if len(p) < 3 or line.startswith('#'):
                continue
            cid, data = p[2].split('#')
            frames.append((float(p[0].strip('()')), int(cid, 16), data))
    t0, t1 = frames[0][0], frames[-1][0]
    span = max(1e-9, t1 - t0)
    print(f'{len(frames)} frames over {span:.1f} s')
    groups = collections.defaultdict(list)
    for t, i, d in frames:
        groups[(i >> 24, (i >> 16) & 255, (i >> 10) & 63, (i >> 6) & 15)].append((t, i & 63, d))
    print(f"{'dev':>3} {'mfr':>3} {'cls':>3} {'idx':>3} {'count':>7} {'Hz/dev':>7}  distinct  example        ids")
    for k in sorted(groups):
        v = groups[k]
        ids = sorted(set(n for _, n, _ in v))
        hz = len(v) / span / max(1, len(ids))
        ids_txt = str(ids) if len(ids) <= 10 else f'{ids[:10]}... ({len(ids)} ids)'
        print(f'{k[0]:>3} {k[1]:>3} {k[2]:>3} {k[3]:>3} {len(v):>7} {hz:>7.1f}  {len(set(d for *_, d in v)):>8}  '
              f'{v[len(v) // 2][2]:<16} {ids_txt}')


if __name__ == '__main__':
    main(sys.argv[1])
