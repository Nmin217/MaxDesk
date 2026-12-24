# Last checks before the bench frame comes apart

**No rush to take it apart:** the belly pan isn't cut, the contactor isn't here, and the last LiDARs come on 5 January. Print the
parts and cut the tubes first, so the robot is down for days, not weeks.

Battery volts and amps now record by themselves on every drive (`~/maxdesk-power/` on the Pi).
Shut the Pi down before every breaker-off: `ssh maxdesk@maxdesk5.local "sudo shutdown now"`.

## 1. Set up (Pi OFF)
- [ ] One wire from **GPIO 27 to GND** on the screw-terminal board (header pins 13 and 14, next to each other). It stands in for the E-stop.
- [ ] Battery charged. If you have a meter, write down the volts at its posts, before and after the day.

## 2. On the floor, with the driving program
- [ ] Update the Pi, start `pi_bench` (docs/NEXT-SESSION.md). It prints "Recording battery volts and amps".
- [ ] Arrow keys drive smoothly, no stutter.
- [ ] The saved map still matches the room. If the robot was moved while off, start a new one with `--map-new`.
- [ ] Save a Place, drive away, **Go to** it. Then one across the office.
- [ ] Put a 2 in weight in its way: it stops, says so, and goes round.
- [ ] **10 minutes of normal driving.** This is the power number for the empty frame.

- [ ] New mapping drive and video, one folder per space (steps under "TWO SPACES" in docs/NEXT-SESSION.md). Copy the old map to the laptop first.

## 3. Same again with weight on (the most useful test)
Strap something heavy **flat and low** on the frame, starting with about half the weight of the real top and legs. Slow speed.
- [ ] 5 minutes of driving, some of it turning on the spot. Battery size and fuses depend on this.
- [ ] The small ramp, slowly. Measure the gap under the frame at its lowest: the belly pan will hang 1/8 in below the rails.
- [ ] Nothing bends, no module creaks or leans.

## 4. The real desk app, FRAME ON BLOCKS
Never tried with real motors. **Blocks only:** with one corner LiDAR it can't see all round, it thinks every room is a 16 x 10 m
rectangle. Add `--office-map` to the last line to use the recorded office map instead (built 24 Dec, never tried on the robot).

```
ssh -t maxdesk@maxdesk5.local
cd ~/MaxDesk && sudo systemctl stop pi-bench maxdesk-dryrun
node tools/bench_app.js --lidar /dev/serial/by-id/usb-Silicon_Labs_CP2102N_USB_to_UART_Bridge_Controller_6ccbe658db6ff0119c8f94301045c30f-if00-port0
```
Phone on the same WiFi: `http://10.3.29.182:8787`, and the code it prints. Ctrl+C stops it. 0.3 m/s at most.
- [ ] The app shows all four wheels, battery % and LiDAR, no hardware problem.
- [ ] Hand-drive: forward, back, sideways, turn. All wheels agree, none runs backwards.
- [ ] Let go, and STOP: wheels stop at once.
- [ ] Turn the phone's WiFi off while driving by hand: wheels stop.
- [ ] **Pull the GPIO 27 wire** while driving: wheels stop, the app says E-stop. Put it back: nothing starts by itself.
- [ ] Unplug the LiDAR while driving: wheels stop and the app says why.
- [ ] With `--office-map`: the phone shows your office, and the desk in the right place, within half a minute. Carry the frame somewhere else (breaker off, then start again) and check it finds itself there too.
- [ ] Summon: the wheels point and roll. Then **"lost" or "boxed in" is normal**, because the frame isn't really moving.

## 5. Before the first screw
- [ ] Copy the Pi's settings, map and recordings to the laptop.
- [ ] Photos: every side, the PDH from above, each SPARK pair, the Pi's wires.
- [ ] Tape labels: PDH channel on each lead, SPARK ID on each SPARK, FL / FR / BL / BR on each module.
- [ ] Keep each module on its own corner and don't open it, so the wheel zeros should carry over. Check them on the new frame.
- [ ] Measure for the camera test and new frame: front rail height off the floor, breaker hole spacing, gap between the desk legs.
