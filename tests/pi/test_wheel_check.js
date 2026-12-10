'use strict';
// Wheel check (robot/pi/wheel_check.js): node tests/pi/test_wheel_check.js
const assert = require('node:assert/strict');
const { createWheelCheck } = require('../../robot/pi/wheel_check');

let passed = 0, failed = 0;
function test(name, fn) { try { fn(); passed++; console.log('PASS ' + name); } catch (e) { failed++; console.log('FAIL ' + name + ': ' + e.message); } }

// Pretend modules: steering moves toward its target at 360 deg/s, drive speed follows the command at once.
// broken: { FR: { steer: 'stuck' | 'none', drive: 'none' | 'reversed' } }
function pretendIO(broken = {}) {
  const mods = ['FL', 'FR', 'RL', 'RR'].map(name => ({ name, angle: 30, target: 0, v: 0, cmd: 0 }));
  return {
    steerAll(rad) { for (const m of mods) { m.target = rad * 180 / Math.PI; m.cmd = 0; } },
    driveStraight(mps) { for (const m of mods) { m.target = 0; m.cmd = mps; } },
    stopAll() { for (const m of mods) m.cmd = 0; },
    tick(dt) {
      for (const m of mods) {
        const b = broken[m.name] || {};
        if (b.steer !== 'stuck' && b.steer !== 'none') {
          const err = ((m.target - m.angle) % 360 + 540) % 360 - 180;
          m.angle += Math.sign(err) * Math.min(Math.abs(err), 360 * dt);
        }
        m.v = b.drive === 'none' ? 0 : b.drive === 'reversed' ? -m.cmd : m.cmd;
      }
    },
    readModules() { return mods.map(m => ({ name: m.name, angleDeg: (broken[m.name] || {}).steer === 'none' ? NaN : m.angle, driveMps: m.v })); },
    mods
  };
}
function run(wc, io, maxS = 30) {
  const dt = 0.02;
  for (let t = 0; t < maxS && wc.step(io, dt); t += dt) io.tick(dt);
  return wc.json();
}

test('healthy wheels: steers 90/180/270/0, drives forward and back, all OK', () => {
  const wc = createWheelCheck(), io = pretendIO();
  assert.equal(wc.start(true), true);
  const j = run(wc, io);
  assert.equal(j.state, 'done');
  assert.equal(j.summary, 'All 4 wheels OK.');
  for (const r of j.results) {
    assert.deepEqual(r.steer.map(s => s.deg), [90, 180, 270, 0]);
    assert.ok(r.steer.every(s => s.s !== null && s.s < 1));
    assert.ok(Math.abs(r.fwd_mps - 0.25) < 0.01 && Math.abs(r.back_mps + 0.25) < 0.01);
  }
});

test('a stuck steering, a dead drive and a reversed drive are each named in plain words', () => {
  const wc = createWheelCheck(), io = pretendIO({ FR: { steer: 'stuck' }, RL: { drive: 'none' }, RR: { drive: 'reversed' } });
  wc.start(true);
  const j = run(wc, io), by = n => j.results.find(r => r.name === n);
  assert.equal(by('FL').ok, true);
  assert.match(by('FR').why, /did not reach 90° \(stuck at 30°\)/);
  assert.match(by('RL').why, /barely turned/);
  assert.match(by('RR').why, /wrong way/);
  assert.match(j.summary, /^Problem with FR, RL, RR/);
});

test('no angle reading, and no room: drive part skipped', () => {
  const wc = createWheelCheck(), io = pretendIO({ RL: { steer: 'none' } });
  wc.start(false);
  const j = run(wc, io);
  assert.match(j.results.find(r => r.name === 'RL').why, /no steering angle reading/);
  assert.equal(j.results[0].fwd_mps, null);
  const ok = createWheelCheck();
  ok.start(false);
  assert.match(run(ok, pretendIO()).summary, /Drive part skipped/);
});

test('stopped from outside: says so and lets go of the wheels', () => {
  const wc = createWheelCheck(), io = pretendIO();
  wc.start(true);
  wc.step(io, 0.02);
  assert.equal(wc.running, true);
  assert.equal(wc.start(true), false);   // already running
  wc.abort('e-stop');
  assert.equal(wc.step(io, 0.02), false);
  assert.deepEqual([wc.json().state, wc.json().summary], ['stopped', 'Wheel check stopped: e-stop.']);
});

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
