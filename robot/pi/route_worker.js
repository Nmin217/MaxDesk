'use strict';
/**
 * Plans routes (map_plan.js) on a core of its own (2026-12-31). A route across the office takes 0.3-0.6 s on the Pi, and the robot
 * plans a new one every 2 s while it drives. In the drive program itself nothing else ran meanwhile: no commands to the motors, no
 * LiDAR, no wall stop. The owner saw it as "drive a bit, stop, drive, stop".
 *
 *   const later = createRouteWorker({ log });
 *   later(slam, from, to, opts, done)     done({ ok, path, note, ... }) comes later, the same answer as planRoute(slam, from, to, opts)
 *   later.close()
 * If the thread dies, or doesn't answer within `patienceMs`, it plans the old way: slower, never without a route.
 */
const { Worker, isMainThread, parentPort, workerData } = require('worker_threads');
const { planRoute } = require('./map_plan');

/** What planRoute reads of the map, in a form that can be sent over: 0 unknown, 1 free, 2 wall; +4 = seen before. */
function pack(slam) {
  const im = slam.image(0), cells = new Uint8Array(im.w * im.h);
  for (let k = 0; k < cells.length; k++) {
    const c = im.cells.charCodeAt(k) - 48;
    cells[k] = c || slam.known(im.x0 + (k % im.w + 0.5) * im.cell, im.y0 + (Math.floor(k / im.w) + 0.5) * im.cell) ? c + 4 : 0;
  }
  return { cell: im.cell, x0: im.x0, y0: im.y0, w: im.w, h: im.h, cells };
}

function unpack(m) {
  const cells = Buffer.alloc(m.w * m.h); for (let k = 0; k < cells.length; k++) cells[k] = 48 + (m.cells[k] & 3);
  const im = { cell: m.cell, x0: m.x0, y0: m.y0, w: m.w, h: m.h, cells: cells.toString('latin1') };
  return { image: () => im, known: (x, y) => { const i = Math.floor((x - m.x0) / m.cell), j = Math.floor((y - m.y0) / m.cell); return i >= 0 && j >= 0 && i < m.w && j < m.h && m.cells[j * m.w + i] > 3; } };
}

function createRouteWorker({ log = () => {}, patienceMs = 5000, file = __filename } = {}) {
  let w = null, n = 0; const open = new Map();
  const answer = (id, r) => { const q = open.get(id); if (!q) return; open.delete(id); clearTimeout(q.timer); q.done(r || planRoute(q.slam, q.from, q.to, q.opts)); };
  const down = why => { if (!w) return; const x = w; w = null; x.terminate(); log(`Route planning on its own core stopped (${why}): planning in the drive program again.`); for (const id of [...open.keys()]) answer(id, null); };
  try {
    w = new Worker(file, { workerData: { maxdeskRoute: true } }); w.unref();
    w.on('message', m => answer(m.id, m.r)); w.on('error', e => down(e.message)); w.on('exit', c => down('exit ' + c));
  } catch (e) { w = null; log('Route planning on its own core did not start: ' + e.message); }
  const later = (slam, from, to, opts, done) => {
    const id = ++n, q = { slam, from, to, opts, done, timer: null };
    if (!w) { done(planRoute(slam, from, to, opts)); return; }
    open.set(id, q); q.timer = setTimeout(() => down('no answer'), patienceMs); if (q.timer.unref) q.timer.unref();
    const map = pack(slam); w.postMessage({ id, map, from, to, opts }, [map.cells.buffer]);
  };
  later.close = () => { const x = w; w = null; if (x) x.terminate(); };
  return later;
}

if (!isMainThread && workerData && workerData.maxdeskRoute) {
  parentPort.on('message', ({ id, map, from, to, opts }) => {
    let r; try { r = planRoute(unpack(map), from, to, opts); } catch (e) { r = { ok: false, path: [], note: 'the route planner failed: ' + e.message }; }
    parentPort.postMessage({ id, r });
  });
}

module.exports = { createRouteWorker, pack, unpack };
