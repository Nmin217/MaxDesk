# Fitting the MAXSwerve corner caps

Made from REV's own model of the 3 in MAXSwerve (REV-21-3005; the model itself isn't stored here, it's REV's).
Checked against it: nothing overlaps, the steering wheel stays at least 9.6 mm away at every angle, the skirt stops
59 mm above the floor.

1. Print ONE (PETG or ABS, as exported: top face down, no supports, 4 walls, 30 % infill).
2. The module's corner bolt (9.5 mm in from each face) is a **10-32 socket head bolt coming up from underneath**,
   its **lock nut** sitting in a hex pocket in the module's top plate (owner, 2026-12-14). Take the nut off and pull
   the bolt out.
3. Set the cap on: its little boss drops into the module's now-empty nut pocket and the skirt sits against both
   outer faces.
4. Push a bolt **3/8 in longer** (the module's is a #10-32 x 2 in socket head, per REV's assembly guide: use
   **#10-32 x 2-1/2 in**) up from underneath through the module and the cap. Drop the lock nut into the
   shallow hex pocket on the cap's top (it sticks up a little), then turn the bolt **from underneath** with a
   5/32 in hex key: the pocket stops the nut turning. Snug, not tight.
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
screws: the one corner bolt holds it all, its lock nut in a hex pocket in the tower's foot. The nut slides in
sideways through a slot in the foot's outer face (2026-12-16; picture: `nut_slot.png`).

1. Print the tower **upright** (foot on the bed) with **supports from the build plate only** (under the LiDAR seat).
   PETG, 4 walls, 30 % infill. Print `corner_cap_lidar.stl` like the plain cap (top face down, no supports).
   Upright, the nut slot's roof is a short bridge (10 mm) and needs no support; on its side is fine too: clear any
   support out of the slot after.
2. Cap on the module as above (steps 2-3), then set the tower's foot into the pocket on the cap's top.
3. Slide the lock nut into the slot at the bottom of the tower's outer face, nylon ring up, a flat side along the
   slot's floor, and push it all the way in: it stops over the bolt hole and can't turn. The slot has 0.25 mm play
   each side and room for a nut up to 1/4 in tall; its mouth flares so a crooked nut still finds its way in.
   **Try it first on `nut_slot_test.stl`** (just the tower's foot, ~10 min to print, same settings): the nut should
   slide in with a finger push. Too tight: raise `TOWER_NUT_CLEAR` (0.5 now). Turns in the pocket: lower it.
   The pocket has a 3 mm **roof** with just a bolt hole (2026-12-18): before it, the nut fit up the big hole above
   it, and the bolt from below pushed the nut up instead of threading in. Test it: nut in, bolt up from below, it
   should bite and pull the nut down onto its floor.
4. Push a bolt **1/2 in longer than the module's own** (**#10-32 x 2-1/2 in** socket head) up from underneath through the module, the cap and the
   tower's foot into the nut, and tighten it **from underneath** with a 5/32 in hex key. Snug, not tight.
5. Drop the LiDAR in, its **0 degree mark facing the BACK of the desk** (away from where you sit: the software's forward, `yaw` 0), cable
   out through one of the four notches. (Corrected 28 Dec: this said "front". Mark towards you = `yaw` 180 degrees in desk.json.)
   Loose? One layer of electrical tape round its base. Tight? File the pocket.
6. Then `node tools/lidar_check.js` on the Pi, and set its position in `~/.maxdesk/desk.json`.

Measured (owner, 2026-12-11), in `corner_cap.py`: `WINDOW_H` 29.8 mm (the middle of the C1's round part: it starts
0.91 in up and is 0.524 in tall; the C1 is 1.61 in tall) and `MOTOR_TOP` 48 mm ("a little under 2 in"). Change and
rebuild: `pip install cadquery`, `python3 corner_cap.py`.

Printed before 2026-12-18 (no roof over the tower's nut): reprint the tower and `nut_slot_test.stl`; the caps are
unchanged.

Printed before 2026-12-14 (for a screw from the top): the old `corner_cap_lidar` still works as it is. The old plain
cap works too, but its round seat doesn't stop the nut turning: hold the nut with a wrench. The old tower can't hold
the nut: reprint it. A tower printed 2026-12-14/15 (nut dropped down the bore, no slot) works, but fitting the nut is
fiddly: thread it onto a long 10-32 screw, lower it down the bore, turn until it drops into the hex, unscrew.
