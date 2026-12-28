# Under-desk LiDAR bracket

![bracket](under_desk_lidar.png)
![places](under_desk_lidar_places.png)

Hangs an RPLIDAR C1 upside down, scanning 60 mm under the desk top. **Print 2** (`under_desk_lidar.stl`), standing on end as exported.

1. **4 x M2.5 x 8 socket head screws per LiDAR, no longer.** Slamtec: more than 4 mm deep damages it. These go in 3 mm. Snug, not tight.
2. Screw the LiDAR on at the bench, cable out through an open end, zip-tied to the bracket so a pull doesn't reach the LiDAR.
   Its cable leaves opposite its 0-degree mark: put the mark towards the **back** of the desk (away from you).
3. Up under the desk top with 4 x #8 x 3/4 in wood screws, places in the picture (LiDAR centre to the edges of a 48 x 30 in top).
4. 6 ft USB cable with enough slack for the desk at its highest.
5. `node tools/lidar_check.js`, then hold a box on one side: it must show up on that side. If not, `yaw` in `desk.json` is wrong.

They will see the desk's legs, the camera and each other's brackets: mask those with the `ignore` sectors (`robot/pi/README.md`).
