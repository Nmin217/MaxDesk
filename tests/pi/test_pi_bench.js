'use strict';
// tools/pi_bench.js (the Pi's own bench program) on the fake SPARK bus, and robot/pi/xbox.js: node tests/pi/test_pi_bench.js
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { createBench, BENCH_MODULES, LIMITS } = require('../../tools/pi_bench');
const { createFakeSparkBus } = require('../../robot/pi/fake_spark_bus');
const { createXbox, parseEvents } = require('../../robot/pi/xbox');
const S = require('../../robot/pi/swerve');

let passed = 0, failed = 0;
const later = [];
function test(name, fn) { if (fn.constructor.name === 'AsyncFunction') { later.push([name, fn]); return; } try { fn(); passed++; console.log('PASS ' + name); } catch (e) { failed++; console.log('FAIL ' + name + ': ' + e.message); } }
const near = (a, b, tol, msg = '') => assert.ok(Math.abs(a - b) <= tol, `${msg} expected ${b} +- ${tol}, got ${a}`);
const wrapDeg = d => ((d + 180) % 360 + 360) % 360 - 180;
const DT = 0.02;

function fakePad() {
  const p = { connected: true, axes: {}, buttons: {}, edges: new Set(),
    axis(n) { return p.connected ? p.axes[n] || 0 : 0; }, button(n) { return p.connected && !!p.buttons[n]; },
    pressed(n) { const w = p.edges.has(n); p.edges.delete(n); return w; },
    press(n) { p.edges.add(n); } };
  return p;
}

function rig({ faults = [], angles = {} } = {}) {
  const bus = createFakeSparkBus({ ids: [1, 2, 3, 4, 5, 6, 7, 8] });
  for (const [id, name] of faults) bus.setFault(id, name);
  for (const [id, a] of Object.entries(angles)) bus.setAngle(+id, a);
  const pad = fakePad(), lines = [];
  let hb = [];
  const realHb = bus.heartbeat; bus.heartbeat = on => { hb.push(on); realHb(on); };
  const bench = createBench({ bus, pad, now: () => bus.time, print: m => lines.push(m) });
  const run = (sec, each) => { for (let i = 0; i < Math.round(sec / DT); i++) { if (each) each(); bench.step(); bus.step(DT); } };
  run(0.1);   // let status arrive
  const toMode = name => { while (bench.mode !== name) { pad.press('start'); run(DT); } };
  return { bus, pad, bench, lines, run, toMode, hb: () => hb, clearHb: () => { hb = []; } };
}
const robotDeg = (r, i) => r.bench.angles()[i] * 180 / Math.PI;

test('configures all 8 SPARKs with bench current limits and a drive power cap', () => {
  const r = rig();
  const cfg = r.bus.log.filter(e => e.op === 'configure');
  assert.equal(cfg.length, 8);
  for (const e of cfg) {
    assert.equal(e.cfg.currentLimitA, 20);
    if (e.cfg.kind === 'drive') assert.ok(e.cfg.maxDuty <= 0.2, `maxDuty ${e.cfg.maxDuty}`);
  }
  assert.deepEqual(cfg.filter(e => e.cfg.kind === 'turn').map(e => e.id).sort(), [2, 4, 6, 8]);
});

test('Readout never enables, even with RB held, and prints robot + raw angles', () => {
  const r = rig();
  r.pad.buttons.rb = true;
  r.run(1.5);
  assert.equal(r.bench.enabled, false);
  assert.ok(!r.hb().includes(true));
  assert.ok(r.lines.some(l => /Angles: +FL robot/.test(l)), r.lines.join('\n'));
});

test('Start/Back change the mode only while RB is released', () => {
  const r = rig();
  r.pad.press('start'); r.run(DT); assert.equal(r.bench.mode, 'Self test');
  r.pad.press('back'); r.run(DT); assert.equal(r.bench.mode, 'Readout');
  r.pad.press('back'); r.run(DT); assert.equal(r.bench.mode, 'Follow');
  r.pad.buttons.rb = true; r.pad.press('start'); r.run(DT);
  assert.equal(r.bench.mode, 'Follow');
  assert.ok(r.lines.some(l => /Let go of RB/.test(l)));
});

test('Joystick + A: every wheel lines up front-to-back, using each module\'s jig zero direction', () => {
  const r = rig({ angles: { 2: 1.0, 4: -2.0, 6: 0.5, 8: 3.0 } });
  r.toMode('Joystick');
  r.pad.buttons.rb = true; r.pad.buttons.a = true;
  r.run(1.5);
  // Forward or backward (0 or 180): with no speed asked, the 180 flip is allowed; the drive test checks the roll.
  const line = d => Math.min(Math.abs(wrapDeg(d)), Math.abs(wrapDeg(d + 180)));
  BENCH_MODULES.forEach((m, i) => {
    near(line(robotDeg(r, i)), 0, 3, `${m.name} robot angle`);
    // The encoder itself sits at minus the zero direction (FL -90, FR 0, BL 180, BR +90), or 180 from it.
    near(line(r.bus.truth(m.turnId).angle * 180 / Math.PI + m.zeroPointsDeg), 0, 3, `${m.name} encoder`);
  });
});

test('Joystick stick forward: all wheels drive forward at the same capped speed', () => {
  const r = rig();
  r.toMode('Joystick');
  r.pad.buttons.rb = true; r.pad.axes.ly = -1;   // stick fully up
  r.run(1.5);
  const capRpm = LIMITS.maxDrivePercent * S.WHEEL_FREE_SPEED / S.DRIVE_VELOCITY_FACTOR;
  BENCH_MODULES.forEach((m, i) => {
    const t = r.bus.truth(m.driveId);
    // Wheel may run backwards if the module flipped 180; then its robot angle is 180.
    const forward = Math.abs(wrapDeg(robotDeg(r, i))) < 5;
    near(forward ? t.rpm : -t.rpm, capRpm, capRpm * 0.1, `${m.name} rpm`);
  });
});

test('letting go of RB stops everything: heartbeat off, wheels spin down', () => {
  const r = rig();
  r.toMode('Joystick');
  r.pad.buttons.rb = true; r.pad.axes.ly = -1;
  r.run(1.0);
  r.pad.buttons.rb = false;
  r.run(0.5);
  assert.equal(r.bench.enabled, false);
  assert.equal(r.hb().at(-1), false);
  for (const m of BENCH_MODULES) assert.ok(Math.abs(r.bus.truth(m.driveId).rpm) < 20, `${m.name} still spinning`);
});

test('unplugging the controller is the same as letting go', () => {
  const r = rig();
  r.toMode('Cart');
  r.pad.buttons.rb = true; r.pad.axes.ly = -1;
  r.run(0.5);
  assert.equal(r.bench.enabled, true);
  r.pad.connected = false;
  r.run(0.3);
  assert.equal(r.bench.enabled, false);
  assert.equal(r.bus.truth(1).enabled, false);
});

test('refuses to enable Joystick/Cart with a SPARK or encoder missing, and says which', () => {
  const r = rig({ faults: [[6, 'encoderUnplugged']] });
  r.toMode('Joystick');
  r.pad.buttons.rb = true;
  r.run(0.5);
  assert.equal(r.bench.enabled, false);
  assert.ok(r.lines.some(l => /Not enabling: .*BL encoder/.test(l)), r.lines.join('\n'));
});

test('Self test passes on four healthy modules', () => {
  const r = rig({ angles: { 2: 2.0, 4: -1.0, 6: 0.3, 8: 2.8 } });
  r.toMode('Self test');
  r.pad.buttons.rb = true;
  r.run(16);
  assert.deepEqual(r.bench.results().map(x => x.step), ['pass', 'pass', 'pass', 'pass'], r.lines.join('\n'));
});

test('Self test: a backwards steering encoder fails that module only, before any closed-loop steering', () => {
  const r = rig({ faults: [[4, 'backwards']] });
  r.toMode('Self test');
  r.pad.buttons.rb = true;
  r.run(16);
  const res = Object.fromEntries(r.bench.results().map(x => [x.name, x.step]));
  assert.equal(res.FR, 'failed');
  assert.ok(r.lines.some(l => /\[FR\] FAIL: encoder counts backwards/.test(l)));
  assert.equal(res.FL, 'pass'); assert.equal(res.BL, 'pass'); assert.equal(res.BR, 'pass');
  assert.equal(r.bus.log.filter(e => e.id === 4 && e.op === 'position').length, 0, 'FR got closed-loop steering');
});

test('Cart: turning on the spot points every wheel along the circle', () => {
  const r = rig();
  r.toMode('Cart');
  r.pad.buttons.rb = true; r.pad.axes.rx = -1;   // right stick left = turn left (CCW)
  r.run(1.5);
  BENCH_MODULES.forEach((m, i) => {
    const want = Math.atan2(m.x, -m.y) * 180 / Math.PI;   // direction of omega x r
    const got = robotDeg(r, i);
    near(Math.min(Math.abs(wrapDeg(got - want)), Math.abs(wrapDeg(got - want + 180))), 0, 4, m.name);
  });
});

// ---- xbox.js ----
function ev(value, type, number, init = false) { const b = Buffer.alloc(8); b.writeUInt32LE(123, 0); b.writeInt16LE(value, 4); b[6] = type | (init ? 0x80 : 0); b[7] = number; return b; }

test('xbox: parses Linux joystick events, keeps a partial event for the next chunk', () => {
  const buf = Buffer.concat([ev(32767, 2, 1), ev(1, 1, 5, true), Buffer.from([1, 2, 3])]);
  const r = parseEvents(buf);
  assert.equal(r.events.length, 2);
  assert.deepEqual(r.events[1], { time: 123, value: 1, type: 1, number: 5 });
  assert.equal(r.rest.length, 3);
});

test('xbox: buttons, axes, single press edges, and everything released when unplugged', () => {
  const stream = new EventEmitter();
  const fsImpl = { createReadStream: () => stream };
  const pad = createXbox({ fsImpl, retryMs: 1e9 });
  stream.emit('open');
  assert.equal(pad.connected, true);
  stream.emit('data', Buffer.concat([ev(1, 1, 5), ev(-32767, 2, 1), ev(1, 1, 7)]));
  stream.emit('data', ev(0, 1, 7).subarray(0, 5));
  stream.emit('data', ev(0, 1, 7).subarray(5));
  assert.equal(pad.button('rb'), true);
  near(pad.axis('ly'), -1, 1e-6);
  assert.equal(pad.button('start'), false);
  assert.equal(pad.pressed('start'), true);
  assert.equal(pad.pressed('start'), false);
  stream.emit('error', Object.assign(new Error('gone'), { code: 'ENODEV' }));
  assert.equal(pad.connected, false);
  assert.equal(pad.button('rb'), false);
  assert.equal(pad.axis('ly'), 0);
  pad.close();
});

// ---- wheel zero saved in desk.json (2026-12-23) ----
{
  const { modulesWithZeros, withSavedZeros, circularMean } = require('../../tools/pi_bench');
  test('no desk.json modules: the jig-zero pattern stays (FL 90, FR 0, BL 180, BR -90)', () => {
    const { mods, used } = modulesWithZeros({});
    assert.equal(used, false);
    assert.deepEqual(mods.map(m => m.zeroPointsDeg), [90, 0, 180, -90]);
  });
  test('save-zero: the bench readings (wheels straight by hand) become angleOffsetDeg, matched by turnId', () => {
    const rad = d => d * Math.PI / 180;
    // 2026-12-23 bench: raw 267 / 5 / 177 / 94 deg with every wheel straight forward
    const next = withSavedZeros({ port: 8787 }, { 2: rad(267), 4: rad(5), 6: rad(177), 8: rad(94) });
    assert.equal(next.port, 8787, 'other settings kept');
    assert.deepEqual(next.modules.map(m => [m.name, m.turnId, m.angleOffsetDeg]),
      [['FL', 2, -93], ['FR', 4, 5], ['RL', 6, 177], ['RR', 8, 94]]);
    const { mods, used } = modulesWithZeros(next);
    assert.ok(used);
    assert.deepEqual(mods.map(m => m.zeroPointsDeg), [93, -5, -177, -94]);
  });
  test('the saved zero makes the straight-ahead wheel read 0 in the bench (robot angle)', () => {
    const rad = d => d * Math.PI / 180;
    const { mods } = modulesWithZeros(withSavedZeros({}, { 2: rad(267), 4: rad(5), 6: rad(177), 8: rad(94) }));
    const bus = createFakeSparkBus({ ids: [1, 2, 3, 4, 5, 6, 7, 8] });
    [[2, 267], [4, 5], [6, 177], [8, 94]].forEach(([id, d]) => bus.setAngle(id, rad(d)));
    const lines = [];
    let t = 0;
    const bench = createBench({ bus, pad: fakePad(), modules: mods, now: () => t, print: l => lines.push(l) });
    for (let i = 0; i < 80; i++) { t += DT; bus.step && bus.step(DT); bench.step(); }
    const last = lines.filter(l => l.startsWith('Angles:')).pop();
    assert.ok(last, 'printed angles');
    const robot = [...last.matchAll(/robot\s+(\d+)/g)].map(m => wrapDeg(+m[1]));
    robot.forEach(d => near(d, 0, 1, last));
  });
  test('existing module entries keep their other fields; circular mean across 0/360', () => {
    const next = withSavedZeros({ modules: [{ name: 'FL', driveId: 1, turnId: 2, x: 0.3 }] }, { 2: 0.1 });
    assert.equal(next.modules[0].x, 0.3);
    near(next.modules[0].angleOffsetDeg, 5.7, 0.1);
    near(circularMean([-0.01, 0.01, 2 * Math.PI - 0.02]), -0.0067, 0.001);
  });
}

// ---- Follow mode (2026-12-23): the real wheels point at the person the LiDAR follows ----
{
  const mk = (follow, followRoll = false) => {
    const bus = createFakeSparkBus({ ids: [1, 2, 3, 4, 5, 6, 7, 8] });
    const pad = fakePad();
    let t = 0;
    const lines = [];
    const bench = createBench({ bus, pad, now: () => t, print: l => lines.push(l), follow, followRoll });
    const run = s => { for (let i = 0; i < Math.round(s / DT); i++) { t += DT; bus.step && bus.step(DT); bench.step(); } };
    while (bench.mode !== 'Follow') { pad.press('start'); run(DT); }
    return { bus, pad, bench, run, lines };
  };
  const person = (deg, dist = 2) => ({ state: 'driving', target: { id: 3 }, dist, bearingDeg: deg, speed: 0.3,
    wheels: [0, 1, 2, 3].map(() => ({ angle: deg * Math.PI / 180, speed: 0.3 })) });
  test('Follow: holding RB, every wheel turns to point at you; turning only, nothing rolls', () => {
    let f = person(90);
    const r = mk(() => f);
    r.pad.buttons.rb = true; r.run(1.5);
    r.bench.angles().forEach(a => near(wrapDeg(a * 180 / Math.PI), 90, 3));
    [1, 3, 5, 7].forEach(id => near(r.bus.status(id).velocityRpm || 0, 0, 1, 'drive ' + id));
    f = person(-135); r.run(1.5);
    r.bench.angles().forEach(a => near(wrapDeg(a * 180 / Math.PI), -135, 3));
    assert.ok(r.lines.some(l => l.startsWith('Following #3')));
  });
  test('Follow: holding RB forgets the old target; rolling toward you obeys the wall stop', () => {
    let resets = 0, t = 0, pts = [];
    const bus = createFakeSparkBus({ ids: [1, 2, 3, 4, 5, 6, 7, 8] });
    const pad = fakePad(), lines = [];
    const f = person(0, 2.5);   // straight ahead, rolling 0.3 m/s
    const bench = createBench({ bus, pad, now: () => t, print: l => lines.push(l), follow: () => f, followRoll: true,
      followReset: () => resets++, guard: () => ({ pts, ageS: 0 }) });
    const run = s2 => { for (let i = 0; i < Math.round(s2 / DT); i++) { t += DT; bus.step && bus.step(DT); bench.step(); } };
    while (bench.mode !== 'Follow') { pad.press('start'); run(DT); }
    pad.buttons.rb = true; run(2);
    assert.equal(resets, 1, 'enabling Follow looks for someone new');
    assert.ok([1, 3, 5, 7].some(id => Math.abs(bus.status(id).velocityRpm || 0) > 50), 'rolls toward you');
    pts = Array.from({ length: 41 }, (_, i) => ({ x: 0.286 + 0.2, y: -1 + i * 0.05 }));   // a wall 0.2 m ahead,
    for (let x = -1; x <= 0.49; x += 0.05) pts.push({ x, y: 0.4 }, { x, y: -0.4 });            // and close on both sides
    run(1.5);
    [1, 3, 5, 7].forEach(id => near(bus.status(id).velocityRpm || 0, 0, 1, 'wall stop in Follow ' + id));
    pad.press('y'); run(DT);
    assert.equal(resets, 2, 'Y = look again');
  });
  test('Follow rolling: turns to FACE you first, drives forward only when facing (not sideways at an angle)', () => {
    let t = 0, f = person(90, 2.5);   // you, 90 deg to the left
    const bus = createFakeSparkBus({ ids: [1, 2, 3, 4, 5, 6, 7, 8] });
    const pad = fakePad();
    const bench = createBench({ bus, pad, now: () => t, print: () => {}, follow: () => f, followRoll: true, guard: () => ({ pts: [], ageS: 0 }) });
    const run = s2 => { for (let i = 0; i < Math.round(s2 / DT); i++) { t += DT; bus.step && bus.step(DT); bench.step(); } };
    while (bench.mode !== 'Follow') { pad.press('start'); run(DT); }
    pad.buttons.rb = true; run(1.5);
    // turning on the spot: the wheels sit on the diagonals (+-45 / +-135), not all pointing left
    const a = bench.angles().map(x => ((x * 180 / Math.PI) % 180 + 180) % 180);
    assert.ok(a.some(x => Math.abs(x - 45) < 12) && a.some(x => Math.abs(x - 135) < 12), 'turn pattern: ' + a.map(Math.round));
    f = person(0, 2.5); run(1.5);     // now facing you: drive straight forward
    bench.angles().forEach(x => { const d = Math.abs(wrapDeg(x * 180 / Math.PI)); assert.ok(d < 8 || d > 172, 'straight: ' + d); });
    assert.ok([1, 3, 5, 7].some(id => Math.abs(bus.status(id).velocityRpm || 0) > 50), 'drives');
  });
  test('hands-free until-stop: runs only while the laptop page is connected', () => {
    const { createRemotePad } = require('../../robot/pi/remote_pad');
    let t = 0;
    const pad = createRemotePad({ listen: false, now: () => t * 1000 });
    const bus = createFakeSparkBus({ ids: [1, 2, 3, 4, 5, 6, 7, 8] });
    const bench = createBench({ bus, pad, now: () => t, print: () => {}, follow: () => person(0, 2.5), followRoll: true,
      autoFollow: true, needPage: true, guard: () => ({ pts: [], ageS: 0 }) });
    const run = (s2, page) => { for (let i = 0; i < Math.round(s2 / DT); i++) { t += DT; if (page && i % 25 === 0) pad.pageSeen(); bus.step && bus.step(DT); bench.step(); } };
    run(1, false); assert.equal(bench.enabled, false, 'no page = no moving');
    run(1, true); assert.equal(bench.enabled, true, 'page open = runs');
    run(3, false); assert.equal(bench.enabled, false, 'page gone 2 s = stopped');
  });
  test('arrow keys on the laptop page drive in Cart from hands-free Follow, then go back', () => {
    const { createRemotePad } = require('../../robot/pi/remote_pad');
    let t = 0;
    const pad = createRemotePad({ listen: false, now: () => t * 1000 });
    const bus = createFakeSparkBus({ ids: [1, 2, 3, 4, 5, 6, 7, 8] });
    const lines = [];
    const bench = createBench({ bus, pad, now: () => t, print: l => lines.push(l), follow: () => null, followRoll: true,
      autoFollow: true, needPage: true, guard: () => ({ pts: [], ageS: 0 }), followReset: () => {} });
    const step = (n, msg) => { for (let i = 0; i < n; i++) { t += DT; pad.pageSeen(); if (msg) pad.feed(msg); bus.step && bus.step(DT); bench.step(); } };
    step(10);
    assert.equal(bench.mode, 'Follow');
    step(Math.round(1.5 / DT), { kb: true, buttons: { rb: true }, axes: { lx: 0, ly: -0.5, rx: 0, ry: 0 } });
    assert.equal(bench.mode, 'Cart');
    assert.ok([1, 3, 5, 7].some(id => Math.abs(bus.status(id).velocityRpm || 0) > 50), 'drives forward');
    step(Math.round(1 / DT));   // let go (messages stop): back to Follow, nothing rolls
    assert.equal(bench.mode, 'Follow');
    [1, 3, 5, 7].forEach(id => near(bus.status(id).velocityRpm || 0, 0, 1, 'stopped ' + id));
  });
  test('Tab on the laptop page changes the mode; hands-free runs only in Follow', () => {
    const { createRemotePad } = require('../../robot/pi/remote_pad');
    let t = 0;
    const pad = createRemotePad({ listen: false, now: () => t * 1000 });
    const bus = createFakeSparkBus({ ids: [1, 2, 3, 4, 5, 6, 7, 8] });
    const bench = createBench({ bus, pad, now: () => t, print: () => {}, follow: () => null, followRoll: true,
      autoFollow: true, needPage: true, guard: () => ({ pts: [], ageS: 0 }), followReset: () => {} });
    const step = n => { for (let i = 0; i < n; i++) { t += DT; pad.pageSeen(); bus.step && bus.step(DT); bench.step(); } };
    step(10); assert.equal(bench.mode, 'Follow'); assert.equal(bench.enabled, true);
    pad.modeKey(1); step(10); assert.equal(bench.mode, 'Readout'); assert.equal(bench.enabled, false);
    pad.modeKey(1); step(1); assert.equal(bench.mode, 'Self test');
    step(20); assert.equal(bench.enabled, false, 'Self test does not start by itself');
    pad.modeKey(-1); pad.modeKey(-1); step(1); pad.modeKey(-1); step(10); assert.equal(bench.mode, 'Follow');
    assert.equal(bench.enabled, true);
  });
  test('phone page: from the WiFi everything but STOP needs the code; the laptop (local) needs nothing', async () => {
    const { createRemotePad } = require('../../robot/pi/remote_pad');
    const http = require('http'), os = require('os');
    const lanIp = Object.values(os.networkInterfaces()).flat().find(a => a && a.family === 'IPv4' && !a.internal);
    const pad = createRemotePad({ port: 18793, lan: true, code: '123456' });
    pad.setStatus({ mode: 'Follow' });
    await new Promise(r => setTimeout(r, 150));
    const get = (host, p, method = 'GET', cookie = '') => new Promise((res, rej) => {
      const q = http.request({ host, port: 18793, path: p, method, headers: cookie ? { cookie } : {} }, r => {
        let b = ''; r.on('data', c => b += c); r.on('end', () => res({ code: r.statusCode, body: b, headers: r.headers })); });
      q.on('error', rej); q.end();
    });
    try {
      const local = JSON.parse((await get('127.0.0.1', '/status')).body);
      assert.equal(local.lanCode, '123456', 'laptop sees the code');
      if (lanIp) {
        const ip = lanIp.address;
        assert.equal((await get(ip, '/status')).code, 403, 'phone without code');
        assert.equal((await get(ip, '/next', 'POST')).code, 403);
        assert.equal((await get(ip, '/stop', 'POST')).code, 204, 'STOP always works');
        assert.ok(pad.stopped); pad.resume();
        assert.ok((await get(ip, '/?code=000000')).body.includes('Wrong code'));
        const ok = await get(ip, '/?code=123456');
        assert.equal(ok.code, 302);
        const cookie = ok.headers['set-cookie'][0].split(';')[0];
        const st = JSON.parse((await get(ip, '/status', 'GET', cookie)).body);
        assert.equal(st.mode, 'Follow'); assert.equal(st.lanCode, undefined, 'the phone is not shown the code');
      }
    } finally { pad.close(); }
  });
  test('Slower / Faster on the page: 0.05 m/s steps, 0.1 to 0.6 m/s', () => {
    const { createRemotePad } = require('../../robot/pi/remote_pad');
    let t = 0, sp = 0.25;
    const pad = createRemotePad({ listen: false, now: () => t * 1000 });
    const bus = createFakeSparkBus({ ids: [1, 2, 3, 4, 5, 6, 7, 8] });
    const bench = createBench({ bus, pad, now: () => t, print: () => {}, follow: () => null,
      followSpeed: { get: () => sp, set: v => { sp = v; } } });
    const step = () => { t += DT; bench.step(); };
    pad.speedKey(1); step(); assert.equal(sp, 0.3);
    for (let i = 0; i < 20; i++) { pad.speedKey(1); step(); }
    assert.equal(sp, 0.6, 'capped');
    for (let i = 0; i < 20; i++) { pad.speedKey(-1); step(); }
    assert.equal(sp, 0.1, 'floor');
    assert.equal(bench.status().followSpeed, 0.1);
  });
  test('Follow goes ROUND something in the way when there is room (slides left), straight when clear', () => {
    let t = 0;
    const bus = createFakeSparkBus({ ids: [1, 2, 3, 4, 5, 6, 7, 8] });
    const pad = fakePad(), lines = [];
    // a box 0.6 m ahead, from 0.9 m right to 0.25 m left; open on the left
    let pts = [];
    for (let y = -0.9; y <= 0.25; y += 0.05) pts.push({ x: 0.286 + 0.6, y });
    const bench = createBench({ bus, pad, now: () => t, print: l => lines.push(l), follow: () => ({ ...person(0, 3), speed: 0.3 }),
      followRoll: true, guard: () => ({ pts, ageS: 0 }) });
    const run = s2 => { for (let i = 0; i < Math.round(s2 / DT); i++) { t += DT; bus.step && bus.step(DT); bench.step(); } };
    while (bench.mode !== 'Follow') { pad.press('start'); run(DT); }
    pad.buttons.rb = true; run(2);
    assert.ok(lines.some(l => l.includes('going round it (left)')), lines.slice(-5).join(' | '));
    const a = bench.angles().map(x => wrapDeg(x * 180 / Math.PI));
    assert.ok(a.every(x => (x > 25 && x < 120) || (x < -60 && x > -155)), 'wheels point left-ish: ' + a.map(Math.round));
    assert.ok([1, 3, 5, 7].some(id => Math.abs(bus.status(id).velocityRpm || 0) > 50), 'moving');
    pts = []; run(1.5);
    assert.ok(lines.some(l => l.includes('way is clear again')));
    bench.angles().forEach(x => { const d = Math.abs(wrapDeg(x * 180 / Math.PI)); assert.ok(d < 10 || d > 170, 'straight again: ' + d); });
  });
  test('summon: tap a spot on the map = turns, drives there, stops, then follows the person standing there', () => {
    const { createRemotePad } = require('../../robot/pi/remote_pad');
    let t = 0;
    const pad = createRemotePad({ listen: false, now: () => t * 1000 });
    const bus = createFakeSparkBus({ ids: [1, 2, 3, 4, 5, 6, 7, 8] });
    const lines = [], picked = [];
    let bench;
    // a person standing at the room spot (2.3, 1.2); people are reported in robot frame from the pose
    const follow = () => { const P = bench ? bench.pose() : { x: 0, y: 0, h: 0 }, c = Math.cos(P.h), sn = Math.sin(P.h);
      const dx = 2.3 - P.x, dy = 1.2 - P.y; return { state: 'looking', target: null, people: [{ id: 9, x: dx * c + dy * sn, y: -dx * sn + dy * c }] }; };
    bench = createBench({ bus, pad, now: () => t, print: l => lines.push(l), follow, followRoll: true, autoFollow: true, needPage: true,
      guard: () => ({ pts: [], ageS: 0 }), followPick: id => picked.push(id), followSpeed: { get: () => 0.3, set: () => {} } });
    const step = n => { for (let i = 0; i < n; i++) { t += DT; pad.pageSeen(); bus.step && bus.step(DT); bench.step(); } };
    step(10);
    pad.goto(2, 1);   // tap: 2 m ahead, 1 m left
    step(Math.round(20 / DT));
    const P = bench.pose();
    assert.ok(lines.some(l => l.startsWith('Summon: here')), lines.filter(l => l.startsWith('Summon')).slice(-3).join(' | '));
    assert.ok(Math.hypot(P.x - 2, P.y - 1) < 0.5, 'got there: ' + JSON.stringify(P));
    assert.deepEqual(picked, [9], 'then follows the person at the spot');
    [1, 3, 5, 7].forEach(id => near(bus.status(id).velocityRpm || 0, 0, 1, 'stopped ' + id));
  });
  test('summon on the office map: follows the planned route round a corner, arrives', () => {
    const { createRemotePad } = require('../../robot/pi/remote_pad');
    let t = 0;
    const pad = createRemotePad({ listen: false, now: () => t * 1000 });
    const bus = createFakeSparkBus({ ids: [1, 2, 3, 4, 5, 6, 7, 8] });
    const lines = [];
    let plans = 0, maxY = -1e9;
    // the route: 2 m ahead, then 2 m left (an L round a desk); the map pose = the wheel odometry here
    const planner = (from, to) => { plans++; return { ok: true, path: from.x > 1.7 ? [from, to] : [from, { x: 2, y: 0 }, to], note: '' }; };
    let bench;
    bench = createBench({ bus, pad, now: () => t, print: l => lines.push(l), follow: () => ({ state: 'looking', target: null, people: [] }),
      followRoll: true, autoFollow: true, needPage: true, guard: () => ({ pts: [], ageS: 0 }), planner,
      poseSource: () => bench && bench.pose(), followSpeed: { get: () => 0.4, set: () => {} } });
    const step = n => { for (let i = 0; i < n; i++) { t += DT; pad.pageSeen(); bus.step && bus.step(DT); bench.step(); const P = bench.pose(); if (P.x < 1.2) maxY = Math.max(maxY, P.y); } };
    step(10);
    const orig = pad.takeGoto; pad.takeGoto = () => { const v = orig(); return v ? { ...v, frame: 'map' } : v; };   // a tap on the office map
    pad.goto(2, 2);
    step(Math.round(30 / DT));
    const P = bench.pose();
    assert.ok(lines.some(l => l.startsWith('Summon: here')), lines.filter(l => l.startsWith('Summon')).slice(-3).join(' | '));
    assert.ok(Math.hypot(P.x - 2, P.y - 2) < 0.5, 'arrived: ' + JSON.stringify(P));
    assert.ok(maxY < 0.6, 'went along the route, not straight across the corner: ' + maxY.toFixed(2));
    assert.ok(plans >= 2, 're-planned as it went: ' + plans);
  });
  // 31 Dec, "it would drive a bit stop drive stop": planning held everything up every 2 s. Now the answer comes later and it drives on meanwhile
  test('summon: a route that takes 0.6 s to plan never makes it stop on the way', () => {
    const { createRemotePad } = require('../../robot/pi/remote_pad');
    let t = 0, bench, asked = 0, stops = 0, going = false, wait = [], early = false; const lines = [], pad = createRemotePad({ listen: false, now: () => t * 1000 }), bus = createFakeSparkBus({ ids: [1, 2, 3, 4, 5, 6, 7, 8] });
    const planLater = (from, to, extra, follow, done) => { asked++; wait.push({ at: t + 0.6, r: { ok: true, path: [from, to], note: '' }, done }); };
    bench = createBench({ bus, pad, now: () => t, print: l => lines.push(l), follow: () => ({ state: 'looking', target: null, people: [] }), followRoll: true, autoFollow: true, needPage: true,
      guard: () => ({ pts: [], ageS: 0, allRound: true }), planner: () => { throw new Error('planned in the drive program'); }, planLater, poseSource: () => bench && bench.pose(), followSpeed: { get: () => 0.4, set: () => {} } });
    let last = 0; const step = n => { for (let i = 0; i < n; i++) { t += DT; pad.pageSeen(); bus.step && bus.step(DT); bench.step(); wait = wait.filter(q => t < q.at || (q.done(q.r), false));
      const x = bench.pose().x, v = (x - last) / DT; last = x; if (asked === 1 && wait.length && x > 0.02) early = true; if (x > 0.5 && x < 3) { if (v < 0.1) stops++; } if (x > 0.5) going = true; } };
    step(10); const orig = pad.takeGoto; pad.takeGoto = () => { const v = orig(); return v ? { ...v, frame: 'map' } : v; }; pad.goto(4, 0); step(Math.round(30 / DT));
    assert.ok(lines.some(l => l.startsWith('Summon: here')), lines.slice(-3).join(' | ')); assert.ok(!early, 'waits for the first route'); assert.ok(asked >= 4, 're-planned: ' + asked); assert.equal(stops, 0, 'stopped on the way');
  });
  // 31 Dec, the place "desk" is under a desk: it stopped 46 cm short, in front of it, and went on following people
  for (const [name, extra] of [['between the legs of a desk', []], ['something stands on the spot', [[3.35, 0.1], [3.35, -0.1], [3.35, 0]]]]) test('a saved place: slowly onto the spot itself, turned as saved, then parked (' + name + ')', () => {
    const { createRemotePad } = require('../../robot/pi/remote_pad'); let t = 0, bench, close = 9, fast = 0;
    const pad = createRemotePad({ listen: false, now: () => t * 1000 }), bus = createFakeSparkBus({ ids: [1, 2, 3, 4, 5, 6, 7, 8] }), lines = [], picked = [];
    pad.setPlaces({ list: () => [{ name: 'desk', x: 3, y: 0, h: 0.3 }], save: () => true, remove: () => true });
    const legs = [[3, 0.52], [3, -0.52], [3.05, 0.52], [3.05, -0.52]].concat(extra);
    const guard = () => { const P = bench ? bench.pose() : { x: 0, y: 0, h: 0 }, c = Math.cos(P.h), s = Math.sin(P.h); return { ageS: 0, allRound: true, pts: legs.map(q => { const x = q[0] - P.x, y = q[1] - P.y; return { x: x * c + y * s, y: -x * s + y * c }; }) }; };
    bench = createBench({ bus, pad, now: () => t, print: l => lines.push(l), follow: () => ({ state: 'looking', target: null, people: [{ id: 9, x: 1, y: 0.4 }] }), followPick: id => picked.push(id), followRoll: true, autoFollow: true, needPage: true,
      guard, planner: (from, to) => ({ ok: true, path: [from, to], note: '' }), poseSource: () => bench && bench.pose(), followSpeed: { get: () => 0.4, set: () => {} } });
    let last = 0; const step = n => { for (let i = 0; i < n; i++) { t += DT; pad.pageSeen(); bus.step && bus.step(DT); bench.step(); const P = bench.pose(); if (P.x > 2.7) fast = Math.max(fast, (P.x - last) / DT); last = P.x; for (const g of guard().pts) close = Math.min(close, Math.max(Math.abs(g.x), Math.abs(g.y))); } };
    step(10); pad.gotoPlace ? pad.gotoPlace('desk') : pad.takeGoto && (pad.takeGoto = (o => { let g = { x: 3, y: 0, h: 0.3, frame: 'map', place: 'desk' }; return () => { const r = g; g = null; return r || o(); }; })(pad.takeGoto)); step(Math.round(40 / DT));
    const P = bench.pose(), off = Math.hypot(P.x - 3, P.y), said = lines.filter(l => /desk/.test(l)).pop();
    assert.equal(pad.stopped, true, 'parked: ' + lines.slice(-3).join(' | ')); assert.deepEqual(picked, [], 'follows nobody'); assert.ok(close > 0.3, 'touched something: ' + close.toFixed(2)); assert.ok(fast < 0.3, 'too fast at the end: ' + fast.toFixed(2));
    if (!extra.length) { assert.ok(off < 0.06, 'on the spot, not ' + off.toFixed(2) + ' m off'); near(P.h, 0.3, 0.06, 'turned as saved'); assert.match(said, /^Parked at "desk"\./); } else assert.match(said, /can't get nearer, \d+ cm/);
    [1, 3, 5, 7].forEach(id => near(bus.status(id).velocityRpm || 0, 0, 1, 'stopped ' + id));
  });
  test('summon: never swings into a stay-out area; the spot out of reach = it arrives beside it', () => {
    const { createRemotePad } = require('../../robot/pi/remote_pad');
    for (const [stayOut, near] of [[(x, y) => x > 1 ? 'Office' : null, false], [null, true]]) {
      let t = 0, far = 0, bench; const lines = [], pad = createRemotePad({ listen: false, now: () => t * 1000 }), bus = createFakeSparkBus({ ids: [1, 2, 3, 4, 5, 6, 7, 8] });
      const planner = (from, to) => near ? { ok: true, near: true, path: [from, { x: 1.2, y: 0 }], note: 'near' } : { ok: true, path: [from, to], note: '' };
      bench = createBench({ bus, pad, now: () => t, print: l => lines.push(l), follow: () => ({ state: 'looking', target: null, people: [] }), followRoll: true, autoFollow: true, needPage: true,
        guard: () => ({ pts: [], ageS: 0, allRound: true }), planner, stayOut, poseSource: () => bench && bench.pose(), followSpeed: { get: () => 0.4, set: () => {} } });
      const step = n => { for (let i = 0; i < n; i++) { t += DT; pad.pageSeen(); bus.step && bus.step(DT); bench.step(); far = Math.max(far, bench.pose().x); } };
      step(10); const orig = pad.takeGoto; pad.takeGoto = () => { const v = orig(); return v ? { ...v, frame: 'map' } : v; }; pad.goto(2.5, 0); step(Math.round(30 / DT));
      const said = lines.filter(l => l.startsWith('Summon')).slice(-4).join(' | ');
      if (near) { assert.ok(lines.some(l => l.startsWith('Summon: here')), said); assert.ok(far < 1.4, 'stayed by the spot: ' + far); }
      else { assert.ok(far < 0.9, 'stopped short of the area: ' + far.toFixed(2)); assert.ok(lines.some(l => /stay-out area \(Office\)/.test(l)) && lines.some(l => /giving up/.test(l)), said); }
    }
  });
  for (const [gx, gy, label] of [[0.2, 3, 'to the left'], [-2.5, 1.5, 'behind-left']]) test('summon: something by the back-left corner blocks turning: slides instead and arrives (' + label + ')', () => {
    const { createRemotePad } = require('../../robot/pi/remote_pad');
    let t = 0;
    const pad = createRemotePad({ listen: false, now: () => t * 1000 });
    const bus = createFakeSparkBus({ ids: [1, 2, 3, 4, 5, 6, 7, 8] });
    const lines = [];
    let bench;
    // a post 0.15 m off the back-left corner (room frame), seen robot-relative
    const post = { x: -0.40, y: 0.40 };
    const guard = () => { const P = bench.pose(), c = Math.cos(P.h), sn = Math.sin(P.h), pts = [];
      for (let a = 0; a < 6.28; a += 0.3) { const X = post.x + 0.05 * Math.cos(a) - P.x, Y = post.y + 0.05 * Math.sin(a) - P.y; pts.push({ x: X * c + Y * sn, y: -X * sn + Y * c }); }
      return { pts, ageS: 0 }; };
    bench = createBench({ bus, pad, now: () => t, print: l => lines.push(l), follow: () => ({ state: 'looking', target: null, people: [] }),
      followRoll: true, autoFollow: true, needPage: true, guard, followSpeed: { get: () => 0.4, set: () => {} } });
    const step = n => { for (let i = 0; i < n; i++) { t += DT; pad.pageSeen(); bus.step && bus.step(DT); bench.step(); } };
    step(10);
    pad.goto(gx, gy);
    step(Math.round(25 / DT));
    const P = bench.pose();
    assert.ok(lines.some(l => l.startsWith('Summon: here')), 'arrived: ' + JSON.stringify(P) + ' | ' + lines.filter(l => /Summon|turn/.test(l)).slice(-3).join(' | '));
    assert.ok(!lines.some(l => l.includes('giving up')), 'did not give up');
  });
  test("summon: low weights the LiDAR can't see: notices it isn't moving, says so, backs off, goes round, arrives", () => {
    const { createRemotePad } = require('../../robot/pi/remote_pad');
    let t = 0;
    const pad = createRemotePad({ listen: false, now: () => t * 1000 });
    const bus = createFakeSparkBus({ ids: [1, 2, 3, 4, 5, 6, 7, 8] });
    const lines = [];
    let bench, jams = 0, jammed = false, freeUntil = -1;
    bench = createBench({ bus, pad, now: () => t, print: l => lines.push(l), follow: () => ({ state: 'looking', target: null, people: [] }),
      followRoll: true, autoFollow: true, needPage: true, guard: () => ({ pts: [], ageS: 0 }), followSpeed: { get: () => 0.4, set: () => {} } });
    // invisible weights: a 0.5 m wide stack whose near edge is at x = 1.5 (the frame front reaches it at x = 1.21)
    const inBlock = P => P.x > 1.5 - 0.29 && P.x < 2.0 + 0.29 && Math.abs(P.y) < 0.25 + 0.29;
    const step = n => { for (let i = 0; i < n; i++) {
      t += DT; pad.pageSeen();
      const P = bench.pose(), n = lines.filter(l => l.includes("can't see is in the way")).length;
      if (n > jams) { jams = n; freeUntil = t + 1.5; }   // it backs off: let the wheels turn while it does
      const j = inBlock(P) && t > freeUntil;
      if (j !== jammed) { jammed = j; [1, 3, 5, 7].forEach(id => bus.setFault(id, 'jammed', j)); }
      bus.step && bus.step(DT); bench.step(); } };
    step(10);
    pad.goto(3.0, 0);
    step(Math.round(40 / DT));
    const P = bench.pose();
    assert.ok(lines.some(l => l.includes("Something I can't see is in the way")), 'said it');
    assert.ok(lines.some(l => l.startsWith('Summon: here')), 'arrived: ' + JSON.stringify(P) + ' | ' + lines.filter(l => /Summon|see|round/.test(l)).slice(-4).join(' | '));
  });
  // 31 Dec: "if it can confirm that a route it takes multiple times is clear it can increase its speed"
  test('summon: faster where three trips were clean, not on new ground, not on a ramp; a bump starts the count again', () => {
    const { createRemotePad } = require('../../robot/pi/remote_pad'), { createClearWays } = require('../../robot/pi/clear_ways');
    let t = 0, bench, saved = {}, day = 100, box = []; const lines = [], pad = createRemotePad({ listen: false, now: () => t * 1000 }), bus = createFakeSparkBus({ ids: [1, 2, 3, 4, 5, 6, 7, 8] }), ways = createClearWays({ load: () => saved, save: c => { saved = JSON.parse(JSON.stringify(c)); }, today: () => day });
    bench = createBench({ bus, pad, now: () => t, print: l => lines.push(l), follow: () => ({ state: 'looking', target: null, people: [] }), followRoll: true, autoFollow: true, needPage: true, ways,
      guard: () => { const P = bench.pose(); return { pts: box.map(q => ({ x: q.x - P.x, y: q.y - P.y })), ageS: 0, allRound: true }; }, planner: (a, b) => ({ ok: true, path: [a, b], note: '' }), poseSource: () => bench && bench.pose(), followSpeed: { get: () => 0.3, set: () => {} } });
    const orig = pad.takeGoto; pad.takeGoto = () => { const v = orig(); return v ? { ...v, frame: 'map' } : v; };
    const trip = (x, y = 0) => { let top = 0, last = bench.pose(); pad.goto(x, y); for (let i = 0; i < Math.round(26 / DT); i++) { t += DT; pad.pageSeen(); bus.step && bus.step(DT); bench.step(); const P = bench.pose(); if (P.x > 1.2 && P.x < 2.8) top = Math.max(top, Math.hypot(P.x - last.x, P.y - last.y) / DT); last = P; } return top; };
    for (let i = 0; i < 10; i++) { t += DT; pad.pageSeen(); bench.step(); }
    const v = [4, 0, 4, 0, 4, 0].map(x => trip(x)); ways.flush();
    assert.ok(v[0] < 0.34 && v[2] < 0.34, 'normal speed while it is new: ' + v.map(q => q.toFixed(2))); assert.ok(v[3] > 0.4 && v[3] < 0.5, '1.5 x after three: ' + v.map(q => q.toFixed(2))); assert.ok(v[5] > 0.52 && v[5] < 0.68, '2 x after five: ' + v.map(q => q.toFixed(2)));
    assert.ok(Object.keys(saved).length > 5); assert.ok(ways.fast().length > 3);
    ways.slow = x => x > 1 && x < 3; assert.ok(trip(4) < 0.34, 'not on a ramp'); ways.slow = null;
    ways.bad(2, 0); assert.ok(trip(0) < 0.5 && ways.runs([{ x: 2, y: 0 }]) <= 1, 'counts from none again after a bump'); day += 8; assert.equal(ways.runs([{ x: 1, y: 0 }]), 0, 'a week later it is new again');
    assert.equal(ways.speed(0.6, [{ x: 50, y: 50 }]), 0.6);
  });
  // 31 Dec: "what bump is in front of it", "placing more bumps": the wheels turned freely, only its place on the map hung behind
  test('summon: the place on the map hangs for 2 s while the wheels turn freely: no red mark, drives on', () => {
    const { createRemotePad } = require('../../robot/pi/remote_pad'); let t = 0, bench, held = null, hang = false; const lines = [], pad = createRemotePad({ listen: false, now: () => t * 1000 }), bus = createFakeSparkBus({ ids: [1, 2, 3, 4, 5, 6, 7, 8] }); const st = bus.status; bus.status = id => { const q = st.call(bus, id); return q && id % 2 ? { ...q, currentA: 0.5 } : q; };
    bench = createBench({ bus, pad, now: () => t, print: l => lines.push(l), follow: () => ({ state: 'looking', target: null, people: [] }), followRoll: true, autoFollow: true, needPage: true, guard: () => ({ pts: [], ageS: 0, allRound: true }), planner: (a, b) => ({ ok: true, path: [a, b], note: '' }), poseSource: () => { const p = bench && bench.pose(); if (!hang) held = null; else if (!held) held = { ...p }; return held || p; }, followSpeed: { get: () => 0.4, set: () => {} } });
    const orig = pad.takeGoto; pad.takeGoto = () => { const v = orig(); return v ? { ...v, frame: 'map' } : v; };
    const go = s => { for (let i = 0; i < s / DT; i++) { t += DT; pad.pageSeen(); bus.step(DT); bench.step(); } };
    go(0.4); pad.goto(6, 0); go(5); hang = true; go(2); hang = false; go(14);
    assert.ok(!lines.some(l => /can't see is in the way/.test(l)), 'marked'); assert.equal(bench.bumps().length, 0); assert.ok(lines.some(l => l.startsWith('Summon: here')), lines.slice(-3).join(' | '));
  });
  for (const off of [0.6, 0.9, 1.3]) test(`summon: the page drops for ${off} s: standing still then is not a bump`, () => {
    const { createRemotePad } = require('../../robot/pi/remote_pad'); let t = 0, bench, page = true; const lines = [], pad = createRemotePad({ listen: false, now: () => t * 1000 }), bus = createFakeSparkBus({ ids: [1, 2, 3, 4, 5, 6, 7, 8] });
    bench = createBench({ bus, pad, now: () => t, print: l => lines.push(l), follow: () => ({ state: 'looking', target: null, people: [] }), followRoll: true, autoFollow: true, needPage: true, guard: () => ({ pts: [], ageS: 0, allRound: true }), planner: (a, b) => ({ ok: true, path: [a, b], note: '' }), poseSource: () => bench && bench.pose(), followSpeed: { get: () => 0.4, set: () => {} } });
    const orig = pad.takeGoto; pad.takeGoto = () => { const v = orig(); return v ? { ...v, frame: 'map' } : v; };
    Object.defineProperty(pad, 'pageAlive', { get: () => page });
    const go = s => { for (let i = 0; i < s / DT; i++) { t += DT; if (page) pad.pageSeen(); bus.step(DT); bench.step(); } };
    go(0.4); pad.goto(6, 0); go(5); page = false; go(off); page = true; go(3); assert.ok(lines.some(l => /page NOT connected/.test(l)));
    assert.ok(!lines.some(l => /can't see is in the way/.test(l)), 'marked'); assert.equal(bench.bumps().length, 0);
  });
  // 31 Dec: "pool noodle got stuck in wheels and kept going"
  for (const [what, amps, stops] of [['caught in three wheels', [14, 11, 1, 11], true], ['a gate ramp (23 A)', [8, 5, 6, 4], false], ['nothing', [0, 0, 0, 0], false]]) test(`summon, ${what}: ${stops ? 'stops within 1.3 s and stays stopped' : 'drives on'}`, () => {
    const { createRemotePad } = require('../../robot/pi/remote_pad'); let t = 0, bench, on = false; const lines = [], pad = createRemotePad({ listen: false, now: () => t * 1000 }), bus = createFakeSparkBus({ ids: [1, 2, 3, 4, 5, 6, 7, 8] });
    const st = bus.status; bus.status = id => { const s = st.call(bus, id); return s && id % 2 ? { ...s, currentA: on ? amps[(id - 1) / 2] : 0 } : s; };
    bench = createBench({ bus, pad, now: () => t, print: l => lines.push(l), follow: () => ({ state: 'looking', target: null, people: [] }), followRoll: true, autoFollow: true, needPage: true, guard: () => ({ pts: [], ageS: 0, allRound: true }), planner: (a, b) => ({ ok: true, path: [a, b], note: '' }), poseSource: () => bench && bench.pose(), followSpeed: { get: () => 0.4, set: () => {} } });
    const orig = pad.takeGoto; pad.takeGoto = () => { const v = orig(); return v ? { ...v, frame: 'map' } : v; };
    const go = s => { for (let i = 0; i < s / DT; i++) { t += DT; pad.pageSeen(); bus.step(DT); bench.step(); } };
    go(0.4); pad.goto(9, 0); go(6); assert.ok(bench.pose().x > 1 && !pad.stopped); on = true; go(1.3); assert.equal(!!pad.stopped, stops);
    if (stops) { on = false; go(0.5); const x = bench.pose().x; go(4); assert.ok(Math.abs(bench.pose().x - x) < 0.02); assert.ok(lines.some(l => /caught in the wheels.*FL, FR, BR/.test(l)), lines.slice(-4).join(' | ')); }
    else { const x = bench.pose().x; go(3); assert.ok(bench.pose().x > x + 0.8); }
  });
  // 31 Dec: "why did the bot do a full turn when it could drive normal and why is it driving weird now"
  for (const deg of [180, 30, 90]) test(`summon: a spot ${deg} deg round, lots of room: front or back first, never more than a quarter turn`, () => {
    const { createRemotePad } = require('../../robot/pi/remote_pad'); let t = 0, bench, most = 0; const lines = [], pad = createRemotePad({ listen: false, now: () => t * 1000 }), bus = createFakeSparkBus({ ids: [1, 2, 3, 4, 5, 6, 7, 8] });
    bench = createBench({ bus, pad, now: () => t, print: l => lines.push(l), follow: () => ({ state: 'looking', target: null, people: [] }), followRoll: true, autoFollow: true, needPage: true, guard: () => ({ pts: [], ageS: 0, allRound: true }), planner: (a, b) => ({ ok: true, path: [a, b], note: '' }), poseSource: () => bench && bench.pose(), followSpeed: { get: () => 0.3, set: () => {} } });
    const orig = pad.takeGoto; pad.takeGoto = () => { const v = orig(); return v ? { ...v, frame: 'map' } : v; }; const a = deg * Math.PI / 180, go = n => { for (let i = 0; i < n; i++) { t += DT; pad.pageSeen(); bus.step(DT); bench.step(); most = Math.max(most, Math.abs(bench.pose().h)); } };
    go(10); pad.goto(5 * Math.cos(a), 5 * Math.sin(a)); go(Math.round(40 / DT));
    assert.ok(lines.some(l => l.startsWith('Summon: here')), lines.slice(-3).join(' | ')); assert.ok(most < (deg === 180 ? 0.15 : 1.7), 'turned ' + (most * 57.3).toFixed(0) + ' deg');
  });
  test('summon: two gates, the near one shut while it is in sight only: goes to the other one, does not swing to and fro', () => {
    const { createRemotePad } = require('../../robot/pi/remote_pad'); let t = 0, bench, turns = 0, dir = 0, lastX = 0; const lines = [], pad = createRemotePad({ listen: false, now: () => t * 1000 }), bus = createFakeSparkBus({ ids: [1, 2, 3, 4, 5, 6, 7, 8] });
    // gates at x = 4 and x = -9, the spot behind both; something in the near one, seen within 2.5 m
    const guard = () => { const P = bench.pose(); return { pts: P.x > 1.5 ? [0, 1, 2].map(k => ({ x: 4 - P.x, y: 0.1 * k - P.y })) : [], ageS: 0, allRound: true }; };
    bench = createBench({ bus, pad, now: () => t, print: l => lines.push(l), follow: () => ({ state: 'looking', target: null, people: [] }), followRoll: true, autoFollow: true, needPage: true, guard, ways: { slow: x => Math.abs(x - 4) < 0.5, speed: v => v, runs: () => 0, pass() {}, bad() {}, reload() {}, fast: () => [] },
      planner: (a, b, extra) => ({ ok: true, note: '', path: (extra || []).some(q => q.seen && Math.abs(q.x - 4) < 0.3) ? (a.x < -8.4 || a.y > 2.4 ? [a, { x: -9, y: 3 }, b].filter((q, k) => k !== 1 || a.y < 2.4) : [a, { x: -9, y: 0 }, { x: -9, y: 3 }, b]) : [a, { x: 4, y: 0 }, { x: 4, y: 3 }, b] }), poseSource: () => bench && bench.pose(), followSpeed: { get: () => 0.4, set: () => {} } });
    const orig = pad.takeGoto; pad.takeGoto = () => { const v = orig(); return v ? { ...v, frame: 'map' } : v; };
    const go = n => { for (let i = 0; i < n; i++) { t += DT; pad.pageSeen(); bus.step(DT); bench.step(); const x = bench.pose().x; if (Math.abs(x - lastX) > 0.4) { const d = Math.sign(x - lastX); if (dir && d !== dir) turns++; dir = d; lastX = x; } } };
    go(10); pad.goto(0, 3); go(Math.round(110 / DT)); assert.ok(turns <= 2 && Math.hypot(bench.pose().x, bench.pose().y - 3) < 0.6, `turned back ${turns} x, at ${JSON.stringify(bench.pose())}: ${lines.slice(-3).join(' | ')}`); assert.equal(lines.filter(l => l.includes('going another way')).length, 1, lines.filter(l => !/to go/.test(l)).slice(-8).join(' | ') + JSON.stringify(bench.pose()) + turns);
  });
  // 31 Dec: "bot is just driving back and forward trying to get up a ramp": something stood in half the gate, not on the map
  for (const [left, through] of [[-0.95, true], [-0.35, false]]) test('summon: half a gate blocked by something not on the map: ' + (through ? 'takes the free half' : 'too narrow = stops and says so, no rocking'), () => {
    const { createRemotePad } = require('../../robot/pi/remote_pad'), { planRoute } = require('../../robot/pi/map_plan');
    // a room 8 x 8 m, a wall across at x = 4 with a gate from y = left to 0.45. What stands in it: y = 0 .. 0.45
    const cell = 0.05, W = 160, H = 160, y0 = -4, wallAt = (x, y) => x < 0.05 || x > 7.9 || y < -3.9 || y > 3.9 || (Math.abs(x - 4) < 0.05 && (y < left || y > 0.45)); let cells = '';
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) cells += wallAt((i + 0.5) * cell, y0 + (j + 0.5) * cell) ? '2' : '1';
    const im = { cell, x0: 0, y0, w: W, h: H, cells }, slam = { image: () => im, known: () => true }, world = [];
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { const x = (i + 0.5) * cell, y = y0 + (j + 0.5) * cell; if (wallAt(x, y) || (Math.abs(x - 4) < 0.05 && y > 0 && y < 0.45)) world.push({ x, y }); }
    let t = 0, bench, hit = 9; const lines = [], pad = createRemotePad({ listen: false, now: () => t * 1000 }), bus = createFakeSparkBus({ ids: [1, 2, 3, 4, 5, 6, 7, 8] }), pose = () => { const P = bench.pose(); return { x: P.x + 1.5, y: P.y, h: P.h }; };
    bench = createBench({ bus, pad, now: () => t, print: l => lines.push(l), follow: () => ({ state: 'looking', target: null, people: [] }), followRoll: true, autoFollow: true, needPage: true, poseSource: () => bench && pose(), followSpeed: { get: () => 0.4, set: () => {} }, planner: (a, b, extra) => planRoute(slam, a, b, { extra }),
      guard: () => { const P = pose(), c = Math.cos(P.h), s = Math.sin(P.h); return { pts: world.map(q => ({ x: (q.x - P.x) * c + (q.y - P.y) * s, y: -(q.x - P.x) * s + (q.y - P.y) * c })).filter(q => Math.hypot(q.x, q.y) < 5), ageS: 0, allRound: true }; } });
    const orig = pad.takeGoto; pad.takeGoto = () => { const v = orig(); return v ? { ...v, frame: 'map' } : v; };
    const step = s => { for (let i = 0; i < Math.round(s / DT); i++) { t += DT; pad.pageSeen(); bus.step(DT); bench.step(); const P = pose(); if (Math.abs(P.x - 4) < 1.2) for (const q of world) hit = Math.min(hit, Math.max(Math.abs((q.x - P.x) * Math.cos(P.h) + (q.y - P.y) * Math.sin(P.h)), Math.abs(-(q.x - P.x) * Math.sin(P.h) + (q.y - P.y) * Math.cos(P.h)))); } };
    step(0.2); pad.goto(6.5, 0.3); step(60); const said = lines.filter(l => /Summon/.test(l)).slice(-5).join(' | ');
    if (through) assert.ok(lines.some(l => l.startsWith('Summon: here')) && pose().x > 5.8, said + JSON.stringify(pose()));
    else { assert.ok(lines.some(l => /getting nowhere|no way|giving up/.test(l)), said); const a = pose(); step(3); const b = pose(); assert.ok(Math.hypot(a.x - b.x, a.y - b.y) < 0.02, 'stands still after that'); assert.ok(pose().x < 4, 'did not squeeze through'); }
    assert.ok(hit > 0.216 + 0.03, 'touched something: ' + hit.toFixed(2));
  });
  // 31 Dec, the left gate as measured: rail ends 1.22 m apart, boxes in 40 cm of it, a crate beside the way. "The bot can still go over, it isn't blocked"
  for (const [deg, slope, boxes] of [[180, 0, 1], [194, 0, 1], [158, 0, 1], [180, 1, 1], [180, 0, 0]]) test(`summon: over the gate ramp ${boxes ? 'past the boxes in half of it' : 'without boxes'}, robot at ${deg} deg${slope ? ', seen boxes 5 cm wider' : ''}`, () => {
    const { createRemotePad } = require('../../robot/pi/remote_pad'), { planRoute } = require('../../robot/pi/map_plan'), { createClearWays } = require('../../robot/pi/clear_ways');
    const ramp = { x0: -16.32, x1: -15.098, y0: -0.731, y1: 0.141, axis: 'y' }, cell = 0.05, W = 180, H = 180, X0 = -20, Y0 = -6, rail = (x, y) => Math.abs(y + 0.2) < 0.06 && (x < ramp.x0 || x > ramp.x1), crate = (x, y) => x > -17.2 && x < -16.55 && y > 0.3 && y < 0.9, edge = (x, y) => x < X0 + 0.1 || x > X0 + 8.9 || y < Y0 + 0.1 || y > Y0 + 8.9;
    let cells = ''; const world = []; for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { const x = X0 + (i + 0.5) * cell, y = Y0 + (j + 0.5) * cell, w = rail(x, y) || crate(x, y) || edge(x, y); cells += w ? '2' : '1'; if (w) world.push({ x, y }); }
    if (boxes) for (let x = -15.55 - 0.05 * slope; x < -15.15; x += 0.03) for (const y of [-0.12, -0.17]) world.push({ x, y });
    const im = { cell, x0: X0, y0: Y0, w: W, h: H, cells }, slam = { image: () => im, known: () => true }, h0 = deg * Math.PI / 180; let t = 0, bench, hit = 9;
    const lines = [], pad = createRemotePad({ listen: false, now: () => t * 1000 }), bus = createFakeSparkBus({ ids: [1, 2, 3, 4, 5, 6, 7, 8] }), ways = createClearWays(); ways.slow = (x, y) => x > ramp.x0 - 0.5 && x < ramp.x1 + 0.5 && y > ramp.y0 - 0.5 && y < ramp.y1 + 0.5;
    const pose = () => { const P = bench.pose(), c = Math.cos(h0), s = Math.sin(h0); return { x: -15.67 + P.x * c - P.y * s, y: 0.36 + P.x * s + P.y * c, h: P.h + h0 }; }, seen = () => { const P = pose(), c = Math.cos(P.h), s = Math.sin(P.h); return world.map(q => ({ x: (q.x - P.x) * c + (q.y - P.y) * s, y: -(q.x - P.x) * s + (q.y - P.y) * c })).filter(q => Math.hypot(q.x, q.y) < 4); };
    bench = createBench({ bus, pad, now: () => t, print: l => lines.push(l), follow: () => ({ state: 'looking', target: null, people: [] }), followRoll: true, autoFollow: true, needPage: true, ways, poseSource: () => bench && pose(), followSpeed: { get: () => 0.25, set: () => {} },
      planner: (a, b, extra) => planRoute(slam, a, b, { extra, ramps: [ramp], barriers: [[-20, -0.2, ramp.x0, -0.2], [ramp.x1, -0.2, -11, -0.2]] }), guard: () => ({ pts: seen(), ageS: 0, allRound: true }) });
    const orig = pad.takeGoto; pad.takeGoto = () => { const v = orig(); return v ? { ...v, frame: 'map' } : v; };
    let took = 0; pad.goto(-13.57, -4.18); for (let i = 0; i < Math.round(70 / DT); i++) { t += DT; pad.pageSeen(); bus.step(DT); bench.step(); if (i % 5 === 0) for (const q of seen()) hit = Math.min(hit, Math.max(Math.abs(q.x), Math.abs(q.y))); if (!took && lines.some(l => l.startsWith('Summon: here'))) took = t; }
    const said = lines.filter(l => /Summon|Wall|round/.test(l)).slice(-6).join(' | '), P = pose(); assert.ok(took && P.y < -3.5, JSON.stringify(P) + said); assert.ok(took < 45, 'went straight on: ' + took.toFixed(0) + ' s'); assert.ok(hit > 0.216 + 0.05, 'touched something: ' + hit.toFixed(3));
  });
  // 31 Dec: "ran into something, backed off, came here fine, but didn't mark the obstacle"
  test('a bump is kept with the map, also after a restart; gone when removed or driven over; never kept on a gate ramp', () => {
    const { createRemotePad } = require('../../robot/pi/remote_pad');
    const run = (file, ramp) => {
      let t = 0, bench, jammed = false; const lines = [], pad = createRemotePad({ listen: false, now: () => t * 1000 }), bus = createFakeSparkBus({ ids: [1, 2, 3, 4, 5, 6, 7, 8] });
      const G = { pts: null }; bench = createBench({ bus, pad, now: () => t, print: l => lines.push(l), follow: () => ({ state: 'looking', target: null, people: [] }), followRoll: true, autoFollow: true, needPage: true,
        guard: () => ({ pts: [], ageS: 0 }), followSpeed: { get: () => 0.4, set: () => {} }, bumps: { load: () => JSON.parse(file.s), save: L => { file.s = JSON.stringify(L); }, keep: () => !ramp } });
      bench.loadBumps();
      return { bench, lines, pad, jam: j => { for (const id of [1, 3, 5, 7]) bus.setFault(id, 'jammed', j); }, step: n => { for (let i = 0; i < n; i++) { t += DT; pad.pageSeen(); bus.step && bus.step(DT); bench.step(); } } };
    };
    const bump = (file, ramp) => { const r = run(file, ramp); r.step(10); r.pad.goto(3, 0); r.step(Math.round(2 / DT)); r.jam(true); r.step(Math.round(2.2 / DT)); r.jam(false); r.step(5); return r; };
    const f = { s: '[]' }, a = bump(f, false), B = a.bench.bumps(); assert.ok(B.length >= 1, a.lines.slice(-4).join(' | ')); assert.ok(a.lines.some(l => /Marked red on the map/.test(l)));
    assert.ok(B[0].x > a.bench.pose().x && Math.abs(B[0].y) < 0.3, JSON.stringify(B)); assert.deepStrictEqual(JSON.parse(f.s), B);
    const b = run(f, false); assert.deepStrictEqual(b.bench.bumps(), B, 'still there after a restart'); b.bench.mapMoved(); assert.equal(b.bench.bumps().length, B.length);
    assert.equal(b.bench.clearBumps(B[0].x + 3, 5), 0, 'too far from any'); assert.equal(b.bench.clearBumps(B[0].x + 0.1, B[0].y), 1); assert.equal(JSON.parse(f.s).length, B.length - 1);
    const g = { s: JSON.stringify([{ x: 0.05, y: 0, a: 0 }, { x: 4, y: 4, a: 0 }]) }, c = run(g, false); c.step(10); assert.equal(JSON.parse(g.s).length, 1, 'stands on it = it is gone'); assert.equal(c.bench.clearBumps(), 1); assert.equal(g.s, '[]');
    const h = { s: '[]' }, d = bump(h, true); assert.ok(d.lines.some(l => /can't see is in the way/.test(l))); assert.equal(h.s, '[]', 'on a ramp: not for good');
  });
  test('summon: blocked all round = gives up after 6 s; STOP cancels', () => {
    const { createRemotePad } = require('../../robot/pi/remote_pad');
    let t = 0;
    const pad = createRemotePad({ listen: false, now: () => t * 1000 });
    const bus = createFakeSparkBus({ ids: [1, 2, 3, 4, 5, 6, 7, 8] });
    const lines = [];
    const box = [];
    for (let a = 0; a < 360; a += 5) box.push({ x: 0.45 * Math.cos(a * Math.PI / 180) * 1.0, y: 0.45 * Math.sin(a * Math.PI / 180) });
    const bench = createBench({ bus, pad, now: () => t, print: l => lines.push(l), follow: () => ({ state: 'looking', target: null, people: [] }),
      followRoll: true, autoFollow: true, needPage: true, guard: () => ({ pts: box, ageS: 0 }) });
    const step = n => { for (let i = 0; i < n; i++) { t += DT; pad.pageSeen(); bus.step && bus.step(DT); bench.step(); } };
    step(10); pad.goto(2, 0); step(Math.round(8 / DT));
    assert.ok(lines.some(l => l.includes('giving up')), lines.slice(-3).join(' | '));
    pad.goto(2, 0); step(5); pad.stop(); step(5);
    assert.ok(lines.some(l => l === 'Summon cancelled.'));
  });
  test('summon tapped in another mode: changes to Follow and goes; stopped: says to press Resume', () => {   // 30 Dec: five taps in Joystick mode did nothing
    const { createRemotePad } = require('../../robot/pi/remote_pad');
    let t = 0; const pad = createRemotePad({ listen: false, now: () => t * 1000 }), bus = createFakeSparkBus({ ids: [1, 2, 3, 4, 5, 6, 7, 8] }), lines = [];
    const bench = createBench({ bus, pad, now: () => t, print: l => lines.push(l), follow: () => ({ state: 'looking', target: null, people: [] }), followRoll: true, autoFollow: true, needPage: true, guard: () => ({ pts: [], ageS: 0 }) });
    const step = n => { for (let i = 0; i < n; i++) { t += DT; pad.pageSeen(); bus.step && bus.step(DT); bench.step(); } };
    step(10); for (let k = 0; k < 3; k++) { pad.modeKey(1); step(2); } assert.equal(bench.status().mode, 'Joystick');
    pad.goto(2, 0); step(Math.round(15 / DT)); assert.equal(bench.status().mode, 'Follow'); assert.ok(lines.some(l => l.startsWith('Summon: here')), lines.slice(-4).join(' | ')); assert.ok(bench.pose().x > 1.4);
    assert.equal(bench.drives().length, 4);
    pad.stop(); step(5); pad.goto(2, 0); step(5); assert.ok(lines.some(l => l.includes('Press Resume')), lines.slice(-3).join(' | ')); assert.equal(bench.status().summon, null);
  });
  test('ramp: the page PUSH (arrow + Shift) drives forward through a false wall at half speed; without it, stopped', () => {
    const { createRemotePad } = require('../../robot/pi/remote_pad');
    let t = 0;
    const pad = createRemotePad({ listen: false, now: () => t * 1000 });
    const bus = createFakeSparkBus({ ids: [1, 2, 3, 4, 5, 6, 7, 8] });
    const ramp = []; for (let y = -0.3; y <= 0.45; y += 0.03) ramp.push({ x: 0.31, y });   // the ramp seen 2 cm ahead
    const bench = createBench({ bus, pad, now: () => t, print: () => {}, follow: () => null, followRoll: true, autoFollow: true, needPage: true,
      guard: () => ({ pts: ramp, ageS: 0 }) });
    const step = (n, msg) => { for (let i = 0; i < n; i++) { t += DT; pad.pageSeen(); if (msg) pad.feed(msg); bus.step && bus.step(DT); bench.step(); } };
    step(10);
    step(Math.round(1.5 / DT), { kb: true, buttons: { rb: true }, axes: { lx: 0, ly: -0.5, rx: 0, ry: 0 } });
    [1, 3, 5, 7].forEach(id => near(bus.status(id).velocityRpm || 0, 0, 1, 'wall stop holds ' + id));
    step(Math.round(1.5 / DT), { kb: true, buttons: { rb: true, lb: true }, axes: { lx: 0, ly: -0.5, rx: 0, ry: 0 } });
    assert.ok([1, 3, 5, 7].some(id => Math.abs(bus.status(id).velocityRpm || 0) > 50), 'pushes forward');
  });
  test('drive speed without --full-power: the page never promises more than the motors are allowed', () => {
    const bus = createFakeSparkBus({ ids: [1, 2, 3, 4, 5, 6, 7, 8] }), pad = fakePad(), lines = []; let d = 9; pad.takeDriveStep = () => { const v = d; d = 0; return v; };
    const bench = createBench({ bus, pad, now: () => bus.time, print: l => lines.push(l) }); bus.step(DT); bench.step();
    assert.equal(bench.status().driveSpeed, 0.8); assert.ok(lines.some(l => /most it can do/.test(l)));
    d = -1; bus.step(DT); bench.step(); assert.equal(bench.status().driveSpeed, 0.67, 'one tap slower is slower');
  });
  test('100% speed button: full speed by hand only, wall stop still holds; low power again in Follow, after STOP and after a restart', () => {
    const { createRemotePad } = require('../../robot/pi/remote_pad');
    let t = 0, bench, wall = 25, lastX = 0, maxV = 0; const caps = {}, lines = [], pad = createRemotePad({ listen: false, now: () => t * 1000 }), bus = createFakeSparkBus({ ids: [1, 2, 3, 4, 5, 6, 7, 8] }), sc = bus.setCap; bus.setCap = (id, v) => { caps[id] = v; sc(id, v); };
    const guard = () => { const P = bench.pose(), pts = []; for (let y = -3; y <= 3; y += 0.05) pts.push({ x: wall - P.x, y: y - P.y }); return { pts, ageS: 0 }; };
    bench = createBench({ bus, pad, now: () => t, print: l => lines.push(l), follow: () => null, followRoll: true, autoFollow: true, needPage: true, guard });
    const fwd = { kb: true, buttons: { rb: true }, axes: { lx: 0, ly: -1, rx: 0, ry: 0 } }, step = (s, msg) => { for (let i = 0; i < Math.round(s / DT); i++) { t += DT; pad.pageSeen(); if (msg) pad.feed(msg); bus.step(DT); bench.step(); const x = bench.pose().x; maxV = Math.max(maxV, (x - lastX) / DT); lastX = x; } };
    step(0.2); assert.equal(bench.status().full, false); step(4, fwd); assert.ok(maxV < 0.85, 'normal first: ' + maxV); step(1);
    pad.full(true); step(0.1); assert.equal(bench.status().driveSpeed, 4.46); assert.ok(!Object.values(caps).includes(1), 'still low power in Follow');
    step(12, fwd); assert.ok(maxV > 4, 'full speed: ' + maxV.toFixed(2)); assert.equal(caps[1], 1); assert.ok(bench.pose().x < wall - 0.29 - 0.25, 'the wall stop holds: ' + bench.pose().x.toFixed(2));
    step(1.5); assert.equal(caps[1], 0.18, 'low power again when nobody drives by hand'); assert.equal(bench.status().full, true);
    pad.stop(); step(0.1); assert.equal(bench.status().full, false); assert.equal(bench.status().driveSpeed, 0.67); pad.full(true); step(0.1); assert.equal(bench.status().full, false, 'not while stopped');
  });
  test('drive speed: Faster up to full speed eases up (no jolt) and still stops short of a wall far ahead', () => {
    const { createRemotePad } = require('../../robot/pi/remote_pad');
    let t = 0;
    const pad = createRemotePad({ listen: false, now: () => t * 1000 });
    const bus = createFakeSparkBus({ ids: [1, 2, 3, 4, 5, 6, 7, 8] });
    let bench;
    // a wall 25 m ahead in the room; the guard sees it robot-relative
    const guard = () => { const P = bench.pose(), pts = []; for (let y = -3; y <= 3; y += 0.05) pts.push({ x: 25 - P.x, y: y - P.y }); return { pts, ageS: 0 }; };
    bench = createBench({ bus, pad, now: () => t, print: () => {}, follow: () => null, followRoll: true, autoFollow: true, needPage: true, guard, limits: { fullPower: true } });
    const fwd = { kb: true, buttons: { rb: true }, axes: { lx: 0, ly: -1, rx: 0, ry: 0 } };
    let maxV = 0, lastX = 0, maxJump = 0, prevV = 0;
    const step = (n, msg) => { for (let i = 0; i < n; i++) { t += DT; pad.pageSeen(); if (msg) pad.feed(msg); bus.step && bus.step(DT); bench.step();
      const x = bench.pose().x, v = (x - lastX) / DT; lastX = x; maxV = Math.max(maxV, v); maxJump = Math.max(maxJump, Math.abs(v - prevV)); prevV = v; } };
    step(10);
    for (let k = 0; k < 8; k++) pad.driveKey(1);
    step(2, fwd);
    assert.strictEqual(bench.status().driveSpeed, 4.46);
    step(Math.round(14 / DT), fwd);
    const x = bench.pose().x;
    assert.ok(maxV > 4.0, 'reaches full speed: ' + maxV.toFixed(2));
    assert.ok(maxJump < 2.0 * DT * 3, 'eases (no jolt): ' + (maxJump / DT).toFixed(1) + ' m/s^2');
    assert.ok(x < 25 - 0.29 - 0.25 && x > 10, "stopped short of the wall: front at " + (x + 0.29).toFixed(2));
  });
  test('the laptop page STOP button disables until Resume', () => {
    const { createRemotePad } = require('../../robot/pi/remote_pad');
    let t = 0;
    const pad = createRemotePad({ listen: false, now: () => t * 1000 });
    const bus = createFakeSparkBus({ ids: [1, 2, 3, 4, 5, 6, 7, 8] });
    const bench = createBench({ bus, pad, now: () => t, print: () => {}, follow: () => person(0, 2.5), followRoll: true,
      autoFollow: true, guard: () => ({ pts: [], ageS: 0 }) });
    const run = s2 => { for (let i = 0; i < Math.round(s2 / DT); i++) { t += DT; bus.step && bus.step(DT); bench.step(); } };
    run(1); assert.equal(bench.enabled, true, 'hands-free');
    pad.stop(); run(0.2); assert.equal(bench.enabled, false, 'STOP');
    assert.equal(bench.status().stopped, true);
    pad.resume(); run(0.2); assert.equal(bench.enabled, true, 'Resume');
  });
  test('Follow: nobody picked = the wheels stay put; let go of RB = disabled', () => {
    const r = mk(() => ({ state: 'looking', target: null, wheels: [] }));
    const before = r.bench.angles();
    r.pad.buttons.rb = true; r.run(1);
    r.bench.angles().forEach((a, i) => near(a, before[i], 0.02));
    r.pad.buttons.rb = false; r.run(0.2);
    assert.equal(r.bench.enabled, false);
  });
  test('Hands-free Follow: enabled with no controller and no RB, wheels point at you, nothing rolls', () => {
    const bus = createFakeSparkBus({ ids: [1, 2, 3, 4, 5, 6, 7, 8] });
    const pad = fakePad(); pad.connected = false;
    let t = 0;
    const bench = createBench({ bus, pad, now: () => t, print: () => {}, follow: () => person(45), autoFollow: true });
    for (let i = 0; i < Math.round(1.5 / DT); i++) { t += DT; bus.step && bus.step(DT); bench.step(); }
    assert.equal(bench.mode, 'Follow');
    assert.equal(bench.enabled, true);
    bench.angles().forEach(a => near(wrapDeg(a * 180 / Math.PI), 45, 3));
    [1, 3, 5, 7].forEach(id => near(bus.status(id).velocityRpm || 0, 0, 1, 'drive ' + id));
    assert.throws(() => createBench({ bus, pad, now: () => t, follow: () => null, followRoll: true, autoFollow: true }), /wall stop/);
    assert.throws(() => createBench({ bus, pad, now: () => t, autoFollow: true }), /LiDAR/);
  });
  test('Follow without a LiDAR says how to start it and moves nothing', () => {
    const r = mk(null);
    r.pad.buttons.rb = true; r.run(1);
    assert.ok(r.lines.some(l => l.includes('--follow-lidar')));
  });
}

// ---- controller on the laptop (robot/pi/remote_pad.js, 2026-12-23) ----
{
  const { createRemotePad } = require('../../robot/pi/remote_pad');
  const msg = (buttons = {}, axes = {}) => ({ buttons, axes: { lx: 0, ly: 0, rx: 0, ry: 0, ...axes } });
  test('laptop controller: buttons, sticks and once-per-press edges, like xbox.js', () => {
    let t = 0;
    const pad = createRemotePad({ listen: false, now: () => t });
    assert.equal(pad.connected, false, 'nothing yet');
    pad.feed(msg({ rb: true, start: true }, { lx: 0.5, ly: -2 }));
    assert.equal(pad.connected, true);
    assert.equal(pad.button('rb'), true);
    assert.equal(pad.axis('lx'), 0.5);
    assert.equal(pad.axis('ly'), -1, 'clamped');
    assert.equal(pad.pressed('start'), true);
    assert.equal(pad.pressed('start'), false, 'once');
    t += 20; pad.feed(msg({ rb: true, start: true }));
    assert.equal(pad.pressed('start'), false, 'still held: no new press');
  });
  test('laptop controller page: its script parses (2026-12-23: a raw newline broke it, the page showed "Mode: ?")', () => {
    const { PAGE } = require('../../robot/pi/remote_pad');
    const js = PAGE.split('<script>')[1].split('</script>')[0];
    assert.doesNotThrow(() => new Function(js));
    assert.match(js, /fetch\('\/status'/);
  });
  test('laptop controller DEADMAN: no update for 0.3 s = released (RB off, sticks 0); a bad message is refused', () => {
    let t = 0;
    const pad = createRemotePad({ listen: false, now: () => t });
    pad.feed(msg({ rb: true }, { lx: 1 }));
    t += 250; assert.equal(pad.button('rb'), true);
    t += 100; assert.equal(pad.connected, false);
    assert.equal(pad.button('rb'), false);
    assert.equal(pad.axis('lx'), 0);
    assert.equal(pad.feed({ nonsense: 1 }), false);
    assert.equal(pad.connected, false);
  });
  test('laptop controller drives the bench: lost updates disable within 0.3 s', () => {
    let t = 0;
    const bus = createFakeSparkBus({ ids: [1, 2, 3, 4, 5, 6, 7, 8] });
    const pad = createRemotePad({ listen: false, now: () => t * 1000 });
    const bench = createBench({ bus, pad, now: () => t, print: () => {} });
    const step = (held) => { t += DT; if (held !== null) pad.feed(msg({ rb: held })); bus.step && bus.step(DT); bench.step(); };
    pad.feed(msg({ start: true })); step(null); step(false); step(false);
    pad.feed(msg({ start: true })); step(null);   // Joystick
    assert.equal(bench.mode, 'Joystick');
    for (let i = 0; i < 10; i++) step(true);
    assert.equal(bench.enabled, true);
    for (let i = 0; i < 20; i++) step(null);      // updates stop (0.4 s)
    assert.equal(bench.enabled, false);
  });
}

// ---- LiDAR wall stop (2026-12-23) ----
{
  const { guardScale } = require('../../tools/pi_bench');
  const wall = (x0, y0, x1, y1, n = 40) => Array.from({ length: n + 1 }, (_, i) => ({ x: x0 + (x1 - x0) * i / n, y: y0 + (y1 - y0) * i / n }));
  test('wall stop: full speed when clear, slows from 1 m, stops 0.3 m short, only in the direction of travel', () => {
    const half = 0.286;
    const at = d => wall(half + d, -2, half + d, 2);         // a wall d m in front of the front edge
    near(guardScale(at(2), 1, 0, 0).k, 1, 1e-9);
    near(guardScale(at(0.65), 1, 0, 0).k, 0.5, 0.02);
    near(guardScale(at(0.25), 1, 0, 0).k, 0, 1e-9);
    near(guardScale(at(0.25), -1, 0, 0).k, 1, 1e-9, 'backing away is fine');
    near(guardScale(at(0.25), 0, 1, 0).k, 1, 1e-9, 'sideways along it is fine');
    near(guardScale(at(0.25), 0, 0, 1).kw, 1, 1e-9, 'turning: the wall is clear of the corners');
    near(guardScale(at(0.05), 0, 0, 1).kw, 0, 1e-9, 'turning: a corner would hit it');
    near(guardScale(at(0.55), 1, 0, 0, { pad: 0.3 }).k, 0, 1e-9, 'unknown LiDAR place: 0.3 m more margin');
    near(guardScale(wall(-0.2, 0.1, 0.2, 0.1), 1, 0, 0).k, 1, 1e-9, 'points on the robot itself are ignored');
  });
  test('wall stop: things beside the frame are not "in the way" when driving straight past them; diagonal counts the corner', () => {
    const half = 0.286;
    const beside = [{ x: 0, y: half + 0.1 }, { x: 0.2, y: half + 0.05 }];   // a person standing at the left side
    near(guardScale(beside, 1, 0, 0).k, 1, 1e-9, 'forward past them');
    near(guardScale(beside, 0, 1, 0).k, 0, 1e-9, 'driving left into them stops');
    const corner = [{ x: half + 0.5, y: half + 0.5 }];
    const g = guardScale(corner, 1, 1, 0).gap;
    near(g, 0.5 * Math.SQRT2, 0.01, 'diagonal: the corner reaches it first');
    assert.equal(guardScale(corner, 1, 0, 0).gap, null, 'straight forward misses it');
  });
  test('status for the laptop page: mode, enabled, what the sticks do, messages', () => {
    const r = rig();
    let st = r.bench.status();
    assert.equal(st.mode, 'Readout'); assert.equal(st.modeNum, 1); assert.equal(st.enabled, false);
    while (r.bench.mode !== 'Cart') { r.pad.press('start'); r.run(DT); }
    st = r.bench.status();
    assert.equal(st.mode, 'Cart'); assert.match(st.help, /Right stick/);
    assert.ok(st.messages.some(m => m.startsWith('Mode 4/5: Cart')));
    assert.equal(st.wheels.length, 4);
  });
  // 31 Dec: "the bot just hit the leg of the desk and was caught on it": it cleared the corner by 1-2 cm, so it counted as a free way
  test('wall stop: a desk leg that would clear the side by 2 cm is in the way; right beside the frame it may go on along it or away', () => {
    const leg = (x, y) => [{ x, y }];
    near(guardScale(leg(0.5, 0.306), 1, 0, 0).k, 0, 1e-9, 'would brush it'); near(guardScale(leg(0.5, 0.40), 1, 0, 0).k, 1, 1e-9, '11 cm beside it: free');
    near(guardScale(leg(0.1, 0.306), 1, 0, 0).k, 1, 1e-9, 'along it'); near(guardScale(leg(0.1, 0.306), 0, -1, 0).k, 1, 1e-9, 'away'); near(guardScale(leg(0.1, 0.306), 1, 0.3, 0).k, 0, 1e-9, 'into it');
    assert.ok(guardScale(leg(0.1, 0.306), 1, 0, 0).close); assert.equal(guardScale(leg(0.1, 0.5), 1, 0, 0).close, null);
  });
  // the same leg on a real trip: never nearer than 3 cm, and it gets there. dy = how far beside the line it stands
  for (const dy of [0.29, 0.31, 0.33, -0.3, 0.1]) test(`summon past a desk leg ${dy} m beside the line: keeps off it and arrives`, () => {
    const { createRemotePad } = require('../../robot/pi/remote_pad'); let t = 0, bench, least = 9; const lines = [], pad = createRemotePad({ listen: false, now: () => t * 1000 }), bus = createFakeSparkBus({ ids: [1, 2, 3, 4, 5, 6, 7, 8] });
    const pts = () => { const P = bench.pose(), c = Math.cos(P.h), s = Math.sin(P.h), o = []; for (const a of [0, 1, 2, 3, 4, 5, 6, 7]) { const X = 2 + 0.02 * Math.cos(a * 0.785) - P.x, Y = dy + 0.02 * Math.sin(a * 0.785) - P.y; o.push({ x: X * c + Y * s, y: -X * s + Y * c }); } return o; };
    bench = createBench({ bus, pad, now: () => t, print: l => lines.push(l), follow: () => ({ state: 'looking', target: null, people: [] }), followRoll: true, autoFollow: true, needPage: true, guard: () => ({ pts: pts(), ageS: 0, allRound: true }), planner: (a, b) => ({ ok: true, path: [a, b], note: '' }), poseSource: () => bench && bench.pose(), followSpeed: { get: () => 0.4, set: () => {} } });
    const orig = pad.takeGoto; pad.takeGoto = () => { const v = orig(); return v ? { ...v, frame: 'map' } : v; };
    const go = s => { for (let i = 0; i < s / DT; i++) { t += DT; pad.pageSeen(); bus.step(DT); bench.step(); for (const q of pts()) least = Math.min(least, Math.hypot(Math.max(0, Math.abs(q.x) - 0.286), Math.max(0, Math.abs(q.y) - 0.286))); } };
    go(0.4); pad.goto(4, 0); go(40); assert.ok(lines.some(l => l.startsWith('Summon: here')), lines.slice(-4).join(' | ')); assert.ok(least > 0.03, `came to ${(least * 100).toFixed(1)} cm`);
  });
  test('wall stop in Joystick: drives toward a wall, stops before it; no LiDAR data = no driving', () => {
    let t = 0, pts = wall(0.286 + 0.2, -2, 0.286 + 0.2, 2), age = 0;
    const bus = createFakeSparkBus({ ids: [1, 2, 3, 4, 5, 6, 7, 8] });
    const pad = fakePad(), lines = [];
    const bench = createBench({ bus, pad, now: () => t, print: l => lines.push(l), guard: () => ({ pts, ageS: age }) });
    const run = s => { for (let i = 0; i < Math.round(s / DT); i++) { t += DT; bus.step && bus.step(DT); bench.step(); } };
    while (bench.mode !== 'Joystick') { pad.press('start'); run(DT); }
    pad.buttons.rb = true; pad.axes.ly = -1; run(1);      // full stick forward
    [1, 3, 5, 7].forEach(id => near(bus.status(id).velocityRpm || 0, 0, 1, 'drive ' + id));
    assert.ok(lines.some(l => l.startsWith('Wall stop: something 0.20 m in the way (front), stopped')), lines.join('\n'));
    pts = []; run(2);
    assert.ok([1, 3, 5, 7].some(id => Math.abs(bus.status(id).velocityRpm || 0) > 50), 'clear: drives');
    age = 2; run(1.5);
    [1, 3, 5, 7].forEach(id => near(bus.status(id).velocityRpm || 0, 0, 1, 'stale LiDAR ' + id));
    assert.ok(lines.some(l => l.includes('no LiDAR data')));
    pad.buttons.lb = true; run(2);                         // OVERRIDE: drives with no LiDAR data, at half speed
    assert.ok([1, 3, 5, 7].some(id => Math.abs(bus.status(id).velocityRpm || 0) > 50), 'override drives');
    assert.ok(lines.some(l => l.startsWith('WALL STOP OVERRIDDEN')));
    assert.equal(bench.status().override, true);
    pad.buttons.lb = false; run(1.5);
    [1, 3, 5, 7].forEach(id => near(bus.status(id).velocityRpm || 0, 0, 1, 'override off ' + id));
  });
}

(async () => {
  for (const [name, fn] of later) {
    try { await fn(); passed++; console.log('PASS ' + name); } catch (e) { failed++; console.log('FAIL ' + name + ': ' + e.message); }
  }
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exitCode = failed ? 1 : 0;
})();
