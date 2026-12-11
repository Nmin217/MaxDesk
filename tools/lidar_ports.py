#!/usr/bin/env python3
"""Give each LiDAR's USB port a fixed name (/dev/lidar_low_fl, ...), one unit at a time.

All four RPLIDAR C1s use the same USB chip, so Linux can't tell them apart: /dev/ttyUSB0 may be a different unit after
each start. This names them by the USB PORT they're plugged into instead, so always plug each unit into the same port.

    python3 tools/lidar_ports.py            asks you to plug the units in one by one, then shows the rules
    python3 tools/lidar_ports.py --write    the same, then installs them (asks for your password in the terminal)

The unit names come from ~/.maxdesk/desk.json "lidars" (else the four defaults). Afterwards: `ls -l /dev/lidar_*`.
"""
import argparse
import glob
import json
import os
import re
import subprocess
import sys
import time

RULES = '/etc/udev/rules.d/99-maxdesk-lidar.rules'
DEFAULT_NAMES = ['low_fl', 'low_br', 'high_fr', 'high_bl']


def port_from_path(devpath):
    """'/devices/.../usb1/1-1/1-1.2/1-1.2:1.0/ttyUSB0/tty/ttyUSB0' -> '1-1.2:1.0' (the USB port's interface), or None."""
    parts = [p for p in devpath.split('/') if re.fullmatch(r'\d+-[\d.]+:\d+\.\d+', p)]
    return parts[-1] if parts else None


def rules_text(pairs):
    """[(name, port)] -> the udev rules file."""
    lines = ['# MaxDesk LiDARs: a fixed name per USB port (written by tools/lidar_ports.py)']
    for name, port in pairs:
        lines.append(f'SUBSYSTEM=="tty", KERNELS=="{port}", SYMLINK+="lidar_{name}"')
    return '\n'.join(lines) + '\n'


def check_pairs(pairs):
    """Problems with a list of (name, port): a port used twice, or a unit not found."""
    problems, seen = [], {}
    for name, port in pairs:
        if not port:
            problems.append(f'{name}: no USB port found')
        elif port in seen:
            problems.append(f'{name} and {seen[port]} are on the same port ({port}): each unit needs its own port')
        else:
            seen[port] = name
    return problems


def unit_names():
    home = os.environ.get('MAXDESK_DATA_DIR') or os.path.join(os.path.expanduser('~'), '.maxdesk')
    try:
        with open(os.path.join(home, 'desk.json')) as f:
            lidars = json.load(f).get('lidars')
        if isinstance(lidars, list) and lidars:
            return [str(u['name']) for u in lidars]
    except (OSError, ValueError, KeyError, TypeError):
        pass
    return DEFAULT_NAMES


def serial_devices():
    return set(glob.glob('/dev/ttyUSB*') + glob.glob('/dev/ttyACM*'))


def device_port(dev):
    out = subprocess.run(['udevadm', 'info', '-q', 'path', '-n', dev], capture_output=True, text=True)
    return port_from_path(out.stdout.strip()) if out.returncode == 0 else None


def wait_new(before, seconds=20):
    end = time.monotonic() + seconds
    while time.monotonic() < end:
        new = serial_devices() - before
        if new:
            time.sleep(0.5)          # let udev finish
            return sorted(serial_devices() - before)
        time.sleep(0.2)
    return []


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--write', action='store_true', help=f'install the rules in {RULES} (uses sudo)')
    args = ap.parse_args()
    names = unit_names()
    print(f'Units: {", ".join(names)}')
    input('Unplug ALL the LiDARs from the Pi, then press Enter... ')
    if serial_devices():
        print(f'(Other serial devices still plugged in, ignored: {", ".join(sorted(serial_devices()))})')
    pairs = []
    for name in names:
        before = serial_devices()
        input(f'\nPlug in the {name} LiDAR (the port it will always use), then press Enter... ')
        new = sorted(serial_devices() - before) or wait_new(before)
        if len(new) != 1:
            print(f'  Expected one new device, found {len(new)} ({", ".join(new) or "none"}). Is it plugged in? Start again.')
            return 1
        port = device_port(new[0])
        print(f'  {name}: {new[0]} on USB port {port}')
        pairs.append((name, port))
    problems = check_pairs(pairs)
    if problems:
        print('\n' + '\n'.join(problems))
        return 1
    text = rules_text(pairs)
    print('\n' + text)
    if not args.write:
        print(f'Run again with --write to install these in {RULES}.')
        return 0
    subprocess.run(['sudo', 'tee', RULES], input=text, text=True, stdout=subprocess.DEVNULL, check=True)
    subprocess.run(['sudo', 'udevadm', 'control', '--reload'], check=True)
    subprocess.run(['sudo', 'udevadm', 'trigger'], check=True)
    time.sleep(1)
    for name, _ in pairs:
        link = f'/dev/lidar_{name}'
        print(f'{link}: {"OK -> " + os.path.realpath(link) if os.path.exists(link) else "MISSING (unplug and replug it)"}')
    print('\nNext: node tools/lidar_check.js (is each one sending?), then --find-ignore, then --align.')
    return 0


if __name__ == '__main__':
    sys.exit(main())
