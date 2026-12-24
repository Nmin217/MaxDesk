# Setting up the Raspberry Pi 5 for the desk

Step by step, from a blank microSD card to the desk starting by itself at power-on. Written before the parts
arrived (2026-12-01): check each step against what you actually see, and tell the chat if something differs.
Traps already met on the Pi 4 test unit (SSH, lock-out recovery from the SD card, power, deploy key, CANivore) are
in `docs/PI-SETUP.md`; the CAN capture and test scripts are in `tools/can/` (`tools/can/README.md`).

## 1. Flash the card

Raspberry Pi Imager → Raspberry Pi OS (64-bit, Lite is fine) → **Edit settings** before writing:
- hostname `maxdesk`, username **`maxdesk`** (lowercase: capitals broke SSH on the Pi 4), a strong password you
  type yourself (never paste it into a chat);
- your Wi-Fi, and the Wi-Fi country;
- Services: **enable SSH**.

Boot the Pi 5 with its active cooler fitted and a **5 V 5 A** USB-C supply. On the desk that is the Pi power module
(12 V → 5 V 5 A with USB-PD, e.g. Geekworm): PDH low-current channel (10 A mini fuse) → 18 AWG → screw-terminal
5.5 × 2.1 mm DC plug → module → **5 A (100 W+) USB-C cable** → Pi. No soldering. Check the plug's centre reads +12 V
before connecting. A 3 A cable or a non-PD converter makes the Pi warn about its supply and limit its USB ports;
`vcgencmd pmic_read_adc EXT5V_V` should read about 5.1 V. The module needs 9 V in: if the Pi reboots during hard
acceleration (battery sag), switch to a buck-boost module.
Then from your computer: `ssh maxdesk@maxdesk.local`.

## 2. Software

```
sudo apt update && sudo apt full-upgrade -y
sudo apt install -y git can-utils python3-gpiozero python3-lgpio   # lgpio = gpiozero's backend on the Pi 5
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -   # Node 22
sudo apt install -y nodejs
git clone https://github.com/Nmin217/MaxDesk ~/MaxDesk
cd ~/MaxDesk && node robot/pi/desk.js --sim     # everything pretend: should print "Running." (Ctrl+C to stop)
```

## 3. The CAN FD HAT (Waveshare 2-CH CAN FD HAT, MCP2518FD)

The desk needs one CAN channel: **CAN_0**. Add to `/boot/firmware/config.txt` (at the end), then reboot:

```
dtparam=spi=on
dtoverlay=mcp251xfd,spi0-0,interrupt=25
```

(The second channel, CAN_1, would also need `dtoverlay=spi1-3cs` and `dtoverlay=mcp251xfd,spi1-0,interrupt=24`.
Not needed. Check your board's revision and jumpers against Waveshare's wiki: the pins changed between revisions.)

After the reboot:
```
ip link show can0                                   # should exist
sudo ip link set can0 up type can bitrate 1000000   # 1 Mbit/s, classic CAN (what the SPARKs use)
candump can0                                        # with the SPARKs powered: status frames scroll by
```
- The HAT is one end of the CAN chain: switch its **120 Ω terminator on**. The PDH (the other end) has its
  terminator on too.
- Wire CAN_0's H and L to the chain's yellow (H) and green (L). Unplug the roboRIO from the chain.

## 4. Pins used, and the safety switches

The HAT uses GPIO 7-11 (SPI0) and 25 (CAN_0 interrupt); its jumper alternatives use 13, 16-24. The safety switches
(`robot/pi/safety_inputs.js`) are on pins it never uses. Each is a **normally-closed chain from the pin to a GND pin**:

| Switch | BCM GPIO | Header pin |
|---|---|---|
| Front bumper chain | 5 | 29 |
| Back bumper chain | 6 | 31 |
| Left bumper chain | 12 | 32 |
| Right bumper chain | 26 | 37 |
| E-stop sense (a spare NC contact on the E-stop) | 27 | 13 |
| Cord switch (closed only when the inlet is empty) | 4 | 7 |

Grounds: header pins 30, 34, 39 (any GND pin). Different wiring? Put your pins in `~/.maxdesk/desk.json`:
`{ "pins": { "front": 5, ... } }`.

## 5. LiDARs

Four RPLIDAR C1 through a **powered USB hub that runs on 12 V directly** (Waveshare 4-ch USB 3.2 hub, 7–36 V
screw terminal): main breaker output → 10 A inline fuse → 18 AWG → hub (final desk; see `WIRING.md`); hub → a Pi USB 3 port; LiDARs plug in
with USB-A to USB-C cables. No separate 5 V converter. Give each a fixed name by the USB port it's
plugged into (`robot/pi/README.md`, "LiDARs"), then check them with `node tools/lidar_check.js`.

## 6. Settings for this desk

`~/.maxdesk/desk.json` overrides the defaults in `robot/pi/desk.js`. The important ones:
- `"can": { "iface": "can0", "firmware": 25 }` (or 24 if the SPARKs get downgraded);
- each module's `angleOffsetDeg` (which way its steering encoder reads with the wheel pointing at the desk's forward);
- each LiDAR's measured `x`, `y`, `yaw`;
- **only the LiDARs you actually have.** The defaults list all four; with just the two floor ones fitted, the desk
  refuses to drive ("A LiDAR under the desk top is not sending data"), which is the safe answer but not what you
  want. Then list just those two:
  `"lidars": [ { "name": "low_fl", "port": "/dev/lidar_low_fl", "layer": "low", "x": -0.254, "y": 0.572, "yaw": 0 },
  { "name": "low_br", "port": "/dev/lidar_low_br", "layer": "low", "x": 0.254, "y": -0.572, "yaw": 0 } ]`
  (and remember the desk top is then unprotected from tables and counters).
- **each LiDAR's `ignore` sectors: where it sees the desk itself.** The low LiDARs sit right beside the modules, so
  they see the desk's legs, posts and the nearby NEO motors a few cm away. Left in, those look like obstacles touching
  the desk and it refuses to move. To find them: clear everything at least 1 m away from the desk (chair, bags, you),
  then run `node tools/lidar_check.js --find-ignore`. After 10 s it prints, per unit, the angles where something is
  closer than 0.4 m and a line such as `"ignore": [[118,133,0.35]]`. Add that line to the unit's entry in `"lidars"`:
  `{ "name": "low_fl", "port": "/dev/lidar_low_fl", "layer": "low", "x": -0.254, "y": 0.572, "yaw": 0, "ignore": [[118,133,0.35]] }`.
  Each sector is `[from, to, range]`: the unit's own angles (degrees, clockwise as it reports them; `[350, 15]`
  crosses 0), and only points closer than `range` metres are dropped, so a person seen through a gap further out
  still counts. Then run `node tools/lidar_check.js` again: `ign` shows how many points each unit drops, and nothing
  should show as near with the area clear. A unit can't ignore half its turn or more (the desk refuses to start).
  The filter only uses these angles, never "inside the desk outline": bay watch needs the points inside the open bay
  to see a person or chair.
- **Checking the LiDARs from the phone:** the app's *Safety & dock* panel names a LiDAR that is late or silent
  ("Floor: OK · Desk-top: high_fr not sending") and lists each one: OK / late / off, points per scan, % ignored and
  its last error (e.g. a serial port that won't open).

## 7. First runs, then auto-start

1. Frame on blocks: `node tools/pi_bench.js --firmware 25` with the controller: Readout, Self test, Joystick.
2. `node robot/pi/desk.js` and drive it from the phone at low speed.
3. When happy: `sudo bash robot/pi/systemd/install.sh` (starts at every power-on; logs `journalctl -u maxdesk -f`).

**Before the CAN HAT (bench):** `sudo bash robot/pi/systemd/install.sh --dry-run` makes the Pi boot into the dry run
instead (pretend motors, the phone app on port 8787; the laptop mirror drives the real wheels). Extra arguments, e.g.
the bench LiDAR, go on one line in `~/.maxdesk/dryrun.args`: `--real-lidar /dev/ttyUSB0 --real-lidar-range 0.4`.
Installing the real one later turns the dry run's auto-start off (and the other way round).
