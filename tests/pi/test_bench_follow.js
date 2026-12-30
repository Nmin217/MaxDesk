'use strict';
// robot/pi/bench_follow.js: wheels point at the person, roll toward them past 1.5 m.   node tests/pi/test_bench_follow.js
const assert = require('node:assert/strict');
const { createBenchFollow } = require('../../robot/pi/bench_follow');
const { rectModules } = require('../../robot/pi/swerve');
const { getFrame } = require('../../robot/pi/frames');

let passed = 0, failed = 0;
function test(name, fn) { try { fn(); passed++; console.log('PASS ' + name); } catch (e) { failed++; console.log('FAIL ' + name + ': ' + e.message); } }
const f = getFrame('new'), MODS = rectModules(f.wheelbase, f.trackWidth);
const deg = a => a * 180 / Math.PI;
const angDiff = (a, b) => { let d = (a - b) % 360; if (d > 180) d -= 360; if (d < -180) d += 360; return Math.abs(d); };

// A person = two legs (12 cm across) about 20 cm apart, as the LiDAR sees them: the half facing the LiDAR.
function legs(x, y) {
  const out = [], face = Math.atan2(-y, -x), sx = -Math.sin(face) * 0.1, sy = Math.cos(face) * 0.1;
  for (const [cx, cy] of [[x + sx, y + sy], [x - sx, y - sy]]) {
    for (let a = -1.4; a <= 1.4; a += 0.2) out.push({ x: cx + 0.06 * Math.cos(face + a), y: cy + 0.06 * Math.sin(face + a) });
  }
  return out;
}
// run scans at 10 Hz with people given by fn(t) -> [[x, y], ...]
function run(bf, secs, fn, t0 = 0) {
  let r;
  for (let t = t0; t < t0 + secs - 1e-9; t += 0.1) r = bf.step(fn(t).flatMap(([x, y]) => legs(x, y)), t);
  return r;
}

test('nobody there: looking, wheels still', () => {
  const r = run(createBenchFollow({ modules: MODS, pickMoving: false }), 1, () => []);
  assert.equal(r.state, 'looking'); assert.ok(r.wheels.every(w => w.speed === 0));
});

test('person 3 m straight ahead: all wheels point forward and roll toward them', () => {
  const r = run(createBenchFollow({ modules: MODS, pickMoving: false }), 1, () => [[2.5, 0]]);
  assert.equal(r.state, 'driving');
  assert.ok(Math.abs(r.dist - 2.5) < 0.15, `dist ${r.dist}`);
  for (const w of r.wheels) { assert.ok(angDiff(deg(w.angle), 0) < 5 || angDiff(deg(w.angle), 180) < 5, `angle ${deg(w.angle)}`); assert.ok(Math.abs(w.speed) > 0.2); }
  assert.ok(r.speed <= 0.3 + 1e-9, 'bench speed cap');
});

test('person 1 m to the left: wheels point left (+90 deg) but do not roll', () => {
  const r = run(createBenchFollow({ modules: MODS, pickMoving: false }), 1, () => [[0, 1.0]]);
  assert.equal(r.state, 'pointing');
  assert.ok(angDiff(r.bearingDeg, 90) < 5, `bearing ${r.bearingDeg}`);
  for (const w of r.wheels) { assert.equal(w.speed, 0); assert.ok(angDiff(deg(w.angle), 90) < 5); }
});

test('walking round the LiDAR at 2 m: the wheels follow them round', () => {
  const bf = createBenchFollow({ modules: MODS, pickMoving: false });
  const pos = t => [[2 * Math.cos(0.5 * t), 2 * Math.sin(0.5 * t)]];   // 1 m/s round a 2 m circle
  run(bf, 1, pos);
  for (const T of [2, 4, 6]) {
    const r = run(bf, 1, pos, T);
    const want = deg(Math.atan2(pos(T + 0.9)[0][1], pos(T + 0.9)[0][0]));
    assert.ok(angDiff(r.bearingDeg, want) < 8, `t=${T}: bearing ${r.bearingDeg.toFixed(1)} vs ${want.toFixed(1)}`);
    assert.equal(r.state, 'driving');
  }
});

test('keeps the first person when a second one walks past closer', () => {
  const bf = createBenchFollow({ modules: MODS, pickMoving: false });
  const r1 = run(bf, 1, () => [[2.5, 0]]);
  const id = r1.target.id;
  const r2 = run(bf, 2, t => [[2.5, 0], [1.2, -2 + (t - 1)]], 1);   // the other walks across at 1 m/s, 1.2 m away
  assert.equal(r2.target.id, id, 'stayed on the first person');
  assert.ok(angDiff(r2.bearingDeg, 0) < 6);
});

test('target hidden briefly: holds still; gone for good: picks the next nearest person', () => {
  const bf = createBenchFollow({ modules: MODS, pickMoving: false });
  run(bf, 1, () => [[2.5, 0], [0, -2.8]]);
  // the tracker coasts a person for 0.5 s after the last sighting; then 'lost' (wheels hold) for 1 s
  let r = run(bf, 1.0, () => [[0, -2.8]], 1);
  assert.equal(r.state, 'lost'); assert.ok(r.wheels.every(w => w.speed === 0));
  r = run(bf, 1.5, () => [[0, -2.8]], 2);
  assert.equal(r.state, 'lost', 'for 3 s more it only takes someone where they were, not the other person');
  r = run(bf, 3, () => [[0, -2.8]], 3.5);
  assert.ok(angDiff(r.bearingDeg, -90) < 6, `then switched to the one on the right: ${r.bearingDeg}`);
});

test('floor test 2026-12-23: lost for a moment, it waits for YOU where you were, not the nearest other person', () => {
  const bf = createBenchFollow({ modules: MODS, pickMoving: false });
  run(bf, 1, () => [[2.0, 0.5]]);                              // following you
  let r = run(bf, 2.5, () => [[1.2, -1.0]], 1);                // you vanish; someone else is nearer
  assert.equal(r.state, 'lost', 'does not jump to the other person');
  r = run(bf, 1, () => [[1.2, -1.0], [2.2, 0.6]], 3.5);        // you come back near where you were
  assert.ok(Math.hypot(r.target.x - 2.2, r.target.y - 0.6) < 0.3, `back on you: ${JSON.stringify(r.target)}`);
});

test('real bench: a still bag is never picked, the person walking past is', () => {
  const bf = createBenchFollow({ modules: MODS });
  let r = run(bf, 2, () => [[-0.8, 0.45]]);                       // a bag behind-left, 0.9 m: looks like a blob
  assert.equal(r.state, 'looking', 'still thing not picked');
  r = run(bf, 2, t => [[-0.8, 0.45], [2.2, -1.5 + (t - 2)]], 2);  // you walk across in front at 1 m/s
  assert.ok(r.target && Math.abs(r.target.x - 2.2) < 0.3, `picked the walker: ${JSON.stringify(r.target)}`);
  r = run(bf, 2, () => [[-0.8, 0.45], [2.2, 0.5]], 4);            // you stop: still followed
  assert.ok(r.target && Math.abs(r.target.x - 2.2) < 0.3, 'kept while standing still');
});

test('real bench, empty room: two still things whose outlines merge and split are never picked', () => {
  // 2026-12-19: a chair and a box ~2 m out, 0.5 m apart; the tracker's blob hopped between them, so it looked like
  // someone walking 0.5 m back and forth. Real walking is smooth: at most ~0.15 m between 10 Hz scans.
  const bf = createBenchFollow({ modules: MODS });
  const r = run(bf, 20, t => (Math.floor(t * 2.5) % 3 === 0 ? [[-2.2, 0.19]] : [[-1.72, 0.05]]));
  assert.equal(r.state, 'looking', `picked a hopping blob: ${JSON.stringify(r.target)}`);
});

test('floor test 2026-12-23: stuck on something still for 30 s = let go and look for someone walking', () => {
  const bf = createBenchFollow({ modules: MODS });
  let r = run(bf, 3, t => [[1.5 + 0.4 * t, -0.5 + 0.3 * t]]);   // walks: picked
  assert.ok(r.target, 'picked the walker');
  r = run(bf, 28, () => [[2.7, 0.4]], 3);                         // then stands still 28 s (waiting for the robot): kept
  assert.ok(r.target, 'kept while still < 30 s');
  r = run(bf, 4, () => [[2.7, 0.4]], 31);
  assert.equal(r.state, 'looking', 'let go after 30 s still');
});

test('floor test 2026-12-30: walks past something that was there already and out of sight: it does not take that for them', () => {
  for (const dy of [0, 0.2, 0.45]) {
    const bf = createBenchFollow({ modules: MODS }), bag = [2.4, -0.4]; let on = 0, had = false;
    for (let t = 0; t < 30; t += 0.1) {   // from the left, past the bag, gone behind it
      const y = 1.6 - 0.8 * (t - 10), who = t > 10 && y > -0.4 + dy ? [[2.4 + (dy ? 0.1 : 0), y]] : [];
      const r = bf.step([bag, ...who].flatMap(([x, y2]) => legs(x, y2)), t);
      if (r.target && who.length) had = true;
      if (r.target && !who.length && Math.hypot(r.target.x - bag[0], r.target.y - bag[1]) < 0.3) on += 0.1;
    }
    assert.ok(had, 'followed them first'); assert.ok(on < 2.5, `sat on the bag for ${on.toFixed(1)} s (${dy})`);
  }
});
test('stands still for 20 s, walks off, comes back to the same spot: still followed', () => {
  const bf = createBenchFollow({ modules: MODS }), at = t => (t < 3 ? [2, 1.5 - 0.5 * t] : t < 23 ? [2, 0] : t < 25 ? [2, 0.6 * (t - 23)] : t < 27 ? [2, 1.2 - 0.6 * (t - 25)] : [2, 0]); let lost = 0;
  for (let t = 0; t < 40; t += 0.1) { const r = bf.step(legs(...at(t)), t); if (t > 2 && !r.target) lost += 0.1; }
  assert.ok(lost < 1, 'lost for ' + lost.toFixed(1));
});
test('replay 2026-12-23: the tracker splits you into a new person where you are: taken back at once, no 1 s stop', () => {
  const bf = createBenchFollow({ modules: MODS, pickMoving: false });
  let r = run(bf, 1.5, t => [[2.0 + 0.2 * t, 0]]);
  const id0 = r.target.id;
  // you vanish for 0.3 s and come back 0.3 m on, as a new track
  r = run(bf, 0.3, () => [], 1.5);
  r = run(bf, 0.6, t => [[2.6 + 0.2 * (t - 1.8), 0]], 1.8);
  assert.ok(r.target, 'following again within 0.6 s');
});

test('lost: says which way you went, so the robot turns that way', () => {
  const bf = createBenchFollow({ modules: MODS, pickMoving: false });
  run(bf, 1.5, t => [[0.5 - 0.6 * t, -1.2]]);          // walking past the right side toward the back
  const r = run(bf, 0.6, () => [], 1.5);
  assert.equal(r.state, 'lost');
  assert.ok(r.lostBearingDeg < -100, 'behind on the right: ' + r.lostBearingDeg);
});

test('floor test 2026-12-23: the robot turning does not lose you (people tracked in the room, with odometry)', () => {
  // You walk slowly round; the robot turns 90 deg/s back and forth. Scans are in ROBOT frame, the pose says how it turned.
  const run2 = (bf, usePose) => {
    let r, ids = new Set();
    for (let t = 0; t < 8; t += 0.1) {
      const h = Math.sin(t * 1.5) * 1.2;                              // robot heading swings +-70 deg
      const px = 2 * Math.cos(0.1 * t), py = 2 * Math.sin(0.1 * t);   // you, in the room
      const c = Math.cos(h), sn = Math.sin(h);
      const rel = { x: px * c + py * sn, y: -px * sn + py * c };
      r = bf.step(legs(rel.x, rel.y), t, usePose ? { x: 0, y: 0, h } : null);
      if (t > 1.5 && r.target) ids.add(r.target.id);
      if (t > 1.5 && usePose) assert.ok(r.target, 'kept you at ' + t.toFixed(1) + ' s');
    }
    return { r, ids };
  };
  const { r, ids } = run2(createBenchFollow({ modules: MODS, pickMoving: false }), true);
  assert.equal(ids.size, 1, 'one person the whole time');
  assert.ok(Math.abs(r.dist - 2) < 0.2, 'dist ' + r.dist);
});

test('laptop map: picking a dot follows that person, even standing still, and not the nearer one', () => {
  const bf = createBenchFollow({ modules: MODS });
  let r = run(bf, 2, () => [[1.2, 0.5], [2.5, -1.0]]);   // two still people: nobody picked (not walking)
  assert.equal(r.target, null);
  const far = r.people.find(p => p.x > 2);
  assert.ok(far, 'people listed for the map: ' + JSON.stringify(r.people));
  bf.pick(far.id);
  r = run(bf, 14, () => [[1.2, 0.5], [2.5, -1.0]], 2);    // still for 14 s: kept (picked by hand)
  assert.ok(r.target && r.target.id === far.id, 'follows the picked one');
  assert.ok(angDiff(r.bearingDeg, -22) < 6, 'bearing ' + r.bearingDeg);
});

test('bad setup is refused', () => {
  assert.throws(() => createBenchFollow({}), /wheel spots/);
});

// 30 Dec, glass hallway: walking past the frame between two windows, 4-5 m off, the target swaps onto the frame ("it gets close to the left side and stops").
const blob = (x, y) => [[-0.05, 0], [0, 0.05], [0.05, 0], [0, -0.05]].map(([a, b]) => ({ x: x + a, y: y + b }));
function pastPost(after) {   // walks 1.1 m/s to x = 4, is hidden there while a post 0.4 m beside comes into view, then `after(t, s)` = what else is seen
  const bf = createBenchFollow({ modules: rectModules(0.5, 0.5) }); let o = null;
  for (let k = 0; k < 90; k++) { const t = k * 0.1, x = 1 + 1.1 * t, pts = x < 4 ? blob(x, 0) : [...blob(4.15, 0.35), ...after(k, t - 3 / 1.1)]; o = bf.step(pts, t); }
  return o.target;
}
test('Follow: swapped onto a post, you walk on (seen every third scan): it goes on with you', () => {
  const g = pastPost((k, s) => (s > 0.4 && k % 3 === 0 && s < 5 ? blob(Math.min(5.9, 4 + 1.1 * s), -0.1) : s >= 1.7 ? blob(5.9, -0.1) : [])); assert.ok(g && g.x > 5.5, 'follows ' + JSON.stringify(g));
});
test('Follow: you really stop, somebody else walks by, from behind you or towards you: stays with you', () => {
  for (const v of [1.1, -1.1]) { const g = pastPost((k, s) => { const x = (v > 0 ? 1 : 7.5) + v * s; return x > 0.5 && x < 6 ? blob(x, -0.6) : []; }); assert.ok(g && Math.hypot(g.x - 4.15, g.y - 0.35) < 0.3, v + ': follows ' + JSON.stringify(g)); }
});

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
