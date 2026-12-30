# Leg plate: DRAFT, don't cut yet

![plate](leg_plate_DRAFT.png)

1/4 in aluminium, 2 pieces, between each desk leg and its side rail. The script refuses to write the CNC file until the leg is measured.

**Keep these two in aluminium, not polycarbonate** (asked 28 Dec): they carry the whole desk through four countersunk screws, whose cone heads split
plastic, and plastic under a tight bolt slowly creeps and comes loose. It is about 30 times less stiff, so the desk would wobble.
By hand: 3 x 1/4 in 6061 flat bar, two pieces, 11/32 in holes, a 90 degree countersink.

**Measure on the leg, with the foot off (inches or mm).** The owner's desk has caster feet: a flat bar under each leg with a
wheel at each end, not glides (photo 30 Dec). Check what holds the bar on before taking it off: the plan assumes four M8 screws.
**Check the size: it may be M6.** Humanscale's eFloat Go manual uses 8 x M6 x 14 for the two feet (4 mm or 5 mm hex key, not 6 mm); the older Float uses M8 x 30 button heads (5 mm key).
Measure the thread itself: about 6 mm or 8 mm across. M6 changes the holes, countersinks and screws in `leg_plate.py`.


1. The four M8 holes, centre to centre: left-right, and front-back.
2. The column, front to back.
3. The column's middle to the **back edge of the desk top** (12 in is a guess).
4. How deep the M8 threads go: at least 14 mm needed.
5. Desk's lowest height as it is now, and the floor to the BOTTOM OF THE LEG COLUMN (caster + bar), with the foot still on: on the frame the desk sits higher (the leg starts 5 in off the floor).

Put 1 and 2 in `leg_plate.py`, set `MEASURED = True`, run it: `leg_plate.dxf` appears. Put 3 in `whole_desk/whole_desk.py` (`COL_Y`), run that: it says what hits.

**Bolts per leg:** 4 x M8 x 20 **countersunk** (flat head, 5 mm hex), 2 x #10-32 x 2-3/4 in + nylocks. The slots are 1/16 in off centre: that side goes OUTWARDS.
**Top gusset:** at 12 in the plate lies right on top of the brace joint, where the top gusset was going to be. Leave that gusset off, or move it, once 3 is known.
