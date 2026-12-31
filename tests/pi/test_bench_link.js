'use strict';
// The phone app on the bench robot (mobile/bench_link.js), against the robot's real page server (robot/pi/remote_pad.js).
const assert = require('assert'), fs = require('fs'), path = require('path');
const B = require('../../mobile/bench_link.js'), { createRemotePad } = require('../../robot/pi/remote_pad.js');
const tests = []; const test = (n, f) => tests.push([n, f]);
const wait = ms => new Promise(r => setTimeout(r, ms));
// 10 x 6 m at the odd corner (-3, -2): a wall along the bottom row, seen floor above it, one thing at (1.02, 0.02)
const W = 200, H = 120, cells = Array(W * H).fill('1'); for (let i = 0; i < W; i++) cells[i] = '2'; cells[40 * W + 80] = '2';
let rle = ''; for (let i = 0; i < cells.length;) { let j = i; while (j < cells.length && cells[j] === cells[i]) j++; rle += cells[i] + (j - i) + ','; i = j; }
const image = { cell: 0.05, x0: -3, y0: -2, w: W, h: H, rle };
const status = { mode: 'Follow', modeNum: 5, modes: 5, stopped: false, enabled: true, messages: ['Following #3: 1 m', 'Bump mark kept.'], wheels: [{ name: 'FL', deg: 350 }], followSpeed: 0.4, driveSpeed: 0.67, targetId: 3, summonMap: null, battery: { pct: 70, volts: 12.2, hours: [6, 9] } };
const raw = { imageKey: 4, image, pose: { x: 1, y: 1, h: 0 }, people: [{ id: 3, x: 2, y: 1 }], targetId: 3, places: [{ name: 'desk', x: 0, y: 0, h: Math.PI / 2 }], bumps: [{ x: 1, y: 2, a: 0 }], where: 'mie', looking: null, fit: 0.8 };
const near = (a, b, e = 0.03) => a.forEach((v, i) => assert.ok(Math.abs(v - b[i]) < e, `${a} is not ${b}`));

test('the map is turned the right way up: walls and things land where the robot has them', () => {
  const m = B.roomMap(raw), at = (x, y) => { const [X, Y] = B.toRoom(m.origin, x, y); return m.rows[Math.floor(Y / m.cell_m)][Math.floor(X / m.cell_m)]; };
  assert.equal(at(1.02, 0.02), '#'); assert.equal(at(1.02, 1.5), '_'); assert.equal(at(2, -1.98), '#'); assert.equal(at(7.8, 0), '.');
  assert.equal(m.surface.cells.length, 2 * (W + 1)); assert.equal(m.rows.length, m.gh); assert.equal(m.rows[0].length, m.gw);
  near(B.toMap(m.origin, ...B.toRoom(m.origin, 1.23, -0.5)), [1.23, -0.5], 1e-9);
});
test('heading, people and LiDAR dots: what is in front of the robot is drawn in front of it', () => {
  const m = B.roomMap(raw), s = B.stateOf(status, { ...raw, scan: [[2, 0], [0, 1]] }, m.origin, null), P = s.pose;
  const front = [P.x + Math.sin(P.theta), P.y - Math.cos(P.theta)]; near(front, B.toRoom(m.origin, 2, 1));   // the app draws the front "up" at theta 0
  near([s.follow.people[0].x, s.follow.people[0].y], front); assert.equal(s.follow.people[0].me, true);
  const dot = q => { const a = P.theta + q.angle * Math.PI / 180; return [P.x + Math.cos(a) * q.range, P.y + Math.sin(a) * q.range]; };
  near(dot(s.lidar[0]), B.toRoom(m.origin, 3, 1)); near(dot(s.lidar[1]), B.toRoom(m.origin, 1, 2));   // 2 m ahead; 1 m to its left
  assert.equal(s.wheels[0].angle_deg, -10); assert.deepEqual(s.bench.messages, ['Bump mark kept.']); assert.equal(s.status, 'Following you');
});
test('the words: stopped first, then lost, then where it is going', () => {
  assert.match(B.words({ ...status, stopped: true }, { looking: 3 })[0], /^Stopped/); assert.match(B.words(status, { looking: 3 })[0], /Working out/);
  assert.equal(B.words({ ...status, summonMap: {} }, { looking: null }, 'desk')[0], 'Going to desk'); assert.match(B.words({ ...status, targetId: null }, {})[0], /walk past/);
});

const port = 8871, base = `http://127.0.0.1:${port}`, pad = createRemotePad({ port, lan: true, code: '123456' });
let st = { ...status }; pad.setMapProvider(({ have }) => ({ ...raw, image: have === 4 ? null : image, stopped: pad.stopped })); pad.setScan(() => [[1, 0]]);
pad.setPlaces({ list: () => raw.places, save: () => true, remove: () => true });
const push = () => pad.setStatus({ ...st, stopped: pad.stopped });
const app = B.create({ fetch: (p, o) => fetch(base + p, o) });
test('over the real page server: state, map once, summon and places in map metres', async () => {
  push(); const s = await app.api('/v1/state'), m = await app.api('/v1/map'); assert.equal(s.bench.where, 'mie'); assert.equal(s.lidar.length, 1);
  await app.api('/v1/state'); assert.equal(await app.api('/v1/map'), m, 'the picture is not fetched and built again');
  const [x, y] = B.toRoom(m.origin, 2.5, 0.75); await app.api('/v1/summon', 'POST', { x, y }); const g = pad.takeGoto(); near([g.x, g.y], [2.5, 0.75]); assert.equal(g.frame, 'map');
  await app.api('/v1/place/go', 'POST', { name: 'desk' }); assert.equal(pad.takeGoto().place, 'desk');
});
test('driving: same strengths as the old page; let go = says stop for 1.3 s, then goes quiet; PUSH only when asked', async () => {
  await app.api('/v1/drive', 'POST', { x: 0, y: 1, turn: 0 }); assert.equal(pad.axis('ly'), -0.7); assert.equal(pad.button('rb'), true); assert.equal(pad.button('lb'), false);
  await app.api('/v1/drive', 'POST', { x: 1, y: 0, turn: 1, push: true }); near([pad.axis('lx'), pad.axis('rx')], [0.7, 0.6]); assert.equal(pad.button('lb'), true);
  await app.api('/v1/drive', 'POST', { x: 0, y: 0, turn: 0 }); await wait(700); assert.equal(pad.connected, true, 'still braking under control'); assert.equal(pad.axis('lx'), 0); await wait(1100); assert.equal(pad.connected, false);
});
test('stopped: nothing moves it but Resume, and Resume makes this phone the one it listens to', async () => {
  await app.api('/v1/stop', 'POST', {}); assert.equal(pad.stopped, true); push(); await app.api('/v1/state');
  for (const [p, b] of [['/v1/summon', { x: 1, y: 1 }], ['/v1/drive', { x: 1, y: 0, turn: 0 }], ['/v1/follow', { on: true }], ['/v1/place/go', { name: 'desk' }]]) await assert.rejects(app.api(p, 'POST', b), /Press Resume/);
  assert.equal(pad.takeGoto(), null); assert.equal(pad.connected, false);
  await app.api('/v1/resume', 'POST', {}); assert.equal(pad.stopped, false); assert.equal(pad.pageAlive, true); push(); await app.api('/v1/state');
  await app.api('/v1/follow', 'POST', { on: false }); assert.equal(pad.stopped, true, '"Stop following" stops it');
});
test('STOP is tried again when the WiFi drops a message; a robot that wants the code says so', async () => {
  let n = 0; const shaky = B.create({ fetch: () => (++n < 3 ? Promise.reject(new Error('gone')) : Promise.resolve({ ok: true, status: 204 })) }); await shaky.api('/v1/stop', 'POST', {}); assert.equal(n, 3);
  let locked = 0; const l = B.create({ fetch: async () => ({ ok: false, status: 403 }), onLocked: () => locked++ }); await assert.rejects(l.api('/v1/state'), e => e.statusCode === 401); assert.ok(locked);
});
test('the server gives the app at /, the old page at /old, and both scripts parse', async () => {
  const html = await (await fetch(base + '/')).text(), old = await (await fetch(base + '/old')).text(), js = await (await fetch(base + '/bench_link.js')).text();
  assert.match(html, /src="\/bench_link\.js"/); assert.match(old, /MaxDesk controller/); new Function(js); new Function(html.split('<script>')[1].split('</script>')[0]);
  const page = fs.readFileSync(path.join(__dirname, '../../mobile/index.html'), 'utf8'), ids = [...page.split('<script>')[0].matchAll(/ id="([^"]+)"/g)].map(m => m[1]);
  assert.equal(new Set(ids).size, ids.length, 'every id once'); assert.doesNotMatch(page, /<script src=|<link rel="stylesheet" href=/, 'nothing from the internet may hold the page up');
});
test('answers that come 3 s late are not a lost phone: "I am here" goes on by itself, never more than two at once', async () => {
  let beats = [], open = 0, most = 0, maps = []; const t0 = Date.now();
  const slow = B.create({ wantScan: () => false, fetch: (p, o) => { if (p === '/alive') { beats.push(Date.now() - t0); most = Math.max(most, ++open); return wait(150).then(() => { open--; return { ok: true, status: 204 }; }); }
    maps.push(p); return new Promise((_, no) => o.signal.addEventListener('abort', () => no(new Error('late')))); }, later: (f, ms) => { if (Date.now() - t0 < 3200) setTimeout(f, ms); } });
  slow.keepAlive(); await assert.rejects(slow.api('/v1/state')); await wait(600);
  const gaps = beats.slice(1).map((b, i) => b - beats[i]); assert.ok(beats.length >= 7 && Math.max(...gaps) < 700, 'gaps ' + gaps); assert.ok(most <= 2);
  assert.ok(maps.some(p => /^\/map\?app=1&have=/.test(p)), 'no LiDAR dots when nobody looks at them');
  const r = await fetch(base + '/alive', { method: 'POST' }); assert.equal(r.status, 204); assert.equal(pad.pageAlive, true, 'the robot counts it');
});
test('the open line: "here" keeps it alive with no other request; other words do not; no code or another site = refused; it comes back by itself', async () => {
  const net = require('net'), raw = (head, then) => new Promise(r => { const c = net.connect(port, '127.0.0.1', () => c.write('GET /here HTTP/1.1\r\nHost: 127.0.0.1:' + port + '\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Version: 13\r\nSec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\n' + head + '\r\n')); let t = ''; c.on('data', d => { t += d.toString('latin1'); if (then) { then(c); then = null; } else c.destroy(); }); c.on('error', () => {}); c.on('close', () => r(t)); setTimeout(() => c.destroy(), 400); });
  assert.match(await raw('Origin: http://evil.example\r\n'), /^HTTP\/1.1 403/); assert.match(await raw(''), /101[^]*s3pPLMBiTxaQ9kYGzzhZRbK\+xOo=/);
  const say = w => c => c.write(Buffer.concat([Buffer.from([0x81, 0x84, 1, 2, 3, 4]), Buffer.from(w.split('').map((q, i) => q.charCodeAt(0) ^ (i + 1)))]));
  await wait(2100); assert.equal(pad.pageAlive, false); await raw('', say('hear')); assert.equal(pad.pageAlive, false); await raw('', say('here')); assert.equal(pad.pageAlive, true);
  let on = true, posts = 0, socks = []; const a = B.create({ line: () => { const w = new WebSocket('ws://127.0.0.1:' + port + '/here'); socks.push(w); return w; }, fetch: () => { posts++; return Promise.resolve({ ok: true, status: 204 }); }, later: (f, ms) => { if (on) setTimeout(f, ms); } });
  a.keepAlive(); await wait(1500); const p0 = posts; await wait(1500); assert.equal(pad.pageAlive, true); assert.equal(posts, p0, 'the line does it alone');
  socks[0].close(); await wait(1200); assert.ok(socks.length >= 2 && posts > p0, 'requests while it is down, and a new line'); assert.equal(pad.pageAlive, true); on = false; socks.forEach(w => w.close());
});
test('the phone is gone: it stops at 2 s and goes on when it is back; gone 20 s = STOPPED until Resume', () => {
  const { createBench } = require('../../tools/pi_bench.js'), { createFakeSparkBus } = require('../../robot/pi/fake_spark_bus.js');
  let t = 0; const bus = createFakeSparkBus({ ids: [1, 2, 3, 4, 5, 6, 7, 8] }), p = createRemotePad({ listen: false, now: () => t * 1000 });
  const said = [], bench = createBench({ bus, pad: p, now: () => t, print: m => said.push(m), autoFollow: true, needPage: true, follow: () => null });
  const run = (s, there) => { for (let k = 0; k < s * 50; k++) { t += 0.02; if (there) p.pageSeen(); if (bus.step) bus.step(0.02); bench.step(); } };
  p.resume(null); run(3, true); assert.equal(p.stopped, false);
  // the device that pressed Resume is one that is never heard again
  p.resume('phone'); run(10, true); assert.equal(p.driverGone, true); assert.equal(p.stopped, false, '10 s: may go on by itself');
  run(12, true); assert.equal(p.stopped, true); assert.ok(said.some(m => /20 s/.test(m)));
  p.resume(null); run(25, true); assert.equal(p.stopped, false, 'with the page there it keeps running');
});
(async () => { let bad = 0; for (const [n, f] of tests) try { await f(); console.log('ok   ' + n); } catch (e) { bad++; console.log('FAIL ' + n + '\n     ' + e.stack.split('\n').slice(0, 4).join('\n     ')); } console.log(bad ? `${bad} FAILED` : `all ${tests.length} passed`); process.exit(bad ? 1 : 0); })();
