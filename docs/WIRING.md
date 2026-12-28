# Wiring guide: the final desk, on one page

![wiring diagram](wiring_diagram.png)

Where each part sits: `hardware/cad/belly_pan/belly_pan_layout.png`; what every hole is for: `belly_pan_labels.png` there. How to build the rest: `ASSEMBLY-GUIDE.md`.
**Nothing on this page has been wired yet.** The bench frame is wired differently: no contactor, Pi powered straight off the battery side.

## Before you touch a wire
1. `ssh maxdesk@maxdesk5.local "sudo shutdown now"`, wait 10 s, breaker off, **pull the battery's SB120 plug**.
2. Rings and tools off your hands and wrists. A spanner across the battery's two posts will weld itself on.
3. Connect the battery **last**: push the two SB120 halves together until they seat.

## What stays, what gets longer
Each module keeps its own 2 SPARKs beside it, so only the wires that cross the frame change.

| Wires | Do this |
|---|---|
| Motor (3 thick wires) and encoder cables, module to SPARK | **Leave as is.** Don't cut or splice them. Check on the bench first: the holder's middle is 7 in from the frame's back or front edge |
| CAN between the 2 SPARKs of one module | Leave as is |
| CAN from corner to corner, to the Pi and to the PDH | Longer: splice in CAN wire with WAGO 221-412 |
| Power, PDH to SPARK (8) | Reuse a lead that reaches. Too short: make a new one-piece 12 AWG lead, Powerpole at the SPARK end. No WAGOs here |
| Battery cables | **New, 4 AWG, with an Anderson SB120 plug** (below). Keep the SB50 leads as they are for the bench frame |

## Every power wire
Lengths are estimates from the drawing. Lay a string along the real path, add 6 in, then cut.

| # | From | To | Wire | Fuse | About |
|---|---|---|---|---|---|
| 1 | Battery +, through the SB120 plug | Main breaker, battery side | 4 AWG red, ring lugs at battery and breaker | none, keep it short | 2 ft with the plug |
| 2 | Main breaker, output side | Contactor, big stud A | 4 AWG red, ring lug both ends | the 120 A breaker | 1 ft |
| 3 | Contactor, big stud B | PDH + | 4 AWG red: ring lug at the contactor, **bare end** at the PDH | same | 1 ft |
| 4 | Battery -, through the SB120 plug | PDH - | 4 AWG black, ring lug at the battery, **bare end** at the PDH | none | 3 ft with the plug |
| 5 | PDH, one channel per SPARK (8) | SPARK MAX, by Powerpole | 12 AWG pair | 40 A breaker in the PDH | 1.5 to 5 ft |
| 6 | Breaker, **output** side | Pi power module | 18 AWG pair | 10 A inline | 1.5 ft |
| 7 | Breaker, **output** side | USB hub | 18 AWG pair | 10 A inline | 2 ft |
| 8 | Breaker, **output** side | E-stop contact 1, then contactor coil + | 18 AWG | 10 A inline | depends on where the button goes |
| 9 | Contactor coil - | a spare PDH channel's - | 18 AWG black | none | 1 ft |
| 10 | Charging plug + / - | Breaker, **battery** side / a spare PDH channel's - | 18 AWG pair or thicker | 10 A inline, close to the breaker | 3 ft |

- **The PDH's big + and - are lever clamps, not studs:** strip 3/4 in, lever up, bare wire in, lever down, tug. 4 AWG is the thickest they take. One wire each.
- **The black wires of 6 and 7, and wires 9 and 10, go into the - side of PDH channels nobody uses.** Only red goes through the contactor, so the PDH's -
  stays joined to the battery when the E-stop is pressed. Leave the + side of those channels empty. Check it first with the meter: big - to channel - must beep.
- **6, 7 and 8 must not come from the PDH.** The E-stop cuts the PDH, and the Pi would go off with it.
- Put each inline fuse within a few inches of where the red wire starts.
- **Diode (1N4007) across the contactor's two small coil terminals, stripe to +.** Backwards, it blows fuse 8.
- The contactor's coil uses about 0.7 A all the time the desk is on.

**Bench PDH channels in use now:** drive motors 0, 1, 10, 16; steering motors 2, 3, 11, 17. Label each lead before you unplug it.

## The SB120 battery plug
2 housings of the **same colour**, 4 contacts for **4 AWG**, the Refinery's crimper with its 4 AWG die. An SB50 does not fit an SB120: change every battery and the desk.
1. **Finish the cables before anything touches the battery.** Slide heat shrink on, strip, crimp a contact, pull hard: it must not move.
2. Push each contact into the housing until it clicks. The housing is marked + and -: red in +, black in -, **on both halves**.
3. Desk half: red to the breaker (lug), black to the PDH's big - (bare end). Battery half: a lug on each.
4. Meter, battery not connected, halves pushed together: red beeps to red, black to black, red to black **no beep**.
5. Battery: one post at a time, the other one covered. Then cover both posts.
6. Tie both cables down close to the plug, so pulling on it never pulls on a terminal.

## CAN (yellow = H, green = L)
One chain, no branches. Shortest order for this layout:

Pi HAT -> back-right (7, 8) -> front-right (3, 4) -> back along the side, across the brace -> front-left (1, 2) -> back-left (5, 6) -> PDH

- The order doesn't matter to the software: every SPARK keeps its own ID.
- To make a run longer, splice in more CAN wire with **WAGO 221-412** (or 221-413). No crimping. **Not 221-613**, it is for thicker wire.
- Keep yellow and green twisted together, and tie the wire down on both sides of each join.
- 120 ohm terminator **on** at both ends: Pi HAT and PDH. Nowhere else.
- About 14 ft plus slack: buy 20 ft.

## Signal wires to the Pi (22 AWG)
Each is a loop from a GPIO pin, through normally-closed contacts, back to a GND pin. A broken wire counts as "pressed".

| What | GPIO | Header pin |
|---|---|---|
| Front bumper | 5 | 29 |
| Back bumper | 6 | 31 |
| Left bumper | 12 | 32 |
| Right bumper | 26 | 37 |
| E-stop contact 2 | 27 | 13 |
| Charging plug switch (closed when nothing is plugged in) | 4 | 7 |

**Never connect 12 V to any of these.** E-stop contact 1 carries 12 V and contact 2 is a Pi signal: label both.

## Checks, in this order
1. **Battery unplugged, fuses out, breaker off.** Meter on ohms:
   - CAN yellow to green: **about 60**. 120 = one terminator off, near 0 = a short, nothing = a break.
   - Red to black at the PDH and at each SPARK lead: not near 0 (it may start low and climb).
   - Battery + cable to the aluminium frame, and battery - cable to the frame: no connection.
   - Each signal loop beeps, and stops when you press its switch.
2. **Pull the 40 A breakers out of the PDH.** Connect the battery, breaker on. Nothing should get warm or smell.
3. Put fuse 8 in: the contactor clicks and the PDH lights. Press the E-stop: click, PDH dark. Release: it comes back.
4. Put fuse 6 in **with the Pi unplugged from the module**. The 12 V plug's centre must read **+**. Then connect the Pi.
5. Put fuse 7 in: the hub and LiDARs start.
6. **Frame on blocks.** 40 A breakers back in one at a time: that SPARK lights each time.
7. E-stop again, with the Pi running: SPARKs dark, **Pi still on**, page says E-stop.

## Charging
- **5 A charger, not 10 A.** The battery's maker allows 5.4 A at most (MK ES17-12 datasheet).
- The charger stays at the wall. Only 12 V comes to the desk, so there is no mains voltage on something that drives.
- Shut the Pi down and turn the breaker off to charge, but **leave the battery's SB120 plugged in**: the socket reaches the battery through it. The Pi, LiDARs and contactor use roughly 3 A when on, so little would be left
  for the battery, and the charger may never decide it is full.
- The plug's little switch (GPIO 4) stops the desk driving with a cable attached.
- The plug is a Powerpole pair, its switch a spare bumper switch (SS-5GL, COM + NC), the holder and grip are printed:
  `hardware/cad/charge_plug/FIT.md`.

## Recording how much power it uses
Automatic since 24 Dec: every real drive writes volts and amps, one line a second, to `~/maxdesk-power/` on the Pi. It counts the motors, not
the Pi, LiDARs or contactor. Older driving recordings hold no battery numbers.

## The camera, later
It needs a powered USB 3 hub port, and four LiDARs fill the hub. Move one LiDAR straight into a Pi USB port (the bench one already works that way).
