'use strict';
// Surface map (robot/pi/surface_map.js): node tests/pi/test_surface_map.js
const assert = require('node:assert/strict');
const { createSurfaceMap } = require('../../robot/pi/surface_map');

let passed = 0, failed = 0;
function test(name, fn) { try { fn(); passed++; console.log('PASS ' + name); } catch (e) { failed++; console.log('FAIL ' + name + ': ' + e.message); } }
const PX = 0.02, at = (x, y, type) => ({ x: x / PX, y: y / PX, hit: true, type });
// A 1 x 1 m room in 20 cm squares with its right column a wall: '#' in column 4.
const coarse = { width_m: 1, height_m: 1, cell_m: 0.2, rows: Array(5).fill('....#') };
const pairs = c => { const o = []; for (let k = 0; k < c.length; k += 2) o.push([c[k], c[k + 1]]); return o; };

test('a wall at the room edge lands in the last 5 cm cell, not 20 cm inward', () => {
  const sm = createSurfaceMap();
  for (let n = 0; n < 2; n++) sm.add([at(1.0, 0.52), at(0.99, 0.32)]);
  const j = sm.json(coarse);
  assert.equal(j.cell_m, 0.05);
  assert.deepEqual(pairs(j.cells).sort((a, b) => a[1] - b[1]), [[19, 6], [19, 10]]);   // x 0.95-1.00 m: the real wall
});

test('one stray reading is not drawn; people are never drawn', () => {
  const sm = createSurfaceMap();
  sm.add([at(0.9, 0.5)]);
  sm.add([at(0.85, 0.2, 'person')]); sm.add([at(0.85, 0.2, 'person')]);
  assert.deepEqual(sm.json(coarse).cells, []);
});

test('only where the room plan still has a wall: forgotten walls go away', () => {
  const sm = createSurfaceMap();
  for (let n = 0; n < 3; n++) sm.add([at(0.1, 0.1), at(0.9, 0.1)]);
  assert.deepEqual(pairs(sm.json(coarse).cells), [[18, 2]]);   // (0.1, 0.1) is floor on the plan: left out
  assert.deepEqual(sm.json({ ...coarse, rows: Array(5).fill('.....') }).cells, []);
});

test('memory is capped: the least recently seen cells go first', () => {
  const sm = createSurfaceMap({ maxCells: 3, minHits: 1 });
  sm.add([at(0.81, 0.01), at(0.81, 0.11), at(0.81, 0.21)]);
  sm.add([at(0.81, 0.01)]);                 // seen again: now the newest
  sm.add([at(0.81, 0.31)]);                 // a 4th cell pushes out the oldest, (0.81, 0.11)
  assert.equal(sm.size, 3);
  assert.deepEqual(pairs(sm.json(coarse).cells).map(p => p[1]).sort((a, b) => a - b), [0, 4, 6]);
});

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
