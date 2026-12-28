#!/usr/bin/env node
'use strict';
/**
 * One LiDAR against two on the bench frame, in a pretend room: the real pi_bench driving, wall stop, office map and
 * Follow code (createBench + bench_eyes.js), pretend motors and LiDARs. Nothing real moves.
 *
 *   node tools/two_lidar_sim.js      the comparison, printed (about a minute)
 *
 * The blind wedge: in the 23 Dec floor recording (run8, 1683 scans, LiDAR on the front-left corner facing forward) almost
 * nothing came from 180-210 degrees, i.e. straight back along the left side. The second LiDAR has never been mounted:
 * its wedge is ASSUMED to be the same one turned round. Not modelled: low things, glass, dropped scans, motor noise.
 */
const path = require('path');
const root = path.join(__dirname, '..'), pi = f => require(path.join(root, 'robot/pi', f));
const { createFakeWorld } = require(path.join(root, 'tests/pi/fake_world'));
const { createBench, BENCH_MODULES } = require('./pi_bench');
const { toDeskRays } = pi('lidar_bus'), { createBenchEyes } = pi('bench_eyes'), { createBenchFollow } = pi('bench_follow');
const { createSlam } = pi('slam'), { planRoute } = pi('map_plan'), { createFakeSparkBus } = pi('fake_spark_bus');

const H = 0.216, EDGE = 0.286, DT = 0.02;
const WEDGE = [[150, 180]];   // unit degrees, clockwise: 180-210 the robot's way when the unit faces forward
const FIRST = { name: 'first', x: H, y: H, yaw: 0, ignore: WEDGE }, SECOND = { name: 'second', x: -H, y: -H, yaw: Math.PI, ignore: WEDGE };
const rect = (x, y, w, h) => ({ x0: x, x1: x + w, y0: y, y1: y + h });
// 9 x 6 m: a desk block, a cabinet, a shelf, a bin and a post
const ROOM = { w: 9, h: 6, rects: [rect(3.6, -3.9, 1.6, 1.6), rect(7.6, -1.2, 1.4, 1.2), rect(0, -6, 1.2, 0.5), rect(6.6, -5.2, 0.4, 0.4)], circs: [{ x: 2.2, y: -1.2, r: 0.1 }] };

/** believed: where the SOFTWARE thinks the units are (default: where they are), to try a wrong mounting. */
function rig({ units = [FIRST], believed = units, room = ROOM, start = { x: 1.2, y: -3, heading: 0 }, follow = false, seed = 1, lateS = [0.05, 0.05] }) {
  const bus = createFakeSparkBus({ ids: [1, 2, 3, 4, 5, 6, 7, 8], logLimit: 100 });
  const modules = BENCH_MODULES.map(m => ({ ...m, angleOffset: -m.zeroPointsDeg * Math.PI / 180 }));
  // 10 turns a second each, the second half a turn out of step; lateS = how long each scan takes to arrive
  const world = createFakeWorld({ bus, modules, room, start, units, rays: 500, maxRange: 10, noise: 0.03, seed, scanHz: 10 * units.length, outline: [EDGE, EDGE], sensors: [] });
  let turn = 0; const scans = {}, queue = [], silent = new Set(), lines = [];
  const now = () => bus.time;
  const pad = { connected: true, axes: {}, buttons: {}, goto: null, pageAlive: true, axis: n => pad.axes[n] || 0, button: n => !!pad.buttons[n], pressed: () => false,
    takeGoto() { const g = pad.goto; pad.goto = null; return g; } };
  const bf = createBenchFollow({ modules, maxSpeed: 0.25 }), slam = createSlam({ size: 30, mapRange: 6, matchPoints: units.length > 1 ? 500 : Infinity });
  let bench = null;
  const eyes = createBenchEyes({ units: believed, rays: n => scans[n] || null, now, odom: () => (bench ? bench.pose() : null), bf, slam });
  bench = createBench({ bus, pad, now, print: m => lines.push(m), follow: eyes.follow, followRoll: true, autoFollow: follow, guard: eyes.guard,
    followReset: eyes.resetFollow, followPick: id => bf.pick(id), followSpeed: { get: () => bf.maxSpeed, set: v => bf.setMaxSpeed(v) },
    poseSource: eyes.mapPose, planner: (a, b, extra) => planRoute(slam, a, b, { extra }) });
  let closest = Infinity;
  const r = { world, bench, pad, slam, eyes, lines, silent, scans,
    /** the real position in the map's frame (the map starts at the start pose) */
    truth() { const p = world.pose, c = Math.cos(start.heading), s = Math.sin(start.heading), dx = p.x - start.x, dy = p.y - start.y; return { x: dx * c + dy * s, y: -dx * s + dy * c }; },
    toMap(x, y) { const c = Math.cos(start.heading), s = Math.sin(start.heading), dx = x - start.x, dy = y - start.y; return { x: dx * c + dy * s, y: -dx * s + dy * c }; },
    mapError() { const a = r.truth(), b = bench.mapPose(); return Math.hypot(a.x - b.x, a.y - b.y); },
    run(sec, each) {
      for (let i = 0; i < Math.round(sec / DT); i++) {
        if (each && each(i * DT) === false) return false;
        world.step(DT);
        const got = world.takeUnitScans();
        if (got) { const k = turn++ % units.length, g = got[k]; queue.push({ at: now() + lateS[k], name: g.unit, rays: toDeskRays(believed[k], g.pts, pi('lidar_bus').parseIgnore(g.unit, units[k].ignore)) }); queue.sort((a, b) => a.at - b.at); }
        while (queue.length && queue[0].at <= now() + 1e-9) { const q = queue.shift(); if (!silent.has(q.name)) scans[q.name] = q.rays; }
        eyes.step(); bench.step();
      }
      return true;
    } };
  r.run(0.5);
  return r;
}

// ---- the comparisons ----
/** Backing up by hand toward a 20 cm bin standing in the wedge. */
function backUp(units) {
  const room = { w: 9, h: 6, rects: [], circs: [{ x: 3, y: -3, r: 0.1 }] }, r = rig({ units, room, start: { x: 5.2, y: -3, heading: 0 } });
  r.pad.buttons.rb = true; for (let k = 0; k < 3; k++) { r.pad.buttons.rb = false; r.pad.pressed = n => n === 'start'; r.run(DT); } r.pad.pressed = () => false;
  r.pad.buttons.rb = true; r.pad.axes.ly = 0.6;
  r.run(8);
  return { mode: r.bench.mode, hit: r.world.contacts > 0, gap: r.world.pose.x - EDGE - 3.1 };
}

/** Someone walks past in front, then once round it at 2 m. How long is nobody seen where they really are? */
function walkRound(units, seed = 1) {
  const r = rig({ units, room: { w: 9, h: 6, rects: [], circs: [] }, start: { x: 4.5, y: -3, heading: 0 }, seed });
  let lost = 0, worst = 0, run = 0, total = 0;
  r.run(16, t => {
    const a = -0.6 + 0.45 * t, px = 4.5 + 2 * Math.cos(a), py = -3 + 2 * Math.sin(a);
    r.world.setPerson({ x: px, y: py });
    if (t < 1.5) return;
    total += DT;
    const f = r.eyes.follow(), P = r.world.pose, q = f && (f.people || []).some(p => Math.hypot(P.x + p.x - px, P.y + p.y - py) < 0.5);
    if (q) run = 0; else { lost += DT; run += DT; worst = Math.max(worst, run); }
  });
  return { lost, worst, total };
}

const STOPS = [[7.6, -2.2], [2, -4.8], [5.9, -4.8], [1.2, -1.8], [6, -1.2], [1.2, -3]];
/** Summon from spot to spot round the furniture on the map it is building. */
function trips(units, { believed = units, seed = 1, stops = STOPS, lateS } = {}) {
  const r = rig({ units, believed, follow: true, seed, lateS });
  let arrived = 0, worst = 0, time = 0;
  for (const [x, y] of stops) {
    r.pad.goto = { frame: 'map', ...r.toMap(x, y) };
    r.run(DT * 2);
    r.run(90, () => { time += DT; worst = Math.max(worst, r.mapError()); return !!r.bench.status().summonMap; });
    if (Math.hypot(r.world.pose.x - x, r.world.pose.y - y) < 0.8) arrived++;
  }
  return { arrived, of: stops.length, contacts: r.world.contacts, worst, time, lines: r.lines, r };
}

/** One of the two goes quiet while driving: how far does it still roll? */
function goesQuiet(which) {
  const r = rig({ units: [FIRST, SECOND], follow: true });
  r.pad.goto = { frame: 'map', ...r.toMap(6, -1.2) };
  r.run(6); const moving = r.world.pose; r.run(0.5); const v = Math.hypot(r.world.pose.x - moving.x, r.world.pose.y - moving.y) / 0.5;
  r.silent.add(which); const a = r.world.pose; r.run(1); const b = r.world.pose; r.run(3); const c = r.world.pose;
  return { v, rolled: Math.hypot(b.x - a.x, b.y - a.y), after: Math.hypot(c.x - b.x, c.y - b.y), said: r.lines.some(l => l.includes(`no data from the ${which} LiDAR`)) };
}

/** The second one mounted a little off from what the software was told. */
function wrongMount({ deg = 0, cm = 0 }) {
  const real = { ...SECOND, yaw: SECOND.yaw + deg * Math.PI / 180, x: SECOND.x + cm / 100 };
  return trips([FIRST, real], { believed: [FIRST, SECOND] });
}

module.exports = { rig, backUp, walkRound, trips, goesQuiet, wrongMount, FIRST, SECOND, ROOM, EDGE };

// Every case is its own process, a few at a time, so the whole comparison takes about a minute.
const m = x => x.toFixed(2), sets = { one: [FIRST], two: [FIRST, SECOND] }, CASES = {};
const tripLine = t => `${t.arrived} of ${t.of} trips, ${t.contacts} contacts, ${t.time.toFixed(0)} s, map position off by ${m(t.worst)} m at most`;
for (const [n, u] of Object.entries(sets)) {
  CASES[`${n}: back up to a bin in the blind wedge`] = () => { const b = backUp(u); return b.hit ? 'HIT IT' : `stopped ${m(b.gap)} m short`; };
  CASES[`${n}: person walking round it`] = () => { const w = [1, 2, 3].map(k => walkRound(u, k)); return `not seen ${w.map(x => m(x.lost)).join(' / ')} s of ${m(w[0].total)} s (3 tries)`; };
  for (const seed of [1, 2, 3]) CASES[`${n}: summon trips, try ${seed}`] = () => tripLine(trips(u, { seed }));
}
for (const q of ['first', 'second']) CASES[`two: ${q} goes silent`] = () => { const g = goesQuiet(q); return `at ${m(g.v)} m/s, rolls ${m(g.rolled)} m more, then ${m(g.after)} m`; };
for (const e of [{ deg: 2 }, { deg: 5 }, { cm: 3 }, { cm: 10 }]) CASES[`two: second mounted ${e.deg ? e.deg + ' deg' : e.cm + ' cm'} wrong`] = () => tripLine(wrongMount(e));
CASES['two: second arrives 0.05 s later than the first'] = () => tripLine(trips(sets.two, { lateS: [0.05, 0.1] }));

if (require.main === module) {
  const k = process.argv.indexOf('--case');
  if (k > 0) { console.log(CASES[process.argv[k + 1]]()); return; }
  const { execFile } = require('child_process'), names = Object.keys(CASES), out = {}; let next = 0;
  const go = () => { if (next >= names.length) return; const n = names[next++];
    execFile(process.execPath, [__filename, '--case', n], (e, so) => { out[n] = e ? 'FAILED: ' + e.message : so.trim(); go(); if (Object.keys(out).length === names.length) for (const x of names) console.log(`${x}: ${out[x]}`); }); };
  for (let i = 0; i < Math.max(1, Math.min(4, require('os').cpus().length - 2)); i++) go();
}
