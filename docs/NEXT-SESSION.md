# MaxDesk: summary for the next session (latest: 2026-12-31)

Hand this to a new chat. Newest first: the 2026-11-25 summary (desk design, BOM, software list) is kept below it,
and the full history is in `docs/HANDOFF.md`.

**Repo:** https://github.com/Nmin217/MaxDesk, branch `main`, public. Firmware 25 work = commit **796ac49**, CI green.
**Owner preferences:** explain plainly, one step at a time, push straight to `main`, no pull requests unless asked.
Never paste passwords or tokens into a chat; the owner types them only in a terminal.

## 2026-12-31: Pi mount, Refinery tests

### Where it stands, end of 31 Dec

**Done today:** Pi mounted on its printed plate; robot tested at the Refinery (gates, bumps, desk leg) and moved to MIE; it joined the office WiFi; the real phone app replaced the old page; it parks at saved places; drawn stay-out areas and the carpet bay; the stop half way to the desk fixed (installed, not driven yet); every desk measurement for the final frame.

**Next time, in this order:**
1. Charge the battery (~38 %). It stands at the Refinery with the Pi off.
2. **Find the clicking** with the battery unplugged: turn each wheel by hand, look at the wire that dragged.
3. Take the prints off the X1C (PLA, 7 h): leg plate test, tube test block, 2 LiDAR brackets, 2 battery cradles, hub tray.
4. Check the tube (bench tube ends 3-1/2 in in from the module's outside edge; first hole 1/2 in from the end), then cut: back rail 36-1/2, sides 23 x2, brace 41-1/2.
5. Test block into a cut piece; print one more in ABS, then the inserts, plugs and SPARK holders in ABS (the owner has only PLA and ABS; the rest in PLA).
6. MIE: leg plate test against the desk's 4 bolts, "Parked at desk", the carpet bay.

**Waiting for the owner:** on trips, slow down after 1.5 s without the phone and stop after 4 s, or keep the stop at 2 s (asked, not answered). The parts sheet still says M8 for the leg bolts: M6 countersunk, length once the wheel bar is off.
**Don't take the modules off the bench frame yet:** the final frame uses the same four.

### Notes of the day

- **Robot back to the Refinery (31 Dec, 18:20), Pi shut down, battery ~38 %.** Charge it; find the clicking and check the dragged wire before driving. X1C overnight, one plate: leg plate test 1, tube test block 1, under-desk LiDAR bracket 2, battery cradle 2, USB hub tray 1, tie tray 1. After those: tube inserts once the block fits, 3 saddles once the first fits, breaker plate, second tie tray, one bumper unit.

- **The leg's bolts are M6, not M8** (31 Dec, owner's photo with a tape, 4 mm hex key): M6 x 16 (thread 5/8 in, owner; the photo reads ~14 mm), button head. `leg_plate.py` draft changed: M6 countersunk, holes 1-3/8 x 2-1/4 in, plate about 3 x 5-1/2 in. Hole 1 in deep (from the bottom of the bar, to be confirmed). Bar 3/4 in thick: that would leave only 1/4 in of hole in the leg, too shallow for M6 x 16 (measured again: 1 in). So M6 x 12 flat head; first try an old bolt in the bare leg (a tilted stick finds a pocket, 1-1/4 in deep: M6 x 16 may fit after all). Column 3-1/8 in deep. Print `leg_plate_test_print.stl` and hold it under the leg before metal is cut. Leg spacing settled: 39-7/8 in inside, so 41-7/8 centre to centre; slots 5/16 in off centre, cut list unchanged. Post to the top's back edge ~9-7/8 in (not sure), so the top will sit ~9/16 in forward of the frame: the legs stay 12 in from the frame's back edge, else the plate hits a bumper bolt (model: 0 hits at 12, 1 per side at 11-7/16). Still open: bolt length. Wheel bar 29-9/16 in long. UNDERSIDE of the desk top to the top of the wheel bar 20-3/4 in at its lowest (owner): lowest desk top on the frame about 27 in. That makes the top roughly 3/4 to 1 in thick (worked out, measure it: the wood screws need more than 5/8). The parts sheet still says M8.

- **Leg bolts (owner, 31 Dec):** 4 per leg, in a rectangle, recessed in the wheel bar. Front to back **about 2-1/4 in centre to centre** (`HOLES_Y`, was a 1.75 guess). Side to side **about 1-3/8 in** (`HOLES_X`, was 1.25; probably 35 mm). Caster wheel 1-1/4 in high. Still needed: bolt thickness and length, hole depth, bar thickness, column depth. `leg_plate.py` not changed yet; the plate gets longer, so don't buy its bar yet.

- **Desk measured (owner, 31 Dec): top 24 in at its lowest; legs 43-7/8 in outer edge to outer edge there.** With 2 in columns that is 41-7/8 c-c (18 Dec: 44-1/4 out, 40-1/2 in = 42-3/8). **Cut list stays:** the rails are 42-1/2 apart, so a leg is at most 5/16 in off its rail's middle, which the leg plate takes up (`OFF` in `leg_plate.py` 5/16 instead of 1/16; `LEG_CC` in `whole_desk.py`). Settle c-c before the plate is cut: outside + inside measured at the bottom of the columns, divided by 2. Lowest height on the frame: about 27 to 28 in, 29-1/4 at most.

- **Final frame (owner asked 31 Dec "am i good to start cutting?"):** cut list is ready (36-1/2, 23 x2, 41-1/2). First: leg spacing again (42-3/8 c-c), lowest desk height, and the tube end and first hole on the bench frame. Leg plate, M8 bolts and belly pan wait. Don't take the modules off the bench frame until the MIE tests are done: the final frame uses the same four.
- **Trip that stopped half way (31 Dec 17:31) fixed and on the robot:** its edge was over the line of the drawn "Carpet" area. To try: send it to "desk" again from x -7.

- **To try for real:** send it to "desk" (between the desk legs, 1.02 m apart): it should creep in and say "Parked at desk". The LiDARs (23 cm up) don't see the desk's flat feet, cables or the open box beside it.

- **App on the bench robot:** `http://10.3.29.182:8792` at MIE on `mieweb-corp` (old page: `/old`). Not in it: Xbox controller, UWB, drawing no-go zones, trip history. The robot is on the office WiFi now; `wifi-keeper` changes WiFi boxes as it drives.

- **Map changes + marked areas for Follow:** switched on 31 Dec 16:14 (old files on the Pi in `~/install-mie3/old`). Not yet seen working on a real drive. See the session log.

- **Pushed at the wrap-up of 31 Dec (all of the afternoon's work):** the owner wants one push at the day's wrap-up. In the laptop's checkout and on the robot: position fix (slam.js), bump fix (pi_bench.js, two_lidar_sim.js), tests, notes. Before the push: run the full checks once more. Bump limit: real pushes today drew 18 and 32 A, all false marks 0-2 A, limit 8 A.
- **Desk leg fix (15:19, on the robot; driven for real 15:25-15:27, 40 m, touched nothing):** the wall stop now keeps 6 cm free at the sides too (2 cm in a gate); something right beside the frame = slowly past it. Summon no longer picks a "person" less than 0.55 m from its middle (it took the desk leg for one). Check: summon past a desk leg.
- **MIE, 31 Dec 15:40 on.** No known WiFi there: the robot turned its own "MaxDesk" on; it was brought over to the laptop's hotspot (it is at 192.168.137.126, the link still finds maxdesk5.local). It recognised MIE by itself. First Summon there (63 m): after about 35 m it drove along the carpet edge into furniture parts on the floor (rails, bag, low boxes: under the LiDARs) at 13.3, 0.8. **The drag stop fired for real for the first time: about 1 s after front-left jammed.**
  The owner leaves the parts there for now and will say when they are gone: `solid` "Furniture parts" x 7.5..16, y -0.3..1.0 in the MIE plan on the Pi (`office-plan.json.before-parts` = without it). Trips pass on the bare floor beside it. **Take it out when the owner says so.** Idea: let the drag stop leave a bump mark, it leaves none now.
- **MIE, second trip (31 Dec 15:52): past the furniture parts fine, then across the carpet and into the foot of a stand at -3.3, 1.38.** Ours: a 12-cell ghost in the saved map on the bare floor at -1.4, 1.2 (somebody stood there on 30 Dec) sent the route over the carpet; on the way back it cut in at the end of a 2 m wide stand (x -5.7..-3.45, y 0.8) whose T-foot sticks out under the LiDARs. Now: ghosts today's scans look straight through are wiped (`office-map.before-1231` = before), and `solid` "Carpet" x -8..7.5 keeps trips on the bare floor there (y 1.35 to 1.6). Not driven yet. To do: where does the carpet start and end further west and east? Take it out once the floor camera works.
  The page's map now has the room names (kind `note`) and glass drawn over the walls (`remote_pad.js`).
- **Drove into a loose 2x4 (31 Dec 15:30, summon back to "start", at about 10.5, -1.25, 0.65 m/s).** Too low for the LiDARs, no sign of it in the scans. It pushed it about 0.6 m until the owner pressed STOP. The motors pulled about 10 A at most, the same as normal driving, so neither the bump check nor the drag stop can tell: only the angled camera fixes this. No mark (it is loose). Until then: clear the floor and keep the speed low.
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

## 2026-12-30: floor driving, UWB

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

- On the bench robot: LiDARs 1 (front-left) and 2 (back-right) straight into the Pi; the USB hub drops out, try another cable. Drives straight, slides straight, quick key changes OK (owner confirmed).
- **UWB: owner wants a tracker AND the user's iPhone followed.** Robot side done, laptop-tested; needs boards and an iPhone app: `docs/UWB.md`. Ask: which iPhone model?
- **Battery % and hours left** are on the drive page (`robot/pi/battery_life.js`); the 18 W for being on is a guess and the volts need one check with a meter.
- **SPARK MAX holder is now a saddle**, one SPARK on each side of the rail (`spark_max_mount.stl`). Print 1, try it, then 3 more.
- **Office map in use on the Pi: space `Office-1230`** (copy of 23 Dec + the floor plan shifted by -5.145, -2.125 m). Main's own `office-plan.json` is still unshifted, so Main shows no plan and no ramps. Backup: `~/maxdesk-backup-1230`.
- Still to do on the floor: judge the new braking, stop checks, tap-to-go, a saved Place (measure the error), Follow with two LiDARs, map the room, measure the desk's legs.
- The Pi's `~/MaxDesk` has hand-copied files: `git checkout . && git clean -n` (look first), then pull.

## 2026-12-28: the missing CAD pieces, whole desk in 3D

- **The CAD now has the swerve modules' tabs** (they were missing; REV-21-3005-DR measured off the PDF: tube ends 3.5 in from the module's outside edge,
  tabs reach 5.24 in, holes at 4.0, 4.5, 5.0 in). **Owner accepted the new frame: 43-1/2 x 30 in.** Cut list: back rail 36-1/2, sides 23 (x2), brace 41-1/2.
  Pan has cut-out back corners (new DXF and G-code: throw away older ones), SPARK holders and side bumper units moved in, robot code uses 43.5.
- **Owner prints the crush supports and tube plugs:** `hardware/cad/tube_inserts/` (test block first, then 6 end, 2 brace, 1 socket insert, 2 plugs).
- **Check on the bench frame BEFORE cutting:** the tube ends ~3-1/2 in from the module's outside edge; the tube's first hole is 1/2 in from its end (assumed);
  what is already inside the bench tubes. Not known: the gusset's holes. The leg plates lie where the top gussets would go, so only 2 gussets are used.
- Clash check now: 180 parts with every through-bolt, 0 clashes. Computer only: nothing printed, cut or test-fitted.

- Owner's order for the day: CAD first, then the rest: **fix the parts list**, second LiDAR in `pi_bench.js`, saved Places in the real app.
- New in `hardware/cad/`, each with a `FIT.md`; **nothing printed or cut yet:** `under_desk_lidar/` (print 2), `estop_mount/` (1), `charge_plug/` (holder + grip),
  `bumper/` (14 units, seven sliding bars), `leg_plate/` (DRAFT), `whole_desk/` (STEP, pictures, clash check of 180 parts, and `whole_desk_3d.html`: a 3D view for the browser: none).
- **Owner must measure the desk leg:** four M8 holes (both spacings), thread depth, column front to back, column's middle to the top's back edge; also the
  top's thickness and the crossbeam/brackets under it. Then `leg_plate.py` and `COL_Y` in `whole_desk.py`.
- **Second LiDAR works in `pi_bench.js`, laptop sim only (28 Dec).** Add `--lidar2 <by-id port>` to the start command (needs `--lidar-at` too). Taken to be on the
  back-right corner facing BACK (`--lidar2-at -0.216,-0.216 --yaw2 180`). Either one silent 0.5 s = it stops. Code `robot/pi/bench_eyes.js`; compare with
  `node tools/two_lidar_sim.js`: one LiDAR backs into a bin in its blind wedge, two stop 0.34 m short; someone walking round is lost ~0.9 s with one, 0 with two.
  - In the owner's recorded office (`tools/two_lidar_office.js`, makes a page to watch; the page holds the floor plan, so it stays on the laptop): someone walking
    1.6 m behind was out of sight ~70 of 107 s with one LiDAR, ~4 s with two. Both made every trip with no contact.
  - Mounting: within ~2 deg and ~3 cm of what the software is told. **Both plugged in the same way** (both straight into the Pi): one arriving 0.05 s later than
    the other put the map position off by 17 cm instead of 6.
  - Not on the robot yet: the second one's own blind wedge is assumed, and the Pi's speed with two is not timed.
- **Saved Places are in the real app (28 Dec), laptop-tested only, not on the robot.** Control tab, "+ Save this spot" saves where the desk stands and which way
  round; tap the name and it parks itself on that exact spot (a summon stops ~1.5 m from you instead). Same `places.json` as the bench page, one per space, so
  Places saved with `pi_bench.js` show up too (older ones have no direction: it parks any way round). Code `robot/pi/places.js`, `goPlace()` in the simulator page.
  On the robot: save one, summon it away, send it back, measure how far off it parks.
- **Ramps fixed in the simulator (28 Dec), NOT tried on the robot.** They are the gates of an FRC field perimeter (AndyMark am-2800): two plates over a low ridge, clear
  panels either side of the gate that the LiDAR sees through. The scan's posts are 6 ft apart, as in the drawing. From the 2026 field drawing FE-2026 rev B, sheet 5:
  gate ramp 41.5 in wide, 16.2 in into the field, about 34 in in all; field 650 x 317 in. The recorded scan fits that field within ~5 cm. **Still to measure: ridge height, and one gate's width as a check.**
  Causes: (1) the low LiDAR read the slope as a wall AND learnt it into the office map; (2) the planner lost its way when a few cm off the ramp's line. Now: `robot/pi/ramp_sight.js`
  (used by the app and by pi_bench) and driving on the gate's exact centre line. Desk 30 in deep = about 5-3/4 in spare each side (the test uses a tighter 38 in).
- **Unseen things (new, simulator only):** on the robot, put a soft low thing (a folded towel over a board, 5 cm) in its way at low speed, someone at the breaker: it should stop within about 1 s, back off, go round. Watch for
  false alarms ("Something I can't see is in the way" with nothing there), above all on the ramp.
- **Camera:** the part that finds low things is written and tested in the simulator (`robot/pi/low_sight.js`); the part that reads the OAK-D Lite is not. `io.readCamera()` must return `{ pts: [[x, y, z]...] desk frame m, ageMs, seq }`.
  Decided (owner, 28 Dec): ONE camera. Camera side first switches on by itself once a camera sends pictures (`camLead` in `runtime.js`).
- **Drives like a swerve (done 28 Dec, simulator only):** straight slides, turns while driving. First time on the real frame: slowly, blocks first, and look whether the wheels keep up when it slides and turns together.
- **By hand it is a swerve too (28 Dec, simulator only):** stick + turn together keeps going the same way across the room; "Steer like a car" on the page is the old way. Bench tap-to-go slides and turns at once. First try: blocks, then slowest speed.
  The direction comes from the wheels' own odometry: if it drifts while turning on the real floor, that is slipping wheels (no gyro fitted).
- **LiDAR height rule:** the beam must not sit within 1 cm of the gate ramp's ridge (6 cm on the drawing; measure ours). Level with it, the ridge looks like a shut gate.
- **Clear walls:** `pi_bench` tap-to-go drove through them in the simulator until 28 Dec (fixed, not tried on the robot). Without `office-plan.json` next to the map on the Pi it still does not know about them:
  the start-up lines must say "Floor plan: N short walls".
- **Which gates (owner, 28 Dec):** the two on the near side stay open MOST of the time; the two on the far side always stay closed (the room's wall is in the way), drawn as solid rail.
  The field's walls and driver stations are complete, as in the drawing (only the game pieces are gone): no gaps in the end walls, so the two near gates are the only ways in.
  Both robots and everything else in the 23 Dec video are STILL there (owner, 28 Dec). One stands ~1.3 m past the left gate, 11 cm into the desk's way; the desk now sidesteps it as soon as its
  wheels are off the ramp (simulator). Closer than ~1.25 m past the ramp's end it may say it is boxed in: more room there is better. The right gate is still shut in by the cabinet.
  When a near gate is closed: draw a No-go zone over it in the app and remove it when the gate opens. A low LiDAR does not see that it is closed.
- **First ramp try on the robot:** copy the new `office-plan.json` next to `office-map.json` on the Pi (pi_bench then prints "Floor plan: 2 ramps"); gate OPEN, nobody on it, someone at the breaker, slowly.
  **A LiDAR lower than the ridge cannot see that a gate is closed**, and something within 5 cm of the slope's line is not told from the slope. Mounting the LiDAR above the ridge fixes the first.
- **Battery plug: SB120 with 4 AWG for the final desk** (owner has a crimper and parts at the Refinery, 28 Dec); the bench frame keeps its SB50 plugs. The PDH's big + and - are lever clamps for one bare wire each (REV docs), no lugs. `docs/WIRING.md` changed for both.
- **Belly pan is now 1/4 in POLYCARBONATE** (owner: easier to cut), not 1/8 in aluminium. Leg plates stay 1/4 in aluminium.
- On the frame the legs start 5 in off the floor: if the feet are ~1-1/4 in (guess) the desk's lowest height goes from ~27 to ~31 in. Owner will measure
  the lowest height and the foot BEFORE cutting. Too tall to sit at = the legs need a lower mount.
- **Pi stack: owner wants NO extra M2.5 hardware**, only what came in the CAN HAT and terminal HAT boxes. Mount and roof changed for that (standoffs' threaded ends
  into the posts, box screws through the roof). Owner confirmed 28 Dec: the standoffs have a thread on one end, so the design fits. Still to check: 8 standoffs in all, and clear of the fan.
- Picture of every custom part with how many: `hardware/cad/whole_desk/parts_print_1.png`, `parts_print_2.png`, `parts_cut.png` (`parts_sheet.py`).
  The owner uses Fusion for CAM and a 1/8 in single-flute bit.
- **G-code for the pan** (owner has a Sienci AltMill 4x4 with gSender): `hardware/cad/belly_pan/cam/`. Simulated only; test piece first. Leg plate G-code
  after the leg is measured. If `belly_pan.py` changes, run `cam/pan_cam.py` again.
- **The belly pan file changed** (6 more slots along the back rail): use the new `belly_pan.dxf`.
- C1 screw holes are 43 mm apart (datasheet), not 40.6: tower and bracket corrected. Screws M2.5 x 8, at most 4 mm into the LiDAR.
- LiDAR 0-degree mark goes to the BACK of the desk (away from the sitter) for `yaw` 0; the tower guide said front.
- **Parts list (Google Sheet) updated 28 Dec** with everything for the new pieces: Refinery $345.66, outside $1,316.46, still to order $1,123.67.
  Changed on the way: rivets must be the .250-.438 grip type (pan is 1/4 in now); bumper bars fit on 4 x 6 ft, not 5; **frame tube = thin 1/16 in wall (owner)**, with printed supports and plugs (3 filament spools; metal fallback: AndyMark am-1571, 1-7/8 in);
  17 mm standoffs 0. Prices for wood screws, metric kit, springs and leg bar are guesses. Leg bar and M8 screws wait for the leg measurements.
  2-3/4 in button heads: 8 needed, only 8 in stock on 2 Dec. Filament x 2 is on the list: owner may already have some.
  Yellow rows = buy now, at the top of both Buy tabs; then Wait, Later, Already bought, Not needed. New arrivals: put "Yes" in "Got it?" and move the row down by hand.
- With the bars the desk is 49.4 x 32.3 in; the planner still uses 48 x 30.

## 2026-12-24: belly pan + camera mount CAD, final frame prep

- `hardware/cad/belly_pan/` (DXF, drawing, layout, prints) and `hardware/cad/camera_mount/`; each has a `FIT.md`. Not cut or printed yet.
- Before cutting the pan: loaded ramp test, frame bolted together, contactor in hand, cardboard or plywood try-out.
- Camera = Luxonis OAK-D Lite. The simulator half of its software is written (28 Dec), the camera driver is not.
- Shopping sheet updated 24 Dec (221-412 WAGOs, fuse holders, diode, 5 A charger instead of 10 A, camera, wire lengths).
- **`docs/WIRING.md` is the wiring guide for the final desk** (diagram, wire table, checks). Not wired yet.
- Camera: owner wants it on the bench frame first as a TEST (flat on the front rail, no post), then under the desk top (`camera_mount/FIT.md`). Not bought or printed. Pi 5 not officially confirmed: use the powered hub.
- **Next = `docs/BEFORE-DISASSEMBLY.md`**, in order. Volts and amps now record on every real drive (`robot/pi/power_log.js` -> `~/maxdesk-power/*.csv`); older floor drives have none.
- Real desk app on the bench frame: `tools/bench_app.js`, FRAME ON BLOCKS (one LiDAR, 0.3 m/s, E-stop = jumper GPIO 27 to GND). Not run on the robot yet.
- **Office map in the real desk app: BUILT, laptop-tested only, never on the robot.** `robot/pi/office_map.js` (tidy-up, "where am I?"),
  `office_pose.js` (tracking, saving), `office_link.js` (runs it on its own core). On with `"officeMap": true` in desk.json, or
  `tools/bench_app.js --office-map`. Off by default. Reads `office-map.json`; the untouched map stays as `office-map.raw.json`.
  Home = where it first finds itself. It won't take a summon until it has found itself.
- Try it without the robot: `node tools/office_demo.js <office-map.json>`, then http://localhost:8787.
- The app draws the scan as tidy lines (`tidyScan` in `mobile/index.html`), with or without a drawn plan; specks under 5 cells (5 cm each) are left out of the
  picture but the desk still avoids them. "Show raw scan" shows everything.
- **Drawn floor plan over the map** (owner asked for the map to look like their video): `office-plan.json` next to `office-map.json`
  (`robot/pi/office_plan.js`). Walls, doors, desks and names are a picture only. Dashed = placed by eye from the video. "Show raw
  scan" button under the map. Refused if its walls do not lie on the map. The file is on the owner's laptop only
  (`Downloads/MaxDesk-main/recordings/`). The Pi's own map has another zero point: shift the plan to it first.
- **Clear panels and the low rail are SHORT WALLS** (owner's decision): the LiDAR sees through them, so the plan tells the desk
  (`hwBarriers` in the brain). Trips go round by the openings; the safety check before the wheels holds too. In manual drive only the
  measured ones hold, not those placed by eye. They never touch the map or "where am I?". Half height in the 3D view.
  The guard only works while the position is known. Laptop only, not on the robot.
- With short walls the route search first works out the real way round (`wayRound`); before, long detours hit the search limit.
- **Ramps (owner: an opening with a ramp at EACH end of the low rail).** `kind: "ramp"` in the plan -> `hwRamps`: the desk lines up
  first, crosses straight and square near the middle, no turning on it, never parks on it. The left ramp's exact spot is by eye.
- The full-size desk uses only the LEFT ramp: behind the right one the cabinet and chairs leave no room to drive straight off. It finds
  NO way to the workshop side (partition gap about 0.9 m). The app always plans with the full-size desk, also for the bench frame.
- **Not tested: climbing a ramp by itself.**
  First time: slowly, someone at the E-stop. Measure the ramps' height, width and length.
- **TWO SPACES (owner, 24 Dec): the recorded office is one of two places the desk will drive in.** Owner's plan for the next visit: a new
  video and another mapping drive. Do it like this:
  1. Copy `~/.maxdesk/` and `~/maxdesk-follow/` to the laptop BEFORE driving (the only copy of the real map is on the Pi).
  2. One folder per space (`robot/pi/spaces.js`), so map, Home, no-go zones and Places never mix: add `--space Office` (any name; `--space Workshop` for the
     other) after `--map` in the start command. A new name starts a new map in `~/.maxdesk/spaces/<name>/`; the old map stays untouched and shows as
     "Main". Give each run its own `--record` file.
  3. Never carry the robot to the other space while a map run is on: stop, then start with the other folder.
  4. Video: walk slowly, show the floor, both ramps, the clear panels, and the left side (grey "Something else scanned" patches have no names yet).
  5. Then draw `office-plan.json` for each map on its own zero point, into that space's folder.
  - **Decided (owner): people move the desk between the spaces by hand.** No driving itself up the steep ramp, none in or out of the elevator.
  - BUILT, laptop-tested only: with two or more maps the app shows "Which space is the desk in?" under the map. Picking one restarts the desk software
    (desk.js stops with code 75, systemd or bench_app starts it again) on that map; refused while it moves. Wrong pick = it can't find itself and won't drive to anyone.
  - NOT tested: rolling the desk by hand. Swerve wheels don't swivel like casters: with the power off each keeps pointing where it was, and there is no
    parking brake. Try on the bench frame: drive straight a little so all wheels line up, power off, push. Then decide: push, drive it by hand from the
    phone, or lift the wheels with a dolly. Steep ramp: at least two people, never below it.
- **To do on the robot:** copy the real `~/.maxdesk/office-map.json` over; check "where am I?" from several spots; time the map work on the Pi;
  then a slow floor test, best with the second LiDAR. The laptop used a map recovered from the 23 Dec picture (kept on the
  owner's laptop, NOT in this public repo: it is their floor plan).
- Still only in `pi_bench.js`: WiFi phone finding, unseen-obstacle handling.
- Charging plan: 5 A charger at the wall, 12 V plug at the back of the frame, second battery as a swap. No UPS on the desk. Plug, switch and holder: `hardware/cad/charge_plug/` (28 Dec).
- Final wiring: Pi and hub are fed from before the E-stop contactor (docs/ASSEMBLY-GUIDE.md stages 4 and 6).

## 2026-12-23 (evening): floor driving, hands-free Follow, phone page, summon, OFFICE MAP

**How it runs now** (on the Pi, as a transient unit; stop `maxdesk-dryrun` first):
`sudo systemd-run --unit=pi-bench --uid=maxdesk --working-directory=/home/maxdesk/MaxDesk /usr/bin/node tools/pi_bench.js
--firmware 25 --pad web --phone --lidar /dev/serial/by-id/usb-Silicon_Labs_CP2102N_..._6ccbe658db6ff0119c8f94301045c30f-if00-port0
--yaw 0 --lidar-at 0.216,0.216 --follow-roll --follow-auto until-stop --map --record ~/maxdesk-follow/runN.jsonl`
- LiDAR now faces FORWARD, front-left corner, plugged straight into a Pi USB port (the hub dropped out under motor
  noise). **If the LiDAR is moved or turned, --yaw / --lidar-at must change** (wrong yaw = mirrored room = it drove
  into a whiteboard).
- Laptop: `ssh -N -L 8792:127.0.0.1:8792 maxdesk@maxdesk5.local` then http://localhost:8792. Phone (same WiFi):
  http://10.3.29.182:8792 + the 6-digit code shown on the laptop page (kept in ~/.maxdesk/phone-code); STOP needs no code.
- Page: STOP/Resume (Space), Tab = mode, arrow keys drive (Cart, gentle), Slower/Faster (Follow 0.1-0.6 m/s),
  people map (click your dot = follow you), SUMMON then tap (near view: spot within 5 m; Office map view: anywhere
  on the map, route round desks), LB+RB on a controller = wall-stop override at half speed.
- Hands-free (`--follow-auto until-stop`): runs only while a page (laptop or phone) is open; Follow only.
- Follow: people tracked in the room frame (odometry/map pose), re-taken at once after a tracker split, turns toward
  where you went, slides round things in the way, lets go of a target still for 30 s.
- **Office map** (`--map`, robot/pi/slam.js + map_plan.js): LiDAR scan matching on wheel odometry, saved to
  ~/.maxdesk/office-map.json every 30 s. It assumes the robot was NOT moved while off (no relocalisation yet);
  `--map-new` starts over (old map kept as .old). `node tools/slam_replay.js run.jsonl` draws a recording's map.

**Later the same evening (all pushed, last 08b259f):**
- Page: hold-to-drive phone buttons incl. Slide left/right (A/D keys), PUSH toggle (wall stop off, half speed: ramps,
  tight spots; Shift+arrows), Drive speed up to full 4.46 m/s for hand driving (eased 2 m/s^2, wall stop brakes
  earlier with speed; tested in sim only), Places ("+ Save where the robot is", "Go to: <name>", places.json).
- Summon/Follow: slide instead of turning when a corner blocks the turn; notice pushing-but-not-moving (low weights
  the LiDAR can't see), say so, back off, mark the spot 15 min, go round (detour keeps to one side).
- **08b259f (map picture sent rarely + compressed) is on the Pi but was NOT running yet**: the next start uses it.
  It fixes arrow keys stuttering ('controller lost: released' every ~1 s) while the office map grows.
- Owner drove round to map the office, then stopped for the day; the Pi went off the network before I could stop
  pi-bench (map saves every 30 s). Check ~/.maxdesk/office-map.json on the next start.
- Floor findings: small ramps / plates read as walls (low LiDAR on a corner) -> mount it higher, centred. Gym weights
  ~5 cm high are invisible to it. Second LiDAR arriving: plan = back-right corner facing back, merge both scans.
  WiFi phone location ruled out (only 2 APs heard). UWB still optional.

**Next:** start pi-bench with --map, check the saved map/places; try summon to a Place across the office. Then: relocalise on a saved map
(where am I?), named spots ("my desk"), CAN wire + USB cables tied down (a bump broke the CAN wire once today),
belly pan, LiDAR on a centre post (behind-the-robot blind spot). UWB "come to me" stays optional (not on the BOM).

## 2026-12-23: the Pi drives the robot (no roboRIO); next = belly pan + first floor drive

**Where it stands:**
- **CAN HAT working** (Waveshare 2-CH CAN FD, can0 at 1 Mbit/s from boot). All 8 SPARKs (fw 25) + PDH answer. The Pi
  switches on the missing steering-angle status itself (spark_can.py, "Set Statuses Enabled"): no roboRIO needed.
- **Bench program** `tools/pi_bench.js --firmware 25` (Xbox controller, hold RB): Self test PASS on all 4, Joystick and
  Cart drive; **Follow** mode = wheels point at the person the LiDAR follows (owner confirmed: pointed AT them).
  Hands-free: `--follow-lidar <C1 by-id> --mount low_fl --yaw 180 --follow-auto 180` (turning only, stops itself).
  Run it as `sudo systemd-run --unit=pi-bench --uid=maxdesk --working-directory=/home/maxdesk/MaxDesk /usr/bin/node
  tools/pi_bench.js ...`; stop with `sudo systemctl stop pi-bench` (it can hang on stop: then kill -9 its node pid).
- **Wheel zeros** fine-tuned by hand (`--save-zero`) into ~/.maxdesk/desk.json (FL -88, FR -1.1, RL 179.8, RR 89.1):
  the desk app and pi_bench both use them. Wheels drive straight.
- **Load test:** driving + the full desk app together: Pi 5 at 10 % CPU, heartbeat every 10 ms, never late. Plenty of room.
- **USB hub** now powered from the PDH (VIN 7-36 V, the roboRIO's old small channel, 10 A fuse); A-to-A = data only.
  One dropout burst left on a LiDAR start: reseat / swap the A-to-A cable. The Pi runs from the robot battery:
  `sudo shutdown now` BEFORE the breaker (SD card).
- **Room map:** `tools/lidar_room.py` (desk still) gives an SVG map; matched the owner's photo (tool chest at 1.5 m,
  cage mesh as dashed lines). `--from-json ... --up-deg 270 --label "0,1.2,tool chest"` turns/labels it.

**Next:**
1. Plywood belly pan (1/2 in if the battery sits on it, >= 1 in clear of the wheels, battery strapped, breaker
   reachable, LiDAR view clear), then the first floor drive: Joystick mode, short straight runs, then gentle turns.
2. On the floor: Follow with `--follow-roll` (holding RB), then mapping the real room while driving (the desk app's
   own map, real wheels); a "test room / real room" choice in the app.
3. The desk app should notice can0 going silent; fix pi_bench hanging on SIGTERM.
4. Measure the chair's gas column (bay watch `columnMax`).

## Bench follow-me (19 Dec): next steps

- Walk test with the steady-walker fix: `sudo systemctl stop maxdesk-dryrun`, then `node tools/bench_follow.js --lidar /dev/serial/by-id/usb-Silicon_Labs_CP2102N... --mount low_fl --yaw 180`, open http://10.3.29.182:8791, walk round it. Start maxdesk-dryrun again after.
- The front-left C1 faces your side: in desk.json its `"yaw"` is 3.1416 (180 deg), not 0.
- Run the full Pi test suite (it was cut short).
- Measure the chair's gas column for bay watch's `columnMax`.

## 2026-12-18: Pi 5 fully tested; tomorrow = CAN HAT + USB hub (both arrived 18 Dec)

**Tomorrow's plan (CAN HAT day):**
1. **Pi OFF** (unplug it). Fit the CAN HAT on top of the terminal HAT (17 mm M2.5 standoffs, extra-tall header as
   riser). Never fit or reseat a HAT with the Pi powered: on 18 Dec doing that reset it twice.
2. Check the HAT's sheet/jumpers: interrupt GPIO and crystal (Waveshare 2-CH CAN FD HAT: likely 40 MHz, INT 25 for
   CAN_0). Neither may be a safety pin (4, 5, 6, 12, 26, 27): `hat_check.py` checks this.
3. `python3 tools/can/hat_check.py --setup` (owner types any sudo password in a terminal), reboot, then
   `python3 tools/can/hat_check.py`: can0 up at 1 Mbit/s, which SPARK MAXes (IDs 1-8) and the PDH answer. Turn on
   the HAT's 120 ohm terminator. Wire CAN H/L (yellow/green) from the HAT's CAN_0 to the chain.
4. Then the zero-motion enable test it offers (`tools/can/fw25_enable_test.py`), then real wheels on the bench.
5. **USB hub:** the C1 runs fine straight off the Pi (one LiDAR). Plug the hub in when the other 3 LiDARs come
   (30 Dec / 5 Jan); give each its fixed by-id name (PI5-SETUP step 5).

**Day summary 18 Dec (final):** Pi 5 finished and tested on its real power (stress test, real LiDAR, LiDAR view, all 6
safety inputs); SPARK MAX holder for 2 SPARKs designed; frame redesigned and confirmed by the owner at 43-3/8 x 30 in
(legs straight onto the side rails); assembly guide, BOM (Google Sheet + xlsx), dimensioned drawings
(`hardware/cad/frame_layout/`), a 3D desk model (https://claude.ai/artifact/V1vtV6QN82uamyzxraNEwi) and the 3D build
view (https://claude.ai/artifact/3VZa6rN27kqfwtLT4K1jvQ) all match. CAN HAT and USB hub arrived: tomorrow is CAN day.
Owner to measure when convenient: leg column centre from the top's back edge, column depth, its 4 M8 hole spacing.

**Done 18 Dec:**
- **Stress test:** 4 cores + 1 GB on the converter, lowest 4.94 V, 49 C, fan ~3000 rpm, no throttle, desk software
  never late. (First try reset: the HAT was being fitted live.) Power-module offer back to 5 A after a full replug.
- **Real LiDAR** in the bench app (`~/.maxdesk/dryrun.args`, by-id path); `tools/lidar_view.py` checked on the phone.
- **Safety inputs:** all 6 (IO5 front, IO6 back, IO12 left, IO26 right, IO27 e-stop, IO4 cord) read OK when closed
  to GND on the terminal HAT. HAT LEDs: red = power, blue/purple = pins sitting high (normal).
- **SPARK MAX holder** for 2 SPARKs (`hardware/cad/spark_max_mount/`): since 30 Dec a saddle, one SPARK on each side of the rail: 62 x 94 x 52 mm,
  the same 2 x #10-32 x 2-1/2 in bolts, 4 zip ties (8 in or longer). Print 1 to test the fit, then 3 more.
- **Frame cut list is wrong** (REV drawing: module body 3.96 in): back rail **40 in**, side rails **22 in** (not
  44 / 26) - those two can be cut. Desk = Humanscale Float? feet come off (4 x M8 per leg), legs to bolt straight
  through the leg rails. **Waiting on the owner's measurements** (leg column size, its 4 M8 hole spacing, leg
  spacing centre to centre, thread depth) for the leg rails, cross brace, ASSEMBLY-GUIDE rewrite and BOM (M8 bolts,
  fewer tubes: 5 not 7).
- **Leg measurements in (18 Dec):** columns **2 in** wide (owner, 18 Dec; was worked out as 1-7/8), **42-3/8 in centre to centre** (44-1/4 out / 40-1/2 in, owner rechecking: with 2 in columns they should differ by 4 in);
  feet 2-3/4 in wide, 42-1/4 c-c. Suggested: frame **43-3/8 x 30 in** so the side rails sit right under the columns
  (legs bolt straight into them, no leg rails): back rail **35-7/16 in**, side rails **22 in**. **Chosen (owner, 18 Dec):**
  ASSEMBLY-GUIDE section 3, the BOM and the 3D build view (artifact 3VZa6rN27kqfwtLT4K1jvQ, public) are updated.
  **Owner checked the desk model (docs/3d/desk-model.html) and confirmed: the frame is final, cut away.** Still to measure: the column's 4 M8 hole spacing and its
  front-to-back position.

## 2026-12-17: Pi 5 runs the app

- **Pi 5 set up (2026-12-18):** system updated; `desk.js --sim` "Running."; `scripts/verify.sh` 48 pass / 1 expected
  FAIL (Java); **bench auto-start installed** (`install.sh --dry-run`): reboot test, the app was back in ~30 s. Extra
  dry-run arguments (the bench LiDAR) go in `~/.maxdesk/dryrun.args`. Password set by the owner 19 Dec.
  Done 2026-12-18 on the power module: 5 A negotiated, fan full speed OK, LiDAR OK on the Pi 5, bootloader 2026-12-02. Logs now
  survive restarts (`journalctl -b -1`). Time zone New York.
  Waiting on hardware: CAN HAT (PI5-SETUP step 3), LiDAR port names (step 5), desk.json (step 6), real auto-start.

- **Pi 5:** `ssh maxdesk@maxdesk5.local`, Wi-Fi "Building 21", 10.3.29.182, internet. Node 22, repo in ~/MaxDesk,
  `~/newcode.py` for pairing codes. Dry run: `cd ~/MaxDesk; setsid nohup node tools/pi_dry_run.js --no-demo >
  ~/phone_test.log 2>&1 < /dev/null &`; mirror from the laptop with `--pi http://10.3.29.182:8787`. No password yet
  (owner: `passwd`). Next: real wheels via the mirror (bench program "Phone app" + Enable), the LiDAR on the Pi 5
  (`--real-lidar /dev/ttyUSB0 --real-lidar-range 0.4`), run `bash scripts/verify.sh` there (Linux: all should pass),
  then the CAN HAT when it comes.

## 2026-12-16: tower nut slot; Pi 5 card flashed

- **LiDAR tower:** the nut now slides in through a side slot in the foot (`nut_slot.png`, FIT.md step 3). Print
  `nut_slot_test.stl` (~10 min) first and try the nut: it should slide in with a finger push. New
  `lidar_tower.stl` in Downloads, not printed yet. The tower printed 12-14/15 works: thread the nut onto a long 10-32
  screw, lower it down the bore, turn till it drops into the hex.
- **Pi 5:** cooler on; card flashed and set up (hostname `maxdesk5`, user `maxdesk`, laptop SSH key, no password, Wi-Fi
  typed by the owner). **Next:** power it up (first boot 2-3 min), `ssh maxdesk@maxdesk5.local`; if it doesn't show up,
  check the laptop is on the same Wi-Fi, look for it on the router, or plug an Ethernet cable. Ask what "MaxSwerve" is
  (the Wi-Fi name, or the hostname they want). Then `docs/PI5-SETUP.md` step 2 (Node 22, the repo: the Pi 5 likely has
  internet, unlike the Pi 4), the owner sets a password with `passwd`, and run the checks. HATs: 16-17 mm standoffs +
  the tall header over the cooler.

## 2026-12-14: LiDAR accuracy and "what can't it see"; nut pockets

- **Corner caps / tower:** the module's corner fastener is a 10-32 bolt from BELOW with a lock nut; caps and tower now
  have hex nut pockets (FIT.md). Owner is buying bolts: 2 x 2-1/2 in (plain corners), 2 x 2-3/4 in (LiDAR corners).
  Old towers must be reprinted. The tower reprint was printing today: check the nut and LiDAR fit.
- **Bench LiDAR walls:** drawn after 1 s still, now **wiped 1 s after the LiDAR sees through the spot** (tested on the
  Pi: works). Manual drive passes over map walls by design (the safety check stops only for what is seen now).
- **C1 accuracy:** within ~1/2 in up to 3.5 ft, ~1/4 in at 6.5 ft (tape check). Sees black, glossy black (to ~68 deg
  from straight-on), a glass window straight on, 1/4 and 1/8 in edges at 7.5 in.
- **Still to test:** thin things at ~30 in, low things, glass at an angle, a mirror. Laptop reader:
  `tests/hardware/lidar-laptop/lidar_laptop.py` (C1 on COM7, driver installed). Or on the Pi: `tools/lidar_view.py`.
- **Next on the plan:** "bench follow-me" (the wheels turn toward a person walking round the LiDAR, drive while they
  are > ~1.5 m away) was planned for today and not built.
- **Check on the Pi first:** `lidar_rplidar.py` changed (optional termios import); the Pi was off when it was pushed, so
  run `python3 -B -m unittest discover -s tests/pi_python` there after sending the bundle.
- **Pi:** at 7969a11. Its LiDAR didn't come up at boot (USB error -71); unplug/replug fixed it.

## 2026-12-11 evening: one real C1 on the bench, LiDAR tower printed parts, follow mode

- **Real C1 works** (`/dev/ttyUSB0`, 10 turns/s, ~500 pts). **Left/right check passed**: it counts clockwise from the
  top, as `lidar_bus.js` assumes; the owner's "front" is its 0-degree mark. `tools/lidar_view.py` = simple web view
  on port 8790.
- **Hallway stop test** (`tests/hardware/app-drive-test/hallway_stop.py`, laptop, instead of the mirror): wheels
  drive forward, the real LiDAR stops them ~30 cm from a hand. Worked.
- **Test 3, real LiDAR in the dry run:** `node tools/pi_dry_run.js --no-demo --real-lidar /dev/ttyUSB0
  --real-lidar-range 0.4` (+ the mirror). The LiDAR is a model of the whole desk (`tools/bench_lidar.js`): hold a
  hand on the side the wheels roll toward and move it in: stops at ~10 cm (the brain's STOP_GAP; on blocks the gap
  never closes, so 25 cm doesn't stop it). Worked on the bench. **New, not yet run on the Pi:** what the real LiDAR
  sees in one spot for 1 s is drawn on the room map as a wall (`hwUpperToMap`, benchCell: the pretend LiDAR doesn't
  erase it, position matching skips it); `--real-lidar-no-map` turns it off. Send the Pi the latest bundle first
  (last one sent: maxdesk34; the Pi needs the commits after 78d5ab2).
- **Range 0.4 on the bench** because the motor/cables sit ~0.5 m from the LiDAR at 50-69 deg.
- **The Pi restarted by itself ~17:58** (log cut mid-line, no throttling): cause unknown. Watch for it.
- **3D prints** (`hardware/cad/corner_cap/`, FIT.md): `lidar_tower.stl` x2 (C1 in a snug pocket, no screws; scan at
  230 mm; window height measured), `corner_cap_lidar.stl` x2 (pocket the tower's foot keys into), `corner_cap.stl` x2.
  Screw 1/2 in longer at LiDAR corners. Copies in the owner's Downloads. Not printed yet.
- **Follow me mode** (LiDAR tracking + phone motion to pick you in a group) is in, tested in the dry run; 0.8 m/s kept.
- **Offered, not started:** real PDH current; planner waits in the why-line.

## 2026-12-11: LiDAR setup ready; Pi timing

- **When the C1s arrive:** follow `robot/pi/README.md` → LiDARs, "When the LiDARs arrive": `tools/lidar_ports.py
  --write` → `node tools/lidar_check.js` (box check) → `--find-ignore` → `--align` (then `--align --write`) → app
  3D tab "Colour each LiDAR". Try `--align --sim` first.
- **Pi timing:** run `node tools/pi_dry_run.js --seconds 120` on the Pi; each report now has a "slowest step ... ms:"
  line naming the job and whether it was waiting. Reinstall the service for `Nice=-10`
  (`sudo bash robot/pi/systemd/install.sh`).

## Bench day 2026-12-10: real wheels follow the virtual desk; jam = caster; wheel panel, history, real battery

- **Mirror test setup** (until the CAN HAT): Pi dry run (`tools/pi_dry_run.js --no-demo`) is the virtual desk.
  `tests/hardware/app-drive-test/mirror_link.py` on the laptop sends its motion to the roboRIO bench program's
  **Phone app** mode, so the real modules (on blocks) follow Summon / manual drive. It also relays the roboRIO's
  **real battery** (`/MaxDesk/battery`) and **real module states** (`/MaxDesk/wheels`) to the Pi's app, and jam
  resets back (`/MaxDesk/resetJam`). Run it with `py -3.13 mirror_link.py --pi http://10.3.12.134:8787 --code <code>`.
  Only one copy can run (port 48091). It recovers when the Pi restarts.
- Wheel **twitching** was two mirrors running at once; the **"stopped after a Pi restart"** issue was the virtual
  clock going back to 0. Both are fixed.
- **Bench program:**
  - a jammed module goes **loose (coast) like a caster**;
  - **wheels straighten on enable** (2 s, 3°);
  - publishes battery and wheels for the app;
  - **jam reset from the app.**

  All tested on the desk.
- **App:**
  - **Wheels panel** on the Drive tab (direction, speed, amps, temperature, OK / Jammed / Stalled / Fault / Missing),
    with a **"Fixed it: reset jam"** button;
  - **Wheel problems** history (saved in `~/.maxdesk/wheel-events.json`, with Clear);
  - **room plan on the Drive tab**;
  - **battery % / V toggle.**
- **Pi:**
  - battery % from the lead-acid resting curve, load-corrected and smoothed;
  - straighten on start and after an e-stop.
- **Ready for the CAN HAT (Friday):**
  1. `python3 tools/can/hat_check.py --setup` (overlay, can0, then listens for SPARKs 1-8 and offers the enable test);
  2. then `node robot/pi/desk.js` (the real desk; checked in pretend mode on the Pi today);
  3. then **Check wheels** in the app (Wheels panel).

  Measure the SPARK battery offset (`"battery": {"offsetV"}` in desk.json, default -1.0 V) against a meter.
- **New in the app:**
  - walls drawn at 5 cm where the LiDARs hit;
  - closest-gap badge;
  - "why did it stop?" line;
  - Check wheels;
  - Hot motor warning;
  - Battery graph and time left (History).

  Pi steps ~2.5-3 ms after a black-box fix; short ~28 ms spikes still to look at.
- The desk corners only *look* inside walls on the plan (20 cm wall squares). The pretend room counted 0 touches,
  and the closest approach was 12.5 cm.
- **Pi ↔ roboRIO Ethernet** doesn't work yet: no 2026 `pyntcore` build for aarch64 (only armv7l), and the
  link-local setting needs sudo. Not needed after the CAN HAT.

## Bench day 2026-12-09: CANivore can't drive the SPARKs and is the bus noise; first power numbers

- **CANivore on Linux can't send classic CAN** (took 95 of 7,191 frames), so the firmware-25 enable test proved
  nothing. It **also disturbs the bus** even while only listening: with it plugged in the roboRIO saw Bus Off and
  receive errors and SPARKs 1/7 dropped out; with it unplugged, zero errors (wiring and termination are fine).
  **It is now off the desk's bus.** Wait for the CAN HAT, then run `tools/can/fw25_enable_test.py`. It now says
  plainly when the adapter refused frames (`tx` in the helper's status).
- The Pi's FRC heartbeat now carries the UTC time of day like the roboRIO's (bytes 0-3).
- **Power, on blocks, joystick ~1 min** (DS log): 48.5 A peak, median 1.5 A, 0.92 Wh; battery 12.43 -> 10.95 V
  lowest. PDH channels: drive motors on 0, 1, 10, 16 (11-13 A peaks), steering on 2, 3, 11, 17 (2-3 A); the self test
  passed on all four modules after the redeploy (drive +-10 % moved 0.91-0.93 m on every module). Read power from
  **Driver Station logs** (record = 47 bytes; PDH = 20 x 10-bit, 3 per 4 bytes LE, + 4 x 8-bit /16).
  `tools/battery_log.py` (listen only) waits for the HAT. The SPARKs read the battery ~1 V high.
- Rough real-world estimate: idle electronics dominate (~2.5-3 A with roboRIO + radio + Pi + LiDARs + SPARKs), so
  ~3-4 h per 18 Ah battery used to ~50 %. Dropping the roboRIO/radio, a sleep mode, or LiFePO4 extends it.
  **Measure the idle current** (DC clamp, or the PDH total) to firm this up.
- Battery test routine: charge to "done", rest 2 h+, note the resting volts per battery (full = 12.8-13.0 V),
  stop at 11.8 V resting.
- The roboRIO runs a bench build older than f985307: after a failed start-up configure, enabling can't save
  settings and all modules stay STOPPED. **Redeployed 2026-12-09** from `firmware/module-test`; if a start-up configure still fails, Restart Robot Code
  while disabled.
- Safety pins: 29 (front) passed; 31, 32, 37, 13, 7 need a female-female jumper.
- **Phone app on the real Pi passed** (Pi on Building 21 Wi-Fi, dry run, phone paired at http://<pi>:8787). The Pi
  doesn't send live LiDAR dots yet (cloud chat).
- Per-LiDAR app status is with the cloud chat (`CHAT-BRIEF-2026-12-09-lidar-app.md` on the laptop).

## Pi 4 speed test PASSED + Pi access notes (2026-12-07) -> for every chat

**Speed test (Job A 2), Pi 4 Model B Rev 1.5, 2 GB, Raspberry Pi OS trixie 64-bit, Node 22.23.5, laptop USB-C charger:**
`node tools/pi_dry_run.js --seconds 600`, full 600 s, 36,001 steps, demo driving the whole time.
- Step time **avg 2.9 ms** (budget 16.7 ms; laptop 0.8 ms). After the first minute: worst 35.5 ms, **36 of 32,393 steps
  over budget (0.1 %)**, usually 0-2 per 10 s, never more than 9. Started late by at most 23 ms after warm-up.
- First 60 s (warm-up): worst 101 ms, 23 steps over, late up to 134 ms. Normal start-up, says the tool.
- CPU **~24 % of ONE core** (20-53 %): the Pi 4 has 4 cores. Memory 96 MB -> 155 MB in the first minute, then
  **flat 157-160 MB** for 9 minutes (no leak).
- Temperature 51 C max (bare board, no fan), `throttled=0x0` the whole time, Pi up 32 min with no restart.
- Verdict: **the Pi 4 has plenty of headroom for the desk software.** Open question before choosing it over the Pi 5:
  four real LiDARs + the Python helper (the dry run uses pretend ones), and the occasional slow step (1 in 1000).

**Getting at the Pi 4 (`maxdesk1`):**
- It now trusts this laptop's SSH key (napolean laptop), added with the SD-card script (`docs/PI-SETUP.md` 5). The
  password was reset 2026-12-07 by the owner (not written anywhere here); `sudo` works with it.
- On a straight Ethernet cable to a laptop (USB dongle) it works with no setup: `ssh maxdesk@maxdesk1.local`
  (IPv6 link-local). **Trap:** with no DHCP server on the cable, NetworkManager gave up after a few minutes and
  switched eth0 OFF for 5 minutes at a time ("ip-config-unavailable"). It looked exactly like the Pi freezing; the Pi
  was fine. Fix: `sudo nmcli connection modify "Wired connection 1" ipv4.dhcp-timeout infinity ipv4.may-fail yes
  connection.autoconnect-retries 0`.
- Power: an A-to-C cable from laptop USB really is too weak (it was unstable); USB-C to USB-C from the laptop held
  at idle; a laptop USB-C charger is what the speed test ran on.
- The Pi has no internet on the cable: update its code by `git bundle` from the laptop (`scp`, then
  `git pull --ff-only /tmp/maxdesk.bundle origin/main`).
- Logs are now kept across restarts (`/var/log/journal`).

**Still to do on the Pi 4:** phone app (Job A 3), safety pins (Job A 4), then the CANivore zero-motion enable test
(`tools/can/fw25_enable_test.py`, roboRIO off the bus) with the bench frame.

## LiDAR self-mask done: Job B 1 (2026-12-05)

The LiDARs can now ignore the desk's own legs, posts and motors. Each unit in `desk.json` `"lidars"` may have
`"ignore": [[from, to, range], ...]`: the unit's own degrees (clockwise, `[350, 15]` crosses 0), and optionally a
range in m (only nearer points dropped, so things seen through a gap still count). Bad settings, or ignoring 180
degrees or more, stop the desk at start-up. `lidar_bus.js` units() now reports `ignored`, and `rawScan()` /
`unitRays()` are new. No outline filter, so bay watch still sees the open bay. `node tools/lidar_check.js
--find-ignore` (area cleared) prints each unit's sectors ready to paste. lidar_check now also reads desk.json's
"lidars" instead of only the defaults. Documented in `docs/PI5-SETUP.md` section 6; 9 new tests in
`tests/pi/test_lidar_bus.js`. Needs real LiDARs on the desk to get the actual sectors.

**Pi 4 today (Job A): not done.** The Pi 4 (`maxdesk1`) reached the laptop over an Ethernet dongle (link-local, no
setup needed). It kept freezing a few minutes after boot on an A-to-C cable from laptop USB, and stayed up on a C-to-C
cable from the laptop's USB-C port. Login failed: the password from the 2026-11-25 reset isn't known on this laptop,
and this laptop's SSH key isn't on the Pi yet. Next time: the SD-card key script (`docs/PI-SETUP.md` section 5), or
the right password, then the speed test.

## Pi 4 notes and CAN scripts added to the repo (2026-12-05)

The 2026-11-30 chat wrote `docs/PI-SETUP.md` and the `tools/can/` scripts (`can_ids.py`, `can_summary.py`,
`can_trace.py`, `cut_capture.py`, `fw25_listen.py`, `fw25_enable_test.py`, README) but they never reached GitHub.
Now they're here, unchanged. The Pi 4 is `maxdesk1.local`, user `maxdesk`. The CANivore enable test
(`fw25_enable_test.py`) has still not been run.

## New chat today? (2026-12-05)

Start with `docs/CHAT-BRIEF-2026-12-05.md`: the project in short, the Pi 4 tests for today, and the software jobs
that need no Pi (LiDAR self-mask, bay watch at the new height, a one-command Pi check, doc cleanup).

## Test plan: Pi 4 now, Pi 5 later (2026-12-02) -> for whichever chat runs the tests

The owner has only a **Raspberry Pi 4** for now (Pi 5 bought soon). The Pi 4 runs the same software, just slower,
and the CAN HAT, LiDARs and safety pins work on it too (same header pins). Walk the owner through these one at a
time, in plain words, and write the results back here (newest first).

**Now, on the Pi 4 (results carry over to the Pi 5):**
1. **Setup practice:** `docs/PI5-SETUP.md` steps 1-2 on the Pi 4 (flash, SSH, Node 22, clone). First check
   `uname -m` says `aarch64` (Node 22 needs 64-bit Raspberry Pi OS). Username lowercase (capitals broke SSH before).
2. **Speed test:** `node tools/pi_dry_run.js --seconds 600`. Record the step time (avg / worst; budget 16.7 ms),
   lateness, CPU % and memory from the 10 s reports, plus `vcgencmd measure_temp` near the end. The laptop
   averaged 0.8 ms. Memory must stay flat. If the Pi 4 has lots of headroom, note it: the Pi 4 might run the
   finished desk (not decided: the dry run uses pretend LiDARs; four real ones add load).
3. **Phone app:** while the dry run runs, open the address it prints on the phone (same Wi-Fi), pair, summon the
   pretend desk. Record whether pairing and the summon worked.
4. **Safety pins (needs one jumper wire):** `sudo apt install -y python3-gpiozero python3-lgpio`, then
   `python3 robot/pi/safety_inputs.py --pin front=5`. Header pin 29 wired to GND pin 30 -> `"front":0`; wire
   pulled -> `1`. Repeat for 6 (pin 31), 12 (32), 26 (37), 27 (13), 4 (7). Table in `docs/PI5-SETUP.md` step 4.

**If the parts arrive before the Pi 5 (all work on the Pi 4):**
5. **CAN HAT loopback, no motors:** `docs/PI5-SETUP.md` step 3 config, then
   `sudo ip link set can0 up type can bitrate 1000000 loopback on`; `candump can0` in one window, `cangen can0` in
   another: frames scroll = HAT + driver OK. (Take it down and back up without `loopback on` for real use.)
6. **One LiDAR straight into a Pi USB port:** `node tools/lidar_check.js` (C1, 460800 baud). Points per scan, no
   "resync" errors.
7. **Real SPARKs (most important; nothing has been checked on real SPARKs yet):** bench frame ON BLOCKS, Pi + CAN
   HAT (or the CANivore, untested here: `candump` first), roboRIO unplugged from the chain, 120 ohm at each end
   (~60 ohm between CAN H and L with power off). `node tools/pi_bench.js --firmware 25`: Readout (angles ~0 with
   wheels forward, changing when turned by hand), then Self test, then Joystick (hold RB). Stop at the first odd
   reading and report it (`robot/pi/README.md`, "Not verified on hardware yet").

**Only on the Pi 5, when it arrives:**
8. **Power:** through the Pi power module + 5 A USB-C cable: `vcgencmd pmic_read_adc EXT5V_V` ~5.1 V and
   `vcgencmd get_throttled` = `throttled=0x0` after a few minutes of the dry run.
9. **Quick re-runs:** safety pins (the Pi 5 reads pins through a different chip; gpiozero/lgpio handles it), a
   1-minute dry run, and any of 5-7 not yet done.

## Frame and LiDAR changes (2026-12-02, later) -> for the hardware chat

- Build order: the back rail and side rails bolt onto the four swerve modules first (the modules are the corners),
  then the leg rails, tie plates, cross brace, gussets.
- **Cross brace is now level** between the leg rails: 42 in long (was 46 on top), a Thrifty 2 x 1 tube plug in each
  end, 2 x #10-32 x 1-1/2 in into each plug. Both on the Refinery sheet. The 8 gussets: leg rails to back rail and
  cross brace to leg rails, top and bottom.
- **Low LiDARs lower and closer:** short posts right beside the FL and BR modules, scan just above the NEO motor top
  (~9 in). Not lower: the motor would block a slice (no self-mask in software yet) and bay watch needs the chair's
  column, not its star base. Default positions in lidar_bus.js not changed (~3 cm off); measure into desk.json.
- 3D build animation: https://claude.ai/artifact/3VZa6rN27kqfwtLT4K1jvQ

## Assembly guide (2026-12-02) -> for the hardware chat

New: `docs/ASSEMBLY-GUIDE.md`, the build in order (tools, Pi on the bench, CAN, frame, power, LiDARs, bumpers and
E-stop, caps, first power-up). The E-stop contactor coil is fed from after the main breaker through a small inline
fuse and the button's NC contact 1; contact 2 goes to GPIO 27. Please check it against what you know of the PDH.

## Parts list changes (2026-12-02) -> for the hardware chat

The shopping list now lives in a Google Sheet the user edits; `docs/Summon_Desk_BOM.xlsx` is an export of it (2 Dec).
Changes that affect wiring and the build:
- **Power:** only ONE converter: a Pi 5 power module (12 V → 5 V 5 A USB-PD, Geekworm), fed from a PDH low-current
  channel (10 A mini fuse, 18 AWG) through a screw-terminal 5.5 × 2.1 mm DC plug, then a 5 A USB-C cable to the Pi.
  The LiDAR USB hub (Waveshare 4-ch USB 3.2) takes 12 V straight from another PDH low-current channel. No soldering.
  docs/PI5-SETUP.md has the steps.
- **3D printing:** PLA / PETG / ABS / ABS-GF only, no TPU. Corner caps are hard PETG/ABS with a 3 mm lip that rubber
  edge trim clips onto. Electronics sit on printed trays (no insulating sheet); printed clips instead of Dual Lock.
  Gussets, tie plates, crush sleeves and the belly pan stay metal.
- Rubber grommets are bought (not printed).

## Test round results (2026-12-01, later) -> for the hardware chat

All software tests pass: `scripts/verify.sh` 36/36, `--full` 43/43, CI green on every job. A 30-minute
full-stack dry run (`tools/pi_dry_run.js`) averaged 0.8 ms per step against a 16.7 ms budget, using 6% CPU.
It found a memory growth, which was in the pretend SPARK bus only, now fixed (c66f0a8); memory is flat now.
New since your last look: with a chair pushed into the bay, driving by hand only obeys moves straight away
from the chair (8cf67a3).

Please check these on the real hardware (software can't prove them):
1. Firmware 25 on the Pi: `node tools/pi_bench.js --firmware 25`, frame on blocks. Do the SPARKs enable
   (green/fast blink) and does Readout show the steering angles?
2. RPLIDAR C1 at 460800 baud: `node tools/lidar_check.js`. Points per scan, and no "resync" errors.
3. With the LiDARs mounted: do the desk's own legs/frame show up as close points? Run `lidar_check` with
   nothing around the desk and report any points under 0.4 m. (The person/chair check doesn't model them yet.)
4. `~/.maxdesk/desk.json`: list only the LiDARs actually fitted (docs/PI5-SETUP.md section 6).

## Note from the software chat (2026-12-01) -> for the hardware chat

Read this first. Everything below is pushed to `main`, CI green (`scripts/verify.sh --full` 43/43). Please write your
results back into this file (a dated section like this one) so the software chat sees them.

**Changed since your 2026-11-30 notes (pull before working on the Pi):**
- **roboRIO bench program fixed** (`firmware/module-test`, redeploy to get it): no more "NaN rotations" (the steering
  SPARK is told to always send its own count; if missing it says "reading not available"); the settings retry saves
  only while disabled (fixes "Cannot persist parameters while the device is enabled"). The false "needed 20 %" note
  was fixed earlier: if you still see it, the roboRIO is running an old deploy.
- **Brain uses the real 48 x 30 in desk** + localisation retuned (details in HANDOFF.md).
- **LiDAR reader for the 4x RPLIDAR C1**: `robot/pi/lidar_rplidar.py` + `lidar_bus.js`, check tool `node tools/lidar_check.js`.
- **Under-desk LiDARs protect the desk top** (tables/counters), **bumpers**, **bay watch** (no motion while someone sits at
  the desk; slides out from under an empty chair first).
- **Safety switches on GPIO** (`robot/pi/safety_inputs.py/.js`): bumper chains, E-stop sense, cord switch. Default BCM pins
  **front 5, back 6, left 12, right 26, E-stop 27, cord 4** (moved off 24/25: the CAN FD HAT uses those). Each a
  normally-closed chain pin -> GND. Needs `python3-gpiozero` on the Pi.
- **Real start-up**: `node robot/pi/desk.js` (bridge + desk + SPARKs + LiDARs + switches; settings `~/.maxdesk/desk.json`;
  `--sim` = all pretend). Auto-start: `sudo bash robot/pi/systemd/install.sh`. Default `can.firmware` is **25**.
- **Pi 5 + CAN FD HAT setup steps**: `docs/PI5-SETUP.md`.
- The phone app now shows bumpers / someone at the desk / LiDAR state, and trip outcomes bump / person / chair.

**Asks for the hardware chat, in order:**
1. **The CANivore enable test** from your notes (frame on blocks, roboRIO off the chain). Report: did the SPARK lights go
   solid? CAN error counters before/after? If yes, run `node tools/pi_bench.js --firmware 25` Readout then Self test
   and paste the output here.
2. **Pi smoke test of the new code** (no motors needed): `git pull`, `sudo apt install -y python3-gpiozero`, then
   `node robot/pi/desk.js --sim` should print "Running." and `node tools/lidar_check.js --sim` should show 4 units.
   Also try `python3 robot/pi/safety_inputs.py --pin estop=27` with nothing wired: it should print `"estop": 1` lines
   (open chain = tripped). Paste any errors here.
3. **Redeploy `firmware/module-test`** to the roboRIO and run Self test once: confirm the direction-check lines now say
   "(steering motor turned X rotations)" with a number, and no "needed 20 %" on healthy modules.
4. When parts arrive: RPLIDAR C1 on USB -> `node tools/lidar_check.js` (does it stream at 460800 baud? any "not like
   an RPLIDAR" errors?), and the CAN FD HAT per `docs/PI5-SETUP.md`.
5. Pi 4 still shows under-voltage (0x50000) on laptop USB: a 5 V 3 A supply before long tests.

Never paste passwords or tokens into a chat or this file.

## Done since 2026-11-25

**Pi 4 (`maxdesk1`, user `maxdesk`, on the shared Wi-Fi, `ssh maxdesk@maxdesk1.local`)**
- Password login stopped working. Fixed by a one-time script on the SD card's boot partition that added the
  owner's PC SSH key and set a new password (owner-chosen, never shown in chat). The card is cloud-init style.
- Code updated to the latest `main`; `node tools/pi_bench.js --sim` works with the Xbox controller on the Pi
  (all modes, self test steering OK).
- The Pi can push to GitHub by itself: a repo **deploy key** (`~/.ssh/maxdesk_deploy`, write access, titled
  `maxdesk-pi` in the repo's Settings > Deploy keys). Plain `git push` in `~/MaxDesk` works. (A fine-grained
  token gave 403 twice; not needed now.)
- Still on laptop USB power: `vcgencmd get_throttled` = 0x50000 (under-voltage). Needs a 5 V 3 A supply.
- The Pi has no Java, so `scripts/verify.sh` shows 1 expected FAIL there (Java core). GitHub CI runs it fine.

**Firmware 25 CAN capture (job 1 of the old handoff: done)**
- Pi 4 + CANivore spliced into the bench CAN chain with two Wago lever connectors at the roboRIO end
  (yellow Wago: chain + roboRIO jumper + CANivore CAN H; green the same for CAN L). CANivore terminator off
  (`caniv --any --termination false`, saved in the CANivore). With the roboRIO on the bus: ERROR-ACTIVE, 0 errors.
- Recorded `candump -L` while the roboRIO ran Readout and Self test: all four modules PASS. 583k frames, 6 min.
- Files: repo `docs/captures/capture-fw25-2026-11-25.zip` + `...-NOTES.md` (decode table). A 5 s slice is the
  test fixture `tests/pi_python/fixtures/fw25_selftest_FL.log`.
- Gotcha seen: the roboRIO program had booted while it was off the bus, then tried to save SPARK settings while
  enabled ("Cannot persist parameters while the device is enabled", all modules STOPPED). Restart Robot Code fixed it.

**What firmware 25 does (from the capture)**
- **Enable = the roboRIO's FRC universal heartbeat `0x01011840`**, byte 4 = `0x13` enabled / `0x01` disabled.
  REV's old heartbeat `0x02052C80` (what firmware 24 / sparkcan use) was never sent.
- Duty cycle command unchanged: class 0 / index 2, float32 at byte 0.
- Status moved to class 46: 46/0 = duty int16, volts, amps, temp (firmware-24 packing); 46/2 = motor encoder
  [velocity, position] floats; 46/5 = absolute encoder [velocity, position] floats, radians.
- Status units are what `firmware/module-test` saved: drive metres and m/s, absolute encoder radians.
- Parameter-write format not worked out (classes 9/12/14/18/19/63 seen during configure).

**Code pushed in 796ac49**
- `robot/pi/spark_can.py --firmware 25` (EXPERIMENTAL): sends the FRC heartbeat, decodes class 46 and converts
  back to rotations / rpm, writes NO parameters (relies on what module-test saved), and refuses to enable (sends
  nothing at all) while it hears a roboRIO heartbeat. Firmware 24 stays the default.
- `spark_bus.js` (`firmware` option) and `tools/pi_bench.js --firmware 25` pass it through.
- Tests: `tests/pi_python/test_spark_can_fw25.py` (real captured frames + replay), a firmware-25 pi_bench self
  test in `tests/pi/test_spark_bus.js`. README section "SPARK firmware 25" in `robot/pi/README.md`.
- Checked on the real bus, listen-only: the helper read all 8 SPARKs (13.1 V, 24 C, all wheels 0 deg robot).
- **Not proven yet: that the SPARKs enable / move for the Pi.**

## In progress right now

**Zero-motion enable test through the CANivore** (can the Pi drive the SPARKs before the CAN HAT arrives?).
Script `~/enable_test.py` on the Pi: counts down, then sends the firmware-25 "enabled" heartbeat with every
SPARK at 0 % for 8 s through spark_can.py, prints CAN error counters before/after.
Setup needed (was not ready: CANivore not plugged into the Pi, `can0` missing):
frame on blocks; CANivore USB in the Pi; CANivore CAN H/L in the Wagos with the SPARK chain; **roboRIO jumper
pulled out of both Wagos**; battery + PDH on. Run: `ssh -t maxdesk@maxdesk1.local "python3 enable_test.py"`.
Watch the SPARK lights: blinking -> solid = the Pi's enable works (next: Readout, then Self test with
`node tools/pi_bench.js --firmware 25`, hand near the E-stop). Orange / no change = CANivore can't transmit
classic CAN (expected risk: CTRE says it is CAN-FD-only; on 11-16, alone with the SPARKs, it showed ~8 bus
errors/s and a TX error counter of 128) -> wait for the MCP2518FD CAN HAT.

## Still to do
1. The enable test above, then (if it works) the first supervised Pi-driven self test.
2. Bench tidy afterwards: roboRIO jumper back in the Wagos, or the chain wires straight back into the roboRIO.
3. 5 V 3 A supply for the Pi (Pi 5 needs 5 V 5 A).
4. (Fixed 2026-12-01, redeploy to get it) roboRIO bench program (`firmware/module-test`): self test printed "steering motor turned NaN rotations"
   and "needed 20 % to move" on all four modules (probably reading the steering encoder wrong on firmware 25, not
   stiff modules); configuration retry tries to persist settings while enabled (only retry while disabled).
5. From the old list: LiDAR reader (done 2026-12-01), bumper GPIO reader, Pi auto-start (systemd), Pi 5 + CAN HAT
   setup notes, ordering from `docs/Summon_Desk_BOM.xlsx`.
6. Owner: delete the unused `maxdesk-pi` fine-grained token at github.com/settings/personal-access-tokens.

---

# Earlier summary (2026-11-25)

Hand this to a new chat. The full history is in `docs/HANDOFF.md`; this page is the short version plus the jobs
that need someone at the owner's computer.

**Repo:** https://github.com/Nmin217/MaxDesk (branch `main`, public). All work below is pushed and CI is green.
**Owner preferences:** explain plainly and in depth; one step at a time; don't clutter the app; no pull requests
unless asked. The owner can do software any time and hardware now and then.

### Where things stand

**Bench frame (4 MAXSwerve modules, roboRIO + Driver Station, SPARK firmware 25):** all four modules PASS the
self test. Front = top of the owner's photo. CAN IDs (drive/turn): FL 1/2, FR 3/4, BL 5/6, BR 7/8. Zeroed with
the 3D-printed jig, so each wheel's zero direction is set in code (`zeroPointsDeg`: FL 90, FR 0, BL 180, BR -90).
BR has the Through Bore **V2** encoder, the others V1. Spacing ~1 ft centre to each module (0.216 m each way).
Known niggle: SPARK 2 (FL steering) sometimes times out on CAN at startup; re-seat its CAN wires.
Program: `firmware/module-test` (firmware 25) or `firmware/module-test-2024` (firmware 24). Modes picked with the
Xbox Start/Back while disabled; hold RB to run. Spacebar in the Driver Station = E-stop (needs a roboRIO reboot).

**The real desk build (designed, parts not bought yet):**
- Desk top 48 x 30 in, legs 43 in apart (T-feet removed). Frame from AndyMark 2 x 1 in pre-drilled tube (47 in
  sticks, 7 to buy): back rail 44, side rails 26 x2, leg rails 29 x2 (legs bolt through them), cross brace 46.
  **No front rail**: the front is open so a chair rolls in. Each side rail is tied to its leg rail into one beam.
- Belly pan at the back only (1/8 in aluminium recommended). SPARK pairs on small 3D-printed shelves beside each
  module; 12 AWG power extensions with Powerpoles; one CAN chain ending at the PDH (terminator on).
- Four RPLIDAR C1: two low on the frame (front-left, back-right, ~10 in up, above the motors) for mapping; two hung
  under the desk top (front-right, back-left) for table/counter height. Powered USB hub with its own 5 V supply.
- Bumper strips with normally-closed microswitches on the desk-top edges and the side/back rails.
- Control: new **Raspberry Pi 5** + a **CAN FD HAT with an MCP2518FD chip** (not MCP2515) or a CANable 2.0.
  CANivore, Xbox/Logitech controller, Pi 4 and roboRIO are temporary test gear.
- TPU 3D-printed caps to round off the module corners.
- BOM: `docs/Summon_Desk_BOM.xlsx`, sheet "Have vs need" (about $1,277 still to buy, estimates).
- Drawings (claude.ai artifacts, owner's account): 3D model https://claude.ai/artifact/Bqm4uKXW8i6BVpCntfKC5M ,
  wiring plan https://claude.ai/artifact/RoZQ86JR58cGh7ELdGLohV

**Software built recently (all tested, see `robot/pi/README.md`):**
- Pi drives the SPARKs without a roboRIO or Driver Station: `robot/pi/spark_can.py` (CAN helper, SPARK
  **firmware 24** format), `spark_bus.js`, `xbox.js`, and the Pi bench program `tools/pi_bench.js`
  (`--sim` for pretend SPARKs). Safety: SPARKs only get the enable heartbeat while RB is held and the program is
  alive; runaway/stuck steering guards.
- Bumpers: `io.readBumpers()` -> stop on a new bump, only drive away while pressed. GPIO reader still to write.
- Bay watch (`robot/pi/bay_watch.js`): someone sitting at the desk = no motion; an empty chair = the desk slides
  straight out from over it first. Thresholds need checking with real LiDARs.

### Open decision: keep SPARK firmware 25 (no downgrade)?

The CAN helper speaks firmware 24. Community work (github.com/orribbie/sparkcan_pybindings, "sparklib-py" on
Chief Delphi) has reverse-engineered much of firmware 25 (status frames moved to API class 46; absolute encoder in
status 5 as velocity + position floats; heartbeat and duty-cycle commands look unchanged). Not official, not fully
proven. Plan: add a `--firmware 25` mode to `spark_can.py`, then confirm it against a real capture (below). If 25
has a blocker, downgrading all eight SPARKs to 24 is the proven fallback.

### Jobs that need someone at the owner's computer (2026-11-30: 1-3 done, see above)

1. **CAN capture on firmware 25** (10 minutes, frame on blocks). The roboRIO keeps driving; the Pi only listens.
   - Pi 4 + CANivore on the same CAN wires (CTRE's `canivore-usb` package makes it a Linux CAN interface).
   - `sudo ip link set can0 up type can bitrate 1000000` (skip if the CANivore interface is already up), then
     `candump -L can0 > capture.log` while running Readout and then Self test from the Driver Station.
   - Ctrl+C, and get `capture.log` to the chat (or commit it under `docs/captures/`).
2. **Pi login:** the username is lowercase `maxdesk` (capitals broke SSH before). Change the password with
   `passwd`: an earlier one was posted in a chat. Never paste passwords into a chat.
3. **On the Pi:** install Node 22, git and can-utils; `git clone https://github.com/Nmin217/MaxDesk`; try
   `node tools/pi_bench.js --sim` with the controller plugged into the Pi.
4. **Ordering** from the BOM: tube, Pi 5 kit, CAN FD HAT, 4 LiDARs + hub, fasteners, belly-pan sheet, wire.

### Next software jobs (no hardware needed)

- `--firmware 25` mode for `spark_can.py` (then verify with the capture).
- LiDAR reader: done 2026-12-01 (see HANDOFF). Upper LiDARs in the safety check, bumper/E-stop/cord GPIO reader, desk.js start-up and systemd auto-start: done 2026-12-01.
- Pi auto-start on boot; Pi 5 + CAN HAT setup notes.
- Desk size, wheel layout and LiDAR spots are in the brain (2026-11-30, see HANDOFF). Re-measure when built.
- **Shipping (owner, 18 Dec):** CAN HAT, USB hub and 3 more RPLIDAR C1s are on the way, due **30 Dec and 5 Jan**
  (which arrives when: not known). BOM marks them Shipped (light blue). Still to order: the 17 mm M2.5 standoffs.
