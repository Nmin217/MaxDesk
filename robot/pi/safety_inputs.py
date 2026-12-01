#!/usr/bin/env python3
"""
Safety switches on the Pi's GPIO pins, for safety_inputs.js: bumper chains, E-stop sense, charging-cord switch.

Every input is a NORMALLY-CLOSED switch chain from the pin to ground, read with the Pi's internal pull-up:
  chain closed (all normal) -> pin LOW  -> 0
  chain open (pressed, E-stop down, cord in, wire cut, plug out) -> pin HIGH -> 1 = "tripped"
so a broken wire always reads as the unsafe state.

Prints one JSON line on every change and at least every 100 ms (the heartbeat that proves this helper is alive):
  {"t": <monotonic s>, "in": {"front": 0, "back": 0, "left": 1, "right": 0, "estop": 0, "cord": 0}}

Usage (BCM pin numbers; leave a name out if that switch isn't fitted):
  python3 safety_inputs.py --pin front=17 --pin back=27 --pin left=22 --pin right=23 --pin estop=24 --pin cord=25
  python3 safety_inputs.py --sim --pin front= --pin estop=     pretend pins; stdin lines {"set": {"front": 1}} change them
Uses gpiozero (installed with Raspberry Pi OS; on a Pi 5 it uses the lgpio backend).
"""

import argparse
import json
import os
import select
import sys
import time

HEARTBEAT_S = 0.1


class SimPin:
    def __init__(self):
        self.tripped = 0


def gpio_reader(pins):
    """{name: pin} -> function returning {name: 0/1}. Raises if gpiozero or the pins aren't available."""
    from gpiozero import Button   # imported here so tests and --sim don't need it
    buttons = {name: Button(int(pin), pull_up=True, bounce_time=None) for name, pin in pins.items()}
    # Button.is_pressed is True while the pin is pulled LOW, i.e. while the normally-closed chain is closed (normal).
    return lambda: {name: 0 if b.is_pressed else 1 for name, b in buttons.items()}


def main(argv=None, read_factory=gpio_reader):
    ap = argparse.ArgumentParser(description='Safety switches on GPIO')
    ap.add_argument('--pin', action='append', default=[], help='name=BCM pin (repeat)')
    ap.add_argument('--sim', action='store_true')
    args = ap.parse_args(argv)
    out = sys.stdout

    def emit(obj):
        out.write(json.dumps(obj, separators=(',', ':')) + '\n')
        out.flush()

    pins = dict(p.split('=', 1) if '=' in p else (p, '') for p in args.pin)
    if not pins:
        emit({'error': 'no --pin given'})
        return 2
    sim = {n: SimPin() for n in pins} if args.sim else None
    if sim is not None:
        read = lambda: {n: p.tripped for n, p in sim.items()}
    else:
        try:
            read = read_factory(pins)
        except Exception as e:   # no gpiozero, pin busy, not a Pi...
            emit({'error': f'cannot read the GPIO pins: {e}'})
            return 3
    stdin_fd = sys.stdin.fileno()
    os.set_blocking(stdin_fd, False)
    emit({'ready': True, 'sim': bool(sim), 'pins': pins})
    last, last_t, pending = None, 0.0, b''
    while True:
        r, _, _ = select.select([stdin_fd], [], [], 0.01)
        if r:
            chunk = os.read(stdin_fd, 4096)
            if not chunk:
                return 0          # parent gone
            pending += chunk
            *lines, pending = pending.split(b'\n')
            for line in lines:
                try:
                    m = json.loads(line)
                except ValueError:
                    continue
                if sim is not None and isinstance(m.get('set'), dict):
                    for k, v in m['set'].items():
                        if k in sim:
                            sim[k].tripped = 1 if v else 0
        try:
            now_in = read()
        except Exception as e:
            emit({'error': f'GPIO read failed: {e}'})
            return 4
        now = time.monotonic()
        if now_in != last or now - last_t >= HEARTBEAT_S:
            emit({'t': round(now, 4), 'in': now_in})
            last, last_t = now_in, now


if __name__ == '__main__':
    try:
        sys.exit(main())
    except KeyboardInterrupt:
        sys.exit(0)
