'use strict';
// One or two LiDARs in the bench program: robot/pi/bench_eyes.js, on tools/two_lidar_sim.js's pretend room.   node tests/pi/test_two_lidars.js
const assert = require('node:assert/strict');
const { createBenchEyes } = require('../../robot/pi/bench_eyes');
const sim = require('../../tools/two_lidar_sim');
let passed = 0, failed = 0;
function test(name, fn) { try { fn(); passed++; console.log('PASS ' + name); } catch (e) { failed++; console.log('FAIL ' + name + ': ' + e.message); } }
const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg}: expected ${b}, got ${a}`);

function hand(units, extra = {}) {   // scans, clock and wheels by hand
  const s = { scans: {}, t: 0, O: { x: 0, y: 0, h: 0 }, steps: [] };
  s.eyes = createBenchEyes({ units, rays: n => s.scans[n] || null, now: () => s.t, odom: () => ({ ...s.O }),
    bf: { step: (pts, t, P) => { s.steps.push({ pts, P }); return { state: 'looking' }; }, reset() {} }, ...extra });
  return s;
}
const A = { name: 'first', x: 0.216, y: 0.216 }, B = { name: 'second', x: -0.216, y: -0.216 };
const hit = (u, x, y) => [u.x, u.y, x, y, 1];

test('one LiDAR: its points as they are, its age', () => {
  const s = hand([A]); s.scans.first = [hit(A, 2, 1), hit(A, 0.1, 0.1), [A.x, A.y, 9, 9, 0]]; s.eyes.step(); s.t = 0.2;
  const g = s.eyes.guard();
  assert.deepEqual(g.pts, [{ x: 2, y: 1 }, { x: 0.1, y: 0.1 }]); near(g.ageS, 0.2, 1e-9, 'age'); assert.equal(g.silent, null);
});
test('one LiDAR, place unknown: points as if from the centre, with the extra margin', () => {
  const s = hand([A], { wallAt: { x: 0, y: 0 }, wallPad: 0.3 }); s.scans.first = [hit(A, 2.216, 1.216)]; s.eyes.step();
  const g = s.eyes.guard(); near(g.pts[0].x, 2, 1e-9, 'x'); near(g.pts[0].y, 1, 1e-9, 'y'); assert.equal(g.pad, 0.3);
});
test('two LiDARs: both sets of points, not the robot itself; the age is the older one\'s, by name', () => {
  const s = hand([A, B]); s.scans.first = [hit(A, 2, 0), hit(A, 0, 0.1)]; s.eyes.step(); s.t = 0.4; s.scans.second = [hit(B, -2, 0)]; s.eyes.step();
  const g = s.eyes.guard(); assert.deepEqual(g.pts.map(p => p.x), [2, -2]); near(g.ageS, 0.4, 1e-9, 'age'); assert.equal(g.silent, 'first');
});
test('two LiDARs, only one ever answered: counts as silent', () => {
  const s = hand([A, B]); s.scans.first = [hit(A, 2, 0)]; s.eyes.step(); assert.ok(s.eyes.guard().ageS > 1); assert.equal(s.eyes.guard().silent, 'second');
});
test('two LiDARs while turning: the older scan is moved, so a thing both see is in one place', () => {
  const s = hand([A, B]); s.scans.second = [hit(B, 2, 0)]; s.eyes.step();
  s.O = { x: 0.1, y: 0, h: 0.2 }; s.t = 0.05;   // rolled 10 cm, turned 0.2 rad; the thing is still at room (2, 0)
  const x = 1.9 * Math.cos(0.2), y = -1.9 * Math.sin(0.2);
  s.scans.first = [hit(A, x, y)]; s.eyes.step();
  for (const p of s.eyes.guard().pts) { near(p.x, x, 1e-9, 'x'); near(p.y, y, 1e-9, 'y'); }
  assert.equal(s.steps.length, 1, 'Follow and the map step once per scan of the first');
});
test('backing up to a bin in the first one\'s blind wedge: one LiDAR hits it, two stop short', () => {
  const a = sim.backUp([sim.FIRST]), b = sim.backUp([sim.FIRST, sim.SECOND]);
  assert.equal(a.mode, 'Cart'); assert.equal(a.hit, true, 'the wedge is really blind with one');
  assert.equal(b.hit, false); assert.ok(b.gap > 0.25 && b.gap < 0.5, 'gap ' + b.gap);
});
for (const q of ['first', 'second']) test(`the ${q} LiDAR goes silent while driving: stops within 0.25 m, stays, says which`, () => {
  const g = sim.goesQuiet(q); assert.ok(g.v > 0.15, 'was driving: ' + g.v); assert.ok(g.rolled < 0.25, 'rolled ' + g.rolled); assert.ok(g.after < 0.01); assert.ok(g.said);
});
test('summon on the map with two: arrives, no contact, the map position holds', () => {
  const t = sim.trips([sim.FIRST, sim.SECOND], { stops: [[6, -1.2], [1.2, -3]] });
  assert.equal(t.arrived, 2); assert.equal(t.contacts, 0); assert.ok(t.worst < 0.12, 'map off by ' + t.worst);
});
console.log(`\n${passed} passed, ${failed} failed`); process.exit(failed ? 1 : 0);
