# Charging socket and grip

![socket](charge_plug.png)

Uses what is already on the list: Powerpoles and one of the bumper switches. **Print 1 of each** (`charge_holder.stl`, `charge_grip.stl`).

- **Holder:** on the back rail, 12-1/2 in from the right end of the frame (as you sit), 2 x #10-32 x 3 in through rail and belly pan (its slots are there), washer against the pan.
- A red + black Powerpole pair in each part, one **M2 x 16** screw through the round hole between the two housings, a zip tie over them.
  Same colours on both: red +, black -.
- **Wires:** holder's red to the breaker's battery side through a 10 A fuse, black to a spare PDH channel's - (`docs/WIRING.md`, wire 10); grip's pair to the 5 A charger.
- **Switch:** SS-5GL, lever down, two M2 x 16 screws + nuts in the slots, wires on **COM and NC** to GPIO 4 and ground.
- **Set it:** plug in, slide the switch down until it clicks, a hair further, tighten. Meter on COM/NC: beeps unplugged, silent plugged in.
- The pin hole's place in the Powerpole was scaled off Anderson's drawing: try one pair before printing for good. Too tight or loose: `FIT` and `PP_PIN`.
- Pull the grip, not the wire.
