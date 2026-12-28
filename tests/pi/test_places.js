'use strict';
// Saved places ("My desk") in the real desk app: the file, the phone API, and really driving back onto one.
//   node tests/pi/test_places.js
const assert = require('node:assert/strict');
const fs = require('fs'), os = require('os'), path = require('path'), http = require('http'), net = require('net');
const { spawn } = require('child_process');
let seed = 77; Math.random = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
const M = require('../../robot/pi/office_map');
const { createPlaces, openMapPlaces } = require('../../robot/pi/places');
const { createFakeWorld, roomFromMap } = require('./fake_world');
const { createRuntime } = require('../../robot/pi/runtime'), { createPiIO, DEFAULT_MODULES } = require('../../robot/pi/pi_io');
const { createFakeSparkBus } = require('../../robot/pi/fake_spark_bus');
let failed = 0;
const test = async (n, fn) => { try { await fn(); console.log('PASS ' + n); } catch (e) { failed++; console.log('FAIL ' + n + ': ' + e.message); } };
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'maxdesk-places-')), sleep = ms => new Promise(r => setTimeout(r, ms));
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));

// The made-up office of test_office_map.js: 20 x 12 m, a cross wall at x = 8 with a 2 m doorway, nothing symmetrical.
const CELL = 0.05, W = 400, H = 240;
function office(extra = []) {
  const g = new Uint8Array(W * H).fill(1), box = (x, y, w, h, v = 2) => { for (let j = Math.round(y / CELL); j < Math.round((y + h) / CELL); j++) for (let i = Math.round(x / CELL); i < Math.round((x + w) / CELL); i++) if (i >= 0 && j >= 0 && i < W && j < H) g[j * W + i] = v; };
  box(0, 0, 20, 0.1); box(0, 11.9, 20, 0.1); box(0, 0, 0.1, 12); box(19.9, 0, 0.1, 12);
  box(8, 0, 0.1, 7); box(8, 9, 0.1, 3); box(2, 2, 1.6, 0.8); box(4.5, 8.5, 0.8, 1.6); box(12, 3, 2.4, 1.2); box(16, 8, 0.5, 0.5); box(11, 9.5, 1.8, 0.7);
  box(0, 4.5, 1.2, 1.8); box(0, 9.8, 2.4, 2.2); box(6.4, 0, 1.6, 1.1); box(17.5, 0, 2.5, 2.2); box(13.5, 10.8, 3, 1.2);
  for (const e of extra) box(...e);
  return { cell: CELL, w: W, h: H, cells: g.join('') };
}
const map0 = M.mapFromImage(office()), base = roomFromMap(map0);
const inRoom = (x, y) => { const q = M.toRoom(base.place, { x: x - 10, y: y - 6, h: 0 }); return { x: q.x, y: -q.y }; };   // office metres -> field
const put = saved => { const f = path.join(tmp(), 'office-map.json'); fs.writeFileSync(f, JSON.stringify(saved)); return f; };

(async () => {
  await test('the file: map metres on disk, room metres in the app, big and small letters are one place, moved, removed, kept', () => {
    const f = put(map0), dir = path.dirname(f), R = { a: 0.3, tx: 15, ty: 9 }; fs.writeFileSync(path.join(dir, 'office-room.json'), JSON.stringify(R));
    fs.writeFileSync(path.join(dir, 'places.json'), JSON.stringify([{ name: 'Bench spot', x: 1, y: 2 }]));   // as an older bench page saved it
    const p = openMapPlaces(f), b = p.get('bench SPOT'), q = M.toRoom(R, { x: 1, y: 2 }); assert.ok(Math.hypot(b.x - q.x, b.y - q.y) < 0.002); assert.equal(b.th, null);
    p.save('  My   desk ', { x: 12.34, y: 5.67, th: 2 + 4 * Math.PI }); assert.deepEqual(p.get('my desk'), { name: 'My desk', x: 12.34, y: 5.67, th: 2 });
    p.save('MY DESK', { x: 3, y: 4, th: -1 }); assert.equal(p.list().length, 2);
    const again = openMapPlaces(f).get('my desk'); assert.ok(Math.hypot(again.x - 3, again.y - 4) < 0.003 && Math.abs(again.th + 1) < 0.001, JSON.stringify(again));
    const disk = JSON.parse(fs.readFileSync(path.join(dir, 'places.json'), 'utf8')), m = M.toMap(R, { x: 3, y: 4, th: -1 }); assert.ok(Math.hypot(disk[1].x - m.x, disk[1].y - m.y) < 0.002 && Math.abs(wrap(disk[1].h - m.h)) < 0.001);
    assert.equal(p.remove('nope'), false); assert.equal(p.remove('my desk'), true); assert.equal(openMapPlaces(f).list().length, 1);
    for (const bad of ['', '   ', 'x'.repeat(31)]) assert.throws(() => p.save(bad, { x: 1, y: 1, th: 0 }), /name/); assert.throws(() => p.save('a', { x: NaN, y: 1, th: 0 }), /position/);
    for (let k = 0; k < 19; k++) p.save('p' + k, { x: 1, y: 1, th: 0 }); assert.throws(() => p.save('one more', { x: 1, y: 1, th: 0 }), /most/); p.save('p3', { x: 2, y: 1, th: 0 });
  });
  await test('a broken file is kept as .bad, never overwritten; without a file it stays in memory', () => {
    const f = path.join(tmp(), 'places.json'); fs.writeFileSync(f, '[{"half'); const p = createPlaces({ file: f, log() {} }); assert.deepEqual(p.list(), []); p.save('a', { x: 1, y: 1, th: 0 });
    assert.equal(fs.readFileSync(f + '.bad', 'utf8'), '[{"half'); assert.equal(createPlaces({ file: f }).list().length, 1); const m = createPlaces(); m.save('a', { x: 1, y: 1, th: 0 }); assert.equal(m.list().length, 1);
  });

  // The whole software on the map: bridge stub, brain, wheels, LiDARs.
  const pend = []; let state = {};
  const srv = http.createServer((q, r) => { let b = ''; q.on('data', c => b += c); q.on('end', () => { if (q.url === '/v1/sim/state') state = JSON.parse(b); r.writeHead(200, { 'Content-Type': 'application/json' }); r.end(JSON.stringify(q.url.startsWith('/v1/sim/poll') ? { commands: pend.splice(0), epoch: 1 } : { ok: true })); }); });
  await new Promise(r => srv.listen(0, '127.0.0.1', r));
  function rig(world, file, start) {
    let ms = 0, cord = false; const bus = createFakeSparkBus({ logLimit: 100 }), w = createFakeWorld({ bus, modules: DEFAULT_MODULES, room: world.room, start, maxRange: 10 });
    const io = createPiIO({ bus, modules: DEFAULT_MODULES, lidar: w.lidar, inputs: { estopEngaged: () => false, readCord: () => ({ plugged: cord, interlock_on: true }), readBumpers: () => null } });
    const rt = createRuntime({ io, bridgeUrl: 'http://127.0.0.1:' + srv.address().port, token: 't', statePushMs: 1e12, pollMs: 1e12, nowMs: () => ms, autoLoop: false, dataDir: path.dirname(file), officeMap: file, officeSync: true });
    let n = 0; const run = async (s, until = () => false) => { for (let t = 0; t < s; t += 1 / 60) { w.step(1 / 60); ms += 1000 / 60; if (++n % 6 === 0) await rt.pollNow(); await rt.tickOnce(1 / 60); if (until()) return t; } return s; };
    const say = (type, name) => pend.push({ type, name, epoch: 1, id: Math.random() });
    const settle = s => run(s, () => { const q = rt.sim.getState(); return !q.active && q.parkTh === null; });
    const go = async (name, s = 120) => { say('place_go', name); await run(1); await settle(s); await run(1.5); return rt.sim.getExtras().trips[0]; };
    const summon = async (p, s = 120) => { pend.push({ type: 'summon', x: p.x, y: -p.y, epoch: 1, id: Math.random() }); await run(1); await settle(s); await run(1); };
    const file2 = path.join(path.dirname(file), 'places.json'), disk = () => { try { return JSON.parse(fs.readFileSync(file2, 'utf8')); } catch (_) { return []; } };
    return { rt, w, run, say, go, summon, settle, disk, cord: v => { cord = v; }, alert: () => rt.sim.getExtras().alert_text };
  }
  const off = (w, a) => ({ m: Math.hypot(w.pose.x - a.x, w.pose.y - a.y), rad: Math.abs(wrap(w.pose.heading - a.heading)) });

  await test('real app: not saved while lost; saved where it stands; sent away through the doorway and back: same spot, same way round; still there after a restart', async () => {
    const file = put(map0), start = { ...inRoom(5.3, 3.9), heading: 2.0 }, r = rig(base, file, start); await r.rt.start();
    r.say('place_save', 'Too soon'); await r.run(0.3); assert.equal(r.disk().length, 0, 'saved while lost');
    await r.run(20, () => !r.rt.office.lost); assert.equal(r.rt.office.lost, false); await r.run(0.5);
    const spot = { ...r.w.pose }; r.say('place_save', 'My desk'); await r.run(0.3); assert.equal(r.disk().length, 1, r.alert()); assert.equal(r.alert(), '');
    await r.summon(inRoom(15, 6.5)); const away = off(r.w, spot).m; assert.ok(away > 6, 'never went away: ' + away.toFixed(1));
    r.say('place_save', 'Far end'); await r.run(0.3); const far = { ...r.w.pose };
    let t = await r.go('My desk'); assert.equal(t.kind, 'place'); assert.equal(t.place, 'My desk'); assert.equal(t.outcome, 'arrived'); let e = off(r.w, spot);
    assert.ok(e.m < 0.12 && e.rad < 0.1, `back at My desk: off by ${(e.m * 100).toFixed(0)} cm, ${(e.rad * 57.3).toFixed(1)} deg`); assert.match(r.rt.sim.getStatusText(), /Ready - at "My desk"/);
    console.log(`     back at My desk: off by ${(e.m * 100).toFixed(0)} cm and ${(e.rad * 57.3).toFixed(1)} deg`);
    r.rt.stop(); await r.rt.closeOffice();
    const r2 = rig(base, file, { ...r.w.pose }); await r2.rt.start(); await r2.run(20, () => !r2.rt.office.lost); t = await r2.go('Far end'); e = off(r2.w, far); assert.equal(t.outcome, 'arrived');
    assert.ok(e.m < 0.12 && e.rad < 0.1, `Far end after a restart: off by ${(e.m * 100).toFixed(0)} cm, ${(e.rad * 57.3).toFixed(1)} deg`);
    console.log(`     Far end after a restart: off by ${(e.m * 100).toFixed(0)} cm and ${(e.rad * 57.3).toFixed(1)} deg`);
    assert.equal(r.w.contacts + r2.w.contacts, 0); r2.say('place_remove', 'Far end'); await r2.run(0.3); assert.deepEqual(r2.disk().map(p => p.name), ['My desk']); r2.rt.stop();
  });

  await test('not saved while driving; Stop ends the trip; a plugged-in cord keeps it still; something standing on the place = says so, touches nothing', async () => {
    const file = put(map0), r = rig(base, file, { ...inRoom(5.3, 3.9), heading: 2.0 }); await r.rt.start(); await r.run(20, () => !r.rt.office.lost); await r.run(0.5);
    r.say('place_save', 'My desk'); await r.run(0.3); pend.push({ type: 'summon', x: inRoom(15, 6.5).x, y: -inRoom(15, 6.5).y, epoch: 1, id: 1 }); await r.run(4);
    r.say('place_save', 'On the way'); await r.run(0.3); assert.deepEqual(r.disk().map(p => p.name), ['My desk']); assert.match(r.alert(), /stop the desk/i);
    await r.settle(120); r.say('place_go', 'My desk'); await r.run(3); assert.equal(r.rt.sim.getState().active, true); pend.push({ type: 'stop', epoch: 1, id: 2 }); await r.run(1.5);
    const a = { ...r.w.pose }; await r.run(2); assert.ok(off(r.w, a).m < 0.02, 'kept going after Stop'); assert.equal(r.rt.sim.getState().active, false);
    r.cord(true); await r.run(0.3); r.say('place_go', 'My desk'); await r.run(3); assert.ok(off(r.w, a).m < 0.02, 'drove with the cord in'); r.rt.stop(); await r.rt.closeOffice(); pend.length = 0;
    // the same places, but now a cabinet stands on My desk
    const now = roomFromMap(M.mapFromImage(office([[4.9, 3.5, 0.8, 0.8]]))), r2 = rig(now, file, { ...inRoom(12, 6.5), heading: 0.4 }); await r2.rt.start(); await r2.run(20, () => !r2.rt.office.lost); assert.equal(r2.rt.office.lost, false);
    const t = await r2.go('My desk', 240); assert.equal(t.outcome, 'blocked', t.outcome); assert.match(r2.rt.sim.getStatusText(), /can't get to "My desk"/); assert.equal(r2.w.contacts, 0); r2.rt.stop();
  });

  await test('phone API: needs the desk software, a sensible name and a desk that is still and knows where it is; no silent overwriting; Stop clears a waiting trip', async () => {
    const port = await new Promise(r => { const s = net.createServer(); s.listen(0, () => { const p = s.address().port; s.close(() => r(p)); }); });
    const b = spawn(process.execPath, [path.join(__dirname, '../../bridge/bridge_sim.js')], { env: { ...process.env, PORT: String(port), SUMMON_TOKEN: 'tok', MAXDESK_DATA_DIR: tmp() }, stdio: 'ignore' });
    const call = (method, url, body, key = 'tok') => new Promise(res => { const q = http.request({ host: '127.0.0.1', port, path: url, method, headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' } }, r => { let t = ''; r.on('data', c => t += c).on('end', () => res({ s: r.statusCode, j: JSON.parse(t || '{}') })); }); q.on('error', () => res({ s: 0 })); q.end(body ? JSON.stringify(body) : undefined); });
    try {
      for (let k = 0; k < 100 && (await call('GET', '/v1/health')).s !== 200; k++) await sleep(50);
      assert.equal((await call('POST', '/v1/place/save', { name: 'A' })).s, 409, 'the practice simulator has no places');
      const st = { active: false, places: [{ name: 'My desk', x: 3, y: 4, th: 0 }], localization: { lost: false }, cord: { plugged: false, interlock_on: true } }, ask = async (extra, act, body) => { await call('POST', '/v1/sim/state', { ...st, ...extra }); return (await call('POST', '/v1/place/' + act, body)).s; };
      assert.equal((await call('POST', '/v1/place/go', { name: 'My desk' }, 'wrong')).s, 401);
      assert.equal(await ask({}, 'save', { name: ' ' }), 422); assert.equal(await ask({}, 'save', { name: 'x'.repeat(31) }), 422); assert.equal(await ask({}, 'go', { name: 'Moon' }), 422);
      assert.equal(await ask({}, 'save', { name: 'my DESK' }), 409); assert.equal(await ask({ active: true }, 'save', { name: 'B' }), 409); assert.equal(await ask({ localization: { lost: true } }, 'save', { name: 'B' }), 409); assert.equal(await ask({ localization: { lost: true } }, 'go', { name: 'My desk' }), 409);
      assert.equal(await ask({ cord: { plugged: true, interlock_on: true } }, 'go', { name: 'My desk' }), 409);
      await call('GET', '/v1/sim/poll');
      assert.equal(await ask({}, 'save', { name: 'B' }), 200); assert.equal(await ask({}, 'save', { name: 'my desk', replace: true }), 200); assert.equal(await ask({}, 'remove', { name: 'my desk' }), 200); assert.equal(await ask({}, 'go', { name: 'my desk' }), 200);
      assert.deepEqual((await call('GET', '/v1/sim/poll')).j.commands.map(c => [c.type, c.name]), [['place_save', 'B'], ['place_save', 'My desk'], ['place_remove', 'My desk'], ['place_go', 'My desk']]);
      await sleep(2100); assert.equal(await ask({}, 'go', { name: 'My desk' }), 200); assert.equal((await call('POST', '/v1/stop', {})).s, 200); assert.deepEqual((await call('GET', '/v1/sim/poll')).j.commands.map(c => c.type), ['stop']);
    } finally { b.kill(); }
  });
  srv.close(); console.log(failed ? failed + ' failed' : 'all passed'); process.exit(failed ? 1 : 0);
})();
