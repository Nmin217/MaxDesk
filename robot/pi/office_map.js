'use strict';
/**
 * The office map made by tools/pi_bench.js (slam.js), made usable by the real desk app (2026-12-24). Pure JS, no IO.
 *
 *   cleanMap(saved)          tidy a saved slam.js map -> { saved, stats }. The input is not changed.
 *   mapFromImage(img)        a saved map from slam.image() / a picture of it, when the map file itself is not at hand
 *   squareAngle(saved)       how far the office's walls are turned from the map's own axes (radians, -45..45 deg)
 *   makeRoom(saved, size)    where the map sits in the app's room: { a, tx, ty } (metres, y up), used by toRoom()
 *   createFinder(saved)      "where am I?": finder.start(points, hint), then finder.step(ms) until it answers
 *
 * What the clean-up does, and why:
 *   - Rays that slip out through a window, a doorway or a gap paint long thin fans of "floor" outside the office. Floor
 *     that is only reachable through (or as) a strip narrower than 2 x REACH is dropped, with the walls drawn out there.
 *   - Pinholes the rays skipped inside open floor are filled in.
 *   - A lone dot hit only once or twice is dropped. Well-confirmed dots stay: they are chair and table legs.
 * Nothing real is lost for good: whatever the LiDAR sees again goes straight back into the map while driving.
 */
const OCC = 0.6, FREE = -0.6;          // as slam.js
const REACH = 0.3;                     // m
const WALL_NEAR = 0.25;                // m: walls this close to kept floor are kept
const WEAK = 1.5;                      // log-odds: below this a lone dot has been hit about twice

function decode(saved) {
  const b = Buffer.from(saved.lo8, 'base64'), lo = new Int8Array(b.length);
  for (let k = 0; k < b.length; k++) lo[k] = b[k] << 24 >> 24;
  return lo;                           // log-odds x 30
}
const encode = lo => Buffer.from(lo.buffer, lo.byteOffset, lo.length).toString('base64');

function bounds(lo, n) {
  let x0 = n, y0 = n, x1 = -1, y1 = -1;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) if (lo[j * n + i]) { if (i < x0) x0 = i; if (i > x1) x1 = i; if (j < y0) y0 = j; if (j > y1) y1 = j; }
  return { x0, y0, x1, y1 };
}

/** Distance (in cells) from every cell to the nearest cell where src is 1 (two-pass chamfer). */
function distance(src, w, h) {
  const d = new Float32Array(w * h), A = 1, B = Math.SQRT2;
  for (let k = 0; k < w * h; k++) d[k] = src[k] ? 0 : 1e6;
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const k = j * w + i; let v = d[k]; if (!v) continue;
    if (i) v = Math.min(v, d[k - 1] + A);
    if (j) { v = Math.min(v, d[k - w] + A); if (i) v = Math.min(v, d[k - w - 1] + B); if (i < w - 1) v = Math.min(v, d[k - w + 1] + B); }
    d[k] = v;
  }
  for (let j = h - 1; j >= 0; j--) for (let i = w - 1; i >= 0; i--) {
    const k = j * w + i; let v = d[k]; if (!v) continue;
    if (i < w - 1) v = Math.min(v, d[k + 1] + A);
    if (j < h - 1) { v = Math.min(v, d[k + w] + A); if (i < w - 1) v = Math.min(v, d[k + w + 1] + B); if (i) v = Math.min(v, d[k + w - 1] + B); }
    d[k] = v;
  }
  return d;
}

/** Connected groups of cells where src is 1 (8 neighbours) -> { id per cell (0 = none), groups: [[cells], ...] }. */
function groupsOf(src, w, h) {
  const id = new Int32Array(w * h), groups = [];
  for (let s = 0; s < w * h; s++) {
    if (!src[s] || id[s]) continue;
    const q = [s]; id[s] = groups.length + 1;
    for (let m = 0; m < q.length; m++) {
      const i = q[m] % w, j = (q[m] - i) / w;
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
        const a = i + di, b = j + dj; if (a < 0 || b < 0 || a >= w || b >= h) continue;
        const k = b * w + a; if (src[k] && !id[k]) { id[k] = groups.length + 1; q.push(k); }
      }
    }
    groups.push(q);
  }
  return { id, groups };
}

function cleanMap(saved) {
  const n = saved.n, full = decode(saved), B = bounds(full, n), stats = { floorDropped: 0, wallsDropped: 0, dotsDropped: 0, holesFilled: 0 };
  if (B.x1 < 0) return { saved: { ...saved }, stats };
  const pad = 3, X0 = Math.max(0, B.x0 - pad), Y0 = Math.max(0, B.y0 - pad), w = Math.min(n - 1, B.x1 + pad) - X0 + 1, h = Math.min(n - 1, B.y1 + pad) - Y0 + 1;
  const lo = new Int8Array(w * h);
  for (let j = 0; j < h; j++) lo.set(full.subarray((j + Y0) * n + X0, (j + Y0) * n + X0 + w), j * w);
  const wall = k => lo[k] > OCC * 30, free = k => lo[k] < FREE * 30;
  for (let pass = 0; pass < 2; pass++) {              // pinholes
    const fill = [];
    for (let j = 1; j < h - 1; j++) for (let i = 1; i < w - 1; i++) {
      const k = j * w + i; if (wall(k) || free(k)) continue;
      let f = 0; for (const o of [-w - 1, -w, -w + 1, -1, 1, w - 1, w, w + 1]) if (free(k + o)) f++;
      if (f >= 5) fill.push(k);
    }
    for (const k of fill) lo[k] = Math.round((FREE - 0.2) * 30);
    stats.holesFilled += fill.length;
  }
  const W = new Uint8Array(w * h); for (let k = 0; k < w * h; k++) W[k] = wall(k) ? 1 : 0;
  for (const g of groupsOf(W, w, h).groups) if (g.length <= 2 && g.every(k => lo[k] < WEAK * 30)) {   // lone weak dots
    for (const k of g) { lo[k] = 0; W[k] = 0; } stats.dotsDropped++;
  }
  // Floor with REACH of open floor all round it; the biggest connected piece of that is the office.
  const cell = saved.cell, edge = new Uint8Array(w * h);
  for (let k = 0; k < w * h; k++) edge[k] = free(k) ? 0 : 1;
  const de = distance(edge, w, h), core = new Uint8Array(w * h);
  for (let k = 0; k < w * h; k++) core[k] = de[k] >= REACH / cell ? 1 : 0;
  const best = groupsOf(core, w, h).groups.sort((a, b) => b.length - a.length)[0];
  if (!best) return { saved: { ...saved }, stats };   // hardly any map yet: leave it alone
  const main = new Uint8Array(w * h); for (const k of best) main[k] = 1;
  const dm = distance(main, w, h), keep = new Uint8Array(w * h);
  for (let k = 0; k < w * h; k++) keep[k] = free(k) && dm[k] <= (REACH + cell) / cell ? 1 : 0;
  const dk = distance(keep, w, h);
  for (let k = 0; k < w * h; k++) {
    if (!lo[k]) continue;
    if (W[k] ? dk[k] <= WALL_NEAR / cell : keep[k]) continue;
    if (W[k]) stats.wallsDropped++; else if (free(k)) stats.floorDropped++;
    lo[k] = 0;
  }
  const out = new Int8Array(n * n);
  for (let j = 0; j < h; j++) out.set(lo.subarray(j * w, (j + 1) * w), (j + Y0) * n + X0);
  return { saved: { ...saved, lo8: encode(out) }, stats };
}

/** img: { cell, w, h, cells } as slam.image() gives it. Its middle becomes the map's origin. */
function mapFromImage(img, { size = 60 } = {}) {
  const n = Math.round(size / img.cell), lo = new Int8Array(n * n), X0 = (n - img.w) >> 1, Y0 = (n - img.h) >> 1;
  if (X0 < 0 || Y0 < 0) throw new Error('the picture is bigger than a map can be');
  for (let j = 0; j < img.h; j++) for (let i = 0; i < img.w; i++) {
    const c = img.cells[j * img.w + i];
    if (c !== '0') lo[(j + Y0) * n + i + X0] = c === '2' ? 66 : -45;   // fairly sure, not certain: one second of looking changes it
  }
  return { cell: img.cell, n, pose: { x: 0, y: 0, h: 0 }, turns: 1000, lo8: encode(lo) };
}

function wallPoints(saved) {
  const lo = decode(saved), n = saved.n, out = [];
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) if (lo[j * n + i] > OCC * 30) out.push([(i - n / 2 + 0.5) * saved.cell, (j - n / 2 + 0.5) * saved.cell]);
  return out;
}

/** The turn that makes the walls line up best with the axes: seen edge-on, straight walls pile up into sharp peaks. */
function squareAngle(saved) {
  const pts = wallPoints(saved); if (pts.length < 100) return 0;
  const sharp = a => {
    const c = Math.cos(a), s = Math.sin(a), hx = new Map(), hy = new Map(); let sum = 0;
    for (const [x, y] of pts) { const u = Math.round((x * c - y * s) / 0.05), v = Math.round((x * s + y * c) / 0.05); hx.set(u, (hx.get(u) || 0) + 1); hy.set(v, (hy.get(v) || 0) + 1); }
    for (const m of [hx, hy]) for (const q of m.values()) sum += q * q;
    return sum;
  };
  let best = 0, bs = sharp(0) * 1.02;      // only turn the map when that is clearly better
  for (const [span, step] of [[45, 1], [1, 0.25]]) { const c = best; for (let d = -span; d < span + 1e-9; d += step) { const a = c + d * Math.PI / 180, q = sharp(a); if (q > bs) { bs = q; best = a; } } }
  return best;
}

/** Map metres (y up) -> room metres (x right, y DOWN, as the app draws it). size: { w, h } metres. */
function makeRoom(saved, { w, h }) {
  const a = squareAngle(saved), c = Math.cos(a), s = Math.sin(a), lo = decode(saved), n = saved.n;
  let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    if (!lo[j * n + i]) continue;
    const x = (i - n / 2 + 0.5) * saved.cell, y = (j - n / 2 + 0.5) * saved.cell, u = x * c - y * s, v = x * s + y * c;
    if (u < x0) x0 = u; if (u > x1) x1 = u; if (v < y0) y0 = v; if (v > y1) y1 = v;
  }
  if (x1 < x0) x0 = x1 = y0 = y1 = 0;
  const snap = v => +(Math.round(v / saved.cell) * saved.cell).toFixed(4);   // whole cells, or rows of cells would fall between two
  return { a, tx: snap(w / 2 - (x0 + x1) / 2), ty: snap(h / 2 + (y0 + y1) / 2), w, h, officeW: +(x1 - x0).toFixed(1), officeH: +(y1 - y0).toFixed(1) };
}
// Heading: map h = counter-clockwise from +x; the app's th = clockwise from "up the screen".
function toRoom(r, p) { const c = Math.cos(r.a), s = Math.sin(r.a); return { x: p.x * c - p.y * s + r.tx, y: r.ty - (p.x * s + p.y * c), th: Math.PI / 2 - (p.h || 0) - r.a }; }
function toMap(r, q) { const c = Math.cos(r.a), s = Math.sin(r.a), u = q.x - r.tx, v = r.ty - q.y; return { x: u * c + v * s, y: -u * s + v * c, h: Math.PI / 2 - (q.th || 0) - r.a }; }

/**
 * "Where am I?" on a saved map, from one LiDAR turn and no idea of the position. Tries every open spot every 20 cm and
 * every 5 deg with a thinned scan, refines the best ones with the full scan, then answers only if one spot is clearly
 * right. Points that land on floor the map knows is open count against a spot: that is what tells look-alikes apart.
 * Limits measured on the recorded office (2026-12-24): with 15 new things in the room and 30 spots emptied it answered 9 times
 * out of 10. Standing where nothing was ever mapped, or with too much changed, the best wrong spot fitted under 40 %.
 * Work is done in slices (step(ms)), so the control loop never waits for it.
 */
function createFinder(saved, { minFit = 0.7, maxWrong = 0.2, margin = 0.2 } = {}) {
  const lo = decode(saved), n = saved.n, cell = saved.cell, B = bounds(lo, n);
  if (B.x1 < 0) return { start() {}, step: () => ({ ok: false, why: 'the map is empty' }) };
  const w = B.x1 - B.x0 + 1, h = B.y1 - B.y0 + 1, wall = new Uint8Array(w * h), open = new Uint8Array(w * h);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const v = lo[(j + B.y0) * n + i + B.x0]; wall[j * w + i] = v > OCC * 30 ? 1 : 0; open[j * w + i] = v < FREE * 30 ? 1 : 0; }
  const D = distance(wall, w, h);      // cells to the nearest wall
  const ox = (B.x0 - n / 2) * cell, oy = (B.y0 - n / 2) * cell;
  const spots = [], ST = Math.round(0.2 / cell);
  for (let j = 0; j < h; j += ST) for (let i = 0; i < w; i += ST) if (open[j * w + i] && D[j * w + i] * cell >= 0.25) spots.push([ox + (i + 0.5) * cell, oy + (j + 0.5) * cell]);
  const NA = 72, AG = 2 * Math.PI / NA;
  let job = null;

  // fit: 1 = every point on a wall (falls to 0 at `sig` metres away). wrong: share of points well inside open floor.
  function rate(pts, x, y, a, sig) {
    const c = Math.cos(a), s = Math.sin(a), R = sig / cell; let sum = 0, bad = 0;
    for (const p of pts) {
      const i = Math.floor((x + p.x * c - p.y * s - ox) / cell), j = Math.floor((y + p.x * s + p.y * c - oy) / cell);
      if (i < 0 || j < 0 || i >= w || j >= h) continue;
      const d = D[j * w + i];
      if (d < R) sum += 1 - (d / R) * (d / R); else if (open[j * w + i] && d * cell > 0.3) bad++;
    }
    return { fit: sum / pts.length, wrong: bad / pts.length };
  }
  function refine(pts, q) {
    let b = { ...q, v: -1e9 };
    for (const [r, st, ra, sa, sig] of [[0.15, 0.05, 4, 1, 0.2], [0.04, 0.02, 0.75, 0.25, 0.15]]) {
      const c = { ...b }; b.v = -1e9;
      for (let a = -ra; a <= ra + 1e-9; a += sa) for (let u = -r; u <= r + 1e-9; u += st) for (let v = -r; v <= r + 1e-9; v += st) {
        const k = rate(pts, c.x + u, c.y + v, c.h + a * Math.PI / 180, sig), val = k.fit - k.wrong;
        if (val > b.v) b = { x: c.x + u, y: c.y + v, h: c.h + a * Math.PI / 180, v: val, ...k };
      }
    }
    return b;
  }
  const thin = (pts, m) => { const s = Math.max(1, pts.length / m), o = []; for (let k = 0; k < pts.length; k += s) o.push(pts[Math.floor(k)]); return o; };
  const far = (a, b) => Math.hypot(a.x - b.x, a.y - b.y) > 0.4 || Math.abs(Math.atan2(Math.sin(a.h - b.h), Math.cos(a.h - b.h))) > 0.3;
  const good = b => b.fit >= minFit && b.wrong <= maxWrong;

  return {
    rate: (pts, p) => rate(pts, p.x, p.y, p.h, 0.15),
    /** The best fit within 15 cm and 4 deg of p: { x, y, h, fit, wrong }. */
    near: (pts, p) => refine(thin(pts, 240), p),
    /** points: [{x, y}] hits, robot frame. hint: the last known pose, tried first (null = none). */
    start(points, hint = null) { job = { full: thin(points, 240), few: thin(points, 45), k: 0, top: [], done: [], hint }; },
    get busy() { return !!job; },
    /** Work for about `ms`. undefined = not finished; else { ok, pose, fit, wrong, why }. */
    step(ms = Infinity) {
      if (!job) return { ok: false, why: 'nothing to look for' };
      const J = job, t0 = performance.now(), end = r => { job = null; return r; };
      if (J.full.length < 40) return end({ ok: false, why: 'the LiDAR sees too little here' });
      if (J.hint) {
        const b = refine(J.full, J.hint); J.hint = null;
        if (b.fit >= 0.8 && b.wrong <= 0.06) return end({ ok: true, pose: { x: b.x, y: b.y, h: b.h }, fit: b.fit, wrong: b.wrong, near: true });
        if (performance.now() - t0 > ms) return undefined;
      }
      const T = J.top;
      while (J.k < spots.length) {
        const [x, y] = spots[J.k++]; let b = null;
        for (let a = 0; a < NA; a++) { const r = rate(J.few, x, y, a * AG, 0.3), v = r.fit - r.wrong; if (!b || v > b.v) b = { x, y, h: a * AG, v }; }
        if (T.length < 40 || b.v > T[T.length - 1].v) { T.push(b); T.sort((p, q) => q.v - p.v); if (T.length > 40) T.pop(); }
        if (performance.now() - t0 > ms) return undefined;
      }
      while (T.length) { J.done.push(refine(J.full, T.shift())); if (performance.now() - t0 > ms) return undefined; }
      const L = J.done.sort((p, q) => q.v - p.v), b = L[0], rival = b && L.find(q => far(q, b));
      if (!b || !good(b)) return end({ ok: false, why: 'nothing on the map looks like this spot', best: b });
      if (rival && rival.v > b.v - (b.fit >= 0.9 && b.wrong <= 0.03 ? 0.12 : margin)) return end({ ok: false, why: 'two spots on the map look the same from here', best: b, rival });
      return end({ ok: true, pose: { x: b.x, y: b.y, h: Math.atan2(Math.sin(b.h), Math.cos(b.h)) }, fit: b.fit, wrong: b.wrong, lead: rival ? b.v - rival.v : 1 });
    }
  };
}

module.exports = { cleanMap, mapFromImage, squareAngle, makeRoom, toRoom, toMap, createFinder, decode };
