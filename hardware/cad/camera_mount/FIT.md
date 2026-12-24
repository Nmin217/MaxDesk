# Camera mount (OAK-D Lite): two places, the same cradle

## A. Test first: flat on the bench frame's front rail, no post
`camera_on_frame.png`. When testing is done, take two bolts out and move the camera, still in its cradle, to the desk top (B).

Print `camera_frame_base.stl` and `camera_cradle.stl`: PETG, as exported, 4 walls, 40 %.
Hardware: 2 x #10-32 x 2 in + nylocks through the rail (you have 16 spare), 4 x #10-32 x 1 in + nylocks for the tilt,
2 x M4 x 8 mm, a zip tie.

1. Hold the base on the middle of the front rail. It has four holes: use the up-down pair or the left-right pair, whichever
   lines up with the tube's own holes (both 1 in apart).
2. Bolt it on, heads in front.
3. Camera and cradle as in B; tilt 30 degrees. USB cable to the **powered hub**, on a USB 3 cable.

By the drawing: lens 74 mm (3 in) off the floor, sees the floor from right in front, and the bench frame's full width from 0.4 m.
**What this test can and can't show:** whether the camera runs on the Pi 5, and whether it spots low things like the 2 in weights.
From this low it sees fronts, not tops, so flat bumps, how far it sees and the tilt must be tested again on the desk top.
It measures no distance closer than about 0.2 to 0.4 m (Luxonis).
It sticks out in front of the rail and will take the first knock: drive slowly.

## B. Final: under the front edge of the desk top

The frame has no front rail, so the camera hangs from the **desk top**, in the middle of the front edge. It goes up and
down with the desk; the software has to find the floor in each picture (not written yet).

Print `camera_base.stl` and `camera_cradle.stl`: PETG, as exported, no supports, 4 walls, 40 %.
Hardware: 4 wood screws #8 x 1/2 to 3/4 in (**measure the top's thickness first**: 5 mm of the screw is in the plastic, the
rest must be shorter than the top), 2 x M4 x 8 mm, 4 x #10-32 x 1 in (or 3/4) + nylocks, 1 small zip tie.

1. Screw the base up into the top, in the middle, the zip-tie slots towards the back, its front edge about 1-1/2 in
   behind the top's front edge. Drill small pilot holes.
2. Camera onto the cradle's flat side **upside down (USB-C socket up)**, 2 x M4 x 8. Not longer: the holes are 6.5 mm deep.
3. Cradle's ears go outside the base's two legs. Lower bolt = pivot, upper bolt = lock, nuts on the inside.
4. Tilt to about 40 degrees down, tighten all four.
5. USB cable: up out of the camera, zip tie at the back of the base, along the underside, down a leg with slack for the
   desk's full height, to a blue USB 3 port.

At 40 degrees and the top at 29 in it sees the floor from 0.25 m to 3.3 m ahead, and the full width of the desk from about
0.5 m (`camera_view.png`). It hangs about 2-1/2 in below the top.

**Don't print until the camera is bought.** No official Pi 5 statement found. A Pi 5 owner reported freezes on an unpowered hub; Luxonis
recommends a powered USB 3 hub. Buy from a shop that takes returns.
