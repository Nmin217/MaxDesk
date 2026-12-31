#!/usr/bin/env node
'use strict';

/**
 * Bench test for the swerve frame, run on the Raspberry Pi: no roboRIO, no Driver Station, no laptop.
 * The Pi talks to the SPARK MAXes over CAN (firmware 24, through a CANable or CANivore as can0) and reads the
 * Xbox controller plugged into its USB port. It is the Pi version of firmware/module-test.
 *
 *   node tools/pi_bench.js                  real SPARKs on can0, controller on /dev/input/js0
 *   node tools/pi_bench.js --sim            pretend SPARKs (try it with no hardware; a controller still helps)
 *   options: --iface can0  --pad /dev/input/js0
 *            --firmware 25   SPARKs on firmware 25 (EXPERIMENTAL: from the 2026-11-25 capture; the roboRIO must be
 *                            unplugged from CAN, and firmware/module-test must have configured the SPARKs once)
 *
 * FRAME ON BLOCKS, WHEELS OFF THE GROUND for the first runs.
 *
 * Controls (the same as the roboRIO bench program):
 *   Start / Back      next / previous mode (only while RB is released)
 *   RB (hold)         enable. Let go and everything stops within 0.1 s. Unplugging the controller = let go.
 *   Readout           never moves. Prints every wheel's angle once a second: "robot" (0 = forward, 90 = left)
 *                     and "raw" (the encoder; 0 = where the jig zeroed it).
 *   Self test         hold RB: steering direction check, steer to 0/90/180/270/0, drive forward and back slowly.
 *                     PASS/FAIL per module.
 *   Joystick          hold RB: left stick points and drives every wheel the same way (15 % max).
 *                     A/B/X/Y snap all wheels to 0/90/180/270 (A = all straight forward: the alignment check).
 *   Cart              hold RB: real swerve. Left stick drives, right stick turns, both at once: it keeps going the same way across
 *                     the room while it turns ('forward' = the way its front pointed when you started pushing).
 *   Follow            hold RB: the wheels turn to point at the person the LiDAR follows (robot/pi/bench_follow.js:
 *                     walk past within 3 m to be picked). Turning only; with --follow-roll they also roll toward you
 *                     while you're farther than 1.5 m (0.3 m/s at most). Needs the LiDAR (2026-12-23):
 *                       node tools/pi_bench.js --firmware 25 --follow-lidar /dev/serial/by-id/... --mount low_fl --yaw 180
 *                     (--mount / --yaw as in tools/bench_follow.js; stop the desk app first: one program per LiDAR.)
 *                     Hands-free, no controller: add --follow-auto 120 = starts straight in Follow, enabled with no RB,
 *                     and switches itself off after that many seconds (600 max). With --follow-roll it turns to face
 *                     you and drives (0.25 m/s at most, wall stop on); the laptop page (--pad web) has a STOP button.
 *                     Stop it any time with Ctrl+C / systemctl stop, or the breaker. Hands away from the wheels.
 * Ctrl+C quits (the SPARKs stop by themselves within 0.1 s).
 *
 * LiDAR wall stop (2026-12-23) for Joystick and Cart: add --lidar <port> --yaw 180 (and --lidar-at x,y, metres from the
 * frame centre, x forward, y left, if you know where it sits; without it the LiDAR is taken to be at the centre and 0.3 m
 * is added to every distance for safety). Driving slows from 1.0 m and stops 0.3 m before anything in the way;
 * turning on the spot stops if anything is within 0.3 m of the corners. LiDAR silent for 0.5 s = no driving.
 * Only what the LiDAR's slice sees: low things under it (a foot, a cable) are NOT seen.
 * SECOND LiDAR (2026-12-28): add --lidar2 <port>. It is taken to sit on the back-right corner facing back; otherwise
 * say so with --lidar2-at x,y and --yaw2 deg. Both are merged (robot/pi/bench_eyes.js). Either one silent for 0.5 s =
 * no driving. Needs --lidar-at too. Laptop test: node tools/two_lidar_sim.js
 * MANUAL OVERRIDE: hold LB as well as RB = drive with the wall stop off (and with no LiDAR data), at HALF speed, to
 * get out of a tight spot. Let go of LB and the wall stop is back.
 *
 * Controller plugged into the LAPTOP instead (2026-12-23): add --pad web. Then on the laptop run
 *   ssh -N -L 8792:127.0.0.1:8792 maxdesk@maxdesk5.local     and open http://localhost:8792 in Chrome or Edge.
 * Same buttons. If updates stop for 0.3 s (tab hidden, Wi-Fi drop, laptop asleep) it counts as letting go of RB.
 *
 * Wheel zero, finer than the jig (2026-12-23: the jig zero left wheels 3-5 deg off straight, and the jig won't fit
 * with the module covers on):
 *   node tools/pi_bench.js --firmware 25 --save-zero
 *   Point every wheel straight forward by hand first (bevel gears all on the left, seen from the back; a straight
 *   edge along each wheel, parallel to the frame rail). Nothing moves: it reads the 4 steering encoders for 2 s and
 *   saves each as "angleOffsetDeg" in ~/.maxdesk/desk.json (the old file kept as desk.json.bak-<time>). The desk
 *   app (desk.js) and this bench program both use those offsets from then on.
 */

const path = require('path');
const { lookahead } = require('../robot/pi/map_plan');
const { aheadOf } = require('../robot/pi/clear_ways');
const { createThrough } = require('../robot/pi/opening');
const { createLead, BENCH } = require('../robot/pi/lead_side');
const S = require(path.join(__dirname, '..', 'robot', 'pi', 'swerve.js'));

// The four-module square frame, the same as firmware/module-test Constants.kModules. Keep the two in step.
// zeroPointsDeg: which way the wheel points (robot terms, 0 = forward, 90 = left) when its encoder reads 0, i.e.
// right after the jig zero. x/y: module centre, metres forward / left of the frame centre (measured: ~1 ft from the centre).
const HALF = 0.216;   // modules ~1 ft (0.305 m) from the centre on the diagonals: 0.305 / sqrt 2 each way
const BENCH_MODULES = [
  { name: 'FL', driveId: 1, turnId: 2, x: HALF, y: HALF, zeroPointsDeg: 90 },
  { name: 'FR', driveId: 3, turnId: 4, x: HALF, y: -HALF, zeroPointsDeg: 0 },
  { name: 'BL', driveId: 5, turnId: 6, x: -HALF, y: HALF, zeroPointsDeg: 180 },
  { name: 'BR', driveId: 7, turnId: 8, x: -HALF, y: -HALF, zeroPointsDeg: -90 }   // the V2 encoder (reads the same)
];

const LIMITS = {
  maxDrivePercent: 0.15,      // of free speed, every mode
  scriptDrivePercent: 0.10,
  deadband: 0.08,
  cartTurnScale: 0.5,
  steerToleranceDeg: 5,
  steerTimeoutS: 2,
  benchDriveCurrentA: 20,
  turnCurrentA: 20
};
const MODES = ['Readout', 'Self test', 'Joystick', 'Cart', 'Follow'];
const DESK_NAMES = ['FL', 'FR', 'RL', 'RR'];
// Follow speed from the page (Slower / Faster): 0.05 m/s steps. The most is 0.6 m/s for now (walking is ~1.2):
// the wall stop slows from 1 m and stops 0.3 m short, which needs a slow robot.
// The phone page's code stays the same across restarts (~/.maxdesk/phone-code), so the phone doesn't ask again.
function phoneCode() {
  const fs = require('fs'), p = path.join(require('os').homedir(), '.maxdesk', 'phone-code');
  try { const c = fs.readFileSync(p, 'utf8').trim(); if (/^\d{6}$/.test(c)) return c; } catch (_) { /* make one */ }
  const c = String(require('crypto').randomInt(0, 1e6)).padStart(6, '0');
  fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, c + '\n', { mode: 0o600 });
  return c;
}
// Summon (tap a spot on the map): at most 5 m away, 'here' within 0.45 m, then follow whoever is within 1.2 m of the
// spot; gives up after 6 s unable to move.
const SUMMON = { maxM: 5, maxMapM: 25, arriveM: 0.45, pickM: 1.2, giveUpS: 6, nowhereM: 0.6, liveS: 5, nowhereS: 20, seesRad: 1.75 };   // seesRad: one LiDAR facing forward sees this far to each side; two see all round
// A saved place ('desk') is a spot to stand ON, not a person to come to: the last bit slowly onto it, turned the way it was saved, then it stays there (31 Dec: it
// stopped 46 cm short and went on following people). It stood there before, so it may come as close to things as at a gate. Can't get nearer for stuckS = parks where it is.
const PARK = { topMS: 0.15, minMS: 0.06, nearM: 0.04, nearRad: 0.04, restS: 0.4, stuckS: 4, maxS: 25, by: { sideM: 0.02, stopM: 0.15, slowM: 0.4 } };
const FOLLOW_SPEED = { min: 0.1, max: 0.6, step: 0.05 };
// Driving by hand (Cart: controller, arrow keys, page buttons): top speed from the page's Drive slower / faster.
// Steps in m/s; the last is the wheels' full speed. It speeds up and slows down at most accelMS2 (no jolts with a desk
// on top), and the wall stop starts braking far enough ahead for that: stop distance = v^2 / (2 a) + v * lagS.
const DRIVE_SPEED = { steps: [0.67, 1.0, 1.5, 2.0, 3.0, 4.46], accelMS2: 2.0, lagS: 0.2, turnMaxRadS: 3.0 };
const GATE = { sideM: 0.02, stopM: 0.15, slowM: 0.6, topMS: 0.25 };   // Summon at a gate ramp: posts and boxes close by on both sides, so slower, and up to 15 cm from things (the frame's own 7 cm margin comes on top)
const GUARD = { sideM: 0.06, closeK: 0.35, stopM: 0.3, slowM: 1.0, staleS: 0.5, turnClearM: 0.12 };
// Stuck on something the LiDAR can't see: told to move >= minCmdMS for windowS but moved < movedFrac of that.
const { createDragStop } = require(path.join(__dirname, '..', 'robot', 'pi', 'drag_stop.js'));
const STALL = { windowS: 1.2, minCmdMS: 0.1, movedFrac: 0.25, backS: 1.4, rememberS: 900, freeA: 8 };
const MODE_HELP = {
  'Readout': 'Never moves. Shows each wheel\'s angle.',
  'Self test': 'Hold RB: checks every wheel (steers, then drives slowly).',
  'Joystick': 'Hold RB. Left stick: drive, all wheels the same way (no turning). A/B/X/Y: wheels to 0/90/180/270. LB+RB: override the wall stop (half speed).',
  'Cart': 'Hold RB. Left stick: drive any way. Right stick left/right: turn, also while driving (it keeps its direction). LB+RB: override the wall stop (half speed).',
  'Follow': 'Hold RB: the wheels point at the person the LiDAR follows (walk past within 3 m), and roll toward you if rolling is on. Y = look for someone new.'
};
const SIDE = (x, y) => {   // which way a point is from the frame centre, in words
  const a = Math.atan2(y, x) * 180 / Math.PI;
  return ['front', 'front-left', 'left', 'back-left', 'back', 'back-right', 'right', 'front-right'][((Math.round(a / 45) % 8) + 8) % 8];
};

// How much of a move is allowed given the LiDAR points (robot frame, x forward, y left, m, from the frame centre):
// { k: 0..1 for driving (vx, vy), kw: 0 or 1 for turning, gap: nearest thing in the way (m) or null }.
// half = half the frame's width (square), pad = extra on every side (uncertainty where the LiDAR sits).
function guardScale(pts, vx, vy, w, { half = HALF + 0.07, pad = 0, stopM = GUARD.stopM, slowM = GUARD.slowM,
  turnClearM = GUARD.turnClearM, sideM = GUARD.sideM } = {}) {
  const h = half + pad;
  let gap = null, k = 1, kw = 1, hit = null, turnHit = null, close = null, bySide = false;
  const v = Math.hypot(vx, vy);
  const ux = v > 1e-6 ? vx / v : 0, uy = v > 1e-6 ? vy / v : 0;
  // How far the square frame [-h, h]^2 can slide along u before it touches p (null = never).
  const slide = (p, h) => {
    let lo = -Infinity, hi = Infinity;
    for (const [c, u] of [[p.x, ux], [p.y, uy]]) {
      if (Math.abs(u) < 1e-9) { if (Math.abs(c) > h) return null; continue; }
      const a = (c - h) / u, b = (c + h) / u;
      lo = Math.max(lo, Math.min(a, b)); hi = Math.min(hi, Math.max(a, b));
    }
    return lo <= hi && hi >= 0 ? Math.max(0, lo) : null;
  };
  for (const p of pts) {
    if (Math.abs(p.x) <= h && Math.abs(p.y) <= h) continue;   // on the robot itself
    // Room at the sides too: a desk leg that cleared the corner by 1-2 cm counted as a free way, and it caught on it (31 Dec). Already beside
    // it (inside that room): it may go on along it or away, slowly (guarded), else it would stand there for good.
    // A remembered bump mark is a rough metre-wide guess already: no extra room for that.
    const by = !p.mark && Math.max(Math.abs(p.x), Math.abs(p.y)) <= h + sideM; if (by && !close) close = p;
    if (v > 1e-6) {
      let g = slide(p, h); const side = g === null && !by && !p.mark; if (side) { g = slide(p, h + sideM); if (g !== null) g += sideM; }
      if (g !== null && (gap === null || g < gap - 1e-9 || (bySide && !side && g < gap + 1e-9))) { gap = g; hit = p; bySide = side; }
    }
    if (Math.abs(w) > 1e-6 && Math.hypot(p.x, p.y) < h * Math.SQRT2 + turnClearM) { kw = 0; if (!turnHit) turnHit = p; }
  }
  if (gap !== null) k = Math.max(0, Math.min(1, (gap - stopM) / (slowM - stopM)));
  return { k, kw, gap, close, where: hit ? SIDE(hit.x, hit.y) : null, turnPt: turnHit,
    turnWhere: turnHit ? `${SIDE(turnHit.x, turnHit.y)}, ${Math.hypot(turnHit.x, turnHit.y).toFixed(2)} m from the centre` : null };
}   // desk.js names, same order as BENCH_MODULES (BL = RL, BR = RR)

// desk.json "modules" angleOffsetDeg (= encoder reading when the wheel points forward) -> the bench's zeroPointsDeg
// (= which way the wheel points when the encoder reads 0): the same number with the sign flipped.
function modulesWithZeros(user, base = BENCH_MODULES) {
  const list = (user && Array.isArray(user.modules)) ? user.modules : [];
  let used = false;
  const mods = base.map((m, i) => {
    const o = list.find(x => x && x.turnId === m.turnId) || list[i];
    if (!o || !Number.isFinite(o.angleOffsetDeg)) return { ...m };
    used = true;
    return { ...m, zeroPointsDeg: -o.angleOffsetDeg };
  });
  return { mods, used };
}

// Mean of angles (radians) that may straddle 0 / 360.
function circularMean(angles) {
  const c = angles.reduce((a, x) => a + Math.cos(x), 0), s = angles.reduce((a, x) => a + Math.sin(x), 0);
  return Math.atan2(s, c);
}

// The desk.json object with each module's angleOffsetDeg set from the readings {turnId: radians}.
function withSavedZeros(user, readings, base = BENCH_MODULES) {
  const out = { ...(user || {}) };
  const list = Array.isArray(out.modules) ? out.modules.map(m => ({ ...m })) : [];
  base.forEach((m, i) => {
    const r = readings[m.turnId];
    if (!Number.isFinite(r)) return;
    let o = list.find(x => x && x.turnId === m.turnId) || list[i];
    if (!o) { o = {}; list[i] = o; }
    Object.assign(o, { name: o.name || DESK_NAMES[i], driveId: o.driveId || m.driveId, turnId: m.turnId,
      angleOffsetDeg: Math.round(S.wrapAngle(r) * 1800 / Math.PI) / 10 });
  });
  out.modules = list;
  return out;
}
const STALE_MS = 250;
const TAU = 2 * Math.PI;

// follow: () => the latest bench_follow result ({ state, target, dist, bearingDeg, wheels: [{ angle, speed }] }) or null.
// followRoll: let the wheels roll toward the person too (otherwise Follow only turns them).
// guard: () => ({ pts: [{x, y}] robot frame from the centre, ageS, pad }) or null = no LiDAR wall stop.
function createBench({ bus, pad, modules = BENCH_MODULES, limits = LIMITS, now, print = console.log, follow = null,
  gates = null, followRoll = false, autoFollow = false, guard = null, followReset = null, needPage = false, followPick = null, followSpeed = null,
  poseSource = null, planner = null, planLater = null, stayOut = null, uwb = null, bumps = null, ways = null }) {   // uwb: robot/pi/uwb_tag.js, the tracker or phone someone carries
  // poseSource: the office-map pose (map frame) when --map is on; else the wheel odometry below is the pose.
  // planner(from, to, more walls, follow?) -> { ok, path, note }: a route across the office map (robot/pi/map_plan.js).
  // planLater(from, to, more walls, follow?, done): the same on another core, done(answer) comes later (robot/pi/route_worker.js). Without it: planner.
  const plan = (o, ...a) => {   // o: the summon or way round it is for. Null = still working on it
    if (!planLater) return planner(...a);
    if (o.got) { const r = o.got; o.got = null; return r; }
    if (!o.asked) { o.asked = true; planLater(...a, r => { o.got = r; o.asked = false; }); if (o.got) return plan(o); }
    return null;
  };
  // stayOut(x, y) -> the name of the stay-out area or furniture drawn there, or null (robot/pi/office_plan.js). Holds back trips only.
  if (autoFollow && !follow) throw new Error('hands-free Follow needs the LiDAR');
  // Things the LiDAR can't see (2026-12-23: gym weights ~5 cm high; it pushed into them until stopped by hand). If the
  // robot is told to move but hardly moves, something low is in the way: stop, say so, back off, remember the spot
  // (as LiDAR-like points the wall stop, the detour and the route planner all avoid) and try another way.
  const hidden = [];   // { x, y, until } in the pose frame
  // On the office map a mark stays, also after switching off (31 Dec: it hit something low, backed off, and nothing showed on the map).
  // bumps: { load() -> [{ x, y, a }], save(list), keep(x, y) }: kept with the map. Gone when removed on the page, or when it is driven over.
  let parked = null;      // the saved place it parked itself at, until Resume
  let goneSince = null;   // when the device that pressed Resume was lost
  let bumped = []; const MAX_BUMPS = 25;
  const markBump = (b, until) => { for (let k = -7; k <= 7; k++) hidden.push({ x: b.x - k * 0.07 * Math.sin(b.a), y: b.y + k * 0.07 * Math.cos(b.a), until, b }); };
  const dropBumps = gone => { const n = bumped.length; bumped = bumped.filter(b => !gone(b)); if (bumped.length === n) return 0; for (let i = hidden.length - 1; i >= 0; i--) if (gone(hidden[i].b)) hidden.splice(i, 1); bumps.save(bumped); return n - bumped.length; };
  const loadBumps = () => { hidden.length = 0; if (ways) ways.reload(); bumped = bumps ? bumps.load().slice(-MAX_BUMPS) : []; for (const b of bumped) markBump(b, Infinity); };
  const guardRaw = guard;
  if (guardRaw) guard = () => {
    const g = guardRaw(); if (!g || !hidden.length) return g;
    const tt = now(); for (let i = hidden.length - 1; i >= 0; i--) if (hidden[i].until < tt) hidden.splice(i, 1);
    const P = curPose(), c = Math.cos(P.h), sn = Math.sin(P.h);
    return { ...g, pts: g.pts.concat(hidden.map(h => { const X = h.x - P.x, Y = h.y - P.y; return { x: X * c + Y * sn, y: -X * sn + Y * c, mark: true }; })) };
  };
  let moveLog = [], backoff = null, stalls = [];
  const through = createThrough({ now, gates });   // Follow: an opening with a wall on each side = line up with its middle first
  if (autoFollow && followRoll && !guard) throw new Error('hands-free rolling needs the wall stop (LiDAR)');
  const L = { ...LIMITS, ...limits };
  const mods = modules.map(m => ({ ...m, zero: (m.zeroPointsDeg || 0) * Math.PI / 180 }));
  const kin = S.createKinematics(mods.map(m => ({ x: m.x, y: m.y })));
  const maxSpeed = L.maxDrivePercent * S.WHEEL_FREE_SPEED;
  let driveStep = 0, handOff = null, handH = 0, handTurnAt = -1e9, holdH = null, steerErr = 0;   // hand-driving top speed; how far the held direction is off the front (rad)
  // The eased command (hand driving and tap-to-go): at most accelMS2 change a second, turning eased the same way. It is kept
  // as a direction across the ROOM, so it goes straight while the robot turns under it.
  let cartV = { x: 0, y: 0, w: 0 }, cartT = null, cartH = 0, rolling = { vx: 0, vy: 0, omega: 0 };   // rolling: measured by the wheels
  function ease(t, want, stopMove, stopTurn, brake = 1) {
    const dt = cartT === null ? 0.02 : Math.max(0, Math.min(0.1, t - cartT)), old = cartT === null || t - cartT > 0.3;
    if (old) cartV = { x: 0, y: 0, w: 0 };   // was doing something else: start from standing
    else { const d = pose.h - cartH, c = Math.cos(d), s = Math.sin(d); cartV = { x: cartV.x * c + cartV.y * s, y: -cartV.x * s + cartV.y * c, w: cartV.w }; }
    cartT = t; cartH = pose.h;
    // Slowing down starts from the speed the wheels really have. They may lag far behind (power cap, a slope, a weak battery): braking from
    // the speed it only wanted, nothing happened for half a second after letting go (2026-12-30: wanted 2.2 m/s, rolled 0.84).
    const v0 = Math.hypot(cartV.x, cartV.y), real = Math.hypot(rolling.vx, rolling.vy);
    if (Math.hypot(want.x, want.y) < v0 - 0.02 && real < v0) { cartV.x *= real / v0; cartV.y *= real / v0; }
    if (Math.abs(want.w) < Math.abs(cartV.w) - 0.02) cartV.w = Math.sign(cartV.w) * Math.min(Math.abs(cartV.w), Math.abs(rolling.omega));
    const dv = DRIVE_SPEED.accelMS2 * brake * dt, ex = want.x - cartV.x, ey = want.y - cartV.y, e = Math.hypot(ex, ey), kk = e > dv ? dv / e : 1;
    cartV = { x: cartV.x + ex * kk, y: cartV.y + ey * kk, w: cartV.w + Math.max(-dv * 3, Math.min(dv * 3, want.w - cartV.w)) };
    if (stopMove) cartV = { ...cartV, x: 0, y: 0 };   // a wall stop never eases
    if (stopTurn) cartV.w = 0;
    return cartV;
  }
  const maxOmega = maxSpeed / Math.max(0.05, ...mods.map(m => Math.hypot(m.x, m.y)));
  // Helper-side power cap, a little above the speed cap. It holds the wheels to ~0.8 m/s whatever the page's Drive speed says, so the page
  // must not promise more (2026-12-30: it said 4.46). --full-power lifts it for hand driving,
  // and so does the page's "100% speed" button: off again after STOP or a restart, and only while driving by hand.
  const maxDuty = L.fullPower ? 1 : Math.min(1, L.maxDrivePercent * 1.2);
  let full = false, capNow = maxDuty; const capSpeed = () => (full ? 1 : maxDuty) * S.WHEEL_FREE_SPEED;
  const setFull = on => { if (on === full || (on && pad.stopped)) return; full = on; driveStep = on ? DRIVE_SPEED.steps.length - 1 : 0;
    say(on ? `100% speed ON for driving by hand: up to ${driveTop().toFixed(2)} m/s. Needs a long clear way. STOP switches it off.` : '100% speed off: normal speed again.'); };
  // lifted only in hand driving; back down once it is slow (sooner would brake it with a jolt)
  const keepCap = () => { const want = full && MODES[mode] === 'Cart' ? 1 : maxDuty; if (want === capNow || (want < capNow && Math.hypot(rolling.vx, rolling.vy) > 0.5)) return;
    capNow = want; for (const m of mods) if (bus.setCap) bus.setCap(m.driveId, want); };
  const driveTop = () => Math.min(capSpeed(), DRIVE_SPEED.steps[driveStep]);
  for (const m of mods) {
    bus.configure(m.driveId, { kind: 'drive', currentLimitA: L.benchDriveCurrentA, idleMode: 'brake', maxDuty });
    bus.configure(m.turnId, { kind: 'turn', currentLimitA: L.turnCurrentA, idleMode: 'brake' });
  }

  let mode = 0, enabled = false, holdAngle = 0, lastPrint = -1e9, lastStaySay = -1e9, lastWarn = '', lastFollowSay = -1e9, lastOffSay = -1e9;
  let followAngles = null, lastGuardSay = -1e9;
  // The wall stop: scale a move, say why once a second when it holds back.
  let overriding = false;
  // Follow: which way to slide round something in the way (robot-frame angle), or null = the straight way is fine.
  // Clear = the frame can slide 0.65 m+ that way (guardScale k >= 0.5). Keeps the side it chose (no zig-zag) and goes
  // back to straight once the straight way has 0.85 m+ free.
  // Swapped sides twice in 8 s, or no clear way at all = boxed in: Follow then plans a route round it (wayRound below).
  let detourSide = 0, lastDetourSay = -1e9, swaps = [], boxed = false;
  function detour(t, b) {
    boxed = false; swaps = swaps.filter(s0 => s0 > t - 8);
    const g = guard ? guard() : null;
    if (!g || !(g.ageS <= GUARD.staleS) || (pad.connected && pad.button('lb'))) { detourSide = 0; return null; }
    const clear = (a, need) => guardScale(g.pts, Math.cos(a), Math.sin(a), 0, { pad: g.pad || 0 }).k >= need;
    if (clear(b, detourSide ? 0.8 : 0.5)) { if (detourSide) say('Follow: way is clear again.'); detourSide = 0; return null; }
    // first time: the side with the smallest swerve; after that keep to that side (any angle up to 90) and only
    // switch when it is blocked at every angle (else it dithers left/right in front of the thing)
    const order = [];
    // (0.35: a little tighter is still fine on the side it is on, before it gives that side up)
    if (detourSide) { for (const [sd, need] of [[detourSide, 0.5], [detourSide, 0.35], [-detourSide, 0.5]]) for (let off = 15; off <= 90; off += 15) order.push([off, sd, need]); }
    else for (let off = 15; off <= 90; off += 15) for (const sd of [1, -1]) order.push([off, sd, 0.5]);
    for (const [off, sd, need] of order) {
      const a = b + sd * off * Math.PI / 180;
      if (clear(a, need)) {
        if (detourSide && sd !== detourSide) { swaps.push(t); if (swaps.length >= 2) boxed = true; }
        if (sd !== detourSide || t - lastDetourSay > 3) { lastDetourSay = t; say(`Follow: something in the way, going round it (${sd > 0 ? 'left' : 'right'}).`); }
        detourSide = sd; return a;
      }
    }
    if (t - lastDetourSay > 2) { lastDetourSay = t; say('Follow: blocked, no way round: waiting.'); }
    detourSide = 0; boxed = true;
    return b;   // nothing clear: the wall stop holds it still
  }

  // Follow, boxed in (2026-12-30: something too low to see ahead, things on both sides: it slid left, right, left ... for 25 s). Plan a route to
  // the person on the map, round the walls, what the LiDARs see now and the spots it bumped into, and drive that until the way is straight
  // again. It goes on to where it last saw them for up to blindS without seeing them. No route = stand still and say so.
  let round = null, noWayUntil = -1e9;
  const ROUND = { planS: 1.5, blindS: 25, stuckS: 6, waitS: 4, seeM: 4 };
  function wayRound(t, f, want, g0) {   // -> { vx, vy, b } in the robot frame, or null = not (or no longer) going round
    const P = curPose(), c = Math.cos(P.h), s = Math.sin(P.h), room = q => ({ x: P.x + q.x * c - q.y * s, y: P.y + q.x * s + q.y * c });
    if (!planner) return null;
    if (!round) round = { goal: null, seenAt: t, planAt: -1e9, path: null, best: { x: P.x, y: P.y }, bestAt: t };
    if (f && f.target) { round.goal = room(f.target); round.seenAt = t; round.emptyAt = null; round.seenD = Math.hypot(f.target.x, f.target.y); }
    if (!round.goal || t - round.seenAt > ROUND.blindS || (!(f && f.target) && Math.hypot(P.x - round.goal.x, P.y - round.goal.y) < 1)) { round = null; return null; }
    if (Math.hypot(P.x - round.best.x, P.y - round.best.y) > 0.25 || want <= 0) { round.best = { x: P.x, y: P.y }; round.bestAt = t; }
    const giveUp = why => { round = null; noWayUntil = t + ROUND.waitS; say(`Follow: boxed in, ${why}. Walk to an open side, or drive it out by hand.`); return null; };
    if (t - round.bestAt > ROUND.stuckS) return giveUp('the way round is blocked');
    if (t - round.planAt > ROUND.planS) {
      const near = g0.pts.filter(q => Math.hypot(q.x, q.y) < ROUND.seeM).map(room).filter(q => Math.hypot(q.x - round.goal.x, q.y - round.goal.y) > 0.6);
      const first = !round.path, r = plan(round, { x: P.x, y: P.y }, { ...round.goal }, hidden.concat(near), true); if (r) round.planAt = t;
      if (!r) { if (first) return null; }   // still planning: a newer one = on along the old one
      else if (!r.ok) { if (first) return giveUp('no way round on the map'); }
      else {
        if (!first && r.path.length <= 2 && f && f.target) { round = null; swaps = []; say('Follow: round it, straight to you again.'); return null; }
        if (first) say('Follow: boxed in, taking the way round.');
        round.path = r.path;
      }
    }
    const aim = lookahead(round.path, P, 0.5) || round.goal, ax = aim.x - P.x, ay = aim.y - P.y, a0 = Math.atan2(-ax * s + ay * c, ax * c + ay * s);
    let a = a0, k = 0;
    for (const off of [0, 20, -20, 40, -40, 60, -60]) { const q = a0 + off * Math.PI / 180, kk = guardScale(g0.pts, Math.cos(q), Math.sin(q), 0, { pad: g0.pad || 0 }).k; if (kk > k + 0.15) { a = q; k = kk; } if (k >= 0.3) break; }
    const v = f && f.target ? 0.7 * want : Math.min(0.25, 0.7 * (followSpeed ? followSpeed.get() : 0.25));
    return { vx: v * Math.cos(a), vy: v * Math.sin(a), b: f && f.target ? Math.atan2(f.target.y, f.target.x) : a0 };
  }

  // Can't turn on the spot (something next to a corner)? The point in the way, or null.
  function turnBlocker(w) {
    const g = guard ? guard() : null;
    if (!g || !(g.ageS <= GUARD.staleS) || Math.abs(w) < 0.05) return null;
    const r = guardScale(g.pts, 0, 0, w, { pad: g.pad || 0 });
    return r.kw === 0 ? r.turnPt : null;
  }
  // Call with the robot-frame velocity about to be sent. Returns true when it took over (backing off) this step.
  const drag = createDragStop();
  function stallCheck(t, vx, vy) {
    const P = curPose();
    if (backoff) {
      if (t > backoff.until) { backoff = null; moveLog = []; return false; }
      let bx = 0.25 * Math.cos(backoff.dir), by = 0.25 * Math.sin(backoff.dir);
      // straight back the way it came: only what the LiDAR really sees can stop that (not the spot just marked)
      const gr = guardRaw ? guardRaw() : null;
      const k = gr && gr.ageS <= GUARD.staleS ? guardScale(gr.pts, bx, by, 0, { pad: gr.pad || 0 }).k : 0;
      bx *= k; by *= k;
      const cur = mods.map(angle);
      const states = kin.toModuleStates(bx, by, 0, { maxSpeed, currentAngles: cur.map(a => (Number.isFinite(a) ? a : 0)) });
      mods.forEach((m, i) => setState(m, states[i].speed, states[i].angle));
      return true;
    }
    if (moveLog.length && t - moveLog[moveLog.length - 1].t > 0.3) moveLog = [];   // it was off in between (the page dropped): not stuck
    const st = mods.map(m => bus.status(m.driveId) || {});
    moveLog.push({ t, x: P.x, y: P.y, h: P.h, v: Math.hypot(vx, vy), a: Math.atan2(vy, vx),
      amps: st.reduce((s, q) => s + Math.abs(q.currentA || 0), 0), rolled: st.reduce((s, q) => s + Math.abs(q.velocityRpm || 0), 0) / st.length * S.DRIVE_VELOCITY_FACTOR });
    while (moveLog.length && moveLog[0].t < t - STALL.windowS) moveLog.shift();
    if (moveLog.length < 5 || t - moveLog[0].t < STALL.windowS * 0.9) return false;
    const vMean = moveLog.reduce((a, e) => a + e.v, 0) / moveLog.length;
    if (vMean < STALL.minCmdMS || moveLog.some(e => e.v < STALL.minCmdMS * 0.5)) return false;
    // the same way the whole time (a new direction = the wheels are still swinging round, not stuck)
    const a0 = moveLog[0].a;
    if (moveLog.some(e => Math.abs(Math.atan2(Math.sin(e.a - a0), Math.cos(e.a - a0))) > 0.35)) return false;
    const moved = Math.hypot(P.x - moveLog[0].x, P.y - moveLog[0].y), expect = vMean * (t - moveLog[0].t);
    if (moved > STALL.movedFrac * expect) return false;
    // The wheels turn as fast as asked and without effort: it does move, only its place on the map hangs behind (31 Dec: a red mark where nothing was).
    const mean = k => moveLog.reduce((s, e) => s + e[k], 0) / moveLog.length;
    // No amps at all = the motors were off (the page dropped, 14:46): not pushing against anything either.
    if ((mean('rolled') > 0.7 * vMean && mean('amps') < STALL.freeA) || mean('amps') < 2) { moveLog = []; return false; }
    // stuck: mark a short wall just ahead in the direction it was pushing (room frame), back off the other way
    const a = moveLog[moveLog.length - 1].a, ga = P.h + a, ex = HALF + 0.12;
    const cx = P.x + ex * Math.cos(ga), cy = P.y + ex * Math.sin(ga);
    const b = { x: +cx.toFixed(2), y: +cy.toFixed(2), a: +ga.toFixed(3) || 0 }, keep = !!(bumps && bumps.keep(cx, cy));   // not on a gate ramp: a slip there must not shut the gate for good
    markBump(b, keep ? Infinity : t + STALL.rememberS);
    if (ways) ways.bad(cx, cy);
    if (keep) { bumped.push(b); if (bumped.length > MAX_BUMPS) { const old = bumped[0]; dropBumps(q => q === old); } else bumps.save(bumped); }
    while (hidden.length > 400) hidden.shift();
    stalls = stalls.filter(s0 => s0 > t - 30); stalls.push(t);
    say(`Something I can't see is in the way (${SIDE(Math.cos(a), Math.sin(a))}, low?): backing off and trying another way.${keep ? ' Marked red on the map.' : ''}`);
    backoff = { until: t + STALL.backS, dir: a + Math.PI };
    if (summon) summon.path = null;   // re-plan round it
    if (round) round.planAt = -1e9;
    moveLog = [];
    return true;
  }

  // Two LiDARs see all round, so it never has to turn to see where it goes: Follow and Summon SLIDE any way and keep facing the way they faced
  // (owner, 2026-12-30: a desk can't turn in a tight space). One LiDAR = it still turns to face the way it drives.
  let faceH = null, going = false, goSaid = -1e9;
  const slides = () => { const G = guard && guard(); return !!(G && G.allRound); };
  function keepFacing(speed) {   // a gentle turn back to that heading while moving (the wheels can't feel a slow turn)
    const h = curPose().h; let e = faceH === null ? 0 : S.wrapAngle(faceH - h);
    if (faceH === null || Math.abs(e) > 0.35) { faceH = h; e = 0; }   // moved by hand, or the map jumped
    const top = Math.min(0.3, 0.4 * speed); return Math.abs(e) < 0.02 ? 0 : Math.max(-top, Math.min(top, 2 * e));
  }

  // With room to turn: its FRONT goes first (owner, 2026-12-30, lead_side.js), while it drives on. No room = it slides as it stands.
  // Summon with LiDARs all round: front OR back first, whichever is nearer (31 Dec: a needless half turn on the spot before it set off). Follow: its front.
  const leadF = createLead(BENCH), leadS = createLead({ ...BENCH, sides: [0, Math.PI] }), leadNow = () => (summon && guard && (guard() || {}).allRound ? leadS : leadF);
  const lead = { step: (t, o) => leadNow().step(t, o), reset() { leadF.reset(); leadS.reset(); }, get turning() { return leadNow().turning; } };
  function leadFront(t, vx, vy, g, who) {   // -> turning speed, or null = just keep facing
    const h = curPose().h, was = lead.turning;
    if (t - handTurnAt < QE.keepS) { if (was) faceH = h; lead.reset(); return null; }
    const r = lead.step(t, { h, vx, vy, pts: g ? g.pts : null, who });
    if (r.w !== null || (was && r.goal === null)) faceH = h; else if (r.goal !== null) faceH = r.goal;
    return r.w;
  }

  // Too slow to roll (the wall stop left next to nothing): keep the wheels where they are instead of swinging them about (2026-12-30).
  const creeps = (vx, vy, w) => Math.hypot(vx, vy) < 0.03 && Math.abs(w) < 0.05;
  // Out of sight, but the spot where they were last seen is in plain view: they are not there. Driving on went past them (2026-12-30).
  function inPlainView(pts, q) {
    const d = Math.hypot(q.x, q.y); if (d > 3) return false;
    return !pts.some(p => { const along = (p.x * q.x + p.y * q.y) / d, off = Math.abs(p.x * q.y - p.y * q.x) / d; return along > 0.1 && along < d + 0.3 && off < 0.25; });
  }
  // Q / E while it follows: a tap turns it 15 deg, holding keeps turning. Short presses did nothing before: it changed to
  // Cart and back before the wheels had swung round, and forgot the person (2026-12-30). Returns true while it is turning.
  let qe = null;
  const QE = { stepRad: 15 * Math.PI / 180, leadRad: 0.15, maxRadS: 0.6, minRadS: 0.25, endRad: 0.03, giveUpS: 2.5, keepS: 20 };
  function qeTurn(t) {
    const rx = pad.keyboard ? -pad.axis('rx') : 0, dir = Math.abs(rx) > L.deadband ? Math.sign(rx) : 0, h = curPose().h;
    if (dir) {
      if (!qe || !qe.held || qe.dir !== dir) { qe = { dir, goal: h + dir * QE.stepRad, held: true, last: t }; say(`Turning ${dir > 0 ? 'left' : 'right'} (still following).`); }
      if (dir * S.wrapAngle(qe.goal - h) < QE.leadRad) qe.goal = h + dir * QE.leadRad;
      qe.last = t;
    } else if (qe) qe.held = false;
    if (!qe) return false;
    const e = S.wrapAngle(qe.goal - h), done = () => { qe = null; faceH = h; lead.reset(); };
    handTurnAt = t;
    if (!qe.held && (Math.abs(e) < QE.endRad || e * qe.dir < 0 || t - qe.last > QE.giveUpS)) { done(); return false; }
    let w = qe.held ? qe.dir * QE.maxRadS : Math.sign(e) * Math.max(QE.minRadS, Math.min(QE.maxRadS, 2.5 * Math.abs(e)));
    w *= guarded(t, 0, 0, w).kw;
    if (!w) { if (!qe.held) done(); mods.forEach(m => bus.setVelocity(m.driveId, 0)); return true; }
    const cur = mods.map(angle), states = kin.toModuleStates(0, 0, w, { maxSpeed, currentAngles: cur.map(a => (Number.isFinite(a) ? a : 0)) });
    mods.forEach((m, i) => setState(m, states[i].speed, states[i].angle));
    return true;
  }

  function blindRound(t, f) {   // the person is out of sight while it goes round: carry on, turning the way it drives
    const g0 = guard ? guard() : null; if (!g0 || !(g0.ageS <= GUARD.staleS)) return false;
    if (round.goal) {
      const P = curPose(), c = Math.cos(P.h), s = Math.sin(P.h), dx = round.goal.x - P.x, dy = round.goal.y - P.y;
      if (Math.hypot(dx, dy) > Math.max(2.5, round.seenD + 1)) { round = null; say('Follow: the way round leads away from you. Waiting here: walk past me.'); return false; }
      if (!inPlainView(g0.pts, { x: dx * c + dy * s, y: -dx * s + dy * c })) round.emptyAt = null;
      else if (!round.emptyAt) round.emptyAt = t;
      else if (t - round.emptyAt > 1) { round = null; say('Follow: you are not where I last saw you. Waiting here: walk past me.'); return false; }
    }
    const y = wayRound(t, f, 0.2, g0); if (!y) return false;
    driveThrough(t, { vx: y.vx, vy: y.vy, w: slides() ? null : Math.abs(y.b) < 0.1 ? 0 : 1.5 * y.b, phase: 'going round, you are out of sight' }, g0); return true;
  }

  // One step of going through an opening (robot/pi/opening.js). The wall stop has the last word, as everywhere.
  function driveThrough(t, o, g0) {
    if (!o) { for (const m of mods) bus.setVelocity(m.driveId, 0); return; }
    if (o.say) say(o.say);
    let w = o.w === null ? keepFacing(Math.hypot(o.vx, o.vy)) : Math.max(-1, Math.min(1, o.w)) * L.cartTurnScale * maxOmega;
    if (o.w !== null) faceH = null;   // a gate may square it up a little: that is the new heading
    if (guardScale(g0.pts, 0, 0, w, { pad: g0.pad || 0 }).kw === 0) w = 0;
    const g = guarded(t, o.vx, o.vy, w), vx = o.vx * g.k, vy = o.vy * g.k; w *= g.kw;
    if (t - lastFollowSay > 1) { lastFollowSay = t; say(`Follow: ${o.phase}.`); }
    if (stallCheck(t, vx, vy)) return;
    if (creeps(vx, vy, w)) { for (const m of mods) bus.setVelocity(m.driveId, 0); return; }
    const cur = mods.map(angle), states = kin.toModuleStates(vx, vy, w, { maxSpeed, currentAngles: cur.map(a => (Number.isFinite(a) ? a : 0)) });
    mods.forEach((m, i) => setState(m, states[i].speed, states[i].angle));
  }

  // Swerve doesn't need to turn to move: when turning is blocked, slide instead (2026-12-23 floor test: summon sat
  // 'can't turn' next to something at the back-left corner and gave up). Toward the goal if the LiDAR can see that
  // way (|b| <= 100 deg), else straight away from what blocks the turn, to make room to turn.
  let lastUnstickSay = -1e9;
  function slideInstead(t, b, want, allowToward) {
    const p = turnBlocker(Math.sign(b) || 1);
    if (!p) return null;
    let v;
    if (allowToward && Math.abs(b) <= 1.75 && want > 0) v = { vx: 0.6 * want * Math.cos(b), vy: 0.6 * want * Math.sin(b), why: 'sliding toward it instead' };
    else { const d = Math.hypot(p.x, p.y) || 1; v = { vx: -0.12 * p.x / d, vy: -0.12 * p.y / d, why: 'shuffling away to make room' }; }
    if (t - lastUnstickSay > 3) { lastUnstickSay = t; say(`Can't turn (something by the ${SIDE(p.x, p.y)} corner): ${v.why}.`); }
    return v;
  }

  /** Metres still to go along a route, from the point on it nearest to p. */
  function pathLeft(path, p) {
    let best = Infinity, left = 0, out = 0;
    for (let k = path.length - 1; k > 0; k--) { const a = path[k - 1], b = path[k], L = Math.hypot(b.x - a.x, b.y - a.y) || 1e-9, u = Math.max(0, Math.min(1, ((p.x - a.x) * (b.x - a.x) + (p.y - a.y) * (b.y - a.y)) / L / L));
      const d = Math.hypot(a.x + u * (b.x - a.x) - p.x, a.y + u * (b.y - a.y) - p.y); if (d < best) { best = d; out = left + (1 - u) * L; } left += L; }
    return out;
  }

  // Summon (tap on the map): slide straight toward the spot and turn to face it on the way (swerve), go round things in the
  // way, stop there. Only the way the LiDAR can't see (behind, with one) is turned to first.
  // Then follow whoever is standing at the spot (the person who tapped). Gives up if blocked for SUMMON.giveUpS.
  function parkOn(t) {
    const P = curPose(), K = summon.park, G = K.at, c = Math.cos(P.h), sn = Math.sin(P.h), dx = G.x - P.x, dy = G.y - P.y, d = Math.hypot(dx, dy), e = Number.isFinite(G.h) ? S.wrapAngle(G.h - P.h) : 0;
    const end = why => { for (const m of mods) bus.setVelocity(m.driveId, 0); cartT = null; const off = Math.round(d * 100), deg = Math.round(Math.abs(e) * 180 / Math.PI), text = `Parked at "${summon.place}"${why ? `: ${why}, ${off} cm${deg > 3 ? ` and ${deg} degrees` : ''} off` : ''}. Press Resume to move it again.`;
      parked = summon.place; summon = null; say(text); if (pad.stop) pad.stop(text); };
    if (d < PARK.nearM && Math.abs(e) < PARK.nearRad) { for (const m of mods) bus.setVelocity(m.driveId, 0); if (K.there === null) K.there = t; if (t - K.there >= PARK.restS) end(''); return; }
    K.there = null;
    const left = d + 0.3 * Math.abs(e); if (left < K.best - 0.015) { K.best = left; K.bestAt = t; }
    if (t - K.bestAt > PARK.stuckS || t - K.since > PARK.maxS) return end("I can't get nearer");
    const v = d < PARK.nearM / 2 ? 0 : Math.max(PARK.minMS, Math.min(PARK.topMS, 0.8 * d)); let w = Math.abs(e) < PARK.nearRad / 2 ? 0 : Math.sign(e) * Math.max(0.12, Math.min(0.4, 1.2 * Math.abs(e)));
    let vx = v * (dx * c + dy * sn) / (d || 1), vy = v * (-dx * sn + dy * c) / (d || 1);
    const g = guarded(t, vx, vy, w, undefined, 0, PARK.by); ({ x: vx, y: vy, w } = ease(t, { x: vx * g.k, y: vy * g.k, w: w * g.kw }, g.k === 0, g.kw === 0));
    if (stallCheck(t, vx, vy)) { backoff = null; return end('something I can\'t see is in the way'); }
    const cur = mods.map(angle), st = kin.toModuleStates(vx, vy, w, { maxSpeed, currentAngles: cur.map(a => (Number.isFinite(a) ? a : 0)) });
    mods.forEach((m, i) => setState(m, st[i].speed, st[i].angle));
  }
  function driveSummon(t, f) {
    if (summon.park) return parkOn(t);
    const P = curPose(), c = Math.cos(P.h), sn = Math.sin(P.h), dx = summon.x - P.x, dy = summon.y - P.y;
    const rx = dx * c + dy * sn, ry = -dx * sn + dy * c, dist = Math.hypot(rx, ry);
    const stopAll = () => { for (const m of mods) bus.setVelocity(m.driveId, 0); };
    // with the office map: follow a route round walls and desks (re-planned every 2 s), aiming 0.8 m along it
    let aim = { x: summon.x, y: summon.y };
    if (summon.map && planner && dist >= SUMMON.arriveM) {
      if (!summon.path || t - summon.planAt > 2) {
        // getting nowhere on the map's route: something stands in it that the map doesn't have (31 Dec: half a gate). Plan round what the LiDARs see now
        // (what stands ON a gate ramp counts always: it then takes the free part of the gate)
        const G0 = guard ? guard() : null, near = G0 && G0.ageS <= GUARD.staleS ? G0.pts.filter(q => Math.hypot(q.x, q.y) < ROUND.seeM && Math.max(Math.abs(q.x), Math.abs(q.y)) > HALF + 0.07).map(q => ({ x: P.x + q.x * c - q.y * sn, y: P.y + q.x * sn + q.y * c, seen: true })).filter(q => summon.live || (ways && ways.slow && ways.slow(q.x, q.y))) : [];
        const r = plan(summon, { x: P.x, y: P.y }, { x: summon.x, y: summon.y }, hidden.concat(near, summon.kept || []), false);
        if (r) summon.planAt = t;
        // Another way, much longer: something it sees shuts the first one. Remember what it saw, or it turns back as soon as that is out of sight
        // and swings to and fro between two gates (31 Dec). Changing its mind a third time = it doesn't know: stop and say so.
        if (r && r.ok && summon.path) {
          const left = pathLeft(summon.path, P), now2 = pathLeft(r.path, P);
          if (now2 > left + 3) { summon.kept = near; summon.swaps = (summon.swaps || 0) + 1; say(`Summon: that way looks shut, going another way (${now2.toFixed(0)} m).`); }
          if (summon.swaps > 2) { stopAll(); cartT = null; say('Summon: I keep changing my mind about the way, giving up. Look if a gate is half shut, or drive it past by hand.'); summon = null; return; }
        }
        if (!r) { if (!summon.path) { stopAll(); return; } }   // the first route: stand until it is there. A newer one: on along the old one
        else if (!r.ok) {
          if (!summon.path) { stopAll(); say(`Summon: can't find a way there (${r.note}).${bumped.length ? ' If a red bump mark is in the way and the thing is gone, tap the mark on the map.' : ''}`); summon = null; return; }
        } else {
          if (r.note && !summon.path) say('Summon: ' + r.note + '.');
          if (r.near) { const e = r.path[r.path.length - 1]; summon.x = e.x; summon.y = e.y; }   // that is where it ends: aiming on at a spot it can't reach, it never arrived
          summon.path = r.path;
        }
      }
      aim = lookahead(summon.path, P, ways && ways.slow && ways.slow(P.x, P.y) ? 0.35 : 0.8) || aim;   // at a gate: no cutting corners
    }
    const ax = aim.x - P.x, ay = aim.y - P.y, b = Math.atan2(-ax * sn + ay * c, ax * c + ay * sn);
    if (dist < SUMMON.arriveM && summon.place) {   // near enough to the saved spot: onto it. The route ended beside it (can't be reached) = park there
      const far = Math.hypot(summon.goal.x - P.x, summon.goal.y - P.y); if (far > 1) say(`Summon: can't get onto "${summon.place}", ${far.toFixed(1)} m short.`);
      summon.park = { at: far > 1 ? { x: summon.x, y: summon.y, h: summon.goal.h } : summon.goal, since: t, best: Infinity, bestAt: t, there: null }; faceH = null; lead.reset(); return parkOn(t);
    }
    if (dist < SUMMON.arriveM) {
      stopAll();
      let near = null;
      if (f && Array.isArray(f.people)) for (const p of f.people) {
        const d = Math.hypot(p.x - rx, p.y - ry);
        if (d < SUMMON.pickM && Math.hypot(p.x, p.y) > 0.55 && (!near || d < near.d)) near = { id: p.id, d };
      }
      if (near && followPick) { followPick(near.id); say(`Summon: here. Following #${near.id} (the person at the spot).`); }
      else say('Summon: here. Nobody at the spot: looking for someone to follow.');
      summon = null; return;
    }
    // at a gate the route goes through the part that is free now: keep to it, no swerving (it slid left, right, left there on 31 Dec), no turning
    const gate = !!(summon.path && ways && ways.slow && ways.slow(P.x, P.y) && guard && (guard() || {}).allRound);
    const set = Math.min(gate ? GATE.topMS : 9, followSpeed ? followSpeed.get() : 0.25);
    // driven here several times with nothing in the way: faster (robot/pi/clear_ways.js), as long as the next 1.5 m are all like that. Never on a ramp
    const next = ways && summon.map && summon.path ? aheadOf(summon.path, P, 1.5) : null, top = next && !next.some(q => ways.slow && ways.slow(q.x, q.y)) ? ways.speed(set, next) : set;
    if (top > set && !summon.fast) { summon.fast = true; say(`Summon: clear way (${ways.runs(next)} clean trips), going faster (${top.toFixed(2)} m/s).`); }
    const want = Math.max(0.08, Math.min(top, 0.5 * (dist - SUMMON.arriveM + 0.1)));
    let w = Math.abs(b) < 0.05 ? 0 : Math.max(-1, Math.min(1, 1.5 * b)) * L.cartTurnScale * maxOmega;
    const G = guard && guard(), sees = a => (G && G.allRound) || Math.abs(Math.atan2(Math.sin(a), Math.cos(a))) <= SUMMON.seesRad;
    // straight for the line would touch a corner of what stands there: first beside it (the nearest way that is open), then through
    const beside = () => { const g0 = guard(); let a = b, k = 0; for (const off of [0, 20, -20, 40, -40, 60, -60, 80, -80]) { const q = b + off * Math.PI / 180, kk = guardScale(g0.pts, Math.cos(q), Math.sin(q), 0, { pad: g0.pad || 0, stopM: GATE.stopM, slowM: GATE.slowM, sideM: GATE.sideM }).k; if (kk > k + 0.15) { a = q; k = kk; } if (k >= 0.3) break; } return a; };
    const d = gate ? null : detour(t, b), a = gate ? beside() : d === null ? b : d, v = !sees(a) ? 0 : d === null ? want : 0.7 * want;
    // Square to the gate before it goes in (31 Dec: 22 deg askew it was 17 cm wider and its corner stuck half way through a 1.05 m gate). The gates
    // on the map run along x or y, and the frame is square: the nearest quarter turn. No room to turn = on as it is.
    let square = null, hold = 1;
    if (summon.path && ways && ways.slow && G && G.allRound && (gate || aheadOf(summon.path, P, 1.2).some(q => ways.slow(q.x, q.y)))) {
      const e = S.wrapAngle(Math.round(P.h / (Math.PI / 2)) * Math.PI / 2 - P.h);
      square = Math.abs(e) < 0.04 ? 0 : Math.sign(e) * Math.max(0.15, Math.min(0.5, 1.5 * Math.abs(e)));
      if (guardScale(G.pts, 0, 0, square, { pad: G.pad || 0 }).kw === 0) square = 0;
      else if (gate && Math.abs(e) > 0.1) hold = 0.1;   // at the gate: first straight, then on
    }
    let vx = hold * v * Math.cos(a), vy = hold * v * Math.sin(a);
    if (v < 1e-6) { const u = slideInstead(t, b, want, true); if (u) { vx = u.vx; vy = u.vy; w = 0; } }
    if (slides()) { const q = gate || d !== null || dist < 1 ? null : leadFront(t, vx, vy, G, null); w = q === null ? keepFacing(Math.hypot(vx, vy)) : q; }
    if (square !== null) { w = square; faceH = null; lead.reset(); }
    // going round something the route didn't know, or swinging wide: never into an area it must stay out of
    const sp = Math.hypot(vx, vy); let no = null;
    if (stayOut && sp > 1e-6 && !stayOut(P.x, P.y)) no = stayOut(P.x + 0.35 * (vx * c - vy * sn) / sp, P.y + 0.35 * (vx * sn + vy * c) / sp);
    if (no) { vx = vy = 0; if (t - lastStaySay > 2) { lastStaySay = t; say(`Summon: not that way, stay-out area (${no}).`); } if (t - summon.planAt > 0.5) summon.planAt = -1e9; }
    // rocking to and fro counts as getting nowhere (31 Dec: over a minute in front of a gate). First another route, then it stops and says so
    const A = summon.at0; if (!A || Math.hypot(P.x - A.x, P.y - A.y) > SUMMON.nowhereM) summon.at0 = { x: P.x, y: P.y, t };
    else if (t - A.t > SUMMON.nowhereS) { stopAll(); cartT = null; say(`Summon: getting nowhere here for ${SUMMON.nowhereS} s, giving up. Look what stands in the way ahead (a gate half shut?), or drive it past by hand.`); summon = null; return; }
    else if (!summon.live && (boxed || t - A.t > SUMMON.liveS) && summon.map && planner) { summon.live = true; summon.got = null; summon.planAt = -1e9; say('Summon: the way on the map is blocked here, looking for a way round what I see.'); }
    const g = guarded(t, vx, vy, w, undefined, 0, gate ? GATE : GUARD);
    if (ways && summon.map && d === null && g.k >= 1 && !no && Math.hypot(rolling.vx, rolling.vy) > 0.1) ways.pass(P.x, P.y, summon.since);
    ({ x: vx, y: vy, w } = ease(t, { x: vx * g.k, y: vy * g.k, w: w * g.kw }, g.k === 0 || !!no, g.kw === 0));
    const moving = Math.hypot(vx, vy) > 0.02 || (Math.abs(w) > 0.05 && !no);
    if (moving) summon.blockedSince = null;
    else if (summon.blockedSince === null) summon.blockedSince = t;
    else if (t - summon.blockedSince > SUMMON.giveUpS) { stopAll(); say(`Summon: blocked for ${SUMMON.giveUpS} s, giving up.`); summon = null; return; }
    if (t - lastFollowSay > 1) { lastFollowSay = t; say(`Summon: ${dist.toFixed(1)} m to go.`); }
    if (stallCheck(t, vx, vy)) {
      if (stalls.length >= 4) { stopAll(); backoff = null; say("Summon: kept bumping into things I can't see: giving up. Clear the way or drive it by hand."); summon = null; }
      else summon.blockedSince = null;
      return;
    }
    const cur = mods.map(angle);
    const states = kin.toModuleStates(vx, vy, w, { maxSpeed, currentAngles: cur.map(a => (Number.isFinite(a) ? a : 0)) });
    mods.forEach((m, i) => setState(m, states[i].speed, states[i].angle));
  }

  function guarded(t, vx, vy, w, top = maxSpeed, vNow = 0, by = GUARD) {
    if (!guard) return { k: 1, kw: 1 };
    const ov = pad.connected && pad.button('lb');
    if (ov !== overriding) { overriding = ov; say(ov ? 'WALL STOP OVERRIDDEN (LB held): half speed, nothing stops you.' : 'Wall stop back on.'); }
    if (ov) { const k = 0.5 * maxSpeed / top; return { k, kw: k }; }   // half the normal speed, however fast Drive speed is
    const g = guard();
    if (!g || !(g.ageS <= GUARD.staleS)) {
      if (t - lastGuardSay > 1) { lastGuardSay = t; say(g && g.silent ? `Wall stop: no data from the ${g.silent} LiDAR, not moving.` : 'Wall stop: no LiDAR data, not moving.'); }
      return { k: 0, kw: 0 };
    }
    // faster = start braking further ahead (the same 0.3 m / 1 m at the normal 0.67 m/s)
    // braking distance for how fast it is going NOW (it eases, so it can't be faster than that soon)
    const v = Math.min(Math.hypot(vx, vy) * top, vNow + DRIVE_SPEED.accelMS2 * DRIVE_SPEED.lagS), extra = v > maxSpeed ? (v * v - maxSpeed * maxSpeed) / (2 * DRIVE_SPEED.accelMS2) + (v - maxSpeed) * DRIVE_SPEED.lagS : 0;
    const r = guardScale(g.pts, vx, vy, w, { pad: g.pad || 0, stopM: by.stopM + extra, slowM: by.slowM + 2 * extra, sideM: by.sideM });
    if (r.close && by === GUARD && r.k > GUARD.closeK) r.k = GUARD.closeK;   // something right beside the frame: slowly past it
    if ((r.k < 1 && Math.hypot(vx, vy) > 1e-6) || (r.kw === 0 && Math.abs(w) > 1e-6)) {
      if (t - lastGuardSay > 1) {
        lastGuardSay = t;
        say(r.kw === 0 && Math.abs(w) > 1e-6 && (r.k >= 1 || Math.hypot(vx, vy) < 1e-6) ? `Wall stop: can't turn, something too close (${r.turnWhere}).`
          : r.gap === null || (r.close && r.k === GUARD.closeK) ? `Wall stop: something right beside me (${SIDE(r.close.x, r.close.y)}), slowly past it.`
          : `Wall stop: something ${r.gap.toFixed(2)} m in the way (${r.where})${r.k === 0 ? ', stopped' : ', slowing'}.`);
      }
    }
    return r;
  }
  if (autoFollow) mode = MODES.indexOf('Follow');
  let lastPageOk = null, keySaved = null;
  // 'Come to me': the spot 1.2 m short of the tracker or phone, robot frame
  function nearTag() { const w = uwb ? uwb.where() : null; if (!w) return null; const k = Math.max(0, w.dist - 1.2) / Math.max(w.dist, 0.01); return { x: w.x * k, y: w.y * k }; }
  let summon = null;   // tap-to-go: { x, y } in the pose frame (office map with --map, else odometry)
  const curPose = () => (poseSource && poseSource()) || pose;
  // Wheel odometry (room frame, starts at 0,0 facing +x): Follow tracks people in the room, not relative to the robot.
  const pose = { x: 0, y: 0, h: 0 }; let poseT = null;
  function odometry(t) {
    const dt = poseT === null ? 0 : Math.min(0.1, t - poseT); poseT = t;
    if (!(dt > 0)) return;
    const st = mods.map(m => { const d = bus.status(m.driveId), a = angle(m);
      return { speed: d && d.ageMs < STALE_MS && Number.isFinite(d.velocityRpm) ? d.velocityRpm * S.DRIVE_VELOCITY_FACTOR : 0, angle: Number.isFinite(a) ? a : 0 }; });
    const cs = kin.toChassisSpeeds(st);
    if (![cs.vx, cs.vy, cs.omega].every(Number.isFinite)) return;
    rolling = cs;
    const c = Math.cos(pose.h), sn = Math.sin(pose.h);
    pose.x += (cs.vx * c - cs.vy * sn) * dt; pose.y += (cs.vx * sn + cs.vy * c) * dt; pose.h += cs.omega * dt;
  }
  let tests = null;

  const recent = [];
  const say = msg => { print(msg); if (!msg.startsWith('Angles:')) { recent.push(msg); if (recent.length > 4) recent.shift(); } };
  const raw = m => { const s = bus.status(m.turnId); return s && s.ageMs < STALE_MS && Number.isFinite(s.absRot) ? s.absRot * TAU : NaN; };
  const angle = m => { const r = raw(m); return Number.isFinite(r) ? S.wrapAngle(r + m.zero) : NaN; };
  const drivePos = m => { const s = bus.status(m.driveId); return s && s.ageMs < STALE_MS ? s.positionRot : NaN; };
  const encRot = (m, robotAngle) => ((S.wrapAngle(robotAngle - m.zero) / TAU) % 1 + 1) % 1;
  const deg = r => Number.isFinite(r) ? `${Math.round(((r * 180 / Math.PI) % 360 + 360) % 360)}`.padStart(3) : ' --';

  function steer(m, robotAngle) { bus.setPosition(m.turnId, encRot(m, robotAngle)); }

  // Point one module and drive it, flipping instead of turning > 90 deg and slowing while it is still turning.
  const steerTo = new Map();   // module -> the angle it was last sent to
  function setState(m, speedMps, robotAngle) {
    const cur = angle(m);
    if (!Number.isFinite(cur)) { bus.setVelocity(m.driveId, 0); return 0; }   // no encoder reading: don't guess
    let o = S.optimize({ speed: speedMps, angle: robotAngle }, cur);
    // Nearly a right angle away both ways are as short: stay with the way it is already swinging. Changing its mind halfway,
    // each wheel at its own moment, had the wheels rocking to and fro and rubbing after quick key changes (2026-12-30).
    const last = steerTo.get(m), off = Math.abs(S.wrapAngle(o.angle - cur));
    if (last !== undefined && off > 60 * Math.PI / 180 && Math.abs(S.wrapAngle(o.angle - last)) > Math.PI / 2) o = { speed: -o.speed, angle: S.wrapAngle(o.angle + Math.PI) };
    steerTo.set(m, o.angle);
    steer(m, o.angle);
    bus.setVelocity(m.driveId, S.cosineScale(o.speed, o.angle - cur) / S.DRIVE_VELOCITY_FACTOR);
    return Math.abs(speedMps) > 1e-3 ? Math.abs(S.wrapAngle(o.angle - cur)) : 0;   // how far it still has to swing
  }

  function missing() {
    const out = [];
    for (const m of mods) {
      const d = bus.status(m.driveId), t = bus.status(m.turnId);
      if (!d || d.ageMs > STALE_MS) out.push(`${m.name} drive (CAN ${m.driveId})`);
      if (!t || t.ageMs > STALE_MS) out.push(`${m.name} turn (CAN ${m.turnId})`);
      else if (!Number.isFinite(t.absRot)) out.push(`${m.name} encoder`);
    }
    return out;
  }

  // ---- Self test, one state machine per module (mirrors firmware/module-test) ----
  const TARGETS = [0, 90, 180, 270, 0];
  const SCRIPT = [[L.scriptDrivePercent, 2], [0, 1], [-L.scriptDrivePercent, 2], [0, 1]];
  function startTests(t) {
    tests = mods.map(m => {
      const a = angle(m);
      if (!Number.isFinite(a)) { say(`[${m.name}] FAIL: no steering encoder reading (unplugged, or SPARK ${m.turnId} not answering)`); return { m, step: 'failed' }; }
      return { m, step: 'direction', t0: t, start: raw(m), index: 0, inTol: -1, startPos: drivePos(m) };
    });
  }
  function runTest(x, t) {
    const { m } = x, dt = t - x.t0;
    const fail = why => { x.step = 'failed'; bus.setVelocity(m.driveId, 0); say(`[${m.name}] FAIL: ${why}`); };
    const next = step => { x.step = step; x.t0 = t; };
    switch (x.step) {
      case 'direction': {
        bus.setDuty(m.turnId, 0.1);
        if (dt > 0.6) {
          const moved = S.wrapAngle(raw(m) - x.start) * 180 / Math.PI;
          say(`[${m.name}] direction check: +0.1 output moved ${moved.toFixed(1)} deg`);
          if (moved > 3) next('pause');
          else if (moved < -3) fail('encoder counts backwards: the absolute encoder must be inverted');
          else fail('angle did not change: encoder unplugged, turn motor not moving, or drive/turn CAN IDs swapped');
        }
        break;
      }
      case 'pause':
        bus.setDuty(m.turnId, 0);
        if (dt > 0.5) { next('steer'); x.index = 0; x.inTol = -1; }
        break;
      case 'steer': {
        const target = TARGETS[x.index] * Math.PI / 180;
        steer(m, target); bus.setVelocity(m.driveId, 0);
        const err = Math.abs(S.wrapAngle(target - angle(m))) * 180 / Math.PI;
        if (err < L.steerToleranceDeg) {
          if (x.inTol < 0) x.inTol = t;
          if (t - x.inTol > 0.3) {
            say(`[${m.name}] steer ${String(TARGETS[x.index]).padStart(3)} deg OK (${dt.toFixed(1)} s, error ${err.toFixed(1)} deg)`);
            x.index++; x.inTol = -1; x.t0 = t;
            if (x.index === TARGETS.length) { next('drive'); x.index = 0; x.startPos = drivePos(m); }
          }
        } else {
          x.inTol = -1;
          if (dt > L.steerTimeoutS) fail(`steer to ${TARGETS[x.index]} deg timed out, still ${Number.isFinite(err) ? err.toFixed(1) : '?'} deg off`);
        }
        break;
      }
      case 'drive': {
        const [pct, secs] = SCRIPT[x.index];
        steer(m, 0);
        bus.setVelocity(m.driveId, pct * S.WHEEL_FREE_SPEED / S.DRIVE_VELOCITY_FACTOR);
        if (dt > secs) {
          const moved = drivePos(m) - x.startPos;
          if (pct !== 0) {
            say(`[${m.name}] drive ${pct > 0 ? '+' : ''}${Math.round(pct * 100)}%: motor turned ${Number.isFinite(moved) ? moved.toFixed(1) : '?'} rotations`);
            if (!(Math.abs(moved) > 2) || Math.sign(moved) !== Math.sign(pct)) { fail('drive encoder did not move the right way: motor not spinning, wrong CAN ID, or wired backwards'); return; }
          }
          x.startPos = drivePos(m); x.index++; x.t0 = t;
          if (x.index === SCRIPT.length) { x.step = 'pass'; bus.setVelocity(m.driveId, 0); say(`[${m.name}] PASS`); }
        }
        break;
      }
      default:   // pass / failed: hold still
        bus.setVelocity(m.driveId, 0); bus.setDuty(m.turnId, 0);
    }
  }

  function printReadout(t) {
    if (t - lastPrint < 1) return;
    lastPrint = t;
    say('Angles:' + mods.map(m => `  ${m.name} robot ${deg(angle(m))} (raw ${deg(raw(m))})`).join(''));
  }

  return {
    step() {
      if (bumped.length) { const P = curPose(); if (dropBumps(b => Math.hypot(b.x - P.x, b.y - P.y) < 0.2)) say('Drove over a marked bump: it is gone, mark removed.'); }
      const t = now();
      odometry(t);
      // Arrow keys on the laptop page = drive in Cart for as long as they're held, from any mode (hands-free too),
      // then back to the mode it was in.
      const kb = !!(pad.keyboard);
      // Q / E alone during Follow = turn it there (qeTurn), without leaving Follow or forgetting who it follows.
      const qeOnly = kb && enabled && MODES[mode] === 'Follow' && !!followRoll && !summon && Math.hypot(pad.axis('lx'), pad.axis('ly')) < L.deadband;
      if (kb && keySaved === null && !qeOnly) { qe = null; keySaved = mode; mode = MODES.indexOf('Cart'); say('Arrow keys: driving (Cart). Let go to stop.'); }
      else if (!kb && keySaved !== null) {
        mode = keySaved; keySaved = null; say(`Arrow keys let go: back to ${MODES[mode]}.`);
        if (MODES[mode] === 'Follow' && followReset) { followReset(); followAngles = null; }
      }
      // Mode changes only while not enabled, like the roboRIO version.
      const rb = pad.connected && pad.button('rb');
      let gt = pad.takeGoto ? pad.takeGoto() : null;   // tap on the map: summon to that spot
      const uw = uwb && pad.takeUwb ? pad.takeUwb() : null;
      if (uw && uwb.choose(uw)) { if (followReset) followReset(); followAngles = null; if (summon) { summon = null; say('Summon cancelled.'); } say(uw === 'off' ? 'Follow: anyone (UWB off).' : `Follow: only whoever carries the ${uw}.`); }
      const come = !!(gt && gt.tag);
      if (come) { gt = nearTag(); if (!gt) say('Come to me: the tracker or phone is not heard.'); }
      if (gt) {
        if (followRoll && autoFollow && MODES[mode] !== 'Follow' && !enabled && !kb && !pad.stopped) { mode = MODES.indexOf('Follow'); say('Summon: changed to Follow mode.'); }   // 30 Dec: five taps in Joystick mode did nothing
        if (pad.stopped) say('Summon: I am stopped. Press Resume, then tap again.');
        else if (MODES[mode] !== 'Follow' || !followRoll) say('Summon works in Follow mode with rolling on.');
        else if (!guard) say('Summon needs the LiDAR (wall stop).');
        else if (gt.frame === 'map') {
          // a tap on the OFFICE map: map frame, as far as the map goes; a route round walls and desks
          if (!planner) say('Summon on the office map needs --map.');
          else {
            const P = curPose();
            summon = { x: gt.x, y: gt.y, since: t, blockedSince: null, map: true, path: null, planAt: -1e9, ...(gt.place ? { place: gt.place, goal: { x: gt.x, y: gt.y, h: gt.h } } : {}) };
            say(`Summon: going to ${gt.place ? '"' + gt.place + '"' : 'the spot on the office map'}, ${Math.hypot(gt.x - P.x, gt.y - P.y).toFixed(1)} m away. STOP or Find me again cancels.`);
          }
        } else {
          const d = Math.hypot(gt.x, gt.y);
          const maxM = planner ? SUMMON.maxMapM : SUMMON.maxM;
          const k = d > maxM ? maxM / d : 1, x = gt.x * k, y = gt.y * k;   // robot frame at the tap
          const P = curPose(), c = Math.cos(P.h), sn = Math.sin(P.h);
          summon = { x: P.x + x * c - y * sn, y: P.y + x * sn + y * c, since: t, blockedSince: null, map: !!planner, path: null, planAt: -1e9 };
          say(`Summon: going to the spot ${Math.hypot(x, y).toFixed(1)} m away${k < 1 ? ` (${maxM} m at most)` : ''}. STOP or Find me again cancels.`);
        }
      }
      if (come && gt && summon) summon.tagAt = t;
      if (summon && summon.tagAt !== undefined && t - summon.tagAt > 1.5) {   // they walk on: aim at where they are now
        summon.tagAt = t; const g = nearTag();
        if (g) { const P = curPose(), c = Math.cos(P.h), sn = Math.sin(P.h), x = P.x + g.x * c - g.y * sn, y = P.y + g.x * sn + g.y * c;
          if (Math.hypot(x - summon.x, y - summon.y) > 0.8) Object.assign(summon, { x, y, path: null, planAt: -1e9 }); }
      }
      if (summon && (MODES[mode] !== 'Follow' || pad.stopped)) { summon = null; say('Summon cancelled.'); }
      const fs = pad.takeFull ? pad.takeFull() : null; if (fs !== null) setFull(fs); if (full && pad.stopped) setFull(false);
      keepCap();
      const dd = pad.takeDriveStep ? pad.takeDriveStep() : 0;   // Drive slower / faster on the page (hand driving)
      if (dd) {
        const most = DRIVE_SPEED.steps.findIndex(v => v >= capSpeed() - 1e-6);
        driveStep = Math.max(0, Math.min(most < 0 ? DRIVE_SPEED.steps.length - 1 : most, driveStep + dd));
        say(`Drive speed ${driveTop().toFixed(2)} m/s${DRIVE_SPEED.steps[driveStep] > capSpeed() ? ' (the most it can do on low power: "100% speed" on the page lifts that)' : driveStep === DRIVE_SPEED.steps.length - 1 ? ' (FULL speed: the wall stop brakes from far away; mind people)' : driveStep === 0 ? ' (normal)' : ''}.`);
      }
      const sd = pad.takeSpeedStep ? pad.takeSpeedStep() : 0;   // Slower / Faster on the page: 0.05 m/s a press
      if (sd && followSpeed) {
        const v = Math.round(Math.max(FOLLOW_SPEED.min, Math.min(FOLLOW_SPEED.max, followSpeed.get() + sd * FOLLOW_SPEED.step)) * 100) / 100;
        followSpeed.set(v); say(`Follow speed ${v.toFixed(2)} m/s${v >= FOLLOW_SPEED.max ? ' (the most for now)' : ''}.`);
      }
      const ks = pad.takeModeStep ? pad.takeModeStep() : 0;   // Tab / Shift+Tab on the laptop page
      const nextP = pad.pressed('start') || ks > 0, prevP = pad.pressed('back') || ks < 0;
      if ((nextP || prevP) && kb) { /* ignore while arrow-key driving */ }
      else if ((nextP || prevP) && !rb) {
        mode = (mode + (nextP ? 1 : MODES.length - 1)) % MODES.length;
        say(`Mode ${mode + 1}/${MODES.length}: ${MODES[mode]}. ${autoFollow && MODES[mode] === 'Follow' ? 'Runs by itself (hands-free).' : 'Hold RB to run it.'} (Start or Tab = next, Back or Shift+Tab = previous)`);
      } else if ((nextP || prevP) && rb) say('Let go of RB first to change the mode.');

      if (parked && !pad.stopped) parked = null;
      const pageOk = !needPage || pad.pageAlive;
      // gone for long: it must not set off by itself when the phone turns up again (31 Dec: 5 minutes without WiFi)
      if (!pad.driverGone || pad.stopped) goneSince = null; else if (goneSince === null) goneSince = t; else if (t - goneSince > 20 && needPage) { goneSince = null; pad.stop('No phone or laptop for 20 s: STOPPED. Press Resume to go on.'); say('No phone or laptop for 20 s: STOPPED. Press Resume to go on.'); }
      if (needPage && pageOk !== lastPageOk) { lastPageOk = pageOk; say(pageOk ? 'Laptop page connected: hands-free Follow running.' : pad.driverGone ? 'The phone or laptop that pressed Resume lost the connection: stopped. It goes on when that is back, or press Resume here.' : 'Laptop page NOT connected: stopped (open http://localhost:8792 to run).'); }
      // Hands-free = Follow runs by itself; every other mode still needs RB (or arrow keys).
      const want = (rb || (autoFollow && pageOk && MODES[mode] === 'Follow')) && !pad.stopped && MODES[mode] !== 'Readout' && bus.alive !== false;
      if (want && !enabled) {
        const miss = missing();
        if (miss.length && MODES[mode] !== 'Self test') {
          const w = `Not enabling: no reading from ${miss.join(', ')}. Check CAN wiring and IDs (Readout shows what answers).`;
          if (w !== lastWarn) { say(w); lastWarn = w; }
          return { enabled: false, mode: MODES[mode] };
        }
        enabled = true; lastWarn = '';
        if (bus.resetFaults) bus.resetFaults();
        say(`=== Enabled: ${MODES[mode]} ===`);
        holdAngle = 0;
        if (MODES[mode] === 'Self test') startTests(t);
        if (MODES[mode] === 'Follow' && followReset) { followReset(); through.reset(); round = null; faceH = qe = null; lead.reset(); going = false; noWayUntil = -1e9; swaps = []; followAngles = null; say('Follow: looking for someone (walk past within 3 m).'); }
      } else if (!want && enabled) {
        enabled = false;
        for (const m of mods) { bus.setVelocity(m.driveId, 0); }
        bus.heartbeat(false);
        say('=== Disabled ===');
      }

      if (MODES[mode] === 'Readout') printReadout(t);
      if (!enabled) return { enabled, mode: MODES[mode] };

      bus.heartbeat(true);
      // The CAN helper switched a steering motor off (jammed, encoder): rolling on would drag that wheel sideways.
      const off = MODES[mode] === 'Self test' ? null : mods.find(m => { const s = bus.status(m.turnId); return s && (s.faults || []).some(f => /^steering /.test(f)); });
      if (off) {
        for (const m of mods) bus.setVelocity(m.driveId, 0);
        cartV = { x: 0, y: 0, w: 0 };
        if (t - lastOffSay > 2) { lastOffSay = t; say(`${off.name} wheel: ${bus.status(off.turnId).faults.find(f => /^steering /.test(f))}. Stopped. Let go and press again to retry.`); }
        return { enabled, mode: MODES[mode] };
      }
      // Something caught in the wheels while it drives by itself: stop and stay stopped (drag_stop.js). By hand the driver lets go.
      const e = moveLog[moveLog.length - 1];
      if (MODES[mode] === 'Follow' && autoFollow && pad.stop && !backoff && e && t - e.t < 0.3) {
        const hard = drag.step(t, e.v, e.a, mods.map(m => (bus.status(m.driveId) || {}).currentA));
        // only while it still rolls on: standing against something is stallCheck's (back off, another way)
        const w = moveLog.filter(q => q.t >= t - 0.4), rolls = w.length > 1 && Math.hypot(e.x - w[0].x, e.y - w[0].y) > 0.5 * e.v * (e.t - w[0].t);
        if (hard && rolls) {
          for (const m of mods) bus.setVelocity(m.driveId, 0);
          drag.reset(); moveLog = []; if (ways) { const P = curPose(); ways.bad(P.x, P.y); }
          pad.stop(`Motors pull hard at ${hard.map(i => mods[i].name).join(', ')}: stopped.`);
          say(`STOPPED: something is caught in the wheels or holding me back (${hard.map(i => mods[i].name).join(', ')}). Switch the power off before you reach in, then press Resume.`);
          return { enabled, mode: MODES[mode] };
        }
      }
      if (MODES[mode] === 'Self test') {
        for (const x of tests) runTest(x, t);
      } else if (MODES[mode] === 'Joystick') {
        const x = -pad.axis('ly'), y = -pad.axis('lx');
        const mag = Math.min(1, Math.hypot(x, y));
        const snap = pad.button('a') ? 0 : pad.button('b') ? 90 : pad.button('x') ? 180 : pad.button('y') ? 270 : null;
        if (snap !== null) holdAngle = snap * Math.PI / 180;
        let speed = 0;
        if (mag > L.deadband) { holdAngle = Math.atan2(y, x); speed = (mag - L.deadband) / (1 - L.deadband) * maxSpeed; }
        if (speed > 0) speed *= guarded(t, Math.cos(holdAngle) * speed, Math.sin(holdAngle) * speed, 0).k;
        for (const m of mods) setState(m, speed, holdAngle);
      } else if (MODES[mode] === 'Follow') {
        const f = follow ? follow() : null;
        if (!follow) {
          if (t - lastFollowSay > 3) { lastFollowSay = t; say('Follow needs the LiDAR: start with --follow-lidar <port>.'); }
          for (const m of mods) bus.setVelocity(m.driveId, 0);
        } else {
          const pk = pad.takePick ? pad.takePick() : null;
          if (pk !== null && followPick) { followPick(pk); say(`Follow: following #${pk} (picked on the laptop map).`); }
          if (((pad.takeLook && pad.takeLook()) || pad.pressed('y')) && followReset) {
            followReset(); followAngles = null; say('Follow: forgot the target, looking again.');
            if (summon) { summon = null; say('Summon cancelled.'); }
          }
          if (f && f.target && Array.isArray(f.wheels)) followAngles = f.wheels.map(w => w.angle);
          if (!summon && followRoll && qeTurn(t)) return { enabled, mode: MODES[mode] };
          if (summon && followRoll) driveSummon(t, f);
          else if (followRoll) {
            // Rolling: two LiDARs = slide straight at the person, no turning (slides() above). One = TURN to face them, drive
            // forward only when roughly facing them (it is blind behind). Speed from bench_follow (0 within 1.5 m). The wall stop applies.
            const goOn = through.committed && (guard ? guard() : null);
            if (goOn && goOn.ageS <= GUARD.staleS && !(f && f.target)) driveThrough(t, through.step({ pts: goOn.pts, person: null, pose: curPose(), want: 0, quarter: slides() }), goOn);   // half-way through a gate: finish it
            else if (round && !(f && f.target) && blindRound(t, f)) { /* still going round, they are hidden for a moment */ }
            else if (f && !f.target && f.go && slides()) {   // they walked on out of sight: go to where they were last seen, the wall stop as always
              const d = Math.hypot(f.go.x, f.go.y), v = Math.min(f.go.speed, maxSpeed);
              if (t - goSaid > 5) { goSaid = t; say('Follow: you got ahead of me, going to where I last saw you.'); }
              driveThrough(t, { vx: v * f.go.x / d, vy: v * f.go.y / d, w: null, phase: 'going to where you were' }, guard());
            }
            else if (!(f && f.target) && f && f.state === 'lost' && Number.isFinite(f.lostBearingDeg)) {
              // Lost you for a moment: turn on the spot toward where you went (no driving), to see you again.
              const b = f.lostBearingDeg * Math.PI / 180;
              let w = Math.abs(b) < 0.1 || slides() ? 0 : Math.max(-1, Math.min(1, 1.5 * b)) * L.cartTurnScale * maxOmega;   // sees all round: just wait
              w *= guarded(t, 0, 0, w).kw;
              const cur = mods.map(angle);
              const states = kin.toModuleStates(0, 0, w, { maxSpeed, currentAngles: cur.map(a => (Number.isFinite(a) ? a : 0)) });
              mods.forEach((m, i) => w ? setState(m, states[i].speed, states[i].angle) : bus.setVelocity(m.driveId, 0));
            } else if (!(f && f.target)) { for (const m of mods) bus.setVelocity(m.driveId, 0); }
            else {
              const b = f.bearingDeg * Math.PI / 180;
              let w = Math.max(-1, Math.min(1, 1.5 * b)) * L.cartTurnScale * maxOmega;
              const slide = slides();
              if (Math.abs(b) < 0.05 || slide) w = 0;              // close enough: don't wobble
              // Set off only when you are 15 cm past its distance and then at a speed that really rolls: at 1.52 m it 'drove' at 1 cm/s,
              // which only wiggled the wheels (2026-12-30).
              const asked = Number.isFinite(f.speed) ? Math.min(f.speed, maxSpeed) : 0;
              going = asked > (going ? 0.02 : 0.07);
              const want = going ? Math.max(0.08, asked) : 0;
              let vx = slide || Math.abs(b) < 0.6 ? want * Math.cos(b) : 0, vy = slide ? want * Math.sin(b) : 0;
              // Going AROUND things (2026-12-23 floor test: it sat stuck with room to drive round). If the way to the
              // person is blocked but another way is clear, slide that way (swerve: no need to turn) while still
              // facing them, until the straight way is clear again.
              const g0 = guard ? guard() : null, o = g0 && g0.ageS <= GUARD.staleS ? through.step({ pts: g0.pts, person: f.target, pose: curPose(), want, quarter: slides() }) : null;
              if (o) { driveThrough(t, o, g0); return { enabled, mode: MODES[mode] }; }
              const gR = g0 && g0.ageS <= GUARD.staleS ? g0 : null;
              const d = want > 0 && !round ? detour(t, b) : null;
              const way = gR && t >= noWayUntil && (round || boxed) && want > 0 ? wayRound(t, f, want, gR) : null;
              if (way) { vx = way.vx; vy = way.vy; }
              else if (d !== null && boxed) vx = vy = 0;   // no way round: stand still, don't rock
              else if (d !== null) { vx = 0.7 * want * Math.cos(d); vy = 0.7 * want * Math.sin(d); }
              if (Math.hypot(vx, vy) < 1e-6 && Math.abs(w) > 0) { const u = slideInstead(t, b, want, false); if (u) { vx = u.vx; vy = u.vy; w = 0; } }
              if (slide) { const q = way || d !== null ? null : leadFront(t, vx, vy, gR, f.target); w = q === null ? keepFacing(Math.hypot(vx, vy)) : q; }
              const g = guarded(t, vx, vy, w);
              vx *= g.k; vy *= g.k; w *= g.kw;
              if (creeps(vx, vy, w)) { stallCheck(t, 0, 0) || mods.forEach(m => bus.setVelocity(m.driveId, 0)); }
              else if (!stallCheck(t, vx, vy)) {
                const cur = mods.map(angle);
                const states = kin.toModuleStates(vx, vy, w, { maxSpeed, currentAngles: cur.map(a => (Number.isFinite(a) ? a : 0)) });
                mods.forEach((m, i) => setState(m, states[i].speed, states[i].angle));
              }
            }
          } else mods.forEach((m, i) => {
            const a = followAngles ? followAngles[i] : null;
            if (a === null || a === undefined) { bus.setVelocity(m.driveId, 0); return; }   // nobody yet: stay put
            steer(m, a); bus.setVelocity(m.driveId, 0);   // point straight at you (no flip): turning only
          });
          if (t - lastFollowSay > 1 && !summon) {
            lastFollowSay = t;
            say(f && f.target ? `Following #${f.target.id}: ${f.dist.toFixed(2)} m at ${Math.round(f.bearingDeg)} deg` +
              ` | wheels ${mods.map(m => deg(angle(m))).join(' ')}` : f && f.state === 'lost' ? 'Follow: lost you for a moment, waiting where you were' : 'Follow: nobody picked yet (walk past within 3 m)');
          }
        }
      } else if (MODES[mode] === 'Cart') {
        let x = -pad.axis('ly'), y = -pad.axis('lx');
        const mag = Math.min(1, Math.hypot(x, y));
        const k = mag > L.deadband ? (mag - L.deadband) / (1 - L.deadband) / Math.hypot(x, y) : 0;
        x *= k; y *= k;
        const rx = -pad.axis('rx'), w = Math.abs(rx) > L.deadband ? Math.sign(rx) * (Math.abs(rx) - L.deadband) / (1 - L.deadband) : 0;
        // Real swerve: the stick means a direction across the room, so turning doesn't bend the path. 'Forward' = where the front
        // pointed when the stick was first pushed; let go and it is the front again. pad.car = the old way (steers like a car).
        // The robot's own turning only counts while it is told to turn (and 0.5 s after): the wheels' heading creeps when one side
        // rolls a little faster, and driving plain forward the wheels crept 22 deg to the right on the floor (2026-12-30).
        if (Math.abs(w) > 0) handTurnAt = t;
        faceH = round = null; lead.reset();   // driven by hand: Follow keeps that heading, however small the turn, and starts afresh
        if (!mag || !k) handOff = null; else if (handOff === null || pad.car) handOff = 0; else if (t - handTurnAt < 0.5) handOff -= pose.h - handH;
        handH = pose.h;
        // Not told to turn: keep facing the way it faces, by the LiDAR map (--map). The wheels can't feel a slow turn: sliding 2 m
        // sideways it turned 19 deg and so drifted back 0.3 m, and the wheels saw 8 (2026-12-30). A jump over 20 deg = the map moved.
        let hold = 0; const mapH = poseSource && poseSource();
        if (!mapH || !k || t - handTurnAt < 0.5) holdH = null;
        else {
          let e = holdH === null ? 0 : S.wrapAngle(holdH - mapH.h);
          if (holdH === null || Math.abs(e) > 0.35) { holdH = mapH.h; e = 0; }
          hold = Math.max(-0.3, Math.min(0.3, 2 * e));
        }
        if (handOff) { const c = Math.cos(handOff), s = Math.sin(handOff); [x, y] = [x * c - y * s, x * s + y * c]; }
        const cur = mods.map(angle);
        const top = driveTop(), omegaTop = Math.min(DRIVE_SPEED.turnMaxRadS, maxOmega * top / maxSpeed);
        const gk = guarded(t, x, y, w, top, Math.hypot(cartV.x, cartV.y));
        x *= gk.k; y *= gk.k; const wg = w * gk.kw;
        // A quite different direction (W, then D): brake straight, point the wheels, then go. Swinging them round while rolling
        // is faster than they can steer: they rubbed and it drifted, 40 A (2026-12-30). Small changes still flow.
        const want = { x: x * top, y: y * top, w: wg * L.cartTurnScale * omegaTop }, v0 = Math.hypot(cartV.x, cartV.y), v1 = Math.hypot(want.x, want.y);
        const other = v1 > 0 && v0 > 0 && want.x * cartV.x + want.y * cartV.y < Math.cos(50 * Math.PI / 180) * v0 * v1, across = other && v0 > 0.08;
        if (other && !across) cartV.x = cartV.y = 0;   // the last crawl the old way would first point the wheels somewhere in between
        const moveToTurn = v1 === 0 && want.w !== 0 && v0 > 0.08 && Math.abs(cartV.w) < 0.2, turnToMove = v1 > 0 && want.w === 0 && v0 < 0.08 && Math.abs(cartV.w) > 0.2;
        if (across || turnToMove) want.x = want.y = 0;
        if (moveToTurn) want.w = 0;
        if (v0 < 0.25 && steerErr > 20 * Math.PI / 180) {   // still swinging round: creep only
          const c = Math.min(1, 0.06 / Math.max(0.06, Math.hypot(want.x, want.y))); want.x *= c; want.y *= c; want.w = Math.max(-0.2, Math.min(0.2, want.w));
        }
        want.w += Math.max(-0.4 * v0, Math.min(0.4 * v0, hold * gk.k));   // gently: it never points a wheel more than ~7 deg off the others
        ease(t, want, gk.k === 0, gk.kw === 0, across || moveToTurn || (v1 === 0 && w === 0) ? 1.5 : 1);   // let go = brake harder than it speeds up (3 m/s2)
        const states = kin.toModuleStates(cartV.x, cartV.y, cartV.w,
          { maxSpeed: top, currentAngles: cur.map(a => (Number.isFinite(a) ? a : 0)) });
        steerErr = Math.max(...mods.map((m, i) => setState(m, states[i].speed, states[i].angle)));
      }
      return { enabled, mode: MODES[mode] };
    },
    get mode() { return MODES[mode]; },
    tell: m => say(m),
    /** The office map was changed for another one: forget everything kept in the old map's metres. */
    mapMoved() { loadBumps(); moveLog = []; summon = round = backoff = null; faceH = qe = holdH = null; lead.reset(); going = false; swaps = []; through.reset(); if (followReset) followReset(); followAngles = null; },
    loadBumps, bumps: () => bumped.slice(),
    /** The page: take away the mark nearest to (x, y), or all of them (no x). */
    clearBumps(x, y) { if (!bumped.length) return 0; if (x === undefined) return dropBumps(() => true);
      const near = bumped.reduce((a, b) => (Math.hypot(b.x - x, b.y - y) < Math.hypot(a.x - x, a.y - y) ? b : a)); return Math.hypot(near.x - x, near.y - y) < 1 ? dropBumps(b => b === near) : 0; },
    // For the laptop page: what mode, enabled or not, what the sticks do, the last few messages, the wheel angles.
    status() {
      return { mode: MODES[mode], modeNum: mode + 1, modes: MODES.length, enabled, help: MODE_HELP[MODES[mode]] || '',
        followSpeed: followSpeed ? followSpeed.get() : null, driveSpeed: +driveTop().toFixed(2), full,
        summon: summon ? (() => { const P = curPose(), c = Math.cos(P.h), sn = Math.sin(P.h), dx = summon.x - P.x, dy = summon.y - P.y;
          return { x: +(dx * c + dy * sn).toFixed(2), y: +(-dx * sn + dy * c).toFixed(2) }; })() : null,
        summonMap: summon ? { x: summon.x, y: summon.y, path: summon.path } : null,
        people: (() => { const f = follow ? follow() : null; return f && f.people ? f.people : []; })(),
        targetId: (() => { const f = follow ? follow() : null; return f && f.target ? f.target.id : null; })(),
        uwb: uwb ? uwb.status() : null,
        messages: recent.slice(), wallStop: !!guard, override: overriding, handsFree: autoFollow, stopped: !!pad.stopped, parked,
        wheels: mods.map(m => ({ name: m.name, deg: Number.isFinite(angle(m)) ? Math.round(((angle(m) * 180 / Math.PI) % 360 + 360) % 360) : null })) };
    },
    get enabled() { return enabled; },
    results() { return tests ? tests.map(x => ({ name: x.m.name, step: x.step })) : []; },
    angles() { return mods.map(angle); },
    /** Per wheel: turning speed (motor rpm) and amps, for the recording: pushing a cart that rolls along shows here first. */
    drives() { return mods.map(m => { const s = bus.status(m.driveId) || {}; return [Math.round(s.velocityRpm || 0), +(s.currentA || 0).toFixed(1)]; }); },
    asked() { const e = moveLog[moveLog.length - 1]; return e ? [+e.v.toFixed(2), +e.a.toFixed(2)] : null; },   // m/s and direction it wanted
    pose() { return { ...pose }; },          // wheel odometry
    mapPose() { return { ...curPose() }; },
  };
}

function main() {
  const argv = process.argv.slice(2);
  const fs = require('fs'), os = require('os');
  const dataDir = process.env.MAXDESK_DATA_DIR || path.join(os.homedir(), '.maxdesk');
  const deskFile = path.join(dataDir, 'desk.json');
  let user = {};
  try { if (fs.existsSync(deskFile)) user = JSON.parse(fs.readFileSync(deskFile, 'utf8')); }
  catch (e) { console.error(`${deskFile} is not valid JSON (${e.message}): fix it first`); process.exit(2); }
  const opt = (name, dflt) => { const i = argv.indexOf(name); return i >= 0 && argv[i + 1] ? argv[i + 1] : dflt; };
  const sim = argv.includes('--sim');
  const { createSparkBus } = require(path.join(__dirname, '..', 'robot', 'pi', 'spark_bus.js'));
  const { createXbox } = require(path.join(__dirname, '..', 'robot', 'pi', 'xbox.js'));
  const t0 = performance.now();
  const now = () => (performance.now() - t0) / 1000;
  const firmware = +opt('--firmware', '24');
  if (firmware !== 24 && firmware !== 25) { console.error('--firmware must be 24 or 25'); process.exit(2); }
  const bus = createSparkBus({ iface: opt('--iface', 'can0'), sim, firmware, log: m => console.error(m) });
  if (argv.includes('--save-zero')) return saveZero({ bus, now, user, deskFile, fs });
  // --pad web: the controller is plugged into a laptop, whose browser sends it here (robot/pi/remote_pad.js).
  const pad = opt('--pad', '') === 'web'
    ? require(path.join(__dirname, '..', 'robot', 'pi', 'remote_pad.js')).createRemotePad({ port: +opt('--web-port', '8792'), log: m => console.log(m), lan: argv.includes('--phone'),
        code: argv.includes('--phone') ? phoneCode() : null })
    : createXbox({ device: opt('--pad', '/dev/input/js0'), log: m => console.log(m) });
  console.log(`MaxDesk Pi bench ${sim ? '(PRETEND SPARKs)' : `(CAN: ${opt('--iface', 'can0')})`}, SPARK firmware ${firmware}` +
    `${firmware === 25 ? ' (EXPERIMENTAL)' : ''}. FRAME ON BLOCKS.`);
  console.log(`Start/Back = mode (RB released), hold RB = run. Mode 1/${MODES.length}: Readout. Ctrl+C quits.`);
  const { mods, used } = modulesWithZeros(user);
  if (used) console.log(`Wheel zeros from ${deskFile}: ` + mods.map(m => `${m.name} ${-m.zeroPointsDeg}`).join(', ') + ' (angleOffsetDeg)');
  // Follow mode's LiDAR (optional): the same person-picking as tools/bench_follow.js, fed ~10 scans a second.
  let follow = null, lidar = null, guardFn = null, followResetFn = null, poseFn = () => null, followPickFn = null, followSpeedFn = null, uwb = null, uwbBoards = null;
  // Where is it? (--space-guess): where = the place's name, null while it works it out
  const find = require(path.join(__dirname, '..', 'robot', 'pi', 'find_self.js')), gateList = []; let guessing = false, where = null, finder = null, guessM = 0, guessFrom = null, toldLost = false, benchRef = () => null, say0 = m => console.log(m);
  let mapPic = { key: 0, at: -1e9, image: null };
  const solidPts = () => (zoneList ? zoneList.areas.filter(a => a.solid).map(a => a.pts) : []);   // for the wall stop: Follow and the arrow keys stay out too
  let odomFn = () => null, slam = null, rampList = [], wallList = [], zoneList = null, zonesBad = '', planShapes = null, eyes = null, plannerFn = null, laterFn = null, saveMap = () => {}, savedTurns = -1, mapFile = null;
  const mapPoseNow = () => (eyes ? eyes.mapPose() : null);
  const lidarPort = opt('--follow-lidar', '') || opt('--lidar', '');
  if (lidarPort) {
    const { createLidarBus } = require(path.join(__dirname, '..', 'robot', 'pi', 'lidar_bus.js'));
    const { createBenchFollow } = require(path.join(__dirname, '..', 'robot', 'pi', 'bench_follow.js'));
    const { getFrame } = require(path.join(__dirname, '..', 'robot', 'pi', 'frames.js'));
    const FRAME = getFrame(opt('--frame', undefined));
    const mountName = opt('--mount', '');
    const mount = mountName ? FRAME.lidars.find(u => u.name === mountName) : { x: 0, y: 0 };
    if (!mount) { console.error(`--mount: no LiDAR spot "${mountName}" (have: ${FRAME.lidars.map(u => u.name).join(', ')})`); process.exit(2); }
    const at = opt('--lidar-at', '') ? opt('--lidar-at', '').split(',').map(Number) : null;
    if (at && (at.length !== 2 || !at.every(Number.isFinite))) { console.error('--lidar-at x,y (metres from the frame centre)'); process.exit(2); }
    const unit = { name: 'bench', port: lidarPort, layer: 'low', x: at ? at[0] : mount.x, y: at ? at[1] : mount.y,
      yaw: +opt('--yaw', '0') * Math.PI / 180, upsideDown: false };
    // The second one: its place must be known, and so must the first one's, or the two scans don't line up.
    const port2 = opt('--lidar2', ''), at2 = opt('--lidar2-at', `${-HALF},${-HALF}`).split(',').map(Number), yaw2 = +opt('--yaw2', '180');
    if (port2 && (!at || at2.length !== 2 || ![...at2, yaw2].every(Number.isFinite))) { console.error('--lidar2 needs --lidar-at x,y (and --lidar2-at x,y --yaw2 deg if it is not on the back-right corner facing back)'); process.exit(2); }
    if (port2 && port2 === lidarPort && port2 !== 'sim') { console.error('--lidar2 is the same port as --lidar'); process.exit(2); }
    const units = [unit];
    if (port2) { unit.name = 'first'; units.push({ name: 'second', port: port2, layer: 'low', x: at2[0], y: at2[1], yaw: yaw2 * Math.PI / 180, upsideDown: false }); }
    lidar = createLidarBus({ units, sim: lidarPort === 'sim', log: m => console.log(m) });
    const bf = createBenchFollow({ modules: mods.map(m => ({ x: m.x, y: m.y })), near: +opt('--near', '1.5'),
      maxSpeed: argv.includes('--follow-auto') ? 0.25 : 0.3 });   // hands-free: a little slower
    const matchPoints = port2 ? 500 : Infinity;   // two LiDARs: match on as many points as one gives, so the Pi keeps up
    // --map: build (and keep) the office map while it drives; the pose everything uses is then the map pose.
    if (argv.includes('--map')) {
      const { createSlam } = require(path.join(__dirname, '..', 'robot', 'pi', 'slam.js'));
      const { planRoute } = require(path.join(__dirname, '..', 'robot', 'pi', 'map_plan.js'));
      const fs = require('fs');
      // --space NAME: that space's own map, places and all (robot/pi/spaces.js); without it the first map, "Main".
      const deskDir = path.join(require('os').homedir(), '.maxdesk'), { spaceDir } = require(path.join(__dirname, '..', 'robot', 'pi', 'spaces.js'));
      // --space-guess: starts on an empty map that is never saved, works out which saved place it is in while it drives, then carries on there (find_self.js)
      guessing = argv.includes('--space-guess'); const slamOpts = { mapRange: 6, matchPoints, grow: 160, square: true };
      mapFile = guessing ? null : opt('--map-file', '') || path.join(spaceDir(deskDir, opt('--space', '') || 'Main'), 'office-map.json'); where = guessing ? null : opt('--space', '') || 'Main';
      if (mapFile) fs.mkdirSync(path.dirname(mapFile), { recursive: true });
      let saved = null;
      if (mapFile && !argv.includes('--map-new')) try { saved = JSON.parse(fs.readFileSync(mapFile, 'utf8')); } catch (_) { saved = null; }
      try { slam = createSlam({ ...slamOpts, saved }); } catch (e) { console.log('Office map: the saved map could not be used (' + e.message + '): starting a new one.'); slam = createSlam(slamOpts); saved = null; }
      slam = find.swapSlam(slam);
      console.log(guessing ? 'Office map: working out where it is. Drive or lead it a few metres; until then ramps count as walls.' : saved ? `Office map: carrying on with the saved map (${mapFile}). It assumes the robot was not moved while off.`
        : 'Office map: starting a NEW map here. Drive slowly round the office; it is saved every 30 s.');
      if (mapFile && !saved && fs.existsSync(mapFile)) { fs.copyFileSync(mapFile, mapFile + '.old'); console.log('Office map: the old map is kept as ' + mapFile + '.old'); }
      const pf = mapFile ? path.join(path.dirname(mapFile), 'places.json') : '';   // places belong to a map: a new map starts with none
      if (pf && !saved && fs.existsSync(pf)) { fs.renameSync(pf, pf + '.old'); console.log('Places: the old places are kept as ' + pf + '.old'); }
      // The drawn floor plan next to the map, if there is one: its ramps are not walls (robot/pi/ramp_sight.js).
      const loadPlan = (dir, saved) => {
      const planF = path.join(dir, 'office-plan.json'); rampList = []; wallList = []; zoneList = null; zonesBad = ''; planShapes = null;
      if (saved && fs.existsSync(planF)) try {
        const { planFit, ramps, shortWalls, zones } = require(path.join(__dirname, '..', 'robot', 'pi', 'office_plan.js')), plan = JSON.parse(fs.readFileSync(planF, 'utf8'));
        if (planFit(plan, saved) < 0.6) throw new Error('it was drawn for another map');
        rampList = ramps(plan.shapes).map(([x0, y0, x1, y1, axis]) => ({ x0, y0, x1, y1, axis }));
        const Z = zones(plan); planShapes = plan.shapes.map(s => ({ kind: s.kind, pts: s.pts, name: s.name, seen: s.seen, closed: s.closed }));   // for the page's map
        wallList = shortWalls(plan.shapes); zoneList = Z.areas.length || Z.doors.length || Z.floors ? Z : null;
        if (zoneList) console.log(`Floor plan: trips stay out of ${Z.areas.length} areas and go through none of the ${Z.doors.length} closed doors${Z.floors ? ', and stay inside the floor plan' : ''}. Hand driving and Follow only stay out of the solid areas (wall stop).`);
        console.log(`Floor plan: ${wallList.length} short walls (clear panels, rails) that trips go round; the wall stop holds at the measured ones.`);
        console.log(`Floor plan: ${rampList.length} ramps that the wall stop lets it drive over. Check that the gates are OPEN and nobody stands on them.`);
      } catch (e) { console.log('Floor plan not used (' + e.message + '): ramps count as walls.');
        if (/"(keep|solid|closed|stayInside)"/.test(fs.readFileSync(planF, 'utf8'))) zonesBad = e.message; }   // it named places to stay out of: no trips without them
      gateList.splice(0, Infinity, ...rampList.map(r => ({ x: (r.x0 + r.x1) / 2, y: (r.y0 + r.y1) / 2 })));
      };
      // a map with its floor plan is finished: find the way on it, don't draw on it (31 Dec: redrawn 0.4 m off, no route left). --map-learn = draw on it anyway
      const lockMap = () => { slam.lock(!!planShapes && !argv.includes('--map-learn')); if (slam.locked) console.log('Office map: finished (it has a floor plan), so it is used but not changed. New and gone things are kept on top of it.'); };
      // what changed since the map was finished (robot/pi/map_changes.js): changes.json next to it
      const { createMapChanges } = require(path.join(__dirname, '..', 'robot', 'pi', 'map_changes.js')); let chFile = '', chSaved = 0;
      const loadChanges = () => { slam.setLayer(null); chFile = ''; if (!slam.locked || !mapFile) return; const file = path.join(path.dirname(mapFile), 'changes.json'); let was = null;
        try { if (fs.existsSync(file)) { was = JSON.parse(fs.readFileSync(file, 'utf8')); if (was.id !== slam.id) was = null; } } catch (e) { console.log('Map changes: not read (' + e.message + '), starting with none.'); }
        slam.setLayer(createMapChanges({ slam, plan: planShapes, ramps: rampList, saved: was, log: m => say0(m) })); chFile = file; chSaved = 0; };
      const saveChanges = () => { const l = slam && slam.layer; if (!l || !chFile || l.version === chSaved) return; const v = l.version;
        try { fs.writeFileSync(chFile + '.tmp', JSON.stringify({ id: slam.id, ...l.toJSON() })); fs.renameSync(chFile + '.tmp', chFile); chSaved = v; } catch (e) { console.log('Map changes: save failed: ' + e.message); } };
      if (mapFile) { loadPlan(path.dirname(mapFile), saved); lockMap(); loadChanges(); }
      const startGuess = () => {
        const { createSpaces } = require(path.join(__dirname, '..', 'robot', 'pi', 'spaces.js')), S0 = createSpaces(deskDir), only = opt('--space-guess', '');
        const skip = opt('--space-skip', '').split(','), names = only && !only.startsWith('--') ? only.split(',').filter(n => S0.list().includes(n)) : S0.list().filter(n => !skip.includes(n)), maps = [];
        for (const name of names) try { maps.push({ name, saved: JSON.parse(fs.readFileSync(path.join(S0.dir(name), 'office-map.json'), 'utf8')) }); } catch (e) { console.log(`Office map: ${name} can't be read (${e.message}).`); }
        console.log('Office map: places it knows: ' + (maps.map(m => m.name).join(', ') || 'none'));
        finder = find.startFinder({ maps, log: m => console.log(m), onFound: r => {
          const m = maps.find(q => q.name === r.name), dir = S0.dir(r.name); loadPlan(dir, m.saved);
          const p = find.arrive({ slam, eyes, bench: benchRef(), saved: m.saved, shift: r.shift, slamOpts, ramps: rampList, barriers: wallList.filter(w => w[4]), solids: solidPts() });
          lockMap(); mapFile = path.join(dir, 'office-map.json'); loadChanges(); savedTurns = slam.turns; where = r.name; guessing = false; mapPic.at = -1e9; benchRef().loadBumps();
          say0(`Found myself: ${r.name}, at ${p.x.toFixed(1)}, ${p.y.toFixed(1)} m (fit ${Math.round(r.fit * 100)} %${r.still ? ', where I was left' : ''}). Follow starts again: walk past me.`);
        } });
      };
      if (guessing) startGuess();
      // The page's "Where it is" buttons. Only while stopped: everything it knows about the room changes.
      const emptyMap = () => {
        saveChanges(); slam.setLayer(null); chFile = ''; saveMap(); if (finder) finder.stop(); finder = null; mapFile = null; guessM = 0; guessFrom = null; toldLost = false; rampList = []; wallList = []; zoneList = null; zonesBad = ''; planShapes = null; gateList.length = 0; mapPic.at = -1e9;
        const core = createSlam(slamOpts), odom = benchRef().pose(); core.setPose({ x: 0, y: 0, h: 0 }, odom); slam.swap(core); eyes.moved({ pose: { x: 0, y: 0, h: 0 }, odom }); benchRef().mapMoved();
      };
      if (pad.setWhere) pad.setWhere((act, name) => {
        if (!pad.stopped) return { ok: false, why: 'Press STOP first.' };
        if (act === 'guess') { emptyMap(); where = null; guessing = true; startGuess(); say0('Working out where I am: drive or lead me around.'); return { ok: true }; }
        if (act === 'free') { emptyMap(); where = null; guessing = false; say0('Just driving: this map is not saved.'); return { ok: true }; }
        if (act !== 'new') return { ok: false, why: 'unknown' };
        const { goodName } = require(path.join(__dirname, '..', 'robot', 'pi', 'spaces.js')); if (!goodName(name)) return { ok: false, why: 'Use 1 to 24 letters, digits, spaces, - or _.' };
        const root = path.join(deskDir, 'spaces'); let there = []; try { there = fs.readdirSync(root); } catch (_) { /* none yet */ }
        if (there.some(n => n.toLowerCase() === name.toLowerCase())) return { ok: false, why: `${name} is saved already. Press "Work it out again".` };
        if (!guessing) emptyMap();   // start afresh. Still working it out = what it drew so far IS this place
        if (finder) finder.stop(); finder = null; guessing = false; where = name; mapFile = path.join(root, name, 'office-map.json'); savedTurns = -1; saveMap(); say0(`New place: ${name}. Drive or lead me round all of it, the map saves itself.`); return { ok: true };
      });
      // Follow's way round: furniture yes, stay-out areas and doors no (you may lead it through a door you hold open)
      const planOpts = (extra, follow) => ({ extra, barriers: wallList, ramps: rampList, zones: zoneList && follow ? { areas: zoneList.areas.filter(a => a.solid), doors: [], floors: null } : zoneList });
      plannerFn = (from, to, extra, follow) => zonesBad && !follow ? { ok: false, path: [], note: `the floor plan with the stay-out areas can't be used: ${zonesBad}` } : planRoute(slam, from, to, planOpts(extra, follow));
      // on a core of its own: planning here held up the motors and the wall stop for up to 0.6 s every 2 s (31 Dec)
      const routes = require(path.join(__dirname, '..', 'robot', 'pi', 'route_worker.js')).createRouteWorker({ log: m => say0(m) });
      laterFn = (from, to, extra, follow, done) => (zonesBad && !follow ? done(plannerFn(from, to, extra, follow)) : routes(slam, from, to, planOpts(extra, follow), done));
      let saveNo = 0;
      saveMap = () => {
        saveChanges();
        if (!slam || !mapFile || slam.turns === savedTurns) return;
        savedTurns = slam.turns; saveNo++;
        fs.mkdirSync(path.dirname(mapFile), { recursive: true });
        const fd = fs.openSync(mapFile + '.tmp', 'w'); try { fs.writeSync(fd, JSON.stringify(slam.toJSON())); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }   // the breaker can go at any moment
        fs.renameSync(mapFile + '.tmp', mapFile);
      };
      // While it drives: written in the background, a big map on a slow card must not hold up the wall stop.
      const saveSoon = async () => {
        if (!slam || !mapFile || slam.turns === savedTurns) return;
        const file = mapFile, no = ++saveNo, was = savedTurns; savedTurns = slam.turns; const text = JSON.stringify(slam.toJSON());
        try {
          const fd = await fs.promises.open(file + '.tmp2', 'w'); try { await fd.writeFile(text); await fd.sync(); } finally { await fd.close(); }
          if (no === saveNo) await fs.promises.rename(file + '.tmp2', file);   // a newer save is in already: leave that one
        } catch (e) { if (no === saveNo) savedTurns = was; throw e; }
      };
      setInterval(() => { saveChanges(); saveSoon().catch(e => console.log('Office map: save failed: ' + e.message)); }, 30000);
    }
    // --record: every scan + pose + what Follow decided, one JSON line each, to replay a bad run on the laptop.
    const recPath = argv.includes('--record') ? opt('--record', '') || path.join(require('os').homedir(), 'maxdesk-follow', `follow-${new Date().toISOString().replace(/[:.]/g, '-')}.jsonl`) : null;
    let rec = null;
    if (recPath) { require('fs').mkdirSync(path.dirname(recPath), { recursive: true }); rec = require('fs').createWriteStream(recPath); console.log('Recording Follow scans to ' + recPath); }
    // Wall stop: the LiDAR's place on THIS frame (--lidar-at); unknown = the centre plus 0.3 m all round.
    const { createBenchEyes } = require(path.join(__dirname, '..', 'robot', 'pi', 'bench_eyes.js'));
    let scanNow = []; if (pad.setScan) pad.setScan(() => scanNow);   // for the app's live dots
    eyes = createBenchEyes({ units, rays: n => lidar.unitRays(n), now, odom: () => odomFn(), pose: () => poseFn(), bf, slam, ramps: rampList, barriers: wallList.filter(w => w[4]), solids: solidPts(),
      wallAt: at ? null : { x: 0, y: 0 }, wallPad: at ? 0 : 0.3, half: HALF + 0.07,
      onScan: ({ t, pose: P, pts, last }) => {
        const every = Math.max(1, Math.ceil(pts.length / 240)); scanNow = pts.filter((_, i) => i % every === 0).map(q => [+q.x.toFixed(2), +q.y.toFixed(2)]);
        if (guessing && finder && P) {
          const g = guessFrom ? Math.hypot(P.x - guessFrom.x, P.y - guessFrom.y) : 0; if (!guessFrom || g > 0.2) { guessM += Math.min(0.5, g); guessFrom = { x: P.x, y: P.y }; }   // standing still it jitters: that is not driving
          finder.look(pts, P); if (guessM > 15 && !toldLost) { toldLost = true; say0("I don't know this place yet: 15 m driven and nothing I saved fits. I keep trying. A new place? Press STOP, then \"This is a new place\"."); }
        }
        if (rec && !pad.stopped) rec.write(JSON.stringify({ t: +t.toFixed(3), pose: P && { x: +P.x.toFixed(3), y: +P.y.toFixed(3), h: +P.h.toFixed(4) },
          pts: pts.map(q => [+q.x.toFixed(3), +q.y.toFixed(3)]), state: last && last.state, id: last && last.target ? last.target.id : null, ask: benchRef() && benchRef().asked(), drv: benchRef() && benchRef().drives() }) + '\n');
      } });
    setInterval(() => eyes.step(), 20);
    follow = eyes.follow;
    // --uwb "port@x,y;port@x,y;port@x,y": the UWB boards on the robot, places in metres from the centre (robot/pi/uwb_tag.js)
    if (opt('--uwb', '')) {
      const U = require(path.join(__dirname, '..', 'robot', 'pi', 'uwb_tag.js'));
      try { const boards = U.parseUnits(opt('--uwb', '')); uwb = U.createUwb({ anchors: boards, now, pose: () => poseFn() }); uwbBoards = U.readBoards({ units: boards, uwb, log: m => console.log(m) }); }
      catch (e) { console.error(e.message); process.exit(2); }
      bf.setTag(() => uwb.where());
      if (pad.setUwb) pad.setUwb(msg => uwb.addAll('phone', msg));
      console.log('UWB: Follow goes only after whoever carries the tracker (change it on the page).');
    }
    followResetFn = eyes.resetFollow;
    followPickFn = id => bf.pick(id);
    followSpeedFn = { get: () => bf.maxSpeed, set: v => bf.setMaxSpeed(v) };
    guardFn = eyes.guard;
    if (port2) console.log(`TWO LiDARs: the second at ${at2.join(', ')} m, yaw ${yaw2} deg. If either goes silent, it stops.`);
    console.log(`Wall stop ON for Joystick and Cart (stops ${GUARD.stopM} m short${at ? '' : '; LiDAR place unknown: +0.3 m margin'}).`);
    console.log(`Follow mode: LiDAR ${lidarPort} at ${mountName || 'the centre'}, yaw ${opt('--yaw', '0')} deg` +
      (argv.includes('--follow-roll') ? ', wheels ROLL toward you' : ', turning only'));
  }
  // --follow-auto N = N seconds (600 max); --follow-auto until-stop = no time limit, but only while the laptop page is open.
  const untilStop = opt('--follow-auto', '') === 'until-stop';
  if (untilStop && !(argv.includes('--pad') && opt('--pad', '') === 'web')) { console.error('--follow-auto until-stop needs --pad web (the laptop page is its stop)'); process.exit(2); }
  const autoS = argv.includes('--follow-auto') ? (untilStop ? Infinity : Math.min(600, Math.max(5, +opt('--follow-auto', '120') || 120))) : 0;
  if (autoS && !follow) { console.error('--follow-auto needs --follow-lidar <port>'); process.exit(2); }

  // clean trips over the office map, kept with it (clear-ways.json)
  const mapJson = name => (mapFile ? path.join(path.dirname(mapFile), name) : ''), ways = slam ? require(path.join(__dirname, '..', 'robot', 'pi', 'clear_ways.js')).createClearWays({
    load: () => { try { return JSON.parse(require('fs').readFileSync(mapJson('clear-ways.json'), 'utf8')); } catch (_) { return {}; } },
    save: c => { const pf = mapJson('clear-ways.json'), fs = require('fs'); if (pf) try { fs.writeFileSync(pf + '.tmp', JSON.stringify(c)); fs.renameSync(pf + '.tmp', pf); } catch (e) { console.log('Clean trips not saved: ' + e.message); } } }) : null;
  if (ways) setInterval(() => ways.flush(), 10000).unref();
  const bench = createBench({ bus, pad, now, modules: mods, ways, limits: { fullPower: argv.includes('--full-power') }, follow, followRoll: argv.includes('--follow-roll'), autoFollow: autoS > 0, gates: gateList, guard: guardFn, followReset: followResetFn, needPage: untilStop, followPick: followPickFn, followSpeed: followSpeedFn,
    poseSource: slam ? mapPoseNow : null, planner: plannerFn, planLater: laterFn, stayOut: (x, y) => zoneList && require('../robot/pi/office_plan').stayOut(zoneList, x, y), uwb,
    bumps: slam ? { load: () => { try { return JSON.parse(require('fs').readFileSync(bumpFile(), 'utf8')).filter(b => [b.x, b.y, b.a].every(Number.isFinite)); } catch (_) { return []; } },
      save: L => { const pf = bumpFile(), fs = require('fs'); if (pf) try { fs.writeFileSync(pf + '.tmp', JSON.stringify(L)); fs.renameSync(pf + '.tmp', pf); } catch (e) { console.log('Bump marks not saved: ' + e.message); } },
      keep: (x, y) => !!mapFile && !rampList.some(r => x > r.x0 - 0.5 && x < r.x1 + 0.5 && y > r.y0 - 0.5 && y < r.y1 + 0.5) } : null });
  if (ways) ways.slow = (x, y) => rampList.some(r => x > r.x0 - 0.5 && x < r.x1 + 0.5 && y > r.y0 - 0.5 && y < r.y1 + 0.5);
  if (mapFile) bench.loadBumps();
  if (pad.setBumps) pad.setBumps((x, y) => { const n = bench.clearBumps(x, y); if (n) say0(n > 1 ? `${n} bump marks removed.` : 'Bump mark removed.'); return n; });
  odomFn = () => bench.pose(); benchRef = () => bench; say0 = m => bench.tell(m);
  poseFn = () => (slam ? mapPoseNow() : null) || bench.pose();
  // the map picture: rebuilt at most every 5 s, run-length coded (~300 KB -> a few tens), sent only when new
  const mapPicture = () => {
    if (now() - mapPic.at < 5 && mapPic.image) return mapPic;
    const im = slam.image(); let rle = '', i = 0;
    while (i < im.cells.length) { const ch = im.cells[i]; let j = i; while (j < im.cells.length && im.cells[j] === ch) j++; rle += ch + (j - i) + ','; i = j; }
    mapPic = { key: mapPic.key + 1, at: now(), image: { cell: im.cell, x0: im.x0, y0: im.y0, w: im.w, h: im.h, rle } };
    return mapPic;
  };
  if (slam && pad.setMapProvider) pad.setMapProvider(({ have = 0 } = {}) => {
    const st = bench.status(), P = bench.mapPose(), f = follow ? follow() : null, pic = mapPicture();
    return { imageKey: pic.key, image: have === pic.key ? null : pic.image, plan: have === pic.key ? undefined : planShapes, pose: P, summon: st.summonMap, targetId: st.targetId,
      // people come robot-relative; put them on the map
      people: (st.people || []).map(p => ({ id: p.id, x: +(P.x + p.x * Math.cos(P.h) - p.y * Math.sin(P.h)).toFixed(2), y: +(P.y + p.x * Math.sin(P.h) + p.y * Math.cos(P.h)).toFixed(2) })),
      fit: eyes && eyes.fit ? +eyes.fit.score.toFixed(2) : null, following: !!(f && f.target), where, looking: guessing ? +guessM.toFixed(1) : null, stopped: !!pad.stopped, bumps: bench.bumps(), fast: have === pic.key ? undefined : ways.fast(), places: placeList(), zones: zoneList && { areas: zoneList.areas, doors: zoneList.doors } };
  });
  // Named places on the office map ("My desk"): ~/.maxdesk/places.json, kept with the map.
  function placeList() { try { return JSON.parse(require('fs').readFileSync(placesFile(), 'utf8')); } catch (_) { return []; } }
  function bumpFile() { return mapFile ? path.join(path.dirname(mapFile), 'bumps.json') : ''; }
  const placesFile = () => (mapFile ? path.join(path.dirname(mapFile), 'places.json') : '');
  const writePlaces = L => { const fs = require('fs'); const pf = placesFile(); if (!pf) return false; fs.writeFileSync(pf + '.tmp', JSON.stringify(L, null, 1)); fs.renameSync(pf + '.tmp', pf); return true; };
  if (slam && pad.setPlaces) pad.setPlaces({
    list: placeList,
    save(name) { if (!mapFile) { say0('Not saved: I am still working out where I am.'); return false; } const P = bench.mapPose(); const L = placeList().filter(p => p.name !== name); L.push({ name, x: +P.x.toFixed(2), y: +P.y.toFixed(2), h: +P.h.toFixed(3) });
      writePlaces(L); console.log(`Places: saved "${name}" here.`); return true; },
    remove(name) { const L = placeList(), K = L.filter(p => p.name !== name); if (K.length === L.length) return false; writePlaces(K); console.log(`Places: removed "${name}".`); return true; },
  });
  if (untilStop) { pad.stop(); console.log('Hands-free starts STOPPED: press Resume on the page when you are ready.'); }   // a page left open must not set it rolling
  if (autoS) {
    console.log(`HANDS-FREE FOLLOW: no controller needed. ${argv.includes('--follow-roll') ? 'It TURNS AND DRIVES toward you (0.25 m/s at most, wall stop on)' : 'The wheels turn to point at you (no rolling)'}. ${untilStop ? 'NO time limit: runs only while the laptop page is open' : `Stops by itself in ${autoS} s`}. STOP button on the laptop page, or the breaker.`);
    if (!untilStop) setTimeout(() => { console.log(`Hands-free Follow: ${autoS} s up, stopping.`); quit(); }, autoS * 1000);
  }
  // Battery volts and amps, one line a second, for every real drive (robot/pi/power_log.js). --no-power-log turns it off.
  const offsetV = user.battery && Number.isFinite(user.battery.offsetV) ? user.battery.offsetV : -1;
  const { createBatteryLife, loadHistory } = require(path.join(__dirname, '..', 'robot', 'pi', 'battery_life.js')), powerFile = require(path.join(__dirname, '..', 'robot', 'pi', 'power_log.js')).defaultFile();
  const life = createBatteryLife({ onW: user.battery && user.battery.onW > 0 ? user.battery.onW : undefined, capWh: user.battery && user.battery.capWh > 0 ? user.battery.capWh : undefined,
    history: sim ? [] : loadHistory(path.dirname(powerFile)) });
  const power = sim || argv.includes('--no-power-log') ? null : require(path.join(__dirname, '..', 'robot', 'pi', 'power_log.js'))
    .createPowerLog({ file: powerFile, onRow: r => life.add({ tMs: Date.now(), ...r }), bus, ids: mods.flatMap(m => [m.driveId, m.turnId]), now, offsetV, log: m => console.log(m),
      label: () => { const s = bench.status(); return s.mode + (bench.enabled ? '' : ' (off)'); } });
  let lastAlive = true;
  const timer = setInterval(() => {
    bench.step();
    if (power) power.step();
    if (pad.setStatus) pad.setStatus({ ...bench.status(), battery: life.json() });
    if (lastAlive && !bus.alive) { lastAlive = false; console.error('The SPARK helper stopped: motors disabled. ' + (bus.error || '')); }
  }, 20);
  const quit = () => { try { saveMap(); } catch (_) { /* best effort */ } clearInterval(timer); if (power) power.close(); bus.close(); pad.close(); if (uwbBoards) uwbBoards.close(); if (lidar) lidar.close(); setTimeout(() => process.exit(0), 200); };
  process.on('SIGINT', quit);
  process.on('SIGTERM', quit);
}

// --save-zero: read the 4 steering encoders for 2 s (nothing is enabled, nothing moves) and save them.
function saveZero({ bus, now, user, deskFile, fs }) {
  for (const m of BENCH_MODULES) bus.configure(m.turnId, { kind: 'turn', currentLimitA: LIMITS.turnCurrentA, idleMode: 'brake' });
  console.log('Wheel zero: every wheel pointing straight forward, bevel gears on the left? Reading the encoders (nothing moves)...');
  const samples = Object.fromEntries(BENCH_MODULES.map(m => [m.turnId, []]));
  let firstAll = null;
  const timer = setInterval(() => {
    const t = now();
    for (const m of BENCH_MODULES) {
      const s = bus.status(m.turnId);
      if (s && s.ageMs < STALE_MS && Number.isFinite(s.absRot)) samples[m.turnId].push(s.absRot * TAU);
    }
    if (firstAll === null && BENCH_MODULES.every(m => samples[m.turnId].length)) firstAll = t;
    if ((firstAll !== null && t - firstAll >= 2) || t > 8) {
      clearInterval(timer);
      const missing = BENCH_MODULES.filter(m => samples[m.turnId].length < 20).map(m => `${m.name} (SPARK ${m.turnId})`);
      if (missing.length) { console.error('No steady reading from: ' + missing.join(', ') + '. Nothing saved.'); return finish(1); }
      const spread = BENCH_MODULES.map(m => { const a = samples[m.turnId], c = circularMean(a);
        return Math.max(...a.map(x => Math.abs(S.wrapAngle(x - c)))) * 180 / Math.PI; });
      if (Math.max(...spread) > 1) { console.error('A wheel moved while reading (spread ' + spread.map(x => x.toFixed(1)).join(', ') + ' deg). Nothing saved.'); return finish(1); }
      const readings = Object.fromEntries(BENCH_MODULES.map(m => [m.turnId, circularMean(samples[m.turnId])]));
      const next = withSavedZeros(user, readings);
      if (fs.existsSync(deskFile)) fs.copyFileSync(deskFile, `${deskFile}.bak-${Date.now()}`);
      fs.mkdirSync(path.dirname(deskFile), { recursive: true });
      fs.writeFileSync(deskFile, JSON.stringify(next, null, 2) + '\n');
      const old = modulesWithZeros(user).mods;
      next.modules.forEach((o, i) => console.log(`  ${BENCH_MODULES[i].name}: angleOffsetDeg ${o.angleOffsetDeg}` +
        ` (was ${-old[i].zeroPointsDeg}, change ${(S.wrapAngle((o.angleOffsetDeg + old[i].zeroPointsDeg) * Math.PI / 180) * 180 / Math.PI).toFixed(1)} deg)`));
      console.log(`Saved in ${deskFile}. Restart the desk app (sudo systemctl restart maxdesk-dryrun) to use them.`);
      finish(0);
    }
  }, 20);
  function finish(code) { bus.close(); setTimeout(() => process.exit(code), 200); }
}

if (require.main === module) main();

module.exports = { createBench, BENCH_MODULES, LIMITS, MODES, modulesWithZeros, withSavedZeros, circularMean, guardScale, GUARD };
