'use strict';
// tools/bench_app.js settings, and the safety inputs with nothing (or only the E-stop) wired.   node tests/pi/test_bench_app.js
const assert = require('node:assert/strict');
const { benchSettings, HALF } = require('../../tools/bench_app');
const { BENCH_MODULES } = require('../../tools/pi_bench');
const { createSafetyInputs, DESK_PINS } = require('../../robot/pi/safety_inputs');
let failed = 0;
const test = (n, fn) => { try { fn(); console.log('PASS ' + n); } catch (e) { failed++; console.log('FAIL ' + n + ': ' + e.message); } };
const user = { modules: [-88, -1.1, 179.8, 89.1].map((a, i) => ({ name: ['FL', 'FR', 'RL', 'RR'][i], angleOffsetDeg: a })), lidars: [1, 2, 3, 4] };
test('wheel spots match pi_bench, zeros copied, one LiDAR, slow', () => {
  const s = benchSettings(user, { lidar: '/dev/x' });
  s.modules.forEach((m, i) => { assert.equal(m.x, BENCH_MODULES[i].x); assert.equal(m.y, BENCH_MODULES[i].y); assert.equal(m.angleOffsetDeg, user.modules[i].angleOffsetDeg); });
  assert.equal(s.lidars.length, 1); assert.equal(s.lidars[0].x, HALF); assert.ok(s.maxSpeed <= 0.3); assert.equal(s.can.firmware, 25);
});
test('refuses without wheel zeros or a LiDAR', () => {
  assert.throws(() => benchSettings({}, { lidar: '/dev/x' }), /zeros/); assert.throws(() => benchSettings(user, {}), /LiDAR/);
});
test('E-stop wire: in = runs, pulled out or silent = stopped; bumpers and cord not fitted', () => {
  let args = null;
  const s = benchSettings(user, { lidar: '/dev/x' }), child = { stdout: { setEncoding() {}, on() {} }, stdin: { end() {} }, on() {} };
  const i = createSafetyInputs({ pins: { ...DESK_PINS, ...s.pins }, noEstop: s.noEstop, spawnImpl: (_, a) => { args = a; return child; } });
  assert.deepEqual(args.slice(-2), ['--pin', 'estop=27']);
  assert.equal(i.estopEngaged(), true, 'no reading yet = stopped');
  i._line('{"in":{"estop":0}}'); assert.equal(i.estopEngaged(), false);
  i._line('{"in":{"estop":1}}'); assert.equal(i.estopEngaged(), true);
  assert.equal(i.readBumpers(), null); assert.equal(i.readCord().plugged, false);
});
test('--no-estop-wire: nothing wired, no helper started, not stuck stopped', () => {
  const s = benchSettings(user, { lidar: '/dev/x', estopWire: false });
  const i = createSafetyInputs({ pins: { ...DESK_PINS, ...s.pins }, noEstop: s.noEstop, spawnImpl: () => { throw new Error('should not start'); } });
  assert.equal(i.estopEngaged(), false); assert.equal(i.readBumpers(), null);
});
test('--office-map turns the recorded map on; off unless asked', () => {
  assert.equal(benchSettings(user, { lidar: '/dev/x', officeMap: true }).officeMap, true); assert.equal(benchSettings(user, { lidar: '/dev/x' }).officeMap, undefined);
});
process.exit(failed ? 1 : 0);
