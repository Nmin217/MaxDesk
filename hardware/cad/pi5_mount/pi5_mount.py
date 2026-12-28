#!/usr/bin/env python3
"""Mount for the Raspberry Pi 5 (with its Active Cooler and the Waveshare CAN FD HAT on top) on the belly pan.

Run:
    pip install cadquery
    python3 pi5_mount.py            # writes pi5_mount.step and pi5_mount.stl next to this file
    python3 pi5_mount.py --check    # prints the numbers and checks that nothing overlaps

What it is: a flat plate that bolts to the belly pan with four #10-32 bolts, and four short posts the Pi sits on.
  - The Pi's four corner holes (M2.5) line up with the posts. NO BOLTS TO BUY: the brass standoffs from the HAT's box go
    through the Pi's holes and their threaded ends screw straight into the posts (a 2.2 mm hole, closed at the bottom).
  - The posts lift the Pi 6 mm, clear of the solder joints under it, and keep it off the metal pan (plastic doesn't
    conduct, so no insulating sheet is needed).
  - The #10 bolt holes are on the two short ends, outside the Pi, so a hex key reaches them with the Pi in place.
  - A window in the middle saves plastic and lets air under the board.
Print: PETG (or ABS), flat side down, no supports, 4 walls, 30 % infill. Print it once and use it as the drilling
template for the belly pan.

The Pi 5's size and hole positions are Raspberry Pi's published numbers (85 x 56 mm board, M2.5 holes 3.5 mm in
from the edges, 58 x 49 mm apart). The rest are choices: change them below and run the script again.
"""
import os
import sys

import cadquery as cq

# ---- Dimensions in mm ---------------------------------------------------------------------------------------------
PI_L, PI_W = 85.0, 56.0               # Raspberry Pi 5 board
PI_HOLE_DX, PI_HOLE_DY = 58.0, 49.0   # hole spacing
PI_HOLE_IN = 3.5                      # holes are this far in from the SD-card end and the long edges
PI_CORNER_R = 3.0

PLATE_L, PLATE_W = 120.0, 60.0        # base plate
PLATE_T = 4.0
PLATE_CORNER_R = 6.0

POST_H = 6.0                          # Pi sits this high above the plate top
POST_D = 6.5                          # post outside diameter (the Pi's pads around each hole are 6 mm)
PILOT_D = 2.2                         # M2.5 self-tapping pilot hole
PILOT_DEPTH = 8.0                     # from the post's top; the rest of the plate stays closed
PI_T = 1.6                            # the Pi's board

BOLT_CLEAR_D = 5.2                    # #10-32 clearance hole
BOLT_DX, BOLT_DY = 104.0, 36.0        # bolt hole spacing (2 at each short end)
BOLT_HEAD_D = 9.6                     # #10 button head, for the overlap check

WINDOW_L, WINDOW_W, WINDOW_R = 40.0, 30.0, 5.0   # air / weight-saving window in the middle (0 = none)

HOLE_COMP = 0.15                      # holes print small: added to every hole diameter (tune for your printer)

# The board is centred on the plate. Its holes are not centred on the board (they sit toward the SD-card end), so:
hole_x0 = -PI_L / 2 + PI_HOLE_IN                     # SD-card end hole column
PI_HOLES = [(hole_x0 + dx, sy * PI_HOLE_DY / 2) for dx in (0.0, PI_HOLE_DX) for sy in (-1, 1)]
BOLTS = [(sx * BOLT_DX / 2, sy * BOLT_DY / 2) for sx in (-1, 1) for sy in (-1, 1)]


def build():
    plate = (cq.Workplane("XY").rect(PLATE_L, PLATE_W).extrude(PLATE_T)
             .edges("|Z").fillet(PLATE_CORNER_R))
    if WINDOW_L and WINDOW_W:
        win = (cq.Workplane("XY").rect(WINDOW_L, WINDOW_W).extrude(PLATE_T)
               .edges("|Z").fillet(WINDOW_R))
        plate = plate.cut(win)
    posts = (cq.Workplane("XY").workplane(offset=PLATE_T).pushPoints(PI_HOLES)
             .circle(POST_D / 2).extrude(POST_H))
    part = plate.union(posts)
    # pilot holes from the top, bolt holes through the plate
    part = part.cut(cq.Workplane("XY").workplane(offset=PLATE_T + POST_H - PILOT_DEPTH).pushPoints(PI_HOLES)
                    .circle((PILOT_D + HOLE_COMP) / 2).extrude(PILOT_DEPTH))
    part = part.cut(cq.Workplane("XY").pushPoints(BOLTS)
                    .circle((BOLT_CLEAR_D + HOLE_COMP) / 2).extrude(PLATE_T))
    return part


def check():
    ok = True
    def say(good, text):
        nonlocal ok
        ok &= good
        print(("ok    " if good else "PROBLEM ") + text)
    # bolt heads must sit outside the Pi's outline (so the Pi doesn't cover them)
    for bx, by in BOLTS:
        gap = abs(bx) - BOLT_HEAD_D / 2 - PI_L / 2
        say(gap >= 1.0, f"bolt at ({bx:+.0f},{by:+.0f}): head clears the Pi's end by {gap:.1f} mm")
        edge = min(PLATE_L / 2 - abs(bx), PLATE_W / 2 - abs(by)) - BOLT_CLEAR_D / 2
        say(edge >= 2.5, f"bolt at ({bx:+.0f},{by:+.0f}): {edge:.1f} mm of plastic to the plate edge")
    for thread in (5.0, 6.0, 8.0):
        grip = thread - PI_T
        say(3.0 <= grip <= PILOT_DEPTH - 1, f"standoff with a {thread:.0f} mm threaded end: {grip:.1f} mm of it in the plastic, doesn't reach the bottom")
    # posts inside the plate and clear of the window
    for px, py in PI_HOLES:
        inside = abs(px) + POST_D / 2 <= PLATE_L / 2 and abs(py) + POST_D / 2 <= PLATE_W / 2
        clear = abs(px) - POST_D / 2 >= WINDOW_L / 2 + 2 or abs(py) - POST_D / 2 >= WINDOW_W / 2 + 2
        say(inside and clear, f"post at ({px:+.1f},{py:+.1f}) is on solid plate")
    say(PLATE_W >= PI_W - 2, f"plate {PLATE_W:.0f} mm wide supports the {PI_W:.0f} mm board")
    print(f"Pi holes {PI_HOLE_DX:.0f} x {PI_HOLE_DY:.0f} mm; pan bolt holes {BOLT_DX:.0f} x {BOLT_DY:.0f} mm "
          f"(drill the pan with a #6 / 13/64 in bit, using the print as a template)")
    return ok


if __name__ == "__main__":
    good = check()
    if "--check" in sys.argv:
        sys.exit(0 if good else 1)
    part = build()
    here = os.path.dirname(os.path.abspath(__file__))
    cq.exporters.export(part, os.path.join(here, "pi5_mount.step"))
    cq.exporters.export(part, os.path.join(here, "pi5_mount.stl"), tolerance=0.05, angularTolerance=0.1)
    bb = part.val().BoundingBox()
    print(f"wrote pi5_mount.step / .stl: {bb.xlen:.1f} x {bb.ylen:.1f} x {bb.zlen:.1f} mm, "
          f"{part.val().Volume() / 1000:.1f} cm3 of plastic")
