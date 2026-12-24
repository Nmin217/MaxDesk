#!/usr/bin/env python3
"""Tilting mount for the OAK-D Lite depth camera. Two places, the same cradle:
  A. TEST on the bench frame: camera_frame_base bolted flat on the front rail, no post;
  B. FINAL, under the front edge of the DESK TOP: camera_base screwed up into the wood.

    pip install cadquery matplotlib
    python3 camera_mount.py            # checks, then camera_base / camera_frame_base / camera_cradle .stl + .step, two pictures
    python3 camera_mount.py --check

Two prints. The BASE screws up into the desk top. The CRADLE carries the camera and swings on the base: one bolt each
side is the pivot, the bolt above it runs in a curved slot and locks the tilt (30 to 55 degrees down, start at 40).
The camera hangs UPSIDE DOWN on purpose: its USB-C plug is on the camera's bottom, so this way the plug points up into
the space under the top and not down at your knees. The software turns the picture round.

Millimetres. Camera sizes: Luxonis OAK-D Lite datasheet (Dec 2021), figure 2.
x across the desk, y forward, z up; z = 0 is the underside of the top; the pivot is at y = 0.
"""
import math
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))

CAM_W, CAM_H, CAM_D = 91.0, 28.0, 17.5
CAM_HOLE_DX, CAM_HOLE_UP, CAM_HOLE_DEEP = 75.0, 18.5, 6.5    # M4, height above the camera's own bottom, thread depth
CAM_LENS_UP, USB_FROM_FRONT, USB_X = 19.0, 5.8, 16.0
HFOV, VFOV = 72.9, 57.7                                      # the stereo pair
PLUG = 32.0                                                  # room for a straight USB-C plug and the cable's bend

TILT, TILT_MIN, TILT_MAX = 40.0, 30.0, 55.0                  # degrees down
PLATE_T, PLATE_U0, PLATE_U1 = 4.0, 1.0, 27.0                 # cradle plate behind the camera (u = up the camera)
EAR_X, EAR_T = 30.0, 5.0                                     # ears on the cradle, outside the base's cheeks
CHEEK_T = 6.0
PIVOT_A, PIVOT_U = -16.0, 14.0                               # pivot in the camera's own frame (a = forward)
PIVOT_Z = -31.0
ARC_R = 16.0                                                 # lock bolt above the pivot
BOLT_D = 5.3                                                 # #10-32
BASE_W, BASE_L, BASE_T = 112.0, 50.0, 5.0
SCREW_X, SCREW_Y, SCREW_D, SCREW_HEAD = 46.0, 16.0, 4.6, 9.0  # #8 wood screws
SIDE_GAP = 0.4

# ---- A. test: flat on the bench frame's front rail (2 in face, bottom 2.75 in off the floor) ----
RAIL_MID = (2.75 + 1.0) * 25.4
FRAME_W = 2 * 286.0                                          # bench frame, outside to outside (pi_bench guard)
RAIL_TILT = 30.0
PB_T, PB_W, PB_H = 6.0, 50.8, 74.0                           # back plate on the rail's face
PB_Y = 36.0                                                  # pivot this far in front of the rail
PB_BOLTS = ((0, -12.7), (0, 12.7), (-12.7, 0), (12.7, 0))    # use an up-down OR a left-right pair: whichever meets the tube's holes
HEAD_D, HEAD_H = 8.0, 4.9                                    # #10 socket head

CHEEK_OUT = EAR_X - EAR_T / 2 - SIDE_GAP                     # cheek's outer face


def world(a, u, tilt):
    """Camera frame (a forward, u up) -> (y, z) at this tilt."""
    t = math.radians(tilt)
    da, du = a - PIVOT_A, u - PIVOT_U
    return da * math.cos(t) + du * math.sin(t), PIVOT_Z - da * math.sin(t) + du * math.cos(t)


def arc_point(tilt, r=ARC_R):
    """Where the fixed lock bolt sits in the cradle's own frame at this tilt."""
    t = math.radians(tilt)
    return PIVOT_A - r * math.sin(t), PIVOT_U + r * math.cos(t)


# hanging upside down: everything measured from the camera's own bottom is mirrored
HOLE_U, LENS_U = CAM_H - CAM_HOLE_UP, CAM_H - CAM_LENS_UP


def check():
    ok = True

    def say(good, text):
        nonlocal ok
        ok &= good
        print(("ok      " if good else "PROBLEM ") + text)
    for t in (TILT_MIN, TILT, TILT_MAX):
        pts = [(0, 0), (0, CAM_H), (CAM_D, 0), (CAM_D, CAM_H), (-PLATE_T, PLATE_U1), (-PLATE_T, PLATE_U0)]
        z = [world(a, u, t)[1] for a, u in pts]
        ear = PIVOT_Z + ARC_R + 7.5
        top = max(max(z), ear)
        say(top <= -BASE_T - 1.0, f"tilt {t:.0f}: cradle and camera stay {-BASE_T - top:.1f} mm under the base plate")
        plug = max(world(CAM_D - USB_FROM_FRONT + s * 3.5, CAM_H + PLUG, t)[1] for s in (-1, 1))
        py = world(CAM_D - USB_FROM_FRONT, CAM_H + PLUG, t)[0]
        say(plug <= 0 if py - 5 > BASE_L / 2 else plug <= -BASE_T,
            f"tilt {t:.0f}: a {PLUG:.0f} mm USB-C plug fits, {-plug:.0f} mm under the top; "
            f"lowest point {-min(z):.0f} mm below the top")
        say(t - VFOV / 2 > 0, f"tilt {t:.0f}: top of the view points {t - VFOV / 2:.0f} deg down: never sees the desk top")
    bite = 8.0 - PLATE_T
    say(3.5 <= bite <= CAM_HOLE_DEEP - 1, f"M4 x 8 screw: {bite:.0f} mm into the camera ({CAM_HOLE_DEEP} mm deep holes)")
    grip = EAR_T + SIDE_GAP + CHEEK_T
    say(19.05 - grip >= 6.0, f"#10-32 x 3/4 in: {grip:.1f} mm of plastic, {19.05 - grip:.1f} mm left for the nylock (6 needed)")
    say(CHEEK_OUT - CHEEK_T >= 8, f"nuts between the cheeks: {2 * (CHEEK_OUT - CHEEK_T):.0f} mm of room")
    c = PB_Y - PB_T - (ARC_R + 7.5)
    say(c >= 2, f"on the rail: the ears clear the back plate by {c:.1f} mm")
    h, near, far, wide = rail_view()
    say(h - 40 > 25, f"on the rail, tilt {RAIL_TILT:.0f}: lens {h:.0f} mm up; sees the floor from {near / 1000:.2f} m in front of the "
        f"lens, the bench frame's full width from {wide / 1000:.2f} m")
    say(RAIL_MID - PB_H / 2 > 40, f"on the rail: bottom of the base {RAIL_MID - PB_H / 2:.0f} mm off the floor")
    for h in (27, 47):                                       # the top's height range (docs/3d)
        view(h, TILT)
    return ok


def view(top_in, tilt, quiet=False):
    """What the camera sees of the floor with the desk top's surface at this height (1 in thick top)."""
    y, z = world(CAM_D, LENS_U, tilt)
    h = (top_in - 1) * 25.4 + z
    near, far = (h / math.tan(math.radians(tilt + s * VFOV / 2)) for s in (1, -1))
    # distance ahead (floor) at which the view is as wide as the 48 in desk: the ray's depth along the axis x tan
    need = 48 * 25.4 / 2 / math.tan(math.radians(HFOV / 2))
    t = math.radians(tilt)
    wide = (need - h * math.sin(t)) / math.cos(t)
    wide = max(wide, near)
    if not quiet:
        print(f"        top at {top_in} in: lens {h / 1000:.2f} m up, sees the floor {near / 1000:.2f} to {far / 1000:.1f} m "
              f"ahead, the desk's full width from {wide / 1000:.2f} m")
    return h, near, far, wide


def rail_view():
    """Lens height, near / far floor distance and the distance where the bench frame's width fits (mm, from the lens)."""
    _, z = world(CAM_D, LENS_U, RAIL_TILT)
    h = RAIL_MID + (z - PIVOT_Z)
    near = h / math.tan(math.radians(RAIL_TILT + VFOV / 2))
    far = h / math.tan(math.radians(max(0.5, RAIL_TILT - VFOV / 2)))
    t = math.radians(RAIL_TILT)
    wide = max(near, (FRAME_W / 2 / math.tan(math.radians(HFOV / 2)) - h * math.sin(t)) / math.cos(t))
    return h, near, far, wide


def build_frame_base():
    """Back plate on the rail (y = 0 is the rail's front face), same cheeks, pivot at (PB_Y, 0)."""
    import cadquery as cq
    b = (cq.Workplane("XZ").rect(PB_W + 14, PB_H).extrude(-PB_T).edges("|Y").fillet(5))
    for s in (-1, 1):
        c = (cq.Workplane("YZ").polyline([(PB_T, -26), (PB_T, 30), (PB_Y, ARC_R + 7), (PB_Y + 8, 0), (PB_Y, -9)]).close()
             .extrude(CHEEK_T))
        for z, rr in ((0, 9), (ARC_R, 7)):
            c = c.union(cq.Workplane("YZ").center(PB_Y, z).circle(rr).extrude(CHEEK_T))
        c = c.cut(cq.Workplane("YZ").pushPoints([(PB_Y, 0), (PB_Y, ARC_R)]).circle(BOLT_D / 2).extrude(CHEEK_T))
        b = b.union(c.translate((CHEEK_OUT - CHEEK_T if s > 0 else -CHEEK_OUT, 0, 0)))
    b = b.cut(cq.Workplane("XZ").pushPoints(PB_BOLTS).circle(BOLT_D / 2).extrude(-PB_T))
    for x in (-5, 5):                                        # zip tie for the cable
        b = b.cut(cq.Workplane("XZ").center(x, -31).rect(3, 6).extrude(-PB_T))
    return b


def build():
    import cadquery as cq
    # ---- base ----
    base = cq.Workplane("XY").box(BASE_W, BASE_L, BASE_T, centered=(True, True, False)).edges("|Z").fillet(6)
    base = base.translate((0, 0, -BASE_T))
    for s in (-1, 1):
        c = (cq.Workplane("YZ").polyline([(-22, -BASE_T), (22, -BASE_T), (9, PIVOT_Z), (-9, PIVOT_Z)]).close()
             .extrude(CHEEK_T))
        c = c.union(cq.Workplane("YZ").center(0, PIVOT_Z).circle(9).extrude(CHEEK_T))
        c = c.cut(cq.Workplane("YZ").pushPoints([(0, PIVOT_Z), (0, PIVOT_Z + ARC_R)]).circle(BOLT_D / 2).extrude(CHEEK_T))
        base = base.union(c.translate((CHEEK_OUT - CHEEK_T if s > 0 else -CHEEK_OUT, 0, 0)))
    pts = [(sx * SCREW_X, sy * SCREW_Y) for sx in (-1, 1) for sy in (-1, 1)]
    base = base.cut(cq.Workplane("XY").workplane(offset=-BASE_T).pushPoints(pts).circle(SCREW_D / 2).extrude(BASE_T))
    for x, y in pts:                                         # countersinks, on the underside
        base = base.cut(cq.Workplane("XY", origin=(x, y, -BASE_T)).circle(SCREW_HEAD / 2)
                        .workplane(offset=2.6).circle(SCREW_D / 2).loft())
    for x in (-5, 5):                                        # zip tie for the cable, at the back edge
        base = base.cut(cq.Workplane("XY").workplane(offset=-BASE_T).center(x, -20).rect(3, 6).extrude(BASE_T))
    # ---- cradle, modelled in the camera's frame: X across, Y = a (forward), Z = u (up) ----
    cr = (cq.Workplane("XY").box(CAM_W, PLATE_T, PLATE_U1 - PLATE_U0, centered=(True, False, False))
          .edges("|Y").fillet(4).translate((0, -PLATE_T, PLATE_U0)))
    cr = cr.cut(cq.Workplane("XY").box(46, PLATE_T, 16, centered=(True, False, False))
                .translate((0, -PLATE_T, 6)))                # window: the camera's cooling fins need air
    for s in (-1, 1):
        ear = cq.Workplane("YZ").center(PIVOT_A, PIVOT_U).circle(9).extrude(EAR_T)
        n = 12
        path = [arc_point(TILT_MIN - 1 + (TILT_MAX - TILT_MIN + 2) * i / n) for i in range(n + 1)]
        for p in path:
            ear = ear.union(cq.Workplane("YZ").center(*p).circle(7).extrude(EAR_T))
        ear = ear.union(cq.Workplane("YZ").polyline([(-PLATE_T, PLATE_U0 + 1), (-PLATE_T, PLATE_U1),
                                                     (path[0][0], path[0][1] + 6.5), path[-1],
                                                     (PIVOT_A - 6, PIVOT_U - 6.7)]).close().extrude(EAR_T))
        ear = ear.cut(cq.Workplane("YZ").center(PIVOT_A, PIVOT_U).circle(BOLT_D / 2).extrude(EAR_T))
        for p in [arc_point(TILT_MIN + (TILT_MAX - TILT_MIN) * i / 60) for i in range(61)]:
            ear = ear.cut(cq.Workplane("YZ").center(*p).circle(BOLT_D / 2).extrude(EAR_T))
        cr = cr.union(ear.translate((s * EAR_X - EAR_T / 2, 0, 0)))
    cr = cr.cut(cq.Workplane("XZ").pushPoints([(s * CAM_HOLE_DX / 2, HOLE_U) for s in (-1, 1)]).circle(2.25)
                .extrude(PLATE_T))
    return base, cr


def camera():
    import cadquery as cq
    c = cq.Workplane("XY").box(CAM_W, CAM_D, CAM_H, centered=(True, False, False)).edges("|Y").fillet(5)
    lens = cq.Workplane("XY")
    for x in (-37.5, 0, 37.5):
        lens = lens.union(cq.Workplane("XZ", origin=(0, CAM_D + 0.8, 0)).center(x, LENS_U).circle(4).extrude(0.8))
    plug = cq.Workplane("XY").box(12, 7, 24, centered=(True, True, False)).translate((USB_X, CAM_D - USB_FROM_FRONT, CAM_H))
    return c, lens, plug


def place(part, tilt=TILT):
    return (part.translate((0, -PIVOT_A, -PIVOT_U)).rotate((0, 0, 0), (1, 0, 0), -tilt).translate((0, 0, PIVOT_Z)))


def pictures(base, cr):
    import matplotlib
    matplotlib.use("Agg")
    import matplotlib.pyplot as plt
    import numpy as np
    from mpl_toolkits.mplot3d.art3d import Poly3DCollection
    cam, lens, plug = (place(p) for p in camera())
    crp = place(cr)

    def tris(p):
        v, t = p.val().tessellate(0.3, 0.3)
        v = np.array([q.toTuple() for q in v])
        return v[np.array(t)]
    fig = plt.figure(figsize=(16, 7.5))
    light = np.array([0.35, 0.6, -0.72])
    for i, (el, az, title) in enumerate(((-16, 52, "From the front, looking up"), (-14, -38, "From behind, looking up"))):
        ax = fig.add_subplot(1, 2, i + 1, projection="3d")
        allt, col = [], []
        L = light if i == 0 else light * [1, -1, 1]
        for p, c in ((base, "#e07b2a"), (crp, "#2e86c1"), (cam, "#3a3f45"), (lens, "#9fd3ff"), (plug, "#cfd4d8")):
            t = tris(p)
            n = np.cross(t[:, 1] - t[:, 0], t[:, 2] - t[:, 0])
            n /= np.linalg.norm(n, axis=1)[:, None] + 1e-9
            sh = 0.55 + 0.45 * np.clip(np.abs(n @ L), 0, 1)
            rgb = np.array(matplotlib.colors.to_rgb(c))
            allt.append(t)
            col.append(np.clip(sh[:, None] * rgb, 0, 1))
        ax.add_collection3d(Poly3DCollection(np.concatenate(allt), facecolors=np.concatenate(col), edgecolors="none"))
        ax.set_xlim(-60, 60), ax.set_ylim(-40, 80), ax.set_zlim(-90, 30)
        ax.set_box_aspect((1, 1, 1), zoom=1.45)
        ax.view_init(el, az)
        ax.set_axis_off()
        ax.set_title(title)
    fig.suptitle("Orange: base, screws up into the desk top. Blue: cradle, tilts. Dark: OAK-D Lite, upside down, USB-C up")
    fig.savefig(os.path.join(HERE, "camera_mount.png"), dpi=95, bbox_inches="tight")

    rail_picture(plt)
    fig, ax = plt.subplots(figsize=(15, 6.2))
    from matplotlib.patches import Polygon, Rectangle
    h, near, far, wide = view(29, TILT, True)
    lens_y = -0.03
    end = 2.6
    ax.add_patch(Polygon([(lens_y, h / 1000), (lens_y + near / 1000, 0), (end, 0),
                          (end, (h - (end - lens_y) * 1000 * math.tan(math.radians(TILT - VFOV / 2))) / 1000)],
                         fc="#bfe3ff", ec="none", alpha=0.8))
    top = 29 * 0.0254
    ax.add_patch(Rectangle((-0.762, top - 0.0254), 0.762, 0.0254, fc="#c9a27a", ec="#7a5a30"))
    ax.add_patch(Rectangle((-0.762 + 0.27, 0.12), 0.063, top - 0.1454, fc="#444"))
    ax.add_patch(Rectangle((-0.762 + 0.1, 0.07), 0.56, 0.05, fc="#8a94a3"))
    for y in (-0.762 + 0.044, -0.044):
        ax.add_patch(plt.Circle((y, 0.038), 0.038, fc="#222"))
    ax.add_patch(Rectangle((lens_y - 0.05, h / 1000 - 0.02), 0.05, 0.06, fc="#e07b2a", ec="#333"))
    ax.add_patch(Rectangle((1.0, 0), 0.25, 0.05, fc="#a93226"))
    ax.text(1.125, 0.075, "2 in weight", ha="center", fontsize=10)
    ax.text(0.2, h / 1000 + 0.02, "camera, under the front edge", fontsize=10)
    ax.annotate("", (0.17, h / 1000 + 0.025), (0.0, h / 1000 + 0.012), arrowprops=dict(arrowstyle="-"))
    ax.plot([-0.9, end], [0, 0], color="#333", lw=1.5)
    for x, tx in ((near / 1000 + lens_y, f"sees from {near / 1000:.2f} m"), (wide / 1000 + lens_y,
                                                                         f"full desk width from {wide / 1000:.2f} m")):
        ax.annotate(tx, (x, 0), (x, -0.13 if "full" in tx else -0.22), ha="center", fontsize=10,
                    arrowprops=dict(arrowstyle="->"))
    ax.text(2.0, -0.13, f"to {far / 1000:.1f} m", fontsize=10)
    ax.set_xlim(-0.95, end), ax.set_ylim(-0.28, 0.95)
    ax.set_aspect("equal"), ax.axis("off")
    ax.set_title(f"From the side: desk top at 29 in, camera tilted {TILT:.0f} degrees down, driving to the right")
    fig.savefig(os.path.join(HERE, "camera_view.png"), dpi=95, bbox_inches="tight")


def rail_picture(plt):
    from matplotlib.patches import Circle, Polygon, Rectangle
    h, near, far, wide = rail_view()
    fig, ax = plt.subplots(figsize=(13, 4.6))
    y, _ = world(CAM_D, LENS_U, RAIL_TILT)
    lx, end = PB_Y + y, 1500
    ztop = h - (end - lx) * math.tan(math.radians(RAIL_TILT - VFOV / 2))
    ax.add_patch(Polygon([(lx, h), (lx + near, 0), (end, 0), (end, ztop)], fc="#bfe3ff", ec="none"))
    ax.add_patch(Rectangle((-25.4, RAIL_MID - 25.4), 25.4, 50.8, fc="#8a94a3", ec="#222"))
    ax.add_patch(Rectangle((-545, RAIL_MID - 25.4), 519, 50.8, fc="#cfd5dc", ec="#555"))
    for x in (-45, -525):
        ax.add_patch(Circle((x, 38), 38, fc="#222"))
    ax.add_patch(Rectangle((0, RAIL_MID - PB_H / 2), PB_T, PB_H, fc="#e67e22", ec="#222"))
    ax.add_patch(Rectangle((PB_T, RAIL_MID - 8), PB_Y - 6, 12, fc="#e67e22", ec="#222"))
    ax.add_patch(Rectangle((lx - 18, h - 12), 18, 26, fc="#2e86c1", ec="#222"))
    ax.add_patch(Rectangle((800, 0), 200, 50.8, fc="#a93226"))
    ax.text(900, 62, "2 in weight", ha="center", fontsize=10)
    ax.text(-285, RAIL_MID, "bench frame", ha="center", va="center", fontsize=10)
    ax.annotate("camera on the front rail", (lx, h + 16), (60, 200), fontsize=10, arrowprops=dict(arrowstyle="-"))
    ax.plot([-580, end], [0, 0], color="#333", lw=1.5)
    ax.set_xlim(-580, end), ax.set_ylim(-15, 230), ax.set_aspect("equal"), ax.axis("off")
    ax.set_title(f"Test mount, from the side: lens {h:.0f} mm off the floor, tilted {RAIL_TILT:.0f} degrees down, driving to the right")
    fig.savefig(os.path.join(HERE, "camera_on_frame.png"), dpi=95, bbox_inches="tight")


if __name__ == "__main__":
    good = check()
    if "--check" not in sys.argv:
        import cadquery as cq
        base, cr = build()
        for tilt in (TILT_MIN, TILT, TILT_MAX):              # real solids, not just sums
            c, _, plug = (place(p, tilt) for p in camera())
            crp = place(cr, tilt)
            hit = max(a.intersect(b).val().Volume() if a.intersect(b).solids().vals() else 0
                      for a, b in ((base, crp), (base, c), (crp, c), (base, plug)))
            good &= hit < 0.5
            print(("ok      " if hit < 0.5 else "PROBLEM ") + f"tilt {tilt:.0f}: solids overlap {hit:.1f} mm3")
        pb = build_frame_base()
        for tilt in (TILT_MIN, 40.0, TILT_MAX):              # the same cradle on the rail
            def on_rail(q):
                return place(q, tilt).translate((0, PB_Y, -PIVOT_Z))
            c, _, plug = (on_rail(p) for p in camera())
            heads = cq.Workplane("XZ").pushPoints(PB_BOLTS).circle(HEAD_D / 2).extrude(-HEAD_H).translate((0, PB_T, 0))
            crp = on_rail(cr)
            hit = max(a.intersect(b).val().Volume() if a.intersect(b).solids().vals() else 0
                      for a, b in ((pb, crp), (pb, c), (pb, plug), (heads, crp), (heads, c), (heads, plug), (heads, pb)))
            good &= hit < 0.5
            print(("ok      " if hit < 0.5 else "PROBLEM ") + f"on the rail, tilt {tilt:.0f}: solids overlap {hit:.1f} mm3")
        # as printed: the base with its flat side down, the cradle on its plate
        prints = {"camera_base": base.rotate((0, 0, 0), (1, 0, 0), 180),
                  "camera_frame_base": pb.rotate((0, 0, 0), (1, 0, 0), 90),
                  "camera_cradle": cr.rotate((0, 0, 0), (1, 0, 0), -90)}
        for n, p in prints.items():
            v = p.val()
            one = len(p.solids().vals()) == 1 and v.isValid()
            good &= one
            bb = v.BoundingBox()
            p = p.translate((0, 0, -bb.zmin))
            print(("ok      " if one else "PROBLEM ") + f"{n}: {bb.xlen:.0f} x {bb.ylen:.0f} x {bb.zlen:.0f} mm")
            cq.exporters.export(p, os.path.join(HERE, n + ".stl"), tolerance=0.05, angularTolerance=0.1)
            cq.exporters.export(p, os.path.join(HERE, n + ".step"))
        pictures(base, cr)
    sys.exit(0 if good else 1)
