'use strict';
// robot/pi/lidar_bus.js: LiDAR points into the desk frame (mounting, upside-down units), layers, ages, and the real
// helper in pretend mode.   node tests/pi/test_lidar_bus.js
const assert = require('node:assert/strict');
const { createLidarBus, toDeskRays, DESK_LIDARS } = require('../../robot/pi/lidar_bus');

let passed = 0, failed = 0;
async function test(name, fn) { try { await fn(); passed++; console.log('PASS ' + name); } catch (e) { failed++; console.log('FAIL ' + name + ': ' + (e.stack || e.message)); } }
const near = (a, b, tol = 1e-9, msg = '') => assert.ok(Math.abs(a - b) <= tol, `${msg} expected ${b} +- ${tol}, got ${a}`);
const sleep = ms => new Promise(r => setTimeout(r, ms));

(async () => {
  await test('a unit facing forward: 0 deg is straight ahead, 90 deg (clockwise) is to the RIGHT', () => {
    const u = { x: 0.1, y: 0.2, yaw: 0, upsideDown: false };
    const [front, right] = toDeskRays(u, [[0, 2], [90, 1]]);
    assert.deepEqual(front.slice(0, 2), [0.1, 0.2]);
    near(front[2], 2.1); near(front[3], 0.2);
    near(right[2], 0.1, 1e-12); near(right[3], 0.2 - 1);
  });

  await test('hung upside down, the same reading at 90 deg is to the LEFT', () => {
    const [r] = toDeskRays({ x: 0, y: 0, yaw: 0, upsideDown: true }, [[90, 1]]);
    near(r[2], 0, 1e-12); near(r[3], 1);
  });

  await test('yaw turns the whole scan (0-degree mark pointing left)', () => {
    const [r] = toDeskRays({ x: 0, y: 0, yaw: Math.PI / 2, upsideDown: false }, [[0, 1.5]]);
    near(r[2], 0, 1e-12); near(r[3], 1.5);
  });

  await test('junk points are skipped', () => {
    assert.equal(toDeskRays({ x: 0, y: 0 }, [[NaN, 1], [10, 0], [10, -1], [20, 1]]).length, 1);
  });

  await test('the low pair feeds read(), the upper pair readUpper(); age = the oldest unit; one silent unit = old', async () => {
    const bus = createLidarBus({ spawnImpl: null });
    assert.equal(bus.read().ageMs, Infinity, 'nothing yet');
    bus._line(JSON.stringify({ unit: 'low_fl', pts: [[0, 2]] }));
    assert.equal(bus.read().ageMs, Infinity, 'still waiting for low_br');
    bus._line(JSON.stringify({ unit: 'low_br', pts: [[0, 2], [180, 1]] }));
    bus._line(JSON.stringify({ unit: 'high_fr', pts: [[0, 1]] }));
    const low = bus.read(), up = bus.readUpper();
    assert.equal(low.rays.length, 3);
    assert.ok(low.ageMs < 50);
    assert.equal(up.rays.length, 1);
    assert.equal(up.ageMs, Infinity, 'high_bl never sent');
    const s0 = low.seq;
    await sleep(120);
    bus._line(JSON.stringify({ unit: 'low_fl', pts: [[0, 2]] }));
    assert.ok(bus.read().seq > s0, 'a new scan bumps seq');
    assert.ok(bus.read().ageMs >= 100, 'age is the older unit (low_br)');
  });

  await test('errors are kept per unit and cleared by the next good scan', () => {
    const seen = [];
    const bus = createLidarBus({ spawnImpl: null, onError: (u, e) => seen.push([u, e]) });
    bus._line(JSON.stringify({ unit: 'low_br', error: 'cannot open /dev/lidar_low_br: No such file or directory' }));
    assert.match(bus.units().find(u => u.name === 'low_br').error, /cannot open/);
    assert.equal(seen.length, 1);
    bus._line(JSON.stringify({ unit: 'low_br', pts: [[0, 1]] }));
    assert.equal(bus.units().find(u => u.name === 'low_br').error, null);
  });

  await test('the real helper in pretend mode: every unit reports, rays land on its pretend 6 x 4 m room', async () => {
    const bus = createLidarBus({ sim: true });
    try {
      await sleep(700);
      const units = bus.units();
      assert.deepEqual(units.map(u => u.name).sort(), DESK_LIDARS.map(u => u.name).sort());
      for (const u of units) assert.ok(u.ageMs < 300 && u.points === 360, `${u.name}: age ${u.ageMs}, ${u.points} points`);
      const low = bus.read();
      assert.equal(low.rays.length, 720);
      // Every ray from low_fl ends on its own room's walls: 3 m ahead/behind or 2 m to the sides of the unit.
      const fl = DESK_LIDARS[0];
      for (const r of low.rays.filter(r => r[0] === fl.x && r[1] === fl.y)) {
        const dx = Math.abs(r[2] - fl.x), dy = Math.abs(r[3] - fl.y);
        assert.ok(Math.abs(dx - 3) < 0.01 || Math.abs(dy - 2) < 0.01, `ray end ${dx.toFixed(3)}, ${dy.toFixed(3)}`);
      }
    } finally { bus.close(); await sleep(100); }
    assert.equal(bus.alive, false);
  });

  console.log(`\n${passed} passed, ${failed} failed`);
  process.exitCode = failed ? 1 : 0;
})();
