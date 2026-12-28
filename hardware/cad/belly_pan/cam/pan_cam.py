#!/usr/bin/env python3
"""G-code for the belly pan: Sienci AltMill 4x4, gSender (grblHAL). Reads ../belly_pan.dxf, so change the pan there first.

    pip install ezdxf numpy scipy matplotlib
    python3 pan_cam.py        # writes the .nc files, reads them back, checks them against the drawing, draws toolpaths.png

One bit for everything: 1/8 in single-flute (O-flute) UPCUT for plastic. No tool change (M6), no homing moves (G28/G53).
Zero: X0 Y0 = front-left corner of the SHEET, Z0 = its TOP surface. The pan starts MARGIN in from that corner.
"""
import math
import os
import re
import sys

import ezdxf
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
IN = 25.4
# ---- change these if your stock, bit or spindle differ (mm, mm/min) ----
SHEET = (36 * IN, 12 * IN)
THICK = 6.35                      # MEASURE the sheet. Up to 6.5 mm is fine as it is
THROUGH = 0.4                     # this far into the spoilboard
BIT = 3.175
RPM = 18000
FEED, FEED_ARC, FEED_Z = 1500, 500, 300        # straight cuts, the tiny circles in holes and slot ends, straight down
STEP_HOLE, STEP_SLOT, STEP_OUT = 0.8, 1.2, 1.6     # depth per lap
SAFE = 12.7
MARGIN = 0.5 * IN
RAMP = 100.0                      # the outline goes down along this much of its first edge
TAB_L, TAB_H = 8.0, 1.6           # bridges that hold the pan in the sheet
BOTTOM = -(THICK + THROUGH)
R = BIT / 2


# ---- shapes: holes (x, y, d), slots (x, y, length, width) along x, one rounded rectangle (w, d, corner) ----
def from_dxf(path):
    ms = ezdxf.readfile(path).modelspace()
    holes = [(c.dxf.center.x * IN, c.dxf.center.y * IN, 2 * c.dxf.radius * IN) for c in ms.query("CIRCLE")]
    slots, rect = [], None
    for p in ms.query("LWPOLYLINE"):
        pts = [(x * IN, y * IN, b) for x, y, b in p.get_points("xyb")]
        xs, ys = [q[0] for q in pts], [q[1] for q in pts]
        if p.dxf.layer == "OUTSIDE_CUT":
            rect = (max(xs), max(ys), min(q[0] for q in pts if q[1] == min(ys)))
        else:
            w = max(ys) - min(ys)
            slots.append(((min(xs) + max(xs)) / 2, (min(ys) + max(ys)) / 2, max(xs) - min(xs) + w, w))
    return holes, slots, rect


def near_first(items, at=(0, 0)):
    items, out = list(items), []
    while items:
        i = min(range(len(items)), key=lambda k: math.dist(at, items[k][:2]))
        out.append(items.pop(i))
        at = out[-1][:2]
    return out


class Gcode:
    def __init__(self, title):
        self.t = [f"({title})", "(Sienci AltMill, gSender / grblHAL. Millimetres.)", f"(Bit: 1/8 in single-flute upcut for plastic, {RPM} rpm)",
                  "(X0 Y0 = front-left corner of the sheet, Z0 = TOP of the sheet)", "G21", "G90", "G17", "G94",
                  f"G0 Z{SAFE:.3f}", f"M3 S{RPM}", "G4 P8"]
        self.f = None

    def _feed(self, f):
        if f == self.f:
            return ""
        self.f = f
        return f" F{f}"

    def over(self, x, y):
        self.t += [f"G0 Z{SAFE:.3f}", f"G0 X{x:.3f} Y{y:.3f}", "G0 Z1.000", f"G1 Z0.200{self._feed(FEED_Z)}"]

    def line(self, x=None, y=None, z=None, f=FEED):
        w = "".join(f" {k}{v:.3f}" for k, v in (("X", x), ("Y", y), ("Z", z)) if v is not None)
        self.t.append(f"G1{w}{self._feed(f)}")

    def arc(self, cw, x, y, i, j, z, f):
        self.t.append(f"G{2 if cw else 3} X{x:.3f} Y{y:.3f} Z{z:.3f} I{i:.3f} J{j:.3f}{self._feed(f)}")

    def save(self, name):
        self.t += [f"G0 Z{SAFE:.3f}", "M5", "G0 X0.000 Y0.000", "M30", ""]
        with open(os.path.join(HERE, name), "w", newline="\n") as fh:
            fh.write("\n".join(self.t))
        return name


def hole(g, x, y, d):
    r = d / 2 - R
    g.over(x + r, y)
    z = 0.2
    while z > BOTTOM:
        z = max(BOTTOM, z - STEP_HOLE)
        g.arc(False, x + r, y, -r, 0, z, FEED_ARC)      # one turn of a corkscrew, climb cutting
    g.arc(False, x + r, y, -r, 0, z, FEED_ARC)          # flat last turn
    g.line(x, y)                                        # off the wall before going up


def slot(g, x, y, length, w):
    a, r = (length - w) / 2, w / 2 - R
    g.over(x - a, y - r)
    straight, bend = 2 * a, math.pi * r
    z, last = 0.2, False
    while True:
        z1 = max(BOTTOM, z - STEP_SLOT)
        per = (z1 - z) / (2 * straight + 2 * bend)
        za = z + per * straight
        zb = za + per * bend
        zc = zb + per * straight
        g.line(x + a, y - r, za)
        g.arc(False, x + a, y + r, 0, r, zb, FEED_ARC)
        g.line(x - a, y + r, zc)
        g.arc(False, x - a, y - r, 0, -r, z1, FEED_ARC)
        if last:
            break
        last = z1 <= BOTTOM
        z = z1
    g.line(x - a, y)


def outline(g, w, d, c, tabs):
    """Clockwise round the outside (climb cutting), starting up the left side. tabs: {side: [places along it]}."""
    x0, y0, x1, y1 = MARGIN - R, MARGIN - R, MARGIN + w + R, MARGIN + d + R
    k = c + R
    top_of_tab = -THICK + TAB_H
    sides = [("left", (x0, y0 + k), (x0, y1 - k), (k, 0), (x0 + k, y1)), ("back", (x0 + k, y1), (x1 - k, y1), (0, -k), (x1, y1 - k)),
             ("right", (x1, y1 - k), (x1, y0 + k), (-k, 0), (x1 - k, y0)), ("front", (x1 - k, y0), (x0 + k, y0), (0, k), (x0, y0 + k))]

    def side(p, q, z, spots):
        n = math.dist(p, q)
        ux, uy = (q[0] - p[0]) / n, (q[1] - p[1]) / n

        def go(s, zz=None):
            g.line(p[0] + ux * s, p[1] + uy * s, zz)
        if z < top_of_tab:
            up, half = 2.0, (TAB_L + BIT) / 2
            for s in sorted(spots):
                go(s - half - up, z)
                go(s - half, top_of_tab)
                go(s + half, top_of_tab)
                go(s + half + up, z)
        go(n)
    g.over(*sides[0][1])
    z = 0.0
    g.line(z=0.0, f=FEED_Z)
    (_, p, q, _, _) = sides[0]
    ramp = min(RAMP, 0.6 * math.dist(p, q))
    while z > BOTTOM:
        z = max(BOTTOM, z - STEP_OUT)
        for i, (name, p, q, ij, e) in enumerate(sides):
            if i == 0:
                g.line(p[0], p[1] + ramp, z)
                p, spots = (p[0], p[1] + ramp), [s - ramp for s in tabs.get(name, [])]
            else:
                spots = tabs.get(name, [])
            side(p, q, z, spots)
            g.arc(True, *e, *ij, z, FEED)
    g.line(sides[0][1][0], sides[0][1][1] + ramp, z)    # the bit the last ramp left behind
    g.line(sides[0][1][0] - 0.5, None)


# ---- the checker: reads the finished file like the machine does, and knows nothing of the code above ----
def read_back(name):
    pos, mode, feed, on = [0.0, 0.0, SAFE + 20], 0, None, False
    pts, minutes, problems, first = [], 0.0, [], True
    allowed = re.compile(r"^(G0|G1|G2|G3|G4|G17|G21|G90|G94|M3|M5|M30)( [XYZIJFSP]-?\d+(\.\d+)?)*$")
    for n, raw in enumerate(open(os.path.join(HERE, name)), 1):
        s = re.sub(r"\(.*?\)", "", raw).strip()
        if not s:
            continue
        if not allowed.match(s):
            problems.append(f"line {n}: unexpected '{s}'")
        w = {k: float(v) for k, v in re.findall(r"([A-Z])(-?\d+\.?\d*)", s)}
        gm = s.split()[0]
        if gm == "M3":
            on = w["S"] > 0
        if gm == "M5":
            on = False
        if gm not in ("G0", "G1", "G2", "G3"):
            continue
        feed = w.get("F", feed)
        a = list(pos)
        b = [w.get(k, a[i]) for i, k in enumerate("XYZ")]
        if gm == "G0":
            if (a[0], a[1]) != (b[0], b[1]) and min(a[2], b[2]) < SAFE - 1e-6:
                problems.append(f"line {n}: fast sideways move at Z{a[2]}")
            if b[2] < 0.5:
                problems.append(f"line {n}: fast move down to Z{b[2]}")
            if first and b[2] < SAFE:
                problems.append("the first move is not up")
            first = False
            minutes += math.dist(a, b) / 8000
        else:
            if not feed or not on:
                problems.append(f"line {n}: cutting without feed or spindle")
            if gm == "G1":
                L = math.dist(a, b)
                t = np.linspace(0, 1, max(2, int(L / 0.1) + 1))[:, None]
                seg = np.array(a) + t * (np.array(b) - np.array(a))
            else:
                cx, cy = a[0] + w.get("I", 0), a[1] + w.get("J", 0)
                r0, r1 = math.hypot(a[0] - cx, a[1] - cy), math.hypot(b[0] - cx, b[1] - cy)
                if abs(r0 - r1) > 0.005:
                    problems.append(f"line {n}: arc ends don't match ({r0:.4f} / {r1:.4f}): grbl error 33")
                t0, t1 = math.atan2(a[1] - cy, a[0] - cx), math.atan2(b[1] - cy, b[0] - cx)
                sweep = (t1 - t0) % (2 * math.pi) if gm == "G3" else -((t0 - t1) % (2 * math.pi))
                if abs(sweep) < 1e-6:
                    sweep = 2 * math.pi * (1 if gm == "G3" else -1)
                L = math.hypot(sweep * r0, b[2] - a[2])
                t = np.linspace(0, 1, max(13, int(L / 0.1) + 1))
                seg = np.c_[cx + r0 * np.cos(t0 + sweep * t), cy + r0 * np.sin(t0 + sweep * t), a[2] + t * (b[2] - a[2])]
            minutes += L / feed
            pts.append(seg)
        pos = b
    return np.concatenate(pts), minutes, problems


def edge_points(holes, slots, rect, step=0.2):
    """Points along every edge of the finished part, on the sheet's coordinates, and which shape each belongs to."""
    out, who = [], []

    def add(i, p):
        out.append(np.array(p) + MARGIN)
        who.extend([i] * len(p))

    def rounded(x0, y0, x1, y1, r):
        p = []
        for (xa, ya), (xb, yb) in (((x0 + r, y0), (x1 - r, y0)), ((x1, y0 + r), (x1, y1 - r)), ((x1 - r, y1), (x0 + r, y1)), ((x0, y1 - r), (x0, y0 + r))):
            n = max(2, int(math.dist((xa, ya), (xb, yb)) / step))
            p += [(xa + (xb - xa) * i / n, ya + (yb - ya) * i / n) for i in range(n + 1)]
        for cx, cy, q in ((x1 - r, y0 + r, 270), (x1 - r, y1 - r, 0), (x0 + r, y1 - r, 90), (x0 + r, y0 + r, 180)):
            p += [(cx + r * math.cos(math.radians(q + a)), cy + r * math.sin(math.radians(q + a))) for a in np.linspace(0, 90, 24)]
        return p
    for i, (x, y, d) in enumerate(holes):
        add(i, [(x + d / 2 * math.cos(a), y + d / 2 * math.sin(a)) for a in np.linspace(0, 2 * math.pi, 72)])
    for i, (x, y, L, w) in enumerate(slots):
        add(1000 + i, rounded(x - L / 2, y - w / 2, x + L / 2, y + w / 2, w / 2 - 1e-9))
    add(9999, rounded(0, 0, rect[0], rect[1], rect[2]))
    return np.concatenate(out), np.array(who)


def verify(say, holes, slots, rect, inside, outer, sheet, tabs, label):
    from scipy.spatial import cKDTree
    edge, who = edge_points(holes, slots, rect)
    tree = cKDTree(edge)
    P = {}
    for name in dict.fromkeys((inside, outer)):
        pts, minutes, problems = read_back(name)
        P[name] = pts
        for p in problems[:5]:
            say(False, f"{name}: {p}")
        cut = pts[pts[:, 2] < 0]
        say(not problems, f"{name}: only simple commands, no fast move through material, about {minutes:.0f} min of cutting")
        say(cut[:, 0].min() - R >= 0 and cut[:, 1].min() - R >= 0 and cut[:, 0].max() + R <= sheet[0] and cut[:, 1].max() + R <= sheet[1],
            f"{name}: stays on the sheet: X {cut[:, 0].min() - R:.1f} to {cut[:, 0].max() + R:.1f}, Y {cut[:, 1].min() - R:.1f} to {cut[:, 1].max() + R:.1f} mm")
        say(abs(cut[:, 2].min() - BOTTOM) < 1e-6, f"{name}: deepest cut {-cut[:, 2].min():.2f} mm")
        gap = tree.query(cut[:, :2])[0].min()
        say(gap > R - 0.03, f"{name}: the bit never cuts more than {max(0, R - gap):.3f} mm into the part")
    pts = np.concatenate(list(P.values()))
    # every cutting point must be inside a hole / slot, or outside the pan
    c = pts[pts[:, 2] < 0][:, :2] - MARGIN
    q = np.abs(c - np.array(rect[:2]) / 2) - np.array(rect[:2]) / 2 + rect[2]        # distance to the rounded outline
    ok = np.hypot(*np.maximum(q, 0).T) + np.minimum(q.max(1), 0) > rect[2]
    for x, y, d in holes:
        ok |= np.hypot(c[:, 0] - x, c[:, 1] - y) < d / 2
    for x, y, L, w in slots:
        ok |= np.hypot(np.maximum(np.abs(c[:, 0] - x) - (L - w) / 2, 0), c[:, 1] - y) < w / 2
    say(ok.all(), f"{label}: every cut is in a hole, in a slot or outside the outline")
    deep = cKDTree(pts[pts[:, 2] <= BOTTOM + 1e-6][:, :2])
    dist = deep.query(edge)[0]
    done = dist < R + 0.03
    inner = who != 9999
    say(done[inner].all(), f"{label}: all {len(holes)} holes and {len(slots)} slots cut right through to their edge (largest miss {max(0, dist[inner].max() - R):.3f} mm)")
    left = (~done[~inner]).sum() * 0.2
    want = tabs * TAB_L
    say(0.8 * want < left < 2.2 * want, f"{label}: outline cut through except {tabs} tabs, about {left / tabs:.0f} mm each")
    return P


def picture(P, sheet):
    import matplotlib
    matplotlib.use("Agg")
    import matplotlib.pyplot as plt
    from matplotlib.patches import Rectangle
    fig, ax = plt.subplots(figsize=(17, 6.6))
    ax.add_patch(Rectangle((0, 0), *sheet, fc="#eef3f8", ec="#555"))
    for (name, pts), c in zip(P.items(), ("#1f4e9a", "#c0392b")):
        d = pts[pts[:, 2] < 0]
        ax.scatter(d[:, 0], d[:, 1], s=1.5, c=c, lw=0, label=name)
        if "outline" in name:
            t = d[np.abs(d[:, 2] - (-THICK + TAB_H)) < 1e-6]
            ax.scatter(t[:, 0], t[:, 1], s=26, c="#27ae60", lw=0, label="tabs")
    ax.plot(0, 0, "+", ms=22, mew=3, c="k")
    ax.text(6, -13, "X0 Y0: the sheet's front-left corner. Z0: top of the sheet", fontsize=11)
    ax.set_xlim(-12, sheet[0] + 12), ax.set_ylim(-22, sheet[1] + 8), ax.set_aspect("equal")
    ax.set_xlabel("mm"), ax.legend(markerscale=4, loc="upper right", ncol=3, bbox_to_anchor=(1, 1.1))
    ax.set_title("What the bit cuts, read back from the finished files", loc="left")
    fig.savefig(os.path.join(HERE, "toolpaths.png"), dpi=95, bbox_inches="tight")


def main():
    good = True

    def say(ok, text):
        nonlocal good
        good &= bool(ok)
        print(("ok      " if ok else "PROBLEM ") + text)
    holes, slots, rect = from_dxf(os.path.join(HERE, "..", "belly_pan.dxf"))
    say(rect[0] + 2 * MARGIN <= SHEET[0] + 0.01 and rect[1] + 2 * MARGIN <= SHEET[1] + 0.01, f"pan {rect[0] / IN:.0f} x {rect[1] / IN:.0f} in fits a {SHEET[0] / IN:.0f} x {SHEET[1] / IN:.0f} in sheet")

    def inside(g, hs, ss):
        for f in near_first([*hs, *ss]):
            (hole if len(f) == 3 else slot)(g, f[0] + MARGIN, f[1] + MARGIN, *f[2:])
    g = Gcode("MaxDesk belly pan, file 1 of 2: holes and slots")
    inside(g, holes, slots)
    a = g.save("1_pan_holes_slots.nc")
    g = Gcode("MaxDesk belly pan, file 2 of 2: outline with 8 tabs")
    W, D, C = rect
    outline(g, W, D, C, {"left": [D * 0.7], "right": [D * 0.5], "front": [W * 0.2, W * 0.5, W * 0.8], "back": [W * 0.2, W * 0.5, W * 0.8]})
    b = g.save("2_pan_outline.nc")
    P = verify(say, holes, slots, rect, a, b, SHEET, 8, "pan")
    picture(P, SHEET)
    # a small test piece with the same cuts
    th, ts, tr = [(12.7, 12.7, holes[0][2]), (38.1, 12.7, holes[0][2])], [(25.4, 25.4, *slots[0][2:])], (2 * IN, 1.5 * IN, C)
    g = Gcode("MaxDesk test piece, 2 x 1.5 in: run this on scrap first")
    inside(g, th, ts)
    outline(g, *tr, {"back": [tr[0] * 0.45], "front": [tr[0] * 0.45]})
    t = g.save("0_test_piece.nc")
    verify(say, th, ts, tr, t, t, (3 * IN, 2.5 * IN), 2, "test piece")
    return good


if __name__ == "__main__":
    sys.exit(0 if main() else 1)
