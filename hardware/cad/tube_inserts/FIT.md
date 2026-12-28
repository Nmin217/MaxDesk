# Printed crush supports and tube plugs

![where they go](tube_inserts.png)

For **2 x 1 in tube with 1/16 in (0.063) wall only**. Not printed or test-fitted yet.

**Print:** PETG or ABS, as exported (wide side down), no supports, 4 walls, 40 %.

| File | How many | Where |
|---|---|---|
| `test_block.stl` | 1 | **Print first.** It must slide into a piece of the real tube, not rattle up and down, and a #10 bolt must go through |
| `end_insert.stl` | 6 | Both ends of the back rail and both side rails |
| `brace_insert.stl` | 2 | Side rails |
| `socket_insert.stl` | 1 | Back rail, the end on the sitter's right |
| `tube_plug.stl` | 2 | Ends of the cross brace |

Test block too tight or loose: change `GAP_W` (across) or `GAP_H` (up and down) at the top of `tube_inserts.py`, run it, print the block again.

## Putting them in (before the modules go on)
1. File the inside of the cut ends smooth.
2. **Check the holes on the real tube first:** the first hole must be 1/2 in from the end. Cut from a factory end; if the factory end itself starts at
   another distance, trim it so the first hole is at 1/2 in. Everything depends on this.
3. **Side rails:** from the BACK end push in the brace insert, the end with the two sideways holes going in LAST. Then an end insert behind it, flush with
   the tube's end. One more end insert in the front end.
4. **Back rail:** at the sitter's right end the socket insert first, its bare end (no hole near it) going in LAST; then an end insert. One end insert in the other end.
   End inserts: the end with three holes close together is at the tube's end.
5. Look through every hole you will use: daylight. Drop bolts through to hold them.
6. **Cross brace holes:** each side rail needs two holes right through sideways, 7 in from its back end, 1/2 in above and below the middle.
   Drill 13/64 in; the insert inside guides the bit.
7. **Tube plugs:** slide a #10-32 nylock into each side slot, the nylon end pointing INTO the brace, then push the plug in flush. Pin it with
   2 x #10-32 x 2-1/2 in + nylocks through the brace's holes 1-1/2 and 2 in from its end (the bottom gusset can use them too). The hole at 1 in stays
   empty: the leg plate lies there. Then 2 x #10-32 x 1-1/2 in + washer per end, through the side rail.

Snug the bolts, then a quarter turn. Plastic slowly gives way under a tight bolt: **check them all again after a week.**

**The leg bolts** (6-1/2 and 10-1/2 in from the back end) assume the leg stands 12 in from the back edge. The brace insert has holes from 6-1/2 to 10-1/2 in,
every 1/2 in except where the brace goes, so a slightly different place still works. Further forward: use test blocks as loose supports.
