#!/usr/bin/env node
'use strict';
/**
 * Dry run: the whole desk software, in real time, against pretend motors and a pretend room. For checking that a
 * computer (the Raspberry Pi) is fast enough before any CAN adapter or motor is connected.
 *
 *   node tools/pi_dry_run.js            run until Ctrl+C, report every 10 s
 *   node tools/pi_dry_run.js --seconds 60
 *   node tools/pi_dry_run.js --no-demo      don't drive by itself (use the phone)
 *   node tools/pi_dry_run.js --frame current   the earlier 48 x 30 in frame (robot/pi/frames.js); default: new
 *   node tools/pi_dry_run.js --no-demo --real-lidar /dev/ttyUSB0
 *        + ONE REAL LiDAR (bench, 2026-12-11) as a model of the whole desk (tools/bench_lidar.js): what it sees
 *        within --real-lidar-range m (default 1.2) in a direction (its 0-degree mark = the desk's front) is placed that
 *        far beyond the desk's edge in that direction, as a live obstacle (the "upper" layer: planned around and
 *        checked against the path, never stored on the map or used to find the desk's position, so the real room
 *        doesn't fight the pretend one). Hold a hand on the side of the LiDAR the wheels are rolling toward: it stops.
 *        If the real LiDAR goes quiet the desk stops (as for a dead upper LiDAR). --real-lidar sim = a pretend one.
 *        Something it sees in the same spot for 1 s is also drawn on the room map as a wall (the planner then routes
 *        round it); the pretend room's LiDAR doesn't erase those. --real-lidar-no-map: live obstacle only.
 *
 * It starts the bridge (the phone app's server, port 8787), then the Pi runtime with pi_io.js on the fake SPARK bus
 * and the fake room from the tests. Open the address the bridge prints on your phone, pair, and summon: the pretend
 * desk drives through the real stack. The room starts unknown every run: the map is learned as the LiDAR sees it. Every 10 s it reports how long each 60 Hz control step took (it has 16.7 ms),
 * how late the steps started, CPU use and memory.
 */
const path = require('path');
const fs = require('fs');
const os = require('os');
const { spawn } = require('child_process');
const http = require('http');
const root = path.join(__dirname, '..');
const { createRuntime } = require(path.join(root, 'robot/pi/runtime'));
const { createPiIO, DEFAULT_MODULES } = require(path.join(root, 'robot/pi/pi_io'));
const { createFakeSparkBus } = require(path.join(root, 'robot/pi/fake_spark_bus'));
const { createFakeWorld } = require(path.join(root, 'tests/pi/fake_world'));
const { createLidarBus } = require(path.join(root, 'robot/pi/lidar_bus'));
const { skinRays } = require(path.join(root, 'tools/bench_lidar'));
const { getFrame } = require(path.join(root, 'robot/pi/frames'));
const { rectModules } = require(path.join(root, 'robot/pi/swerve'));

const arg = (name, dflt) => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : dflt; };
const REAL_LIDAR = arg('--real-lidar', ''), REAL_RANGE = +arg('--real-lidar-range', 1.2), REAL_MAP = !process.argv.includes('--real-lidar-no-map');
const FRAME = getFrame(arg('--frame', undefined));
const MODULES = (() => { const p = rectModules(FRAME.wheelbase, FRAME.trackWidth); return DEFAULT_MODULES.map((m, i) => ({ ...m, ...p[i] })); })();
const SECONDS = +arg('--seconds', 0), PORT = +arg('--port', 8787), HZ = 60, DT = 1 / HZ, DEMO = !process.argv.includes('--no-demo');

function waitForBridge(tries = 100) {
  return new Promise((resolve, reject) => {
    const once = () => http.get({ host: '127.0.0.1', port: PORT, path: '/v1/health' }, r => { r.resume(); resolve(); })
      .on('error', () => (--tries > 0 ? setTimeout(once, 100) : reject(new Error('bridge did not start'))));
    once();
  });
}

(async () => {
  console.log('Frame: ' + FRAME.label + '. Starting the bridge on port ' + PORT + '...');
  const bridge = spawn(process.execPath, [path.join(root, 'bridge/bridge_sim.js')], { env: { ...process.env, PORT: String(PORT) }, stdio: ['ignore', 'inherit', 'inherit'] });
  bridge.on('exit', code => { console.log('Bridge stopped (' + code + ').'); process.exit(1); });
  await waitForBridge();

  const bus = createFakeSparkBus({ logLimit: 2000 });   // keep memory flat on long runs
  const world = createFakeWorld({ bus, modules: MODULES, sensors: FRAME.lidars.filter(u => u.layer === 'low').map(u => [u.x, u.y]) });
  let lidar = world.lidar, real = null;
  if (REAL_LIDAR) {
    real = createLidarBus({ units: [{ name: 'real', port: REAL_LIDAR, layer: 'high', x: 0, y: 0, yaw: 0, upsideDown: false }],
      sim: REAL_LIDAR === 'sim', log: m => console.log(m) });
    lidar = {
      read: () => world.lidar.read(),
      readUpper: () => {
        const u = real.readUpper();
        return u && { ...u, rays: skinRays(u.rays, REAL_RANGE) };
      },
      units: () => real.units()
    };
    console.log(`Real LiDAR on ${REAL_LIDAR}: a model of the desk (0-degree mark = its front); what it sees within ${REAL_RANGE} m is that far from the desk's edge.`);
  }
  const io = createPiIO({ bus, lidar, modules: MODULES, inputs: { estopEngaged: () => false, readCord: () => ({ plugged: false, interlock_on: true }) } });
  // The runtime reads the bridge's pairing key from the same folder; we drive its loop ourselves to time each step.
  // The pretend room's map goes in a new empty folder each run, never in ~/.maxdesk: there it would be loaded again next
  // time (obstacles on the map before the LiDAR has seen them) and by the real desk. The pairing key stays in ~/.maxdesk.
  const keyDir = process.env.MAXDESK_DATA_DIR || path.join(os.homedir(), '.maxdesk');
  let token = process.env.SUMMON_TOKEN || '';
  if (!token) try { token = fs.readFileSync(path.join(keyDir, 'bridge-token.txt'), 'utf8').trim(); } catch (_) {}
  const mapDir = fs.mkdtempSync(path.join(os.tmpdir(), 'maxdesk-dryrun-'));
  // The Wheel problems history is kept in ~/.maxdesk (not the throw-away map folder), so it survives restarts.
  // Pretend people for follow mode (2026-12-11), in app metres (x right, y down). "You" walk at 1 m/s to where the app's
  // "Move me" puts you (a real walk, so the LiDAR tracker can follow); strangers wander near you at 0.6 m/s.
  let me = null, meTo = null, strangers = [];
  const clampRoom = p => ({ x: Math.max(0.5, Math.min(15.5, p.x)), y: Math.max(0.5, Math.min(9.5, p.y)) });
  function onSimCommand(c) {
    // Not following: you are put there at once. Following: you walk there.
    if (c.type === 'sim_me' && Number.isFinite(+c.x) && Number.isFinite(+c.y)) { meTo = clampRoom({ x: +c.x, y: +c.y }); if (!me || !rt.followOn) { me = { ...meTo }; meTo = null; } }
    if (c.type === 'sim_strangers') {
      const n = Math.max(0, Math.min(4, c.n | 0)), base = me || { x: 4, y: 4 };
      strangers = Array.from({ length: n }, (_, i) => {
        const a = (i + 0.5) * 2 * Math.PI / n, home = clampRoom({ x: base.x + 1.3 * Math.cos(a), y: base.y + 1.3 * Math.sin(a) });
        return { ...home, home, to: null, waitS: 1 + i };
      });
    }
  }
  function walkPeople(dt) {
    // People walk round the desk (keep 1.1 m from its centre), as real people do: a step that would go closer
    // slides along the circle instead.
    const T = rt.sim.getState().T, desk = { x: T.x * 0.02, y: T.y * 0.02 }, KEEP = 1.1;
    const toward = (p, to, v) => {
      const d = Math.hypot(to.x - p.x, to.y - p.y); if (d <= v * dt) { p.x = to.x; p.y = to.y; return true; }
      let ux = (to.x - p.x) / d, uy = (to.y - p.y) / d;
      const rx = p.x - desk.x, ry = p.y - desk.y, r = Math.hypot(rx, ry);
      if (r < KEEP + 0.15 && r > 1e-6) {
        const nx = rx / r, ny = ry / r, inward = ux * nx + uy * ny;
        if (inward < 0) { ux -= inward * nx; uy -= inward * ny; const m = Math.hypot(ux, uy); if (m < 0.2) { ux = -ny; uy = nx; } else { ux /= m; uy /= m; } }
      }
      p.x += ux * v * dt; p.y += uy * v * dt;
      const r2 = Math.hypot(p.x - desk.x, p.y - desk.y);
      if (r2 < KEEP && r2 > 1e-6) { p.x = desk.x + (p.x - desk.x) / r2 * KEEP; p.y = desk.y + (p.y - desk.y) / r2 * KEEP; }   // the desk moved into them: step back
      return false;
    };
    if (me && meTo && toward(me, meTo, 1.0)) meTo = null;
    for (const s of strangers) {
      if (s.waitS > 0) { s.waitS -= dt; continue; }
      if (!s.to) { const a = Math.random() * 2 * Math.PI, r = 0.5 + 2 * Math.random(); s.to = clampRoom({ x: s.home.x + r * Math.cos(a), y: s.home.y + r * Math.sin(a) }); }
      if (toward(s, s.to, 0.6)) { s.to = null; s.waitS = 1 + 2 * Math.random(); }
    }
    if (me) world.setPerson({ x: me.x, y: -me.y });
    world.setStrangers(strangers.map(s => ({ x: s.x, y: -s.y })));
  }
  const rt = createRuntime({ io, bridgeUrl: 'http://127.0.0.1:' + PORT, autoLoop: false, token, dataDir: mapDir,
    wheelEventsFile: path.join(keyDir, 'wheel-events.json'), batteryLogFile: path.join(keyDir, 'battery-log.json'), onSimCommand });
  if (!(await rt.start())) { console.error('The runtime could not reach the bridge.'); bridge.kill(); process.exit(1); }
  if (real && REAL_MAP) { rt.sim.hwUpperToMap(true); console.log('What the real LiDAR sees in one spot for 1 s goes on the room map as a wall.'); }
  console.log('\nDry run started: pretend motors, pretend room, the real desk software at ' + HZ + ' Hz.');
  console.log(DEMO ? 'Demo: the desk drives across the room and back by itself, so the timing covers real driving.'
    + ' Pair your phone (code above) to watch or take over. --no-demo to stop that. Ctrl+C to stop.\n'
    : 'Pair your phone with the code above, then Summon. Ctrl+C to stop.\n');
  // Demo: summon across the room every 40 s, return to the dock in between.
  let demoT = 0, demoLeg = 0;
  const demo = () => { if (!DEMO) return; demoT += DT; if (demoT < 20) return; demoT = 0;
    if (demoLeg++ % 2 === 0) { rt.sim.setUser({ x: 700, y: 430, r: 13 }); rt.sim.clickGo(); } else rt.sim.clickBack(); };

  // Real battery (bench setup): mirror_link.py relays the roboRIO's battery volts to the bridge; when one is fresh
  // (< 5 s) the pretend SPARKs report it, so the app's battery % / volts are the real battery's.
  let realBatAt = 0;
  setInterval(() => {
    http.get({ host: '127.0.0.1', port: PORT, path: '/v1/real-battery', headers: { Authorization: 'Bearer ' + token } }, r => {
      let b = ''; r.on('data', c => { b += c; }); r.on('end', () => {
        try { const j = JSON.parse(b); if (Number.isFinite(j.volts) && j.age_ms < 5000) {
          if (!realBatAt) console.log('Using the real battery from the ' + (j.source || 'roboRIO') + ': ' + j.volts.toFixed(2) + ' V');
          realBatAt = Date.now(); bus.setBusVolts(j.volts); }
          else if (realBatAt && Date.now() - realBatAt > 5000) { realBatAt = 0; bus.setBusVolts(12.6); console.log('Real battery reading stopped: back to a pretend 12.6 V.'); } } catch (_) {}
      });
    }).on('error', () => {});
  }, 1000).unref();

  // Real wheels (bench setup): the roboRIO's module states, relayed by mirror_link.py, shown in the app instead of the
  // pretend ones (and real jams go into Wheel problems).
  setInterval(() => {
    http.get({ host: '127.0.0.1', port: PORT, path: '/v1/real-wheels', headers: { Authorization: 'Bearer ' + token } }, r => {
      let b = ''; r.on('data', c => { b += c; }); r.on('end', () => {
        try { const j = JSON.parse(b); if (Array.isArray(j.wheels) && j.age_ms < 1000) rt.setRealWheels(j.wheels); } catch (_) {}
      });
    }).on('error', () => {});
  }, 200).unref();

  // Memory clean-up pauses (garbage collection), to say when one landed in the slowest step.
  const gcs = [];
  try { new (require('perf_hooks').PerformanceObserver)(l => { for (const e of l.getEntries()) { gcs.push([e.startTime, e.duration]); if (gcs.length > 200) gcs.shift(); } }).observe({ entryTypes: ['gc'] }); } catch (_) { /* older Node */ }
  let slowest = null;   // { ms, parts } for the slowest step in this 10 s
  let lastUser = {};
  let steps = 0, sum = 0, worst = 0, over = 0, lateWorst = 0, n10 = 0, polling = false, pushing = false;
  let lastPoll = 0, lastPush = 0, cpu0 = process.cpuUsage(), t0 = Date.now(), next = performance.now();
  const startedAt = Date.now();
  async function step() {
    const late = performance.now() - next;
    lateWorst = Math.max(lateWorst, late);
    next += 1000 / HZ;
    const now = Date.now();
    if (!polling && now - lastPoll >= 100) { lastPoll = now; polling = true; rt.pollNow().finally(() => { polling = false; }); }
    if (!pushing && now - lastPush >= 100) { lastPush = now; pushing = true; rt.pushStateNow().finally(() => { pushing = false; }); }
    const a = performance.now(), cpuA = process.cpuUsage();
    // You, where the app says you are (the summon spot): a body the pretend LiDARs see, as on the real desk. Without it
    // the desk drove straight through "you" (only a dot on the map).
    // (Not while following: then the summon spot is where the desk is chasing you, not where you are.)
    const u = rt.sim.getState().user;
    if (u && (u.x !== lastUser.x || u.y !== lastUser.y)) { lastUser = { x: u.x, y: u.y }; if (!rt.followOn) { me = { x: u.x * 0.02, y: u.y * 0.02 }; meTo = null; } }
    walkPeople(DT);
    world.step(DT);
    const w = performance.now() - a;
    demo();
    await rt.tickOnce(DT);
    const b = performance.now(), ms = b - a;
    steps++; n10++; sum += ms; worst = Math.max(worst, ms); if (ms > 1000 / HZ) over++;
    if (!slowest || ms > slowest.ms) {
      const gc = gcs.filter(([t, d]) => t + d > a && t < b).reduce((x, [, d]) => x + d, 0);
      const cu = process.cpuUsage(cpuA), cpuMs = (cu.user + cu.system) / 1000;
      slowest = { ms, world: w, gc, cpuMs, ...rt.stepTiming() };
    }
    if (Date.now() - t0 >= 10000) report();
    if (SECONDS && Date.now() - startedAt >= SECONDS * 1000) return finish();
    setTimeout(step, Math.max(0, next - performance.now()));
  }
  function report() {
    const c = process.cpuUsage(cpu0), wall = (Date.now() - t0) * 1000, cpuPct = 100 * (c.user + c.system) / wall;
    const mem = process.memoryUsage().rss / 1048576, p = world.pose, s = rt.sim.getState();
    console.log(`[${Math.round((Date.now() - startedAt) / 1000)} s] step avg ${(sum / n10).toFixed(1)} ms, worst ${worst.toFixed(1)} ms ` +
      `(budget 16.7), over budget ${over}/${n10}, started late by up to ${lateWorst.toFixed(0)} ms | CPU ${cpuPct.toFixed(0)}% of one core, ` +
      `memory ${mem.toFixed(0)} MB | touched something ${world.contacts}x | desk ${s.active ? 'driving' : 'parked'} at (${p.x.toFixed(1)}, ${(-p.y).toFixed(1)}) m: ${rt.sim.getStatusText()}`);
    const warm = Date.now() - startedAt < 12000;
    const verdict = warm ? '(warm-up: the first seconds are always slower)' : worst < 12 && over === 0 ? 'OK: plenty of headroom' : worst < 16.7 && over === 0 ? 'OK, but close to the limit' : (over <= 2 ? 'Mostly OK: ' + over + ' slow step(s)' : 'TOO SLOW: ' + over + ' steps missed the 16.7 ms budget');
    console.log('           ' + verdict);
    if (slowest && slowest.ms >= 4) {
      const q = slowest, f = v => v.toFixed(1), parts = [
        [q.position - q.mapRebuild, 'checking its position'], [q.mapRebuild, 'rebuilding the distance map'], [q.route, 'planning the route'],
        [q.mapping, 'adding to the map'], [q.brain - q.position - q.route - q.mapping, 'rest of the brain'],
        [q.world, 'the pretend room (not on the real desk)'], [q.gc, 'memory clean-up (garbage collection)']].filter(([v]) => v >= 0.5);
      const rest = q.ms - q.brain - q.world - q.gc;
      if (rest >= 0.5) parts.push([rest, 'motors, LiDAR and app messages']);
      // Wall time with little CPU time = the program was waiting: another program had the processor (or the disk).
      const waited = q.ms - q.cpuMs;
      console.log(`           slowest step ${f(q.ms)} ms (${waited >= 2 && waited > q.ms * 0.4 ? `of which ~${f(waited)} ms WAITING: another program had the processor` : `${f(q.cpuMs)} ms of it computing`}): ` + parts.sort((x, y) => y[0] - x[0]).map(([v, t]) => `${t} ${f(v)}`).join(', '));
    }
    slowest = null;
    sum = 0; worst = 0; over = 0; lateWorst = 0; n10 = 0; cpu0 = process.cpuUsage(); t0 = Date.now();
  }
  function finish() { if (n10) report(); if (real) real.close(); rt.stop(); bridge.removeAllListeners('exit'); bridge.kill(); console.log(`Done: ${steps} steps.`); process.exit(0); }
  process.on('SIGINT', finish);
  step();
})().catch(e => { console.error(e); process.exit(1); });
