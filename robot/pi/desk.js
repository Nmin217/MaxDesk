#!/usr/bin/env node
'use strict';
/**
 * Start the real desk on the Pi: the phone bridge, then the desk software with the real SPARK MAXes (CAN), the four
 * LiDARs (USB) and the safety switches (GPIO). This is what auto-start (systemd/maxdesk.service) runs.
 *
 *   node robot/pi/desk.js            the real desk
 *   node robot/pi/desk.js --sim      every part in pretend mode (SPARKs, LiDARs, switches): a smoke test, no hardware
 *
 * Settings: defaults below, overridden by ~/.maxdesk/desk.json (or $MAXDESK_DATA_DIR/desk.json) if it exists, e.g.
 *   { "frame": "new",   (frames.js: "new" = 43-3/8 x 30 in, the default; "current" = the earlier 48 x 30 in plan)
 *     "can": { "iface": "can0", "firmware": 25 },
 *     "modules": [ { "name": "FL", "driveId": 1, "turnId": 2, "angleOffsetDeg": -90 }, ... ],
 *     "pins": { "front": 5, "back": 6, "left": 12, "right": 26, "estop": 27, "cord": 4 },
 *     "lidars": [ { "name": "low_fl", "port": "/dev/lidar_low_fl", "layer": "low", "x": -0.254, "y": 0.572, "yaw": 0 }, ... ],
 *     "lidarBaud": 460800, "port": 8787,
 *     "maxSpeed": 1.0,    (fastest any wheel may go, m/s: 1.0 is the most, lower for a careful test)
 *     "officeMap": true } (use the map recorded with tools/pi_bench.js --map, office-map.json in this folder: office_pose.js)
 * List only the LiDARs actually fitted in "lidars": a listed unit that never sends holds the wheels (safe, on purpose).
 * A LiDAR entry may have "ignore": [[from, to, range], ...] = where it sees the desk itself (lidar_bus.js; find them
 * with `node tools/lidar_check.js --find-ignore`, docs/PI5-SETUP.md section 6).
 * "bay": { "columnMax": 0.065 } = bay watch (bay_watch.js): the widest lone object still taken for an empty chair's gas
 * column (m). Measure your chair's column; bad values stop the desk at start-up.
 * angleOffsetDeg = which way the module's steering encoder reads when its wheel points at the desk's forward (the
 * jig-zero pattern used on the bench frame: FL -90, FR 0, RL 180, RR 90). MEASURE on the desk.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const { spawn } = require('child_process');
const root = path.join(__dirname, '..', '..');
const { createRuntime } = require('./runtime');
const { createSpaces, RESTART } = require('./spaces');
const { createPiIO, DEFAULT_MODULES } = require('./pi_io');
const { createSparkBus } = require('./spark_bus');
const { createLidarBus } = require('./lidar_bus');
const { createPowerLog } = require('./power_log');
const { createSafetyInputs, DESK_PINS } = require('./safety_inputs');
const { checkBayOptions } = require('./bay_watch');
const { getFrame } = require('./frames');
const { rectModules } = require('./swerve');

const SIM = process.argv.includes('--sim');
const dataDir = process.env.MAXDESK_DATA_DIR || path.join(os.homedir(), '.maxdesk');

const DEFAULTS = {
  can: { iface: 'can0', firmware: 25 },
  modules: [{ name: 'FL', angleOffsetDeg: -90 }, { name: 'FR', angleOffsetDeg: 0 }, { name: 'RL', angleOffsetDeg: 180 }, { name: 'RR', angleOffsetDeg: 90 }],
  pins: DESK_PINS, noEstop: false,
  lidarBaud: 460800,
  // The SPARKs read the battery about 1 V high (2026-12-09, against the Driver Station): corrected for the app's %.
  // MEASURE: compare the app's volts with a meter at the battery and set "battery": { "offsetV": ... } in desk.json.
  battery: { offsetV: -1.0 },
  port: 8787,
  maxSpeed: 1.0
};

function loadSettings() {
  const file = path.join(dataDir, 'desk.json');
  let user = {};
  if (fs.existsSync(file)) {
    try { user = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { throw new Error(`${file} is not valid JSON: ${e.message}`); }
    console.log(`Settings from ${file}`);
  }
  const s = { ...DEFAULTS, ...user, can: { ...DEFAULTS.can, ...(user.can || {}) }, pins: { ...DEFAULTS.pins, ...(user.pins || {}) },
    battery: { ...DEFAULTS.battery, ...(user.battery || {}) } };
  try { s.frameInfo = getFrame(user.frame); } catch (e) { throw new Error(`${file}: "frame": ${e.message}`); }
  if (!user.lidars) s.lidars = s.frameInfo.lidars;
  // Modules: start from pi_io's (CAN IDs), put them where this frame's wheels are, then apply the names/IDs/offsets
  // given (a module's own "x"/"y" in desk.json wins).
  const spots = rectModules(s.frameInfo.wheelbase, s.frameInfo.trackWidth);
  s.moduleList = DEFAULT_MODULES.map((m, i) => {
    const o = (s.modules || [])[i] || {};
    return { ...m, ...spots[i], ...o, angleOffset: (o.angleOffsetDeg !== undefined ? o.angleOffsetDeg : 0) * Math.PI / 180 };
  });
  if (!(s.maxSpeed >= 0.1 && s.maxSpeed <= 1.0)) throw new Error(`${file}: "maxSpeed" must be 0.1 to 1.0 (m/s)`);
  const bay = checkBayOptions(user.bay);
  if (bay instanceof Error) throw new Error(`${file}: ${bay.message}`);
  s.bayOptions = { ...s.frameInfo.bay, ...bay };
  return s;
}

function waitForBridge(port, tries = 150) {
  return new Promise((resolve, reject) => {
    const once = () => http.get({ host: '127.0.0.1', port, path: '/v1/health' }, r => { r.resume(); resolve(); })
      .on('error', () => (--tries > 0 ? setTimeout(once, 100) : reject(new Error('the bridge did not start'))));
    once();
  });
}

(async () => {
  const s = loadSettings();
  console.log(`MaxDesk ${SIM ? '(PRETEND hardware)' : `(CAN ${s.can.iface}, SPARK firmware ${s.can.firmware})`}, ${s.frameInfo.label}`);
  // The recorded maps, one per space (spaces.js). MAXDESK_SIM_SPACES: tests of the switch with pretend hardware.
  const spaces = s.officeMap && (!SIM || process.env.MAXDESK_SIM_SPACES) ? createSpaces(dataDir) : null, space = spaces ? spaces.current() : null;
  const officeMap = space ? path.join(spaces.dir(space), 'office-map.json') : null;
  if (spaces && !space) console.log(`"officeMap" is on but there is no recorded map in ${dataDir}: using the app's own room map.`);
  if (space && spaces.list().length > 1) console.log(`Space: ${space} (of ${spaces.list().join(', ')}). Pick another in the app after moving the desk.`);
  const bridge = spawn(process.execPath, [path.join(root, 'bridge/bridge_sim.js')], { env: { ...process.env, PORT: String(s.port), ...(officeMap ? { MAXDESK_ROOM: 'office' } : {}) }, stdio: ['ignore', 'inherit', 'inherit'] });
  // The service runs this at raised priority (Nice=-10, systemd/maxdesk.service); the phone-app server goes back to
  // normal, so a busy phone can't delay a control step. Lowering a child's priority needs no special rights.
  try { if (os.getPriority(process.pid) < 0) os.setPriority(bridge.pid, 0); } catch (_) { /* not allowed or gone: harmless */ }
  let stopping = false;
  bridge.on('exit', code => { if (!stopping) { console.error(`The bridge stopped (${code}); exiting so auto-start restarts everything.`); shutdown(1); } });
  await waitForBridge(s.port);

  const log = m => console.log(m);
  const bus = createSparkBus({ iface: s.can.iface, firmware: s.can.firmware, sim: SIM, log });
  const lidar = createLidarBus({ units: s.lidars, baud: s.lidarBaud, sim: SIM, log });
  const inputs = createSafetyInputs({ pins: s.pins, noEstop: s.noEstop, sim: SIM, log });
  const io = createPiIO({ bus, lidar, inputs, modules: s.moduleList, maxSpeed: s.maxSpeed, battery: SIM ? { ...s.battery, offsetV: 0 } : s.battery });   // pretend SPARKs read true
  // --sim: the pretend LiDARs' map in a new empty folder, so it never mixes with (or loads into) the real desk's map.
  let token = process.env.SUMMON_TOKEN || '';
  if (!token) try { token = fs.readFileSync(path.join(dataDir, 'bridge-token.txt'), 'utf8').trim(); } catch (_) {}
  const keepDir = SIM ? fs.mkdtempSync(path.join(os.tmpdir(), 'maxdesk-sim-')) : dataDir, mapDir = space ? spaces.dir(space) : keepDir;
  // Wheel problems history (jams, stalls, faults, missing) kept with the desk's other files, so it survives restarts.
  const rt = createRuntime({ io, bridgeUrl: 'http://127.0.0.1:' + s.port, dataDir: mapDir, token: token || undefined, bay: s.bayOptions, officeMap,
    expectedModules: s.moduleList.map(m => m.name), wheelEventsFile: path.join(keepDir, 'wheel-events.json'),
    batteryLogFile: path.join(keepDir, 'battery-log.json'), blackBoxDir: path.join(keepDir, 'blackbox'),
    spaces: space ? { list: spaces.list(), current: space, pick: name => { if (spaces.pick(name)) { console.log(`Space: changing to ${name}, restarting.`); shutdown(RESTART); } } } : null });
  if (!(await rt.start())) { console.error('The desk software could not reach the bridge.'); return shutdown(1); }
  console.log('Running. Pair a phone with the code the bridge printed. Ctrl+C (or systemctl stop maxdesk) to stop.');

  // Battery volts and amps, one line a second, in ~/maxdesk-power (power_log.js).
  const power = SIM ? null : createPowerLog({ bus, ids: s.moduleList.flatMap(m => [m.driveId, m.turnId]), offsetV: s.battery.offsetV, label: () => 'desk app', log });
  const powerTimer = power && setInterval(() => power.step(), 20);

  function shutdown(code) {
    if (stopping) return; stopping = true;
    if (power) { clearInterval(powerTimer); power.close(); }
    try { rt.stop(); } catch (_) {}
    for (const p of [bus, lidar, inputs]) { try { p.close(); } catch (_) {} }   // helpers stop; SPARKs disable within 0.1 s
    try { bridge.kill(); } catch (_) {}
    Promise.all([rt.closeOffice(), new Promise(r => setTimeout(r, 300))]).then(() => process.exit(code));   // the office map gets saved first
  }
  process.on('SIGINT', () => shutdown(0));
  process.on('SIGTERM', () => shutdown(0));
  if (process.env.MAXDESK_RUN_SECONDS) setTimeout(() => shutdown(0), +process.env.MAXDESK_RUN_SECONDS * 1000);   // smoke tests
})().catch(e => { console.error(e.message); process.exit(1); });
