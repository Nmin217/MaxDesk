# Session log (newest first)

One entry per day worked. Every chat reads the newest entry at the start and adds to today's entry as it works
(see `CLAUDE.md`). Details live in `docs/NEXT-SESSION.md` and `docs/HANDOFF.md`.

## 2026-12-09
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
- Left open: the CAN HAT to rerun the enable test; safety pins; phone app; the battery test result.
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
