'use strict';
// The bench "real LiDAR" (tools/pi_dry_run.js --real-lidar, tools/bench_lidar.js): a hand held beside the LiDAR on the
// blocked-up desk is an obstacle that moves WITH the desk. Held on the side the desk is driving toward and closer than
// the brain's stop gap (10 cm), it must stop the desk, and the desk must drive on once it is gone.   node tests/pi/test_real_lidar_bench.js
const http = require('http');
const fs = require('fs'), os = require('os'), path = require('path');
const assert = require('node:assert/strict');
process.env.MAXDESK_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'maxdesk-rl-'));
let seed = 4242;
Math.random = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
let fakeMs = 0;
Object.defineProperty(globalThis, 'performance', { value: { now: () => fakeMs }, configurable: true, writable: true });
const { createRuntime } = require('../../robot/pi/runtime');
const { createPiIO, DEFAULT_MODULES } = require('../../robot/pi/pi_io');
const { createFakeSparkBus } = require('../../robot/pi/fake_spark_bus');
const { createFakeWorld } = require('./fake_world');

function stubBridge() {
  const pending = [];
  const server = http.createServer((req, res) => {
    const url = req.url.split('?')[0], send = (c, o) => { res.writeHead(c, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(o)); };
    if (url === '/v1/health') return send(200, { ok: true });
    if (url === '/v1/sim/poll') return send(200, { commands: pending.splice(0), epoch: 1 });
    req.on('data', () => {}); req.on('end', () => send(200, { ok: true }));
  });
  return new Promise(r => server.listen(0, '127.0.0.1', () => r({ url: `http://127.0.0.1:${server.address().port}`, queue: c => pending.push(c), close: () => new Promise(q => server.close(q)) })));
}

const { skinRays, edgeAt } = require('../../tools/bench_lidar');
function handRays(dist, th) {   // a hand ~12 cm wide, dist m from the LiDAR in desk direction th, as the LiDAR bus gives it
  const out = [], c = Math.cos(th), s = Math.sin(th);
  for (let w = -0.06; w <= 0.06 + 1e-9; w += 0.01) out.push([0, 0, dist * c - w * s, dist * s + w * c, 1]);
  return out;
}
// The room the bench LiDAR also sees, 3 m away all round (beyond the range: only "seen through" rays come of it).
const room = Array.from({ length: 360 }, (_, i) => [0, 0, 3 * Math.cos(i * Math.PI / 180), 3 * Math.sin(i * Math.PI / 180), 1]);
let blind = false;   // the LiDAR sends an empty scan
const benchScan = hand => blind ? [] : skinRays([...room, ...(hand ? handRays(hand.d, hand.th) : [])], 1.2);

(async () => {
  const dt = 1 / 60;
  const bridge = await stubBridge();
  const bus = createFakeSparkBus();
  const world = createFakeWorld({ bus, modules: DEFAULT_MODULES, seed: 3 });
  let hand = null, upSeq = 0;   // hand = { d, th } (m from the LiDAR, desk direction)
  const lidar = { read: () => world.lidar.read(), readUpper: () => ({ rays: benchScan(hand), ageMs: 30, seq: ++upSeq }) };
  const io = createPiIO({ bus, lidar, inputs: { estopEngaged: () => false, readCord: () => ({ plugged: false, interlock_on: true }) } });
  const rt = createRuntime({ io, bridgeUrl: bridge.url, token: 't', statePushMs: 1e12, pollMs: 1e12, nowMs: () => fakeMs, autoLoop: false,
    dataDir: fs.mkdtempSync(path.join(os.tmpdir(), 'maxdesk-rl-')) });
  await rt.start();
  let n6 = 0;
  const tick = async n => { for (let i = 0; i < n; i++) { world.step(dt); fakeMs += dt * 1000; if (++n6 % 6 === 0) await rt.pollNow(); await rt.tickOnce(dt); } };
  // travel along desk direction th (desk frame) over n ticks, and the most in any 1 s; also the direction it went
  let dir = 0;
  const forward = async (n, th = null) => {
    let fwd = 0, best = 0, sx = 0, sy = 0; const win = [];
    for (let i = 0; i < n; i++) {
      const a = world.pose; await tick(1); const b = world.pose;
      const wx = b.x - a.x, wy = b.y - a.y, c = Math.cos(a.heading), s = Math.sin(a.heading);
      const lx = wx * c + wy * s, ly = -wx * s + wy * c; sx += lx; sy += ly;
      const f = th === null ? Math.hypot(lx, ly) : lx * Math.cos(th) + ly * Math.sin(th);
      fwd += f; win.push(f); if (win.length > 60) win.shift(); best = Math.max(best, win.reduce((s, v) => s + v, 0));
    }
    dir = Math.atan2(sy, sx);
    return { fwd, best };
  };
  let ok = true;
  try {
    await tick(120);
    // Summon across the room; once it is driving, a hand appears 25 cm from the LiDAR on the side it is driving toward.
    bridge.queue({ type: 'summon', x: 14, y: 8.6, epoch: 1, id: 'a' }); await rt.pollNow();
    let t = 0, moving = null;
    for (; t < 20 * 60; t += 30) { moving = await forward(30); if (moving.fwd > 0.08) break; }   // 0.5 s with > 0.16 m/s forward
    const th = dir, deg = Math.round(th * 180 / Math.PI);
    console.log(`  driving after ${(t / 60).toFixed(1)} s, ${(moving.fwd * 200).toFixed(0)} cm/s, toward ${deg} deg (0 = the desk's front, + = left)`);
    assert.ok(moving.fwd > 0.08, 'it drives when nothing is in the way');
    // 25 cm: on the floor the gap would close and it would stop 10 cm short (the brain's STOP_GAP). On blocks the gap
    // never closes, so it keeps going: you move your hand in, as the desk would come closer.
    hand = { d: 0.25, th };
    const far = await forward(2 * 60, th);
    console.log(`  hand 25 cm out on that side (${(edgeAt(th) + 0.25).toFixed(2)} m from the desk's centre): still ${(far.fwd * 50).toFixed(0)} cm/s toward it (a gap it may still close)`);
    hand = { d: 0.08, th };
    const stopping = await forward(60, th), held = await forward(5 * 60, th);
    console.log(`  hand 8 cm out: ${(stopping.fwd * 100).toFixed(0)} cm toward it in the first 1 s, then ${(held.fwd * 100).toFixed(0)} cm in 5 s (most in any 1 s ${(held.best * 100).toFixed(0)} cm); status: ${rt.sim.getStatusText()}`);
    assert.ok(stopping.fwd < 0.08, 'with a hand inside the stop gap it stops at once (no more than 8 cm toward it)');
    assert.ok(held.best < 0.02, 'and does not creep toward it');
    hand = null;
    let free = null;
    for (t = 0; t < 15 * 60; t += 30) { free = await forward(30); if (free.fwd > 0.08) break; }
    console.log(`  hand gone: driving forward again after ${(t / 60).toFixed(1)} s; status: ${rt.sim.getStatusText()}`);
    assert.ok(free.fwd > 0.08, 'with the hand gone it drives on');
    console.log('PASS the real bench LiDAR stops the desk for a hand on the side it drives toward, and lets it go again');
  } catch (e) { ok = false; console.log('FAIL the real bench LiDAR: ' + e.message); }
  // Walls on the map (pi_dry_run.js turns this on): something held still for over a second is drawn on the room map,
  // where it really is, and the pretend room's LiDAR (which can't see it) doesn't erase it; the real LiDAR does, once it
  // has seen through the spot for over a second (2026-12-14).
  let ok2 = true;
  try {
    bridge.queue({ type: 'stop', epoch: 1, id: 's' }); await rt.pollNow();
    await tick(3 * 60);
    rt.sim.hwUpperToMap(true);
    const wallsAt = (wx, wy) => {   // '#' cells within 15 cm of world point (wx, wy)
      const m = rt.sim.getMap(), ax = wx, ay = -wy, c = m.cell_m || m.width_m / m.gw; let n = 0;
      for (let gy = Math.floor((ay - 0.15) / c); gy <= Math.floor((ay + 0.15) / c); gy++)
        for (let gx = Math.floor((ax - 0.15) / c); gx <= Math.floor((ax + 0.15) / c); gx++) if (m.rows[gy] && m.rows[gy][gx] === '#') n++;
      return n;
    };
    const p0 = world.pose, th = Math.PI / 2, d = edgeAt(th) + 0.3;   // a hand 30 cm out on the desk's left
    const hx = p0.x + d * Math.cos(p0.heading + th), hy = p0.y + d * Math.sin(p0.heading + th);
    const before = wallsAt(hx, hy);
    hand = { d: 0.3, th };
    await tick(Math.round(0.5 * 60));
    const early = wallsAt(hx, hy);
    await tick(2 * 60);
    const held = wallsAt(hx, hy);
    await tick(2.5 * 60);
    const longer = wallsAt(hx, hy);
    hand = null; blind = true;
    await tick(3 * 60);
    const blinded = wallsAt(hx, hy);
    blind = false;
    await tick(Math.round(0.5 * 60));
    const soon = wallsAt(hx, hy);
    await tick(Math.round(1.5 * 60));
    const after = wallsAt(hx, hy);
    console.log(`  wall cells where the hand is: ${before} before, ${early} after 0.5 s, ${held} after 2.5 s, ${longer} after 5 s;`);
    console.log(`  hand gone: ${blinded} after 3 s of empty scans, then seen through: ${soon} after 0.5 s, ${after} after 2 s`);
    assert.equal(before, 0, 'nothing there to start with');
    assert.equal(early, 0, 'not drawn before it has been there a second');
    assert.ok(held > 0, 'drawn on the map once it has been there over a second');
    assert.equal(longer, held, 'held still, it stays (no flicker)');
    assert.equal(blinded, held, 'an empty scan wipes nothing (the pretend LiDAR does not either)');
    assert.equal(soon, held, 'not wiped the moment it is gone');
    assert.equal(after, 0, 'wiped once the LiDAR has seen through the spot for over a second');
    console.log('PASS what the bench LiDAR sees for over a second goes on the map, in the right place, and goes once it is moved');
  } catch (e) { ok2 = false; console.log('FAIL bench LiDAR walls on the map: ' + e.message); }
  ok = ok && ok2;
  rt.stop(); await bridge.close();
  console.log(ok ? 'all passed' : 'something failed');
  process.exit(ok ? 0 : 1);
})();
