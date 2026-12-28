# Belly pan: what goes where, and what to check before cutting

**Changed 28 Dec (late): throw away any older copy of the drawing, DXF or G-code.** The two back corners are now cut out 1.15 x 1.15 in, for the swerve modules' lower tabs.

Files: `belly_pan.dxf` (for the CNC, inches, layers OUTSIDE_CUT / HOLES_0.201 / SLOTS_0.201), `belly_pan.step`,
`belly_pan_drawing.png` (sizes and hole list), `belly_pan_layout.png` (where the parts sit). Change numbers at the top
of `belly_pan.py` and run it again: it checks for clashes and rewrites everything.

Sheet: **1/4 in polycarbonate** (Lexan / Makrolon), 35 x 11 in (owner, 28 Dec: easier to cut). About 4.2 lb.
- **Not 1/8 in:** that sags about 7 mm under the battery; 1/4 in about 1 mm. And polycarbonate, not acrylic (plexiglass): acrylic cracks.
- **Ready G-code for the AltMill 4x4 / gSender: `cam/` (read its README).**
- Cut on a CNC router (1/8 or 3/16 in end mill, one or two flutes, clear the chips, or it melts), or by hand: jigsaw or table saw with a fine blade,
  then drill. **Not on a laser:** it scorches and gives off bad fumes. Leave the film on until the end.
- **No threadlocker (Loctite), acetone or brake cleaner on or near it:** they make it crack. Nylocks need none. Clean with soap and water.
- A washer under every head and nut that sits on it; snug, not tight. Drill #10 holes 0.201 (13/64), smooth the edges, no countersinks.
- It doesn't conduct: a loose wire can't short through the pan. Still nothing hot against it.
- Back to metal: 1/8 in 5052, change `PAN_T` and `MATERIAL` at the top of the script.

## Before cutting (in this order)
1. **Cut it in 1/4 in plywood or cardboard first**, or print `belly_pan.dxf` at 100 %, and lay the real parts on it.
2. **Frame bolted together:** the gap between the two back modules must be 35-1/4 in or more, the modules' lower tabs under the back rail must reach no further than 5-1/4 in from the frame's outside edges, and the outside of the back
   rail to the front of the cross brace 11 in.
3. **Contactor (when it arrives):** its two holes should be 2-13/64 in apart (from shops' listings, not a maker's drawing),
   and its body no more than 3.2 x 3.2 in. This is the only part whose own holes are in the pan itself.
4. **Battery:** 7.13 x 2.99 in, 6.57 tall (MK ES17-12). Another brand: change the size in the script.
5. **Ramp clearance:** the pan hangs 1/4 in below the rails (about 2-1/2 in off the floor). Do the loaded ramp test first.

## Printed parts (PETG, flat side down, no supports, 4 walls, 30 %)
| File | How many | For |
|---|---|---|
| `pdh_cradle.stl` | 2 | PDH ends. **Uses none of the PDH's own bolt holes** (broken). |
| `battery_cradle.stl` | 2 | Battery ends; the strap goes over the middle, through the two long slots |
| `breaker_plate.stl` | 1 | Main breaker: mark its holes through it, drill the plastic |
| `usb_hub_tray.stl` | 1 | Hub: 4 x M3 x 12 screws + nuts (the nuts sit in the pockets underneath) |
| `tie_tray.stl` | 2 | Fuses; Pi power module. Zip-tied down |
| `../pi5_mount/pi5_mount.stl` | 1 | Pi 5 |

**PDH:** a strip of heavy-duty double-sided tape or Dual Lock under each end, set it down between the walls, then zip
ties. Use the tie slots that fall where a tie doesn't cover a wire connector, breaker or the screen. Pull on it hard: it must not
lift. Battery-terminal end towards the middle of the desk. The cradles have not been tried on the real PDH: print one,
check it, then the other.

**Bolts:** #10-32 x **1 in** + nylocks for the pan parts (30, incl. the Pi mount and contactor): you already have 40 (24 button
head, 16 socket head). Heads underneath, nuts on top; about 1/4 in of thread sticks up, so tape or cap any near a live
terminal. 3/4 in only just works on the 4 mm prints, not on the 6 mm ones. 1/2 in is too short: 1/4 in of pan, 4-6 mm of plastic and a nylock.

**Pan to frame:** 6 slots along the back rail and 8 along the cross brace, plus 6 more along the back rail (28 Dec) for the two back bumper units and the charging socket
(`../bumper`, `../charge_plug`): their bolts go through rail and pan, so leave those six empty until then. A slot always shows one of the tube's pre-drilled holes. Rivet or bolt there.
