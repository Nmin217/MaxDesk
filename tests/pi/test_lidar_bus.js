'use strict';
// robot/pi/lidar_bus.js: LiDAR points into the desk frame (mounting, upside-down units), layers, ages, and the real
// helper in pretend mode.   node tests/pi/test_lidar_bus.js
const assert = require('node:assert/strict');
const { createLidarBus, toDeskRays, parseIgnore, findIgnoreSectors, DESK_LIDARS } = require('../../robot/pi/lidar_bus');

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

  // Ignore sectors: the desk's own legs, posts and motors seen by a unit, in the unit's own (clockwise) degrees.
  await test("ignore: points inside a sector are dropped, the rest kept, in the unit's own clockwise angles", () => {
    const u = { name: 'low_fl', x: 0, y: 0, yaw: 0, ignore: [[100, 160]] };
    const rays = toDeskRays(u, [[99, 0.3], [100, 0.3], [130, 0.3], [160, 0.3], [161, 0.3], [0, 2]]);
    assert.equal(rays.length, 3, 'kept 99, 161 and 0 deg');
    // 130 deg (inside) is gone, and the kept 99-degree point is still turned the right way (clockwise = to the right)
    assert.ok(rays.some(r => Math.abs(r[2] - 0.3 * Math.cos(-99 * Math.PI / 180)) < 1e-9 && r[3] < 0));
  });

  await test('ignore: a sector across 0 deg ([350, 15]) covers 355 and 5 but not 340 or 20', () => {
    const u = { name: 'a', x: 0, y: 0, ignore: [[350, 15]] };
    assert.equal(toDeskRays(u, [[355, 0.2], [5, 0.2], [0, 0.2], [340, 0.2], [20, 0.2]]).length, 2);
  });

  await test('ignore: a range drops only the near points (the leg), not something further out through the gap', () => {
    const u = { name: 'a', x: 0, y: 0, ignore: [[100, 160, 0.45]] };
    const rays = toDeskRays(u, [[130, 0.3], [130, 1.8]]);
    assert.equal(rays.length, 1);
    near(Math.hypot(rays[0][2], rays[0][3]), 1.8, 1e-9);
  });

  await test('ignore: units without it pass every point, as before', () => {
    assert.equal(toDeskRays({ name: 'a', x: 0, y: 0 }, [[0, 1], [130, 0.2], [359, 0.1]]).length, 3);
  });

  await test("ignore: a broken setting is refused with the unit's name; so is ignoring half the turn or more", () => {
    for (const bad of ['x', [[100]], [[100, 'a']], [[1, 2, 3, 4]], [[10, 10]], [[100, 160, 0]], [[0, 90], [90, 180]], [[10, 5]]]) {
      assert.throws(() => parseIgnore('low_br', bad), /LiDAR low_br: "ignore"/, JSON.stringify(bad));
    }
    assert.deepEqual(parseIgnore('a', undefined), []);
    assert.equal(parseIgnore('a', [[-20, 10]])[0].from, 340, 'negative angles wrap');
    assert.throws(() => createLidarBus({ spawnImpl: null, units: [{ name: 'low_fl', layer: 'low', x: 0, y: 0, ignore: [[0, 200]] }] }), /200 degrees/);
  });

  await test("ignore through the bus: read() leaves out the desk's own parts; units() counts what was dropped", () => {
    const units = [{ name: 'low_fl', layer: 'low', x: -0.25, y: 0.57, yaw: 0, ignore: [[100, 160, 0.45]] },
      { name: 'low_br', layer: 'low', x: 0.25, y: -0.57, yaw: 0 }];
    const bus = createLidarBus({ spawnImpl: null, units });
    bus._line(JSON.stringify({ unit: 'low_fl', pts: [[0, 2], [120, 0.3], [140, 0.25], [140, 2]] }));
    bus._line(JSON.stringify({ unit: 'low_br', pts: [[120, 0.3]] }));
    assert.equal(bus.read().rays.length, 3, 'low_fl: 2 kept, low_br: its own 120-degree point kept');
    const fl = bus.units().find(u => u.name === 'low_fl');
    assert.equal(fl.ignored, 2);
    assert.equal(bus.units().find(u => u.name === 'low_br').ignored, 0);
    assert.equal(bus.rawScan('low_fl').length, 4, 'the raw scan keeps everything (for lidar_check --find-ignore)');
    assert.equal(bus.unitRays('low_fl').length, 2);
  });

  await test('bay watch still gets points inside the open bay: only the sectors are filtered, not the desk outline', () => {
    // low_fl at its corner of the desk: a chair column 0.35 m away at 45 deg clockwise (towards the middle of the
    // desk) is kept, while the leg at 60-70 deg is dropped.
    const units = [{ name: 'low_fl', layer: 'low', x: -0.25, y: 0.57, yaw: 0, ignore: [[60, 70, 0.2]] }];
    const bus = createLidarBus({ spawnImpl: null, units });
    bus._line(JSON.stringify({ unit: 'low_fl', pts: [[65, 0.12], [45, 0.35]] }));
    const [r] = bus.read().rays;
    assert.equal(bus.read().rays.length, 1);
    assert.ok(Math.abs(r[2]) < 0.381 && Math.abs(r[3]) < 0.61, `the chair point (${r[2].toFixed(2)}, ${r[3].toFixed(2)}) is inside the desk outline`);
  });

  await test('findIgnoreSectors: a leg seen in most scans becomes a padded sector with a range; one stray point does not', () => {
    const scans = [];
    for (let i = 0; i < 10; i++) {
      const pts = [[0, 3], [90, 2.5], [180, 3]];
      for (let a = 120; a <= 130; a++) pts.push([a + 0.4, 0.28 + (a % 3) * 0.01]);   // the leg, every scan
      if (i === 4) pts.push([250.2, 0.2]);                                                // a stray point, once
      scans.push(pts);
    }
    assert.deepEqual(findIgnoreSectors(scans), [[118, 133, 0.35]]);
  });

  await test('findIgnoreSectors: parts across 0 deg stay one sector; small gaps join; nothing near = no sectors', () => {
    const scans = Array.from({ length: 5 }, () => [[357.5, 0.2], [358.5, 0.2], [0.5, 0.21], [1.5, 0.2], [50, 0.3], [53, 0.3], [90, 3]]);
    const out = findIgnoreSectors(scans, { pad: 0 });
    assert.deepEqual(out, [[50, 54, 0.35], [357, 2, 0.26]], 'sorted by angle');
    assert.equal(parseIgnore('a', out).length, 2);
    assert.deepEqual(findIgnoreSectors([[[0, 2], [90, 1]]]), []);
    assert.deepEqual(findIgnoreSectors([]), []);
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
