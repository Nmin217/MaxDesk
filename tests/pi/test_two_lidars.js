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
// 30 Dec, real robot: the second one sticks out 3 in past the frame; the first saw it and the robot refused to turn.
test('two LiDARs: one sticking out past the frame is not an obstacle, a thing beside it is', () => {
  const units = [{ ...sim.FIRST }, { ...sim.SECOND, x: -0.227, y: -0.314 }], O = { x: 0, y: 0, h: 0 }, p = (u, x, y) => [u.x, u.y, x, y, true];
  const scans = { first: [p(units[0], -0.21, -0.31), p(units[0], -0.28, -0.33), p(units[0], -0.23, -0.45), p(units[0], 2, 0)], second: [p(units[1], 0.22, 0.23), p(units[1], -2, 0)] };
  const eyes = createBenchEyes({ units, rays: n => scans[n], now: () => 0, odom: () => O, bf: { step: () => null, reset() {} } }); eyes.step();
  assert.deepEqual(eyes.guard().pts.map(q => [+q.x.toFixed(2), +q.y.toFixed(2)]), [[-0.23, -0.45], [2, 0], [-2, 0]]);
});
// 28 Dec: swerve driving. By hand: forward + turn at once. Tap-to-go: no stopping to turn first.
function byHand(car) {
  const r = sim.rig({ units: [sim.FIRST], room: { w: 12, h: 9, rects: [], circs: [] }, start: { x: 2, y: -4.5, heading: 0 } });
  r.pad.pressed = n => n === 'start'; for (let k = 0; k < 3; k++) r.run(0.02); r.pad.pressed = () => false;
  assert.equal(r.bench.mode, 'Cart'); r.pad.car = car; r.pad.buttons.rb = true; r.pad.axes = { ly: -0.8, rx: -0.5 };
  const a = r.world.pose; let off = 0, turn = 0, h = a.heading;
  r.run(8, () => { const p = r.world.pose; off = Math.max(off, Math.abs(p.y - a.y)); turn += Math.atan2(Math.sin(p.heading - h), Math.cos(p.heading - h)); h = p.heading; });
  return { r, along: r.world.pose.x - a.x, off, turn };
}
test('by hand: forward and turn together = a straight line across the room while it turns; let go = its front is forward again', () => {
  const { r, along, off, turn } = byHand(false);
  assert.ok(turn > 3, 'turned ' + turn); assert.ok(along > 3.5 && off < 0.25, `along ${along}, off the line ${off}`);
  r.pad.axes = {}; r.run(1); const p = r.world.pose; r.pad.axes = { ly: -0.8 }; r.run(2);
  const q = r.world.pose, d = Math.atan2(q.y - p.y, q.x - p.x) - q.heading; assert.ok(Math.abs(Math.atan2(Math.sin(d), Math.cos(d))) < 0.15, 'front first again');
});
// 30 Dec, real floor: holding forward, the wheels crept 22 deg to the right (one side's wheels read a little faster).
test('by hand: forward only, one side rolling a little faster: the wheels stay straight', () => {
  const r = sim.rig({ units: [sim.FIRST], room: { w: 12, h: 9, rects: [], circs: [] }, start: { x: 2, y: -4.5, heading: 0 }, skew: { 1: 1.04, 5: 1.04 } });
  r.pad.pressed = n => n === 'start'; for (let k = 0; k < 3; k++) r.run(0.02); r.pad.pressed = () => false; r.pad.buttons.rb = true; r.pad.axes = { ly: -0.6 }; r.run(8);
  assert.ok(Math.abs(r.bench.pose().h) > 0.1, 'the wheels say it turned: ' + r.bench.pose().h);
  for (const a of r.bench.angles()) assert.ok(Math.abs(Math.sin(a)) < 0.03, 'wheel off straight: ' + a * 57.3);
});
// 30 Dec: sliding sideways it slowly turned (front wheels roll further) and so drifted backwards.
test('by hand: sideways with uneven wheels: the LiDARs keep it facing the same way', () => {
  const r = sim.rig({ units: [sim.FIRST, sim.SECOND], room: { w: 9, h: 9, rects: [{ x0: 0, x1: 1.2, y0: -9, y1: -7.5 }], circs: [] }, start: { x: 4, y: -3, heading: 0 }, roll: { 1: 1.08, 3: 1.08 } });
  r.pad.pressed = n => n === 'start'; for (let k = 0; k < 3; k++) r.run(0.02); r.pad.pressed = () => false; r.pad.buttons.rb = true; r.pad.axes = { lx: 0.5 }; const p = r.world.pose; r.run(9);
  const q = r.world.pose; assert.ok(p.y - q.y > 2, 'slid ' + (p.y - q.y));
  assert.ok(Math.abs(q.heading) < 0.07, 'turned ' + q.heading * 57.3); assert.ok(Math.abs(q.x - p.x) < 0.12, 'drifted ' + (q.x - p.x));
});
// 30 Dec: W, then quickly D: the wheels swung round while still rolling, rubbed, and it drifted.
test('by hand: switching keys fast: the wheels are not swung round while they roll', () => {
  const W = { ly: -0.5 }, D = { lx: 0.5 }, Z = { ly: 0.5 }, Q = { rx: -0.6 }, seq = [W, D, W, Z, D, Q, W, D, Z, Q, D];
  const r = sim.rig({ units: [sim.FIRST, sim.SECOND], room: { w: 12, h: 12, rects: [], circs: [] }, start: { x: 5, y: -6, heading: 0 } });
  r.pad.pressed = n => n === 'start'; for (let k = 0; k < 3; k++) r.run(0.02); r.pad.pressed = () => false; r.pad.buttons.rb = true;
  let worst = 0, la = r.bench.angles(), lp = r.world.pose, far = 0;
  for (const a of seq) { r.pad.axes = a; r.run(0.9, () => { const n = r.bench.angles(), p = r.world.pose, v = Math.hypot(p.x - lp.x, p.y - lp.y) / 0.02;
    if (Math.abs(p.heading - lp.heading) < 0.002) n.forEach((x, i) => { worst = Math.max(worst, v * Math.abs(Math.sin(x - la[i])) / 0.02); });
    la = n; lp = p; }); }
  assert.ok(worst < 1.8, 'sideways pull while rolling ' + worst.toFixed(1) + ' m/s2');   // 2.1-2.3 before
  r.pad.axes = {}; r.run(1); const a = r.world.pose; r.pad.axes = D; r.run(1.2); const b = r.world.pose;
  far = Math.hypot(b.x - a.x, b.y - a.y); assert.ok(far > 0.25, 'still gets going: ' + far.toFixed(2));
});
test('let go: it brakes at once from the speed it really has, straight, at every speed step, also turning', () => {
  for (const uncapped of [false, true]) for (const axes of [{ ly: -0.5 }, { lx: 0.5 }, { ly: -0.5, rx: 0.6 }]) for (const step of [0, 2, 9]) {
    const r = sim.rig({ units: [sim.FIRST, sim.SECOND], room: { w: 40, h: 40, rects: [], circs: [] }, start: { x: 20, y: -20, heading: 0 }, limits: { fullPower: uncapped } });
    if (step === 9 && !uncapped) for (const id of [1, 3, 5, 7]) r.bus.configure(id, { kind: 'drive', maxDuty: 0.12 });   // held back even more than it knows (a slope, a weak battery)
    let s = step; r.pad.takeDriveStep = () => { const v = s; s = 0; return v; };
    r.pad.pressed = n => n === 'start'; for (let k = 0; k < 3; k++) r.run(0.02); r.pad.pressed = () => false; r.pad.buttons.rb = true; r.pad.axes = axes; r.run(2);
    const a = r.world.pose; r.run(0.02); const v = Math.hypot(r.world.pose.x - a.x, r.world.pose.y - a.y) / 0.02; r.pad.axes = {};
    let last = r.world.pose, time = 0; r.run(2, t => { const p = r.world.pose; if (Math.hypot(p.x - last.x, p.y - last.y) / 0.02 > 0.05 || Math.abs(p.heading - last.heading) / 0.02 > 0.1) time = t; last = p; });
    assert.ok(time < v / 3 + 0.3, `${JSON.stringify(axes)} step ${step} ${uncapped ? 'uncapped' : 'capped'}: ${time.toFixed(2)} s from ${v.toFixed(2)} m/s`);
  }
});
test('a steering motor that is switched off: it stops and says which wheel', () => {
  const r = sim.rig({ units: [sim.FIRST, sim.SECOND], room: { w: 12, h: 12, rects: [], circs: [] }, start: { x: 5, y: -6, heading: 0 } });
  r.pad.pressed = n => n === 'start'; for (let k = 0; k < 3; k++) r.run(0.02); r.pad.pressed = () => false; r.pad.buttons.rb = true; r.pad.axes = { ly: -0.5 }; r.run(1);
  const st = r.bus.status; r.bus.status = id => (id === 6 ? { ...st(id), faults: ['steering cannot reach its target: jammed'] } : st(id)); r.run(0.6);
  const a = r.world.pose; r.run(1); assert.ok(Math.hypot(r.world.pose.x - a.x, r.world.pose.y - a.y) < 0.01, 'stands still');
  assert.ok(r.lines.some(l => /BL wheel: steering cannot/.test(l)), r.lines.slice(-3).join(' | '));
});
test("by hand with 'steer like a car' ticked: curves", () => { assert.ok(byHand(true).off > 1.5); });
test('Follow: you stand at its distance, give or take a few cm: the wheels stay still (30 Dec: wiggled for 50 s)', () => {
  const r = sim.rig({ units: [sim.FIRST, sim.SECOND], room: { w: 12, h: 10, rects: [], circs: [{ x: 6.1, y: -4.4, r: 0.1 }] }, start: { x: 5, y: -5, heading: 0 }, follow: true }); r.speed(0.45);
  r.run(20, t => r.world.setPerson({ x: 7.2, y: -5 - Math.max(0, 1.2 - 0.5 * t) })); const a = r.bench.angles(), p = r.world.pose; let most = 0;
  r.run(20, t => { r.world.setPerson({ x: 7.2 + 0.03 * Math.sin(3 * t), y: -5 }); r.bench.angles().forEach((q, i) => { most = Math.max(most, Math.abs(Math.atan2(Math.sin(q - a[i]), Math.cos(q - a[i])))); }); });
  assert.ok(Math.hypot(p.x - 5, p.y + 5) > 0.3, 'came closer first'); assert.ok(most < 0.1, `wheels swung ${(most * 57.3).toFixed(0)} deg`);
});
// Owner, 30 Dec: "when I use follow and walk down the building I had to stop and go back because the bot lost me": they walk faster than it drives.
test('Follow down a long hall, you walk 1 m/s and it does 0.6: still comes to you 16 m on, by itself; touches nothing', () => {
  const rects = []; for (let x = 4; x < 26; x += 3) rects.push({ x0: x, x1: x + 0.8, y0: -2.6, y1: -2 }, { x0: x + 1, x1: x + 1.5, y0: -8, y1: -7.4 });
  const r = sim.rig({ units: [sim.FIRST, sim.SECOND], room: { w: 28, h: 10, rects, circs: [] }, start: { x: 2, y: -5, heading: 0 }, follow: true, mapSize: 64 }); r.speed(0.6);
  r.run(40, t => { const x = Math.min(18, 3.4 + 0.5 * Math.min(3, Math.max(0, t - 1)) + Math.max(0, t - 4)), s = x < 18 ? 0.13 * Math.sin(5 * t) : 0; r.world.setStrangers([{ x: x + s, y: -4.9, r: 0.06 }, { x: x - s, y: -5.1, r: 0.06 }]); });   // two legs
  const p = r.world.pose, d = Math.hypot(p.x - 18, p.y + 5); assert.ok(d < 2.2, `ends ${d.toFixed(1)} m from you`); assert.equal(r.world.contacts || 0, 0);
});
// Owner, 30 Dec: "going down the long hallway with glass windows it gets close to the left side and stops": it had swapped onto the posts between the panes.
for (const [off, v] of [[0.6, 0.9], [0.45, 0.7]]) test(`Follow past window posts ${off} m beside you, you walk ${v} m/s: comes to you, not to a post`, () => {
  const rects = [{ x0: 0.5, x1: 27, y0: -6.6, y1: -6.4 }]; for (let x = 3; x < 26; x += 0.9) rects.push({ x0: x, x1: x + 0.12, y0: -5 + off - 0.05, y1: -5 + off + 0.05 });
  const r = sim.rig({ units: [sim.FIRST, sim.SECOND], room: { w: 28, h: 12, rects, circs: [] }, start: { x: 1.6, y: -5.5, heading: 0 }, follow: true, mapSize: 64 }); r.speed(0.6);
  r.run(45, t => { const x = Math.min(17, 3 + 0.6 * Math.min(3, Math.max(0, t - 1)) + v * Math.max(0, t - 4)), s = x < 17 ? 0.13 * Math.sin(5 * t) : 0; r.world.setStrangers([{ x: x + s, y: -4.95, r: 0.06 }, { x: x - s, y: -5.12, r: 0.06 }]); });
  const p = r.world.pose, d = Math.hypot(p.x - 17, p.y + 5); assert.ok(d < 2.4, `ends ${d.toFixed(1)} m from you, at ${p.x.toFixed(1)}, ${p.y.toFixed(1)}`); assert.equal(r.world.contacts || 0, 0);
});
// Owner, 30 Dec: a desk can't turn in a tight space. Follow slides at you, whichever way you go, and keeps facing the way it faced.
const LOOP = [[5.4, 8.1, -5.6, -4.4], [2.9, 3.15, -8.1, -1.9], [10.35, 10.6, -8.1, -1.9], [2.9, 10.6, -8.1, -7.85], [2.9, 10.6, -2.15, -1.9]].map(([x0, x1, y0, y1]) => ({ x0, x1, y0, y1 }));
for (const [deg0, open] of [[32, true], [-40, true], [10, true], [90, true], [-90, true], [180, true], [32, false], [180, false]]) test(`Follow, set off ${deg0} deg askew, ${open ? 'open space: its front ends up leading' : 'narrow passage: does not turn'}`, () => {
  const h0 = deg0 / 57.3, rects = open ? [] : [{ x0: 1, x1: 13, y0: -4.15, y1: -3.9 }, { x0: 1, x1: 13, y0: -6.1, y1: -5.85 }];
  const r = sim.rig({ units: [sim.FIRST, sim.SECOND], room: { w: 14, h: 10, rects, circs: [] }, start: { x: 2.5, y: -5, heading: h0 }, follow: true }); r.speed(0.4); let far = 0, off = 0;
  r.run(30, t => { const p = r.world.pose; r.world.setPerson(open ? { x: Math.min(12, Math.max(4.6, p.x + 2.2)), y: -5 - Math.max(0, 0.6 - 0.4 * t) } : { x: t < 2 ? 3.5 + 0.6 * t : Math.min(12, Math.max(4.7, p.x + 2.2)), y: -5 }); { const e = p.heading - h0; far = Math.max(far, Math.abs(Math.atan2(Math.sin(e), Math.cos(e))) * 57.3); } off = Math.max(off, Math.abs(p.y + 5)); return p.x < 9.5; });
  const p = r.world.pose, left = Math.abs(Math.atan2(Math.sin(p.heading), Math.cos(p.heading))) * 57.3; assert.ok(p.x > 8 && !r.world.contacts, 'got to ' + p.x.toFixed(1));
  if (open && Math.abs(deg0) > 20) assert.ok(left < 8 && far < Math.abs(deg0) + 15, `front off by ${left.toFixed(0)}, turned ${far.toFixed(0)}`); else assert.ok(far < 8, `turned ${far.toFixed(0)}`);
  assert.ok(off < 0.35, `left the line by ${off.toFixed(2)} m`); console.log(`     front off by ${left.toFixed(0)} deg at the end, turned ${far.toFixed(0)}, off the line ${(off * 100).toFixed(0)} cm`);
});
// Owner, 30 Dec: "Q and E just change modes". Presses of 0.3 and 1.1 s turned nothing. The page goes on sending 'nothing held' for 1.3 s after.
const key = (r, rx, sec, each) => { const kb = v => Object.defineProperty(r.pad, 'keyboard', { value: v, configurable: true }); const modes = new Set(), see = t => { modes.add(r.bench.status().mode); if (each) each(t); };
  kb(true); r.pad.buttons.rb = true; r.pad.axes = { rx }; r.run(sec, see); r.pad.axes = {}; r.run(1.3, see); r.pad.buttons.rb = false; kb(false); r.run(1, see); return [...modes].join(); };
for (const [what, rx, sec, lo, hi] of [['a tap of Q', -0.6, 0.12, 11, 20], ['a tap of E', 0.6, 0.12, -20, -11], ['Q held 2 s', -0.6, 2, 55, 110]]) test(`Follow, ${what}: turns, stays in Follow, does not forget the person, keeps the new heading`, () => {
  const r = sim.rig({ units: [sim.FIRST, sim.SECOND], room: { w: 16, h: 10, rects: [], circs: [] }, start: { x: 2.5, y: -5, heading: 0 }, follow: true }); r.speed(0.4);
  r.run(4, t => r.world.setPerson({ x: 4.3, y: -6.2 + Math.min(1.2, 0.5 * t) })); const id = r.bench.status().targetId, h0 = r.world.pose.heading; assert.ok(id !== null, 'following');
  const modes = key(r, rx, sec), turned = (r.world.pose.heading - h0) * 57.3; assert.equal(modes, 'Follow'); assert.ok(turned > lo && turned < hi, 'turned ' + turned.toFixed(0)); assert.equal(r.bench.status().targetId, id);
  const x0 = r.world.pose.x; r.run(8, t => r.world.setPerson({ x: 4.3 + 0.35 * t, y: -5 })); assert.ok(r.world.pose.x - x0 > 1, 'follows on without walking past again');
  const kept = (r.world.pose.heading - h0) * 57.3; assert.ok(Math.abs(kept - turned) < 5, `kept ${turned.toFixed(0)} -> ${kept.toFixed(0)}`); console.log(`     turned ${turned.toFixed(0)}, still ${kept.toFixed(0)} after following ${(r.world.pose.x - x0).toFixed(1)} m`);
});
test('Follow, Q held with a wall at its corner: does not turn into it', () => {
  const r = sim.rig({ units: [sim.FIRST, sim.SECOND], room: { w: 12, h: 10, rects: [{ x0: 1, x1: 6, y0: -4.62, y1: -4.4 }], circs: [] }, start: { x: 2.5, y: -5, heading: 0 }, follow: true });
  key(r, -0.6, 2); assert.ok(Math.abs(r.world.pose.heading) < 0.05 && !r.world.contacts, 'turned ' + (r.world.pose.heading * 57.3).toFixed(0));
});
test('a small turn by hand (Q / E) is kept by Follow', () => {
  const r = sim.rig({ units: [sim.FIRST, sim.SECOND], room: { w: 14, h: 10, rects: [{ x0: 1, x1: 13, y0: -4.15, y1: -3.9 }], circs: [] }, start: { x: 2.5, y: -5, heading: 0 }, follow: true }); r.speed(0.4);
  const lead = () => r.world.setPerson({ x: r.world.pose.x + 2.2, y: -5.0 }); r.run(2, t => r.world.setPerson({ x: 4.6, y: -5.6 + 0.3 * t })); r.run(3, lead);
  Object.defineProperty(r.pad, 'keyboard', { value: true, configurable: true }); r.pad.buttons.rb = true; r.pad.axes = { rx: -0.6 }; r.run(6, () => { lead(); return r.world.pose.heading < 0.2; });
  r.pad.axes = {}; r.run(1, lead); r.pad.buttons.rb = false; Object.defineProperty(r.pad, 'keyboard', { value: false, configurable: true }); const h = r.world.pose.heading;
  const x0 = r.world.pose.x; r.run(14, t => r.world.setPerson({ x: Math.min(11, x0 + 1.9 + 0.35 * t), y: -5 })); assert.ok(r.world.pose.x - x0 > 1.5, 'followed on: ' + (r.world.pose.x - x0).toFixed(1));
  assert.ok(h > 0.12 && h < 0.34, 'turned by hand ' + (h * 57.3).toFixed(0)); assert.ok(Math.abs(r.world.pose.heading - h) < 0.07, `${(h * 57.3).toFixed(0)} -> ${(r.world.pose.heading * 57.3).toFixed(0)} deg`);
});
for (const [what, roll] of [['good wheels', null], ['one side rolls 4 % further', { 1: 1.04, 5: 1.04 }]]) test(`Follow, two LiDARs: led round a 1.7 m wide passage, front, left, back, right: never turns (${what})`, () => {
  const r = sim.rig({ units: [sim.FIRST, sim.SECOND], room: { w: 14, h: 12, rects: LOOP, circs: [] }, start: { x: 5, y: -7, heading: 0 }, follow: true, roll }); r.speed(0.6);
  const way = [[7, -7], [9.5, -7], [9.5, -3], [4, -3], [4, -7]]; let k = 1, who = { x: 6.4, y: -7 }, turned = 0;
  r.run(75, t => { const [gx, gy] = way[k] || way[way.length - 1], d = Math.hypot(gx - who.x, gy - who.y), p = r.world.pose, gap = Math.hypot(who.x - p.x, who.y - p.y);
    if (t > 1 && gap < 2.4 && d > 0.02) { who = { x: who.x + (gx - who.x) / d * 0.012, y: who.y + (gy - who.y) / d * 0.012 }; } else if (d <= 0.02 && k < way.length) k++;
    r.world.setPerson(who); turned = Math.max(turned, Math.abs(p.heading)); return k < way.length; });
  assert.ok(k >= way.length, `led all the way: only to ${who.x.toFixed(1)},${who.y.toFixed(1)}, robot ${JSON.stringify(r.world.pose)} ${r.lines.slice(-3).join(' / ')}`);
  assert.ok(turned < 0.14 && !r.world.contacts, `turned ${(turned * 57.3).toFixed(0)} deg, ${r.world.contacts} contacts`); console.log(`     turned at most ${(turned * 57.3).toFixed(1)} deg`);
});
for (const [n, units, still] of [['one', [sim.FIRST], 1.5], ['two', [sim.FIRST, sim.SECOND], 0.4]]) test(`tap-to-go to a spot behind, ${n} LiDAR(s): ${n === 'one' ? 'turns while driving' : 'open room: sets off at once and brings its front round on the way'}`, () => {
  const r = sim.rig({ units, room: { w: 12, h: 9, rects: [], circs: [] }, start: { x: 8, y: -4.5, heading: 0 }, follow: true }); r.speed(0.4);
  r.pad.goto = { frame: 'map', ...r.toMap(2.5, -3) }; r.run(0.04); let stood = 0, both = 0, turned = 0, l = r.world.pose;
  r.run(40, () => { const p = r.world.pose, v = Math.hypot(p.x - l.x, p.y - l.y) / 0.02, w = Math.abs(p.heading - l.heading) / 0.02; if (v < 0.03) stood += 0.02; else if (w > 0.08) both += 0.02; turned = Math.max(turned, Math.abs(p.heading)); l = p; return !!r.bench.status().summonMap; });
  assert.ok(Math.hypot(r.world.pose.x - 2.5, r.world.pose.y + 3) < 0.6, 'arrived'); assert.equal(r.world.contacts, 0);
  assert.ok(stood < still, `stood still ${stood.toFixed(1)} s`); if (n === 'one') assert.ok(both > 1, `both at once ${both.toFixed(1)} s`); else assert.ok(both > 1 && turned > 2.6 && turned < 3.4, 'turned ' + (turned * 57.3).toFixed(0) + ' deg');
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
