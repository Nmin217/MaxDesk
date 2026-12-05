#!/usr/bin/env python3
"""Frame-by-frame view of part of a candump -L capture, for SPARKs and the roboRIO heartbeat, with each payload
also shown as two little-endian float32s (most firmware-25 SPARK frames are pairs of floats).

  python3 tools/can/can_trace.py capture.log 332.5 346            seconds from the start of the capture
  python3 tools/can/can_trace.py capture.log 332.5 346 --ids 1,2 --every 0.4
"""
import argparse
import struct


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('log')
    ap.add_argument('start', type=float)
    ap.add_argument('end', type=float)
    ap.add_argument('--ids', default='1,2', help='SPARK CAN IDs to show (default 1,2 = FL drive, FL turn)')
    ap.add_argument('--every', type=float, default=0.0, help='show each message type at most this often (s)')
    a = ap.parse_args()
    ids = {int(x) for x in a.ids.split(',') if x}
    t0, last = None, {}
    f32 = lambda d, o: struct.unpack_from('<f', d, o)[0]
    with open(a.log) as f:
        for line in f:
            p = line.split()
            if len(p) < 3 or line.startswith('#'):
                continue
            t = float(p[0].strip('()'))
            t0 = t if t0 is None else t0
            tt = t - t0
            if tt < a.start:
                continue
            if tt > a.end:
                break
            cid, data = p[2].split('#')
            i, d = int(cid, 16), bytes.fromhex(data)
            if i == 0x01011840:
                key, label = ('hb',), 'roboRIO heartbeat'
            elif i >> 16 == 0x0205 and (i & 63) in ids:
                key = (i & 63, (i >> 10) & 63, (i >> 6) & 15)
                label = f'SPARK {key[0]} {key[1]}/{key[2]}'
            else:
                continue
            if tt - last.get(key, -1e9) < a.every:
                continue
            last[key] = tt
            floats = f'  f0={f32(d, 0):.4f} f4={f32(d, 4):.4f}' if len(d) == 8 else ''
            print(f'{tt:9.3f}  {label:22} {d.hex():16}{floats}')


if __name__ == '__main__':
    main()
