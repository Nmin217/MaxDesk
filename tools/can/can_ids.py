#!/usr/bin/env python3
"""Who is on the CAN bus? Counts frames per device for a few seconds (live) or in a candump -L log.

  python3 tools/can/can_ids.py              listen on can0 for 2 s (needs can-utils' candump)
  python3 tools/can/can_ids.py 5 can1       5 s on can1
  python3 tools/can/can_ids.py --log capture.log

Device decode: 29-bit FRC CAN ID = deviceType(5) | manufacturer(8) | apiClass(6) | apiIndex(4) | deviceId(6).
"""
import collections
import subprocess
import sys

NAMES = {(1, 1): 'roboRIO', (2, 5): 'SPARK (REV)', (8, 5): 'PDH (REV)', (2, 4): 'Talon/Victor (CTRE)'}


def lines_from(args):
    if args and args[0] == '--log':
        with open(args[1]) as f:
            return f.read().splitlines(), 'log'
    secs = args[0] if args else '2'
    iface = args[1] if len(args) > 1 else 'can0'
    out = subprocess.run(['timeout', secs, 'candump', iface], capture_output=True, text=True).stdout
    return out.splitlines(), f'{secs} s on {iface}'


def main(args):
    lines, what = lines_from(args)
    c = collections.Counter()
    for line in lines:
        p = line.split()
        if len(p) < 3:
            continue
        tok = p[2].split('#')[0] if '#' in p[2] else p[1]   # candump -L: "(t) can0 ID#DATA"; candump: "can0 ID [8] ..."
        try:
            i = int(tok, 16)
        except ValueError:
            continue
        c[(i >> 24, (i >> 16) & 0xFF, i & 0x3F)] += 1
    if not c:
        print(f'nothing heard ({what}). Is the bus powered and the adapter up (ip -br link)?')
    for (d, m, n), k in sorted(c.items()):
        print(f"{NAMES.get((d, m), f'devtype {d} / mfr {m}'):22} id {n:2}: {k} frames ({what})")


if __name__ == '__main__':
    main(sys.argv[1:])
