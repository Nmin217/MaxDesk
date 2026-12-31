'use strict';
// New and gone things on a finished map (robot/pi/map_changes.js).   node tests/pi/test_map_changes.js
const assert = require('node:assert/strict');
const { createSlam } = require('../../robot/pi/slam'), { createMapChanges } = require('../../robot/pi/map_changes'), { planRoute } = require('../../robot/pi/map_plan');
const { pack, unpack } = require('../../robot/pi/route_worker'), { swapSlam } = require('../../robot/pi/find_self');
let passed = 0, failed = 0;
function test(name, fn) { try { fn(); passed++; console.log('PASS ' + name); } catch (e) { failed++; console.log('FAIL ' + name + ': ' + e.message); } }
const box = (x0, y0, x1, y1) => [[x0, y0, x1, y0], [x1, y0, x1, y1], [x1, y1, x0, y1], [x0, y1, x0, y0]], ROOM = box(-4, -2, 4, 2), OLD = box(-1.2, 1, -0.6, 1.6), DESK = box(0.8, -0.4, 1.6, 0.4);
/** what a LiDAR in the robot's middle sees, robot frame */
function scan(segs, p) {
  const out = []; for (let a = 0; a < 360; a++) { const g = p.h + a * Math.PI / 180, c = Math.cos(g), s = Math.sin(g); let best = 9;
    for (const [ax, ay, bx, by] of segs) { const ex = bx - ax, ey = by - ay, d = c * ey - s * ex; if (Math.abs(d) < 1e-9) continue; const t = ((ax - p.x) * ey - (ay - p.y) * ex) / d, u = ((ax - p.x) * s - (ay - p.y) * c) / d; if (t > 0.05 && u >= 0 && u <= 1 && t < best) best = t; }
    if (best < 9) out.push({ x: best * Math.cos(a * Math.PI / 180), y: best * Math.sin(a * Math.PI / 180) }); }
  return out;
}
const plan = [{ kind: 'floor', pts: [[-4, -2], [4, -2], [4, 2], [-4, 2]] }, { kind: 'wall', pts: [[-4, -2], [4, -2], [4, 2], [-4, 2], [-4, -2]] }];
const OPT = { size: 20, square: false }, saved = (() => { const s = createSlam(OPT), segs = ROOM.concat(OLD); for (let k = 0; k < 60; k++) { const p = { x: -3 + k * 0.1, y: -1, h: 0 }; s.setPose(p, p); s.update(scan(segs, p), p, k / 10); } return s.toJSON(); })();
function rig(was = null) { const s = swapSlam(createSlam({ ...OPT, saved })); s.lock(true); const r = { s, T: 0, log: [] }; r.ch = createMapChanges({ slam: s, plan, saved: was, wall: () => r.T, log: m => r.log.push(m) }); s.setLayer(r.ch);
  /** one drive along y = -1; then `away` seconds elsewhere */
  r.pass = (segs, away = 100, sec = 12, x = null) => { for (let t = 0; t < sec; t += 0.1) { r.T += 0.1; const p = { x: x === null ? -3 + 6 * t / sec : x, y: -1, h: 0 }; r.ch.note(scan(segs, p), p, 0.8, r.T); } r.T += away; }; return r; }
const at = (s, x, y) => { for (let a = -0.1; a <= 0.1; a += 0.05) for (let b = -0.1; b <= 0.1; b += 0.05) if (s.occupied(x + a, y + b)) return true; return false; };
const route = s => planRoute(unpack(pack(s)), { x: -3, y: -0.5, h: 0 }, { x: 3, y: -0.5 }, {}), near = r => Math.min(...r.path.flatMap((p, k) => k ? Array.from({ length: 21 }, (_, q) => { const u = r.path[k - 1], x = u.x + (p.x - u.x) * q / 20, y = u.y + (p.y - u.y) * q / 20; return Math.hypot(Math.max(0, 0.8 - x, x - 1.6), Math.max(0, Math.abs(y) - 0.4)); }) : [9]));

test('a new desk: on the map after three passes, not before, and trips go round it', () => {
  const r = rig(); assert.ok(near(route(r.s)) < 0.2, 'the way was straight past it, too close');   // on the side it saw: nobody knows how deep the desk is behind that
  r.pass(ROOM.concat(OLD, DESK)); r.pass(ROOM.concat(OLD, DESK)); assert.ok(!at(r.s, 1.2, -0.4), 'two passes: not yet'); assert.equal(r.log.length, 0);
  r.pass(ROOM.concat(OLD, DESK)); assert.ok(at(r.s, 1.2, -0.4), 'three passes'); assert.equal(r.log.length, 1, r.log.join());
  const q = route(r.s); assert.ok(q.ok && near(q) > 0.3, 'goes round: ' + near(q));
});
test('a chair that stands somewhere else each time, and somebody waiting for five minutes: never on the map', () => {
  const r = rig(); for (const x of [0.5, 1.5, 2.5, 1, 2]) r.pass(ROOM.concat(OLD, box(x, 0, x + 0.4, 0.4))); assert.equal(r.ch.size.added, 0);
  const q = rig(); q.pass(ROOM.concat(OLD, box(1, 0, 1.3, 0.3)), 100, 300, 0); assert.equal(q.ch.size.added, 0);
});
test('a thing that went away: off the map after three passes; a new one that goes again too', () => {
  const r = rig(); assert.ok(at(r.s, -0.9, 1)); r.pass(ROOM); r.pass(ROOM); assert.ok(at(r.s, -0.9, 1), 'two passes: still there'); r.pass(ROOM); assert.ok(!r.s.occupied(-0.9, 1.0) && r.ch.size.gone > 5, JSON.stringify(r.ch.size));
  const q = rig(); for (let k = 0; k < 3; k++) q.pass(ROOM.concat(OLD, DESK)); assert.ok(q.ch.size.added > 5); q.pass(ROOM.concat(OLD)); assert.equal(q.ch.size.added, 0);
});
test('the walls of the floor plan stay, even with a position 20 cm off; the map file and finding the place are not touched', () => {
  const r = rig(), before = r.s.toJSON().lo8; for (let k = 0; k < 4; k++) for (let t = 0; t < 12; t += 0.1) { r.T += t ? 0.1 : 100; const p = { x: -3 + t / 2, y: -1, h: 0 }; r.ch.note(scan(ROOM.concat(OLD), p), { ...p, y: p.y + 0.2 }, 0.8, r.T); }
  for (const x of [-3, 0, 3]) assert.ok(at(r.s, x, -2) && at(r.s, x, 2), 'wall at ' + x); for (let k = 0; k < 3; k++) r.pass(ROOM.concat(DESK)); assert.equal(r.s.toJSON().lo8, before);
});
test('switched off in between: it goes on counting where it was; a bad fit, or turning fast, counts for nothing', () => {
  const r = rig(); r.pass(ROOM.concat(OLD, DESK)); r.pass(ROOM.concat(OLD, DESK)); const q = rig(JSON.parse(JSON.stringify(r.ch.toJSON()))); q.T = r.T; assert.equal(q.ch.size.added, 0); q.pass(ROOM.concat(OLD, DESK)); assert.ok(at(q.s, 1.2, -0.4));
  const z = rig(JSON.parse(JSON.stringify(q.ch.toJSON()))); assert.deepEqual(z.ch.size, q.ch.size);
  const w = rig(); for (let k = 0; k < 4; k++) { w.T += 100; for (let t = 0; t < 12; t += 0.1) { w.T += 0.1; const p = { x: -3 + t / 2, y: -1, h: 0 }; w.ch.note(scan(ROOM.concat(DESK), p), p, 0.3, w.T); } } assert.deepEqual(w.ch.size, { added: 0, gone: 0 });
});
console.log(`${passed} passed, ${failed} failed`); process.exit(failed ? 1 : 0);
