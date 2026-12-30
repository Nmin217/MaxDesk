'use strict';
// "Can we have it guess where it's at" (owner, 2026-12-30): starts on an empty map, works out which saved place it is in and where, then carries on there.
const assert = require('node:assert/strict');
const sim = require('../../tools/two_lidar_sim');
const { createSelfFinder, arrive } = require('../../robot/pi/find_self');
let passed = 0, failed = 0;
function test(name, fn) { try { fn(); passed++; console.log('PASS ' + name); } catch (e) { failed++; console.log('FAIL ' + name + ': ' + e.message); } }
const rect = (x0, x1, y0, y1) => ({ x0, x1, y0, y1 });
const OFFICE = { w: 12, h: 9, circs: [{ x: 9.6, y: -2.2, r: 0.2 }, { x: 5.2, y: -7.9, r: 0.15 }], rects: [rect(0.4, 2.2, -1.1, -0.3), rect(5, 6.4, -4.8, -4), rect(10.8, 11.7, -7.4, -5.6), rect(2.6, 3.1, -8.9, -7.2), rect(7.6, 8, -1.8, 0)] };
const SHOP = { w: 14, h: 8, circs: [{ x: 3, y: -5.2, r: 0.3 }, { x: 11, y: -2, r: 0.2 }], rects: [rect(6.2, 7.1, -8, -5.9), rect(8.8, 11.6, -4.9, -4.2), rect(0, 1.2, -3.2, -1.4), rect(4.4, 5.6, -1, 0)] };
const flip = room => ({ ...room, rects: room.rects.map(r => rect(r.x0, r.x1, -room.h - r.y1 + 0, -room.h - r.y0)).map(r => rect(r.x0, r.x1, Math.min(r.y0, r.y1), Math.max(r.y0, r.y1))), circs: room.circs.map(c => ({ ...c, y: -room.h - c.y })) });
const goal = (r, x, y) => { r.pad.goto = { frame: 'map', ...r.toMap(x, y) }; r.run(0.04); r.run(45, () => !!r.bench.status().summonMap); };
const UNITS = [sim.FIRST, sim.SECOND];
function mapped(room, start, stops) { const r = sim.rig({ units: UNITS, room, start, follow: true }); r.speed(0.6); for (const [x, y] of stops) goal(r, x, y); return { saved: JSON.parse(JSON.stringify(r.slam.toJSON())), rig: r }; }
const S1 = { x: 2, y: -3, heading: 0 }, office = mapped(OFFICE, S1, [[4, -6.4], [8.6, -6.6], [9.2, -3.6], [6.6, -2.4], [2.4, -3.4]]), shop = mapped(SHOP, { x: 2.5, y: -6.8, heading: 0 }, [[4.8, -3.4], [8, -3], [12.6, -3.2], [12.4, -6.4], [8.4, -6.2]]);
/** drives through the stops on an empty map with the finder looking; -> { hit, m, r } */
function lost(room, start, stops, maps) {
  const r = sim.rig({ units: UNITS, room, start, follow: true, seed: 5 }); r.speed(0.6); const f = createSelfFinder({ maps }); let hit = null, m = 0, l = r.world.pose, seen = null;
  for (const [x, y] of stops) { if (hit) break; r.pad.goto = { frame: 'map', ...r.toMap(x, y) }; r.run(0.04);
    r.run(45, () => { const p = r.world.pose; m += Math.hypot(p.x - l.x, p.y - l.y); l = p; const g = r.eyes.guard(); if (g.pts !== seen && !hit) { seen = g.pts; const near = g.pts.filter(q => Math.hypot(q.x, q.y) < 4); hit = f.look(near, r.bench.mapPose()); } return !hit && !!r.bench.status().summonMap; }); }
  return { hit, m, r };
}
const both = [{ name: 'Office', saved: office.saved }, { name: 'Shop', saved: shop.saved }];
/** where it really is, in the metres of the map that was started at `s` */
const real = (r, s) => { const p = r.world.pose, c = Math.cos(s.heading), q = Math.sin(s.heading), dx = p.x - s.x, dy = p.y - s.y; return { x: dx * c + dy * q, y: -dx * q + dy * c, h: p.heading - s.heading }; };
for (const [name, start, stops] of [['near the start, turned right round', { x: 3, y: -5, heading: 2.6 }, [[6, -6.6], [9.2, -4], [6.6, -2.6], [2.6, -3.4]]], ['in the far corner, askew', { x: 9.4, y: -6.6, heading: -1.1 }, [[9.2, -3.6], [6.4, -2.4], [2.6, -3.2], [4, -6.4]]]]) test(`two saved places, starts lost ${name}: says which and where, carries on there`, () => {
  const { hit, m, r } = lost(OFFICE, start, stops, both); assert.ok(hit, `not found in ${m.toFixed(1)} m`); assert.equal(hit.name, 'Office');
  const p = arrive({ slam: r.slam, eyes: r.eyes, bench: r.bench, saved: office.saved, shift: hit.shift, slamOpts: { size: 30, mapRange: 6, matchPoints: 500 } });
  const off = () => { const a = real(r, S1), b = r.bench.mapPose(); return [Math.hypot(a.x - b.x, a.y - b.y), Math.abs(Math.atan2(Math.sin(a.h - b.h), Math.cos(a.h - b.h)))]; };
  assert.ok(off()[0] < 0.3, `found ${off()[0].toFixed(2)} m off (${p.x.toFixed(1)}, ${p.y.toFixed(1)})`); r.run(2); assert.ok(off()[0] < 0.1 && off()[1] < 0.05, `after 2 s ${off().map(v => v.toFixed(2))}`);
  // and it can be sent to a spot on the SAVED map
  r.pad.goto = { frame: 'map', x: 4.4 - S1.x, y: -6.4 - S1.y }; r.run(0.04); r.run(50, () => !!r.bench.status().summonMap); const q = r.world.pose;
  assert.ok(Math.hypot(q.x - 4.4, q.y + 6.4) < 0.7 && !r.world.contacts, `sent to 4.4,-6.4, got to ${q.x.toFixed(1)},${q.y.toFixed(1)}`); console.log(`     found after ${m.toFixed(1)} m, fit ${hit.fit.toFixed(2)}`);
});
const nearPts = r => r.eyes.guard().pts.filter(q => Math.hypot(q.x, q.y) < 4);
test('switched off and on, not moved: knows at once, without driving; moved 1 m or turned: does not say so', () => {
  const at = office.rig.world.pose; let r = sim.rig({ units: UNITS, room: OFFICE, start: { x: at.x, y: at.y, heading: at.heading }, follow: true, seed: 9 }); r.run(1);
  const hit = createSelfFinder({ maps: both }).still(nearPts(r), r.bench.mapPose()); assert.ok(hit && hit.name === 'Office' && hit.still, 'knows');
  arrive({ slam: r.slam, eyes: r.eyes, bench: r.bench, saved: office.saved, shift: hit.shift, slamOpts: { size: 30, mapRange: 6, matchPoints: 500 } }); r.run(1);
  const a = real(r, S1), b = r.bench.mapPose(); assert.ok(Math.hypot(a.x - b.x, a.y - b.y) < 0.12, 'at the right spot');
  for (const [dx, dy, dh] of [[1, 0, 0], [0, -1, 0], [0.7, -0.7, 0], [0, 0, 1.57], [0, 0, 3.14]]) { r = sim.rig({ units: UNITS, room: OFFICE, start: { x: at.x + dx, y: at.y + dy, heading: at.heading + dh }, follow: true, seed: 9 }); r.run(1);
    assert.equal(createSelfFinder({ maps: both }).still(nearPts(r), r.bench.mapPose()), null, `${dx},${dy},${dh}`); }
});
const FAR = [[4.8, -3.4], [8, -3], [12.6, -3.2], [12.4, -6.4], [8.4, -6.2]];
test('a place it never saved: does not claim to know it', () => { const { hit, m } = lost(SHOP, { x: 2.5, y: -6.8, heading: 0.4 }, FAR, [both[0]]); assert.ok(m > 8, 'drove ' + m.toFixed(1)); assert.equal(hit, null); });
test('the mirror image of a saved place: does not claim to know it', () => { const { hit, m } = lost(flip(OFFICE), { x: 3, y: -4, heading: 0.4 }, [[6, -2.4], [9.2, -5], [6.6, -6.4], [2.6, -5.6]], both); assert.ok(m > 8, 'drove ' + m.toFixed(1)); assert.equal(hit, null); });
console.log(`\n${passed} passed, ${failed} failed`); process.exit(failed ? 1 : 0);
