#!/usr/bin/env python3
"""Listen-only check of robot/pi/spark_can.py --firmware 25 on the real bus. It NEVER enables anything: it only
configures the eight bench SPARKs in the helper (on firmware 25 that sends nothing) and prints what it decodes.
Safe with the roboRIO driving. On 2026-11-25 this read all 8 SPARKs: 13.1 V, 24 C, every wheel 0 deg robot.

  python3 tools/can/fw25_listen.py [can0]
"""
import json
import os
import subprocess
import sys
import time

REPO = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
NAMES = {1: 'FL drive', 2: 'FL turn', 3: 'FR drive', 4: 'FR turn', 5: 'BL drive', 6: 'BL turn', 7: 'BR drive', 8: 'BR turn'}


def main(iface='can0'):
    p = subprocess.Popen(['python3', '-B', os.path.join(REPO, 'robot', 'pi', 'spark_can.py'), '--iface', iface,
                          '--firmware', '25'], stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True)
    print('helper:', p.stdout.readline().strip())
    for i in NAMES:
        p.stdin.write(json.dumps({'op': 'config', 'id': i, 'kind': 'drive' if i % 2 else 'turn'}) + '\n')
    p.stdin.flush()
    end, last = time.time() + 1.5, None
    while time.time() < end:
        line = p.stdout.readline()
        if not line:
            break
        last = json.loads(line)
        if 'error' in last:
            print('ERROR', last['error'])
    p.stdin.close()
    p.wait(timeout=5)
    if not last or 'dev' not in last:
        print('no status from the helper')
        return 1
    for k, r in sorted(last['dev'].items(), key=lambda kv: int(kv[0])):
        if r.get('age') is None:
            print(f'SPARK {k} {NAMES[int(k)]:9}: NOT HEARD')
            continue
        extra = (f"abs {r['abs'] * 360:6.1f} deg (raw; add zeroPointsDeg for robot angle)" if r.get('abs') is not None
                 else f"pos {r['pos']:8.2f} motor rot" if r.get('pos') is not None else '')
        print(f"SPARK {k} {NAMES[int(k)]:9}: heard {r['age']} ms ago, {r['volts']} V, {r['amps']} A, {r['temp']} C, {extra}")
    return 0


if __name__ == '__main__':
    sys.exit(main(*sys.argv[1:2]))
