#!/usr/bin/env python3
"""CAN HAT check (2026-12-10): one command for the day the MCP2518FD CAN HAT goes on the Pi.

Walks through every step in order and says in plain words what is right and what to do next:
  1. the HAT's driver is switched on in the Pi's boot settings (config.txt overlay)
  2. the Linux CAN port (can0) exists, i.e. the driver found the HAT
  3. can0 is up at 1 Mbit/s classic CAN, with no errors
  4. listens 3 s: which SPARK MAXes answer (expects IDs 1-8), the PDH, and whether a roboRIO is still on the bus
  5. offers to run the zero-motion enable test (tools/can/fw25_enable_test.py) when everything above is fine

  python3 tools/can/hat_check.py               check only, changes nothing
  python3 tools/can/hat_check.py --setup       also fixes what it can: adds the overlay to config.txt (then asks you
                                               to reboot) and sets can0 to come up at 1 Mbit/s at every boot. Uses
                                               sudo: type the Pi's password in the terminal when it asks.
  options: --iface can0  --int 25 (HAT interrupt GPIO)  --osc 40000000 (HAT crystal, Hz)  --secs 3

Check the HAT maker's sheet for its interrupt pin and crystal: the defaults (GPIO 25, 40 MHz) are the most common
for MCP2518FD HATs. The interrupt pin must not be one of the desk's safety switch pins (checked below).
"""
import os
import re
import socket
import struct
import subprocess
import sys
import time

REPO = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
SPARK_IDS = list(range(1, 9))   # odd = drive NEO, even = steering NEO 550 (robot/pi/pi_io.js DEFAULT_MODULES)
MODULE_OF = {1: 'FL drive', 2: 'FL steer', 3: 'FR drive', 4: 'FR steer', 5: 'RL drive', 6: 'RL steer', 7: 'RR drive', 8: 'RR steer'}
SAFETY_GPIOS = {5: 'front bumper', 6: 'back bumper', 12: 'left bumper', 26: 'right bumper', 27: 'e-stop', 4: 'cord'}
SPI0_GPIOS = {7, 8, 9, 10, 11}   # the HAT's SPI wires
NETWORK_FILE = '/etc/systemd/network/80-can0.network'
NETWORK_TEXT = """[Match]
Name={iface}
[Link]
RequiredForOnline=no
[CAN]
BitRate=1M
FDMode=no
RestartSec=100ms
"""


# ---------- pure helpers (tested on any computer: tests/hardware/test_hat_check.py) ----------

def overlay_line(int_gpio=25, osc=40000000):
    return f'dtoverlay=mcp251xfd,spi0-0,oscillator={osc},interrupt={int_gpio}'


def find_overlay(config_text):
    """-> the active CAN overlay line in config.txt, or None (commented-out lines don't count)."""
    for line in config_text.splitlines():
        s = line.strip()
        if s.startswith('#'):
            continue
        if re.match(r'dtoverlay\s*=\s*(mcp251xfd|mcp2515|mcp2518fd)\b', s):
            return s
    return None


def spi_on(config_text):
    return any(re.match(r'dtparam\s*=\s*spi\s*=\s*on\b', l.strip()) for l in config_text.splitlines())


def overlay_int_gpio(line):
    m = re.search(r'interrupt\s*=\s*(\d+)', line or '')
    return int(m.group(1)) if m else None


def pin_clash(int_gpio):
    """-> plain text when the HAT's interrupt pin collides with a desk safety switch or the SPI wires, else None."""
    if int_gpio in SAFETY_GPIOS:
        return f'GPIO {int_gpio} is the {SAFETY_GPIOS[int_gpio]} switch: pick another interrupt pin (or move the switch).'
    if int_gpio in SPI0_GPIOS:
        return f'GPIO {int_gpio} is one of the SPI wires the HAT itself uses.'
    return None


def parse_link(text):
    """`ip -details -statistics link show can0` -> {up, state, bitrate, fd, errors:{...}}."""
    up = bool(re.search(r'<[^>]*\bUP\b[^>]*>', text)) and 'state DOWN' not in text
    st = re.search(r'can (?:<[^>]*> )?state (\S+)', text)
    br = re.search(r'bitrate (\d+)', text)
    fd = bool(re.search(r'\bdbitrate\b', text)) or '<FD>' in text or ',FD' in text
    errors = {}
    lines = text.splitlines()
    for i, l in enumerate(lines):
        if 're-started' in l and i + 1 < len(lines):
            nums = lines[i + 1].split()
            errors = dict(zip(['restarts', 'bus_errors', 'arbit_lost', 'err_warn', 'err_pass', 'bus_off'], map(int, nums[:6])))
    return {'up': up, 'state': st.group(1) if st else '?', 'bitrate': int(br.group(1)) if br else None, 'fd': fd, 'errors': errors}


def classify(can_ids):
    """29-bit FRC CAN IDs heard -> {'sparks': {id: frames}, 'pdh': frames, 'roborio': frames, 'other': {...}}."""
    out = {'sparks': {}, 'pdh': 0, 'roborio': 0, 'other': {}}
    for cid, n in can_ids.items():
        dev, mfr, num = cid >> 24 & 0x1F, cid >> 16 & 0xFF, cid & 0x3F
        if cid == 0x01011840 or (dev, mfr) == (1, 1):
            out['roborio'] += n
        elif (dev, mfr) == (2, 5):
            out['sparks'][num] = out['sparks'].get(num, 0) + n
        elif (dev, mfr) == (8, 5):
            out['pdh'] += n
        else:
            k = f'type {dev} / maker {mfr} / id {num}'
            out['other'][k] = out['other'].get(k, 0) + n
    return out


def verdict(heard, expected=SPARK_IDS):
    """-> (ok, [plain lines]) from classify()'s result."""
    lines, ok = [], True
    missing = [i for i in expected if i not in heard['sparks']]
    for i in expected:
        if i in heard['sparks']:
            lines.append(f'  OK   SPARK {i} ({MODULE_OF.get(i, "?")})')
        else:
            lines.append(f'  --   SPARK {i} ({MODULE_OF.get(i, "?")}) not heard: check its CAN wires, power and ID')
    extra = sorted(i for i in heard['sparks'] if i not in expected)
    if extra:
        lines.append(f'  ??   SPARK IDs not in the desk\'s list: {extra} (a wrong ID set in REV Hardware Client?)')
    lines.append(f'  {"OK" if heard["pdh"] else "--"}   PDH {"heard" if heard["pdh"] else "not heard (fine if it is not on this bus)"}')
    if heard['roborio']:
        ok = False
        lines.append('  !!   A roboRIO is on the bus: unplug its CAN wires before the Pi drives (the Pi refuses while it hears one).')
    if missing:
        ok = False
    return ok, lines


# ---------- talking to the Pi ----------

def run(cmd, sudo=False):
    if sudo and os.geteuid() != 0:
        cmd = ['sudo'] + cmd
    return subprocess.run(cmd, capture_output=True, text=True)


def config_path():
    for p in ('/boot/firmware/config.txt', '/boot/config.txt'):
        if os.path.exists(p):
            return p
    return None


def listen(iface, secs):
    """-> {can_id: frames} for `secs` seconds, with a raw CAN socket (no extra tools needed)."""
    counts = {}
    s = socket.socket(socket.PF_CAN, socket.SOCK_RAW, socket.CAN_RAW)
    s.bind((iface,))
    s.settimeout(0.2)
    end = time.time() + secs
    while time.time() < end:
        try:
            frame = s.recv(16)
        except socket.timeout:
            continue
        cid = struct.unpack('=I', frame[:4])[0]
        if cid & socket.CAN_EFF_FLAG:
            cid &= socket.CAN_EFF_MASK
            counts[cid] = counts.get(cid, 0) + 1
    s.close()
    return counts


def ask(q):
    try:
        return input(q + ' [y/N] ').strip().lower() in ('y', 'yes')
    except EOFError:
        return False


def main(argv):
    def opt(name, default):
        return type(default)(argv[argv.index(name) + 1]) if name in argv else default
    iface, int_gpio, osc, secs = opt('--iface', 'can0'), opt('--int', 25), opt('--osc', 40000000), opt('--secs', 3.0)
    setup = '--setup' in argv

    print('\n== 1. HAT driver in the boot settings')
    cfg = config_path()
    text = open(cfg).read() if cfg else ''
    line = find_overlay(text)
    if line:
        print(f'  OK   {cfg}: {line}')
        g = overlay_int_gpio(line)
        if g is not None and pin_clash(g):
            print('  !!  ', pin_clash(g))
            return 1
    else:
        want = overlay_line(int_gpio, osc)
        print(f'  --   No CAN HAT overlay in {cfg or "config.txt"}. It needs:\n         dtparam=spi=on\n         {want}')
        if pin_clash(int_gpio):
            print('  !!  ', pin_clash(int_gpio))
            return 1
        if setup and cfg and ask(f'  Add {"these lines" if not spi_on(text) else "that line"} to {cfg}?'):
            add = ('' if spi_on(text) else 'dtparam=spi=on\n') + want + '\n'
            r = subprocess.run((['sudo'] if os.geteuid() else []) + ['tee', '-a', cfg], input='\n# MaxDesk CAN HAT\n' + add,
                               capture_output=True, text=True)
            print('  Added. Now reboot (sudo reboot) and run this again.' if r.returncode == 0 else '  Could not write: ' + r.stderr.strip())
        else:
            print('  Run with --setup to add it, or add it by hand, then reboot.')
        return 1

    print(f'\n== 2. CAN port {iface}')
    if not os.path.exists(f'/sys/class/net/{iface}'):
        print(f'  --   {iface} does not exist: the driver did not find the HAT.')
        print('       Reboot if you just added the overlay. Otherwise check the HAT is seated on all 40 pins, and the')
        print('       crystal (oscillator=) and interrupt pin match its sheet. `dmesg | grep -i mcp` shows what the driver said.')
        return 1
    print(f'  OK   {iface} is there')

    print(f'\n== 3. {iface} up at 1 Mbit/s classic CAN')
    link = parse_link(run(['ip', '-details', '-statistics', 'link', 'show', iface]).stdout)
    if not link['up'] or link['bitrate'] != 1000000 or link['fd']:
        print(f'  --   {iface}: up={link["up"]}, bitrate={link["bitrate"]}, FD={link["fd"]} (needs up, 1000000, no FD)')
        if setup and ask(f'  Set {iface} to come up at 1 Mbit/s classic at every boot (and now)?'):
            r = subprocess.run((['sudo'] if os.geteuid() else []) + ['tee', NETWORK_FILE], input=NETWORK_TEXT.format(iface=iface),
                               capture_output=True, text=True)
            if r.returncode == 0:
                run(['systemctl', 'enable', '--now', 'systemd-networkd'], sudo=True)
                run(['ip', 'link', 'set', iface, 'down'], sudo=True)
                run(['ip', 'link', 'set', iface, 'up', 'type', 'can', 'bitrate', '1000000', 'restart-ms', '100'], sudo=True)
                link = parse_link(run(['ip', '-details', '-statistics', 'link', 'show', iface]).stdout)
                print(f'  {"OK" if link["up"] and link["bitrate"] == 1000000 else "--"}   now: up={link["up"]}, bitrate={link["bitrate"]}')
            else:
                print('  Could not write: ' + r.stderr.strip())
        if not link['up'] or link['bitrate'] != 1000000:
            print('  Run with --setup to fix it.')
            return 1
    elif not os.path.exists(NETWORK_FILE):
        # up now (set by hand, e.g. after a loopback test) but nothing brings it up at boot (found 2026-12-23)
        print(f'  --   {iface} is up now, but {NETWORK_FILE} is missing, so it will be DOWN after a reboot.')
        print(f'       Fix: sudo ip link set {iface} down, then run this with --setup.')
    else:
        print(f'  OK   up, 1 Mbit/s, classic; state {link["state"]}')

    before = link['errors']
    print(f'\n== 4. Listening {secs:g} s: who is on the bus?')
    try:
        heard = classify(listen(iface, secs))
    except OSError as e:
        print('  --   Could not listen:', e)
        return 1
    ok, lines = verdict(heard)
    print('\n'.join(lines))
    after = parse_link(run(['ip', '-details', '-statistics', 'link', 'show', iface]).stdout)
    grew = {k: after['errors'].get(k, 0) - v for k, v in before.items() if after['errors'].get(k, 0) > v}
    if after['state'] not in ('ERROR-ACTIVE', '?'):
        ok = False
        print(f'  !!   Bus state {after["state"]}: wiring or termination problem (one 120 ohm at each end of the chain).')
    if grew:
        ok = False
        print(f'  !!   Errors while listening: {grew}. Check CAN H / L are not swapped and the 120 ohm ends.')
    elif before:
        print('  OK   no bus errors while listening')
    if not sum(heard['sparks'].values()) and not heard['pdh']:
        print('  --   Nothing heard at all: is the battery on and the breaker closed? CAN H / L swapped?')

    print('\n== 5. Next')
    if not ok:
        print('  Fix the items marked -- or !! above, then run this again.')
        return 1
    print('  Everything checks out. Next: the zero-motion enable test (wheels on blocks; nothing turns, the SPARK')
    print('  lights should go from blinking to solid while it says ENABLED).')
    if ask('  Run it now (python3 tools/can/fw25_enable_test.py)?'):
        return subprocess.call(['python3', os.path.join(REPO, 'tools', 'can', 'fw25_enable_test.py'), iface])
    return 0


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
