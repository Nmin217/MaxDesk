# Camera mount (OAK-D Lite), under the front edge of the desk top

The frame has no front rail, so the camera hangs from the **desk top**, in the middle of the front edge. It goes up and
down with the desk; the software has to find the floor in each picture (not written yet).

Print `camera_base.stl` and `camera_cradle.stl`: PETG, as exported, no supports, 4 walls, 40 %.
Hardware: 4 wood screws #8 x 1/2 to 3/4 in (**measure the top's thickness first**: 5 mm of the screw is in the plastic, the
rest must be shorter than the top), 2 x M4 x 8 mm, 4 x #10-32 x 3/4 in + nylocks, 1 small zip tie.

1. Screw the base up into the top, in the middle, the zip-tie slots towards the back, its front edge about 1-1/2 in
   behind the top's front edge. Drill small pilot holes.
2. Camera onto the cradle's flat side **upside down (USB-C socket up)**, 2 x M4 x 8. Not longer: the holes are 6.5 mm deep.
3. Cradle's ears go outside the base's two legs. Lower bolt = pivot, upper bolt = lock, nuts on the inside.
4. Tilt to about 40 degrees down, tighten all four.
5. USB cable: up out of the camera, zip tie at the back of the base, along the underside, down a leg with slack for the
   desk's full height, to a blue USB 3 port.

At 40 degrees and the top at 29 in it sees the floor from 0.25 m to 3.3 m ahead, and the full width of the desk from about
0.5 m (`camera_view.png`). It hangs about 2-1/2 in below the top.

**Don't print until the camera is bought.** Luxonis's datasheet doesn't name the Pi 5; check that before ordering.
