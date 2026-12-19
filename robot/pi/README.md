## Swerve kinematics (swerve.js)

Pure, dependency-free kinematics and odometry for the four REV MAXSwerve modules, for the future
`pi_io.js`. The runtime does not use it. Test: `node tests/pi/test_swerve.js`.

- Robot frame follows WPILib: +x forward (the monitor's back), +y left, CCW+. Modules are ordered FL, FR, RL, RR.
- `WHEELBASE` / `TRACK_WIDTH` come from the frame (below): 26-1/2 x 39-7/8 in on the new frame. Measure them when built.
- IO field frame (io.js): `heading = theta_io + pi/2` (`ioThetaToHeading`). The axes are shared, so
  `writeWheels` does `fieldToRobot(vx, vy, heading)` -> `toModuleStates` -> `optimize` -> `cosineScale` -> `applyOffset`.
  The header of swerve.js has the details.

## Saved data (room map and no-go zones)

The runtime keeps the learned room map and the no-go zones in `~/.maxdesk` on the Pi (set
`MAXDESK_DATA_DIR`, or pass `dataDir` to `createRuntime`, to use another folder; `dataDir: null`
keeps them in memory only). The map is saved every 10 s while it changes and again on `stop()`;
zones are saved as soon as you change them in the app. Every write goes to a temp file, is flushed,
then renamed, so pulling the power mid-save leaves the previous copy intact. Delete the folder to
make the desk forget the room.

## Motion guard (motion_guard.js)

Two checks sit between the planner and `io.writeWheels`:

- **Slew backstop.** Speed may rise by at most 1.5 m/s² and turning rate by 6 rad/s². The simulator
  core already ramps more gently than that (0.5 m/s² and 2 rad/s² up), so in normal driving this
  changes nothing (a test checks a full summon is passed through untouched). It only catches
  sudden jumps from a bug or state reset. Slowing down and stopping are never delayed.
- **Jam stop.** If `io.readModules()` reports a wheel asked to move (≥ 0.1 m/s) that turns at less
  than a quarter of that while its drive draws over 20 A, or steering more than 30° off target
  while the NEO 550 draws over 12 A, for 0.5 s, the trip is cancelled, the wheels stop, the app
  shows "FL wheel can't turn: jammed or pushing against something" and the History tab logs the
  trip as "Wheel jammed". Nothing resumes on its own; a new summon tries again. `pi_io.js` must
  provide `readModules()` for this to work (see `io.js`).
- **Boxed in** (in the simulator core, so the Pi gets it too). If a trip has neither moved 30 cm
  nor got 30 cm closer for 15 s, for example because it's blocked all round or something is
  sitting on or under the desk where the LiDAR can't see it, the trip ends, the app shows
  "I'm boxed in - clear the space around me, then call me again", and History logs "Boxed in".
  While the desk is lost, E-stopped or cord-locked this timer doesn't run, since those have their
  own messages. Test: `tests/sim/scenarios/boxed.js`.

## Hardware check (hardware_check.js)

At start-up and twice a second after that, the runtime checks the module readings from
`io.readModules()`: every expected module there (`MAXDESK_MODULES`, default `FL,FR,RL,RR`; a
three-wheel cart sets `FL,FR,RL`), its steering encoder reading, supply voltage at least 10.5 V, and no
controller faults. Any problem stops the wheels, ends the current trip ("Hardware problem" in
History), refuses new summons, and shows the first problem in plain words, for example "FR not
answering on CAN: check its CAN wires and power." It clears after 2 s of normal readings. It never
restarts a trip by itself. If `readModules()` throws, motion is blocked. If it returns null (an IO
without module readings), there is no check. Tests: `tests/pi/test_hardware_check.js` and the
hardware tests in `test_runtime.js`.

## Real hardware: pi_io.js and the brain's hardware input

**`pi_io.js`** drives the MAXSwerve modules. It turns the brain's field-frame command into each module's
steering angle and wheel speed, and sends them to the right CAN IDs in motor units:
- rpm through the 5.08:1 gearing and the 3 in wheel;
- steering as absolute-encoder rotations.

It uses the brain's LiDAR-corrected heading to convert from the field frame. A wheel more than 90° from its
target turns the short way and runs backwards, and a wheel that hasn't finished turning gets less speed
(cosine scaling).

It reads back each module's angle, speed, current, temperature, voltage and faults. From those it gives
odometry (from the drive encoders' positions; heading from a gyro if one is configured, else from the
wheels), the hardware check's readings, the jam and wrong-direction checks, and the battery percentage.
If the E-stop or cord input isn't wired in, it reports them as unsafe.

CAN IDs default to the cart's wiring: odd = drive NEO, even = turn NEO 550. FL is 1/2, FR 3/4, RL 5/6 and
RR 7/8. Zero each module's absolute encoder with the wheel pointing at the desk's front.

**The SPARK bus.** `pi_io.js` reaches the controllers only through five calls: `configure`, `setVelocity`,
`setPosition`, `heartbeat` and `status`. The Pi-to-CAN route (a `sparkcan` helper on firmware 24.x, our own
SocketCAN driver, or Python; see `docs/OPTION-B-PI-CAN.md`) only has to provide those five calls.
`fake_spark_bus.js` is the test version:
- drive motors lag;
- steering takes the short way round;
- the controllers stop if the heartbeat stops for 100 ms;
- faults can be switched on: unplugged, encoder unplugged, jammed, wired backwards, low voltage.

**Hardware input.** When the IO is real (`isHardware`), the runtime switches the brain to hardware input. Its
pretend room is emptied (no furniture, no people), and from then on:
- **position** moves by the measured odometry (the change each tick, so LiDAR corrections stick);
- **LiDAR points** are the real scan, minus returns that land on the desk itself;
- **the battery** is the real reading.

The planner, supervisor, map and localisation are unchanged. A scan older than 0.3 s holds the wheels;
older than 2 s ends the trip with "LiDAR not sending data".

**Wrong direction.** A wheel turning against its command for 0.3 s stops the desk with "FL wheel turning the
wrong way: check the motor's phase wires or its inversion setting" (`motion_guard.js`).

**End-to-end test without hardware** (`tests/pi/test_hw_loop.js`): runtime → brain in hardware mode →
`pi_io` → fake SPARKs → a fake room where the true desk moves by what the motors actually did (2% more
distance than the encoders count, and a heading creep of 0.57°/m) → two fake LiDARs → back into the brain.
The brain only ever sees encoder counts and LiDAR rays. The test runs on a fake clock with fixed random
seeds, so every run is identical. It also covers an unplugged LiDAR or SPARK stopping the desk with a plain
message.

### How accurate is it

Worst position error at any moment of a trip, over several random seeds:

| Situation | No gyro | With a gyro |
|---|---|---|
| Summon in a learned room (everyday use) | 4–32 cm | 4–10 cm |
| First trip into an unknown room | 35–37 cm | 17 cm |
| First trip with heavy slip (5% + 1.7°/m creep) | 100–125 cm | 39–41 cm |

Every run arrived, made no contact, and ended within about 7 cm of its true position. The big numbers happen
mid-trip, before walls ahead pull the estimate back. Safety doesn't depend on them: the supervisor checks live
LiDAR points relative to the desk.

- **Fit a gyro.** Without one, the heading creeps between LiDAR corrections. A BNO085 IMU board (about $25,
  on the Pi's pins) cuts the error by two to three times. Pass it to `pi_io` as `imu: { yaw() }`, in radians,
  counter-clockwise positive.
- **Learn the room before first use.** A learned room is where accuracy is best.
- **First-trip accuracy is limited by design.** The LiDAR correction only matches against map marks at least
  8 s old, which is what keeps bump recovery safe. Shortening it to 2 s, scoring returns on the far walls,
  or correcting heading more eagerly each helped here but broke the bump and bad-floor tests (one made a 5 m
  wrong jump), so none was kept. Improving it means retuning the localisation as its own job.

## Black box (black_box.js)

The runtime keeps the last 60 s of what the desk did in memory: 20 samples a second, a LiDAR snapshot once a
second, and every status message. When something goes wrong it records 5 s more, so you also see what
happened next, then saves it as `<dataDir>/blackbox/<date>-<time>-<reason>.json` (on the Pi:
`~/.maxdesk/blackbox/`).

**What each sample holds:**
- where the desk thinks it is and what speed was asked for;
- what went to the wheels: `drive`, `idle`, or `stop:` with the reason (e-stop, bridge silent, cord,
  hardware, lidar old, drive or steer jam, reverse, error);
- mode, localisation state, battery, LiDAR age, E-stop, cord, bridge and the hardware check;
- for each module: angle, asked-for and measured wheel speed, drive and steering current, both motor
  temperatures and voltage.

**When it saves:**
- a trip ending as jam, hardware problem, E-stop, boxed in or cord;
- the E-stop, the hardware check, the LiDAR going quiet or getting lost, each on the moment it starts;
- an error inside the control loop;
- "Save last minute" in the app's History tab (`POST /v1/blackbox`).

Triggers within 10 s of a save belong to the same incident: they're added as events, not saved again. Files
are written atomically (temp file, fsync, rename), and only the newest 20 are kept (a full minute is about
550 KB). A file that can't be written never disturbs the control loop.

**To look at one,** open `tools/blackbox_viewer.html` in a browser (no server needed) and drop the file
on it (try `tools/blackbox_example.json`, a jammed RR wheel from the fake-hardware test). It shows the path on the floor plan with the LiDAR snapshot at each moment, a play/scrub timeline,
the event list, and charts for each module: wheel speed (asked for and measured), drive current, steering
current and temperature. Tests: `tests/pi/test_black_box.js`, and the black box tests in
`tests/pi/test_hw_loop.js` (a jammed wheel, the LiDAR going quiet, saving from the app).

## Driving the SPARKs from the Pi (no roboRIO, no Driver Station)

The Pi talks to the SPARK MAXes itself, over CAN, and reads the Xbox controller plugged into its USB port.

| File | Job |
|---|---|
| `spark_can.py` | The CAN helper (Python standard library only, nothing to install). Speaks the SPARK firmware 24 CAN format (from sparkcan, MIT) plus status frame 5, the absolute encoder. Runs the steering and drive loops at 100 Hz and sends the enable heartbeat. `--sim` = pretend SPARKs. |
| `spark_bus.js` | Starts the helper and gives Node the same "SPARK bus" as `fake_spark_bus.js`, so `pi_io.js` (the desk) and the bench program both use it. |
| `xbox.js` | Xbox controller from `/dev/input/js0`. Unplugged = every button released. |
| `../../tools/pi_bench.js` | The bench program: Readout, Self test, Joystick, Cart, with the same controls as `firmware/module-test`. |

**Safety, and why it is built this way**
- The SPARKs only drive while they hear the CAN heartbeat. The helper sends it only while Node keeps saying
  "enabled" (at most 100 ms apart), and the bench only says that while RB is held. Let go, unplug the controller,
  or have Node crash or freeze, and the SPARKs stop by themselves about 0.1 s later.
- Commands go out before each heartbeat, so a SPARK is never enabled with an old command loaded.
- The steering loop runs on the Pi (not inside the SPARK) so no PID settings have to be written over CAN. Two guards
  cut a module's steering until restart: the error growing while it pushes towards the target (encoder reads
  backwards), or still far off at full steering power for 1 s (jammed). The Self test also checks the steering
  direction open loop before any closed-loop steering.
- Only safe settings are written at start: brushless, brake, current limits, and units (1 = rotations / rpm, which
  undoes the units the roboRIO program burned in). The absolute encoder's zero offset, set with the jig, is never
  touched. Nothing is burned to flash.
- The hardware E-stop that cuts motor power is still the one safety that doesn't depend on software.

**Setup (once)**
1. SPARK firmware **24** on all eight (REV Hardware Client, one SPARK on CAN at a time; check its ID afterwards).
   The roboRIO then runs `firmware/module-test-2024`.
2. CAN adapter on the Pi. Unplug the roboRIO from the CAN chain (two controllers on one bus fight), and keep a
   120 ohm terminator at each end. Bring the bus up (1 Mbit/s, as FRC uses):
   `sudo ip link set can0 up type can bitrate 1000000`
   then `candump can0` (from `sudo apt install can-utils`) should scroll with SPARK status frames.
   - **CANable 2.0** (candleLight firmware): plug and play.
   - **CANivore**: install CTRE's `canivore-usb` package; it appears as a CAN network interface. Not tested with
     SPARKs yet: run the `candump` check first.
3. Node 22 and git on the Pi, clone the repo, plug the Xbox controller into the Pi.

**Run**
- `node tools/pi_bench.js --sim`: pretend SPARKs, to try the controls first (a controller still helps).
- `node tools/pi_bench.js` (or `--iface can1`, `--pad /dev/input/js1`): real SPARKs. FRAME ON BLOCKS.
- The same order as on the roboRIO: Readout (hand-turn wheels; the "robot" angles read 0 pointing forward), then
  Self test, then Joystick (RB + A lines every wheel up; push forward gently, all roll the same way), then Cart.

**Not verified on hardware yet** (all of it ran only against pretend SPARKs): the status frame 5 layout (REV's docs
say position is a 32-bit float, first in the frame), the loop gains (`TURN_KP`, `DRIVE_KP` in `spark_can.py`), and
the CANivore. Readout is the first check: if the angles look wrong or never change, stop there and report.

### SPARK firmware 25 (`--firmware 25`, experimental)

Our SPARKs are on firmware 25, and REV doesn't publish its CAN format. On 2026-11-25 the Pi + CANivore listened
while the roboRIO ran Readout and Self test (`docs/captures/capture-fw25-2026-11-25-NOTES.md`). What it showed, and
what `spark_can.py --firmware 25` now does:

| | Firmware 24 (sparkcan) | Firmware 25 (from the capture) |
|---|---|---|
| Enable | REV heartbeat `0x02052C80` | The roboRIO's FRC heartbeat `0x01011840`, byte 4 = `0x13` (enabled) |
| Duty-cycle command | class 0 / index 2, float | Unchanged |
| Status | class 6 | class 46: 0 = duty, volts, amps, temp; 2 = motor velocity + position; 5 = absolute encoder velocity + position |
| Units | set by the helper (rotations, rpm) | what `firmware/module-test` saved: drive metres and m/s, absolute encoder radians. The helper converts back. |
| Parameters | written at start | **not written** (format unknown): current limits, brake mode and encoder inversion stay as the roboRIO saved them |

Checked so far: every status layout decodes the real capture correctly (tests replay 5 s of it), and a listen-only
run on the real bus read all 8 SPARKs (13.1 V, 24 °C, all wheels at 0° robot after the self test).
**Not checked yet: that the SPARKs move for the Pi.** First supervised test, frame on blocks:
1. Run `firmware/module-test` on the roboRIO once (it saves the units and limits), then **unplug the roboRIO from
   CAN** (the helper refuses to enable while it hears a roboRIO heartbeat).
2. `node tools/pi_bench.js --firmware 25`, Readout first: hand-turned wheels should change the angles.
3. Self test, holding RB, hand near the E-stop. If nothing moves, the SPARKs want more of the roboRIO's heartbeat
   than byte 4 (or the Pi's adapter isn't transmitting cleanly): stop and report; downgrading to firmware 24 is
   the proven fallback.

CANivore notes (tested 2026-11-16 and 11-25): spliced into the chain with Wagos next to a running roboRIO, its own
terminator off (`caniv --any --termination false`), it listened with zero bus errors. With the roboRIO unplugged
(the CANivore the only controller, which is how the Pi would drive) it logged bus errors and SPARKs flashed orange,
whatever its terminator or sample point. It is CAN-FD-only (CTRE: classic CAN is not supported), so a first driving
test on it may misbehave for that reason alone; the MCP2518FD HAT or a CANable is the real fix.

## Running the real desk: `desk.js`, safety switches, auto-start

- `node robot/pi/desk.js` starts the phone bridge, then the desk software with the real SPARK MAXes (CAN), the four
  LiDARs (USB) and the safety switches (GPIO). `--sim` = every part pretend (a smoke test; it shows "lost" because
  the pretend LiDARs each sit in a made-up room). Settings: defaults in `desk.js`, overridden by
  `~/.maxdesk/desk.json` (CAN port and firmware, wheel zero directions, GPIO pins, LiDAR mountings).
- **Safety switches** (`safety_inputs.py` / `.js`): bumper chains (front/back/left/right), E-stop sense and the
  charging-cord switch, each a **normally-closed chain from its GPIO pin to ground** (internal pull-up). Closed =
  normal; open, pressed or a cut wire = tripped. Default BCM pins: front 5, back 6, left 12, right 26, E-stop 27,
  cord 4 (clear of the CAN FD HAT's SPI and interrupt pins). If the readings stop for 0.3 s: E-stop reads engaged, cord locked, bumpers unreadable, so the desk stops.
  Running with no E-stop input needs `"noEstop": true` in desk.json on purpose (the hardware E-stop should cut motor
  power by itself anyway).
- **Auto-start:** `sudo bash robot/pi/systemd/install.sh` installs `maxdesk.service`: brings can0 up at 1 Mbit/s,
  runs desk.js at boot, restarts it if it stops. Logs: `journalctl -u maxdesk -f`. Off again:
  `sudo systemctl disable --now maxdesk`. The desk only moves on a command from the app, never by itself at boot.

## LiDARs: 4x RPLIDAR C1 (`lidar_rplidar.py`, `lidar_bus.js`)

- `lidar_rplidar.py` reads the units' USB serial ports in Slamtec's standard scan protocol (standard library only;
  C1 at 460800 baud, A1/A2 at 115200) and prints each turn as one JSON line, thinned to the nearest return per degree.
  It resyncs after corrupted bytes and reopens a unit that goes quiet or is unplugged.
- `lidar_bus.js` places every point in the desk frame from each unit's mounting (`DESK_LIDARS`: x, y, yaw of its
  0-degree mark, upsideDown for the two hung under the desk top). `read()` = the low pair, for mapping and position;
  `readUpper()` = the upper pair, obstacles only. The age is the oldest unit's, so one silent LiDAR holds the wheels.
  Pass it to `createPiIO({ lidar })`.
- **Tables and counters:** the upper pair's points go to the brain through `hwUpperScan` as live obstacles for the
  planner and the swept-footprint check, never into position-finding or the remembered map. If the upper pair is
  fitted and goes quiet, the wheels hold (and after 2 s: "A LiDAR under the desk top is not sending data").
  Tested: a legless tabletop 60-78 cm up across the summon route; with the upper pair the desk gets round with no
  contact, with only the floor-level pair it hits it.
- **When the LiDARs arrive, in this order** (each step is one command on the Pi, in the MaxDesk folder):
  0. **On the bench, one at a time (before mounting):** plug the unit into the Pi through its little USB adapter
     board, then `python3 tools/lidar_one.py`. About 10 turns/s and several hundred points/turn = working. Hold a
     book ~30 cm away ahead / right / behind / left of its 0-degree mark: that direction's number should drop.
  1. **Port names:** `python3 tools/lidar_ports.py --write`. It asks you to unplug them all, then plug in each
     unit in turn (low_fl, low_br, high_fr, high_bl), and installs a fixed name per USB port (`/dev/lidar_low_fl`,
     ...). All four use the same USB chip, so they are told apart by the PORT: always plug each into the same one.
  2. **Is each one sending, and facing the right way?** `node tools/lidar_check.js`. Each unit's points, and the
     nearest thing in front / left / back / right of the desk. Move a box round the desk: the right direction must
     drop on every unit that sees it. If one shows it in the wrong direction, its `yaw` / `upsideDown` is wrong
     (step 4 can fix that too). This step is the only check of where the whole SET points.
  3. **The desk's own parts:** with nothing within 1 m of the desk, `node tools/lidar_check.js --find-ignore`, and
     copy each unit's `"ignore"` line into `~/.maxdesk/desk.json`.
  4. **Do they agree?** Park the desk still somewhere with walls round it (not the middle of an empty square room),
     then `node tools/lidar_check.js --align`. It lines each unit's view of the room up with the first low unit's and
     says how far its setting is off ("direction set 3.2 deg too far clockwise, really 2 cm further left than set").
     `--align --write` saves the corrections (the old desk.json is kept as a .bak file); restart the desk and run it
     again: it should say "already right". Units it isn't sure about are left alone. Try it now: `--align --sim`.
  5. **In the app:** the 3D tab, **Colour each LiDAR**. A wall drawn twice in two colours means one unit is still off.
- Tested without hardware: byte streams and a pretend serial port (Python), the desk-frame maths (Node), and the whole
  loop with four RPLIDAR-style units at odd mountings feeding the brain through `lidar_bus` (learn the room + summon
  arrive, 3 cm). Flipping the turning direction makes that test fail, as it should.

## Safety around the open front: bumpers and the bay watch

The frame is open on the side you sit at, so a chair rolls in. In the software's frame that side is the desk's
**back** (−x): the desk's forward is the back of the monitor.

**Bay watch (`bay_watch.js`)**, with real LiDARs only. At the low LiDARs' height (~23 cm / 9 in) an empty office
chair shows up as one small round thing (its gas column, ~5 cm); a person shows up as lower legs (~7-9 cm each).
Widths are measured across the LiDAR's beams, so the C1's +-3 cm distance error doesn't make a chair look like a leg.
- **Your chair:** a lone object up to 6.5 cm wide counts as a chair. A chair with a plastic cover on its column (~9 cm)
  reads as a person, so the desk refuses to move. Measure the column at 23 cm and set it in `~/.maxdesk/desk.json`:
  `"bay": { "columnMax": 0.095 }` (metres, 0.03-0.12). Above ~0.07, one leg alone could pass as a chair.
- **Someone sitting or standing there:** the desk won't move. A summon is refused with "Someone is at the desk".
  A single leg, or anything wider than a chair column, counts as a person: when unsure, it assumes a person. It
  only clears after 2 s with no legs seen.
- **Just a chair:** before the trip, the desk slides straight out from over it (toward its forward, 0.15 m/s, no
  turning, no sideways), so the chair leaves through the opening instead of being swept by the rails. Then the trip
  carries on. If something is within 0.6 m of the desk's forward edge, or it hasn't cleared the chair in 6 s, it
  stops and asks for the chair to be pulled out.
- Bay size (defaults): 0.46 m deep from the open edge, 0.50 m either side of the centre. Set in desk.json
  `"bay": { "bayDepth", "bayHalfWidth", "rearCheck", "columnMax" }` (checked at start-up), or
  `createRuntime({ bay: {...} })`; `bay: null` turns it off (tests only).

**Bumpers (`io.readBumpers()`):** `{ front, back, left, right }`, true = pressed. Wire each side as a normally-closed
switch chain, so a cut wire reads as pressed. A new press stops the desk at once, ends the trip and says which
side. While a side stays pressed the desk may only drive away from it, without turning. Unreadable = no motion;
`null` = no bumpers fitted. Still to write: the Pi GPIO reader for the four chains.

## Frame versions (frames.js)

Two frames, picked with `"frame"` in `~/.maxdesk/desk.json` (or `pi_dry_run.js --frame`):

| | `"new"` (default) | `"current"` |
|---|---|---|
| frame | 43-3/8 x 30 in (2026-12-18) | 48 x 30 in (the earlier plan) |
| wheels, left-right x front-back | 39-7/8 x 26-1/2 in (1.013 x 0.673 m) | 1.123 x 0.665 m |
| low LiDARs (x forward, y left) | over the FL and BR modules: (-0.331, +0.501), (+0.331, -0.501) m | (-0.254, +0.572), (+0.254, -0.572) m |
| bay (bay watch) | 19 in deep, 0.49 m half-width | 0.46 m, 0.50 m |

The upper LiDARs hang under the desk top, the same on both. `node tests/pi/test_frames.js`.
**Chair column:** from the new LiDAR spots a 6 cm gas column reads 6.2-6.6 cm, over the 6.5 cm `columnMax`, and is
taken for a leg (the desk won't move: the safe side). Measure your chair's column and set `"bay": {"columnMax": ...}`.

**On the bench (2026-12-19):** the C1 at front-left was mounted with its 0-degree mark facing YOUR side (where you sit,
-x), so its `"yaw"` is 180 deg (3.1416 rad in desk.json, `--yaw 180` for bench_follow): checked with the owner
standing 1.4 m straight out from the middle of their side.

## Bench follow-me (bench_follow.js, tools/bench_follow.js)

With one real LiDAR on the frame (on blocks): the wheels point at the person walking round it and "roll" toward
them past 1.5 m (0.3 m/s cap). It only picks someone WALKING (moved 30 cm and over 0.25 m/s), so the box and tool
chest beside the bench are never picked; once picked you may stand still. Lost 1 s: hold, then the next walker.
Wheels are PRETEND until the CAN HAT is in. Live view on port 8791 (the desk top, the frame, the LiDAR, people,
the four wheel arrows; your side at the bottom).

    sudo systemctl stop maxdesk-dryrun        # one program at a time on the LiDAR
    node tools/bench_follow.js --lidar /dev/serial/by-id/usb-Silicon_Labs_CP2102N... --mount low_fl --yaw 180
    # open http://<the Pi>:8791, Ctrl+C when done, then: sudo systemctl start maxdesk-dryrun

Tests: `node tests/pi/test_bench_follow.js`.

## Dry run on the Pi (no CAN adapter or motors needed)

`node tools/pi_dry_run.js` runs the whole desk software (bridge, brain in hardware mode, `pi_io`) in real time
against the fake SPARK bus and fake room, and every 10 s reports:
- how long each 60 Hz step took (budget 16.7 ms) and how late steps started;
- CPU and memory use.

By default the desk drives across the room and back by itself; `--no-demo` leaves the driving to your phone (open
the address the bridge prints and pair). The first 10 s are always slower while things warm up.

**What it found, and the fix:** when the desk got lost, the whole-room position search ran in one go, about 80 ms on
a fast PC and several times that on a Pi 4. That froze everything else, including Stop commands and the SPARK
heartbeat. On the real desk the search now runs in slices of 4 ms per step (`GS_BUDGET_MS`), and the worst step
dropped to about 12 ms. The simulator still searches in one go, so its tests are unchanged.

## Position: drift, LiDAR correction and getting lost (prototyped in the simulator)

The simulator's "Sensors & drift" panel models what the real desk will face: wheel odometry and the
gyro drift, so the desk's *believed* position slowly walks away from the *real* one. The fix is in
the simulator core (`robot/simulator/summon_table_sim.html`, search for "LiDAR position correction"),
so `runtime.js` already carries it; on the robot it will run against `pi_io.js`'s real scans.

1. **Tracking**, 5 times a second: slide the scan around the believed pose (±16 cm, ±4°) to line it
   up with the learned map and the walls; small corrections win ties, so it doesn't slide along a
   bare wall.
2. **Suspect**: when the scan disagrees with the map (points on long-known open floor, or beyond a
   wall), or the IMU feels a shove, map updates pause and a wider search (±60 cm, ±12°) runs.
3. **Lost**: if that fails, the desk stops, refuses summons, and searches the whole room every
   second. It only accepts a clear, unique winner (or the same clean winner three times running);
   otherwise it stays stopped and after 10 s asks to be pushed near the dock or for the room to be
   relearned. Being stopped is safe; being confidently wrong is not.

People are tracked separately and left out of the matching. Learn the room first: with a learned map
the error stayed within 6 cm (good floor, gyro) / 15 cm (slippery floor, no gyro) over three round
trips; without correction it reached 68 cm and missed the dock every time. Repeated shoves of up to
~2 m: 97 of 100 random cases found themselves (all but one within 5 s), 2 stayed safely stopped, and 1
on the slippery no-gyro floor ended 66 cm off while showing "weak" (not "locked") after a small
bump: on that floor, long stretches without a good match still drift (`tests/sim/scenarios/drift.js`
runs 12 of the bump cases).

What the real desk needs for this: a LiDAR range of at least ~5 m, a gyro/IMU (also used to feel
shoves), and the room learned once with "Learn the room".
