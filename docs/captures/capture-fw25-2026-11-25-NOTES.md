# CAN capture, SPARK firmware 25 (2026-11-25)

File: `capture-fw25-2026-11-25.log` (candump -L format, zipped as `.zip`, 3.5 MB).
583,324 frames over 359 s. 1 Mbit/s classic CAN, listened with a Pi 4 + CANivore (termination off) spliced
into the bench chain with Wagos at the roboRIO end. Bus state ERROR-ACTIVE, 0 errors, before recording.

What happened during it: roboRIO + Driver Station running `firmware/module-test` (firmware 25). The first minutes
are the roboRIO code failing to configure the SPARKs (it had booted while the roboRIO was off the bus), then a
Restart Robot Code, then Readout/Joystick, then Self test: all four modules PASS (steer 0/90/180/270/0,
drive +10 % / -10 %). SPARK 2 logged one "timed out waiting for Period Status 2".

Devices: roboRIO heartbeat 0x01011840 (~48 Hz), SPARKs 1-8 (drive odd, turn even), PDH id 8 (class 6, idx 0-4, ~50 Hz).

## Firmware 25 frames seen (SPARK = devtype 2, mfr 5; API class/index)

| class/idx | dir | rate | ids | first reading |
|---|---|---|---|---|
| 46/0 | SPARK -> | 50 Hz | 1-8 | int16 applied duty /32768 (bytes 0-1); bus volts = u16@2 & 0xFFF /128 (13.1 V); amps = u16@3 >> 4 /32 (18 A on a hard steering push); temperature C = byte 5 (24). Same packing as firmware 24's status 0 + 1. |
| 46/1 | SPARK -> | 2 Hz | 1-8 | Constant 0000000800400000 (faults/warnings?). Not used. |
| 46/2 | SPARK -> | ~25 Hz | 1-8 | Two float32 LE: [velocity, position] of the motor encoder, in the units module-test saved: drive m/s and m (0.868 m in the +10 % step, as the console said); turn motor rpm and rotations. |
| 46/5 | SPARK -> | 50 Hz | 2,4,6,8 | Absolute encoder: two float32 LE [velocity, position], radians 0..2pi. Matches the community notes. |
| 47/0 | SPARK -> | 1 Hz | 1-8 | Constant per device (ID/firmware info?). |
| 0x01011840 | roboRIO -> all | 50 Hz | - | **FRC universal heartbeat = the enable.** Byte 4 = 0x13 while the Driver Station had the robot enabled, 0x01 while disabled, switching exactly with every enable/disable. No REV heartbeat (0x02052C80, what firmware 24 uses) was sent at all. |
| 0/2 | -> SPARK | ~50 Hz each | 1-8 | **Duty cycle**, float32 at byte 0, as on firmware 24: 0.1 / 0.2 in the steering direction check, +/-0.1 in the drive steps. Bytes 6-7 change too (not understood; the Pi sends 0). |
| 0/4 | -> SPARK | ~2.5 Hz | 2,4,6,8 | Steering position setpoint, float32 radians at byte 0: 1.571, 3.142, 4.712, 6.283 = the self-test 90/180/270/360 deg. (The Pi steers with its own loop and duty cycle instead.) |
| 1/0, 1/1 | -> SPARK | 6 Hz | 1-8 | Constant, only before the first enable; probably configuration retries. |
| 6/0 | ? | 1 Hz | 1-8 | Constant 0000FFFFFFFF0000. |
| 14/0, 14/1, 9/8, 12/5, 18/15, 19/13, 63/15, 1/4-6, 10/0 | | rare | | Parameter get/set traffic at configure time. |

Used by `robot/pi/spark_can.py --firmware 25` (see robot/pi/README.md). A 5 s slice (FL module + heartbeat) is in
`tests/pi_python/fixtures/fw25_selftest_FL.log`. Still unproven: that firmware 25 SPARKs enable on the Pi's copy of
the heartbeat with no roboRIO present.
