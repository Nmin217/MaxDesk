'use strict';
// The phone app's LiDAR lines (mobile/index.html: safetyRows, lidarSummary, lidarList), run outside the browser.
//   node tests/pi/test_app_lidar.js
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const html = fs.readFileSync(path.join(__dirname, '../../mobile/index.html'), 'utf8');
const a = html.indexOf('function safetyRows('), b = html.indexOf('function render(s){');
assert.ok(a > 0 && b > a, 'found the safety functions in mobile/index.html');
const ctx = {};
vm.runInNewContext(html.slice(a, b) + '\nthis.f={safetyRows,lidarSummary,lidarList};', ctx);
const { safetyRows, lidarSummary, lidarList } = ctx.f;

let passed = 0, failed = 0;
function test(name, fn) { try { fn(); passed++; console.log('PASS ' + name); } catch (e) { failed++; console.log('FAIL ' + name + ': ' + e.message); } }
const base = { bumpers: [], bumpers_ok: true, bay: 'clear', lidar_ms: 120, upper_lidar_ms: 150 };
const units = (over = {}) => [
  { name: 'low_fl', layer: 'low', ms: 90, points: 400, ignored: 40, error: null },
  { name: 'low_br', layer: 'low', ms: 110, points: 410, ignored: 0, error: null },
  { name: 'high_fr', layer: 'high', ms: 100, points: 380, ignored: 19, error: null },
  { name: 'high_bl', layer: 'high', ms: 120, points: 390, ignored: 0, error: null }
].map(u => ({ ...u, ...(over[u.name] || {}) }));
const plain = x => JSON.parse(JSON.stringify(x));   // arrays from the vm context -> this realm, for deepEqual

// The tidy map: segDist .. joinHits, also free of the browser.
const c = html.indexOf('function segDist('), d = html.indexOf('function planPath(');
assert.ok(c > 0 && d > c, 'found the tidy map functions');
const ctx2 = {}; vm.runInNewContext(html.slice(c, d) + '\nthis.f={tidyScan,joinHits};', ctx2);
const cellsOf = list => ({ cell_m: 0.05, cells: list.flat() });

test('tidy map: a ragged L of scan cells becomes two straight lines, a stray speck goes', () => {
  const L = [];
  for (let i = 0; i < 100; i++) if (i % 9) L.push([20 + i, 40 + (i % 3 ? 0 : 1)]);        // 5 m along, wobbling, with gaps
  for (let j = 2; j < 60; j++) if (j % 7) L.push([20 + (j % 4 ? 0 : 1), 40 + j]);          // 3 m down from its left end
  L.push([200, 200], [201, 200]);
  const s = plain(ctx2.f.tidyScan(cellsOf(L), null)), long = s.filter(q => Math.hypot(q[2] - q[0], q[3] - q[1]) > 1);
  assert.equal(long.length, 2);
  for (const q of long) assert.ok(q[0] === q[2] || q[1] === q[3], 'exactly level or upright');
  assert.ok(!s.some(q => q[0] > 8), 'the speck is gone');
  assert.ok(long.reduce((n, q) => n + Math.hypot(q[2] - q[0], q[3] - q[1]), 0) > 7, 'and the walls keep their length');
});

test('tidy map over a drawn plan: only things inside the rooms that the plan does not show', () => {
  const plan = [{ kind: 'floor', pts: [[0, 0], [10, 0], [10, 10], [0, 10]] }, { kind: 'wall', pts: [[0, 2], [10, 2]] }], L = [];
  for (let i = 0; i < 20; i++) L.push([20 + i, 41], [100 + i, 100], [300 + i, 100]);      // on the drawn wall, a new thing, outside the rooms
  const s = plain(ctx2.f.tidyScan(cellsOf(L), plan));
  assert.equal(s.length, 1);
  assert.ok(Math.abs(s[0][1] - 5.025) < 0.03 && s[0][0] > 4.9 && s[0][2] < 6.1);
});

test('live hits side by side are joined, one on its own stays a point', () => {
  const hits = []; for (let a = -20; a <= 20; a += 2) hits.push({ a, r: 2 / Math.cos(a * Math.PI / 180), x: 2, y: 2 * Math.tan(a * Math.PI / 180) });
  hits.push({ a: 90, r: 3, x: 0, y: 3 });
  assert.deepEqual(plain(ctx2.f.joinHits(hits)).map(r => r.length), [21, 1]);
});

test('no per-unit field (simulator / older Pi code): the same one line as before, and no list', () => {
  assert.deepEqual(plain(lidarSummary(base)), ['Floor + desk-top: OK', 'good']);
  assert.deepEqual(plain(lidarSummary({ ...base, upper_lidar_ms: null })), ['Floor: OK', 'good']);
  assert.deepEqual(plain(lidarSummary({ ...base, upper_lidar_ms: 5000 })), ['Floor + desk-top: not sending', 'danger']);
  assert.deepEqual(plain(lidarSummary({ ...base, lidar_ms: null, upper_lidar_ms: null })), ['—', '']);
  assert.equal(lidarList({ safety: base }, false), null);
  assert.equal(lidarList({ safety: { ...base, lidars: [] } }, false), null);
});

test('simulator (no safety at all) or desk offline: no safety rows, no list', () => {
  assert.equal(safetyRows({ safety: null }, false), null);
  assert.equal(lidarList({ safety: null }, false), null);
  assert.equal(lidarList({ safety: { ...base, lidars: units() } }, true), null);
});

test('all four OK', () => {
  assert.deepEqual(plain(lidarSummary({ ...base, lidars: units() })), ['Floor: OK · Desk-top: OK', 'good']);
  assert.equal(safetyRows({ safety: { ...base, lidars: units() } }, false).lid[0], 'Floor: OK · Desk-top: OK');
});

test('one unit not sending is named (and -1 = never heard counts as not sending)', () => {
  assert.deepEqual(plain(lidarSummary({ ...base, lidars: units({ high_fr: { ms: 5000 } }) })),
    ['Floor: OK · Desk-top: high_fr not sending', 'danger']);
  assert.deepEqual(plain(lidarSummary({ ...base, lidars: units({ low_fl: { ms: -1 } }) })),
    ['Floor: low_fl not sending · Desk-top: OK', 'danger']);
});

test('one unit late (300 ms < age < 2 s) is named; not sending beats late for the colour', () => {
  assert.deepEqual(plain(lidarSummary({ ...base, lidars: units({ low_br: { ms: 800 } }) })), ['Floor: low_br late · Desk-top: OK', 'warn']);
  assert.deepEqual(plain(lidarSummary({ ...base, lidars: units({ low_br: { ms: 300 } }) })), ['Floor: OK · Desk-top: OK', 'good']);
  assert.deepEqual(plain(lidarSummary({ ...base, lidars: units({ low_br: { ms: 800 }, high_bl: { ms: 2000 } }) })),
    ['Floor: low_br late · Desk-top: high_bl not sending', 'danger']);
});

test('only the floor pair fitted: no desk-top part', () => {
  assert.deepEqual(plain(lidarSummary({ ...base, upper_lidar_ms: null, lidars: units().filter(u => u.layer === 'low') })), ['Floor: OK', 'good']);
});

test('the per-LiDAR list: state, points, % ignored, error text', () => {
  const l = plain(lidarList({ safety: { ...base, lidars: units({ high_fr: { ms: 5000, points: 0, error: 'serial port gone' }, low_br: { ms: 900 } }) } }, false));
  assert.deepEqual(l.map(r => [r.name, r.state, r.cls]), [['low_fl', 'OK', 'good'], ['low_br', 'late', 'warn'], ['high_fr', 'off', 'danger'], ['high_bl', 'OK', 'good']]);
  assert.equal(l[0].detail, '400 pts · 10% ignored');
  assert.equal(l[1].detail, '410 pts · 0% ignored');
  assert.equal(l[2].detail, '0 pts');
  assert.equal(l[2].error, 'serial port gone');
  assert.equal(l[0].error, '');
});

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
