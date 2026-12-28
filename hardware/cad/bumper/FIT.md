# Bumper unit

![unit](bumper_unit.png)

Seven sliding bars round the desk, two units behind each. Push a bar anywhere and a switch clicks. **Print 14** (`bumper_unit.stl`).

**Print ONE first** and try it with a switch, two springs and a 10 in piece of bar before printing the rest.

## Per unit
Omron SS-5GL, 2 springs (1/4 in outside, 1 in long, soft: you should be able to squash one with a finger), 1 x #10-32 x 3/4 in **button head**
+ washer (1/2 in outside) + nylock, 1 small zip tie over the switch, 1 for its wires.

## Bars: 1-1/4 x 1/8 in aluminium flat bar, with the 3 mm rubber edge trim on the outer edge
| Bar | Length | Unit centres, from the bar's middle |
|---|---|---|
| Desk top front, back | 45-1/2 in (2) | 11 in each way |
| Desk top left, right | 29-1/2 in (2) | 7 in each way |
| Back rail | 35 in (1) | 13-3/4 in each way (over the slots in the belly pan) |
| Side rails | 21-1/2 in (2) | 7-3/4 in each way |

Cuts out of five 6 ft lengths: 45-1/2 + 21-1/2 twice, 35 + 29-1/2, 29-1/2.
At each unit drill **3/8 in** through the bar, centred **1/2 in from its back edge**. The distance matters: it sets when the switch clicks.

## Fixing
- **Desk top:** open side up, 2 x #8 x 3/4 in wood screws. The unit's front edge sits 5/32 in (4 mm) **inside** the desk's edge.
- **Side rails:** under the rail, open side up. Nylocks go in the hex pockets, bolts come down from the top. One of the two bolts is the SPARK
  holder's inner one: use **#10-32 x 2-3/4 in button head** there, 2-1/2 in for the other. Bolt middle to outer face of the rail: 1/2 in.
- **Back rail:** on top of the rail, open side down, 2 x #10-32 x **3 in** through rail and belly pan, washer against the pan.
- The guide bolt's nylock: stop just before it grips. The bar must slide by itself.

## Test each unit (meter on beep, COM and NC)
Bar out: beeps. Push slowly: it stops beeping before the bar hits its stop. Doesn't it? Bend the lever a hair towards the bar.
Then push the bar at its very end and in its middle: both must click.

## Know this
- It tells the desk it has touched something. The bar only gives about 4.7 mm, so it does not cushion a crash: the LiDARs must slow the desk first.
- A thing exactly as high as the desk top itself, or higher than the bar, touches the wood and not the bar.
- With the bars the desk is 49.4 x 32.3 in instead of 48 x 30. The route planner still uses the bare size.
- The units under the side rails are now the lowest parts: 55 mm (2-1/8 in) off the floor. Check that on your ramps.
