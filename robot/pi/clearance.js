'use strict';
/**
 * Closest gap (2026-12-10): how far the desk's outline is from the nearest thing the LiDARs see, and on which side,
 * for the app's Drive tab ("Closest: 14 cm, front-left corner"). Read-only: the safety checks don't use it.
 *
 *   closestGap(hits, pose, { pxToM, halfFwd, halfLeft, maxM })
 *     hits: [{ x, y, hit, type }] in simulator px (x right, y down); pose: { x, y, th } (px, radians) as the brain has it.
 *     -> { gap_m, side, type } or null when nothing is within maxM.
 *
 * The brain's desk frame: local = (-left, -fwd) (runtime.js deskToWorld), i.e. local +x = right, local +y = back.
 */
const SIDES = { f: 'front', b: 'back', l: 'left', r: 'right' };

function closestGap(hits, pose, { pxToM = 0.02, halfFwd = 0.381, halfLeft = 0.61, maxM = 3 } = {}) {
  if (!Array.isArray(hits) || !pose) return null;
  const c = Math.cos(pose.th), s = Math.sin(pose.th);
  let best = null;
  for (const h of hits) {
    if (!h || !h.hit || !Number.isFinite(h.x) || !Number.isFinite(h.y)) continue;
    const dx = (h.x - pose.x) * pxToM, dy = (h.y - pose.y) * pxToM;
    const right = c * dx + s * dy, back = -s * dx + c * dy;
    const ox = Math.max(0, Math.abs(right) - halfLeft), oy = Math.max(0, Math.abs(back) - halfFwd);
    const gap = Math.hypot(ox, oy);
    if (gap > maxM || (best && gap >= best.gap)) continue;
    const fb = oy > 0 ? (back < 0 ? 'f' : 'b') : '', lr = ox > 0 ? (right < 0 ? 'l' : 'r') : '';
    // Inside the outline (gap 0): name the nearest edge.
    const inside = !fb && !lr;
    const edge = inside ? (halfFwd - Math.abs(back) < halfLeft - Math.abs(right) ? (back < 0 ? 'f' : 'b') : (right < 0 ? 'l' : 'r')) : '';
    best = { gap, fb: fb || (inside && 'fb'.includes(edge) ? edge : ''), lr: lr || (inside && 'lr'.includes(edge) ? edge : ''),
      type: h.type === 'person' ? 'person' : 'obstacle' };
  }
  if (!best) return null;
  const side = best.fb && best.lr ? `${SIDES[best.fb]}-${SIDES[best.lr]} corner` : SIDES[best.fb || best.lr];
  return { gap_m: +best.gap.toFixed(3), side, type: best.type };
}

module.exports = { closestGap };
