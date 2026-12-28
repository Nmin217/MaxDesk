'use strict';
// Things the LiDAR can't see (gym weights, a base plate): the real desk app must notice it is pushing against something, back off,
// remember the spot, go round it, and give up politely when it can't.   node tests/pi/test_unseen.js [name filter]
const assert = require('node:assert/strict');
const fs = require('fs'), os = require('os'), path = require('path'), http = require('http');
const { createFakeWorld } = require('./fake_world');
const { createRuntime } = require('../../robot/pi/runtime'), { createPiIO, DEFAULT_MODULES } = require('../../robot/pi/pi_io');
const { createFakeSparkBus } = require('../../robot/pi/fake_spark_bus');
let failed = 0; const only = process.argv[2];
const test = async (n, fn) => { if (only && !n.includes(only)) return; try { await fn(); console.log('PASS ' + n); } catch (e) { failed++; console.log('FAIL ' + n + ': ' + e.message); } };

(async () => {
  const pend = [], srv = http.createServer((q, r) => { const o = q.url.startsWith('/v1/sim/poll') ? { commands: pend.splice(0), epoch: 1 } : { ok: true }; q.resume(); q.on('end', () => { r.writeHead(200, { 'Content-Type': 'application/json' }); r.end(JSON.stringify(o)); }); });
  await new Promise(r => srv.listen(0, '127.0.0.1', r));
  // The simulator's own test room; the desk starts at its usual spot (1.7, -1.9) unless told otherwise.
  async function rig(low, lowGrip, more = {}) {
    let ms = 0; const bus = createFakeSparkBus({ logLimit: 100 }), w = createFakeWorld({ bus, modules: DEFAULT_MODULES, lowGrip, ...more, room: { w: 16, h: 10, rects: [], circs: [], ...more.room, low } });
    const io = createPiIO({ bus, modules: DEFAULT_MODULES, lidar: w.lidar, inputs: { estopEngaged: () => false, readCord: () => ({ plugged: false, interlock_on: false }), readBumpers: () => null } });
    const rt = createRuntime({ io, bridgeUrl: 'http://127.0.0.1:' + srv.address().port, token: 't', statePushMs: 1e12, pollMs: 1e12, nowMs: () => ms, autoLoop: false, dataDir: fs.mkdtempSync(path.join(os.tmpdir(), 'maxdesk-low-')), blackBox: false });
    const said = new Set(); let n = 0;
    const run = async (s, until = () => false) => { for (let t = 0; t < s; t += 1 / 60) { w.step(1 / 60); ms += 1000 / 60; if (++n % 6 === 0) await rt.pollNow(); await rt.tickOnce(1 / 60); said.add(rt.sim.getStatusText()); if (until()) return t; } return s; };
    await rt.start(); await run(2);
    const summon = async (x, y, s = 90) => { pend.push({ type: 'summon', x, y: -y, epoch: 1, id: Math.random() }); await run(1); const t = await run(s, () => { const q = rt.sim.getState(); return !q.active && q.parkTh === null; }); const tr = rt.sim.getExtras().trips[0]; return { t, end: tr ? tr.outcome : 'none' }; };
    const err = () => { const T = rt.sim.getState().T; return Math.hypot(T.x * 0.02 - w.pose.x, -T.y * 0.02 - w.pose.y); };
    return { rt, w, run, summon, err, said };
  }
  const weight = (x, y, r = 0.22) => ({ x0: x - r, x1: x + r, y0: y - r, y1: y + r });
  const show = (r, q) => `${q.end} after ${q.t.toFixed(0)} s, hits ${r.w.low.hits}, pushing ${r.w.low.seconds.toFixed(1)} s, at ${r.w.pose.x.toFixed(1)},${r.w.pose.y.toFixed(1)}, off by ${(r.err() * 100).toFixed(0)} cm`;

  for (const grip of ['slip', 'stall']) for (const y of [-2, -2.6])
    await test(`trip: goes round one weight (${grip}, y ${y})`, async () => {
      const r = await rig([weight(6, y)], grip), q = await r.summon(11, -4.4);
      console.log('  ' + show(r, q)); assert.equal(q.end, 'arrived'); assert.ok(r.w.low.hits >= 1 && r.w.low.hits <= 3, 'hits'); assert.ok(r.w.low.seconds < 1.6 * r.w.low.hits, 'kept pushing'); assert.equal(r.w.contacts, 0);
      assert.ok(r.err() < 0.25, 'lost its place'); assert.ok(Math.hypot(r.w.pose.x - 11, r.w.pose.y + 4.4) < 2.2, 'not there');
      assert.ok(r.rt.sim.getExtras().unseen.length > 3, 'not remembered'); const h = r.w.low.hits, b = await r.summon(1.7, -1.9); console.log('  back: ' + show(r, b)); assert.equal(b.end, 'arrived'); assert.ok(r.w.low.hits - h <= 1, 'ran into it again');
    });
  await test('moved it away: "forget it" from the app clears the spot', async () => {
    const r = await rig([weight(6, -2)], 'stall'); await r.summon(11, -4.4); assert.ok(r.rt.sim.getExtras().unseen.length); pend.push({ type: 'unseen_clear', epoch: 1, id: 5 }); await r.run(0.5); assert.equal(r.rt.sim.getExtras().unseen, undefined);
  });
  await test('no way round: gives up after a few tries and says so, without pushing on', async () => {
    const r = await rig([{ x0: 6, x1: 6.3, y0: -10, y1: 0 }], 'slip'), q = await r.summon(11, -4.4);
    console.log('  ' + show(r, q)); assert.ok(['unseen', 'blocked'].includes(q.end)); assert.ok(r.w.low.hits <= 5 && r.w.low.seconds < 7); await r.run(3); assert.equal(r.rt.sim.getState().active, false);
    assert.match(r.rt.sim.getStatusText(), /can't see|boxed in/);
  });
  await test('held in front and behind: says it is stuck instead of shoving back and forth', async () => {
    const r = await rig([{ x0: 4.0, x1: 4.2, y0: -10, y1: 0 }], 'slip'); const put = r.w.low; await r.run(0.1);
    pend.push({ type: 'summon', x: 11, y: 4.4, epoch: 1, id: 1 }); let added = false;
    await r.run(40, () => { if (!added && r.w.low.hits) { added = true; const p = r.w.pose, e = Math.abs(Math.cos(p.heading)) * 0.381 + Math.abs(Math.sin(p.heading)) * 0.61; r.w.addLow({ x0: p.x - e - 0.35, x1: p.x - e - 0.05, y0: -10, y1: 0 }); } return added && !r.rt.sim.getState().active; });
    assert.equal(r.rt.sim.getState().active, false); assert.match(r.rt.sim.getStatusText(), /stuck on something/); assert.ok(r.w.low.seconds < 6, 'pushed ' + r.w.low.seconds.toFixed(1));
  });
  await test('driving by hand: says so, does not take over, and driving away works', async () => {
    const r = await rig([{ x0: 0, x1: 4, y0: -4.2, y1: -4 }], 'slip');
    const drive = async (y, s) => { for (let k = 0; k < s * 10; k++) { r.rt.sim.setManualDrive({ enabled: true, x: 0, y, turn: 0, speed: 0.6, lastCommandAt: Date.now() }); await r.run(0.1); } };
    const y0 = r.w.pose.y, up = r.w.pose.heading; await drive(1, 1); const way = Math.sign(r.w.pose.y - y0) < 0 ? 1 : -1; await drive(way, 8);
    assert.ok(r.w.low.hits >= 1, 'never reached it: ' + r.w.pose.y); assert.ok([...r.said].some(t => /can't see is in the way/.test(t)), 'said nothing'); const y1 = r.w.pose.y; await drive(-way, 2); assert.ok(r.w.pose.y > y1 + 0.4, 'could not drive away');
  });
  await test('ramp it cannot climb: one more try, then says so; the gate is not remembered as shut', async () => {
    const r = await rig([{ x0: 6.3, x1: 6.5, y0: -10, y1: 0 }], 'slip'); r.rt.sim.hwBarriers([[6.4, 0, 6.4, 1.4, 1], [6.4, 2.6, 6.4, 10, 1]]); r.rt.sim.hwRamps([[5.9, 1.4, 6.9, 2.6, 'x']]);
    const q = await r.summon(11, -4.4); console.log('  ' + show(r, q)); assert.equal(q.end, 'unseen'); assert.match(r.rt.sim.getStatusText(), /over the ramp/); assert.equal(r.rt.sim.getExtras().unseen, undefined); assert.ok(r.w.low.hits <= 3);
  });
  await test('no false alarms: 14 ordinary trips in the furnished room, a person walking in front, slippery wheels', async () => {
    const F = require('./fake_world').ROOM;
    for (const slip of [{ scale: 0.02, yawPerM: 0.01 }, { scale: -0.12, yawPerM: 0.03 }]) {
      const r = await rig([], 'slip', { room: { rects: F.rects, circs: F.circs }, slip }); let bad = 0; const f = r.rt.sim.hwUnseen; r.rt.sim.hwUnseen = a => { bad++; return f(a); };
      const pts = [[14, -2], [13, -8.5], [2, -8.5], [2, -2], [8.5, -8.5], [14, -5], [2, -5]]; let n = 0, t = 0;
      const s0 = r.w.step; r.w.step = d => { t += d; const p = r.w.pose, T = r.rt.sim.getState().T; if (Math.floor(t * 10) !== Math.floor((t - d) * 10)) r.w.setStrangers([{ x: p.x + 1.6 * Math.cos(t / 9), y: p.y + 1.6 * Math.sin(t / 9) }].filter(q => q.x > 0.4 && q.x < 15.6 && q.y < -0.4 && q.y > -9.6 && t % 20 > 12)); s0.call(r.w, d); };
      for (const p of pts) { const q = await r.summon(...p, 60); if (q.end === 'arrived') n++; }
      console.log(`  slip ${slip.scale}: ${n} of 7 arrived, false alarms ${bad}`); assert.equal(bad, 0); assert.ok(n >= 5);
    }
  });

  const { createStuckWatch } = require('../../robot/pi/stuck_watch');
  await test('the check itself: 300 random rooms, uneven LiDAR angles, 2 cm noise: catches slipping, never a desk that moves', () => {
    let seed = 7; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }; let caught = 0, wrong = 0, corridor = 0;
    const scan = (R, x, y, th, walker) => { const out = []; const off = rnd() * 0.02; for (let k = 0; k < 420; k++) { const a = k / 420 * 2 * Math.PI + off, dx = Math.cos(a + th), dy = Math.sin(a + th); let d = 12;
      for (const b of R) { const t = [(b[0] - x) / dx, (b[1] - x) / dx, (b[2] - y) / dy, (b[3] - y) / dy], lo = Math.max(Math.min(t[0], t[1]), Math.min(t[2], t[3])), hi = Math.min(Math.max(t[0], t[1]), Math.max(t[2], t[3])); if (lo <= hi && hi > 0) d = Math.min(d, lo > 0 ? lo : hi); }
      if (walker) { const fx = x - walker[0], fy = y - walker[1], b = fx * dx + fy * dy, q = b * b - fx * fx - fy * fy + 0.04; if (q >= 0 && -b - Math.sqrt(q) > 0) d = Math.min(d, -b - Math.sqrt(q)); }
      if (d < 11.9) { d += (rnd() - 0.5) * 0.04; out.push([d * Math.cos(a), d * Math.sin(a)]); } } return out; };
    for (let k = 0; k < 300; k++) for (const slipping of [true, false]) {
      const w = 5 + rnd() * 6, h = 4 + rnd() * 5, R = [[0, w, 0, h]]; for (let i = 0; i < 4; i++) { const x = rnd() * w, y = rnd() * h; if (Math.hypot(x - w / 2, y - h / 2) > 1.3) R.push([x, x + 0.4 + rnd(), y, y + 0.4 + rnd()]); }
      const go = rnd() * 6.28, th = rnd() * 6.28, v = 0.2 + rnd() * 0.5, sw = createStuckWatch(); let hit = false;
      for (let i = 0; i <= 16; i++) { const t = i / 10, m = slipping ? 0 : v * t * (0.9 + 0.2 * (k % 2)), x = w / 2 + m * Math.cos(go), y = h / 2 + m * Math.sin(go);   // 10 % wheel slip either way
        for (let j = 0; j < 6; j++) sw.command(t - 0.1 + j / 60, v * Math.cos(go), v * Math.sin(go), 0);
        if (sw.scan(t, scan(R, x, y, th, k % 3 ? null : [x + 1.2 * Math.cos(go), y + 1.2 * Math.sin(go)]), { x: v * t * Math.cos(go), y: v * t * Math.sin(go), theta: th - Math.PI / 2 })) hit = true; }
      if (hit) slipping ? caught++ : wrong++;
    }
    console.log(`  caught ${caught} of 300, false alarms ${wrong} of 300`); assert.equal(wrong, 0); assert.ok(caught > 270);
    const sw = createStuckWatch(), R = [[-30, 30, -1.5, 1.5]]; for (let i = 0; i <= 20; i++) { sw.command(i / 10, 0.4, 0, 0); if (sw.scan(i / 10, scan(R, 0.04 * i, 0, 0), { x: 0.04 * i, y: 0, theta: -Math.PI / 2 })) corridor++; } assert.equal(corridor, 0, 'false alarm in a bare corridor');
  });
  srv.close(); process.exit(failed ? 1 : 0);
})();
