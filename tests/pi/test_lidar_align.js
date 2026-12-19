'use strict';
// LiDAR mounting check (robot/pi/lidar_align.js) against a pretend office with known true mountings.
const assert = require('assert');
const { alignUnits, describe } = require('../../robot/pi/lidar_align');
const { pretendScans } = require('./lidar_room');
const { DESK_LIDARS } = require('../../robot/pi/lidar_bus');

const deg = Math.PI / 180;
let passed = 0;
function test(name, fn) { fn(); passed++; console.log('ok -', name); }
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a} vs ${b}`);
function check(res, truth, yawTolDeg = 0.6, posTolM = 0.012) {
  for (let i = 0; i < truth.length; i++) {
    const a = res.units[i], b = truth[i];
    near(a.yaw / deg, b.yaw / deg, yawTolDeg, `${a.name} yaw`);
    near(a.x, b.x, posTolM, `${a.name} x`); near(a.y, b.y, posTolM, `${a.name} y`);
    assert.strictEqual(!!a.upsideDown, !!b.upsideDown, `${a.name} upsideDown`);
  }
}

test('settings already right: every unit says so and nothing changes', () => {
  const res = alignUnits(DESK_LIDARS, pretendScans(DESK_LIDARS));
  for (const r of res.results) assert.ok(r.ok, describe(r));
  check(res, DESK_LIDARS);
  // "already right" = under 0.5 deg and 1 cm, which is the matcher's own precision (2 cm grid): on the "new" frame's
  // spots one unit lands right on that line in the pretend room (0.5 deg / 1 cm, still inside check()'s tolerance).
  const old = require('../../robot/pi/frames').getFrame('current').lidars;
  const r2 = alignUnits(old, pretendScans(old));
  for (const r of r2.results.filter(r => !r.ref)) assert.strictEqual(r.note, 'already right', describe(r));
});

test('a few degrees and cm off, a 0-degree mark facing the other way, a unit mounted the other way up: all found', () => {
  const truth = DESK_LIDARS.map(u => ({ ...u }));
  truth[1] = { ...truth[1], yaw: 7 * deg, x: truth[1].x + 0.03 };
  truth[2] = { ...truth[2], yaw: -95 * deg };
  truth[3] = { ...truth[3], upsideDown: false, yaw: 12 * deg, y: truth[3].y - 0.02 };
  const res = alignUnits(DESK_LIDARS, pretendScans(truth));
  for (const r of res.results) assert.ok(r.ok, describe(r));
  assert.ok(res.results[3].flip, 'high_bl upsideDown flagged');
  assert.match(describe(res.results[1]), /direction set (6\.[5-9]|7\.[0-4]) deg too far clockwise/);
  check(res, truth);
});

test('a unit with no scans, or seeing a different room, is NOT corrected', () => {
  const scans = pretendScans(DESK_LIDARS);
  delete scans.high_fr;
  const other = pretendScans([{ ...DESK_LIDARS[3] }], { room: { walls: [-5, -1, 0.9, 6], boxes: [[0.3, 2, 0.9, 6]], posts: [] } });
  scans.high_bl = other.high_bl;
  const res = alignUnits(DESK_LIDARS, scans);
  const fr = res.results.find(r => r.name === 'high_fr'), bl = res.results.find(r => r.name === 'high_bl');
  assert.ok(!fr.ok && /no points/.test(fr.note), describe(fr));
  assert.ok(!bl.ok, describe(bl));
  assert.deepStrictEqual(res.units[3], { ...DESK_LIDARS[3] }, 'unsure unit keeps its settings');
});

console.log(`${passed} passed`);
