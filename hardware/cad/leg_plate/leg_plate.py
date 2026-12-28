#!/usr/bin/env python3
"""Plate between a desk leg column and the frame's side rail. 1/4 in aluminium, two of them.

    pip install cadquery ezdxf matplotlib
    python3 leg_plate.py            # checks, then the drawing, .step and (only once measured) leg_plate.dxf for the CNC
    python3 leg_plate.py --check

The column is 2 in wide and the rail only 1 in, so the column can't bolt straight to the rail. The plate goes on the
COLUMN first: four M8 screws with COUNTERSUNK heads come up from underneath and end flush, so the plate still sits flat
on the rail wherever the column's holes happen to be. Then the plate drops on the rail and two #10-32 x 2-3/4 in bolts go
down through the rail's full height, one in front of the column and one behind it. Their holes are slots, so each
meets one of the tube's pre-drilled holes (every 1/2 in).

NOT MEASURED YET: HOLES_X, HOLES_Y, COL_DEEP. While MEASURED is False no .dxf is written, on purpose.
Inches. x = across the rail, y = along it (+ towards the front of the desk), the column's centre at 0, 0.
"""
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, ".."))
from cadkit import Checks, IN  # noqa: E402

MEASURED = False                # True once the three numbers below are the real ones
HOLES_X, HOLES_Y = 1.25, 1.75   # the column's four M8 holes, centre to centre: across, front-to-back (GUESS)
COL_DEEP = 2.5                  # the column front to back (GUESS)
COL_WIDE = 2.0                  # owner, 18 Dec

T = 0.25                        # plate
W = 3.0
M8_CLEAR, M8_HEAD, M8_HEAD_H, M8_LEN = 8.8 / IN, 18.0 / IN, 5.0 / IN, 20 / IN   # M8 x 20, 90 deg countersunk (5 mm hex)
RAIL_W, RAIL_H, PITCH = 1.0, 2.0, 0.5
BOLT, BOLT_LEN, HEAD_R, NYLOCK = 0.201, 2.75, 0.156, 0.24
SLOT = 0.75                     # one 1/2 in pitch + the bolt: a tube hole always shows
OFF = 0.0625                    # the legs are 42-3/8 in apart, the side rails 42-1/2: the slots sit this much to the OUTER side
SLOT_Y = COL_DEEP / 2 + 0.10 + HEAD_R + (SLOT - BOLT) / 2     # bolt head clears the column at the slot's near end
EDGE = 0.30
L = 2 * (SLOT_Y + SLOT / 2 + EDGE)


def check(c):
    c.say(M8_HEAD_H < T, f"M8 countersunk head ({M8_HEAD_H * IN:.1f} mm) goes flush in the {T * IN:.2f} mm plate")
    c.say(HOLES_X / 2 + M8_HEAD / 2 < W / 2 - 0.1, "M8 heads stay inside the plate's edge")
    c.say(HOLES_X > M8_HEAD and HOLES_Y > M8_HEAD, "M8 heads don't run into each other")
    c.say(HOLES_Y / 2 + M8_HEAD / 2 < SLOT_Y - SLOT / 2, "M8 heads clear the slots")
    bite = (M8_LEN - T) * IN
    c.say(10 <= bite, f"M8 x 20: {bite:.1f} mm of thread into the column (the old M8 x 30 went through a foot of unknown thickness)")
    left = BOLT_LEN - T - RAIL_H
    c.say(left >= NYLOCK, f"#10-32 x {BOLT_LEN} in: {left:.2f} in left for the nylock ({NYLOCK} needed)")
    print(f"        (a 2-1/2 in bolt leaves {2.5 - T - RAIL_H:.2f} in: it only just fills the nut, nothing sticks out. Buy the 2-3/4 in)")
    print(f"        plate {W:.2f} x {L:.2f} x {T:.2f} in")


def m8():
    return [(sx * HOLES_X / 2, sy * HOLES_Y / 2) for sx in (-1, 1) for sy in (-1, 1)]


def build():
    """mm, the plate's underside at z = 0."""
    import cadquery as cq
    p = cq.Workplane("XY").box(W * IN, L * IN, T * IN, centered=(True, True, False)).edges("|Z").fillet(0.25 * IN)
    for x, y in m8():
        p = p.cut(cq.Workplane("XY").center(x * IN, y * IN).circle(M8_CLEAR * IN / 2).extrude(T * IN))
        p = p.cut(cq.Workplane("XY", origin=(x * IN, y * IN, 0)).circle(M8_HEAD * IN / 2)
                  .workplane(offset=(M8_HEAD - M8_CLEAR) * IN / 2).circle(M8_CLEAR * IN / 2).loft())
    for s in (-1, 1):
        p = p.cut(cq.Workplane("XY").center(OFF * IN, s * SLOT_Y * IN).slot2D(SLOT * IN, BOLT * IN, 90).extrude(T * IN))
    return p


def dxf(path):
    import ezdxf
    d = ezdxf.new("R2010")
    d.units = 1
    m = d.modelspace()
    for n, col in (("OUTSIDE_CUT", 7), ("HOLES_M8", 1), ("COUNTERSINK_90_FROM_BELOW", 6), ("SLOTS_0.201", 5)):
        d.layers.add(n, color=col)
    r, b = 0.25, 0.41421356
    x, y = W / 2, L / 2
    m.add_lwpolyline([(-x + r, -y, 0), (x - r, -y, b), (x, -y + r, 0), (x, y - r, b), (x - r, y, 0), (-x + r, y, b),
                      (-x, y - r, 0), (-x, -y + r, b)], format="xyb", close=True, dxfattribs={"layer": "OUTSIDE_CUT"})
    for hx, hy in m8():
        m.add_circle((hx, hy), M8_CLEAR / 2, dxfattribs={"layer": "HOLES_M8"})
        m.add_circle((hx, hy), M8_HEAD / 2, dxfattribs={"layer": "COUNTERSINK_90_FROM_BELOW"})
    w, h = BOLT / 2, (SLOT - BOLT) / 2
    for s in (-1, 1):
        c = s * SLOT_Y
        m.add_lwpolyline([(OFF - w, c - h, 1), (OFF + w, c - h, 0), (OFF + w, c + h, 1), (OFF - w, c + h, 0)], format="xyb", close=True,
                         dxfattribs={"layer": "SLOTS_0.201"})
    d.saveas(path)


def drawing(path):
    import matplotlib
    matplotlib.use("Agg")
    import matplotlib.pyplot as plt
    from matplotlib.patches import Circle, FancyBboxPatch, Rectangle
    fig, (a, b) = plt.subplots(1, 2, figsize=(13, 8.5), gridspec_kw=dict(width_ratios=(1, 1.15)))
    a.add_patch(FancyBboxPatch((-W / 2 + .25, -L / 2 + .25), W - .5, L - .5, boxstyle="round,pad=0.25", fc="#e7ebf2", ec="#222"))
    a.add_patch(Rectangle((OFF - RAIL_W / 2, -L / 2 - .5), RAIL_W, L + 1, fill=False, ec="#888", ls="--"))
    a.add_patch(Rectangle((-COL_WIDE / 2, -COL_DEEP / 2), COL_WIDE, COL_DEEP, fc="#c0392b", alpha=.18, ec="#7b241c", ls=":"))
    for x, y in m8():
        a.add_patch(Circle((x, y), M8_HEAD / 2, fill=False, ec="#8e44ad"))
        a.add_patch(Circle((x, y), M8_CLEAR / 2, fc="white", ec="#c0392b"))
    for s in (-1, 1):
        a.add_patch(FancyBboxPatch((OFF - 0.001, s * SLOT_Y - (SLOT - BOLT) / 2), .002, SLOT - BOLT,
                                   boxstyle=f"round,pad={BOLT / 2 - .001}", fc="white", ec="#1f4e9a"))

    def dim(ax, p, q, t, off=(0, 0)):
        ax.annotate("", p, q, arrowprops=dict(arrowstyle="<->", color="#1f4e9a"))
        ax.text((p[0] + q[0]) / 2 + off[0], (p[1] + q[1]) / 2 + off[1], t, ha="center", va="center", fontsize=10,
                bbox=dict(fc="white", ec="none", pad=1))
    g = "" if MEASURED else " ?"
    dim(a, (-W / 2, L / 2 + .8), (W / 2, L / 2 + .8), f"{W:.2f} in")
    dim(a, (W / 2 + .4, -L / 2), (W / 2 + .4, L / 2), f"{L:.2f}{g}")
    dim(a, (-HOLES_X / 2, -.05), (HOLES_X / 2, -.05), f"{HOLES_X:.2f}{g}")
    dim(a, (-W / 2 - .4, -HOLES_Y / 2), (-W / 2 - .4, HOLES_Y / 2), f"{HOLES_Y:.2f}{g}")
    a.text(0, -L / 2 - 1.0, "from above. Dashed: rail. Pink: desk leg column.\n4 holes for M8, countersunk 90 deg from BELOW; "
           "2 slots 0.201 x 0.75 in, 1/16 in off centre: that side goes OUTWARDS", ha="center", va="top", fontsize=10)
    a.set_xlim(-2.9, 2.9), a.set_ylim(-L / 2 - 1.9, L / 2 + 1.4), a.set_aspect("equal"), a.axis("off")
    # side view, along the rail
    b.add_patch(Rectangle((-5, -RAIL_H), 10, RAIL_H, fc="#c3cad3", ec="#444"))
    b.text(-4.6, -1, "side rail", va="center")
    b.add_patch(Rectangle((-L / 2, 0), L, T, fc="#7f8c9a", ec="#222"))
    b.add_patch(Rectangle((-COL_DEEP / 2, T), COL_DEEP, 3, fc="#c0392b", alpha=.8, ec="#7b241c"))
    b.text(0, 2, "desk leg", ha="center", color="white", fontsize=12)
    for s in (-1, 1):
        y = s * SLOT_Y
        b.add_patch(Rectangle((y - .095, T - BOLT_LEN), .19, BOLT_LEN, fc="#1f4e9a"))
        b.add_patch(Rectangle((y - HEAD_R, T), 2 * HEAD_R, .19, fc="#1f4e9a"))
        b.add_patch(Rectangle((y - .18, -RAIL_H - NYLOCK), .36, NYLOCK, fc="#333"))
        m = s * HOLES_Y / 2
        b.add_patch(Rectangle((m - .157, .08), .314, M8_LEN - .08, fc="#f1c40f", ec="#7a5a00"))
        b.add_patch(plt.Polygon([(m - M8_HEAD / 2, 0), (m + M8_HEAD / 2, 0), (m + .157, M8_HEAD_H), (m - .157, M8_HEAD_H)],
                                fc="#f1c40f", ec="#7a5a00"))
    b.text(0, -RAIL_H - .7, "Blue: #10-32 x 2-3/4 in + nylock, through the whole rail.\nYellow: M8 x 20 countersunk, up into the column, "
           "flush underneath", ha="center", va="top", fontsize=10)
    b.set_xlim(-5.2, 5.2), b.set_ylim(-4, 3.6), b.set_aspect("equal"), b.axis("off")
    fig.suptitle("Leg plate, 1/4 in aluminium, make 2" + ("" if MEASURED else
                 "     DRAFT, DO NOT CUT: sizes with a ? are guesses until the desk leg is measured"),
                 color="#222" if MEASURED else "#c0392b", fontsize=14)
    fig.savefig(path, dpi=95, bbox_inches="tight")


if __name__ == "__main__":
    c = Checks()
    check(c)
    if "--check" not in sys.argv:
        import cadquery as cq
        p = build()
        c.say(len(p.solids().vals()) == 1 and p.val().isValid(), "one sound solid")
        tag = "" if MEASURED else "_DRAFT"
        cq.exporters.export(p, os.path.join(HERE, f"leg_plate{tag}.step"))
        drawing(os.path.join(HERE, f"leg_plate{tag}.png"))
        if MEASURED:
            dxf(os.path.join(HERE, "leg_plate.dxf"))
        else:
            print("        no .dxf: set the real sizes and MEASURED = True first")
    sys.exit(0 if c.ok else 1)
