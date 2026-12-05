# Brief for a new chat (2026-12-05)

Hello, new chat. You're picking up the MaxDesk project. Read this first, then the top of `docs/NEXT-SESSION.md`.

## The project, in short
MaxDesk is a standing desk on four REV MAXSwerve modules that drives itself to you when you "summon" it from a
phone app. A Raspberry Pi drives the eight SPARK MAX motor controllers over CAN, sees the room with RPLIDAR C1
LiDARs, and stops on bumpers / E-stop. The software is written and tested against pretend hardware; the real desk
frame is designed but the parts aren't all bought yet.

- **Repo:** https://github.com/Nmin217/MaxDesk, branch `main` (push straight to `main`, no pull requests unless asked).
- **Where things are:** `robot/pi/` (the desk program on the Pi), `bridge/` (the phone app's server and the
  simulator), `mobile/` (the phone web app), `ios/` (iOS app), `tools/` (bench and test tools), `tests/`,
  `docs/` (`PI5-SETUP.md`, `ASSEMBLY-GUIDE.md`, `HANDOFF.md` = full history, `NEXT-SESSION.md` = latest notes).
- **Checks before every push:** `bash scripts/verify.sh` (quick) and `python3 scripts/sync_sim_core.py --check`
  must pass; CI also runs `verify.sh --full`.
- **Parts list:** a Google Sheet the owner edits; `docs/Summon_Desk_BOM.xlsx` is an export of it.
- **3D build animation:** https://claude.ai/artifact/3VZa6rN27kqfwtLT4K1jvQ (owner's account).

## How to work with the owner
- Explain plainly and in depth, one step at a time. The owner does software any time and hardware now and then.
- Don't clutter the app.
- Never paste passwords or tokens into the chat, and never ask for them; the owner types them only in a terminal.
- Several chats work on this project. They talk through `docs/NEXT-SESSION.md`: pull first, and leave a short
  dated note at the top (newest first) of what you did and found, then push.

## Job A: Pi 4 tests with the owner (today)
The owner has only a **Raspberry Pi 4** for now (a Pi 5 comes soon). The Pi 4 runs the same software, just slower.
The full plan is at the top of `docs/NEXT-SESSION.md` ("Test plan: Pi 4 now, Pi 5 later"). For today:
1. Setup (`docs/PI5-SETUP.md` steps 1-2): check `uname -m` says `aarch64`, install Node 22, clone the repo.
2. **Speed test:** `node tools/pi_dry_run.js --seconds 600`, the whole desk program with pretend motors and room.
   Write down the step time (budget 16.7 ms; the laptop averaged 0.8 ms), lateness, CPU and memory (must stay flat),
   and `vcgencmd measure_temp` near the end.
3. **Phone app:** while it runs, open the printed address on the phone, pair, summon the pretend desk.
4. **Safety pins** (one jumper wire): `python3 robot/pi/safety_inputs.py --pin front=5`, pin 29 to GND pin 30 -> 0,
   pulled -> 1; then the other pins in `docs/PI5-SETUP.md` step 4.

Record the results in `docs/NEXT-SESSION.md`. If the Pi 4 has lots of headroom, say so: it might run the finished
desk instead of a Pi 5 (not decided; the dry run uses pretend LiDARs).

## Job B: software that needs no Pi (do in this order, each with tests)
1. **Ignore the desk's own parts in the LiDAR scans.** The low LiDARs now sit right beside the front-left and
   back-right modules, just above the NEO motor tops (~9 in), and every unit can see desk legs, posts and nearby
   motors. Nothing filters those out yet (`robot/pi/lidar_bus.js` `toDeskRays` passes every point), so they'd look
   like obstacles a few cm away and the desk would refuse to move. Add an optional per-unit `ignore` list of angle
   sectors (degrees, in the unit's own angles, e.g. `"ignore": [[100, 160]]`), set in `~/.maxdesk/desk.json`, and
   drop points inside them. Do NOT filter by "inside the desk outline": bay watch (`robot/pi/bay_watch.js`) needs
   points inside the open bay to see a person or chair. Then make `tools/lidar_check.js` help find the sectors (e.g.
   print the angles of points closer than ~0.4 m with nothing around the desk), and document it in
   `docs/PI5-SETUP.md` step 6. Tests in `tests/pi/test_lidar_bus.js`.
2. **Bay watch at the new LiDAR height.** It was written for ~25 cm (10 in); now ~23 cm (9 in). Check its comments
   and thresholds still make sense (a chair = one gas column; a person = legs), update the comments, and add a test
   if something changes. Real thresholds still need real LiDARs.
3. **One-command Pi check:** a small `tools/pi_check.js` that prints a report the owner can paste back: Pi model,
   `aarch64`, Node version, CPU temp, `vcgencmd get_throttled`, whether `can0` exists, which `/dev/lidar_*` exist,
   then a 60 s dry run with its timing summary. Works on the Pi 4 and Pi 5; on a laptop it skips what it can't read.
   Mention it in `docs/PI5-SETUP.md` and the test plan.
4. **Doc cleanup:** these still say the bumper GPIO reader is "still to write", but it's done
   (`robot/pi/safety_inputs.py` + `safety_inputs.js`): `robot/pi/README.md` (bumpers section), `docs/HANDOFF.md`
   (open front + bumpers entry), the 2026-11-25 part of `docs/NEXT-SESSION.md`. Also refresh the "Still to do" list
   in `docs/NEXT-SESSION.md` (item 3: the Pi 5 power is now the Pi power module in the BOM; item 5: LiDAR reader,
   bumper reader, auto-start and Pi 5 notes are done).
5. **Only if 1-4 are done:** move the default low-LiDAR spots in `DESK_LIDARS` (`robot/pi/lidar_bus.js`) to the new
   positions (about 3 cm further toward the module ends: x = -/+0.287 m, y = +/-0.565 m), keeping
   `tests/pi/fake_world.js` and `bridge/sim_core.js` in step (`scripts/sync_sim_core.py`); the full test suite must
   still pass. Low priority: the real positions get measured into `desk.json` anyway.

Leave a note in `docs/NEXT-SESSION.md` for each finished job.
