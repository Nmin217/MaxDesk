'use strict';
// UWB "follow whoever carries it": robot/pi/uwb_tag.js, with the real Follow and driving code in a pretend room.   node tests/pi/test_uwb.js
const assert = require('node:assert/strict'), http = require('http'), { EventEmitter } = require('events');
const { createUwb, parseLine, parseUnits, readBoards } = require('../../robot/pi/uwb_tag');
const { createRemotePad, PAGE } = require('../../robot/pi/remote_pad');
const sim = require('../../tools/two_lidar_sim');
let passed = 0, failed = 0;
async function test(name, fn) { try { await fn(); passed++; console.log('PASS ' + name); } catch (e) { failed++; console.log('FAIL ' + name + ': ' + e.message); } }
const TRI = [{ name: 'A', x: 0.25, y: 0.25 }, { name: 'B', x: 0.25, y: -0.25 }, { name: 'C', x: -0.25, y: 0 }];   // the small bench frame: the hardest case
const OPEN = { w: 12, h: 12, rects: [], circs: [] };
const rig = (seed, extra = {}) => { const r = sim.rig({ units: [sim.FIRST, sim.SECOND], room: OPEN, start: { x: 6, y: -6, heading: 0 }, follow: true, tags: TRI, seed, ...extra }); return r; };
const gap = (r, q) => Math.hypot(r.world.pose.x - q.x, r.world.pose.y - q.y);

(async () => {
  await test('finds the spot from distances, all round, also while the robot turns', () => {
    for (let k = 0; k < 12; k++) {
      let t = 0, h = 0; const u = createUwb({ anchors: TRI, now: () => t, pose: () => ({ x: 1, y: 2, h }) }), a = k * Math.PI / 6, X = 1 + 4 * Math.cos(a), Y = 2 + 4 * Math.sin(a);
      for (let i = 0; i < 6; i++) { t += 0.1; h += 0.1; for (const q of TRI) { const c = Math.cos(h), s = Math.sin(h); u.add('tracker', q.name, Math.hypot(1 + q.x * c - q.y * s - X, 2 + q.x * s + q.y * c - Y, 0.7)); } }
      const w = u.where(); assert.ok(Math.hypot(w.x - 4 * Math.cos(a - h), w.y - 4 * Math.sin(a - h)) < 0.02, JSON.stringify(w));
    }
  });
  await test('a silent board, silence, nonsense and off', () => {
    let t = 0; const u = createUwb({ anchors: TRI, now: () => t });
    assert.equal(u.where(), null);
    for (const v of [-1, 0, NaN, 99, '3', null]) assert.equal(u.add('tracker', 'A', v), false);
    assert.equal(u.add('tracker', 'Z', 2), false); assert.equal(u.addAll('phone', null), 0);
    u.add('tracker', 'A', 3); u.add('tracker', 'B', 3); assert.equal(u.where(), null, 'two boards are not enough');
    u.add('tracker', 'C', 3.3); assert.ok(u.where()); t = 1; assert.equal(u.where(), null, 'gone after a moment');
    u.addAll('phone', { A: 3, B: 3, C: 3.4 }); assert.equal(u.where(), null, 'the phone is not the tracker'); u.choose('phone'); assert.ok(u.where());
    u.add('phone', 'C', 9); u.add('phone', 'C', 9); u.add('phone', 'C', 9); t += 0.001; assert.equal(u.where(), null, 'distances that fit no spot');
    u.choose('off'); assert.equal(u.where(), undefined);
    assert.throws(() => createUwb({ anchors: TRI.slice(0, 2), now: () => 0 }), /3 boards/);
    assert.throws(() => createUwb({ anchors: [{ name: 'A', x: 0, y: 0 }, { name: 'B', x: 0.3, y: 0 }, { name: 'C', x: 0.6, y: 0 }], now: () => 0 }), /one line/);
  });
  await test("reads the board's lines, whole or cut up, and tries a lost port again", async () => {
    assert.deepEqual(parseLine('[mac_address=0x1234, status="SUCCESS", distance[cm]=150, RSSI[dBm]=-45.5];'), [1.5]);
    assert.deepEqual(parseLine('[mac_address=0x1234, status="RX_TIMEOUT"]'), []);
    assert.deepEqual(parseLine('SESSION_INFO_NTF: {session_handle=1, n_measurements=2 [mac_address=0x1, status="SUCCESS", distance[cm]=88]; [mac_address=0x2, status="RX_TIMEOUT"]}'), [0.88]);
    const units = parseUnits('/dev/a@0.2,0.2;/dev/b@0.2,-0.2;/dev/c@-0.2,0'); assert.deepEqual(units[2], { name: 'C', port: '/dev/c', x: -0.2, y: 0 }); assert.throws(() => parseUnits('/dev/a'), /port@x,y/);
    const kids = [], got = [], log = [], spawn = () => { const p = new EventEmitter(); p.stdout = new EventEmitter(); p.kill = () => {}; kids.push(p); return p; };
    const b = readBoards({ units, uwb: { add: (s, n, m) => got.push([s, n, m]) }, spawn, log: m => log.push(m), retryMs: 5 });
    kids[1].stdout.emit('data', '[mac_address=0x1, status="SUCC'); kids[1].stdout.emit('data', 'ESS", distance[cm]=210]\r\n'); assert.deepEqual(got, [['tracker', 'B', 2.1]]);
    kids[0].emit('close'); await new Promise(z => setTimeout(z, 40)); assert.equal(kids.length, 4); b.close(); assert.equal(log.length, 1);
  });
  await test('follows the carrier, not the person who is nearer and walking (5 tries)', () => {
    for (let seed = 1; seed <= 5; seed++) {
      const r = rig(seed); let wrong = 0, right = 0;
      r.run(14, t => {
        const me = { x: 9 + 0.3 * Math.sin(t), y: -6 + 1.5 * Math.sin(0.4 * t) }, other = { x: 6 + 2 * Math.cos(2.4 + 0.3 * t), y: -6 + 2 * Math.sin(2.4 + 0.3 * t) };
        r.carry = me; r.world.setStrangers([me, other]);
        const f = r.eyes.follow(); if (t < 3 || !f || !f.target) return;
        const p = r.world.pose, c = Math.cos(p.heading), s = Math.sin(p.heading), X = p.x + f.target.x * c - f.target.y * s, Y = p.y + f.target.x * s + f.target.y * c;
        if (Math.hypot(X - me.x, Y - me.y) < 0.5) right++; else if (Math.hypot(X - other.x, Y - other.y) < 0.5) wrong++;
      });
      assert.ok(right > 350 && wrong < 15, `try ${seed}: right ${right}, wrong ${wrong} of 550`);
    }
  });
  await test('tracker not heard: it goes after nobody', () => {
    const r = rig(1), a = r.world.pose; r.run(8, t => { r.world.setStrangers([{ x: 8.5, y: -6 + Math.sin(t) }]); });
    assert.ok(Math.hypot(r.world.pose.x - a.x, r.world.pose.y - a.y) < 0.02); assert.equal(r.bench.status().targetId, null);
  });
  await test('tracker goes quiet while following: it stops within a few seconds', () => {
    const r = rig(2), me = { x: 9.5, y: -6 }; r.carry = me; r.run(5, t => { me.y = -6 + 0.4 * Math.sin(t); r.world.setStrangers([me]); });
    assert.ok(r.world.pose.x > 6.2, 'was following'); r.carry = null; r.run(4.5); const a = r.world.pose; r.run(3); assert.ok(Math.hypot(r.world.pose.x - a.x, r.world.pose.y - a.y) < 0.02);
  });
  await test("'Come to me' across the room, and when they walk on", () => {
    for (const move of [false, true]) {
      const r = rig(3), me = { x: 10.5, y: -9.5 }; r.carry = me; r.run(1); r.pad.goto = { tag: true }; r.run(0.1); assert.ok(r.bench.status().summonMap, r.lines.slice(-2).join());
      r.run(60, t => { if (move && t > 4 && me.y < -4) me.y += 0.5 * 0.02; r.world.setStrangers([me]); return !!r.bench.status().summonMap; });
      assert.equal(r.bench.status().summonMap, null, 'arrived'); r.run(10, () => { r.world.setStrangers([me]); }); const g = gap(r, me); assert.ok(g > 0.6 && g < 1.8, `${move ? 'moving' : 'still'}: ended ${g.toFixed(2)} m away`); assert.equal(r.world.contacts, 0);
    }
  });
  await test("'Come to me' with nothing heard says so and stays", () => {
    const r = rig(1); r.pad.goto = { tag: true }; r.run(1); assert.ok(r.lines.some(l => /not heard/.test(l))); assert.equal(r.bench.status().summonMap, null);
  });
  await test('switching to Anyone follows a walker again', () => {
    const r = rig(1); r.pad.uwb = 'off'; r.run(6, t => { r.world.setStrangers([{ x: 8, y: -7 + 0.5 * t }]); }); assert.notEqual(r.bench.status().targetId, null);
  });
  await test('the page and a phone app: buttons, distances, the code, and the app is not somebody at the STOP button', async () => {
    new Function(PAGE.match(/<script>([\s\S]*)<\/script>/)[1]);
    let got = null, clock = 0; const port = 18000 + process.pid % 1000, pad = createRemotePad({ port, now: () => clock }); pad.setUwb(m => { got = m; return 1; });
    const post = (p, body) => new Promise((ok, no) => { const q = http.request({ port, host: '127.0.0.1', path: p, method: 'POST' }, r => { r.resume(); r.on('end', () => ok(r.statusCode)); }); q.on('error', no); q.end(body); });
    await new Promise(z => setTimeout(z, 100));
    try {
      assert.equal(await post('/uwb', '{"A":2.5}'), 204); assert.deepEqual(got, { A: 2.5 }); assert.equal(await post('/uwb', 'x'), 400); assert.equal(pad.pageAlive, false, 'only the app is there');
      await post('/follow?who=phone'); assert.equal(pad.takeUwb(), 'phone'); await post('/follow?who=evil'); assert.equal(pad.takeUwb(), null);
      await post('/come'); assert.deepEqual(pad.takeGoto(), { tag: true }); assert.equal(pad.pageAlive, true);
      // 31 Dec: the page open on the laptop too, and the phone that drives drops out: that has to stop it
      const from = (a, p, method = 'GET') => new Promise((ok, no) => { const q = http.request({ port, host: '127.0.0.1', path: p, method, localAddress: a }, r => { r.resume(); r.on('end', () => ok(r.statusCode)); }); q.on('error', no); q.end(); });
      await from('127.0.0.2', '/resume', 'POST'); assert.equal(pad.pageAlive, true); clock += 1500; await from('127.0.0.1', '/status'); assert.equal(pad.pageAlive, true, 'the phone was there 1.5 s ago');
      clock += 1000; await from('127.0.0.1', '/status'); assert.equal(pad.pageAlive, false, 'the laptop does not stand in for the phone'); assert.equal(pad.driverGone, true);
      await from('127.0.0.2', '/status'); assert.equal(pad.pageAlive, true, 'the phone is back'); clock += 3000; await from('127.0.0.1', '/resume', 'POST'); assert.equal(pad.pageAlive, true, 'the laptop took over'); assert.equal(pad.driverGone, false);
    } finally { pad.close(); }
  });
  console.log(`${passed} passed, ${failed} failed`); process.exit(failed ? 1 : 0);
})();
