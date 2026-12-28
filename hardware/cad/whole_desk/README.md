# The whole desk in one 3D file

![desk](whole_desk.png)
![frame](whole_desk_frame.png)
![under](whole_desk_under.png)

**Turn it round yourself:** download `whole_desk_3d.html` and open it in a browser (made by `make_viewer.py`; run it again after a change).

`whole_desk.step` opens in Onshape (free), Fusion or FreeCAD. `python3 whole_desk.py --check` tests every part against every other (180 parts, 28 Dec: no clashes; every bolt through a tube is in it and has to pass through tube, insert, pan and print).

- Orange = our prints. Bought parts are plain blocks of the right size; the Pi stack shows its boards one by one, with simplified connectors.
- **Not in it:** wires, the desk's own crossbeam and the brackets under its top (not measured: a side bumper unit or a LiDAR bracket may have to move), the smaller bolts.
- **Guesses:** leg position (12 in from the back), desk top 1 in thick, height 29 in, contactor, breaker and fuse sizes, 17 mm between the two HATs.
- The camera base's front edge is 1-1/2 in in from the desk's front edge, behind the bumper bar.
