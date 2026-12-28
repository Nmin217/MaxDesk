#!/usr/bin/env python3
"""Holder for the E-stop button (Omron A22E-M-02) under the desk top's front edge. Print 1.

    pip install cadquery matplotlib
    python3 estop_mount.py            # checks, then .stl / .step and the picture
    python3 estop_mount.py --check

The red mushroom ends a little INSIDE the desk's edge: a thigh, a chair arm or a wall can't press it by accident, a hand
finds it at once. Everything stays above the under-desk LiDARs' scan.
Print: PETG, front plate down (exported that way), no supports, 5 walls, 50 %.

Millimetres. x = along the edge, y = 0 at the desk's edge going in under it, z = 0 at the underside of the desk top.
"""
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, ".."))
from cadkit import Checks, overlap, save, shade  # noqa: E402

# Omron A22E-M-02, catalogue drawing (+-0.8)
HOLE, KEY_W, KEY_H = 22.6, 3.4, 24.3           # 22.3 +0.4; the lock ring's notch, 24.1 from its top to the far side
HEAD_D, OUT, DEPTH = 40.0, 32.0, 54.7          # mushroom, how far it sticks out, plate's front face to the blocks' back
BODY_H, BODY_W, LEVER_UP = 34.0, 30.0, 26.0    # behind the plate; the lock lever, above the centre
WIRES = 15.0
SCAN_BELOW = 60.0                              # the LiDARs' scan under the top

PLATE_T, FLANGE_T, RIB_T = 4.0, 5.0, 4.0
AXIS_Z = -35.0
FACE_Y = 36.0                                  # the plate's front face, in from the desk's edge
W, PLATE_W, PLATE_LOW = 96.0, 52.0, -56.0
FL = 62.0                                      # the flange, front to back
SCREW, SCREW_HEAD = 4.6, 9.0


def check(c):
    c.say(1 <= PLATE_T <= 5, f"plate {PLATE_T:.0f} mm (Omron: 1 to 5)")
    c.say(FACE_Y - OUT >= 3, f"the mushroom ends {FACE_Y - OUT:.0f} mm inside the desk's edge")
    c.say(FACE_Y - OUT > 0 and AXIS_Z + HEAD_D / 2 <= -13.5, f"mushroom's top {-(AXIS_Z + HEAD_D / 2):.0f} mm under the desk top: clear of the bumper bar")
    c.say(min(AXIS_Z - HEAD_D / 2, PLATE_LOW) >= -SCAN_BELOW + 3, f"lowest point {-min(AXIS_Z - HEAD_D / 2, PLATE_LOW):.0f} mm down: above the LiDARs' scan ({SCAN_BELOW:.0f})")
    c.say(-AXIS_Z - LEVER_UP - FLANGE_T >= 3, f"lock lever: {-AXIS_Z - LEVER_UP - FLANGE_T:.0f} mm to the flange")
    c.say(PLATE_W / 2 - RIB_T - BODY_W / 2 >= 5, f"{PLATE_W / 2 - RIB_T - BODY_W / 2:.0f} mm each side of the contact blocks for fingers and screws")
    print(f"        behind it keep {FACE_Y + DEPTH + WIRES:.0f} mm free from the desk's edge (blocks + wires)")


def build():
    import cadquery as cq
    y0, y1 = FACE_Y, FACE_Y + FL
    p = cq.Workplane("XY").box(W, FL, FLANGE_T, centered=(True, False, False)).translate((0, y0, -FLANGE_T)).edges("|Y and <Z").chamfer(1.5)
    p = p.union(cq.Workplane("XY").box(PLATE_W, PLATE_T, -PLATE_LOW, centered=(True, False, False)).translate((0, y0, PLATE_LOW)).edges("|Y and <Z").fillet(8))
    for s in (-1, 1):
        x = s * (PLATE_W / 2 - RIB_T / 2)
        r = (cq.Workplane("YZ").polyline([(y0, 0), (y1, 0), (y1, -FLANGE_T), (y0 + PLATE_T, PLATE_LOW + 14), (y0, PLATE_LOW + 14)]).close()
             .extrude(RIB_T).translate((x - RIB_T / 2, 0, 0)))
        p = p.union(r)
        for y in (y0 + 14, y1 - 12):
            sx = s * (W / 2 - 11)
            p = p.cut(cq.Workplane("XY", origin=(sx, y, -FLANGE_T)).circle(SCREW / 2).extrude(FLANGE_T))
            p = p.cut(cq.Workplane("XY", origin=(sx, y, -FLANGE_T)).circle(SCREW_HEAD / 2).workplane(offset=2.6).circle(SCREW / 2).loft())
    p = p.cut(cq.Workplane("XZ", origin=(0, y0, AXIS_Z)).circle(HOLE / 2).extrude(-PLATE_T))
    p = p.cut(cq.Workplane("XZ", origin=(0, y0, AXIS_Z + KEY_H - HOLE / 2 - 3)).rect(KEY_W, 6).extrude(-PLATE_T))
    for x in (-5, 5):
        p = p.cut(cq.Workplane("XY", origin=(x, y1 - 6, -FLANGE_T)).rect(2.5, 5.5).extrude(FLANGE_T))
    return p


def button():
    import cadquery as cq
    head = cq.Workplane("XZ", origin=(0, FACE_Y - OUT, AXIS_Z)).circle(HEAD_D / 2).extrude(-6.5)
    neck = (cq.Workplane("XZ", origin=(0, FACE_Y - OUT + 6.5, AXIS_Z)).circle(14).extrude(-(OUT - 6.5))
            .union(cq.Workplane("XZ", origin=(0, FACE_Y, AXIS_Z)).circle(11).extrude(-PLATE_T)))
    body = cq.Workplane("XY").box(BODY_W, DEPTH - PLATE_T, BODY_H, centered=(True, False, True)).translate((0, FACE_Y + PLATE_T, AXIS_Z))
    return head, neck, body


def picture(p):
    import cadquery as cq
    import matplotlib
    matplotlib.use("Agg")
    import matplotlib.pyplot as plt
    h, n, b = button()
    top = cq.Workplane("XY").box(150, 115, 8, centered=(True, False, False))
    fig = plt.figure(figsize=(16, 7))
    for i, (items, el, az, t) in enumerate((
            ([(p, "#e07b2a"), (h, "#d62828"), (n, "#e9c46a"), (b, "#30353b"), (top, "#c9a27a")], -14, -58, "Under the front edge, from where you sit, looking up"),
            ([(p, "#e07b2a"), (h, "#d62828"), (n, "#e9c46a"), (b, "#30353b")], 14, 48, "From behind: the contact blocks between the ribs"))):
        ax = fig.add_subplot(1, 2, i + 1, projection="3d")
        shade(ax, items, el, az, 1.25)
        ax.set_title(t)
    fig.savefig(os.path.join(HERE, "estop_mount.png"), dpi=90, bbox_inches="tight")


if __name__ == "__main__":
    c = Checks()
    check(c)
    if "--check" not in sys.argv:
        p = build()
        for q, n in zip(button(), ("mushroom", "neck", "contact blocks")):
            v = overlap(p, q)
            c.say(v < 0.5, f"holder and {n} overlap {v:.1f} mm3")
        save(c, HERE, "estop_mount", p.rotate((0, 0, 0), (1, 0, 0), 90))
        picture(p)
    sys.exit(0 if c.ok else 1)
