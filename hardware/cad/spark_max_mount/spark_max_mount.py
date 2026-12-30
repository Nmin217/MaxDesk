#!/usr/bin/env python3
r"""Saddle for TWO SPARK MAXes (REV-11-2158), one on each SIDE of a 2 x 1 in frame rail (owner's idea, 2026-12-30; the first
version was a tray with both on top: it hung 28 mm over each side of the rail and stood 31 mm above it).

It drops over the rail from above. Each SPARK MAX stands on a ledge, its label facing out, lengthwise along the rail; two zip ties hold it.
The same two #10-32 x 2-1/2 in bolts as before go down through the top and the 2 in tall rail (nylock underneath). No holes in the
rail's sides. Print 4: one per swerve module, on the side rail next to it.

Sizes: REV's specs, 70 x 35 x 25.5 mm body. Ports and wires are on the two END faces: the saddle is shorter, so they stay free.

Seen from the end of the rail:
                 bolt
             ____|____
            |  ______ |
       tie =| |      | |= tie (slot through the leg)
     [SPARK]| | rail | |[SPARK]
     [ MAX ]| |      | |[ MAX ]
     |______| |______| |______|   ledge with a small lip

Each tie: down the groove on the leg's rail side, out under the ledge, up over the SPARK MAX, back in through the slot. Put the ties in
their grooves BEFORE the saddle goes on the rail. Ties: up to 4.8 mm (3/16 in) wide, 200 mm (8 in) or longer.
Print: PETG (PLA only to try the fit), standing on its end as exported, no supports, 4 walls, 40 %.

    python3 spark_max_mount.py            # writes spark_max_mount.step / .stl / .png
    python3 spark_max_mount.py --check    # the checks only
"""
import os
import sys

import cadquery as cq

SM_L, SM_W, SM_H = 70.0, 35.0, 25.5                 # SPARK MAX (REV)
RAIL_W, RAIL_H = 25.4, 50.8
HOLE_PITCH = 25.4                                   # every other #10 hole on the 1/2 in pitch
FIT_RAIL = 0.3                                      # clearance each side of the rail
FIT = 0.5                                           # ... of the SPARK MAX
LEG = 5.0
TOP = 6.0
UNDER_HEAD = 2.5                                    # plastic under the bolt head, as before: the same bolts fit
HEAD_D, BOLT_D = 10.6, 5.0
LENGTH = 62.0                                       # shorter than the SPARK MAX: its ends hang free
BOTTOM = -46.0                                      # below the rail's top; the side bumper units start at the rail's underside (-50.8)
LEDGE = 3.0
LIP, LIP_H = 2.5, 6.0
TIE_W, TIE_H, TIE_X = 5.4, 2.2, 21.0                # ties: width, groove depth, distance from the middle

LEG_IN = RAIL_W / 2 + FIT_RAIL
LEG_OUT = LEG_IN + LEG
SM_Z = BOTTOM + LEDGE                               # the SPARK MAX's underside
SM_Y = LEG_OUT + FIT + SM_H / 2                     # its middle, out from the rail's middle
OUT = LEG_OUT + 2 * FIT + SM_H + LIP


def build():
    """x along the rail, y across it, z = 0 on the rail's top face."""
    def box(y0, y1, z0, z1, x0=-LENGTH / 2, x1=LENGTH / 2):
        return cq.Workplane("XY").box(x1 - x0, y1 - y0, z1 - z0).translate(((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2))
    p = box(-LEG_OUT, LEG_OUT, 0, TOP)
    for s in (1, -1):
        def side(a, b, z0, z1, **k):
            return box(min(s * a, s * b), max(s * a, s * b), z0, z1, **k)
        p = p.union(side(LEG_IN, LEG_OUT, BOTTOM, TOP)).union(side(LEG_IN, OUT, BOTTOM, SM_Z)).union(side(OUT - LIP, OUT, BOTTOM, SM_Z + LIP_H))
        for x in (-TIE_X, TIE_X):
            k = dict(x0=x - TIE_W / 2, x1=x + TIE_W / 2)
            top = SM_Z + SM_W
            p = p.cut(side(LEG_IN - 1, LEG_IN + TIE_H, BOTTOM - 1, top + TIE_H, **k)).cut(side(LEG_IN - 1, LEG_OUT + 1, top - 0.5, top + TIE_H, **k))
    for x in (-HOLE_PITCH / 2, HOLE_PITCH / 2):
        p = p.cut(cq.Workplane("XY").center(x, 0).circle(BOLT_D / 2).extrude(TOP)).cut(
            cq.Workplane("XY").workplane(offset=UNDER_HEAD).center(x, 0).circle(HEAD_D / 2).extrude(TOP))
    return p


def spark(s):
    """A SPARK MAX in its place, s = 1 or -1: which side of the rail."""
    return cq.Workplane("XY").box(SM_L, SM_H, SM_W).translate((0, s * SM_Y, SM_Z + SM_W / 2))


def check():
    ok = True

    def say(cond, msg):
        nonlocal ok
        ok &= bool(cond)
        print(("ok    " if cond else "FAIL  ") + msg)
    p = build()
    rail = cq.Workplane("XY").box(300, RAIL_W, RAIL_H).translate((0, 0, -RAIL_H / 2))

    def vol(a, b):
        v = a.intersect(b).val()
        return v.Volume() if v else 0
    say(p.val().isValid() and p.solids().size() == 1, f"one valid solid, {p.val().Volume() / 1000:.1f} cm3")
    say(vol(p, rail) < 0.01, "the rail fits inside")
    say(vol(p, spark(1)) < 0.01 and vol(p, spark(-1)) < 0.01, "both SPARK MAXes fit")
    say(BOTTOM > -RAIL_H + 3, f"ends {RAIL_H + BOTTOM:.1f} mm above the rail's underside: clear of the side bumper units")
    say(OUT - RAIL_W / 2 < 38, f"sticks out {OUT - RAIL_W / 2:.1f} mm from the rail's face; the side bumper bar's edge is 39 mm out, so the bar is touched first")
    say(LEG - TIE_H >= 2.5, f"{LEG - TIE_H:.1f} mm of leg left behind a tie")
    stack = UNDER_HEAD + RAIL_H + 1.5 + 6.0
    say(stack <= 63.5, f"#10-32 x 2-1/2 in is long enough: needs {stack:.1f} of 63.5 mm")
    say(TOP - UNDER_HEAD >= 3.4, "a 3.3 mm button head sits below the top")
    b = p.val().BoundingBox()
    print(f"      {b.xlen:.0f} x {b.ylen:.0f} x {b.zlen:.0f} mm; {TOP:.0f} mm above the rail (the old tray with SPARKs: 31.5)")
    return ok


def tie_picture(path):
    """The end of the rail, cut through a tie: where the zip tie runs."""
    import matplotlib
    matplotlib.use("Agg")
    import matplotlib.pyplot as plt
    from matplotlib.patches import Rectangle as R
    fig, ax = plt.subplots(figsize=(10, 7))
    o = dict(fc="#f28c28", ec="#7a3d00")
    top = SM_Z + SM_W
    ax.add_patch(R((-RAIL_W / 2, -RAIL_H), RAIL_W, RAIL_H, fc="#c5cad3", ec="#666"))
    ax.text(0, -30, "rail", ha="center", fontsize=14)
    ax.add_patch(R((-LEG_OUT, 0), 2 * LEG_OUT, TOP, **o))
    for s in (1, -1):
        def r(a, b, z0, z1, **k):
            ax.add_patch(R((min(s * a, s * b), z0), abs(b - a), z1 - z0, **k))
        r(LEG_IN, LEG_OUT, top + TIE_H, TOP, **o)                    # above the slot
        r(LEG_IN + TIE_H, LEG_OUT, BOTTOM, top - 0.5, **o)           # behind the groove
        r(LEG_OUT, OUT, BOTTOM, SM_Z, **o)
        r(OUT - LIP, OUT, SM_Z, SM_Z + LIP_H, **o)
        y = SM_Y - SM_H / 2
        r(y, y + SM_H, SM_Z, top, fc="#343a42", ec="black")
        ax.text(s * SM_Y, SM_Z + SM_W / 2, "SPARK\nMAX", color="white", ha="center", va="center", fontsize=13)
        g, e, u, t = LEG_IN + TIE_H / 2, OUT + 1.2, BOTTOM - 1.2, top + 1
        ax.plot([s * q for q in (g, g, e, e, g)], [t, u, u, t, t], color="#d1242f", lw=4)
    ax.annotate("1. in through the hole\n(2 holes each side = 2 ties)", (LEG_OUT, top + 1), (52, 6), fontsize=12, arrowprops=dict(arrowstyle="->"))
    ax.annotate("2. down the groove between\nthe saddle and the rail", (LEG_IN + 1, -32), (52, -18), fontsize=12, arrowprops=dict(arrowstyle="->"))
    ax.annotate("3. out at the bottom,\nunder the ledge", (OUT - 8, BOTTOM - 1.2), (52, -56), fontsize=12, arrowprops=dict(arrowstyle="->"))
    ax.annotate("4. up over the SPARK MAX,\nclose it here", (OUT + 1.2, -25), (52, -36), fontsize=12, arrowprops=dict(arrowstyle="->"))
    ax.set_xlim(-52, 112)
    ax.set_ylim(-62, 18)
    ax.set_aspect("equal")
    ax.set_axis_off()
    ax.set_title("Seen from the end of the rail. Red = zip tie", fontsize=15)
    fig.savefig(path, dpi=90, bbox_inches="tight")


def picture(path):
    import matplotlib
    matplotlib.use("Agg")
    import matplotlib.pyplot as plt
    from mpl_toolkits.mplot3d.art3d import Poly3DCollection
    import numpy as np
    rail = cq.Workplane("XY").box(130, RAIL_W, RAIL_H).translate((0, 0, -RAIL_H / 2))
    fig = plt.figure(figsize=(14, 6))
    for i, (title, parts) in enumerate((("Saddle alone", ((build(), "#f28c28"),)),
                                        ("On the rail, one SPARK MAX each side", ((rail, "#c5cad3"), (build(), "#f28c28"), (spark(1), "#343a42"), (spark(-1), "#343a42"))))):
        ax = fig.add_subplot(1, 2, i + 1, projection="3d")
        T, C = [], []
        for s, k in parts:
            v, f = s.val().tessellate(0.3)
            v = np.array([q.toTuple() for q in v])
            rgb = np.array(matplotlib.colors.to_rgb(k))
            for t in f:
                q = v[list(t)]
                n = np.cross(q[1] - q[0], q[2] - q[0])
                n = n / (np.linalg.norm(n) or 1)
                m = max(np.linalg.norm(q[a] - q[b]) for a, b in ((0, 1), (1, 2), (2, 0)))
                todo = [q]
                while m > 12:                       # small triangles, or matplotlib draws them in the wrong order
                    todo = [w for a in todo for w in ((a[0], (a[0] + a[1]) / 2, (a[0] + a[2]) / 2), (a[1], (a[0] + a[1]) / 2, (a[1] + a[2]) / 2),
                                                     (a[2], (a[0] + a[2]) / 2, (a[1] + a[2]) / 2), ((a[0] + a[1]) / 2, (a[1] + a[2]) / 2, (a[0] + a[2]) / 2))]
                    m /= 2
                T += todo
                C += [np.clip(rgb * (0.55 + 0.45 * abs(n @ np.array([.35, .5, .8]))), 0, 1)] * len(todo)
        ax.add_collection3d(Poly3DCollection([np.array(t) for t in T], facecolors=C, edgecolors=C, linewidths=0.2))
        ax.set_xlim(-55, 55)
        ax.set_ylim(-55, 55)
        ax.set_zlim(-80, 30)
        ax.set_box_aspect((1, 1, 1))
        ax.view_init(24, 38)
        ax.set_axis_off()
        ax.set_title(title, fontsize=15)
    fig.savefig(path, dpi=100, bbox_inches="tight")


if __name__ == "__main__":
    good = check()
    if "--check" in sys.argv:
        sys.exit(0 if good else 1)
    here = os.path.dirname(os.path.abspath(__file__))
    part = build()
    cq.exporters.export(part, os.path.join(here, "spark_max_mount.step"))
    up = part.rotate((0, 0, 0), (0, 1, 0), 90)      # standing on its end
    up = up.translate((0, 0, -up.val().BoundingBox().zmin))
    cq.exporters.export(up, os.path.join(here, "spark_max_mount.stl"), tolerance=0.05, angularTolerance=0.1)
    picture(os.path.join(here, "spark_max_mount.png"))
    tie_picture(os.path.join(here, "spark_max_mount_close.png"))
    print("wrote spark_max_mount.step / .stl / .png, spark_max_mount_close.png (where the ties run)")
    sys.exit(0 if good else 1)
