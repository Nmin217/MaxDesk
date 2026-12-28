#!/usr/bin/env python3
"""Charging socket on the back rail, and the grip for the charger's end of it. Print 1 of each.

    pip install cadquery matplotlib
    python3 charge_plug.py            # checks, then .stl / .step and the picture
    python3 charge_plug.py --check

Both halves are a red + black Anderson Powerpole pair (the same connectors as the SPARK leads), which only mate the right
way round. The holder's pair is wired to the battery through its 10 A fuse, the grip's pair to the charger. When the grip
goes in, its top edge lifts the lever of an Omron SS-5GL (the bumpers' switch, COM + NC on GPIO 4): the desk then knows a cable
is in and won't drive. A broken switch wire reads the same way: it won't drive either.
Print: PETG, 4 walls, 40 %, no supports. Holder standing on its INNER face, grip flat (both exported that way).

Millimetres. s = outward (0 = back of the holder's connectors), v = along the rail, z = up from the rail's top.
"""
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, ".."))
from cadkit import IN, Checks, overlap, save, shade  # noqa: E402

# Anderson PP15-45, maker's drawings
PP_W, PP_H, PP_L, PP_MATED = 16.3, 8.4, 24.6, 41.2      # a red+black pair side by side, with the ribs
PP_PIN = 9.9                                            # the round hole between the two, back from the front (about: scaled)
# SS-5GL, see bumper/bumper_unit.py
SW_T, SW_TIP, SW_PITCH, PRESSED, FREE = 6.4, 14.5, 9.5, 7.85, 13.6
SW_LEFT, SW_LEN, SW_BACK, SW_TOP = 5.1, 19.8, 2.9, 7.7

FIT = 0.35
RAIL_IN, RAIL_OUT = -5.0, 20.4                          # the rail's two faces
FLOOR_Z = 17.0                                          # high enough for the back bumper bar to pass underneath
BAR_TOP = 10.6                                          # the bar's trim, above the rail
HALF, WALL = 32.0, 4.0
BOLT_V, BOLT_S, BOLT_D, HEAD, HEAD_Z = 25.4, 7.7, 5.3, 10.6, 6.0
GRIP_FLOOR, GRIP_WALL, GRIP_TOP = 3.0, 5.0, 28.0
GRIP_S0, GRIP_S1 = 26.0, 68.0
TONGUE = 21.4
SW_V = PP_W / 2 + FIT + GRIP_WALL / 2                   # over the grip's side wall
ARM_V, ARM_T, ARM_S = SW_V + SW_T / 2 + 0.1, 5.0, 53.0
TIP_S = 31.0
HOLE_Z = GRIP_TOP + PRESSED
ADJ = 3.0                                               # the switch can go up and down this much
IN_FRONT = PP_MATED - PP_L                              # the charger's pair starts here
BAR_REACH = RAIL_OUT + 31.75 + 5.0


def check(c):
    c.say(FLOOR_Z - GRIP_FLOOR > BAR_TOP + 2, f"grip's underside {FLOOR_Z - GRIP_FLOOR - BAR_TOP:.1f} mm above the back bumper bar")
    c.say(ARM_S < BAR_REACH, f"with nothing plugged in the bumper bar sticks out {BAR_REACH - ARM_S:.0f} mm further than the holder")
    left = 3.0 * IN - HEAD_Z - 2 * IN - 6.35 - 1.2            # rail, 1/4 in belly pan, washer
    c.say(left >= 6.1, f"#10-32 x 3 in through rail, pan and washer: {left:.1f} mm left for the nylock (6.1 needed)")
    c.say(TIP_S - 2 > GRIP_S0 + 2 and TIP_S > PP_L + 2, "the lever touches only the grip, never the holder's own connectors")
    c.say(HOLE_Z - ADJ / 2 - FREE < GRIP_TOP - 2, "the lever hangs into the grip's path when nothing is plugged in")
    c.say(SW_V - 1.8 > PP_W / 2 + 0.5 and HOLE_Z - 7.0 > FLOOR_Z + PP_H, "the lever hangs beside the connectors, the switch sits above them")
    c.say(16 - PP_H >= 5, f"M2 x 16 in the pair's middle hole: {16 - PP_H:.1f} mm into the plastic")


def box(s0, s1, v0, v1, z0, z1):
    import cadquery as cq
    return cq.Workplane("XY").box(s1 - s0, v1 - v0, z1 - z0, centered=False).translate((s0, v0, z0))


def cyl_v(s, z, d, v0, v1):
    import cadquery as cq
    return cq.Workplane("XZ", origin=(s, v0, z)).circle(d / 2).extrude(-(v1 - v0))


def build():
    import cadquery as cq
    w = PP_W / 2 + FIT
    p = box(RAIL_IN, RAIL_OUT, -HALF, HALF, 0, FLOOR_Z).edges("|X").fillet(2)
    for s in (-1, 1):
        a, b = sorted((s * w, s * (w + WALL)))
        p = p.union(box(RAIL_IN, RAIL_OUT, a, b, FLOOR_Z - 1, FLOOR_Z + PP_H))
        a, b = sorted((s * (w - 2.0), s * (w + 1)))
        p = p.union(box(RAIL_IN, -0.2, a, b, FLOOR_Z - 1, FLOOR_Z + PP_H))       # stops the pair being pushed in
    arm = (cq.Workplane("XZ", origin=(0, ARM_V, 0)).polyline([(RAIL_IN, FLOOR_Z - 1), (RAIL_OUT, FLOOR_Z - 1), (ARM_S, 26), (ARM_S, 45), (28, 45),
           (RAIL_IN, 30)]).close().extrude(-ARM_T))
    p = p.union(arm)
    for i in (0, 1):
        s = TIP_S + SW_TIP - i * SW_PITCH
        p = p.cut(box(s - 1.2, s + 1.2, ARM_V, ARM_V + ARM_T, HOLE_Z - ADJ / 2, HOLE_Z + ADJ / 2))
        for z in (-ADJ / 2, ADJ / 2):
            p = p.cut(cyl_v(s, HOLE_Z + z, 2.4, ARM_V, ARM_V + ARM_T))
    for sv in (-1, 1):
        p = p.cut(cq.Workplane("XY", origin=(BOLT_S, sv * BOLT_V, 0)).circle(BOLT_D / 2).extrude(FLOOR_Z))
        p = p.cut(cq.Workplane("XY", origin=(BOLT_S, sv * BOLT_V, HEAD_Z)).circle(HEAD / 2).extrude(40))
    p = p.cut(cq.Workplane("XY", origin=(PP_L - PP_PIN, 0, FLOOR_Z - 9)).circle(0.85).extrude(9))
    p = p.cut(box(RAIL_OUT - 6.2, 60, -HALF - 1, HALF + 1, -1, 11.2))             # the back bumper bar slides in here
    p = p.cut(box(2, 7, -HALF, HALF, 12.5, 14.5))                                 # a zip tie round it all, over the pair

    g = box(GRIP_S0, GRIP_S1, -w - GRIP_WALL, w + GRIP_WALL, FLOOR_Z - GRIP_FLOOR, GRIP_TOP).edges("|Z and >X").fillet(6)
    g = g.union(box(TONGUE, GRIP_S0 + 1, -w - GRIP_WALL, w + GRIP_WALL, FLOOR_Z - GRIP_FLOOR, FLOOR_Z))
    g = g.cut(box(GRIP_S0 - 6, PP_MATED + 0.2, -w, w, FLOOR_Z, 60))
    g = g.cut(box(PP_MATED, 90, -w + 2, w - 2, FLOOR_Z, 60))
    for sv in (-1, 1):                                                            # a ramp, so the lever rides up
        v = sorted((sv * (w - 1), sv * (w + GRIP_WALL + 1)))
        g = g.cut(cq.Workplane("XZ", origin=(0, v[0], 0)).polyline([(GRIP_S0 - 1, GRIP_TOP - 6), (GRIP_S0 - 1, GRIP_TOP + 1), (GRIP_S0 + 3, GRIP_TOP + 1),
                  (GRIP_S0 + 3, GRIP_TOP)]).close().extrude(-(v[1] - v[0])))
    g = g.cut(cq.Workplane("XY", origin=(IN_FRONT + PP_PIN, 0, 0)).circle(1.2).extrude(FLOOR_Z))
    for s in (47, 58):                                                            # ties over the cable
        for sv in (-1, 1):
            a, b = sorted((sv * 3.6, sv * 6.0))
            g = g.cut(box(s, s + 5, a, b, 0, FLOOR_Z))
    return p, g


def pair(s0, front_first):
    """A housing pair; the 8 mm that slide into the other pair are drawn thin (half height each)."""
    lap = 2 * PP_L - PP_MATED
    a, b = (s0, s0 + PP_L - lap) if front_first else (s0 + lap, s0 + PP_L)
    half = PP_H / 2 - 0.1
    p = box(a, b, -PP_W / 2, PP_W / 2, FLOOR_Z, FLOOR_Z + PP_H)
    return p.union(box(b, b + lap, -PP_W / 2, PP_W / 2, FLOOR_Z, FLOOR_Z + half) if front_first
                   else box(s0, a, -PP_W / 2, PP_W / 2, FLOOR_Z + PP_H - half, FLOOR_Z + PP_H))


def switch(plugged=True):
    import cadquery as cq
    s1 = TIP_S + SW_TIP + SW_LEFT
    body = box(s1 - SW_LEN, s1, SW_V - SW_T / 2, SW_V + SW_T / 2, HOLE_Z - 7.0, HOLE_Z + SW_BACK)
    d = PRESSED if plugged else FREE
    lev = (cq.Workplane("XZ", origin=(0, SW_V - 1.8, 0)).polyline([(s1 - 1, HOLE_Z - 7.1), (TIP_S, HOLE_Z - d + 0.35), (TIP_S, HOLE_Z - d + 0.05),
           (s1 - 1, HOLE_Z - 7.4)]).close().extrude(-3.6))
    return body, lev


def picture(p, g):
    import matplotlib
    matplotlib.use("Agg")
    import matplotlib.pyplot as plt
    fig = plt.figure(figsize=(17, 7))
    rail = box(RAIL_IN, RAIL_OUT, -60, 60, -30, 0)
    b, l1 = switch(True)
    _, l0 = switch(False)
    fp, cp = pair(0, True), pair(IN_FRONT, False)
    for i, (items, t) in enumerate((
            ([(rail, "#aab3bf"), (p, "#e07b2a"), (fp, "#c0392b"), (b, "#30353b"), (l0, "#d9dde2"),
              (g.translate((38, 0, 0)), "#2e86c1"), (cp.translate((38, 0, 0)), "#c0392b")], "Unplugged: the lever hangs down, the desk may drive"),
            ([(rail, "#aab3bf"), (p, "#e07b2a"), (fp, "#c0392b"), (b, "#30353b"), (l1, "#d9dde2"), (g, "#2e86c1"), (cp, "#c0392b")],
             "Plugged in: the grip (blue) lifts the lever, the desk stays put"))):
        ax = fig.add_subplot(1, 2, i + 1, projection="3d")
        ax = shade(ax, items, 32, -38)
        ax.set_title(t)
    fig.savefig(os.path.join(HERE, "charge_plug.png"), dpi=90, bbox_inches="tight")


if __name__ == "__main__":
    c = Checks()
    check(c)
    if "--check" not in sys.argv:
        p, g = build()
        fp, cp = pair(0, True), pair(IN_FRONT, False)
        b, l1 = switch(True)
        _, l0 = switch(False)
        for n, x, y in (("holder and its connectors", p, fp), ("grip and its connectors", g, cp), ("holder and grip", p, g), ("grip and the holder's connectors", g, fp),
                        ("holder and the charger's connectors", p, cp), ("switch and holder", b, p), ("switch and grip", b, g), ("lever and grip, plugged in", l1, g),
                        ("lever and holder", l0, p), ("lever and connectors", l0, fp), ("the two connector pairs", fp, cp)):
            v = overlap(x, y)
            c.say(v < 0.5, f"{n}: overlap {v:.1f} mm3")
        c.say(overlap(l0, g) > 0.5, "the free lever IS in the grip's way: plugging in moves it")
        save(c, HERE, "charge_holder", p.rotate((0, 0, 0), (0, 1, 0), -90))
        save(c, HERE, "charge_grip", g)
        picture(p, g)
    sys.exit(0 if c.ok else 1)
