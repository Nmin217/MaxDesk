# Leg plate: DRAFT, don't cut yet

![plate](leg_plate_DRAFT.png)

1/4 in aluminium, 2 pieces, between each desk leg and its side rail. The script refuses to write the CNC file until the leg is measured.

**Keep these two in aluminium, not polycarbonate** (asked 28 Dec): they carry the whole desk through four countersunk screws, whose cone heads split
plastic, and plastic under a tight bolt slowly creeps and comes loose. It is about 30 times less stiff, so the desk would wobble.
By hand: 3 x 1/4 in 6061 flat bar, two pieces, 11/32 in holes, a 90 degree countersink.

**Measured 31 Dec (owner):** wheel bar held by 4 recessed button heads per leg, 4 mm hex key, **M6 x 16** (owner: thread 5/8 in long; a photo with a tape reads ~14 mm, thread ~5.5 mm across;
Humanscale's eFloat Go manual has M6 x 14). Holes centre to centre **about 1-3/8 in across, 2-1/4 in front to back** (tape): print a plate and hold it to the leg before cutting metal.

**Try first:** `leg_plate_test_print.stl` (3 mm thick, flat on the bed, any filament). Hold it under the leg: all 4 holes must line up, the post inside the shallow frame.

**Still to measure:**

1. Bar 3/4 in thick, hole 1 in from its bottom (owner measured twice): 1/4 in (6 mm) of hole in the leg, so **M6 x 12** (5.6 mm in). Prove it with the bar off: screw an old bolt into the bare leg by hand, measure what sticks out. Tilted, the stick finds a pocket and goes to 1-1/4 in (owner), so there may be room for M6 x 16: how far the bolt head sits up in the bar + 5/8 in - 3/4 in = how far the old bolt goes into the leg.
2. The column is 3-1/8 in front to back (owner, 31 Dec): done.
3. Back of the column to the top's back edge: about 9-7/8 in (owner, not sure), so its middle is ~11-7/16 in from it. **Keep the leg 12 in from the FRAME's back edge anyway** (bolts in the rail's holes 6-1/2 and 10-1/2 in from its back end): further back the plate hits the side bumper unit's bolt. The top then sits ~9/16 in towards the sitter.
4. Leg spacing: 43-7/8 in outside, 39-7/8 inside, so 41-7/8 centre to centre (owner, 31 Dec): done.

Put 1, 2 and 4 in `leg_plate.py`, set `MEASURED = True`, run it: `leg_plate.dxf` appears. Put 3 in `whole_desk/whole_desk.py` (`COL_Y`), run that: it says what hits.

**Bolts per leg:** 4 x M6 x 12 **countersunk** (flat head, 4 mm hex; see 1 first), 2 x #10-32 x 2-3/4 in + nylocks. The slots are 5/16 in off centre: that side goes OUTWARDS.
**Top gusset:** at 12 in the plate lies right on top of the brace joint, where the top gusset was going to be. Leave that gusset off, or move it, once 3 is known.
