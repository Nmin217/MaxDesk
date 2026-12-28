#!/usr/bin/env python3
"""Bumper unit: holds a sliding bumper bar and the microswitch behind it. Print 14 (two per bar, seven bars), all the same.

    pip install cadquery matplotlib
    python3 bumper_unit.py            # checks, then .stl / .step and the picture
    python3 bumper_unit.py --check

The bar is 1-1/4 x 1/8 in aluminium flat bar, lying flat, with the rubber edge trim pushed on its outer edge. It slides about
4.7 mm: each unit has a #10 bolt going through a 3/8 in hole in the bar, so the bolt is guide and hard stop in one. Two
springs push it out. Pushed in ANYWHERE along its length, even at one end, the bar presses the switch of the nearer unit.

The same print fits everywhere, open side against the surface it is fixed to:
  desk top     under the edge, two #8 x 3/4 in wood screws up; the unit's u = DESK_EDGE_U is on the desk's edge
  side rails   under the rail, #10-32 bolts down through it, nylocks in the unit's hex pockets; u = 0 on the rail's outer
               face. One of the two bolts is the SPARK holder's own (2-3/4 in instead of 2-1/2), the other is 2-1/2 in
  back rail    on top of the rail, two #10-32 x 3 in bolts down through rail AND belly pan; u = 0 on the outer face
Print: PETG, flat side down, no supports, 4 walls, 40 %.

Millimetres. u = outward, v = along the edge, w = 0 on the inside floor, w = H at the surface it is fixed to.
"""
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, ".."))
from cadkit import IN, Checks, overlap, save, shade  # noqa: E402

# Omron SS-5GL, from its datasheet. FP/OP: hole line up to the lever at its tip
SW_L, SW_T = 19.8, 6.4
SW_HOLES, SW_HOLE_LEFT = 9.5, 5.1            # spacing; the first hole from the hinge end
SW_BACK, SW_TOP = 2.9, 7.7                   # case below / above the hole line
SW_FP, SW_OP, SW_OP_TOL, SW_MD, SW_OT = 13.6, 8.8, 0.8, 0.8, 1.2
SW_TERM = 6.4                                # terminal tips below the hole line
LEVER_W = 3.6

BAR_W, BAR_T = 31.75, 25.4 / 8
BAR_HOLE_IN = 12.7                           # the bar's hole, from its BACK edge
BAR_HOLE, PIN = 0.375 * IN, 0.19 * IN
PLAY = BAR_HOLE - PIN                        # the bar's travel
PRESSED = 7.85                               # hole line to the bar when it is pushed fully in
HOLE_LINE = -(PRESSED + PLAY)                # u of the switch's holes (the bar's back edge rests at u = 0)
PIN_U = BAR_HOLE_IN - PLAY / 2
FLOOR, H = 5.0, 10.0
PAD = SW_T / 2 - BAR_T / 2                   # lifts the bar so it meets the lever's middle
U0, U1, HALF = -30.0, 17.0, 39.0
SPRING_OD, SPRING_REST, SPRING_FREE = 6.35, 19.5, 25.4
SPR_V, SPR_W = 17.8, 7.2
FIX_U, FIX_V, FIX_D = -12.7, 31.75, 5.3      # 2-1/2 in apart: meets the tube's 1/2 in hole pattern
FIX_HEX, FIX_LEFT = 9.8, 6.0                 # hex pocket across its flats: a #10 nylock can't turn in it, a screw or bolt head fits too
DESK_EDGE_U = 21.0
PAN = 6.35                                   # belly pan, 1/4 in polycarbonate
SPARK_LEFT = 3.0                             # plastic under the bolt head in the SPARK holder
TRIM, TRIM_IN, TRIM_H = 5.0, 10.0, 7.5       # rubber in front of the bar, how far its lips reach back, its height (about)
CAP_LIP = 14.6                               # how far the corner caps' lip sticks out of the frame (its trim is the same)


def check(c):
    rest = PRESSED + PLAY
    c.say(rest >= SW_OP + SW_OP_TOL + SW_MD, f"bar out: lever at {rest:.1f} mm, every SS-5GL is released (needs {SW_OP + SW_OP_TOL + SW_MD:.1f})")
    c.say(PRESSED <= SW_OP - SW_OP_TOL, f"bar in: lever at {PRESSED:.2f} mm, even the latest switch has clicked ({SW_OP - SW_OP_TOL:.1f}); "
          f"a typical one clicks after {rest - SW_OP:.1f} of the {PLAY:.1f} mm")
    c.say(PRESSED >= SW_TOP and PRESSED >= SW_OP - SW_OP_TOL - SW_OT, "the bolt stops the bar before it reaches the switch's case")
    c.say(PAD + BAR_T + 1.2 + 2.9 < H, f"button head + washer on the bar: {PAD + BAR_T + 4.1:.1f} of the {H:.0f} mm under the desk top")
    c.say(PIN_U + 6.4 < DESK_EDGE_U, "desk top: the whole guide bolt is hidden under the edge")
    c.say(HOLE_LINE - SW_TERM > U0 + 5, f"wires: {HOLE_LINE - SW_TERM - U0:.0f} mm behind the switch's terminals")
    for n, extra, L in (("side rail", 0, 2.5), ("side rail, through the SPARK holder", SPARK_LEFT, 2.75), ("back rail + pan + washer", PAN + 1.2, 3.0)):
        left = L * IN - FIX_LEFT - 2 * IN - extra
        c.say(left >= 6.1, f"{n}: #10-32 x {L} in leaves {left:.1f} mm for the nylock (6.1 needed)")
    c.say(BAR_W - PLAY > CAP_LIP, f"frame: the bar sticks out {BAR_W:.0f} mm, pushed in {BAR_W - PLAY:.0f}, still past the corner caps' {CAP_LIP:.0f}")
    c.say(BAR_W - PLAY - TRIM_IN >= max(U1, PIN_U + 6.35), "the trim's lips clear the unit and the washer when the bar is pushed in")
    out = (48 - 43.375) / 2 * IN
    c.say(BAR_W + TRIM < out, f"side bars with trim: {BAR_W + TRIM:.0f} mm out, under the desk top's overhang ({out:.0f} mm)")
    print(f"        desk top bars stick out {BAR_W - DESK_EDGE_U:.0f} mm + the trim; the back rail's {BAR_W:.0f} mm + the trim")


def build():
    import cadquery as cq

    def box(u0, u1, v0, v1, w0, w1):
        return cq.Workplane("XY").box(u1 - u0, v1 - v0, w1 - w0, centered=False).translate((u0, v0, w0))
    p = box(U0, U1, -HALF, HALF, -FLOOR, 0).edges("|Z").fillet(4)
    front = -PLAY - 0.8                                       # everything tall stays behind the pushed-in bar
    for s in (-1, 1):
        a, b = SPR_V + SPR_W / 2, HALF
        p = p.union(box(U0, front, min(s * a, s * b), max(s * a, s * b), 0, H).edges("|Z").fillet(1.5))
        i = SPR_V - SPR_W / 2
        p = p.union(box(-SPRING_REST - 3, front, min(s * (i - 1.4), s * i), max(s * (i - 1.4), s * i), 0, 8.4))
        lo, hi = min(s * (i - 1.4), s * (a + 1)), max(s * (i - 1.4), s * (a + 1))
        p = p.union(box(-SPRING_REST - 3, -SPRING_REST, lo, hi, 0, 8.4))         # the spring pushes against this
        p = p.union(box(-SPRING_REST - 3, front, lo, hi, 6.9, 8.4))              # and can't jump out: a 7 mm bridge
        p = p.union(box(1, U1 - 1, min(s * 12, s * 32), max(s * 12, s * 32), 0, PAD))   # the bar slides on these
        p = p.cut(cq.Workplane("XY", origin=(FIX_U, s * FIX_V, -FLOOR)).circle(FIX_D / 2).extrude(FLOOR + H))
        p = p.cut(cq.Workplane("XY", origin=(FIX_U, s * FIX_V, -FLOOR)).polygon(6, FIX_HEX / 0.8660254).extrude(FLOOR + H - FIX_LEFT))
        p = p.cut(box(HOLE_LINE - 2, HOLE_LINE + 3, min(s * 10.3, s * 12.6), max(s * 10.3, s * 12.6), -FLOOR, 0))   # tie over the switch
        p = p.cut(box(U0 + 2.5, U0 + 7.5, s * 4 - 1.25, s * 4 + 1.25, -FLOOR, 0))                                  # tie on its wires
    p = p.union(cq.Workplane("XY", origin=(PIN_U, 0, 0)).circle(6.6).extrude(PAD))
    p = p.cut(cq.Workplane("XY", origin=(PIN_U, 0, -FLOOR)).circle(2.55).extrude(FLOOR + PAD))
    for v in switch_holes():
        p = p.union(cq.Workplane("XY", origin=(HOLE_LINE, v, 0)).circle(1.1).extrude(5))
    return p


def switch_holes():
    v = -SW_L / 2 + SW_HOLE_LEFT
    return v, v + SW_HOLES


def switch(lever_at):
    import cadquery as cq
    s = cq.Workplane("XY").box(SW_BACK + 7.0, SW_L, SW_T, centered=(False, True, False)).translate((HOLE_LINE - SW_BACK, 0, 0))
    for v in switch_holes():
        s = s.cut(cq.Workplane("XY", origin=(HOLE_LINE, v, 0)).circle(1.18).extrude(SW_T))
    w0 = SW_T / 2 - LEVER_W / 2
    lev = (cq.Workplane("XY", origin=(0, 0, w0)).polyline([(HOLE_LINE + 7.1, -SW_L / 2 + 1), (HOLE_LINE + lever_at - 0.35, SW_L / 2 - 0.3),
           (HOLE_LINE + lever_at - 0.05, SW_L / 2 - 0.3), (HOLE_LINE + 7.4, -SW_L / 2 + 1)]).close().extrude(LEVER_W))
    return s, lev


def bar(length=130.0, pushed=0.0):
    import cadquery as cq
    b = cq.Workplane("XY").box(BAR_W, length, BAR_T, centered=(False, True, False)).translate((-pushed, 0, PAD))
    b = b.cut(cq.Workplane("XY", origin=(BAR_HOLE_IN - pushed, 0, PAD)).circle(BAR_HOLE / 2).extrude(BAR_T))
    t = cq.Workplane("XY").box(TRIM_IN + TRIM, length, TRIM_H, centered=(False, True, True)).translate((BAR_W - TRIM_IN - pushed, 0, PAD + BAR_T / 2))
    return b, t.cut(cq.Workplane("XY").box(TRIM_IN, length, BAR_T, centered=(False, True, True)).translate((BAR_W - TRIM_IN - pushed, 0, PAD + BAR_T / 2)))


def hardware():
    import cadquery as cq
    top = PAD + BAR_T
    pin = cq.Workplane("XY", origin=(PIN_U, 0, -FLOOR - 7)).circle(PIN / 2).extrude(FLOOR + 7 + top + 1.2)
    head = (cq.Workplane("XY", origin=(PIN_U, 0, top)).circle(6.35).extrude(1.2)
            .union(cq.Workplane("XY", origin=(PIN_U, 0, top + 1.2)).circle(4.6).extrude(2.9))
            .union(cq.Workplane("XY", origin=(PIN_U, 0, -FLOOR - 6)).polygon(6, 10.8).extrude(6)))
    spr = cq.Workplane("XY")
    for s in (-1, 1):
        spr = spr.union(cq.Workplane("YZ", origin=(-SPRING_REST, s * SPR_V, SW_T / 2)).circle(SPRING_OD / 2).extrude(SPRING_REST))
    return pin, head, spr


def picture(p):
    import matplotlib
    matplotlib.use("Agg")
    import matplotlib.pyplot as plt
    fig = plt.figure(figsize=(17, 7))
    s, lev = switch(PRESSED + PLAY)
    b, t = bar()
    pin, head, spr = hardware()
    parts = [(p, "#e07b2a"), (s, "#30353b"), (lev, "#d9dde2"), (spr, "#9aa3ad")]
    ax = fig.add_subplot(1, 2, 1, projection="3d")
    ax = shade(ax, parts, 55, -35)
    ax.set_title("Unit with switch (black) and springs (grey), bar left out")
    ax = fig.add_subplot(1, 2, 2, projection="3d")
    ax = shade(ax, parts + [(b, "#b9c4d0"), (t, "#2b2b2b"), (pin, "#777"), (head, "#777")], 50, -35)
    ax.set_title("With the bar and its rubber trim (a short piece drawn)")
    fig.savefig(os.path.join(HERE, "bumper_unit.png"), dpi=90, bbox_inches="tight")


if __name__ == "__main__":
    c = Checks()
    check(c)
    if "--check" not in sys.argv:
        p = build()
        pin, head, spr = hardware()
        for name, pushed in (("out", 0.0), ("pushed in", PLAY)):
            s, lev = switch(PRESSED + PLAY - pushed)
            b, t = bar(pushed=pushed)
            v = max(overlap(x, y) for x, y in ((p, s), (p, lev), (p, b), (p, t), (b, s), (p, head), (s, head)))
            c.say(v < 0.5, f"bar {name}: solids overlap {v:.1f} mm3")
        c.say(overlap(p, spr) < 0.5, "springs fit their channels")
        save(c, HERE, "bumper_unit", p)
        picture(p)
    sys.exit(0 if c.ok else 1)
