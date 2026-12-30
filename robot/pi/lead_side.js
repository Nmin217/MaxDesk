'use strict';
/**
 * Which side goes first while it drives by itself (owner, 2026-12-30). Pure logic, no IO.
 *   Bench: its front, wherever there is room to turn.
 *   Desk:  a narrow (30 in) end most of the time; with a lot of space the 48 in front.
 *   No room to turn: it keeps facing the way it faces and slides (owner, same day: a desk can't turn in a tight space).
 *
 *   const lead = createLead(BENCH);
 *   lead.step(t, { h, vx, vy, pts, who })  h: heading (rad); vx, vy: where it drives, robot frame; pts: LiDAR hits, robot frame (null = blind);
 *                                          who: the person it follows (they don't count as something in the way)
 *        -> { w: turning speed rad/s or null = hold the heading, goal: the heading it turns to or null }
 *   lead.reset()
 * Sides are the direction of that side in the robot's own frame: 0 = front, +-90 deg = the ends.
 * Room = the nearest thing to its middle, now and at every half metre up to `ahead` further on. Once turning (or once wide) the `keep`
 * number counts, so it doesn't change its mind at the limit.
 */
const Q = Math.PI / 2, wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
const TURN = { startRad: 0.3, doneRad: 0.05, steadyRad: 0.2, steadyS: 0.9, maxRadS: 0.5 };
// open / keep: metres from its middle. The corners are 0.43 m out on the bench, 0.72 m on the desk; the wall stop wants 0.12 m more to turn.
const BENCH = { sides: [0], open: 1.0, keep: 0.85, ahead: 1 };
const DESK = { sides: [Q, -Q], open: 1.05, keep: 0.9, ahead: 1.5, wide: { sides: [0], open: 1.9, keep: 1.5, ahead: 3 } };

function room(pts, a, ahead, who) {
  const c = Math.cos(a), s = Math.sin(a); let near = Infinity;
  for (const q of pts) if (!who || Math.hypot(q.x - who.x, q.y - who.y) > 0.5) { const u = Math.max(0, Math.min(ahead, q.x * c + q.y * s)); near = Math.min(near, Math.hypot(q.x - u * c, q.y - u * s)); }
  return near;
}

function createLead(cfg) {
  let goal = null, dirs = [], wide = false, dir = 0;
  const reset = () => { goal = null; dirs = []; wide = false; };
  const drop = () => { goal = null; return { w: null, goal: null }; };
  function step(t, { h, vx, vy, pts, who = null }) {
    if (!pts || Math.hypot(vx, vy) < 0.05) { dirs = []; return drop(); }
    const a = Math.atan2(vy, vx), go = wrap(h + a);
    dirs = dirs.filter(q => q.t > t - 1); dirs.push({ t, a: go });
    const steady = t - dirs[0].t > TURN.steadyS && dirs.every(q => Math.abs(wrap(q.a - go)) < TURN.steadyRad);
    if (cfg.wide) wide = room(pts, a, cfg.wide.ahead, who) >= (wide ? cfg.wide.keep : cfg.wide.open);
    const use = wide ? cfg.wide : cfg, near = room(pts, a, cfg.ahead, who);
    if (near < (goal === null ? cfg.open : cfg.keep)) return drop();
    const best = from => use.sides.map(s => wrap(go - s)).sort((p, q) => Math.abs(wrap(p - from)) - Math.abs(wrap(q - from)))[0];   // the side that needs the least turning
    if (goal === null) {
      const b = best(h); if (!steady || Math.abs(wrap(b - h)) < TURN.startRad) return { w: null, goal: null };
      goal = b; dir = 0;
    } else { const b = best(goal); if (Math.abs(wrap(b - goal)) > 0.17 && steady) { goal = b; dir = 0; } }
    let e = wrap(goal - h);
    if (Math.abs(e) < TURN.doneRad) { const g = goal; goal = null; return { w: null, goal: g }; }
    if (!dir) dir = Math.sign(e); else if (Math.abs(e) > 2.6 && Math.sign(e) !== dir) e += dir * 2 * Math.PI;   // about half a turn: keep turning the way it began
    return { w: Math.max(-TURN.maxRadS, Math.min(TURN.maxRadS, 1.5 * e)), goal };
  }
  return { step, reset, get turning() { return goal !== null; }, get wide() { return wide; } };
}
module.exports = { createLead, BENCH, DESK, TURN };
