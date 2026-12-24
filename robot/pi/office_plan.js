'use strict';
/**
 * The drawn floor plan shown on top of the office map: straight walls, doors, clear panels, desks, names.
 * clear and rail lines are SHORT WALLS (owner, 2026-12-24): the laser goes through a clear panel and between a rail's posts, so
 * the desk is told here not to cross them. An opening must be a gap between two lines. The rest is a picture only, and the
 * position never comes from the plan: that stays with what the LiDAR measured (office-map.json).
 *
 * File: office-plan.json next to office-map.json, in the map's own metres (y up):
 *   { shapes: [ { kind, pts: [[x, y], ...], name?, seen? } ] }
 *   kind: floor | wall | door | clear (see-through panel) | rail (low rail) | item | low (under the LiDAR's beam) | ramp | note
 *   ramp: four corners, the first two = the edge you drive up. The desk crosses it straight, in the middle, and never parks on it.
 *   floor, item and low are closed outlines; wall, door, clear and rail are lines; note is one point with a name.
 *   seen: "video" = placed by eye from a video, not measured: drawn dashed. A short wall like that stops trips, not manual drive.
 * This file is the owner's floor plan: keep it off the public repo.
 */
const { decode, toRoom } = require('./office_map');

const KINDS = ['floor', 'wall', 'door', 'clear', 'rail', 'item', 'low', 'ramp', 'note'];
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

/** The placed plan's short walls as [x0, y0, x1, y1, measured 1/0], metres in the app's room. */
function shortWalls(plan) {
  const out = [];
  for (const s of plan || []) if (s.kind === 'clear' || s.kind === 'rail') for (let k = 1; k < s.pts.length; k++) out.push([...s.pts[k - 1], ...s.pts[k], s.seen === 'video' ? 0 : 1]);
  return out;
}

/** The placed plan's ramps as [x0, y0, x1, y1, axis], axis = 'x' or 'y', the way to drive over it. */
function ramps(plan) {
  return (plan || []).filter(s => s.kind === 'ramp' && s.pts.length === 4).map(({ pts: p }) => {
    const xs = p.map(q => q[0]), ys = p.map(q => q[1]);
    return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys), Math.abs(p[2][0] - p[1][0]) > Math.abs(p[2][1] - p[1][1]) ? 'x' : 'y'];
  });
}

module.exports = { placePlan, planFit, shortWalls, ramps };
