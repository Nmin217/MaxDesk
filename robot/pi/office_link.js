'use strict';
/**
 * Runs office_pose.js on another processor core (a worker thread), so the 60-a-second wheel loop never waits for it: on the
 * laptop, placing one scan takes 20 ms, searching the whole map 1-3 s, saving 70 ms (2026-12-24).
 *
 *   const o = createOfficeLink({ file, room });
 *   o.push(rays, odom, t)     a new LiDAR turn. While one is still being worked on, the next ones are skipped.
 *   o.poll(odom, t)           each control step -> { pose, lost, help, home, cells }, only what is new; null = nothing
 *   o.surface()  o.lost  o.close()
 *
 * An answer is about the moment its scan was taken; poll() moves it on by what the wheels did since. If the worker stops
 * answering for SILENT_S while scans keep coming, the desk counts as lost (= it does not drive to anyone).
 * { sync: true } does the same work in this thread, for tests that run faster than real time.
 */
const path = require('path');
const { Worker, isMainThread, parentPort, workerData } = require('worker_threads');
const { createOfficePose } = require('./office_pose');

const SILENT_S = 1.5;
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));

/** p = {x, y, th} in the app's room (y down, th clockwise from up) at wheel reading o0 -> where that is at o1. */
function carryRoom(p, o0, o1) {
  if (!o0 || !o1) return p;
  const c0 = Math.cos(o0.h), s0 = Math.sin(o0.h), dx = o1.x - o0.x, dy = o1.y - o0.y, fx = dx * c0 + dy * s0, fy = -dx * s0 + dy * c0;
  const h = Math.PI / 2 - p.th, c = Math.cos(h), s = Math.sin(h);
  return { x: p.x + fx * c - fy * s, y: p.y - (fx * s + fy * c), th: p.th - wrap(o1.h - o0.h) };
}

/** The work itself: one scan in, one answer out. Used by the worker and by sync mode. */
function createEngine(opts) {
  const o = createOfficePose(opts); let surfAt = -1e9, first = true;
  const answer = (t, extra) => {
    const m = { ...extra, isLost: o.lost, cells: o.takeCells() };
    if (first) { first = false; m.home = o.home; m.plan = o.plan; }
    if (t - surfAt >= 2) { surfAt = t; m.surface = o.surface(); }
    return m;
  };
  return {
    hello: () => answer(-1e8, {}),
    scan(rays, odom, t) { const r = o.scan(rays, odom, t); return answer(t, { pose: r.pose, odom, lost: r.justLost }); },
    /** A slice of "where am I?"; null = nothing to say yet. */
    look(ms, t) { const r = o.work(ms, null, t); return r ? answer(t, r.found ? { pose: r.found, odom: o.foundOdom, home: r.newHome } : { help: r.help }) : null; },
    save: () => o.save(), saveIfDue: t => o.saveIfDue(t), get lost() { return o.lost; }, core: o
  };
}

function createOfficeLink({ file, room, sync = false, log = m => console.log(m) }) {
  let lost = true, plan = null, surface = { cell_m: 0.05, cells: [] }, inbox = [], busy = false, pushedAt = null, dead = '', silent = false;
  const engine = sync ? createEngine({ file, room, log }) : null;
  if (engine) inbox.push(engine.hello());
  const worker = sync ? null : new Worker(__filename, { workerData: { maxdeskOffice: true, file, room } });
  if (worker) {
    busy = true;                       // until it has loaded the map
    worker.on('message', m => { if (m.log) return log(m.log); if (m.done) { busy = false; pushedAt = null; silent = false; } inbox.push(m); });
    worker.on('error', e => { dead = 'the office map cannot be used: ' + e.message; log(dead); });
    worker.on('exit', () => { if (!dead) dead = 'the office map program stopped'; });
    worker.unref();
  }
  return {
    push(rays, odom, t) {
      if (engine) { inbox.push(engine.scan(rays, odom, t)); return; }
      if (busy || dead) return;
      busy = true; pushedAt = t; worker.postMessage({ rays, odom: { ...odom }, t });
    },
    poll(odom, t) {
      if (engine) { const r = engine.look(4, t); if (r) inbox.push(r); engine.saveIfDue(t); }
      const out = {}; let any = false;
      if ((dead || (pushedAt !== null && t - pushedAt > SILENT_S)) && !silent) {
        silent = true; lost = true; any = true; out.lost = true; out.help = `Can't use the office map (${dead || 'its program does not answer'}). Restart the desk software.`;
      }
      for (const m of inbox) {
        any = true;
        if (m.cells && m.cells.length) out.cells = out.cells ? out.cells.concat(m.cells) : m.cells;
        if (m.surface) surface = m.surface;
        if (m.plan) out.plan = plan = m.plan;
        if (m.home) out.home = m.home;
        if (m.help) out.help = m.help;
        if (m.lost) { out.lost = true; out.pose = null; }
        if (m.pose) { out.pose = carryRoom(m.pose, m.odom, odom); out.lost = false; }
        lost = m.isLost;
      }
      inbox = [];
      return any ? out : null;
    },
    surface: () => surface,
    plan: () => plan,
    get lost() { return lost; },
    get engine() { return engine; },
    /** Saves the map; resolves when the file is written (or after 2 s). */
    close() {
      if (engine) { engine.save(); return Promise.resolve(); }
      if (dead) return Promise.resolve();
      return new Promise(res => { const t = setTimeout(res, 2000); worker.once('exit', () => { clearTimeout(t); res(); }); worker.ref(); worker.postMessage({ close: true }); });
    }
  };
}

if (!isMainThread && workerData && workerData.maxdeskOffice) {
  const say = m => parentPort.postMessage(m);
  const e = createEngine({ file: workerData.file, room: workerData.room, log: log => say({ log }) });
  let looking = false, lastT = 0, lastAt = 0;
  const t = () => lastT + (performance.now() - lastAt) / 1000;
  const look = () => {                 // in slices, so new scans still get in between
    if (!e.lost) { looking = false; return; }
    const r = e.look(30, t()); if (r) say(r);
    setImmediate(look);
  };
  say({ ...e.hello(), done: true });
  parentPort.on('message', m => {
    if (m.close) { try { e.save(); } catch (x) { say({ log: 'Office map: not saved: ' + x.message }); } process.exit(0); }
    lastT = m.t; lastAt = performance.now();
    say({ ...e.scan(m.rays, m.odom, m.t), done: true });
    if (e.lost && !looking) { looking = true; setImmediate(look); }
    e.saveIfDue(m.t);
  });
}

module.exports = { createOfficeLink, carryRoom };
