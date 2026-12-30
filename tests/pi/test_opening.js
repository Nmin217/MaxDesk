'use strict';
// robot/pi/opening.js: Follow through an opening between two walls.   node tests/pi/test_opening.js
const assert = require('node:assert/strict');
const { findOpening, createThrough } = require('../../robot/pi/opening'), sim = require('../../tools/two_lidar_sim');
let passed = 0, failed = 0;
function test(name, fn) { try { fn(); passed++; console.log('PASS ' + name); } catch (e) { failed++; console.log('FAIL ' + name + ': ' + e.message); } }
const wall = (x, y0, y1) => { const L = []; for (let y = y0; y <= y1 + 1e-9; y += 0.04) L.push({ x, y }); return L; };
const spin = (L, a) => L.map(p => ({ x: p.x * Math.cos(a) - p.y * Math.sin(a), y: p.x * Math.sin(a) + p.y * Math.cos(a) }));

test('finds the middle and the way through, also at an angle', () => {
  for (const a of [0, 0.3, -0.5]) {
    const o = findOpening(spin([...wall(1, -1.5, -0.2), ...wall(1, 0.9, 2)], a), spin([{ x: 3, y: 0.2 }], a)[0]); assert.ok(o, 'found at ' + a);
    const [m] = spin([{ x: 1, y: 0.35 }], a); assert.ok(Math.hypot(o.x - m.x, o.y - m.y) < 0.06 && Math.abs(o.h - a) < 0.05 && Math.abs(o.width - 1.1) < 0.06, JSON.stringify(o));
  }
});
test('not an opening: too narrow, too wide, something in it, only one wall, a wall right across, the person on this side', () => {
  const far = { x: 3, y: 0 }, R = wall(1, -1.6, -0.5), L = wall(1, 0.5, 1.6);
  assert.ok(findOpening([...R, ...L], far));
  assert.equal(findOpening([...wall(1, -1.6, -0.3), ...wall(1, 0.3, 1.6)], far), null);
  assert.equal(findOpening([...wall(1, -2, -1), ...wall(1, 1, 2)], far), null);
  assert.equal(findOpening([...R, ...L, { x: 1.2, y: 0.05 }], far), null);
  assert.equal(findOpening(R, far), null);
  assert.equal(findOpening(wall(1, -1.6, 1.6), far), null);
  assert.equal(findOpening([...R, ...L], { x: 0.8, y: 0 }), null);
});

test('two rows of legs are not walls', () => {
  const legs = [-1.6, -1.35, -1.1, -0.85, -0.6, 0.6, 0.85, 1.1, 1.35, 1.6].flatMap(y => [{ x: 1, y }, { x: 1.02, y: y + 0.02 }]);
  assert.equal(findOpening(legs, { x: 3, y: 0 }), null);
});
test('no headway: gives up after 3 s and leaves that opening alone', () => {   // 30 Dec, real robot: stood 33 s in front of one
  let t = 0; const th = createThrough({ now: () => t }), pts = [...wall(1, -1.6, -0.2), ...wall(1, 0.9, 2)], said = []; let on = 0;
  for (; t < 30; t += 0.05) { const o = th.step({ pts, person: { x: 3, y: 0.3 }, pose: { x: 0, y: 0, h: 0 }, want: 0.3 }); if (o) { on += 0.05; if (o.say) said.push(o.say); } }
  assert.ok(on > 2 && on < 4, 'held it for ' + on); assert.ok(said.some(s => s.includes("can't get to that opening")), said.join());
});

test('gates given: two solid walls anywhere else (a tote and a wall) are left alone', () => {
  const pts = [...wall(1, -1.6, -0.5), ...wall(1, 0.5, 1.6)], go = gates => { let t = 0, on = false; const th = createThrough({ now: () => t, gates }); for (; t < 2; t += 0.05) if (th.step({ pts, person: { x: 3, y: 0 }, pose: { x: 0, y: 0, h: 0 }, want: 0.3 })) on = true; return on; };
  assert.equal(go([{ x: 3, y: 3 }]), false); assert.equal(go([]), false); assert.equal(go(null), true);
});
test("a gate with a wall on one side and only a post and bits on the other: at a drawn gate only", () => {
  const pts = [...wall(1, 0.5, 1.6), { x: 1, y: -0.55 }, { x: 1.01, y: -0.57 }, { x: 0.98, y: -0.9 }, { x: 1, y: -0.92 }, { x: 1.02, y: -0.94 }];
  const go = gates => { let t = 0, on = false; const th = createThrough({ now: () => t, gates }); for (; t < 2; t += 0.05) if (th.step({ pts, person: { x: 3, y: 0 }, pose: { x: 0, y: 0, h: 0 }, want: 0.3 })) on = true; return on; };
  assert.equal(go(null), false); assert.equal(go([]), false); assert.equal(go([{ x: 1.1, y: 0.1 }]), true); assert.equal(go([{ x: 1.1, y: 1.2 }]), false);
});

const GATE = -3;   // the opening's middle; the wall stands at x = 4
const room = (w = 1.1) => ({ w: 9, h: 6, circs: [], rects: [{ x0: 4, x1: 4.06, y0: -6, y1: GATE - w / 2 }, { x0: 4, x1: 4.06, y0: GATE + w / 2, y1: 0 }] });
/** A person walks from in front of the robot through the opening and on. */
function lead(y0, { w = 1.1, heading = 0, seed = 1, end = -3 } = {}) {
  const r = sim.rig({ units: [sim.FIRST, sim.SECOND], room: room(w), start: { x: 1.6, y: y0, heading }, follow: true, seed });
  r.speed(0.6);
  const way = [[3.4, GATE], [4.5, GATE], [6.8, end]]; let p = { x: 3, y: y0 + 0.2 }, k = 0;
  r.run(45, () => {
    const P = r.world.pose, gap = Math.hypot(P.x - p.x, P.y - p.y), [x, y] = way[k], d = Math.hypot(x - p.x, y - p.y);
    if (d < 0.05) { if (k < way.length - 1) k++; } else if (gap < 2.6) { const s = Math.min(d, 0.6 * 0.02); p = { x: p.x + (x - p.x) / d * s, y: p.y + (y - p.y) / d * s }; }
    r.world.setPerson(p); return P.x < 4.9;
  });
  return { x: r.world.pose.x, hit: r.world.contacts, lined: r.lines.some(l => l.includes('lining up')), lines: r.lines };
}
test('led through a 1.1 m opening from the side, the middle, turned: gets through, touches nothing', () => {
  const bad = [];
  for (const [y, o] of [[-3, {}], [-2.6, {}], [-2.3, { seed: 2 }], [-3.7, { seed: 3 }], [-3.4, { heading: 0.4 }], [-2.5, { end: -1.5, seed: 4 }], [-3.5, { end: -4.6, seed: 5 }]]) {
    const q = lead(y, o); if (process.env.SHOW) console.log(y, JSON.stringify(o), q.x.toFixed(2), 'hit', q.hit, 'lined', q.lined, process.env.SHOW > 1 ? q.lines.slice(-14).join('\n  ') : '');
    if (q.x < 4.8 || q.hit) bad.push(`${y} ${JSON.stringify(o)}: x ${q.x.toFixed(2)}, hits ${q.hit}`);
  }
  assert.deepEqual(bad, []);
});
// 30 Dec, real robot: 38 cm before the rail, 34 cm off the middle, the person standing past the gate: it stayed there.
test('already at the wall and off to one side: slides to the middle and goes through', () => {
  for (const s of [1, -1]) {
    const r = sim.rig({ units: [sim.FIRST, sim.SECOND], room: room(), start: { x: 3.62, y: GATE + 0.34 * s, heading: 0 }, follow: true }); r.speed(0.6);
    let y = GATE - 0.5; r.run(30, t => { y = GATE - 0.5 + Math.min(0.9, 0.5 * t); r.world.setPerson({ x: 6.5, y }); return r.world.pose.x < 4.7; });
    assert.ok(r.world.pose.x > 4.6 && !r.world.contacts, `side ${s}: x ${r.world.pose.x}, hits ${r.world.contacts} ${r.lines.slice(-6).join(' / ')}`);
  }
});
// 30 Dec, real robot: lost the owner on the ridge of the gate's ramp and stood there.
test('half-way through, the person gone or standing close: finishes, then stops', () => {
  for (const near of [false, true]) {
    const r = sim.rig({ units: [sim.FIRST, sim.SECOND], room: room(), start: { x: 2.2, y: GATE + 0.2, heading: 0 }, follow: true }); r.speed(0.6);
    let gone = false; r.run(40, t => { const X = r.world.pose.x; if (X > 3.75) gone = true; r.world.setPerson(gone && !near ? null : { x: X < 2.6 ? 4.9 : Math.min(5.45, 4.9 + (X - 2.6)), y: GATE - 0.6 + Math.min(0.6, 0.5 * t) }); return X < 4.6; });
    const x = r.world.pose.x; assert.ok(gone && x > 4.55 && !r.world.contacts, `near ${near}: x ${x}, hits ${r.world.contacts} ${r.lines.slice(-6).join(' / ')}`);
    r.run(4); assert.ok(r.world.pose.x < 5.1 && !r.world.contacts, 'rolled on to ' + r.world.pose.x);
  }
});
test('an opening too narrow for it: stays out, touches nothing', () => { const q = lead(-2.8, { w: 0.6 }); assert.ok(q.x < 4 && !q.hit && !q.lined, `x ${q.x}, hits ${q.hit}`); });
console.log(`${passed} passed, ${failed} failed`); process.exit(failed ? 1 : 0);
