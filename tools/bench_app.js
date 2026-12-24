#!/usr/bin/env node
'use strict';
/**
 * The REAL desk app (robot/pi/desk.js) on the BENCH FRAME: real motors, one LiDAR, phone app on port 8787.
 * FRAME ON BLOCKS. It is not for the floor: with one corner LiDAR the app can't see everything round the frame, it takes
 * the room for a fixed 16 x 10 m rectangle. With --office-map it uses the map tools/pi_bench.js recorded instead.
 *
 *   node tools/bench_app.js --lidar /dev/serial/by-id/usb-Silicon_Labs_...            E-stop input = a jumper wire (below)
 *   node tools/bench_app.js --lidar ... --no-estop-wire                                 without the jumper: breaker only
 *   ... --office-map    also use the recorded office map: a copy of ~/.maxdesk/office-map.json (the original is only read)
 *   ... --print     only show the settings it would use
 *
 * E-stop jumper: with the Pi OFF, one wire from GPIO 27 to GND on the screw-terminal board. Pulled out = E-stop pressed.
 * It only tells the software; it does not cut motor power. The breaker is the real stop: keep a hand on it.
 *
 * Settings go in their own folder, ~/.maxdesk-bench. The wheel zeros are copied from ~/.maxdesk/desk.json, which is only
 * read. Each start begins with an empty room map, because wheels turning on blocks make a nonsense one.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const { createSpaces, RESTART } = require('../robot/pi/spaces');

const HALF = 0.216;        // m, bench frame: centre to each wheel (tools/pi_bench.js BENCH_MODULES)
const MAX_SPEED = 0.3;     // m/s

/** desk.json for the bench frame, from the desk's own settings. */
function benchSettings(user, { lidar, estopWire = true, officeMap = false, lidarAt = [HALF, HALF], yaw = 0 }) {
  if (!lidar) throw new Error('give the LiDAR\'s port: --lidar /dev/serial/by-id/...');
  const mods = user.modules || [];
  if (mods.length !== 4 || !mods.every(m => Number.isFinite(m.angleOffsetDeg))) {
    throw new Error('the wheel zeros are not in ~/.maxdesk/desk.json: run tools/pi_bench.js --firmware 25 --save-zero first');
  }
  const at = [[HALF, HALF], [HALF, -HALF], [-HALF, HALF], [-HALF, -HALF]];   // FL FR RL RR
  return {
    can: { iface: 'can0', firmware: 25, ...(user.can || {}) },
    modules: mods.map((m, i) => ({ ...m, x: at[i][0], y: at[i][1] })),
    pins: { front: null, back: null, left: null, right: null, cord: null, estop: estopWire ? 27 : null },
    noEstop: !estopWire,
    lidars: [{ name: 'low_fl', port: lidar, layer: 'low', x: lidarAt[0], y: lidarAt[1], yaw, upsideDown: false }],
    ...(user.battery ? { battery: user.battery } : {}),
    ...(officeMap ? { officeMap: true } : {}),
    port: 8787, maxSpeed: MAX_SPEED
  };
}

function main() {
  const argv = process.argv.slice(2);
  const opt = (n, d) => { const i = argv.indexOf(n); return i >= 0 && argv[i + 1] ? argv[i + 1] : d; };
  const home = os.homedir(), dir = path.join(home, '.maxdesk-bench');
  let settings;
  try {
    settings = benchSettings(JSON.parse(fs.readFileSync(path.join(home, '.maxdesk', 'desk.json'), 'utf8')),
      { lidar: opt('--lidar', ''), estopWire: !argv.includes('--no-estop-wire'), officeMap: argv.includes('--office-map') });
  } catch (e) { console.error(`bench_app: ${e.message}`); process.exit(2); }
  if (argv.includes('--print')) { console.log(JSON.stringify(settings, null, 2)); return; }
  fs.mkdirSync(dir, { recursive: true });
  for (const f of fs.readdirSync(dir)) if (f.endsWith('.txt') && !['bridge-token.txt', 'space.txt'].includes(f)) fs.unlinkSync(path.join(dir, f));   // our own old room map
  if (settings.officeMap) {
    const from = createSpaces(path.join(home, '.maxdesk')), to = createSpaces(dir), names = from.list();   // every recorded space (robot/pi/spaces.js)
    if (!names.length) { console.error('bench_app: no office map to use: record one with tools/pi_bench.js --map'); process.exit(2); }
    for (const n of to.list()) if (!names.includes(n)) fs.unlinkSync(path.join(to.dir(n), 'office-map.json'));   // our own copy of one that is gone
    for (const n of names) {
      fs.mkdirSync(to.dir(n), { recursive: true });
      for (const f of ['office-map.json', 'office-plan.json']) if (fs.existsSync(path.join(from.dir(n), f))) fs.copyFileSync(path.join(from.dir(n), f), path.join(to.dir(n), f));
    }
  }
  fs.writeFileSync(path.join(dir, 'desk.json'), JSON.stringify(settings, null, 2) + '\n');
  console.log(`REAL DESK APP ON THE BENCH FRAME, ${MAX_SPEED} m/s at most. FRAME ON BLOCKS, hand on the breaker.`);
  console.log(settings.noEstop ? 'No E-stop input: the breaker is the only hardware stop.' : 'E-stop input: the wire GPIO 27 to GND. Pull it out = stop.');
  let child; const start = () => { child = spawn(process.execPath, [path.join(__dirname, '..', 'robot', 'pi', 'desk.js')], { stdio: 'inherit', env: { ...process.env, MAXDESK_DATA_DIR: dir } });
  child.on('exit', code => code === RESTART ? start() : process.exit(code === null ? 1 : code)); };   // another space was picked
  start();
  for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(sig, () => { try { child.kill('SIGTERM'); } catch (_) { /* gone */ } });
}

if (require.main === module) main();
module.exports = { benchSettings, HALF, MAX_SPEED };
