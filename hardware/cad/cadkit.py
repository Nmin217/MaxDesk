"""Shared by the newer CAD scripts: checks that print ok / PROBLEM, solid overlap, export, shaded pictures. Millimetres."""
import os

IN = 25.4


class Checks:
    def __init__(self):
        self.ok = True

    def say(self, good, text):
        self.ok &= bool(good)
        print(("ok      " if good else "PROBLEM ") + text)


def overlap(a, b):
    """Shared volume of two solids, mm3."""
    A, B = a.val().BoundingBox(), b.val().BoundingBox()
    if A.xmin > B.xmax or B.xmin > A.xmax or A.ymin > B.ymax or B.ymin > A.ymax or A.zmin > B.zmax or B.zmin > A.zmax:
        return 0.0
    r = a.intersect(b)
    return sum(s.Volume() for s in r.solids().vals())


def save(chk, here, name, part, bed=256):
    """Sets the part on the bed, checks it is one sound solid that fits the printer, writes .stl and .step."""
    import cadquery as cq
    bb = part.val().BoundingBox()
    part = part.translate((-(bb.xmin + bb.xmax) / 2, -(bb.ymin + bb.ymax) / 2, -bb.zmin))
    one = len(part.solids().vals()) == 1 and part.val().isValid()
    vol = sum(s.Volume() for s in part.solids().vals())
    chk.say(one and max(bb.xlen, bb.ylen) <= bed, f"{name}: {bb.xlen:.0f} x {bb.ylen:.0f} x {bb.zlen:.0f} mm, one solid, "
            f"at most {vol * 1.27e-3:.0f} g in PETG")
    cq.exporters.export(part, os.path.join(here, name + ".stl"), tolerance=0.05, angularTolerance=0.1)
    cq.exporters.export(part, os.path.join(here, name + ".step"))
    return vol * 1.27e-3


def shade(ax, items, elev, azim, zoom=1.3, light=(0.35, -0.6, 0.72)):
    """items: [(cadquery part, colour)] drawn as shaded triangles, in a box that fits them."""
    import matplotlib.colors as mc
    import numpy as np
    from mpl_toolkits.mplot3d.art3d import Poly3DCollection
    L = np.array(light)
    allt, col = [], []
    for p, c in items:
        for s in p.vals():
            v, t = s.tessellate(0.3, 0.3)
            v = np.array([q.toTuple() for q in v])
            t = v[np.array(t)]
            n = np.cross(t[:, 1] - t[:, 0], t[:, 2] - t[:, 0])
            n /= np.linalg.norm(n, axis=1)[:, None] + 1e-9
            sh = 0.5 + 0.5 * np.abs(n @ L)
            allt.append(t)
            col.append(np.clip(sh[:, None] * np.array(mc.to_rgb(c)), 0, 1))
    T = np.concatenate(allt)
    ax.add_collection3d(Poly3DCollection(T, facecolors=np.concatenate(col), edgecolors="none"))
    lo, hi = T.reshape(-1, 3).min(0), T.reshape(-1, 3).max(0)
    ax.set_xlim(lo[0], hi[0]), ax.set_ylim(lo[1], hi[1]), ax.set_zlim(lo[2], hi[2])
    ax.set_box_aspect(hi - lo, zoom=zoom)
    ax.view_init(elev, azim)
    ax.set_axis_off()
