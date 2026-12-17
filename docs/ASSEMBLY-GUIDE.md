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
     **16-17 mm M2.5 standoffs** in the Pi's corners (the HATs' own standoffs are too short).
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

**Parts:** CAN wire (yellow/green), WAGO lever nuts.

The CAN bus is one chain, not a star: Pi → SPARK 1 → SPARK 2 → … → SPARK 8 → PDH. Each SPARK has a yellow and a
green wire in and out. Yellow always joins yellow (CAN H), green joins green (CAN L).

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

**Parts:** 7 tubes, gussets, tie plates, 2 tube plugs + 4 × 1-1/2 in bolts, #10-32 × 2-1/2 in bolts, nylock nuts, desk leg bolts, belly pan sheet,
rivets (or bolts), grommets.

### Cut list (from 6 of the 7 tubes; the 7th is a spare)
| Piece | Length | How many |
|---|---|---|
| Back rail | 44 in | 1 |
| Side rails | 26 in | 2 |
| Leg rails | 29 in | 2 |
| Cross brace (between the leg rails, tube plugs in the ends) | 42 in | 1 |

Measure from a factory end so the pre-drilled holes line up the same on every piece. Cut, then file the burrs off.

### Layout
See it built in 3D, step by step in slow motion: https://claude.ai/artifact/3VZa6rN27kqfwtLT4K1jvQ
(Play, pick a speed, or tap a step; drag to turn the model. The part being added is orange.)

- Leg rails run front to back, about 1 in inside each side rail, **43 in apart centre to centre** (your desk legs).
- **No front rail.** Each side rail is tied to its leg rail with tie plates, so the pair works as one stiff beam that
  carries the front module.

### Assembly
The swerve modules are the four corners: the rails bolt onto them, the same way the tube attaches on your bench
frame. Before cutting, measure on the bench frame where a rail stops against a module, and check that 44 in / 26 in
puts the modules where you want them (the plan assumes each module fills a 2 in corner allowance of the 48 x 30 frame).

1. **Rails onto the modules.** Bolt the 44 in back rail between the two back modules and a 26 in side rail from each
   back module to its front module. That gives a U with a module at each corner and the front open. Square it
   (measure both diagonals: they must match).
2. **Leg rails (the desk bars).** The two 29 in leg rails, 43 in apart, just inside the side rails, from the back rail
   to the front edge.
3. **Tie plates.** Join each side rail to its leg rail with **4 tie plates** (2 top, 2 bottom) spread along the length.
   With no front rail, this beam is what holds the front module steady.
4. **Middle support (cross brace).** The 42 in cross brace fits **between** the leg rails, level with them (not on top).
   Push a **2 x 1 in tube plug** into each end, then bolt through the leg rail into the plug (2 × #10-32 × 1-1/2 in per
   end). It sits at the front edge of the belly pan.
5. **Gussets** where each leg rail meets the back rail and where the cross brace meets the leg rails: one on top, one
   underneath, a #10-32 × 2-1/2 in bolt through each hole, **nylock nut** on the other side.
6. **Tightening:** snug the nylocks until the tube just starts to resist, then a quarter turn. Don't crank: the tube
   wall is thin and squashes. (That's what crush sleeves prevent; see the review for skipping them.)
7. **Desk legs:** stand the desk top's legs on the leg rails, mark through the leg feet, drill 3/16 in (or the size of
   your leg bolt), bolt through. **Check your leg bolts' thread first** (take one out of the old T-foot).
8. **Belly pan:** cut the sheet to about 46 × 11 in, lay it under the back rail and leg rails behind the cross brace,
   drill through pan and tube, and fix with rivets or with long bolts + nylocks. Drill wire holes with the step bit
   where wires come up, deburr, and press a **rubber grommet** into each.

**Check:** the frame sits flat on the floor (no rocking), the diagonals match, nothing moves when you push a corner.

---

## 4. Power and electronics into the frame

**Parts:** printed trays, PDH, battery + strap + printed corner blocks, 12 AWG, Powerpoles + roll pins, 18 AWG,
10 A mini fuses, SPARK shelves, spiral wrap, zip ties.

1. **Trays:** screw/rivet the printed trays to the belly pan; the PDH, Pi stack and Pi power module go on trays, never
   straight on the aluminium.
2. **Battery:** four printed corner blocks around it, the strap over the top.
3. **SPARK shelves:** each pair of SPARKs on its printed shelf beside its module, bolted through the tube with the
   2-1/2 in bolts. Leave an air gap above and below each SPARK.
4. **12 AWG leads (PDH → each SPARK):** cut red/black to length with some slack.
   - Crimp a Powerpole contact on each end: strip 5/16 in, contact in the crimper, wire in, squeeze.
   - Push the contact into the housing until it clicks (red housing on red wire). Tug test.
   - **Join each red + black housing pair** (the dovetails slide together) and push a **roll pin** into the hole
     between them so the pair can't come apart or be plugged in backwards.
   - Into the PDH: one SPARK per 40 A channel, red to +, black to −, 40 A breaker in that channel.
5. **18 AWG low-current feeds:** two of the PDH's low-current channels, each with a **10 A mini fuse**: one to the
   DC plug → Pi power module, one to the USB hub's screw terminal (+/−).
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
2. **Upper pair** (when you buy them): the printed brackets screwed under the desk top at front-right and back-left;
   the LiDAR hangs upside down, its window clear of the edge. 6 ft USB cables down to the hub, with slack for the
   desk-top movement.
3. **Hub:** on a tray, 12 V in from its PDH channel (stage 4.5), its USB cable to a blue USB 3 port on the Pi.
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

1. Clip the switches into the printed holders along the edge, levers outward, then the soft trim over them so a
   bump presses a lever.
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
                    └─ inline fuse (5 A) ─ E-stop NC contact 1 ─ contactor coil ─ battery −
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
