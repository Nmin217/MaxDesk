'use strict';
// The power recorder (robot/pi/power_log.js).   node tests/pi/test_power_log.js
const assert = require('node:assert/strict');
const fs = require('fs'), os = require('os'), path = require('path');
const { createPowerLog, HEADER } = require('../../robot/pi/power_log');
let failed = 0;
const test = (n, fn) => { try { fn(); console.log('PASS ' + n); } catch (e) { failed++; console.log('FAIL ' + n + ': ' + e.message); } };
const S = (o = {}) => ({ ageMs: 10, busV: 13, currentA: 20, duty: 0.5, tempC: 30, velocityRpm: 0, ...o });
function run(status, secs, extra = {}) {
  let t = 0; const rows = [];
  const pl = createPowerLog({ bus: { status: id => status(id, t) }, ids: [1, 2], now: () => t, write: s => rows.push(s.trim().split(',')), ...extra });
  for (let i = 0; i <= secs * 50; i++) { t = i / 50; pl.step(); }
  return { pl, rows, get: (r, name) => rows[r][HEADER.split(',').indexOf(name)] };
}
test('one line a second: volts with the 1 V correction, battery amps = motor amps x duty', () => {
  const r = run(() => S(), 5);
  assert.equal(r.rows.length, 6);
  assert.equal(r.get(1, 'volts'), '12.00'); assert.equal(r.get(1, 'amps'), '20.00'); assert.equal(r.get(1, 'motor_amps'), '40.0');
});
test('energy adds up: 12 V x 20 A for 60 s = 4 Wh', () => assert.ok(Math.abs(run(() => S(), 60).pl.summary().wh - 4) < 0.02));
test('a half-second dip and peak are kept as the lowest volts and highest amps', () => {
  const r = run((id, t) => (t > 2.2 && t < 2.7 ? S({ busV: 11, duty: -1 }) : S()), 5), s = r.pl.summary();
  assert.equal(s.lowVolts, 10); assert.equal(s.peakAmps, 40);
});
test('silent, missing or unreadable SPARKs: blank numbers, no crash', () => {
  const r = run(id => (id === 1 ? null : S({ ageMs: 9999 })), 3); assert.equal(r.get(2, 'volts'), ''); assert.equal(r.get(2, 'sparks'), '0');
  run(() => S({ busV: NaN, currentA: NaN, duty: NaN, tempC: NaN }), 3).pl.close();
});
test('a folder that cannot be made never throws into the driving loop', () => {
  const blocker = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'mdpow-')), 'file'); fs.writeFileSync(blocker, '');
  const said = [], pl = createPowerLog({ bus: { status: () => S() }, ids: [1], file: path.join(blocker, 'x', 'p.csv'), log: m => said.push(m) });
  pl.step(); pl.close(); assert.match(said[0], /not started/);
});
test('a mode name with a comma cannot break the columns', () => assert.equal(run(() => S(), 1, { label: () => 'a,b' }).rows[1].length, HEADER.split(',').length));
process.exit(failed ? 1 : 0);
