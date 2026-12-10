'use strict';
// "Why did it stop?" (robot/pi/stop_reason.js): node tests/pi/test_stop_reason.js
const assert = require('node:assert/strict');
const { stopReason } = require('../../robot/pi/stop_reason');
let passed = 0, failed = 0;
function test(name, fn) { try { fn(); passed++; console.log('PASS ' + name); } catch (e) { failed++; console.log('FAIL ' + name + ': ' + e.message); } }

test('driving or idle: nothing to explain', () => {
  assert.equal(stopReason('drive'), null);
  assert.equal(stopReason('idle'), null);
});
test('each stop the control loop makes has a plain sentence and a level', () => {
  for (const k of ['e-stop', 'bridge silent', 'cord', 'hardware', 'lidar old', 'bumpers unreadable', 'bump', 'bumper held',
    'someone at desk', 'chair in bay (manual)', 'chair in bay', 'error']) {
    const r = stopReason('stop:' + k);
    assert.ok(r && r.text.length > 10 && ['stop', 'hold'].includes(r.level), k);
  }
  assert.equal(stopReason('stop:e-stop').level, 'stop');
  assert.equal(stopReason('stop:someone at desk').level, 'hold');
});
test('hardware and jam reasons carry the detail', () => {
  assert.equal(stopReason('stop:hardware', { hwText: 'FR module not found' }).text, 'Hardware problem: FR module not found');
  assert.match(stopReason('stop:drive', { jamText: 'FL jammed: 38 A, not turning.' }).text, /^FL jammed: 38 A, not turning\. Fix it/);
  assert.match(stopReason('stop:steer').text, /steering jammed/);
});
test('things it is busy doing are info', () => {
  assert.equal(stopReason('straighten').level, 'info');
  assert.equal(stopReason('wheel check').level, 'info');
  assert.equal(stopReason('stop:something new').text, 'Stopped: something new.');
});
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
