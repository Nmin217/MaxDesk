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


def shade(ax, items, elev, azim, size=(1500, 1150), labels=(), zoom=1.12):
    """Draws items [(cadquery part, colour)] with real depth and outlined edges (VTK comes with cadquery), in place of
    the empty axes `ax`. Returns the new axes. labels: [(text, (x, y, z), (dx, dy))], the offset in parts of the picture."""
    import math

    import matplotlib.colors as mc
    import vtk
    from vtk.util.numpy_support import vtk_to_numpy
    ren = vtk.vtkRenderer()
    ren.SetBackground(1, 1, 1)
    for part, colour in items:
        for solid in part.vals():
            v, t = solid.tessellate(0.1, 0.2)
            pts, tri = vtk.vtkPoints(), vtk.vtkCellArray()
            for q in v:
                pts.InsertNextPoint(q.toTuple())
            for f in t:
                tri.InsertNextCell(3, f)
            pd = vtk.vtkPolyData()
            pd.SetPoints(pts), pd.SetPolys(tri)
            clean = vtk.vtkCleanPolyData()                       # join the faces' seams, or every seam would look like an edge
            clean.SetInputData(pd), clean.SetToleranceIsAbsolute(True), clean.SetAbsoluteTolerance(1e-3)
            normals = vtk.vtkPolyDataNormals()
            normals.SetInputConnection(clean.GetOutputPort())
            normals.SetFeatureAngle(30), normals.SplittingOn(), normals.ConsistencyOn()
            m = vtk.vtkPolyDataMapper()
            m.SetInputConnection(normals.GetOutputPort()), m.ScalarVisibilityOff()
            m.SetResolveCoincidentTopologyToPolygonOffset()      # keeps the outlines in front of their own faces
            a = vtk.vtkActor()
            a.SetMapper(m)
            a.GetProperty().SetColor(*mc.to_rgb(colour))
            a.GetProperty().SetAmbient(0.35), a.GetProperty().SetDiffuse(0.7)
            ren.AddActor(a)
            edge = vtk.vtkFeatureEdges()
            edge.SetInputConnection(clean.GetOutputPort())
            edge.SetFeatureAngle(30), edge.BoundaryEdgesOff(), edge.NonManifoldEdgesOff(), edge.ManifoldEdgesOff(), edge.FeatureEdgesOn()
            em = vtk.vtkPolyDataMapper()
            em.SetInputConnection(edge.GetOutputPort()), em.ScalarVisibilityOff()
            e = vtk.vtkActor()
            e.SetMapper(em)
            e.GetProperty().SetColor(0.08, 0.08, 0.1), e.GetProperty().SetLineWidth(1.6), e.GetProperty().LightingOff()
            ren.AddActor(e)
    win = vtk.vtkRenderWindow()
    win.SetOffScreenRendering(1), win.SetMultiSamples(8), win.SetSize(*size), win.AddRenderer(ren)
    kit = vtk.vtkLightKit()
    kit.AddLightsToRenderer(ren)
    el, az = math.radians(elev), math.radians(azim)
    b = ren.ComputeVisiblePropBounds()
    mid = [(b[i] + b[i + 1]) / 2 for i in (0, 2, 4)]
    cam = ren.GetActiveCamera()
    cam.SetFocalPoint(*mid)
    cam.SetPosition(mid[0] + math.cos(el) * math.cos(az), mid[1] + math.cos(el) * math.sin(az), mid[2] + math.sin(el))
    cam.SetViewUp(0, 0, 1), cam.SetViewAngle(18)
    ren.ResetCamera()
    cam.Zoom(zoom)
    ren.ResetCameraClippingRange()
    win.Render()
    grab = vtk.vtkWindowToImageFilter()
    grab.SetInput(win), grab.ReadFrontBufferOff(), grab.Update()
    im = grab.GetOutput()
    w, h, _ = im.GetDimensions()
    px = vtk_to_numpy(im.GetPointData().GetScalars()).reshape(h, w, -1)[::-1]
    fig, pos = ax.figure, ax.get_position()
    ax.remove()
    ax = fig.add_axes(pos)
    ax.imshow(px, interpolation="lanczos")
    ax.set_axis_off()
    for text, p, (dx, dy) in labels:
        ren.SetWorldPoint(*p, 1.0)
        ren.WorldToDisplay()
        x, y, _ = ren.GetDisplayPoint()
        ax.annotate(text, (x, h - y), (x + dx * w, h - y - dy * h), fontsize=11, ha="center", va="center", annotation_clip=False,
                    bbox=dict(fc="white", ec="#555", boxstyle="round,pad=0.25"), arrowprops=dict(arrowstyle="-", color="#222", lw=1.1))
    win.Finalize()
    return ax
