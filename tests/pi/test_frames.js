'use strict';
// robot/pi/frames.js: the two frame versions ("new" 43-3/8 x 30 in, "current" 48 x 30 in).   node tests/pi/test_frames.js
const assert = require('node:assert/strict');
const { getFrame, DEFAULT_FRAME, FRAMES } = require('../../robot/pi/frames');
const S = require('../../robot/pi/swerve');
const { DESK_LIDARS } = require('../../robot/pi/lidar_bus');
const { checkBayOptions } = require('../../robot/pi/bay_watch');

let passed = 0, failed = 0;
function test(name, fn) { try { fn(); passed++; console.log('PASS ' + name); } catch (e) { failed++; console.log('FAIL ' + name + ': ' + e.message); } }
const near = (a, b, tol = 1e-4) => assert.ok(Math.abs(a - b) < tol, `${a} is not ${b}`);
const IN = 0.0254;

test('default is the new frame', () => {
  assert.equal(DEFAULT_FRAME, 'new');
  assert.equal(getFrame().name, 'new');
  near(S.WHEELBASE, getFrame('new').wheelbase);
  near(S.TRACK_WIDTH, getFrame('new').trackWidth);
  assert.deepEqual(DESK_LIDARS, getFrame('new').lidars);
});

test('new frame: wheels 39-7/8 x 26-1/2 in, low LiDARs over the FL and BR module centres', () => {
  const f = getFrame('new');
  near(f.trackWidth, 39.875 * IN); near(f.wheelbase, 26.5 * IN);
  const fl = f.lidars.find(u => u.name === 'low_fl'), br = f.lidars.find(u => u.name === 'low_br');
  near(fl.x, -(15 - 1.98) * IN); near(fl.y, (43.375 / 2 - 1.98) * IN);
  near(br.x, -fl.x); near(br.y, -fl.y);
  // the LiDARs sit inside the 48 x 30 in top's outline, and beyond the wheels (over the module corner)
  for (const u of f.lidars) { assert.ok(Math.abs(u.x) < 15 * IN && Math.abs(u.y) < 24 * IN, u.name + ' inside the top'); }
  near(f.bay.bayDepth, 19 * IN);
});

test('current frame keeps the earlier numbers exactly', () => {
  const f = getFrame('current');
  assert.equal(f.wheelbase, 0.665); assert.equal(f.trackWidth, 1.123);
  assert.deepEqual(f.lidars.filter(u => u.layer === 'low').map(u => [u.x, u.y]), [[-0.254, 0.572], [0.254, -0.572]]);
  assert.deepEqual(f.bay, { bayDepth: 0.46, bayHalfWidth: 0.50 });
});

test('both frames: same 4 LiDAR names, the upper pair unchanged (same desk top)', () => {
  const a = getFrame('new').lidars, b = getFrame('current').lidars;
  assert.deepEqual(a.map(u => u.name), b.map(u => u.name));
  assert.deepEqual(a.filter(u => u.layer === 'high'), b.filter(u => u.layer === 'high'));
});

test('bay settings are inside bay watch limits for every frame', () => {
  for (const k of Object.keys(FRAMES)) assert.deepEqual(checkBayOptions(getFrame(k).bay), getFrame(k).bay, k);
});

test('unknown frame name is refused with the choices', () => {
  assert.throws(() => getFrame('48in'), /unknown frame "48in".*"new" or "current"/);
});

test('getFrame returns copies (editing one cannot change the defaults)', () => {
  const f = getFrame(); f.lidars[0].x = 99; f.bay.bayDepth = 9;
  assert.notEqual(getFrame().lidars[0].x, 99); assert.notEqual(getFrame().bay.bayDepth, 9);
});

test('kinematics on each frame: spin in place turns every wheel tangent, same speed', () => {
  for (const k of Object.keys(FRAMES)) {
    const f = getFrame(k), kin = S.createKinematics(S.rectModules(f.wheelbase, f.trackWidth));
    const st = kin.toModuleStates(0, 0, 1, { maxSpeed: 10 });
    const r = Math.hypot(f.wheelbase, f.trackWidth) / 2;
    for (const m of st) near(Math.abs(m.speed), r, 1e-6);
  }
});

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
