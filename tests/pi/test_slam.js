'use strict';
// robot/pi/slam.js + robot/pi/map_plan.js: office map while driving, route across it.   node tests/pi/test_slam.js
const assert = require('node:assert/strict');
const { createSlam } = require('../../robot/pi/slam');
const { planRoute, lookahead } = require('../../robot/pi/map_plan');

let passed = 0, failed = 0;
function test(name, fn) { try { fn(); passed++; console.log('PASS ' + name); } catch (e) { failed++; console.log('FAIL ' + name + ': ' + e.message); } }

// A pretend office: 8 x 5 m room, a 2 m desk block in the middle. Walls as line segments.
const WALLS = [[[0, 0], [8, 0]], [[8, 0], [8, 5]], [[8, 5], [0, 5]], [[0, 5], [0, 0]], [[3.5, 1.5], [4.5, 1.5]], [[4.5, 1.5], [4.5, 3.5]], [[4.5, 3.5], [3.5, 3.5]], [[3.5, 3.5], [3.5, 1.5]]];
function scan(p) {   // LiDAR at the robot centre, 1 deg steps, robot frame points
  const out = [];
  for (let a = 0; a < 360; a += 1) {
    const th = p.h + a * Math.PI / 180, dx = Math.cos(th), dy = Math.sin(th);
    let best = Infinity;
    for (const [[x1, y1], [x2, y2]] of WALLS) {
      const ex = x2 - x1, ey = y2 - y1, den = dx * ey - dy * ex;
      if (Math.abs(den) < 1e-9) continue;
      const t = ((x1 - p.x) * ey - (y1 - p.y) * ex) / den, u = ((x1 - p.x) * dy - (y1 - p.y) * dx) / den;
      if (t > 0.05 && u >= 0 && u <= 1 && t < best) best = t;
    }
    if (best < 10) out.push({ x: best * Math.cos(a * Math.PI / 180), y: best * Math.sin(a * Math.PI / 180) });
  }
  return out;
}

test('driving round the room with drifting wheels: the map pose stays right, the wheels alone do not', () => {
  const slam = createSlam();
  let odom = { x: 0, y: 0, h: 0 }, worstSlam = 0, worstOdom = 0;
  const start = { x: 1, y: 1, h: 0 };
  // path: along the bottom, up the right, along the top, turning as it goes; wheels over-read turns by 6 %, slip 4 %
  const path = [];
  for (let k = 0; k <= 60; k++) path.push({ x: 1 + k * 0.1, y: 1, h: 0 });
  for (let k = 1; k <= 30; k++) path.push({ x: 7, y: 1 + k * 0.1, h: k / 30 * Math.PI / 2 });
  for (let k = 1; k <= 60; k++) path.push({ x: 7 - k * 0.1, y: 4, h: Math.PI / 2 + k / 60 * Math.PI / 2 });
  let prev = start, t = 0;
  for (const p of path) {
    // wheel odometry: the true move in the robot frame, with errors
    const c0 = Math.cos(prev.h), s0 = Math.sin(prev.h), dx = p.x - prev.x, dy = p.y - prev.y;
    const fx = (dx * c0 + dy * s0) * 1.04, fy = (-dx * s0 + dy * c0) * 1.04, dh = (p.h - prev.h) * 1.06;
    const c = Math.cos(odom.h), s = Math.sin(odom.h);
    odom = { x: odom.x + fx * c - fy * s, y: odom.y + fx * s + fy * c, h: odom.h + dh };
    const r = slam.update(scan(p), odom, t += 0.1);
    // map frame = the start pose: compare against the truth moved to that frame
    const tc = Math.cos(-start.h), ts = Math.sin(-start.h), tx = p.x - start.x, ty = p.y - start.y;
    const truth = { x: tx * tc - ty * ts, y: tx * ts + ty * tc };
    worstSlam = Math.max(worstSlam, Math.hypot(r.pose.x - truth.x, r.pose.y - truth.y));
    worstOdom = Math.max(worstOdom, Math.hypot(odom.x - truth.x, odom.y - truth.y));
    prev = p;
  }
  assert.ok(worstSlam < 0.15, 'map pose within 15 cm all the way: worst ' + worstSlam.toFixed(3));
  assert.ok(worstOdom > 0.4, '(the wheels alone drift: ' + worstOdom.toFixed(2) + ' m)');
});

test('the map has the room walls and the desk block, and saves/loads', () => {
  const slam = createSlam();
  for (let k = 0; k < 20; k++) slam.update(scan({ x: 1, y: 1, h: 0 }), { x: 0, y: 0, h: 0 }, k * 0.1);
  // map frame: start at (1,1) facing +x = map (0,0). The desk's near face x = 3.5 -> map x 2.5
  assert.ok(slam.occupied(2.52, 1.5), 'desk face');
  assert.ok(slam.occupied(-0.98, 1.0), 'left wall');
  assert.ok(!slam.occupied(1.0, 0.0), 'open floor');
  const again = createSlam({ saved: JSON.parse(JSON.stringify(slam.toJSON())) });
  assert.ok(again.occupied(2.52, 1.5) && !again.occupied(1.0, 0.0), 'loaded map');
  assert.deepEqual(again.pose, slam.pose);
});

test('route across the office goes round the desk block, not through it', () => {
  const slam = createSlam();
  for (const p of [{ x: 1, y: 1, h: 0 }, { x: 1, y: 4, h: 0 }, { x: 6.5, y: 4, h: 0 }, { x: 6.5, y: 1, h: 0 }, { x: 2, y: 2.5, h: 0 }, { x: 6, y: 2.5, h: 0 }]) {
    for (let k = 0; k < 15; k++) slam.update(scan(p), null, 0);
    slam.setPose({ x: 0, y: 0, h: 0 });
  }
  // map frame = room shifted by (-1, -1)
  const from = { x: 1.0, y: 1.5 }, to = { x: 5.0, y: 1.5 };   // room (2, 2.5) -> (6, 2.5): desk in between
  const r = planRoute(slam, from, to);
  assert.ok(r.ok, r.note);
  for (let k = 0; k < r.path.length - 1; k++) {
    const p = r.path[k], q = r.path[k + 1];
    for (let m = 0; m <= 20; m++) {
      const x = p.x + (q.x - p.x) * m / 20 + 1, y = p.y + (q.y - p.y) * m / 20 + 1;   // back to room
      assert.ok(!(x > 3.3 && x < 4.7 && y > 1.3 && y < 3.7), `route crosses the desk at ${x.toFixed(2)},${y.toFixed(2)}`);
    }
  }
  const la = lookahead(r.path, from, 0.8);
  assert.ok(Math.hypot(la.x - from.x, la.y - from.y) > 0.6, 'lookahead moves along');
});

test('a spot inside the desk: goes as near as fits; no map: refused', () => {
  const slam = createSlam();
  for (let k = 0; k < 15; k++) slam.update(scan({ x: 2, y: 2.5, h: 0 }), null, 0);
  const r = planRoute(slam, { x: 0, y: 0 }, { x: 2.0, y: 0 });   // room (4, 2.5) = desk centre
  assert.ok(r.ok || /inside/.test(r.note), r.note);
  assert.equal(planRoute(createSlam(), { x: 0, y: 0 }, { x: 1, y: 0 }).ok, false);
});

test('a clear panel from the floor plan: the route goes through its gate, straight and in the middle, not through the plastic', () => {
  const slam = createSlam();
  for (const p of [{ x: 1, y: 1, h: 0 }, { x: 1, y: 4, h: 0 }]) { slam.setPose({ x: p.x - 1, y: p.y - 1, h: 0 }); for (let k = 0; k < 15; k++) slam.update(scan(p), null, 0); }
  const from = { x: 0, y: 0 }, to = { x: 0, y: 3 }, bare = planRoute(slam, from, to); assert.ok(bare.ok, bare.note);
  const wall = 1.5, gate = [0.7, 1.7], barriers = [[-3, wall, gate[0], wall], [gate[1], wall, 9, wall]], ramps = [{ x0: gate[0], x1: gate[1], y0: wall - 0.4, y1: wall + 0.4, axis: 'y' }];
  const cross = r => { const out = []; for (let k = 1; k < r.path.length; k++) { const p = r.path[k - 1], q = r.path[k]; if ((p.y - wall) * (q.y - wall) < 0) out.push([p.x + (q.x - p.x) * (wall - p.y) / (q.y - p.y), Math.abs(q.x - p.x) / Math.abs(q.y - p.y)]); } return out; };
  assert.ok(cross(bare)[0][0] < 0.5, 'without the plan it goes straight through the panel');
  const r = planRoute(slam, from, to, { barriers, ramps }); assert.ok(r.ok, r.note); const c = cross(r);
  assert.equal(c.length, 1); assert.ok(Math.abs(c[0][0] - 1.2) < 0.12, 'crosses at ' + c[0][0].toFixed(2)); assert.ok(c[0][1] < 0.15, 'not straight');
  assert.equal(planRoute(slam, from, to, { barriers: [[-9, wall, 12, wall]] }).ok, false, 'no gate: no way');
  // 30 Dec, "why is go to not working": the walkway along the field is 1.2 m wide; the gate's run-up closed it for trips that only drive PAST the gate
  const walk = [[-3, wall + 1.2, 9, wall + 1.2]], on = [{ ...ramps[0] }], a = { x: -0.6, y: wall + 0.6 }, b = { x: 2.1, y: wall + 0.6 };
  const p = planRoute(slam, a, b, { barriers: [...barriers, ...walk], ramps: on }); assert.ok(p.ok, 'past the gate: ' + p.note); assert.ok(p.path.every(q => q.y > wall + 0.4), 'stays off the ramp');
  const o = planRoute(slam, { x: 1.2, y: wall + 0.1 }, b, { barriers: [...barriers, ...walk], ramps: on }); assert.ok(o.ok, 'from on the ramp: ' + o.note);
});

console.log(`\n${passed} passed, ${failed} failed`);
process.exitCode = failed ? 1 : 0;
