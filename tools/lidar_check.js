#!/usr/bin/env node
'use strict';
/**
 * First check of the desk's LiDARs on the Pi: is each one sending, and is its mounting direction right?
 *
 *   node tools/lidar_check.js            real units (robot/pi/lidar_bus.js DESK_LIDARS ports)
 *   node tools/lidar_check.js --sim      pretend units
 *   --baud 115200 for A1/A2 units (the C1 uses 460800)
 *
 * Once a second, per unit: points per turn, how old its last turn is, and the NEAREST thing in each direction of the
 * DESK (front = the desk's forward, the monitor's back; left/right as seen facing forward), within 1.5 m of the desk.
 * Check: put a box in front of the desk, then at its left, back and right; the same direction should drop on every
 * unit that can see it. If a unit shows it in the wrong direction, its yaw (or upsideDown) in DESK_LIDARS is wrong.
 */
const path = require('path');
const { createLidarBus, DESK_LIDARS } = require(path.join(__dirname, '..', 'robot', 'pi', 'lidar_bus.js'));
const argv = process.argv.slice(2);
const sim = argv.includes('--sim');
const bi = argv.indexOf('--baud'), baud = bi >= 0 ? +argv[bi + 1] : 460800;
const lidar = createLidarBus({ sim, baud, log: m => console.log(m) });
const HALF_FWD = 0.381, HALF_LEFT = 0.61;   // the desk top (48 x 30 in): points inside it are the desk itself

function sectors(u) {
  const near = { front: Infinity, left: Infinity, back: Infinity, right: Infinity };
  for (const r of u.rays) {
    const x = r[2], y = r[3];
    if (Math.abs(x) <= HALF_FWD && Math.abs(y) <= HALF_LEFT) continue;
    const a = Math.atan2(y, x), d = Math.hypot(x, y);
    const k = Math.abs(a) <= Math.PI / 4 ? 'front' : Math.abs(a) >= 3 * Math.PI / 4 ? 'back' : a > 0 ? 'left' : 'right';
    near[k] = Math.min(near[k], d);
  }
  return near;
}
const fmt = d => (d === Infinity || d > 2.2 ? '  -  ' : d.toFixed(2).padStart(5));
console.log(`LiDAR check ${sim ? '(PRETEND units)' : `(baud ${baud})`}. Nearest thing within ~1.5 m of the desk, metres from the desk centre.`);
const timer = setInterval(() => {
  const info = lidar.units();
  for (const u of info) {
    const def = DESK_LIDARS.find(d => d.name === u.name);
    const raw = (u.layer === 'low' ? lidar.read() : lidar.readUpper());
    const mine = { rays: raw ? raw.rays.filter(r => r[0] === def.x && r[1] === def.y) : [] };
    const n = sectors(mine);
    const age = u.ageMs === Infinity ? 'never' : `${Math.round(u.ageMs)} ms`;
    console.log(`${u.name.padEnd(8)} ${String(u.points).padStart(4)} pts  age ${age.padStart(8)}  front ${fmt(n.front)} left ${fmt(n.left)} back ${fmt(n.back)} right ${fmt(n.right)}${u.error ? '  ERROR: ' + u.error : ''}`);
  }
  console.log('');
}, 1000);
const quit = () => { clearInterval(timer); lidar.close(); setTimeout(() => process.exit(0), 200); };
process.on('SIGINT', quit); process.on('SIGTERM', quit);
