#!/usr/bin/env python3
"""The whole final desk as one 3D file, and a clash check of every part against every other.

    pip install cadquery matplotlib
    python3 whole_desk.py            # writes whole_desk.step (open in Onshape / Fusion / FreeCAD) and the pictures
    python3 whole_desk.py --check    # the clash check only

Our own printed and cut parts are the real models from the folders next to this one. Bought parts (modules, motors, PDH,
battery, SPARK MAXes, desk legs ...) are plain blocks of the right outside size. NOT in here: wires, the desk's own
crossbeam and top brackets (not measured), most bolts.

Millimetres. x = your right when you sit at the desk, y = away from you (0 = the frame's back edge, the front is negative),
z = up from the floor.
"""
import itertools
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
for d in ("..", "../belly_pan", "../bumper", "../camera_mount", "../charge_plug", "../corner_cap", "../estop_mount", "../leg_plate",
          "../pi5_mount", "../spark_max_mount", "../tube_inserts", "../under_desk_lidar"):
    sys.path.insert(0, os.path.join(HERE, d))
import belly_pan  # noqa: E402
import bumper_unit as bu  # noqa: E402
import cadquery as cq  # noqa: E402
import camera_mount  # noqa: E402
import charge_plug  # noqa: E402
import corner_cap  # noqa: E402
import estop_mount  # noqa: E402
import leg_plate  # noqa: E402
import pi5_mount  # noqa: E402
import spark_max_mount  # noqa: E402
import stack_roof  # noqa: E402
import tube_inserts as ti  # noqa: E402
import under_desk_lidar as ud  # noqa: E402
from cadkit import IN, Checks, overlap, shade  # noqa: E402

W, D, MOD, WHEEL = 43.5, 30.0, 3.96, 1.75
RAIL_AT, TAB_END, TAB_HOLES = 3.5, 5.24, (4.0, 4.5, 5.0)     # in from a frame corner: the tube starts, the module's tabs end, their bolts
BACK_LEN, SIDE_LEN, BRACE_LEN = W - 2 * RAIL_AT, D - 2 * RAIL_AT, W - 2
SPARK_Y = 7.0                                    # middle of a SPARK holder, in from the frame's back (front) edge
LEG_CC = 41.875                                  # the desk's legs, measured; the side rails are 42.5 apart
Z0, Z1 = 2.75 * IN, 4.75 * IN                    # the rails
TOP_W, TOP_D, TOP_T = 48.0, 30.0, 1.0
TOP_Z = 29.0                                     # desk top's surface in this picture
COL_Y = 12.0                                     # leg column from the FRAME's back edge. On the desk it is ~11-7/16 from the top's back edge (owner, 31 Dec, not sure): at 11-7/16 the plate hits the side bumper bolt at 9.0, so the top sits ~9/16 forward
UNDER = (TOP_Z - TOP_T) * IN
CX = W / 2
ESTOP_X = CX + 15.5
CAMERA_IN = 63.0                                 # camera base's middle, in from the front edge (mm): behind the bumper bar
SIDE_UNITS = (7.75, 22.25)                       # one bolt of each is the SPARK holder's
TOP_FB, TOP_SIDE, BAR_BACK, BAR_SIDE = 45.5, 29.5, 35.0, 21.5      # bumper bar lengths
UNITS_FB, UNITS_SIDE = 11.0, (8.0, 22.0)

PARTS = []                                       # (name, solid, colour)


def add(name, solid, colour):
    PARTS.append((name, solid, colour))


def box(x0, x1, y0, y1, z0, z1):
    """inches across and back, mm up. y counted from the back edge towards you."""
    return cq.Workplane("XY").box((x1 - x0) * IN, (y1 - y0) * IN, z1 - z0, centered=False).translate((x0 * IN, -y1 * IN, z0))


def turn(p, deg):
    return p.rotate((0, 0, 0), (0, 0, 1), deg)


def at(p, x, y, z):
    return p.translate((x * IN, -y * IN, z))


def long_bar(length):
    """Bar + trim along local v, with the two units' holes left out (small)."""
    b = cq.Workplane("XY").box(bu.BAR_W, length * IN, bu.BAR_T, centered=(False, True, False)).translate((0, 0, bu.PAD))
    t = (cq.Workplane("XY").box(bu.TRIM + 2, length * IN, bu.TRIM_H, centered=(False, True, True))
         .translate((bu.BAR_W, 0, bu.PAD + bu.BAR_T / 2)))
    return b, t


def frame():
    rail, mod = "#9aa5b3", "#e8b93a"
    zm = (Z0 + Z1) / 2
    ins, plug = ti.end_insert(), ti.tube_plug()
    add("back rail", at(ti.tube(BACK_LEN), RAIL_AT, 0.5, zm), rail)
    add("back rail end insert, left", at(ins, RAIL_AT, 0.5, zm), "#e07b2a")
    add("back rail end insert, right", at(turn(ins, 180), W - RAIL_AT, 0.5, zm), "#e07b2a")
    add("back rail socket insert", at(turn(ti.socket_insert(), 180), W - RAIL_AT, 0.5, zm), "#2e86c1")
    add("cross brace", at(ti.tube(BRACE_LEN), 1, 10.5, zm), rail)
    add("cross brace tube plug, left", at(plug, 1, 10.5, zm), "#7d3c98")
    add("cross brace tube plug, right", at(turn(plug, 180), W - 1, 10.5, zm), "#7d3c98")
    for n, x in (("left", 0.5), ("right", W - 0.5)):
        add(f"{n} side rail", at(turn(ti.tube(SIDE_LEN, (ti.BRACE_AT,)), -90), x, RAIL_AT, zm), rail)
        add(f"{n} side rail end insert, back", at(turn(ins, -90), x, RAIL_AT, zm), "#e07b2a")
        add(f"{n} side rail end insert, front", at(turn(ins, 90), x, D - RAIL_AT, zm), "#e07b2a")
        add(f"{n} side rail brace insert", at(turn(ti.brace_insert(), -90), x, RAIL_AT, zm), "#2e86c1")
    cap, capl, tower = corner_cap.build(), corner_cap.build(lidar=True), corner_cap.build_tower()
    top = corner_cap.TOP_TO_FLOOR
    # module corner -> (x, y, turn so that its local x/y point inward)
    for n, x, y, a in (("front left", 0, D, 0), ("front right", W, D, 90), ("back right", W, 0, 180), ("back left", 0, 0, 270)):
        sx, sy = (1 if x == 0 else -1), (1 if y == D else -1)
        c = (x * IN + sx * WHEEL * IN, -y * IN + sy * WHEEL * IN)
        x0, y0 = (0 if x == 0 else W - MOD), (D - MOD if y == D else 0)
        ex, ey = (0 if x == 0 else W - 1), (D - 1 if y == D else 0)          # the outer 1 in, where the tubes are
        rx, ry = (RAIL_AT if x == 0 else W - TAB_END), (RAIL_AT if y == 0 else D - TAB_END)
        long = TAB_END - RAIL_AT
        body = box(x0, x0 + MOD, y0, y0 + MOD, top - 58.7, top)
        tabs = box(rx, rx + long, ey, ey + 1, top - 58.7, top).union(box(ex, ex + 1, ry, ry + long, top - 58.7, top))
        room = box(rx, rx + long, ey, ey + 1, Z0, Z1).union(box(ex, ex + 1, ry, ry + long, Z0, Z1))
        holes = [((h if x == 0 else W - h) * IN, -(ey + 0.5) * IN) for h in TAB_HOLES] + [((ex + 0.5) * IN, -(h if y == 0 else D - h) * IN) for h in TAB_HOLES]
        holes = cq.Workplane("XY").pushPoints(holes).circle(2.6).extrude(200)
        add(f"{n} module", body.cut(room).cut(holes), mod)
        add(f"{n} tabs", tabs.cut(room).cut(body).cut(holes), mod)
        add(f"{n} motor", cq.Workplane("XY", origin=(*c, top)).circle(30).extrude(48), "#444a52")
        add(f"{n} wheel", cq.Workplane("XZ", origin=(c[0], c[1] + 12.8, 38.1)).circle(38.1).extrude(25.6).cut(
            box(x0, x0 + MOD, y0, y0 + MOD, top - 58.7, top)), "#222")
        lidar = n in ("front left", "back right")
        add(f"{n} corner cap", at(turn(capl if lidar else cap, a), x, y, top), "#e07b2a")
        if lidar:
            add(f"{n} LiDAR tower", at(turn(tower, a), x, y, top), "#e07b2a")
            k = turn(cq.Workplane("XY").box(55.6, 55.6, 23.1, centered=(True, True, False)).edges("|Z").fillet(4)
                     .union(cq.Workplane("XY", origin=(0, 0, 23.1)).circle(25.5).extrude(18.2))
                     .translate((corner_cap.LIDAR_C, corner_cap.LIDAR_C, corner_cap.SCAN_H_FLOOR - 29.8 - top)), a)
            add(f"{n} LiDAR", at(k, x, y, top), "#2b3036")
    spark = spark_max_mount.build()
    for n, x, a in (("left", 0.5, 90), ("right", W - 0.5, 90)):
        for m, y in (("back", SPARK_Y), ("front", D - SPARK_Y)):
            add(f"{m} {n} SPARK holder", at(turn(spark, a), x, y, Z1), "#f2a65a")
            for i in (-1, 1):
                add(f"{m} {n} SPARK MAX {'AB'[i > 0]}", at(turn(spark_max_mount.spark(i), a), x, y, Z1), "#30353b")


def pi_stack():
    """[(name, solid, colour)], z = 0 on the belly pan. Bottom to top: mount, Pi 5 + cooler, terminal HAT, CAN HAT, roof.
    The boards' connectors are simplified; the gap between the two HATs is a GUESS (17 mm standoffs, like the first gap)."""
    def block(x, y, w, d, z, h):
        return cq.Workplane("XY").box(w, d, h, centered=(True, True, False)).translate((x, y, z))

    def board(cx, w, d, z, t=1.6):
        return block(cx, 0, w, d, z, t).edges("|Z").fillet(3).cut(cq.Workplane("XY", origin=(0, 0, z)).pushPoints(H).circle(1.35).extrude(t))

    def posts(z, h):
        return cq.Workplane("XY", origin=(0, 0, z)).pushPoints(H).polygon(6, 5).extrude(h)
    H, gap = pi5_mount.PI_HOLES, 17.0
    hat = -pi5_mount.PI_L / 2 + stack_roof.HAT_L / 2                 # middle of a HAT
    z1 = pi5_mount.PLATE_T + pi5_mount.POST_H
    z2 = z1 + 1.6 + gap
    z3 = z2 + 1.6 + gap
    top = z3 + 1.6
    brass, black, green = "#c9a227", "#23272c", "#2e9e5b"
    pins = hat, pi5_mount.PI_HOLE_DY / 2
    ports = block(34.5, -18, 21, 16, z1 + 1.6, 13.5).union(block(34, 0.5, 18, 15, z1 + 1.6, 15.5)).union(block(34, 18.5, 18, 15, z1 + 1.6, 15.5))
    roof = stack_roof.build()[0].translate((hat, 0, top))
    return [("Pi stack: printed mount", pi5_mount.build(), "#e07b2a"),
            ("Pi stack: Raspberry Pi 5", board(0, pi5_mount.PI_L, pi5_mount.PI_W, z1), "#1e8449"),
            ("Pi stack: Pi USB and network ports", ports, "#b9c0c8"),
            ("Pi stack: Pi cooler", block(-9, -2, 50, 38, z1 + 1.6, 13.7), "#8d99a6"),
            ("Pi stack: standoffs, lower", posts(z1 + 1.6, gap), brass),
            ("Pi stack: tall header, lower", block(*pins, 51, 5, z1 + 1.6, gap), black),
            ("Pi stack: terminal HAT", board(hat, 65, 56.5, z2), "#1b4f9c"),
            ("Pi stack: terminal HAT screw terminals", block(hat, -20, 48, 8, z2 + 1.6, 10).union(block(hat, 15, 48, 8, z2 + 1.6, 10)), green),
            ("Pi stack: standoffs, upper", posts(z2 + 1.6, gap), brass),
            ("Pi stack: tall header, upper", block(*pins, 51, 5, z2 + 1.6, gap), black),
            ("Pi stack: CAN HAT", board(hat, 65, 56.5, z3), "#1b4f9c"),
            ("Pi stack: CAN HAT screw terminals", block(hat + 26, -6, 8, 24, top, 10), green),
            ("Pi stack: printed roof", roof, "#e07b2a")]


def pan():
    s = belly_pan.solids()
    x0 = (W - belly_pan.PAN_W) / 2                # the pan's own x runs the other way: seen from behind the desk
    t = belly_pan.PAN_T * IN

    def put(p, x, y, z):
        return turn(p, 180).translate(((W - x0 - x) * IN, -y * IN, z))
    add("belly pan", put(s["belly_pan"], 0, 0, Z0 - t), "#c3ccd6")
    trays = {"Main breaker": "breaker_plate", "Fuse tray": "tie_tray", "Pi power module": "tie_tray", "USB hub": "usb_hub_tray"}
    for p in belly_pan.PARTS:
        first = p["n"].split("\n")[0]
        if first == "Pi 5 stack":
            for n, q, k in pi_stack():
                assert q.val().BoundingBox().zmax <= p["h"] * IN, n     # the room kept for it on the pan
                add(n, put(q, p["x"], p["y"], Z0), k)
            continue
        if first in trays:                                              # the real printed tray, the bought thing on it as a block
            q = s[trays[first]]
            t2 = q.val().BoundingBox().zmax
            add(first + ": printed tray", put(q, p["x"], p["y"], Z0), "#e07b2a")
            add(first, put(cq.Workplane("XY").box(p["w"] * IN - 18, p["d"] * IN - 18, p["h"] * IN - t2, centered=(True, True, False)), p["x"], p["y"], Z0 + t2), p["c"])
            continue
        if first == "PDH":
            for k in (-1, 1):
                q = s["pdh_cradle"]
                add(f"PDH cradle {'left' if k > 0 else 'right'}", put(q if k > 0 else turn(q, 180), p["x"] + k * belly_pan.PDH_L / 2 / IN, p["y"], Z0), "#e07b2a")
            f = belly_pan.PC_FLOOR
            add("PDH", put(cq.Workplane("XY").box(belly_pan.PDH_L, belly_pan.PDH_W, p["h"] * IN - f, centered=(True, True, False)),
                           p["x"], p["y"], Z0 + f), p["c"])
            continue
        b = cq.Workplane("XY").box(p["w"] * IN, p["d"] * IN, p["h"] * IN, centered=(True, True, False))
        add(p["n"].replace("\n", " "), put(b, p["x"], p["y"], Z0), p["c"])
    cr = s["battery_cradle"]
    bat = belly_pan.bat
    for k in (-1, 1):
        x = bat["x"] + k * (bat["w"] / 2 + belly_pan.CR_GAP)
        add(f"battery cradle {'left' if k > 0 else 'right'}", put(cr if k > 0 else turn(cr, 180), x, bat["y"], Z0), "#e07b2a")


def legs():
    plate = leg_plate.build()
    for n, x, a in (("left", CX - LEG_CC / 2, 180), ("right", CX + LEG_CC / 2, 0)):
        add(f"{n} leg plate (draft)", at(turn(plate, a), x, COL_Y, Z1), "#7f8c9a")
        add(f"{n} desk leg", box(x - 1, x + 1, COL_Y - leg_plate.COL_DEEP / 2, COL_Y + leg_plate.COL_DEEP / 2, Z1 + 0.25 * IN, UNDER), "#8d99a6")
    add("desk top", box(CX - TOP_W / 2, CX + TOP_W / 2, 0, TOP_D, UNDER, TOP_Z * IN), "#d9b98c")


def bumpers():
    unit = bu.build()
    flip = unit.rotate((0, 0, 0), (0, 1, 0), 180)                          # open side down; u now points -x

    def side(name, length, spots, a, x, y, z, flipped=False):
        """a: direction u points (degrees from +x). x, y: where u = 0, v = 0 sits. spots: along the bar."""
        b, t = long_bar(length)
        q, a2, h = (flip, a + 180, z + bu.H) if flipped else (unit, a, z - bu.H)
        if flipped:
            b, t = (p.rotate((0, 0, 0), (0, 1, 0), 180) for p in (b, t))
        add(f"{name} bumper bar", at(turn(b, a2), x, y, h), "#aebaC7".lower())
        add(f"{name} bumper trim", at(turn(t, a2), x, y, h), "#d62828")
        for i, s in enumerate(spots):
            dx, dy = (s, 0) if a in (90, -90) else (0, s)
            add(f"{name} bumper unit {i + 1}", at(turn(q, a2), x + dx, y + dy, h), "#e07b2a")
    e = bu.DESK_EDGE_U / IN
    side("desk front", TOP_FB, (-UNITS_FB, UNITS_FB), -90, CX, TOP_D - e, UNDER)
    side("desk back", TOP_FB, (-UNITS_FB, UNITS_FB), 90, CX, e, UNDER)
    sy = [y - TOP_D / 2 for y in UNITS_SIDE]
    side("desk left", TOP_SIDE, sy, 180, CX - TOP_W / 2 + e, TOP_D / 2, UNDER)
    side("desk right", TOP_SIDE, sy, 0, CX + TOP_W / 2 - e, TOP_D / 2, UNDER)
    sy = [y - D / 2 for y in SIDE_UNITS]
    side("frame left", BAR_SIDE, sy, 180, 0, D / 2, Z0)
    side("frame right", BAR_SIDE, sy, 0, W, D / 2, Z0)
    ux = [CX - belly_pan.PAN_W / 2 + x - CX for x in belly_pan.UNIT_X]
    side("frame back", BAR_BACK, ux, 90, CX, 0, Z1, flipped=True)
    # the bolts that go right through a side rail: do their ends hit anything?
    for n, x in (("left", 0.5), ("right", W - 0.5)):
        for y in (SIDE_UNITS[0] + 1.25, SIDE_UNITS[1] - 1.25):
            add(f"bolt head on the {n} rail at {y:.1f} in", at(cq.Workplane("XY").circle(4.8).extrude(5), x, y, Z1), "#555")


def bolts():
    """Every bolt that goes through a tube, as a 4.75 mm rod: it has to pass through tube, insert, pan and print without touching."""
    top, low = corner_cap.TOP_TO_FLOOR, corner_cap.TOP_TO_FLOOR - 58.7
    pan_t = belly_pan.PAN_T * IN
    n = 0

    def rod(what, x, y, z0, z1, head=0, nut=0):
        nonlocal n
        n += 1
        p = cq.Workplane("XY").circle(2.375).extrude(z1 - z0)
        if head:
            p = p.union(cq.Workplane("XY").circle(4.8).extrude(-3))
        if nut:
            p = p.union(cq.Workplane("XY", origin=(0, 0, z1 - z0)).circle(5.5).extrude(6.5))
        add(f"bolt {n}: {what}", at(p, x, y, z0), "#555")
    for h in TAB_HOLES:
        for x in (h, W - h):
            rod("module", x, 0.5, low, top, 1, 1)
        for x in (0.5, W - 0.5):
            for y in (h, D - h):
                rod("module", x, y, low, top, 1, 1)
    for x in (0.5, W - 0.5):
        for y in (SPARK_Y - .5, SPARK_Y + .5, D - SPARK_Y - .5, D - SPARK_Y + .5):
            rod("SPARK holder", x, y, Z0, Z1 + 2)
        for y in (SIDE_UNITS[0] + 1.25, SIDE_UNITS[1] - 1.25):
            rod("side bumper unit", x, y, Z0 - 5, Z1)
        for y in (COL_Y - 2, COL_Y + 2):
            rod("leg plate", x, y, Z0, Z1 + 0.25 * IN)
        for h in (1.5, 2.0):                                             # the plug's first hole lies under the leg plate
            rod("gusset and tube plug", 1 + h if x < 1 else W - 1 - h, 10.5, Z0 - 3, Z1 + 3)
        for z in (-.5, .5):
            n += 1
            s = 1 if x < 1 else -1
            add(f"bolt {n}: cross brace", cq.Workplane("YZ", origin=((x - s * .5) * IN - s * 1.2, -10.5 * IN, (Z0 + Z1) / 2 + z * IN)).circle(2.375).extrude(s * 1.5 * IN), "#555")
    right = W - (W - belly_pan.PAN_W) / 2
    for q, dx, what in ((belly_pan.UNIT_X[0], 1.25, "back bumper unit"), (belly_pan.UNIT_X[1], 1.25, "back bumper unit"), (belly_pan.PLUG_X, 1.0, "charging holder")):
        for s in (-1, 1):
            rod(what, right - q - s * dx, 0.5, Z0 - pan_t - 1, Z1 + 4)


def rest():
    h, g = charge_plug.build()
    px = W - (W - belly_pan.PAN_W) / 2 - belly_pan.PLUG_X
    # its s points out of the back (+y), its s = RAIL_OUT is the rail's outer face
    for n, p, c in (("charging holder", h, "#e07b2a"), ("charging connectors", charge_plug.pair(0, True), "#a93226"), ("charging switch", charge_plug.switch(False)[0], "#30353b")):
        add(n, at(turn(p.translate((-charge_plug.RAIL_OUT, 0, 0)), 90), px, 0, Z1), c)
    b = ud.build()
    for n, (x, y) in ud.PLACES.items():
        X, Y = CX - y / 0.0254, TOP_D / 2 - x / 0.0254
        add(f"{n} bracket", at(turn(b, 90), X, Y, UNDER), "#e07b2a")
        k = ud.c1()
        add(f"{n} LiDAR", at(k[0].union(k[1]).union(k[2]), X, Y, UNDER), "#2b3036")
    e = estop_mount.build()
    head, neck, body = estop_mount.button()
    for n, p, c in (("E-stop holder", e, "#e07b2a"), ("E-stop button", head, "#d62828"), ("E-stop neck", neck, "#e9c46a"), ("E-stop contacts", body, "#30353b")):
        add(n, at(p, ESTOP_X, TOP_D, UNDER), c)
    base, cr = camera_mount.build()
    cam, _, plug = camera_mount.camera()
    for n, p, c in (("camera base", base, "#e07b2a"), ("camera cradle", camera_mount.place(cr), "#2e86c1"), ("camera", camera_mount.place(cam), "#30353b"),
                    ("camera plug", camera_mount.place(plug), "#cfd4d8")):
        add(n, at(CAMERA_TURN(p), CX, TOP_D - CAMERA_IN / IN, UNDER), c)


def CAMERA_TURN(p):
    return turn(p, 180)                          # the camera looks along its own +y: turn it to look out of the front


# pairs that touch or sit inside each other on purpose, or are simplified blocks of one bought thing
FINE = (("module", "motor"), ("module", "wheel"), ("module", "corner cap"), ("corner cap", "LiDAR tower"), ("LiDAR tower", "LiDAR"), ("Pi stack", "Pi stack"), ("Battery", "battery cradle"),
        ("SPARK holder", "SPARK MAX"), ("module", "tabs"))


def fine(a, b):
    return any((p in a and q in b) or (p in b and q in a) for p, q in FINE) and not ("tower" in a and "module" in b)


def clash(c):
    boxes = [s.val().BoundingBox() for _, s, _ in PARTS]
    bad = n = 0
    for (i, (na, a, _)), (j, (nb, b, _)) in itertools.combinations(enumerate(PARTS), 2):
        A, B = boxes[i], boxes[j]
        if A.xmin > B.xmax or B.xmin > A.xmax or A.ymin > B.ymax or B.ymin > A.ymax or A.zmin > B.zmax or B.zmin > A.zmax:
            continue
        n += 1
        v = overlap(a, b)
        if v > 1.0:
            if fine(na, nb):
                print(f"        (expected: {na} / {nb}, {v:.0f} mm3)")
            else:
                bad += 1
                A = a.intersect(b).val().BoundingBox()
                c.say(False, f"{na} hits {nb}: {v:.0f} mm3, {A.xlen:.1f} x {A.ylen:.1f} x {A.zlen:.1f} mm at x {A.center.x / IN:.1f} in, {-A.center.y / IN:.1f} in from the back")
    c.say(bad == 0, f"{len(PARTS)} parts, {n} close pairs tested as solids, {bad} clashes")


def middle(name):
    b = next(s for n, s, _ in PARTS if n == name).val().BoundingBox()
    return b.center.x, b.center.y, b.center.z


def pictures():
    import matplotlib
    matplotlib.use("Agg")
    import matplotlib.pyplot as plt
    top = [n for n, s, _ in PARTS if s.val().BoundingBox().zmin > 400]
    low = [n for n, s, _ in PARTS if n not in top and "desk leg" not in n]
    views = (
        ("whole_desk", None, 14, -58, "The whole desk from the front: you sit on this side", (
            ("E-stop", "E-stop button", (-.02, -.1)), ("camera", "camera", (0, -.12)), ("upper LiDAR", "high_fr LiDAR", (.02, -.13)),
            ("low LiDAR", "front left LiDAR", (.02, .13)), ("swerve module", "front right module", (-.13, -.06)), ("desk leg", "right desk leg", (.12, .02)),
            ("battery", "Battery", (-.11, .1)), ("bumper bar", "desk right bumper trim", (.06, -.1)))),
        ("whole_desk_frame", low, 38, 60, "The frame from behind, without the legs and the top", (
            ("battery", "Battery", (.0, .16)), ("PDH", "PDH", (.02, .15)), ("contactor", "Contactor", (.0, -.19)), ("main breaker", "Main breaker", (.07, -.2)),
            ("fuses", "Fuse tray", (.05, -.14)), ("Pi 5", "Pi stack: printed roof", (.05, .17)), ("Pi power", "Pi power module", (.09, -.12)),
            ("USB hub", "USB hub", (.09, .12)), ("charging socket", "charging holder", (-.1, -.17)), ("SPARK MAXes", "front left SPARK MAX A", (.03, .12)),
            ("leg plate (draft)", "right leg plate (draft)", (.05, .19)), ("low LiDAR", "back right LiDAR", (-.12, .02)))),
        ("whole_desk_under", top, -42, -72, "Looking up at the underside of the desk top, front edge nearest", (
            ("camera", "camera", (0, -.15)), ("E-stop", "E-stop button", (0, .16)), ("upper LiDAR", "high_fr LiDAR", (.03, -.17)), ("upper LiDAR", "high_bl LiDAR", (.12, .08)),
            ("bumper unit", "desk front bumper unit 1", (0, .14)))))
    for name, only, el, az, t, marks in views:
        fig = plt.figure(figsize=(15, 10.5))
        ax = fig.add_subplot(projection="3d")
        ax = shade(ax, [(s, k) for n, s, k in PARTS if only is None or n in only], el, az, (2000, 1400),
                   [(text, middle(n), off) for text, n, off in marks])
        ax.set_title(t, fontsize=14)
        fig.savefig(os.path.join(HERE, name + ".png"), dpi=110, bbox_inches="tight")


if __name__ == "__main__":
    for f in (frame, pan, legs, bumpers, bolts, rest):
        f()
    c = Checks()
    clash(c)
    lo = min((s.val().BoundingBox().zmin, n) for n, s, _ in PARTS if "wheel" not in n)
    print(f"        lowest part above the floor: {lo[1]}, {lo[0]:.0f} mm ({lo[0] / IN:.2f} in)")
    bb = [s.val().BoundingBox() for _, s, _ in PARTS]
    print(f"        everything together: {(max(b.xmax for b in bb) - min(b.xmin for b in bb)) / IN:.1f} in wide, {(max(b.ymax for b in bb) - min(b.ymin for b in bb)) / IN:.1f} in deep "
          f"({max(b.ymax for b in bb) / IN:.1f} in behind the desk top's back edge, {(-min(b.ymin for b in bb)) / IN - TOP_D:.1f} in in front)")
    if "--check" not in sys.argv:
        a = cq.Assembly(name="MaxDesk")
        import matplotlib.colors as mc
        for n, s, k in PARTS:
            a.add(s, name=n.replace("/", "-"), color=cq.Color(*mc.to_rgb(k)))
        a.save(os.path.join(HERE, "whole_desk.step"))
        pictures()
    sys.exit(0 if c.ok else 1)
