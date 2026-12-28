'use strict';
// The depth camera's low things (robot/pi/low_sight.js) in the pretend room.   node tests/pi/test_low_sight.js
const assert = require('node:assert/strict'), path = require('path'), R = path.join(__dirname, '../../');
const { createFakeWorld } = require('./fake_world'), { DEFAULT_MODULES } = require(R + 'robot/pi/pi_io'), { createLowSight, floorPlane, DESK_CAMERA } = require(R + 'robot/pi/low_sight');
let bad = 0, ok = 0; const test = (n, f) => { try { f(); ok++; console.log('PASS ' + n); } catch (e) { bad++; console.log('FAIL ' + n + ': ' + e.message); } };
const world = (low, rects = []) => createFakeWorld({ bus: { step() {}, truth: () => ({ rpm: 0, angle: 0 }), wanted: () => 0 }, modules: DEFAULT_MODULES, room: { w: 16, h: 10, rects, circs: [], low }, start: { x: 8, y: -5, heading: Math.PI }, maxRange: 10, camera: DESK_CAMERA });
const thing = (d, h, s) => ({ x0: 8.33 + d, x1: 8.33 + d + s, y0: -5 - s / 2, y1: -5 + s / 2, z1: h });   // d m in front of the camera
const pose = w => ({ x: w.pose.x, y: w.pose.y, h: w.pose.heading }), from = [DESK_CAMERA.x, DESK_CAMERA.y];
const watch = (w, L, n, { solid, t0 = 0, bend = p => p } = {}) => { for (let k = 0; k < n; k++) { w.step(0.1); L.step(w.camera.read().pts.map(bend), pose(w), t0 + k / 10, solid); } };
const on = (L, o, m = 0.08) => L.cells().filter(c => c[0] > o.x0 - m && c[0] < o.x1 + m && c[1] > o.y0 - m && c[1] < o.y1 + m).length;

test('a weight, a plank and a box are found 0.6-2 m away; an empty floor stays empty', () => {
  for (const [h, s] of [[0.05, 0.4], [0.04, 0.2], [0.18, 0.3]]) for (const d of [0.6, 1, 1.5, 2]) { const o = thing(d, h, s), L = createLowSight({ from }); watch(world([o]), L, 20); assert.ok(on(L, o) >= 3, `${h} m high at ${d} m missed`); assert.equal(L.cells().length, on(L, o), 'squares where nothing is'); }
  const L = createLowSight({ from }); watch(world([]), L, 60); assert.equal(L.cells().length, 0);
});
test('the desk higher and leaning a little: the floor is still the floor, the weight still found', () => {
  const o = thing(1, 0.05, 0.4), L = createLowSight({ from }); watch(world([o]), L, 20, { bend: ([x, y, z]) => [x, y, z + 0.04 + 0.03 * x - 0.02 * y] });
  assert.ok(on(L, o) >= 3); assert.equal(L.cells().length, on(L, o));
  assert.equal(floorPlane(Array.from({ length: 400 }, (_, i) => [i % 20 / 10, Math.floor(i / 20) / 10, i % 20 / 20])), null, 'a steep slope is not the floor');
});
test('a wall the LiDARs see is left to them: its blur does not narrow a gap', () => {
  const o = { x0: 9.4, x1: 9.6, y0: -6, y1: -4 }, hits = Array.from({ length: 81 }, (_, i) => [-1.4, -1 + i * 0.025]);   // its front face, desk frame
  const L = createLowSight({ from }); watch(world([], [o]), L, 20); assert.ok(L.cells().length > 5);
  watch(world([], [o]), L, 20, { solid: hits, t0: 2 }); assert.equal(L.cells().filter(c => c[0] < 9.4).length, 0);
});
test('taken away: forgotten when the floor shows again; out of sight: remembered 15 minutes', () => {
  const o = thing(1, 0.05, 0.4), L = createLowSight({ from }); watch(world([o]), L, 20); L.step([], pose(world([])), 800); assert.ok(on(L, o) >= 3); L.step([], pose(world([])), 1000); assert.equal(on(L, o), 0);
  const Q = createLowSight({ from }); watch(world([o]), Q, 20); watch(world([]), Q, 40, { t0: 2 }); assert.equal(on(Q, o), 0);
});
console.log(`\n${ok} passed, ${bad} failed`); process.exit(bad ? 1 : 0);
