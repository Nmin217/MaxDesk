'use strict';
// robot/pi/bay_watch.js: person vs chair in the open bay, from LiDAR hits.   node tests/pi/test_bay_watch.js
const assert = require('node:assert/strict');
const { createBayWatch, checkBayOptions, PERSON_CLEAR_MS } = require('../../robot/pi/bay_watch');

let passed = 0, failed = 0;
function test(name, fn) { try { fn(); passed++; console.log('PASS ' + name); } catch (e) { failed++; console.log('FAIL ' + name + ': ' + e.message); } }

// Hit points on the half of a circle facing the desk centre (what a LiDAR inside the frame sees), as rays.
function circle(cx, cy, r) {
  const face = Math.atan2(-cy, -cx), out = [];
  for (let a = -Math.PI / 2; a <= Math.PI / 2 + 1e-9; a += Math.PI / 12) out.push([0, 0, cx + r * Math.cos(face + a), cy + r * Math.sin(face + a), 1]);
  return out;
}
// Bay (defaults): x from -0.39 (open edge) to +0.10, |y| <= 0.50. Chair pushed in sits around x = -0.2.
const column = () => circle(-0.20, 0.00, 0.03);           // office chair gas column, 6 cm
const legL = () => circle(-0.30, 0.12, 0.055);            // lower legs, ~11 cm
const legR = () => circle(-0.30, -0.12, 0.055);

test('empty bay is clear, and a wall far away changes nothing', () => {
  const w = createBayWatch();
  assert.equal(w.step([[0, 0, -2.5, 0, 1], [0, 0, 0, 3, 1]], 0).state, 'clear');
});

test('an empty office chair pushed in (just the gas column) is a chair', () => {
  assert.equal(createBayWatch().step(column(), 0).state, 'chair');
});

test('someone sitting (chair column + two legs) is a person', () => {
  assert.equal(createBayWatch().step([...column(), ...legL(), ...legR()], 0).state, 'person');
});

test('someone standing at the desk (two legs, no chair) is a person', () => {
  assert.equal(createBayWatch().step([...legL(), ...legR()], 0).state, 'person');
});

test('a single leg is a person (when unsure, assume a person)', () => {
  assert.equal(createBayWatch().step(legL(), 0).state, 'person');
});

test('a four-legged chair (thin legs) is a chair', () => {
  const thin = [[-0.32, 0.18], [-0.32, -0.18], [-0.05, 0.18], [-0.05, -0.18]].flatMap(([x, y]) => circle(x, y, 0.012));
  assert.equal(createBayWatch().step(thin, 0).state, 'chair');
});

test('a person stays "person" for 2 s after the legs leave the scan, then clears', () => {
  const w = createBayWatch();
  w.step([...legL(), ...legR()], 0);
  assert.equal(w.step([], 1000).state, 'person');
  assert.equal(w.step([], PERSON_CLEAR_MS - 1).state, 'person');
  assert.equal(w.step([], PERSON_CLEAR_MS + 1).state, 'clear');
});

test('the desk legs and frame beside the bay are ignored', () => {
  const deskLegs = [...circle(-0.02, 0.546, 0.03), ...circle(-0.02, -0.546, 0.03)];
  assert.equal(createBayWatch().step(deskLegs, 0).state, 'clear');
});

test('room to back away: blocked when something is just past the desk\'s forward edge', () => {
  const w = createBayWatch();
  assert.equal(w.step(column(), 0).rearClear, true);
  assert.equal(w.step([...column(), [0, 0, 0.55, 0.1, 1]], 100).rearClear, false);
  assert.equal(w.step([...column(), [0, 0, 1.5, 0.1, 1]], 200).rearClear, true);   // far away is fine
});

test('misses (no hit) and junk rays are ignored', () => {
  assert.equal(createBayWatch().step([[0, 0, -0.2, 0, 0], null, [0, 0, NaN, 0, 1]], 0).state, 'clear');
});


// ---- Realistic RPLIDAR C1 scans: the two low units at their corners, 500 points a turn, each distance off by up to
// +-3 cm (uniform, the C1's worst case), only the near face of each object seen. Fixed seed: the same every run.
const LOW_UNITS = [[-0.287, 0.565], [0.287, -0.565]];
function c1Scan(circles, noiseM, rnd) {
  const rays = [];
  for (const [ux, uy] of LOW_UNITS) for (let i = 0; i < 500; i++) {
    const a = i / 500 * 2 * Math.PI, c = Math.cos(a), sn = Math.sin(a);
    let best = Infinity;
    for (const [cx, cy, r] of circles) {
      const dx = cx - ux, dy = cy - uy, b = dx * c + dy * sn, d = b * b - (dx * dx + dy * dy - r * r);
      if (d >= 0) { const t = b - Math.sqrt(d); if (t > 0.05 && t < best) best = t; }
    }
    if (best < 12) { const t = best + (rnd() * 2 - 1) * noiseM; rays.push([ux, uy, ux + c * t, uy + sn * t, 1]); }
  }
  return rays;
}
function seeded(seed) { return () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }; }
function verdicts(circles, n, opts) {
  const rnd = seeded(7), count = { clear: 0, chair: 0, person: 0 };
  for (let k = 0; k < n; k++) count[createBayWatch({ deskHalfFwd: 0.381, deskHalfLeft: 0.61, ...opts }).step(c1Scan(circles, 0.03, rnd), 0).state]++;
  return count;
}
const COL5 = [-0.20, 0, 0.025], COL6 = [-0.20, 0, 0.03], COVERED = [-0.20, 0, 0.045];
const SHIN_L = [-0.30, 0.12, 0.04], SHIN_R = [-0.30, -0.12, 0.04], SHIN7 = [-0.30, 0.12, 0.035];

test('C1 noise: an empty chair (5 or 6 cm gas column) is a chair on every scan', () => {
  assert.deepEqual(verdicts([COL5], 100), { clear: 0, chair: 100, person: 0 });
  assert.deepEqual(verdicts([COL6], 100), { clear: 0, chair: 100, person: 0 });
});

test('C1 noise: two lower legs, with or without the chair, are a person on every scan', () => {
  assert.equal(verdicts([SHIN_L, SHIN_R], 100).person, 100);
  assert.equal(verdicts([COL6, SHIN_L, SHIN_R], 100).person, 100);
});

test('C1 noise: one 8 cm leg alone is a person on every scan', () => {
  assert.equal(verdicts([SHIN_L], 100).person, 100);
});

test('C1 noise: one slim 7 cm shin alone: mostly person, and held as person across 10 scans (1 s)', () => {
  assert.ok(verdicts([SHIN7], 100).person >= 90);
  const w = createBayWatch({ deskHalfFwd: 0.381, deskHalfLeft: 0.61 }), rnd = seeded(11);
  const states = [];
  for (let k = 0; k < 10; k++) states.push(w.step(c1Scan([SHIN7], 0.03, rnd), k * 100).state);
  assert.ok(states.slice(states.indexOf('person')).every(v => v === 'person'), 'once seen, held: ' + states.join(','));
  assert.equal(states[9], 'person');
});

test('a covered gas column (9 cm) reads as a person unless "columnMax" says your chair is that wide', () => {
  assert.equal(verdicts([COVERED], 50).person, 50);
  assert.equal(verdicts([COVERED], 50, { columnMax: 0.10 }).chair, 50);
});

test('desk.json "bay" settings are checked', () => {
  assert.deepEqual(checkBayOptions(undefined), {});
  assert.deepEqual(checkBayOptions({ columnMax: 0.07 }), { columnMax: 0.07 });
  assert.match(checkBayOptions({ columnMax: 0.5 }).message, /columnMax.*0\.03 to 0\.12/);
  assert.match(checkBayOptions({ colmnMax: 0.07 }).message, /unknown setting "colmnMax"/);
  assert.match(checkBayOptions([1]).message, /must be an object/);
  assert.match(checkBayOptions({ bayDepth: '0.4' }).message, /bayDepth/);
});

console.log(`\n${passed} passed, ${failed} failed`);
process.exitCode = failed ? 1 : 0;
