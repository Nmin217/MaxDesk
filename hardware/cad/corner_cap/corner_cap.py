#!/usr/bin/env python3
r"""Corner cap for a 3 in MAXSwerve module (REV-21-3005): a hard, rounded cover over the module's outer corner,
with a 3 mm lip that the rubber U-channel edge trim pushes onto (the soft layer: no TPU, no glue).

Sizes are from REV's own model and drawing of the module (REV-21-3005.STEP / -DR.pdf, sent by the owner
2026-12-11), measured in that model. Check the fit on one module before printing four.
Run:
    pip install cadquery
    python3 corner_cap.py            # writes corner_cap.step / .stl. Print 4: it is symmetric about the corner's
                                     # diagonal, so the same part fits every module.
    python3 corner_cap.py --check    # the clearance checks only

Top view, the module's outer corner at the bottom-left (the corner of the desk frame), the module inward = up/right:

        |  |       ( NEO )      <- the cap stays 3 mm outside the NEO drive motor's round body
        |  |
        |o '---------           o = the module's corner screw (9.5 mm in from each face), reused
         \___________
     rounded corner, lip all round the outer edge for the trim

  - The top plate sits flat on the module's top plate around the corner, held by the module's own corner screw
    (the #10 in the recess at the corner). That screw needs to be 3/8 in LONGER (the cap lifts its head 9 mm).
    A boss under the cap drops into the screw's recess and centres the cap.
  - A skirt hangs down 0.5 mm outside the module's two outer faces, past both plates' corners, so a shin or a chair
    leg meets a round plastic wall. Touching both faces, it stops the cap turning about its one screw.
  - Outside the skirt the top carries on as a 3 mm lip for the edge trim, facing outward.
Print: PETG or ABS, top face down on the bed (it is exported that way), no supports. 4 walls, 30 % infill.
"""
import math
import os
import sys

import cadquery as cq

# ---- Dimensions in mm, origin = the module's outer corner on its top surface, x/y inward along the two faces -----
# From REV's model:
WHEEL_IN = 44.45          # wheel / steering axis: this far in from each outer face
NEO_R = 30.0              # the NEO's round body, centred on the steering axis, standing up through the top plate
SCREW_IN = 9.52           # the corner screw, in from each face
RECESS_DEPTH = 7.1        # the screw head sits this far below the top surface, in a recess
RECESS_FREE_D = 8.6       # a round boss this size fits the recess (a hex-shaped pocket; checked against REV's model)
TOP_TO_PLATE2_BOTTOM = 58.7   # top surface down to the underside of the bottom plate
TOP_TO_FLOOR = 124.3          # top surface down to the floor (3 in wheel)
WHEEL_SWEEP_R = 40.2          # the wheel's widest reach from the steering axis, as it steers (r 38.1, 25.6 wide)

# Choices:
LEG = 60.0                # how far along each face the cap reaches from the corner
BAND = 30.0               # how far in from the faces the top plate reaches (the NEO keep-out trims it near the motor)
NEO_GAP = 3.0
PLATE_T = 4.0
CORNER_R = 18.0           # how round the lip (and the trim on it) is at the corner. Rounder would leave too little
                          # lip at the corner for the trim's groove (--check)
MODULE_CORNER_R = 3.0     # the module's own plate corners are rounded about this much (REV model)
SKIRT_T = 3.0
SKIRT_GAP = 0.5           # skirt to module face
SKIRT_BELOW_PLATE2 = 7.0  # skirt reaches this far below the bottom plate
LIP_T = 3.0               # the trim's groove fits a 3 mm (1/8 in) edge
LIP_OUT = 11.0            # lip past the skirt: the trim's groove depth + 1 mm
SCREW_D = 5.0             # #10 clearance
HEAD_D, HEAD_SEAT = 11.0, 2.0   # counterbore for the screw head, 2 mm deep into the cap
HOLE_COMP = 0.15          # holes print small: added to every hole diameter

SKIRT_DROP = TOP_TO_PLATE2_BOTTOM + SKIRT_BELOW_PLATE2


def rounded_sq(grow, h, z0, r):
    """Solid from `grow` mm outside the skirt's outer face in to LEG, its outer corner rounded with radius r."""
    o = SKIRT_GAP + SKIRT_T + grow
    w = LEG + o
    return (cq.Workplane("XY").workplane(offset=z0).center(-o + w / 2, -o + w / 2).rect(w, w).extrude(h)
            .edges("|Z and <X and <Y").fillet(r))


def build():
    t = PLATE_T
    band_cut = cq.Workplane("XY").center(BAND + 500, BAND + 500).rect(1000, 1000).extrude(t)
    neo_cut = cq.Workplane("XY").center(WHEEL_IN, WHEEL_IN).circle(NEO_R + NEO_GAP).extrude(t)
    # the skirt hugs the module's square corner (small rounding); the lip carries the big rounding
    r_in = MODULE_CORNER_R + SKIRT_GAP
    r_skirt = r_in + SKIRT_T
    plate = rounded_sq(LIP_OUT, t, 0, CORNER_R).cut(band_cut).cut(neo_cut)
    plate = plate.cut(rounded_sq(LIP_OUT, t - LIP_T, 0, CORNER_R).cut(rounded_sq(0, t - LIP_T, 0, r_skirt)))
    skirt = (rounded_sq(0, SKIRT_DROP, -SKIRT_DROP, r_skirt)
             .cut(rounded_sq(-SKIRT_T, SKIRT_DROP, -SKIRT_DROP, r_in)))
    boss = (cq.Workplane("XY").workplane(offset=-(RECESS_DEPTH - 0.3)).center(SCREW_IN, SCREW_IN)
            .circle(RECESS_FREE_D / 2 - 0.3).extrude(RECESS_DEPTH - 0.3))   # 0.3 short: the cap sits on the plate
    part = plate.union(skirt).union(boss)
    part = part.cut(cq.Workplane("XY").workplane(offset=-RECESS_DEPTH).center(SCREW_IN, SCREW_IN)
                    .circle((SCREW_D + HOLE_COMP) / 2).extrude(RECESS_DEPTH + t))
    part = part.cut(cq.Workplane("XY").workplane(offset=t - HEAD_SEAT).center(SCREW_IN, SCREW_IN)
                    .circle((HEAD_D + HOLE_COMP) / 2).extrude(HEAD_SEAT))
    return part


def check():
    ok = True
    def say(good, text):
        nonlocal ok
        ok &= good
        print(("ok    " if good else "PROBLEM ") + text)
    say(WHEEL_IN + SKIRT_GAP - WHEEL_SWEEP_R >= 3, f"skirt is {WHEEL_IN + SKIRT_GAP - WHEEL_SWEEP_R:.1f} mm outside "
        "the wheel's widest reach as it steers")
    say(TOP_TO_FLOOR - SKIRT_DROP >= 25, f"skirt stops {TOP_TO_FLOOR - SKIRT_DROP:.0f} mm above the floor")
    d = math.hypot(WHEEL_IN - SCREW_IN, WHEEL_IN - SCREW_IN) - (NEO_R + NEO_GAP)
    say(d >= HEAD_D / 2 + 2, f"corner screw head is {d - HEAD_D / 2:.1f} mm clear of the NEO keep-out")
    # how far the lip sticks out past the skirt at the corner (along the diagonal), vs on the straight
    r_skirt = MODULE_CORNER_R + SKIRT_GAP + SKIRT_T
    o_s, o_l = SKIRT_GAP + SKIRT_T, SKIRT_GAP + SKIRT_T + LIP_OUT
    at_corner = (CORNER_R - (CORNER_R - o_l) * math.sqrt(2)) - (r_skirt - (r_skirt - o_s) * math.sqrt(2))
    say(at_corner >= LIP_OUT - 1.5, f"lip sticks out {at_corner:.1f} mm past the skirt at the corner "
        f"({LIP_OUT:.0f} mm on the straight): room for the trim's groove")
    lift = PLATE_T - HEAD_SEAT + RECESS_DEPTH
    say(lift <= 9.6, f"corner screw head rises {lift:.1f} mm: use a screw 3/8 in (9.5 mm) longer")
    return ok


if __name__ == "__main__":
    good = check()
    if "--check" in sys.argv:
        sys.exit(0 if good else 1)
    part = build()
    here = os.path.dirname(os.path.abspath(__file__))
    printable = part.rotate((0, 0, 0), (1, 0, 0), 180)
    cq.exporters.export(printable, os.path.join(here, "corner_cap.step"))
    cq.exporters.export(printable, os.path.join(here, "corner_cap.stl"), tolerance=0.05, angularTolerance=0.1)
    bb = part.val().BoundingBox()
    print(f"wrote corner_cap.step / .stl: {bb.xlen:.1f} x {bb.ylen:.1f} x {bb.zlen:.1f} mm, "
          f"{part.val().Volume() / 1000:.1f} cm3 of plastic")
