'use strict';
// Which side goes first (robot/pi/lead_side.js): bench = its front, desk = a narrow end, the 48 in front with a lot of space, no room = no turning.
const assert = require('assert/strict'), { createLead, BENCH, DESK } = require('../../robot/pi/lead_side');
let passed = 0, failed = 0; const test = (n, f) => { try { f(); passed++; console.log('PASS ' + n); } catch (e) { failed++; console.log('FAIL ' + n + ': ' + e.message); } };
const deg = a => a * 57.2958, wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
// drives along +x at 0.4 m/s in a hall; half(x) = how far the walls are from the middle line
function drive(cfg, h0, half, sec = 40, blind = false) {
  const lead = createLead(cfg); let h = h0, x = 0, turned = 0; const log = [];
  for (let t = 0; t < sec; t += 0.1) {
    const pts = []; for (let a = x - 6; a < x + 6; a += 0.1) for (const s of [-1, 1]) { const dx = a - x, dy = s * half(a); pts.push({ x: dx * Math.cos(h) + dy * Math.sin(h), y: -dx * Math.sin(h) + dy * Math.cos(h) }); }
    const r = lead.step(t, { h, vx: 0.4 * Math.cos(h), vy: -0.4 * Math.sin(h), pts: blind ? null : pts });
    if (r.w !== null) { const near = half(x); log.push({ x, near }); h += r.w * 0.1; turned += Math.abs(r.w * 0.1); } x += 0.04;
  }
  return { h: deg(wrap(h)), turned: deg(turned), log };
}
for (const d of [0, 15, 45, 90, 135, 180, -90, -170]) test(`bench, ${d} deg off, room: front first, turned no more than it had to`, () => {
  const r = drive(BENCH, d / 57.2958, () => 1.5); if (Math.abs(d) > 20) { assert.ok(Math.abs(r.h) < 4, 'ends ' + r.h.toFixed(0)); assert.ok(r.turned < Math.abs(d) + 6, 'turned ' + r.turned.toFixed(0)); } else assert.equal(r.turned, 0); });
test('bench, 1.8 m wide passage or blind: does not turn', () => { assert.equal(drive(BENCH, 1.6, () => 0.9).turned, 0); assert.equal(drive(BENCH, 1.6, () => 3, 20, true).turned, 0); });
test('desk, a normal hall (3 m): a narrow end first, whichever is nearer', () => { for (const d of [0, 60, 120, 180, -60]) { const r = drive(DESK, d / 57.2958, () => 1.5); assert.ok(Math.abs(Math.abs(r.h) - 90) < 4, `${d}: ends ${r.h.toFixed(0)}`); assert.ok(r.turned < 96, 'turned ' + r.turned.toFixed(0)); } });
test('desk, a big room: the 48 in front first', () => { for (const d of [90, -90, 40]) assert.ok(Math.abs(drive(DESK, d / 57.2958, () => 4).h) < 4); });
test('desk, 1.8 m wide: does not turn', () => { for (const d of [0, 45, 90]) assert.equal(drive(DESK, d / 57.2958, () => 0.9).turned, 0); });
test('desk, from a big room into a 1.6 m hall: is narrow end first BEFORE it gets there, and never turns where its corners would not fit', () => {
  const r = drive(DESK, 0, x => (x < 9 ? 4 : 0.8)); assert.ok(Math.abs(Math.abs(r.h) - 90) < 6, 'ends ' + r.h.toFixed(0)); assert.ok(r.log.every(q => q.near > 0.85)); });
test('a hall 1.9 m each side, give or take: does not swap sides over and over', () => { const r = drive(DESK, 0, x => 1.75 + 0.2 * Math.sin(x * 2), 60); assert.ok(r.turned < 190, 'turned ' + r.turned.toFixed(0)); });
console.log(`\n${passed} passed, ${failed} failed`); process.exitCode = failed ? 1 : 0;
