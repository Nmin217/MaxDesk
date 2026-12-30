'use strict';
/**
 * An opening with a wall on each side (owner, 2026-12-30): Follow went straight for the person and stopped 10 cm from the end of the rail
 * beside a gate. Now it lines up with the middle first, square to the walls, then drives straight through.
 *
 *   findOpening(pts, person)   -> { x, y, h, width } or null. pts, person: { x, y } robot frame (x forward, y left, m). x, y = the middle,
 *                                 h = the way through, both in the robot frame
 *   createThrough({ now, gates })  .step({ pts, person, pose, want }) -> null (nothing to do: Follow as usual) or { vx, vy, w, say, phase }
 *                              .reset()
 *
 * No headway for STUCK_S: it gives that opening up, leaves it alone for IGNORE_S and Follow goes on as usual (2026-12-30: a gap between things on
 * the floor looked like a gate and it stood in front of it for half a minute).
 *
 * Once lined up and closer than COMMIT it goes on to the other side whether it still sees the person or not, at VGO at least: it must not stop on
 * the ramp in a gate (2026-12-30: on the ridge it lost the owner, who had to walk round it again and again). .committed says so.
 *
 * It only chooses a direction. The wall stop still decides whether the robot may move, and nothing here can overrule it.
 * What counts: two straight pieces of wall in ONE line, each at least MIN_WALL long, nothing between them or just behind, the person on the
 * other side. What it can't see: glass, a gate leaf lower than the LiDAR, a ramp that is not drawn in the floor plan (that looks like a wall).
 */
const W_MIN = 0.72, W_MAX = 1.7, BAND = 0.07, MIN_WALL = 0.4, HOLE = 0.18, REACH = 2.2, FRAME = 0.6, SEEN = 5, STUCK_S = 3, COMMIT = 0.6, VGO = 0.25, IGNORE_S = 60, TOL = 0.07, VMAX = 0.3, PAST = 0.65, STAND = 0.8;
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));

function look(P, person, th, loose) {   // walls running along th; n = the way through, toward the person
  let c = Math.cos(th), s = Math.sin(th), nx = -s, ny = c;
  if (nx * person.x + ny * person.y < 0) { c = -c; s = -s; nx = -nx; ny = -ny; }
  const pn = nx * person.x + ny * person.y, pu = c * person.x + s * person.y;
  if (pn < 0.5) return null;
  const Q = P.map(p => ({ u: c * p.x + s * p.y, n: nx * p.x + ny * p.y })).sort((a, b) => a.u - b.u);
  let best = null;
  for (let d = 0.2; d < Math.min(2, pn - 0.4); d += 0.05) {
    const L = Q.filter(q => Math.abs(q.n - d) < BAND); if (L.length < 8) continue;
    for (let k = 1; k < L.length; k++) {
      const a = L[k - 1].u, b = L[k].u, width = b - a;
      if (width < W_MIN || width > W_MAX) continue;
      const at = pu * Math.max(0, d) / pn;   // where the straight way to the person crosses the wall line
      if (at < a - 0.4 || at > b + 0.4) continue;
      let i = k - 1, j = k;   // each side: a wall without holes, not a row of legs
      while (i > 0 && L[i].u - L[i - 1].u < HOLE && a - L[i - 1].u < 0.9) i--;
      while (j < L.length - 1 && L[j + 1].u - L[j].u < HOLE && L[j + 1].u - b < 0.9) j++;
      let A = L.slice(i, k), B = L.slice(k, j + 1);
      if (loose) { A = L.filter(q => q.u <= a && q.u > a - 0.7); B = L.filter(q => q.u >= b && q.u < b + 0.7); }
      const need = loose ? 0.25 : MIN_WALL;
      if (A.length < 4 || B.length < 4 || a - A[0].u < need || B[B.length - 1].u - b < need) continue;
      const mid = (a + b) / 2;
      if (Q.some(q => q.n > d - 0.2 && q.n < d + 0.7 && Math.abs(q.u - mid) < FRAME / 2)) continue;   // something in it
      const score = A.length + B.length - 20 * Math.abs(d - (A.concat(B).reduce((t, q) => t + q.n, 0) / (A.length + B.length)));
      if (!best || score > best.score) best = { score, mid, d, width, th: Math.atan2(s, c), nx, ny, c, s, wall: A.concat(B) };
    }
  }
  return best;
}

function findOpening(pts, person, { loose = false } = {}) {
  const P = pts.filter(p => Math.hypot(p.x, p.y) < REACH + 0.8); if (P.length < 12 || !person) return null;
  let best = null;
  for (let k = 0; k < 30; k++) { const r = look(P, person, k * Math.PI / 30, loose); if (r && (!best || r.score > best.score)) best = r; }
  if (!best) return null;
  // the walls' own angle, by the best line through them
  const W = best.wall, mu = W.reduce((a, q) => a + q.u, 0) / W.length, mn = W.reduce((a, q) => a + q.n, 0) / W.length;
  let uu = 0, un = 0; for (const q of W) { uu += (q.u - mu) ** 2; un += (q.u - mu) * (q.n - mn); }
  const tilt = Math.atan2(un, uu), d = mn + (best.mid - mu) * Math.tan(tilt);
  const x = best.c * best.mid + best.nx * d, y = best.s * best.mid + best.ny * d;
  return Math.hypot(x, y) > REACH ? null : { x, y, h: wrap(Math.atan2(best.ny, best.nx) + tilt), width: best.width };
}

function createThrough({ now, everyS = 0.2, gates = null } = {}) {   // gates: [{ x, y }] the floor plan's, in the pose's frame: only those. null = any opening
  let committed = false, cand = null, gate = null, ignore = [], best = null, bestAt = 0, lastLook = -1e9, seenAt = -1e9, since = 0, phase = '';
  const reset = () => { cand = gate = best = null; phase = ''; committed = false; };
  const place = (P, o) => { const c = Math.cos(P.h), s = Math.sin(P.h); return { x: P.x + o.x * c - o.y * s, y: P.y + o.x * s + o.y * c, h: wrap(P.h + o.h), width: o.width }; };
  const same = (a, b) => Math.hypot(a.x - b.x, a.y - b.y) < 0.2 && Math.abs(wrap(a.h - b.h)) < 0.25;
  return {
    reset, get gate() { return gate; }, get committed() { return committed; },
    step({ pts, person, pose: P, want, quarter = false }) {   // quarter: a square frame that can slide: any side first will do, so at most an eighth of a turn
      const t = now(); if (!P || (!person && !committed)) return null;
      const X = person && { x: P.x + person.x * Math.cos(P.h) - person.y * Math.sin(P.h), y: P.y + person.x * Math.sin(P.h) + person.y * Math.cos(P.h) };
      const along = (g, q) => (q.x - g.x) * Math.cos(g.h) + (q.y - g.y) * Math.sin(g.h), side = (g, q) => -(q.x - g.x) * Math.sin(g.h) + (q.y - g.y) * Math.cos(g.h);
      let say = null;
      if (gate && (along(gate, P) > PAST || (!committed && along(gate, X) < 0.2) || Math.hypot(P.x - gate.x, P.y - gate.y) > 2.6 || t - since > 60)) {
        say = along(gate, P) > PAST ? 'Follow: through the opening.' : 'Follow: not going through the opening any more.'; reset(); lastLook = t + 1;
        return { vx: 0, vy: 0, w: 0, say, phase: 'done' };
      }
      if (!committed && t - lastLook >= everyS && !(gate && along(gate, P) > -0.45)) {   // in the opening its walls are beside it: keep what was seen
        lastLook = t;
        ignore = ignore.filter(q => q.until > t);
        // a gate drawn in the floor plan has only a post and its folded leaf on one side: less wall will do there, and nowhere else
        const at = q => !gates || gates.some(k => Math.hypot(k.x - q.x, k.y - q.y) < 0.4);
        let o = findOpening(pts, person), g0 = o && place(P, o); if (g0 && !at(g0)) g0 = null;   // a tote and a wall are not a gate (owner, 30 Dec)
        if (!g0 && gates && gates.some(k => Math.hypot(k.x - P.x, k.y - P.y) < REACH + 0.4)) { o = findOpening(pts, person, { loose: true }); g0 = o && place(P, o); if (g0 && !at(g0)) g0 = null; }
        const g = g0 && !ignore.some(q => Math.hypot(q.x - g0.x, q.y - g0.y) < 0.6) ? g0 : null;
        if (g && gate && same(g, gate)) { for (const k of ['x', 'y', 'width']) gate[k] += 0.3 * (g[k] - gate[k]); gate.h = wrap(gate.h + 0.3 * wrap(g.h - gate.h)); seenAt = t; }
        else if (g && !gate) {
          cand = cand && same(g, cand) ? { ...g, n: cand.n + 1 } : { ...g, n: 1 };
          if (cand.n >= SEEN) { gate = cand; cand = null; since = seenAt = bestAt = t; best = null; phase = ''; say = `Follow: an opening ${gate.width.toFixed(2)} m wide with a wall on each side: lining up with its middle.`; }
        } else if (!g) cand = null;
        if (gate && t - seenAt > 3) { reset(); return null; }   // not there after all
      }
      if (!gate) return null;
      const a = along(gate, P), e = side(gate, P), turn = wrap(gate.h - P.h), tw = quarter ? turn - Math.round(turn / (Math.PI / 2)) * Math.PI / 2 : turn, v = Math.min(committed ? Math.max(want, VGO) : want, VMAX);
      const cost = Math.max(0, -a) + Math.abs(e) + 0.3 * Math.abs(tw) + (a > 0 ? -a : 0);   // smaller = nearer to being through
      if (best === null || cost < best - 0.03 || v < 0.05) { best = best === null ? cost : Math.min(best, cost); bestAt = t; }
      else if (t - bestAt > (committed ? 10 : STUCK_S)) { ignore.push({ x: gate.x, y: gate.y, until: t + ((gates || []).some(k => Math.hypot(k.x - gate.x, k.y - gate.y) < 0.4) ? 10 : IGNORE_S) });   // a real gate: try again soon
        reset(); return { vx: 0, vy: 0, w: 0, say: "Follow: can't get to that opening, going on as usual.", phase: 'done' }; }
      const ready = phase === 'through' ? Math.abs(e) < 0.16 : Math.abs(e) < TOL && Math.abs(tw) < 0.12;
      if (ready && phase !== 'through') say = say || 'Follow: lined up, going straight through.';
      phase = ready ? 'through' : 'lining up';
      if (ready && a > -COMMIT) committed = true;
      // in the wall's frame: f = through it, l = sideways
      const l = Math.max(-v, Math.min(v, -1.5 * e));
      let f = ready ? v : a < -STAND ? Math.min(v, a < -STAND - 0.1 ? v * Math.max(0, 1 - Math.abs(e)) : 0) : 0;
      const c = Math.cos(turn), s = Math.sin(turn);
      return { vx: f * c - l * s, vy: f * s + l * c, w: Math.abs(tw) < 0.03 ? 0 : 1.5 * tw, say, phase };
    }
  };
}

module.exports = { findOpening, createThrough };
