#!/usr/bin/env python3
"""Room snapshot from ONE LiDAR (2026-12-23): stand the desk still, record for a few seconds, and get a map picture to
hold next to a photo of the real room. For checking the LiDAR's picture of the room before the desk maps while driving.

    python3 tools/lidar_room.py                      15 s, the first LiDAR found, picture in ~/maxdesk-room/
    python3 tools/lidar_room.py --seconds 30 --port /dev/serial/by-id/...
    python3 tools/lidar_room.py --sim                a pretend LiDAR (no hardware)
    python3 tools/lidar_room.py --from-json ~/maxdesk-room/room-....json --up-deg 270 \
        --label "0,1.5,tool chest"                   redraw a recording turned to match a photo, with labels

Nothing moves. Stop the desk program first (sudo systemctl stop maxdesk-dryrun): only one program can read a LiDAR.
Writes room-<time>.svg (open it in any browser) and room-<time>.json (every point, for later).

The picture: the LiDAR in the middle, its 0-degree mark straight up, rings every 1 m, a grid every 0.5 m. Solid dots =
things it saw in (or next to) the same place in most turns (walls, furniture); faint dots = things seen only sometimes (people
walking by, chair legs at the edge of its view). Angles go clockwise, as the LiDAR counts them, so its right is right.
"""
import argparse
import json
import math
import os
import subprocess
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lidar_one import READER, find_port  # noqa: E402

CELL_M = 0.03          # grid cell for "the same place"
STEADY = 0.4           # seen in at least this share of turns = steady
MIN_RANGE_M = 0.12     # closer is the LiDAR's own housing / the frame right next to it


def xy(deg, m):
    """LiDAR angle (degrees, clockwise from its 0 mark) and range -> x right, y ahead (metres)."""
    a = math.radians(deg)
    return m * math.sin(a), m * math.cos(a)


def build_map(turns, cell=CELL_M, steady=STEADY, min_range=MIN_RANGE_M):
    """turns: list of [[deg, m], ...] (one per LiDAR turn). Returns (steady_cells, other_cells, n_turns); cells are
    {(i, j): share of turns that hit it}."""
    # A spot counts as hit in a turn if it or a next-door spot was: far away the LiDAR's points land a few cm apart
    # from turn to turn, so an exact 3 cm spot would call a steady wall 'only sometimes'.
    hits, cells = {}, set()
    for pts in turns:
        seen = set()
        for deg, m in pts:
            if not m or m < min_range:
                continue
            x, y = xy(deg, m)
            seen.add((round(x / cell), round(y / cell)))
        cells |= seen
        near = {(i + di, j + dj) for i, j in seen for di in (-1, 0, 1) for dj in (-1, 0, 1)}
        for c in near:
            hits[c] = hits.get(c, 0) + 1
    hits = {c: hits[c] for c in cells}
    n = max(1, len(turns))
    share = {c: h / n for c, h in hits.items()}
    return ({c: s for c, s in share.items() if s >= steady},
            {c: s for c, s in share.items() if s < steady}, len(turns))


def wall_distances(steady_cells, cell=CELL_M, half_width_deg=8.0):
    """Nearest steady thing in 4 directions (0 mark = 'ahead'), metres or None."""
    out = {}
    for name, centre in (('ahead (0 mark)', 0.0), ('right', 90.0), ('behind', 180.0), ('left', 270.0)):
        best = None
        for (i, j) in steady_cells:
            x, y = i * cell, j * cell
            d = math.hypot(x, y)
            ang = math.degrees(math.atan2(x, y)) % 360
            if abs((ang - centre + 180) % 360 - 180) <= half_width_deg and (best is None or d < best):
                best = d
        out[name] = best
    return out


def svg(steady_cells, other_cells, n_turns, cell=CELL_M, title='', up_deg=0.0, labels=()):
    """up_deg: the LiDAR angle drawn straight up (turn the map to match a photo). labels: (deg, m, text) in LiDAR
    angles, written on the map."""
    cu, su = math.cos(math.radians(up_deg)), math.sin(math.radians(up_deg))

    def turn(x, y):
        return x * cu - y * su, y * cu + x * su
    pts = list(steady_cells) + list(other_cells)
    # Shown out to where 93 % of the steady spots are (one stray far reflection shouldn't shrink the room to a dot).
    # (A few spots far beyond, e.g. through a doorway, are left off the edge.)
    d = sorted(math.hypot(i * cell, j * cell) for i, j in (steady_cells or pts)) or [2.0]
    reach = max(2.0, d[min(len(d) - 1, int(len(d) * 0.93))])
    R = min(12.0, math.ceil(reach + 0.3))           # metres shown each side
    W = 900
    k = (W / 2 - 40) / R                             # px per metre
    cx = cy = W / 2
    o = [f'<svg xmlns="http://www.w3.org/2000/svg" width="{W}" height="{W + 70}" viewBox="0 0 {W} {W + 70}" '
         f'font-family="Arial, sans-serif">', f'<rect width="{W}" height="{W + 70}" fill="#ffffff"/>']
    g = 0.5
    n = int(R / g)
    for s in range(-n, n + 1):
        p = s * g * k
        o.append(f'<line x1="{cx + p:.1f}" y1="{cy - R * k:.1f}" x2="{cx + p:.1f}" y2="{cy + R * k:.1f}" stroke="#eef1f4"/>')
        o.append(f'<line x1="{cx - R * k:.1f}" y1="{cy + p:.1f}" x2="{cx + R * k:.1f}" y2="{cy + p:.1f}" stroke="#eef1f4"/>')
    for r in range(1, int(R) + 1):
        o.append(f'<circle cx="{cx}" cy="{cy}" r="{r * k:.1f}" fill="none" stroke="#c9d1d9" stroke-dasharray="4 4"/>')
        o.append(f'<text x="{cx + 4}" y="{cy - r * k - 4:.1f}" font-size="12" fill="#8b949e">{r} m</text>')
    dot = max(1.6, cell * k * 0.55)
    for cells, colour in ((other_cells, '#9ecbff'), (steady_cells, '#0b3d91')):
        for (i, j), s in cells.items():
            if abs(i * cell) > R or abs(j * cell) > R:
                continue
            tx, ty = turn(i * cell, j * cell)
            x, y = cx + tx * k, cy - ty * k
            op = 0.35 + 0.65 * min(1.0, s) if colour == '#0b3d91' else 0.25 + 0.5 * s
            o.append(f'<circle cx="{x:.1f}" cy="{y:.1f}" r="{dot:.1f}" fill="{colour}" fill-opacity="{op:.2f}"/>')
    o.append(f'<circle cx="{cx}" cy="{cy}" r="7" fill="#d1242f"/>')
    o.append(f'<g transform="rotate({-up_deg:.1f} {cx} {cy})">'
             f'<line x1="{cx}" y1="{cy}" x2="{cx}" y2="{cy - 40}" stroke="#d1242f" stroke-width="3"/>'
             f'<polygon points="{cx - 7},{cy - 36} {cx + 7},{cy - 36} {cx},{cy - 50}" fill="#d1242f"/></g>')
    if up_deg % 360 == 0:
        o.append(f'<text x="{cx}" y="22" font-size="15" text-anchor="middle" fill="#d1242f">LiDAR 0° mark this way</text>')
        o.append(f'<text x="{W - 14}" y="{cy - 6}" font-size="14" text-anchor="end" fill="#57606a">its right</text>')
        o.append(f'<text x="14" y="{cy - 6}" font-size="14" fill="#57606a">its left</text>')
    else:
        o.append(f'<text x="{cx}" y="22" font-size="15" text-anchor="middle" fill="#d1242f">Turned to match the photo '
                 f'(red arrow = LiDAR 0° mark)</text>')
    for deg, m, text in labels:
        lx, ly = turn(*xy(deg, m))
        x, y = cx + lx * k, cy - ly * k
        o.append(f'<text x="{x:.1f}" y="{y:.1f}" font-size="15" font-weight="bold" text-anchor="middle" '
                 f'fill="#bf3989" stroke="#ffffff" stroke-width="4" paint-order="stroke">{text}</text>')
    by = W + 20
    o.append(f'<line x1="30" y1="{by}" x2="{30 + k:.1f}" y2="{by}" stroke="#24292f" stroke-width="3"/>')
    o.append(f'<text x="30" y="{by + 18}" font-size="13" fill="#24292f">1 m</text>')
    o.append(f'<circle cx="{110 + k:.0f}" cy="{by}" r="5" fill="#0b3d91"/><text x="{120 + k:.0f}" y="{by + 5}" '
             f'font-size="13">seen in most turns (walls, furniture)</text>')
    o.append(f'<circle cx="{110 + k:.0f}" cy="{by + 22}" r="5" fill="#9ecbff"/><text x="{120 + k:.0f}" y="{by + 27}" '
             f'font-size="13">seen only sometimes (moving, or at the edge of its view)</text>')
    o.append(f'<text x="{W - 14}" y="{by + 5}" font-size="12" text-anchor="end" fill="#57606a">{n_turns} turns · '
             f'{len(steady_cells)} steady + {len(other_cells)} other 3 cm spots</text>')
    if title:
        o.append(f'<text x="{W - 14}" y="{by + 25}" font-size="12" text-anchor="end" fill="#57606a">{title}</text>')
    o.append('</svg>')
    return '\n'.join(o)


def record(port, seconds, sim, baud):
    cmd = [sys.executable, '-B', READER, '--unit', f'room={port}', '--baud', str(baud)] + (['--sim'] if sim else [])
    proc = subprocess.Popen(cmd, stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True)
    turns, started, last_err = [], None, None
    deadline = time.monotonic() + seconds + 12          # +12: the C1 takes a few seconds to spin up
    try:
        for line in proc.stdout:
            msg = json.loads(line)
            if 'error' in msg:
                last_err = msg['error']
                print('LiDAR: ' + msg['error'])
            elif 'pts' in msg and msg['pts']:
                if started is None:
                    started = time.monotonic()
                    print(f'LiDAR spinning: recording {seconds:g} s. Keep still (and out of its view if you can)...')
                turns.append(msg['pts'])
                if time.monotonic() - started >= seconds:
                    break
            if time.monotonic() > deadline:
                break
    finally:
        try:
            proc.stdin.close()
        except OSError:
            pass
        proc.wait(timeout=5)
    return turns, last_err


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--port', default=None)
    ap.add_argument('--seconds', type=float, default=15.0)
    ap.add_argument('--baud', type=int, default=460800)
    ap.add_argument('--sim', action='store_true')
    ap.add_argument('--out', default=os.path.join(os.path.expanduser('~'), 'maxdesk-room'))
    ap.add_argument('--from-json', default=None, help='redraw an earlier recording instead of recording')
    ap.add_argument('--up-deg', type=float, default=0.0, help='LiDAR angle to draw straight up (match a photo)')
    ap.add_argument('--label', action='append', default=[], help='"deg,metres,text" written on the map')
    a = ap.parse_args(argv)
    labels = []
    for l in a.label:
        deg, m, text = l.split(',', 2)
        labels.append((float(deg), float(m), text))
    if a.from_json:
        with open(a.from_json, encoding='utf-8') as f:
            rec = json.load(f)
        steady, other, n = build_map(rec['turns'])
        out = os.path.splitext(a.from_json)[0] + ('-turned' if a.up_deg else '') + '.svg'
        with open(out, 'w', encoding='utf-8') as f:
            f.write(svg(steady, other, n, title=rec.get('when', '').replace('_', ' '), up_deg=a.up_deg, labels=labels))
        print('Picture: ' + out)
        return 0
    port = 'sim' if a.sim else (a.port or find_port())
    if not port:
        print('No LiDAR found (/dev/ttyUSB*). Plugged in?')
        return 2
    turns, err = record(port, a.seconds, a.sim, a.baud)
    if len(turns) < 5:
        print(f'Only {len(turns)} turns recorded{": " + err if err else ""}. Is the desk program still using it?')
        return 1
    steady, other, n = build_map(turns)
    stamp = time.strftime('%Y-%m-%d_%H%M%S')
    os.makedirs(a.out, exist_ok=True)
    base = os.path.join(a.out, f'room-{stamp}')
    with open(base + '.svg', 'w', encoding='utf-8') as f:
        f.write(svg(steady, other, n, title=stamp.replace('_', ' ')))
    with open(base + '.json', 'w', encoding='utf-8') as f:
        json.dump({'when': stamp, 'port': port, 'turns': turns}, f)
    print(f'{n} turns, {len(steady)} steady spots, {len(other)} others. Nearest steady thing:')
    for name, d in wall_distances(steady).items():
        print(f'  {name:15s} ' + (f'{d:.2f} m' if d is not None else 'nothing seen'))
    print('Picture: ' + base + '.svg')
    return 0


if __name__ == '__main__':
    sys.exit(main())
