#!/usr/bin/env python3
"""Belly pan for the final 43-1/2 x 30 in frame: where every part sits, and the CNC files.

    pip install cadquery ezdxf matplotlib
    python3 belly_pan.py            # checks, then belly_pan.dxf / .step, belly_pan_layout.png, _labels.png, _drawing.png,
                                    # and the printed parts (.stl / .step)
    python3 belly_pan.py --check    # the checks only

Inches. Seen from ABOVE (the side the parts sit on), front of the desk at the top: x from the pan's left end (0) to its
right end (35), y from the BACK edge (0) to the FRONT (11). The pan lies under the back rail (y 0-1) and the cross
brace (y 10-11), between the two back swerve modules.

Sizes marked "maker" come from the maker's drawing, "measure" ones are allowances: the holes for those parts are in a
PRINTED plate, not in the pan itself, so a wrong allowance costs a reprint and not a new pan.
"""
import math
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
MM = 25.4

PAN_W, PAN_D, PAN_T, PAN_R = 35.0, 11.0, 0.25, 0.25
MATERIAL, LB_IN3, E_MPA = "1/4 in polycarbonate", 0.0434, 2300      # owner, 28 Dec: easier to cut. (1/8 in 5052: 0.0968, 69000)
FRAME_W, MOD = 43.5, 3.96
RAIL_AT, TAB_END = 3.5, 5.24      # from the frame's corner: the back rail starts, the module's tabs over and under it end (REV-21-3005-DR)
NOTCH = 1.15                      # both back corners are cut out this much, square: the lower tab and its bolt heads are there
RAIL = 1.0
BRACE_Y = 10.0
HOLE = 0.201                      # #10 clearance (close fit)
TOOL = 0.125                      # biggest end mill that cuts everything here


def mm(v):
    return v / MM


# PDH: its own corner bolt holes are broken off (owner, 24 Dec), so nothing relies on them. It sits in two printed end
# cradles (the same part twice): low walls locate it, zip ties and tape hold it down, and the pan bolts go through each
# cradle's ear, outside the PDH.
PDH_L, PDH_W = 225.4, 111.1                       # mm, REV-11-1850-DR (the battery terminals stick out 1.7 more, higher up)
PC_GAP, PC_WALL, PC_EAR, PC_IN = 0.5, 3.0, 14.0, 72.0   # mm: play, wall, ear, how far each cradle reaches under the PDH
PC_FLOOR, PC_WALL_H = 4.0, 9.0                    # mm: the wall stays below the wire connectors and terminals (~11 up)
PDH_OUT_L = mm(PDH_L + 2 * (PC_GAP + PC_WALL + PC_EAR))
PDH_OUT_W = mm(PDH_W + 2 * (PC_GAP + PC_WALL))
PDH_BOLT_X = mm(PDH_L / 2 + PC_GAP + PC_WALL + PC_EAR / 2)

# ---- parts: name, centre x, centre y, size x, size y, height, colour, bolt pattern (dx, dy), where the size is from ----
PARTS = [
    dict(n="PDH", x=5.45, y=5.30, w=PDH_OUT_L, d=PDH_OUT_W, h=1.7, c="#5b6472", b=(2 * PDH_BOLT_X, 2.80), src="maker"),
    dict(n="Contactor", x=13.40, y=3.40, w=3.20, d=3.20, h=3.3, c="#a93226", b=(2.203, 0), src="holes maker, body measure"),
    dict(n="Main breaker\n(printed plate)", x=18.90, y=3.10, w=mm(92), d=mm(66), h=2.2, c="#d68910", b=(mm(78), mm(52)),
         src="measure"),
    dict(n="Battery", x=17.50, y=8.00, w=7.13, d=2.99, h=6.57, c="#2c3e50", b=None, src="maker"),
    dict(n="Fuse tray\n(Pi, hub, E-stop coil)", x=25.00, y=2.25, w=mm(110), d=mm(56), h=1.0, c="#7d3c98",
         b=(mm(97), mm(43)), src="measure"),
    dict(n="Pi 5 stack\n(pi5_mount)", x=25.10, y=8.10, w=mm(120), d=mm(60), h=3.2, c="#1e8449", b=(mm(104), mm(36)),
         src="repo part"),
    dict(n="Pi power module\n(tray)", x=31.00, y=2.25, w=mm(110), d=mm(56), h=1.2, c="#2e86c1", b=(mm(97), mm(43)),
         src="measure"),
    dict(n="USB hub\n(tray)", x=31.60, y=6.05, w=mm(54), d=mm(116), h=1.4, c="#117a65", b=(mm(36), mm(102)),
         src="maker"),
]
P = {p["n"].split("\n")[0]: p for p in PARTS}

# battery end cradles: printed, one at each short end, hold it both ways
CR_GAP, CR_WALL, CR_FOOT, CR_WRAP = 0.04, 0.25, 0.85, 1.0
CR_BOLT_OUT, CR_BOLT_DY = 0.45, 1.5
bat = P["Battery"]
CR = []
for s in (-1, 1):
    inner = bat["x"] + s * (bat["w"] / 2 + CR_GAP)
    outer = inner + s * (CR_WALL + CR_FOOT)
    CR.append(dict(x0=min(inner - s * CR_WRAP, outer), x1=max(inner - s * CR_WRAP, outer),
                   y0=bat["y"] - bat["d"] / 2 - CR_GAP - CR_WALL, y1=bat["y"] + bat["d"] / 2 + CR_GAP + CR_WALL,
                   bx=inner + s * (CR_WALL + CR_BOLT_OUT)))

# ---- everything that gets cut: round holes (x, y, dia, what) and slots (x, y, length along x, width, what) ----
HOLES, SLOTS = [], []
for p in PARTS:
    if p["b"]:
        dx, dy = p["b"]
        for sx in (-1, 1):
            for sy in ((-1, 1) if dy else (0,)):
                HOLES.append((p["x"] + sx * dx / 2, p["y"] + sy * dy / 2, HOLE, p["n"].split("\n")[0]))
for c in CR:
    for s in (-1, 1):
        HOLES.append((c["bx"], bat["y"] + s * CR_BOLT_DY / 2, HOLE, "Battery cradle"))
# Rail fixings: each slot's middle is on a hole of the tube (pre-drilled every 1/2 in, counted from the tube's end); still
# slots, 0.55 in of travel, in case a tube is cut a little off.
SLOT_L = 0.75
RAIL_BACK = (6.25, 10.75, 15.25, 19.75, 24.25, 28.75)
RAIL_FRONT = (1.25, 6.25, 10.75, 15.25, 19.75, 24.25, 28.75, 33.75)
for y, xs in ((RAIL / 2, RAIL_BACK), (BRACE_Y + RAIL / 2, RAIL_FRONT)):
    for x in xs:
        SLOTS.append((x, y, SLOT_L, HOLE, "Rail"))
# Back bumper units and the charging socket: bolts down through back rail AND pan (../bumper, ../charge_plug)
UNIT_X, UNIT_DX, PLUG_X, PLUG_DX = (4.0, 31.0), 2.5, 8.25, 2.0
for x, dx, n in ((UNIT_X[0], UNIT_DX, "Bumper"), (UNIT_X[1], UNIT_DX, "Bumper"), (PLUG_X, PLUG_DX, "Charge plug")):
    for s in (-1, 1):
        SLOTS.append((x + s * dx / 2, RAIL / 2, SLOT_L, HOLE, n))
# battery strap, under the pan and over the battery
for y in (bat["y"] - bat["d"] / 2 - 0.16, bat["y"] + bat["d"] / 2 + 0.16):
    SLOTS.append((bat["x"], y, 1.70, HOLE, "Strap"))
# zip-tie pairs for the wiring
TIE_PAIRS = [(1.6, 1.75), (5.45, 1.75), (9.3, 1.75), (1.6, 9.0), (5.45, 9.0), (9.3, 9.0), (11.3, 6.3), (11.3, 8.6),
             (22.0, 5.4), (28.8, 5.0), (28.8, 9.3), (34.0, 3.95), (34.0, 9.3)]
for x, y in TIE_PAIRS:
    for s in (-1, 1):
        HOLES.append((x + s * 0.3, y, HOLE, "Zip tie"))


# ---- checks -----------------------------------------------------------------------------------------------------------
def rect(p):
    return p["x"] - p["w"] / 2, p["y"] - p["d"] / 2, p["x"] + p["w"] / 2, p["y"] + p["d"] / 2


def cuts():
    """Every cut as (segment end 1, segment end 2, radius, what)."""
    out = [((x, y), (x, y), d / 2, w) for x, y, d, w in HOLES]
    out += [((x - (L - w) / 2, y), (x + (L - w) / 2, y), w / 2, n) for x, y, L, w, n in SLOTS]
    return out


def seg_dist(a, b, c, d):
    """Distance between two segments that are points or lie along x."""
    gapx = max(0, max(a[0], c[0]) - min(b[0], d[0]))
    return math.hypot(gapx, a[1] - c[1])


def check():
    ok = True

    def say(good, text):
        nonlocal ok
        ok &= good
        print(("ok      " if good else "PROBLEM ") + text)
    gap = (FRAME_W - 2 * MOD - PAN_W) / 2
    say(gap >= 0.1, f"pan clears each back module by {gap:.2f} in")
    pan0 = (FRAME_W - PAN_W) / 2
    say(pan0 + NOTCH - TAB_END >= 0.12 and NOTCH - RAIL >= 0.12, f"corner cut-outs clear the module's lower tab by {min(pan0 + NOTCH - TAB_END, NOTCH - RAIL):.2f} in")
    for x, y, _, _, n in SLOTS:
        if n != "Strap":
            at = pan0 + x - (RAIL_AT if y < 5 else RAIL)     # from the tube's end
            if abs(at * 2 - round(at * 2)) > 1e-6:
                say(False, f"{n} slot at x {x}: not on a tube hole")
    boxes = [(p["n"].replace("\n", " "), rect(p)) for p in PARTS if p["n"] != "Battery"]
    boxes += [(f"Battery cradle {'LR'[i]}", (c["x0"], c["y0"], c["x1"], c["y1"])) for i, c in enumerate(CR)]
    boxes.append(("Battery middle", (CR[0]["x1"], bat["y"] - bat["d"] / 2, CR[1]["x0"], bat["y"] + bat["d"] / 2)))
    worst = (9, "")
    for i, (n, a) in enumerate(boxes):
        inside = a[0] >= 0.05 and a[2] <= PAN_W - 0.05 and a[1] >= RAIL + 0.05 and a[3] <= BRACE_Y - 0.05
        say(inside, f"{n}: x {a[0]:.2f}-{a[2]:.2f}, y {a[1]:.2f}-{a[3]:.2f} (between the rails)")
        for m, b in boxes[i + 1:]:
            if n.startswith("Battery") and m.startswith("Battery"):
                continue
            g = max(a[0] - b[2], b[0] - a[2], a[1] - b[3], b[1] - a[3])
            worst = min(worst, (g, f"{n} / {m}"))
    say(worst[0] >= 0.2, f"tightest gap between two parts: {worst[0]:.2f} in ({worst[1]})")
    cs = cuts()
    worst = min((seg_dist(a, b, c, d) - r - q, f"{n} / {m}") for i, (a, b, r, n) in enumerate(cs)
                for c, d, q, m in cs[i + 1:])
    say(worst[0] >= 0.15, f"thinnest metal between two cuts: {worst[0]:.2f} in ({worst[1]})")
    edge = min((min(a[0], PAN_W - b[0], a[1], PAN_D - a[1]) - r, n) for a, b, r, n in cs)
    say(edge[0] >= 0.25, f"thinnest metal to the pan's edge: {edge[0]:.2f} in ({edge[1]})")
    n = min((math.hypot(max(0, min(a[0], PAN_W - b[0]) - NOTCH), max(0, a[1] - NOTCH)) - r, n) for a, b, r, n in cs)
    say(n[0] >= 0.25, f"thinnest metal to the corner cut-outs: {n[0]:.2f} in ({n[1]})")
    for m, b in boxes:
        if min(b[0], PAN_W - b[2]) < NOTCH and b[1] < NOTCH:
            say(False, f"{m} hangs over a corner cut-out")
    for x, y, d, n in HOLES:                                 # nuts and heads must clear the rails and other parts
        if not (y - 0.22 >= RAIL and y + 0.22 <= BRACE_Y):
            say(False, f"{n} hole at ({x:.2f},{y:.2f}): nut would hit a rail")
        if n == "Zip tie":
            for m, b in boxes:
                if b[0] - 0.1 < x < b[2] + 0.1 and b[1] - 0.1 < y < b[3] + 0.1:
                    say(False, f"zip-tie hole ({x:.2f},{y:.2f}) is under {m}")
    say(SLOT_L - HOLE >= 0.5, f"rail slots: {SLOT_L - HOLE:.2f} in of travel, a 1/2 in hole pitch always lines up")
    kg = {"Battery": 13.5, "PDH": 1.14}
    alu = (PAN_W * PAN_D - 2 * NOTCH ** 2) * PAN_T * LB_IN3
    # sag under the battery: a 10 in wide strip from back rail to brace, its ends free to tilt (worst case; bolted down it is less)
    a, L = (bat["y"] - RAIL / 2) * MM, BRACE_Y * MM
    sag = 13.5 * 4.448 * a ** 2 * (L - a) ** 2 / (3 * E_MPA * (10 * MM * (PAN_T * MM) ** 3 / 12) * L)
    say(sag < 1.5, f"{MATERIAL}: sags at most {sag:.1f} mm under the battery, standing still")
    say(25.4 - PAN_T * MM - 6 - 6.1 > 1, f"#10-32 x 1 in through pan + 6 mm of print: {25.4 - PAN_T * MM - 6:.1f} mm left for the nylock (6.1 needed)")
    print(f"        pan weighs {alu:.1f} lb; battery {kg['Battery']} lb, centred left to right, {15 - bat['y']:.0f} in "
          f"behind the middle of the desk")
    print(f"        {len(HOLES)} holes dia {HOLE}, {len(SLOTS)} slots {HOLE} wide (3/16 in or smaller end mill)")
    return ok


def outline(bulge):
    """(x, y, bulge) counter-clockwise: a rectangle without its two back corners."""
    R, W, D, N = PAN_R, PAN_W, PAN_D, NOTCH
    return [(N + R, 0, 0), (W - N - R, 0, bulge), (W - N, R, 0), (W - N, N - R, -bulge), (W - N + R, N, 0), (W - R, N, bulge), (W, N + R, 0),
            (W, D - R, bulge), (W - R, D, 0), (R, D, bulge), (0, D - R, 0), (0, N + R, bulge), (R, N, 0), (N - R, N, -bulge), (N, N - R, 0), (N, R, bulge)]


# ---- files ------------------------------------------------------------------------------------------------------------
def write_dxf(path):
    import ezdxf
    from ezdxf import units
    doc = ezdxf.new("R2010")
    doc.units = units.IN
    doc.header["$MEASUREMENT"] = 0
    for name, col in (("OUTSIDE_CUT", 7), ("HOLES_0.201", 1), ("SLOTS_0.201", 5)):
        doc.layers.add(name, color=col)
    m = doc.modelspace()
    bulge = math.tan(math.pi / 8)
    m.add_lwpolyline(outline(bulge), format="xyb", close=True, dxfattribs={"layer": "OUTSIDE_CUT"})
    for x, y, d, _ in HOLES:
        m.add_circle((x, y), d / 2, dxfattribs={"layer": "HOLES_0.201"})
    for x, y, L, w, _ in SLOTS:
        a, r = (L - w) / 2, w / 2
        m.add_lwpolyline([(x - a, y - r, 0), (x + a, y - r, 1), (x + a, y + r, 0), (x - a, y + r, 1)], format="xyb",
                         close=True, dxfattribs={"layer": "SLOTS_0.201"})
    doc.saveas(path)
    back = ezdxf.readfile(path)                              # read it back: right counts, closed, right size
    ms = back.modelspace()
    from ezdxf import bbox
    e = bbox.extents(ms)
    good = (len(ms.query("CIRCLE")) == len(HOLES) and len(ms.query("LWPOLYLINE")) == len(SLOTS) + 1
            and all(p.closed for p in ms.query("LWPOLYLINE")) and not back.audit().has_errors
            and abs(e.size.x - PAN_W) < 1e-6 and abs(e.size.y - PAN_D) < 1e-6)
    print(("ok      " if good else "PROBLEM ") + f"DXF read back: {e.size.x:.3f} x {e.size.y:.3f} in, "
          f"{len(HOLES)} holes, {len(SLOTS)} slots, all closed")
    return good


def ring():
    """The outline as plain points, for the pictures."""
    out, pts = [], outline(math.tan(math.pi / 8))
    for (x, y, b), (x1, y1, _) in zip(pts, pts[1:] + pts[:1]):
        out.append((x, y))
        if b:                                                # a quarter circle: its middle is square to the chord
            k = 1 if b > 0 else -1
            cx, cy = (x + x1) / 2 - k * (y1 - y) / 2, (y + y1) / 2 + k * (x1 - x) / 2
            a = math.atan2(y - cy, x - cx)
            out += [(cx + PAN_R * math.cos(a + k * t * math.pi / 16), cy + PAN_R * math.sin(a + k * t * math.pi / 16)) for t in range(1, 8)]
    return out


def solids():
    """Pan and printed parts, in mm."""
    import cadquery as cq

    def plate(w, d, t, r):
        return cq.Workplane("XY").rect(w, d).extrude(t).edges("|Z").fillet(r)

    def drill(part, pts, dia, t):
        return part.cut(cq.Workplane("XY").pushPoints(pts).circle(dia / 2).extrude(t))

    def four(dx, dy):
        return [(sx * dx / 2, sy * dy / 2) for sx in (-1, 1) for sy in (-1, 1)]
    out = {}
    k = MM
    pan = cq.Workplane("XY").rect(PAN_W * k, PAN_D * k).extrude(PAN_T * k).translate((PAN_W * k / 2, PAN_D * k / 2, 0))
    for x in (0, PAN_W * k):
        pan = pan.cut(cq.Workplane("XY").center(x, 0).rect(2 * NOTCH * k, 2 * NOTCH * k).extrude(PAN_T * k))
    pan = pan.edges("|Z").fillet(PAN_R * k)
    pan = drill(pan, [(x * k, y * k) for x, y, _, _ in HOLES], HOLE * k, PAN_T * k)
    for x, y, L, w, _ in SLOTS:
        pan = pan.cut(cq.Workplane("XY").center(x * k, y * k).slot2D(L * k, w * k).extrude(PAN_T * k))
    out["belly_pan"] = pan

    B = 5.4                                                  # printed #10 clearance (holes print small)
    # tray the fuses / the power module are zip-tied to: rows of tie slots, so any size fits
    t = drill(plate(110, 56, 4, 5), four(97, 43), B, 4)
    for x in (-30, -15, 0, 15, 30):
        for y in (-22, -12, 12, 22):
            t = t.cut(cq.Workplane("XY").center(x, y).rect(6, 3).extrude(4))
    for x in (-30, -15, 0, 15, 30):                          # groove underneath so a tie doesn't lift the tray
        t = t.cut(cq.Workplane("XY").center(x, 0).rect(6, 47).extrude(1.6))
    out["tie_tray"] = t
    # USB hub: its flange slots are ~79 mm apart (scaled off Waveshare's picture), so the M3 holes are slots too
    h = drill(plate(54, 116, 6, 5), four(36, 102), B, 6)
    for y in (-39.4, 39.4):
        for x in (-12.3, 12.3):
            h = h.cut(cq.Workplane("XY").center(x, y).slot2D(6.4, 3.4, 90).extrude(6))
            h = h.cut(cq.Workplane("XY").center(x, y).rect(5.8, 9.6).extrude(3))     # M3 nut slides in from below
    out["usb_hub_tray"] = h
    # breaker: a solid plate; mark the breaker's own holes through it and drill
    out["breaker_plate"] = drill(plate(92, 66, 6, 5), four(78, 52), B, 6)
    # PDH end cradle (print 2): x = 0 is the PDH's end, the PDH lies toward -x
    ow = PDH_W + 2 * (PC_GAP + PC_WALL)
    d = (cq.Workplane("XY").box(PC_IN + PC_GAP + PC_WALL + PC_EAR, ow, PC_FLOOR, centered=(False, True, False))
         .translate((-PC_IN, 0, 0)).edges("|Z").fillet(5))
    d = d.cut(cq.Workplane("XY").center(-PC_IN / 2 - 4, 0).rect(PC_IN - 30, 60).extrude(PC_FLOOR))
    top = PC_FLOOR + PC_WALL_H
    d = d.union(cq.Workplane("XY").box(PC_WALL, ow - 24, top, centered=(False, True, False)).translate((PC_GAP, 0, 0)))
    for s in (-1, 1):                                        # side walls; the corners stay open (broken stubs there)
        d = d.union(cq.Workplane("XY").box(PC_IN - 17, PC_WALL, top, centered=(False, True, False))
                    .translate((-PC_IN + 5, s * (ow - PC_WALL) / 2, 0)))
    for x in (-6, -20, -34, -48, -62):                       # tie paths: a notch in both walls + a groove underneath
        d = d.cut(cq.Workplane("XY").center(x, 0).rect(6, ow + 2).extrude(1.8))
        for s in (-1, 1):
            d = d.cut(cq.Workplane("XY").center(x, s * (ow / 2 - 1.5)).rect(6, 4).extrude(top))
    out["pdh_cradle"] = drill(d, [(PC_GAP + PC_WALL + PC_EAR / 2, s * 1.4 * k) for s in (-1, 1)], B, PC_FLOOR)
    # battery end cradle (print 2)
    gap, wall, foot, wrap = CR_GAP * k, CR_WALL * k, CR_FOOT * k, CR_WRAP * k
    w_in = bat["d"] * k + 2 * gap
    w_out = w_in + 2 * wall
    H = 32
    c = cq.Workplane("XY").box(wall + foot, w_out, 4, centered=(False, True, False)).edges("|Z and >X").fillet(6)
    c = c.union(cq.Workplane("XY").box(wall, w_out, H, centered=(False, True, False)))
    for s in (-1, 1):
        c = c.union(cq.Workplane("XY").box(wrap, wall, H, centered=(False, True, False))
                    .translate((-wrap, s * (w_in + wall) / 2, 0)))
        c = c.union(cq.Workplane("XZ").polyline([(wall, 4), (wall + 16, 4), (wall, H - 4)]).close().extrude(5)
                    .translate((0, s * (w_out / 2 - 2.5) + 2.5, 0)))                 # ribs
    c = c.union(cq.Workplane("XZ").polyline([(wall, 4), (wall + 16, 4), (wall, H - 4)]).close().extrude(5)
                .translate((0, 2.5, 0)))
    c = c.cut(cq.Workplane("XY").pushPoints([(wall + CR_BOLT_OUT * k, s * CR_BOLT_DY * k / 2) for s in (-1, 1)])
              .circle(B / 2).extrude(4))
    out["battery_cradle"] = c
    return out


def write_solids():
    import cadquery as cq
    ok = True
    for name, s in solids().items():
        v = s.val()
        n = len(s.solids().vals())
        good = n == 1 and v.isValid()
        ok &= good
        bb = v.BoundingBox()
        print(("ok      " if good else "PROBLEM ") + f"{name}: {n} solid, {bb.xlen:.1f} x {bb.ylen:.1f} x {bb.zlen:.1f} mm")
        cq.exporters.export(s, os.path.join(HERE, name + ".step"))
        if name != "belly_pan":
            cq.exporters.export(s, os.path.join(HERE, name + ".stl"), tolerance=0.05, angularTolerance=0.1)
    return ok


def pictures():
    import matplotlib
    matplotlib.use("Agg")
    import matplotlib.pyplot as plt
    from matplotlib.patches import Circle, FancyBboxPatch, Polygon, Rectangle
    off = (FRAME_W - PAN_W) / 2

    def pan_cuts(ax, ec="#222", lw=0.8):
        for x, y, d, _ in HOLES:
            ax.add_patch(Circle((x, y), d / 2, fc="white", ec=ec, lw=lw, zorder=6))
        for x, y, L, w, _ in SLOTS:
            ax.add_patch(FancyBboxPatch((x - L / 2 + w / 2, y - 0.001), L - w, 0.002, fc="white", ec=ec, lw=lw, zorder=6,
                                        boxstyle=f"round,pad={w / 2}"))

    # 1. the layout, for assembly
    fig, ax = plt.subplots(figsize=(17, 7.6))
    for x in (-off, PAN_W + off - MOD):
        ax.add_patch(Rectangle((x, 0), MOD, MOD, fc="#f6c344", ec="#9a7400"))
        ax.text(x + MOD / 2, MOD / 2, "back\nmodule", ha="center", va="center", fontsize=9)
    for x in (MOD - off, PAN_W + off - TAB_END):
        ax.add_patch(Rectangle((x, 0), TAB_END - MOD, RAIL, fc="#f6c344", ec="#9a7400"))
    ax.add_patch(Polygon(ring(), fc="#e6ecf2", ec="#555"))
    ax.add_patch(Rectangle((RAIL_AT - off, 0), FRAME_W - 2 * RAIL_AT, RAIL, fc="#8a94a3", ec="#444", alpha=0.45))
    ax.add_patch(Rectangle((RAIL - off, BRACE_Y), FRAME_W - 2 * RAIL, RAIL, fc="#8a94a3", ec="#444", alpha=0.45))
    for x in (-off, PAN_W + off - RAIL):
        ax.add_patch(Rectangle((x, MOD), RAIL, PAN_D + 1.2 - MOD, fc="#8a94a3", ec="#444", alpha=0.45))
    for c in CR:
        ax.add_patch(Rectangle((c["x0"], c["y0"]), c["x1"] - c["x0"], c["y1"] - c["y0"], fc="#aab7c4", ec="#333"))
    for p in PARTS:
        x0, y0, x1, y1 = rect(p)
        if p["n"] == "PDH":
            for a in (x0, x1 - mm(PC_IN + PC_GAP + PC_WALL + PC_EAR)):
                ax.add_patch(Rectangle((a, y0), mm(PC_IN + PC_GAP + PC_WALL + PC_EAR), y1 - y0, fc="#aab7c4", ec="#333",
                                       zorder=3))
            x0, x1, y0, y1 = (p["x"] - mm(PDH_L / 2), p["x"] + mm(PDH_L / 2), p["y"] - mm(PDH_W / 2),
                              p["y"] + mm(PDH_W / 2))
        ax.add_patch(Rectangle((x0, y0), x1 - x0, y1 - y0, fc=p["c"], ec="#111", alpha=0.88, zorder=4))
        ax.text(p["x"], p["y"], p["n"], ha="center", va="center", color="white", fontsize=9.5, weight="bold", zorder=9,
                rotation=90 if p["n"].startswith("USB") else 0)
    ax.text(9.35, 5.3, "battery\nand CAN\nend", ha="center", va="center", color="white", fontsize=7.5, zorder=9)
    ax.text(26.95, 8.1, "USB\nend", ha="center", va="center", color="white", fontsize=7.5, zorder=9)
    ax.text(11.35, 7.45, "CAN\njoins", ha="center", va="center", fontsize=8.5, color="#333")
    pan_cuts(ax, lw=0.6)
    arrow = dict(arrowstyle="-|>", color="#c0392b", lw=2.4, shrinkA=0, shrinkB=0)
    for a, b in (((19.6, 6.5), (19.6, 4.45)), ((17.05, 3.1), (15.05, 3.1)), ((12.4, 5.05), (9.95, 6.3))):
        ax.annotate("", xy=b, xytext=a, arrowprops=arrow, zorder=10)
    ax.text(PAN_W / 2, 0.5, "back rail", ha="center", va="center", fontsize=9)
    ax.text(PAN_W / 2 + 4, 10.5, "cross brace", ha="center", va="center", fontsize=9)
    ax.text(PAN_W / 2, 12.0, "FRONT (where you sit)", ha="center", fontsize=11, weight="bold")
    ax.text(PAN_W / 2, -0.8, "BACK of the desk", ha="center", fontsize=11, weight="bold")
    ax.set_title("Belly pan from above. Red arrows: heavy battery + cable, battery > breaker > contactor > PDH. "
                 "Small circles in pairs: zip ties", fontsize=11)
    ax.set_xlim(-off - 0.5, PAN_W + off + 0.5)
    ax.set_ylim(-1.3, 12.6)
    ax.set_aspect("equal")
    ax.axis("off")
    fig.tight_layout()
    fig.savefig(os.path.join(HERE, "belly_pan_layout.png"), dpi=110)

    # 2. the drawing for the shop
    fig, ax = plt.subplots(figsize=(17, 10.5))
    ax.add_patch(Polygon(ring(), fc="#f4f6f8", ec="#111", lw=1.4))
    ax.text(NOTCH + 0.1, -0.35, f"corner cut-outs {NOTCH:.3f} x {NOTCH:.3f}, all corners R {PAN_R:.2f}", color="#1f4e9a", fontsize=10, va="center")
    pan_cuts(ax)

    def dim(a, b, text, horiz=True):
        ax.annotate("", a, b, arrowprops=dict(arrowstyle="<->", color="#1f4e9a"))
        ax.text((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, text, ha="center", va="center", color="#1f4e9a", fontsize=11,
                rotation=0 if horiz else 90, bbox=dict(fc="white", ec="none", pad=1.5))
    dim((0, 11.7), (35, 11.7), "35.000")
    dim((-0.8, 0), (-0.8, 11), "11.000", False)
    ax.plot([0], [0], "+", color="#c0392b", ms=18, mew=2)
    ax.text(0.15, -0.55, "0,0", color="#c0392b", fontsize=10)
    names = "ABCDEFGHIJKLMNOP"
    rows, groups = [], {}
    for x, y, d, n in HOLES:
        groups.setdefault(n, []).append((x, y))
    for i, (n, pts) in enumerate(groups.items()):
        for x, y in pts:
            ax.text(x + 0.13, y + 0.13, names[i], fontsize=8, color="#a93226", zorder=8)
        rows.append(f"{names[i]}  {n} ({len(pts)}):  " + "  ".join(f"({x:.3f}, {y:.3f})" for x, y in pts))
    for y, xs in ((0.5, RAIL_BACK), (10.5, RAIL_FRONT)):
        rows.append(f"Rail slots 0.75 x 0.201, centres at y {y:.3f}, x: " + "  ".join(f"{x:.3f}" for x in xs))
    rows.append("Bumper and charging socket slots 0.75 x 0.201, centres at y 0.500, x: "
                + "  ".join(f"{s[0]:.3f}" for s in SLOTS if s[4] in ("Bumper", "Charge plug")))
    rows.append("Strap slots 1.70 x 0.201, centres: " + "  ".join(f"({s[0]:.3f}, {s[1]:.3f})" for s in SLOTS
                                                                 if s[4] == "Strap"))
    import textwrap
    text = "\n".join("\n      ".join(textwrap.wrap(r, 175, break_long_words=False)) for r in rows)
    ax.text(-1.0, -1.1, text, fontsize=8.6, va="top", family="monospace")
    ax.set_title("MaxDesk belly pan. 1/4 in polycarbonate, 1 off. INCHES. Seen from the parts side (top). "
                 "All holes 0.201 through. Deburr both sides. Cut from belly_pan.dxf.", fontsize=11)
    ax.set_xlim(-1.4, 35.6)
    ax.set_ylim(-8.2, 12.2)
    ax.set_aspect("equal")
    ax.axis("off")
    fig.tight_layout()
    fig.savefig(os.path.join(HERE, "belly_pan_drawing.png"), dpi=110)

    # 3. the empty pan, every hole and slot named: which hole is for what
    kinds = {"Rail": "#1f4e9a", "Bumper": "#c0392b", "Charge plug": "#c2570c", "Strap": "#111111", "Zip tie": "#8a8f98", "Battery cradle": "#2c3e50"}
    col = lambda n: kinds.get(n) or P[n]["c"]
    NOTE = {"PDH": "PDH\nsits in 2 printed cradles\n(the 4 holes are for the cradles,\nnot the PDH's broken ones)", "Battery": "Battery\n2 printed holders + strap",
            "Fuse tray\n(Pi, hub, E-stop coil)": "Fuse tray\n(3 inline fuses)"}
    fig, ax = plt.subplots(figsize=(18, 8.6))
    ax.add_patch(Polygon(ring(), fc="#f7f9fb", ec="#111", lw=1.6))
    for p in PARTS:
        x0, y0, x1, y1 = rect(p)
        ax.add_patch(Rectangle((x0, y0), x1 - x0, y1 - y0, fc=p["c"], ec="none", alpha=0.13))
        ax.add_patch(Rectangle((x0, y0), x1 - x0, y1 - y0, fc="none", ec=p["c"], lw=1.6, ls="--"))
        ax.text(p["x"], p["y"], NOTE.get(p["n"], p["n"]), ha="center", va="center", fontsize=12.5 if p["w"] > 5 else 10.5,
                weight="bold", color=p["c"], rotation=90 if p["n"].startswith("USB") else 0)
    for x, y, d, n in HOLES:
        ax.add_patch(Circle((x, y), d / 2, fc="white", ec=col(n), lw=2, zorder=6))
    for x, y, L, w, n in SLOTS:
        ax.add_patch(FancyBboxPatch((x - L / 2 + w / 2, y - 0.001), L - w, 0.002, fc="white", ec=col(n), lw=2, zorder=6, boxstyle=f"round,pad={w / 2}"))
    for x, y in TIE_PAIRS:
        ax.text(x, y - 0.38, "zip tie", ha="center", va="center", fontsize=8.5, color="#555c66")

    def tag(text, xy, pts, n):
        for q in pts:
            ax.annotate("", xy=q, xytext=xy, arrowprops=dict(arrowstyle="-", color=col(n), lw=1.1, shrinkA=0, shrinkB=5), zorder=5)
        ax.text(*xy, text, ha="center", va="center", fontsize=10.5, color=col(n), weight="bold", zorder=7, bbox=dict(fc="white", ec=col(n), boxstyle="round,pad=0.3"))
    at = lambda n, lo=0, hi=99: [(s[0], s[1] + (-0.1 if s[1] < 5 else 0.1)) for s in SLOTS if s[4] == n and lo <= s[0] <= hi]
    front = [q for q in at("Rail") if q[1] > 5]
    back = [q for q in at("Rail") if q[1] < 5]
    tag("Front edge: 8 slots, bolt or rivet the pan to the CROSS BRACE", (PAN_W / 2, 12.0), front, "Rail")
    tag("Back edge: 6 slots, bolt or rivet the pan to the BACK RAIL", (PAN_W / 2, -1.3), back, "Rail")
    tag("Back bumper unit", (4.0, -2.4), at("Bumper", 0, 10), "Bumper")
    tag("Back bumper unit", (31.0, -2.4), at("Bumper", 20, 40), "Bumper")
    tag("Charging socket (charger plugs in here)", (9.4, -2.4), at("Charge plug"), "Charge plug")
    for x in (0.22, PAN_W - 0.22):
        ax.text(x, 0.45, "cut-out for\nthe module", ha="center", va="center", fontsize=8.5, color="#555c66")
    for y, dy in ((SLOTS[-2][1], -0.36), (SLOTS[-1][1], 0.36)):
        ax.text(bat["x"], y + dy, "battery strap slot", ha="center", va="center", fontsize=9.5, weight="bold")
    for i, c in enumerate(CR):
        ax.text(c["bx"] + (-0.75 if i == 0 else 0.0), bat["y"] + (0 if i == 0 else -1.3), "battery\nholder", ha="center", va="center", fontsize=9, color=kinds["Battery cradle"], weight="bold")
    ax.text(PAN_W / 2, 13.0, "FRONT (where you sit)", ha="center", fontsize=13, weight="bold")
    ax.text(PAN_W / 2, -3.5, "BACK of the desk", ha="center", fontsize=13, weight="bold")
    ax.text(-0.4, 5.5, "your RIGHT when you sit", rotation=90, ha="center", va="center", fontsize=10, color="#555c66")
    ax.text(PAN_W + 0.4, 5.5, "your LEFT when you sit", rotation=90, ha="center", va="center", fontsize=10, color="#555c66")
    ax.set_title("Belly pan, what every hole is for. Seen from above (parts side). A part's screw holes have the part's colour.", fontsize=13)
    ax.set_xlim(-1, PAN_W + 1)
    ax.set_ylim(-3.9, 13.5)
    ax.set_aspect("equal")
    ax.axis("off")
    fig.tight_layout()
    fig.savefig(os.path.join(HERE, "belly_pan_labels.png"), dpi=110)


if __name__ == "__main__":
    good = check()
    if "--check" not in sys.argv:
        good &= write_dxf(os.path.join(HERE, "belly_pan.dxf"))
        good &= write_solids()
        pictures()
    sys.exit(0 if good else 1)
