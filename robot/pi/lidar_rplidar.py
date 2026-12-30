#!/usr/bin/env python3
"""
RPLIDAR reader for the Pi (Slamtec C1, also A1/A2): reads one or more LiDARs on USB serial ports and prints each
full revolution as one JSON line, for lidar_bus.js.

Only the Python standard library is used (termios/fcntl set the port up), so nothing to install.

Protocol (Slamtec's standard "SCAN" mode, which the C1 and the A series all support):
  send  A5 25            stop
  send  A5 20            start scan
  reply A5 5A 05 00 00 40 81   (response descriptor), then a stream of 5-byte measurement nodes:
    byte 0: quality << 2 | (not S) << 1 | S     S = 1 on the first point of a new revolution
    byte 1: angle_q6 bits 0-6 << 1 | 1          (the low bit is a check bit, always 1)
    byte 2: angle_q6 bits 7-14                  angle = angle_q6 / 64 degrees, clockwise seen from above
    byte 3-4: distance_q2, little-endian        distance = distance_q2 / 4 millimetres (0 = no reading)
A node whose check bits are wrong means we lost byte alignment: skip one byte and look again.

Output, one line per revolution:  {"unit": "low_fl", "t": <monotonic s>, "n": <raw points>, "pts": [[deg, m], ...]}
Points are thinned to the nearest return in each 1-degree slot (about 360 per turn). Errors:
  {"unit": "...", "error": "..."}  and the unit is reopened once a second until it answers again.

Usage:
  python3 lidar_rplidar.py --unit low_fl=/dev/lidar_front_left --unit low_br=/dev/lidar_back_right [--baud 460800]
  python3 lidar_rplidar.py --sim --unit low_fl= --unit low_br=          (pretend LiDARs in a 6 x 4 m room)
The C1 runs at 460800 baud; the A1 and most A2s at 115200.
"""

import argparse
import json
import math
import os
import select
import struct
import sys
import time
try:   # Linux (the Pi); on Windows only the decoding below is used (tests/hardware/lidar-laptop)
    import fcntl
    import termios
except ImportError:
    fcntl = termios = None

WRAP_MIN_NODES = 50   # see ScanAssembler.feed
CMD_STOP = b'\xa5\x25'
CMD_SCAN = b'\xa5\x20'
SCAN_DESCRIPTOR = b'\xa5\x5a\x05\x00\x00\x40\x81'
NODE = 5
BIN_DEG = 1.0
MIN_M, MAX_M = 0.05, 12.0
BAUDS = {115200: termios.B115200, 230400: termios.B230400, 460800: getattr(termios, 'B460800', 0o010004),
         256000: getattr(termios, 'B256000', None)} if termios else {}


def node_ok(b0, b1):
    """Check bits: S and not-S must differ, and the low bit of byte 1 must be set."""
    s = b0 & 1
    return ((b0 >> 1) & 1) == (s ^ 1) and (b1 & 1) == 1


def decode_node(b):
    """(start, quality, angle_deg, distance_m) from 5 bytes, or None if the check bits are wrong."""
    if not node_ok(b[0], b[1]):
        return None
    start = b[0] & 1
    quality = b[0] >> 2
    angle = ((b[1] >> 1) | (b[2] << 7)) / 64.0
    dist = (b[3] | (b[4] << 8)) / 4.0 / 1000.0
    return start, quality, angle, dist


class ScanAssembler:
    """Feeds raw bytes (after the descriptor), hands back finished revolutions."""

    def __init__(self):
        self.buf = bytearray()
        self.pts = []          # (angle_deg, dist_m) of the revolution being collected
        self.raw = 0
        self.started = False   # ignore the partial revolution before the first start flag
        self.last_angle = None

    def feed(self, data):
        self.buf += data
        done = []
        i = 0
        while len(self.buf) - i >= NODE:
            n = decode_node(self.buf[i:i + NODE])
            if n is None:
                i += 1         # out of step: slide by one byte
                continue
            i += NODE
            start, quality, angle, dist = n
            # A new turn also starts when the angle wraps past 360: a corrupted byte can hide the start flag. Only
            # when this turn already has plenty of points: the C1 flags a new turn at ~357-359 degrees, just BEFORE
            # the wrap, and counting both cut a 3-5 point scrap off every other turn (first real C1, 2026-12-11).
            wrapped = (self.started and self.last_angle is not None and self.last_angle - angle > 180
                       and self.raw >= WRAP_MIN_NODES)
            self.last_angle = angle
            if start or wrapped:
                if self.started and self.pts:
                    done.append((self.raw, thin(self.pts)))
                self.pts, self.raw, self.started = [], 0, True
            if not self.started:
                continue
            self.raw += 1
            if quality > 0 and MIN_M <= dist <= MAX_M and 0.0 <= angle < 360.0:
                self.pts.append((angle, dist))
        del self.buf[:i]
        return done


def thin(pts):
    """Nearest return per BIN_DEG slot, sorted by angle."""
    best = {}
    for a, d in pts:
        k = int(a / BIN_DEG)
        if k not in best or d < best[k][1]:
            best[k] = (a, d)
    return [[round(a, 2), round(d, 4)] for a, d in (best[k] for k in sorted(best))]


def open_port(path, baud):
    fd = os.open(path, os.O_RDWR | os.O_NOCTTY | os.O_NONBLOCK)
    try:
        return set_port(fd, baud)
    except BaseException:
        os.close(fd)
        raise


def set_port(fd, baud):
    attrs = termios.tcgetattr(fd)
    attrs[0] = 0                                   # iflag: raw
    attrs[1] = 0                                   # oflag: raw
    attrs[2] = termios.CS8 | termios.CREAD | termios.CLOCAL
    attrs[3] = 0                                   # lflag: raw
    speed = BAUDS.get(baud)
    if speed is None:
        raise OSError(f'baud {baud} not supported here')
    attrs[4] = attrs[5] = speed
    termios.tcsetattr(fd, termios.TCSANOW, attrs)
    try:   # DTR low starts the motor on A1-style adapters; harmless on the C1
        fcntl.ioctl(fd, termios.TIOCMBIC, struct.pack('I', termios.TIOCM_DTR))
    except OSError:
        pass
    return fd


class Unit:
    def __init__(self, name, path, baud):
        self.name, self.path, self.baud = name, path, baud
        self.fd = None
        self.asm = None
        self.header = bytearray()
        self.retry_at = 0.0
        self.last_data = 0.0
        self.measuring = False   # measurements have started arriving (not just the "scanning" reply)

    def start(self, now):
        try:
            self.fd = open_port(self.path, self.baud)
            os.write(self.fd, CMD_STOP)
            time.sleep(0.05)
            termios.tcflush(self.fd, termios.TCIFLUSH)
            os.write(self.fd, CMD_SCAN)
            self.asm, self.header, self.last_data, self.measuring = None, bytearray(), now, False
            return None
        except (OSError, termios.error) as e:   # termios.error is NOT an OSError: the USB hub dropping out while a port was
            self.close()                        # being opened ended this whole program, and the robot stood still (2026-12-30)
            self.retry_at = now + 1.0
            return f'cannot open {self.path}: {getattr(e, "strerror", None) or e}'

    def close(self):
        if self.fd is not None:
            try:
                os.write(self.fd, CMD_STOP)
            except OSError:
                pass
            try:
                os.close(self.fd)
            except OSError:
                pass
        self.fd = None

    def read(self, now):
        """Returns (list of finished scans, error or None)."""
        try:
            data = os.read(self.fd, 65536)
        except BlockingIOError:
            return [], None
        except OSError as e:
            self.close()
            self.retry_at = now + 1.0
            return [], f'read failed on {self.path}: {e.strerror or e} (unplugged?)'
        if not data:
            # End of file: the port is gone (the USB device vanished, e.g. the hub re-connected and the LiDAR came back
            # as another ttyUSB). Not "no data yet": select() keeps saying readable, so this used to spin a CPU core at
            # 90 % forever and never reopen (Pi 5, 2026-12-23). Close it; the main loop reopens the path once a second.
            self.close()
            self.retry_at = now + 1.0
            return [], f'{self.path} closed (unplugged or the USB hub re-connected): reopening'
        self.last_data = now
        if self.asm is None:
            self.header += data
            k = self.header.find(SCAN_DESCRIPTOR)
            if k < 0:
                if len(self.header) > 4096:
                    self.close()
                    self.retry_at = now + 1.0
                    return [], f'{self.path} answered but not like an RPLIDAR (wrong baud rate?)'
                return [], None
            self.asm = ScanAssembler()
            data = bytes(self.header[k + len(SCAN_DESCRIPTOR):])
        if data:
            self.measuring = True
        return self.asm.feed(data), None


class SimUnit:
    """A pretend LiDAR in the middle of a 6 x 4 m room, turning 10 times a second, for testing without hardware."""

    def __init__(self, name):
        self.name = name
        self.next_t = 0.0
        self.k = 0

    def scan(self):
        pts = []
        for i in range(360):
            a = i + 0.5                                   # clockwise from the unit's front, like the real thing
            th = -math.radians(a)                        # counter-clockwise angle in the unit's frame
            c, s = math.cos(th), math.sin(th)
            d = min(3.0 / abs(c) if abs(c) > 1e-9 else 1e9, 2.0 / abs(s) if abs(s) > 1e-9 else 1e9)
            pts.append([round(a, 2), round(d, 4)])
        return pts


def main(argv=None):
    ap = argparse.ArgumentParser(description='RPLIDAR reader (standard library only)')
    ap.add_argument('--unit', action='append', default=[], help='name=/dev/ttyUSBx (repeat for each LiDAR)')
    ap.add_argument('--baud', type=int, default=460800)
    ap.add_argument('--sim', action='store_true')
    args = ap.parse_args(argv)
    out = sys.stdout

    def emit(obj):
        out.write(json.dumps(obj, separators=(',', ':')) + '\n')
        out.flush()

    pairs = [u.split('=', 1) if '=' in u else [u, ''] for u in args.unit]
    if not pairs:
        emit({'error': 'no --unit given'})
        return 2
    stdin_fd = sys.stdin.fileno()
    os.set_blocking(stdin_fd, False)
    emit({'ready': True, 'sim': args.sim, 'units': [p[0] for p in pairs]})

    if args.sim:
        units = [SimUnit(n) for n, _ in pairs]
        while True:
            r, _, _ = select.select([stdin_fd], [], [], 0.1)
            if r and not os.read(stdin_fd, 4096):
                return 0                                  # parent gone
            now = time.monotonic()
            for u in units:
                pts = u.scan()
                emit({'unit': u.name, 't': round(now, 4), 'n': len(pts), 'pts': pts})

    units = [Unit(n, p, args.baud) for n, p in pairs]
    for u in units:
        err = u.start(time.monotonic())
        if err:
            emit({'unit': u.name, 'error': err})
    try:
        while True:
            fds = [u.fd for u in units if u.fd is not None]
            r, _, _ = select.select(fds + [stdin_fd], [], [], 0.2)
            now = time.monotonic()
            if stdin_fd in r and not os.read(stdin_fd, 4096):
                return 0
            for u in units:
                if u.fd is None:
                    if now >= u.retry_at:
                        err = u.start(now)
                        if err:
                            emit({'unit': u.name, 'error': err})
                    continue
                if u.fd in r:
                    scans, err = u.read(now)
                    if err:
                        emit({'unit': u.name, 'error': err})
                    for raw, pts in scans:
                        emit({'unit': u.name, 't': round(now, 4), 'n': raw, 'pts': pts})
                # Silent: motor stalled, cable loose... start again. From standstill the C1 replies "scanning" at
                # once but sends measurements only when its motor is up to speed, a few seconds later (2026-12-11:
                # restarting after 2 s stopped the motor every time, so it never got going): allow 6 s for that.
                elif now - u.last_data > (2.0 if u.measuring else 6.0):
                    u.close()
                    u.retry_at = now
                    emit({'unit': u.name, 'error': f'no data from {u.path} for 2 s, restarting it'})
    finally:
        for u in units:
            u.close()


if __name__ == '__main__':
    try:
        sys.exit(main())
    except KeyboardInterrupt:
        sys.exit(0)
