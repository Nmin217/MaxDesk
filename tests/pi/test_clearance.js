'use strict';
// Closest gap (robot/pi/clearance.js): node tests/pi/test_clearance.js
const assert = require('node:assert/strict');
const { closestGap } = require('../../robot/pi/clearance');

let passed = 0, failed = 0;
function test(name, fn) { try { fn(); passed++; console.log('PASS ' + name); } catch (e) { failed++; console.log('FAIL ' + name + ': ' + e.message); } }
const PX = 0.02, at = (x, y, type) => ({ x: x / PX, y: y / PX, hit: true, type });   // metres -> px
const desk = { x: 5 / PX, y: 5 / PX, th: 0 };   // heading 0: forward = up the screen (-y), right = +x

test('a wall 20 cm in front of the front edge', () => {
  const g = closestGap([at(5, 5 - 0.381 - 0.2)], desk);
  assert.equal(g.side, 'front'); assert.ok(Math.abs(g.gap_m - 0.2) < 1e-6);
});

test('back, left and right edges', () => {
  assert.equal(closestGap([at(5, 5 + 0.381 + 0.1)], desk).side, 'back');
  assert.equal(closestGap([at(5 - 0.61 - 0.1, 5)], desk).side, 'left');
  assert.equal(closestGap([at(5 + 0.61 + 0.1, 5)], desk).side, 'right');
});

test('a corner, and the nearest of several points wins', () => {
  const g = closestGap([at(5 + 0.61 + 0.3, 5), at(5 - 0.61 - 0.03, 5 - 0.381 - 0.04)], desk);
  assert.equal(g.side, 'front-left corner'); assert.ok(Math.abs(g.gap_m - 0.05) < 1e-6);
});

test('turned 90 degrees clockwise: the old right side is now the front', () => {
  const g = closestGap([at(5 + 0.381 + 0.2, 5)], { ...desk, th: Math.PI / 2 });
  assert.equal(g.side, 'front'); assert.ok(Math.abs(g.gap_m - 0.2) < 1e-6);
});

test('a person is labelled; nothing in range -> null; misses ignored', () => {
  assert.equal(closestGap([at(5, 5 - 1, 'person')], desk).type, 'person');
  assert.equal(closestGap([at(5, 5 - 4)], desk), null);
  assert.equal(closestGap([{ ...at(5, 4.5), hit: false }], desk), null);
});

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
