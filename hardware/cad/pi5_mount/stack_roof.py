#!/usr/bin/env python3
"""Roof over the Pi stack: keeps dropped screws, metal shavings and fingers off the pins on top of the CAN HAT.

Run:
    pip install cadquery
    python3 stack_roof.py            # writes stack_roof.step and stack_roof.stl next to this file
    python3 stack_roof.py --check

The stack (docs/ASSEMBLY-GUIDE.md): mount -> Pi 5 + Active Cooler -> 52Pi GPIO terminal HAT -> extra-tall stacking
header -> Waveshare 2-CH CAN FD HAT. The roof screws onto the TOP board (the CAN HAT) through its four corner holes,
which are in the standard Pi/HAT place (58 x 49 mm), into the brass standoffs under it. So the height of the whole
stack doesn't matter; only CLEARANCE does: the space between the CAN HAT's top and the roof.

  - Before printing: put a ruler on the CAN HAT and measure its TALLEST part (screw terminals, pins, jumpers).
    CLEARANCE below must be at least that + 2 mm. --check prints the most it allows.
  - Screws: NONE TO BUY. The short M2.5 screws from the HAT's box (5 or 6 mm), one per leg, hold the CAN HAT and the roof. The head sits low down in
    the leg's corner, so the same length works whatever CLEARANCE is. The legs are open on the inner side.
  - The sides are open: the CAN wires, the bumper-wire terminals, USB, power and the SD card stay reachable, and the
    Pi's heat gets out. Slots in the top let the air through.
Print: PETG (or ABS), roof flat side down (it is modelled upside down for printing), 4 walls, SUPPORTS ON (from the bed only:
four small ones, under the feet; pull them out through the legs' open side).
31 Dec 2026: the first one lost all four legs. They were round tubes with a 0.3 mm wall, thinner than one printed line. Now each
leg is a corner with 2.8 mm walls, thickened outwards: inwards there is no room, the pin header starts 3.6 mm from the hole.
"""
import os
import sys

import cadquery as cq

# ---- Dimensions in mm ---------------------------------------------------------------------------------------------
CLEARANCE = 14.0                      # CAN HAT top -> underside of the roof. MEASURE: tallest part on the HAT + 2 mm
HAT_L, HAT_W = 65.0, 56.5             # HAT outline (standard HAT size; check against the real board)
HOLE_DX, HOLE_DY = 58.0, 49.0         # HAT corner holes, standard
HOLE_IN = 3.5                         # holes this far in from the HAT's end and long edges

ROOF_MARGIN = 2.0                     # roof overhangs the HAT by this much each side
ROOF_T = 2.4
ROOF_CORNER_R = 4.0

FOOT_D = 6.0                          # foot around each hole, towards the HAT's middle (its bare pad is ~6 mm)
HEADER_IN = 3.6                       # the 40-pin header's plastic starts this far from the hole centre
WALL_MIN = 1.6                        # thinnest leg wall that prints solid (four 0.4 mm lines)
SCREW_CLEAR_D = 2.8                   # M2.5 clearance
HEAD_D, HEAD_SEAT = 5.2, 1.6          # counterbore for an M2.5 head; HEAD_SEAT = plastic left under the head
SCREW_LEN = (5.0, 6.0)                # the box screws: measure yours, under the head

HEAD_R = (HEAD_D + 0.15) / 2
SLOT_W, SLOT_GAP, SLOT_MARGIN = 3.0, 3.0, 9.0   # air slots in the roof

HOLE_COMP = 0.15                      # holes print small: added to every hole diameter

hx0 = -HAT_L / 2 + HOLE_IN
LEGS = [(hx0 + dx, sy * HOLE_DY / 2) for dx in (0.0, HOLE_DX) for sy in (-1, 1)]
ROOF_L, ROOF_W = HAT_L + 2 * ROOF_MARGIN, HAT_W + 2 * ROOF_MARGIN


def build():
    """Modelled as it sits on the HAT: z = 0 is the HAT's top surface, the roof is on top. Exported flipped for print."""
    roof = (cq.Workplane("XY").workplane(offset=CLEARANCE).rect(ROOF_L, ROOF_W).extrude(ROOF_T)
            .edges("|Z").fillet(ROOF_CORNER_R))
    # air slots, across the roof, kept clear of the legs
    n = int((ROOF_L - 2 * SLOT_MARGIN + SLOT_GAP) // (SLOT_W + SLOT_GAP))
    span = n * SLOT_W + (n - 1) * SLOT_GAP
    xs = [-span / 2 + SLOT_W / 2 + i * (SLOT_W + SLOT_GAP) for i in range(n)]
    slot_len = ROOF_W - 2 * (SLOT_MARGIN + 3)
    slots = (cq.Workplane("XY").workplane(offset=CLEARANCE).pushPoints([(x, 0) for x in xs])
             .slot2D(slot_len, SLOT_W, angle=90).extrude(ROOF_T))
    roof = roof.cut(slots)
    legs = cq.Workplane("XY").pushPoints(LEGS).circle(FOOT_D / 2).extrude(CLEARANCE)
    outline = (cq.Workplane("XY").rect(ROOF_L, ROOF_W).extrude(CLEARANCE).edges("|Z").fillet(ROOF_CORNER_R))
    out = HOLE_IN + ROOF_MARGIN                     # from the hole to the roof's edge
    room = []                                       # what the screw head and the screwdriver need, open to the inside
    for x, y in LEGS:
        sx, sy = (1 if x > 0 else -1), (1 if y > 0 else -1)      # outwards
        side, r = out + FOOT_D / 2, HEAD_R
        at = lambda w, d, cx, cy, h, z=0.0: (cq.Workplane("XY", origin=(x + sx * cx, y + sy * cy, z)).rect(w, d).extrude(h))
        mid = (out - FOOT_D / 2) / 2
        block = at(side, side, mid, mid, CLEARANCE)
        # the foot stays round on the inner corner
        block = block.cut(at(FOOT_D / 2, FOOT_D / 2, -FOOT_D / 4, -FOOT_D / 4, CLEARANCE))
        legs = legs.union(block.intersect(outline))
        h, big = CLEARANCE - HEAD_SEAT, 4.0
        room += [at(r + big, r + big, (r - big) / 2, (r - big) / 2, h, HEAD_SEAT)
                 .cut(at(r, r, r / 2, r / 2, h, HEAD_SEAT))]
    part = roof.union(legs)
    for k in room:
        part = part.cut(k)
    top = CLEARANCE + ROOF_T
    part = part.cut(cq.Workplane("XY").pushPoints(LEGS).circle((SCREW_CLEAR_D + HOLE_COMP) / 2).extrude(top))
    part = part.cut(cq.Workplane("XY").workplane(offset=HEAD_SEAT).pushPoints(LEGS)
                    .circle((HEAD_D + HOLE_COMP) / 2).extrude(top - HEAD_SEAT))
    return part, xs


def check():
    ok = True
    def say(good, text):
        nonlocal ok
        ok &= good
        print(("ok    " if good else "PROBLEM ") + text)
    for n in SCREW_LEN:
        reach = n - HEAD_SEAT - 1.6                # thread left below the HAT (1.6 mm board) into the standoff
        say(1.5 <= reach <= 6.0, f"M2.5 x {n:.0f} screw goes {reach:.1f} mm into the standoff under the HAT (it only holds the HAT and the roof)")
    say(CLEARANCE > HEAD_SEAT + 3, f"room under the roof: {CLEARANCE:.1f} mm -> the HAT's tallest part must be "
        f"{CLEARANCE - 2:.1f} mm or less")
    part, xs = build()
    wall = HOLE_IN + ROOF_MARGIN - HEAD_R
    say(wall >= WALL_MIN, f"leg walls {wall:.1f} mm (at least {WALL_MIN})")
    say(FOOT_D / 2 < HEADER_IN, f"legs keep {HEADER_IN - FOOT_D / 2:.1f} mm from the pin header")
    say(len(part.solids().vals()) == 1, "one solid piece")
    area = [sum(f.Area() for f in part.intersect(
        cq.Workplane("XY", origin=(0, 0, z)).rect(200, 200).extrude(0.01)).faces("<Z").vals()) / 4 for z in (HEAD_SEAT + 1, CLEARANCE - 1)]
    say(min(area) > 25, f"each leg is {min(area):.0f} mm2 of plastic all the way up (the ones that broke: 6)")
    for x, y in LEGS:
        path = cq.Workplane("XY", origin=(x, y, HEAD_SEAT)).circle(HEAD_D / 2).extrude(CLEARANCE + ROOF_T)
        say(part.intersect(path).val() is None or part.intersect(path).val().Volume() < 1e-3, f"screw and screwdriver get down the leg at ({x:+.0f},{y:+.0f})")
    print(f"roof {ROOF_L:.1f} x {ROOF_W:.1f} mm, {len(xs)} air slots; legs on {HOLE_DX:.0f} x {HOLE_DY:.0f} mm")
    return ok


if __name__ == "__main__":
    good = check()
    if "--check" in sys.argv:
        sys.exit(0 if good else 1)
    part, _ = build()
    printable = part.rotate((0, 0, 0), (1, 0, 0), 180)     # roof face down on the bed
    here = os.path.dirname(os.path.abspath(__file__))
    cq.exporters.export(printable, os.path.join(here, "stack_roof.step"))
    cq.exporters.export(printable, os.path.join(here, "stack_roof.stl"), tolerance=0.05, angularTolerance=0.1)
    bb = part.val().BoundingBox()
    print(f"wrote stack_roof.step / .stl: {bb.xlen:.1f} x {bb.ylen:.1f} x {bb.zlen:.1f} mm, "
          f"{part.val().Volume() / 1000:.1f} cm3 of plastic")
