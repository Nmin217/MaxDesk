'use strict';
// What counts as a ramp and what still stops the desk: robot/pi/ramp_sight.js.   node tests/pi/test_ramp_sight.js
const assert = require('node:assert/strict');
const { dropRamp, offRamp, openRamps, tipped } = require('../../robot/pi/ramp_sight');
const { createBenchEyes } = require('../../robot/pi/bench_eyes');
const { createFakeWorld } = require('./fake_world');
let passed = 0, failed = 0;
function test(name, fn) { try { fn(); passed++; console.log('PASS ' + name); } catch (e) { failed++; console.log('FAIL ' + name + ': ' + e.message); } }

const R = { x0: 5, x1: 5.965, y0: -9.15, y1: -8.29, axis: 'y' }, MID = 5.4825, bus = { step() {}, truth: () => ({ rpm: 0, angle: 0 }) };
function look(y, { h = -Math.PI / 2, x = MID, lidarH = 0.05, circs = [], rects = [], ridge = 0.06 } = {}) {   // the scan from there, before and after
  const mods = [[.2, .2], [.2, -.2], [-.2, .2], [-.2, -.2]].map(([a, b], i) => ({ x: a, y: b, turnId: i, driveId: i }));
  const w = createFakeWorld({ bus, modules: mods, room: { w: 32, h: 20, rects, circs, ramps: [{ ...R, h: ridge, slope: 0.42 }] }, start: { x, y, heading: h }, maxRange: 10, lidarH }); w.step(0.1);
  const at = { x, y, h }, c = Math.cos(h), s = Math.sin(h), F = q => ({ x: x + c * q[2] - s * q[3], y: y + s * q[2] + c * q[3] });
  const ahead = L => L.filter(q => q[4]).map(F).filter(p => Math.abs(p.x - x) < 0.381 && (h < 0 ? p.y < y : p.y > y) && Math.abs(p.y - y) < 2);   // in the desk's way
  const rays = w.lidar.read().rays; return { rays, at, before: ahead(rays), after: ahead(dropRamp(rays, at, [R])), F };
}
test('the slope from in front, near and far, and the floor from the top: not in the way any more', () => {
  for (const lidarH of [0.03, 0.05]) for (const y of [-7.0, -7.4, -7.75, -8.3, -9.3, -9.6]) { const v = look(y, { lidarH }); assert.equal(v.after.length, 0, `${v.after.length} of ${v.before.length} left from ${y}, LiDAR at ${lidarH}`); }
  assert.ok(look(-7.4).before.length > 10, 'the test shows no ramp');
});
test('from the side, 3-4 m off, where only a few dots land on it: still a ramp in every scan (it said "no opening" at an open gate); a box on it is not', () => {
  const mid = (R.y0 + R.y1) / 2; let seen = 0, box = 0, n = 0;
  for (let k = 0; k < 240; k++) { const side = k % 2 ? 1 : -1, x = MID + side * (2.7 + (k % 12) * 0.06), y = mid + (k % 4 < 2 ? 1 : -1) * (1.6 + (k % 20) * 0.06), h = k * 0.37, on = v => v.after2.filter(p => p.x > R.x0 + 0.08 && p.x < R.x1 - 0.08 && p.y > R.y0 && p.y < R.y1).length;
    const v = look(y, { x, h }); v.after2 = dropRamp(v.rays, v.at, [R]).filter(q => q[4]).map(v.F); assert.equal(on(v), 0, `ramp taken for a wall from ${(x - MID).toFixed(2)}, ${(y - mid).toFixed(2)}`); seen++;
    if (k % 6) continue; const b = look(mid + side * 1.3, { x: MID + 0.2, h, lidarH: 0.1, rects: [{ x0: MID - 0.15, x1: MID + 0.15, y0: mid - 0.15, y1: mid + 0.15 }] }); b.after2 = dropRamp(b.rays, b.at, [R]).filter(q => q[4]).map(b.F); n++; if (on(b) >= 3) box++; }
  assert.equal(box, n, `the box was missed in ${n - box} of ${n}`);
});
test('legs, a box and half a line on the ramp still stop it', () => {
  for (const cs of [[{ x: 5.3, y: -8.35, r: 0.06 }, { x: 5.6, y: -8.35, r: 0.06 }], [{ x: MID, y: -8.4, r: 0.15 }]]) assert.ok(look(-7.4, { circs: cs }).after.length >= 3, 'not seen');
  assert.ok(look(-7.4, { rects: [{ x0: 5.1, x1: 5.45, y0: -8.5, y1: -8.4 }], lidarH: 0.2 }).after.length > 3, 'a line over a third of the width was dropped');
});
test('a closed gate stops it when the LiDAR is higher than the ridge', () => {
  const v = look(-7.4, { lidarH: 0.2, rects: [{ x0: 5, x1: 5.965, y0: -8.73, y1: -8.71 }] }); assert.ok(v.after.length > 10 && v.after.length === v.before.length, `${v.after.length} of ${v.before.length}`);
});
test('a wall across anywhere else, or without a drawn ramp, is a wall', () => {
  const v = look(-7.0, { lidarH: 0.2, rects: [{ x0: 4, x1: 7, y0: -8.0, y1: -7.95 }] }); assert.equal(v.after.length, v.before.length); assert.ok(v.after.length > 10);
  const q = look(-7.4); assert.equal(dropRamp(q.rays, q.at, []), q.rays); assert.equal(dropRamp(q.rays, null, [R]), q.rays);
});
test('the map: nothing on a ramp is learnt, a ramp learnt before is opened, no scan while tipped', () => {
  const v = look(-7.4), left = offRamp(v.rays, v.at, [R]).filter(q => q[4]).map(v.F).filter(p => p.x > 5.06 && p.x < 5.9 && p.y > -9.15 && p.y < -8.29); assert.equal(left.length, 0);
  const room = { gw: 160, cell: 0.2 }, on = 43 * 160 + 27, off = 43 * 160 + 40; assert.deepEqual(openRamps([on, 2, off, 2, on + 160, 0], room, [R]), [on, 1, off, 2, on + 160, 0]);
  assert.equal(tipped({ x: MID, y: -8.4 }, [R]), true); assert.equal(tipped({ x: MID, y: -7.4 }, [R]), false); assert.equal(tipped({ x: 7, y: -8.7 }, [R]), false);
});
test('bench program: the wall stop lets the ramp through, not legs on it; the map gets neither', () => {
  const run = (v, ramps) => { let learnt = null; const slam = { update: (p, O) => { learnt = p; return { pose: { ...O } }; } }, unit = { name: 'first', x: 0.2, y: 0.2 }; let rays = [[0, 0, 5, 0, true]], t = 0;
    const eyes = createBenchEyes({ units: [unit], rays: () => rays, now: () => t, odom: () => v.at, bf: { step: () => null, reset() {} }, slam, ramps });
    eyes.step(); rays = v.rays; t = 0.1; eyes.step(); const onIt = L => L.filter(q => { const p = v.F([0, 0, q.x, q.y]); return p.x > 5.1 && p.x < 5.86 && p.y > -9.15 && p.y < -8.2; }).length; return [onIt(eyes.guard().pts), onIt(learnt)]; };
  const v = look(-7.4), legs = look(-7.4, { circs: [{ x: 5.3, y: -8.35, r: 0.06 }, { x: 5.6, y: -8.35, r: 0.06 }] });
  assert.ok(run(v, [])[0] > 10); assert.deepEqual(run(v, [R]), [0, 0]); const l = run(legs, [R]); assert.ok(l[0] >= 3); assert.equal(l[1], 0);
});
test('wall stop: a drawn clear panel counts though the laser sees through it, from where the robot is on the map', () => {
  const unit = { name: 'u', x: 0, y: 0 }, slam = { update: () => ({ pose: { x: 5, y: 2, h: Math.PI / 2 }, score: 1 }) }; let rays = [[0, 0, 3, 0, true]];
  const eyes = createBenchEyes({ units: [unit], rays: () => rays, now: () => 0, odom: () => ({ x: 0, y: 0, h: 0 }), bf: { step: () => null, reset() {} }, slam, barriers: [[4, 3, 6, 3]] });
  assert.deepEqual(eyes.guard().pts, [], 'nothing before it knows where it is'); eyes.step();
  const front = eyes.guard().pts.filter(q => Math.abs(q.y) < 0.03); assert.equal(front.length, 2); assert.ok(front.some(q => Math.abs(q.x - 1) < 1e-6), 'the panel is 1 m ahead'); assert.ok(front.some(q => q.x === 3), 'what the LiDAR sees stays');
});
// 31 Dec, MIE: Follow drove after the owner into boxes too low for the LiDARs, though the floor plan had the area marked
test('wall stop: an area marked solid is a wall from outside; standing in it, it can leave, and then it is a wall again', () => {
  let at = { x: 0, y: 0, h: 0 }, n = 0; const slam = { update: () => ({ pose: { ...at }, score: 1 }) }, S = [[2, -1], [4, -1], [4, 1], [2, 1]];
  const mk = () => createBenchEyes({ units: [{ name: 'u', x: 0, y: 0 }], rays: () => [[0, 0, 9, 0, true]].concat(n++ ? [] : []), now: () => 0, odom: () => ({ ...at }), bf: { step: () => null, reset() {} }, slam, solids: [S] });
  let eyes = mk(); const go = x => { at = { x, y: 0, h: 0 }; eyes.step(); return eyes.guard().pts.filter(q => Math.abs(q.x) < 3); };
  assert.ok(Math.abs(Math.min(...go(1).map(q => q.x)) - 1) < 0.01, 'its edge is 1 m ahead'); assert.ok(go(1.68).length > 5, 'still a wall close by');
  assert.equal(go(2.5).length, 0, 'inside (moved there by hand): free to leave'); assert.equal(go(1.8).length, 0, 'the frame is still over the edge'); assert.ok(go(1.5).length > 5, 'clear of it: a wall again');
  eyes = mk(); assert.equal(go(1.8).length, 0, 'started half over the edge: free to leave'); eyes.moved({ pose: at, odom: at }); at = { x: 1, y: 0, h: 0 }; eyes.step(); assert.equal(eyes.guard().pts.filter(q => Math.abs(q.x) < 3).length, 0, 'another map: other areas');
});
// 31 Dec, MIE: 97 m trip, its edge got 25 cm over the drawn 'Carpet' block: 'something 0.00 m in the way (front)' though nothing real was within 0.9 m
test('over the edge of a solid area with its middle outside: goes on along it and out of it, never deeper, at every depth and heading; the trip arrives', () => {
  const { guardScale, createBench } = require('../../tools/pi_bench.js'), { createFakeSparkBus } = require('../../robot/pi/fake_spark_bus.js'), { createRemotePad } = require('../../robot/pi/remote_pad.js');
  let at = { x: 0, y: 0, h: 0 }, seen = 0; const slam = { update: () => ({ pose: { ...at }, score: 1 }) }, S = [[-1, -3], [9, -3], [9, 0], [-1, 0]];   // the area is everything below y = 0
  const mk = () => createBenchEyes({ units: [{ name: 'u', x: 0, y: 0 }], rays: () => [[0, 0, 0, 9, true]], now: () => 0, odom: () => ({ ...at }), bf: { step: () => null, reset() {} }, slam, solids: [S] });
  for (const h of [0, 0.4, Math.PI / 4, 3.1]) for (const y of [0.03, 0.1, 0.2, 0.28, 0.4]) {
    at = { x: 4, y: 0.6, h }; const eyes = mk(); eyes.step(); eyes.guard(); at = { x: 4, y, h }; eyes.step(); const g = eyes.guard(), k = a => guardScale(g.pts, Math.cos(a - h), Math.sin(a - h), 0, { pad: g.pad || 0 }).k, tag = `h ${h.toFixed(1)}, ${y} m from the edge: `;
    assert.ok(k(0) > 0.3 && k(Math.PI) > 0.3, tag + 'along it'); assert.ok(k(Math.PI / 2) > 0.3, tag + 'away'); assert.equal(k(-Math.PI / 2), 0, tag + 'not deeper'); assert.equal(k(-0.5), 0, tag + 'not slanting in');
  }
  let t = 0, bench; at = { x: 0, y: 0.6, h: 0 }; const eyes = mk(); eyes.step(); eyes.guard(); const pad = createRemotePad({ listen: false, now: () => t * 1000 }), bus = createFakeSparkBus({ ids: [1, 2, 3, 4, 5, 6, 7, 8] }), lines = [], off = { x: 0, y: 0.6 }; let low = 9;
  const P = () => { const p = bench ? bench.pose() : { x: 0, y: 0, h: 0 }; return { x: p.x + off.x, y: p.y + off.y, h: p.h }; };
  bench = createBench({ bus, pad, now: () => t, print: l => lines.push(l), follow: () => ({ state: 'looking', target: null, people: [] }), followRoll: true, autoFollow: true, needPage: true, guard: () => ({ ...eyes.guard(), ageS: 0, allRound: true }), planner: (a, b) => ({ ok: true, path: [a, { x: a.x + 0.6, y: 0.6 }, b], note: '' }), poseSource: P, followSpeed: { get: () => 0.4, set: () => {} } });
  const run = s => { for (let i = 0; i < s * 50; i++) { t += 0.02; pad.pageSeen(); if (bus.step) bus.step(0.02); at = P(); eyes.step(); bench.step(); low = Math.min(low, at.y); } };
  run(0.3); let one = { x: 7, y: 0.6, frame: 'map' }; const take = pad.takeGoto; pad.takeGoto = () => { const r = one; one = null; return r || take(); };
  run(5); off.y -= 0.42; low = 9; run(25);   // its place on the map jumps 0.42 m, over the edge
  assert.ok(lines.some(l => /Summon: here/.test(l)), lines.slice(-4).join(' | ')); assert.ok(low > 0.1, 'never deeper: ' + low.toFixed(2));
});
console.log(`\n${passed} passed, ${failed} failed`); process.exit(failed ? 1 : 0);
