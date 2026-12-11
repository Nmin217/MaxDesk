# Fitting the MAXSwerve corner caps

Made from REV's own model of the 3 in MAXSwerve (REV-21-3005; the model itself isn't stored here, it's REV's).
Checked against it: nothing overlaps, the steering wheel stays at least 9.6 mm away at every angle, the skirt stops
59 mm above the floor.

1. Print ONE (PETG or ABS, as exported: top face down, no supports, 4 walls, 30 % infill).
2. Take out the module's corner screw (the one in the recess at the outer corner, 9.5 mm in from each face).
3. Set the cap on: its little boss drops into that recess and the skirt sits against both outer faces.
4. Screw it down with the same kind of screw, **3/8 in longer** (the cap raises the head 9 mm). Snug, not tight.
5. Steer the wheel all the way round by hand and roll it: nothing may touch. Then print the other three
   (the same part fits every corner).
6. Push the rubber U-channel edge trim onto the 3 mm lip (the trim isn't ordered yet: get one that fits a
   1/8 in / 3 mm edge).

Change anything: edit the numbers at the top of `corner_cap.py` and run `python3 corner_cap.py` (needs
`pip install cadquery`).
