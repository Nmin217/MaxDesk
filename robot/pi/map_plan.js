'use strict';
/**
 * Route across the office map (2026-12-23): A* on a 10 cm grid built from robot/pi/slam.js, keeping the robot's
 * centre `radius` (0.42 m: the bench frame's half-diagonal plus a margin) away from walls. Unknown cells are allowed
 * but cost more (better a known corridor than a guess), so a summon can still head into an unmapped part.
 *
 *   planRoute(slam, from {x, y}, to {x, y}, { radius }) -> { ok, path: [{x, y}], note }
 *       path = a few corner points from `from` to `to` (line-of-sight shortened), map frame.
 *       zones (office_plan.js zones()): stay-out areas, furniture, shut doors and the floor outline, none of which a route crosses.
 *       Standing inside one already (driven there by hand) it may drive out again. note says which one is in the way.
 *   lookahead(path, at {x, y}, m) -> the point `m` metres along the path past the closest point to `at`
 */
const { inside } = require('./office_plan');

/** Each ramp is either driven over (straight, down its middle, with a clear run-up) or driven PAST (the robot's middle stays off it, no run-up
 *  needed). Both are tried and the shortest way wins. Before 30 Dec the run-up in front of a gate also closed the 1.2 m walkway along it. */
function planRoute(slam, from, to, o = {}) {
  const z = o.zones;
  if (z) {
    const a = z.areas.find(q => !q.solid && inside(q.pts, to.x, to.y)); if (a) return { ok: false, path: [], note: `that spot is in a stay-out area: ${a.name}` };
    if (z.floors && !z.floors.some(f => inside(f, to.x, to.y)) && !z.floors.some(f => inside(f, from.x, from.y) && nearEdge(f, to))) return { ok: false, path: [], note: 'that spot is outside the floor plan' };
  }
  let r = bestRoute(slam, from, to, o);
  // 31 Dec, "first summon worked, now not anymore": the 10 cm grid rounds walls up, so a 0.9 m walkway the robot had just driven through was
  // closed. No way at the full margin = once more with 4 cm less (the bench frame's half-diagonal is 0.31 m: it fits at any heading).
  if (!r.ok && r.note === NO_WAY && (o.radius || RADIUS) === RADIUS) { const q = bestRoute(slam, from, to, { ...o, radius: TIGHT }); if (q.ok) r = { ...q, tight: true }; }
  // 31 Dec: outside the right gate is a walkway 1.1 m wide: no room for the whole straight piece, so every trip took the other gate, 25 m round.
  // 0.4 m is enough to have the whole frame off the ramp before it goes sideways. Only when it opens a way or saves over 2 m.
  if ((o.ramps || []).length && !o.run && (r.ok ? r.cost > 1.5 * Math.hypot(to.x - from.x, to.y - from.y) + 3 : r.note === NO_WAY)) {
    const q = planRoute(slam, from, to, { ...o, run: 0.4 }); if (q.ok && (!r.ok || q.cost + 2 < r.cost)) r = q; }
  if (!r.ok && z && z.floors && r.note === NO_WAY) { const d = shutDoors(z, from, to); if (d) r.note = `closed on the map: ${d}`; }
  return r;
}

const NO_WAY = 'no way through on the map', RADIUS = 0.42, TIGHT = 0.38;   // m, middle of the robot to a wall
/** Within 0.5 m of the outline: the map and the drawing differ by a few cm, and a spot saved beside a wall is still a spot. */
function nearEdge(f, p) {
  return f.some(([ax, ay], k) => { const [bx, by] = f[(k + 1) % f.length], dx = bx - ax, dy = by - ay, t = Math.max(0, Math.min(1, ((p.x - ax) * dx + (p.y - ay) * dy) / (dx * dx + dy * dy || 1e-9))); return Math.hypot(ax + t * dx - p.x, ay + t * dy - p.y) < 0.5; });
}
/** The shut doors between the two spots' floor outlines, by name, or ''. (The LiDAR map has a shut door as a wall: no route shows which one.) */
function shutDoors(z, from, to) {
  const at = p => z.floors.findIndex(f => inside(f, p.x, p.y)), A = at(from), B = at(to); if (A < 0 || B < 0 || A === B) return '';
  const mid = d => ({ x: (d.pts[0][0] + d.pts[d.pts.length - 1][0]) / 2, y: (d.pts[0][1] + d.pts[d.pts.length - 1][1]) / 2 }), joins = z.doors.map(d => z.floors.map((f, k) => k).filter(k => nearEdge(z.floors[k], mid(d))));
  const by = new Map([[A, []]]), q = [A];
  while (q.length && !by.has(B)) { const f = q.shift();
    for (const g of new Set(joins.filter(j => j.includes(f)).flat())) if (!by.has(g)) { by.set(g, [...by.get(f), z.doors.filter((d, k) => joins[k].includes(f) && joins[k].includes(g)).map(d => d.name).join(' or ')]); q.push(g); } }
  return (by.get(B) || []).join(', then ');
}

/**
 * A ramp partly blocked (31 Dec: boxes in half a gate): the part that is free, so "along its middle" is the middle of that. From the extra
 * points marked `seen` (what the LiDARs see there now). No part wide enough for the robot = the ramp as drawn: the wall stop decides there.
 */
const FITS = 0.66;   // m: the frame is 0.57
function freePart(r, extra) {
  const X = r.axis === 'x', [a0, a1, w0, w1] = X ? [r.x0, r.x1, r.y0, r.y1] : [r.y0, r.y1, r.x0, r.x1], n = new Array(Math.ceil((w1 - w0) / 0.05)).fill(0);
  for (const p of extra || []) if (p.seen) { const a = X ? p.x : p.y, w = X ? p.y : p.x; if (a > a0 && a < a1 && w > w0 && w < w1) n[Math.min(n.length - 1, Math.floor((w - w0) / 0.05))]++; }
  const shut = n.map((v, k) => v > 0 && v + (n[k - 1] || 0) + (n[k + 1] || 0) >= 3); if (!shut.some(Boolean)) return r;   // one or two stray dots are nothing
  let best = [0, 0]; for (let k = 0, s = 0; k <= n.length; k++) if (k === n.length || shut[k]) { if (k - s > best[1] - best[0]) best = [s, k]; s = k + 1; }
  const lo = w0 + best[0] * 0.05, hi = Math.min(w1, w0 + best[1] * 0.05); if (hi - lo < FITS) return r;
  return X ? { ...r, y0: lo, y1: hi } : { ...r, x0: lo, x1: hi };
}

function bestRoute(slam, from, to, o) {
  const ramps = (o.ramps || []).map(r => freePart(r, o.extra)); o = { ...o, ramps }; const on = r => from.x > r.x0 && from.x < r.x1 && from.y > r.y0 && from.y < r.y1; let best = null;
  for (let c = 0; c < 1 << Math.min(ramps.length, 3); c++) {
    const pick = ramps.filter((r, k) => k < 3 && c >> k & 1), past = pick.filter(r => !on(r)), off = pick.filter(on);   // standing on it: straight off it, then away
    if (off.length && best && best.ok) continue;
    const r = routeOnce(slam, from, to, { ...o, past, off }); if (!best || (r.ok && (!best.ok || r.cost < best.cost - 1e-3))) best = r;
  }
  return best;
}

function routeOnce(slam, from, to, { radius = RADIUS, cell = 0.1, unknownCost = 3, maxCells = 1500000, extra = null, barriers = [], ramps = [], past = [], off = [], zones = null, run: RUN = 0.6 } = {}) {
  // barriers: [[x0, y0, x1, y1]] short walls drawn in the floor plan (office_plan.js): the laser goes through a clear panel, so the map
  // has a hole there. ramps: [{ x0, y0, x1, y1, axis }] drawn openings: not walls, and driven along their middle only.
  // extra: [{x, y}] more walls (things the LiDAR can't see that the robot bumped into)
  const im = slam.image(0);
  if (!im.w) return { ok: false, path: [], note: 'no map yet' };
  // planning area: the map plus 1 m, and both ends
  const x0 = Math.min(im.x0, from.x, to.x) - 1, y0 = Math.min(im.y0, from.y, to.y) - 1;
  const x1 = Math.max(im.x0 + im.w * im.cell, from.x, to.x) + 1, y1 = Math.max(im.y0 + im.h * im.cell, from.y, to.y) + 1;
  const W = Math.ceil((x1 - x0) / cell), H = Math.ceil((y1 - y0) / cell);
  if (W * H > maxCells) return { ok: false, path: [], note: 'map too big to plan on' };
  const cx = i => x0 + (i + 0.5) * cell, cy = j => y0 + (j + 0.5) * cell;

  // walls (from the 5 cm map) onto the 10 cm grid, then grow them by the robot's radius
  const wall = new Uint8Array(W * H), unk = new Uint8Array(W * H);
  for (let j = 0; j < im.h; j++) for (let i = 0; i < im.w; i++) {
    const c = im.cells[j * im.w + i];
    const a = Math.floor((im.x0 + (i + 0.5) * im.cell - x0) / cell), b = Math.floor((im.y0 + (j + 0.5) * im.cell - y0) / cell);
    if (a < 0 || b < 0 || a >= W || b >= H) continue;
    if (c === '2') wall[b * W + a] = 1;
  }
  for (const p of extra || []) {
    const a = Math.floor((p.x - x0) / cell), b = Math.floor((p.y - y0) / cell);
    if (a >= 0 && b >= 0 && a < W && b < H) wall[b * W + a] = 1;
  }
  const MID = 0.08;   // m: how near a ramp's middle; RUN: straight from this far before it to this far after
  const onRamp = (r, x, y, run = 0) => { const a = r.axis === 'x' ? [run, 0] : [0, run]; return x > r.x0 - a[0] && x < r.x1 + a[0] && y > r.y0 - a[1] && y < r.y1 + a[1]; };
  const offMid = (r, x, y) => Math.abs(r.axis === 'x' ? y - (r.y0 + r.y1) / 2 : x - (r.x0 + r.x1) / 2);
  if (ramps.length) for (let k = 0; k < W * H; k++) if (wall[k] && ramps.some(r => onRamp(r, cx(k % W), cy(Math.floor(k / W))) && offMid(r, cx(k % W), cy(Math.floor(k / W))) < 0.45)) wall[k] = 0;   // the slope, learnt as a wall
  const slow = new Uint8Array(W * H);   // inside something it must stay out of, and standing there already: the shortest way out
  if (zones) {
    const fill = (pts, put) => {   // every cell whose middle is inside the outline
      const ys = pts.map(p => p[1]), j0 = Math.max(0, Math.floor((Math.min(...ys) - y0) / cell)), j1 = Math.min(H - 1, Math.ceil((Math.max(...ys) - y0) / cell));
      for (let j = j0; j <= j1; j++) {
        const y = cy(j), xs = [];
        for (let k = 0, m = pts.length - 1; k < pts.length; m = k++) { const [ax, ay] = pts[k], [bx, by] = pts[m]; if ((ay > y) !== (by > y)) xs.push((bx - ax) * (y - ay) / (by - ay) + ax); }
        xs.sort((a, b) => a - b);
        for (let k = 0; k + 1 < xs.length; k += 2) for (let i = Math.max(0, Math.ceil((xs[k] - x0) / cell - 0.5)); i < W && cx(i) < xs[k + 1]; i++) put[j * W + i] = 1;
      }
    };
    for (const a of zones.areas) fill(a.pts, inside(a.pts, from.x, from.y) ? slow : wall);
    if (zones.floors) {
      const floor = new Uint8Array(W * H), out = zones.floors.some(f => inside(f, from.x, from.y)) ? wall : slow;
      const nth = new Uint8Array(W * H), one = new Uint8Array(W * H);
      zones.floors.forEach((f, n) => { one.fill(0); fill(f, one); for (let k = 0; k < W * H; k++) if (one[k]) { floor[k] = 1; nth[k] = n + 1; } });
      for (let k = 0; k < W * H; k++) if (!floor[k]) out[k] = 1;
      // from one outline into the next only at a door that is not shut: the LiDAR's wall between them may have a hole (glass)
      const open = zones.open || [], atDoor = (x, y) => open.some(d => nearEdge(d, { x, y }));
      if (zones.floors.length > 1) for (let j = 0; j + 1 < H; j++) for (let i = 0; i + 1 < W; i++) { const k = j * W + i, a = nth[k];
        for (const m of [k + 1, k + W, k + W + 1]) if (a && nth[m] && nth[m] !== a && !atDoor(cx(i), cy(j))) wall[k] = wall[m] = 1; }
    }
  }
  for (const [ax, ay, bx, by] of zones ? barriers.concat(zones.doors.flatMap(d => d.pts.slice(1).map((q, k) => [...d.pts[k], ...q]))) : barriers) {
    const m = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / (cell / 2)));
    for (let k = 0; k <= m; k++) { const a = Math.floor((ax + (bx - ax) * k / m - x0) / cell), b = Math.floor((ay + (by - ay) * k / m - y0) / cell); if (a >= 0 && b >= 0 && a < W && b < H) wall[b * W + a] = 1; }
  }
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) if (!slam.known(cx(i), cy(j))) unk[j * W + i] = 1;
  const R = Math.ceil(radius / cell), blocked = new Uint8Array(W * H);
  const disk = [];
  for (let dj = -R; dj <= R; dj++) for (let di = -R; di <= R; di++) if (Math.hypot(di, dj) * cell <= radius) disk.push([di, dj]);
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) if (wall[j * W + i]) {
    const k = j * W + i; blocked[k] = 1;   // in the middle of a wall: its neighbours grow for it (the nearest wall to a free cell always has a free side)
    if ((!i || wall[k - 1]) && (i === W - 1 || wall[k + 1]) && (!j || wall[k - W]) && (j === H - 1 || wall[k + W])) continue;
    for (const [di, dj] of disk) { const a = i + di, b = j + dj; if (a >= 0 && b >= 0 && a < W && b < H) blocked[b * W + a] = 1; }
  }
  for (const r of ramps) if (!past.includes(r)) for (let k = 0; k < W * H; k++) { const x = cx(k % W), y = cy(Math.floor(k / W));
    if (onRamp(r, x, y, off.includes(r) ? 0 : RUN)) { const d = offMid(r, x, y); if (d > MID) blocked[k] = 1; else if (onRamp(r, x, y)) blocked[k] = 0; } }
  const gi = p => Math.max(0, Math.min(W - 1, Math.floor((p.x - x0) / cell))), gj = p => Math.max(0, Math.min(H - 1, Math.floor((p.y - y0) / cell)));
  const s = gj(from) * W + gi(from), g0 = gj(to) * W + gi(to);
  // the robot may start "in" a grown wall (it is near one): it is there, so that spot is free
  const start = s;
  { const si = s % W, sj = (s - si) / W, r = Math.ceil((radius + 0.1) / cell);
    for (let dj = -r; dj <= r; dj++) for (let di = -r; di <= r; di++) {
      const a = si + di, b = sj + dj;
      if (a >= 0 && b >= 0 && a < W && b < H && Math.hypot(di, dj) * cell <= radius + 0.1 && !wall[b * W + a]) blocked[b * W + a] = 0;
    } }
  for (const r of past) for (let k = 0; k < W * H; k++) if (onRamp(r, cx(k % W), cy(Math.floor(k / W)))) blocked[k] = 1;
  let goal = g0;
  if (blocked[goal]) {   // the spot is too close to a wall: the nearest free cell within 1 m (2 m from a table's middle)
    let best = -1, bd = Infinity;
    const gi0 = goal % W, gj0 = (goal - gi0) / W, r = Math.ceil((zones && zones.areas.some(a => a.solid && inside(a.pts, to.x, to.y)) ? 2 : 1) / cell);
    for (let dj = -r; dj <= r; dj++) for (let di = -r; di <= r; di++) {
      const a = gi0 + di, b = gj0 + dj;
      if (a < 0 || b < 0 || a >= W || b >= H || blocked[b * W + a]) continue;
      const d = Math.hypot(di, dj); if (d < bd) { bd = d; best = b * W + a; }
    }
    if (best < 0) return { ok: false, path: [], note: 'the spot is inside a wall or desk' };
    goal = best;
  }

  // A* (8-connected), binary heap
  const gs = new Float32Array(W * H).fill(Infinity), came = new Int32Array(W * H).fill(-1), done = new Uint8Array(W * H);
  const heap = [];
  const hf = k => { const i = k % W, j = (k - i) / W, gi1 = goal % W, gj1 = (goal - gi1) / W; return Math.hypot(i - gi1, j - gj1); };
  const push = (k, f) => { heap.push([f, k]); let n = heap.length - 1; while (n > 0) { const p = (n - 1) >> 1; if (heap[p][0] <= heap[n][0]) break; [heap[p], heap[n]] = [heap[n], heap[p]]; n = p; } };
  const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let n = 0; for (;;) { const l = 2 * n + 1, r = l + 1; let m = n; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === n) break; [heap[m], heap[n]] = [heap[n], heap[m]]; n = m; } } return top; };
  gs[start] = 0; push(start, hf(start));
  const steps = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, Math.SQRT2], [1, -1, Math.SQRT2], [-1, 1, Math.SQRT2], [-1, -1, Math.SQRT2]];
  while (heap.length) {
    const [, k] = pop();
    if (done[k]) continue; done[k] = 1;
    if (k === goal) break;
    const i = k % W, j = (k - i) / W;
    for (const [di, dj, c] of steps) {
      const a = i + di, b = j + dj;
      if (a < 0 || b < 0 || a >= W || b >= H) continue;
      const n = b * W + a;
      if (blocked[n]) continue;
      const g = gs[k] + c * (unk[n] ? unknownCost : 1) * (slow[n] ? 8 : 1);
      if (g < gs[n]) { gs[n] = g; came[n] = k; push(n, g + hf(n)); }
    }
  }
  if (!done[goal]) return { ok: false, path: [], note: NO_WAY };
  const cells = [];
  for (let k = goal; k !== -1; k = came[k]) cells.push(k);
  cells.reverse();
  const pts = cells.map(k => ({ x: cx(k % W), y: cy((k - k % W) / W) }));
  // shorten: keep a point only when the straight line to the next kept one would cross a blocked cell
  const clear = (p, q) => {
    const n = Math.ceil(Math.hypot(q.x - p.x, q.y - p.y) / (cell / 2));
    for (let m = 0; m <= n; m++) { const x = p.x + (q.x - p.x) * m / Math.max(1, n), y = p.y + (q.y - p.y) * m / Math.max(1, n); if (blocked[gj({ x, y }) * W + gi({ x, y })]) return false; }
    return true;
  };
  const out = [{ x: from.x, y: from.y }];
  let a = 0;
  while (a < pts.length - 1) {
    let b = pts.length - 1;
    while (b > a + 1 && !clear(pts[a], pts[b])) b--;
    out.push(pts[b]); a = b;
  }
  if (goal === g0) out[out.length - 1] = { x: to.x, y: to.y };
  return { ok: true, path: out, cost: gs[goal] * cell, note: goal === g0 ? '' : 'the spot is close to a wall: going as near as fits', ...(goal === g0 ? {} : { near: true }) };
}

function lookahead(path, at, m) {
  if (!path.length) return null;
  // closest segment
  let best = 0, bd = Infinity, bt = 0;
  for (let k = 0; k < path.length - 1; k++) {
    const p = path[k], q = path[k + 1], dx = q.x - p.x, dy = q.y - p.y, L2 = dx * dx + dy * dy || 1e-9;
    const t = Math.max(0, Math.min(1, ((at.x - p.x) * dx + (at.y - p.y) * dy) / L2));
    const d = Math.hypot(p.x + t * dx - at.x, p.y + t * dy - at.y);
    if (d < bd) { bd = d; best = k; bt = t; }
  }
  let k = best, t = bt, left = m;
  while (k < path.length - 1) {
    const p = path[k], q = path[k + 1], L = Math.hypot(q.x - p.x, q.y - p.y), rest = L * (1 - t);
    if (rest >= left) { const f = t + left / Math.max(L, 1e-9); return { x: p.x + (q.x - p.x) * f, y: p.y + (q.y - p.y) * f }; }
    left -= rest; k++; t = 0;
  }
  return { ...path[path.length - 1] };
}

module.exports = { planRoute, lookahead };
