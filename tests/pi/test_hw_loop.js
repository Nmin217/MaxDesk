'use strict';
// End to end, no hardware: runtime -> brain in hardware mode -> pi_io -> fake SPARKs -> fake physics with wheel
// slip -> fake LiDAR -> back into the brain.   node tests/pi/test_hw_loop.js
// If any frame, unit or sign is wrong anywhere in the chain, the desk ends up somewhere else or hits a box.
const http = require('http');
const fs = require('fs'), os = require('os'), path = require('path');
const assert = require('node:assert/strict');
process.env.MAXDESK_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'maxdesk-hw-'));
// The brain makes a few random choices (search tie-breaks, noise). A fixed seed makes every run of this file identical.
let seed = 12345;
const SEED_OFFSET = +(process.env.SEED || 0);
const reseed = (n) => { seed = n + SEED_OFFSET; };
Math.random = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
// The planner times itself to decide when to re-plan; on a real clock a busy computer changes the run. Fake clock here.
let fakeMs = 0;
Object.defineProperty(globalThis, 'performance', { value: { now: () => fakeMs }, configurable: true, writable: true });
const { createRuntime } = require('../../robot/pi/runtime');
const { createPiIO, DEFAULT_MODULES } = require('../../robot/pi/pi_io');
const { createFakeSparkBus } = require('../../robot/pi/fake_spark_bus');
const { createFakeWorld, ROOM, PX } = require('./fake_world');
const SW = require('../../robot/pi/swerve');

function stubBridge() {
  const pending = [];
  const server = http.createServer((req, res) => {
    const url = req.url.split('?')[0], send = (c, o) => { const b = JSON.stringify(o); res.writeHead(c, { 'Content-Type': 'application/json' }); res.end(b); };
    if (url === '/v1/health') return send(200, { ok: true });
    if (url === '/v1/sim/poll') return send(200, { commands: pending.splice(0), epoch: 1 });
    let body = ''; req.on('data', c => body += c);
    req.on('end', () => { if (url === '/v1/sim/state') { try { state.last = JSON.parse(body); } catch (_) { /* ignore */ } } if (url === '/v1/sim/map') { try { state.map = JSON.parse(body); } catch (_) { /* ignore */ } } send(200, { ok: true }); });
  });
  const state = { last: null, map: null };
  return new Promise(r => server.listen(0, '127.0.0.1', () => r({ url: `http://127.0.0.1:${server.address().port}`, queue: c => pending.push(c), lastState: () => state.last, lastMap: () => state.map, close: () => new Promise(q => server.close(q)) })));
}

let passed = 0, failed = 0;
async function test(name, fn) { try { await fn(); passed++; console.log('PASS ' + name); } catch (e) { failed++; console.log('FAIL ' + name + ': ' + e.message); } }
const dt = 1 / 60;
const inputs = { estopEngaged: () => false, readCord: () => ({ plugged: false, interlock_on: true }) };

async function rig(worldOpts = {}, { gyro = !!process.env.GYRO } = {}) {
  const bridge = await stubBridge();
  const bus = createFakeSparkBus();
  const world = createFakeWorld({ bus, modules: DEFAULT_MODULES, seed: 1 + SEED_OFFSET, ...worldOpts });
  const io = createPiIO({ bus, inputs, lidar: world.lidar, imu: gyro ? { yaw: () => world.pose.heading - Math.PI / 2 + world.time * 1e-4 } : null });
  const runtime = createRuntime({ io, bridgeUrl: bridge.url, token: 't', statePushMs: 1e12, pollMs: 1e12, nowMs: () => fakeMs, autoLoop: false,
    dataDir: fs.mkdtempSync(path.join(os.tmpdir(), 'maxdesk-hw-')) });   // each test starts with no saved map
  await runtime.start();
  // Like the real loop: the bridge is polled every 100 ms (6 ticks); the runtime stops the wheels if it goes quiet for 2 s.
  let n6 = 0;
  const tick = async (n = 1) => { for (let i = 0; i < n; i++) { world.step(dt); fakeMs += dt * 1000; if (++n6 % 6 === 0) await runtime.pollNow(); await runtime.tickOnce(dt); } };
  const believed = () => { const T = runtime.sim.getState().T; return { x: T.x * PX, y: -T.y * PX }; };
  const err = () => { const b = believed(), p = world.pose; return Math.hypot(b.x - p.x, b.y - p.y); };
  const summon = async (x, y) => { bridge.queue({ type: 'summon', x, y, epoch: 1, id: Math.random() }); await runtime.pollNow(); };
  const done = async () => { runtime.stop(); await bridge.close(); };
  return { bus, world, io, runtime, tick, believed, err, summon, done, queue: c => bridge.queue(c), lastState: () => bridge.lastState(), lastMap: () => bridge.lastMap() };
}

(async () => {
  async function learnThenSummon(gyro, worstLimit) {
    reseed(12345);
    const r = await rig({}, { gyro });
    try {
      await r.tick(120);
      r.runtime.sim.clickLearn();                         // the mapping tour, as the app's "Learn the room" button
      let t = 0, worst = 0;
      for (; t < 400 && (t < 1 || r.runtime.sim.getState().active || r.runtime.sim.getState().parkTh !== null); t += dt) { await r.tick(); worst = Math.max(worst, r.err()); }
      const learnSec = Math.round(t), learnWorst = worst;
      // The app's room plan comes from the Pi's own map (it used to be the bridge's idle practice room: ~a quarter seen).
      await r.runtime.pushStateNow();
      const m = r.lastMap();
      assert.ok(m && m.rows.length === m.gh && m.rows[0].length === m.gw && m.width_m > 0, 'the Pi sent its room map');
      const cells = m.rows.join(''), seenPart = (cells.length - cells.split('.').length + 1) / cells.length;
      assert.ok(seenPart > 0.6, `after learning, most of the room is on the plan (${Math.round(seenPart * 100)} % seen)`);
      assert.ok(cells.includes('#'), 'walls/furniture on the plan');
      await r.tick(120);
      await r.summon(14, 8.6);
      worst = 0;
      for (t = 0; t < 150 && (t < 1 || r.runtime.sim.getState().active || r.runtime.sim.getState().parkTh !== null); t += dt) { await r.tick(); worst = Math.max(worst, r.err()); }
      const ex = r.runtime.sim.getExtras(), p = r.world.pose, toUser = Math.hypot(p.x - 14, p.y + 8.6);
      console.log(`    learn the room: ${learnSec} s, worst ${(learnWorst * 100).toFixed(0)} cm | summon: ${Math.round(t)} s, ${ex.trips[0].outcome}, ` +
        `${toUser.toFixed(2)} m from the user, worst ${(worst * 100).toFixed(0)} cm, end ${(r.err() * 100).toFixed(0)} cm, contacts ${r.world.contacts}`);
      assert.equal(ex.trips[0].outcome, 'arrived');
      assert.ok(toUser > 0.9 && toUser < 2.0, 'parked next to the user');
      assert.equal(r.world.contacts, 0, 'no contact');
      assert.ok(worst < worstLimit && r.err() < 0.08, `worst ${(worst * 100).toFixed(0)} cm: limit ${worstLimit * 100} cm`);
    } finally { await r.done(); }
  }

  // Limits from runs over several seeds (see robot/pi/README.md): without a gyro the heading creeps between LiDAR
  // corrections (worst 4-32 cm on a summon); with one it stays within ~10 cm.
  await test('the real-life sequence on fake hardware, no gyro: Learn the room, then summon: arrives, no contact, under 40 cm', () => learnThenSummon(false, 0.40));
  await test('the same with a gyro: under 15 cm the whole way', () => learnThenSummon(true, 0.15));

  async function firstTrip(gyro, worstLimit, slip) {
    reseed(12345);
    const r = await rig(slip ? { slip } : {}, { gyro });
    try {
      await r.tick(120);                                  // 2 s at the dock: first scans map the room
      await r.summon(14, 8.6);                            // the user, metres on the floor plan (y down)
      let t = 0, worst = 0;
      for (; t < 150 && (t < 1 || r.runtime.sim.getState().active || r.runtime.sim.getState().parkTh !== null); t += dt) { await r.tick(); worst = Math.max(worst, r.err()); }
      const ex = r.runtime.sim.getExtras(), p = r.world.pose;
      const toUser = Math.hypot(p.x - 14, p.y + 8.6);
      console.log(`    ${Math.round(t)} s, ended ${ex.trips[0] && ex.trips[0].outcome}, ${toUser.toFixed(2)} m from the user, ` +
        `position error worst ${(worst * 100).toFixed(0)} cm / end ${(r.err() * 100).toFixed(0)} cm, contacts ${r.world.contacts}`);
      assert.equal(r.world.contacts, 0, 'no contact');
      // On a first trip the LiDAR correction only trusts map marks at least 8 s old (what keeps bump recovery safe),
      // so there is less to match against; if error ever left ghost marks that block the last metre, the desk must
      // stop and say so ("Boxed in"), never push on.
      if (worstLimit) assert.ok(worst < worstLimit, `worst ${(worst * 100).toFixed(0)} cm: limit ${worstLimit * 100} cm`);
      assert.ok(r.err() < 0.10, 'accurate on arrival');
      assert.ok(['arrived', 'blocked'].includes(ex.trips[0].outcome), 'arrives, or stops and says so');
      if (ex.trips[0].outcome === 'blocked') assert.match(ex.alert_text, /boxed in/i);
    } finally { await r.done(); }
  }

  // An unknown room (no saved map). Measured over seeds, worst error at any moment: no gyro 35-37 cm, gyro 17 cm;
  // heavy slip (5% + 1.7 deg/m heading creep): no gyro 100-125 cm, gyro 39-41 cm. Every run arrived with no contact
  // and ended within ~7 cm. See robot/pi/README.md ("How accurate is it").
  await test('first trip into an unknown room, no gyro: no contact, arrives or stops with a message, under 45 cm', () => firstTrip(false, 0.45));
  await test('first trip into an unknown room, gyro: under 25 cm', () => firstTrip(true, 0.25));
  const heavy = { scale: 0.05, yawPerM: 0.03 };
  await test('heavy wheel slip, gyro: under 50 cm, arrives, no contact', () => firstTrip(true, 0.50, heavy));
  await test('heavy wheel slip, no gyro: badly off mid-trip but still no contact and accurate on arrival', () => firstTrip(false, null, heavy));

  // The open bay on the side you sit at is the desk's back (-x). Put things there, in the room, at the start position.
  const START = { x: 85 * PX, y: -95 * PX, heading: Math.PI / 2 };
  const atDesk = (dx, dy, r) => { const f = SW.robotToField(dx, dy, START.heading); return { x: START.x + f.vx, y: START.y + f.vy, r }; };
  // The chair: a bare gas column, 5 cm (bay_watch.js). It was 6 cm, half a cm under the 6.5 cm "columnMax": from the
  // new frame's LiDAR spots (frames.js, on the corner modules) that read 6.2-6.6 cm and the desk, playing safe, saw a leg.
  const COLUMN = atDesk(-0.20, 0, 0.025), LEGS = [atDesk(-0.30, 0.12, 0.055), atDesk(-0.30, -0.12, 0.055)];
  // rays: 500 = the RPLIDAR C1's points per turn. Bay watch measures widths from the angle an object covers, so the
// fake LiDAR must be as fine as the real one (at 180 a 6 cm column read up to 6.6 cm and looked like a shin).
const withThings = (circs, rects = []) => ({ rays: 500, room: { ...ROOM, circs: [...ROOM.circs, ...circs], rects: [...ROOM.rects, ...rects] } });
  const moved = (r) => Math.hypot(r.world.pose.x - START.x, r.world.pose.y - START.y);

  await test('the app gets live LiDAR dots for the plan from the Pi, placed inside the room; a normal stick release is not "input lost"', async () => {
    const r = await rig();
    try {
      await r.tick(60); await r.runtime.pushStateNow();
      const st = r.lastState(), p = st.pose;
      assert.ok(Array.isArray(st.lidar) && st.lidar.length > 50 && st.lidar.length <= 260, `dots sent (${st.lidar && st.lidar.length})`);
      for (const d of st.lidar) {   // each dot where the app will draw it: desk centre + range along heading + angle
        const a = p.theta + d.angle * Math.PI / 180, x = p.x + Math.cos(a) * d.range, y = p.y + Math.sin(a) * d.range;
        assert.ok(x > -0.1 && x < 16.1 && y > -0.1 && y < 10.1, `dot at (${x.toFixed(2)}, ${y.toFixed(2)}) is outside the 16 x 10 m room`);
      }
      // Drive, let go (the app sends one stop, then nothing), wait past the 750 ms deadman.
      r.queue({ type: 'drive', x: 0, y: 0.5, turn: 0, speed: 0.3 }); await r.runtime.pollNow(); await r.tick(30);
      assert.match(r.runtime.sim.getStatusText(), /^Manual drive$/, 'no "(simulation)" on the real desk');
      r.queue({ type: 'drive', x: 0, y: 0, turn: 0, speed: 0.3 }); await r.runtime.pollNow(); await r.tick(5);
      await new Promise(q => setTimeout(q, 900)); await r.tick(5);
      assert.equal(r.runtime.sim.getStatusText(), 'Manual drive: stopped');
    } finally { await r.done(); }
  });

  await test('you standing on the dock (the LiDARs see you): Return to the dock stops short of you, no contact', async () => {
    const r = await rig();
    try {
      await r.tick(60); await r.summon(7, 4.5);
      for (let t = 0; t < 60 && (t < 1 || r.runtime.sim.getState().active || r.runtime.sim.getState().parkTh !== null); t += dt) await r.tick();
      assert.ok(moved(r) > 2, 'went out into the room first');
      r.world.setPerson({ x: START.x, y: START.y });       // you, standing right where it docks
      r.runtime.sim.clickBack();
      let closest = Infinity;
      for (let t = 0; t < 40; t += dt) { await r.tick(); closest = Math.min(closest, Math.hypot(r.world.pose.x - START.x, r.world.pose.y - START.y)); }
      assert.equal(r.world.contacts, 0, 'never touched you');
      assert.ok(closest > 0.5, `stopped short of you (centre came within ${closest.toFixed(2)} m)`);
      assert.match(r.runtime.sim.getStatusText(), /dock|Safety hold|No safe path|waiting/i, 'says why it is not docking');
    } finally { await r.done(); }
  });

  await test('summoned while standing right beside the desk: it does not turn on the spot (a corner would swing into you)', async () => {
    const r = await rig();
    try {
      await r.tick(60);
      const h0 = r.world.pose.heading;
      await r.summon(START.x + 0.7, -START.y);            // 0.7 m to the side of the desk's centre (its corners sweep 0.72 m)
      await r.tick(240);
      assert.ok(Math.abs(r.world.pose.heading - h0) < 0.05, `turned ${((r.world.pose.heading - h0) * 180 / Math.PI).toFixed(0)} deg`);
      assert.ok(moved(r) < 0.05, `moved ${moved(r).toFixed(2)} m`);
      assert.match(r.runtime.sim.getStatusText(), /right beside the desk/);
    } finally { await r.done(); }
  });

  await test('bay: someone sitting at the desk: a summon never moves it and the app says why', async () => {
    const r = await rig(withThings([COLUMN, ...LEGS]));
    try {
      await r.tick(120); await r.summon(14, 8.6); await r.tick(360);
      assert.ok(moved(r) < 0.02, `moved ${moved(r).toFixed(3)} m`);
      const ex = r.runtime.sim.getExtras();
      assert.equal(r.runtime.sim.getState().active, false, 'trip refused');
      assert.match(ex.alert_text, /Someone is at the desk/);
      assert.ok(!ex.trips[0] || ex.trips[0].outcome === 'person', 'refused before starting, or logged as "someone at the desk"');
    } finally { await r.done(); }
  });

  await test('bay: an empty chair pushed in: the desk slides straight out from over it, then carries on with the trip', async () => {
    const r = await rig(withThings([COLUMN]));
    try {
      await r.tick(120); await r.summon(14, 8.6);
      const p0 = r.world.pose;
      await r.tick(Math.round(1.5 / dt));
      const fwd = (r.world.pose.x - p0.x) * Math.cos(START.heading) + (r.world.pose.y - p0.y) * Math.sin(START.heading);
      const side = -(r.world.pose.x - p0.x) * Math.sin(START.heading) + (r.world.pose.y - p0.y) * Math.cos(START.heading);
      assert.ok(fwd > 0.08, `should be moving straight away from the chair (forward ${fwd.toFixed(3)} m)`);
      assert.ok(Math.abs(side) < 0.03, `no sideways sweep of the chair (${side.toFixed(3)} m)`);
      assert.ok(Math.abs(r.world.pose.heading - p0.heading) < 0.05, 'no turning while over the chair');
      await r.tick(Math.round(6 / dt));
      assert.ok(r.runtime.sim.getState().active || r.runtime.sim.getExtras().trips.length, 'trip carried on');
      assert.doesNotMatch(r.runtime.sim.getExtras().alert_text || '', /chair/i);
      assert.ok(moved(r) > 0.6, `desk got going after clearing the chair (${moved(r).toFixed(2)} m)`);
    } finally { await r.done(); }
  });

  await test('bay: chair pushed in and driving by hand: only moves straight away from the chair happen', async () => {
    const r = await rig(withThings([COLUMN]));
    try {
      await r.tick(120);
      const h = START.heading, c = Math.cos(h), sn = Math.sin(h);
      let away = 0, movedOn = 0;
      for (const [x, y, turn] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1]]) {
        const p0 = r.world.pose;
        for (let i = 0; i < 60; i++) { r.queue({ type: 'drive', x, y, turn, speed: 0.4, epoch: 1 }); await r.tick(); }
        const dx = r.world.pose.x - p0.x, dy = r.world.pose.y - p0.y;
        const fwd = c * dx + sn * dy, side = -sn * dx + c * dy, dth = Math.abs(SW.wrapAngle(r.world.pose.heading - p0.heading));
        assert.ok(fwd > -0.01, `moved toward the chair (${fwd.toFixed(3)} m) on command ${[x, y, turn]}`);
        assert.ok(Math.abs(side) < 0.02 + 0.3 * Math.max(0, fwd), `swept sideways (${side.toFixed(3)} m) on command ${[x, y, turn]}`);
        assert.ok(dth < 0.03, `turned (${dth.toFixed(3)} rad) on command ${[x, y, turn]}`);
        if (fwd > 0.05) away++;
        if (Math.hypot(dx, dy) > 0.01 || dth > 0.01) movedOn++;
        for (let i = 0; i < 30; i++) { r.queue({ type: 'drive', x: 0, y: 0, turn: 0, speed: 0.4, epoch: 1 }); await r.tick(); }
      }
      assert.ok(away >= 1, 'driving straight away from the chair must still work');
      assert.equal(movedOn, 1, 'only the straight-away command moves it; the other four hold (no automatic back-out while driving by hand)');
    } finally { await r.done(); }
  });

  await test('bay: chair pushed in and something right behind the desk: stays put and asks for the chair to be pulled out', async () => {
    const f = SW.robotToField(0.36 + 0.25, 0, START.heading);
    const box = { x0: START.x + f.vx - 0.5, x1: START.x + f.vx + 0.5, y0: START.y + f.vy - 0.05, y1: START.y + f.vy + 0.05 };
    const r = await rig(withThings([COLUMN], [box]));
    try {
      await r.tick(120); await r.summon(14, 8.6); await r.tick(240);
      assert.ok(moved(r) < 0.03, `moved ${moved(r).toFixed(3)} m`);
      assert.match(r.runtime.sim.getExtras().alert_text, /no room to back away/);
    } finally { await r.done(); }
  });

  // Four RPLIDAR-style units (lidar_bus.js DESK_LIDARS at odd mountings: clockwise angles, two hung upside down under
  // the desk top) feeding the brain through the real lidar_bus maths. extraRects: objects added to the room.
  async function fourLidars({ extraRects = [], upper = true } = {}) {
    reseed(12345);
    const { createLidarBus, DESK_LIDARS } = require('../../robot/pi/lidar_bus');
    const bridge = await stubBridge();
    const bus = createFakeSparkBus();
    const all = DESK_LIDARS.map((u, i) => ({ ...u, yaw: [0.3, -2.0, 1.1, 2.6][i], z: u.layer === 'low' ? 0.25 : 0.70 }));
    const units = upper ? all : all.filter(u => u.layer === 'low');
    const world = createFakeWorld({ bus, modules: DEFAULT_MODULES, seed: 1 + SEED_OFFSET, units, room: { ...ROOM, rects: [...ROOM.rects, ...extraRects] } });
    const lidar = createLidarBus({ units, spawnImpl: null });
    const io = createPiIO({ bus, inputs, lidar });
    const runtime = createRuntime({ io, bridgeUrl: bridge.url, token: 't', statePushMs: 1e12, pollMs: 1e12, nowMs: () => fakeMs, autoLoop: false,
      dataDir: fs.mkdtempSync(path.join(os.tmpdir(), 'maxdesk-hw-')) });
    await runtime.start();
    let n6 = 0;
    const tick = async (n = 1) => { for (let i = 0; i < n; i++) { world.step(dt); fakeMs += dt * 1000;
      const sc = world.takeUnitScans(); if (sc) for (const m of sc) lidar._line(JSON.stringify(m));
      if (++n6 % 6 === 0) await runtime.pollNow(); await runtime.tickOnce(dt); } };
    try {
      await tick(120);
      const delivering = { low: lidar.read().rays.length, upper: upper ? lidar.readUpper().rays.length : 0 };
      runtime.sim.clickLearn();
      for (let t = 0; t < 400 && (t < 1 || runtime.sim.getState().active || runtime.sim.getState().parkTh !== null); t += dt) await tick();
      const learnContacts = world.contacts;
      bridge.queue({ type: 'summon', x: 14, y: 8.6, epoch: 1, id: 'lb' }); await runtime.pollNow();
      for (let t = 0; t < 150 && (t < 1 || runtime.sim.getState().active || runtime.sim.getState().parkTh !== null); t += dt) await tick();
      const ex = runtime.sim.getExtras(), p = world.pose, toUser = Math.hypot(p.x - 14, p.y + 8.6);
      const T = runtime.sim.getState().T, err = Math.hypot(T.x * PX - p.x, -T.y * PX - p.y);
      const r = { delivering, outcome: ex.trips[0] && ex.trips[0].outcome, toUser, err, learnContacts, contacts: world.contacts };
      console.log(`    ${upper ? '4 LiDARs' : 'low pair only'}${extraRects.length ? ', tabletop in the way' : ''}: ${r.outcome}, ${toUser.toFixed(2)} m from the user, end error ${(err * 100).toFixed(0)} cm, contacts ${r.learnContacts} learning / ${r.contacts} total`);
      return r;
    } finally { runtime.stop(); await bridge.close(); }
  }
  await test('the app gets each LiDAR\'s own status (real desk): one late, one never heard, error text; fake-world LiDAR = no list', async () => {
    const { createLidarBus, DESK_LIDARS } = require('../../robot/pi/lidar_bus');
    const bridge = await stubBridge();
    const bus = createFakeSparkBus();
    const units = DESK_LIDARS.map(u => u.name === 'low_fl' ? { ...u, ignore: [[80, 100]] } : u);
    const lidar = createLidarBus({ units, spawnImpl: null });
    const io = createPiIO({ bus, inputs, lidar });
    const runtime = createRuntime({ io, bridgeUrl: bridge.url, token: 't', statePushMs: 1e12, pollMs: 1e12, nowMs: () => fakeMs, autoLoop: false,
      dataDir: fs.mkdtempSync(path.join(os.tmpdir(), 'maxdesk-hw-')) });
    await runtime.start();
    try {
      const scan = n => Array.from({ length: n }, (_, i) => [i * 360 / n, 2]);
      lidar._line(JSON.stringify({ unit: 'low_br', pts: scan(300) }));            // low_br: 0.8 s before the others = late
      fakeMs += 800;
      lidar._line(JSON.stringify({ unit: 'low_fl', pts: scan(360) }));            // 21 of its 360 points (80..100 deg) are ignored
      lidar._line(JSON.stringify({ unit: 'high_bl', pts: scan(200) }));
      lidar._line(JSON.stringify({ unit: 'high_fr', error: 'cannot open /dev/lidar_high_fr' }));   // never sent a scan
      fakeMs += 50;
      await runtime.tickOnce(dt);
      await runtime.pushStateNow();
      const sf = bridge.lastState().safety;
      assert.ok(Array.isArray(sf.lidars) && sf.lidars.length === 4, 'four units listed');
      const by = Object.fromEntries(sf.lidars.map(u => [u.name, u]));
      assert.deepEqual([by.low_fl.layer, by.high_fr.layer], ['low', 'high']);
      assert.ok(by.low_fl.ms >= 0 && by.low_fl.ms <= 300, `low_fl ${by.low_fl.ms} ms`);
      assert.ok(by.low_br.ms > 300 && by.low_br.ms < 2000, `low_br ${by.low_br.ms} ms (late)`);
      assert.equal(by.high_fr.ms, -1, 'never heard');
      assert.equal(by.high_fr.error, 'cannot open /dev/lidar_high_fr');
      assert.deepEqual([by.low_fl.points, by.low_fl.ignored], [360, 21]);
      assert.equal(by.low_br.error, null);
      assert.ok('lidar_ms' in sf && 'upper_lidar_ms' in sf, 'the old fields are still sent');
      // The 3D view's points: each from its own unit's spot, at its own range (every scan point here is 2 m away).
      const lv = bridge.lastState().lidar_view;
      assert.ok(Array.isArray(lv) && lv.length > 100, `lidar_view sent (${lv && lv.length})`);
      assert.ok(lv.some(q => q.layer === 'low') && !lv.some(q => q.layer === 'high'), 'floor points; no desk-top points while high_fr has never sent (same rule as the safety code)');
      assert.ok(lv.every(q => Number.isFinite(q.angle) && Math.abs(q.range - 2) < 0.05 && Math.hypot(q.ox, q.oy) > 0.3), 'range from the unit, unit offset given');
    } finally { runtime.stop(); await bridge.close(); }
    // The fake world's LiDAR has no per-unit status: the field is left out, as for the simulator.
    const r = await rig();
    try {
      await r.tick(30); await r.runtime.pushStateNow();
      const s2 = r.lastState().safety;
      assert.ok(s2 && !('lidars' in s2), 'no lidars field without per-unit status');
    } finally { await r.done(); }
  });

  // A legless tabletop 60-78 cm up, right across the summon route: the floor-level LiDARs see nothing of it.
  const TABLETOP = { x0: 9.4, x1: 10.6, y0: -4.6, y1: -3.8, z0: 0.60, z1: 0.78 };

  await test('the real LiDAR maths: four RPLIDAR-style units (clockwise angles, two hung upside down) through lidar_bus: learn + summon arrive', async () => {
    const r = await fourLidars();
    assert.ok(r.delivering.low > 200 && r.delivering.upper > 200, 'both layers delivering');
    assert.equal(r.outcome, 'arrived');
    assert.ok(r.err < 0.08, `end error ${(r.err * 100).toFixed(0)} cm`);
    assert.equal(r.contacts, 0);
  });

  await test('tables: a tabletop at desk height across the route: the LiDARs under the desk top get it round with no contact', async () => {
    const r = await fourLidars({ extraRects: [TABLETOP] });
    assert.equal(r.contacts, 0, 'no contact while learning or summoning');
    assert.equal(r.outcome, 'arrived');
  });

  await test('tables (control): the same tabletop with only the floor-level LiDARs: the desk hits it', async () => {
    const r = await fourLidars({ extraRects: [TABLETOP], upper: false });
    assert.ok(r.contacts > 0, 'without the upper LiDARs the tabletop is invisible, so this test can tell the difference');
  });

  await test('LiDAR unplugged mid-trip: wheels hold within 0.3 s, trip ends after 2 s with a plain message', async () => {
    const r = await rig();
    try {
      await r.tick(120); await r.summon(14, 8.6); await r.tick(240);
      assert.ok(r.runtime.sim.getState().active, 'under way');
      r.world.stopScans();
      await r.tick(Math.round(0.45 / dt));
      assert.ok(!r.bus.truth(1).enabled, 'SPARKs disabled');
      const p0 = r.world.pose; await r.tick(60); const p1 = r.world.pose;
      assert.ok(Math.hypot(p1.x - p0.x, p1.y - p0.y) < 0.02, 'not moving');
      await r.tick(150);
      const ex = r.runtime.sim.getExtras();
      assert.equal(r.runtime.sim.getState().active, false); assert.equal(ex.trips[0].outcome, 'hardware');
      assert.match(ex.hardware.problem, /LiDAR not sending data/);
    } finally { await r.done(); }
  });

  await test('a SPARK unplugged mid-trip: stops, trip ends as a hardware problem naming the module', async () => {
    const r = await rig();
    try {
      await r.tick(120); await r.summon(14, 8.6); await r.tick(240);
      r.bus.setFault(3, 'unplugged');
      await r.tick(60);
      const ex = r.runtime.sim.getExtras();
      assert.equal(r.runtime.sim.getState().active, false);
      assert.match(ex.hardware.problem, /FR not answering on CAN/);
      assert.ok(!r.bus.truth(1).enabled, 'everything disabled');
    } finally { await r.done(); }
  });

  const fs2 = require('fs');
  const bbFiles = (r) => r.runtime.blackBox.saved.map(f => JSON.parse(fs2.readFileSync(f, 'utf8')));

  await test('black box: a jammed wheel mid-trip saves one file naming the module, with the current spike and the stop', async () => {
    reseed(12345);
    const r = await rig();
    try {
      await r.tick(120); await r.summon(14, 8.6); await r.tick(300);
      r.bus.setFault(7, 'jammed');                       // RR drive
      await r.tick(Math.round(7 / dt));                  // jam caught in ~0.5 s, then 5 s more recording
      const files = bbFiles(r);
      assert.equal(files.length, 1, 'one incident, one file');
      const d = files[0];
      assert.match(d.reason, /RR wheel can't turn/);
      const before = d.samples.filter(x => x.t < d.trigger_t), afterT = d.samples.filter(x => x.t > d.trigger_t);
      assert.ok(before.some(x => x.out === 'drive'), 'was driving before');
      assert.ok(afterT.every(x => x.out !== 'drive'), 'never drove after');
      const rrAmps = d.samples.filter(x => Math.abs(x.t - d.trigger_t) < 0.6).map(x => x.m.find(m => m[0] === 'RR')[4]);
      assert.ok(Math.max(...rrAmps) > 20, 'RR current spike recorded: ' + Math.max(...rrAmps));
      assert.ok(d.keyframes.length > 5 && d.keyframes[0].points.length > 50, 'LiDAR snapshots');
      assert.ok(d.events.some(e => /Driving to you/.test(e.text)), 'status messages recorded');
      console.log(`    ${d.samples.length} samples over ${(d.samples[d.samples.length - 1].t - d.samples[0].t).toFixed(1)} s, ${d.keyframes.length} LiDAR snapshots, ${d.events.length} events, ${(JSON.stringify(d).length / 1024).toFixed(0)} KB`);
    } finally { await r.done(); }
  });

  await test('black box: the LiDAR going quiet saves a file saying so', async () => {
    reseed(12345);
    const r = await rig();
    try {
      await r.tick(120); await r.summon(14, 8.6); await r.tick(240);
      r.world.stopScans();
      await r.tick(Math.round(6 / dt));
      const files = bbFiles(r);
      assert.equal(files.length, 1); assert.equal(files[0].reason, 'LiDAR stopped sending');
      assert.ok(files[0].samples.some(x => x.out === 'stop:lidar old'));
    } finally { await r.done(); }
  });

  await test('black box: "save what just happened" from the app', async () => {
    reseed(12345);
    const r = await rig();
    try {
      await r.tick(300);
      r.queue({ type: 'blackbox', epoch: 1, id: 99 }); await r.tick(Math.round(5.5 / dt));
      const files = bbFiles(r);
      assert.equal(files.length, 1); assert.equal(files[0].reason, 'saved from the app');
    } finally { await r.done(); }
  });

  console.log(`\n${passed} passed, ${failed} failed`);
  process.exitCode = failed ? 1 : 0;
})();
