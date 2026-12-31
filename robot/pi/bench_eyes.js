'use strict';
/**
 * What tools/pi_bench.js sees (2026-12-28): one or two LiDARs -> the wall stop, the office map and Follow.
 * No IO, so tools/two_lidar_sim.js and the tests run the same code as the robot.
 *
 *   const eyes = createBenchEyes({ units: [{ name, x, y }], rays: name => lidar.unitRays(name), now, odom, bf, slam });
 *   eyes.step()      often (50/s). Takes any new scan.
 *   eyes.guard()     -> { pts, ageS, pad, silent }   for the wall stop. ageS = the OLDEST LiDAR: with two, one going silent stops it
 *   eyes.follow()    -> the latest bench_follow result
 *   eyes.mapPose()   -> where it is on the office map now, or null
 *
 * Two LiDARs turn at their own pace, so one scan is up to ~0.1 s older than the other. Each is moved by what the wheels
 * did since it arrived, or a turning robot would see everything double. The map and Follow run once per scan of the
 * FIRST unit, as with one LiDAR; the wall stop takes every scan of either.
 */
const { dropRamp, offRamp } = require('./ramp_sight');

function createBenchEyes({ units, rays, now, odom = () => null, bf, slam = null, pose = null, wallAt = null, wallPad = 0, half = 0.286,
  followRange = 6, onScan = null, ramps = [], barriers = [], solids = [] }) {   // ramps, barriers: drawn in the floor plan, in the map's metres (ramp_sight.js, office_plan.js shortWalls)
  const eye = units.map(u => ({ u, seen: null, pts: [], O: null, at: -1e9 })), two = eye.length > 1;
  let last = null, wallPts = [], slamFix = null, slamOdom = null;

  // robot-frame point seen when the wheels read A -> robot frame at wheel reading B
  function mover(A, B) {
    if (!A || !B || A === B) return (x, y) => ({ x, y });
    const c = Math.cos(A.h), s = Math.sin(A.h), C = Math.cos(B.h), Q = Math.sin(B.h);
    return (x, y) => { const X = A.x + x * c - y * s - B.x, Y = A.y + x * s + y * c - B.y; return { x: X * C + Y * Q, y: -X * Q + Y * C }; };
  }

  function mapPose() {   // the last LiDAR-fitted pose plus the wheels' move since that LiDAR turn (10 turns/s, 50 steps/s)
    if (!slam || !slamFix || !slamOdom) return null;
    const O = odom(); if (!O) return slamFix.pose;
    const m = mover(O, slamOdom)(0, 0), M = slamFix.pose, c = Math.cos(M.h), s = Math.sin(M.h);
    return { x: M.x + m.x * c - m.y * s, y: M.y + m.x * s + m.y * c, h: M.h + (O.h - slamOdom.h) };
  }

  const spread = B => B.flatMap(([ax, ay, bx, by]) => { const m = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / 0.05)); return Array.from({ length: m + 1 }, (_, k) => [ax + (bx - ax) * k / m, ay + (by - ay) * k / m]); });
  let plastic = spread(barriers);
  // Areas marked solid in the floor plan (31 Dec: it followed the owner into flat boxes, too low for the LiDARs; only Summon knew the area): their edge is
  // a wall. Standing in one, or with the frame over its edge: that one counts for nothing until the robot is clear of it, or it could not get out.
  const CLEAR = 0.36, ring = S => S.map(p => ({ p, edge: spread(p.map((a, k) => [...a, ...p[(k + 1) % p.length]])), out: false }));
  // The frame a little over the edge, its middle still outside (its place on the map wobbles a few cm, or it went round something): the edge then stands 6 cm
  // (GUARD.sideM) beside the frame, so on along it or away, never deeper. Without this the edge ahead was a wall at 0 cm and it stood there for good (31 Dec, 'Carpet').
  const FRAME = 0.286 + 0.065, nearest = (p, x, y) => { let b = null; p.forEach(([ax, ay], k) => { const [bx, by] = p[(k + 1) % p.length], ex = bx - ax, ey = by - ay, u = Math.max(0, Math.min(1, ((x - ax) * ex + (y - ay) * ey) / (ex * ex + ey * ey || 1e-9))), dx = ax + u * ex - x, dy = ay + u * ey - y, d = Math.hypot(dx, dy); if (!b || d < b.d) b = { d, dx, dy }; }); return b; };
  const within = (p, x, y) => { let c = false; for (let k = 0, m = p.length - 1; k < p.length; m = k++) { const [ax, ay] = p[k], [bx, by] = p[m]; if ((ay > y) !== (by > y) && x < (bx - ax) * (y - ay) / (by - ay) + ax) c = !c; } return c; };
  let areas = ring(solids), first0 = true;
  /** The drawn short walls near the robot, robot frame: the laser goes through clear plastic, so the wall stop needs telling. */
  function drawn() {
    const P = plastic.length || areas.length ? mapPose() : null; if (!P) return [];
    const c = Math.cos(P.h), s = Math.sin(P.h), out = [];
    const put = L => { let near = 9; for (const [x, y] of L) { const dx = x - P.x, dy = y - P.y, d = dx * dx + dy * dy; if (d < 4) { near = Math.min(near, d); out.push({ x: dx * c + dy * s, y: -dx * s + dy * c }); } } return Math.sqrt(near); };
    put(plastic);
    for (const a of areas) { const n = out.length, near = put(a.edge); if (within(a.p, P.x, P.y) || (first0 && near < CLEAR)) a.out = true; else if (near >= CLEAR) a.out = false; if (a.out) { out.length = n; continue; }
      if (near < 0.6) { const q = nearest(a.p, P.x, P.y); if (q.d < 0.01) { out.length = n; continue; }
        const nx = (q.dx * c + q.dy * s) / q.d, ny = (-q.dx * s + q.dy * c) / q.d, over = (FRAME + wallPad) * (Math.abs(nx) + Math.abs(ny)) - q.d; if (over > 0) for (let k = n; k < out.length; k++) { out[k].x += nx * over; out[k].y += ny * over; } } }
    first0 = false;
    return out;
  }

  function step() {
    let any = false, first = false;
    const O = odom(), t = now();
    eye.forEach((e, i) => {
      const r = rays(e.u.name);
      if (!r || r === e.seen) return;
      e.seen = r; e.O = O; e.at = t; any = true; if (i === 0) first = true;
      e.pts = r.filter(q => q[4]).map(q => ({ x: q[2], y: q[3], ox: q[0], oy: q[1] }));
    });
    if (!any) return false;
    // all points, robot frame now; with two LiDARs without the robot itself (they see each other's side of the frame)
    let all = eye[0].pts;
    if (two) all = eye.flatMap(e => { const mv = mover(e.O, O); return e.pts.filter(q => (Math.abs(q.x) > half || Math.abs(q.y) > half) && !units.some(u => Math.hypot(q.x - u.x, q.y - u.y) < 0.08))   // a unit may stick out past the frame
     
      .map(q => { const p = mv(q.x, q.y), o = mv(q.ox, q.oy); return { x: p.x, y: p.y, ox: o.x, oy: o.y }; }); });
    const at = ramps.length ? mapPose() : null;
    let mapPts = all;
    if (at) {   // a slope is not a wall: not for the wall stop, and nothing on a ramp for the map
      const R = all.map(q => [q.ox, q.oy, q.x, q.y, true]), back = L => L.map(q => ({ x: q[2], y: q[3], ox: q[0], oy: q[1] }));
      mapPts = back(offRamp(R, at, ramps)); all = back(dropRamp(R, at, ramps));
    }
    wallPts = wallAt ? all.map(q => ({ x: q.x - q.ox + wallAt.x, y: q.y - q.oy + wallAt.y })) : all.map(q => ({ x: q.x, y: q.y }));
    if (!first) return true;
    if (slam && O) { slamFix = slam.update(mapPts, O, t, { x: units[0].x, y: units[0].y }); slamOdom = O; }
    const P = pose ? pose() : mapPose() || O, near = all.filter(q => Math.hypot(q.x - q.ox, q.y - q.oy) <= followRange).map(q => ({ x: q.x, y: q.y }));
    last = bf.step(near, t, P);
    if (slam && slam.layer && O && slamFix) slam.layer.note(mapPts, slamFix.pose, slamFix.score, t);   // new and gone things (map_changes.js)
    if (onScan) onScan({ t, pose: P, pts: near, last });
    return true;
  }

  return {
    step, mapPose,
    follow: () => last,
    resetFollow() { bf.reset(); last = null; },
    guard() {
      const t = now(), old = eye.reduce((a, e) => (e.at < a.at ? e : a));
      return { pts: plastic.length || areas.length ? wallPts.concat(drawn()) : wallPts, ageS: t - old.at, pad: wallPad, silent: two ? old.u.name : null, allRound: two };
    },
    /** The map was changed for another one (find_self.js): where it is on that one, at wheel reading `odom`, and what is drawn there. */
    moved(m) { slamFix = { pose: { ...m.pose }, score: slamFix ? slamFix.score : 0, matched: true }; slamOdom = { ...m.odom }; ramps = m.ramps || []; plastic = spread(m.barriers || []); areas = ring(m.solids || []); first0 = true; },
    get fit() { return slamFix; }
  };
}

module.exports = { createBenchEyes };
