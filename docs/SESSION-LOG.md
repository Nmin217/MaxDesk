# Session log (newest first)

One entry per day worked. Every chat reads the newest entry at the start and adds to today's entry as it works
(see `CLAUDE.md`). Details live in `docs/NEXT-SESSION.md` and `docs/HANDOFF.md`.

## 2026-12-31

- **End of 31 Dec (18:30):** robot back to the Refinery, Pi shut down, one PLA plate printing overnight on the X1C. Summary and order for next time at the top of NEXT-SESSION.

- **The leg's bolts are M6, not M8** (31 Dec, owner's photo with a tape, 4 mm hex key): M6 x 16 (thread 5/8 in, owner; the photo reads ~14 mm), button head. `leg_plate.py` draft changed: M6 countersunk, holes 1-3/8 x 2-1/4 in, plate about 3 x 5-1/2 in. Hole 1 in deep (from the bottom of the bar, to be confirmed). Bar 3/4 in thick: that would leave only 1/4 in of hole in the leg, too shallow for M6 x 16 (measured again: 1 in). So M6 x 12 flat head; first try an old bolt in the bare leg (a tilted stick finds a pocket, 1-1/4 in deep: M6 x 16 may fit after all). Column 3-1/8 in deep. Print `leg_plate_test_print.stl` and hold it under the leg before metal is cut. Leg spacing settled: 39-7/8 in inside, so 41-7/8 centre to centre; slots 5/16 in off centre, cut list unchanged. Post to the top's back edge ~9-7/8 in (not sure), so the top will sit ~9/16 in forward of the frame: the legs stay 12 in from the frame's back edge, else the plate hits a bumper bolt (model: 0 hits at 12, 1 per side at 11-7/16). Still open: bolt length. Wheel bar 29-9/16 in long. UNDERSIDE of the desk top to the top of the wheel bar 20-3/4 in at its lowest (owner): lowest desk top on the frame about 27 in. That makes the top roughly 3/4 to 1 in thick (worked out, measure it: the wood screws need more than 5/8). The parts sheet still says M8.

- **Leg bolts (owner, 31 Dec):** 4 per leg, in a rectangle, recessed in the wheel bar. Front to back **about 2-1/4 in centre to centre** (`HOLES_Y`, was a 1.75 guess). Side to side **about 1-3/8 in** (`HOLES_X`, was 1.25; probably 35 mm). Caster wheel 1-1/4 in high. Still needed: bolt thickness and length, hole depth, bar thickness, column depth. `leg_plate.py` not changed yet; the plate gets longer, so don't buy its bar yet.

- **Desk measured (owner, 31 Dec): top 24 in at its lowest; legs 43-7/8 in outer edge to outer edge there.** With 2 in columns that is 41-7/8 c-c (18 Dec: 44-1/4 out, 40-1/2 in = 42-3/8). **Cut list stays:** the rails are 42-1/2 apart, so a leg is at most 5/16 in off its rail's middle, which the leg plate takes up (`OFF` in `leg_plate.py` 5/16 instead of 1/16; `LEG_CC` in `whole_desk.py`). Settle c-c before the plate is cut: outside + inside measured at the bottom of the columns, divided by 2. Lowest height on the frame: about 27 to 28 in, 29-1/4 at most.

- **17:31 the trip back to the desk stopped half way (x -7.3), "blocked for 6 s, giving up", three times:** not the phone and nothing real (nearest thing 0.93 m). It had gone round something and its edge got over the line of the solid area "Carpet" (drawn, for low things the LiDARs can't see). The edge ahead then counted as a wall at 0 cm. Now (`robot/pi/bench_eyes.js`) a drawn area the frame is a little over stands beside the frame: on along it or away, never deeper. Test in `test_ramp_sight.js`, with a trip.

- **17:31 the stops that were left are the phone's own WiFi:** measured from the Pi for 38 s, the phone goes quiet for 1.5 to 2.5 s every few seconds (longest 3.4 s) and then answers everything at once. The Pi's program (never over 0.14 s) and the office WiFi (no gap in 33 s) are fine. "I am here" now goes over a line that stays open (WebSocket `/here`, requests as fallback), which only helps with gaps under 2 s. Open question to the owner: slow down after 1.5 s and stop after 4 s on trips, or keep stopping at 2 s.
- **Clicking, louder when fast; a wire was dragging:** motor data clean (four wheels even within 4 rpm, 0 to 0.5 A on average, 25 C). To check by hand with the breaker off.

- **17:25 video of the carpet bays:** bay A (teal wall, opened above) has low flat boxes in its left half and a wood screen on wheels at the front with feet sticking out: both drawn as solid, and the flat boxes at the carpet edge by the ping-pong table too. Bay B (dark grey wall, x -3 to 3.5) is storage with pallet jack forks and a TV stand foot below the LiDARs: stays closed. C and D are not in the video: closed.
- **The app on a computer:** map as wide as the window, cards side by side under it, RESUME and STOP side by side (owner: "don't like the empty space area").

- **17:20 "keeps stopping then going again": the new app's fault.** 35 stops in 5 minutes, all "lost the connection": the app asked for status and map together and waited for both before it asked again, so one late answer (the phone's WiFi answers up to 2.7 s late, nothing lost) was 2 s of silence. With the screen off it asked every 2 s, just the limit. Now the phone says "I am here" (`/alive`) every 0.3 s on its own, and the small map answer went from 6.6 KB to 0.4 KB. The 2 s rule itself is unchanged. Installed, not yet driven.
- **MIE plan: one open carpet bay (x 11.3 to 17.6) taken out of "Small offices"**: it drove in there at 16:16. Trips into it are planned, the offices on both sides are still refused, all other trips as before.

- **17:08 a saved place is now a parking spot** (owner: sent it to "desk", under a desk, and it stopped "a little off": 46 cm short, because any spot counted as reached within 45 cm; then it went on following people). Now: the last bit at 0.15 m/s at most onto the spot (4 cm), turned as saved, then "Parked at desk" = stopped until Resume. Wall stop stays on, but it may come as close as at a gate (15 cm). Can't get nearer for 4 s = parks there and says how far off. A tap on the map and Summon are unchanged. `parkOn` in `tools/pi_bench.js`; 2 tests with desk legs. On the robot together with the new app; not yet tried for real.

- **The phone app (`mobile/index.html`) now also drives the bench robot** (owner: "move to the app we worked on awhile ago"). `mobile/bench_link.js` runs in the phone and turns the app's calls into the robot page's own (`/status`, `/map`, `/pad`...); driving and stopping code is unchanged. The robot's page server gives the app at `/`, the old page at `/old`. New in the app for this robot: a map you drag, pinch and zoom, Resume, PUSH, speeds, "where is it", bump marks. Tests: `tests/pi/test_bench_link.js` (9); tried at phone size against a pretend robot with the real MIE map.
- **Phone gone for 20 s = STOPPED until Resume** (`tools/pi_bench.js`); under 20 s it still goes on by itself.
- **16:51-16:56 the robot dropped off the office WiFi:** the Pi kept a dead link to a WiFi box it had driven away from and still said "connected", so its own WiFi did not come on either. `robot/pi/wifi/wifi-keeper` (+ `.service`, on the Pi) asks the router every second: 3 misses = connect afresh (15 s in a test); weak and a much stronger box near = change over (5 s, seen on the drive at 17:03).
- After the restart it found itself at MIE and drove from the round tables (x 47) to near the desk (x -43), the longest drive so far.

- **16:45 the robot is on the office WiFi at MIE** (owner's decision; the owner typed the password on the Pi with `robot/pi/wifi/office-wifi`). First choice office WiFi, then the laptop's hotspot, then its own WiFi. The laptop reaches it directly there, so the laptop needn't stay near. The page still needs the code from anything but the laptop. Ways back: `nmcli con up "Building 21"`.

- **16:40 only the device that pressed Resume keeps it driving (owner: "what if i lose connection").** With the page open on the laptop too, the robot drove on when the phone dropped. `remote_pad.js` `driver`: that device gone for 2 s = stop; it goes on when that device is back, or when Resume is pressed on another. STOP works from any page. On the robot (`~/install-mie8`), not tried with a real phone yet.

- **16:25 clipped the end of a thin wood wall (MIE, x 23.8, y -0.2) while following round it.** The LiDARs saw 7-12 cm of room, but it was twisted 25 deg while the wheels were told to go straight: something low sticks out there (confirmed with a photo: a foot with a caster sticks out sideways, below the LiDARs). Five such walls (x 23.8, 32.7, 39.8, and by their look on the map -38.4 and -23.3) now have a solid area 20 cm past their end and about 40 cm to each side at the foot in the MIE plan. They are on wheels: they can be moved. Replay: stops before it. The plan is on the Pi (`~/install-mie7`), not seen on a real drive yet.
- **16:21-16:24 the phone's page kept dropping by the round tables (x 46.7):** 10+ drops, robot and phone far from the laptop's 5 GHz hotspot. Every drop stops it and Follow forgets who it follows.

- **16:14 both switched on; ~16:25 ping-pong table corrected (MIE plan):** it was drawn 1 m off. Its 8 legs in today's scans put it at x 19.23..21.97, y -1.1..0.45. The middle legs are on wheels with low cross bars, some of them out of the LiDARs' height: the table can be rolled, so its place can change. The robot was parked under it.

- **16:00-16:20, MIE: the map learns changes (owner: "like a new desk", "once the bot has drove through the area a few times").** `robot/pi/map_changes.js`: a layer on top of the finished map, `changes.json` per space. New or gone only after 3 separate passes (over 60 s apart); the drawn plan and the position matching never change. Routes and the page picture use it (furniture brown). Replayed on today's MIE drives: 42 of 42 trips still possible. Tests: `tests/pi/test_map_changes.js`.
- **16:09, MIE: Follow drove into flat boxes in the marked "Furniture parts" area**; the drag stop ended it. Only Summon knew the marked areas. Now their edge is a wall for the wall stop too (`bench_eyes.js` `solids`); standing in one, it can leave. Replay: stops 24 cm before it.

- **15:19 Summon caught on a desk leg and dragged along it.** The LiDAR saw the leg all the time. It cleared the frame's corner by 1-2 cm, so the wall stop counted the way as free, and it brushed along the leg for about 5 s. Then it took the leg for the person at the spot ("Following #1: 0.35 m"). Now 6 cm free at the sides (`GUARD.sideM`; 2 cm in a gate), slowly past anything right beside the frame, and no person closer than 0.55 m to its middle after a Summon. Tests: five legs beside the line, never nearer than 3 cm, all arrive. Replays of today's drives: no new stops in the left gate. `test_boxed_in`: the simulated person now shifts their feet (dead still for 30 s = let go as a thing, an old rule).
- **Block next to the right gate** (31 Dec 15:15, owner: "leave it open just add a block near it"). A robot stands just inside the field behind that ramp: `solid` "Parked robot" at x -4.95..-4.25, y -1.9..-0.9 in the Refinery plan on the Pi (`office-plan.before-block` keeps the old one). Trips across the field now go by the left gate; the right gate itself stays open. Take the block out when that robot is gone. Two weight plates and a loose cable lie in that gate too: the LiDARs miss them.
- **"The area it thinks it's at is different", "placing more bumps"** (31 Dec 15:02). Two faults, both ours. (1) The position: at 15:02:55 in the walkway behind the right gate, where every bay looks alike, a slightly better fit further back drew it along, and then the "look wider round" added at 14:30 jumped it back: 1.9 m off, 3.6 m by 15:07. Now a match pays for straying from the wheels (locked map only), and looking wider happens only when really lost (fit under 0.3, gain over 0.15). Replayed on five real drives with the wheels 3-5 % off: no jump, no lost scan to speak of, right at the end each time; before, the 15:02 drive ended 1.9 m off. (The new walkway test in test_slam also passes on the old code: the replays are the proof. The scans stay out of the public repo.)
  (2) False red marks: it took "my place on the map stands still" for "I hit something". Now not when the wheels turn freely, nor when the motors were off because the page dropped (14:46). False marks removed on the Pi (`bumps.json.before-1510` keeps the old list); the one of 13:32 at -8.31,-3.38 is real (39 A) and stays. Placed by hand at 4.45,-1.46 (fit 0.83 against 0.54 for the next best spot).
- **A pool noodle got into the wheels on a summon and it kept going** (31 Dec 14:48, 2 m before "start", after a clean 47 m trip through the left gate). "Stuck" was judged by the distance covered, and the other wheels kept pushing. New `robot/pi/drag_stop.js`: driving by itself, when the four drive motors together pull 25 A or more for 0.8 s at a steady speed while it still rolls, it stops, stays stopped (Resume needed) and names the wheels. Replayed on all recordings: it fires twice, on the noodle (0.6 s after the pull began) and on the hidden thing it hit at 13:32; gate ramps reach 23 A. By hand (arrow keys) it does not act. Not tried for real.
- **Stuck half way through the left gate** (31 Dec 14:35 and 14:39, summons that drove straight to it: no spin, no swinging). Two causes. It went in 22 deg askew, 17 cm wider than straight: now it squares itself up before a gate. And our drawing had the left rail end 28 cm too far right (x -16.32; the scans show -16.6, the earlier measurement came from a recording whose position had slid): the wall stop held for a rail that isn't there and squeezed it against the boxes. Corrected on the Pi (`office-plan.before-gate` keeps the old one). Installed 14:43; driven for real at 14:43-14:47: over the gate ramp straight, several times.
- **"Why did it do a full turn, and why is it driving weird now" (31 Dec 14:30, first summon on the locked map).** Our fault: on the locked map it only corrected its position at a fit of 0.45 or better. It started at 0.38 (middle of the field, half of what stands there has moved), so it drove by its wheels alone; the half turn put it 20 deg and up to 1 m off. The left gate seemed shut from some spots, so it swung between the two gates for over 40 s.
  Now: on a locked map a weak fit counts too, and it looks wider round when the fit stays weak. Replayed on three real drives of today: 0 of 6249 scans not matched, and the left gate every time. Summon drives front or back first, whichever is nearer (a quarter turn at most; Follow keeps its front). A gate it saw shut stays shut for that trip, and a third change of mind = it stops and says so.
- **The right gate was closed for Summon** (every trip took the left one, up to 25 m round): something that stood just inside it when the good map was saved (gone 25 minutes later; wiped from the map), and the rule "0.6 m straight on after a ramp", which doesn't fit the 1.1 m walkway there. Now 0.4 m when that opens a way or saves over 2 m. Not driven yet.
- **After a restart it may not recognise the Refinery** (14:21-14:24: 23 m driven, not found; things and people moved, fit 0.6 to 0.84 where it wants 0.75 over 8 looks). It was told its position by hand. To do: let it start from where it was left and follow on from there, with a looser fit.
- **"Why is the bot not going" (31 Dec 14:15): "no way through on the map" for every spot in the field.** Not the new floor plan: the robot had redrawn its own map while driving. Along the hallway its position slid 25 to 45 cm, it drew the walls in again at the wrong place, and people who walked by the right gate stayed in as walls.
  Now a map that has a floor plan is finished: the robot finds itself on it but doesn't change it (`slam.lock`; `--map-learn` = draw on it anyway). Replayed the real 8 minute drive from the good map: redrawing = field closed again; locked = every trip works, 55 of 4651 scans not matched. The Refinery map of 13:50 is put back (the bad one kept beside it). When the room really changes for good, it needs a new map; things that moved are still seen live by the LiDARs.
- **Refinery map: the workshop side is drawn** from the owner's three videos of 31 Dec and the scan, and is on the robot (old plan kept next to it as `office-plan.before-workshop.json`; the plan stays out of the repo). Walls, wire cage with its opening, glass exit, tables, cabinets, carts; the small FTC field counts as short walls, plastic scraps by the folding table as "low". 72 of 72 trips between 9 spots still find a route in the sim. Open: should the robot stay out of the cage? Right now it may go in.
- **A 30 m summon worked** (31 Dec 13:58, from beside the left gate to the workshop, about a minute and a half). It did not go through the gate: that fix still needs a real try.
- **The left gate, second look (owner: "just boxes, the bot can still go over the ramp, it isn't blocked").** Two faults of ours: the plan had the gate 1.05 m wide, the scans show 1.22 m (left rail ends at x -16.32, not -16.152; corrected on the Pi, old file kept), and routes over a ramp always took the drawn middle, whatever stood there.
  Now a route takes the middle of the part of the gate that is free (0.66 m at least), and Summon follows it without swerving or turning, 0.25 m/s at most, stopping 15 cm (+ 7 cm frame margin) from things instead of 30. Tested on that gate as measured, boxes in 40 cm of it: through, straight or 14 deg askew. About 9 cm free on each side: not driven yet.
- **"Bot is just driving back and forward trying to get up a ramp" (13:43-13:44, left gate).** The LiDARs see something flat, 30-40 cm wide, in the right half of that gate, in line with the rail (map x -15.55 to -15.15, y -0.12), from every side and also at 13:33 when it squeezed past. Boxes, says the owner.
  The trip was planned on the saved map only, so it kept aiming there, the wall stop refused, and it slid left, right, left. Now Summon plans round what the LiDARs see at that moment when it gets nowhere, and after 20 s within 0.6 m it stops and says so. Tested on a pretend gate, half blocked: wide enough = through, too narrow = stops.
- **"100% speed" button (owner asked).** Next to Drive speed on the page, for driving by hand only: up to 4.46 m/s (10 mph), eased, the wall stop brakes from far ahead. It lifts the motor power cap while driving by hand (new `cap` message to `spark_can.py`); Follow and Summon keep the low cap. Off after STOP and every restart. Not driven yet.
- **"Ran into something, backed off, but didn't mark it" (13:32:39).** It pushed at 17 A against something low at about -8.3, -3.4 (past the metal frame), which neither LiDAR shows. It did remember it, but only for 15 min, until the next restart, and not on the page.
  Now bump marks are kept with the map (`bumps.json`), drawn as a red bar, and trips go round them for good. Tap a mark to remove it, "Clear bump marks" removes all, driving over one by hand removes it too. On gate ramps they still last 15 min only (a wheel slip must not shut a gate).
- **Faster where it is proven clear (owner's idea).** `robot/pi/clear_ways.js`: Summon / Go to on the map count clean trips per 0.4 m square (nothing in the way, no bump). 3 clean trips = 1.5 x the Follow speed, 5 = 2 x, 0.65 m/s at most (what the wall stop's normal distances are made for). Green on the page.
  The next 1.5 m must all be proven; never faster on a ramp; a bump there or a week without driving it starts the count again. Something low and NEW on a proven way is still hit, and harder: that needs the angled camera.
- **"It would drive a bit, stop, drive, stop" (summon, 13:25), fixed.** The route is planned anew every 2 s, and that froze the whole drive program for 0.25-0.6 s each time (gaps in the recording every 2.0 s): no motor commands, no wall stop. Now planned on its own core (`robot/pi/route_worker.js`), it drives on along the old route meanwhile.
  Timed on the Pi: longest freeze 434 -> 21 ms (Refinery), 680 -> 84 ms (MIE). If that core dies it plans the old way. Every restart puts the follow speed back to 0.25 m/s. Not driven yet.
- **Summon refused after the first trip ("no way through on the map"), fixed and installed 13:24.** The first trip (28 m) arrived. The walkway by the first gate is ~0.9 m wide on today's map; the planner's 10 cm grid rounded it shut at the 0.42 m margin. Now: no way = once more at 0.38 m (frame's half-diagonal 0.31). All of Refinery has a route again.
  That smaller margin first let 46 of 120 MIE trips slip past shut doors through a hole in the LiDAR's wall, so trips now pass between two floor outlines only at a door that is not closed: 51 of 120 as before, 0 through a shut door. Not driven yet.
- **The drive page shows the drawn floor plan** by itself once it knows where it is (owner's request), bigger, with "Show LiDAR dots". Refinery's workshop side is not drawn yet: still dots there.
- Stay-out areas for MIE installed 13:01. Pi stack now: Pi, tall header, CAN HAT; the terminal HAT is left off (its pins only reached ~2 mm). SPARK 2 had no power, fixed by the owner; the front-left LiDAR's USB dropped out once (13:07). The robot is reached at maxdesk5.local from mieweb-corp too, no hotspot needed at Refinery.
- **Pi stack roof redrawn:** the first print lost all four legs (round tubes with a 0.3 mm wall, thinner than a printed line). Each leg is now a corner with 2.8 mm walls, open on the inner side. Print the new `stack_roof.stl` with supports on, from the bed only. Not printed yet.
- Owner's plan: robot is at **Refinery** (brought back 30 Dec evening), battery charged overnight; Refinery tests first, MIE another day. Prints go on the X1C (H2D busy): `test_block` + `nut_slot_test`, saddle x3 once the first fits, `under_desk_lidar` x2, `corner_cap_lidar` x1, `lidar_tower` x1 once the nut fits.
- Pi on its printed mount, in progress: standoffs with the long body and short thread between Pi and terminal HAT, the other kit's four between terminal HAT and CAN HAT.
- Leg measurements still needed (M8 holes, depth, column depth and place, leg spacing again): no leg plate cutting file until then.

## 2026-12-30
- **First ramp by itself (Follow, 13:48): over it in ~8 s**, 33 A at most, 11.1 V lowest. Before that it stood ~30 s with its front-left corner 10 cm from the rail's end; the owner slid it over by hand. Bench frame only: says nothing about the full desk's weight.
  Right after it the back-right LiDAR's USB dropped out (loose plug, off and on several times): it stopped as it should. Plugged in again.
- **13:57: through the other gate, lined up by itself; but it stopped on the ridge for ~20 s** because it lost the owner there. Now: lined up and within 60 cm = it finishes the crossing at 0.25 m/s, seen or not, wall stop on. Not tried on the floor yet.
- **End of 30 Dec. Start here next time:** (1) charge the battery (11.91 V at 17:55); (2) robot on, laptop hotspot on (`robot-hotspot.ps1`), page link on (`robot-page-link.sh`, both in MaxDesk-main), page on STOP; (3) install the stay-out areas: copy `robot-install-mie/` from the owner's MaxDesk-main to the Pi, `sudo bash in.sh` there (checks the copy, wants STOP, puts the old files back if it doesn't start);
  (4) save 2 or 3 places in the offices and try **Go to**; (5) short drive on the 5 GHz link. **Printed (owner, 30 Dec): the new SPARK saddle (1) and both PDH cradles (2).** Next on the printers: try the saddle on the rail with zip ties before printing 3 more; then `test_block`, `under_desk_lidar` x2, `pi5_mount`, `stack_roof`, `corner_cap_lidar`, `lidar_tower`.
  Owner decided (30 Dec): the desk **stays out of the side rooms** (the plan already does that: `stayInside`); battery connector **most likely SB120**, the refinery has the parts and crimper, but that is for later.
- **Stay-out areas (30 Dec evening), built and tested on the laptop, NOT on the robot yet.** Two new kinds in `office-plan.json`: `keep` (elevators, small offices: a tap inside is refused, by name) and `solid` (tables, boxes: trips go round, a tap on one = beside it); a door with `closed: true` stops trips ("closed on the map: door 2"); `stayInside` keeps trips inside the floor outlines.
  `office_plan.js` `zones()`, `map_plan.js`, `pi_bench.js`; the drive page draws them red and orange. They hold back Summon and Go to only; hand driving and Follow go anywhere (Follow's way round a jam avoids the tables). A plan that names such areas but can't be used = no trips, and it says why. The desk app does not use them yet.
  On the MIE map, 120 random trips: 0 cross anything (the old planner: 16). A trip through a door is refused even while the door is held open. Planning is twice as fast as before (walls grow from their edges only), same routes on 60 of 60 trips without a plan. Also fixed: a spot it can only get near to now counts as arrived. The MIE plan itself is the owner's file (`mie-office-plan.json`), never in the repo.
- **The owner on the MIE map:** spots 6 and 7 are both **elevators** (not stairs), not driven to: stay out. The map looks pretty good; the row of small offices between the glass hallway and the open office is **stay out**. Redrawn as a clean floor plan (straight walls, a median 5 cm from the LiDAR's; all 9279 spots of the 17:00 drive fall inside it).
- **MIE final map (30 Dec 18:11):** `mie-map-final.png` and `mie-map-compare.png` (LiDAR only vs LiDAR + video) in the owner's MaxDesk-main, NOT for the repo; pictures only, nothing on the robot. Owner: **all the doors are normally closed**, so the floor is 3 separate pieces for the robot: offices + event room, the glass hallway with its side halls, the west hall with the dark room.
- **The owner's MIE walk-through video (30 Dec 17:48) compared with the map:** it matches all the way round. `mie-map-labelled.png` in MaxDesk-main (NOT for the repo). To do on the robot's map, if the owner agrees: four closed doors cut the glass hallway off from the offices (it can't open doors); keep-out at the stairs; table tops the LiDAR sees only as legs (round tables, long window table, ping-pong); boards and parts on the carpet that the map shows as empty floor. The video's sound was not listened to.
- **WiFi to the robot kept dropping (30 Dec 17:25-17:45), fixed:** the laptop's hotspot was on 2.4 GHz (~44 other networks there, and the laptop's one radio also serves the office WiFi): 20-50 % lost even side by side. On **5 GHz: 0 of 90 lost**, page in 0.05 s. `robot-hotspot.ps1` now uses 5 GHz. The robot's address changes with it (was 192.168.137.58); the link helper looks it up.
  The robot's own "MaxDesk" WiFi came on by itself when the hotspot restarted, and the owner drove over it from the laptop for 2 min without a drop (page http://localhost:8792 through ssh to 10.42.0.1). The laptop has no internet meanwhile. The hotspot turns itself off when the laptop leaves the office WiFi.
  Every drop also makes Follow forget who it follows, so a bad link looks like "it keeps stopping".
- Window post fix installed on the robot 17:38.
- **Glass hallway: "it gets close to the left side and stops" (30 Dec 17:15).** Follow had swapped from the owner onto the posts between the window panes (0.9 m apart, leg-sized) as they walked past one 4-5 m ahead, drove to it and waited. Now (`bench_follow.js` `walkedOn`): the target stops dead and somebody new comes into being at that spot and walks on the same way = that is them.
  Replayed: 2 of the 3 swaps fixed; the third (they were out of sight, the post was taken for them) still sits there until 30 s are up or "Find me again". The recording also shows front-first working on the floor.
- **The whole MIE building is mapped (17:22):** 123 x 30 m, one piece, straight, loops closed. Backup on the Pi `~/maxdesk-backup-mie-full`; picture `mie-map.png` in the owner's MaxDesk-main (NOT for the repo). Next: the owner's video of the space -> name rooms, glass, doors, no-go areas (floor plan like Refinery's), save places, try Go to.
- **Front first (owner, 30 Dec 16:55): "can it drive with its front side with this bench, and the final one with the narrow side most of the time, but with space the 48 in side as front".** New `robot/pi/lead_side.js`: Follow and Summon bring the bench's FRONT round while driving, only with 1 m clear round its middle (now and 1 m further on);
  tighter = it slides as it stands, as before; Q/E holds your heading for 20 s. The `DESK` rule is in the same file, tested (narrow end; the 48 in front with 1.9 m clear for the next 3 m; narrow again before a hall) but not wired to anything yet. The desk app's planner already prefers a narrow end first (`ALIGN_PEN`); 48-in-front in big rooms is not in it.
- **"The map doesn't show us anymore" + "it looks like it slides down on the right" (30 Dec 16:45, first MIE drive).** The map was a fixed 60 x 60 m; the MIE building is longer (~70 m), so the robot ran off it. Now it grows by itself to 160 m (`slam.js` `grow`), Go to plans on it, and it is saved in the
  background. The heading also crept ~12 deg over the drive, so the hall bent and came out twice: now each turn's wall direction is held to the walls' direction at the start (`square`; only maps started from now on, saved ones without `axis` go on as before). Assumes square corners. Replayed drive: one straight hall, end fit 97 %.
  INSTALLED 16:55 with the rebuilt, level map; old one in `~/maxdesk-backup-mie-1649` on the Pi. The test for the bend does not reproduce the real bend, the replay is the proof.
- **Back-right LiDAR dead at MIE (30 Dec 16:19-16:37):** its USB cable; a spare LiDAR's cable fixed it. Throw the old one out.
- **The robot's own WiFi (30 Dec 16:30).** On the Pi: `~/own-wifi` (the owner types a password in a terminal), `own-wifi.service` turns "MaxDesk" on when no known WiFi is found for 45 s; page then http://10.42.0.1:8792. Source `robot/pi/wifi/`. No password set yet = it does nothing. Never tried switching over.
  It does not go back to a known WiFi by itself: `~/own-wifi off` or a restart. The Pi's address on the laptop's hotspot: 192.168.137.96. The Summon and Follow fixes ARE installed (30 Dec, on the hotspot).
- **Follow lost the owner walking down the building (30 Dec 16:01).** It only used LiDAR dots within 4 m, and at 3.5-4 m just 2-3 dots land on someone; they walk about twice as fast as it drives (0.6 m/s at most). Now: looks out to 6 m, one dot is enough to KEEP the
  followed person (never to pick one), and last seen more than 2.5 m off = it drives on to where they were and up to 5 m further the way they walked, 20 s at most, wall stop on. Simulator, 1 m/s for 20 m: ended 18 m behind, now ~5 m; 0.8 m/s: catches up. NOT tried on the floor.
  Mind: it now drives without seeing the person for a while, and carts can still be invisible to it.
- **WiFi:** at 16:10 the owner moved to a place without "Building 21", the only WiFi the Pi knows, so it can't be reached there. Trick: the laptop's hotspot under that name and password (`robot-hotspot.ps1` in the owner's MaxDesk-main folder; they type the password). Next: give the Pi its own WiFi as a fallback.
- **"Go to / Summon not working" (30 Dec 16:00).** Two causes. (1) Taps in Joystick mode were ignored: it now changes to Follow by itself; stopped = it says to press Resume. (2) "no way through on the map": the clear run-up the planner keeps in front of a gate
  closed the 1.2 m walkway for trips that only drive PAST the gate. Each ramp is now planned both ways, over it or past it, shortest wins: on the live map the walkway to "start" is 28 m. A drive past the gate grazes the ramp's low foot (as the hand drives did). NOT tried on the floor.
- **Pushed a cart (30 Dec 16:01:50, Follow at 0.6 m/s).** The beam went through the cart: open floor 2.8 m ahead in the scan at contact, only one bit of it seen, front-right. The cart rolled along, so the stall check (moves < 25 % of what was asked) never fired. Not fixed.
  Every scan now records what was asked and each drive motor's rpm and amps (`ask`, `drv`): build the "pushing something" check from a real push. Owner wants the LiDARs lower (motor height). Idea: LiDARs 1 and 2 stay, the spare 3 and 4 go low; clear of the 6 cm ramp ridge;
  needs: heights measured, support for more than two LiDARs in pi_bench, load test. **Until then: Follow speed low, someone at STOP near carts.**
- Robot shut down 16:03. **Not installed yet:** `tools/pi_bench.js`, `robot/pi/{map_plan,find_self,remote_pad}.js` (this and the "press Resume" page text).
- **"Guessing is on and it still doesn't know" (15:27).** It had not moved since the restart: still STOPPED, 0 m driven (the page counted sensor jitter as 2.4 m; fixed, and it now says "Press Resume"). It stood OUTSIDE the field, in the strip beside it near the far gate, about
  (-15.5, 1.75), where the saved map was out of date. Refinery's map now has the 14:58-15:22 "Moving" drive added (old one: `~/maxdesk-backup-refinery-1527`). On three older drives not used for the repair: fit 0.53/0.80/0.66 -> 0.72/0.89/0.85, guesser
  right 13 -> 18 of 24, wrong 0. While it has not moved it keeps checking "still where I was left?" every 6 s.
- **Starts by itself after every reboot and keeps guessing until it knows (owner's request).** `pi-bench.service` (`robot/pi/systemd/`), started with the line in `~/.maxdesk/bench.args`; always STOPPED until Resume. The pretend desk (`maxdesk-dryrun`)
  no longer starts at boot: `sudo systemctl disable pi-bench; sudo systemctl enable maxdesk-dryrun` turns that round. Not moved while off = it knows at once (0 wrong of ~1490 wrong spots tried). The drive page has "Where it is": Work it out again /
  This is a new place / Just driving. First floor try of "guess" had failed because the robot was in Moving, which never guessed; run on that drive afterwards it finds itself in 1.5-2.5 m for x above -2. The far part of the strip beside the field
  (x -6 to -14) does not match the saved map (fit 0.3-0.5): map it again.
- **Guesses where it is (owner: "can we have it guess where it's at"): `~/space Guess` on the Pi, `--space-guess Refinery,MIE` in `tools/pi_bench.js` (`robot/pi/find_self.js`).** Starts on an empty, never-saved map, drives as always, compares with the saved
  places every half metre on its own core, says "Found myself" and carries on with that map. Recorded drives of 30 Dec: 20 right, 0 wrong, also with a mirrored map as decoy; 1.5-2 m in the open, up to ~10 m in the field, sometimes not at all there.
  Until then ramps count as walls. Main and Test are older maps of the same building, so they are left out. Follow starts again when it finds itself. Not tried on the floor yet.
- **Spaces on the Pi (30 Dec, 15:00): `Refinery` (was Office-1230; backup `~/maxdesk-backup-refinery-1230`), `MIE` (starts empty the first time), `Moving` (throwaway map, for driving between places).** Switch with `~/space NAME` on the Pi, with the
  robot stopped and standing IN that place. It assumes the robot stands where it was when that place was last used, so put it back on the same spot, facing the same way (Refinery: 13.09, -5.15). The `~/space` script is only on the Pi.
- **"Q and E just change modes".** They changed to Cart and back; presses of 0.3 and 1.1 s turned nothing (the wheels were still swinging round), 4.8 s turned 48 deg, and each time it forgot the person. Now, during Follow: a tap = 15 deg, holding
  keeps turning (0.6 rad/s), it stays in Follow, keeps the person, and doesn't square up for 20 s after. The wall stop still blocks a turn next to something. Owner after the update before this one: "drove decent".
- **14:32: over the ramp, then past the owner, then twitching.** It lost them just after the gate, drove on "the way round" out of sight for 25 s, away from where it last saw them (round a rail), got stuck and swung its wheels at next to
  no speed. Now: the last-seen spot is in plain view and empty, or the way round leads more than 1 m further off = it waits and says so; under 3 cm/s the wheels stay put. Lining up with the gate still took about 9 s with 0.33 m to spare on its right.
- **Follow squares up in open space (owner's choice).** It came at them corner first, 32 deg askew. Nothing within 1 m of it nor of the spot 1 m ahead, same way for 1 s: turns the nearest flat side the way it goes, 45 deg at most, while driving. In a
  1.7 m passage it still only slides. A small turn with Q / E is kept now (under 20 deg used to be undone). Not on the floor yet.
- **14:20-14:21: "stuck and wiggling": it followed a thing, not the owner.** Swapped onto something fixed as they walked past, 'arrived' at 1.52 m and drove at 1 cm/s, which only swung the wheels. The 30 s limit on still targets restarted with
  every new track number. Now: points that were there before the person came = a thing, not taken; the limit goes by place; it sets off only 15 cm past its distance, at 8 cm/s or more. Replay of the four runs of 30 Dec, seconds on furniture:
  191 -> 72, 92 -> 19, 117 -> 20, 102 -> 54 (most of the rest is the owner standing still).
- **It no longer turns to follow (owner: a desk can't turn in tight spaces).** With two LiDARs Follow and tap-to-go slide any way and keep the heading; left/right arrow keys slide too, only Q/E turn. At a gate it may square up
  by an eighth of a turn at most. One LiDAR = as before. Pretend room, led round a square: turned 7 deg at most. On the floor (14:24): followed 5.7 m, heading within 5 deg.
- **14:10-14:18: front-left wheel: the encoder adapter had come off SPARK 2.** Motor spun, angle frozen, all wheels only crept. Back on = fine, no new zero needed. New check in `spark_can.py`: motor turned 4 turns and the angle < 5 deg = stop, names
  the SPARK. On today's CAN logs it flags only that wheel, within a second. TODO: secure the four adapters; check the new SPARK holder leaves room for them.
- **14:04-14:06: rocked left and right on the spot for 25 s**: a bump mark (too low to see) ahead, things ~1 m to each side, so each side ran out in turn. Now two swaps in 8 s = boxed in: it plans a route on the map round walls,
  live LiDAR points and bump marks, carries on up to 25 s without seeing the person, or stands still and says so. Pretend pocket: 54 swaps before, at most 2 now, and it gets out (`tests/pi/test_boxed_in.js`).
- **14:00: a tote and a wall fooled it too.** With a floor plan it now lines up ONLY at the plan's gates.
- **First real try of that (13:56): it took a gap between things in the field for a gate** and stood 33 s in front of it, after bumping twice into something too low for the LiDARs (it backed off by itself both times). Now: away from the plan's gates both sides must be
  a solid wall of 40 cm; at a drawn gate (one side is only a post and the folded leaf) less will do; no headway for 3 s = gives up and follows as usual. Both recordings replayed: the gap is ignored, both gates are found.
- **Follow lines up with an opening** (owner's idea, `robot/pi/opening.js`): two pieces of wall in one line, 0.72 to 1.7 m apart, the person beyond: slide to the middle, turn square, then straight through at 0.3 m/s at most. The wall stop still decides.
  On today's recording it finds the gate in 84 % of the scans before it, 1.1 m wide and ~11 cm beside where the floor plan draws it. Simulator: 7 led trips and today's stuck spot, both sides, no contact. A ramp that is not on the plan still looks like a wall.
- **Follow on the office map, to be led over a gate ramp:** the finder placed the robot on the 23 Dec map from one LiDAR turn (0.84, then 0.96 while running). It runs on a COPY, `~/.maxdesk/spaces/Office-1230` (`--space Office-1230 --follow-roll --follow-auto until-stop`).
  `office-plan.json` does NOT fit the raw map on the Pi: it is off by (-5.145, -2.125) m, no turn; shifted, all measured walls match and pi_bench takes the 2 ramps. Main still has the unshifted one. Hands-free now starts STOPPED until Resume. Ramp itself: not driven yet.
- **SPARK MAX holder redesigned** (owner's idea): a saddle over the side rail, one SPARK on each side instead of both on top. Same two bolts, no new holes. 6 mm above the rail instead of 31,
  sticks out 34 mm (bumper bar 39). Whole-desk check: 180 parts, no clashes. Not printed or tried yet; how the wires run is not in the CAD.
- **Battery percent and hours left on the drive page** (`robot/pi/battery_life.js`, from the power recorder's files): 73 %, 4.5 to 10.5 h switched on at 13:3x. By use (200 Wh, 18 W for being on: an ESTIMATE, nothing measures it) and
  by how fast the resting volts fall. Driving hardly counts: ~98 wheel-metres today took 1.1 Wh; resting 12.41 -> 12.37 V in about an hour on. To make it exact: a meter on the battery (`battery.offsetV`) and amps while idle (`battery.onW`, `battery.capWh` in desk.json).
- **Still ~1 s after letting go (owner):** the SPARK helper holds the drive motors to 18 % power = 0.84 m/s, whatever the page's Drive speed said, while the command ran up to 2.2; braking started from the 2.2. Now it
  brakes from the speed the wheels really have, and the page shows 0.80 as the most. `--full-power` lifts the cap: NOT used, owner to decide. The pretend motors now have the cap too. On the robot (run24), not yet judged.
- **Letting go of the keys was slow to stop at high speed:** the page went silent on key-up, so the robot kept the old speed 0.3 s until its dead-man noticed. Now the page says "let go" at once and for 1.3 s more, and the robot brakes at 3 m/s2 with
  the wheels steered. The 0.3 s dead-man stays for a lost connection. Sim and page tested; on the robot (run23), not yet judged by the owner.
- **UWB tracking, robot side (`docs/UWB.md`):** follows only whoever carries a tracker board or, later, an iPhone; COME TO ME button. Laptop only: no boards bought, no iPhone app. The desk's user has an iPhone and a Mac.
- **Quick key changes left wheels pointing different ways, rubbing, until the keys were let go:** the runaway guard in `spark_can.py` (error growing for 0.12 s) switched good steering motors off whenever the direction ran away faster than the wheel. Now it trips only
  if the wheel turns AGAINST the push, and 'stuck' means it got no further than 20 deg in 1 s. If a steering motor does switch off, the robot stops and names the wheel. Hand driving also brakes, points the wheels, then goes (0.2 s longer). On the floor: 15 s of
  quick changes, all four wheels together in the CAN recording, none switched off.
- **USB hub:** its USB 2 half dies while the USB 3 half stays up, so it is the data cable/plug or the hub, not power (a loose black wire at the PDH was fixed too). LiDARs 1 and 2 are straight in the Pi: no dropouts since.
- **Sliding sideways drifted backwards:** the front wheels rolled 6 % faster than the back ones, so over 2 m it turned 19 deg (LiDAR; the wheels saw 8). Now each drive wheel learns the extra power it needs (`DRIVE_KI` in `spark_can.py`), and with `--map`
  the LiDARs hold the heading while it is not told to turn. First floor try: 0.6 m slide, 1.5 deg and 4 cm off. Longer slide still to do.
- **USB hub dropped out again and again while driving (26 disconnects since power-up).** In one of them the LiDAR reader crashed (`termios.error` is not an `OSError`) and the robot stood still for good: fixed, it retries now. LiDARs 1 and 2 must go straight into the Pi.
- **First floor drive of the swerve code: holding forward, the wheels crept 22 deg to the right.** The room direction was held against the heading the wheels report, and that creeps when one side rolls a little faster. Now the robot's own turning only counts while it is told
  to turn (bench program and desk app). Owner on the floor afterwards: drives straight. The USB hub dropped out once more while driving (both LiDARs gone 1-2 s): 1 and 2 belong straight in the Pi.
- **All four LiDARs tested on the Pi through the USB hub** (20 s together: 10.1 turns/s each, no errors). USB serials: 1 front-left 6ccbe6, 2 back-right 145cfd, 3 back-left 349ee7, 4 front-right bae0be. The hub dropped out several times while plugging: tape its cable.
- **Second LiDAR on the bench frame:** from both scans it sits at -0.227, -0.314 m, yaw 180 (3 in past the frame's right side). Start with `--lidar2 <145cfd port> --lidar2-at -0.227,-0.314 --yaw2 180` (a space, not =). The first one saw it as an obstacle, so turning would have been refused: `bench_eyes.js` now ignores the units' own bodies.
- Owner: the desk's feet are **caster bars** (a flat bar under each leg, a wheel at each end), not T-feet with glides (photo).
  `hardware/cad/leg_plate/FIT.md` updated: check what holds the bar on (M8 x 4 assumed), and measure floor -> bottom of the
  leg column with the foot on (caster + bar) for the height on the frame. Measurements still to come.
- **Desk = Humanscale ELECTRIC standing desk with height presets** (owner; likely the eFloat, exact model not yet read off the
  label). Open question raised: its lift needs power while the desk is off the wall (WIRING.md: only 12 V on the desk, no
  mains). Owner to read the label on the desk's control box / power supply (input volts, output volts and amps): a DC brick
  (e.g. 24-30 V) could be fed from the battery through a converter; mains-only = lift only when plugged in at the dock.
  Found since: the plain eFloat's brochure (2016; memory handset with four presets, so it fits) says **120 V wall outlet, 6 A at the start, 5 A average**, underside of the top 26 to 46 in, 220 lb. No battery converter for that:
  suggested to the owner: lift only while plugged in at the dock. Model still to be confirmed from the label.
- **All the ordered LiDARs have arrived** (owner; 4 in all). Printers available: Bambu H2D and X1C; first prints sorted into a folder on the laptop. No CNC or miter saw on the 30th.
  CAD: Humanscale publishes models; the owner may download a STEP file (their site is not reachable from here).
- **15:48, first off/on test of finding itself** (reported by the phone chat, from the Pi's journal; the owner had not moved the robot): started 15:48:01, "Found myself: Refinery, at -15.1, 1.7 m (fit 76 %, where I was left)" at 15:48:05. Before the restart: -15.5, 1.7, 96 %.

## 2026-12-28: CAD for the pieces that had none

- **The desk app notices things the LiDAR can't see** (the gym weights of 23 Dec; only the bench program did). Before: with slipping wheels it pushed a low weight for 25 s and then said "arrived" 4 m away; with
  stalled wheels it blamed a wheel module and ended the trip. Now `robot/pi/stuck_watch.js` compares LiDAR pictures about 1 s apart with what the wheels claim, and `motion_guard.js` tells "all wheels stalled" (pushing)
  from one jammed wheel. The desk stops, backs off 40 cm, remembers the spot for 15 min, goes round. 4 hits in 90 s, or stuck both ways: gives up and says so. On a ramp: one more try, nothing remembered (that would
  shut the gate). The app shows the spot in orange with an x ("I moved it"). By hand it only warns. `tests/pi/test_unseen.js` (in verify). Simulator only. Can't tell slipping where the LiDAR sees nothing ahead or behind
  (bare corridor), and a turn on the spot is only stopped once parked or when driven by hand.
- **Drives like a swerve now** (someone said it didn't, and it was true). The route was a staircase of 45-degree steps with turns on the spot. `glide()` in the brain replaces it by the longest straight slides that fit, turns on the way and
  rounds the corners, checked against the same margin; ramps and gates stay as planned. 23 empty office trips before -> now: turning while driving 13 -> 36 % of the time, change of travel direction 350 -> 200 degrees a trip,
  21.8 -> 18.6 s, all arrive, no contact. It also drives in at the angle it parks at. Simulator only. `tests/pi/test_glide.js`. The bench program: next entry.
- **Bench tap-to-go and driving by hand are swerve too now** (simulator only). By hand, forward + turn together went round in a circle, because "forward" turned with the robot. Now the direction is kept across the room while the stick is
  held (let go: the front is forward again): 8 s of both = 4.1 m along, 13 cm off the line, 227 degrees turned. Tick "Steer like a car" for the old way. In the desk app letting go of the stick also cancelled a turn still held, and there were no keys;
  the bench page took one button at a time: now a thumb circle + Turn buttons, any keys together. Tap-to-go slides and turns at once and eases its speed: 6 trips, standing still 9.4 -> 4.9 s (one LiDAR) / 0 s (two), travel-direction change ~500 -> ~325 / ~370 degrees,
  all arrive, no contact. With one LiDAR it still turns first towards a spot more than 100 degrees behind: it can't see there. Follow is unchanged (faces you, drives straight: the owner's wish of 23 Dec). Tests in `test_two_lidars.js`, `test_glide.js`.
- **One camera is enough (owner's call, tested):** with a camera fitted the desk now goes camera side first by itself (`camLead = 2`) and turns early in each move. 23 trips: ran into a 5 cm weight 1 (was 9), an 18 cm box 0 (was 7), empty trips 23 of 23.
- **Side rule in the safety stop:** gliding past things at shallow angles showed a hole (`test_real_lidar_bench` caught it): a point beside the rear half could be approached. Now the desk moves sideways towards something slower the closer it is, not at all under 4 cm.
- **Four LiDARs and the depth camera together (simulator, recorded office; camera not bought):** `robot/pi/low_sight.js` finds low things in the camera's picture and remembers them, the planner and the safety stop use them; the pretend
  robot has a pretend camera, the desk's legs, and 4 units at their real heights. 23 trips, one thing on the route. Ran into a 5 cm weight: 4 LiDARs 23, + camera 17, + camera side first 9. 18 cm box: 23 / (not rerun) / 7. 12 trips with a table:
  2 low LiDARs alone touch it in 3, all four in 0; a table top under 4 cm thick, in between the beams' heights, is still touched (3 of 12). Why the camera alone helps little: it looks out of one long side, and the desk went that
  way only about 13 % of the time (8 trips). `hwCamLead(1)` makes the planner prefer it: OFF by default, it failed 1 of 23 empty trips at the narrowest gap; stronger (2) hits less but failed 3 of 12.
  The first version narrowed gaps (stereo blur on walls): squares by a LiDAR hit are now left out. `tools/sensor_mix_office.js`, `tests/pi/test_low_sight.js`. Misses strips under 2.5 cm. The OAK-D driver itself is not written.
- **"The short walls leave no opening" at an open gate: fixed.** Seen from the side and 3-4 m off, only 6-8 LiDAR dots land on a gate's ramp, and `ramp_sight.js` wanted them to cover 60 % of it: 62 cm in one scan, 65 in
  the next, 63 needed. Each miss put the ramp back as something in the gate. Now the gaps between the dots count at both ends. The trip that failed 1 in 4 arrives 8 of 8, 8 other gate trips too; a box or legs on the
  ramp close by are seen as before. Not solvable in code: a LiDAR within ~1 cm of the ridge's height can't tell the ridge from a shut gate (28 % of views): mount it clearly lower or higher.
- **The bench program did not know about clear walls.** Recording a drive for a 3D video, `pi_bench`'s tap-to-go went straight through the field's clear panels (the LiDAR sees through them; only the app read
  the floor plan's short walls). Now `planRoute` takes `barriers` and `ramps` (through a gate only along its middle) and the wall stop holds at the measured ones. Simulator: 5 routes, 10 trips, all by the gate,
  at least 15 cm clear, no contact. Needs `office-plan.json` next to `office-map.json` on the Pi. Video (local, not in the repo): `bench-frame-drive-3d.mp4`.
- **Ramps.** Owner: on the robot it said "too close" at a ramp and stopped; the ramps are the gates of an FRC field (AndyMark am-2800). Cause: the low LiDAR reads the slope as a wall and even
  learns it into the map. New `robot/pi/ramp_sight.js` (app and pi_bench): a drawn ramp's straight line is not a wall; legs, boxes and, for a LiDAR above the ridge, a closed gate still stop it.
  The planner now drives a gate's exact centre line (it got stuck beside it before). Local floor plan corrected: clear panels either side of each gate, 41.5 in opening (2026 field drawing), and the field's left end moved to where the scan and the drawing agree.
  Simulator only: real-height ramp, 5-15 cm LiDAR, crossings within 4 cm of the middle, no contact. An object just past a gate made it stop and back over the ramp: it now steps aside
  as soon as the wheels are off (`lanePen`, `RAMP_RUN` 23.4; turning and parking still wait for `RAMP_TURN` 26). `test_spaces.js` waited too little for a file (failed now and then, before this too): fixed.
- Designed: under-desk LiDAR bracket, E-stop holder, charging socket + grip (Powerpoles and a spare bumper switch), bumper units with sliding bars, leg plate
  (draft, waiting for the owner's measurements), and the whole desk in one STEP file. Computer checks only; nothing printed.
- Pictures redrawn with a real 3D renderer, outlines and labels (owner: pieces blended together). Parts unchanged; `shade()` in `hardware/cad/cadkit.py`.
- Belly pan changed to 1/4 in polycarbonate (owner); leg plates stay aluminium. Told the owner the desk will sit higher on the frame; measurements to come.
- G-code for the belly pan on the owner's AltMill (gSender): test piece, holes, outline. A separate checker compares the finished files with the drawing. Not run on the machine.
- The clash check covers 99 parts and finds none; tried with planted mistakes, it named each one. Wires, the desk's crossbeam and most bolts are not in it.
- Parts list (Google Sheet) brought up to date with the new pieces: 11 new rows, longer rivets, polycarbonate instead of aluminium, prints and overview. Totals in NEXT-SESSION.
- Parts list sorted for the owner: buy now (yellow) on top, bought and not needed at the bottom. Owner chose the thin 1/16 in wall frame tube; the listed 2 in crush sleeves were too long, now 1-7/8 in.
- Owner asked where the crush sleeves go; checking REV's drawing showed the modules' tabs were missing from the CAD: cut list too short, pan corners and SPARK holders clash. Warnings added; fix pending.
- Fixed: tabs drawn, frame 43-1/2 x 30 in (owner accepted), new cut list, belly pan and G-code, SPARK holders and bumpers moved, robot frame size. Clash check: 180 parts, none.
- Owner prints the crush supports and tube plugs instead of buying them: `hardware/cad/tube_inserts/`. The bolt check caught the leg plate on a plug pin; pins moved. Not printed yet.
- Second LiDAR in `tools/pi_bench.js` (`--lidar2`) and a simulator that compares one with two (`tools/two_lidar_sim.js`). Blind wedge taken from the 23 Dec recording. Simulator only; not run on the robot.
- Same comparison in the owner's recorded office, as a page to watch (`tools/two_lidar_office.js`; the page itself is not in the repo).
- Saved Places ("My desk") in the real desk app: save where it stands, tap the name to send it back onto that spot. Laptop only, not on the robot.
- Found on the way: C1 holes are 43 mm apart, not 40.6; belly pan got 6 more slots; side bumper units share a bolt with the SPARK holders; the tower
  guide had the LiDAR's 0 mark the wrong way round.

## 2026-12-24: planning; belly pan and camera mount CAD; office map in the real app

- **The real desk app can now use the recorded office map** (owner asked; laptop only, not run on the robot). It tidies the map, finds
  itself from the LiDAR, plans round the real walls and keeps the map up to date. Details in NEXT-SESSION.
- **The map now looks like the office in the owner's video:** a drawn floor plan with names over the scan, on the phone and laptop.
  Clear panels and the low rail now count as short walls (owner): the desk goes round by the openings, and crosses the ramp in each opening straight and square. Laptop only, not on the Pi. Things too low for the LiDAR (lumber, frames, ramp) are placed by eye.
- **Tidy map drawing** (owner: "still rough and just a lot of dots"): the app draws the scan as clean straight lines, on the floor plan and in 3D, and joins the live
  laser hits. With a drawn plan, only things the plan doesn't show appear, as soft patches. Picture only: the desk still steers by the full scan ("Show raw scan").
  Part of the cause: an older demo still held port 8787. The demo now moves to the next free port and says so.
- Owner is happy with the tidy map. **New: this office is one of two spaces the desk will drive in.** Next visit: new video and another mapping drive (steps in NEXT-SESSION).
- **Owner: people move the desk between the spaces by hand** (steep ramp and elevator are too much for it). So: one map folder per space and a picker in the
  app (`robot/pi/spaces.js`, `pi_bench.js --space NAME`). Tests pass, laptop only. How well swerve wheels roll by hand is not tested.
- Messy scan: the fans came from rays slipping through gaps and from drawing things over 6 m away. Now cut from the saved map, and
  neither the app nor `pi_bench.js --map` draws past 6 m any more. A moved chair no longer leaves a ghost that pulls the position.
- Tested on the owner's office (map recovered from the 23 Dec picture) with a pretend desk: summons arrived with no contacts and
  position within 7 cm; one run with 12 extra boxes got boxed in and said so. "Where am I?": 0 wrong answers in about 2,000 tries; with a lot of furniture
  moved it often says "can't tell", on purpose. On the real recordings only runs 5 and 8 were placed (they agree); 4, 6 and 7 were not.
- Bug found and fixed on the way: map work inside the wheel loop stalled it for up to 0.4 s. It has its own core now.

- **Decided (owner):** keep the four RPLIDAR C1s; add a front depth camera angled down for bumps and low things. Picked: Luxonis
  OAK-D Lite ($269 at Luxonis). Pi 5 support NOT confirmed yet. Software for it not written.
- **Belly pan CAD** (`hardware/cad/belly_pan/`): DXF for the CNC, STEP, drawing, layout, printed cradles and trays. Clash checks
  pass and the DXF reads back right. Nothing cut or tried on real parts. The PDH's bolt holes are broken off (owner): it sits in printed cradles.
- **Camera mount CAD** (`hardware/cad/camera_mount/`): two prints, tilts 30-55 degrees, under the front edge of the desk top.
- **Mistakes found in our own guide, fixed:** (1) the Pi was fed from the PDH, behind the E-stop contactor, so the E-stop would have
  cut the Pi: feed it from before the contactor, with inline fuses. (2) WAGO 221-613 is for 20-10 AWG, CAN wire is 22 AWG: use
  221-412 / 221-413. (3) 1/2 in pan bolts are too short: use the 1 in ones the owner already has.
- **Sheet updated.** Also found: its 10 A charger was too strong for the battery (MK ES17-12: 5.4 A at most). Now a 5 A one.
- **`docs/WIRING.md`** written: one page with diagram, wire table, CAN order, checks, charging. Not tried on the real desk.
- **Camera (owner):** test it on the bench frame first, then move it to the desk top; no post. `camera_frame_base` bolts flat on the front rail, same cradle. Clash checks pass; not printed.
- **Power data:** the floor-driving recordings hold LiDAR and position only, no volts or amps. Only the Dec 9-10 test on blocks has any.
- **Power recorder** added to pi_bench and desk.js (one line a second), **`tools/bench_app.js`** (real app on the bench frame) and `docs/BEFORE-DISASSEMBLY.md`. Laptop tests pass; not run on the robot (Pi was off). Simulated app with one LiDAR: 6 of 6 trips arrived, no contact, but the sim has no blind spot, so blocks only.

## 2026-12-23: CAN HAT on the Pi 5

- **CAN HAT and USB hub arrived.** HAT = Waveshare 2-CH CAN FD HAT, isolated (MCP2518FD x2, NSi8242). From the owner's
  photo: 40.000 MHz crystals, VIO jumpers on 3V3, CAN_0 = SPI0 CE0, INT GPIO 25 (not a safety pin).
- USB hub (VIA Labs USB 3 hub) seen; the C1 on hub port 4 kept its by-id name, and the desk app reconnected by itself.
  Pi powered from the laptop for this: 4.92-4.96 V, never throttled (use the real supply for motor tests).
- `hat_check.py --setup --int 25 --osc 40000000`: added `dtparam=spi=on` and
  `dtoverlay=mcp251xfd,spi0-0,oscillator=40000000,interrupt=25` (old file kept as config.txt.bak-before-can).
  After reboot: "MCP2518FD ... o:40.00MHz ... successfully initialized", can0 there.
- Loopback (no motors): 50 frames sent, all back, 0 errors. can0 now comes up at 1 Mbit/s at every boot
  (/etc/systemd/network/80-can0.network). Nothing on the bus yet (SPARKs not wired), as expected.
- hat_check now warns when can0 is up by hand but would be down after a reboot (it skipped that file after the
  loopback test).
- **Wired to the SPARK chain** (CAN_0 H yellow, L green, G empty, 120R ON; roboRIO off the chain). At first SPARKs
  2 and 8 were silent: two loose 12 V connectors, found and fixed by the owner. Then **all 8 SPARKs + PDH (id 8)
  answer, 0 bus errors.**
- **Zero-motion enable test PASSED** (`tools/can/fw25_enable_test.py`): 7182/7182 frames sent, all SPARKs 0 duty 0 A,
  0 errors; the owner saw the lights go blinking -> solid during ENABLED -> blinking after. **Firmware-25 SPARKs
  accept the Pi's heartbeat with no roboRIO** (the big unknown). Nothing moved.
- **Readout shows no angles ("--"):** after a power-up with no roboRIO, steering SPARKs send 46/0, 46/1, 46/2 but
  NOT 46/5 (absolute encoder); drive SPARKs send only 46/0, 46/1. In the 25 Nov capture 46/5 was already on from
  the start (set up before the capture began), so the capture doesn't show what switches it on. Tried (no motion):
  REVLib's 1/0 query (0200FFFF) -> the SPARK answers 1/1 0002002300 (steer) but nothing changes; the fw24-style
  status-5 period (class 6 idx 5, 20 ms) -> no answer seen because the bus went quiet (robot power off).
  Parameters module-test sets: drive 2,6,52-55,59-61,112,113,127; steer adds 9,13-15,19,20,139-141,149-151,196,197.
- **The "bus went quiet" was the HAT, not the robot:** at 534 s the driver logged `mcp251xfd ... CRC read error`
  (SPI between Pi and HAT) and stopped; the LiDAR also re-connected at 638 s. Something got bumped while the board
  was handled. `ip link set can0 down` + `up` brought it straight back (1796 frames / 2 s). If it happens while
  driving, the SPARKs stop by themselves (no heartbeat), but the desk app should also notice can0 going silent.
- Retried fw24-style status-5 period (class 6 idx 5, 20 ms) on SPARK 2: it is echoed on the bus, but 46/5 still
  does not come. Not that.
- **FOUND the switch (294f975):** REV-Specs `can-frames/spark-frames-2.1.0` lists class 1 index 0 = "Set Statuses
  Enabled" (u16 mask, u16 on bits). `cansend can0 02050402#20002000` turned SPARK 2's status 5 on (0.0 rad). The
  roboRIO's 0200FFFF only touched status 1. spark_can.py (fw25) now asks for missing statuses itself (drive 0,1,2;
  steer 0,1,2,5), only after 1 s with no roboRIO heard, and again if a SPARK reboots. Pi tests all pass on the Pi.
- **Readout works with no roboRIO.** Wheels pointed forward by hand, bevel gears to the left (seen from the back):
  robot 357 / 5 / 357 / 4 deg (raw 267 / 5 / 177 / 94). The jig zero is intact; the 3-5 deg is hand alignment.
  Kept the standard offsets (FL -90, FR 0, RL 180, RR 90 in desk.js; pi_bench zeroPointsDeg 90/0/180/-90).
  The owner can't fit the jig with the module covers on; not needed.
- **FIRST DRIVE BY THE PI (no roboRIO, no Driver Station), on blocks:** pi_bench Self test PASS on all 4 modules
  (steering 0/90/180/270/0 within 0.2-0.9 deg; drive +/-10 % = 17.6-18.1 motor turns each way), then Joystick mode:
  the owner says it drives perfectly. Seen: driving forward, some wheels not quite straight (jig zero 1-5 deg off).
- **Fine zero (f698a25):** `node tools/pi_bench.js --firmware 25 --save-zero` with the wheels lined up by hand
  (straight edge along each wheel, parallel to the rail; bevel gears left from the back) saved ~/.maxdesk/desk.json
  modules angleOffsetDeg FL -88, FR -1.1, RL 179.8, RR 89.1 (changes 2.0 / 1.1 / 0.2 / 0.9 deg from the jig pattern).
  Readout now 0/0/0/0. pi_bench reads them too. Known bug: pi_bench hangs on SIGTERM (Xbox reader), needed kill -9.
- **Load test, Pi 5 (owner driving with the Xbox controller for 90 s, real SPARKs via pi_bench, AND the full desk app
  = maxdesk-dryrun with the real LiDAR, at the same time):** Pi heartbeat to the SPARKs every 10.0 ms (99 % within
  10.2 ms, worst 14.5 ms; they stop at 100 ms), 8916 heartbeats + 71344 duty commands; desk app steps avg 1.4 ms,
  worst 7.2 ms of 16.7, 0 over budget; CPU 10 % of the 4 cores on average (max 26 %); 46-50.5 C, never throttled
  (90/90 samples 0x0). **The Pi 5 has lots of headroom for driving + the app.** (Pi powered from the robot battery through its 5 V converter.)
- **Bug found by it (ee75af5):** the USB hub re-connected 51 times in 50 min; after one, the C1's ttyUSB0 vanished,
  os.read returned b'' forever and lidar_rplidar.py spun at 90 % CPU without reopening ("LiDAR not sending"). Now EOF
  closes the port and it reopens once a second (test added, passes on the Pi). The hub dropouts themselves are a
  hardware/power question (owner to say what powers the hub).
- **USB hub now powered from the PDH:** the hub has a VIN input rated DC 7-36 V, so it's wired straight to a small
  PDH channel (the roboRIO's old one, red 10 A fuse), with the A-to-A cable for data only. 3 LiDAR restarts: 11
  dropouts in one 5 s burst on the first start (error -71 = bad data link: check the A-to-A cable), then none on the
  next two or in 75 s steady (before: 62 in ~70 min, a burst every LiDAR start). The Pi runs from the robot battery via
  a 5 V converter, so the breaker turns the Pi off too: `sudo shutdown now` first, then the breaker (SD card).
- **First room snapshot (tools/lidar_room.py, 0f8a864 + fix):** desk still on blocks, the front-left C1, 20 s = 203
  turns. Clear room outline: nearest steady thing 1.51 m ahead of the 0 mark (the owner's side), 3.00 m right, 4.05 m
  behind, 3.03 m left. SVG map in Downloads/MaxDesk-main/recordings/room-2026-12-23_132217.svg (not on GitHub); the
  owner is to compare it with a photo of the room. Fix: a spot counts as hit if it or a next-door 3 cm spot was (far
  walls were drawn as 'only sometimes'), and the view zooms to 93 % of the steady spots.
- **Follow mode on the REAL wheels (f0f19db):** pi_bench mode 5 "Follow" steers every wheel at the person
  bench_follow picks (hold RB; turning only unless --follow-roll). The owner asked for no controller: --follow-auto N
  = hands-free, turning only, stops itself after N s. Ran 180 s with `--follow-lidar <C1 by-id> --mount low_fl --yaw 180
  --follow-auto 180`: picked the owner within seconds and kept the same person (#1) the whole walk, 0.5-2 m all
  round; wheel angles within ~3 deg of the person's bearing (e.g. 128 deg -> wheels 128, -34 -> 327). Owner confirmed
  the wheels pointed AT them (mount low_fl, yaw 180 is right).
- **Laptop controller (f72c0a6):** `pi_bench --pad web` + `ssh -N -L 8792:127.0.0.1:8792 maxdesk@maxdesk5.local` +
  http://localhost:8792 (Gamepad API). 0.3 s deadman. Seen: a hidden/background tab sends once a second, so it
  connects/drops every second: keep the tab in front.
- **Front-left wheel wouldn't steer:** SPARK 2's absolute encoder (46/5) read exactly 0 (pos and vel, no jitter);
  the others read normally. Reseating the motor sensor cable and the encoder cable didn't help; **a new "rainbow"
  encoder cable fixed it** (raw 75 deg, normal jitter). Spot it next time: Readout raw exactly 0 that never changes.
- **LiDAR wall stop in pi_bench (5d2b2ee):** Joystick/Cart slow from 1.0 m and stop 0.3 m before anything in the
  direction of travel; no spinning with anything within 0.3 m of the corners; LiDAR silent 0.5 s = no driving. The
  owner had driven into walls (the bench program had no LiDAR at all before). Bench LiDAR is on the FRONT-LEFT corner
  of this frame: `--lidar <by-id> --yaw 180 --lidar-at 0.216,0.216`. Check on the floor: table 0.84 m ahead and a
  wall 3.2 m behind, seen in the right directions. The 'nothing rolls' test checks had read a missing field and could
  never fail: fixed (velocityRpm).
- **Floor testing, late evening:** ramps/plates seen as walls (PUSH override + slide buttons added), Places, Drive speed
  up to full, slide-instead-of-turn, stuck detection for things the LiDAR can't see (gym weights), map picture
  compressed after arrow keys stuttered. Commits 4619278..08b259f; 08b259f not yet running on the Pi.
- **Office map + summon (evening):** hands-free Follow (`--follow-auto until-stop`, only while a page is open), phone
  page with a code, arrow keys / Tab on the page, Follow fixes from replays of recorded runs (room-frame tracking with
  odometry, instant re-take, turn toward where you went, go round things), speed buttons, people map with tap-to-follow,
  SUMMON (tap a spot), and the office map (`--map`: robot/pi/slam.js scan matching + map_plan.js A* routes). Replay
  of run8 (13.5 m, 448 deg): crisp map; wheels alone drifted ~40 deg. On the Pi: ~20% CPU. Owner asked why UWB
  wasn't on the parts list: it is in PLAN.md as optional "come to me" but was never added to the BOM sheet; owner
  said not yet. 52929de.
- **First floor driving (laptop controller, wall stop):** drove into a whiteboard stand: the LiDAR had been turned to
  face FORWARD but pi_bench still had --yaw 180, so the room was mirrored (the board ahead looked like 'behind').
  Now `--yaw 0 --lidar-at 0.216,0.216` (LiDAR on the front-left corner, low on the module). Added LB+RB = override
  the wall stop at half speed (15dc10e). Laptop page fixed (a raw newline broke its script; test added, 18ca60b).
  USB hub dropped 12 times while driving (motor noise on the A-to-A data cable?): the LiDAR is now straight into a
  Pi USB port. **Whenever the LiDAR is moved or turned, the --yaw / --lidar-at must change with it.**
- Then the whole CAN bus went quiet (all SPARKs blinking = powered but no CAN; Pi: ERROR-PASSIVE, tx errors, no ACK):
  a break in the CAN wire, found and fixed by the owner. All 8 SPARKs + PDH back.
- Live LiDAR view (tools/lidar_view.py) shown to the owner; the Pi's address changed to 10.3.12.134 (use maxdesk5.local).
- **Next:** find how REVLib 2025 turns on status 46/5. Simplest proof: roboRIO back on the chain, Pi listening from
  the moment the roboRIO boots (candump), run module-test once, then unplug the roboRIO and see if 46/5 keeps coming.
  Fallback: steer from the motor encoder (46/2, already sent) after one absolute read.
- **Next:** wire CAN_0 H/L to the SPARK chain (roboRIO off the chain, 120 ohm on at the HAT end), battery on, frame on
  blocks, `python3 tools/can/hat_check.py`: SPARKs 1-8 should answer. Then the zero-motion enable test.

## 2026-12-19

- CAN HAT and USB hub **not here yet** (were due 18 Dec): CAN day waits. Owner checked the corners (caps/bolts): fine.
- Owner tightened the terminal HAT standoffs.
- Pi 5 password set by the owner (`sudo passwd maxdesk`, typed only in a terminal; `passwd -S` = P, set 2026-12-19). SSH stays key-only.
- **Two frame versions in the software** (`robot/pi/frames.js`, d647516): `"frame": "new"` (default: 43-3/8 x 30,
  wheels 39-7/8 x 26-1/2 in, low LiDARs over the FL/BR modules, bay 19 in deep) and `"frame": "current"` (the old 48 x 30
  plan's numbers). desk.json "frame", `pi_dry_run.js --frame`. Found on the way: from the new LiDAR spots a 6 cm chair
  column reads 6.2-6.6 cm, over bay watch's 6.5 cm limit, so it is taken for a leg (desk refuses: the safe side).
  Measure the real chair's column and set "bay": {"columnMax"} (the test chair is now a 5 cm bare column).
- **LiDAR on the frame, first real tries** (afternoon): C1 on the front-left corner. Nothing within 0.4 m (no
  "ignore" needed); out to 1 m only 193-220 deg (its own angles) up to 1.05 m. Its 0-degree mark faces YOUR side
  (where you sit), so yaw = 180 deg (measured with the owner standing straight out from the middle of their side).
  Follow-me first locked onto a still bag, then (empty room, 10 min) onto two still things 2 m out whose outlines
  merge and split (followed 87% of the time). Fixed (693f8f6): only a smooth, steady walker is picked (0.3 m in the
  last second, no jump over 0.25 m per scan, fairly straight). Replay of a 90 s empty-room recording: only two real
  people walking past were picked. Pi: about 1% CPU, 41-43 C, never throttled. **Still to do:** the owner's walk
  test with the fix; the full Pi test run (cut short when the Pi was unplugged). The Pi is back to normal after a
  restart (maxdesk-dryrun starts; bench follow was a one-off). Run it again with `--mount low_fl --yaw 180`.
- **Bench follow-me** (c53626d): `robot/pi/bench_follow.js` + `tools/bench_follow.js --lidar <port>` (web view :8791,
  PRETEND wheels until the CAN HAT): nearest person within 3 m, wheels point at them, roll past 1.5 m (0.3 m/s cap),
  keeps the same person, lost = hold. 7 tests. On the Pi 5 (Linux): frames, bench follow, swerve, LiDAR bus, safety
  inputs tests all pass. **Not yet tried with a person walking round the real LiDAR.** verify.sh laptop: 44 pass, the
  usual 7 Windows-only fails. Run it: `sudo systemctl stop maxdesk-dryrun`, then `node tools/bench_follow.js --lidar
  /dev/serial/by-id/usb-Silicon_Labs_CP2102N...`, open http://10.3.29.182:8791, start the service again after.

## 2026-12-18

**Day summary:** Pi 5 finished and tested (stress test on its own power, real LiDAR, LiDAR view, all 6 safety inputs);
SPARK MAX holder for 2 SPARKs designed; frame redesigned and confirmed at 43-3/8 x 30 in (legs straight onto the side
rails, cut: back rail 35-7/16, side rails 22 x2, cross brace 41-3/8); leg column 2 in wide; guide, parts list, drawings
and 3D views all match. 3D build view: https://nmin217.github.io/MaxDesk/docs/3d/build-view.html ([`docs/3d/build-view.html`](3d/build-view.html)), desk model:
[`docs/3d/desk-model.html`](3d/desk-model.html). Log put back in newest-first order (14-18 Dec had been added at the
bottom). Next: CAN HAT.

- **Pi 5 set up as far as it goes without the CAN HAT.** `apt full-upgrade` (after NTP synced: the Pi 5 has no
  battery-backed clock, so apt's signature check fails until then); latest code; `node robot/pi/desk.js --sim` prints
  "Running."; gpiozero + lgpio import. `bash scripts/verify.sh` on the Pi 5: **48 passed, 1 failed (Java, expected)**,
  including "pi lidar python" with the 2026-12-14 change to `lidar_rplidar.py`.
- **Bench auto-start:** `robot/pi/systemd/maxdesk-dryrun.service` + `install.sh --dry-run` (installing one turns the
  other off). Installed on the Pi 5; reboot test: the phone app answered ~30 s after `systemctl reboot`. Supply
  5.04 V, throttled=0x0.
- **Pi 5 timing (`pi_dry_run.js --seconds 120`, demo driving):** after warm-up step avg **1.3-1.5 ms** (Pi 4: 2.9 ms,
  laptop 0.8), worst 6.6-13 ms, **0 steps over budget** after 30 s (first 30 s: 5 over, worst 36 ms: warm-up), CPU
  11-23 % of one core, memory flat ~204 MB. 40.6-41.7 C, throttled=0x0, supply 4.98-5.06 V.
- **Fan:** at 40 C the Active Cooler is off by design (the Pi 5 starts it at ~50 C; pwm-fan, state 0/4, 0 rpm). A
  test forcing it on (pwm 100 then 255) **restarted the Pi** (no persistent journal, power_reset 0, throttled
  clean after). `usb_max_current_enable=0`: the supply did not negotiate 5 A. Suspect the supply browning out when the
  fan starts at full speed; not repeated. Ask what powers it (charger, laptop port, the power module).
- **Fan works:** gentle test on the laptop supply, pwm 40/255 -> 1154 rpm, 60/255 -> 2011 rpm, supply stayed 5.03 V, no
  restart; back to automatic (thermal control). The Pi 5 is powered from the **laptop's USB-C port**: too weak for
  5 A, so full fan speed (or USB devices) can brown it out. Owner to get a 5 V 5 A supply (official 27 W, or the Pi
  power module from a 12 V adapter).
- **Pi 5 extras:** time zone America/New_York (was London); Wi-Fi power save off for "Building 21" (from the next
  connect: snappier app/SSH); **logs kept across restarts** (`/etc/systemd/journald.conf.d/50-maxdesk.conf`,
  Storage=persistent, max 50 MB; Raspberry Pi OS keeps them in RAM only by default), so the next unexplained restart
  can be read with `journalctl -b -1`. Bootloader update available (2026-09-25 -> 2026-12-02): **left for the 5 A
  supply** (a power dip while it writes is the one way to hurt the bootloader). The old "MaxSwerve" Wi-Fi entry is
  kept (harmless). Password still locked until the owner runs `passwd`.

- **BOM updated (Google Sheet + docs/Summon_Desk_BOM.xlsx):** 'Buy outside' Got it? = Yes for the Pi 5, cooler, microSD,
  5 A cable, terminal HAT, tall headers (Buy 2, owner has 8). New 'Order now' rows: M2.5 17 mm standoffs (2 packs of 4,
  Pimoroni). Buy outside $1,041.86 -> $1,052.81; buy-now
  totals extended to the new rows. '3D prints': real file names for the Pi mount + roof, LiDAR towers (+ nut_slot_test),
  corner caps (2 plain + 2 LiDAR), and the bolt lengths.
  No bench supply after all: the laptop USB-C port is temporary, the desk's 12 V -> 5 V 5 A power module powers the Pi
  5 (do the bootloader update once it's on that). Received rows turn green on both Buy tabs; LiDAR 1 of 4 in hand.
- **Tower nut roof:** the owner's `nut_slot_test` print: the bolt from below pushed the nut up into the 12 mm bore (the
  nut is 11.4 mm across its corners). Added `NUT_ROOF` = 3 mm ring over the pocket with only the 5.15 mm bolt hole
  (2.1 mm over each flat); checked solid/empty points on the new shape; slot and pocket unchanged. Reprint the tower
  and the test piece.
- Owner: the plain corner caps fit (front-right, back-left); only the LiDAR corners wait for the roofed tower test.
- Corner bolts: REV's 3 in MAXSwerve guide: the plates are held by #10-32 x 2 in SHCS into nylock nuts (owner agrees),
  so every cap/tower corner takes **#10-32 x 2-1/2 in SHCS**. Refinery row: 44 -> 48. FIT.md says so.
- **Nut roof works** (owner, roofed nut_slot_test): the nut slides in and stays put while the bolt threads in. Print
  the 2 towers + 2 corner_cap_lidar.
- **Pi 5 on its real power module** (battery -> PDH -> barrel plug -> 12 V to 5 V 5 A PD module): it negotiates **5 A**
  (`/proc/device-tree/chosen/power/max_current` = 5000 mA, `usb_max_current_enable=1`), 5.05-5.14 V, throttled 0x0.
  Fan at **full speed** (pwm 255) 10 s: 7,900-8,400 rpm, supply 5.05-5.11 V, **no restart** (the laptop port browned
  out here). LiDAR on the Pi 5 (`tools/lidar_one.py --port /dev/ttyUSB0`): 10 turns/s, ~510 points/turn.
  **Bootloader updated** 2026-09-25 -> 2026-12-02 (`rpi-eeprom-update -a`), rebooted, app back on its own.

- **Bench app uses the real LiDAR:** `~/.maxdesk/dryrun.args` = `--real-lidar /dev/serial/by-id/usb-Silicon_Labs_CP2102N...`
  `--real-lidar-range 0.4` (by-id path, survives replugging); maxdesk-dryrun restarted, real LiDAR running.
- **Frame cut list is wrong (found 18 Dec):** REV-21-3005 drawing: module body 3.96 in square, tube clamps between the
  plates (2.00 in apart) and butts the body; 5.24 in includes the tabs along the tube. Rail between modules = frame -
  7.92 in: 48 -> **40 in** back rail, 30 -> **22 in** side rails (plan said 44 / 26). Legs are 43 in OUTSIDE to
  outside (plan assumed centre to centre). Leg rails must clear the module bodies (3.96 in in from each side): waiting
  on the owner's leg-foot width/holes and a check on the bench frame before rewriting ASSEMBLY-GUIDE and the BOM.
- **Desk = Humanscale Float (48 x 30)?** Float manual (humanscale.getbynder.com .../hs-sit-stand-solutions-float-installation-manual.pdf):
  48 in base for 47-60 in tops, 30 in base for 28-35 in deep; each FOOT bolts to its leg with **4 x M8 x 30** machine
  screws (so the legs' bottoms take M8: the BOM's 1/4-20 desk-leg bolts are wrong; feet could come off and the legs
  bolt to the rails). No leg spacing or foot width in it; Sweets lists the small base 46.2 in wide overall. Owner to
  re-measure outside/inside of the feet.
- **Pi 5 stress test (18 Dec):** first run (4 cores + 1 GB) reset the Pi 2 s in (rsts 0x1000 power-on) - the owner was
  fitting the terminal HAT onto the live header at that moment, most likely cause. Rerun on the converter, HAT off: 1-4
  cores stepped then 4 cores + 1 GB for 60 s, lowest 4.94 V, 48.8 C, fan 2970 rpm, no throttling, desk software 0/600
  over budget (worst step 12.5 ms of 16.7). After the reset the supply offered 3 A not 5 A: recheck after a full replug.
  Fit HATs only with the Pi off.
- **SPARK MAX rail holder** (`hardware/cad/spark_max_mount/`, new): tray on the rail's 1 in top face, 62 x 42 x 16 mm,
  side walls 10 mm, ends and top open (ports, wires, LED), 2 zip-tie tunnels, 2 counterbored #10 holes 1 in apart
  (every other MAXTube hole), #10-32 x 2-1/2 in + nylock through the tube. All checks pass. Print 8 (not yet test-fit;
  not on the BOM yet). STL also in Downloads as MaxDesk_spark_max_mount.stl.
- **LiDAR view test (18 Dec):** `tools/lidar_view.py` on the Pi 5 (desk app paused), owner checked it on the phone: works
  (~265 pts/frame, 10 turns/s). Desk app restarted on the real LiDAR. Its start message shows a stale example IP.
- **Safety input test (18 Dec), terminal HAT on the Pi 5:** `robot/pi/safety_inputs.py` with all 6 pins; a wire from
  GND to each terminal: IO5 front, IO6 back, IO12 left, IO26 right, IO27 e-stop, IO4 cord all read OK (closed) and
  tripped when let go. Two brief double-OKs were the wire end brushing IO5 next door. While poking terminals the HAT
  lifted (all its LEDs off, Pi still running) - reseated with power off; tighten its standoffs. Note: safety_inputs.py
  exits when its stdin closes (feed it `sleep N |` to run it by hand).
- **SPARK MAX holder now holds 2** (owner): side by side, 62 x 81 x 16 mm, low wall between (notched over the bolt
  heads), same 2 bolts on the rail centreline, 2 x 300 mm ties over both. Print 4, one per module. Renders added.
- **Desk leg measurements (owner, 18 Dec):** leg columns 44-1/4 in outside to outside, 40-1/2 inside -> each column
  1-7/8 in (~2 in) wide, **42-3/8 in centre to centre** (2-13/16 in in from each end of the 48 in top). Feet: 45 in
  outside, 39-1/2 inside, 2-3/4 in wide, 42-1/4 in c-c (feet come off). On a 48 in frame the columns land 2-5/16 in
  inside the side rails and over the module bodies' inner edge (module body reaches 3.96 in in, columns span
  2-3/4 to 3-3/4 in in from the ends). **Option A (suggested):** narrow the frame to 43-3/8 x 30 in so the side rails
  run straight under the columns: legs bolt down into the side rails, no leg rails; back rail 35-7/16 in, side rails
  22 in, wheel track 39-7/8 in; the top overhangs 2-5/16 in each side. Option B: keep 48 in + separate leg rails.
  Still needed: the 4 M8 hole spacing on the column bottom (do they land on a 1 in wide rail?), and where the
  column sits front-to-back. Don't cut the back rail until A/B is decided.
- **Frame changed to 43-3/8 x 30 in (owner: "do what is best"):** ASSEMBLY-GUIDE section 3 rewritten: side rails run
  under the desk's leg columns, no leg rails / tie plates; cut list back rail 35-7/16, side rails 22 x2, cross brace
  41-3/8 (3 tubes + 1 spare); belly pan ~35 x 11 in between the back modules; legs: feet off, M8 into the column via a
  leg plate (finalise once the column's 4 M8 holes are measured). BOM (sheet + xlsx): tubes 7->4, gussets 8->4,
  tie plates 0, desk-leg bolts -> M8 outside, sheet 12x36. **Fix:** the SPARK holder's bolts go through the 2 in
  height, so #10-32 x 2-1/2 in (model check corrected; 2-1/2 count 48->28, 1-1/2 count 4). 3D build view not updated.
- **Desk 3D model** (`docs/3d/desk-model.html`, also a claude.ai artifact: https://claude.ai/artifact/V1vtV6QN82uamyzxraNEwi):
  the Float desk with every size, measured / worked out / guessed (column depth, column position, foot length, top
  thickness, height range are guesses). For the owner to check before the frame is finalised.
- **Owner confirmed the desk model's sizes (18 Dec):** frame 43-3/8 x 30 in is final. Cut: back rail 35-7/16, side rails
  22 x2, cross brace 41-3/8. Still to measure before the legs go on (not needed to cut): column centre from the top's
  back edge, column depth, its 4 M8 hole spacing (for the leg plates).
  (Owner: the columns telescope, the higher sections thinner; the sizes were taken on the thickest, outer bottom
  section, the one the feet bolt to and that will bolt to the frame: the right one.)
- **3D build view updated** (public artifact 3VZa6rN27kqfwtLT4K1jvQ, owner asked): 43-3/8 x 30 frame, 8 steps, the
  current step's sizes labelled, cut list beside it; source saved as docs/3d/build-view.html.
  Day wrapped up: summary at the top of the 18 Dec section in NEXT-SESSION.
- **3D build view, v2** (owner asked): tap any size label for a thick dotted line with a dot on each end showing exactly
  what it measures ("All lines" shows them all), and a second tab, "The standing desk", with the desk model.
- **Leg column is 2 in wide** (owner; the 1-7/8 was worked out from 44-1/4 out / 40-1/2 in). Changed in the guide, notes,
  drawings and both 3D pages. Frame and cut list unchanged (centre to centre stays 42-3/8, at most 1/8 in out). Owner
  will recheck: column width and depth, out/in or edge-to-edge (left edge to left edge = centre to centre), foot length,
  column centre from the top's back edge.
- **End of 18 Dec.** Next: CAN HAT (steps in NEXT-SESSION).

## 2026-12-17

- **Pi 5 up and running the app.** First boot: its Wi-Fi was set to "MaxSwerve" (not in range); the owner joined it to
  "Building 21" (typed the password in a terminal: `sudo nmcli --ask dev wifi connect 'Building 21'`). Address
  10.3.29.182, has internet (the Pi 4 has none). Clock: `timedatectl set-ntp true` (apt refused signatures "not live
  until" before it synced). Installed git, can-utils, python3-gpiozero/lgpio, Node 22.24 (NodeSource), cloned the repo.
  `node tools/pi_dry_run.js --no-demo` runs (step avg ~1 ms, CPU ~10-20 % of a core). `~/newcode.py` added (pairing
  codes from the bridge's own key). The mirror ran against it (roboRIO ok); real wheels not tried yet.

- **Pi stack over the Active Cooler, fixed in the plan** (`docs/ASSEMBLY-GUIDE.md` stage 1 step 3): the guide had the
  terminal HAT straight on the Pi on the HATs' own standoffs, which would sit on the ~13.7 mm cooler. Now: tall
  header as a riser + 16-17 mm M2.5 standoffs, terminal HAT (wired first), tall header + standoffs, CAN HAT, roof.
  Parts list: M2.5 standoff assortment (16-17 mm) + M2.5 x 10 screws to add; 2 tall headers needed (owner has 8).
- Left open: owner buys the standoffs; measure the terminal HAT -> CAN HAT gap and the CAN HAT's tallest part (roof).

## 2026-12-16

- **LiDAR tower: side slot for the nut.** Fitting the nut in the 2026-12-14 tower was a pain (dropped down a 12 mm bore,
  lined up with the hex blind). The foot now has a slot from its outer face (-x) into the hex pocket, as wide as the
  pocket across its flats and as tall (6.5 mm): the nut slides in lined up and stops over the bolt hole. Checked in
  cadquery: a nut slides from outside to the pocket touching nothing, and turned 15 degrees in the pocket it hits the
  walls. 8.2 / 5.6 mm of plastic each side of the slot; the bolt pulls the nut down onto the intact 2.5 mm floor.
  New `lidar_tower.stl` (also in Downloads), `nut_slot.png`, FIT.md step 3. The caps are unchanged.
- **Pi 5:** Active Cooler fitted. HATs over it need 16-17 mm standoffs + the extra-tall stacking header (the cooler is
  ~13.7 mm tall; 12 mm standoffs hit the fan); the terminal HAT can wait until the bumper wires.
- **Pi 5 card flashed** (64 GB, laptop's USB reader): Raspberry Pi OS Lite 64-bit trixie 2026-12-16, written with Raspberry
  Pi Imager 2.0.8 (installed with winget). `rpi-imager --cli` run elevated works, but shows no output and looks stuck
  (CPU idle) during its verify: wait for it. A raw write from Python was refused by Windows (access denied). The card's
  cloud-init files are ours: `user-data` = hostname `maxdesk5`, user `maxdesk`, the laptop's SSH key only, no password
  (`passwd` on the Pi later), passwordless sudo, Wi-Fi country US, ssh on; `network-config` = the owner's Wi-Fi, typed
  by the owner in Notepad. Originals kept as `user-data.orig` / `network-config.orig`. First boot started, then the
  owner turned it off before it showed up on the network (not yet reached). The owner mentioned "MaxSwerve": the Wi-Fi
  name or a wanted hostname, not clear yet.
- **Nut slot made roomier after a fit test in cadquery.** With a 1/4 in tall nut and a print 0.10-0.15 mm small per
  wall (normal for slots), the first slot left 0-0.05 mm: a jam. Now the tower's pocket and slot are 0.5 mm wider than
  the nut across its flats (`TOWER_NUT_CLEAR`; the caps keep 0.3), 7.0 mm tall (was 6.5; 2.0 mm floor under the nut),
  and the mouth flares 0.8 mm over 1.5 mm. Worst case (6.35 mm nut, print 0.15 small): 0.10 mm side / 0.50 mm top play;
  a nut 0.6 mm off-centre or turned 4 degrees still starts in; in the pocket it can turn only 5.8 degrees. New
  `nut_slot_test.stl` (the tower's bottom 14 mm, 5.8 cm3) to try the real nut first. Both in Downloads.

## 2026-12-14

- **Corner caps / LiDAR tower: nut pockets.** The parts were printed; fitting showed the module's corner fastener is a
  10-32 socket head bolt from UNDERNEATH with a lock nut (0.369 in across flats) in a hex pocket in the module's top
  plate, not a screw from the top. The nut now moves up: a 2.8 mm hex pocket in the plain cap's flat top (a raised pad
  would need supports, the cap prints top-down), a 6.5 mm one in the tower's foot (foot 9 mm; the nut drops down the
  12 mm bore). Tighten from below with a 5/32 in hex key. Bolt 3/8 in longer (plain), 1/2 in (LiDAR corners). Old
  `corner_cap_lidar` prints still fit; old towers need reprinting. Nut height assumed 6.0 mm (not measured).
- Pushed the 2026-12-11 evening work (map walls from the bench LiDAR, next-session notes), cut off last time.
- **Bench LiDAR walls now go away when the thing is moved.** Tested on the Pi: a box held still beside the LiDAR became
  a wall on the phone map. But it stayed forever. Now `skinRays` (tools/bench_lidar.js) also sends a "seen through" ray
  (hit 0, range long) for every 2-degree slice with nothing nearer; a bench wall cell the real LiDAR sees through for
  1 s is wiped (`benchClr` in the sim). Held still it never flickers (each hit restarts the second); an empty scan
  wipes nothing. test_real_lidar_bench.js checks all of it.
- Manual drive passes over map walls: by design, the safety supervisor stops only for what the LiDAR sees right now (a
  map can be out of date); the map steers summon routes. On the bench the held box rides with the pretend desk, so the
  wall it drew is behind it once the pretend desk moves.
- **Distance check (tape measure, C1 on the Pi, `tools/lidar_view.py`):** tape ~18.75 in -> LiDAR 18.7 in; ~23 -> 23.1;
  41.5 -> 41.0; 77 -> 77.2; 90 (sagging tape) -> 91.7. Scan-to-scan spread 1/8 in up to ~3.5 ft, ~1 in at 7.5 ft.
  Passed: within ~1/2 in up close.
- **LiDAR on the laptop:** `tests/hardware/lidar-laptop/lidar_laptop.py` (Windows, pyserial; prints what is straight
  ahead each second and writes latest_scan.json). Windows 11 had no CP2102N driver: the owner installed Silicon Labs'
  "CP210x Universal Windows Driver" (silabser.inf -> Install); it is COM7. `robot/pi/lidar_rplidar.py` now imports
  termios/fcntl only where they exist, so the laptop can reuse its decoder (the Pi is unchanged).
- **What can't it see (all at the LiDAR's height):** black trash bag 16.5 in -> 16.4, every dot. Black glossy tool chest
  24 in -> 24.2, every dot; at an angle, seen solidly out to ~68 deg from straight-on (then a gap: the chest's end or
  the gloss). Glass window 11.5 in -> 11-12, ~3 of 4 dots straight on, ~half to the sides, a few leak through.
  Thin, edge-on: 1/4 in tablet at 7.5 in and 1/8 in polycarbonate at 7.5 in both seen every turn (2-6 dots).
  **Not done:** thin things at ~30 in (the real test: smaller than the dot spacing), low things (below the beam),
  glass at an angle, a mirror.

## 2026-12-11

- **Parts arrived (owner):** 1 RPLIDAR C1, the Pi power module (9-24 V in on a 3.81 mm 2-pin screw plug, so the
  DC barrel plugs aren't needed for it), tall stacking headers (Frienda, 8), DC plugs (5), the GPIO screw-terminal
  HAT, 64 GB microSD. Still to come: the other 3 C1s, the CAN HAT, the rest.
- `tools/lidar_one.py` (+ `tests/pi_python/test_lidar_one.py`): bench test for ONE LiDAR before mounting: turns/s,
  points/turn, nearest thing ahead/right/behind/left of its 0 mark. Step 0 of the README's LiDAR checklist.
- **3D print: MAXSwerve corner caps** (`hardware/cad/corner_cap/`: script, STEP/STL, picture, FIT.md), from REV's
  own model + drawing of the module (owner sent them; the model isn't stored in the repo). Held by the module's corner
  screw (3/8 in longer screw), boss into its recess, skirt 0.5 mm off both outer faces down past the bottom plate,
  round 3 mm lip for the trim. Checked in REV's model: no overlaps, wheel >= 9.6 mm away at every steering angle.
  Same part for all 4. Left open: print one and check; edge trim not ordered yet.
- **3D print: roof over the Pi stack** (`hardware/cad/pi5_mount/stack_roof.py` + STEP/STL/picture): screws onto the
  CAN HAT's 4 corner holes (standard 58 x 49 mm) with M2.5 x 10 screws into the standoffs under it, so only the space
  above the HAT matters (14 mm: the HAT's tallest part must be <= 12 mm). Open sides for wires and air, slots on top.
  Couldn't open the part makers' pages from here (blocked): owner checks the HAT's holes and tallest part first.
- **3D print 1 of the list: Pi 5 mount** (`hardware/cad/pi5_mount/`, script + STEP + STL + picture). 120 x 60 x 4 mm
  plate, 4 posts 6 mm tall on the Pi 5's holes (58 x 49 mm, 2.2 mm pilots for M2.5 screws or the HAT's standoffs), 4
  #10-32 holes (104 x 36 mm) to the belly pan outside the Pi, air window. PETG/ABS, flat, no supports. Left open: the
  owner prints it and checks the fit; next print: battery corner blocks (needs the battery's size).
- **LiDAR setup ready for when the C1s arrive** (owner: "so when it gets here we are good to go"). The steps are in
  `robot/pi/README.md` (LiDARs), in order: port names, direction check, the desk's own parts, line them up, app.
  - `tools/lidar_ports.py`: plug the units in one at a time, it installs a fixed `/dev/lidar_<name>` per USB port
    (`--write`, uses sudo). Tests: `tests/pi_python/test_lidar_ports.py`.
  - `node tools/lidar_check.js --align` (`robot/pi/lidar_align.js`): with the desk still, lines each unit's view up
    with the first low unit's and says how far its yaw / x / y / upsideDown setting is off; `--write` saves the
    corrections into desk.json (backup kept); unsure units are left alone. Pretend test: three planted mistakes
    (7 deg + 3 cm, a backwards 0 mark, one mounted the other way up) all found to within 0.4 deg and 1 cm.
    `--align --sim` shows it. Tests: `tests/pi/test_lidar_align.js` (in verify.sh).
  - App 3D tab: **Colour each LiDAR** button: each unit's points and its puck in its own colour; a wall drawn twice
    in two colours = a mounting setting off. Checked with a unit set 6 deg off (screenshot).
  - What it can't know: where the whole set points (all four turned alike agree). Step 2's box check covers that.
- **Pi speed, round 2 (the other chat's drive data: up to 95 ms steps, 11 % over budget while driving; route
  planning 34-63 ms, map rebuild 13 ms):**
  - The planner's obstacle grids are reused while the room hasn't changed (about half its work). Identical routes:
    parking, boxed, recovery, zones, stop-priority scenarios match line for line.
  - On the real desk (hardware mode) a replan and a distance-map rebuild now run in slices of at most 4 / 3 ms per
    control step; the desk follows its current path / uses the last map until the new one is ready. A new trip, Stop,
    recovery or a moved destination throws an unfinished plan away. The browser simulator still does both in one go
    (identical results). Hardware tests 22/22.
  - Dry run here after warm-up: slowest steps 4-7 ms (were 11-15 ms; planning no longer shows up). The first ~20 s
    are still slow (Node compiling), with the desk parked.
  - Left open: rerun on the Pi while driving with the app and mirror; the position check itself (13-18 ms on the
    Pi) is not split yet.
- **Pi speed:**
  - The position check's distance map is rebuilt only when the map changed (it was every second): parked, 4 rebuilds
    in 90 s instead of ~90. Results identical (drift, recovery, lidar scenarios match line for line).
  - Tried a "faster" position search: it was 20 % slower (V8 already does it well), so it was dropped.
  - The dry run now names what took the time in each 10 s's slowest step (position check, map rebuild, route,
    mapping, pretend room, memory clean-up, motors/app), and whether it was computing or waiting for the processor.
    Here the big steps are in the first ~40 s: Node compiling the big jobs (more CPU than wall time), then <5 ms.
  - The service runs at raised priority (`Nice=-10`); the phone-app server it starts goes back to normal.
  - Left open: run the dry run on the Pi again (`node tools/pi_dry_run.js --seconds 120`) and read the "slowest
    step" lines; that says what the ~28 ms steps are. After `git pull`, reinstall the service for the priority:
    `sudo bash robot/pi/systemd/install.sh`.
- **Standby battery test, started.** Battery checked with a Battery Beak after a week on the shelf:
  - 13.06 V at 0 A, 13.04 V at 1 A, 12.68 V at 18 A, Rint 0.021 Ω, "Good".
  - The PDH reads 12.7-12.8 V with the desk on idle.
  - It rests above the app's standard chart (12.73 V = 100 %), so the app shows 100 % until it drops below that.
    Watch volts. Plan: build this battery's own chart from the test's battery log.
- Battery + wiring resistance for the app's sag correction set to the measured **0.026 Ω** (was 0.015).
- **Pi timing, route planning:**
  - The planner rebuilt its "where does the desk fit, at 8 angles" grids from scratch on every replan: over half its
    time on the Pi. It now keeps a count per cell and only updates around cells that changed (`makeDilator` in the
    simulator).
  - Identical grids: `tests/pi/test_planner_grids.js` compares against the old from-scratch version over 60 changing
    maps.
  - Pi, same conditions, old vs new: slowest route-planning steps 46-139 ms → 20-27 ms.
  - The wall map's export now uses number keys instead of "i,j" text (cheaper).
- **Found: the Pi is UNDER-VOLTAGE.**
  - `vcgencmd get_throttled` = 0x50005, and dmesg "Undervoltage detected" repeating, so the CPU is throttled to
    600 MHz (normal 1.5-1.8 GHz).
  - That is why every timing run today was 2-3x slower than this morning's (step avg 11 ms vs 3 ms). Fix the Pi's
    power supply before judging timing.
- **Fixed: the bridge (phone-link server) used ~85 % of a core**, more than the desk software (38 %).
  - It ran its own full desk simulation at 60 Hz all the time: the stand-in for when no desk program is connected.
  - Once a desk program has connected, that simulation's output is never used (its own comment says so), so it now
    stops.
  - The app still says "not responding" if the desk program goes quiet.
  - Helps the real desk too (`desk.js` starts the same bridge).
- **Pi on a 100 W USB-C charger:** under-voltage gone (`throttled=0x0`), CPU back to 1.8 GHz. Step avg ~3 ms.
  (The swap restarted the Pi: the battery standby test's dry run was restarted afterwards.)
- **Follow me mode** (new): the desk follows one person; LiDAR does the following, the phone says who "you" are.
  - `robot/pi/person_tracker.js`: person-sized blobs (legs within 30 cm, at most 70 cm across) in the low LiDARs'
    points, each with an ID that stays as they walk. Things that never move fade out after ~15 s.
  - `robot/pi/follow.js`: one person within 3 m -> locked on. Several -> the one moving like the phone (walking or
    standing still), else the app asks you to tap yourself. While following, if your ID stops moving like the phone
    for 2 s (it jumped to a stranger), it switches back or asks. Lost: only someone NEW near where you were heading
    is you again; 5 s lost = desk stops, 30 s = follow ends. The desk is summoned after you (plans round furniture,
    parks next to you) whenever you are > 1.4 m away and have moved 0.5 m.
  - App: Follow me button, status line, numbered people on the plan, tap yourself to pick. Simulator tools: while
    following, a tap walks the pretend you there; "Add 3 people near me" for crowd tests.
  - Phone motion needs a secure (https) page: on today's http link it is off and a group means tapping yourself.
  - Tried in the pretend room on the Pi: locks on standing still, follows ~4 m and stops 1.5 m short, in a crowd
    asks and follows the tapped person. Tests: `test_person_tracker.js` (5), `test_follow.js` (9).
  - Not yet on real LiDARs (Friday): real legs and chair legs will need the sizes tuned.
  - Fix: the Pi's pretend room looked like the real desk to the app (hardware-style LiDAR), so Simulator tools were
    hidden and taps didn't walk you. The Pi now sends `pretend_room: true`; a plan tap there places / walks you.
  - Owner tried it: "slow, desk kinda far away; people walking through the desk cause errors". Fixed:
    - The summon slows hard near you (0.25-0.5 m/s at 1.5-2 m), and follow keeps you 1.5-2 m ahead, so it crawled the
      whole time. While following it now only slows when really close (`following` in the simulator).
      Measured: median gap 5.1 m -> 2.6 m in the same walk.
    - No "turn the keyboard side to you" at every stop while following.
    - Lost round a corner: it now goes to where it last saw you (1 s on along your way) and stops there if you
      aren't; before it just stopped after 5 s.
    - Pretend people walked straight through the desk (emergency stops). They now walk round it, as real people do.
  - Still: top speed 0.8 m/s is slower than a normal walk (~1.2 m/s), so on a long straight walk it falls behind.
  - Owner decided: keep the 0.8 m/s top speed for following too (safety for a heavy desk); walk slowly with it.
- **First real RPLIDAR C1 arrived** (also: Pi PD power module 9-24 V in, screw-terminal HAT, tall headers, DC plugs,
  64 GB card). Bench test on the Pi 4 with `tools/lidar_one.py` found two bugs in the desk's reader
  (`robot/pi/lidar_rplidar.py`), both would have hit the real desk:
  - **No data at all, LiDAR "rumbling":** from standstill the C1 answers "scanning" at once but sends measurements
    only when its motor is up to speed. The reader restarted it after 2 s of silence, which stopped the motor, so it
    never got going. Now 6 s for the first measurements, 2 s once it is running.
  - **Turns cut in pieces:** the C1 flags a new turn at ~358 degrees, just before the angle wraps, and the reader also
    split on the wrap, so every other turn lost a 3-5 point scrap (13-18 "turns"/s). The wrap now only counts when
    the turn already has 50+ points (a lost flag is still covered). Test added for both cases.
  - Result: 10.0 turns/s, 508 points/turn, health good, model 0x41.
  - A loose LiDAR wire seems to have reset the Pi twice: unplug the LiDAR's USB before touching its wires.
  - Hand-waving check: steady 10 turns/s, ~510 points/turn, hand seen down to ~5 cm. Left/right mirroring is
    still to confirm once mounted (`lidar_check.js` box test).
- **Simple LiDAR view** (`tools/lidar_view.py`, new): a web page from the Pi (port 8790) showing one LiDAR from
  above: dots coloured by distance, rings, ahead/right/behind/left, a big "closest thing" readout, zoom 1-8 m.
  Read-only. Run `python3 tools/lidar_view.py` on the Pi, open http://10.3.12.134:8790.
- **3D print: LiDAR tower** (`hardware/cad/corner_cap/`: `lidar_tower.stl/.step`, picture, FIT.md section), for
  the front-left and back-right corners. A separate part on the corner cap: column at the corner beside the NEO
  (1.6 mm outside its keep-out), C1 in a snug pocket on top (no screws: owner has no spare M2.5; tape the base if
  loose), 24 mm air gap above the motor (heat), scan at 230 mm. Held by the corner screw (1/2 in longer); its
  foot sits in a 1.5 mm pocket of its own shape in `corner_cap_lidar.stl` (the LiDAR corners' cap) so it can't turn
  (owner didn't want filament pins; M3s have nowhere to grip). Printed upright with supports under the seat.
  Owner measured: motor top ~48 mm above the module top, C1 bottom holes ~1.6 in apart (M3 doesn't fit: M2.5).
  Window height measured (round part 0.91 in up, 0.524 in tall): scan 29.8 mm up the C1; tower rebuilt.
- **Hallway stop test** (`tests/hardware/app-drive-test/hallway_stop.py`, laptop): the bench wheels drive "forward
  down a hallway" at 0.4 m/s (pretend) and the real LiDAR (read on the Pi by `tools/lidar_view.py`, /scan on :8790)
  slows and stops them 0.30 m from the nearest thing in a 0.7 m wide path ahead; drives on 1.5 s after it clears;
  stops if the LiDAR goes quiet for 0.4 s. Uses the 2nd-nearest point (one stray reading can't stop it). Runs
  instead of the mirror (one sender). On blocks the desk doesn't close in: move your hand toward the LiDAR.
  **Bench result:** stopped every time a hand came within ~30 cm of the LiDAR's centre (owner saw 8-9 in from it,
  hand moving in fast) and drove on after the hand left. Owner then hit the Driver Station e-stop: the roboRIO
  needs a reboot before the next run (e-stop latches until reboot).
- **Real LiDAR in the dry run** (`tools/pi_dry_run.js --real-lidar /dev/ttyUSB0`, `tools/bench_lidar.js`): one real
  LiDAR as a model of the whole desk: what it sees within 1.2 m in a direction (0-degree mark = front) is placed that far
  beyond the desk's edge that way, as the "upper" (obstacle-only) layer: planned around and swept-path checked, never
  mapped or used for position, so the real room doesn't fight the pretend one. Front-edge mounting was tried first:
  the pretend desk drove backwards to its summon, so the hand was on the wrong side. Found: the brain's safety lets it
  drive while it can still stop 10 cm short (STOP_GAP), so on blocks (gap never closes) a hand 25 cm out does not stop
  it; move the hand in (stops under ~10 cm). New test `tests/pi/test_real_lidar_bench.js` (in verify.sh: 42 pass).
- **LiDAR left/right check (bench): PASSED.** A laptop at the C1's front-left read ~330 deg; moved a quarter turn
  clockwise (seen from above) to its right it read ~100 deg: the C1 counts clockwise from the top, as lidar_bus.js
  assumes, and the owner's "front" is the 0-degree mark. Something ~0.5 m away at 50-69 deg stays put on the bench
  (motor or cables), so the bench test-3 run uses `--real-lidar-range 0.4`. The Pi restarted by itself ~17:58
  (log cut mid-line; no throttling since): cause not known yet.
- **Test 3 on the bench: worked** (wheels stopped as a hand came close on the side they rolled toward).
- **Bench LiDAR walls on the map** (owner asked): with `--real-lidar`, what the real LiDAR sees in one spot for 1 s is
  stored on the room map (`upToMap` / `hwUpperToMap` in the brain; `benchCell` cells aren't erased by the pretend
  LiDAR's free-space rays and are left out of position matching). `--real-lidar-no-map` turns it off. Test added to
  `test_real_lidar_bench.js` (drawn after >1 s, in the right place, stays). Not yet sent to or run on the Pi: owner
  called it a day; mirror stopped.
- **App battery from the PDH now** (bench program `publishBattery`): the roboRIO's own reading was ~0.4 V low (12.31
  vs the PDH's 12.7-12.8 V). It falls back to the roboRIO's if the PDH doesn't answer. `/MaxDesk/battery` gains a
  3rd number (1 = PDH), and the mirror labels the source. Deployed: the app went 12.36 → 12.52 V.

## 2026-12-10

- **3D tab: walls, objects and people in 3D** (owner asked; they were flat floor pixels and dots). The map's wall cells
  (the Pi's 5 cm surface cells, or 20 cm squares from older software) stand up as blocks, joined into slabs (one
  draw call). They are all 1 m tall: the LiDARs see where things are, not how tall. Each group of "person" points
  (>= 2 within 45 cm) gets a standing figure. Display only. Checked in the demo page (screenshot).
- **Mirror test (from the evening of 12-09):** `tests/hardware/app-drive-test/mirror_link.py`. The real modules on
  blocks (roboRIO, Phone app mode) followed the Pi's virtual desk: manual drive, Summon and Return all worked. The
  owner saw the wheels **twitch / glitch** while driving. Cause: the mirror sent Stop on every read with no new Pi
  state (go-stop-go), plus noisy one-step speeds. Fixed (1eb3e1f): it repeats the last command between posts,
  measures speed over 0.2 s with hysteresis, and stops after 0.25 s with no new state. Tested offline; **retest on
  the desk**. The Pi wasn't reachable this morning (off or off the network).
- **Real cause of the twitch (found on the retest):** last night's mirror was still running next to the new one. Its
  launcher had been stopped, but the Python process under it had not. So the roboRIO got two command streams, the
  wheels twitched and flipped direction, and the SPARK LEDs flashed red/green/orange/blue. Once the leftover was
  killed, manual drive and Summon were smooth. `app_link.py` and `mirror_link.py` now refuse to start while
  another copy is running (they hold a local port, 48091). `mirror_link.py --log file.csv` records every command.
- **Jam = caster (bench program):** when a module's drive or steering jams, both its motors switch to coast, so the
  wheel rolls and swivels freely instead of braking. Brake comes back on the next enable. The dashboard shows
  `<module>/Loose`. Deployed and tested: FL tripped with the zeroing tool, then moved easily by hand.
- **App, per-wheel panel:** a **Wheels** panel on the Manual drive tab shows, for each module, where it points
  (arrow), speed, drive/steer amps, hottest motor and a state chip: OK / Jammed / Stalled / Fault / Missing.
  A **Wheel problems** list on the History tab is saved on the Pi (`~/.maxdesk/wheel-events.json`, newest 30):
  jam stops, the SPARK's own stall warning, other controller faults, and a module going missing.
  Code: `robot/pi/wheel_watch.js`, tested by `tests/pi/test_wheel_watch.js`.
- **Battery % made realistic (real desk):** it now uses the lead-acid resting-voltage curve
  (12.73 V = 100, 12.50 = 80, 12.10 = 50, 11.51 = 10) instead of a straight 11.5–12.7 V line. The sag while
  driving is corrected (+ battery amps × 0.015 Ω, battery amps = motor amps × |duty|), and the result is smoothed
  over about 6 s. Good to about ±10%; better needs current counting (PDH or a shunt). Still simulated in the dry run.
- **Straighten on start:** before driving, every wheel turns to straight ahead with the drive off (up to 2 s, within 3°).
  Any wheel that doesn't make it is reported by name and angle. Bench program: on each enable in Joystick / Phone
  app mode, with a DS message "Wheels straight…" or "Wheels NOT all straight…" and dashboard `Wheels straight`.
  Pi: at start and after an e-stop is released (`pi_io.straighten()`), with an app alert plus a Wheel problems entry.
- **Battery % / volts toggle (app):** tap the battery in the header, or the small V / % button on the Robot battery card. It only shows when the desk reports volts (the Pi sends `battery.robot_volts`, the SPARKs' measured bus voltage). The choice is kept per browser.
- **Real battery in the app (bench setup):** the bench program publishes `/MaxDesk/battery` = [roboRIO volts, PDH
  total amps] 4×/s. `mirror_link.py` posts it once a second to the Pi bridge's new `/v1/real-battery`. The dry run
  then uses it as the pretend SPARKs' bus voltage, so the app's % / V show the real battery. It falls back to a
  pretend 12.6 V when nothing fresh (5 s) arrives.
- **Room plan on the Manual drive tab** (for testing: drive into a wall and watch): the live plan panel moves to the Drive tab while it's open, then back to Control.
- **Real wheels in the app (bench setup):** the owner put the zeroing tool on FL. The roboRIO caught it, but the
  app said OK and the history stayed empty, because the app was showing the virtual desk's pretend wheels. Now the
  bench program publishes `/MaxDesk/wheels` (8 numbers a module: angle, speed, drive A, steer A, temperature, drive
  jammed, steering jammed, answering) and `/MaxDesk/wheelNames`. `mirror_link.py` posts these 5×/s to
  `/v1/real-wheels`, and the dry run hands them to the runtime (`setRealWheels`). While fresh, the Wheels panel shows
  the real modules and real jams go into Wheel problems.
- Zeroing-tool retest: FL showed **Jammed** in the Wheels panel and the history entry was recorded. The history file was
  in the dry run's throw-away map folder; it's now in `~/.maxdesk/wheel-events.json` (runtime option `wheelEventsFile`).
  A bench jam clears with disable → enable in the Driver Station.
- **Why the phone drive stopped after each Pi restart:** the virtual desk's clock starts again at 0 on a restart, and the mirror only accepted states with a later time, so it sent zeros. It now starts over when the clock goes back (test added).
- **Closest-gap readout:** shown in the room plan's header (on the Control and Drive tabs) as *"Closest 14 cm · front-left corner"*. Amber under 25 cm, red under 10 cm, and it labels a person. Computed on the Pi from every LiDAR point against the desk's 48 × 30 in outline (`robot/pi/clearance.js`, `tests/pi/test_clearance.js`). Display only.
- **Walls drawn where they really are:** the room plan's 20 cm squares filled a whole square for a wall anywhere in it, so the room's outer walls were drawn up to 20 cm inward and the desk looked like it drove into them (the closest gap was really 7 cm). The Pi now also keeps a **5 cm map of where the LiDARs hit** (`robot/pi/surface_map.js`; people left out, at least 2 hits per cell, only where the plan still has a wall) and sends it with the room plan. The app (2D plan and 3D floor) draws it solid, with the 20 cm squares faint underneath. Display only.
- **CAN HAT check, one command** (`tools/can/hat_check.py`, tests `tests/hardware/test_hat_check.py`):
  - checks overlay → can0 → 1 Mbit/s classic → which SPARKs 1-8 / PDH / roboRIO answer, and bus errors;
  - then offers the enable test;
  - `--setup` writes the overlay and the network file with sudo;
  - refuses an interrupt pin that is a safety switch.

  Tried on the Pi (no HAT yet): it says exactly what's missing.
- **Real-desk start-up (`robot/pi/desk.js`) checked on the Pi in pretend mode** with today's additions. It now also:
  - keeps the wheel history in `~/.maxdesk/wheel-events.json`;
  - takes the SPARKs' ~1 V-high battery reading down by 1 V (`"battery": {"offsetV"}` in desk.json; MEASURE against
    a meter). Real hardware only.

  The wheel history no longer logs every module as "missing" at start-up: 3 s grace, or at once if a module had
  answered and then went.
- **Wheel check button** (Wheels panel, "Check wheels"; `robot/pi/wheel_check.js`, `tests/pi/test_wheel_check.js`):
  - steers every wheel to 90/180/270/0 (time each), then drives all slowly forward and back (0.25 m/s, 1.5 s);
  - reports per wheel in plain words: stuck steering, no angle reading, drive barely turned, drive the wrong way;
  - the drive part needs 60 cm of room (else it's skipped);
  - any stop ends it, and the result goes into the Wheel problems history; the wheels straighten after.

  New `pi_io.steerAll` / `driveStraight`; bridge `/v1/wheels/check`. Tested end to end on the Pi with pretend SPARKs
  (all 4 OK, 0.22 s per turn). **On today's mirror setup it checks the pretend wheels**; it is meant for the CAN HAT,
  when the Pi drives the real SPARKs.
- **"Why did it stop?" line** above the room plan (both tabs; `robot/pi/stop_reason.js`, tests
  `tests/pi/test_stop_reason.js`):
  - every stop the control loop makes becomes one plain sentence: e-stop, lost phone link, cord, hardware problem
    (with its detail), LiDAR silent, bumper, person at the desk, chair in the bay, a jam (with its detail and "tap reset
    jam"), error;
  - also "turning the wheels straight first" and "wheel check running";
  - red = must be fixed, amber = waiting, blue = busy;
  - stops stay shown until it drives again (or 30 s), waits 3 s.
- **Hot motor warning:**
  - a wheel shows **Hot** (amber) at 60 °C;
  - the history gets "motor hot (61 °C): go easy", "very hot (81 °C): stop and let it cool", and "cooled down";
  - each level clears 5 °C lower, so it doesn't flicker;
  - works with today's real temperatures from the roboRIO (`wheel_watch.js`, test added).
- **Battery graph and time left** (History tab → Battery; `robot/pi/battery_log.js`, `tests/pi/test_battery_log.js`):
  - one point a minute for 3 h, saved in `~/.maxdesk/battery-log.json`, so a restart keeps it;
  - "about 1 h 40 min left at this rate": a straight line through the last 30 minutes down to 30 %
    (≈ 11.8 V resting, where it should be charged);
  - shown only once there are 10 minutes of data and the % is actually going down.

  Useful for tomorrow's standby test.
- **Pi slowdown looked at:**
  - The black box built its LiDAR snapshot every tick (60/s) and kept one a second. It now builds it only when it
    keeps one.
  - Steps are back to 2.4-3.0 ms average (from 3-4 ms), CPU ~30 % (from 30-41 %).
  - Still left: short spikes to ~28 ms, a few per 600 steps (one late tick).
  - The biggest steady cost is the simulator core's `mapUpdate` every tick (~12 % of a core). Left alone: it is old,
    and throttling it would change how the map learns.
- Reset-from-the-app **tested on the desk 2026-12-10: worked** (FL jammed with the zeroing tool, then reset from the phone).
- **Reset jam and Clear history from the app:**
  - A jammed wheel's card shows **"Fixed it: reset jam"**, which asks you to confirm.
  - Path: app → bridge `/v1/wheels/reset` → runtime (`wheelWatch.reset`, noted in the history), and the bridge hands
    the reset to the mirror in its `/v1/real-wheels` reply. The mirror publishes `/MaxDesk/resetJam` =
    [session, count]. The bench program clears the jam cut-offs only on a new count within the same session (so a
    restart never resets anything), then straightens the wheels.
  - **Clear** on Wheel problems empties the saved history (`/v1/wheels/clear-history`).
- Desk corners "inside walls" on the plan: not real. The pretend room counted 0 touches, and the closest the outline
  got to a LiDAR point was 12.5 cm. The plan draws walls as 20 cm squares (outer walls 20 cm inward).
- The app's battery % in the dry run is **simulated** (pretend SPARKs). On the real desk, the Pi reads the SPARKs'
  bus voltage: 11.5 V counts as 0%, 12.7 V as 100%. That's rough and drops under load.
- Jam test (12-09) passed after the steering-stall fix. Asked for next: a jammed module goes to **coast** (loose
  like a caster) instead of brake.

## 2026-12-09

- **Bench program: Cart modes merged into Joystick and Phone app** (owner asked why they were separate). Now 4 modes:
  Readout, Self test, Joystick (hold RB; right stick turns), Phone app (drive + turn). Turning switches itself off
  (with a message) if module positions aren't measured. Owner: `./gradlew deploy` again to get it.
- **3D tab: look around the room**, not only at the desk: two fingers (or right/Shift-drag) slide the view, pinch
  zooms, one finger orbits; a "Follow desk" button appears once you slide away and snaps back.
- **Obstacles were on the map before being learned** (owner, Pi dry run): `pi_dry_run.js` and `desk.js --sim` saved
  the pretend room's map in `~/.maxdesk` (the real desk's folder), so each run reloaded the last one's obstacles, and
  the real desk would have too. Both now keep it in a new empty temp folder each run. The real desk still remembers
  its room (on purpose). Owner: delete the old pretend map on the Pi (`rm ~/.maxdesk/summonMap*`).
  Left open: the app has no "Forget map" button though its "Lost" message mentions one.
- **The desk drove over "you" in the Pi dry run** (standing on the dock, then Return): the pretend room had no body
  at your spot, only a dot. Now a person stands at your spot in the pretend room (`fake_world.setPerson`), as the
  browser simulator does and as real legs would; the report counts contacts. Return with you on the dock: stops short,
  0 contacts, and now says "I can't get to the dock: something is on it or in the way (someone standing there?)".
- **From the Pi phone test (other chat's notes):** the Pi now sends the plan's live LiDAR dots (`lidar`, from the
  brain's hits, angle/range from the desk centre, at most ~240); letting go of the stick says "Manual drive: stopped"
  (the "connection lost?" warning only if the phone goes quiet mid-drive); "(simulation)" is gone on the real desk.
  Test in `test_hw_loop.js`. Owner: `git pull` on the Pi, restart, rerun the phone test (map, dots, wording).
- **Summoned while standing right beside the desk, it swung a corner through you** (owner, Pi dry run). It skipped
  driving and turned on the spot; its corners sweep 0.72 m. The pretend room has no person for the LiDAR to see; the
  real desk would refuse the turn on seeing your legs, but it shouldn't rely on that. Fix (sim core, so Pi too): no
  parking turn when you're inside that circle; it says "you're right beside the desk, so it won't turn". Tests:
  `test_hw_loop.js` + parking scenario. Long sims (slots, roundtrip, battery, navdiag, drift) unchanged.
- **App: the desk's triangle marked the back of the monitor**, so a desk correctly facing you looked backwards. Now a
  thick line marks the side you sit at. Docking still parks keyboard-side down on the plan (as designed).
- **Room plan on the Pi showed only ~a quarter of the room** (owner testing the Pi with the app). Cause: the Pi's desk
  program never sent its map, so the app drew the bridge's own idle practice room (only what it sees from its dock),
  with the Pi's desk position on top. Fix: runtime.js sends its map to `/v1/sim/map` every 1.2 s, like the browser
  simulator. Test: after Learn the room, the map the Pi sent shows >60 % of the room. Owner: `git pull` on the Pi
  and restart the desk program.
- **Bay watch updated for the C1 at 23 cm** (cloud chat). A simulated C1 scan (real corners, 500 points, +-3 cm)
  showed two faults: an empty chair read as a person 16-72% of scans (summons refused), and one ankle alone could read
  as a chair. Fix: width measured across the beams (the C1's angles are exact, distances aren't), and a lone object
  counts as a chair only up to `columnMax` (6.5 cm, bare gas column). Now: chair 100%, two legs 100%, one 8 cm leg
  100%, one slim 7 cm shin 96% per scan (held 2 s, so never missed). New desk.json `"bay": {"columnMax": ...}`,
  checked at start-up (covered columns ~9 cm read as a person until set). 6 new tests in `test_bay_watch.js`.
  The first push failed one end-to-end test (verify 36/37: a script slip let it through). The fake LiDAR's 180
  points a turn made a 6 cm column read 6.6 cm; the bay tests now use the C1's 500. Fixed in the next commit, 37/37.
  Left open: measure the owner's chair column; real-LiDAR check when the C1s arrive.
- Deleted the stale Oct 21 duplicate simulator artifact (owner approved); the one link is now 9qqSKENRmgfXZztB6QNWdn.
- Demo page (simulator + phone app in one artifact) was months stale: `tools/build_demo_page.py` had broken on an
  app footer change. Fixed, added `/v1/lidar` (the C1 view) to its in-page bridge, rebuilt and republished. CLAUDE.md
  now says to rebuild it after app or simulator changes.
- **3D tab now shows what the four RPLIDAR C1s really see** (cloud chat): dots, not blocks. Each C1 is one flat
  slice: the floor pair at 23 cm (blue), the pair under the desk top (violet), people orange; ~500 points a turn,
  12 m, ±3 cm noise, blind behind things. The last 4 scans fade out; the saved map is a faint floor; the desk is
  drawn to scale with its 4 LiDARs. Data: the simulator and the Pi (hardware mode) send `lidar_view` at most twice
  a second; the bridge serves it on `/v1/lidar` and keeps it out of `/v1/state`. Tests: `bridge_lidar_view` in
  `tests/bridge/run.sh`, `lidar_view` checks in `test_hw_loop.js`. verify.sh 37/37.
- **Per-LiDAR status in the phone app** (cloud chat): the Pi sends `safety.lidars` (name, layer, ms, points,
  ignored, error) in hardware mode only; the Safety & dock line names the late or silent unit ("Floor: OK ·
  Desk-top: high_fr not sending") and a small list shows each LiDAR (OK/late/off, points, % ignored, error).
  Simulator and older Pi code look the same as before. Tests: `tests/pi/test_app_lidar.js` (new, in verify.sh) +
  one in `test_hw_loop.js`. verify.sh 37/37. Simulator fake units skipped: the simulator sends no safety block, so
  adding one would change how the simulator's app looks.
- Next (cloud chat, each its own commit): bay watch at 9 in, `tools/pi_check.js`, doc cleanup, then the
  `DESK_LIDARS` defaults.
- Pi 4 cable fix applied (DHCP timeout infinity): it no longer drops off the Ethernet cable every few minutes.
- **CANivore enable test: the SPARKs did not enable, because the CANivore can't send.** On Linux it accepted only
  95 of 7,191 frames (its send queue stays full); the SPARKs got 6 heartbeats and then silence, and flashed orange
  faster. Listening works perfectly. So it's still unknown whether firmware-25 SPARKs enable for the Pi.
- Found the roboRIO's heartbeat carries the UTC time of day in bytes 0-3; the Pi now sends it too (byte-for-byte
  match with the capture). `spark_can.py` now counts refused sends (`tx` in its status), and
  `tools/can/fw25_enable_test.py` says when a run proves nothing because the adapter couldn't send.
- Bus had ~10 errors/s while only listening (0 on 25 Nov), with and without the roboRIO; cause not found yet.
- Decided: keep the CANivore as a listener only until the CAN HAT arrives.
- **Battery standby test started** 19:22 UTC (14:22 local) with a full 12 V battery: new `tools/battery_log.py`
  (listen only) logs the volts the 8 SPARKs report every 10 s to `~/battery_2026-12-09_standby.csv` on the Pi.
  Start: 13.39 V (13.28-13.47 across the SPARKs), 0.0 A, 24 C. Running detached on the Pi.
- roboRIO back on the bus (CANivore terminator off): the DS reported SPARK 1 and 7 status timeouts, the bus ~12
  errors/s with nothing on the Pi sending. **CANivore unplugged -> robot code restart configured all 4 modules
  cleanly**, so the CANivore looks like the noise source. (The roboRIO runs a bench build older than f985307:
  its enable-time retry tries to save settings, which firmware 25 refuses -> all modules STOPPED. Redeploy.)
- **First drive power test** (frame on blocks, wheels in the air, joystick ~1 min, DS log 14_36_06): battery
  12.43 V at rest, lowest 10.95 V; total current peak 48.5 A (~600 W), median 1.5 A / 90th pct 11.7 A while
  moving; 0.92 Wh used in 3 min. Drive motors (PDH 0, 1, 10, 16) peaked 11-13 A; steering (2, 3, 11, 17) 2-3 A. The SPARKs read the
  battery ~1 V higher than the roboRIO (13.39 vs 12.43 V). Decoder: PDH block = 20 x 10-bit (3 per 4 bytes, LE)
  + 4 x 8-bit /16; DS log record 47 bytes.
- **CAN noise source found: the CANivore.** roboRIO's DS CAN numbers, robot disabled: CANivore unplugged ->
  21-23 % utilization, Bus Off 0, TX full 0, Receive 0, Transmit 0 (wiring and termination are fine). CANivore
  plugged in (terminator off, fw 26.70) -> Bus Off 1, Receive errors flashing 1-27; the CANivore counts ~10
  errors/s and restarts ~4/s while nothing on the Pi sends. Keep it OFF the desk's bus; the CAN HAT should be fine.
- Safety pins: pin 29 (front, GPIO 5) passed (grounded -> `front` only). The other five wait for a female-female
  jumper (stranded CAN wire flickered and is risky near the 5 V pins).
- Battery logs stopped (they need the CANivore); fixed a hang when the adapter stays gone (f1df963). Battery put
  on charge: 12.5 V resting after the day's use; the PDH and roboRIO agree (12.4 V), the SPARKs read ~1 V high.
- Brief for the cloud chat: per-LiDAR status in the app (`CHAT-BRIEF-2026-12-09-lidar-app.md`, laptop only).
- **Bench program redeployed** to the roboRIO from `firmware/module-test` (WPILib 2026 on the laptop, team 0,
  over USB): the enable-time retry no longer tries to save settings. **Self test after it: all 4 modules PASS**
  (steering 0/90/180/270 within 0.6 deg; drive +-10 % moved 0.91-0.93 m each; 33.6 A peak, 0.27 Wh).
- **Phone app on the real Pi: PASSED** (Job A). The Pi joined Building 21 Wi-Fi (NetworkManager, the owner typed the
  password); `tools/pi_dry_run.js --no-demo` on the Pi; the phone paired at http://<pi>:8787. The app showed "Real
  desk", E-stop clear, cord unplugged, interlock on, bumpers not fitted, at the desk clear, LiDARs Floor OK; manual
  driving moved the pretend desk. Gaps for the cloud chat: the Pi runtime never sends live LiDAR hits (blue dots),
  and the dry run's fake LiDAR has no `units()`, so the per-LiDAR list can only be seen with real C1s (Friday).
  **Bug: the app's room plan shows only the top-left corner on the real Pi.** The runtime never posts its map to the
  bridge (`/v1/sim/map`), so `/v1/map` serves the bridge's own stale map; the runtime's saved map had 94 % of the
  fake room and all 4 objects. Given to the cloud chat. Pi health with the phone on Wi-Fi: 2.2 ms avg step (worst
  10.8), 17-20 % CPU, 57 C, throttled 0x0.
  Phone driving watched from the Pi for 60 s: 7.7 m, top 0.87 m/s, smooth; worst step 15.7 ms (none over budget).
  The status says "timed out — input lost" after every normal stick release, and "(simulation)" on the real desk:
  wording for the cloud chat.
  Speed: the desk held 0.40 m/s (the app's slider starts at 35 %; above 50 % asks to confirm), 2.75 m in a 7 s hold.
- Cloud chat fixes on the Pi (d0c3f8e map to the app, a639302 LiDAR dots + no false 'input lost', af2d7bb): the
  Pi was updated and the dry run restarted; the phone recheck is still to do. Killing the dry run left its bridge
  on port 8787 (EADDRINUSE on restart): given to the cloud chat.
- **Jam test with the zeroing tool on FL** (roboRIO, phone app mode via `app_link.py`; Python 3.13 + pyntcore now on
  the laptop): forward/back drove; left/right tripped STEERING STALLED but the drive kept spinning. **Fixed**
  (610c547): a steering stall now stops that module's drive too, until re-enable. Rebased on the cloud chat's
  4-mode bench program (f254c60), built and **deployed**. The Pi got 2f21bee..610c547; the dry run restarted with
  no saved map (old maps moved to `~/map_backup/`).
- Left open: female jumpers -> the other 5 safety pins; floor drive test (needs the
  belly pan and tidy wiring); phone app on the real Pi; a clean standby test from a full, rested battery.
- Next: get a CANable / HAT, then `fw25_enable_test.py` -> Readout -> Self test -> Joystick.

## 2026-12-08

- Added `CLAUDE.md` (every chat opens with a "Last time" summary from this log) and started this log, filled in
  back to 24 Nov from the git history and notes.

## 2026-12-07

- Pi 4 (`maxdesk1`) login fixed: this laptop's SSH key added, password reset by the owner.
- **Pi 4 speed test passed:** 2.9 ms average step (budget 16.7), memory flat, 51 C, no throttling. The Pi 4 has
  plenty of headroom; open question is four real LiDARs.
- Found the Ethernet trap (NetworkManager switching eth0 off with no DHCP) and its fix; Pi logs kept across restarts.
- Left open: phone app test, safety pins, CANivore enable test.

## 2026-12-05

- Brief for a new chat (`docs/CHAT-BRIEF-2026-12-05.md`).
- **LiDAR self-mask:** per-unit `ignore` sectors in `desk.json`, `lidar_check --find-ignore` to find them.
- Pi 4 notes (`docs/PI-SETUP.md`) and the `tools/can/` scripts from 30 Nov added to the repo.
- Pi 4 test attempt: reached it over Ethernet but couldn't log in (password unknown on the new laptop).

## 2026-12-02

- Parts list: split into Refinery / outside, moved to the Google Sheet with buy links, "buy now" highlighted.
- No-solder power plan (one Pi 5 power module; hub on 12 V); 3D prints without TPU (rubber grommets and trim).
- `docs/ASSEMBLY-GUIDE.md` and the 3D build animation (https://claude.ai/artifact/3VZa6rN27kqfwtLT4K1jvQ).
- Frame: rails onto the modules first; level cross brace (42 in) on tube plugs; low LiDARs beside the modules,
  just above the motors.
- Pi 4 / Pi 5 test plan in `docs/NEXT-SESSION.md`.
- Left open (owner to decide): CANable vs CAN HAT, skipping crush sleeves, bolts vs rivets, 2 LiDARs now, inline
  fuse holder and 4 AWG leads for the E-stop contactor.

## 2026-12-01

- LiDAR reader for 4x RPLIDAR C1 + `tools/lidar_check.js`; under-desk LiDARs protect the desk top.
- Real start-up `desk.js`, GPIO safety switches (bumpers, E-stop, cord), systemd auto-start.
- App shows the safety checks; chair in the bay = only drive away from it; roboRIO bench program fixes.
- Full test round passed; 30-minute dry run found and fixed a memory growth.

## 2026-11-30 (work since 25 Nov)

- Pi 4 login fixed, `pi_bench --sim` with the Xbox controller on the Pi, Pi given a GitHub deploy key.
- Recorded the firmware 25 CAN traffic (all four modules pass); `spark_can.py --firmware 25`; the Pi read all
  8 SPARKs listen-only. Brain switched to the real 48 x 30 in desk.
- Left open: the CANivore zero-motion enable test (the Pi hasn't moved a SPARK yet).

## 2026-11-24

- Drive frame planned (48 x 30, legs 43 in apart on inner rails, belly pan at the back).
- Control hardware chosen: Pi 5 + CAN adapter; CANivore, controller, Pi 4, roboRIO = test gear.
- Inventory merged into the parts list ("Have vs need"); two LiDARs on opposite corners.
