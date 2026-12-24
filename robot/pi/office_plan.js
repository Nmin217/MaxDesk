'use strict';
/**
 * The drawn floor plan shown on top of the office map: straight walls, doors, clear panels, desks, names.
 * FOR LOOKING AT ONLY. The desk drives by, and finds itself with, what the LiDAR measured (office-map.json); nothing here
 * reaches the planner, so a wrong line cannot steer it (and a clear panel drawn here does not stop it either).
 *
 * File: office-plan.json next to office-map.json, in the map's own metres (y up):
 *   { shapes: [ { kind, pts: [[x, y], ...], name?, seen? } ] }
 *   kind: floor | wall | door | clear (see-through panel) | rail (low rail) | item | low (under the LiDAR's beam) | note
 *   floor, item and low are closed outlines; wall, door, clear and rail are lines; note is one point with a name.
 *   seen: "video" = placed by eye from a video, not measured: drawn dashed.
 * This file is the owner's floor plan: keep it off the public repo.
 */
const { decode, toRoom } = require('./office_map');

const KINDS = ['floor', 'wall', 'door', 'clear', 'rail', 'item', 'low', 'note'];
const NEAR = 0.2, MIN_FIT = 0.6;   // metres; share of the measured walls' length that must lie on walls of the map

/** How much of the plan's measured walls lies on walls of this map, 0-1. */
function planFit(plan, saved) {
  const lo = decode(saved), n = saved.n, c = saved.cell, R = Math.round(NEAR / c); let all = 0, on = 0;
  const wallNear = (x, y) => {
    const i = Math.floor(x / c + n / 2), j = Math.floor(y / c + n / 2);
    for (let b = -R; b <= R; b++) for (let a = -R; a <= R; a++) if (i + a >= 0 && j + b >= 0 && i + a < n && j + b < n && lo[(j + b) * n + i + a] > 18) return true;
    return false;
  };
  for (const s of plan.shapes) if (s.kind === 'wall' && s.seen !== 'video') for (let k = 1; k < s.pts.length; k++) {
    const [ax, ay] = s.pts[k - 1], [bx, by] = s.pts[k], m = Math.max(1, Math.round(Math.hypot(bx - ax, by - ay) / 0.1));
    for (let q = 0; q < m; q++) { const f = (q + 0.5) / m; all++; if (wallNear(ax + (bx - ax) * f, ay + (by - ay) * f)) on++; }
  }
  return all ? on / all : 0;
}

/** The plan in the app's room (y down), ready to draw. Throws, in plain words, when it is broken or belongs to another map. */
function placePlan(plan, saved, R) {
  if (!plan || !Array.isArray(plan.shapes)) throw new Error('it has no shapes');
  for (const s of plan.shapes) {
    if (!KINDS.includes(s.kind)) throw new Error('unknown kind "' + s.kind + '"');
    if (!Array.isArray(s.pts) || !s.pts.length || !s.pts.every(p => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite))) throw new Error('bad points in a ' + s.kind);
  }
  const fit = planFit(plan, saved);
  if (fit < MIN_FIT) throw new Error(`its walls do not lie on this map's walls (${(fit * 100).toFixed(0)} % match): it was drawn for another map`);
  return plan.shapes.map(s => ({
    kind: s.kind, ...(s.name ? { name: String(s.name).slice(0, 32) } : {}), ...(s.seen === 'video' ? { seen: 'video' } : {}),
    pts: s.pts.map(([x, y]) => { const p = toRoom(R, { x, y }); return [+p.x.toFixed(2), +p.y.toFixed(2)]; })
  }));
}

module.exports = { placePlan, planFit };
