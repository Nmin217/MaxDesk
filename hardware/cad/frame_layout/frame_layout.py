#!/usr/bin/env python3
"""Dimensioned drawings of the desk frame (2026-12-18): a top view and a 3D view, for checking the sizes before cutting.

Frame 43-1/2 x 30 in under the 48 x 30 in desk top; the side rails run under the desk's two leg columns
(42-3/8 in apart centre to centre, owner's measurement). Module sizes from REV's drawing REV-21-3005-DR.
    python3 frame_layout.py      -> frame_top.png, frame_3d.png
"""
import os

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402
from matplotlib.patches import Circle, Rectangle  # noqa: E402
from mpl_toolkits.mplot3d.art3d import Poly3DCollection  # noqa: E402

# ---- inches; x across the desk (left to right, seen from the front), y from the BACK edge (0) to the FRONT (30) ----
TOP_W, TOP_D = 48.0, 30.0
LEG_CC = 42.375                  # leg columns centre to centre (measured)
COL = 2.0                        # leg column width (owner, 18 Dec)
RAIL = 1.0                       # 2 x 1 tube: 1 in wide seen from above, 2 in tall
FRAME_W = 43.5                   # so the tube's 1/2 in holes meet the modules' at both ends; the columns stand 1/16 in inside the rails' middle
FRAME_D = 30.0
MOD = 3.96                       # MAXSwerve body (REV drawing)
RAIL_AT, TAB_END = 3.5, 5.24     # the tube starts this far in from the frame's corner; the module's tabs over and under it end here
SPARK_Y = 7.0                    # SPARK holder's middle, in from the frame's edge
WHEEL_IN = 1.75                  # wheel centre in from the module's outer faces
BRACE_Y = 10.0                   # cross brace's back face, from the back edge
PAN_W, PAN_D = 35.0, 11.0
HOLDER = (94 / 25.4, 62 / 25.4)     # SPARK holder (a saddle over the rail, one SPARK each side) footprint: across the rail x along it
COL_Y = 12.0                     # leg column centre from the back edge: NOT MEASURED, drawn as a guess
TOP_X0 = (FRAME_W - TOP_W) / 2   # the top overhangs equally each side

BACK_RAIL = FRAME_W - 2 * RAIL_AT
SIDE_RAIL = FRAME_D - 2 * RAIL_AT
BRACE = FRAME_W - 2 * RAIL


def frac(v):
    """Inches to the nearest 1/16 as a carpenter writes it."""
    n = round(v * 16)
    whole, rest = divmod(n, 16)
    if rest == 0:
        return f"{whole} in"
    from math import gcd
    g = gcd(rest, 16)
    return f"{whole}-{rest // g}/{16 // g} in" if whole else f"{rest // g}/{16 // g} in"


def dim(ax, x0, y0, x1, y1, text, off=0.0, color="#1f4e9a", fs=9, horiz=True, tx=None, ty=None):
    ax.annotate("", (x0, y0), (x1, y1), arrowprops=dict(arrowstyle="<->", color=color, lw=1))
    mx, my = (x0 + x1) / 2, (y0 + y1) / 2
    ax.text(tx if tx is not None else mx, ty if ty is not None else my + off, text, color=color, fontsize=fs,
            ha="center", va="center", rotation=0 if horiz else 90,
            bbox=dict(facecolor="white", edgecolor="none", pad=1, alpha=0.9))


def top_view(path):
    fig, ax = plt.subplots(figsize=(15, 11))
    # desk top outline
    ax.add_patch(Rectangle((TOP_X0, 0), TOP_W, TOP_D, fill=False, ls="--", ec="#888", lw=1.2))
    ax.text(TOP_X0 + 0.4, TOP_D - 0.6, "desk top 48 x 30 in (dashed)", color="#666", fontsize=9, va="top")
    # belly pan
    ax.add_patch(Rectangle(((FRAME_W - PAN_W) / 2, 0), PAN_W, PAN_D, fc="#dfe7ef", ec="#9fb3c8"))
    ax.text(FRAME_W / 2, 5.6, f"belly pan ~{PAN_W:.0f} x {PAN_D:.0f} in (under the rails)", ha="center",
            color="#56708c", fontsize=9)
    # modules + wheels
    for mx in (0, FRAME_W - MOD):
        for my in (0, FRAME_D - MOD):
            ax.add_patch(Rectangle((mx, my), MOD, MOD, fc="#f6c344", ec="#9a7400"))
            cx = WHEEL_IN if mx == 0 else FRAME_W - WHEEL_IN
            cy = WHEEL_IN if my == 0 else FRAME_D - WHEEL_IN
            ax.add_patch(Circle((cx, cy), 0.35, fc="#333"))
    ax.text(MOD / 2, FRAME_D - MOD / 2, "MAXSwerve\n3.96 in sq", ha="center", va="center", fontsize=8)
    # rails
    rail_c = "#8a94a3"
    ax.add_patch(Rectangle((RAIL_AT, 0), BACK_RAIL, RAIL, fc=rail_c, ec="#444"))
    for x in (0, FRAME_W - RAIL):
        ax.add_patch(Rectangle((x, RAIL_AT), RAIL, SIDE_RAIL, fc=rail_c, ec="#444"))
    ax.add_patch(Rectangle((RAIL, BRACE_Y), BRACE, RAIL, fc=rail_c, ec="#444"))
    long = TAB_END - RAIL_AT                     # the modules' tabs, over and under the tube, 3 bolts each
    for x in (RAIL_AT, FRAME_W - TAB_END):
        ax.add_patch(Rectangle((x, 0), long, RAIL, fc="#f6c344", ec="#9a7400"))
    for x in (0, FRAME_W - RAIL):
        for y in (RAIL_AT, FRAME_D - TAB_END):
            ax.add_patch(Rectangle((x, y), RAIL, long, fc="#f6c344", ec="#9a7400"))
    for h in (4.0, 4.5, 5.0):
        for q in [(x, 0.5) for x in (h, FRAME_W - h)] + [(x, y) for x in (0.5, FRAME_W - 0.5) for y in (h, FRAME_D - h)]:
            ax.add_patch(Circle(q, 0.1, fc="#333"))
    # leg columns (on the side rails)
    for cx in ((FRAME_W - LEG_CC) / 2, (FRAME_W + LEG_CC) / 2):
        ax.add_patch(Rectangle((cx - COL / 2, COL_Y - COL / 2), COL, COL, fc="#c0392b", ec="#7b241c", alpha=0.85))
    ax.text(FRAME_W - RAIL / 2 - 1.3, COL_Y, "desk leg\ncolumn\n2 in", ha="right", va="center", fontsize=8,
            color="#7b241c")
    # SPARK holders beside each module, on the side rails
    hw, hl = HOLDER
    for cx in (RAIL / 2, FRAME_W - RAIL / 2):
        for y0 in (SPARK_Y - hl / 2, FRAME_D - SPARK_Y - hl / 2):
            ax.add_patch(Rectangle((cx - hw / 2, y0), hw, hl, fc="#f28c28", ec="#7a3d00", alpha=0.85))
    ax.text(RAIL / 2 + hw / 2 + 0.2, SPARK_Y, "SPARK holder\n(2 SPARKs)", fontsize=7.5, va="center",
            color="#7a3d00")

    # ---- dimensions ----
    dim(ax, 0, -2.0, FRAME_W, -2.0, f"frame width {frac(FRAME_W)}")
    dim(ax, TOP_X0, -3.6, TOP_X0 + TOP_W, -3.6, "desk top 48 in")
    dim(ax, TOP_X0, -1.0, 0, -1.0, frac(-TOP_X0), fs=8, ty=-0.5)
    dim(ax, RAIL_AT, 1.9, RAIL_AT + BACK_RAIL, 1.9, f"back rail {frac(BACK_RAIL)}")
    dim(ax, 4.6, RAIL_AT, 4.6, RAIL_AT + SIDE_RAIL, f"side rail {frac(SIDE_RAIL)}", horiz=False, tx=5.15)
    dim(ax, RAIL, BRACE_Y + 1.9, RAIL + BRACE, BRACE_Y + 1.9, f"cross brace {frac(BRACE)} (tube plugs in the ends)")
    dim(ax, (FRAME_W - LEG_CC) / 2, 17.5, (FRAME_W + LEG_CC) / 2, 17.5, f"leg columns {frac(LEG_CC)} centre to centre (measured)",
        color="#a93226")
    dim(ax, FRAME_W + 1.2, 0, FRAME_W + 1.2, FRAME_D, "frame depth 30 in", horiz=False, tx=FRAME_W + 1.75)
    wx0, wx1 = WHEEL_IN, FRAME_W - WHEEL_IN
    dim(ax, wx0, FRAME_D + 1.3, wx1, FRAME_D + 1.3, f"wheels {frac(wx1 - wx0)} centre to centre")
    dim(ax, FRAME_W - 5.6, WHEEL_IN, FRAME_W - 5.6, FRAME_D - WHEEL_IN, f"wheels {frac(FRAME_D - 2 * WHEEL_IN)}",
        horiz=False, tx=FRAME_W - 6.15)
    dim(ax, 7.6, 0, 7.6, BRACE_Y, f"{frac(BRACE_Y)}", horiz=False, tx=8.1, fs=8)
    ax.text(FRAME_W + 1.0, COL_Y, f"column {COL_Y:.0f} in from the back:\na GUESS, not measured", fontsize=7.5,
            color="#a93226", va="center")

    ax.text(FRAME_W / 2, -5.3, "BACK of the desk (y = 0)", ha="center", fontsize=10, weight="bold")
    ax.text(FRAME_W / 2, FRAME_D + 2.7, "FRONT (you stand here; no front rail)", ha="center", fontsize=10,
            weight="bold")
    ax.set_xlim(TOP_X0 - 1.5, FRAME_W + 8.5)
    ax.set_ylim(-6.2, FRAME_D + 3.6)
    ax.set_aspect("equal")
    ax.axis("off")
    ax.set_title("MaxDesk frame, top view (inches). Grey = 2 x 1 tube, yellow = swerve modules, red = desk legs, "
                 "orange = SPARK holders", fontsize=11)
    fig.tight_layout()
    fig.savefig(path, dpi=110)


def box(x0, y0, z0, dx, dy, dz):
    x1, y1, z1 = x0 + dx, y0 + dy, z0 + dz
    v = [(x0, y0, z0), (x1, y0, z0), (x1, y1, z0), (x0, y1, z0), (x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1)]
    f = [(0, 1, 2, 3), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]
    return [[v[i] for i in face] for face in f]


def view_3d(path):
    fig = plt.figure(figsize=(14, 9))
    ax = fig.add_subplot(projection="3d")
    rz = 2.75                                   # rails: bottom plate height off the floor (REV: 2.75 in)

    def add(faces, c, a=1.0, ec="#333"):
        ax.add_collection3d(Poly3DCollection(faces, facecolor=c, edgecolor=ec, linewidths=0.4, alpha=a))
    for mx in (0, FRAME_W - MOD):
        for my in (0, FRAME_D - MOD):
            add(box(mx, my, rz - 0.3, MOD, MOD, 2.6), "#f6c344")
            add(box(mx + MOD / 2 - 0.6, my + MOD / 2 - 0.6, rz + 2.3, 1.2, 1.2, 1.7), "#555")   # NEO
            cx = WHEEL_IN if mx == 0 else FRAME_W - WHEEL_IN
            cy = WHEEL_IN if my == 0 else FRAME_D - WHEEL_IN
            add(box(cx - 0.5, cy - 1.5, 0, 1.0, 3.0, 2.6), "#222")                          # wheel (3 in)
    add(box(RAIL_AT, 0, rz, BACK_RAIL, RAIL, 2.0), "#8a94a3")
    for x in (0, FRAME_W - RAIL):
        add(box(x, RAIL_AT, rz, RAIL, SIDE_RAIL, 2.0), "#8a94a3")
    add(box(RAIL, BRACE_Y, rz, BRACE, RAIL, 2.0), "#8a94a3")
    add(box((FRAME_W - PAN_W) / 2, 0, rz - 0.25, PAN_W, PAN_D, 0.25), "#b9c9d9", a=0.8)
    hw, hl = HOLDER
    for cx in (RAIL / 2, FRAME_W - RAIL / 2):
        for y0 in (SPARK_Y - hl / 2, FRAME_D - SPARK_Y - hl / 2):
            add(box(cx - hw / 2, y0, rz + 2.0, hw, hl, 0.63), "#f28c28")
            add(box(cx - hw / 2 + 0.12, y0 - 0.16, rz + 2.24, hw - 0.24, 2.76, 1.0), "#333a44", a=0.9)
        add(box(cx - COL / 2, COL_Y - COL / 2, rz + 2.0, COL, COL, 14.0), "#c0392b", a=0.9)  # leg column (cut off)
    add(box(TOP_X0, 0, rz + 16.0, TOP_W, TOP_D, 1.0), "#d9c7a7", a=0.35, ec="#8a7650")          # the top, faint
    lab = dict(fontsize=9, color="#1f4e9a")
    ax.text(FRAME_W / 2, -2, rz + 2, f"back rail {frac(BACK_RAIL)}", **lab, ha="center")
    ax.text(-3, FRAME_D / 2, rz + 2, f"side rail {frac(SIDE_RAIL)}", **lab, ha="right")
    ax.text(FRAME_W / 2, BRACE_Y + 1.5, rz + 2.4, f"cross brace {frac(BRACE)}", **lab, ha="center")
    ax.text(FRAME_W / 2, FRAME_D + 3, rz, f"frame {frac(FRAME_W)} x 30 in", **lab, ha="center")
    ax.text(FRAME_W / 2, TOP_D / 2, rz + 18.5, "desk top 48 x 30 in (raised here to show the frame)", fontsize=9,
            ha="center", color="#6b5a3a")
    ax.text(FRAME_W - 0.5, COL_Y, rz + 16.5, f"leg columns {frac(LEG_CC)} c-c", fontsize=9, color="#a93226")
    ax.set_xlim(-5, 50)
    ax.set_ylim(-10, 40)
    ax.set_zlim(0, 30)
    ax.set_box_aspect((55, 50, 30))
    ax.view_init(24, -62)
    ax.set_axis_off()
    ax.set_title("MaxDesk frame in 3D (inches): rails 2 in tall, modules at the corners, SPARK holders, legs bolted "
                 "onto the side rails", fontsize=11)
    fig.tight_layout()
    fig.savefig(path, dpi=110)


if __name__ == "__main__":
    here = os.path.dirname(os.path.abspath(__file__))
    print(f"frame {FRAME_W:.3f} x {FRAME_D}, back rail {BACK_RAIL:.3f}, side rails {SIDE_RAIL:.3f}, "
          f"cross brace {BRACE:.3f}, top overhang {-TOP_X0:.4f}")
    top_view(os.path.join(here, "frame_top.png"))
    view_3d(os.path.join(here, "frame_3d.png"))
    print("wrote frame_top.png, frame_3d.png")
