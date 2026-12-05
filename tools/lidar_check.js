#!/usr/bin/env node
'use strict';
/**
 * First check of the desk's LiDARs on the Pi: is each one sending, is its mounting direction right, and where does it
 * see the desk itself?
 *
 *   node tools/lidar_check.js                 real units (the "lidars" in ~/.maxdesk/desk.json, else DESK_LIDARS)
 *   node tools/lidar_check.js --sim           pretend units
 *   node tools/lidar_check.js --find-ignore   with NOTHING around the desk: suggest each unit's "ignore" sectors
 *   --baud 115200 for A1/A2 units (the C1 uses 460800); --seconds 10 and --near 0.4 for --find-ignore
 *
 * Normal mode, once a second, per unit: points per turn, how many its ignore sectors dropped, how old its last turn
 * is, and the NEAREST thing in each direction of the DESK (front = the desk's forward, the monitor's back; left/right
 * as seen facing forward), within 1.5 m of the desk. Check: put a box in front of the desk, then at its left, back
 * and right; the same direction should drop on every unit that can see it. If a unit shows it in the wrong
 * direction, its yaw (or upsideDown) is wrong.
 *
 * --find-ignore: clear everything away from the desk (chairs, bags, people: stand back at least 1 m), then run it. For
 * `--seconds` it collects every point closer than `--near` m to each unit: with nothing around, those are the desk's
 * own legs, posts and motors. It prints the angles it found and an "ignore" list per unit to copy into desk.json
 * (docs/PI5-SETUP.md section 6). Run it again afterwards: the "ign" count shows the sectors working.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createLidarBus, findIgnoreSectors, parseIgnore, DESK_LIDARS, MAX_IGNORE_DEG } = require(path.join(__dirname, '..', 'robot', 'pi', 'lidar_bus.js'));

const argv = process.argv.slice(2);
const arg = (name, def) => { const i = argv.indexOf(name); return i >= 0 ? +argv[i + 1] : def; };
const sim = argv.includes('--sim');
const find = argv.includes('--find-ignore');
const baud = arg('--baud', 460800), seconds = arg('--seconds', 10), near = arg('--near', 0.4);

// The same LiDAR list the desk uses: desk.json's "lidars" if it has one, else the defaults.
function deskUnits() {
  const file = path.join(process.env.MAXDESK_DATA_DIR || path.join(os.homedir(), '.maxdesk'), 'desk.json');
  if (!fs.existsSync(file)) return { units: DESK_LIDARS, from: 'the defaults (no desk.json)' };
  let j; try { j = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { console.error(`${file} is not valid JSON: ${e.message}`); process.exit(1); }
  return Array.isArray(j.lidars) ? { units: j.lidars, from: file } : { units: DESK_LIDARS, from: `the defaults (${file} has no "lidars")` };
}

const { units, from } = deskUnits();
let lidar;
try { lidar = createLidarBus({ units, sim, baud, log: m => console.log(m) }); } catch (e) { console.error(e.message); process.exit(1); }
const HALF_FWD = 0.381, HALF_LEFT = 0.61;   // the desk top (48 x 30 in): points inside it are not counted here

function sectors(rays) {
  const n = { front: Infinity, left: Infinity, back: Infinity, right: Infinity };
  for (const r of rays) {
    const x = r[2], y = r[3];
    if (Math.abs(x) <= HALF_FWD && Math.abs(y) <= HALF_LEFT) continue;
    const a = Math.atan2(y, x), d = Math.hypot(x, y);
    const k = Math.abs(a) <= Math.PI / 4 ? 'front' : Math.abs(a) >= 3 * Math.PI / 4 ? 'back' : a > 0 ? 'left' : 'right';
    n[k] = Math.min(n[k], d);
  }
  return n;
}
const fmt = d => (d === Infinity || d > 2.2 ? '  -  ' : d.toFixed(2).padStart(5));
let timer = null;
const quit = (code = 0) => { clearInterval(timer); lidar.close(); setTimeout(() => process.exit(code), 200); };

console.log(`LiDAR check ${sim ? '(PRETEND units)' : `(baud ${baud})`}, units from ${from}.`);

if (!find) {
  console.log('Nearest thing within ~1.5 m of the desk, metres from the desk centre. "ign" = points dropped by the unit\'s ignore sectors.');
  timer = setInterval(() => {
    for (const u of lidar.units()) {
      const n = sectors(lidar.unitRays(u.name) || []);
      const age = u.ageMs === Infinity ? 'never' : `${Math.round(u.ageMs)} ms`;
      console.log(`${u.name.padEnd(8)} ${String(u.points).padStart(4)} pts  ign ${String(u.ignored).padStart(3)}  age ${age.padStart(8)}  ` +
        `front ${fmt(n.front)} left ${fmt(n.left)} back ${fmt(n.back)} right ${fmt(n.right)}${u.error ? '  ERROR: ' + u.error : ''}`);
    }
    console.log('');
  }, 1000);
} else {
  console.log(`Finding the desk's own parts: everything closer than ${near} m, for ${seconds} s. Keep EVERYTHING else at least 1 m away.`);
  const scans = new Map(units.map(u => [u.name, []]));
  const last = new Map();
  timer = setInterval(() => {   // collect each new scan once (a C1 turns ~10 times a second)
    for (const u of units) {
      const raw = lidar.rawScan(u.name);
      if (raw && raw !== last.get(u.name)) { last.set(u.name, raw); scans.get(u.name).push(raw); }
    }
  }, 20);
  setTimeout(() => {
    let fits = 0;
    for (const u of units) {
      const got = scans.get(u.name);
      console.log(`\n${u.name}: ${got.length} scans`);
      if (!got.length) { console.log('  no data: is it plugged in and powered? (see the errors above)'); continue; }
      const found = findIgnoreSectors(got, { near });
      if (!found.length) { console.log(`  nothing closer than ${near} m: no ignore needed.`); continue; }
      for (const [a, b, r] of found) console.log(`  desk part from ${a} to ${b} deg (clockwise, the unit's own angles), all of it closer than ${r} m`);
      const total = found.reduce((t, [a, b]) => t + ((b - a + 360) % 360), 0);
      if (total >= MAX_IGNORE_DEG) {
        console.log(`  WARNING: that is ${Math.round(total)} degrees, too much to ignore. Something else must be close to this unit: clear the area and run again.`);
        continue;
      }
      if (u.ignore) {
        try { parseIgnore(u.name, u.ignore); console.log(`  (desk.json already has "ignore": ${JSON.stringify(u.ignore)} for it)`); } catch (e) { console.log(`  (its current setting is refused: ${e.message})`); }
      }
      console.log(`  "ignore": ${JSON.stringify(found)}`);
      fits++;
    }
    if (fits) {
      console.log('\nAdd each unit\'s "ignore" line to its entry in the "lidars" list of ~/.maxdesk/desk.json (docs/PI5-SETUP.md');
      console.log('section 6), restart the desk, and run this tool without --find-ignore: "ign" should be above 0 and nothing near.');
    }
    quit(0);
  }, seconds * 1000);
}
process.on('SIGINT', () => quit(0)); process.on('SIGTERM', () => quit(0));
