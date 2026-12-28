'use strict';
/**
 * A ramp is not a wall (2026-12-28). The owner's ramps are the ones in the gates of an FRC field. The low LiDAR's flat beam hits
 * the slope, and from the top it hits the floor ahead, so the desk stopped: "something too close" (2026-12-23).
 *
 *   dropRamp(rays, pose, ramps) -> the rays without the ones that only show a ramp
 *   offRamp(rays, pose, ramps)  -> the rays without ANY that end on a ramp: for the office map, which must never learn a wall in a gate
 *   openRamps(cells, room, ramps) -> hwMapCells list with the ramps' own squares as floor: the map may have learnt one before
 *     rays  [[ox, oy, ex, ey, hit], ...] in the desk's frame (metres, +x forward, +y left)
 *     pose  { x, y, h } and ramps [{ x0, y0, x1, y1, axis }] in one and the same frame, metres, y up
 *
 * A slope shows as ONE STRAIGHT LINE right across the ramp. Only that line is dropped, and only on a ramp drawn in the floor plan.
 * What still stops the desk: anything off the line (legs, a box, a chair), a line that does not reach across, and, until the desk is
 * on the ramp, a line at the ramp's middle, where the gate itself closes.
 * A closed gate is only seen by a LiDAR mounted higher than the ramp's ridge: a lower one sees the slope in front of it, open or closed.
 * What else it can't tell: something standing within LINE of that line. Nor does it know a low box from a slope on a ramp drawn in the wrong place.
 */
const LINE = 0.05, ACROSS = 0.6, GATE = 0.05, EDGE = 0.15;   // m off the line; share of the width it must cover; m from the middle; drawn by eye: margin
const RIM = 0.06, BEYOND = 2.2, FAR = 3, SIDE = 0.5, MIN_RANGE = 0.15, ON = 0.6, NEAR = 10;  // on the ramp: floor seen up to so far past it, so far beside it, never nearer than this; m

function dropRamp(rays, pose, ramps) {
  if (!ramps || !ramps.length || !pose || ![pose.x, pose.y, pose.h].every(Number.isFinite)) return rays;
  const c = Math.cos(pose.h), s = Math.sin(pose.h), drop = new Set();
  for (const r of ramps) {
    const X = r.axis === 'x', [a0, a1, w0, w1] = X ? [r.x0, r.x1, r.y0, r.y1] : [r.y0, r.y1, r.x0, r.x1], mid = (a0 + a1) / 2;   // a = along it, w = across
    const pa = X ? pose.x : pose.y, pw = X ? pose.y : pose.x;
    if (pa < a0 - NEAR || pa > a1 + NEAR || pw < w0 - NEAR || pw > w1 + NEAR) continue;
    const on = pa > a0 - ON && pa < a1 + ON && pw > w0 && pw < w1, far = on ? BEYOND : EDGE, wide = on ? SIDE : 0;
    for (const side of [-1, 1]) {   // the slope on this side of the desk and the one on the other are two lines
      const P = [];
      rays.forEach((q, i) => {
        if (!q[4]) return;
        const x = pose.x + c * q[2] - s * q[3], y = pose.y + s * q[2] + c * q[3], a = X ? x : y, w = X ? y : x;
        if ((a - pa) * side <= 0 || a < a0 - far || a > a1 + far || w < w0 - wide || w > w1 + wide) return;
        if (Math.hypot(q[2] - q[0], q[3] - q[1]) < MIN_RANGE && (a < a0 - EDGE || a > a1 + EDGE)) return;
        if (Math.max(a0 - pa, pa - a1, w0 - pw, pw - w1) > FAR && a > a0 - EDGE && a < a1 + EDGE) { drop.add(i); return; }   // from far off: too few points to tell. It looks again when it is near
        if (a > a0 && a < a1 && Math.min(Math.abs(w - w0), Math.abs(w - w1)) < RIM) { drop.add(i); return; }   // the plate's own side edge
        P.push({ i, a, w });
      });
      const L = bestLine(P); if (!L) continue;
      const over = L.in.filter(p => p.w >= w0 && p.w <= w1).map(p => p.w); if (over.length < 4) continue;
      // From the side and a few metres off the dots are 10-20 cm apart, so the line's ends lie somewhere past the last dots: without this
      // it was a ramp in one scan and a wall in the next, and the open gate counted as blocked (2026-12-28). Close by the dots are dense.
      over.sort((p, q) => p - q);
      const gaps = over.slice(1).map((v, k) => v - over[k]).sort((p, q) => q - p), dot = Math.min(0.15, gaps[1]);   // the second widest: two LiDARs' dots come in pairs, and two legs leave only ONE wide gap
      if (over[over.length - 1] - over[0] + 2 * dot < ACROSS * (w1 - w0)) continue;
      if (!on && Math.abs(L.at((w0 + w1) / 2) - mid) < GATE) continue;   // a closed gate
      for (const p of L.in) drop.add(p.i);
    }
  }
  return drop.size ? rays.filter((_, i) => !drop.has(i)) : rays;
}

function offRamp(rays, pose, ramps) {
  if (!ramps || !ramps.length || !pose || ![pose.x, pose.y, pose.h].every(Number.isFinite)) return rays;
  const c = Math.cos(pose.h), s = Math.sin(pose.h);
  return rays.filter(q => !q[4] || !ramps.some(r => onLength(r, pose.x + c * q[2] - s * q[3], pose.y + s * q[2] + c * q[3], 0.05)));
}
// On the ramp, or up to EDGE before and after it; `m` in from its sides, where the gate's posts and panels are.
function onLength(r, x, y, m) {
  const [a, w, a0, a1, w0, w1] = r.axis === 'x' ? [x, y, r.x0, r.x1, r.y0, r.y1] : [y, x, r.y0, r.y1, r.x0, r.x1];
  return a > a0 - EDGE && a < a1 + EDGE && w > w0 + m && w < w1 - m;
}
/** On a ramp the desk is tipped and its LiDARs see walls at the wrong distance, and the floor: nothing for the map or the position then. */
function tipped(pose, ramps) {
  return !!pose && (ramps || []).some(r => { const X = r.axis === 'x', a = X ? pose.x : pose.y, w = X ? pose.y : pose.x, [a0, a1, w0, w1] = X ? [r.x0, r.x1, r.y0, r.y1] : [r.y0, r.y1, r.x0, r.x1];
    return a > a0 - 0.5 && a < a1 + 0.5 && w > w0 && w < w1; });
}
function openRamps(cells, room, ramps) {   // cells [index, 0 | 1 | 2, ...]; the squares' own y runs down
  if (!ramps.length) return cells;
  const out = cells.slice();
  for (let i = 0; i < out.length; i += 2) if (out[i + 1] === 2 && ramps.some(r => onLength(r, (out[i] % room.gw + 0.5) * room.cell, -(Math.floor(out[i] / room.gw) + 0.5) * room.cell, 0.08))) out[i + 1] = 1;
  return out;
}

// The straight line (a = m w + b, up to ~20 degrees askew: the desk's own heading may be off) with the most points on it.
function bestLine(P) {
  if (P.length < 4) return null;
  P = P.slice().sort((p, q) => p.w - q.w); let best = null; const n = P.length, st = Math.max(1, Math.floor(n / 24));
  for (let i = 0; i < n; i += st) for (let j = i + 1; j < n; j += st) {
    const dw = P[j].w - P[i].w; if (dw < 0.3) continue;
    const m = (P[j].a - P[i].a) / dw; if (Math.abs(m) > 0.36) continue;
    const b = P[i].a - m * P[i].w; let k = 0; for (const p of P) if (Math.abs(p.a - m * p.w - b) <= LINE) k++;
    if (!best || k > best.k) best = { k, m, b };
  }
  if (!best) return null;
  return { in: P.filter(p => Math.abs(p.a - best.m * p.w - best.b) <= LINE), at: w => best.m * w + best.b };
}

module.exports = { dropRamp, offRamp, openRamps, tipped };
