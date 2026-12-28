'use strict';
/**
 * Low things in the depth camera's picture (2026-12-28, first version: tried in the pretend room only, the camera is not bought yet).
 * The LiDARs look over gym weights, planks and small boxes. The camera under the desk top's front edge looks down at the floor.
 *
 *   const low = createLowSight();
 *   low.step(points, pose, t, solid)  solid = [[x, y], ...] what the LiDARs hit now, desk frame: left to them, the camera's blur would narrow a gap
 *   points [[x, y, z], ...] desk frame, m (z up from the floor); pose { x, y, h } on the map, m, y up
 *                              -> true if the list changed
 *   low.cells()                [[x, y], ...] middles of the 5 cm map squares with something low on them
 *
 * Every picture: find the floor (the desk goes up and down and tilts a little, so it is measured, not assumed), then whatever sticks up
 * more than the camera's own error there. A square needs several pictures to count, and is forgotten when the floor shows there again,
 * or after KEEP_S. It must be remembered: the camera sees nothing beside, behind or right under the desk.
 */
const CELL = 0.05, FAR = 2.6, KEEP_S = 900, WALL = 3, ON = 2, TOP = 4, MIN_UP = 0.025, MAX_UP = 0.6;
const limit = r => Math.max(MIN_UP, 0.012 + 0.0065 * r * r);   // m: a stereo camera's error grows with the distance squared

function floorPlane(P) {   // z = a x + b y + c through the floor: least squares, three times, each time without what sticks out
  let a = 0, b = 0, c = 0, keep = 0.10;
  for (let pass = 0; pass < 4; pass++) {
    let n = 0, sx = 0, sy = 0, sz = 0, xx = 0, xy = 0, yy = 0, xz = 0, yz = 0;
    for (const [x, y, z] of P) { if (Math.abs(z - a * x - b * y - c) > keep) continue; n++; sx += x; sy += y; sz += z; xx += x * x; xy += x * y; yy += y * y; xz += x * z; yz += y * z; }
    if (n < 80 || n < P.length * 0.25) return null;
    const mx = sx / n, my = sy / n, mz = sz / n, A = xx / n - mx * mx, B = xy / n - mx * my, D = yy / n - my * my, E = xz / n - mx * mz, F = yz / n - my * mz, det = A * D - B * B;
    if (!(det > 1e-6)) return null;
    a = (E * D - F * B) / det; b = (F * A - E * B) / det; c = mz - a * mx - b * my; keep = [0.05, 0.03, 0.02, 0.02][pass];
  }
  return Math.hypot(a, b) < 0.12 && Math.abs(c) < 0.12 ? [a, b, c] : null;   // steeper: not the floor
}

function createLowSight({ from = [0, 0] } = {}) {
  const S = new Map();   // "i,j" -> { s: score, on, t }
  return {
    step(pts, pose, t, solid = []) {
      const P = pts.filter(p => Math.hypot(p[0] - from[0], p[1] - from[1]) < FAR), f = floorPlane(P); let changed = false;
      for (const [k, c] of S) if (t - c.t > KEEP_S) { S.delete(k); changed = true; }
      if (!f) return changed;
      const co = Math.cos(pose.h), si = Math.sin(pose.h), now = new Map(), wall = new Set();
      const at = (x, y) => [Math.floor((pose.x + co * x - si * y) / CELL), Math.floor((pose.y + si * x + co * y) / CELL)];
      for (const [x, y] of solid) { if (Math.hypot(x - from[0], y - from[1]) > FAR + 0.3) continue; const [i, j] = at(x, y); for (let a = -WALL; a <= WALL; a++) for (let b = -WALL; b <= WALL; b++) wall.add((i + a) + ',' + (j + b)); }
      for (const k of wall) if (S.has(k)) { if (S.get(k).on) changed = true; S.delete(k); }
      for (const [x, y, z] of P) {
        const up = z - f[0] * x - f[1] * y - f[2], lim = limit(Math.hypot(x - from[0], y - from[1]));
        const kind = up > lim && up < MAX_UP ? 1 : Math.abs(up) < lim ? 0 : -1; if (kind < 0) continue;
        const k = at(x, y).join(','); if (wall.has(k)) continue; const q = now.get(k) || [0, 0]; q[kind]++; now.set(k, q);
      }
      for (const [k, [floor, up]] of now) {
        let c = S.get(k);
        if (up >= 2 || (up && up >= floor)) { if (!c) S.set(k, c = { s: 0, on: false, t }); c.s = Math.min(TOP, c.s + 1); c.t = t; if (!c.on && c.s >= ON) { c.on = true; changed = true; } }
        else if (c && !up) { c.s -= 0.5; if (c.s <= 0) { if (c.on) changed = true; S.delete(k); } }
      }
      return changed;
    },
    cells() { const out = []; for (const [k, c] of S) if (c.on) { const [i, j] = k.split(',').map(Number); out.push([(i + 0.5) * CELL, (j + 0.5) * CELL]); } return out; },
    clear() { S.clear(); }
  };
}

// The OAK-D Lite under the middle of the desk top's front edge (hardware/cad/camera_mount/FIT.md B). "Front" there is the open side
// where you sit: the desk frame's -x. MEASURE on the built desk.
const DESK_CAMERA = { x: -0.33, y: 0, z: 0.67, yaw: Math.PI, tilt: 40 * Math.PI / 180, hfov: 73 * Math.PI / 180, vfov: 58 * Math.PI / 180, minRange: 0.35 };
module.exports = { createLowSight, floorPlane, DESK_CAMERA };
