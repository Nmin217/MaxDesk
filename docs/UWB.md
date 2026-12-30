# UWB: the desk follows whoever carries a tracker (or an iPhone)

**State (2026-12-30): the robot's software is done and tested on the laptop only. No boards bought, nothing tried for real, no iPhone app yet.**

UWB says WHO to follow, the LiDARs say exactly WHERE they are. Code: `robot/pi/uwb_tag.js`, `withTag()` in `bench_follow.js`, buttons in `remote_pad.js`.

## Parts
| What | How many | For |
|---|---|---|
| Qorvo **DWM3001CDK** board (about $30, DigiKey 2312-DWM3001CDK-ND or Mouser) | 3 | on the robot, in a wide triangle, not in one line |
| the same board | 1 | the tracker you carry |
| USB cable for each board, small USB power bank for the tracker | 4 + 1 | check the board's connector before buying cables |
| a USB hub that works | 1 | the Pi's 4 ports are taken by the 4 LiDARs |

## Tracker or iPhone: different programs on the boards
- **Tracker:** Qorvo's CLI firmware. Tracker = `initf -multi -paddr=[1,2,3]`, robot boards = `respf -multi -addr=1` (2, 3); `setapp` + `save` makes a board start by itself.
  The CLI firmware may not range on a plain power bank; Qorvo's forum tutorial 21845 has a version that does.
- **iPhone 11 or newer (not 16e, probably not SE):** Qorvo's Apple Nearby Interaction firmware plus an iPhone app that must be written (needs a Mac). The app sends
  `POST /uwb {"A":2.31,"B":2.50,"C":2.90}` (metres) to the drive page's address, with the page's code cookie. Its messages do not count as somebody at the STOP button.
- As far as the forum shows, one board runs one of the two at a time. **Both at once = 3 more boards.** One set can be re-flashed to switch.
- Macs and the owner's Motorola razr+ cannot be tracked (no UWB found in their specs).

## Start
Add to the pi_bench command (needs `--lidar`, `--map` for Come to me across the room, `--follow-roll --follow-auto until-stop` to drive):
`--uwb "/dev/serial/by-id/BOARD-A@0.25,0.25;/dev/serial/by-id/BOARD-B@0.25,-0.25;/dev/serial/by-id/BOARD-C@-0.25,0"` (metres from the centre: forward, left).
The page then shows COME TO ME and Follow: Tracker / iPhone / Anyone.

## What it does
- Follows only the person who fits the tag. Tag quiet: keeps to the person it had for up to 3 s, then stops. Never picks somebody else while it is on.
- Heard, but the LiDAR does not see the person (over 4 m, round a corner): it turns that way and does not drive. COME TO ME drives there on the map and stops about 1.2-1.7 m short.

## Check first when the boards come
1. One robot board on the Pi, the tracker 2 m away: does the line look like `[mac_address=0x.., status="SUCCESS", distance[cm]=200, ...]`? (`parseLine`; the format is from the forum.)
2. Tape measure at 1, 2, 4 m, then with your body in between. 3. Tracker on the power bank after unplugging it: does it start by itself?
