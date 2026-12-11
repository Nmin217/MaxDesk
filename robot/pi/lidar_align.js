'use strict';
/**
 * LiDAR mounting check (2026-12-11): do the desk's LiDARs agree about the room?
 *
 * Every unit sees the same walls. If a unit's mounting in desk.json (x, y, yaw, upsideDown) is a little wrong, its walls
 * land a little beside everyone else's: double walls on the map, and the desk thinks it's somewhere it isn't. This
 * slides and turns each unit's points until they lie on a reference unit's points (the first "low" unit), and says how
 * far it had to move them. Pure functions of the scans, so they are tested without hardware (tests/pi/test_lidar_align.js);
 * `node tools/lidar_check.js --align` runs it on the real units and can write the corrections into desk.json.
 *
 *   alignUnits(units, scans) -> { ref, results: [{ name, ok, dYawDeg, dxM, dyM, matchPct, flip, ambiguous, note,
 *                                                  unit (corrected copy) }], units (all, corrected) }
 *   units: the desk.json "lidars" list. scans: { name: [scan, scan, ...] }, each scan the unit's raw
 *   [[angle_deg, distance_m], ...] as lidar_rplidar.py sends it. Take them with the desk STILL.
 *
 * What it can't know: where the whole set points. If every unit is turned the same 3 degrees, they agree with each
 * other and this says nothing. The direction check (`node tools/lidar_check.js`, a box in front / left / back / right)
 * catches that, and the reference unit's own mounting should be measured with care.
 */
const { toDeskRays, parseIgnore } = require('./lidar_bus');

const CELL = 0.02;        // points are thinned to one per 2 cm square
const MAX_RANGE = 6;      // far points are sparse and noisy
const MATCH_M = 0.04;     // a point "matches" when another unit has a point this close

function deskPoints(u, scans, flip = false) {
  const unit = flip ? { ...u, upsideDown: !u.upsideDown } : u;
  const sectors = parseIgnore(u.name, u.ignore);
  const seen = new Set(), out = [];
  for (const scan of scans || []) {
    if (!Array.isArray(scan)) continue;
    for (const r of toDeskRays(unit, scan.filter(p => +p[1] <= MAX_RANGE), sectors)) {
      const k = Math.round(r[2] / CELL) + ',' + Math.round(r[3] / CELL);
      if (seen.has(k)) continue;
      seen.add(k); out.push([r[2], r[3]]);
    }
  }
  return out;
}

/** A grid of points for nearest-neighbour lookups within `reach` metres. */
function makeIndex(pts, reach) {
  const g = new Map(), key = (i, j) => i * 100003 + j;
  for (const p of pts) { const k = key(Math.floor(p[0] / reach), Math.floor(p[1] / reach)); let b = g.get(k); if (!b) g.set(k, b = []); b.push(p); }
  return {
    nearest(x, y) {
      const i = Math.floor(x / reach), j = Math.floor(y / reach);
      let best = null, bd = reach * reach;
      for (let a = i - 1; a <= i + 1; a++) for (let b = j - 1; b <= j + 1; b++) {
        const list = g.get(key(a, b)); if (!list) continue;
        for (const p of list) { const d = (p[0] - x) ** 2 + (p[1] - y) ** 2; if (d < bd) { bd = d; best = p; } }
      }
      return best ? { p: best, d: Math.sqrt(bd) } : null;
    }
  };
}

// Points moved as a mounting change would move them: turned by th round the unit's spot (cx, cy), then shifted (dx, dy).
function moved(pts, cx, cy, th, dx, dy) {
  const c = Math.cos(th), s = Math.sin(th);
  return pts.map(p => { const x = p[0] - cx, y = p[1] - cy; return [cx + c * x - s * y + dx, cy + s * x + c * y + dy]; });
}

function matchFrac(pts, idx, within = MATCH_M) {
  if (!pts.length) return 0;
  let n = 0;
  for (const p of pts) { const q = idx.nearest(p[0], p[1]); if (q && q.d <= within) n++; }
  return n / pts.length;
}

/** Refine (th, dx, dy) by trimmed point-to-point ICP; returns the best mounting change found. */
function refine(pts, cx, cy, start, idxFar, idxNear) {
  let { th, dx, dy } = start;
  for (let it = 0; it < 40; it++) {
    const cur = moved(pts, cx, cy, th, dx, dy), idx = it < 10 ? idxFar : idxNear;
    const pairs = [];
    for (let k = 0; k < cur.length; k++) { const q = idx.nearest(cur[k][0], cur[k][1]); if (q) pairs.push([cur[k], q.p, q.d]); }
    if (pairs.length < 20) break;
    pairs.sort((a, b) => a[2] - b[2]);
    const use = pairs.slice(0, Math.max(20, Math.floor(pairs.length * 0.8)));   // the worst 20 % are things only one unit sees
    // Best rotation + shift taking the current points onto their partners (2D Procrustes), about the unit's spot.
    let ax = 0, ay = 0, bx = 0, by = 0;
    for (const [a, b] of use) { ax += a[0]; ay += a[1]; bx += b[0]; by += b[1]; }
    ax /= use.length; ay /= use.length; bx /= use.length; by /= use.length;
    let sxx = 0, sxy = 0;
    for (const [a, b] of use) { const px = a[0] - ax, py = a[1] - ay, qx = b[0] - bx, qy = b[1] - by; sxx += px * qx + py * qy; sxy += px * qy - py * qx; }
    const r = Math.atan2(sxy, sxx);
    // Step: rotate by r about (ax, ay) then shift to (bx, by). Fold into the mounting change about (cx, cy).
    const c = Math.cos(r), s = Math.sin(r);
    // New unit spot = old spot moved by the step; the whole map moves as a rigid body.
    const ux = cx + dx, uy = cy + dy;
    const nx = bx + c * (ux - ax) - s * (uy - ay), ny = by + s * (ux - ax) + c * (uy - ay);
    const ndx = nx - cx, ndy = ny - cy, nth = th + r;
    const change = Math.abs(r) + Math.hypot(ndx - dx, ndy - dy);
    th = nth; dx = ndx; dy = ndy;
    if (change < 1e-5) break;
  }
  return { th, dx, dy };
}

const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));

/** Line one unit's points up with the reference's. Tries the unit as mounted and flipped (upsideDown wrong). */
function alignOne(u, scans, refIdxFar, refIdxNear) {
  const tries = [];
  for (const flip of [false, true]) {
    const pts = deskPoints(u, scans, flip);
    if (pts.length < 30) { tries.push({ flip, score: 0, pts }); continue; }
    // Coarse: every 2 degrees round the unit's spot (a wrong 0-degree mark can be anything), no shift.
    const coarse = [];
    for (let deg = -180; deg < 180; deg += 2) {
      const th = deg * Math.PI / 180;
      coarse.push({ th, score: matchFrac(moved(pts, u.x, u.y, th, 0, 0), refIdxFar, 0.1) });
    }
    coarse.sort((a, b) => b.score - a.score);
    // Refine the best few that are far enough apart, keep the best result.
    const picks = [];
    for (const c of coarse) { if (picks.length >= 4) break; if (picks.every(p => Math.abs(wrap(p.th - c.th)) > 0.3)) picks.push(c); }
    for (const c of picks) {
      const m = refine(pts, u.x, u.y, { th: c.th, dx: 0, dy: 0 }, refIdxFar, refIdxNear);
      const score = matchFrac(moved(pts, u.x, u.y, m.th, m.dx, m.dy), refIdxNear);
      tries.push({ flip, ...m, score, pts });
    }
  }
  tries.sort((a, b) => b.score - a.score);
  return tries;
}

function alignUnits(units, scans, { refName = null, minMatch = 0.5, maxShiftM = 0.25 } = {}) {
  const ref = (refName && units.find(u => u.name === refName)) || units.find(u => u.layer === 'low') || units[0];
  if (!ref) return { ref: null, results: [], units: [] };
  const refPts = deskPoints(ref, scans[ref.name]);
  const idxFar = makeIndex(refPts, 0.15), idxNear = makeIndex(refPts, 0.06);
  const results = [];
  const out = units.map(u => {
    if (u === ref) { results.push({ name: u.name, ref: true, ok: refPts.length >= 30, points: refPts.length, note: refPts.length >= 30 ? 'reference (the others are lined up with this one)' : 'reference has no points: is it sending?' }); return { ...u }; }
    const tries = scans[u.name] && scans[u.name].length ? alignOne(u, scans[u.name], idxFar, idxNear) : [];
    const best = tries[0];
    if (!best || !best.pts.length) { results.push({ name: u.name, ok: false, note: 'no points from this unit: is it sending?' }); return { ...u }; }
    const asIs = tries.filter(t => !t.flip)[0];
    // A second, clearly different answer that fits almost as well: a symmetric room can fool it.
    const other = tries.find(t => t.flip === best.flip && (Math.abs(wrap(t.th - best.th)) > 0.2 || Math.hypot(t.dx - best.dx, t.dy - best.dy) > 0.1));
    const ambiguous = !!other && other.score > best.score * 0.9 && best.score - other.score < 0.08;
    const flip = best.flip && (!asIs || best.score > asIs.score + 0.15);
    const pick = flip ? best : (asIs || best);
    const shift = Math.hypot(pick.dx, pick.dy);
    const r = {
      name: u.name, layer: u.layer, flip, ambiguous,
      dYawDeg: +(wrap(pick.th) * 180 / Math.PI).toFixed(1), dxM: +pick.dx.toFixed(3), dyM: +pick.dy.toFixed(3),
      matchPct: Math.round(pick.score * 100), points: pick.pts.length
    };
    r.ok = pick.score >= minMatch && shift <= maxShiftM && !ambiguous;
    r.note = !r.ok ? (pick.score < minMatch ? `only ${r.matchPct}% of its points line up: it may see a different part of the room (move the desk to an open spot with walls all round) or be badly off`
      : shift > maxShiftM ? `it wants to move ${Math.round(shift * 100)} cm: more than a mounting slip. Measure this unit by hand`
      : 'the room looks the same two ways round: move the desk away from the middle of the room and run it again')
      : (Math.abs(r.dYawDeg) < 0.5 && shift < 0.01 && !flip ? 'already right' : 'corrected');
    const fixed = { ...u, x: +(u.x + pick.dx).toFixed(3), y: +(u.y + pick.dy).toFixed(3), yaw: +((u.yaw || 0) + wrap(pick.th)).toFixed(4) };
    if (flip) fixed.upsideDown = !u.upsideDown;
    r.unit = fixed;
    results.push(r);
    return r.ok ? fixed : { ...u };
  });
  return { ref: ref.name, results, units: out };
}

/** Plain words for one result, for the tool and the app. */
function describe(r) {
  if (r.ref) return `${r.name}: ${r.note}${r.points ? ` (${r.points} points)` : ''}`;
  if (r.dYawDeg === undefined) return `${r.name}: ${r.note}`;
  const turn = Math.abs(r.dYawDeg) < 0.5 ? 'direction right' : `direction set ${Math.abs(r.dYawDeg).toFixed(1)} deg too far ${r.dYawDeg > 0 ? 'clockwise' : 'anticlockwise'} (seen from above)`;
  const cm = v => Math.abs(Math.round(v * 100));
  const parts = [cm(r.dxM) ? `${cm(r.dxM)} cm further ${r.dxM > 0 ? 'forward' : 'back'}` : '', cm(r.dyM) ? `${cm(r.dyM)} cm further ${r.dyM > 0 ? 'left' : 'right'}` : ''].filter(Boolean);
  const sh = parts.length ? `really ${parts.join(' and ')} than set` : 'in the right spot';
  return `${r.name}: ${r.ok ? '' : 'NOT SURE: '}${turn}, ${sh}${r.flip ? ', and upsideDown is the wrong way round' : ''}. ${r.matchPct}% of its points line up after. ${r.note}.`;
}

module.exports = { alignUnits, describe, deskPoints };
