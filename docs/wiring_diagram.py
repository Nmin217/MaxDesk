"""Draws wiring_diagram.png for WIRING.md.  Run: py -3.13 docs/wiring_diagram.py"""
import os
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
from matplotlib.patches import FancyBboxPatch

RED, SIG, CAN, USB = "#c0392b", "#7d3c98", "#b7950b", "#2471a3"
fig, ax = plt.subplots(figsize=(16, 9.4))


def box(x, y, w, h, t, c="#eef1f5"):
    ax.add_patch(FancyBboxPatch((x, y), w, h, boxstyle="round,pad=0.02,rounding_size=0.12", fc=c, ec="#333", lw=1.3))
    ax.text(x + w / 2, y + h / 2, t, ha="center", va="center", fontsize=11)


def wire(pts, c, lw=2, arrow=True):
    xs, ys = zip(*pts)
    ax.plot(xs, ys, color=c, lw=lw, solid_capstyle="round", zorder=0)
    if arrow:
        ax.annotate("", pts[-1], pts[-2], arrowprops=dict(arrowstyle="-|>", color=c, lw=lw, mutation_scale=16))


def note(x, y, t, c="#333", ha="center"):
    ax.text(x, y, t, fontsize=9.5, color=c, ha=ha, va="center")


# heavy path
box(0.3, 7.4, 2.0, 1.1, "Battery\n12 V, 18 Ah", "#cfd8e3")
box(3.6, 7.4, 2.0, 1.1, "Main breaker\n120 A", "#f5d9a8")
box(7.6, 7.4, 2.2, 1.1, "Contactor\n(E-stop opens it)", "#f1c0ba")
box(11.6, 7.4, 1.8, 1.1, "PDH", "#cfd8e3")
box(14.6, 7.4, 2.0, 1.1, "8 SPARK MAX\n+ motors", "#cfd8e3")
for a, b in ((2.3, 3.6), (5.6, 7.6), (9.8, 11.6)):
    wire([(a, 7.95), (b, 7.95)], RED, 5)
wire([(13.4, 7.95), (14.6, 7.95)], RED, 3)
note(14.0, 8.35, "12 AWG\n40 A each", RED)
note(8.7, 8.85, "thick red = 4 AWG cable", RED)
ax.text(2.95, 7.95, "SB120\nplug", fontsize=8.5, ha="center", va="center", color="white", bbox=dict(boxstyle="round", fc="#333", ec="none"))
# charging
box(0.3, 9.5, 2.0, 0.9, "Charging plug\n(back of frame)", "#d5efd9")
wire([(1.3, 9.5), (1.3, 8.5)], RED)
note(1.45, 9.0, "fuse 10 A, to the breaker's battery side", RED, "left")
box(3.6, 9.5, 2.6, 0.9, "5 A charger\n(stays at the wall)", "#d5efd9")
wire([(3.6, 9.95), (2.3, 9.95)], RED)
# feeds before the contactor
wire([(6.6, 7.95), (6.6, 3.05)], RED, arrow=False)
ax.plot([6.6], [7.95], "o", color=RED, ms=8)
note(6.45, 6.75, "18 AWG from the\nbreaker's output stud,\na 10 A fuse in each", RED, "right")
box(8.0, 5.75, 2.4, 0.8, "E-stop button\ncontact 1", "#f1c0ba")
wire([(6.6, 6.15), (8.0, 6.15)], RED)
wire([(10.4, 6.15), (11.0, 6.15), (11.0, 6.8), (9.2, 6.8), (9.2, 7.4)], RED)
note(11.15, 6.45, "contactor coil\n(diode across it, stripe to +)", RED, "left")
box(8.0, 4.1, 2.4, 0.8, "Pi power module\n12 V to 5 V", "#cfe2f3")
wire([(6.6, 4.5), (8.0, 4.5)], RED)
box(8.0, 2.65, 2.4, 0.8, "USB hub (12 V)", "#cfe9e4")
wire([(6.6, 3.05), (8.0, 3.05)], RED)
for y in (6.15, 4.5, 3.05):
    ax.text(7.25, y, "10 A", fontsize=8.5, ha="center", va="center", color="white", bbox=dict(boxstyle="round", fc=RED, ec="none"))
box(12.0, 3.75, 2.2, 1.5, "Raspberry Pi 5\n+ CAN HAT", "#cdebc9")
wire([(10.4, 4.5), (12.0, 4.5)], RED)
note(11.2, 4.85, "USB-C\n5 A cable", RED)
wire([(10.4, 3.05), (12.6, 3.05), (12.6, 3.75)], USB)
note(11.5, 2.83, "USB 3", USB)
box(8.0, 1.3, 2.4, 0.8, "4 LiDARs", "#cfe9e4")
wire([(9.2, 2.1), (9.2, 2.65)], USB)
# safety
box(11.0, 1.3, 6.0, 0.9, "Safety switches: bumpers GPIO 5, 6, 12, 26\nE-stop contact 2: GPIO 27     charging plug: GPIO 4", "#e8daef")
wire([(13.5, 2.2), (13.5, 3.75)], SIG)
note(13.65, 2.9, "22 AWG, each chain back to a Pi GND pin", SIG, "left")
# CAN
wire([(14.2, 4.5), (15.6, 4.5), (15.6, 7.4)], CAN, 3)
note(15.45, 5.6, "CAN: yellow = H,\ngreen = L\n(order: see the page)", CAN, "right")
wire([(16.1, 7.4), (16.1, 6.95), (12.5, 6.95), (12.5, 7.4)], CAN, 3)
note(14.4, 7.13, "CAN, last stop = PDH", CAN)
# ground
box(0.0, 2.6, 5.9, 2.4, "Black wires (-)\n\nBattery -: SB120 plug, then the PDH's big -.\nPi module, hub, coil and charging -: into the - side\nof spare PDH channels.\nThe contactor and fuses are only in the RED side.\nNever use the aluminium frame as a wire.", "#e5e7e9")
ax.set_xlim(-0.1, 17.6), ax.set_ylim(1.0, 10.7), ax.axis("off")
ax.set_title("MaxDesk wiring: only the motors go through the E-stop contactor; the Pi and hub stay on", fontsize=14)
fig.savefig(os.path.join(os.path.dirname(os.path.abspath(__file__)), "wiring_diagram.png"), dpi=95, bbox_inches="tight")
