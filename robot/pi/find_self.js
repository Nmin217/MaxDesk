'use strict';
/**
 * "Which place am I in, and where?" (owner, 2026-12-30: "can we have it guess where it's at"). The drive program starts with an empty map of
 * its own and drives as always; every half metre this compares what the LiDARs see with every SAVED map (createFinder, office_map.js).
 *
 *   const f = createSelfFinder({ maps: [{ name, saved }] });
 *   f.look(pts, pose)   -> null (not sure yet) | { name, shift: {x, y, h}, fit, wrong, looks }   pts: robot frame; pose: on its own new map
 *   f.still(pts, pose)  the same, before it has moved: is it still where one of the maps was last left? Nobody moved it while it was off = known at once
 *   applyShift(shift, pose) -> the pose on the saved map
 *   startFinder({ maps, onFound, log }) -> { look(pts, pose), stop() }: the same on its own processor core, never in the way of the control loop
 *
 * One look is not enough: standing still it knew the spot at best half of the time, and its best guess alone was sometimes 12 m off. So: 4 of the last 8
 * looks must mean the same place, that place must fit ALL of those looks (fit 0.75, at most 10 % of the points on open floor), and no other place, on any
 * map, may fit nearly as well. On the recorded drives of 30 Dec: 20 right, 0 wrong, also with a mirrored
 * map as a decoy; 1.5-2 m of driving in the open, up to ~10 m inside the field. tests/pi/test_find_self.js
 */
const { Worker, isMainThread, parentPort, workerData } = require('worker_threads');
const { createFinder } = require('./office_map');
const { createSlam } = require('./slam');

const RULE = { need: 4, of: 8, stepM: 0.5, fit: 0.75, wrong: 0.1, lead: 0.15, sameM: 0.4, sameRad: 0.14, minPts: 80, stillFit: 0.7, stillWrong: 0.1 };   // still...: at 1490 wrong spots of the 30 Dec drives it never said yes
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
const applyShift = (t, P) => { const c = Math.cos(t.h), s = Math.sin(t.h); return { x: t.x + P.x * c - P.y * s, y: t.y + P.x * s + P.y * c, h: P.h + t.h }; };
const shiftOf = (P, Q) => { const h = wrap(Q.h - P.h), c = Math.cos(h), s = Math.sin(h); return { x: Q.x - (P.x * c - P.y * s), y: Q.y - (P.x * s + P.y * c), h }; };   // P (own map) is Q (saved map)

function createSelfFinder({ maps, rule = {} }) {
  const K = { ...RULE, ...rule }, M = maps.map(m => ({ name: m.name, left: m.saved.pose || null, f: createFinder(m.saved) })).filter(m => m.f.rate);
  let win = [];
  // do two shifts put the robot (at P) in the same spot?
  const same = (a, b, P) => { const u = applyShift(a, P), v = applyShift(b, P); return Math.hypot(u.x - v.x, u.y - v.y) < K.sameM && Math.abs(wrap(a.h - b.h)) < K.sameRad; };
  function value(m, t) { let fit = 0, wrong = 0; for (const l of win) { const r = m.f.rate(l.thin, applyShift(t, l.pose)); fit += r.fit; wrong += r.wrong; } return { fit: fit / win.length, wrong: wrong / win.length }; }
  return {
    get empty() { return !M.length; },
    still(pts, pose) {
      if (pts.length < K.minPts) return null;
      const yes = [];
      for (const m of M) if (m.left) { const r = m.f.near(pts, m.left); if (r.fit >= K.stillFit && r.wrong <= K.stillWrong) yes.push({ name: m.name, shift: shiftOf(pose, r), fit: r.fit, wrong: r.wrong, looks: 1, still: true }); }
      return yes.length === 1 ? yes[0] : null;
    },
    look(pts, pose) {
      const last = win[win.length - 1];
      if (!M.length || pts.length < K.minPts || (last && Math.hypot(pose.x - last.pose.x, pose.y - last.pose.y) < K.stepM)) return null;
      const g = [];
      for (const m of M) { m.f.start(pts, null); const r = m.f.step(), b = r.ok ? r.pose : r.best; if (b) g.push({ m, t: shiftOf(pose, b) }); }
      win.push({ pose: { ...pose }, thin: pts.filter((_, k) => k % 2 === 0), g }); if (win.length > K.of) win.shift();
      if (win.length < K.need) return null;
      const all = win.flatMap(l => l.g), here = [];
      for (const a of g) {
        if (win.filter(l => l.g.some(q => q.m === a.m && same(q.t, a.t, pose))).length < K.need) continue;
        const v = value(a.m, a.t); if (v.fit >= K.fit && v.wrong <= K.wrong) here.push({ ...a, ...v });
      }
      const b = here.sort((p, q) => (q.fit - q.wrong) - (p.fit - p.wrong))[0]; if (!b) return null;
      for (const q of all) { if (q.m === b.m && same(q.t, b.t, pose)) continue; const v = value(q.m, q.t); if (v.fit - v.wrong > b.fit - b.wrong - K.lead) return null; }   // another place looks nearly as good
      return { name: b.m.name, shift: b.t, fit: b.fit, wrong: b.wrong, looks: win.length };
    }
  };
}

function startFinder({ maps, onFound, log = () => {} }) {
  if (!maps.length) return { look() {}, stop() {} };
  const w = new Worker(__filename, { workerData: { maps } }); let busy = false, last = null, over = false, first = null, moved = false, tries = 0, triedAt = -1e9;
  const stop = () => { over = true; w.terminate(); };
  w.on('message', r => { busy = false; if (r && !over) { stop(); onFound(r); } });
  w.on('error', e => { over = true; log('Finding the place stopped: ' + e.message); });
  w.unref();
  return {
    look(pts, pose) {
      if (over || busy || pts.length < RULE.minPts) return;
      first = first || { ...pose };
      if (!moved && Math.hypot(pose.x - first.x, pose.y - first.y) < 0.1) {   // not moved yet: is it still where it was left? Keeps trying: someone may be standing in the way
        if (Date.now() - triedAt > (tries < 5 ? 2000 : 6000)) { triedAt = Date.now(); tries++; busy = true; w.postMessage({ pts, pose, still: true }); }
        return;
      }
      moved = true;
      if ((last && Math.hypot(pose.x - last.x, pose.y - last.y) < RULE.stepM)) return;
      busy = true; last = { ...pose }; w.postMessage({ pts, pose });
    },
    stop
  };
}

/** A slam whose map can be changed for another one while everything keeps using it. */
function swapSlam(core) {
  const call = n => (...a) => core[n](...a);
  return { ...Object.fromEntries(['update', 'image', 'occupied', 'known', 'setPose', 'kindAt', 'takeChanges', 'toJSON', 'lock', 'setLayer', 'baseWall'].map(n => [n, call(n)])),
    get pose() { return core.pose; }, get turns() { return core.turns; }, get id() { return core.id; }, get n() { return core.n; }, get locked() { return core.locked; }, get layer() { return core.layer; }, swap(c) { core = c; } };
}

/** Found: carry on with the saved map from here. slam = a swapSlam; ramps, barriers = that place's floor plan. -> the pose on it */
function arrive({ slam, eyes, bench, saved, shift, slamOpts = {}, ramps = [], barriers = [], solids = [] }) {
  const odom = bench.pose(), pose = applyShift(shift, eyes.mapPose() || slam.pose), core = createSlam({ ...slamOpts, saved });
  core.setPose(pose, odom); slam.swap(core); eyes.moved({ pose, odom, ramps, barriers, solids }); bench.mapMoved();
  return pose;
}

if (!isMainThread && workerData && workerData.maps && parentPort) {
  const f = createSelfFinder(workerData);
  parentPort.on('message', m => parentPort.postMessage(m.still ? f.still(m.pts, m.pose) : f.look(m.pts, m.pose)));
}

module.exports = { createSelfFinder, startFinder, swapSlam, arrive, applyShift, shiftOf, RULE };
