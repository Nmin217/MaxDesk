'use strict';
// Battery log (robot/pi/battery_log.js): node tests/pi/test_battery_log.js
const assert = require('node:assert/strict');
const fs = require('fs'), os = require('os'), path = require('path');
const { createBatteryLog } = require('../../robot/pi/battery_log');
let passed = 0, failed = 0;
function test(name, fn) { try { fn(); passed++; console.log('PASS ' + name); } catch (e) { failed++; console.log('FAIL ' + name + ': ' + e.message); } }
const MIN = 60000;

test('one point a minute (the latest in that minute), at most 3 hours', () => {
  let t = 0; const bl = createBatteryLog({ nowMs: () => t });
  bl.add(80, 12.5); t = 20000; bl.add(79.8, 12.49); t = MIN; bl.add(79.5, 12.48);
  assert.deepEqual(bl.json().pct, [79.8, 79.5]);
  for (let i = 0; i < 300; i++) { t += MIN; bl.add(70, 12.3); }
  assert.equal(bl.json().pct.length, 180);
});

test('time left: 0.5 %/min from 60 % to the 30 % reserve = 60 min; none until 10 minutes of data', () => {
  let t = 0; const bl = createBatteryLog({ nowMs: () => t });
  for (let i = 0; i < 9; i++) { bl.add(70 - i * 0.5, 12.2); t += MIN; }
  assert.equal(bl.json().time_left_min, null);
  for (let i = 9; i <= 20; i++) { bl.add(70 - i * 0.5, 12.2); t += MIN; }
  assert.equal(bl.json().time_left_min, 60);
});

test('not going down (charging, resting): no estimate', () => {
  let t = 0; const bl = createBatteryLog({ nowMs: () => t });
  for (let i = 0; i < 20; i++) { bl.add(60 + (i % 2) * 0.1, 12.1); t += MIN; }
  assert.equal(bl.json().time_left_min, null);
});

test('saved to a file: a restart keeps the graph', () => {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'bl-')), 'battery-log.json');
  let t = 1e9; const a = createBatteryLog({ file, nowMs: () => t });
  for (let i = 0; i < 5; i++) { a.add(90 - i, 12.6); t += MIN; }
  const b = createBatteryLog({ file, nowMs: () => t });
  assert.deepEqual(b.json().pct, [90, 89, 88, 87, 86]);
});

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
