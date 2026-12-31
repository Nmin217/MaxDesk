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

// 31 Dec, "first summon worked, now not anymore": a 0.9 m walkway it had just driven through was closed by the grid's rounding
test('a 0.9 m walkway is a way through wherever it lies on the grid; 0.6 m is not', () => {
  const slam = createSlam();
  for (const p of [{ x: 1, y: 1, h: 0 }, { x: 1, y: 4, h: 0 }]) { slam.setPose({ x: p.x - 1, y: p.y - 1, h: 0 }); for (let k = 0; k < 15; k++) slam.update(scan(p), null, 0); }
  const from = { x: 0, y: 0 }, to = { x: 0, y: 3 }, gap = (x, w) => ({ barriers: [[-3, 1.5, x - w / 2, 1.5], [x + w / 2, 1.5, 9, 1.5]] });
  for (let k = 0; k < 10; k++) {
    const x = 0.8 + k * 0.013, r = planRoute(slam, from, to, gap(x, 0.9)); assert.ok(r.ok, `0.9 m at ${x.toFixed(3)}: ${r.note}`);
    for (let i = 1; i < r.path.length; i++) for (let m = 0; m <= 60; m++) { const p = r.path[i - 1], q = r.path[i], a = p.x + (q.x - p.x) * m / 60, b = p.y + (q.y - p.y) * m / 60;
      for (const s of [-1, 1]) assert.ok(Math.hypot(a - (x + s * 0.45), b - 1.5) > 0.31, 'never nearer than the frame\'s corner'); }
    assert.ok(!planRoute(slam, from, to, gap(x, 0.6)).ok, '0.6 m is too narrow');
  }
  assert.ok(!planRoute(slam, from, to, gap(1.2, 1.4)).tight, 'room enough: the full margin');
});

// 30 Dec, the owner on the MIE map: "the area i circle are all small room office and should be stay out", "doors are all normal close"
test('stay-out areas, furniture, shut doors and the floor outline: no trip crosses them, and it can drive out of one', () => {
  const { zones, stayOut } = require('../../robot/pi/office_plan'), slam = createSlam();
  for (const p of [{ x: 1, y: 1, h: 0 }, { x: 1, y: 4, h: 0 }, { x: 6.5, y: 4, h: 0 }]) { slam.setPose({ x: p.x - 1, y: p.y - 1, h: 0 }); for (let k = 0; k < 15; k++) slam.update(scan(p), null, 0); }
  const from = { x: 0, y: 0 }, to = { x: 0, y: 3 }, box = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]], Z = (shapes, stayInside) => ({ zones: zones({ shapes, stayInside }) });
  const enters = (r, z) => { for (let k = 1; k < r.path.length; k++) for (let m = 0; m <= 40; m++) { const p = r.path[k - 1], q = r.path[k], n = stayOut(z.zones, p.x + (q.x - p.x) * m / 40, p.y + (q.y - p.y) * m / 40); if (n) return n; } return null; };
  const room = [{ kind: 'keep', name: 'Office', pts: box(-0.6, 1.2, 0.5, 1.8) }], keep = Z(room), table = Z([{ ...room[0], kind: 'solid', name: 'Table' }]);
  assert.equal(enters(planRoute(slam, from, to), keep), 'Office', 'without the plan it goes straight through');
  for (const z of [keep, table]) { const r = planRoute(slam, from, to, z); assert.ok(r.ok, r.note); assert.equal(enters(r, z), null); }
  const on = { x: 0, y: 1.4 }, no = planRoute(slam, from, on, keep); assert.ok(!no.ok && /stay-out area: Office/.test(no.note), no.note);
  const near = planRoute(slam, from, on, table), e = near.path[near.path.length - 1]; assert.ok(near.ok && near.near && !stayOut(table.zones, e.x, e.y), 'a tap on a table: beside it');
  const out = planRoute(slam, on, to, keep); assert.ok(out.ok, 'driven in by hand, it can leave: ' + out.note);
  const door = [{ kind: 'floor', pts: box(-0.9, -0.9, 6.9, 1.5) }, { kind: 'floor', pts: box(-0.9, 1.5, 6.9, 3.9) }, { kind: 'door', name: 'door 2', closed: true, pts: [[-0.9, 1.5], [6.9, 1.5]] }];
  const shut = planRoute(slam, from, to, Z(door, true)); assert.ok(!shut.ok && /closed on the map: door 2/.test(shut.note), shut.note);
  assert.ok(planRoute(slam, from, to, Z([door[0], door[1], { ...door[2], closed: false }], true)).ok, 'a door not marked closed is only a picture');
  // 31 Dec: a shut door drawn 1 m wide, and no wall beside it on the LiDAR's map (glass): still no way round it
  const slim = pts => [door[0], door[1], { ...door[2], pts }], hole = planRoute(slam, from, to, Z(slim([[-0.5, 1.5], [0.5, 1.5]]), true)); assert.ok(!hole.ok && /closed on the map: door 2/.test(hole.note), 'slipped past the shut door: ' + hole.note);
  const op = planRoute(slam, from, to, Z([door[0], door[1], { kind: 'door', pts: [[0.6, 1.5], [1.8, 1.5]] }], true)); assert.ok(op.ok, op.note);
  for (let k = 1; k < op.path.length; k++) { const p = op.path[k - 1], q = op.path[k]; if ((p.y - 1.5) * (q.y - 1.5) < 0) { const x = p.x + (q.x - p.x) * (1.5 - p.y) / (q.y - p.y); assert.ok(x > 0.1 && x < 2.3, 'through the open door, not beside it: ' + x.toFixed(2)); } }
  const far = planRoute(slam, from, to, Z([door[0]], true)); assert.ok(!far.ok && /outside the floor plan/.test(far.note), far.note);
  assert.throws(() => zones({ shapes: [{ kind: 'keep', name: 'Office', pts: [[0, 0], [1, 1]] }] }), /Office/, 'a broken stay-out area is never skipped quietly');
});

// 30 Dec, "the map doesn't show us anymore": a 60 m map ends 30 m from the start, and the owner's building is longer.
test('a long building: the map grows by itself, keeps its place and what it drew, saves and loads', () => {
  // a hall 3 m wide and 80 m long with a niche every 4 m (alternating sides), driven from x = 0 to 60, with wheels that read 1 % long
  const segs = []; for (let x = -2; x < 78; x += 4) { const up = Math.round(x / 4) % 2 === 0, y = up ? 1.5 : -1.5, o = up ? 0.6 : -0.6, w = 1 + (Math.abs(x * 7) % 5) * 0.3;
    segs.push([x, 1.5, up ? x + 1 : x + 4, 1.5], [x, -1.5, up ? x + 4 : x + 1, -1.5], [x + 1, y, x + 1, y + o], [x + 1, y + o, x + 1 + w, y + o], [x + 1 + w, y + o, x + 1 + w, y], [x + 1 + w, y, x + 4, y]); }
  segs.push([-2, -1.5, -2, 1.5], [78, -1.5, 78, 1.5]);
  const look = (X, Y = 0, H = 0) => { const o = []; for (let a = 0; a < 360; a += 1.5) { const c = Math.cos(a * Math.PI / 180 + H), s = Math.sin(a * Math.PI / 180 + H); let b = 12;
    for (const [x0, y0, x1, y1] of segs) { const ex = x1 - x0, ey = y1 - y0, D = c * ey - s * ex; if (Math.abs(D) < 1e-9) continue; const t = ((x0 - X) * ey - (y0 - Y) * ex) / D, u = ((x0 - X) * s - (y0 - Y) * c) / D; if (t > 0.05 && t < b && u >= 0 && u <= 1) b = t; }
    if (b < 12) o.push({ x: b * Math.cos(a * Math.PI / 180), y: b * Math.sin(a * Math.PI / 180) }); } return o; };
  const run = grow => { const slam = createSlam({ mapRange: 6, matchPoints: 120, grow }); let lost = 0, worst = 0, big = 0;
    for (let k = 0, x = 0; x <= 60; k++, x += 0.12) { const r = slam.update(look(x), { x: x * 1.01, y: 0, h: 0 }, k * 0.2); if (!r.matched) lost++; worst = Math.max(worst, Math.hypot(r.pose.x - x, r.pose.y)); if (slam.n > big) big = slam.n; }
    return { slam, lost, worst, n: big }; };
  const small = run(0); assert.ok(small.lost > 50 && small.slam.n === 1200, 'without growing it runs off the map (' + small.lost + ' turns lost)');
  const r = run(160); assert.equal(r.lost, 0); assert.ok(r.worst < 0.5, 'worst ' + r.worst.toFixed(2) + ' m'); assert.ok(r.n > 1200 && r.n <= 3200, 'side ' + r.n);
  const again = createSlam({ saved: JSON.parse(JSON.stringify(r.slam.toJSON())), mapRange: 6, grow: 160 });
  for (const m of [r.slam, again]) { assert.ok([-2, -1.95, -2.05].some(x => m.occupied(x, 0.3)), 'the wall behind the start is still where it was'); assert.ok(!m.occupied(30, 0) && m.known(30, 0) && m.known(58, 0), 'the hall is open floor'); }
  assert.ok(planRoute(again, { x: 58, y: 0 }, { x: 0, y: 0 }).ok, 'and it finds the way back');
  assert.equal(createSlam({ grow: 160 }).n, 1200, 'starts small');
  // "why does it look like it slides down on the right": each turn read a touch crooked (a real C1 turns while the robot moves) bends the hall
  const bend = square => { const slam = createSlam({ mapRange: 6, matchPoints: 120, grow: 160, square });
    for (let k = 0, x = 0; x <= 40; k++, x += 0.12) slam.update(look(x, 0, 0.2).map(p => { const a = (k % 2 ? 0.0 : 0.6) * Math.PI / 180, c = Math.cos(a), s = Math.sin(a); return { x: p.x * c - p.y * s, y: p.x * s + p.y * c }; }), { x: x * Math.cos(0.2 + x * 0.01), y: -x * Math.sin(0.2 + x * 0.01), h: -x * 0.01 }, k * 0.2);
    return slam; };
  const sq = bend(true), off = Math.abs(sq.pose.h) * 180 / Math.PI; assert.ok(off < 1.5, 'held to the walls: ' + off.toFixed(1) + ' deg off after 40 m');
  assert.ok(Number.isFinite(createSlam({ saved: JSON.parse(JSON.stringify(sq.toJSON())), square: true }).toJSON().axis), 'the direction is kept with the map');
});

// 31 Dec, "why is the bot not going": the finished map was redrawn 0.4 m off while driving, passers-by stayed in it as walls, and no route was left
test('a locked (finished) map: it still finds itself, but someone standing in the way is not drawn in', () => {
  const at = k => ({ x: 1 + 0.04 * k, y: 0.8, h: 0 }), first = createSlam(); first.setPose(at(0));
  for (let k = 0; k <= 60; k++) first.update(scan(at(k)), at(k), k * 0.1);
  const saved = JSON.parse(JSON.stringify(first.toJSON())), run = lock => {
    const m = createSlam({ saved }); m.lock(lock); assert.equal(m.locked, lock); m.setPose(at(60), at(60)); let off = 0;
    for (let k = 60; k >= 0; k--) { const p = at(k), who = [-0.1, -0.05, 0, 0.05, 0.1].map(d => ({ x: 6 - p.x, y: 0.8 + d - p.y }));   // a person at (6, 0.8)
      const r = m.update(scan(p).filter(q => !(q.x > 6 - p.x && Math.abs(q.y / q.x) < 0.12 / (6 - p.x))).concat(who), { x: p.x * 1.03, y: p.y, h: 0 }, k * 0.1); off = Math.max(off, Math.hypot(r.pose.x - p.x, r.pose.y - p.y)); }
    return { off, same: m.toJSON().lo8 === saved.lo8 }; };
  const a = run(true), b = run(false);
  assert.ok(a.same, 'the map is as it was'); assert.ok(a.off < 0.1, 'off by ' + a.off.toFixed(2)); assert.ok(!b.same, 'without the lock it is drawn on');
});

// 31 Dec, "why is it driving weird now": on a locked map with little that still fits, it went on by its wheels only: 20 deg and 1 m off after one turn on the spot
test('a locked map where half has moved: a turn the wheels read 11 % short is put right', () => {
  const at = k => ({ x: 1 + 0.04 * k, y: 0.8, h: 0 }), first = createSlam(); first.setPose(at(0)); for (let k = 0; k <= 60; k++) first.update(scan(at(k)), at(k), k * 0.1);
  const run = lock => { const m = createSlam({ saved: JSON.parse(JSON.stringify(first.toJSON())), minScore: 0.45 }); m.lock(lock); m.setPose({ x: 2, y: 0.8, h: 0 }, { x: 0, y: 0, h: 0 }); let r;
    for (let k = 1; k <= 80; k++) { const h = Math.min(k, 60) * Math.PI / 60; r = m.update(scan({ x: 2, y: 0.8, h }).map((q, i) => (i % 5 < 3 ? { x: q.x * 0.6, y: q.y * 0.6 } : q)), { x: 0, y: 0, h: h * 0.89 }, k * 0.1); }
    return { deg: Math.abs(Math.atan2(Math.sin(r.pose.h - Math.PI), Math.cos(r.pose.h - Math.PI))) * 57.3, m: Math.hypot(r.pose.x - 2, r.pose.y - 0.8) }; };
  const a = run(true), b = run(false); assert.ok(a.deg < 3 && a.m < 0.15, `off ${a.deg.toFixed(1)} deg, ${a.m.toFixed(2)} m`); assert.ok(b.deg > 10, 'the old way: ' + b.deg.toFixed(1));
});

// 31 Dec, "the area it thinks it's at is different to where it is": posts every 1.9 m, and one more thing that fits better a bay back
test('a locked walkway where every bay looks alike: it stays in its own bay, also when the one behind fits a little better', () => {
  const walls = (x, y, h, ex) => { const out = []; for (let i = 0; i < 360; i += 2) { const a = i * Math.PI / 180, c = Math.cos(a + h), s = Math.sin(a + h); let d = 7;
    const hit = (cx, cy, r) => { const u = (cx - x) * c + (cy - y) * s, v = (cx - x) * s - (cy - y) * c; if (u > 0 && Math.abs(v) < r) d = Math.min(d, u - Math.sqrt(r * r - v * v)); };
    if (s > 1e-6) d = Math.min(d, (1 - y) / s); if (s < -1e-6) d = Math.min(d, (-1 - y) / s); for (let k = -6; k < 9; k++) { hit(k * 1.9, 0.9, 0.12); hit(k * 1.9 + 0.5, -0.9, 0.1); } for (const e of ex) hit(...e);
    if (d < 6.5) out.push({ x: d * Math.cos(a), y: d * Math.sin(a) }); } return out; };
  const boxes = [[3.1, 0.6, 0.25], [3.1, -0.6, 0.25]], moved = boxes.map(([x, y, r]) => [x + 1.9, y, r]), first = createSlam();   // the boxes stand a bay further on than on the map
  first.setPose({ x: 0, y: 0, h: 0 }); for (let k = 0; k <= 130; k++) { const o = { x: k * 0.05, y: 0, h: 0 }; first.update(walls(o.x, 0, 0, boxes), o, k * 0.1); }
  const m = createSlam({ saved: JSON.parse(JSON.stringify(first.toJSON())) }); m.lock(true); m.setPose({ x: 0.5, y: 0, h: 0 }, { x: 0, y: 0, h: 0 }); let worst = 0;
  for (let k = 1; k <= 110; k++) { const x = 0.5 + k * 0.05, r = m.update(walls(x, 0, 0, moved), { x: k * 0.05 * 1.03, y: 0, h: 0 }, k * 0.1); worst = Math.max(worst, Math.abs(r.pose.x - x)); }
  assert.ok(worst < 0.3, 'off by ' + worst.toFixed(2) + ' m');
});

// 31 Dec: the right gate opens on a walkway 1.1 m wide, so trips went 25 m round by the other gate
test('a gate ramp that opens on a narrow walkway: through it, and off the ramp before going sideways', () => {
  const W = 200, H = 120, cell = 0.05, g = new Uint8Array(W * H).fill(49), x0 = -5, y0 = -4;   // 10 x 6 m, all floor
  const line = (ax, ay, bx, by) => { const n = Math.ceil(Math.hypot(bx - ax, by - ay) / 0.02); for (let k = 0; k <= n; k++) g[Math.floor((ay + (by - ay) * k / n - y0) / cell) * W + Math.floor((ax + (bx - ax) * k / n - x0) / cell)] = 50; };
  line(-4.9, 1.1, 4.9, 1.1); line(-4.9, 0, -0.53, 0); line(0.53, 0, 4.9, 0); line(-4.9, -3.9, -4.9, 1.1); line(4.9, -3.9, 4.9, 1.1); line(-4.9, -3.9, 4.9, -3.9);
  const im = { cell, x0, y0, w: W, h: H, cells: Buffer.from(g).toString('latin1') }, slam = { image: () => im, known: () => true };
  const r = planRoute(slam, { x: -2, y: -2 }, { x: 3, y: 0.55 }, { ramps: [{ x0: -0.53, x1: 0.53, y0: -0.44, y1: 0.14, axis: 'y' }] });
  assert.ok(r.ok, r.note);
  for (let k = 1; k < r.path.length; k++) for (let m = 0; m <= 40; m++) { const p = r.path[k - 1], q = r.path[k], x = p.x + (q.x - p.x) * m / 40, y = p.y + (q.y - p.y) * m / 40;
    if (y > -0.8 && y < 0.45) assert.ok(Math.abs(x) < 0.15, `straight over the ramp, at ${x.toFixed(2)}, ${y.toFixed(2)}`); }
});

console.log(`\n${passed} passed, ${failed} failed`);
process.exitCode = failed ? 1 : 0;
