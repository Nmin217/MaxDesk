#!/usr/bin/env python3
"""Picture sheets of every custom part, one by one: parts_print_1.png, parts_print_2.png, parts_cut.png.

    python3 parts_sheet.py        # reads the .step files next door (as printed: flat side down)
"""
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
CAD = os.path.join(HERE, "..")
for d in ("", "belly_pan", "bumper", "leg_plate", "tube_inserts"):
    sys.path.insert(0, os.path.join(CAD, d))
import belly_pan  # noqa: E402
import bumper_unit as bu  # noqa: E402
import cadquery as cq  # noqa: E402
import leg_plate  # noqa: E402
import matplotlib  # noqa: E402

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402
import whole_desk as wd  # noqa: E402
from cadkit import IN, shade  # noqa: E402
from matplotlib.patches import Circle, FancyBboxPatch, Rectangle  # noqa: E402

O, B, G = "#e07b2a", "#2e86c1", "#9aa5b3"
# (step file, name, how many, what for, colour, view: up, round)
FRAME = [
    ("spark_max_mount/spark_max_mount", "SPARK MAX holder", 4, "on the side rails, 2 SPARKs in each", O, 35, -55),
    ("corner_cap/corner_cap", "Corner cap, plain", 2, "front right, back left module", O, 35, 45),
    ("corner_cap/corner_cap_lidar", "Corner cap, LiDAR corner", 2, "front left, back right module", O, -30, 45),
    ("corner_cap/lidar_tower", "LiDAR tower", 2, "on the two LiDAR corner caps", O, 22, 215),
    ("pi5_mount/pi5_mount", "Pi 5 mount", 1, "Pi to belly pan", O, 40, -55),
    ("pi5_mount/stack_roof", "Pi stack roof", 1, "screws on top of the CAN HAT", O, 40, -55),
    ("belly_pan/pdh_cradle", "PDH cradle", 2, "one at each end of the PDH", O, 40, -55),
    ("tube_inserts/end_insert", "Tube end insert", 6, "both ends of back and side rails", O, 38, -60),
    ("tube_inserts/brace_insert", "Tube brace insert", 2, "side rails, goes in first", B, 38, -60),
    ("tube_inserts/socket_insert", "Tube socket insert", 1, "back rail, sitter's right end", B, 38, -60),
    ("tube_inserts/tube_plug", "Tube plug", 2, "ends of the cross brace", O, 38, -60),
    ("belly_pan/battery_cradle", "Battery cradle", 2, "one at each end of the battery", O, 32, 145),
    ("belly_pan/breaker_plate", "Breaker plate", 1, "main breaker, drill its own holes", O, 40, -55),
    ("belly_pan/usb_hub_tray", "USB hub tray", 1, "USB hub", O, 40, -55),
    ("belly_pan/tie_tray", "Tie tray", 2, "fuses; Pi power module", O, 40, -55),
    ("charge_plug/charge_holder", "Charging socket holder", 1, "back rail", O, 28, 150),
]
TOP = [
    ("bumper/bumper_unit", "Bumper unit", 14, "print ONE first and test it", O, 48, 125),
    ("under_desk_lidar/under_desk_lidar", "Under-desk LiDAR bracket", 2, "screws up into the desk top", O, 28, -60),
    ("estop_mount/estop_mount", "E-stop holder", 1, "under the front edge, right", O, 38, 130),
    ("charge_plug/charge_grip", "Charging plug grip", 1, "on the charger's cable", B, 38, 135),
    ("camera_mount/camera_base", "Camera base", 1, "under the front edge, middle", O, 32, -55),
    ("camera_mount/camera_cradle", "Camera cradle", 1, "holds the camera, tilts", B, 35, -55),
    ("camera_mount/camera_frame_base", "Camera base for the test", 1, "bench frame only: skip if you don't test there", O, 32, -55),
]


def sheet(parts, cols, rows, title, out):
    fig = plt.figure(figsize=(4.6 * cols, 4.7 * rows))
    fig.suptitle(title, fontsize=19, y=0.995)
    grams = 0
    for i, (f, name, n, what, c, el, az) in enumerate(parts):
        p = cq.importers.importStep(os.path.join(CAD, f + ".step"))
        bb = p.val().BoundingBox()
        assert len(p.solids().vals()) == 1 and os.path.exists(os.path.join(CAD, f + ".stl")), f
        grams += n * p.val().Volume() * 1.27e-3
        r, k = divmod(i, cols)
        ax = fig.add_axes((k / cols + 0.01, 1 - (r + 1) / rows * 0.96 + 0.075, 0.98 / cols, 0.96 / rows - 0.085), projection="3d")
        ax = shade(ax, [(p, c)], el, az, (900, 700), zoom=0.95)
        ax.text(0.5, -0.02, f"{name}   x {n}", transform=ax.transAxes, ha="center", va="top", fontsize=15, weight="bold")
        ax.text(0.5, -0.12, f"{what}\n{bb.xlen:.0f} x {bb.ylen:.0f} x {bb.zlen:.0f} mm    {os.path.basename(f)}.stl", transform=ax.transAxes, ha="center", va="top", fontsize=11, color="#444")
    fig.savefig(os.path.join(HERE, out), dpi=75)
    print(f"{out}: {len(parts)} different parts, {sum(p[2] for p in parts)} prints, {grams:.0f} g if printed solid")


def cut():
    fig, ax = plt.subplots(figsize=(17, 13))
    y = 0.0

    def title(t, n, note, yy):
        ax.text(-1, yy, f"{t}   x {n}", ha="right", va="center", fontsize=14, weight="bold")
        ax.text(-1, yy - .55, note, ha="right", va="top", fontsize=10, color="#444")

    def dim(a, b, yy, t):
        ax.annotate("", (a, yy), (b, yy), arrowprops=dict(arrowstyle="<->", color="#1f4e9a"))
        ax.text((a + b) / 2, yy, t, ha="center", va="center", fontsize=10.5, color="#1f4e9a", bbox=dict(fc="white", ec="none", pad=1))
    # belly pan
    y -= belly_pan.PAN_D
    ax.add_patch(plt.Polygon([(a, y + b) for a, b in belly_pan.ring()], fc="#dcebf5", ec="#222"))
    for hx, hy, d, _ in belly_pan.HOLES:
        ax.add_patch(Circle((hx, y + hy), d / 2, fc="white", ec="#222", lw=.7))
    for hx, hy, L, w, _ in belly_pan.SLOTS:
        ax.add_patch(Rectangle((hx - L / 2, y + hy - w / 2), L, w, fc="white", ec="#222", lw=.7))
    title("Belly pan", 1, "1/4 in polycarbonate\nready to cut", y + 6)
    dim(0, 35, y - .9, "35 in")
    ax.annotate("", (36, y), (36, y + 11), arrowprops=dict(arrowstyle="<->", color="#1f4e9a"))
    ax.text(36.3, y + 5.5, "11 in", va="center", fontsize=10.5, color="#1f4e9a")
    # leg plate, lying along the page
    py = y + 6.5
    ax.add_patch(FancyBboxPatch((40.5 + .2, py - 1.5 + .2), leg_plate.L - .4, 2.6, boxstyle="round,pad=0.2", fc="#d5dae1", ec="#222"))
    cx = 40.5 + leg_plate.L / 2
    for a, b in leg_plate.leg_holes():
        ax.add_patch(Circle((cx + b, py + a), leg_plate.LEG_HEAD / 2, fc="none", ec="#8e44ad"))
        ax.add_patch(Circle((cx + b, py + a), leg_plate.LEG_CLEAR / 2, fc="white", ec="#222"))
    for s in (-1, 1):
        ax.add_patch(Rectangle((cx + s * leg_plate.SLOT_Y - .375, py - .1), .75, .2, fc="white", ec="#222"))
    ax.text(cx, py + 2.2, "Leg plate   x 2", ha="center", fontsize=14, weight="bold")
    ax.text(cx, py - 2.0, f"1/4 in aluminium, about 3 x {leg_plate.L:.1f} in\nDON'T CUT YET: measure the leg", ha="center", va="top", fontsize=10.5, color="#c0392b")
    y -= 3.2
    # rails
    for n, L, k, note in (("Cross brace", wd.BRACE_LEN, 1, "41-1/2 in"), ("Back rail", wd.BACK_LEN, 1, "36-1/2 in"), ("Side rail", wd.SIDE_LEN, 2, "23 in")):
        ax.add_patch(Rectangle((0, y - 1), L, 2, fc=G, ec="#222"))
        title(n, k, "2 x 1 in tube, seen from the side", y + .3)
        dim(0, L, y, note)
        y -= 3.1
    y -= .3
    # bumper bars
    ux = (belly_pan.UNIT_X[1] - belly_pan.UNIT_X[0]) / 2
    side = (wd.SIDE_UNITS[1] - wd.SIDE_UNITS[0]) / 2
    ts = (wd.UNITS_SIDE[1] - wd.UNITS_SIDE[0]) / 2
    w = bu.BAR_W / IN
    for n, L, h, k in (("Bumper bar, top front / back", wd.TOP_FB, wd.UNITS_FB, 2), ("Bumper bar, back rail", wd.BAR_BACK, ux, 1), ("Bumper bar, top left / right", wd.TOP_SIDE, ts, 2),
                       ("Bumper bar, side rails", wd.BAR_SIDE, side, 2)):
        ax.add_patch(Rectangle((0, y - w / 2), L, w, fc="#c9d3de", ec="#222"))
        for s in (-1, 1):
            ax.add_patch(Circle((L / 2 + s * h, y - w / 2 + bu.BAR_HOLE_IN / IN), 3 / 16, fc="white", ec="#222"))
        title(n, k, "1-1/4 x 1/8 in aluminium flat bar", y + .3)
        dim(0, L, y + w / 2 + .5, f"{L:g} in")
        dim(L / 2 - h, L / 2 + h, y - w / 2 - .5, f"holes 3/8 in, {2 * h:.2f} in apart, 1/2 in from the back edge")
        y -= 3.5
    ax.set_xlim(-16.5, 47), ax.set_ylim(y + 1, 1.5), ax.set_aspect("equal"), ax.axis("off")
    ax.set_title("Parts to cut (inches, all to the same scale)", fontsize=19)
    fig.savefig(os.path.join(HERE, "parts_cut.png"), dpi=80, bbox_inches="tight")


if __name__ == "__main__":
    sheet(FRAME, 4, 4, "Parts to print, 1 of 2: frame and belly pan", "parts_print_1.png")
    sheet(TOP, 4, 2, "Parts to print, 2 of 2: bumpers, desk top, charging, camera", "parts_print_2.png")
    cut()
