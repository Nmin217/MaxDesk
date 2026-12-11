#!/usr/bin/env python3
"""Mirror: the real modules (on blocks, roboRIO "Phone app" mode) follow the VIRTUAL desk of the Pi's dry run.

    Pi: tools/pi_dry_run.js (virtual desk in the pretend room)  --Wi-Fi-->  laptop: this script
        --USB-->  roboRIO: firmware/module-test, mode "Phone app"  -->  real wheels, MODULES ON BLOCKS

20 times a second it reads the virtual desk's pose from the Pi's bridge (/v1/state), works out how fast it is
moving forward / sideways and turning in its OWN frame, and publishes that to /AppDrive/cmd exactly like
app_link.py does: [seq, forward, left, -1, turn counter-clockwise], each -1..1 of the bench program's top speed.
Drive the virtual desk from the phone app (or Summon it) and the real wheels steer and spin the same way.

Safety: if the Pi stops answering or the virtual desk's clock stops, this sends Stop and then stops changing seq,
and the bench program stops everything 0.3 s later. The Driver Station is still the real disable (Enter / space).
Don't run app_link.py at the same time: both publish the same command.

  py -3.13 mirror_link.py --code 123456              pair with the Pi (the 6-digit code the dry run prints)
  py -3.13 mirror_link.py --code 123456 --print      print what it would send; nothing goes to the roboRIO
"""
import argparse
import json
import math
import sys
import time
import urllib.request

HZ = 20
VMAX = 0.8    # virtual desk speed (m/s) that maps to the bench program's full (bench-capped) speed
WMAX = 2.0    # virtual turning rate (rad/s) that maps to its full turn
DEADBAND = 0.03
WINDOW_S = 0.2    # speed is measured across this much of the virtual desk's time, not one step (steps are noisy)
HOLD_S = 0.25     # no new virtual state for this long (wall clock) -> Stop. Shorter gaps repeat the last command.
MOVE_ON, MOVE_OFF = 0.06, 0.03   # start driving above this stick size, stop below that (no flicker near zero)


def chassis_from_poses(p0, p1, dt):
    """Two virtual-desk poses {x, y, theta} (plan metres, y DOWN the screen, theta growing clockwise as seen from
    above) dt seconds apart -> (forward m/s, left m/s, counter-clockwise rad/s) in the desk's own frame.
    Measured on the dry run 2026-12-09: at theta 0 'forward' moves -y and 'right' moves +x; 'turn right' grows theta;
    at theta 90 deg forward is +x."""
    if dt <= 0:
        return 0.0, 0.0, 0.0
    dx, dy = (p1['x'] - p0['x']) / dt, (p1['y'] - p0['y']) / dt
    th = p0['theta']
    fwd = dx * math.sin(th) - dy * math.cos(th)
    right = dx * math.cos(th) + dy * math.sin(th)
    dth = (p1['theta'] - p0['theta'] + math.pi) % (2 * math.pi) - math.pi
    return fwd, -right, -dth / dt


def command(fwd, left, ccw, vmax=VMAX, wmax=WMAX):
    """-> (x, y, turn) for /AppDrive/cmd, each clamped to -1..1, tiny values zeroed."""
    def c(v):
        v = max(-1.0, min(1.0, v))
        return 0.0 if abs(v) < DEADBAND else v
    return c(fwd / vmax), c(left / vmax), c(ccw / wmax)


def battery_body(value):
    """/MaxDesk/battery from the bench program, [volts, total amps, 1 if the volts are the PDH's] -> body for the Pi's /v1/real-battery, or None."""
    if not value or not (isinstance(value[0], (int, float)) and 3.0 < value[0] < 20.0):
        return None
    amps = value[1] if len(value) > 1 and isinstance(value[1], (int, float)) and math.isfinite(value[1]) else None
    return {'volts': round(float(value[0]), 2), 'amps': None if amps is None else round(float(amps), 1), 'source': 'PDH' if len(value) > 2 and value[2] == 1 else 'roboRIO'}


def wheels_body(names, values):
    """/MaxDesk/wheelNames + /MaxDesk/wheels (8 numbers a module, TestModule.appStatus()) -> the Pi's /v1/real-wheels
    body: one entry per module in the Pi's readModules() form, with jams as faults. None if it doesn't add up."""
    if not names or len(values) != 8 * len(names):
        return None
    out = []
    for i, name in enumerate(names):
        a, v, da, sa, temp, djam, sjam, ok = values[8 * i: 8 * i + 8]
        faults = (['drive jammed'] if djam else []) + (['steering jammed'] if sjam else [])
        out.append({'name': str(name), 'present': bool(ok), 'angleDeg': round(a, 1), 'driveMps': round(v, 3),
                    'driveCmdMps': None, 'driveAmps': round(da, 1), 'steerAmps': round(sa, 1),
                    'driveTempC': round(temp), 'turnTempC': None, 'faults': faults})
    return {'wheels': out}


class Mirror:
    """Virtual-desk states in, bench commands out. The Pi posts new states less often than we read them: a read with
    no new state repeats the last command (2026-12-09: sending Stop on those made the wheels twitch go-stop-go)."""

    def __init__(self, vmax=VMAX, wmax=WMAX):
        self.vmax, self.wmax = vmax, wmax
        self.hist = []            # (virtual time, pose)
        self.smooth = Smooth(0.4)
        self.last = (0.0, 0.0, 0.0)
        self.new_at = None        # wall time of the last new state
        self.moving = False

    def update(self, wall, t, pose):
        """-> (x, y, turn) to send, or None for Stop."""
        if self.hist and t < self.hist[-1][0] - 0.5:
            self.hist = []   # the virtual desk restarted (its clock went back to 0): start over. 2026-12-10: without
            # this the mirror ignored every new state after a Pi restart and sent only zeros.
        if not self.hist or t > self.hist[-1][0]:
            if self.hist and t - self.hist[-1][0] > 1.0:
                self.hist = []                          # a jump forward: start over
            self.hist.append((t, pose))
            self.new_at = wall
            while len(self.hist) > 2 and t - self.hist[1][0] >= WINDOW_S:
                self.hist.pop(0)
            if len(self.hist) >= 2:
                (t0, p0), (t1, p1) = self.hist[0], self.hist[-1]
                x, y, w = command(*self.smooth(chassis_from_poses(p0, p1, t1 - t0)), self.vmax, self.wmax)
                mag = math.hypot(x, y)
                self.moving = mag > (MOVE_OFF if self.moving else MOVE_ON)
                if not self.moving:
                    x = y = 0.0
                self.last = (x, y, w)
        if self.new_at is None or wall - self.new_at > HOLD_S:
            return None
        return self.last


class Smooth:
    """Light smoothing: the pose comes in steps, so raw differences jitter."""
    def __init__(self, a=0.5):
        self.a, self.v = a, None

    def __call__(self, v):
        self.v = v if self.v is None else tuple(self.a * n + (1 - self.a) * o for n, o in zip(v, self.v))
        return self.v


class Pi:
    def __init__(self, base, code):
        self.base = base.rstrip('/')
        body = json.dumps({'code': code}).encode()
        r = json.load(urllib.request.urlopen(urllib.request.Request(self.base + '/v1/pair', data=body, method='POST',
                                             headers={'Content-Type': 'application/json'}), timeout=5))
        if not r.get('paired'):
            raise SystemExit('Pairing with the Pi failed: ' + str(r.get('status')))
        self.h = {'Authorization': 'Bearer ' + r['token']}   # kept in memory only

    def post(self, path, body):
        req = urllib.request.Request(self.base + path, data=json.dumps(body).encode(), method='POST',
                                     headers={**self.h, 'Content-Type': 'application/json'})
        raw = urllib.request.urlopen(req, timeout=1).read()
        try:
            return json.loads(raw or b'{}')
        except ValueError:
            return {}

    def post_battery(self, body):
        req = urllib.request.Request(self.base + '/v1/real-battery', data=json.dumps(body).encode(), method='POST',
                                     headers={**self.h, 'Content-Type': 'application/json'})
        urllib.request.urlopen(req, timeout=1).read()

    def state(self):
        return json.load(urllib.request.urlopen(urllib.request.Request(self.base + '/v1/state', headers=self.h),
                                                timeout=1))


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__.split('\n')[0])
    ap.add_argument('--pi', default='http://maxdesk1.local:8787', help='the Pi bridge (default maxdesk1.local:8787)')
    ap.add_argument('--code', required=True, help="the 6-digit pairing code the Pi's dry run printed")
    ap.add_argument('--rio', default='172.22.11.2', help='roboRIO address (default: USB)')
    ap.add_argument('--vmax', type=float, default=VMAX)
    ap.add_argument('--wmax', type=float, default=WMAX)
    ap.add_argument('--print', action='store_true', help="print the commands; don't connect to the roboRIO")
    ap.add_argument('--log', help='CSV of every read: wall time, virtual time, pose, command sent (for diagnosis)')
    a = ap.parse_args(argv)
    from app_link import only_one_sender
    _lock = only_one_sender()
    pi = Pi(a.pi, a.code)
    nt = None
    if not a.print:
        from app_link import NtLink
        nt = NtLink(a.rio)
    bat_sub = nt.inst.getDoubleArrayTopic('/MaxDesk/battery').subscribe([]) if nt else None
    wheel_sub = nt.inst.getDoubleArrayTopic('/MaxDesk/wheels').subscribe([]) if nt else None
    name_sub = nt.inst.getStringArrayTopic('/MaxDesk/wheelNames').subscribe([]) if nt else None
    # Jam resets go to the roboRIO as [session, count]: it acts only on a new count within the same session, so a
    # restart of this program (new session) or of the roboRIO never resets anything by itself.
    reset_pub = nt.inst.getDoubleArrayTopic('/MaxDesk/resetJam').publish() if nt else None
    reset_session, reset_count = float(int(time.time()) % 1000000), 0
    if reset_pub:
        reset_pub.set([reset_session, 0.0])
    last_bat = last_wheels = 0.0
    reset_seen = None   # the first reset id we see may be old: only pass on ones that arrive after we start
    print(f'Mirroring the virtual desk to the roboRIO at {HZ} Hz. Bench program: mode "Phone app", Enable.'
          ' Ctrl+C to stop.', flush=True)
    seq, mirror, stopped, last_print = 0, Mirror(a.vmax, a.wmax), True, 0
    log = open(a.log, 'w') if a.log else None
    if log:
        log.write('wall,vt,x,y,theta,sent,fwd,left,turn,status\n')
    try:
        while True:
            t = time.time()
            out = None
            try:
                s = pi.state()
                out = mirror.update(t, float(s['time']), s['pose'])
            except Exception as e:   # Pi gone: Stop once the hold runs out, then let seq go stale
                out = mirror.update(t, -1.0, None) if mirror.hist else None
                if time.time() - last_print > 2:
                    print('Pi not answering:', e, flush=True)
                    last_print = time.time()
            fresh = out is not None
            if wheel_sub is not None and t - last_wheels >= 0.2 and nt.connected():   # real wheels, 5x a second
                last_wheels = t
                body = wheels_body(list(name_sub.get()), list(wheel_sub.get()))
                if body:
                    try:
                        r = pi.post('/v1/real-wheels', body) or {}
                        rid = (r.get('reset') or {}).get('id')
                        if rid is not None and reset_seen is not None and rid != reset_seen:
                            reset_count += 1
                            reset_pub.set([reset_session, float(reset_count)])   # the roboRIO resets the jam
                            nt.inst.flush()
                            print('Jam reset sent to the roboRIO for', (r.get('reset') or {}).get('name'), flush=True)
                        if rid is not None:
                            reset_seen = rid
                        elif reset_seen is None:
                            reset_seen = 0
                    except Exception:
                        pass
            if bat_sub is not None and t - last_bat >= 1.0:   # real battery: roboRIO -> Pi app, once a second
                last_bat = t
                body = battery_body(list(bat_sub.get()))
                if body:
                    try:
                        pi.post_battery(body)
                    except Exception:
                        pass
            x, y, turn = out if fresh else (0.0, 0.0, 0.0)
            if log:
                try:
                    p = s['pose']
                    log.write(f"{t:.3f},{s['time']},{p['x']},{p['y']},{p['theta']},{int(fresh or not stopped)},"
                              f"{x:.3f},{y:.3f},{turn:.3f},{str(s.get('status',''))[:40].replace(',', ';')}\n")
                except Exception:
                    log.write(f'{t:.3f},,,,,0,0,0,0,no state\n')
            if fresh or not stopped:
                seq += 1
                cmd = [float(seq), x, y, -1.0, turn] if fresh else [float(seq), 0.0, 0.0, -1.0, 0.0]
                if nt:
                    nt.send(cmd)
                stopped = not fresh
                if a.print or time.time() - last_print > 1:
                    link = '' if not nt else ('  roboRIO ok' if nt.connected() else '  roboRIO NOT connected')
                    print(f'forward {x:+.2f}  left {y:+.2f}  turn {turn:+.2f}{link}', flush=True)
                    last_print = time.time()
            time.sleep(max(0.0, 1.0 / HZ - (time.time() - t)))
    except KeyboardInterrupt:
        pass
    finally:
        if nt:
            nt.send([float(seq + 1), 0.0, 0.0, -1.0, 0.0])
    return 0


if __name__ == '__main__':
    sys.exit(main())
