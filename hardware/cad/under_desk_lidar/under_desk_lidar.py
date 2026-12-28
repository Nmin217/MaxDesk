#!/usr/bin/env python3
"""Bracket that hangs an RPLIDAR C1 upside down under the desk top. Print 2 (the same part for both).

    pip install cadquery matplotlib
    python3 under_desk_lidar.py            # checks, then .stl / .step and the pictures
    python3 under_desk_lidar.py --check

A hat shape: two flanges screwed up into the desk top, two side walls, and a floor the C1 hangs from by its own four
bottom screws (M2.5). Both ends are open: the cable leaves through either one. Between the flanges it is open at the
top too, so the LiDAR is screwed on at the bench, and the bracket then goes up as one piece.
Print: PETG, standing on END (exported that way): the same outline all the way up, no supports, and the layers run
along the load instead of being pulled apart by it. 4 walls, 40 %.

Millimetres. x = along the bracket (the open direction), y = flange to flange, z = 0 at the underside of the desk top.
"""
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, ".."))
from cadkit import IN, Checks, overlap, save, shade  # noqa: E402

# RPLIDAR C1
C1_W, C1_H, C1_SCAN = 55.6, 41.3, 29.8      # Slamtec datasheet v1.1, fig 4-1
C1_WIN = (23.1, 38.0)                       # the round part (window), above its base; keep all of it clear
C1_HOLES = 43.0                             # M2.5, square pattern (datasheet; NOT the 40.6 we had measured)
C1_DEEP = 4.0                               # datasheet: a longer screw damages it
SCAN_BELOW = 60.0                           # the scan hangs this far under the desk top (what the app draws and the sim uses)

FLOOR_T, WALL_T, FLANGE_T, FLANGE = 5.0, 5.0, 5.0, 20.0
IN_W = C1_W + 6.0                           # inside the walls
LEN = 58.0
SCREW, SCREW_HEAD = 4.6, 9.0                # #8 wood screws
SCREW_X = 20.0
M25, M25_HEAD, M25_HEAD_H = 2.9, 5.2, 2.5   # M2.5 socket head
M25_LEN = 8.0
SEAT = M25_LEN - 3.0                        # plastic under the screw head -> 3 mm into the LiDAR
FLOOR_Z = -(SCAN_BELOW - C1_SCAN)           # underside of the floor = the C1's base

# places on the desk top, robot/pi/frames.js (metres from its centre; x = away from the person sitting, y = left)
PLACES = {"high_fr": (-0.300, -0.528), "high_bl": (0.300, 0.528)}
TOP = (30 * IN, 48 * IN)


def check(c):
    c.say(abs(FLOOR_Z - C1_SCAN + SCAN_BELOW) < 0.01, f"scan plane {SCAN_BELOW:.0f} mm under the desk top")
    c.say(C1_WIN[0] > 0, f"the bracket ends at the LiDAR's base: nothing of it is nearer than {C1_WIN[0]:.0f} mm to the window")
    c.say(M25_LEN - SEAT <= C1_DEEP - 0.5, f"M2.5 x {M25_LEN:.0f} screws go {M25_LEN - SEAT:.0f} mm into the LiDAR ({C1_DEEP:.0f} allowed)")
    room = -FLOOR_Z - FLOOR_T
    c.say(room > 15, f"{room:.0f} mm between the floor and the desk top: room for the cable's loop and the screw heads")
    c.say(C1_HOLES / 2 + M25_HEAD / 2 < IN_W / 2 - 1, "a screwdriver reaches all four LiDAR screws from above")
    for n, (x, y) in PLACES.items():
        ex, ey = TOP[0] / 2 - abs(x) * 1000, TOP[1] / 2 - abs(y) * 1000
        half = IN_W / 2 + WALL_T + FLANGE
        c.say(min(ex, ey) > half + 15, f"{n}: LiDAR centre {ex:.0f} mm ({ex / IN:.2f} in) from the {'front' if x < 0 else 'back'} edge, "
              f"{ey:.0f} mm ({ey / IN:.2f} in) from the {'right' if y < 0 else 'left'} edge; the bracket stays "
              f"{min(ex, ey) - half:.0f} mm inside")


def build():
    import cadquery as cq
    a, b, e = IN_W / 2, IN_W / 2 + WALL_T, IN_W / 2 + WALL_T + FLANGE
    pts = [(-e, 0), (-a, 0), (-a, FLOOR_Z + FLOOR_T), (a, FLOOR_Z + FLOOR_T), (a, 0), (e, 0), (e, -FLANGE_T), (b, -FLANGE_T),
           (b, FLOOR_Z), (-b, FLOOR_Z), (-b, -FLANGE_T), (-e, -FLANGE_T)]
    p = cq.Workplane("YZ").polyline(pts).close().extrude(LEN).translate((-LEN / 2, 0, 0))
    for s in (-1, 1):                       # rounded where it bends: that's where a hat bracket cracks
        p = p.edges(cq.selectors.NearestToPointSelector((0, s * b, -FLANGE_T))).fillet(5)
        p = p.edges(cq.selectors.NearestToPointSelector((0, s * a, FLOOR_Z + FLOOR_T))).fillet(4)
        p = p.edges(cq.selectors.NearestToPointSelector((0, s * b, FLOOR_Z))).fillet(4)
    for sx in (-1, 1):
        for sy in (-1, 1):
            x, y = sx * SCREW_X, sy * (b + FLANGE / 2 + 1)
            p = p.cut(cq.Workplane("XY", origin=(x, y, -FLANGE_T)).circle(SCREW / 2).extrude(FLANGE_T))
            p = p.cut(cq.Workplane("XY", origin=(x, y, -FLANGE_T)).circle(SCREW_HEAD / 2)
                      .workplane(offset=2.6).circle(SCREW / 2).loft())
            x, y = sx * C1_HOLES / 2, sy * C1_HOLES / 2
            p = p.cut(cq.Workplane("XY", origin=(x, y, FLOOR_Z)).circle(M25 / 2).extrude(FLOOR_T + 5))
            p = p.cut(cq.Workplane("XY", origin=(x, y, FLOOR_Z + SEAT)).circle(M25_HEAD / 2 + 0.4).extrude(20))
    for sx in (-1, 1):                      # zip tie pairs: the cable's pull ends here, not at the LiDAR's plug
        for y in (-5, 5):
            p = p.cut(cq.Workplane("XY", origin=(sx * 22, y, FLOOR_Z)).rect(5.5, 2.4).extrude(FLOOR_T))
    return p


def c1():
    """The LiDAR, hanging."""
    import cadquery as cq
    z = FLOOR_Z
    base = cq.Workplane("XY", origin=(0, 0, z - C1_WIN[0])).rect(C1_W, C1_W).extrude(C1_WIN[0]).edges("|Z").fillet(4)
    win = cq.Workplane("XY", origin=(0, 0, z - C1_WIN[1])).circle(C1_W / 2 - 1).extrude(C1_WIN[1] - C1_WIN[0])
    cap = cq.Workplane("XY", origin=(0, 0, z - C1_H)).circle(C1_W / 2 - 1).extrude(C1_H - C1_WIN[1])
    return base, win, cap


def pictures(p):
    import cadquery as cq
    import matplotlib
    matplotlib.use("Agg")
    import matplotlib.pyplot as plt
    from matplotlib.patches import Circle, Rectangle
    fig = plt.figure(figsize=(16, 6.5))
    base, win, cap = c1()
    top = cq.Workplane("XY").rect(150, 130).extrude(6)
    for i, (items, el, az, t) in enumerate((
            ([(p, "#e07b2a"), (base, "#3a3f45"), (win, "#9fd3ff"), (cap, "#3a3f45"), (top, "#c9a27a")], -22, 35,
             "Hanging under the desk top, looking up"),
            ([(p, "#e07b2a")], 32, 35, "The bracket alone, from above"))):
        ax = fig.add_subplot(1, 2, i + 1, projection="3d")
        shade(ax, items, el, az, 1.25)
        ax.set_title(t)
    fig.savefig(os.path.join(HERE, "under_desk_lidar.png"), dpi=90, bbox_inches="tight")

    fig, ax = plt.subplots(figsize=(12, 8))         # desk top from ABOVE, the person sitting at the bottom
    ax.add_patch(Rectangle((-24, -15), 48, 30, fc="#ead8bf", ec="#7a5a30"))
    for s in (-1, 1):
        ax.add_patch(Rectangle((s * 42.375 / 2 - 1, 3 - 1.25), 2, 2.5, fc="#888", ec="#444"))
    ax.text(0, 3, "desk legs (grey)", ha="center", va="center", color="#555")
    for n, (x, y) in PLACES.items():
        X, Y = -y / 0.0254, x / 0.0254              # picture right = the sitter's right
        h, w = LEN / IN / 2, (IN_W / 2 + WALL_T + FLANGE) / IN
        ax.add_patch(Rectangle((X - w, Y - h), 2 * w, 2 * h, fc="#e07b2a", ec="#333"))
        ax.add_patch(Circle((X, Y), C1_W / 2 / IN, fc="#3a3f45"))
        sx, sy = (1 if X > 0 else -1), (1 if Y > 0 else -1)
        ax.annotate("", (X, Y), (sx * 24, Y), arrowprops=dict(arrowstyle="<->", color="#1f4e9a"))
        ax.annotate("", (X, Y), (X, sy * 15), arrowprops=dict(arrowstyle="<->", color="#1f4e9a"))
        ax.text(sx * 24.4, Y, f"{24 - abs(X):.2f} in", ha="left" if sx > 0 else "right", va="center", color="#1f4e9a", fontsize=12)
        ax.text(X, sy * 15.8, f"{15 - abs(Y):.2f} in", ha="center", va="center", color="#1f4e9a", fontsize=12)
        ax.text(X - sx * 3.2, Y, n, ha="right" if sx > 0 else "left", va="center", fontsize=12)
    ax.text(0, -17.4, "FRONT: you sit here", ha="center", fontsize=13)
    ax.text(0, 17, "BACK", ha="center", fontsize=13)
    ax.set_xlim(-29, 29), ax.set_ylim(-18.5, 18.5), ax.set_aspect("equal"), ax.axis("off")
    ax.set_title("Where the two brackets go, seen from above THROUGH the desk top")
    fig.savefig(os.path.join(HERE, "under_desk_lidar_places.png"), dpi=90, bbox_inches="tight")


if __name__ == "__main__":
    c = Checks()
    check(c)
    if "--check" not in sys.argv:
        p = build()
        for q, n in zip(c1(), ("base", "window", "cap")):
            v = overlap(p, q)
            c.say(v < 0.5, f"bracket and LiDAR {n} overlap {v:.1f} mm3")
        save(c, HERE, "under_desk_lidar", p.rotate((0, 0, 0), (0, 1, 0), 90))
        pictures(p)
    sys.exit(0 if c.ok else 1)
