#!/usr/bin/env bash
# One command to check what can be checked here.   ./scripts/verify.sh          quick (about 1-2 minutes)
#                                                  ./scripts/verify.sh --full   adds slots, parking, round trips, batteries, drift, office exploration
cd "$(dirname "$0")/.." || exit 1
FULL=0; [ "${1:-}" = "--full" ] && FULL=1
pass=0; fail=0
ok(){ echo "  PASS  $1"; pass=$((pass+1)); }
no(){ echo "  FAIL  $1"; fail=$((fail+1)); }

echo "== Java core (planner, safety supervisor, map memory)"
if (cd robot/java-core && rm -rf out && java tools/Build.java >/tmp/jb.log 2>&1 && java -cp out frc.robot.summon.core.CoreTests >/tmp/jt.log 2>&1); then
  ok "builds with source/target 17, $(tail -1 /tmp/jt.log)"; else no "Java build or tests (see /tmp/jb.log /tmp/jt.log)"; fi
rm -rf robot/java-core/out

echo "== Simulator is the single source of truth"
python3 scripts/sync_sim_core.py >/dev/null && ok "bridge/sim_core.js regenerated from the simulator" || no "sync_sim_core"
node tools/check3d.js robot/simulator/summon_table_sim.html > /tmp/3d.log 2>&1 && ok "3D model: every part connected to the floor at 4 desk heights" || { no "3D model has floating parts"; tail -3 /tmp/3d.log; }

echo "== Bridge (serves the real simulator over the API)"
PORT=8799 SUMMON_TOKEN=verify node bridge/bridge_sim.js >/tmp/bridge.log 2>&1 & BP=$!
sleep 1.5
A="Authorization: Bearer verify"; B=http://127.0.0.1:8799
[ "$(curl -s -o /dev/null -w '%{http_code}' $B/v1/state)" = "401" ] && ok "rejects a request with no token (401)" || no "token check"
curl -s -H "$A" $B/v1/state | python3 -c "import sys,json;d=json.load(sys.stdin);assert d['pose'] and 'battery' in d" 2>/dev/null && ok "GET /v1/state" || no "GET /v1/state"
[ "$(curl -s -o /dev/null -w '%{http_code}' -H "$A" -X POST -d '{"x":99,"y":3}' $B/v1/summon)" = "422" ] && ok "off-map target refused (422)" || no "422 check"
curl -s -H "$A" -X POST -d '{"plugged":true}' $B/v1/sim/cord >/dev/null; sleep 0.3
[ "$(curl -s -o /dev/null -w '%{http_code}' -H "$A" -X POST -d '{"x":14,"y":8.6}' $B/v1/summon)" = "409" ] && ok "summon refused while the cord is plugged in (409)" || no "cord interlock via API"
curl -s -H "$A" -X POST -d '{"plugged":false}' $B/v1/sim/cord >/dev/null; sleep 0.3
curl -s -H "$A" -X POST -d '{"x":14,"y":8.6}' $B/v1/summon | grep -q '"accepted":true' && ok "summon accepted after unplugging" || no "summon after unplug"
sleep 3; curl -s -H "$A" $B/v1/state | grep -q '"active":true' && ok "the desk is driving" || no "desk did not start driving"
curl -s -H "$A" $B/v1/map | python3 -c "import sys,json;m=json.load(sys.stdin);assert len(m['rows'])==50 and len(m['rows'][0])==80" 2>/dev/null && ok "GET /v1/map (50 x 80)" || no "map"
kill $BP 2>/dev/null; wait $BP 2>/dev/null

echo "== iOS app source"
python3 scripts/check_swift.py && ok "Swift delimiters balanced (NOT compiled: build it in Xcode)" || no "Swift typo check"

echo "== Simulator scenarios (headless)"
if node tests/sim/run.js cord > /tmp/cord.log 2>&1 && grep -q "refused" /tmp/cord.log && grep -q "breakaways 1" /tmp/cord.log && ! grep -q "MOVED (bad)" /tmp/cord.log; then
  ok "cord lock: refuses, stops mid-trip, breakaway works, auto mode unaffected"; else no "cord scenario"; tail -5 /tmp/cord.log; fi
if node tests/sim/run.js stoppriority > /tmp/sp.log 2>&1 && grep -q "STOP-PRIORITY PASS" /tmp/sp.log; then
  ok "stop priority: cord, summon, stop, dup"
else
  no "stop priority"; tail -6 /tmp/sp.log
fi
if node tests/sim/run.js recovery > /tmp/rec.log 2>&1 && grep -q "RECOVERY PASS" /tmp/rec.log; then
  ok "recovery: turning is not stuck, wall stall recovers, keeps retrying then reports boxed in, Stop/E-stop win"
else
  no "recovery"; grep '"ok":false' /tmp/rec.log | head -6
fi

if node tests/sim/run.js batteryplan > /tmp/bp.log 2>&1 && grep -q "BATTERYPLAN PASS" /tmp/bp.log; then
  ok "battery: refuses trips it can't get home from, turns back when low, logs trips"
else
  no "battery planning"; grep '"ok":false' /tmp/bp.log | head -6
fi
if node tests/sim/run.js zones > /tmp/zn.log 2>&1 && grep -q "ZONES PASS" /tmp/zn.log; then
  ok "no-go zones: plans around them, never enters, validates input"
else
  no "no-go zones"; grep '"ok":false' /tmp/zn.log | head -6
fi
if node tests/sim/run.js lidar > /tmp/ld.log 2>&1 && grep -q "LIDAR PASS" /tmp/ld.log; then
  ok "2D vs 3D lidar: 2D misses low box/overhang, 3D goes around, desk fits under when lowered"
else
  no "2D vs 3D lidar"; grep '"ok":false' /tmp/ld.log | head -6
fi
node tests/pi/test_runtime.js > /tmp/pi.log 2>&1 && ok "pi runtime: units, cord lock, exceptions, e-stop, timeouts, saved map/zones" || { no "pi runtime"; tail -8 /tmp/pi.log; }
node tests/pi/test_motion_guard.js > /tmp/mg.log 2>&1 && ok "motion guard: slew backstop, jam stop (drive + steering)" || { no "motion guard"; grep FAIL /tmp/mg.log | head -6; }
node tests/pi/test_hardware_check.js > /tmp/hwc.log 2>&1 && ok "hardware check: missing module, encoder, low volts, faults block motion until 2 s normal" || { no "hardware check"; grep FAIL /tmp/hwc.log | head -5; }
node tests/bridge/test_pairing.js > /tmp/pair.log 2>&1 && ok "pairing: random key, 6-digit codes, guess limits, old dev-token refused, phones pair each other" || { no "pairing"; grep FAIL /tmp/pair.log | head -5; }
node tests/pi/test_black_box.js > /tmp/bbx.log 2>&1 && ok "black box: 60 s ring, save 5 s after a trigger, one file per incident, keep 20, safe on write errors" || { no "black box"; grep FAIL /tmp/bbx.log | head -5; }
node tests/pi/test_wheel_watch.js > /tmp/ww.log 2>&1 && ok "wheel watch: per-wheel state, jams/stalls/faults logged once, saved history" || { no "wheel watch"; grep FAIL /tmp/ww.log | head -5; }
node tests/pi/test_frames.js > /tmp/frm.log 2>&1 && ok "frames: new 43-3/8 x 30 (default) and current 48 x 30, wheels, LiDAR spots, bay" || { no "frames"; grep FAIL /tmp/frm.log | head -5; }
node tests/pi/test_bench_follow.js > /tmp/bfo.log 2>&1 && ok "bench follow-me: wheels point at the person, roll past 1.5 m, keep the same person, lost = hold" || { no "bench follow-me"; grep FAIL /tmp/bfo.log | head -5; }
node tests/pi/test_slam.js > /tmp/slam.log 2>&1 && ok "office map: LiDAR-fitted pose stays within 15 cm while wheels drift, saves/loads, routes round desks" || { no "office map"; grep FAIL /tmp/slam.log | head -5; }
node tests/pi/test_office_map.js > /tmp/omap.log 2>&1 && ok "office map in the desk app: tidied, finds itself (never guesses), summoned across it, learns moved furniture, wheel loop never waits" || { no "office map in the desk app"; grep FAIL /tmp/omap.log | head -5; }
node tests/pi/test_spaces.js > /tmp/spc.log 2>&1 && ok "spaces: one map folder each, picked in the app, restart onto it, never while driving" || { no "spaces"; grep FAIL /tmp/spc.log | head -5; }
node tests/pi/test_ramp_sight.js > /tmp/ramp.log 2>&1 && ok "ramps: a drawn ramp is not a wall and is never learnt as one; legs, a box and a closed gate still stop it" || { no "ramps"; grep FAIL /tmp/ramp.log | head -5; }
node tests/pi/test_places.js > /tmp/plc.log 2>&1 && ok "places: saved where the desk stands, driven back onto the same spot the same way round, never saved lost or moving" || { no "places"; grep FAIL /tmp/plc.log | head -5; }
node tests/pi/test_lidar_align.js > /tmp/lal.log 2>&1 && ok "LiDAR mounting check: finds yaw, spot and upside-down mistakes; unsure units left alone" || { no "LiDAR mounting check"; tail -8 /tmp/lal.log; }
node tests/pi/test_clearance.js > /tmp/clr.log 2>&1 && ok "closest gap: desk outline to nearest LiDAR point, side and corner names" || { no "closest gap"; grep FAIL /tmp/clr.log | head -5; }
node tests/pi/test_surface_map.js > /tmp/sfm.log 2>&1 && ok "surface map: walls in 5 cm cells where the LiDARs hit" || { no "surface map"; grep FAIL /tmp/sfm.log | head -5; }
node tests/pi/test_wheel_check.js > /tmp/wck.log 2>&1 && ok "wheel check: steer 90/180/270/0, drive forward/back, plain-word faults, stop ends it" || { no "wheel check"; grep FAIL /tmp/wck.log | head -5; }
node tests/pi/test_stop_reason.js > /tmp/swy.log 2>&1 && ok "why did it stop: plain sentence for every stop the control loop makes" || { no "stop reason"; grep FAIL /tmp/swy.log | head -5; }
node tests/pi/test_battery_log.js > /tmp/bat.log 2>&1 && ok "battery log: a point a minute for 3 h, time left from the last 30 min, saved" || { no "battery log"; grep FAIL /tmp/bat.log | head -5; }
node tests/pi/test_planner_grids.js > /tmp/pgr.log 2>&1 && ok "planner grids: incremental footprint growing = from scratch, 60 changing maps" || { no "planner grids"; grep FAIL /tmp/pgr.log | head -5; }
node tests/pi/test_person_tracker.js > /tmp/ptr.log 2>&1 && ok "person tracker: walking IDs, crossings, furniture fades, dropped when gone" || { no "person tracker"; grep FAIL /tmp/ptr.log | head -5; }
node tests/pi/test_follow.js > /tmp/fol.log 2>&1 && ok "follow mode: lock on, phone picks you in a group, ID swap caught, lost and found" || { no "follow mode"; grep FAIL /tmp/fol.log | head -5; }
node tests/pi/test_real_lidar_bench.js > /tmp/rlb.log 2>&1 && ok "bench real LiDAR: a hand on the side the desk drives toward stops it" || { no "bench real LiDAR"; grep FAIL /tmp/rlb.log | head -5; }
node tests/pi/test_pi_io.js > /tmp/pio.log 2>&1 && ok "pi_io on a fake SPARK bus: CAN IDs, units, field-relative, 180 flip, heartbeat, odometry, faults" || { no "pi_io"; grep FAIL /tmp/pio.log | head -5; }
node tests/pi/test_hw_loop.js > /tmp/hwl.log 2>&1 && ok "fake hardware end to end: summon arrives, no contact, LiDAR/SPARK unplugged stop it, black box files" || { no "fake hardware end to end"; grep -E "FAIL|    " /tmp/hwl.log | head -8; }
node tests/pi/test_swerve.js > /tmp/sw.log 2>&1 && ok "swerve maths: module angles/speeds, desaturate, 90° flip, odometry" || { no "swerve maths"; grep FAIL /tmp/sw.log | head -6; }
node tests/pi/test_safety_inputs.js > /tmp/sin.log 2>&1 && ok "safety inputs (GPIO): bumpers, E-stop, cord; open or cut = tripped; stale readings = stop" || { no "safety inputs"; grep FAIL /tmp/sin.log | head -6; }
SD=$(mktemp -d) && MAXDESK_DATA_DIR=$SD MAXDESK_RUN_SECONDS=5 timeout 40 node robot/pi/desk.js --sim > /tmp/desk.log 2>&1 && grep -q "^Running" /tmp/desk.log && ok "desk.js starts the bridge + desk software with pretend SPARKs, LiDARs and switches, and stops cleanly" || { no "desk.js smoke test"; tail -5 /tmp/desk.log; }
node tests/pi/test_lidar_bus.js > /tmp/lbus.log 2>&1 && ok "LiDAR bus: RPLIDAR points into the desk frame (clockwise, upside-down units, yaw), low/upper layers, oldest-unit age" || { no "LiDAR bus"; grep FAIL /tmp/lbus.log | head -6; }
node tests/pi/test_app_lidar.js > /tmp/alid.log 2>&1 && ok "app LiDAR lines: names the late or silent unit, per-LiDAR list, unchanged without per-unit status" || { no "app LiDAR lines"; grep FAIL /tmp/alid.log | head -6; }
node tests/pi/test_bay_watch.js > /tmp/bay.log 2>&1 && ok "bay watch: someone sitting vs an empty chair in the open front, when unsure = person, room to back away" || { no "bay watch"; grep FAIL /tmp/bay.log | head -6; }
node tests/pi/test_power_log.js > /tmp/pow.log 2>&1 && ok "power recorder: volts, amps, Wh each second; never disturbs the driving" || { no "power recorder"; grep FAIL /tmp/pow.log | head -5; }
node tests/pi/test_bench_app.js > /tmp/bapp.log 2>&1 && ok "bench app: the real desk app set up for the bench frame (one LiDAR, slow)" || { no "bench app"; grep FAIL /tmp/bapp.log | head -5; }
node tests/pi/test_pi_bench.js > /tmp/pbn.log 2>&1 && ok "pi bench (no roboRIO/DS): RB deadman, jig zero directions, self test, refuses with a SPARK missing, Xbox on Linux" || { no "pi bench"; grep FAIL /tmp/pbn.log | head -6; }
node tests/pi/test_glide.js > /tmp/glide.log 2>&1 && ok "drives like a swerve: straight slides, turns on the way, no stops" || { no "gliding routes"; grep FAIL /tmp/glide.log | head -5; }
node tests/pi/test_low_sight.js > /tmp/lowsight.log 2>&1 && ok "depth camera: low things found, walls left to the LiDARs, forgotten when gone" || { no "depth camera low things"; grep FAIL /tmp/lowsight.log | head -5; }
node tests/pi/test_unseen.js > /tmp/unseen.log 2>&1 && ok "low things the LiDAR can't see: notices, backs off, goes round, gives up politely, no false alarms" || { no "unseen obstacles"; grep FAIL /tmp/unseen.log | head -5; }
node tests/pi/test_opening.js > /tmp/opn.log 2>&1 && ok "Follow lines up with an opening between two walls" || { no "opening"; grep FAIL /tmp/opn.log | head -5; }
node tests/pi/test_route_worker.js > /tmp/route.log 2>&1 && ok "route planning on its own core: same routes, plans here if that core dies" || no "route planning on its own core (see /tmp/route.log)"
node tests/pi/test_lead_side.js > /tmp/lead.log 2>&1 && ok "which side goes first: bench its front, desk a narrow end (the 48 in front in a big room), no turning without room" || no "which side goes first (see /tmp/lead.log)"
node tests/pi/test_find_self.js > /tmp/find.log 2>&1 && ok "finds itself: which saved place and where, never claims a place it does not know" || { no "finds itself"; grep FAIL /tmp/find.log | head -5; }
node tests/pi/test_boxed_in.js > /tmp/box.log 2>&1 && ok "Follow boxed in: plans a way round, no rocking left and right" || { no "Follow boxed in"; grep FAIL /tmp/box.log | head -5; }
node tests/pi/test_battery_life.js > /tmp/blf.log 2>&1 && ok "battery: percent and hours left, from use and from how fast the volts fall" || { no "battery life"; grep FAIL /tmp/blf.log | head -5; }
node tests/pi/test_uwb.js > /tmp/uwb.log 2>&1 && ok "UWB: follows only whoever carries the tracker or phone; not heard = follows nobody" || { no "UWB"; grep FAIL /tmp/uwb.log | head -5; }
node tests/pi/test_two_lidars.js > /tmp/two.log 2>&1 && ok "bench program with two LiDARs: merged while turning, blind wedge covered, either one silent = stop" || { no "two LiDARs"; grep FAIL /tmp/two.log | head -5; }
node tests/pi/test_spark_bus.js > /tmp/sbus.log 2>&1 && ok "SPARK CAN helper end to end (pretend SPARKs): units, heartbeat stops motors, dead helper = stale" || { no "SPARK CAN helper end to end"; grep -A3 FAIL /tmp/sbus.log | head -10; }
if MAXDESK_ROOM=office node tests/sim/run.js office > /tmp/of.log 2>&1 && grep -q "OFFICE PASS" /tmp/of.log; then
  ok "office floor (32 x 20 m): summons into offices, kitchen, lounge, meeting room arrive with no contact"
else
  no "office floor"; grep '"ok":false' /tmp/of.log | head -6
fi
if node tests/sim/run.js boxed > /tmp/bx.log 2>&1 && grep -q "BOXED PASS" /tmp/bx.log; then
  ok "boxed in: gives up after 15 s with an alert (block on/under the desk); slides away from a block at one corner; a short blocker doesn't trigger it"
else
  no "boxed in"; grep '"ok":false' /tmp/bx.log | head -6
fi
python3 -B -m unittest discover -s tests/pi_python > /tmp/pipy.log 2>&1 && ok "pi python: lidar safety monitor; RPLIDAR reader (scan protocol, resync, pretend port); safety-input pins; SPARK CAN helper (firmware 24 frames, firmware 25 vs the 2026-11-25 capture, heartbeat rules, roboRIO lockout, steering/drive loops, runaway guard)" || { no "pi lidar python"; tail -8 /tmp/pipy.log; }
python3 -B tests/hardware/test_hat_check.py > /tmp/hat.log 2>&1 && ok "CAN HAT check: overlay, pin clashes, link parse, which SPARKs answer" || { no "CAN HAT check"; tail -8 /tmp/hat.log; }
python3 -B tests/hardware/app-drive-test/test_app_link.py > /tmp/adt.log 2>&1 && ok "bench drive test link: deadman seq, stop beats late drive, key" || { no "bench drive test link"; tail -8 /tmp/adt.log; }
if bash tests/bridge/run.sh > /tmp/br.log 2>&1; then
  ok "bridge: dup poll, restart epoch handling"
else
  no "bridge restart"; tail -8 /tmp/br.log
fi
if [ $FULL -eq 1 ]; then
  for s in slots parking roundtrip battery; do
    node tests/sim/run.js $s > /tmp/$s.log 2>&1 && ! grep -q '"collisions":[1-9]' /tmp/$s.log && ! grep -Eq 'collisions[^0-9]*[1-9]' /tmp/$s.log && ! grep -q 'did not' /tmp/$s.log && ok "$s ran with no collisions" || { no "$s"; tail -4 /tmp/$s.log; }
  done
  MAXDESK_ROOM=office node tests/sim/run.js explore > /tmp/exp.log 2>&1 && grep -q "EXPLORE PASS" /tmp/exp.log && ok "office exploration: maps the whole floor by itself, no contact, recharges and resumes" || { no "office exploration"; grep '"ok":false' /tmp/exp.log | head -6; }
  node tests/sim/run.js drift > /tmp/dr.log 2>&1 && grep -q "DRIFT PASS" /tmp/dr.log && ok "wheel drift: lost without lidar correction; corrected stays close and docks; recovers from a bump" || { no "wheel drift"; grep '"ok":false' /tmp/dr.log | head -6; }
  node tests/sim/run.js navdiag > /tmp/nav.log 2>&1 && grep -q "NAVDIAG PASS" /tmp/nav.log && ok "navigation: every trip arrives, no route flip-flops, no twitching, no recoveries in open room" || { no "navigation diagnostics"; grep -E "^NAVDIAG|problem" /tmp/nav.log | head -8; }
fi
echo; echo "$pass passed, $fail failed"; [ $fail -eq 0 ]
