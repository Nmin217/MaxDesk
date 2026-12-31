'use strict';
// Follow in a pocket: something too low for the LiDAR ahead, things on both sides (30 Dec, real robot: it slid left, right, left ... three
// times a second for 25 s). It must plan a way round instead.   node tests/pi/test_boxed_in.js
const assert = require('node:assert/strict');
const sim = require('../../tools/two_lidar_sim');
let passed = 0, failed = 0;
function test(name, fn) { try { fn(); passed++; console.log('PASS ' + name); } catch (e) { failed++; console.log('FAIL ' + name + ': ' + e.message); } }
const rect = (x0, x1, y0, y1) => ({ x0, x1, y0, y1 });
const turns = r => { let n = 0, last = ''; for (const l of r.lines) { const m = /going round it \((left|right)\)/.exec(l); if (m) { if (last && m[1] !== last) n++; last = m[1]; } } return n; };
/** side: how far the side walls are from the robot's middle line; back: the pocket is closed behind too */
function pocket({ side = 0.95, seed = 1, back = false, low = true, longer = 0 } = {}) {
  const Y = -4, rects = [rect(2.2 - longer, 4.6, Y + side, Y + side + 0.1), rect(2.2, 4.6, Y - side - 0.1, Y - side)];
  if (back) rects.push(rect(1.6, 1.7, Y - side - 0.1, Y + side + 0.1), rect(1.6, 2.3, Y + side, Y + side + 0.1), rect(1.6, 2.3, Y - side - 0.1, Y - side));
  const bar = rect(4.3, 4.6, Y - side, Y + side), room = { w: 11, h: 8, rects: low ? rects : rects.concat(bar), circs: [], low: low ? [bar] : [] };
  const r = sim.rig({ units: [sim.FIRST, sim.SECOND], room, start: { x: back ? 2.5 : 2.9, y: Y, heading: 0 }, follow: true, seed }); r.speed(0.4); r.Y = Y; r.rects = room.rects; return r;
}
const at = r => `at ${r.world.pose.x.toFixed(2)},${r.world.pose.y.toFixed(2)}, swapped sides ${turns(r)} times, ${r.world.contacts} contacts: ${r.lines.filter(l => !/Following #|Wall stop|Angles/.test(l)).slice(-5).join(' / ')}`;
// They shift their feet every 8 s, as people do: somebody dead still for 30 s is let go as a thing (bench_follow.js stillS), and that is not what is tested here.
const goodGo = (r, sec) => { let t0 = 0; r.run(sec, t => { t0 = t; r.world.setPerson({ x: 5 + Math.min(1.4, 0.4 * Math.max(0, t - 3)), y: r.Y - 0.6 + Math.min(0.6, 0.4 * t) + (t > 8 ? 0.35 * Math.max(0, Math.sin(t * Math.PI / 8)) : 0) }); return Math.hypot(r.world.pose.x - 6.4, r.world.pose.y - r.Y) > 1.9 || t < 3; }); return t0; };

for (const [side, seed] of [[0.95, 1], [0.8, 2], [1.05, 3]]) test(`low bar ahead, walls ${side} m to each side: finds the way round, no rocking`, () => {
  const r = pocket({ side, seed }); const t = goodGo(r, 75);
  assert.ok(Math.hypot(r.world.pose.x - 6.4, r.world.pose.y - r.Y) <= 2, 'did not get to the person: ' + at(r));
  assert.ok(turns(r) <= 6 && !r.world.contacts, at(r)); console.log(`     ${t.toFixed(0)} s, swapped ${turns(r)} times`);
});
test('closed in on every side: says so and stands still, no rocking', () => {
  const r = pocket({ side: 1, back: true }); goodGo(r, 25); const a = r.world.pose, n = turns(r); let path = 0, p = a;
  r.run(15, () => { const q = r.world.pose; path += Math.hypot(q.x - p.x, q.y - p.y); p = q; });
  assert.ok(r.lines.some(l => l.includes('boxed in')), at(r)); assert.ok(path < 1.2 && turns(r) - n <= 2 && !r.world.contacts, `rolled ${path.toFixed(2)} m, ${at(r)}`);
});
// 30 Dec, after the ramp: out of sight on the way round it drove on for 25 s, past the owner, then swung its wheels at next to no speed.
for (const [what, screen] of [['the spot is in plain view and empty', false], ['the spot is behind a rail', true]]) test(`on the way round and they are gone, ${what}: soon waits, says so, wheels still`, () => {
  const r = pocket({}); const began = () => r.lines.some(l => l.includes('taking the way round')); let who = null;
  r.run(60, t => { r.world.setPerson(who = { x: 5 + Math.min(1.4, 0.4 * Math.max(0, t - 3)), y: r.Y - 0.6 + Math.min(0.6, 0.4 * t) }); return !began(); }); assert.ok(began(), 'way round began: ' + at(r));
  if (screen) r.rects.push(rect(4.4, 4.5, r.Y - 0.9, r.Y + 0.9)); r.world.setPerson(null); let stopT = 0, l = r.world.pose, far = 0, path = 0;
  r.run(35, t => { const p = r.world.pose, v = Math.hypot(p.x - l.x, p.y - l.y); path += v; if (v / 0.02 > 0.03) stopT = t; far = Math.max(far, Math.hypot(p.x - who.x, p.y - who.y)); l = p; });
  const a = r.bench.angles(); let most = 0; r.run(6, () => r.bench.angles().forEach((q, i) => { most = Math.max(most, Math.abs(Math.atan2(Math.sin(q - a[i]), Math.cos(q - a[i])))); }));
  console.log(`     drove on ${path.toFixed(1)} m, ${far.toFixed(1)} m from the spot at most`);
  assert.ok(r.lines.some(l2 => /Waiting here: walk past me/.test(l2)), 'says so: ' + at(r)); assert.ok(path < 2.5, `drove on ${path.toFixed(1)} m: ` + at(r)); assert.ok(most < 0.1 && !r.world.contacts, `wheels ${(most * 57.3).toFixed(0)} deg, ` + at(r));
});
console.log(`\n${passed} passed, ${failed} failed`); process.exit(failed ? 1 : 0);
