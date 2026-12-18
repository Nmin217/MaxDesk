#!/usr/bin/env python3
r"""Holder for TWO SPARK MAXes (REV-11-2158) side by side on top of a 2 x 1 in frame rail (the rail's 1 in face).

A tray the two SPARK MAXes lie in, a low wall between them, two zip ties over both, two #10-32 x 2-1/2 in bolts down
through the rail. Print 4: one per swerve module (its drive + steer controllers), on the rail next to that module: their
wires are ~15 cm. SLOTS = 1 makes the single version.

Sizes: REV's specs, 70 x 35 x 25.5 mm body (docs.revrobotics.com/brushless/spark-max/specs). REV gives no
mounting holes for it; the case has zip-tie notches. Ports and wires are on the two END faces (power in + CAN/USB
at one end, motor out + encoder at the other), the status LED and data port on top: the tray leaves all of them
open. The rail: REV MAXTube-style 2 x 1 tube, #10 holes every 1/2 in on the 1 in faces, so the tray's two bolts
are 1 in apart (every other hole). Plain tube: drill 3/16 in holes 1 in apart on the centreline.
Run:
    pip install cadquery
    python3 spark_max_mount.py            # writes spark_max_mount.step / .stl
    python3 spark_max_mount.py --check    # the checks only

Top view (both SPARK MAXes lengthwise along the rail, the rail running left-right under the middle):

      wires/ports  |=====================|  wires/ports
                   ||  SPARK MAX 1       ||
                   |== tie = o === o = tie|    o = bolt (counterbored, the head below the floor), on the rail's
                   ||  SPARK MAX 2       ||        centreline; the middle wall is notched over the bolt heads
                   |=====================|
          the walls hold them sideways; the ties go over both and hold them down and stop them sliding

Bolts: #10-32 x 2-1/2 in button or socket head, up to 9.9 mm head, down through the tray and the whole 2 in tall
tube, nylock nut underneath (the same bolt the gussets use). Ties: up to 4.8 mm (3/16 in) wide, 300 mm (12 in) long.
Print: PETG, floor flat on the bed (it is exported that way), no supports (the tie tunnels bridge 5 mm).
3 walls, 30 % infill.
"""
import os
import sys

import cadquery as cq

# ---- SPARK MAX (REV) and the rail ----------------------------------------------------------------------------
SM_L, SM_W, SM_H = 70.0, 35.0, 25.5
RAIL_W = 25.4                 # the rail's 1 in face the tray sits on
RAIL_H = 50.8                 # the rail stands 2 in tall: the bolts go down through all of it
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
SLOTS = 2                     # SPARK MAXes side by side
DIVIDER = 3.0                 # the wall between them

IN_W = SM_W + 2 * FIT         # one slot
OUT_W = SLOTS * IN_W + (SLOTS - 1) * DIVIDER + 2 * WALL
HEIGHT = FLOOR + WALL_H


def slot_centres():
    pitch = IN_W + DIVIDER
    return [(i - (SLOTS - 1) / 2) * pitch for i in range(SLOTS)]


def build():
    tray = cq.Workplane("XY").box(TRAY_L, OUT_W, HEIGHT, centered=(True, True, False)).edges("|Z").fillet(1.5)
    # a pocket per SPARK MAX, open at both ends and on top
    for y in slot_centres():
        tray = tray.cut(cq.Workplane("XY").workplane(offset=FLOOR).center(0, y)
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

    say(IN_W - SM_W >= 1.0, f"{SLOTS} SPARK MAX slots, each {IN_W:.1f} mm for a {SM_W} mm case")
    if SLOTS == 2:
        say(DIVIDER / 2 + FIT < HEAD_D / 2, "the middle wall is notched over the bolt heads (so they go in from the top)")
    say(TRAY_L < SM_L - 6, f"both SPARK MAX ends stick out {(SM_L - TRAY_L) / 2:.1f} mm: ports and wires stay free")
    say(WALL_H < SM_H - 10, f"side walls {WALL_H} mm tall on a {SM_H} mm case: the top (LED, data port) is clear")
    gap = TIE_X - TIE_W / 2 - (HOLE_PITCH / 2 + HEAD_D / 2)
    say(gap >= 1.5, f"tie tunnel to bolt counterbore: {gap:.1f} mm of plastic")
    say(TIE_X + TIE_W / 2 <= TRAY_L / 2 - 2, "tie tunnels are inside the tray's length")
    head_floor = FLOOR - UNDER_HEAD
    say(head_floor >= 3.4, f"counterbore {head_floor:.1f} mm deep: a 3.3 mm button head sits below the floor")
    over = (OUT_W - RAIL_W) / 2
    say(OUT_W >= RAIL_W and over <= 30, f"tray {OUT_W:.1f} mm wide on the {RAIL_W} mm rail face (overhangs {over:.1f}"
        " mm each side, carried by the 6 mm floor)")
    stack = UNDER_HEAD + RAIL_H + 1.5 + 6.0   # plastic + the 2 in tall tube + washer + nylock
    say(stack <= 63.5, f"#10-32 x 2-1/2 in is long enough: needs {stack:.1f} of 63.5 mm")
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
