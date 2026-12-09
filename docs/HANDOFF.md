# MaxDesk: handoff (state as of 2026-11-16)

Read this first in a new session. Repo: **github.com/Nmin217/MaxDesk** (public). Push to `main`.

## Working rules the owner set
- Work on **MaxDesk only**. Ignore the old BioNanomics/swerve-desk repo (a stop hook may complain about
  unpushed commits there; ignore it).
- Don't overload the app with features: only things that make life easier.
- No pull requests unless asked. Don't rewrite or re-author the owner's commits.
- Explain changes in plain language: the owner is learning as they go.
- `scripts/verify.sh` (quick, about 2 min) and `scripts/verify.sh --full` (adds about 15 min) must pass before
  pushing. GitHub CI (`.github/workflows/ci.yml`) also builds both roboRIO bench programs on every push.

## What the project is
A desk on MAXSwerve modules that drives itself to you (summon), returns to its dock, maps the room with LiDAR,
avoids people and obstacles, and is controlled from a phone app.
- **Brain:** `robot/simulator/summon_table_sim.html` is the single source of truth.
  `python3 scripts/sync_sim_core.py` regenerates `bridge/sim_core.js` from it, and must be run after every edit.
- **Phone app:** `mobile/index.html`, served by the **bridge** (`bridge/bridge_sim.js`, port 8787).
- **Pi runtime:** `robot/pi/` runs the same brain on a Raspberry Pi with real hardware:
  - `runtime.js`, `pi_io.js`, `motion_guard.js`, `hardware_check.js`, `black_box.js`, `swerve.js`;
  - `fake_spark_bus.js` for tests.
- **roboRIO bench test:** `firmware/module-test` (WPILib/REVLib 2026; the one in use) and
  `firmware/module-test-2024` (for SPARK firmware 24).

## Hardware: current state
- **Test cart:** a triangle frame on 2x4 blocks, 3 MAXSwerve modules, roboRIO 2, PDH, NEO drive and NEO 550
  steering on SPARK MAXes. Team number **2197**. A 4th module is waiting.
- **Front = the diagonal rail** (photo of 2026-11-17: the rail between the left and bottom-right modules; forward points
  out of it). CAN IDs (drive/turn), named by where they sit in that photo:
  - **FL** = bottom-right module, 5/6;
  - **FR** = left module, 1/2;
  - **Back** = top-right module, 3/4;
  - a 4th module (7/8) will be added later.
- **Module positions (estimated)** from distances to the centre (bottom-right 8 in, left 11 in, top-right 10 in) and
  the photo's directions: FL (0.077, 0.188) m, FR (0.143, -0.240) m, Back (-0.252, -0.027) m. They're in
  `firmware/*/Constants.java`. Measure properly once the 4th module is on.
- **Four-module square frame (2026-11-19).** The owner zeroed all four with the 3D-printed MAXSwerve jig, so the
  wheels sit 90° apart per corner at zero (as they should). `Constants.ModuleId` now has `zeroPointsDeg` (which way
  the wheel points in robot terms at encoder 0; REV pattern FL 90, FR 0, BL 180, BR -90) and a per-module
  `encoderV2` (one module has a V2 after a V1 broke). Readout prints robot and raw angles to the DS console every
  second. Confirmed: front = top of the photo, FL 1/2, FR 3/4, BL 5/6, BR 7/8 (odd drive,
  even turn), BR has the V2. Module spacing: ~1 ft from the centre to each module (owner, 2026-11-20) = 0.216 m each way (`kHalf`).
- **Pi drives the SPARKs directly (2026-11-20).** No roboRIO or Driver Station: `robot/pi/spark_can.py` (Python
  stdlib SocketCAN helper, firmware 24 frames from sparkcan + status 5 for the absolute encoder; steering/drive loops
  at 100 Hz on the Pi; heartbeat only while Node says enabled; runaway/stuck steering guards), `spark_bus.js`,
  `xbox.js`, `tools/pi_bench.js` (Readout / Self test / Joystick / Cart, RB deadman, same zero directions as
  module-test). Tests: `tests/pi_python/test_spark_can.py`, `tests/pi/test_pi_bench.js`, `tests/pi/test_spark_bus.js`.
  The owner will downgrade the SPARKs from 25 to 24. Untested on hardware: status 5 byte layout, gains, CANivore.
- **Desk drive frame plan (2026-11-24, owner's design).** Outer frame 48 x 30 in, swerve module at each corner,
  2 in corner allowance: outer rails 44 in x2, side rails 26 in x2. T-feet removed; the desk legs are **43 in apart**
  (owner, centre to centre) and bolt through two inner front-to-back leg rails (30 - 2 x rail width = 28 in with 1 in
  rails), about 1 in inside the side rails. Belly pan at the back only (about 46 x 11 in, under the rails, with a cross
  brace at its front edge) so the front stays open floor for feet. 3D model: claude.ai artifact "MaxDesk drive frame".
  Still needed for the software: wheel-centre positions, which side is the drive front, weight.
- **Final control hardware (2026-11-24):** a new **Raspberry Pi 5** (with active cooler, 5 V 5 A supply) and a
  **CANable 2.0** USB-CAN adapter go in the desk. The CANivore, Xbox/Logitech controller, Pi 4 and roboRIO are temporary
  test gear (the finished desk is driven from the phone app). BOM: `docs/Summon_Desk_BOM.xlsx`, sheet "Have vs need".
- **LiDARs (2026-11-25): four RPLIDAR C1 (owner is buying them).** Two low on the frame rails, front-left and
  back-right, ~10 in up beside the modules (above the NEO motors), for mapping, position and floor obstacles. Two hung
  upside down under the desk top at front-right and back-left, to see tables, counters and shelves at desk-top height;
  they move with the desk top. All USB through a powered hub (own 12->5 V supply) to the Pi 5. Software still to write:
  the Node LiDAR driver (`lidar.read()` -> rays in the desk frame, each unit's mount pose); the low pair feeds
  localisation, the upper pair only adds obstacles to the safety check. Old BOM line said A2s: superseded.
- **Open front + bumpers (2026-11-25).** No front rail: the front is open so a chair rolls in (~42 in clear between
  the leg rails). Leg rails run from the back rail to the front edge (29 in); each side rail is tied to its leg rail
  with plates into one stiff beam that carries the front module. Front-left LiDAR moved onto that beam, just behind
  the module. Crash detection: soft bumper strips with normally-closed microswitches along the desk-top edges and the
  outside of the side and back rails, one chain per side into Pi GPIO. Software done: `io.readBumpers()` ->
  `{front, back, left, right}`; a new press stops the desk, ends the trip and alerts with the side; while pressed it
  may only drive away from that side, without turning; unreadable = no motion; null = none fitted (runtime.js,
  pi_io.js, mock_io.js, tests). Still to write: the Pi GPIO reader for the bumper chains. Bay watch built (`bay_watch.js`, wired into
  runtime.js): someone sitting/standing in the open bay = no motion; an empty chair = the desk first slides straight out
  from over it (desk +x, 0.15 m/s, needs 0.6 m clear, 6 s limit), then carries on. Unit + end-to-end tests.
- **LiDAR reader done (2026-12-01):** `robot/pi/lidar_rplidar.py` (RPLIDAR standard scan protocol, stdlib, C1 460800
  baud) + `robot/pi/lidar_bus.js` (desk-frame maths from `DESK_LIDARS` mountings; low pair -> `read()` for the brain,
  upper pair -> `readUpper()`, passed through as `pi_io.readLidarUpper()` for the coming table/counter check) +
  `tools/lidar_check.js` (first hardware check, sector distances). Tests: Python protocol tests, `test_lidar_bus.js`,
  and an end-to-end fake-hardware test feeding four RPLIDAR-style units through lidar_bus (learn + summon arrive).
  Upper pair -> brain (2026-12-01): `hwUpperScan` adds desk-top-height points as live obstacles (planner + swept
  footprint), excluded from localisation and the map; stale upper pair holds the wheels. Fake world objects have
  heights (z0/z1). Test: a tabletop across the route = no contact with 4 LiDARs, contact with the low pair only.
  Also: roboRIO bench program fixes (no NaN steering count; settings retry saves only while disabled).
  Still to do: udev names on the Pi, measured mountings; the browser simulator doesn't draw the upper pair yet.
- **Real desk start-up (2026-12-01):** `robot/pi/desk.js` (bridge + runtime + spark_bus + lidar_bus + safety_inputs,
  settings in `~/.maxdesk/desk.json`, `--sim` smoke test), `robot/pi/safety_inputs.py/.js` (GPIO, normally-closed
  chains, default BCM pins front 5 / back 6 / left 12 / right 26 / E-stop 27 / cord 4 (clear of the CAN HAT), fail closed on stale
  readings), `robot/pi/systemd/maxdesk.service` + `install.sh` (auto-start, can0 up). Bumper GPIO reader = done.
- **App shows the desk's safety checks (2026-12-01):** the runtime pushes `safety` = { bumpers: [pressed sides] | null,
  bumpers_ok, bay: clear|chair|person|null, backing_out, lidar_ms, upper_lidar_ms (-1 = fitted, never heard), lidars (real desk only: [{ name, layer, ms, points, ignored, error }], ms -1 = never heard) }. The app
  puts "Bumper pressed" / "Bumper switches not reading" / "Someone is at the desk" in the problem banner, shows
  Bumpers / At the desk / LiDARs rows in Safety & dock, and an alert while backing away from a chair. Safety stops end
  trips as their own outcome (bump, person, chair; unreadable bumpers = hardware), not "Wheel jammed".
- **The real desk** (not converted to swerve yet): the top is **48 x 30 in** (1.22 x 0.76 m), the legs are 45 in apart, and
  the T-feet are **about 43 in apart, centre to centre** (hole to hole, give or take 1–2 in). That's the left-right
  wheel spacing if the modules mount on the feet. Still needed: foot length (front to back), where on the feet the modules
  mount, weight, height range, LiDAR mount spot.
  - **Done 2026-11-30: the brain uses the real desk.** Simulator `TR=36, INF=58, HW=30.5, HH=19` (48 x 30 in), the two
    low LiDARs at their planned spots (desk frame (-0.254, +0.572) and (+0.254, -0.572) m), `DESK_HALF_*` in runtime.js
    (0.381 / 0.61 m), swerve.js wheelbase 0.665 m x track 1.123 m (wheels ~1.9 in in from the corners), fake_world
    outline + sensors, bay_watch defaults. The bigger desk exposed three localisation weaknesses, fixed together:
    (1) declare "lost" only if the current belief itself contradicts the map (not just the wide search's look-alike);
    (2) the whole-room search also tries a fine grid round the belief (+-1 m, +-15 deg), mapped or not, and accepts
    only at most 12% contradiction (was 20%); (3) a weak but uncontradicted match (mid-room, far walls only) still
    takes small nudges (<= 4 px, 2 deg). Results: bump bench 20/20 single shoves back within 4 s; fake-hardware
    learn + summon 12/12 seeds arrive, worst 11-13 cm learning and 4 cm summoning (gyro); verify.sh --full 40/40.
    Navdiag "room" flip-back limit 1 (was 0): one false flag, see the note in navdiag.js. Re-measure everything when
    the frame is built (wheel centres, LiDAR spots) and re-run `verify.sh --full`.
- **SPARK firmware:** updated to the latest (25+). IDs were reset by the update and have been set again and burned
  to flash. Lesson learned: set IDs with only ONE SPARK on the CAN bus, or duplicates all change together.
- **roboRIO:** imaged 2026, team 2197. Our program is deployed. Bench test status:
  - deploy works, and the program runs (it replaced an old team program that used CTRE devices);
  - the drive motors spin, and Start/Back on the Xbox controller pick the mode;
  - **the wheels don't all point the same way, so the steering needs RE-ZEROING with the NEW forward** (REV Hardware
    Client, turn SPARKs 6, 2, 4: Absolute Encoder Inverted, wheel pointing front, bevel gears on the same side, Set Zero
    Offset, Burn Flash);
  - SPARK 4 once timed out on CAN, and later looked fine;
  - SPARK 5 (FR drive) once misbehaved during the firmware update.
- **Earlier module damage:** the REV motor tester bent a key and burned an encoder bridge (P13). The owner has the
  P13 STEP file. Advice given: get the V1.1 kit (P26 bridge, new key and spacer). P13 is printable on an X1C/H2D
  (pegs down, supports; PETG to test, ABS/ASA or PA-CF for use).
- **Raspberry Pi 4 (2 GB):**
  - flashed with Raspberry Pi OS Lite 64-bit, and it boots (green light flickers);
  - **SSH login failed so far**: the username was typed as `MaxDesk`, but Linux usernames must be lowercase. Try
    `ssh maxdesk@raspberrypi.local`, or re-flash with hostname `maxdesk`, username `maxdesk`, SSH enabled
    (password), and the Wi-Fi country set;
  - the owner posted the password in chat, so tell them to change it with `passwd`.
- **CAN for the Pi:** the owner may have a CTRE **CANivore**. It probably works as a Linux SocketCAN interface
  (CTRE's `canivore-usb` package) but is untested with SPARKs (CAN FD adapter vs classic-CAN SPARKs).
  `sparkcan` needs SPARK firmware **24**: the SPARKs are now 25+. Decide later between downgrading and writing
  our own driver.
- **No gyro yet.** It's optional. Tests show a gyro (for example a BNO085) cuts position error 2–3x. Decide after
  real driving.

## How to drive the bench test (roboRIO)
1. Download the ZIP from GitHub and open **`firmware/module-test`** in WPILib 2026 VS Code (not the whole repo).
   Set Team Number 2197, then **Deploy** (not just Build). Use a USB-B cable to the roboRIO; no radio needed.
2. Driver Station: team 2197, **TeleOperated** (not Test). Xbox controller in slot 0.
3. While **disabled**, press **Start** for the next mode or **Back** for the previous one (it rumbles, and the DS
   message window shows "Mode n/4: …"). Modes:
   1. Readout;
   2. Self test;
   3. Joystick (hold RB; right stick turns);
   4. Phone app (drive + turn).
   (Until 2026-12-09 there were also two Cart modes; turning is now built into 3 and 4.)
4. Enable, then **hold RB** to move. Space = emergency stop.
5. **Phone/browser drive page:** `tests/hardware/app-drive-test`. Needs **Python 3.13** (no 2026 pyntcore for
   3.15): `py -3.13 -m pip install -r requirements.txt`, then `py -3.13 app_link.py`, then open the printed URL
   with `?k=`.

## Software built (all pushed, CI green)
- **Simulator:**
  - drift and LiDAR scan-matching localisation, lost-detection and global search, bump recovery;
  - 2D/3D LiDAR, battery planning and auto-return to charge, trip log;
  - boxed-in alert (15 s without progress);
  - office floor room (`?room=office`) with frontier exploration for "Learn the room".
- **Pi stack:**
  - the brain's hardware-input mode: odometry, real LiDAR rays, real battery, stale-scan hold and fault;
  - `pi_io.js` on a 5-call "SPARK bus" interface (configure/setVelocity/setPosition/heartbeat/status);
  - jam and wrong-direction detection, hardware check (missing module, encoder, volts, faults);
  - black box recorder (last 60 s saved on faults; viewer at `tools/blackbox_viewer.html`);
  - an end-to-end fake-hardware test (`tests/pi/test_hw_loop.js`, fake clock, repeatable).
- **App:**
  - "Real desk / Simulator" pill, and a problem banner that stays until fixed;
  - pairing (random key, 6-digit code, `bridge/pairing.js`; `dev-token` no longer works);
  - "Save last minute" (black box).
- **`tools/pi_dry_run.js`:** the whole stack in real time on fake hardware, to check the Pi is fast enough. It
  found and fixed 80 ms freezes: the lost-position search is now sliced to 4 ms per step on the real desk.

## Next steps
1. **Hardware (roboRIO):**
   - re-zero the steering;
   - Readout (bottom-right = FL, left = FR, top-right = Back, about 0° pointing out of the diagonal rail);
   - Self test (PASS all three);
   - Joystick, then Cart joystick on blocks, then the floor.
2. **Pi:** get SSH working, then install git, can-utils and Node 22, then
   `git clone https://github.com/Nmin217/MaxDesk.git`, then `node tools/pi_dry_run.js --seconds 90`. Judge by the
   reports after the first 10 s.
3. **CANivore test on the Pi:** `canivore-usb`, then `ip link`, then `candump` with the SPARKs powered. It only
   listens.
4. **Software queue:**
   - **push mode** (coast while E-stopped, to roll the desk by hand);
   - **motor heat limit**;
   - a Pi version of the bench test;
   - black box files in the app;
   - a desk health card;
   - Pi auto-start and install script;
   - Stop latency;
   - settings file;
   - battery voltage calibration (needs the battery type);
   - localisation retune for first-trip accuracy, as its own careful job (quick tweaks broke the bump tests).
