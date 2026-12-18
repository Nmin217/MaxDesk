#!/usr/bin/env python3
r"""Holder for one SPARK MAX (REV-11-2158) on top of a 2 x 1 in frame rail (the rail's 1 in face).

A tray the SPARK MAX lies in, two zip ties over it, two #10-32 bolts down through the rail. Print 8 (one per
SPARK MAX: each module's drive + steer controller), near the module whose NEOs it drives: its wires are ~15 cm.

Sizes: REV's specs, 70 x 35 x 25.5 mm body (docs.revrobotics.com/brushless/spark-max/specs). REV gives no
mounting holes for it; the case has zip-tie notches. Ports and wires are on the two END faces (power in + CAN/USB
at one end, motor out + encoder at the other), the status LED and data port on top: the tray leaves all of them
open. The rail: REV MAXTube-style 2 x 1 tube, #10 holes every 1/2 in on the 1 in faces, so the tray's two bolts
are 1 in apart (every other hole). Plain tube: drill 3/16 in holes 1 in apart on the centreline.
Run:
    pip install cadquery
    python3 spark_max_mount.py            # writes spark_max_mount.step / .stl
    python3 spark_max_mount.py --check    # the checks only

Top view (SPARK MAX lengthwise along the rail):

      wires/ports  |=====================|  wires/ports
                   ||  tie  o     o  tie ||     o = bolt (counterbored, the head below the floor)
                   |=====================|
          the side walls hold it sideways; the ties hold it down and stop it sliding

Bolts: #10-32 x 1-1/2 in button or socket head, up to 9.9 mm head, down through the tray and the whole tube,
nylock nut underneath (the same bolt the cross brace uses). Ties: up to 4.8 mm (3/16 in) wide, ~200 mm long.
Print: PETG, floor flat on the bed (it is exported that way), no supports (the tie tunnels bridge 5 mm).
3 walls, 30 % infill.
"""
import os
import sys

import cadquery as cq

# ---- SPARK MAX (REV) and the rail ----------------------------------------------------------------------------
SM_L, SM_W, SM_H = 70.0, 35.0, 25.5
RAIL_W = 25.4                 # the rail's 1 in face the tray sits on
HOLE_PITCH = 25.4             # every other #10 hole on the 1/2 in pitch

# ---- Choices (mm) ------------------------------------------------------------------------------------------------
FIT = 0.6                     # clearance each side of the SPARK MAX
WALL = 3.0
WALL_H = 10.0                 # side walls above the floor (the case is 25.5 tall: top, LED and data port stay clear)
FLOOR = 6.0
TRAY_L = 62.0                 # shorter than the SPARK MAX: its ends (wires, plugs) hang free past the tray
BOLT_D = 5.0                  # #10 clearance
HEAD_D = 10.6                 # counterbore for a #10 button head (9.5) or socket head (7.9)
UNDER_HEAD = 2.5              # floor left under the bolt head
TIE_W, TIE_H = 5.4, 2.2       # tunnel for a 4.8 mm tie
TIE_DEPTH = 1.0               # tunnel's top this far below the floor's top
TIE_X = 24.0                  # tie tunnels this far either side of the middle

IN_W = SM_W + 2 * FIT
OUT_W = IN_W + 2 * WALL
HEIGHT = FLOOR + WALL_H


def build():
    tray = cq.Workplane("XY").box(TRAY_L, OUT_W, HEIGHT, centered=(True, True, False)).edges("|Z").fillet(1.5)
    # the pocket the SPARK MAX lies in, open at both ends and on top
    tray = tray.cut(cq.Workplane("XY").workplane(offset=FLOOR)
                    .box(TRAY_L + 2, IN_W, WALL_H + 1, centered=(True, True, False)))
    # bolt holes, counterbored from the top so the heads sit below the floor the SPARK MAX lies on
    for x in (-HOLE_PITCH / 2, HOLE_PITCH / 2):
        tray = tray.cut(cq.Workplane("XY").center(x, 0).circle(BOLT_D / 2).extrude(HEIGHT))
        tray = tray.cut(cq.Workplane("XY").workplane(offset=UNDER_HEAD).center(x, 0)
                        .circle(HEAD_D / 2).extrude(HEIGHT))
    # zip-tie tunnels: across under the floor, out through both side walls; the tie then goes up the walls' outside
    # faces and over the SPARK MAX's top
    for x in (-TIE_X, TIE_X):
        tray = tray.cut(cq.Workplane("XY").workplane(offset=FLOOR - TIE_DEPTH - TIE_H).center(x, 0)
                        .box(TIE_W, OUT_W + 2, TIE_H, centered=(True, True, False)))
    return tray


def check():
    ok = True

    def say(cond, msg):
        nonlocal ok
        ok &= cond
        print(("ok    " if cond else "FAIL  ") + msg)

    say(IN_W - SM_W >= 1.0, f"SPARK MAX fits sideways: pocket {IN_W:.1f} mm for a {SM_W} mm case")
    say(TRAY_L < SM_L - 6, f"both SPARK MAX ends stick out {(SM_L - TRAY_L) / 2:.1f} mm: ports and wires stay free")
    say(WALL_H < SM_H - 10, f"side walls {WALL_H} mm tall on a {SM_H} mm case: the top (LED, data port) is clear")
    gap = TIE_X - TIE_W / 2 - (HOLE_PITCH / 2 + HEAD_D / 2)
    say(gap >= 1.5, f"tie tunnel to bolt counterbore: {gap:.1f} mm of plastic")
    say(TIE_X + TIE_W / 2 <= TRAY_L / 2 - 2, "tie tunnels are inside the tray's length")
    head_floor = FLOOR - UNDER_HEAD
    say(head_floor >= 3.4, f"counterbore {head_floor:.1f} mm deep: a 3.3 mm button head sits below the floor")
    say(OUT_W >= RAIL_W, f"tray {OUT_W:.1f} mm wide on the {RAIL_W} mm rail face (overhangs {(OUT_W - RAIL_W) / 2:.1f}"
        " mm each side)")
    stack = UNDER_HEAD + RAIL_W + 3 + 6.0   # plastic + tube + washer + nylock
    say(stack <= 38.1, f"#10-32 x 1-1/2 in is long enough: needs {stack:.1f} of 38.1 mm")
    part = build()
    say(part.val().isValid(), f"solid is valid, {part.val().Volume() / 1000:.1f} cm3")
    return ok


if __name__ == "__main__":
    good = check()
    if "--check" in sys.argv:
        sys.exit(0 if good else 1)
    here = os.path.dirname(os.path.abspath(__file__))
    part = build()
    cq.exporters.export(part, os.path.join(here, "spark_max_mount.step"))
    cq.exporters.export(part, os.path.join(here, "spark_max_mount.stl"), tolerance=0.05, angularTolerance=0.1)
    print("wrote spark_max_mount.step / .stl")
    sys.exit(0 if good else 1)
