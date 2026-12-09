'use strict';

/**
 * Bay watch: is someone sitting at the desk, or is there just a chair pushed in?
 *
 * The desk's frame is open on the side you sit at (no rail there), so a chair can roll in. That side is the desk's
 * BACK in the software's frame (the desk's forward is the back of the monitor; +x forward, +y left, metres). The low
 * LiDARs (RPLIDAR C1, ~23 cm / 9 in up) see into that "bay": an empty office chair shows up as ONE small round thing
 * (the gas column: ~5 cm bare, 8-10 cm with a plastic cover; the star base is lower than the scan); a person shows up
 * as lower legs (an adult's shin at 23 cm is ~7-9 cm, a trouser leg wider), usually two, often with the column too.
 *
 * Width is measured ACROSS each LiDAR's beams (the angle the object covers x its distance), not as the farthest two
 * points: the C1's distances are off by up to +-3 cm, which stretches every object along the beam, while its angles
 * are exact. Stretched, a 6 cm column looked like a leg about half the time.
 *
 * A lone object counts as a chair only if it is no wider than columnMax (default 6.5 cm, a bare gas column). A covered
 * column (~9 cm) is as wide as a shin, so it reads as a person: set "bay": {"columnMax": ...} in desk.json after
 * measuring your own chair, never above an adult shin unless you accept that one leg alone could pass as a chair.
 *
 *   person  -> the desk must not move at all.
 *   chair   -> it may move, but only straight away from the chair (desk-frame +x), so the chair slides out of the
 *              open side instead of being pushed by the rails. runtime.js does that "back away" before the trip.
 *   clear   -> nothing in the bay.
 *
 * When unsure it says "person": a missed chair costs a summon, a missed person could drag someone's legs.
 * A person is declared on the first scan that looks like one and only cleared after PERSON_CLEAR_MS without one.
 */

const PERSON_CLEAR_MS = 2000;     // legs swing in and out of the scan plane; don't flicker to "clear"
const CHAIR_CLEAR_MS = 300;
const JOIN_M = 0.05;              // hits closer than this belong to the same object
const THIN_M = 0.05;              // chair legs, rods: at most this wide
const MEDIUM_M = 0.09;            // wider than this is a leg or legs together
const BEAM_STEP = 2 * Math.PI / 500;   // the C1's spacing between points (~500 per turn): an edge can fall in the gap

function createBayWatch({
  deskHalfFwd = 0.381, deskHalfLeft = 0.61,
  bayDepth = 0.46,                // from the open edge in to the cross brace / belly pan
  bayHalfWidth = 0.50,            // half the clear width between the leg rails
  rearCheck = 0.6,                // how far past the desk's forward edge must be clear to back away
  columnMax = 0.065               // a lone object up to this wide is a chair's gas column
} = {}) {
  const bay = { x0: -deskHalfFwd - 0.03, x1: -deskHalfFwd + bayDepth, y: bayHalfWidth };
  let state = 'clear', lastPersonMs = -Infinity, lastChairMs = -Infinity, last = { blobs: [], rearClear: true };

  // Width across the beams: for each LiDAR that saw the object, the angle its points cover x their mean distance, plus
  // one point spacing (an edge can fall between two beams). The widest view wins (when unsure, the bigger reading).
  function beamWidth(g) {
    const byUnit = new Map();
    for (const p of g) { const k = p[2] + ',' + p[3]; if (!byUnit.has(k)) byUnit.set(k, []); byUnit.get(k).push(p); }
    let w = 0;
    for (const pts of byUnit.values()) {
      if (pts.length < 2) continue;
      const ox = pts[0][2], oy = pts[0][3], mid = Math.atan2(pts[0][1] - oy, pts[0][0] - ox);
      let lo = Infinity, hi = -Infinity, d = 0;
      for (const p of pts) {
        let a = Math.atan2(p[1] - oy, p[0] - ox) - mid;
        while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI;
        lo = Math.min(lo, a); hi = Math.max(hi, a); d += Math.hypot(p[0] - ox, p[1] - oy);
      }
      d /= pts.length;
      w = Math.max(w, (hi - lo + BEAM_STEP) * d);
    }
    return w;
  }

  // Group hit points into objects: sort by angle round the bay centre, then join neighbours closer than JOIN_M.
  // Points are [x, y, originX, originY] (where the LiDAR that saw them sits).
  function blobsOf(points) {
    if (!points.length) return [];
    const cx = (bay.x0 + bay.x1) / 2;
    const pts = points.slice().sort((a, b) => Math.atan2(a[1], a[0] - cx) - Math.atan2(b[1], b[0] - cx));
    const groups = [];
    for (const p of pts) {
      const g = groups.find(gr => gr.some(q => Math.hypot(q[0] - p[0], q[1] - p[1]) < JOIN_M));
      if (g) g.push(p); else groups.push([p]);
    }
    // merge groups that ended up touching
    for (let i = 0; i < groups.length; i++) for (let j = i + 1; j < groups.length; j++) {
      if (groups[i].some(p => groups[j].some(q => Math.hypot(q[0] - p[0], q[1] - p[1]) < JOIN_M))) {
        groups[i] = groups[i].concat(groups[j]); groups.splice(j, 1); j = i;
      }
    }
    return groups.map(g => {
      const w = beamWidth(g);
      const x = g.reduce((s, p) => s + p[0], 0) / g.length, y = g.reduce((s, p) => s + p[1], 0) / g.length;
      return { x, y, width: w, n: g.length };
    });
  }

  function classify(blobs) {
    if (!blobs.length) return 'clear';
    const big = Math.max(MEDIUM_M, columnMax);   // a wider chair column set in desk.json moves the line up with it
    const medium = blobs.filter(b => b.width > THIN_M && b.width <= big);
    const large = blobs.filter(b => b.width > big);
    if (large.length) return 'person';           // a lower leg, or legs together
    if (medium.length >= 2) return 'person';     // column + a leg, or two legs
    if (medium.some(b => b.width > columnMax)) return 'person';   // one thing as wide as a shin: assume a leg
    return 'chair';                              // one column and/or thin chair legs
  }

  return {
    /** rays: [[ox, oy, ex, ey, hit], ...] in the desk frame (m). nowMs: a clock. Returns the current verdict. */
    step(rays, nowMs) {
      const inBay = [], rear = [];
      for (const r of rays || []) {
        if (!r || !r[4] || !Number.isFinite(r[2]) || !Number.isFinite(r[3])) continue;
        const x = r[2], y = r[3];
        if (x >= bay.x0 && x <= bay.x1 && Math.abs(y) <= bay.y) inBay.push([x, y, r[0], r[1]]);
        if (x > deskHalfFwd && x <= deskHalfFwd + rearCheck && Math.abs(y) <= deskHalfLeft + 0.05) rear.push([x, y]);
      }
      const blobs = blobsOf(inBay);
      const seen = classify(blobs);
      if (seen === 'person') lastPersonMs = nowMs;
      if (seen === 'chair') lastChairMs = nowMs;
      state = nowMs - lastPersonMs < PERSON_CLEAR_MS ? 'person'
        : seen === 'chair' || nowMs - lastChairMs < CHAIR_CLEAR_MS ? 'chair' : 'clear';
      last = { blobs, rearClear: rear.length === 0 };
      return this.verdict;
    },
    get verdict() { return { state, blobs: last.blobs, rearClear: last.rearClear }; },
    bay
  };
}

// desk.json "bay": { "columnMax": 0.07, ... } -> options for createBayWatch, or an Error saying what is wrong.
const BAY_LIMITS = { bayDepth: [0.2, 1.0], bayHalfWidth: [0.2, 0.8], rearCheck: [0.3, 2.0], columnMax: [0.03, 0.12] };
function checkBayOptions(o) {
  if (o === undefined) return {};
  if (!o || typeof o !== 'object' || Array.isArray(o)) return new Error('"bay" in desk.json must be an object like {"columnMax": 0.07}');
  const out = {};
  for (const [k, v] of Object.entries(o)) {
    const lim = BAY_LIMITS[k];
    if (!lim) return new Error(`"bay": unknown setting "${k}" (allowed: ${Object.keys(BAY_LIMITS).join(', ')})`);
    if (typeof v !== 'number' || !(v >= lim[0] && v <= lim[1])) return new Error(`"bay": "${k}" must be a number of metres from ${lim[0]} to ${lim[1]}`);
    out[k] = v;
  }
  return out;
}

module.exports = { createBayWatch, checkBayOptions, PERSON_CLEAR_MS };
