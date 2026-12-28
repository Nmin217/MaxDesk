#!/usr/bin/env python3
r"""Corner cap for a 3 in MAXSwerve module (REV-21-3005): a hard, rounded cover over the module's outer corner,
with a 3 mm lip that the rubber U-channel edge trim pushes onto (the soft layer: no TPU, no glue).

Sizes are from REV's own model and drawing of the module (REV-21-3005.STEP / -DR.pdf, sent by the owner
2026-12-11), measured in that model. Check the fit on one module before printing four.
Run:
    pip install cadquery
    python3 corner_cap.py            # writes corner_cap.step / .stl (and the LiDAR corners' corner_cap_lidar and
                                     # lidar_tower, see FIT.md). Print 4: it is symmetric about the corner's
                                     # diagonal, so the same part fits every module.
    python3 corner_cap.py --check    # the clearance checks only

Top view, the module's outer corner at the bottom-left (the corner of the desk frame), the module inward = up/right:

        |  |       ( NEO )      <- the cap stays 3 mm outside the NEO drive motor's round body
        |  |
        |o '---------           o = the module's corner screw (9.5 mm in from each face), reused
         \___________
     rounded corner, lip all round the outer edge for the trim

  - The top plate sits flat on the module's top plate around the corner, held by the module's own corner bolt: a
    10-32 socket head bolt coming UP from underneath, its lock nut sitting in a hex pocket (the "recess") in the
    module's top plate (owner, 2026-12-14). The nut moves up into a shallow hex pocket in the cap's flat top (it
    sticks up a little; a raised pad would need supports, the cap printing top-down), or a deep one in the LiDAR
    tower's foot; the bolt is turned from below with a 5/32 in hex key, the nut can't turn. Bolt 3/8 in LONGER
    (1/2 in at the LiDAR corners). A boss under the cap drops into the module's now-empty nut pocket and centres it.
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
NUT_AF = 0.369 * 25.4     # the 10-32 lock nut across its flats (owner measured 0.369 in)
NUT_H = 6.0               # its height: a 10-32 nylon lock nut is ~0.236 in (not measured)
NUT_CLEAR = 0.3           # the hex pocket is this much bigger across the flats (it must not turn, but go in by hand)
NUT_POCKET = 7.0          # hex pocket depth (and the side slot's height) in the LiDAR tower's foot: room for a 1/4 in
                          # tall nut and a slightly sagging slot roof (2026-12-16; was 6.5)
TOWER_NUT_CLEAR = 0.5     # the tower's pocket and slot: wider than the cap's, the nut must SLIDE in (still can't turn)
NUT_ROOF = 3.0            # a roof over the tower's nut pocket, with just a bolt hole: without it the bolt from below
                          # pushed the nut up into the bore instead of threading into it (owner's test, 2026-12-18)
SLOT_FLARE = 0.8          # the slot's mouth is this much bigger on each side and the top, narrowing over 1.5 mm
CAP_POCKET = 2.8          # in a plain cap's 4 mm top (the nut sticks up 3.2 mm above it)
NUT_FLOOR = PLATE_T - CAP_POCKET   # plastic under the nut in a plain cap (z of the pocket's floor)
HEAD_D = 11.0             # (old: a screw head's width; kept for the clearance check, the nut is about as wide)
HOLE_COMP = 0.15          # holes print small: added to every hole diameter

# ---- LiDAR tower (2026-12-11): a separate part that sits on the cap at the 2 LiDAR corners (front-left, back-right)
# and holds an RPLIDAR C1 in a snug pocket, no screws (the owner has no M2.5 to spare). Held down by the same corner
# screw (longer again); its foot sits KEY_DEPTH down in a matching pocket in the cap's top, so it can't turn. Its column stands over the corner,
# clear of the NEO; the LiDAR sits above the motor with an air gap, its scan at SCAN_H_FLOOR.
MOTOR_TOP = 48.0          # the NEO's top (with its wire bump) above the module's top surface (owner: "a little under 2 in")
SCAN_H_FLOOR = 230.0      # the low LiDARs' scan height off the floor that the desk software expects (bay watch: 23 cm)
WINDOW_H = 29.8           # the C1's scan above its base: the middle of its round part, 23.1 to 36.4 mm (owner: starts 0.91 in up, 0.524 in tall)
LIDAR_W = 55.6            # the C1's base is 55.6 mm square (datasheet)
LIDAR_HOLE_PITCH = 43.0   # its 4 bottom holes, M2.5 (Slamtec datasheet v1.1; was 40.6, measured): small holes under them, for screws one day
POCKET_CLEAR = 0.4        # pocket bigger than the LiDAR by this (snug: tape the base if it's loose, file if tight)
POCKET_DEPTH = 10.0       # pocket walls: well below the window
POCKET_WALL = 2.4
NOTCH_W = 16.0            # a gap in the middle of each wall: the cable leaves through one, a finger lifts it out
SEAT_T = 4.0
LIDAR_C = 11.0            # the LiDAR's centre, in from each outer face: its edges land about at the lip, so it
                          # sees along both sides of the desk
COL_LO, COL_HI = -(SKIRT_GAP + SKIRT_T), 20.0   # the column's footprint (each axis), from the skirt's outer face in
BORE_D = 12.0             # a hole down the tower over the bolt (left from the top-screw design: saves plastic, lets
                          # the bolt's tip through). It starts NUT_ROOF above the nut pocket
TOWER_FOOT_T = 9.0        # the tower's foot on the cap: holds the nut's hex pocket (6.5) over 2.5 mm of floor
KEY_DEPTH = 1.5           # the tower's foot sits this deep in a pocket of its own shape in the cap's top (LiDAR
KEY_CLEAR = 0.25          # corners only: corner_cap_lidar.stl); the pocket is this much bigger all round

SKIRT_DROP = TOP_TO_PLATE2_BOTTOM + SKIRT_BELOW_PLATE2


def rounded_sq(grow, h, z0, r):
    """Solid from `grow` mm outside the skirt's outer face in to LEG, its outer corner rounded with radius r."""
    o = SKIRT_GAP + SKIRT_T + grow
    w = LEG + o
    return (cq.Workplane("XY").workplane(offset=z0).center(-o + w / 2, -o + w / 2).rect(w, w).extrude(h)
            .edges("|Z and <X and <Y").fillet(r))


def build(lidar=False):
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
    if not lidar:   # the nut's pocket (at the LiDAR corners the tower's foot holds the nut)
        part = part.cut(nut_pocket(t, CAP_POCKET))
    if lidar:   # the pocket the LiDAR tower's foot sits in
        w = COL_HI - COL_LO + 2 * KEY_CLEAR
        part = part.cut(cq.Workplane("XY").workplane(offset=t - KEY_DEPTH)
                        .center((COL_LO + COL_HI) / 2, (COL_LO + COL_HI) / 2).rect(w, w).extrude(KEY_DEPTH)
                        .edges("|Z").fillet(3 + KEY_CLEAR))
    return part


def nut_pocket(top, depth=NUT_POCKET, clear=NUT_CLEAR):
    """A hex pocket for the bolt's lock nut, `depth` deep, its top at z = top, over the bolt."""
    across_corners = (NUT_AF + clear) * 2 / math.sqrt(3)
    return (cq.Workplane("XY").workplane(offset=top - depth).center(SCREW_IN, SCREW_IN)
            .polygon(6, across_corners).extrude(depth))


def tower_levels():
    """z (mm, up from the module's top surface) of: the LiDAR's base (seat top), the seat's underside, the foot."""
    base = SCAN_H_FLOOR - TOP_TO_FLOOR - WINDOW_H
    return base, base - SEAT_T, PLATE_T - KEY_DEPTH


def build_tower():
    base, under, foot = tower_levels()
    w = COL_HI - COL_LO
    col = (cq.Workplane("XY").workplane(offset=foot).center((COL_LO + COL_HI) / 2, (COL_LO + COL_HI) / 2)
           .rect(w, w).extrude(under - foot).edges("|Z").fillet(3))
    ow = LIDAR_W + 2 * POCKET_CLEAR + 2 * POCKET_WALL
    seat = (cq.Workplane("XY").workplane(offset=under).center(LIDAR_C, LIDAR_C).rect(ow, ow)
            .extrude(SEAT_T + POCKET_DEPTH).edges("|Z").fillet(5))
    iw = LIDAR_W + 2 * POCKET_CLEAR
    seat = seat.cut(cq.Workplane("XY").workplane(offset=base).center(LIDAR_C, LIDAR_C).rect(iw, iw)
                    .extrude(POCKET_DEPTH).edges("|Z").fillet(3))
    for dx, dy, ww, hh in ((0, 1, NOTCH_W, ow), (1, 0, ow, NOTCH_W)):   # a notch across the middle of each wall
        seat = seat.cut(cq.Workplane("XY").workplane(offset=base).center(LIDAR_C, LIDAR_C).rect(ww, hh)
                        .extrude(POCKET_DEPTH))
    part = col.union(seat)
    for sx in (-1, 1):   # small holes under the LiDAR's own screw holes (screws one day; also let air under it)
        for sy in (-1, 1):
            part = part.cut(cq.Workplane("XY").workplane(offset=under).center(LIDAR_C + sx * LIDAR_HOLE_PITCH / 2,
                            LIDAR_C + sy * LIDAR_HOLE_PITCH / 2).circle(1.5).extrude(SEAT_T))
    part = part.cut(cq.Workplane("XY").workplane(offset=foot).center(SCREW_IN, SCREW_IN)   # screwdriver bore
                    .circle(BORE_D / 2).extrude(base - foot))
    part = part.cut(cq.Workplane("XY").workplane(offset=foot).center(SCREW_IN, SCREW_IN)   # the screw itself
                    .circle((SCREW_D + HOLE_COMP) / 2).extrude(TOWER_FOOT_T))
    part = part.cut(cq.Workplane("XY").workplane(offset=foot + TOWER_FOOT_T).center(SCREW_IN, SCREW_IN)
                    .circle(BORE_D / 2).extrude(1))
    # the foot: the column's bottom TOWER_FOOT_T is solid round the screw; the bore above starts at the foot's top
    part = part.cut(cq.Workplane("XY").workplane(offset=foot).center(SCREW_IN, SCREW_IN)
                    .circle(BORE_D / 2).extrude(TOWER_FOOT_T)).union(
        cq.Workplane("XY").workplane(offset=foot).center(SCREW_IN, SCREW_IN).circle(BORE_D / 2)
        .circle((SCREW_D + HOLE_COMP) / 2).extrude(TOWER_FOOT_T))
    # the nut sits in a hex pocket in the foot's top and can't turn. It slides in sideways through a slot from the
    # column's outer face (2026-12-16: dropping it down the bore and lining it up blind was a pain). Two of its flats
    # ride along the slot's walls, so it arrives lined up; the bolt from below then holds it.
    part = part.cut(nut_pocket(foot + TOWER_FOOT_T, clear=TOWER_NUT_CLEAR))
    part = part.cut(nut_slot(foot + TOWER_FOOT_T))
    # the roof: the nut (11.4 mm across its corners) would fit up the 12 mm bore, so the bolt lifted it instead of
    # threading in. A 3 mm ring over the pocket with only a bolt hole holds it down; printed upright it's a short bridge.
    part = part.union(cq.Workplane("XY").workplane(offset=foot + TOWER_FOOT_T).center(SCREW_IN, SCREW_IN)
                      .circle(BORE_D / 2).circle((SCREW_D + HOLE_COMP) / 2).extrude(NUT_ROOF))
    return part


def nut_slot(top, depth=NUT_POCKET):
    """From the hex pocket (top at z = top) straight out through the column's outer face (-x), as wide as the
    pocket across its flats (cadquery's hexagon has corners on x, so its flats on y line up with the slot's walls).
    Its mouth flares (SLOT_FLARE wider each side and taller, over 1.5 mm) so the nut finds its way in."""
    w = NUT_AF + TOWER_NUT_CLEAR
    x0 = COL_LO - 1.0
    slot = (cq.Workplane("XY").workplane(offset=top - depth).center((x0 + SCREW_IN) / 2, SCREW_IN)
            .rect(SCREW_IN - x0, w).extrude(depth))
    lead = 1.5
    flare = (cq.Workplane("YZ").workplane(offset=x0)
             .center(SCREW_IN, top - depth + (depth + SLOT_FLARE) / 2).rect(w + 2 * SLOT_FLARE, depth + SLOT_FLARE)
             .workplane(offset=COL_LO - x0).center(0, 0).rect(w + 2 * SLOT_FLARE, depth + SLOT_FLARE)
             .workplane(offset=lead).center(0, -SLOT_FLARE / 2).rect(w, depth).loft())
    return slot.union(flare)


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
    lift = (NUT_FLOOR + NUT_H) - (-RECESS_DEPTH + NUT_H)
    say(lift <= 9.6, f"the nut sits {lift:.1f} mm higher than in the module's own pocket: use a bolt 3/8 in (9.5 mm) longer")
    say(NUT_FLOOR >= 1.0, f"{NUT_FLOOR:.1f} mm of plastic under the nut in a plain cap (it rests on the module's plate)")
    say(CAP_POCKET >= 2.5, f"the nut sits {CAP_POCKET:.1f} mm into a plain cap's hex pocket (stops it turning)")
    across = (NUT_AF + NUT_CLEAR) * 2 / math.sqrt(3)
    say(SCREW_IN + SKIRT_GAP + SKIRT_T - across / 2 >= 2.0,
        f"cap plastic between the nut pocket and the skirt's outside: {SCREW_IN + SKIRT_GAP + SKIRT_T - across / 2:.1f} mm")
    base_, under_, foot_ = tower_levels()
    slot_floor = foot_ + TOWER_FOOT_T - NUT_POCKET
    say(slot_floor >= PLATE_T + 0.5, f"the tower's nut slot opens {slot_floor - PLATE_T:.1f} mm above the cap's top (not "
        "blocked by it)")
    say(NUT_POCKET - 6.35 >= 0.6, f"the slot is {NUT_POCKET:.1f} mm tall: room for a 6.0-6.35 mm (1/4 in) tall nut")
    w = NUT_AF + TOWER_NUT_CLEAR
    side = SCREW_IN - w / 2 - SLOT_FLARE - COL_LO
    say(side >= 4.0, f"tower plastic beside the slot: {side:.1f} mm at its mouth (toward the other outer face), "
        f"{COL_HI - SCREW_IN - w / 2:.1f} mm (inner side)")
    # the nut must not turn in the tower's pocket: a hexagon turned by a is (AF / cos 30) * cos(30 - a) wide
    turn = 30 - math.degrees(math.acos(w * math.cos(math.radians(30)) / NUT_AF))
    say(SCREW_D + HOLE_COMP + 2.0 <= NUT_AF, f"the roof over the tower's nut: a {SCREW_D + HOLE_COMP:.2f} mm bolt hole, "
        f"{(NUT_AF - SCREW_D - HOLE_COMP) / 2:.1f} mm of roof over each flat of the nut: the bolt can't push it up")
    say(turn <= 8, f"in the tower's pocket the nut can turn only {turn:.1f} degrees before its corners catch")
    # LiDAR tower
    base, under, foot = tower_levels()
    axis = (WHEEL_IN, WHEEL_IN)
    far = math.hypot(axis[0] - COL_HI, axis[1] - COL_HI) - (NEO_R + NEO_GAP)
    say(far >= 0, f"tower column is {far:.1f} mm clear of the NEO keep-out")
    say(under - MOTOR_TOP >= 15, f"air gap between the motor top and the LiDAR seat: {under - MOTOR_TOP:.0f} mm")
    say(abs(TOP_TO_FLOOR + base + WINDOW_H - SCAN_H_FLOOR) < 0.5, f"LiDAR scan {TOP_TO_FLOOR + base + WINDOW_H:.0f} mm "
        f"off the floor (window {WINDOW_H:.0f} mm up the LiDAR)")
    say(base + WINDOW_H - (base + POCKET_DEPTH) >= 10, f"pocket walls stop {WINDOW_H - POCKET_DEPTH:.0f} mm below the "
        "scan: they don't block the view")
    say(PLATE_T - KEY_DEPTH >= 2.5, f"the cap keeps {PLATE_T - KEY_DEPTH:.1f} mm of plastic under the tower's foot")
    say(TOWER_FOOT_T - NUT_POCKET >= 2.0, f"{TOWER_FOOT_T - NUT_POCKET:.1f} mm of plastic under the nut in the tower's foot")
    total = (foot + TOWER_FOOT_T - NUT_POCKET) - (-RECESS_DEPTH)
    say(total <= 13.5, f"at the LiDAR corners the nut sits {total:.1f} mm higher: use a bolt 1/2 in (12.7 mm) longer")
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
    cap_l = build(lidar=True).rotate((0, 0, 0), (1, 0, 0), 180)   # the 2 LiDAR corners: with the tower's pocket
    cq.exporters.export(cap_l, os.path.join(here, "corner_cap_lidar.step"))
    cq.exporters.export(cap_l, os.path.join(here, "corner_cap_lidar.stl"), tolerance=0.05, angularTolerance=0.1)
    tower = build_tower()
    base, under, foot = tower_levels()
    # printed upright, foot on the bed: supports under the seat (from the build plate only)
    t_print = tower
    cq.exporters.export(t_print, os.path.join(here, "lidar_tower.step"))
    cq.exporters.export(t_print, os.path.join(here, "lidar_tower.stl"), tolerance=0.05, angularTolerance=0.1)
    # a test piece: just the tower's foot (the slot, the nut pocket, the bolt hole), ~10 min to print. Try the nut in it
    # before printing a whole tower.
    TEST_H = 14.0
    test = tower.intersect(cq.Workplane("XY").workplane(offset=foot).center(10, 10).rect(80, 80).extrude(TEST_H))
    test = test.translate((0, 0, -foot))
    cq.exporters.export(test, os.path.join(here, "nut_slot_test.stl"), tolerance=0.05, angularTolerance=0.1)
    print(f"wrote nut_slot_test.stl: the tower's bottom {TEST_H:.0f} mm, {test.val().Volume() / 1000:.1f} cm3")
    tb = tower.val().BoundingBox()
    print(f"wrote lidar_tower.step / .stl: {tb.xlen:.1f} x {tb.ylen:.1f} x {tb.zlen:.1f} mm, "
          f"{tower.val().Volume() / 1000:.1f} cm3 of plastic")
    bb = part.val().BoundingBox()
    print(f"wrote corner_cap.step / .stl: {bb.xlen:.1f} x {bb.ylen:.1f} x {bb.zlen:.1f} mm, "
          f"{part.val().Volume() / 1000:.1f} cm3 of plastic")
