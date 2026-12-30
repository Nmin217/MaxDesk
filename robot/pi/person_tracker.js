'use strict';
/**
 * LiDAR person tracker (2026-12-11, for follow mode): finds person-sized blobs in the low LiDARs' points and follows
 * each one over time with an ID that stays with that person as they walk.
 *
 *   const tr = createPersonTracker();
 *   tr.update(points, t)   once per new scan: points [{ x, y }] in map metres (x right, y down), t in seconds
 *   tr.tracks()            confirmed people: [{ id, x, y, vx, vy, speed, seenAgo, moved }] (moved: 30 cm+ since first seen)
 *
 * How:
 *   - Static things fade out: every 10 cm cell keeps a count of scans it was hit in. A cell hit in most scans for
 *     ~15 s is furniture/wall, and new people are not looked for there (a known person standing still is kept:
 *     points near a track's predicted spot always count).
 *   - Points on the room's outer walls (isWall) are skipped too.
 *   - Points closer than 30 cm join one blob (so a person's two legs are one blob). A blob counts as a person when it
 *     is 3+ points and at most 70 cm across: walls and long furniture edges are bigger.
 *   - Each blob goes to the nearest track within 60 cm of where that track was heading; the rest start new tracks,
 *     confirmed after 3 scans. A track not seen for 2 s is dropped.
 *   - A track that has never moved 30 cm, sitting on "static" cells for 15 s, is furniture after all and is dropped,
 *     unless it is in `keep` (the person being followed: they may stand still as long as they like).
 */
const CELL = 0.1, STATIC_HITS = 150, STATIC_DECAY = 0.995;
const LINK = 0.3, MAX_SIZE = 0.7, MIN_PTS = 3;
const GATE = 0.6, CONFIRM = 3, DROP_S = 2, KEEP_NEAR = 0.5, VEL_A = 0.4, MOVED_M = 0.3, STILL_S = 15;

function createPersonTracker({ maxRange = 6 } = {}) {
  const statics = new Map();   // cell key -> how many scans (decaying) it was hit in
  let tracks = [], nextId = 1, lastT = null;

  const key = (x, y) => Math.floor(x / CELL) * 100003 + Math.floor(y / CELL);

  function cluster(pts, min = MIN_PTS) {
    // Single linkage with a grid: points within LINK of each other end up in one blob.
    const grid = new Map(), parent = pts.map((_, i) => i);
    const find = i => { while (parent[i] !== i) { parent[i] = parent[parent[i]]; i = parent[i]; } return i; };
    const gk = (gx, gy) => gx * 100003 + gy;
    pts.forEach((p, i) => {
      const gx = Math.floor(p.x / LINK), gy = Math.floor(p.y / LINK);
      for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
        for (const j of grid.get(gk(gx + dx, gy + dy)) || []) {
          if (Math.hypot(p.x - pts[j].x, p.y - pts[j].y) <= LINK) { const a = find(i), b = find(j); if (a !== b) parent[a] = b; }
        }
      }
      const k = gk(gx, gy); if (!grid.has(k)) grid.set(k, []); grid.get(k).push(i);
    });
    const groups = new Map();
    pts.forEach((p, i) => { const r = find(i); if (!groups.has(r)) groups.set(r, []); groups.get(r).push(p); });
    const blobs = [];
    for (const g of groups.values()) {
      if (g.length < min) continue;
      let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, sx = 0, sy = 0;
      for (const p of g) { x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y); sx += p.x; sy += p.y; }
      if (Math.hypot(x1 - x0, y1 - y0) > MAX_SIZE) continue;
      blobs.push({ x: sx / g.length, y: sy / g.length, n: g.length });
    }
    return blobs;
  }

  return {
    update(points, t, desk = null, keep = null, isWall = null, hold = null) {   // hold = id of the person being followed: 4 m off only 2-3 dots land on them, one is enough to keep them (never to find someone)
      const dt = lastT === null ? 0.1 : Math.max(0.01, Math.min(1, t - lastT)); lastT = t;
      const pts = (points || []).filter(p => p && Number.isFinite(p.x) && Number.isFinite(p.y)
        && (!desk || Math.hypot(p.x - desk.x, p.y - desk.y) <= maxRange));
      // Static evidence: decay everything a little, then count this scan's cells (each once).
      for (const [k, v] of statics) { const n = v * STATIC_DECAY; if (n < 0.5) statics.delete(k); else statics.set(k, n); }
      const seenCells = new Set(pts.map(p => key(p.x, p.y)));
      for (const k of seenCells) statics.set(k, (statics.get(k) || 0) + 1);
      // Predicted spots of the people we know: their points are kept even where things look static.
      const pred = tracks.map(tr => ({ tr, x: tr.x + tr.vx * dt, y: tr.y + tr.vy * dt }));
      const usable = pts.filter(p => ((statics.get(key(p.x, p.y)) || 0) < STATIC_HITS && !(isWall && isWall(p.x, p.y)))
        || pred.some(q => Math.hypot(p.x - q.x, p.y - q.y) < KEEP_NEAR));
      const blobs = cluster(usable);
      const held = hold === null ? null : pred.find(q => q.tr.id === hold);
      if (held && !blobs.some(b => Math.hypot(b.x - held.x, b.y - held.y) < KEEP_NEAR)) {
        const few = usable.filter(p => (statics.get(key(p.x, p.y)) || 0) < STATIC_HITS && Math.hypot(p.x - held.x, p.y - held.y) < KEEP_NEAR);
        if (few.length) blobs.push({ x: few.reduce((a, p) => a + p.x, 0) / few.length, y: few.reduce((a, p) => a + p.y, 0) / few.length, n: few.length });
      }
      // Nearest-first matching of blobs to tracks.
      const pairs = [];
      pred.forEach((q, ti) => blobs.forEach((b, bi) => {
        const d = Math.hypot(b.x - q.x, b.y - q.y);
        if (d <= GATE + Math.hypot(q.tr.vx, q.tr.vy) * dt) pairs.push([d, ti, bi]);
      }));
      pairs.sort((a, b) => a[0] - b[0]);
      const usedT = new Set(), usedB = new Set();
      for (const [, ti, bi] of pairs) {
        if (usedT.has(ti) || usedB.has(bi)) continue;
        usedT.add(ti); usedB.add(bi);
        const tr = tracks[ti], b = blobs[bi];
        const vx = (b.x - tr.x) / dt, vy = (b.y - tr.y) / dt;
        tr.vx += VEL_A * (vx - tr.vx); tr.vy += VEL_A * (vy - tr.vy);
        tr.x = b.x; tr.y = b.y; tr.seenAt = t; tr.hits++;
        tr.moved = tr.moved || Math.hypot(b.x - tr.x0, b.y - tr.y0) > MOVED_M;
      }
      blobs.forEach((b, bi) => { if (!usedB.has(bi)) tracks.push({ id: nextId++, x: b.x, y: b.y, x0: b.x, y0: b.y, moved: false, vx: 0, vy: 0, seenAt: t, hits: 1, bornAt: t }); });
      // Not seen this scan: coast on, slowing down. Gone for DROP_S: dropped.
      tracks.forEach((tr, ti) => { if (!usedT.has(ti) && tr.seenAt !== t) { tr.x += tr.vx * dt; tr.y += tr.vy * dt; tr.vx *= 0.7; tr.vy *= 0.7; } });
      const furniture = tr => !tr.moved && t - tr.bornAt > STILL_S && !(keep && keep.has(tr.id))
        && (statics.get(key(tr.x, tr.y)) || 0) >= STATIC_HITS;
      tracks = tracks.filter(tr => t - tr.seenAt <= DROP_S && (tr.hits >= CONFIRM || t - tr.bornAt < 1) && !furniture(tr));
    },
    tracks(now = lastT) {
      return tracks.filter(tr => tr.hits >= CONFIRM).map(tr => ({ id: tr.id, x: tr.x, y: tr.y, vx: tr.vx, vy: tr.vy,
        speed: Math.hypot(tr.vx, tr.vy), seenAgo: now === null ? 0 : now - tr.seenAt, moved: tr.moved, x0: tr.x0, y0: tr.y0, bornAt: tr.bornAt }));
    },
    reset() { tracks = []; statics.clear(); lastT = null; }
  };
}

module.exports = { createPersonTracker };
