'use strict';
// robot/pi/battery_life.js: percent and hours left.   node tests/pi/test_battery_life.js
const assert = require('node:assert/strict'), fs = require('fs'), os = require('os'), path = require('path');
const { createBatteryLife, loadHistory } = require('../../robot/pi/battery_life'), { createPowerLog } = require('../../robot/pi/power_log');
let passed = 0, failed = 0;
function test(name, fn) { try { fn(); passed++; console.log('PASS ' + name); } catch (e) { failed++; console.log('FAIL ' + name + ': ' + e.message); } }
/** minutes of one reading a second; volts(minute), amps(second) */
function run(b, min, volts, amps = () => 0, t0 = 0, speed = 0) { for (let s = 0; s < min * 60; s++) b.add({ tMs: t0 + s * 1000, volts: volts(s / 60) - amps(s) * 0.026, amps: amps(s), speed: amps(s) ? speed : 0 }); return t0 + min * 60000; }

test('nothing heard: no guess; a few minutes: percent and a rough guess', () => {
  const b = createBatteryLife(); assert.equal(b.json(), null); b.add({ tMs: 0, volts: NaN, amps: 0 }); assert.equal(b.json(), null);
  run(b, 5, () => 12.37); const j = b.json(); assert.ok(j.pct >= 70 && j.pct <= 74, j.pct); assert.equal(j.rough, true); assert.equal(j.hours[0], j.hours[1]); assert.ok(j.hours[0] > 4 && j.hours[0] < 5.5, j.hours[0]);
});
test('after an hour it also uses how fast the volts really fall', () => {
  const b = createBatteryLife(); run(b, 90, m => 12.5 - 0.13 * m / 60); const j = b.json();   // 10 % an hour
  assert.equal(j.rough, false); assert.ok(j.hours[0] >= 3 && j.hours[1] <= 4.8 && j.hours[0] <= j.hours[1], j.hours.join());
});
test('hard driving counts, and the dip while driving does not look like an empty battery', () => {
  const still = createBatteryLife(), go = createBatteryLife(); run(still, 20, () => 12.4); run(go, 20, () => 12.4, s => (s % 60 < 40 ? 15 : 0), 0, 0.8);
  const a = still.json(), b = go.json(); assert.ok(Math.abs(a.pct - b.pct) <= 1, `${a.pct} ${b.pct}`); assert.ok(b.hours[0] < a.hours[0] / 3); assert.ok(b.driveWh > 35 && b.metres > 500);
});
test('low, empty, and a charged battery starts afresh', () => {
  const b = createBatteryLife(); let t = run(b, 3, () => 11.95, s => (s < 30 ? 10 : 0)); assert.equal(b.json().level, 'low'); assert.ok(b.json().driveWh > 0);
  t = run(b, 3, () => 11.6, undefined, t); assert.equal(b.json().level, 'empty'); assert.equal(b.json().hours[0], 0);
  run(b, 3, () => 12.7, undefined, t + 3600000); const j = b.json(); assert.ok(j.pct > 95); assert.equal(j.driveWh, 0); assert.ok(j.onMin <= 3);
});
test("reads the recorder's own files back, skips old and broken ones", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bat-')), now = Date.now(), p = n => String(n).padStart(2, '0');
  const name = ms => { const d = new Date(ms); return `power-${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}.csv`; };
  let t = 0, text = ''; const rows = [], log = createPowerLog({ bus: { status: () => ({ ageMs: 5, busV: 13.4, currentA: 0, duty: 0, velocityRpm: 0, tempC: 25 }) }, ids: [1], now: () => t, write: s => { text += s; }, onRow: r => rows.push(r) });
  for (; t < 120; t += 0.1) log.step();
  fs.writeFileSync(path.join(dir, name(now - 3600000)), text + '12:00:00,broken'); fs.writeFileSync(path.join(dir, name(now - 40 * 3600000)), text); fs.writeFileSync(path.join(dir, 'other.csv'), 'x');
  const h = loadHistory(dir); fs.rmSync(dir, { recursive: true });
  assert.ok(rows.length > 100); assert.ok(Math.abs(h.length - rows.length) <= 1, `${h.length} ${rows.length}`); assert.ok(Math.abs(h[0].volts - 12.4) < 0.01); assert.ok(createBatteryLife({ history: h }).json().pct > 65);
  assert.deepEqual(loadHistory('/not/there'), []);
});
console.log(`${passed} passed, ${failed} failed`); process.exit(failed ? 1 : 0);
