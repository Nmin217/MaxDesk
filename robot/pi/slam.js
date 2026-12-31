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
 *   - grow (2026-12-30): the biggest side in metres the map may grow to by itself (0 = never). It starts at `size`, the
 *     start in the middle; near an edge it gets bigger on every side, so all coordinates stay the same.
 *   - square (2026-12-30): walls in a building stand at right angles. The heading creeps a little every metre (12 deg
 *     after 100 m: the owner's hall bent, and came out twice on the way back), so each turn's own wall direction is held
 *     to the direction the walls had at the start. Turns without clear straight walls, or that fit badly that way, go on as before.
 *   - lock(true) (2026-12-31): a finished map (it has its drawn floor plan) is only used to find the pose, never drawn on. Along a plain hallway
 *     the pose slid 0.4 m, was drawn in there, and the map then held it there: walls came out twice, passers-by stayed as walls, and no route was left.
 *   - mapRange (2026-12-24): points further away than this still help to find the pose, but are not drawn. Past ~6 m the
 *     C1's rays are over 7 cm apart, so far things come out as loose dots and thin fans of floor.
 */

const L_HIT = 0.9, L_MISS = -0.35, L_MIN = -2.5, L_MAX = 3.5, OCC = 0.6, FREE = -0.6;

/** Which way the straight walls in one turn run, mod 90 deg, robot frame -> { a (rad), share (0..1 of them that agree), len (m) } */
function wallAngle(p) {
  const S = [];
  for (let i = 0; i < p.length; i++) for (const k of [3, 6]) {
    const q = p[i + k]; if (!q) continue;
    const dx = q.x - p[i].x, dy = q.y - p[i].y, l = Math.hypot(dx, dy); if (l < 0.12 || l > 1) continue;
    let ok = true; for (let m = 1; ok && m < k; m++) ok = Math.abs((p[i + m].x - p[i].x) * dy - (p[i + m].y - p[i].y) * dx) / l <= 0.025;
    if (ok) S.push([4 * Math.atan2(dy, dx), l]);
  }
  let all = 0, c = 0, s = 0; for (const [a, l] of S) { all += l; c += l * Math.cos(a); s += l * Math.sin(a); }
  for (let r = 0, m = Math.atan2(s, c); r < 3; r++, m = Math.atan2(s, c)) { c = s = 0; for (const [a, l] of S) if (Math.cos(a - m) > 0.878) { c += l * Math.cos(a); s += l * Math.sin(a); } }
  const len = Math.hypot(c, s); return { a: Math.atan2(s, c) / 4, share: all ? len / all : 0, len };
}
const quarter = a => Math.atan2(Math.sin(4 * a), Math.cos(4 * a)) / 4;   // to +-45 deg

function createSlam({ cell = 0.05, size = 60, maxRange = 10, mapRange = maxRange, saved = null, searchM = 0.2, searchDeg: turnDeg = 8,
  minScore = 0.45, youngTurns = 15, matchPoints = Infinity, grow = 0, square = false } = {}) {
  let N = saved ? saved.n : Math.round(size / cell), HALF = N / 2;
  let lo = new Float32Array(N * N);    // log-odds
  let lik = new Float32Array(N * N);   // how wall-like each cell is, blurred: the matcher's score field
  let pose = { x: 0, y: 0, h: 0 }, lastOdom = null, turns = 0;
  let locked = false, weak = 0, layer = null;   // layer: what changed since the map was finished (map_changes.js)
  let axis = saved ? (Number.isFinite(saved.axis) ? saved.axis : null) : null, ac = 0, as = 0;   // the walls' direction on the map; an older map has none: not squared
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
    if (saved.cell !== cell || !(saved.n > 0) || saved.n % 2) throw new Error('saved map: different cell size');
    const buf = Buffer.from(saved.lo8, 'base64');   // log-odds x 30, as signed bytes (1.4 MB for 60 x 60 m)
    for (let k = 0; k < N * N; k++) lo[k] = (buf[k] << 24 >> 24) / 30;
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) if (lo[j * N + i] !== 0) { touch(i, j); if (lo[j * N + i] > OCC) stamp(i, j); }
    pose = { ...saved.pose }; turns = saved.turns || youngTurns;
  }

  // Room for a whole LiDAR turn around p, and 20 m more. Same amount on every side: the start stays the middle.
  function growFor(p) {
    const need = Math.max(Math.abs(p.x), Math.abs(p.y)) + maxRange + 1; if (need <= HALF * cell) return;
    const n = Math.min(2 * Math.ceil(grow / cell / 2), 2 * Math.ceil((need + 20) / cell)); if (n <= N) return;
    const d = (n - N) / 2, up = old => { const a = new Float32Array(n * n); for (let j = by0 - 3; j <= by1 + 3; j++) if (j >= 0 && j < N) a.set(old.subarray(j * N, j * N + N), (j + d) * n + d); return a; };
    if (bx1 >= 0) { lo = up(lo); lik = up(lik); bx0 += d; by0 += d; bx1 += d; by1 += d; } else { lo = new Float32Array(n * n); lik = new Float32Array(n * n); bx0 = by0 = n; }
    const old = [...changed]; changed.clear(); for (const k of old) changed.add((Math.floor(k / N) + d) * n + k % N + d);
    N = n; HALF = N / 2;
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

  // pull: what a metre away from the wheels' guess costs. In a walkway where every bit looks alike a slightly better fit further back drew it
  // along until it was 1.9 m off (31 Dec, on the locked map).
  function match(pts, guess, searchDeg = turnDeg, pull = 0) {
    let best = guess, bestS = score(pts, guess);
    // coarse grid, then two finer rounds around the best
    for (const [dm, dd, steps] of [[searchM / 4, searchDeg / 4, 4], [searchM / 16, searchDeg / 16, 3], [searchM / 48, searchDeg / 48, 2]]) {
      const c0 = best;
      for (let a = -steps; a <= steps; a++) {
        const h = c0.h + a * dd * Math.PI / 180;
        for (let u = -steps; u <= steps; u++) for (let v = -steps; v <= steps; v++) {
          const p = { x: c0.x + u * dm, y: c0.y + v * dm, h };
          const sc = score(pts, p) - (pull ? pull * Math.hypot(p.x - guess.x, p.y - guess.y) : 0);
          if (sc > bestS + 1e-9) { bestS = sc; best = p; }
        }
      }
    }
    return { pose: best, score: pull ? score(pts, best) : bestS };
  }

  function wide(pts, c0) {   // +-0.8 m, +-24 deg, on 150 points, then fine
    const thin = pts.length > 150 ? pts.filter((_, k) => k * 150 % pts.length < 150) : pts; let best = c0, bestS = score(thin, c0);
    for (let a = -8; a <= 8; a++) for (let u = -8; u <= 8; u++) for (let v = -8; v <= 8; v++) {
      const p = { x: c0.x + u * 0.1, y: c0.y + v * 0.1, h: c0.h + a * 3 * Math.PI / 180 }, sc = score(thin, p); if (sc > bestS) { bestS = sc; best = p; } }
    return match(pts, best, 4);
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
    if (grow) growFor(guess);
    if (pts.length < 20) { pose = guess; return { pose: { ...pose }, score: 0, matched: false }; }
    let r = { pose: guess, score: 0 };
    const few = pts.length > matchPoints ? pts.filter((_, k) => k * matchPoints % pts.length < matchPoints) : pts;   // evenly thinned
    const wall = square && (axis !== null || !saved) ? wallAngle(pts) : null, clear = wall && wall.share > 0.6 && wall.len > 4;
    if (turns >= 3) {
      const pull = locked ? 0.4 : 0;
      const e = clear && axis !== null ? quarter(axis - guess.h - wall.a) : 1;
      if (Math.abs(e) < 6 * Math.PI / 180) r = match(few, { ...guess, h: guess.h + e }, 0.6, pull);
      if (r.score < Math.max(minScore, 0.6)) { const q = match(few, guess, turnDeg, pull); if (q.score > r.score + 0.1 || !(r.score >= minScore)) r = q; }
    }
    // A locked map can't be smeared, so a weak fit (things moved, little in sight) is still better than wheels alone: those were 20 deg and 1 m
    // off after one full turn on the spot (31 Dec). Really weak for a second: look wider round, and go there if that
    // fits much better. Not sooner: with half the things moved 0.45 is normal, and another bit of the walkway may fit a little better.
    if (locked) {
      weak = r.score < 0.3 ? weak + 1 : 0;
      if (weak && weak % 10 === 0) { const q = wide(few, r.pose); if (q.score > r.score + 0.15) r = q; }
    }
    const ok = turns < youngTurns || r.score >= (locked ? 0.25 : minScore);
    pose = ok ? r.pose : guess;
    if (clear && !saved && ok && turns < 60) { const g = 4 * (pose.h + wall.a); ac += wall.len * Math.cos(g); as += wall.len * Math.sin(g); if (turns >= youngTurns) axis = Math.atan2(as, ac) / 4; }
    if (ok && !locked) integrate(pts, pose, origin);
    turns++;
    return { pose: { ...pose }, score: r.score, matched: ok };
  }

  function image(pad = 4) {
    if (bx1 < 0) return { cell, x0: 0, y0: 0, w: 0, h: 0, cells: '' };
    const a0 = Math.max(0, bx0 - pad), b0 = Math.max(0, by0 - pad), a1 = Math.min(N - 1, bx1 + pad), b1 = Math.min(N - 1, by1 + pad);
    const w = a1 - a0 + 1, h = b1 - b0 + 1;
    const out = Buffer.alloc(w * h); let o = 0;
    for (let j = b0; j <= b1; j++) for (let i = a0; i <= a1; i++) out[o++] = 48 + kind(lo[j * N + i]);
    if (layer) layer.each((a, b, v) => { const i = a + HALF - a0, j = b + HALF - b0; if (i >= 0 && j >= 0 && i < w && j < h) out[j * w + i] = 48 + v; });
    return { cell, x0: (a0 - HALF) * cell, y0: (b0 - HALF) * cell, w, h, cells: out.toString('latin1') };
  }

  // Is the map cell at (x, y) a wall (for planning)? unknown counts as not-a-wall.
  const occupied = (x, y) => { const i = ix(x), j = iy(y); if (layer) { if (layer.added(i - HALF, j - HALF)) return true; if (layer.gone(i - HALF, j - HALF)) return false; } return inside(i, j) && lo[j * N + i] > OCC; };
  const known = (x, y) => { const i = ix(x), j = iy(y); return inside(i, j) && lo[j * N + i] !== 0; };

  return {
    update, image, occupied, known,
    get pose() { return { ...pose }; },
    get turns() { return turns; },
    get id() { return id; },
    get n() { return N; },
    /** odom: the wheel reading that goes with p (left out = keep following from the last one). */
    setPose(p, odom) { pose = { ...p }; if (odom) lastOdom = { ...odom }; },
    lock(on) { locked = !!on; },
    /** Changes on top of the finished map: for image(), occupied() and the routes, never for finding the place. null = none. */
    setLayer(l) { layer = l; },
    get layer() { return layer; },
    baseWall(a, b) { const i = a + HALF, j = b + HALF; return inside(i, j) && lo[j * N + i] > OCC; },   // a, b: cells from the map's middle
    get locked() { return locked; },
    kindAt: k => kind(lo[k]),
    takeChanges() { const a = [...changed]; changed.clear(); return a; },
    toJSON() {
      const b = Buffer.alloc(N * N);
      for (let j = by0; j <= by1; j++) for (let k = j * N + bx0, e = j * N + bx1; k <= e; k++) b[k] = Math.max(-127, Math.min(127, Math.round(lo[k] * 30))) & 255;
      return { cell, n: N, id, pose, turns, ...(axis === null ? {} : { axis }), lo8: b.toString('base64') };
    }
  };
}

module.exports = { createSlam, wallAngle };
