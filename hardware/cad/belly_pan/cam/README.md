# Cutting the belly pan on the AltMill 4x4 with gSender

![what gets cut](toolpaths.png)

**Checked by simulation only, never run on a machine.** Do the test piece first, and stay next to the machine's stop button the whole time.

| File | What | Time |
|---|---|---|
| `0_test_piece.nc` | 2 x 1.5 in piece: 2 holes, 1 slot, outline. On scrap, at least 3 x 2.5 in | 1 min |
| `1_pan_holes_slots.nc` | 56 holes and 22 slots | 13 min |
| `2_pan_outline.nc` | The outline with its two corner cut-outs, 8 tabs | 8 min |

## You need
- 1/4 in polycarbonate, **36 x 12 in** (the pan is 35 x 11). Measure it: over 6.5 mm (0.256 in) thick, change `THICK` in `pan_cam.py` first.
- One bit for everything: **1/8 in single-flute (O-flute) upcut for plastic**, at least 3/8 in of cutting length. No tool change.
- A flat spoilboard you may cut into: the bit goes 0.4 mm (1/64 in) below a 1/4 in sheet.
- Safety glasses, dust collection or a vacuum.

## Speeds in the files (a careful start, not the maker's numbers)
18,000 rpm; 1500 mm/min (59 in/min) straight, 500 mm/min in the small circles; 1.6 mm (1/16 in) deep per lap.
Your bit maker's chart for polycarbonate wins if it says otherwise: change `RPM`, `FEED`, `STEP_*` in `pan_cam.py` and run it.
**With a router with a dial instead of a spindle:** switch it on by hand and set about 18,000 before you press start.

## Steps
1. **Test piece.** Clamp or tape the scrap flat. Zero: **X and Y on the scrap's front-left corner, Z on its top** (touch plate, bit set to 1/8 in).
   Load `0_test_piece.nc`; look at the preview: the shape must lie to the right of and behind the zero.
2. Run it once in the air: zero Z about 1 in ABOVE the scrap, spindle off or bit out, and watch. Then zero Z properly and cut.
3. Check: a #10 bolt slides through the holes and the slot, it is cut through, the edges are clear. Chips that melt and stick = turn the
   feed UP or the rpm DOWN, not the other way.
4. **The pan.** Long side along X. Clamp within 1/2 in of the sheet's edges and not at the front-left corner; add double-sided tape in the middle, an upcut
   bit lifts the sheet. Leave the film on. Zero the same way on the sheet's front-left corner.
5. Run `1_pan_holes_slots.nc`.
6. **Don't touch the zero.** Put a screw with a washer through 6 or more of the new holes into the spoilboard, all over the pan, heads under 3/8 in tall.
   **Then take every clamp off:** the outline runs 3/8 in from the sheet's edge and would hit them.
7. Run `2_pan_outline.nc`.
8. Cut the 8 tabs with a knife or flush saw, file smooth, film off last.

If anything sounds or looks wrong, stop it. After a stop, zero again before you restart: don't trust the old position.

## Changing it
Change `../belly_pan.py`, run it, then `python3 pan_cam.py`. It reads its own files back and compares every cut with the drawing.
The **leg plates** have no file yet: the leg must be measured first, and aluminium needs its own speeds.
