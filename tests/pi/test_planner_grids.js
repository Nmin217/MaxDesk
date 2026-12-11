'use strict';
// The planner's blocked / roomy grids (simulator core, 2026-12-11): the incremental dilator gives exactly the same
// grids as stamping every obstacle from scratch, over a run of changing maps. node tests/pi/test_planner_grids.js
const assert = require('node:assert/strict');
const fs = require('fs'), path = require('path');
require('../../robot/pi/runtime');   // installs the small browser stand-ins the core expects (document, localStorage...)
const code = fs.readFileSync(path.join(__dirname, '..', '..', 'bridge', 'sim_core.js'), 'utf8');
const core = new Function(code + `;return { buildBlocked, buildBlockedFull, buildRoomy, buildRoomyFull, GW, GH,
  KERN_STRICT, KERN_TIGHT, MG_STRICT, MG_TIGHT, roomOffs, rotOffs, ROOMY_R, ROT_R };`)();
let passed = 0, failed = 0;
function test(name, fn) { try { fn(); passed++; console.log('PASS ' + name); } catch (e) { failed++; console.log('FAIL ' + name + ': ' + e.message); } }

let seed = 7; const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
const N = core.GW * core.GH;
const same = (a, b, what) => { for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) throw new Error(`${what}: cell ${i} differs (${a[i]} vs ${b[i]})`); };

test('blocked grids (strict and tight margins, all 8 angles) match the from-scratch version over 60 changing maps', () => {
  const occ = new Uint8Array(N);
  for (let i = 0; i < N; i++) occ[i] = rnd() < 0.06 ? 1 : 0;
  for (let round = 0; round < 60; round++) {
    const flips = round % 15 === 14 ? N : 1 + Math.floor(rnd() * 40);   // now and then a whole new map
    for (let f = 0; f < flips; f++) { const i = Math.floor(rnd() * N); occ[i] = round % 15 === 14 ? (rnd() < 0.05 ? 1 : 0) : occ[i] ^ 1; }
    for (const [kern, mg, name] of [[core.KERN_STRICT, core.MG_STRICT, 'strict'], [core.KERN_TIGHT, core.MG_TIGHT, 'tight']]) {
      const a = core.buildBlocked(occ, kern, mg), b = core.buildBlockedFull(occ, kern, mg);
      a.forEach((g, k) => same(g, b[k], `round ${round} ${name} angle ${k}`));
    }
  }
});

test('room-to-move and room-to-turn grids match too', () => {
  const occ = new Uint8Array(N);
  for (let round = 0; round < 40; round++) {
    for (let f = 0; f < 30; f++) { const i = Math.floor(rnd() * N); occ[i] ^= 1; }
    same(core.buildRoomy(occ, core.roomOffs, core.ROOMY_R), core.buildRoomyFull(occ, core.roomOffs, core.ROOMY_R), `round ${round} roomy`);
    same(core.buildRoomy(occ, core.rotOffs, core.ROT_R), core.buildRoomyFull(occ, core.rotOffs, core.ROT_R), `round ${round} rotate`);
  }
});

test('an empty map, then everything cleared again, leaves nothing blocked inside the room', () => {
  const occ = new Uint8Array(N);
  occ.fill(1); core.buildBlocked(occ, core.KERN_TIGHT, core.MG_TIGHT);
  occ.fill(0);
  const a = core.buildBlocked(occ, core.KERN_TIGHT, core.MG_TIGHT), b = core.buildBlockedFull(occ, core.KERN_TIGHT, core.MG_TIGHT);
  a.forEach((g, k) => same(g, b[k], 'cleared angle ' + k));
});

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
