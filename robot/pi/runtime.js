'use strict';

const fs = require('fs');
const S = require('./swerve');
const os = require('os');
const path = require('path');
const http = require('http');
const { URL } = require('url');
const { createHardwareMonitor } = require('./hardware_check');
const { createBlackBox } = require('./black_box');
const { createSlewLimiter, createJamDetector } = require('./motion_guard');
const { createLowSight, DESK_CAMERA } = require('./low_sight');
const { createStuckWatch } = require('./stuck_watch');
const { createBayWatch } = require('./bay_watch');
const { createWheelWatch } = require('./wheel_watch');
const { closestGap } = require('./clearance');
const { createSurfaceMap } = require('./surface_map');
const { createOfficeLink } = require('./office_link');
const { createPlaces, openMapPlaces } = require('./places');
const { shortWalls, ramps } = require('./office_plan');
const { dropRamp, offRamp, openRamps, tipped } = require('./ramp_sight');
const { createWheelCheck } = require('./wheel_check');
const { stopReason } = require('./stop_reason');
const { createBatteryLog } = require('./battery_log');
const { createPersonTracker } = require('./person_tracker');
const { createFollow } = require('./follow');

// Fake DOM so the simulator core runs headlessly. Mirrors bridge/bridge_sim.js.
global.els = {};
const mkctx = () => new Proxy({}, {
  get: (t, p) => p in t ? t[p] : (() => {}),
  set: (t, p, v) => { t[p] = v; return true; }
});
function el(id) {
  return global.els[id] || (global.els[id] = {
    id, width: 1600, height: 1000,
    // Select values default to '1' and checkboxes to off, except: the desk uses a manual charging
    // cord ('dm') with the cord interlock on ('il'). Without these, cordLock() in the sim never engages.
    style: {}, dataset: {}, value: id === 'dm' ? 'manual' : '1', checked: id === 'il',
    textContent: '', className: '',
    getContext: () => mkctx(),
    addEventListener() {}, appendChild() {}, setPointerCapture() {},
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 500 })
  });
}
if (!global.document) {
  global.document = { getElementById: el, documentElement: {}, querySelectorAll: () => [] };
  global.getComputedStyle = () => ({ getPropertyValue: () => '#888' });
  global.matchMedia = () => ({ matches: false, addEventListener() {} });
  global.addEventListener = () => {};
  global.devicePixelRatio = 1;
  // Keep Node's precise clock (or a test's fake one): the planner and the sliced position search time themselves with it.
  if (!global.performance || typeof global.performance.now !== 'function') global.performance = { now: () => Date.now() };
  global.requestAnimationFrame = () => {};
  global.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
}

const PX = 0.02; // 1 px = 0.02 m, same as simulator and bridge
// The desk's own outline in its frame (m): LiDAR returns inside it are its own legs and frame, not obstacles.
const DESK_HALF_FWD = 0.381 + 0.03, DESK_HALF_LEFT = 0.61 + 0.03;   // 48 x 30 in top, plus a margin
const LIDAR_HOLD_MS = 300, LIDAR_FAULT_MS = 2000;   // older scan: hold the wheels / call it a hardware fault
const wrapPi = a => a - 2 * Math.PI * Math.floor((a + Math.PI) / (2 * Math.PI));
// Hard ceiling on anything sent to writeWheels, whatever the planner asks for (sim VMAX is ~0.8 m/s).
const MAX_V = 1.0;   // m/s
const MAX_W = 2.0;   // rad/s
const HTTP_TIMEOUT_MS = 1500;

// Sim velocity (px/s, screen frame: y down, theta clockwise) -> IO field frame (m/s, y up, omega CCW+),
// clamped to MAX_V / MAX_W. See io.js for the frame.
function toField(vx, vy, w) {
  let fx = vx * PX, fy = -vy * PX, fw = -w;
  const sp = Math.hypot(fx, fy);
  if (!(sp <= MAX_V)) { const k = sp > 0 && Number.isFinite(sp) ? MAX_V / sp : 0; fx *= k; fy *= k; }   // NaN -> 0
  fw = Number.isFinite(fw) ? Math.max(-MAX_W, Math.min(MAX_W, fw)) : 0;
  return { vx: fx, vy: fy, omega: fw };
}

// The sim core keeps the room map and no-go zones in localStorage. On the Pi that is a folder of
// small files, so they survive power-off. Power can be cut at any moment, so each write goes to a
// temp file, is flushed to disk, then renamed over the old one: a cut mid-write leaves the previous
// version, never a half-written file. dataDir null = keep everything in memory (forgotten at exit).
function createStorage(dataDir) {
  const mem = new Map();
  if (dataDir === null) {
    return { getItem: k => mem.has(k) ? mem.get(k) : null, setItem: (k, v) => mem.set(k, String(v)), removeItem: k => mem.delete(k) };
  }
  fs.mkdirSync(dataDir, { recursive: true });
  const file = k => path.join(dataDir, encodeURIComponent(k) + '.txt');
  return {
    getItem(k) {
      try { return fs.readFileSync(file(k), 'utf8'); } catch (_) { return null; }
    },
    setItem(k, v) {
      const f = file(k), tmp = f + '.tmp';
      const fd = fs.openSync(tmp, 'w');
      try { fs.writeSync(fd, String(v)); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
      fs.renameSync(tmp, f);
    },
    removeItem(k) {
      try { fs.unlinkSync(file(k)); } catch (_) {}
    }
  };
}

function loadSim() {
  const simPath = path.join(__dirname, '..', '..', 'bridge', 'sim_core.js');
  const code = fs.readFileSync(simPath, 'utf8');
  const wrapped = code + `
    ;return {
      update: update, reset: reset, startReturn: startReturn, startTour: startTour,
      saveMap: function () { saveMap(); },
      jamStop: function (text, outcome) { jamStop(text, outcome); }, hwLowThings: function (l) { hwLowThings(l); }, hwCamLead: function (p) { hwCamLead(p); }, clearUnseen: function () { clearUnseen(); }, hwUnseen: function (a) { return hwUnseen(a); }, hwSlipped: function (dx, dy) { hwSlipped(dx, dy); },
      setAlert: function (text) { batAlert(text); },   // a 10 s alert line in the app
      setHardwareFault: function (text) { setHardwareFault(text); },
      setHardwareInput: function (on) { setHardwareInput(on); },
      hwOdometry: function (dx, dy, dth) { hwOdometry(dx, dy, dth); },
      hwScan: function (rays) { hwScan(rays); },
      hwUpperScan: function (rays) { hwUpperScan(rays); },
      hwUpperToMap: function (on) { upToMap = !!on; },   // bench only (tools/pi_dry_run.js --real-lidar): upper points become walls
      hwBattery: function (b) { hwBattery(b); },
      hwOfficeMap: function (on) { hwOfficeMap(on); }, hwMapCells: function (l) { hwMapCells(l); }, hwHome: function (x, y) { hwHome(x, y); }, hwBarriers: function (l) { hwBarriers(l); }, hwRamps: function (l) { hwRamps(l); },
      hwPose: function (x, y, th) { hwPose(x, y, th); }, hwLost: function (t) { hwLost(t); },
      roomSize: function () { return { w: W * 0.02, h: H * 0.02, cell: CS * 0.02, gw: GW, gh: GH }; },
      getExtras: function () { return extraStateJSON(); },
      getPerf: function () { return perfMs; },   // ms in the brain's big jobs this step (dry run timing)
      // The room plan the app draws (same format as the browser simulator's /v1/sim/map): '#' obstacle,
      // '+' busy, '_' seen floor, '.' never seen.
      getMap: function () {
        const rows = [];
        for (let y = 0; y < GH; y++) { let r = ''; for (let x = 0; x < GW; x++) { const i = y * GW + x; r += smap[i] > 0 ? '#' : traffic[i] > 2 ? '+' : seen[i] ? '_' : '.'; } rows.push(r); }
        return { width_m: W * 0.02, height_m: H * 0.02, cell_m: CS * 0.02, gw: GW, gh: GH, rows };
      },
      setZones: function (z) { return setZonesM(z); },
      goPlace: function (p) { goPlace(p); }, placeCheck: function () { return placeCheck(); },   // saved places (places.js)
      getState: function () {
        return {
          T: T, active: active, estop: estop, cordIn: cordIn,
          user: user, people: people, hits: hits, bat: bat,
          mode: mode, parkTh: parkTh, time: time, path: path,
          goal: goal, manualDrive: manualDrive, alertT: alertT, deskH: deskH
        };
      },
      setUser: function (v) { user.x = v.x; user.y = v.y; },
      setEstop: function (v) { estop = v; },
      setCord: function (v) { cordIn = v; },
      setManualDrive: function (v) { manualDrive = v; },
      setStatusText: function (s) { els['st'].textContent = s; },
      getStatusText: function () { return els['st'].textContent; },
      clickGo: function () { els['go'].onclick(); },
      setFollowing: function (on) { following = !!on; },
      clickBack: function () { els['back'].onclick(); },
      clickStop: function () { els['stop'].onclick(); },
      clickLearn: function () { els['learn'].onclick(); }
    };
  `;
  return new Function(wrapped)();
}

function httpJson(method, urlStr, token, body) {
  return new Promise((resolve, reject) => {
    const u = new URL(urlStr);
    const payload = body === undefined ? null : Buffer.from(JSON.stringify(body));
    const req = http.request({
      hostname: u.hostname, port: u.port, path: u.pathname, method,
      headers: {
        'Authorization': 'Bearer ' + token,
        'Content-Type': 'application/json',
        ...(payload ? { 'Content-Length': payload.length } : {})
      }
    }, (res) => {
      res.on('error', reject);
      let chunks = '';
      res.on('data', (c) => chunks += c);
      res.on('end', () => {
        let parsed = null;
        try { parsed = chunks ? JSON.parse(chunks) : null; } catch (_) {}
        resolve({ status: res.statusCode, body: parsed });
      });
    });
    req.on('error', reject);
    // A hung bridge must not leak a socket per poll: abort after HTTP_TIMEOUT_MS of inactivity.
    req.setTimeout(HTTP_TIMEOUT_MS, () => req.destroy(new Error('http timeout')));
    if (payload) req.write(payload);
    req.end();
  });
}

function createRuntime({ camLead = 2,
  io, bridgeUrl, token, hz = 60,
  dataDir = process.env.MAXDESK_DATA_DIR || path.join(os.homedir(), '.maxdesk'),   // room map + no-go zones
  nowMs = () => Date.now(),
  statePushMs = 100, pollMs = 100, staleBridgeMs = 2000,   // 100 ms: a Stop reaches the wheels within ~0.1 s plus Wi-Fi
  autoLoop = true,   // false: the caller runs tickOnce/pollNow itself (tests that step a fake world in lockstep)
  bay = {},   // bay watch options (bay_watch.js); null turns it off. Only used with real sensors (hardware input).
  batteryLogFile,    // where the battery graph is saved (default <dataDir>/battery-log.json; null = memory only)
  wheelEventsFile,   // where the Wheel problems history is saved (default <dataDir>/wheel-events.json; null = memory only)
  officeMap = null,  // the office map file made by tools/pi_bench.js --map (office_pose.js); null = the app's own room map
  spaces = null,     // { list, current, pick(name) }: the recorded maps to choose from in the app (spaces.js)
  blackBoxDir,       // default <dataDir>/blackbox
  officeSync = false, // tests: do the office map's work in this thread
  onSimCommand = null,   // the dry run: app commands for its pretend room (sim_me, sim_strangers)
  blackBox = true,   // record the last 60 s and save it to <dataDir>/blackbox when something goes wrong (black_box.js)
  expectedModules = (process.env.MAXDESK_MODULES || 'FL,FR,RL,RR').split(',').map(x => x.trim()).filter(Boolean)   // the hardware check expects these
} = {}) {
  if (!io) throw new Error('io is required');
  if (!bridgeUrl) throw new Error('bridgeUrl is required');
  // Same computer as the bridge: use its pairing key (bridge/pairing.js) unless one is passed in.
  if (!token) token = process.env.SUMMON_TOKEN || '';
  if (!token && dataDir !== null) { try { token = fs.readFileSync(path.join(dataDir, 'bridge-token.txt'), 'utf8').trim(); } catch (_) {} }
  if (!token) throw new Error('token is required (pass one, set SUMMON_TOKEN, or start the bridge once so it makes bridge-token.txt)');
  if (!Number.isFinite(hz) || hz <= 0) throw new Error('hz must be positive');

  global.localStorage = createStorage(dataDir);
  const roomWas = globalThis.MAXDESK_ROOM;
  if (officeMap) globalThis.MAXDESK_ROOM = 'office';   // the app's big room (32 x 20 m): the office map goes in it
  let sim; try { sim = loadSim(); } finally { globalThis.MAXDESK_ROOM = roomWas; }
  const slew = createSlewLimiter();
  const jam = createJamDetector(), stuckWatch = createStuckWatch();   // stuckWatch: pushing against something the LiDAR can't see
  let stuck = null, driven = false;
  const lowSight = createLowSight({ from: [DESK_CAMERA.x, DESK_CAMERA.y] }); let lastCamSeq;   // low things in the camera's picture
  // Each wheel's direction / speed / state for the app, and the saved list of wheel problems (wheel_watch.js).
  const batteryLog = createBatteryLog({ file: batteryLogFile !== undefined ? batteryLogFile : dataDir !== null ? path.join(dataDir, 'battery-log.json') : null });
  const wheelFile = wheelEventsFile !== undefined ? wheelEventsFile : dataDir !== null ? path.join(dataDir, 'wheel-events.json') : null;
  const wheelWatch = createWheelWatch({ file: wheelFile });
  let lastMods = null, lastBattery = null, realWheels = null;   // realWheels: { mods, at } from setRealWheels()   // lastBattery: io.readBattery(), for the app's volts display
  // Straighten on start (2026-12-10): before the first drive, and again after an e-stop is released, every wheel
  // turns to straight ahead with the drive off (pi_io straighten()), for up to STRAIGHT_MAX_S, and any that don't
  // get there are reported (app status + Wheel problems). Then driving goes on as usual.
  const STRAIGHT_MAX_S = 2;
  let straightenT = typeof io.straighten === 'function' ? 0 : null;   // null = not straightening
  const hw = createHardwareMonitor(expectedModules);
  let hwCheckT = 0, hwState = { blocked: false, text: '' };
  // Bumpers (crash detection): sides pressed last tick, and whether the "can't read the bumpers" alert is showing.
  let bumpPrev = {}, bumpFaultShown = false;
  // What the app shows about the desk's own safety checks (null = not fitted / no reading yet).
  const safety = { bumpers: null, bumpers_ok: true, bay: null, backing_out: false };
  // Bay watch: someone sitting at the desk = no motion; an empty chair pushed in = back straight away from it first.
  const bayWatch = bay ? createBayWatch({ deskHalfFwd: DESK_HALF_FWD - 0.03, deskHalfLeft: DESK_HALF_LEFT - 0.03, ...bay }) : null;
  let bayRays = null, bayAlertShown = false, backOutS = 0;
  const BACK_OUT_MPS = 0.15, BACK_OUT_MAX_S = 6;
  const BUMP_SIDES = ['front', 'back', 'left', 'right'];
  // Unit vector of each side in the desk's own frame (+x forward, +y left).
  const BUMP_DIR = { front: [1, 0], back: [-1, 0], left: [0, 1], right: [0, -1] };
  // Hardware input: an IO that drives real motors (pi_io.js) also feeds the brain real sensors instead of its pretend room.
  const hwMode = !!io.isHardware;
  if (hwMode) sim.setHardwareInput(true);
  // Office map: the position and the walls come from it instead of from the brain's own map (office_pose.js).
  const office = officeMap && hwMode ? createOfficeLink({ file: officeMap, room: sim.roomSize(), sync: officeSync }) : null;
  if (office) sim.hwOfficeMap(true);   // lost until it has found itself
  let officeOdom = null, rampList = [];   // the drawn ramps, metres, y up (the room's own y runs down)
  // Saved places (places.js): with the office map they sit next to it and wait until it is loaded; else in the app's own room.
  let places = office ? null : createPlaces({ file: dataDir === null ? null : path.join(dataDir, 'room-places.json') });
  function officeStep() {              // every tick: pass on whatever the map side has worked out since
    const r = office.poll(officeOdom, nowMs() / 1000); if (!r) return;
    if (!places && r.cells) places = openMapPlaces(officeMap);
    if (r.plan) { const w = shortWalls(r.plan), up = ramps(r.plan); sim.hwBarriers(w); sim.hwRamps(up); rampList = up.map(([x0, y0, x1, y1, axis]) => ({ x0, y0: -y1, x1, y1: -y0, axis })); console.log(`Office map: ${w.length} short walls from the drawn floor plan (clear panels, low rail) block the desk; ${up.length} ramps are crossed straight.`); }
    if (r.cells) sim.hwMapCells(openRamps(r.cells, sim.roomSize(), rampList));
    if (r.home) sim.hwHome(r.home.x, r.home.y);
    if (r.lost) sim.hwLost();
    if (r.pose) sim.hwPose(r.pose.x, r.pose.y, r.pose.th);
    if (r.help) sim.hwLost(r.help);
  }
  let lastPose = null, lastScanSeq, lidarAgeMs = Infinity, batT = 0, lastUpSeq, upAgeMs = null;   // upAgeMs null = no upper LiDARs
  let viewLow = null, viewHigh = null, lastViewMs = -Infinity;   // the last real scans, for the app's LiDAR view
  // Walls where the LiDARs really hit them, in 5 cm cells, sent with the room plan so the app draws them in the right place.
  const surfaceMap = createSurfaceMap();
  // Wheel check from the app (wheel_check.js): steer each wheel round, drive slowly forward and back, report per wheel.
  const wheelCheck = createWheelCheck();
  // Follow mode (follow.js): the LiDARs track people (person_tracker.js, only while it's on, 10 times a second), the
  // phone's own motion says which one is you, and the desk is summoned after you as you walk.
  const tracker = createPersonTracker(), follow = createFollow();
  let followTick = 0, wallMap = null, wallMapAt = -1e9;
  // Points on the room's own outer walls aren't people. (Not the map's furniture cells: the map soon stores someone
  // standing still as furniture, and they'd vanish. Chairs fade out in the tracker instead.)
  function isWall(x, y) {
    if (!wallMap) return false;
    return x < 0.15 || y < 0.15 || x > wallMap.width_m - 0.15 || y > wallMap.height_m - 0.15;
  }
  const lowPoints = hits => (hits || []).filter(h => h && h.hit && h.type === 'obstacle').map(h => ({ x: h.x * PX, y: h.y * PX }));
  function followStep(s) {
    if (sim.setFollowing) sim.setFollowing(follow.on);
    if (!follow.on || ++followTick % 6) return;
    const t = nowMs() / 1000, desk = { x: s.T.x * PX, y: s.T.y * PX };
    if (t - wallMapAt > 1) { wallMapAt = t; try { const m = sim.getMap(); wallMap = m && m.width_m > 0 && m.height_m > 0 ? { width_m: m.width_m, height_m: m.height_m } : null; } catch (_) { wallMap = null; } }
    tracker.update(lowPoints(s.hits), t, desk, follow.targetId !== null ? new Set([follow.targetId]) : null, isWall);
    const r = follow.step(tracker.tracks(), desk, t);
    if (r.stopDesk) sim.clickStop();
    else if (r.summon) { sim.setUser({ x: r.summon.x / PX, y: r.summon.y / PX, r: 13 }); sim.clickGo(); }
  }
  const WHEEL_CHECK_ROOM_M = 0.6;
  let estopNow = false;   // the latest e-stop reading, for commands
  // "Why did it stop?" for the app (stop_reason.js): a stop stays shown until the desk drives again (or 30 s), a
  // wait for 3 s after it clears, so a one-tick event like a jam doesn't just flash.
  let why = null, whyAtMs = 0, lastJamText = '';   // the drive part needs this much room all round (it moves ~35 cm), else it is skipped
  const MAP_PUSH_MS = 1200; let lastMapPushMs = -Infinity;   // the room plan for the app, as often as the browser simulator sends it
  let lidarUnits = null;   // per-unit LiDAR status (lidar_bus.js units()) for the app; null = not available
  // Black box: what the desk did over the last minute, saved when something goes wrong (view: tools/blackbox_viewer.html).
  const bb = blackBox && dataDir !== null ? createBlackBox({ dir: blackBoxDir || path.join(dataDir, 'blackbox'), nowMs }) : null;
  const BAD_TRIPS = new Set(['jam', 'hardware', 'e-stop', 'blocked', 'cord']);
  let bbPrev = { estop: false, hw: false, stale: false, lost: false, status: '', trip: null }, bbExtras = null, bbExtrasT = 0;
  function blackBoxStep(dt, out, mods, flags) {
    if (!bb) return;
    try {
      const s = sim.getState(), status = sim.getStatusText();
      if ((bbExtrasT -= dt) <= 0) { bbExtrasT = 0.5; bbExtras = sim.getExtras(); }
      const loc = bbExtras && bbExtras.localization || {}, trip = bbExtras && bbExtras.trips && bbExtras.trips[0];
      bb.record({
        x: +(s.T.x * PX).toFixed(3), y: +(s.T.y * PX).toFixed(3), th: +s.T.th.toFixed(3),   // map metres, y down (as the floor plan)
        vx: +(s.T.vx * PX).toFixed(3), vy: +(s.T.vy * PX).toFixed(3), w: +s.T.w.toFixed(3),
        out, mode: s.mode, active: !!s.active, loc: loc.state || '', estop: flags.estop, cord: flags.cord, bridge: flags.fresh,
        lidarMs: Number.isFinite(lidarAgeMs) ? Math.round(lidarAgeMs) : null, hw: !!hwState.blocked, bat: +(+s.bat.r).toFixed(1),
        m: Array.isArray(mods) ? mods.map(m => [m.name, r1(m.angleDeg), r2(m.driveCmdMps), r2(m.driveMps), r1(m.driveAmps), r1(m.steerErrDeg), r1(m.steerAmps), r1(m.driveTempC), r1(m.turnTempC), r1(m.busVolts)]) : null
      });
      // Built only when the black box keeps a keyframe (once a second), not every tick (2026-12-10: was ~5 % of the Pi's CPU).
      if (Array.isArray(s.hits)) bb.keyframe(() => s.hits.filter((_, i) => i % 2 === 0).map(h => [+(h.x * PX).toFixed(2), +(h.y * PX).toFixed(2)]));
      if (status !== bbPrev.status) { bb.event(status); bbPrev.status = status; }
      // What counts as "something went wrong": a rising edge, so one incident is one trigger.
      if (flags.estop && !bbPrev.estop) bb.trigger('E-stop');
      if (hwState.blocked && !bbPrev.hw) bb.trigger('hardware problem');
      if (flags.stale && !bbPrev.stale) bb.trigger('LiDAR stopped sending');
      if (loc.lost && !bbPrev.lost) bb.trigger('lost position');
      if (trip && trip.id !== bbPrev.trip) { if (bbPrev.trip !== null && BAD_TRIPS.has(trip.outcome)) bb.trigger('trip ended: ' + trip.outcome); bbPrev.trip = trip.id; }
      if (bbPrev.trip === null) bbPrev.trip = trip ? trip.id : undefined;
      Object.assign(bbPrev, { estop: flags.estop, hw: !!hwState.blocked, stale: flags.stale, lost: !!loc.lost });
    } catch (_) {}   // the recorder must never disturb the control loop
  }
  const r1 = v => Number.isFinite(v) ? +v.toFixed(1) : null, r2 = v => Number.isFinite(v) ? +v.toFixed(2) : null;
  function feedSensors(dt) {
    // Odometry: hand over only the change since last tick, in the desk's frame. The brain's position is LiDAR-corrected
    // and the wheels' is not, so passing the wheels' absolute position would undo every correction.
    let p = null;
    try { p = io.readPose(); } catch (_) {}
    if (p && [p.x, p.y, p.theta].every(Number.isFinite)) {
      if (lastPose) {
        const dxF = p.x - lastPose.x, dyF = p.y - lastPose.y, h = lastPose.theta + Math.PI / 2;   // heading of desk-forward
        const c = Math.cos(h), sn = Math.sin(h);
        sim.hwOdometry(c * dxF + sn * dyF, -sn * dxF + c * dyF, wrapPi(p.theta - lastPose.theta));
      }
      lastPose = p;
      officeOdom = { x: p.x, y: p.y, h: p.theta + Math.PI / 2 };
    }
    // LiDAR: a new scan goes to the brain without the returns that land on the desk itself.
    let l = null;
    try { l = io.readLidar(); } catch (_) {}
    if (l && Array.isArray(l.rays) && Number.isFinite(l.ageMs)) {
      lidarAgeMs = l.ageMs;
      viewLow = l.rays;
      if (l.seq !== lastScanSeq) {
        lastScanSeq = l.seq;
        stuck = !p || (office && office.lost) ? null : stuckWatch.scan(nowMs() / 1000, l.rays.filter(r => r[4] && !(Math.abs(r[2]) <= DESK_HALF_FWD && Math.abs(r[3]) <= DESK_HALF_LEFT)).map(r => [r[2], r[3]]), p);
        bayRays = l.rays;
        let rays = l.rays.filter(r => !(r[4] && Math.abs(r[2]) <= DESK_HALF_FWD && Math.abs(r[3]) <= DESK_HALF_LEFT));
        let mapRays = rays;
        if (rampList.length && !office.lost) {   // a ramp is not a wall: ramp_sight.js
          const T = sim.getState().T, at = { x: T.x * PX, y: -T.y * PX, h: Math.PI / 2 - T.th };
          mapRays = tipped(at, rampList) ? null : offRamp(rays, at, rampList); rays = dropRamp(rays, at, rampList);
        }
        if (office && officeOdom && mapRays) office.push(mapRays, officeOdom, nowMs() / 1000);
        sim.hwScan(rays);
      }
    } else { lidarAgeMs = Infinity; viewLow = null; }
    // The LiDARs under the desk top, if fitted: obstacles at desk-top height (tables, counters) for the planner only.
    let u = null;
    if (typeof io.readLidarUpper === 'function') { try { u = io.readLidarUpper(); } catch (_) { u = { rays: [], ageMs: Infinity }; } }
    if (u && Array.isArray(u.rays)) {
      upAgeMs = Number.isFinite(u.ageMs) ? u.ageMs : Infinity;
      viewHigh = Number.isFinite(u.ageMs) ? u.rays : null;
      if (u.seq !== lastUpSeq && Number.isFinite(u.ageMs)) {
        lastUpSeq = u.seq;
        sim.hwUpperScan(u.rays.filter(r => !(r[4] && Math.abs(r[2]) <= DESK_HALF_FWD && Math.abs(r[3]) <= DESK_HALF_LEFT)));
      }
    } else { upAgeMs = null; viewHigh = null; }
    let cam = null;
    if (typeof io.readCamera === 'function') { try { cam = io.readCamera(); } catch (_) {} }
    if (cam && Array.isArray(cam.pts) && cam.seq !== lastCamSeq && cam.ageMs < 500 && !(office && office.lost)) {
      if (lastCamSeq === undefined) sim.hwCamLead(camLead);   // a camera is fitted: drive the side it looks out of first, where there is room
      lastCamSeq = cam.seq; const T = sim.getState().T, at = { x: T.x * PX, y: -T.y * PX, h: Math.PI / 2 - T.th };
      if (!tipped(at, rampList) && lowSight.step(cam.pts, at, nowMs() / 1000, l && Array.isArray(l.rays) ? l.rays.filter(r => r[4]).map(r => [r[2], r[3]]) : [])) sim.hwLowThings(offRamp(lowSight.cells().map(p => [0, 0, p[0], p[1], 1]), { x: 0, y: 0, h: 0 }, rampList).map(q => [q[2], -q[3]]));   // a drawn ramp is not a thing
    }
    // Each LiDAR's own status, so the app can say WHICH one stopped (the ages above are the oldest of each layer).
    let lu = null;
    if (typeof io.readLidarUnits === 'function') { try { lu = io.readLidarUnits(); } catch (_) { lu = null; } }
    lidarUnits = Array.isArray(lu) && lu.length ? lu : null;
    if (office) officeStep();
    if ((batT -= dt) <= 0) { batT = 1; try { lastBattery = io.readBattery(); sim.hwBattery(lastBattery); } catch (_) {} }
  }
  let connected = false;
  let lastStatePush = 0;
  let lastPoll = 0;
  let lastBridgeOk = 0;
  let timer = null;
  let running = false;
  let hwEstopLatched = false;   // we set the sim e-stop because the hardware one was engaged
  let hwCordPlugged = null;     // last hardware cord state pushed into the sim (null = never read)

  async function healthCheck() {
    try {
      const r = await httpJson('GET', bridgeUrl + '/v1/health', token);
      return r.status === 200 && r.body && r.body.ok === true;
    } catch (_) { return false; }
  }

  function lidarDots(s) {
    const hits = s.hits.filter(h => h && h.hit && Number.isFinite(h.x) && Number.isFinite(h.y));
    const step = Math.max(1, Math.ceil(hits.length / 240)), out = [];
    for (let i = 0; i < hits.length; i += step) {
      const h = hits[i], dx = h.x - s.T.x, dy = h.y - s.T.y;
      out.push({ angle: +((((Math.atan2(dy, dx) - s.T.th) * 180 / Math.PI) % 360 + 540) % 360 - 180).toFixed(1),
        range: +(Math.hypot(dx, dy) * PX).toFixed(3), type: h.type === 'person' ? 'person' : 'obstacle' });
    }
    return out;
  }

  async function pushStateNow() {
    const s = sim.getState();
    // The LiDARs' own points for the app's LiDAR view (real desk only, at most twice a second): each hit as angle and
    // range from its unit, the unit's spot, and its layer, in the brain's desk frame (deskToWorld: local = (-left, -fwd)).
    let lidarView;
    if (hwMode && (viewLow || viewHigh) && nowMs() - lastViewMs >= 500) {
      lastViewMs = nowMs(); lidarView = [];
      for (const [rays, layer] of [[viewLow, 'low'], [viewHigh, 'high']]) {
        if (!Array.isArray(rays)) continue;
        for (const r of rays) {
          if (!r || !r[4]) continue;
          const lox = -r[1], loy = -r[0], dx = -r[3] - lox, dy = -r[2] - loy, d = Math.hypot(dx, dy);
          if (!(d > 0)) continue;
          lidarView.push({ angle: +(Math.atan2(dy, dx) * 180 / Math.PI).toFixed(2), range: +d.toFixed(3), ox: +lox.toFixed(3), oy: +loy.toFixed(3), layer });
        }
      }
    }
    const payload = {
      time: s.time, mode: s.mode, status: sim.getStatusText(), severity: 'info',
      active: !!s.active, estop: !!s.estop,
      pose: { x: +(s.T.x * PX).toFixed(3), y: +(s.T.y * PX).toFixed(3), theta: +s.T.th.toFixed(3) },
      user: { x: +(s.user.x * PX).toFixed(3), y: +(s.user.y * PX).toFixed(3) },
      battery: { robot_pct: +s.bat.r.toFixed(1), ups_pct: +s.bat.a.toFixed(1),
        ...(lastBattery && Number.isFinite(lastBattery.volts) ? { robot_volts: lastBattery.volts } : {}) },
      charging: false,
      cord: { plugged: !!s.cordIn, interlock_on: true, breakaways: 0 },
      dock_type: 'manual', desk_height_cm: Math.round(s.deskH * 100),
      alert: s.alertT > 0, explored_pct: 0, remembered_cells: 0,
      people: s.people.map(p => ({
        x: +(p.x * PX).toFixed(2), y: +(p.y * PX).toFixed(2), settled: !!p.settled
      })),
      ...sim.getExtras(),   // keep-out zones, battery plan, alert text, trip log
      ...(places ? { places: places.list() } : {}),
      ...(lidarView ? { lidar_view: lidarView } : {}),
      // The plan's live LiDAR dots (the browser simulator sends these too): angle from the desk's heading and range from
      // its centre, so the app places each dot exactly. At most ~240 points, to keep the 10-a-second update small.
      ...(Array.isArray(s.hits) && s.hits.length ? { lidar: lidarDots(s) } : {}),
      ...(lastMods ? { wheels: wheelWatch.wheels(lastMods) } : {}), wheel_events: wheelWatch.events(), wheel_check: wheelCheck.json(), stop_reason: why, follow: follow.json(), pretend_room: !!onSimCommand,
      // Battery graph and time left (battery_log.js): one point a minute, 3 hours.
      battery_log: (batteryLog.add(+s.bat.r, lastBattery && lastBattery.volts), batteryLog.json()),
      // Closest gap between the desk's outline and anything the LiDARs see, for the app (clearance.js). Display only.
      closest: (surfaceMap.add(s.hits, PX), closestGap(s.hits, s.T, { pxToM: PX, halfFwd: DESK_HALF_FWD - 0.03, halfLeft: DESK_HALF_LEFT - 0.03 })),
      safety: { ...safety,
        lidar_ms: hwMode && Number.isFinite(lidarAgeMs) ? Math.round(lidarAgeMs) : null,
        upper_lidar_ms: upAgeMs === null ? null : Number.isFinite(upAgeMs) ? Math.round(upAgeMs) : -1,   // -1 = fitted, never heard
        // Per LiDAR (real desk only): ms since its last scan (-1 = never heard), points in that scan, how many of them
        // fall in its ignore sectors, and its last error. Left out in the simulator and when the io can't say.
        ...(hwMode && lidarUnits ? { lidars: lidarUnits.map(u => ({ name: String(u.name), layer: u.layer === 'high' ? 'high' : 'low',
          ms: Number.isFinite(u.ageMs) ? Math.max(0, Math.round(u.ageMs)) : -1, points: Math.max(0, u.points | 0),
          ignored: Math.max(0, u.ignored | 0), error: u.error ? String(u.error).slice(0, 200) : null })) } : {}) }
    };
    try {
      const r = await httpJson('POST', bridgeUrl + '/v1/sim/state', token, payload);
      if (r.status === 200) lastBridgeOk = nowMs();
      // The room plan: without it the app drew the bridge's own idle practice room (only the part seen from its dock).
      if (r.status === 200 && nowMs() - lastMapPushMs >= MAP_PUSH_MS) {
        lastMapPushMs = nowMs();
        try { const m = sim.getMap(); await httpJson('POST', bridgeUrl + '/v1/sim/map', token, { ...m, surface: office ? office.surface() : surfaceMap.json(m), ...(office && office.plan() ? { plan: office.plan() } : {}), ...(spaces ? { spaces: { list: spaces.list, current: spaces.current } } : {}) }); } catch (_) {}
      }
      return r.status === 200;
    } catch (_) { return false; }
  }

  function applyCommand(c) {
    if (!c || typeof c.type !== 'string') return;
    // Anything else that moves (or stops) the desk ends follow mode.
    if (follow.on && ['summon', 'return', 'stop', 'drive', 'learn', 'place_go'].includes(c.type)) follow.stop(c.type === 'stop' ? 'Follow stopped (Stop pressed).' : 'Follow stopped: you gave the desk another job.');
    if (c.type === 'follow') {
      if (c.on) { tracker.reset(); follow.start(nowMs() / 1000); }
      else if (follow.on) { follow.stop('Follow stopped.'); sim.clickStop(); }
    } else if (c.type === 'follow_pick') follow.pick(Number(c.id), nowMs() / 1000);
    else if (c.type === 'phone_motion') follow.phone(c.walking === null ? null : !!c.walking, nowMs() / 1000);
    else if (c.type.startsWith('sim_')) { if (onSimCommand) onSimCommand(c); }   // the dry run's pretend people
    else if (c.type === 'summon') {
      sim.setUser({ x: c.x / PX, y: c.y / PX, r: 13 });
      sim.clickGo();
    } else if (c.type === 'return') sim.clickBack();
    else if (c.type.startsWith('place_')) placeCommand(c);
    else if (c.type === 'stop') { sim.clickStop(); wheelCheck.abort('Stop pressed'); }
    else if (c.type === 'wheel_check') {
      const s = sim.getState();
      if (typeof io.steerAll !== 'function' || typeof io.driveStraight !== 'function') wheelCheck.refuse('This setup cannot steer the wheels on its own (no wheel control).');
      else if (s.active || Math.hypot(s.T.vx, s.T.vy) * PX > 0.03 || Math.abs(s.T.w) > 0.05) wheelCheck.refuse('Not while the desk is moving: stop it first.');
      else if (estopNow) wheelCheck.refuse('Release the e-stop first.');
      else {
        const g = closestGap(s.hits, s.T, { pxToM: PX, halfFwd: DESK_HALF_FWD - 0.03, halfLeft: DESK_HALF_LEFT - 0.03 });
        wheelCheck.start(!g || g.gap_m > WHEEL_CHECK_ROOM_M);
      }
    }
    else if (c.type === 'space') {   // the desk was moved to another space by hand: never while it is driving
      const s = sim.getState(), still = !s.active && !follow.on && Math.hypot(s.T.vx, s.T.vy) * PX < 0.03 && Math.abs(s.T.w) < 0.05;
      if (spaces && still && c.name !== spaces.current && spaces.list.includes(c.name)) { sim.clickStop(); spaces.pick(c.name); }
    }
    else if (c.type === 'learn') sim.clickLearn();
    else if (c.type === 'blackbox') { if (bb) bb.trigger('saved from the app'); }
    else if (c.type === 'wheels_clear') wheelWatch.clear();
    else if (c.type === 'wheel_reset') { wheelWatch.reset(String(c.name || '')); if (why && /^(drive|steer|reverse)$/.test(why.kind)) why = null; }
    else if (c.type === 'cord') sim.setCord(!!c.plugged);
    else if (c.type === 'zones') sim.setZones(c.zones);
    else if (c.type === 'unseen_clear') sim.clearUnseen();
    else if (c.type === 'drive') sim.setManualDrive({
      enabled: true, x: c.x, y: c.y, turn: c.turn, speed: c.speed, car: !!c.car,
      lastCommandAt: Date.now()   // the sim's 750 ms deadman compares against Date.now(), not nowMs
    });
  }

  function placeCommand(c) {
    if (!places) return;
    if (c.type === 'place_go') { const p = places.get(c.name); if (p) sim.goPlace(p); return; }
    try {
      if (c.type === 'place_remove') { places.remove(c.name); return; }
      const s = sim.getState(), T = s.T, x = sim.getExtras();
      if (x.localization && x.localization.lost) return sim.setAlert('Not saved: I don\'t know where I am yet.');
      if (s.active || follow.on || Math.hypot(T.vx, T.vy) * PX > 0.03 || Math.abs(T.w) > 0.05) return sim.setAlert('Not saved: stop the desk first.');
      const why = sim.placeCheck();
      if (why === 'ramp') return sim.setAlert('Not saved: this is on a ramp, and I don\'t park there.');
      places.save(c.name, { x: T.x * PX, y: T.y * PX, th: T.th });
      if (/^Not saved/.test(x.alert_text)) sim.setAlert('');   // an earlier "Not saved" is no longer true
      if (why === 'tight') sim.setAlert(`Saved "${c.name}", but something is very close here, so I may not be able to park here by myself. Move the desk a bit further out and save it again.`);
    } catch (e) { console.error('Places:', e.message); sim.setAlert('Places: not saved (' + e.message + ').'); }
  }

  async function pollNow() {
    try {
      const r = await httpJson('GET', bridgeUrl + '/v1/sim/poll', token);
      if (r.status !== 200 || !r.body) return false;
      lastBridgeOk = nowMs();
      const cmds = Array.isArray(r.body.commands) ? r.body.commands : [];
      for (const c of cmds) applyCommand(c);
      return true;
    } catch (_) { return false; }
  }

  function bridgeFresh() {
    return connected && (nowMs() - lastBridgeOk) < staleBridgeMs;
  }

  let lastBrainMs = 0;
  /** Where the last step's time went (ms): the brain in total, and its big jobs. For tools/pi_dry_run.js. */
  function stepTiming() { const p = sim.getPerf ? sim.getPerf() : {}; return { brain: lastBrainMs, position: p.loc || 0, mapRebuild: p.field || 0, route: p.plan || 0, mapping: p.map || 0 }; }
  async function tickOnce(dt) {
    if (dt <= 0) return;
    // out = what went to the wheels this tick and why, for the black box.
    let out = 'idle', mods = null; driven = false;
    const flags = { estop: false, cord: false, fresh: true, stale: false };
    try {
      const fresh = bridgeFresh(); flags.fresh = fresh;
      let estop;
      try { estop = !!io.estopEngaged(); } catch (_) { estop = true; }   // unreadable e-stop = engaged
      flags.estop = estop; estopNow = !!estop;
      if (estop) { sim.setEstop(true); hwEstopLatched = true; }
      else if (hwEstopLatched) { sim.setEstop(false); hwEstopLatched = false; if (typeof io.straighten === 'function') straightenT = 0; }   // released: the sim left active=false, so no auto-resume
      // Cord: {plugged, interlock_on}. Plugged with interlock on = no wheel command. Unreadable = locked.
      let cordLocked;
      try {
        const c = io.readCord();
        cordLocked = !c || (!!c.plugged && !!c.interlock_on);
        if (c && hwCordPlugged !== !!c.plugged) { hwCordPlugged = !!c.plugged; sim.setCord(hwCordPlugged); }   // on change only, so bridge 'cord' commands still work
      } catch (_) { cordLocked = true; }
      flags.cord = cordLocked;
      // Per-module readings, if the IO has them (pi_io.js will; null/mock IO may not). null = this IO
      // doesn't report modules (no checks); a throw = it should but can't (the hardware check blocks).
      let modsErr = false;
      if (typeof io.readModules === 'function') { try { mods = io.readModules(); } catch (_) { modsErr = true; } }
      const ext = realWheels && nowMs() - realWheels.at < 1000 ? realWheels.mods : null;   // real wheels (bench) win
      if (ext) { wheelWatch.step(ext); lastMods = ext; }
      else if (Array.isArray(mods)) { wheelWatch.step(mods); lastMods = mods; }
      // Hardware check (hardware_check.js), twice a second: a module missing, an encoder not reading, low
      // voltage or a controller fault blocks all motion; the sim ends the trip and refuses new ones.
      if (hwMode) feedSensors(dt);
      hwCheckT -= dt;
      if ((mods || modsErr || hwMode) && hwCheckT <= 0) {
        hwCheckT = 0.5;
        if (mods || modsErr) hwState = hw.step(modsErr ? undefined : mods, 0.5);
        const lidarDead = hwMode && lidarAgeMs > LIDAR_FAULT_MS, upDead = hwMode && upAgeMs !== null && upAgeMs > LIDAR_FAULT_MS;
        sim.setHardwareFault(hwState.blocked ? (hwState.text || 'Hardware check failed')
          : lidarDead ? 'LiDAR not sending data: check its cable and power.'
          : upDead ? 'A LiDAR under the desk top is not sending data: check its cable and power.' : '');
      }
      const tu = performance.now(); sim.update(dt); lastBrainMs = performance.now() - tu;
      const s = sim.getState();
      followStep(s);
      const lidarStale = hwMode && (lidarAgeMs > LIDAR_HOLD_MS || (upAgeMs !== null && upAgeMs > LIDAR_HOLD_MS));   // never drive on an old picture of the room
      flags.stale = lidarStale;
      if (estop || !fresh || cordLocked || hwState.blocked || lidarStale) {
        out = 'stop:' + (estop ? 'e-stop' : !fresh ? 'bridge silent' : cordLocked ? 'cord' : hwState.blocked ? 'hardware' : 'lidar old');
        wheelCheck.abort(out.slice(5));
        io.stopAll(); slew.reset(); return;
      }
      if (mods) {
        const j = jam.step(mods, dt);
        if (j && j.kind === 'push' && sim.hwUnseen(Math.atan2(s.T.vy, s.T.vx))) { out = 'stop:push'; if (bb) bb.trigger('pushing against something unseen'); io.stopAll(); slew.reset(); return; }
        if (j) { out = 'stop:' + j.kind; lastJamText = j.text; wheelCheck.abort(j.text); if (j.kind !== 'push') wheelWatch.jammed(j.name, j.kind, j.text); sim.jamStop(j.text); if (bb) bb.trigger(j.text); io.stopAll(); slew.reset(); return; }
      }
      if (stuck) {   // stuck_watch.js
        const k = stuck; stuck = null;
        if (k.kind === 'slipping' && !office) sim.hwSlipped(k.odomX, k.odomY);   // with the office map, the map match puts the position right
        const done = k.turn ? !s.active && (sim.jamStop("Something I can't see is stopping me from turning. Clear around me, then try again.", 'unseen'), true) : sim.hwUnseen(-k.dir);
        if (done) { out = 'stop:push'; if (bb) bb.trigger('pushing against something unseen (' + k.kind + ')'); io.stopAll(); slew.reset(); return; }
      }
      if (straightenT !== null) {
        let r; try { r = io.straighten(); } catch (_) { r = { done: false, off: [] }; }
        straightenT += dt;
        if (!r.done && straightenT < STRAIGHT_MAX_S) { out = 'straighten'; slew.reset(); return; }
        straightenT = null;
        if (!r.done) {
          const list = r.off.map(o => o.name + (o.deg === null ? ' (no angle reading)' : ` at ${o.deg}°`)).join(', ');
          const text = `Wheels not all straight after ${STRAIGHT_MAX_S} s: ${list}. Check they turn freely by hand.`;
          for (const o of r.off) wheelWatch.note(o.name, 'not straight', text);
          if (sim.setAlert) sim.setAlert(text); else console.log(text);
        }
      }
      if (wheelCheck.running) {
        out = 'wheel check'; slew.reset();
        try { wheelCheck.step(io, dt); } catch (e) { wheelCheck.abort('wheel control failed'); io.stopAll(); }
        if (!wheelCheck.running) {   // just finished: into the history, wheels back straight
          const j = wheelCheck.json();
          wheelWatch.note('', 'check', j.summary);
          if (typeof io.straighten === 'function') straightenT = 0;
        }
        return;
      }
      // Bumpers (optional, io.readBumpers): a new press anywhere stops the desk at once, ends the trip and says
      // which side. While a side stays pressed the desk may only drive AWAY from it, without turning, so it can
      // be backed off a wall. Readings that throw = can't tell = no motion (fail closed). null = none fitted.
      let pressed = null;
      if (typeof io.readBumpers === 'function') {
        let b, bad = false;
        try { b = io.readBumpers(); } catch (_) { bad = true; }
        if (bad) {
          if (!bumpFaultShown) { bumpFaultShown = true; sim.jamStop('Bumper switches not reading: check their wiring.', 'hardware'); if (bb) bb.trigger('bumpers unreadable'); }
          safety.bumpers_ok = false; safety.bumpers = null;
          out = 'stop:bumpers unreadable'; io.stopAll(); slew.reset(); return;
        }
        bumpFaultShown = false;
        if (b) {
          pressed = BUMP_SIDES.filter(k => b[k]);
          safety.bumpers = pressed; safety.bumpers_ok = true;
          const fresh = pressed.filter(k => !bumpPrev[k]);
          bumpPrev = Object.fromEntries(pressed.map(k => [k, true]));
          if (fresh.length) {
            const where = fresh.join(' and ');
            sim.jamStop(`Bumped into something (${where} side). Stopped.`, 'bump');
            if (bb) bb.trigger('bump: ' + where);
            out = 'stop:bump'; io.stopAll(); slew.reset(); return;
          }
        } else bumpPrev = {};
      }
      const moving = Math.hypot(s.T.vx, s.T.vy) > 0.01 || Math.abs(s.T.w) > 0.01;
      // Bay watch (real sensors only): who or what is in the open bay on the side you sit at.
      const bayV = hwMode && bayWatch && bayRays ? bayWatch.step(bayRays, nowMs()) : null;
      safety.bay = bayV ? bayV.state : null; safety.backing_out = false;
      if (bayV && bayV.state !== 'chair') backOutS = 0;
      if (bayV && bayV.state === 'clear') bayAlertShown = false;
      if (bayV && bayV.state === 'person' && (moving || s.active)) {
        if (!bayAlertShown) { bayAlertShown = true; sim.jamStop("Someone is at the desk, so it won't drive. Summon it again once they've moved away.", 'person'); if (bb) bb.trigger('someone at the desk'); }
        out = 'stop:someone at desk'; io.stopAll(); slew.reset(); return;
      }
      // Driving by hand from the app with a chair pushed in: obey only moves straight out away from the chair (desk
      // forward, no turning, little sideways), so the rails never sweep the chair's base; hold anything else.
      if (bayV && bayV.state === 'chair' && moving && !s.active) {
        const v = toField(s.T.vx, s.T.vy, s.T.w), r = S.fieldToRobot(v.vx, v.vy, S.ioThetaToHeading(-s.T.th));
        if (!(r.vx > 0.02 && Math.abs(r.vy) <= 0.3 * r.vx && Math.abs(v.omega) <= 0.05)) {
          if (!bayAlertShown) { bayAlertShown = true; sim.jamStop('A chair is under the desk: it can only drive straight away from it until the chair is clear.', 'chair'); }
          out = 'stop:chair in bay (manual)'; io.stopAll(); slew.reset(); return;
        }
      } else if (bayV && bayV.state === 'chair' && (moving || s.active)) {
        // Slide out from over the chair: straight toward the desk's forward (away from the open side), slowly, so
        // the chair leaves through the opening instead of being swept by the rails. Then the trip carries on.
        if (!bayV.rearClear || backOutS > BACK_OUT_MAX_S) {
          if (!bayAlertShown) {
            bayAlertShown = true;
            sim.jamStop(bayV.rearClear ? "Couldn't back away from the chair under the desk. Pull the chair out and summon again."
              : 'A chair is under the desk and there is no room to back away from it. Pull the chair out and summon again.', 'chair');
            if (bb) bb.trigger('chair under the desk');
          }
          out = 'stop:chair in bay'; io.stopAll(); slew.reset(); return;
        }
        backOutS += dt;
        const f = S.robotToField(BACK_OUT_MPS, 0, S.ioThetaToHeading(-s.T.th));
        const o = slew.step(f.vx, f.vy, 0, dt);
        io.writeWheels(o.vx, o.vy, o.omega, -s.T.th);
        safety.backing_out = true;
        out = 'backing away from chair'; return;
      }
      if (moving || s.active) {
        const v = toField(s.T.vx, s.T.vy, s.T.w);
        const o = slew.step(v.vx, v.vy, v.omega, dt);
        if (pressed && pressed.length) {
          const r = S.fieldToRobot(o.vx, o.vy, S.ioThetaToHeading(-s.T.th));
          const into = pressed.some(k => r.vx * BUMP_DIR[k][0] + r.vy * BUMP_DIR[k][1] > 0.02);
          if (into || Math.abs(o.omega) > 0.05) { out = 'stop:bumper held'; io.stopAll(); slew.reset(); return; }
        }
        io.writeWheels(o.vx, o.vy, o.omega, -s.T.th);   // + the heading the brain believes (IO convention: theta = -sim th)
        out = 'drive'; driven = true; stuckWatch.command(nowMs() / 1000, o.vx, o.vy, o.omega);
      } else { io.stopAll(); slew.reset(); }
    } catch (e) {
      out = 'stop:error';
      slew.reset();
      try { io.stopAll(); } catch (_) {}   // any failure in the tick leaves the wheels stopped
      if (bb) bb.trigger('control loop error: ' + (e && e.message || e));
    } finally {
      if (!driven) { stuckWatch.reset(); stuck = null; }
      const r = stopReason(out, { hwText: hwState && hwState.text, jamText: lastJamText });
      if (r) { why = r; whyAtMs = nowMs(); }
      else if (why && (out === 'drive' || nowMs() - whyAtMs > (why.level === 'stop' ? 30000 : 3000))) why = null;
      blackBoxStep(dt, out, mods, flags);
    }
  }

  // Network calls run beside the control loop, one of each in flight at a time: a slow or hung
  // request must never hold up the wheel update (the stale-bridge check stops the wheels instead).
  let pushing = false, polling = false;
  async function loop() {
    if (!running) return;
    const t = nowMs();
    if (!pushing && t - lastStatePush >= statePushMs) {
      lastStatePush = t; pushing = true;
      pushStateNow().catch(() => {}).finally(() => { pushing = false; });
    }
    if (!polling && t - lastPoll >= pollMs) {
      lastPoll = t; polling = true;
      pollNow().catch(() => {}).finally(() => { polling = false; });
    }
    await tickOnce(1 / hz);
  }

  return {
    async start() {
      const ok = await healthCheck();
      if (!ok) { connected = false; io.stopAll(); return false; }
      connected = true;
      lastBridgeOk = nowMs();
      running = true;
      if (!timer && autoLoop) timer = setInterval(() => { loop().catch(() => {}); }, Math.round(1000 / hz));
      return true;
    },
    stop() {
      running = false; connected = false;
      if (timer) { clearInterval(timer); timer = null; }
      io.stopAll();
      try { sim.saveMap(); } catch (_) {}   // the sim also saves every 10 s; this catches the last few
      try { if (bb && bb.pending) bb.flush(); } catch (_) {}   // an incident still recording its last seconds: save it now
    },
    get connected() { return connected; },
    get followOn() { return follow.on; },
    get sim() { return sim; },
    get office() { return office; },
    closeOffice() { return office ? office.close().catch(e => console.log('Office map: not saved: ' + e.message)) : Promise.resolve(); },   // after stop()
    get hardware() { return { ...hwState, lidarAgeMs, hwMode }; },
    get blackBox() { return bb; },
    // Bench setup (2026-12-10): the real modules' state from the roboRIO (mirror_link.py -> bridge -> pi_dry_run.js),
    // in readModules() form. While fresh (< 1 s) the app's Wheels panel and Wheel problems show these, not the IO's.
    setRealWheels(mods) { realWheels = Array.isArray(mods) && mods.length ? { mods, at: nowMs() } : null; },
    tickOnce, pollNow, pushStateNow, healthCheck, stepTiming
  };
}

module.exports = { createRuntime, createStorage };