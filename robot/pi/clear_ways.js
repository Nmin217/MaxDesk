'use strict';
/**
 * Where the robot has driven without trouble, on the office map (owner, 2026-12-31: "if it can confirm that a route it takes multiple
 * times is clear it can increase its speed"). Summon and Go to count each 0.4 m square once a trip, only while nothing was in the way.
 *
 *   const ways = createClearWays({ load, save, today });   load() -> { "i,j": [clean trips, day of the last one] }, save(that)
 *   ways.pass(x, y, trip)     drove here with nothing in the way
 *   ways.bad(x, y)            bumped into something here: starts again from none within 0.8 m
 *   ways.runs(points)         the fewest clean trips anywhere along these points
 *   ways.speed(set, points)   the speed for that stretch: 3 clean trips = 1.5 x the set speed, 5 = 2 x, at most TOP
 * A square not driven for a week counts as new again. The wall stop works as always: this never makes it look less far ahead.
 */
const CELL = 0.4, FRESH_DAYS = 7, STEPS = [[5, 2], [3, 1.5]], TOP = 0.65;   // m/s. The wall stop's normal distances are for up to 0.67

function createClearWays({ load = () => ({}), save = () => {}, today = () => Math.floor(Date.now() / 864e5) } = {}) {
  let cells = {}, tripOf = {}, dirty = false;
  const key = (x, y) => Math.floor(x / CELL) + ',' + Math.floor(y / CELL);
  const count = k => { const c = cells[k]; return c && today() - c[1] <= FRESH_DAYS ? c[0] : 0; };
  const at = (x, y) => count(key(x, y));
  const ways = {
    reload() { cells = {}; tripOf = {}; dirty = false; const c = load(); for (const k of Object.keys(c || {})) if (/^-?\d+,-?\d+$/.test(k) && Array.isArray(c[k]) && c[k].every(Number.isFinite)) cells[k] = [c[k][0], c[k][1]]; },
    // it never drives exactly the same line, and it is wider than a square: the squares within 0.2 m count too
    pass(x, y, trip) { for (const [a, b] of [[0, 0], [0.2, 0], [-0.2, 0], [0, 0.2], [0, -0.2]]) { const k = key(x + a, y + b); if (tripOf[k] === trip) continue; tripOf[k] = trip; cells[k] = [Math.min(9, count(k) + 1), today()]; dirty = true; } },
    bad(x, y) { for (const k of Object.keys(cells)) { const [i, j] = k.split(',').map(Number); if (Math.hypot((i + 0.5) * CELL - x, (j + 0.5) * CELL - y) < 0.8) { delete cells[k]; dirty = true; } } },
    runs(points) { return points.length ? Math.min(...points.map(p => at(p.x, p.y))) : 0; },
    speed(set, points) { const n = ways.runs(points), s = STEPS.find(q => n >= q[0]); return s ? Math.max(set, Math.min(TOP, set * s[1])) : set; },
    flush() { if (dirty) { dirty = false; save(cells); } },
    /** squares fast enough to show on the page: [x, y] of the middle */
    fast() { return Object.keys(cells).filter(k => count(k) >= STEPS[STEPS.length - 1][0]).map(k => k.split(',').map(v => +((+v + 0.5) * CELL).toFixed(2))); },
  };
  ways.reload(); return ways;
}

/** The next `ahead` metres of a path from P, a point every 0.2 m (P itself first). */
function aheadOf(path, P, ahead) {
  const out = [{ x: P.x, y: P.y }]; if (!path || path.length < 2) return out;
  let best = Infinity, seg = 0, u = 0;
  for (let k = 0; k + 1 < path.length; k++) { const a = path[k], b = path[k + 1], dx = b.x - a.x, dy = b.y - a.y, q = Math.max(0, Math.min(1, ((P.x - a.x) * dx + (P.y - a.y) * dy) / (dx * dx + dy * dy || 1))), d = Math.hypot(a.x + q * dx - P.x, a.y + q * dy - P.y); if (d < best) { best = d; seg = k; u = q; } }
  let left = ahead, need = 0.2;
  for (let k = seg; k + 1 < path.length && left > 0; k++) { const a = path[k], b = path[k + 1], L = Math.hypot(b.x - a.x, b.y - a.y); let s = k === seg ? u * L : 0;
    while (s + need <= L && left > 0) { s += need; left -= need; need = 0.2; out.push({ x: a.x + (b.x - a.x) * s / (L || 1), y: a.y + (b.y - a.y) * s / (L || 1) }); } need -= L - s; }
  return out;
}
module.exports = { createClearWays, aheadOf, TOP };
