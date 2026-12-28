'use strict';
/**
 * "I'm pushing against something I can't see" (2026-12-28). The LiDARs look over low things (gym weights, a base plate).
 * The wheels then either stop turning (stalled) or keep turning on the spot (slipping), and a slipping desk believes its
 * wheels: in the pretend room it pushed a weight for 25 s and then said "arrived" 4 m away. So the wheels are not asked:
 *   stalled:  told to drive, but the wheel encoders say it hardly moved.
 *   slipping: the encoders say it moved, but the LiDAR picture of about a second ago still fits as if it had NOT, and clearly
 *             better than if it had. Things on the move (people) can't fool it: the points that tell must be spread out.
 * Where the LiDAR sees nothing ahead or behind (a long bare corridor) slipping can't be told; then it stays silent.
 *
 *   w.command(t, vx, vy, omega)        what was just sent to the wheels (field frame, m/s, rad/s), every tick it drives
 *   w.reset()                          every tick it does not
 *   w.scan(t, points, odom)            a new scan: [[x, y], ...] desk frame, m; odom { x, y, theta } from the wheels
 *     -> null or { kind: 'stalled' | 'slipping', turn: bool, dir (field angle it was pushing), odomX, odomY (m the wheels made up) }
 */
const LIMITS = { windowS: 1.2, minMps: 0.1, minRadS: 0.2, sameWayRad: 0.45, movedFrac: 0.35, slipM: 0.2, fit: 0.8, better: 0.12, points: 15, spreadM: 1.0 };
const CELL = 0.05, wrap = a => Math.atan2(Math.sin(a), Math.cos(a));

function raster(pts) {   // the scan's cells, neighbours joined into walls, one cell thicker all round
  const s = new Set(), put = (x, y) => { const i = Math.round(x / CELL), j = Math.round(y / CELL); for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) s.add((i + a) * 4096 + j + b); };
  pts.forEach((p, k) => { put(p[0], p[1]); const q = pts[k + 1]; if (!q) return; const d = Math.hypot(q[0] - p[0], q[1] - p[1]); if (d < 0.35) for (let u = CELL; u < d; u += CELL) put(p[0] + (q[0] - p[0]) * u / d, p[1] + (q[1] - p[1]) * u / d); });
  return s;
}
const has = (s, x, y) => s.has(Math.round(x / CELL) * 4096 + Math.round(y / CELL));

function createStuckWatch(limits = {}) {
  const L = { ...LIMITS, ...limits };
  let cmds = [], scans = [], cur = null;
  const reset = () => { if (cmds.length) cmds = []; if (scans.length) scans = []; };
  return {
    command(t, vx, vy, w) { cur = { t, vx, vy, w }; cmds.push(cur); while (cmds.length && cmds[0].t < t - L.windowS - 0.3) cmds.shift(); },
    reset,
    scan(t, pts, odom) {
      if (!cmds.length || !odom) return null;
      scans.push({ t, pts, o: { ...odom }, r: null });
      while (scans.length > 2 && scans[1].t <= t - L.windowS + 1e-6) scans.shift();
      const old = scans[0], span = t - old.t;
      if (span < L.windowS - 0.11 || cmds[0].t > old.t + 0.05) return null;
      const run = cmds.filter(c => c.t >= old.t), v = c => Math.hypot(c.vx, c.vy);
      const mean = run.reduce((a, c) => a + v(c), 0) / run.length, turn = run.reduce((a, c) => a + c.w, 0) / run.length;
      const now = run[run.length - 1], dir = Math.atan2(now.vy, now.vx);
      const driving = run.every(c => v(c) >= L.minMps && Math.abs(wrap(Math.atan2(c.vy, c.vx) - dir)) < L.sameWayRad);
      const turning = !driving && run.every(c => v(c) < L.minMps / 2 && Math.abs(c.w) >= L.minRadS && c.w * turn > 0);
      if (!driving && !turning) return null;
      const dx = odom.x - old.o.x, dy = odom.y - old.o.y, dth = wrap(odom.theta - old.o.theta);
      const out = kind => { reset(); return { kind, turn: turning, dir, odomX: dx, odomY: dy }; };
      if (driving ? Math.hypot(dx, dy) < L.movedFrac * mean * span : Math.abs(dth) < L.movedFrac * Math.abs(turn) * span) return out('stalled');
      if (driving && Math.hypot(dx, dy) < L.slipM || pts.length < 40) return null;
      // The new scan laid over the old one, once moved as the wheels say and once as if it had stayed put.
      const S = old.r || (old.r = raster(old.pts)), h = old.o.theta + Math.PI / 2, c = Math.cos(h), s = Math.sin(h);   // heading of desk-forward
      const fx = c * dx + s * dy, fy = -s * dx + c * dy;
      const fits = (mx, my, a) => { const ca = Math.cos(a), sa = Math.sin(a); return pts.map(p => has(S, mx + ca * p[0] - sa * p[1], my + sa * p[0] + ca * p[1])); };
      const sum = f => f.reduce((a, b) => a + (b ? 1 : 0), 0);
      const went = fits(fx, fy, dth); let stay = fits(0, 0, 0);
      if (driving) { const b = fits(0, 0, dth); if (sum(b) > sum(stay)) stay = b; }
      const n = pts.length, more = sum(stay) - sum(went);
      if (sum(stay) < L.fit * n || more < Math.max(L.points, L.better * n)) return null;
      let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9; pts.forEach((p, i) => { if (stay[i] && !went[i]) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); } });
      return Math.hypot(x1 - x0, y1 - y0) >= L.spreadM ? out('slipping') : null;
    }
  };
}
module.exports = { createStuckWatch, LIMITS };
