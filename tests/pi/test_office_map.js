'use strict';
// The recorded office map in the real desk app: tidy-up, "where am I?", summon across it, moved furniture, carried away,
// and the worker that keeps the wheel loop free.   node tests/pi/test_office_map.js
const assert = require('node:assert/strict');
const fs = require('fs'), os = require('os'), path = require('path'), http = require('http');
let seed = 4321; Math.random = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
const M = require('../../robot/pi/office_map'), { createSlam } = require('../../robot/pi/slam');
const { createOfficeLink, carryRoom } = require('../../robot/pi/office_link');
const { createFakeWorld, roomFromMap } = require('./fake_world');
const { createRuntime } = require('../../robot/pi/runtime'), { createPiIO, DEFAULT_MODULES } = require('../../robot/pi/pi_io');
const { createFakeSparkBus } = require('../../robot/pi/fake_spark_bus');
let failed = 0;
const test = async (n, fn) => { try { await fn(); console.log('PASS ' + n); } catch (e) { failed++; console.log('FAIL ' + n + ': ' + e.message); } };

// A made-up office, 20 x 12 m: outer walls, a cross wall with a 2 m doorway, desks, a pillar, chair legs.
const CELL = 0.05, W = 400, H = 240;
function office(extra = []) {
  const g = new Uint8Array(W * H).fill(1), box = (x, y, w, h, v = 2) => { for (let j = Math.round(y / CELL); j < Math.round((y + h) / CELL); j++) for (let i = Math.round(x / CELL); i < Math.round((x + w) / CELL); i++) if (i >= 0 && j >= 0 && i < W && j < H) g[j * W + i] = v; };
  box(0, 0, 20, 0.1); box(0, 11.9, 20, 0.1); box(0, 0, 0.1, 12); box(19.9, 0, 0.1, 12);
  box(8, 0, 0.1, 7); box(8, 9, 0.1, 3); box(2, 2, 1.6, 0.8); box(4.5, 8.5, 0.8, 1.6); box(12, 3, 2.4, 1.2); box(16, 8, 0.5, 0.5); box(11, 9.5, 1.8, 0.7);
  box(0, 4.5, 1.2, 1.8); box(0, 9.8, 2.4, 2.2); box(6.4, 0, 1.6, 1.1); box(17.5, 0, 2.5, 2.2); box(13.5, 10.8, 3, 1.2);   // cupboards: nothing symmetrical
  for (const e of extra) box(...e);
  return { cell: CELL, w: W, h: H, cells: g.join('') };
}
const cellAt = (saved, x, y) => { const lo = M.decode(saved), i = Math.floor(x / CELL) + saved.n / 2, j = Math.floor(y / CELL) + saved.n / 2; return lo[j * saved.n + i] / 30; };
const map0 = M.mapFromImage(office());   // the office's middle (10, 6) is the map's (0, 0)
const spot = (x, y) => [x - 10, y - 6];
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'maxdesk-office-'));
const put = saved => { const f = path.join(tmp(), 'office-map.json'); fs.writeFileSync(f, JSON.stringify(saved)); return f; };

function scanAt(room, x, y, h, rays = 360) {
  const w = createFakeWorld({ bus: { step() {}, truth: () => ({ rpm: 0, angle: 0 }) }, modules: DEFAULT_MODULES, room, start: { x, y, heading: h }, maxRange: 10, rays, sensors: [[0.2, 0.2]] });
  w.step(0.01); return w.lidar.read().rays.filter(r => r[4]).map(r => ({ x: r[2], y: r[3], ox: r[0], oy: r[1] }));
}

(async () => {
  await test('tidy: a thin fan outside a gap and weak dots go; walls, desks and firm chair legs stay; the input is untouched', () => {
    const m = JSON.parse(JSON.stringify(map0)), lo = Int8Array.from(M.decode(m)), n = m.n, set = (x, y, v) => { const [a, b] = spot(x, y); lo[(Math.floor(b / CELL) + n / 2) * n + Math.floor(a / CELL) + n / 2] = v; };
    for (let d = 0; d < 6; d += CELL) for (let q = 0; q < 0.3; q += CELL) set(19.92 + d, 6 + q, -40);   // see-through strip, 30 cm wide
    for (let q = 0; q < 0.3; q += CELL) set(26, 6 + q, 60);                                              // and what it hit out there
    set(5.02, 5.02, 27); set(6.02, 5.02, 90); set(9.52, 5.02, 0);                                           // weak dot, chair leg, pinhole
    m.lo8 = Buffer.from(lo.buffer).toString('base64'); const before = m.lo8, c = M.cleanMap(m).saved, v = (x, y) => cellAt(c, ...spot(x, y));
    assert.equal(m.lo8, before);
    assert.equal(v(24, 6.1), 0, 'fan'); assert.equal(v(26, 6.1), 0, 'wall seen through the gap'); assert.equal(v(5.02, 5.02), 0, 'weak dot');
    assert.ok(v(6.02, 5.02) > 2, 'chair leg'); assert.ok(v(9.52, 5.02) < -0.6, 'pinhole filled'); assert.ok(v(8.02, 3) > 0.6 && v(12.02, 3.5) > 0.6 && v(10, 6) < -0.6, 'walls, desk, floor');
  });

  await test('a map turned 20 deg is squared up; map -> room -> map comes back', () => {
    const a = 20 * Math.PI / 180, n = map0.n, src = M.decode(map0), lo = new Int8Array(n * n);
    for (let j = 200; j < 1000; j++) for (let i = 200; i < 1000; i++) { const x = i - n / 2 + 0.5, y = j - n / 2 + 0.5, u = Math.floor(x * Math.cos(a) + y * Math.sin(a) + n / 2), v = Math.floor(-x * Math.sin(a) + y * Math.cos(a) + n / 2); lo[j * n + i] = src[v * n + u]; }
    const R = M.makeRoom({ ...map0, lo8: Buffer.from(lo.buffer).toString('base64') }, { w: 32, h: 20 });
    assert.ok(Math.abs(R.a + a) < 0.02, 'turn ' + (R.a * 57.3).toFixed(1));
    const p = { x: 3, y: -2, h: 0.7 }, q = M.toMap(R, M.toRoom(R, p)); assert.ok(Math.hypot(p.x - q.x, p.y - q.y) + Math.abs(p.h - q.h) < 1e-9);
  });

  const base = roomFromMap(map0), clean = M.cleanMap(map0).saved, P = base.place;
  const inRoom = (x, y) => { const q = M.toRoom(P, { x: x - 10, y: y - 6, h: 0 }); return { x: q.x, y: -q.y }; };   // office metres -> field
  await test('"where am I?": right from 12 random spots; unsure, never wrong, in a place that was never mapped', () => {
    const F = M.createFinder(clean); let right = 0;
    for (let k = 0; k < 12; k++) {
      let p; do p = { x: 6 + Math.random() * 20, y: -4 - Math.random() * 12 }; while (!base.free(p.x, p.y, 0.6));
      const h = Math.random() * 6.28; F.start(scanAt(base.room, p.x, p.y, h)); let r; do r = F.step(5); while (!r);
      if (!r.ok) continue; const q = M.toRoom(P, r.pose);
      assert.ok(Math.hypot(q.x - p.x, -q.y - p.y) < 0.15, `wrong spot: off by ${Math.hypot(q.x - p.x, -q.y - p.y).toFixed(2)} m`); right++;
    }
    assert.ok(right >= 11, right + ' of 12');
    const other = { w: 9, h: 7, rects: [{ x0: 2, x1: 3.5, y0: -5, y1: -4 }], circs: [{ x: 6, y: -2, r: 0.4 }] };
    for (const [x, y] of [[4.5, -2], [7, -5], [1, -6]]) { F.start(scanAt(other, x, y, 1)); assert.equal(F.step().ok, false); }
  });

  await test('two identical rooms: says it cannot tell instead of guessing', () => {
    const g = new Uint8Array(W * H); for (const x0 of [20, 220]) for (let j = 60; j < 180; j++) for (let i = 0; i < 160; i++) g[j * W + x0 + i] = i < 2 || i > 157 || j < 62 || j > 177 || (i > 30 && i < 50 && j > 90 && j < 110) ? 2 : 1;
    const m = M.mapFromImage({ cell: CELL, w: W, h: H, cells: g.join('') }), r = roomFromMap(m), q = M.toRoom(r.place, { x: (120 - 200) * CELL, y: 1.5, h: 0 });
    const F = M.createFinder(m); F.start(scanAt(r.room, q.x, -q.y, 0.5)); const a = F.step(); assert.equal(a.ok, false); assert.match(a.why, /two spots/);
  });

  await test('an answer is moved on by what the wheels did since', () => {
    const r = carryRoom({ x: 5, y: 5, th: 0 }, { x: 1, y: 1, h: 0.4 }, { x: 1 + Math.cos(0.4), y: 1 + Math.sin(0.4), h: 0.9 });   // 1 m forward, turned left
    assert.ok(Math.abs(r.x - 5) < 1e-9 && Math.abs(r.y - 4) < 1e-9 && Math.abs(r.th + 0.5) < 1e-9, JSON.stringify(r));
  });

  // The whole software on the map: bridge stub, brain, wheels, LiDARs.
  const pend = [], srv = http.createServer((q, r) => { const o = q.url.startsWith('/v1/sim/poll') ? { commands: pend.splice(0), epoch: 1 } : { ok: true }; q.resume(); q.on('end', () => { r.writeHead(200, { 'Content-Type': 'application/json' }); r.end(JSON.stringify(o)); }); });
  await new Promise(r => srv.listen(0, '127.0.0.1', r));
  function rig(world, file, start, more = {}) {
    let ms = 0; const bus = createFakeSparkBus({ logLimit: 100 }), w = createFakeWorld({ bus, modules: DEFAULT_MODULES, room: world.room, start, maxRange: 10, ...more });
    const io = createPiIO({ bus, modules: DEFAULT_MODULES, lidar: w.lidar, inputs: { estopEngaged: () => false, readCord: () => ({ plugged: false, interlock_on: false }), readBumpers: () => null } });
    const rt = createRuntime({ io, bridgeUrl: 'http://127.0.0.1:' + srv.address().port, token: 't', statePushMs: 1e12, pollMs: 1e12, nowMs: () => ms, autoLoop: false, dataDir: path.dirname(file), officeMap: file, officeSync: true });
    let n = 0; const run = async (s, until = () => false) => { for (let t = 0; t < s; t += 1 / 60) { w.step(1 / 60); ms += 1000 / 60; if (++n % 6 === 0) await rt.pollNow(); await rt.tickOnce(1 / 60); if (until()) return t; } return s; };
    const err = () => { const T = rt.sim.getState().T; return Math.hypot(T.x * 0.02 - w.pose.x, -T.y * 0.02 - w.pose.y); };
    const summon = async (p, s = 90) => { pend.push({ type: 'summon', x: p.x, y: -p.y, epoch: 1, id: Math.random() }); await run(1); await run(s, () => { const q = rt.sim.getState(); return !q.active && q.parkTh === null; }); return rt.sim.getExtras().trips[0].outcome; };
    return { rt, w, run, err, summon, wall: p => { const s = rt.office.surface().cells; let c = 0; for (let i = 0; i < s.length; i += 2) if (Math.hypot((s[i] + 0.5) * CELL - p.x, (s[i + 1] + 0.5) * CELL + p.y) < 0.35) c++; return c; } };
  }

  await test('real app: refuses to move while lost, finds itself, is summoned through the doorway, learns moved furniture', async () => {
    const now = roomFromMap(M.mapFromImage(office([[2, 2, 1.6, 0.8, 1], [3.5, 5.5, 0.4, 0.4]])));   // the desk at 2,2 is gone, a box stands at 3.5,5.5
    const file = put(map0), r = rig(now, file, { ...inRoom(5.5, 4), heading: 2 });
    await r.rt.start(); assert.equal(r.rt.office.lost, true); r.rt.sim.clickGo(); assert.equal(r.rt.sim.getState().active, false, 'no trip while lost');
    await r.run(20, () => !r.rt.office.lost); assert.equal(r.rt.office.lost, false, r.rt.sim.getExtras().alert_text); assert.ok(r.err() < 0.1, 'off by ' + r.err().toFixed(2));
    const before = r.wall(inRoom(2.8, 2.8)); assert.ok(before > 5); await r.summon(inRoom(2.8, 3.4)); await r.run(3);   // past where the desk was
    const left = r.wall(inRoom(2.8, 2.8)); assert.ok(left <= 1, `the removed desk is still on the map (${left} of ${before} cells)`); assert.ok(r.wall(inRoom(3.7, 5.7)) >= 3, 'the new box is not on the map');
    const u = inRoom(15, 6.5); assert.equal(await r.summon(u), 'arrived'); assert.equal(r.w.contacts, 0); assert.ok(r.err() < 0.12, 'off by ' + r.err().toFixed(2)); assert.ok(Math.hypot(r.w.pose.x - u.x, r.w.pose.y - u.y) < 2);
    // carried to another room while switched on
    r.w.setPose({ ...inRoom(4, 6.8), heading: -1 }); await r.run(6, () => r.rt.office.lost); assert.equal(r.rt.office.lost, true, 'did not notice'); assert.equal(r.rt.sim.getExtras().localization.lost, true);
    await r.run(30, () => !r.rt.office.lost); assert.ok(!r.rt.office.lost && r.err() < 0.1, 'after being carried: off by ' + r.err().toFixed(2));
    r.rt.stop(); await r.rt.closeOffice();
    const dir = path.dirname(file), again = createSlam({ saved: JSON.parse(fs.readFileSync(file, 'utf8')) });
    assert.equal(JSON.parse(fs.readFileSync(path.join(dir, 'office-map.raw.json'), 'utf8')).lo8, map0.lo8, 'the untouched map is kept');
    assert.equal(again.occupied(...spot(2.8, 2.02)), false); assert.ok(JSON.parse(fs.readFileSync(path.join(dir, 'office-room.json'), 'utf8')).home);
  });

  await test('worker: answers, saves on close, never holds up this thread for long; a broken map = lost, said plainly', async () => {
    const file = put(map0), room = { w: 32, h: 20, cell: 0.2, gw: 160, gh: 100 }, o = createOfficeLink({ file, room, log() {} }), p = inRoom(5.5, 4), odom = { x: 0, y: 0, h: 0 };
    const rays = scanAt(base.room, p.x, p.y, 2).map(q => [q.ox, q.oy, q.x, q.y, true]); let got = null, walls = 0, longest = 0; const t0 = performance.now();
    while (performance.now() - t0 < 25000 && !got) { const a = performance.now(); o.push(rays, odom, a / 1000); const r = o.poll(odom, a / 1000); longest = Math.max(longest, performance.now() - a); if (r && r.cells) walls += r.cells.filter((v, i) => i % 2 && v === 2).length; if (r && r.pose) got = r.pose; await new Promise(q => setTimeout(q, 15)); }
    assert.ok(got && Math.hypot(got.x - p.x, -got.y - p.y) < 0.1, 'no answer'); assert.ok(walls > 100); assert.ok(longest < 60, 'held up ' + longest.toFixed(0) + ' ms');
    await o.close(); assert.ok(JSON.parse(fs.readFileSync(file, 'utf8')).id);
    fs.writeFileSync(file, '{"half'); const b = createOfficeLink({ file, room, log() {} }); let help = ''; for (let k = 0; k < 200 && !help; k++) { const r = b.poll(odom, k); if (r && r.help) help = r.help; await new Promise(q => setTimeout(q, 20)); }
    assert.match(help, /cannot be used/); assert.equal(b.lost, true);
  });
  await test('drawn floor plan: placed over the map without changing it; one for another map or a broken one is refused, the map still works', () => {
    const room = { w: 32, h: 20, cell: 0.2, gw: 160, gh: 100 }, W4 = [[0, 0], [20, 0], [20, 12], [0, 12], [0, 0]];
    const plan = d => JSON.stringify({ shapes: [{ kind: 'wall', pts: W4.map(([x, y]) => [x - 10 + d, y - 6 + d]) }, { kind: 'item', name: 'Desk', seen: 'video', pts: [[0, 0], [1, 0], [1, 1]] }] });
    const open = text => { const file = put(map0), said = []; if (text) fs.writeFileSync(path.join(path.dirname(file), 'office-plan.json'), text); const o = createOfficeLink({ file, room, sync: true, log: m => said.push(m) }); const r = o.poll({ x: 0, y: 0, h: 0 }, 0); return { plan: o.plan(), cells: r.cells.join(), said: said.join('\n') }; };
    const none = open(''), good = open(plan(0)), off = open(plan(0.6)), broken = open('{"half');
    assert.equal(none.plan, null); assert.equal(good.plan.length, 2); assert.equal(good.plan[1].name, 'Desk'); assert.equal(good.plan[1].seen, 'video');
    const c = inRoom(0, 0), q = good.plan[0].pts[0]; assert.ok(Math.hypot(q[0] - c.x, q[1] + c.y) < 0.06, 'corner at ' + q);
    assert.equal(good.cells, none.cells, 'the plan must not change the measured map');
    assert.equal(off.plan, null); assert.match(off.said, /another map/); assert.equal(broken.plan, null); assert.match(broken.said, /not shown/); assert.equal(broken.cells, none.cells);
  });
  await test('short walls (clear panel, rail): a trip goes round by the opening though the LiDAR sees through; manual drive is held at a measured one', async () => {
    const go = async walls => {   // from 11, 7.5 to 15, 7.5 with a panel nobody can see across x = 13, open below y = 2.5
      const file = put(map0); fs.writeFileSync(path.join(path.dirname(file), 'office-plan.json'), JSON.stringify({ shapes: [{ kind: 'wall', pts: [[0, 0], [20, 0], [20, 12], [0, 12], [0, 0]].map(p => spot(...p)) }, ...walls] }));
      const r = rig(base, file, { ...inRoom(11, 7.5), heading: 1.6 }); await r.rt.start(); await r.run(20, () => !r.rt.office.lost); assert.equal(r.rt.office.lost, false, 'not found');
      let crossed = null, near = 9; const a = inRoom(13, 2.5), b = inRoom(13, 10.8), step0 = r.w.step; let last = null;
      r.w.step = d => { step0.call(r.w, d); const p = r.w.pose, on = p.y >= Math.min(a.y, b.y) && p.y <= Math.max(a.y, b.y); if (on) near = Math.min(near, Math.abs(p.x - a.x)); if (last !== null && on && (last - a.x) * (p.x - a.x) < 0) crossed = p.y; last = p.x; };
      return { r, res: () => ({ crossed, near }) };
    };
    const panel = seen => ({ kind: 'clear', ...(seen ? { seen } : {}), pts: [spot(13, 2.5), spot(13, 10.8)] }), u = inRoom(16, 6);
    const free = await go([]); assert.equal(await free.r.summon(u), 'arrived'); assert.notEqual(free.res().crossed, null, 'without the wall it should go straight across'); free.r.rt.stop();
    for (const seen of ['', 'video']) { const g = await go([panel(seen)]); assert.equal(await g.r.summon(u, 150), 'arrived'); assert.equal(g.res().crossed, null, 'drove through the panel'); assert.ok(g.res().near > 0.33, 'came within ' + g.res().near.toFixed(2)); assert.equal(g.r.w.contacts, 0); g.r.rt.stop(); }
    const drive = async seen => { const g = await go([panel(seen)]); for (let k = 0; k < 80; k++) { const th = g.r.rt.sim.getState().T.th; pend.push({ type: 'drive', x: Math.cos(th), y: Math.sin(th), turn: 0, speed: 0.5, epoch: 1, id: 'd' + k + seen }); await g.r.run(0.1); } g.r.rt.stop(); return g.res(); };
    const held = await drive(''), byEye = await drive('video');
    assert.equal(held.crossed, null, 'manual drive went through a measured panel'); assert.ok(held.near < 1.5, 'the manual drive never got there: ' + held.near); assert.notEqual(byEye.crossed, null, 'a line placed by eye must not hold manual drive');
  });
  await test('ramp in the opening: lines up first, then straight and square over it near the middle, no turning on it, no parking on it', async () => {
    const file = put(map0), rail = (a, b) => ({ kind: 'rail', pts: [spot(13, a), spot(13, b)] });   // opening from y = 6 to 7.8
    fs.writeFileSync(path.join(path.dirname(file), 'office-plan.json'), JSON.stringify({ shapes: [{ kind: 'wall', pts: [[0, 0], [20, 0], [20, 12], [0, 12], [0, 0]].map(p => spot(...p)) }, rail(1, 6), rail(7.8, 10.8), { kind: 'ramp', name: 'Ramp', pts: [[12.6, 6], [12.6, 7.8], [13.4, 7.8], [13.4, 6]].map(p => spot(...p)) }] }));
    const r = rig(base, file, { ...inRoom(11, 8.6), heading: 0.9 }); await r.rt.start(); await r.run(20, () => !r.rt.office.lost); assert.equal(r.rt.office.lost, false, 'not found');
    const c = inRoom(13, 6.9), on = [], step0 = r.w.step; r.w.step = d => { step0.call(r.w, d); const p = r.w.pose; if (Math.abs(p.x - c.x) < 0.78 && Math.abs(p.y - c.y) < 0.9) on.push([p.y - c.y, p.heading, p.x - c.x]); };
    assert.equal(await r.summon(inRoom(15.5, 5), 120), 'arrived'); assert.ok(on.length > 60, 'did not use the ramp');
    const top = on.filter(q => Math.abs(q[2]) < 0.4), span = (L, i) => Math.max(...L.map(q => q[i])) - Math.min(...L.map(q => q[i]));   // top = its middle is on the ramp
    assert.ok(span(on, 0) < 0.25 && span(top, 0) < 0.12, `slid sideways ${span(on, 0).toFixed(2)} / ${span(top, 0).toFixed(2)}`); assert.ok(span(on, 1) < 0.12, 'turned ' + span(on, 1).toFixed(2));
    assert.ok(Math.abs(Math.sin(2 * top[0][1])) < 0.2, 'not square to it: ' + top[0][1].toFixed(2)); assert.ok(Math.max(...top.map(q => Math.abs(q[0]))) < 0.35, 'not in the middle');
    await r.summon(inRoom(14.3, 6.9), 120); const p = r.w.pose; assert.ok(Math.abs(p.x - c.x) > 0.9 || Math.abs(p.y - c.y) > 0.9, 'parked on the ramp'); assert.equal(r.w.contacts, 0); r.rt.stop();
  });
  // The owner's field gates (2026-12-28): 38 in wide, two plates over a 6 cm ridge, the LiDAR lower than the ridge. It used to stop: "too close".
  const gateRoom = async (more, rects = () => []) => {
    const file = put(map0), h = 0.4826, rail = (a, b) => ({ kind: 'rail', pts: [spot(13, a), spot(13, b)] });
    fs.writeFileSync(path.join(path.dirname(file), 'office-plan.json'), JSON.stringify({ shapes: [{ kind: 'wall', pts: [[0, 0], [20, 0], [20, 12], [0, 12], [0, 0]].map(p => spot(...p)) }, rail(1, 6.9 - h), rail(6.9 + h, 10.8),
      { kind: 'ramp', name: 'Ramp', pts: [[12.57, 6.9 - h], [12.57, 6.9 + h], [13.43, 6.9 + h], [13.43, 6.9 - h]].map(p => spot(...p)) }] }));
    const a = inRoom(12.57, 6.9), b = inRoom(13.43, 6.9), c = inRoom(13, 6.9), room = { ...base.room, ramps: [{ x0: a.x, x1: b.x, y0: c.y - h, y1: c.y + h, axis: 'x', h: 0.06, slope: 0.42 }] }; room.rects = [...(room.rects || []), ...rects(c)];
    const r = rig({ ...base, room }, file, { ...inRoom(11, 8.2), heading: 0.9 }, { lidarH: 0.05, ...more }); await r.rt.start(); await r.run(20, () => !r.rt.office.lost); assert.equal(r.rt.office.lost, false, 'not found');
    const through = [], step0 = r.w.step; let last = null, wide = 0; r.w.step = d => { step0.call(r.w, d); const p = r.w.pose; if (last !== null && (last - c.x) * (p.x - c.x) < 0) through.push(p.y - c.y); last = p.x;
      if (Math.abs(p.x - c.x) < 0.55) wide = Math.max(wide, Math.abs(p.y - c.y) + 0.381 * Math.abs(Math.sin(p.heading))); };
    return { r, c, through, wide: () => wide };
  };
  await test('field gate, 10 cm to spare each side, a LiDAR lower than the ridge: over it and back, through the middle, the ramp never learnt as a wall', async () => {
    const g = await gateRoom(); assert.equal(await g.r.summon(inRoom(15.8, 5), 120), 'arrived', g.r.rt.sim.getStatusText()); assert.equal(await g.r.summon(inRoom(10, 8), 120), 'arrived', g.r.rt.sim.getStatusText());
    assert.equal(g.through.length, 2, 'crossings ' + g.through.length); for (const y of g.through) assert.ok(Math.abs(y) < 0.07, 'off the middle by ' + y.toFixed(3));
    assert.ok(g.wide() < 0.48, 'reached ' + g.wide().toFixed(2)); assert.equal(g.r.w.contacts, 0); assert.ok(g.r.err() < 0.12, 'off by ' + g.r.err().toFixed(2)); assert.equal(g.r.wall(g.c), 0, 'a wall in the gate'); g.r.rt.stop();
  });
  await test('field gate with someone standing in it: the desk does not touch them, and goes once they have left', async () => {
    const g = await gateRoom(), u = inRoom(15.8, 5); g.r.w.setPerson({ x: g.c.x - 0.25, y: g.c.y + 0.1 });
    await g.r.summon(u, 40); assert.equal(g.r.w.contacts, 0, 'touched them'); assert.equal(g.through.length, 0, 'went through them');
    g.r.w.setPerson(null); await g.r.run(3); assert.equal(await g.r.summon(u, 120), 'arrived', g.r.rt.sim.getStatusText()); assert.equal(g.r.w.contacts, 0); g.r.rt.stop();
  });
  await test('field gate closed for now: a no-go zone over it keeps the desk out, taking the zone away lets it through again', async () => {
    const g = await gateRoom(), u = inRoom(15.8, 5); g.r.rt.sim.setZones([{ x: g.c.x - 0.4, y: -g.c.y - 0.5, w: 0.8, h: 1 }]); assert.equal(g.r.rt.sim.getExtras().zones.length, 1);
    await g.r.summon(u, 40); assert.equal(g.through.length, 0, 'went through the zone'); assert.equal(g.r.w.contacts, 0);
    g.r.rt.sim.setZones([]); await g.r.run(2); assert.equal(await g.r.summon(u, 120), 'arrived', g.r.rt.sim.getStatusText()); assert.equal(g.through.length, 1); g.r.rt.stop();
  });
  await test('something standing 1.3 m past the gate, 11 cm into the way: steps aside off the ramp (a short pause at most), never stuck, never back over the ramp', async () => {
    const side = Math.sign(inRoom(13, 8).y - inRoom(13, 6.9).y);   // the side away from where it is going
    for (const past of [1.7, 1.78, 1.9]) {
      const g = await gateRoom({}, c => { const a = c.y + side * 0.27, b = c.y + side * 1.07; return [{ x0: c.x + past, x1: c.x + past + 1, y0: Math.min(a, b), y1: Math.max(a, b), z0: 0, z1: 1 }]; });
      let stuck = 0, held = 0; const step0 = g.r.w.step; g.r.w.step = d => { step0.call(g.r.w, d); const t = g.r.rt.sim.getStatusText(); if (/Stuck/.test(t)) stuck += d; if (/Safety hold/.test(t)) held += d; };
      assert.equal(await g.r.summon(inRoom(15.8, 5), 120), 'arrived', g.r.rt.sim.getStatusText());
      assert.equal(stuck, 0, past + ': stuck'); assert.equal(g.through.length, 1, past + ': crossings ' + g.through.length); assert.ok(held < 5, past + ': held for ' + held.toFixed(1) + ' s'); assert.equal(g.r.w.contacts, 0); g.r.rt.stop();
    }
  });
  srv.close(); process.exit(failed ? 1 : 0);
})();
