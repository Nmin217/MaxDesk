#!/usr/bin/env python3
"""whole_desk_3d.html: the whole desk to turn round in a web browser. One file, works offline.

    python3 make_viewer.py
"""
import base64
import json
import os

import matplotlib.colors as mc
import numpy as np
import vtk
from vtk.util.numpy_support import vtk_to_numpy

import whole_desk as wd

HERE = os.path.dirname(os.path.abspath(__file__))


def group(n):
    if n.startswith("bolt"):
        return "Bolts"
    for words, g in ((("Pi stack",), "Pi stack"), (("desk top",), "Desk top"), (("leg",), "Desk legs"), (("bumper",), "Bumpers"), (("SPARK",), "SPARK MAXes"),
                     (("LiDAR", "bracket", "camera"), "LiDARs and camera"), (("module", "motor", "wheel", "corner cap", "tabs"), "Wheels and motors"),
                     (("E-stop", "charging"), "E-stop and charging"), (("rail", "brace"), "Frame")):
        if any(w in n for w in words) and not n.startswith("Pi power module"):
            return g
    return "Belly pan parts"


def mesh(solid):
    pts, tri = vtk.vtkPoints(), vtk.vtkCellArray()
    k = 0
    for s in solid.vals():
        v, t = s.tessellate(0.15, 0.35)
        for q in v:
            pts.InsertNextPoint(q.toTuple())
        for f in t:
            tri.InsertNextCell(3, [k + i for i in f])
        k += len(v)
    pd = vtk.vtkPolyData()
    pd.SetPoints(pts), pd.SetPolys(tri)
    clean = vtk.vtkCleanPolyData()
    clean.SetInputData(pd), clean.SetToleranceIsAbsolute(True), clean.SetAbsoluteTolerance(1e-3)
    nm = vtk.vtkPolyDataNormals()
    nm.SetInputConnection(clean.GetOutputPort()), nm.SetFeatureAngle(30), nm.SplittingOn(), nm.ConsistencyOn(), nm.AutoOrientNormalsOn(), nm.Update()
    o = nm.GetOutput()
    ed = vtk.vtkFeatureEdges()
    ed.SetInputConnection(clean.GetOutputPort()), ed.SetFeatureAngle(30), ed.BoundaryEdgesOff(), ed.NonManifoldEdgesOff(), ed.ManifoldEdgesOff(), ed.FeatureEdgesOn(), ed.Update()
    e = ed.GetOutput()
    P = vtk_to_numpy(o.GetPoints().GetData())
    N = vtk_to_numpy(o.GetPointData().GetNormals())
    I = vtk_to_numpy(o.GetPolys().GetConnectivityArray())
    E = vtk_to_numpy(e.GetPoints().GetData())[vtk_to_numpy(e.GetLines().GetConnectivityArray())] if e.GetNumberOfLines() else np.zeros((0, 3))
    assert len(P) < 65536
    return P, N, I, E


def main():
    for f in (wd.frame, wd.pan, wd.legs, wd.bumpers, wd.bolts, wd.rest):
        f()
    assert len(wd.PARTS) < 255
    out = []
    enc = lambda a: base64.b64encode(np.ascontiguousarray(a).tobytes()).decode()  # noqa: E731
    for n, s, c in wd.PARTS:
        P, N, I, E = mesh(s)
        lo, hi = P.min(0), P.max(0)
        q = lambda a: np.round((a - lo) / np.maximum(hi - lo, 1e-6) * 65535).clip(0, 65535).astype("<u2")  # noqa: B023,E731
        out.append(dict(name=n, g=group(n), c=[round(v, 3) for v in mc.to_rgb(c)], lo=[round(float(v), 3) for v in lo], hi=[round(float(v), 3) for v in hi],
                        v=enc(q(P)), n=enc(np.round(N * 127).astype("i1")), i=enc(I.astype("<u2")), e=enc(q(E))))
    html = open(os.path.join(HERE, "viewer.html"), encoding="utf8").read().replace("/*DATA*/", json.dumps(out, separators=(",", ":")))
    p = os.path.join(HERE, "whole_desk_3d.html")
    with open(p, "w", encoding="utf8", newline="\n") as f:
        f.write(html)
    print(f"{len(out)} parts, {os.path.getsize(p) / 1e6:.1f} MB")
    for g in dict.fromkeys(x["g"] for x in out):
        print(f"  {g}: {', '.join(x['name'] for x in out if x['g'] == g)[:230]}")


if __name__ == "__main__":
    main()
