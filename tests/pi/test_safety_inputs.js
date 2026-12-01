'use strict';
// robot/pi/safety_inputs.js (+ safety_inputs.py in pretend mode): bumpers, E-stop, cord; everything fails closed.
// node tests/pi/test_safety_inputs.js
const assert = require('node:assert/strict');
const { createSafetyInputs, STALE_MS } = require('../../robot/pi/safety_inputs');

let passed = 0, failed = 0;
async function test(name, fn) { try { await fn(); passed++; console.log('PASS ' + name); } catch (e) { failed++; console.log('FAIL ' + name + ': ' + (e.stack || e.message)); } }
const sleep = ms => new Promise(r => setTimeout(r, ms));
const allOk = { front: 0, back: 0, left: 0, right: 0, estop: 0, cord: 0 };

(async () => {
  await test('before any reading: E-stop engaged, cord locked, bumpers unreadable (fail closed)', () => {
    const s = createSafetyInputs({ spawnImpl: null });
    assert.equal(s.estopEngaged(), true);
    assert.deepEqual(s.readCord(), { plugged: true, interlock_on: true });
    assert.throws(() => s.readBumpers(), /stopped/);
  });

  await test('all chains closed: nothing tripped', () => {
    const s = createSafetyInputs({ spawnImpl: null });
    s._line(JSON.stringify({ in: allOk }));
    assert.equal(s.estopEngaged(), false);
    assert.deepEqual(s.readCord(), { plugged: false, interlock_on: true });
    assert.deepEqual(s.readBumpers(), { front: false, back: false, left: false, right: false });
  });

  await test('an open chain (pressed, E-stop down, cord in, or a cut wire) reads as tripped', () => {
    const s = createSafetyInputs({ spawnImpl: null });
    s._line(JSON.stringify({ in: { ...allOk, left: 1, estop: 1, cord: 1 } }));
    assert.equal(s.estopEngaged(), true);
    assert.equal(s.readCord().plugged, true);
    assert.deepEqual(s.readBumpers(), { front: false, back: false, left: true, right: false });
  });

  await test(`readings older than ${STALE_MS} ms: back to fail closed`, async () => {
    const s = createSafetyInputs({ spawnImpl: null });
    s._line(JSON.stringify({ in: allOk }));
    await sleep(STALE_MS + 80);
    assert.equal(s.estopEngaged(), true);
    assert.throws(() => s.readBumpers());
  });

  await test('switches not fitted: no bumpers = null, no cord switch = never locked; no E-stop only on purpose', () => {
    const s = createSafetyInputs({ spawnImpl: null, pins: { estop: 24 } });
    s._line(JSON.stringify({ in: { estop: 0 } }));
    assert.equal(s.readBumpers(), null);
    assert.deepEqual(s.readCord(), { plugged: false, interlock_on: false });
    assert.throws(() => createSafetyInputs({ spawnImpl: null, pins: { front: 17 } }), /no E-stop pin/);
    const warned = [];
    const n = createSafetyInputs({ spawnImpl: null, pins: { front: 17 }, noEstop: true, log: m => warned.push(m) });
    assert.match(warned.join(), /no E-stop/);
    n._line(JSON.stringify({ in: { front: 0 } }));
    assert.equal(n.estopEngaged(), false);
  });

  await test('the real helper in pretend mode: heartbeat keeps it fresh, a pretend press shows up, dies = fail closed', async () => {
    const s = createSafetyInputs({ sim: true });
    try {
      await sleep(600);
      assert.equal(s.fresh, true, 'heartbeat arriving');
      assert.equal(s.estopEngaged(), false);
      s.simSet({ right: 1 });
      await sleep(200);
      assert.equal(s.readBumpers().right, true);
      s.simSet({ right: 0, estop: 1 });
      await sleep(200);
      assert.equal(s.readBumpers().right, false);
      assert.equal(s.estopEngaged(), true);
    } finally { s.close(); }
    await sleep(500);
    assert.equal(s.estopEngaged(), true, 'helper gone = engaged');
  });

  console.log(`\n${passed} passed, ${failed} failed`);
  process.exitCode = failed ? 1 : 0;
})();
