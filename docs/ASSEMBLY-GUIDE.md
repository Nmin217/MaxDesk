# MaxDesk assembly guide

How to build the desk from the parts in the Google Sheet (2 Dec 2026), in order. Each stage ends with a check
you can do before going on. Written before the parts arrived: when something you see doesn't match, stop and
tell the chat.

Work in this order: the Pi on the bench first (stage 1), so the electronics are known good before they go in the frame.

---

## 0. Tools you need

| Tool | Used for |
|---|---|
| Hacksaw or mitre saw with a metal blade, plus a flat file | Cutting the tube to length, smoothing the cut ends |
| Tape measure, square, marker | Marking cuts and holes |
| Drill + bits: 3/16 in (#10 bolt holes); 1/4 in step bit for wire holes | Holes in the belly pan, extra holes in tube |
| Hex keys: **5/32 in** (socket-head #10) and **1/8 in** (button-head #10) | Every bolt in the build |
| **3/8 in** wrench or nut driver | Every #10 nut |
| Wire stripper (10–22 AWG) | All the wiring |
| **Powerpole crimp tool** | Powerpole connectors on the 12 AWG leads |
| Multimeter | Checking voltages and the switch chains before plugging in |
| Small flat screwdriver | Screw terminals (DC plug, GPIO HAT, hub, CAN HAT) |
| Rivet tool | Only if you rivet the belly pan (bolting it works too, see stage 3) |

The FRC team or a makerspace probably has the Powerpole crimper and the saw.

---

**The whole desk in one 3D file:** `hardware/cad/whole_desk/` (STEP for Onshape / Fusion / FreeCAD, pictures, clash check).

## 1. The Pi on the bench (no frame yet)

**Parts:** Pi 5, active cooler, microSD, CAN HAT (or CANable USB adapter), 2 extra-tall stacking headers (one as a
riser over the cooler), M2.5 brass standoffs 16-17 mm (8) + M2.5 screws, GPIO terminal HAT, Pi power module, 5 A USB-C
cable, a few inches of 18 AWG.

1. **Cooler.** Peel the backing off its thermal pads and push its two spring pins into the holes beside the chip until
   they click. Plug its small cable into the 4-pin "FAN" socket next to the USB ports.
2. **Card.** Flash it on your computer: `docs/PI5-SETUP.md` step 1 (hostname `maxdesk`, user `maxdesk`, SSH on).
3. **Stack the boards** (only with the CAN HAT). The Active Cooler is ~13.7 mm tall, so a HAT on its normal ~11 mm
   standoffs would sit on the fan: every layer is raised. Bottom to top:
   - Pi 5 + cooler, on the printed mount (`hardware/cad/pi5_mount/`).
   - An **extra-tall stacking header as a riser**: its socket pushed down onto the Pi's pins, long pins pointing up.
     **M2.5 standoffs** in the Pi's corners, threaded ends down through the Pi into the printed mount's posts: nothing else to buy. Use the ones
     from the HAT boxes if they are taller than ~15 mm (over the fan); shorter ones touch it, then 16-17 mm is needed.
   - **GPIO terminal HAT** (pass-through type). Check from the side before screwing down: at least 2 mm of air above
     the fan. **Wire it now** (bumper, E-stop, cord switch): once the CAN HAT is on, its screws can't be reached.
   - Another **extra-tall stacking header** + standoffs as tall as the gap needs (measure: the CAN HAT must clear the
     terminal HAT's screw terminals).
   - **CAN HAT** on top; CAN wires into H/L and its terminator on BEFORE the roof (`stack_roof.py`) goes on.
   Line the pins up straight before pressing; a bent pin can short.
   *(With a CANable USB adapter instead: riser + standoffs + terminal HAT only; the CANable plugs into a USB port.)*
4. **Power, on the bench.** Use any 12 V supply first (a 12 V wall adapter with a barrel plug fits the module
   directly), or the battery through a PDH low-current channel:
   - Screw the 18 AWG red into the DC plug's **+** terminal, black into **−**.
   - Before plugging in: multimeter on DC volts, red probe in the plug's centre hole, black on the outside.
     It must read **+12 V** (a minus sign = wires swapped).
   - Plug into the module, 5 A USB-C cable from the module to the Pi.
5. **Software.** Power on, then `docs/PI5-SETUP.md` steps 2 and 3.

**Check:** `vcgencmd pmic_read_adc EXT5V_V` reads about 5.1 V, `node robot/pi/desk.js --sim` prints "Running.",
and `ip link show can0` exists.

---

## 2. CAN wiring (on the bench frame you already have)

Final desk: every wire, fuse and check is on one page, **`docs/WIRING.md`**.

**Parts:** CAN wire (yellow/green), WAGO lever nuts.

The CAN bus is one chain, not a star: Pi → SPARK 1 → SPARK 2 → … → SPARK 8 → PDH. Each SPARK has a yellow and a
green wire in and out. Yellow always joins yellow (CAN H), green joins green (CAN L).

Making a run longer: no crimping needed. Cut the pair, add a length of CAN wire (keep the two wires twisted together),
join both ends with **WAGO 221-412** (2 wires) or **221-413** (3 wires). **Not 221-613**: it is made for 20-10 AWG and CAN
wire is 22 AWG, so it can slip out. Tie the wire down on both sides of every join so nothing pulls on it.

1. Join each pair with a WAGO: lift the lever, push the stripped wire (11 mm, use the strip gauge on the side) all the
   way in, close the lever. Tug it: it must not come out.
2. At the Pi end: CAN HAT's **H** terminal = yellow, **L** = green. Switch the HAT's **120 Ω terminator ON**.
3. At the PDH end: yellow/green into the PDH's CAN terminals; its terminator switch **ON**.
4. Unplug the roboRIO from the chain (two controllers on one bus fight).

**Check:** power off, multimeter on Ω between yellow and green anywhere on the chain: **about 60 Ω** (two 120 Ω in
parallel). 120 Ω = one terminator off; 0 = a short; nothing = a break. Then powered:
`sudo ip link set can0 up type can bitrate 1000000` and `candump can0` scrolls. Then `node tools/pi_bench.js
--firmware 25`, frame on blocks (`robot/pi/README.md`).

---

## 3. The frame

**Sizes (changed 2026-12-28):** the frame is **43-1/2 x 30 in**, the desk top stays 48 x 30 in. The side rails run
right under the desk's two leg columns (41-7/8 in apart, centre to centre, measured 31 Dec; the rails are 42-1/2), so the legs bolt
onto the frame: no leg rails, no tie plates. The top overhangs the frame about 2-1/4 in at each end, hiding the
frame and the corner caps. Wheels: 40 in apart side to side, 26-1/2 in front to back.

Each swerve module is a corner: the 2 x 1 tube goes in between its upper and lower tabs and ends **3-1/2 in** from the module's
outside edge (REV drawing REV-21-3005-DR). So a rail between two modules is the frame size **minus 7 in**. The tabs reach 5-1/4 in, with 3 bolt holes
at 4, 4-1/2 and 5 in: 1/2, 1 and 1-1/2 in from the tube's end.

**Parts:** 3 tubes (+1 spare), printed tube plugs (2) + 4 x #10-32 x 1-1/2 in bolts, 2 gussets, #10-32 x 2-1/2 in bolts,
nylock nuts, printed crush supports (`hardware/cad/tube_inserts/`), the desk legs' M6 countersunk bolts, belly pan sheet, rivets (or bolts), grommets.

### Cut list (47 in tubes)
> **Changed 28 Dec.** Older copies said 35-7/16, 22 and 41-3/8: too short, they left out the modules' tabs.

| Piece | Length | How many | From |
|---|---|---|---|
| Back rail (between the two back modules) | **36-1/2 in** | 1 | tube 1 |
| Side rails (back module to front module) | **23 in** | 2 | tube 2 (both) |
| Cross brace (between the side rails, tube plugs in the ends) | **41-1/2 in** | 1 | tube 3 |

Measure from a factory end so the pre-drilled holes line up the same on every piece. Cut, then file the burrs off.
**Before cutting the back rail:** on the bench frame, check that a tube end really stops against the module body
(the module's outside edge about 3-1/2 in past the tube end), and that the tube's first hole is 1/2 in from its end, under the first hole of the
module's tab. If either is different, stop and change the lengths first.

### Layout
See it built in 3D, step by step with the sizes labelled: https://claude.ai/artifact/3VZa6rN27kqfwtLT4K1jvQ
(source: [`docs/3d/build-view.html`](3d/build-view.html)). The desk itself, with every size: https://claude.ai/artifact/V1vtV6QN82uamyzxraNEwi

- A U of rails: back rail between the back modules, a side rail down each side to the front module. **No front
  rail**, so your feet go under the desk.
- The **cross brace** runs side rail to side rail about 11 in in front of the back rail: it squares the U and is the
  front edge of the belly pan.
- The **desk legs** stand on the side rails. The desk's own crossbeam ties the two legs together up top, so the
  legs, the side rails and the cross brace make one stiff box.

### Assembly
0. **Crush supports first.** The tube wall is thin (1/16 in): every bolt that goes through a tube needs something solid inside. Print them:
   `hardware/cad/tube_inserts/` (its `FIT.md` has the order, the picture shows which goes where). They slide in from the ends and their holes line up with
   the tube's by themselves, so they must go in before the modules and plugs. Print the test block first.
1. **Rails onto the modules.** Bolt the 36-1/2 in back rail between the two back modules and a 23 in side rail from
   each back module to its front module, the same way the tube attaches on your bench frame. That gives a U with a
   module at each corner. Square it (measure both diagonals: they must match).
2. **Cross brace.** Push a **2 x 1 in tube plug** into each end of the 41-1/2 in brace, set it between the side rails
   about 11 in in front of the back rail, level with them, and bolt through each side rail into the plug
   (2 x #10-32 x 1-1/2 in per end). Pin the plugs in the brace with 2 x #10-32 x 2-1/2 in, see `hardware/cad/tube_inserts/FIT.md`.
3. **Gussets** where the cross brace meets each side rail: one **underneath** each joint (the leg plates lie on top), a #10-32 x 2-1/2 in bolt
   through each hole, **nylock nut** on the other side.
4. **Tightening:** snug the nylocks until the tube just starts to resist, then a quarter turn. Don't crank: the tube
   wall is thin and squashes.
5. **Desk legs.** Unbolt the T-feet (4 x M6 x 16 mm button heads per leg, 4 mm hex). Stand each leg column on its side rail,
   centred on it, where the desk top's front and back edges line up with the frame's. The column is 2 in wide
   and the rail only 1 in: **how it bolts depends on the column's 4 M6 holes** (about 1-3/8 in across, 2-1/4 in front to back: wider than the rail, so the leg plate):
   - holes within the rail's width: M6 bolts up through the whole rail into the column (about M6 x 65 mm), a washer
     under each head;
   - holes wider than the rail (most likely): a **leg plate** (1/4 in aluminium, about 3 x 4 in) on top of the rail,
     bolted down through the rail with 2 x #10-32 x 2-1/2 in + nylocks, and the column bolted to the plate's
     overhanging holes with 4 x M6 from underneath. Draft: `hardware/cad/leg_plate/` (its `FIT.md` lists what to measure;
     don't cut before that). It lies on top of the cross brace joint, so no gusset goes there.
6. **Belly pan:** `hardware/cad/belly_pan/` (CNC file, drawing, layout; read its `FIT.md` before cutting). 35 x 11 in, under
   the back rail and the cross brace, between the two back modules (not under them: the wheels are there). Fix it through the slots along
   both rails, with rivets or long bolts + nylocks. No wire goes down through the pan; where one crosses a cut edge, use a grommet.

**Check:** the frame sits flat on the floor (no rocking), the diagonals match, nothing moves when you push a corner.

---

## 4. Power and electronics into the frame

**Wire it from `docs/WIRING.md`** (diagram, wire table, checks in order).

**Parts:** printed trays, PDH, battery + strap + printed end cradles, 12 AWG, Powerpoles + roll pins, 18 AWG,
10 A mini fuses, SPARK holders, spiral wrap, zip ties.

1. **Trays:** screw/rivet the printed trays to the belly pan; the PDH, Pi stack and Pi power module go on trays, never
   straight on the pan.
   Where everything sits: `hardware/cad/belly_pan/belly_pan_layout.png`. The PDH's own bolt holes are broken: it sits in two
   printed end cradles.
2. **Battery:** a printed cradle at each end, the strap over the top.
3. **SPARK holders:** each module's 2 SPARKs in one printed saddle (`hardware/cad/spark_max_mount/`) over the rail beside
   that module, one SPARK on each side of the rail, label out. Put 2 zip ties (8 in or longer) per SPARK in the grooves BEFORE the saddle
   goes on the rail; then 2 x #10-32 x 2-1/2 in bolts + nylocks down through the tube.
4. **12 AWG leads (PDH → each SPARK):** cut red/black to length with some slack.
   - Crimp a Powerpole contact on each end: strip 5/16 in, contact in the crimper, wire in, squeeze.
   - Push the contact into the housing until it clicks (red housing on red wire). Tug test.
   - **Join each red + black housing pair** (the dovetails slide together) and push a **roll pin** into the hole
     between them so the pair can't come apart or be plugged in backwards.
   - Into the PDH: one SPARK per 40 A channel, red to +, black to −, 40 A breaker in that channel.
5. **18 AWG low-current feeds:** Pi power module (DC plug) and USB hub (screw terminal, +/−). **On the final desk these do NOT
   come from the PDH:** the PDH is behind the E-stop contactor, so the E-stop would also cut the Pi. Take their + from the main
   breaker's output stud (before the contactor), each through its own inline fuse holder (10 A) close to the stud; − goes into the − side
   of a spare PDH channel (it stays joined to the battery). (On the bench, with no contactor, the PDH's low-current channels are fine.)
6. **Tidy:** spiral wrap the bundles along the tubes, zip-tie to printed tie mounts. Keep everything at least an inch
   from the wheels and steering.

**Check:** before connecting the battery, multimeter on Ω across each SPARK lead's red/black: must not be ~0 (short).
Then battery on: every SPARK LED lights, the Pi boots.

---

## 5. LiDARs

**Parts:** RPLIDAR C1 × 4 (or 2 to start), printed posts and brackets, USB hub, 2 × 6 ft USB cables.

1. **Low pair:** short, stiff printed posts right beside the front-left module (on the side/leg-rail beam, just
   behind it) and the back-right module. **Height:** measure the top of the NEO motor on a module, and set the post so
   the LiDAR's scan (the middle of its spinning window) sits just above it, about 9 in off the floor. Lower than the
   motor top, the motor blocks a slice of the view and reads as an obstacle a few cm away; much lower (under ~8 in),
   the chair check sees the chair's star base instead of its single column and thinks someone is sitting there.
   Bolt the post to the tube; the LiDAR screws on top, cable down the post.
2. **Upper pair** (when you buy them): the printed brackets (`hardware/cad/under_desk_lidar/FIT.md`) screwed under the desk top at front-right and back-left;
   the LiDAR hangs upside down, its window clear of the edge. 6 ft USB cables down to the hub, with slack for the
   desk-top movement.
3. **Hub:** on a tray, 12 V in through its own inline fuse from the breaker's output, not the PDH (stage 4.5), its USB cable to a blue USB 3 port on the Pi.
4. **Names:** plug each LiDAR into a fixed hub port, then set up the names in `robot/pi/README.md` ("LiDARs").
5. **Settings:** list only the LiDARs fitted, with measured positions, in `~/.maxdesk/desk.json`
   (`docs/PI5-SETUP.md` step 6).

**Check:** `node tools/lidar_check.js`: each unit shows points, no "resync" errors. Then nothing near the desk: any
points under 0.4 m are the desk's own legs/frame; tell the chat.

---

## 6. Safety: bumpers and E-stop (before driving on the floor)

**Parts:** microswitches, printed backing strips/holders, soft edge trim, 22 AWG, E-stop button + contactor,
printed E-stop mount.

### Bumper chains
Each side (front, back, left, right) is one chain of **normally-closed (NC)** switches wired **in series**: the
circuit is closed when nothing is touched; any press opens it and the desk stops. A broken wire also opens it, so a
fault stops the desk too.

1. Each side has a sliding aluminium bar with the soft trim on it and two printed units with the switches behind it: sizes, drilling and
   the test in `hardware/cad/bumper/FIT.md`. E-stop button: `hardware/cad/estop_mount/FIT.md`.
2. Each microswitch has 3 terminals: **COM, NO, NC. Use COM and NC only.**
3. Chain: Pi pin → switch 1 COM, switch 1 NC → switch 2 COM, … last switch NC → a GND pin.
4. Into the GPIO terminal HAT, `docs/PI5-SETUP.md` step 4: front GPIO 5, back 6, left 12, right 26; grounds to any
   GND terminal.

**Check (power off):** multimeter on Ω (or beep) across each chain's two ends: beeps; press any switch: beep stops.

### E-stop
The E-stop button has two NC contacts. Contact 1 drops the contactor (cuts motor power, works even if the Pi has
crashed); contact 2 tells the Pi.

```
battery + ── main breaker ──[contactor big stud A]   [contactor big stud B]── PDH +
                    │
                    └─ inline fuse (10 A) ─ E-stop NC contact 1 ─ contactor coil ─ battery −
                    ├─ inline fuse (10 A) ─ Pi power module      (before the contactor: the Pi stays on)
                    └─ inline fuse (10 A) ─ USB hub
Pi GPIO 27 ── E-stop NC contact 2 ── Pi GND
```
- The contactor goes between the main breaker and the PDH's + input: short heavy cables with ring lugs.
- The coil's feed comes from **before** the contactor (after the breaker), through a small inline fuse and the
  E-stop's first contact. Button pressed → coil off → contactor opens → motors dead.
- Twist the button to release it; the contactor clicks back on.

**Check:** press E-stop: the contactor clicks, the SPARKs go dark, the Pi stays on, the app shows E-stop.

---

## 7. Corner caps and finishing

1. Bolt the printed corner caps over each module's outer corner using its existing holes; spin each wheel by hand and
   steer it all the way round: nothing may rub.
2. Push the rubber edge trim onto the caps' 3 mm lip.
3. Last tidy of every wire; nothing hanging below the frame.

---

## 8. First power-up checklist

1. Frame on blocks, wheels off the floor.
2. Battery in, breaker on: SPARK LEDs on, Pi boots, `candump can0` scrolls.
3. `node tools/pi_bench.js --firmware 25`: Readout (wheel angles read 0 pointing forward), Self test, Joystick.
4. Press the E-stop: motors stop. Press each bumper: the matching side shows pressed.
5. `node tools/lidar_check.js`: all fitted LiDARs OK.
6. Off the blocks, `node robot/pi/desk.js`, drive slowly from the phone with a hand near the E-stop.
7. When happy: auto-start (`docs/PI5-SETUP.md` step 7).
