#!/usr/bin/env python3
"""Printed crush supports and tube plugs for the frame's 2 x 1 in tube with 1/16 in wall.

    pip install cadquery matplotlib
    python3 tube_inserts.py            # checks, then .stl / .step and the picture
    python3 tube_inserts.py --check

One long insert instead of many loose blocks: push it in flush with the tube's end and every hole in it lines up with the
tube's own holes (one every 1/2 in). The next insert butts against it, so that one lines up by itself too.

  end_insert      6   both ends of the back rail and of the side rails: swerve module, SPARK holder and bumper unit bolts
  brace_insert    2   side rails, goes in FIRST, from the BACK end: cross brace, gusset and leg plate bolts
  socket_insert   1   back rail, goes in first, from the sitter's RIGHT end: the charging socket's two bolts
  tube_plug       2   ends of the cross brace: two #10-32 nylocks slide in from the side, the tube then keeps them there
  test_block      1   print this first: does it slide into the tube, and does a bolt go through?

Print: PETG or ABS, lying on the wide side (exported that way), no supports, 4 walls, 40 %.
Millimetres; inches where it says so. x = along the tube from its end, y = across (1 in), z = up (2 in), 0 = the middle.
"""
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, ".."))
from cadkit import IN, Checks, overlap, save, shade  # noqa: E402

TUBE_W, TUBE_H, TUBE_T = 1.0 * IN, 2.0 * IN, IN / 16
GAP_W, GAP_H = 0.4, 0.2                      # play in total: across, and up-down (small: that is the way the bolts squeeze)
W, H = TUBE_W - 2 * TUBE_T - GAP_W, TUBE_H - 2 * TUBE_T - GAP_H
EDGE = 1.5                                   # room for the tube's inside corners
HOLE = 5.6                                   # #10, printed lying down
SPINE = 14.0
BUTT = 0.1

# inches from the tube's end
END_LEN = 6.25
END_HOLES = (0.5, 1.0, 1.5, 3.0, 3.5, 4.0, 5.5, 6.0)
END_BLOCKS = ((0.0, 1.75), (2.75, 4.25), (5.25, END_LEN))
BRACE_AT = 7.0                               # the cross brace's middle
BRACE_LEN = (END_LEN, 10.75)
BRACE_HOLES = (6.5, 7.5, 8.0, 8.5, 9.0, 9.5, 10.0, 10.5)
SOCKET_LEN = (END_LEN, 10.25)
SOCKET_HOLES = (8.0, 10.0)
SOCKET_BLOCKS = ((7.65, 8.35), (9.65, 10.25))
CROSS_Z = 0.5                                # the brace's two bolts, above and below the middle

PLUG_LEN = 2.25 * IN
PLUG_HOLES = (1.0, 1.5, 2.0)                 # up-down bolts through brace and plug (gussets)
NUT_AF, NUT_H, NUT_CORNER = 9.53, 6.1, 11.0  # #10-32 nylock
NUT_X, NUT_W, NUT_L = 5.2, 9.8, 6.5          # slot: how far in, across the flats, along the bolt
CROSS_BOLT = 1.5 * IN


def bar(x0, x1, h=H):
    import cadquery as cq
    return cq.Workplane("XY").box(x1 - x0, W, h, centered=(False, True, True)).translate((x0, 0, 0)).edges("|X").chamfer(EDGE)


def up_holes(p, places):
    import cadquery as cq
    return p.cut(cq.Workplane("XY", origin=(0, 0, -H)).pushPoints([(x * IN, 0) for x in places]).circle(HOLE / 2).extrude(2 * H))


def cross_holes(p, x):
    import cadquery as cq
    for s in (-1, 1):
        p = p.cut(cq.Workplane("XZ", origin=(x, W, s * CROSS_Z * IN)).circle(HOLE / 2).extrude(2 * W))
    return p


def end_insert():
    p = bar(0.3, END_LEN * IN, SPINE)
    for a, b in END_BLOCKS:
        p = p.union(bar(max(a * IN, 0.3), b * IN))
    return up_holes(p, END_HOLES)


def brace_insert():
    return cross_holes(up_holes(bar(BRACE_LEN[0] * IN + BUTT, BRACE_LEN[1] * IN), BRACE_HOLES), BRACE_AT * IN)


def socket_insert():
    p = bar(SOCKET_LEN[0] * IN + BUTT, SOCKET_LEN[1] * IN, SPINE)
    p = p.union(bar(SOCKET_LEN[0] * IN + BUTT, SOCKET_LEN[0] * IN + 8))
    for a, b in SOCKET_BLOCKS:
        p = p.union(bar(a * IN, b * IN))
    return up_holes(p, SOCKET_HOLES)


def tube_plug():
    import cadquery as cq
    p = up_holes(bar(0.3, PLUG_LEN), PLUG_HOLES)
    for s in (-1, 1):
        z = s * CROSS_Z * IN
        p = p.cut(cq.Workplane("YZ", origin=(0, 0, z)).circle(HOLE / 2).extrude(19))
        y0 = -NUT_CORNER / 2 - 0.2
        p = p.cut(cq.Workplane("XY").box(NUT_L, W, NUT_W, centered=(False, False, True)).translate((NUT_X, y0, z)))
    return p


def test_block():
    return up_holes(bar(0, 0.5 * IN), (0.25,))


def flat(p):
    """As printed: on its wide side. The plug's nut slots end up open at the top."""
    return p.rotate((0, 0, 0), (1, 0, 0), 90)


def tube(length, cross_at=(), end_cross=False):
    """The bought tube, `length` inches, drilled every 1/2 in up-down; cross_at: the two bolts through it sideways."""
    import cadquery as cq
    p = cq.Workplane("XY").box(length * IN, TUBE_W, TUBE_H, centered=(False, True, True))
    p = p.cut(cq.Workplane("XY").box(length * IN, TUBE_W - 2 * TUBE_T, TUBE_H - 2 * TUBE_T, centered=(False, True, True)))
    n = round(length * 2)
    p = p.cut(cq.Workplane("XY", origin=(0, 0, -TUBE_H)).pushPoints([(i * IN / 2, 0) for i in range(1, n)]).circle(0.201 * IN / 2).extrude(2 * TUBE_H))
    for x in cross_at:
        for s in (-1, 1):
            p = p.cut(cq.Workplane("XZ", origin=(x * IN, TUBE_W, s * CROSS_Z * IN)).circle(0.201 * IN / 2).extrude(2 * TUBE_W))
    return p


PARTS = (("end_insert", end_insert, 6), ("brace_insert", brace_insert, 2), ("socket_insert", socket_insert, 1), ("tube_plug", tube_plug, 2), ("test_block", test_block, 1))


def check(c):
    c.say(all(abs(h * 2 - round(h * 2)) < 1e-9 for h in END_HOLES + BRACE_HOLES + SOCKET_HOLES + PLUG_HOLES), "every up-down hole is on the tube's 1/2 in pattern")
    for n, holes, blocks in (("end insert", END_HOLES, END_BLOCKS), ("socket insert", SOCKET_HOLES, SOCKET_BLOCKS)):
        m = min(max(min(h - a, b - h) for a, b in blocks) for h in holes) * IN - HOLE / 2
        c.say(m > 3, f"{n}: at least {m:.1f} mm of plastic beside every hole, the full height of the tube")
    c.say(min(abs(BRACE_AT - h) for h in BRACE_HOLES) * IN - HOLE > 4, "brace insert: the sideways holes miss the up-down ones")
    area = 12.7 * (W - 2 * EDGE) - 3.1416 * HOLE ** 2 / 4
    c.say(2500 / area < 25, f"a #10 bolt at 2500 N presses {2500 / area:.0f} N/mm2 on a 1/2 in long piece (solid PETG takes about 45)")
    tip = CROSS_BOLT - TUBE_W - 1.2
    c.say(tip >= NUT_X + NUT_H, f"#10-32 x 1-1/2 in with a washer reaches {tip:.1f} mm into the plug, right through the nylock ({NUT_X + NUT_H:.1f})")
    c.say(tip < PLUG_HOLES[0] * IN - 2.6 and 19 < PLUG_HOLES[0] * IN - HOLE / 2, "that bolt ends before the plug's first up-down bolt")
    c.say(NUT_AF < NUT_W < NUT_CORNER - 0.8, "the nut slides into its slot and can't turn in it")
    c.say(W / 2 - NUT_CORNER / 2 - 0.2 > 4, "plastic left behind the nut slot")


def picture():
    import matplotlib
    matplotlib.use("Agg")
    import matplotlib.pyplot as plt
    from matplotlib.patches import Rectangle
    O, B, G, V = "#f0a060", "#7fb8e0", "#8fd0a5", "#c39bd3"
    fig = plt.figure(figsize=(19, 14))
    ax = fig.add_axes((0.01, 0.24, 0.98, 0.72))

    def row(y, L, title, ends, blocks, bolts, cross=()):
        """blocks: (from, to, colour, name); bolts: (place from the left end, what, how many holes it speaks for)"""
        ax.add_patch(Rectangle((0, y), L, 2, fc="#eceff3", ec="#333", lw=1.6))
        ax.text(0, y + 4.25, title, fontsize=14, weight="bold")
        ax.text(-0.2, y + 1, ends[0], ha="right", va="center", fontsize=10.5), ax.text(L + 0.2, y + 1, ends[1], ha="left", va="center", fontsize=10.5)
        for a, b, c, n in blocks:
            ax.add_patch(Rectangle((a, y + 0.07), b - a, 1.86, fc=c, ec="#444"))
        for holes, what in bolts:
            for h in holes:
                ax.plot((h, h), (y - 0.25, y + 2.25), color="#222", lw=2.2)
                ax.text(h, y - 0.38, f"{h:g}", rotation=90, ha="center", va="top", fontsize=9.5)
            ax.text(sum(holes) / len(holes), y + 2.4, what, ha="center", va="bottom", fontsize=9.5, color="#1f4e9a")
        for h in cross:
            for s in (-CROSS_Z, CROSS_Z):
                ax.plot(h, y + 1 + s, "o", ms=8, mfc="#222", mec="#222")
            ax.text(h, y - 0.38, f"{h:g}", rotation=90, ha="center", va="top", fontsize=9.5)

    def both(L, holes):
        return [round(L - h, 3) for h in holes][::-1]
    L = 23.0
    row(12, L, "Side rail, 23 in (make 2)", ("BACK\nof the desk", "FRONT"),
        [(0, END_LEN, O, ""), (END_LEN, BRACE_LEN[1], B, ""), (L - END_LEN, L, O, "")],
        [((0.5, 1, 1.5), "module"), ((3, 4), "SPARK"), ((5.5,), "bumper"), ((6.5,), "leg"), ((10.5,), "leg"),
         (both(L, (0.5, 1, 1.5)), "module"), (both(L, (3, 4)), "SPARK"), (both(L, (5.5,)), "bumper")], (BRACE_AT,))
    ax.text(BRACE_AT + 1.6, 12 + 2.4 + .55, "dots: cross brace, sideways", fontsize=9.5, color="#1f4e9a", ha="center")
    L = 36.5
    row(6, L, "Back rail, 36-1/2 in, seen from BEHIND the desk", ("sitter's\nRIGHT", "sitter's\nLEFT"),
        [(0, END_LEN, O, ""), (END_LEN, SOCKET_LEN[1], G, ""), (L - END_LEN, L, O, "")],
        [((0.5, 1, 1.5), "module"), ((3.5, 6), "bumper"), ((8, 10), "charging socket"), (both(L, (0.5, 1, 1.5)), "module"), (both(L, (3.5, 6)), "bumper")])
    L = 41.5
    row(0, L, "Cross brace, 41-1/2 in", ("", ""), [(0, 2.25, V, ""), (L - 2.25, L, V, "")],
        [((1.5, 2), "pins / gusset"), (both(L, (1.5, 2)), "pins / gusset")])
    for i, (n, c) in enumerate((("end_insert x 6", O), ("brace_insert x 2 (goes in first)", B), ("socket_insert x 1 (goes in first)", G), ("tube_plug x 2", V))):
        ax.add_patch(Rectangle((26, 15.4 - i * 0.95), 0.9, 0.6, fc=c, ec="#444"))
        ax.text(27.2, 15.7 - i * 0.95, n, va="center", fontsize=12)
    ax.text(26, 11.4, "Numbers: inches from the LEFT end of that tube", fontsize=11)
    ax.set_xlim(-3, 44.5), ax.set_ylim(-1.7, 17), ax.set_aspect("equal"), ax.axis("off")
    for i, (n, f, k) in enumerate(PARTS):
        a = fig.add_axes((0.01 + i * 0.197, 0.0, 0.19, 0.19), projection="3d")
        a = shade(a, [(flat(f()), (O, B, G, V, "#bbb")[i])], 38, -60, (700, 480), zoom=1.0)
        a.set_title(f"{n}.stl  x {k}", fontsize=12)
    fig.savefig(os.path.join(HERE, "tube_inserts.png"), dpi=80)


if __name__ == "__main__":
    c = Checks()
    check(c)
    t = tube(23.0, (BRACE_AT,))
    v = max(overlap(t, p) for p in (end_insert(), brace_insert(), socket_insert(), tube_plug()))
    c.say(v < 0.01, "all of them slide into the tube")
    c.say(overlap(end_insert(), brace_insert()) + overlap(end_insert(), socket_insert()) < 0.01, "they butt together without overlapping")
    if "--check" not in sys.argv:
        g = sum(k * save(c, HERE, n, flat(f())) for n, f, k in PARTS)
        print(f"        all {sum(k for _, _, k in PARTS)} prints: {g:.0f} g if solid")
        picture()
    sys.exit(0 if c.ok else 1)
