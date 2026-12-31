'use strict';
// Route planning on its own core (robot/pi/route_worker.js): the same routes, and never without one. node tests/pi/test_route_worker.js
const assert = require('assert');
const { createRouteWorker, pack, unpack } = require('../../robot/pi/route_worker'), { planRoute } = require('../../robot/pi/map_plan');
let passed = 0, failed = 0; const test = async (n, f) => { try { await f(); passed++; console.log('PASS ' + n); } catch (e) { failed++; console.log('FAIL ' + n + ': ' + e.message); } };
// a 12 x 8 m room, a wall across the middle with a gap, one corner never seen
const cell = 0.05, w = 240, h = 160, at = (i, j) => (i === 0 || j === 0 || i === w - 1 || j === h - 1 || (i === 120 && (j < 100 || j > 124)) ? '2' : i > 200 && j > 130 ? '0' : '1');
let cells = ''; for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) cells += at(i, j);
const im = { cell, x0: 0, y0: 0, w, h, cells }, slam = { image: () => im, known: (x, y) => { const i = Math.floor(x / cell), j = Math.floor(y / cell); return i >= 0 && j >= 0 && i < w && j < h && cells[j * w + i] !== '0'; } };
const trips = [[{ x: 1, y: 1 }, { x: 11, y: 1 }], [{ x: 2, y: 6 }, { x: 11.5, y: 7.5 }], [{ x: 1, y: 1 }, { x: 3, y: 2 }]], opts = { extra: [{ x: 6.5, y: 5 }], barriers: [[8, 0, 8, 3]] };
const ask = (l, ...a) => new Promise(ok => l(slam, ...a, ok));
(async () => {
  await test('the map sent over reads the same', () => { const u = unpack(pack(slam)); assert.equal(u.image().cells, cells); for (let k = 0; k < 2000; k++) { const x = k * 0.37 % 13 - 0.5, y = k * 0.23 % 9 - 0.5; assert.equal(u.known(x, y), slam.known(x, y)); } });
  await test('the same routes as planning here, answers matched to questions', async () => {
    const l = createRouteWorker(), r = await Promise.all(trips.map(q => ask(l, ...q, opts))); l.close();
    trips.forEach((q, k) => { assert.deepStrictEqual(r[k], planRoute(slam, ...q, opts)); assert.ok(r[k].ok); });
  });
  await test('the thread dies or never answers: planned here instead, once, and said', async () => {
    const fs = require('fs'), f = require('path').join(require('os').tmpdir(), `maxdesk-route-${process.pid}.js`);
    for (const src of ['process.exit(3)', "require('worker_threads').parentPort.on('message', () => {})"]) {
      fs.writeFileSync(f, src); const said = [], l = createRouteWorker({ file: f, patienceMs: 300, log: m => said.push(m) }); const keep = setInterval(() => {}, 50);
      let n = 0; const r = await new Promise(ok => l(slam, ...trips[0], opts, a => { n++; ok(a); })); assert.ok(r.ok); assert.ok((await ask(l, ...trips[1], opts)).ok); assert.equal(n, 1); assert.equal(said.length, 1, said.join()); clearInterval(keep); l.close();
    }
    fs.unlinkSync(f);
  });
  console.log(`\n${passed} passed, ${failed} failed`); process.exit(failed ? 1 : 0);
})();
