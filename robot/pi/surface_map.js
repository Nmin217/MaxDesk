'use strict';
/**
 * Surface map (2026-12-10): where the LiDARs actually hit walls and objects, in 5 cm cells, so the app can draw walls
 * where they really are. The room plan's own map is 20 cm squares: a wall anywhere in a square fills all of it, and
 * the room's outer walls were drawn a whole square inward, so the desk looked like it drove into them. Display only:
 * the planner and the safety checks don't use it.
 *
 *   const sm = createSurfaceMap();
 *   sm.add(hits, pxToM)       each tick: [{ x, y, hit, type }] in simulator px; people are left out (they move)
 *   sm.json(coarseMap)        -> { cell_m, cells: [i0, j0, i1, j1, ...] }: only cells the coarse map still calls a
 *                             wall ('#'), so anything the desk has forgotten (learn from scratch, a moved box) goes too
 */
const CELL_M = 0.05;
const MIN_HITS = 2;          // one stray reading isn't a wall
const MAX_CELLS = 40000;     // memory cap (~2 km of wall at 5 cm): the oldest go first
const KEY = 100000;          // cell key = j * KEY + i (i < KEY: a room up to 5 km wide)
const MAX_OUT = 12000;       // cells sent to the app (keeps the room plan under the bridge's 256 KB)

function createSurfaceMap({ cellM = CELL_M, minHits = MIN_HITS, maxCells = MAX_CELLS } = {}) {
  let cells = new Map();     // key j * KEY + i (numbers: cheaper than "i,j" strings on the Pi) -> hit count (capped)
  return {
    add(hits, pxToM = 0.02) {
      if (!Array.isArray(hits)) return;
      for (const h of hits) {
        if (!h || !h.hit || h.type === 'person' || !Number.isFinite(h.x) || !Number.isFinite(h.y)) continue;
        const i = Math.floor(h.x * pxToM / cellM), j = Math.floor(h.y * pxToM / cellM);
        if (i < 0 || j < 0) continue;
        const k = j * KEY + i, n = cells.get(k) || 0;
        if (n) cells.delete(k);              // re-insert: Map order = least recently seen first
        cells.set(k, Math.min(255, n + 1));
      }
      while (cells.size > maxCells) cells.delete(cells.keys().next().value);
    },
    json(coarse) {
      const out = [];
      const fine = Math.round((coarse && coarse.cell_m || 0.2) / cellM);
      const gw = Math.round((coarse && coarse.width_m || 0) / cellM), gh = Math.round((coarse && coarse.height_m || 0) / cellM);
      for (const [k, n] of cells) {
        if (n < minHits) continue;
        let i = k % KEY, j = (k - i) / KEY;
        if (gw && gh) { i = Math.min(i, gw - 1); j = Math.min(j, gh - 1); }   // a hit on the room's far edge
        if (coarse && Array.isArray(coarse.rows)) {
          const row = coarse.rows[Math.floor(j / fine)];
          if (!row || row[Math.floor(i / fine)] !== '#') continue;
        }
        out.push(i, j);
        if (out.length >= MAX_OUT * 2) break;
      }
      return { cell_m: cellM, cells: out };
    },
    clear() { cells = new Map(); },
    get size() { return cells.size; }
  };
}

module.exports = { createSurfaceMap, CELL_M };
