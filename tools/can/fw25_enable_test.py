#!/usr/bin/env python3
"""Zero-motion enable test for firmware-25 SPARKs driven by the Pi: counts down, then sends the 'enabled'
heartbeat with EVERY SPARK commanded to 0 % for 8 s, through robot/pi/spark_can.py (so all its safety rules apply,
including refusing while a roboRIO is heard). Prints the CAN error counters before and after.

Setup: frame on blocks, roboRIO OFF the CAN bus, Pi's CAN adapter on the chain, battery + PDH on.
Watch the SPARK lights while it says ENABLED: blinking -> solid = the SPARKs accept the Pi's enable (next: Readout,
then Self test with tools/pi_bench.js --firmware 25). Orange / no change = they don't (adapter can't send classic
CAN cleanly, e.g. the CANivore, or firmware 25 wants more than the heartbeat's enabled byte).

  python3 tools/can/fw25_enable_test.py [can0]
"""
import json
import os
import subprocess
import sys
import time

REPO = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))


def counters(iface):
    out = subprocess.run(['ip', '-details', '-statistics', 'link', 'show', iface], capture_output=True, text=True).stdout.split('\n')
    state = next((l.strip() for l in out if 'can state' in l), '?')
    i = next((n for n, l in enumerate(out) if 're-started' in l), None)
    nums = out[i + 1].split()[:6] if i is not None else []
    return state, dict(zip(['restarts', 'bus-errors', 'arbit-lost', 'err-warn', 'err-pass', 'bus-off'], nums))


def main(iface='can0'):
    print('Before:', *counters(iface))
    p = subprocess.Popen(['python3', '-B', os.path.join(REPO, 'robot', 'pi', 'spark_can.py'), '--iface', iface,
                          '--firmware', '25'], stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True)
    p.stdout.readline()

    def send(o):
        p.stdin.write(json.dumps(o) + '\n')
        p.stdin.flush()

    for i in range(1, 9):
        send({'op': 'config', 'id': i, 'kind': 'drive' if i % 2 else 'turn'})
    time.sleep(1.0)
    for n in (3, 2, 1):
        print(f'Enabling in {n}... watch the SPARK lights', flush=True)
        time.sleep(1)
    print('>>> ENABLED (all motors at 0 %) for 8 seconds <<<', flush=True)
    os.set_blocking(p.stdout.fileno(), False)
    buf, end = '', time.time() + 8
    while time.time() < end:
        send({'op': 'hb', 'on': True})
        for i in range(1, 9):
            send({'op': 'duty', 'id': i, 'v': 0.0})
        time.sleep(0.02)
        try:
            buf += p.stdout.read() or ''
        except (BlockingIOError, TypeError):
            pass
    send({'op': 'hb', 'on': False})
    send({'op': 'close'})
    p.stdin.close()
    p.wait(timeout=5)
    print('>>> DISABLED <<<')
    errors, last = set(), None
    for line in buf.splitlines():
        try:
            m = json.loads(line)
        except ValueError:
            continue
        if 'error' in m:
            errors.add(m['error'])
        if 'dev' in m:
            last = m
    for e in sorted(errors):
        print('HELPER ERROR:', e)
    if last:
        print('helper enabled flag at the end:', last['enabled'])
        tx = last.get('tx')
        if tx:
            total = tx['ok'] + tx['fail']
            print(f"frames the adapter took: {tx['ok']} of {total}" + (
                f"  <-- {tx['fail']} REFUSED: the SPARKs did not get a steady heartbeat, so this run does not show"
                " whether they would enable (2026-12-09: the CANivore on Linux could not keep up sending)."
                if tx['fail'] > total * 0.05 else '  (all sent: the result is down to the SPARKs)'))
        for k, r in sorted(last['dev'].items(), key=lambda kv: int(kv[0])):
            print(f"  SPARK {k}: heard {r['age']} ms ago, applied duty {r['duty']}, {r['amps']} A")
    print('After: ', *counters(iface))


if __name__ == '__main__':
    main(*sys.argv[1:2])
