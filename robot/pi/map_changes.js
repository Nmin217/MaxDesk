'use strict';
/**
 * What changed in a room since its map was finished (owner, 31 Dec 2026: "the scan should update the current map for any new changes, like a new desk").
 *
 * A finished map (slam.lock) is never drawn on: the robot finds its place on it, and redrawing it from a place that had slid 0.4 m once closed every
 * route. So changes are a layer of their own on top: routes and the picture use map + changes, finding the place uses the map alone. A mistake
 * here can't pull the position along, and goes away by itself when the robot sees through it.
 *
 *   const ch = createMapChanges({ slam, plan, ramps, saved, log });  slam.setLayer(ch)
 *   ch.note(pts, pose, score, t, people)   every LiDAR turn: pts robot frame [{ x, y, ox?, oy? }], people [{ x, y }] robot frame that walk: left out
 *   ch.version                             goes up with every change;  ch.toJSON() / saved
 *
 * New: in the same spot on `passes` separate passes (owner: "once the bot has drove through the area a few times, in case it was just a chair or a person
 * passing by"). A pass = seen for passS seconds; the next one counts after apartS out of sight. Looked straight through in between = it moved, the count
 * starts again. Gone: the same the other way round, looked through on `passes` passes with nothing left within 10 cm. What is still being counted is saved too. Never touched: the floor plan's walls, glass, rails, doors and ramps.
 */
const RULE = { everyS: 0.4, minFit: 0.45, maxTurn: 0.5, range: 5, passes: 3, passS: 2, apartS: 60, missN: 8, nearWall: 3 };
const B = 8192, H = 4096, key = (a, b) => (b + H) * B + a + H, un = k => [k % B - H, Math.floor(k / B) - H];

function inside(p, x, y) { let c = false; for (let k = 0, m = p.length - 1; k < p.length; m = k++) { const [ax, ay] = p[k], [bx, by] = p[m]; if ((ay > y) !== (by > y) && x < (bx - ax) * (y - ay) / (by - ay) + ax) c = !c; } return c; }

function createMapChanges({ slam, plan = null, ramps = [], saved = null, log = () => {}, rule = {}, wall: clock = () => Date.now() / 1000 } = {}) {
  const R = { ...RULE, ...rule }, cell = slam.cell || 0.05, at = v => Math.floor(v / cell + 1e-9), mid = a => (a + 0.5) * cell;
  const added = new Set(), gone = new Set(), cand = new Map(), miss = new Map(), back = new Map();   // added, gone: 5 cm cells; cand: 10 cm squares
  let lastT = -1e9, lastH = null, lastLook = -1e9, version = 0;
  const shapes = plan || [], floors = shapes.filter(s => s.kind === 'floor').map(s => s.pts), fixed = new Set();
  for (const s of shapes) if (['wall', 'clear', 'rail', 'door'].includes(s.kind)) for (let k = 1; k < s.pts.length; k++) {
    const [ax, ay] = s.pts[k - 1], [bx, by] = s.pts[k], n = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / cell));
    for (let q = 0; q <= n; q++) { const a = at(ax + (bx - ax) * q / n), b = at(ay + (by - ay) * q / n); for (let v = -4; v <= 4; v++) for (let u = -4; u <= 4; u++) fixed.add(key(a + u, b + v)); }
  }
  const onRamp = (x, y, m) => ramps.some(r => x > r.x0 - m && x < r.x1 + m && y > r.y0 - m && y < r.y1 + m);
  const floorAt = new Map(), onFloor = (a, b) => { if (!floors.length) return true; const k = key(a >> 2, b >> 2); if (!floorAt.has(k)) floorAt.set(k, floors.some(f => inside(f, mid(a), mid(b)))); return floorAt.get(k); };
  const wall = (a, b) => slam.baseWall(a, b);
  const nearWall = (a, b) => { for (let v = -R.nearWall; v <= R.nearWall; v++) for (let u = -R.nearWall; u <= R.nearWall; u++) if (wall(a + u, b + v) && !gone.has(key(a + u, b + v))) return true; return false; };
  if (saved && Array.isArray(saved.added)) { for (const [a, b] of saved.added) { added.add(key(a, b)); cand.set(key(a >> 1, b >> 1), { s: 0, p: R.passes, w: 0, m: 0, on: true, c: new Map() }); } for (const [a, b] of saved.gone || []) if (wall(a, b)) gone.add(key(a, b)); }
  for (const [g, p, w, ...c] of saved && saved.wait || []) if (!cand.has(g)) cand.set(g, { s: 0, p, w, m: 0, on: false, c: new Map(c.map(k => [k, 2])) });
  for (const [k, p, w] of saved && saved.going || []) miss.set(k, { s: 0, p, w });
  for (const k of added) { const [a, b] = un(k); cand.get(key(a >> 1, b >> 1)).c.set(k, 9); }

  /** One more look at it. Its first passS seconds of a pass count that pass, once. */
  function look(e, seen, w) { if (w - e.w > R.apartS) e.s = 0; e.w = w; const was = e.s; e.s += seen; if (was < R.passS && e.s >= R.passS) { e.p++; version++; } }

  function drop(k, e) { if (e.on) { for (const q of e.c.keys()) added.delete(q); version++; } cand.delete(k); }

  function note(pts, pose, score, t, people = []) {
    const dt = t - lastT; if (dt < R.everyS) return;
    const turn = lastH === null ? 0 : Math.abs(Math.atan2(Math.sin(pose.h - lastH), Math.cos(pose.h - lastH))) / dt; lastT = t; lastH = pose.h;
    if (!(score >= R.minFit) || turn > R.maxTurn || onRamp(pose.x, pose.y, 0.6)) return;
    const c = Math.cos(pose.h), s = Math.sin(pose.h), X = (x, y) => pose.x + x * c - y * s, Y = (x, y) => pose.y + x * s + y * c, seen = Math.min(1, dt), w = clock();
    const hits = new Set(), close = new Set(), free = new Set();
    for (const q of pts) { const a = at(X(q.x, q.y)), b = at(Y(q.x, q.y)); hits.add(key(a, b)); }
    for (const k of hits) for (let v = -2; v <= 2; v++) for (let u = -2; u <= 2; u++) close.add(k + v * B + u);
    for (const q of pts) {
      const ox = q.ox || 0, oy = q.oy || 0, d = Math.hypot(q.x - ox, q.y - oy), end = Math.min(d - 0.25, R.range); if (!(end > 0.3)) continue;
      const x0 = X(ox, oy), y0 = Y(ox, oy), gx = (X(q.x, q.y) - x0) / d, gy = (Y(q.x, q.y) - y0) / d;
      for (let k = 0.3; k < end; k += cell) free.add(key(at(x0 + gx * k), at(y0 + gy * k)));
    }
    // standing there and not on the map
    const now = new Set();
    for (const q of pts) {
      if (Math.hypot(q.x - (q.ox || 0), q.y - (q.oy || 0)) > R.range || people.some(p => Math.hypot(p.x - q.x, p.y - q.y) < 0.5)) continue;
      const x = X(q.x, q.y), y = Y(q.x, q.y), a = at(x), b = at(y), k = key(a, b); if (fixed.has(k) || nearWall(a, b) || onRamp(x, y, 0.3) || !onFloor(a, b)) continue;
      const g = key(a >> 1, b >> 1); let e = cand.get(g); if (!e) cand.set(g, e = { s: 0, p: 0, w, m: 0, on: false, c: new Map() });
      e.c.set(k, (e.c.get(k) || 0) + 1); now.add(g);
    }
    const same = new Set(); for (const g of now) for (let v = -1; v <= 1; v++) for (let u = -1; u <= 1; u++) if (cand.has(g + v * B + u)) same.add(g + v * B + u);   // the spot jitters by a square
    for (const g of same) { const e = cand.get(g); look(e, seen, w); e.m = 0; now.add(g); }
    // looked through
    const through = new Set();
    for (const k of free) {
      if (close.has(k)) continue; const [a, b] = un(k), g = key(a >> 1, b >> 1);
      if (cand.has(g) && !now.has(g)) through.add(g);
      if (wall(a, b) && !gone.has(k) && !fixed.has(k)) { const m = miss.get(k) || { s: 0, p: 0, w }; look(m, seen, w); if (m.p >= R.passes) { gone.add(k); miss.delete(k); version++; } else miss.set(k, m); }
    }
    for (const g of through) { const e = cand.get(g); if (++e.m >= (e.on ? R.missN : 4)) drop(g, e); }
    // where the robot itself stands is free
    const ra = at(pose.x) >> 1, rb = at(pose.y) >> 1; for (let v = -2; v <= 2; v++) for (let u = -2; u <= 2; u++) { const g = key(ra + u, rb + v), e = cand.get(g); if (e) drop(g, e); }
    // a thing on the map that is seen after all, or is back: not gone
    for (const k of close) { if (miss.size) miss.delete(k); if (gone.size && gone.has(k) && hits.has(k)) { const n = (back.get(k) || 0) + 1; if (n >= 5) { gone.delete(k); back.delete(k); version++; } else back.set(k, n); } }
    if (t - lastLook > 2) { lastLook = t; take(); }
  }

  /** Candidates that stood there long enough become part of the map, a whole thing at a time. */
  function take() {
    const done = new Set(); let things = 0;
    for (const [g0, e0] of cand) {
      if (done.has(g0) || e0.p < R.passes) continue; const L = [], q = [g0]; done.add(g0);
      while (q.length) { const g = q.pop(); L.push(g); for (let v = -2; v <= 2; v++) for (let u = -2; u <= 2; u++) { const n = g + v * B + u; if (!done.has(n) && cand.has(n) && cand.get(n).p >= R.passes) { done.add(n); q.push(n); } } }
      let n = 0;
      for (const g of L) { const e = cand.get(g); for (const [k, v] of e.c) if (v >= 2 && !added.has(k)) { added.add(k); n++; } if (!e.on) { e.on = true; } }
      if (n) { version++; if (n >= 3 && !L.some(g => cand.get(g).told)) { things++; L.forEach(g => { cand.get(g).told = true; }); } }
    }
    if (things) log(`Map: ${things} new thing${things > 1 ? 's' : ''} that ${things > 1 ? 'were' : 'was'} not there before. Trips go round ${things > 1 ? 'them' : 'it'}.`);
  }

  return {
    note, added: (a, b) => added.has(key(a, b)), gone: (a, b) => gone.has(key(a, b)),
    each(put) { for (const k of gone) put(...un(k), 1); for (const k of added) put(...un(k), 2); },
    get version() { return version; }, get size() { return { added: added.size, gone: gone.size }; },
    toJSON() { const wait = [], going = []; for (const [g, e] of cand) if (!e.on && e.p) wait.push([g, e.p, Math.round(e.w), ...[...e.c].filter(q => q[1] >= 2).map(q => q[0])]); for (const [k, m] of miss) if (m.p) going.push([k, m.p, Math.round(m.w)]);
      return { added: [...added].map(un), gone: [...gone].map(un), wait, going }; }
  };
}
module.exports = { createMapChanges, RULE };
