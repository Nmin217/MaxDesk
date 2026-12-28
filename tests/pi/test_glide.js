'use strict';
// The desk drives like a swerve: slides straight to where it goes and turns on the way, no staircase, no stop to turn.   node tests/pi/test_glide.js
const assert = require('node:assert/strict'), fs = require('fs'), os = require('os'), path = require('path'), http = require('http');
let ms = 0; Object.defineProperty(globalThis, 'performance', { value: { now: () => ms }, configurable: true, writable: true });
let rs = 7; Math.random = () => { rs = (rs * 16807) % 2147483647; return rs / 2147483647; };
const { createRuntime } = require('../../robot/pi/runtime'), { createPiIO, DEFAULT_MODULES } = require('../../robot/pi/pi_io'), { createFakeSparkBus } = require('../../robot/pi/fake_spark_bus'), { createFakeWorld } = require('./fake_world');
const { DESK_CAMERA } = require('../../robot/pi/low_sight');
const D = 57.3, wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
(async () => {
  const pend = [], srv = http.createServer((q, r) => { q.resume(); q.on('end', () => { r.writeHead(200); r.end(JSON.stringify(q.url.includes('poll') ? { commands: pend.splice(0) } : { ok: true })); }); });
  await new Promise(r => srv.listen(0, '127.0.0.1', r));
  async function trip(start, to, { rects = [], low = [], camera = null } = {}) {
    ms = 0; rs = 7; const bus = createFakeSparkBus({ logLimit: 100 }), w = createFakeWorld({ bus, modules: DEFAULT_MODULES, room: { w: 16, h: 10, rects, circs: [], low }, start, maxRange: 10, camera, seed: 3 });
    const io = createPiIO({ bus, modules: DEFAULT_MODULES, lidar: w.lidar, camera: w.camera, inputs: { estopEngaged: () => false, readCord: () => ({ plugged: false, interlock_on: false }), readBumpers: () => null } });
    const rt = createRuntime({ io, bridgeUrl: 'http://127.0.0.1:' + srv.address().port, token: 't', statePushMs: 1e12, pollMs: 1e12, nowMs: () => ms, autoLoop: false, dataDir: fs.mkdtempSync(path.join(os.tmpdir(), 'maxdesk-glide-')), blackBox: false, bay: null });
    await rt.start(); const T0 = rt.sim.getState().T; T0.x = start.x / 0.02; T0.y = -start.y / 0.02; T0.th = Math.PI / 2 - start.heading;   // it knows where it starts
    let n = 0; const P = [], step = async () => { w.step(1 / 60); ms += 1000 / 60; if (++n % 6 === 0) await rt.pollNow(); await rt.tickOnce(1 / 60); };
    for (let i = 0; i < 60; i++) await step(); pend.push({ type: 'summon', x: to.x, y: -to.y, epoch: 1, id: n }); let on = 0;
    for (let i = 0; i < 60 * 45; i++) { await step(); const S = rt.sim.getState(); if (i % 6 === 0) P.push({ ...w.pose }); if (S.active) on = 1; else if (on && S.parkTh === null) break; }
    const e = rt.sim.getExtras().trips[0]; rt.stop();
    let stop = 0, both = 0, bend = 0, last = null, moving = false, len = 0;
    for (let i = 2; i < P.length; i++) { const a = P[i - 2], b = P[i], dx = b.x - a.x, dy = b.y - a.y, v = Math.hypot(dx, dy) / 0.2, t = Math.abs(wrap(b.heading - a.heading)) / 0.2; len += v * 0.1;
      if (v > 0.12) { moving = true; if (t > 0.08) both += 0.1; const d = Math.atan2(dy, dx); if (last !== null) bend += Math.abs(wrap(d - last)); last = d; } else if (moving && v < 0.06 && Math.hypot(b.x - P[P.length - 1].x, b.y - P[P.length - 1].y) > 0.5) stop += 0.1; }
    return { end: e && e.outcome, stop, both, bend: bend * D, len, contacts: w.contacts, hits: w.low.hits };
  }
  let ok = 0, bad = 0; const test = async (n, f) => { try { await f(); ok++; console.log('PASS ' + n); } catch (e) { bad++; console.log('FAIL ' + n + ': ' + e.message); } };
  await test('open floor, any direction, any start angle: no stop on the way, nearly straight, turning while driving', async () => {
    let both = 0; for (const [x, y, h] of [[13, -7.5, 0], [12, -3, 1], [13, -8.5, 2.2], [11, -2, -1.2]]) { const r = await trip({ x: 2.5, y: -4.5, heading: h }, { x, y }); const m = JSON.stringify(r); assert.equal(r.end, 'arrived', m); assert.equal(r.contacts, 0); assert.ok(r.stop < 0.25, 'stopped on the way: ' + m); assert.ok(r.bend < 130, 'zigzag: ' + m); both += r.both; }
    assert.ok(both > 5, 'hardly turned while driving: ' + both.toFixed(1) + ' s');
  });
  await test('round a wall: smooth, no contact', async () => { const r = await trip({ x: 2.5, y: -5, heading: 0.5 }, { x: 13, y: -5 }, { rects: [{ x0: 7, x1: 7.4, y0: -7.5, y1: -2 }] }), m = JSON.stringify(r); assert.equal(r.end, 'arrived', m); assert.equal(r.contacts, 0); assert.ok(r.stop < 0.5, m); assert.ok(r.bend < 300, m); });
  await test('with the camera: looks where it goes in time, goes round a weight', async () => { for (const h of [0, 1.6, 3.1, -1.6]) { const r = await trip({ x: 2.5, y: -5, heading: h }, { x: 13, y: -5 }, { camera: DESK_CAMERA, low: [{ x0: 7.8, x1: 8.2, y0: -5.2, y1: -4.8, z1: 0.05 }] }), m = JSON.stringify(r); assert.equal(r.end, 'arrived', m); assert.equal(r.hits, 0, 'ran into it from ' + h + ': ' + m); } });
  // 28 Dec: by hand (the app's Manual drive): stick + rotate together
  async function hand(cmd, secs, rects = [], start = { x: 3, y: -5, heading: 0 }) {
    ms = 0; rs = 7; const bus = createFakeSparkBus({ logLimit: 100 }), w = createFakeWorld({ bus, modules: DEFAULT_MODULES, room: { w: 16, h: 10, rects, circs: [], low: [] }, start, maxRange: 10, seed: 3 });
    const io = createPiIO({ bus, modules: DEFAULT_MODULES, lidar: w.lidar, inputs: { estopEngaged: () => false, readCord: () => ({ plugged: false, interlock_on: false }), readBumpers: () => null } });
    const rt = createRuntime({ io, bridgeUrl: 'http://127.0.0.1:' + srv.address().port, token: 't', statePushMs: 1e12, pollMs: 1e12, nowMs: () => ms, autoLoop: false, dataDir: fs.mkdtempSync(path.join(os.tmpdir(), 'maxdesk-hand-')) });
    await rt.start(); const T0 = rt.sim.getState().T; T0.x = start.x / 0.02; T0.y = -start.y / 0.02; T0.th = Math.PI / 2 - start.heading;
    let n = 0, off = 0, turn = 0, h = start.heading; const step = async () => { w.step(1 / 60); ms += 1000 / 60; if (++n % 6 === 0) { if (n > 60) pend.push({ type: 'drive', x: 0, y: 1, turn: 0, speed: 0.5, ...cmd, epoch: 1, id: n }); await rt.pollNow(); } await rt.tickOnce(1 / 60);
      const p = w.pose; off = Math.max(off, Math.abs(p.y - start.y)); turn += wrap(p.heading - h); h = p.heading; };
    for (let i = 0; i < 60 * secs; i++) await step(); rt.stop(); pend.length = 0;
    return { along: w.pose.x - start.x, off, turn, contacts: w.contacts };
  }
  await test('by hand: forward + rotate = straight across the room while turning', async () => { const r = await hand({ turn: 0.6 }, 9), m = JSON.stringify(r); assert.ok(Math.abs(r.turn) > 3, m); assert.ok(r.along > 2 && r.off < 0.3, m); });
  await test("by hand with 'steer like a car': curves", async () => { const r = await hand({ turn: 0.6, car: true }, 9); assert.ok(r.off > 0.8, JSON.stringify(r)); });
  await test('by hand: forward + rotate at a wall: no contact', async () => { const r = await hand({ turn: 0.6 }, 9, [{ x0: 5, x1: 5.2, y0: -10, y1: 0 }]); assert.equal(r.contacts, 0, JSON.stringify(r)); });
  console.log(`\n${ok} passed, ${bad} failed`); process.exit(bad ? 1 : 0);
})();
