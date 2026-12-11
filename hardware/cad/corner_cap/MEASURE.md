# Measuring a MAXSwerve module for the corner caps

`corner_cap.py` builds the cap from YOUR measurements. It is not REV's CAD. Until the letters below are measured,
it is a draft that won't fit (`python3 corner_cap.py --check` lists what is still a guess). Measure in millimetres
on one front corner module, fitted to the frame, from above. A photo from straight above helps a lot.

    TOP VIEW of one corner module (the outer corner of the desk at the bottom-left)

          ^ side face (along the side of the desk)
          |
     A    |   x E1            <- the module's own bolt holes you will reuse (2 of them, near the outer edges)
     |    |
     |    |          ( motor )
     |    |
     v    +-------------- x D2 ---------->  end face (along the front or back of the desk)
          ^ outer corner          E2 = how far hole 2 is in from the end face

| Letter | What | Notes |
|---|---|---|
| A | How far the cap may run along each outer face from the corner | stop before the rail, or anything that sticks up |
| B | How far in from the outer edge the top is flat and clear | to the first motor, gear cover or bolt head you are NOT reusing |
| C | Top of the module's top plate down to the floor | the skirt stops 25 mm above the floor and clear of the wheel |
| D1, E1 | Hole 1: distance from the end face, distance from the side face | to the hole's centre |
| D2, E2 | Hole 2: the same | |
| F | Bolt size in those holes | #10-32 is the usual MAXSwerve size |

Also tell the chat:
- Is the module's top plate flat out to its outer edges, or is there a lip, a bearing cap or a bolt head in the way?
- Do the holes sit the same on all four corners? If the left-hand corners are a mirror image, the same file works
  flipped over in the slicer; if not, the script makes a left and a right version.
- The edge trim (Buy outside: soft bumper strip, U-channel) isn't ordered yet. The lip is 3 mm thick; check the trim
  you buy fits a 1/8 in (3 mm) edge.
