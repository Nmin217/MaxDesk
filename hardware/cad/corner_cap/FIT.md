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

## LiDAR tower (front-left and back-right corners)

A separate part (`lidar_tower.stl`) that sits on the cap and holds an RPLIDAR C1 in a snug pocket, no screws.
Its column stands at the corner beside the NEO (1.6 mm outside the motor's 3 mm keep-out); the LiDAR sits 24 mm
above the motor top (air gap: the motor gets hot), its scan 230 mm off the floor, where the desk software expects it.
Picture: `lidar_tower.png`.

1. Print it **upright** (foot on the bed) with **supports from the build plate only** (under the LiDAR seat).
   PETG, 4 walls, 30 % infill. 48 cm3.
2. Cut two 6 mm pieces of 1.75 mm filament: the pins. Push them into the two small holes on the cap's top.
3. Set the tower on the cap: the pins go into the holes under its foot.
4. The corner screw goes down through the tower (a long screwdriver through the hole in the pocket floor) and the
   cap into the module. It must be about **14 mm (9/16 in) longer than the module's own** screw: 1/2 in longer, or
   5/8 in if that doesn't bottom out. Snug, not tight.
5. Drop the LiDAR in, its **0 degree mark facing the desk's front**, cable out through one of the four notches.
   Loose? One layer of electrical tape round its base. Tight? File the pocket.
6. Then `node tools/lidar_check.js` on the Pi, and set its position in `~/.maxdesk/desk.json`.

Measure, then change in `corner_cap.py` and rebuild: `WINDOW_H` (table to the middle of the C1's window: 29.8 mm,
measured: the middle of the round top part) and `MOTOR_TOP` (48 mm, from "a little under 2 in"). Rebuild needs `pip install cadquery`.
