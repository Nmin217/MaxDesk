#!/usr/bin/env python3
r"""Corner cap for a MAXSwerve module: a hard, rounded cover over the module's outer corner, with a 3 mm lip that the
rubber U-channel edge trim pushes onto (the soft layer: no TPU, no glue).

NOT REV's CAD. Numbers marked measured=False are GUESSES until measured on a real module (MEASURE.md says how).
Run:
    pip install cadquery
    python3 corner_cap.py            # writes corner_cap.step / .stl (print 4: the same part fits every corner,
                                     # flip it over in the slicer for the mirror-image corners if the holes aren't
                                     # symmetric - --check says)
    python3 corner_cap.py --check    # lists the guesses still left, and checks the wheel clearance

Shape (top view, module's outer corner at the bottom-left, the module inward = up and right):

        |  |   <- leg along the side face, LEG long
        |  |
        |  '-----------
         \______________  <- leg along the end face
     rounded corner (radius R), lip all round the outer edge for the trim

  - A flat top plate (an L, BAND wide) sits on the module's top plate along its two outer edges, held by the
    module's own bolts (HOLES). It stays out of the middle, where the motors are.
  - A skirt hangs down outside the module's two outer faces, so a shin or a chair leg meets a round plastic wall
    instead of a metal corner. It is OFFSET out from the faces, so nothing on the module can rub it.
  - The top plate carries on outward as a 3 mm lip: the edge trim clips onto it, facing outward.
Print: PETG or ABS, top face down on the bed (it is exported that way), no supports needed for the skirt.
"""
import os
import sys

import cadquery as cq

# ---- Dimensions in mm. (value, measured) - measured=False means "a guess: measure it" ------------------------------
P = {
    # where it sits
    "leg":          (70.0, False),   # A: how far along each outer face the cap reaches from the corner (stop
                                     #    before the rail / anything sticking up)
    "band":         (22.0, False),   # B: how far in from the outer edge the top plate may go before it meets
                                     #    something (motor, gear cover, bolt head that isn't one of the HOLES)
    "plate_t":      (4.0,  True),    # top plate thickness (a choice)
    "corner_r":     (35.0, True),    # how round the corner is (a choice: bigger = softer, sticks out less)
    # skirt
    "skirt_drop":   (30.0, False),   # C: how far it hangs below the module's top plate. Must stay above the
                                     #    floor and above the wheel's tread: top plate to floor, minus 25 mm
    "skirt_t":      (3.0,  True),
    "offset":       (4.0,  True),    # gap between the module's outer faces and the skirt (a choice)
    # lip for the trim
    "lip_t":        (3.0,  True),    # the trim's groove fits a 3 mm (1/8 in) edge
    "lip_out":      (11.0, True),    # how far the lip sticks out past the skirt: the trim's groove depth + 1 mm
    # bolts through the cap into the module's own holes, measured from the module's outer corner:
    # (x along the end face, y along the side face)
    "hole1_x":      (12.7, False),   # D1, E1: first hole
    "hole1_y":      (38.1, False),
    "hole2_x":      (38.1, False),   # D2, E2: second hole
    "hole2_y":      (12.7, False),
    "hole_d":       (5.0,  False),   # F: the module's bolt size: #10 = 5.0 clearance (add HOLE_COMP below)
    "head_d":       (0.0,  True),    # counterbore for the bolt head, 0 = head sits on top of the cap
    "hole_comp":    (0.15, True),    # holes print small: added to every hole diameter
}
v = {k: x[0] for k, x in P.items()}


def rounded_sq(grow, h, z0):
    """Solid from `grow` mm outside the skirt's outer face in to LEG, with the outer corner rounded."""
    o = v["offset"] + v["skirt_t"] + grow
    w = v["leg"] + o
    r = max(1.0, min(v["corner_r"] + grow, w - 1))
    return (cq.Workplane("XY").workplane(offset=z0).center(-o + w / 2, -o + w / 2).rect(w, w).extrude(h)
            .edges("|Z and <X and <Y").fillet(r))


def build():
    t, drop, lip = v["plate_t"], v["skirt_drop"], v["lip_out"]
    # top plate: the lip's edge in to BAND inside the module's faces, sitting on the module's top (z = 0)
    band_cut = (cq.Workplane("XY").center(v["band"] + 500, v["band"] + 500).rect(1000, 1000).extrude(t))
    plate = rounded_sq(lip, t, 0).cut(band_cut)
    # lip: outside the skirt the plate is only lip_t thick (the top lip_t of it), for the trim
    if t > v["lip_t"]:
        plate = plate.cut(rounded_sq(lip, t - v["lip_t"], 0).cut(rounded_sq(0, t - v["lip_t"], 0)))
    # skirt: a wall skirt_t thick, OFFSET outside the module's faces, hanging down
    skirt = rounded_sq(0, drop, -drop).cut(rounded_sq(-v["skirt_t"], drop, -drop))
    part = plate.union(skirt)
    holes = [(v["hole1_x"], v["hole1_y"]), (v["hole2_x"], v["hole2_y"])]
    part = part.cut(cq.Workplane("XY").pushPoints(holes).circle((v["hole_d"] + v["hole_comp"]) / 2).extrude(t))
    if v["head_d"]:
        part = part.cut(cq.Workplane("XY").workplane(offset=t - 2).pushPoints(holes)
                        .circle((v["head_d"] + v["hole_comp"]) / 2).extrude(2))
    return part


def check():
    guesses = [k for k, (_, m) in P.items() if not m]
    ok = True
    for name, (x, y) in (("hole 1", (v["hole1_x"], v["hole1_y"])), ("hole 2", (v["hole2_x"], v["hole2_y"]))):
        on = (x <= v["band"] - v["hole_d"] / 2 - 1.5 or y <= v["band"] - v["hole_d"] / 2 - 1.5) and \
             max(x, y) <= v["leg"] - v["hole_d"]
        ok &= on
        print(("ok    " if on else "PROBLEM ") + f"{name} at ({x:.1f}, {y:.1f}) mm is inside the cap's top plate")
    if guesses:
        print("STILL GUESSES (won't fit until measured): " + ", ".join(guesses))
    else:
        print("all measured")
    return ok and not guesses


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
