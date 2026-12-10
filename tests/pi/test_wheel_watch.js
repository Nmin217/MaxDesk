'use strict';
// Wheel watch (robot/pi/wheel_watch.js): node tests/pi/test_wheel_watch.js
const assert = require('node:assert/strict');
const fs = require('fs'), os = require('os'), path = require('path');
const { createWheelWatch, KEEP } = require('../../robot/pi/wheel_watch');

let passed = 0, failed = 0;
function test(name, fn) { try { fn(); passed++; console.log('PASS ' + name); } catch (e) { failed++; console.log('FAIL ' + name + ': ' + e.message); } }
const mod = (name, x = {}) => ({ name, present: true, angleDeg: 0, driveMps: 0, driveCmdMps: 0, driveAmps: 1, steerAmps: 0.5, driveTempC: 30, turnTempC: 28, faults: [], ...x });
const four = (x = {}) => ['FL', 'FR', 'RL', 'RR'].map(n => mod(n, x[n] || {}));

test('every wheel reports ok with its direction, speed, amps and hottest motor', () => {
  const ww = createWheelWatch();
  const w = ww.wheels(four({ FL: { angleDeg: 90.04, driveMps: -0.333, driveTempC: 41 } }));
  assert.equal(w.length, 4);
  assert.deepEqual(w[0], { name: 'FL', angle_deg: 90, speed_mps: -0.33, cmd_mps: 0, drive_a: 1, steer_a: 0.5, temp_c: 41, state: 'ok', faults: [] });
  assert.ok(w.every(x => x.state === 'ok'));
});

test('a jam stop marks that wheel jammed until it turns freely again, and goes into the history', () => {
  const ww = createWheelWatch();
  ww.jammed('FL', 'drive', 'FL wheel can\'t turn');
  assert.equal(ww.wheels(four())[0].state, 'jammed');
  ww.step(four());
  assert.equal(ww.wheels(four())[0].state, 'jammed', 'still jammed while stopped');
  ww.step(four({ FL: { driveMps: 0.3 } }));
  assert.equal(ww.wheels(four())[0].state, 'ok');
  assert.deepEqual(ww.events().map(e => [e.wheel, e.kind]), [['FL', 'jammed']]);
});

test('the SPARK stall warning shows as stalled and is logged once, not every tick', () => {
  const ww = createWheelWatch();
  for (let i = 0; i < 10; i++) ww.step(four({ RR: { faults: ['stall'] } }));
  assert.equal(ww.wheels(four({ RR: { faults: ['stall'] } }))[3].state, 'stalled');
  assert.deepEqual(ww.events().map(e => [e.wheel, e.kind]), [['RR', 'stalled']]);
  ww.step(four()); ww.step(four({ RR: { faults: ['stall'] } }));
  assert.equal(ww.events().length, 2, 'a new stall after it cleared is a new entry');
});

test('a missing module and other faults are logged; start-up noise is not', () => {
  const ww = createWheelWatch();
  ww.step(four());   // all answer first
  ww.step(four({ FR: { present: false }, RL: { faults: ['overcurrent', 'has reset', 'not configured'] } }));
  const w = ww.wheels(four({ FR: { present: false }, RL: { faults: ['overcurrent'] } }));
  assert.equal(w[1].state, 'missing'); assert.equal(w[2].state, 'fault');
  assert.deepEqual(ww.events().map(e => e.kind).sort(), ['fault', 'missing']);
});

test('the history is saved to a file, survives a restart, and keeps the newest ' + KEEP, () => {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'ww-')), 'wheel-events.json');
  const a = createWheelWatch({ file });
  for (let i = 0; i < KEEP + 5; i++) a.jammed('FL', 'drive', 'jam ' + i);
  const b = createWheelWatch({ file });
  assert.equal(b.events().length, KEEP);
  assert.equal(b.events()[0].text, 'jam ' + (KEEP + 4));
  b.clear();
  assert.equal(createWheelWatch({ file }).events().length, 0);
});

test('a jam the module reports itself (roboRIO bench) shows as jammed and goes into the history once', () => {
  const ww = createWheelWatch();
  const jammed = four({ FL: { faults: ['steering jammed'] } });
  for (let i = 0; i < 5; i++) ww.step(jammed);
  assert.equal(ww.wheels(jammed)[0].state, 'jammed');
  assert.deepEqual(ww.events().map(e => [e.wheel, e.kind]), [['FL', 'steering jammed']]);
  ww.step(four());
  assert.equal(ww.wheels(four())[0].state, 'ok', 'cleared once the bench program resets it');
});

test('Reset from the app clears our jam mark and is noted in the history', () => {
  const ww = createWheelWatch();
  ww.jammed('FL', 'drive', 'stuck');
  ww.reset('FL');
  assert.equal(ww.wheels(four())[0].state, 'ok');
  assert.deepEqual(ww.events().map(e => e.kind), ['reset', 'jammed']);
});

test('start-up: no "missing" until the SPARKs have had 3 s to answer; one that answered and then went is logged at once', () => {
  let t = 0;
  const ww = createWheelWatch({ nowMs: () => t });
  const mods = present => four().map(m => ({ ...m, present: present.includes(m.name) }));
  ww.step(mods([]));                    // boot: nobody has answered yet
  t = 1000; ww.step(mods(['FL', 'FR', 'RL']));
  assert.equal(ww.events().length, 0);
  t = 1500; ww.step(mods(['FR', 'RL']));   // FL answered, then went: logged straight away
  assert.deepEqual(ww.events().map(e => e.wheel), ['FL']);
  t = 3200; ww.step(mods(['FR', 'RL']));   // RR never answered: logged once the 3 s are up
  t = 3400; ww.step(mods(['FR', 'RL']));
  assert.deepEqual(ww.events().map(e => e.wheel), ['RR', 'FL']);
});

test('hot motors: warned at 60 and 80 °C once each, cooled only 5 °C below; the panel says Hot', () => {
  const ww = createWheelWatch();
  const at = c => four({ FL: { driveTempC: c, turnTempC: 30 } });
  for (const c of [40, 61, 63, 58, 81, 77, 74, 56, 54]) ww.step(at(c));
  assert.deepEqual(ww.events().map(e => e.kind).reverse(), ['hot', 'very hot', 'cooled']);
  assert.match(ww.events()[1].text, /FL motor very hot \(81 °C\)/);
  ww.step(at(62));
  assert.equal(ww.wheels(at(62))[0].state, 'hot');
  assert.equal(ww.wheels(at(62))[1].state, 'ok');
});

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
