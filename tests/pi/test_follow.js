'use strict';
// Follow mode's decisions (robot/pi/follow.js): node tests/pi/test_follow.js
const assert = require('node:assert/strict');
const { createFollow } = require('../../robot/pi/follow');
let passed = 0, failed = 0;
function test(name, fn) { try { fn(); passed++; console.log('PASS ' + name); } catch (e) { failed++; console.log('FAIL ' + name + ': ' + e.message); } }

const P = (id, x, y, vx = 0, vy = 0) => ({ id, x, y, vx, vy, speed: Math.hypot(vx, vy) });
const desk = { x: 0, y: 0 };
// Run a scenario: people(t) -> tracks, phone(t) -> walking or null. Returns every step's output.
function run(f, secs, people, phone, t0 = 0) {
  const outs = [];
  for (let t = t0; t < t0 + secs; t += 0.1) { const ph = phone(t); if (ph !== undefined) f.phone(ph, t); outs.push({ t, ...f.step(people(t), desk, t), state: f.json().state, target: f.targetId }); }
  return outs;
}

test('one person near the desk: locks on and sends the desk after them as they walk away', () => {
  const f = createFollow(); f.start(0);
  const outs = run(f, 6, t => [P(1, 1 + 0.8 * t, 0, 0.8, 0)], () => null);
  assert.equal(f.targetId, 1);
  const sends = outs.filter(o => o.summon);
  assert.ok(sends.length >= 5, 'sent ' + sends.length + ' times');
  assert.ok(sends.every((s, i) => i === 0 || s.t - sends[i - 1].t >= 0.69), 'not more than every 0.7 s');
});

test('two people, no phone motion: asks you to tap; tapping locks on', () => {
  const f = createFollow(); f.start(0);
  run(f, 2, () => [P(1, 1, 0), P(2, -1, 1)], () => null);
  assert.equal(f.json().state, 'picking');
  assert.match(f.json().text, /tap yourself/);
  assert.equal(f.pick(2, 2), true);
  assert.equal(f.targetId, 2);
});

test('once it has asked, a stranger walking away does not make it pick the one left', () => {
  const f = createFollow(); f.start(0);
  run(f, 1, () => [P(1, 1, 0), P(2, -1, 1)], () => null);
  run(f, 3, t => [P(1, 1, 0), P(2, -1 - 2 * (t - 1), 1, -2, 0)], () => null, 1);
  assert.equal(f.json().state, 'picking');
  assert.equal(f.targetId, null);
});

test('two people, you are walking with the phone: picks the walking one by itself', () => {
  const f = createFollow(); f.start(0);
  run(f, 3, t => [P(1, 1, 0), P(2, -1 + 0.6 * t, 1, 0.6, 0)], () => true);
  assert.equal(f.targetId, 2);
  assert.match(f.json().note, /phone/);
});

test('in a crowd the LiDAR ID jumps to a stranger: the phone notices and it switches back to you', () => {
  const f = createFollow(); f.start(0);
  run(f, 1, () => [P(1, 2, 0)], () => false);          // you, standing in front
  assert.equal(f.targetId, 1);
  // ID 1 now belongs to a stranger walking off; you (now ID 2, after an ID swap) stand still. Phone: still.
  run(f, 4, t => [P(1, 2 + 0.7 * (t - 1), 0.3, 0.7, 0), P(2, 2, -0.3)], () => false, 1);
  assert.equal(f.targetId, 2, 'state ' + JSON.stringify(f.json()));
});

test('lost behind someone and found again where you were heading', () => {
  const f = createFollow(); f.start(0);
  run(f, 2, t => [P(1, 1 + 0.5 * t, 0, 0.5, 0)], () => null);
  run(f, 1, () => [], () => null, 2);                   // hidden for a second
  assert.equal(f.json().state, 'lost');
  run(f, 1, t => [P(7, 2 + 0.5 * (t - 3) + 0.5, 0, 0.5, 0)], () => null, 3);
  assert.equal(f.targetId, 7);
  assert.equal(f.json().state, 'following');
});

test('lost in a crowd: a stranger it could already see near your spot is not taken for you', () => {
  const f = createFollow(); f.start(0);
  run(f, 2, t => [P(1, 2, 0), P(2, 9, 0)], () => null);
  run(f, 2, t => [P(2, 2.3, 0.3)], () => null, 2);        // you vanish; the stranger (ID 2, seen all along) is where you were
  assert.notEqual(f.targetId, 2);
  run(f, 1, () => [P(2, 2.3, 0.3), P(9, 2.1, -0.2)], () => null, 4);   // you reappear (a new ID)
  assert.equal(f.targetId, 9);
});

test('lost round a corner: the desk heads for where you were last seen and stops there if you are not', () => {
  const f = createFollow(); f.start(0);
  run(f, 2, t => [P(1, 2 + 0.8 * t, 0, 0.8, 0)], () => null);   // walking away along x, last seen at ~3.5 m
  const lostOut = run(f, 0.15, () => [], () => null, 2)[0];
  assert.ok(lostOut.summon && lostOut.summon.x > 4 && lostOut.summon.x < 4.6, 'sent to ' + JSON.stringify(lostOut.summon));
  // The desk gets there and you're not: it stops (well before the 12 s limit).
  let stopped = false;
  for (let t = 2.2; t < 4; t += 0.1) { const o = f.step([], { x: 4.0, y: 0 }, t); if (o.stopDesk) stopped = true; }
  assert.ok(stopped);
  assert.match(f.json().text, /stopped/);
});

test('lost for good: the desk stops after 12 s if it never gets there, and follow ends after 30 s', () => {
  const f = createFollow(); f.start(0);
  run(f, 1, () => [P(1, 2, 0)], () => null);
  const outs = run(f, 31, () => [], () => null, 1);
  const stopAt = outs.find(o => o.stopDesk).t;
  assert.ok(stopAt > 12.9 && stopAt < 13.3, 'stopped at ' + stopAt);
  assert.equal(f.on, false);
  assert.match(f.json().text, /lost sight/);
});

test('nobody near the desk: says so, then gives up after 20 s', () => {
  const f = createFollow(); f.start(0);
  run(f, 1, () => [P(1, 8, 0)], () => null);
  assert.match(f.json().text, /Stand in front/);
  run(f, 20, () => [], () => null, 1);
  assert.equal(f.on, false);
});

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
