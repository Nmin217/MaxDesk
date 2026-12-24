'use strict';
/**
 * Office map while driving (2026-12-23): a small 2D SLAM for ONE LiDAR + wheel odometry, pure JS, no IO.
 *
 *   const slam = createSlam({ cell: 0.05 });
 *   slam.update(points, odom, t, origin)   once per LiDAR turn. points: [{x, y}] hits in ROBOT frame (+x forward,
 *                                           +y left, metres); odom: wheel odometry {x, y, h} (any fixed frame);
 *                                           origin: the LiDAR's spot in robot frame {x, y} (free-space rays start there)
 *        -> { pose: {x, y, h} in MAP frame, score (0..1, how well the turn fitted the map), matched (bool) }
 *   slam.pose                               the latest map-frame pose
 *   slam.image()                            { cell, x0, y0, w, h, cells: string } for drawing: per cell
 *                                           '0' unknown, '1' free, '2' wall/thing   (x0, y0 = map coords of cell 0,0)
 *   slam.toJSON() / createSlam({ saved })   keep a map between runs
 *
 * How (the usual recipe, kept small enough for the Pi 5 at 10 turns/s):
 *   - Occupancy grid in log-odds: each turn, cells along each ray become a bit more "free", the end cell a lot more
 *     "occupied". Clamped, so a moved chair can fade out again.
 *   - Before adding a turn, its pose is FOUND: start from the last map pose plus the wheel odometry since, then try
 *     small shifts and turns (correlative scan matching: +-0.2 m, +-8 deg, coarse then fine) and keep the one whose
 *     points land best on known walls. Wheels slip and drift; walls don't.
 *   - A turn only goes into the map when it fitted well (or while the map is still young), so one bad match doesn't
 *     smear the map. No loop closing: fine for an office, not for a building.
 *   - mapRange (2026-12-24): points further away than this still help to find the pose, but are not drawn. Past ~6 m the
 *     C1's rays are over 7 cm apart, so far things come out as loose dots and thin fans of floor.
 */

const L_HIT = 0.9, L_MISS = -0.35, L_MIN = -2.5, L_MAX = 3.5, OCC = 0.6, FREE = -0.6;

function createSlam({ cell = 0.05, size = 60, maxRange = 10, mapRange = maxRange, saved = null, searchM = 0.2, searchDeg = 8,
  minScore = 0.45, youngTurns = 15, matchPoints = Infinity } = {}) {
  const N = Math.round(size / cell), HALF = N / 2;
  let lo = new Float32Array(N * N);    // log-odds
  let lik = new Float32Array(N * N);   // how wall-like each cell is, blurred: the matcher's score field
  let pose = { x: 0, y: 0, h: 0 }, lastOdom = null, turns = 0;
  let bx0 = N, by0 = N, bx1 = -1, by1 = -1;   // touched area, for image()
  const id = saved && saved.id || Date.now().toString(36) + Math.random().toString(36).slice(2, 7);   // which map this is
  const changed = new Set();                  // cells that became wall / floor / unknown since the last takeChanges()
  const kind = v => (v > OCC ? 2 : v < FREE ? 1 : 0);

  const ix = x => Math.floor(x / cell) + HALF, iy = y => Math.floor(y / cell) + HALF;
  const inside = (i, j) => i >= 0 && j >= 0 && i < N && j < N;
  const KERN = [[0, 0, 1], [1, 0, 0.55], [-1, 0, 0.55], [0, 1, 0.55], [0, -1, 0.55],
    [1, 1, 0.35], [-1, 1, 0.35], [1, -1, 0.35], [-1, -1, 0.35], [2, 0, 0.15], [-2, 0, 0.15], [0, 2, 0.15], [0, -2, 0.15]];

  function stamp(i, j) {   // a cell became a wall: raise the score field around it
    for (const [di, dj, v] of KERN) {
      const a = i + di, b = j + dj;
      if (inside(a, b)) { const k = b * N + a; if (lik[k] < v) lik[k] = v; }
    }
  }
  // A wall went away (a moved chair): the score field round it is worked out again, or the ghost would keep pulling the pose.
  function unstamp(i, j) {
    for (const [di, dj] of KERN) {
      const a = i + di, b = j + dj; if (!inside(a, b)) continue;
      let m = 0;
      for (const [ei, ej, v] of KERN) { const p = a + ei, q = b + ej; if (v > m && inside(p, q) && lo[q * N + p] > OCC) m = v; }
      lik[b * N + a] = m;
    }
  }
  function touch(i, j) { if (i < bx0) bx0 = i; if (j < by0) by0 = j; if (i > bx1) bx1 = i; if (j > by1) by1 = j; }

  if (saved) {
    if (saved.cell !== cell || saved.n !== N) throw new Error('saved map: different cell size');
    const buf = Buffer.from(saved.lo8, 'base64');   // log-odds x 30, as signed bytes (1.4 MB for 60 x 60 m)
    for (let k = 0; k < N * N; k++) lo[k] = (buf[k] << 24 >> 24) / 30;
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) if (lo[j * N + i] !== 0) { touch(i, j); if (lo[j * N + i] > OCC) stamp(i, j); }
    pose = { ...saved.pose }; turns = saved.turns || youngTurns;
  }

  function score(pts, p) {
    const c = Math.cos(p.h), s = Math.sin(p.h);
    let sum = 0;
    for (const q of pts) {
      const i = ix(p.x + q.x * c - q.y * s), j = iy(p.y + q.x * s + q.y * c);
      if (inside(i, j)) sum += lik[j * N + i];
    }
    return sum / pts.length;
  }

  function match(pts, guess) {
    let best = guess, bestS = score(pts, guess);
    // coarse grid, then two finer rounds around the best
    for (const [dm, dd, steps] of [[searchM / 4, searchDeg / 4, 4], [searchM / 16, searchDeg / 16, 3], [searchM / 48, searchDeg / 48, 2]]) {
      const c0 = best;
      for (let a = -steps; a <= steps; a++) {
        const h = c0.h + a * dd * Math.PI / 180;
        for (let u = -steps; u <= steps; u++) for (let v = -steps; v <= steps; v++) {
          const p = { x: c0.x + u * dm, y: c0.y + v * dm, h };
          const sc = score(pts, p);
          if (sc > bestS + 1e-9) { bestS = sc; best = p; }
        }
      }
    }
    return { pose: best, score: bestS };
  }

  function integrate(pts, p, origin) {
    const c = Math.cos(p.h), s = Math.sin(p.h);
    const hit = new Set(), gone = new Set();
    for (const q of pts) {
      const lx = q.ox === undefined ? origin.x : q.ox, ly = q.oy === undefined ? origin.y : q.oy;   // the LiDAR that saw it
      const i0 = ix(p.x + lx * c - ly * s), j0 = iy(p.y + lx * s + ly * c);
      const far = Math.hypot(q.x - lx, q.y - ly), cut = far > mapRange ? mapRange / far : 1;
      const ex = lx + (q.x - lx) * cut, ey = ly + (q.y - ly) * cut;
      const i1 = ix(p.x + ex * c - ey * s), j1 = iy(p.y + ex * s + ey * c);
      if (!inside(i1, j1)) continue;
      // free cells along the ray (Bresenham), not the end cell
      let x = i0, y = j0;
      const dx = Math.abs(i1 - i0), dy = -Math.abs(j1 - j0), sx = i0 < i1 ? 1 : -1, sy = j0 < j1 ? 1 : -1;
      let err = dx + dy;
      while (!(x === i1 && y === j1)) {
        if (inside(x, y)) {
          const k = y * N + x, was = lo[k]; lo[k] = Math.max(L_MIN, was + L_MISS); touch(x, y);
          if (kind(was) !== kind(lo[k])) { changed.add(k); if (was > OCC) gone.add(k); }
        }
        const e2 = 2 * err;
        if (e2 >= dy) { err += dy; x += sx; }
        if (e2 <= dx) { err += dx; y += sy; }
      }
      if (cut === 1) hit.add(j1 * N + i1);
    }
    for (const k of hit) {
      const was = lo[k];
      lo[k] = Math.min(L_MAX, lo[k] + L_HIT - L_MISS);   // undo this turn's miss on it too
      const i = k % N, j = (k - i) / N;
      touch(i, j);
      if (kind(was) !== kind(lo[k])) changed.add(k);
      if (lo[k] > OCC && !(was > OCC)) { stamp(i, j); gone.delete(k); }
    }
    for (const k of gone) if (!(lo[k] > OCC)) unstamp(k % N, (k - k % N) / N);
  }

  function update(points, odom, t, origin = { x: 0, y: 0 }) {
    const pts = points.filter(q => Number.isFinite(q.x) && Number.isFinite(q.y) && Math.hypot(q.x - (q.ox === undefined ? origin.x : q.ox), q.y - (q.oy === undefined ? origin.y : q.oy)) <= maxRange);
    // predict from the wheels: the odometry change since last turn, in the robot's own frame, applied to the map pose
    let guess = pose;
    if (lastOdom && odom) {
      const c0 = Math.cos(lastOdom.h), s0 = Math.sin(lastOdom.h), dx = odom.x - lastOdom.x, dy = odom.y - lastOdom.y;
      const fx = dx * c0 + dy * s0, fy = -dx * s0 + dy * c0, dh = odom.h - lastOdom.h;
      const c = Math.cos(pose.h), s = Math.sin(pose.h);
      guess = { x: pose.x + fx * c - fy * s, y: pose.y + fx * s + fy * c, h: pose.h + dh };
    }
    if (odom) lastOdom = { ...odom };
    if (pts.length < 20) { pose = guess; return { pose: { ...pose }, score: 0, matched: false }; }
    let r = { pose: guess, score: 0 };
    if (turns >= 3) r = match(pts.length > matchPoints ? pts.filter((_, k) => k * matchPoints % pts.length < matchPoints) : pts, guess);   // evenly thinned
    const ok = turns < youngTurns || r.score >= minScore;
    pose = ok ? r.pose : guess;
    if (ok) integrate(pts, pose, origin);
    turns++;
    return { pose: { ...pose }, score: r.score, matched: ok };
  }

  function image(pad = 4) {
    if (bx1 < 0) return { cell, x0: 0, y0: 0, w: 0, h: 0, cells: '' };
    const a0 = Math.max(0, bx0 - pad), b0 = Math.max(0, by0 - pad), a1 = Math.min(N - 1, bx1 + pad), b1 = Math.min(N - 1, by1 + pad);
    const w = a1 - a0 + 1, h = b1 - b0 + 1;
    let out = '';
    for (let j = b0; j <= b1; j++) for (let i = a0; i <= a1; i++) {
      const v = lo[j * N + i];
      out += v > OCC ? '2' : v < FREE ? '1' : '0';
    }
    return { cell, x0: (a0 - HALF) * cell, y0: (b0 - HALF) * cell, w, h, cells: out };
  }

  // Is the map cell at (x, y) a wall (for planning)? unknown counts as not-a-wall.
  const occupied = (x, y) => { const i = ix(x), j = iy(y); return inside(i, j) && lo[j * N + i] > OCC; };
  const known = (x, y) => { const i = ix(x), j = iy(y); return inside(i, j) && lo[j * N + i] !== 0; };

  return {
    update, image, occupied, known,
    get pose() { return { ...pose }; },
    get turns() { return turns; },
    get id() { return id; },
    get n() { return N; },
    /** odom: the wheel reading that goes with p (left out = keep following from the last one). */
    setPose(p, odom) { pose = { ...p }; if (odom) lastOdom = { ...odom }; },
    kindAt: k => kind(lo[k]),
    takeChanges() { const a = [...changed]; changed.clear(); return a; },
    toJSON() {
      const b = Buffer.alloc(N * N);
      for (let k = 0; k < N * N; k++) b[k] = Math.max(-127, Math.min(127, Math.round(lo[k] * 30))) & 255;
      return { cell, n: N, id, pose, turns, lo8: b.toString('base64') };
    }
  };
}

module.exports = { createSlam };
