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
Picture: `lidar_tower.png`. At these two corners use **`corner_cap_lidar.stl`**: the same cap with a 1.5 mm deep
pocket in its top, the shape of the tower's foot. The foot sits in it, so the tower can't turn. No pins or extra
screws: the one corner screw holds it all.

1. Print the tower **upright** (foot on the bed) with **supports from the build plate only** (under the LiDAR seat).
   PETG, 4 walls, 30 % infill. Print `corner_cap_lidar.stl` like the plain cap (top face down, no supports).
2. Cap on the module as above (steps 2-3), then set the tower's foot into the pocket on the cap's top.
3. The corner screw goes down through the tower (a long screwdriver through the hole in the pocket floor) and the
   cap into the module. It must be **1/2 in longer than the module's own** screw (12.6 mm). Snug, not tight.
4. Drop the LiDAR in, its **0 degree mark facing the desk's front**, cable out through one of the four notches.
   Loose? One layer of electrical tape round its base. Tight? File the pocket.
5. Then `node tools/lidar_check.js` on the Pi, and set its position in `~/.maxdesk/desk.json`.

Measured (owner, 2026-12-11), in `corner_cap.py`: `WINDOW_H` 29.8 mm (the middle of the C1's round part: it starts
0.91 in up and is 0.524 in tall; the C1 is 1.61 in tall) and `MOTOR_TOP` 48 mm ("a little under 2 in"). Change and
rebuild: `pip install cadquery`, `python3 corner_cap.py`.
