'use strict';
// LiDAR person tracker (robot/pi/person_tracker.js): node tests/pi/test_person_tracker.js
const assert = require('node:assert/strict');
const { createPersonTracker } = require('../../robot/pi/person_tracker');
let passed = 0, failed = 0;
function test(name, fn) { try { fn(); passed++; console.log('PASS ' + name); } catch (e) { failed++; console.log('FAIL ' + name + ': ' + e.message); } }

// Two legs 25 cm apart, each a 10 cm arc of points (what a low LiDAR sees of a person).
function legs(x, y) { const o = []; for (const dx of [-0.12, 0.12]) for (let a = 0; a < 5; a++) o.push({ x: x + dx + 0.05 * Math.cos(a), y: y + 0.05 * Math.sin(a) }); return o; }
function wall(x0, x1, y) { const o = []; for (let x = x0; x <= x1; x += 0.05) o.push({ x, y }); return o; }

test('a walking person keeps one ID; speed and direction come out right', () => {
  const tr = createPersonTracker();
  for (let i = 0; i <= 30; i++) tr.update([...legs(2 + 0.08 * i, 3), ...wall(0, 6, 1)], i * 0.1);   // 0.8 m/s along x
  const t = tr.tracks();
  assert.equal(t.length, 1);
  assert.ok(Math.abs(t[0].x - 4.4) < 0.05, 'x ' + t[0].x);
  assert.ok(Math.abs(t[0].vx - 0.8) < 0.1 && Math.abs(t[0].vy) < 0.1, `v ${t[0].vx} ${t[0].vy}`);
});

test('walls and big furniture are not people; one stray point is not a person', () => {
  const tr = createPersonTracker();
  for (let i = 0; i < 10; i++) tr.update([...wall(0, 6, 1), ...wall(3, 4, 5), { x: 5, y: 7 }], i * 0.1);
  assert.equal(tr.tracks().length, 0);
});

test('a chair that never moves fades out; someone who walked in and then stands still stays; so does the followed person', () => {
  const tr = createPersonTracker();
  const chair = [{ x: 1, y: 1 }, { x: 1.03, y: 1.01 }, { x: 1.05, y: 1 }];
  let followed = null;
  for (let i = 0; i < 300; i++) {   // 30 s: B walks in over 2 s and stands; C stands still all along but is followed
    const bx = 3 + Math.min(i, 20) * 0.05;
    if (i === 5) followed = tr.tracks().find(p => p.x > 5).id;
    tr.update([...chair, ...legs(bx, 3), ...legs(6, 1)], i * 0.1, null, followed ? new Set([followed]) : null);
  }
  const xs = tr.tracks().map(p => Math.round(p.x)).sort();
  assert.deepEqual(xs, [4, 6], 'tracks at ' + JSON.stringify(tr.tracks()));
});

test('two people crossing paths keep their own IDs', () => {
  const tr = createPersonTracker();
  let a = null, b = null;
  for (let i = 0; i <= 40; i++) {
    const t = i * 0.1, ax = 1 + 0.1 * i, bx = 5 - 0.1 * i;   // walk toward each other 0.8 m apart sideways, pass at i=20
    tr.update([...legs(ax, 2), ...legs(bx, 2.8)], t);
    if (i === 5) { const tt = tr.tracks(); a = tt.find(p => p.x < 3).id; b = tt.find(p => p.x > 3).id; }
  }
  const tt = tr.tracks();
  assert.equal(tt.find(p => p.id === a).x > 4, true, 'A ended on the right');
  assert.equal(tt.find(p => p.id === b).x < 2, true, 'B ended on the left');
});

test('someone who walks out of view is dropped after 2 s', () => {
  const tr = createPersonTracker();
  for (let i = 0; i < 10; i++) tr.update(legs(2, 2), i * 0.1);
  assert.equal(tr.tracks().length, 1);
  for (let i = 10; i < 35; i++) tr.update([], i * 0.1);
  assert.equal(tr.tracks().length, 0);
});

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
