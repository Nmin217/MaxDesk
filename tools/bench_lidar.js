'use strict';
/**
 * The bench LiDAR as a model of the whole desk (tools/pi_dry_run.js --real-lidar, 2026-12-11).
 *
 * On the bench one real LiDAR sits beside the blocked-up modules, not on a desk. Whatever it sees in a direction (its
 * 0-degree mark = the desk's front) is placed that far beyond the DESK'S EDGE in the same direction: a hand 25 cm from
 * the LiDAR on its left becomes something 25 cm from the desk's left side. So whichever way the pretend desk drives
 * (it goes backwards and sideways too), you hold your hand on that side of the LiDAR.
 *
 *   skinRays(rays, range) : rays from a unit mounted at x 0, y 0, yaw 0 (lidar_bus.js) -> rays from the desk's edge,
 *                           dropping anything farther than `range` m from the LiDAR (the real room, the bench).
 */
const HALF_FWD = 0.381, HALF_LEFT = 0.61;   // the desk top, 48 x 30 in (as runtime.js and lidar_check.js)

/** Distance from the desk's centre to its edge, along the desk-frame direction th (radians, CCW from forward). */
function edgeAt(th) {
  const c = Math.abs(Math.cos(th)), s = Math.abs(Math.sin(th));
  return Math.min(c > 1e-9 ? HALF_FWD / c : Infinity, s > 1e-9 ? HALF_LEFT / s : Infinity);
}

function skinRays(rays, range = 1.2) {
  const out = [];
  for (const r of rays || []) {
    const dx = r[2] - r[0], dy = r[3] - r[1], d = Math.hypot(dx, dy);
    if (!(d > 0) || d > range) continue;
    const th = Math.atan2(dy, dx), e = edgeAt(th), c = Math.cos(th), s = Math.sin(th);
    out.push([e * c, e * s, (e + d) * c, (e + d) * s, r[4] === undefined ? 1 : r[4]]);
  }
  return out;
}

module.exports = { skinRays, edgeAt, HALF_FWD, HALF_LEFT };
