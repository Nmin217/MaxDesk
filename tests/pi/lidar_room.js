'use strict';
/**
 * A small pretend office for LiDAR tests and `tools/lidar_check.js --align --sim`: walls, a cabinet, a box, a round
 * post, and the desk's own two legs. pretendScans() gives each unit's raw readings the way an RPLIDAR reports them
 * (degrees clockwise seen from the top of the unit, metres), from where the unit REALLY is (trueUnits), with
 * a C1's noise (+-3 cm by default).
 */
const ROOM = {
  // desk frame, metres: the desk at (0, 0) facing +x; the room's corner (-1.6, -2.2) to (3.4, 1.8)
  walls: [-1.6, -2.2, 3.4, 1.8],
  boxes: [[2.2, 0.9, 3.4, 1.8], [-1.6, -2.2, -0.9, -1.7], [1.4, -1.2, 1.8, -0.8]],   // cabinet, shelf, box
  posts: [[2.4, -1.3, 0.12], [0, 0.546, 0.03], [0, -0.546, 0.03]]                  // round post; the desk's two legs
};

function rayHit(room, ox, oy, dx, dy) {
  let best = Infinity;
  const [x0, y0, x1, y1] = room.walls;
  for (const [o, d, lim] of [[ox, dx, x0], [ox, dx, x1], [oy, dy, y0], [oy, dy, y1]]) {
    if (Math.abs(d) > 1e-12) { const s = (lim - o) / d; if (s > 0) best = Math.min(best, s); }
  }
  for (const [a0, b0, a1, b1] of room.boxes) {
    let tn = -Infinity, tf = Infinity, miss = false;
    for (const [o, d, lo, hi] of [[ox, dx, a0, a1], [oy, dy, b0, b1]]) {
      if (Math.abs(d) < 1e-12) { if (o < lo || o > hi) miss = true; continue; }
      let t1 = (lo - o) / d, t2 = (hi - o) / d; if (t1 > t2) [t1, t2] = [t2, t1];
      tn = Math.max(tn, t1); tf = Math.min(tf, t2);
    }
    if (!miss && tn <= tf && tn > 0) best = Math.min(best, tn);
  }
  for (const [cx, cy, r] of room.posts) {
    const fx = ox - cx, fy = oy - cy, b = fx * dx + fy * dy, q = fx * fx + fy * fy - r * r, disc = b * b - q;
    if (disc >= 0) { const s = -b - Math.sqrt(disc); if (s > 0) best = Math.min(best, s); }
  }
  return best;
}

function pretendScans(trueUnits, { room = ROOM, turns = 5, points = 500, noise = 0.03, seed = 7 } = {}) {
  let rnd = seed; const rand = () => { rnd = (rnd * 16807) % 2147483647; return rnd / 2147483647; };
  const out = {};
  for (const u of trueUnits) {
    const sgn = u.upsideDown ? 1 : -1, list = [];
    for (let t = 0; t < turns; t++) {
      const scan = [], off = rand() * 360 / points;
      for (let i = 0; i < points; i++) {
        const a = (i * 360 / points + off) % 360, th = (u.yaw || 0) + sgn * a * Math.PI / 180;
        const d = rayHit(room, u.x, u.y, Math.cos(th), Math.sin(th));
        if (d > 0.05 && d <= 12) scan.push([+a.toFixed(2), +(d + (rand() - 0.5) * 2 * noise).toFixed(3)]);
      }
      list.push(scan);
    }
    out[u.name] = list;
  }
  return out;
}

module.exports = { pretendScans, ROOM };
